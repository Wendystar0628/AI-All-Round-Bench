"""Bounded process isolation for the shared ngspice API. No controller state is shared."""
import ctypes,mmap,resource,signal,tempfile,time,traceback
from types import SimpleNamespace
from formal import *
from circuit import Deck
from meter import evaluate
import spice

STARTUP_SECONDS=45.
STALL_SECONDS=30.

def solution(d,cu,t,heat,fine,trace):
    return solve_deck(Deck(d,cu,t,heat,fine),evaluate,trace)

def solve_deck(deck,meter,trace):
    s,c=deck.do()
    solved=time.monotonic()
    answer=meter(deck,s,c,trace)
    m=answer['summary']
    m['integration']='gear'
    m['mesh']='fine' if deck.fine else 'standard'
    m['pin_currents']='series' if deck.series_pins else 'series+kcl'
    m['integration_options']=[v for v in deck.log if v.startswith(('.options ','.tran '))]
    m['startup_seconds']=s.startup_seconds
    if abs(m['sum_abc_A'])>.002:raise Unsettled('绕组电流不满足浮星点守恒')
    # Allow for relative quadrature and absolute noise near zero output.
    ref=max(abs(m['motor_W']),abs(m['rail_W']),abs(m['aux_W']))
    if abs(m['balance_W'])>max(.01,.005*abs(m['loss_W'])) or abs(m['motor_balance_W'])>max(.25,.004*ref):
        raise Unsettled('端口与分项功率未闭合 '+str((m['balance_W'],m['motor_balance_W'])))
    if min(m['uncorrected_W']-m['quadrature_W'],m['heat_W'])<-.03:
        raise Unsettled('无源板损耗方向异常')
    answer['_solved']=solved
    return answer

def window_seconds(cycles,fine):
    # The budget follows simulated steps. Dense copper does not buy hours
    # of CPU time. Bound postprocessing separately from the PWM watchdog.
    return (45.+2.5*cycles)*(2 if fine else 1)

def worker(d,cu,t,heat,fine,trace,dest,expiry,progress,solver,cpu):
    try:
        # Limit the worker even when the parent is busy saving other windows.
        remaining=expiry-time.monotonic()
        if remaining<=0:os._exit(72)
        signal.signal(signal.SIGALRM,signal.SIG_DFL)
        signal.setitimer(signal.ITIMER_REAL,remaining)
        signal.signal(signal.SIGXCPU,signal.SIG_DFL)
        limit=math.ceil(remaining)
        resource.setrlimit(resource.RLIMIT_CPU,(limit,limit+1))
        resource.setrlimit(resource.RLIMIT_CORE,(0,0))
        os.sched_setaffinity(0,{cpu})
        spice.progress=progress
        val=solver(d,cu,t,heat,fine,trace)
        payload=dict(result=val,solved=val.pop('_solved',None),finished=time.monotonic())
    except Invalid as e:payload={'error':'[invalid] '+str(e)}
    except Unsettled as e:payload={'error':'[numerical] '+str(e)}
    except Exception:payload={'error':traceback.format_exc()[-1500:]}
    try:
        dest.write_text(json.dumps(payload,allow_nan=False,ensure_ascii=False,default=lambda x:x.tolist()),encoding='utf8')
        os._exit(0)
    except BaseException:os._exit(71)

def stop(pid):
    try:os.kill(pid,signal.SIGKILL)
    except ProcessLookupError:pass
    return os.wait4(pid,0)[2]

def record_time(job,data,usage):
    if not OUT.is_dir():return
    now=time.monotonic()
    row=dict(id=job.t['id'],cpu=job.cpu,start=job.started,elapsed_s=now-job.started,
             cpu_s=usage.ru_utime+usage.ru_stime,maxrss_kib=usage.ru_maxrss,
             status=data.get('error','ok'))
    if data.get('solved') is not None:
        m=data['result']['summary']
        row.update(setup_s=data['solved']-m['solver_seconds']-job.started,
                   solver_s=m['solver_seconds'],startup_s=m['startup_seconds'],
                   postprocess_s=data['finished']-data['solved'],record_s=now-data['finished'])
    dump(OUT/'timing'/(row['id']+'.json'),row)

def batch(d,cu,inputs,fine=False,trace=False,workers=5,completed=None,solver=solution,
          *,ready=None,failed=None,total=None,deadline=None,priority=None,reserved=None):
    """Drain independent jobs, including newly unlocked (test, heat) pairs.

    A deadline is an absolute monotonic time. Without a failure callback the
    caller requires a complete set, as in the public tools and FAULTS.
    """
    if workers<1:raise ValueError('需要至少一个工作进程')
    end=math.inf if deadline is None else deadline
    queue=[];live={};results={};problems={};seen=set()
    # On the reference host the performance cores have the lowest numbers.
    # A solver keeps its own vCPU until wait4 confirms the child has exited.
    free=set(sorted(os.sched_getaffinity(0))[:workers])
    if OUT.is_dir():(OUT/'timing').mkdir(exist_ok=True)

    def submit(items):
        for t,h in items:
            name=t['id']
            if name in seen:raise Incomplete('工况名称重复 '+name)
            seen.add(name)
            if OUT.is_dir():(OUT/(name+'.review.json')).unlink(missing_ok=True)
            queue.append((t,h))

    def fail(name,reason,job=None):
        problems[name]=reason
        if OUT.is_dir():
            dump(OUT/(name+'.review.json'),dict(reason=reason,
                elapsed_s=time.monotonic()-job.started if job else 0.,
                pwm=job.progress.value if job else 0))
        if failed:failed(name,reason)
        print('测量未决',name,reason[-300:],flush=True)

    def order(row):
        t,_=row
        # Advance the critical chain first. Independent short tests can fill
        # slots while prerequisites for heavier loads are still running.
        rank=priority[t['id']] if priority is not None else t['cycles']
        return -rank

    submit(inputs)
    with tempfile.TemporaryDirectory() as scratch:
        try:
            while True:
                if ready and time.monotonic()<end:submit(ready())
                queue.sort(key=order)
                available=free-reserved() if reserved else free
                while queue and available:
                    now=time.monotonic()
                    if now>=end:break
                    t,h=queue.pop(0)
                    name=t['id']
                    dest=Path(scratch)/(name+'.json')
                    dest.unlink(missing_ok=True)
                    expiry=min(end,now+window_seconds(t['cycles'],fine))
                    progress=ctypes.c_int.from_buffer(mmap.mmap(-1,ctypes.sizeof(ctypes.c_int)))
                    cpu=min(available)
                    free.remove(cpu)
                    available.discard(cpu)
                    pid=os.fork()
                    if not pid:
                        try:worker(d,cu,t,h,fine,trace,dest,expiry,progress,solver,cpu)
                        finally:os._exit(71)
                    live[pid]=SimpleNamespace(t=t,dest=dest,expiry=expiry,cpu=cpu,
                                              progress=progress,count=0,changed=now,started=now)
                if not live:
                    for t,_ in queue:fail(t['id'],'[deadline] 超出总时限')
                    break
                finished=False
                for pid,job in list(live.items()):
                    t=job.t
                    name=t['id']
                    child,status,usage=os.wait4(pid,os.WNOHANG)
                    now=time.monotonic()
                    if child:
                        code=os.waitstatus_to_exitcode(status)
                        if code==0 and job.dest.is_file():
                            try:data=read_json(job.dest)
                            except (OSError,ValueError) as exc:data={'error':f'进程结果无法读取 {exc}'}
                        elif code in (-signal.SIGALRM,-signal.SIGXCPU,72):
                            data={'error':'[deadline] 超出总时限' if job.expiry==end else '[timeout] 超出单窗时限'}
                        else:data={'error':f'进程异常退出 {code}'}
                    else:
                        count=job.progress.value
                        if count!=job.count:
                            job.count=count;job.changed=now
                        if now>=end:reason='[deadline] 超出总时限'
                        elif now>=job.expiry:reason='[timeout] 超出单窗时限'
                        elif count==0 and now-job.changed>=STARTUP_SECONDS:
                            reason=f'[startup] 启动 {STARTUP_SECONDS:g} 秒未到首次 PWM 回调'
                        elif count>0 and now-job.changed>=STALL_SECONDS:
                            reason=f'[stall] {STALL_SECONDS:g} 秒内 PWM 未推进，已到 {count}/{t["cycles"]} 拍'
                        elif count<0 and now-job.changed>=STARTUP_SECONDS:
                            reason=f'[postprocess] 测量处理超过 {STARTUP_SECONDS:g} 秒'
                        else:continue
                        usage=stop(pid)
                        data={'error':reason}
                    del live[pid]
                    free.add(job.cpu)
                    finished=True
                    if 'result' in data:
                        ans=data['result']
                        m=ans['summary']
                        m['step_check']=dict(status='not_required')
                        results[name]=ans
                        if completed:completed(name,ans)
                        print(f"[{len(results)}/{total or len(seen)}] {name} {ans['summary']['solver_seconds']:.1f} s",flush=True)
                    else:
                        reason=data.get('error','计算中断')
                        fail(name,reason if reason.startswith('[') else '[worker] '+reason,job)
                    record_time(job,data,usage)
                if not finished:time.sleep(min(.08,max(0.,end-time.monotonic())))
        finally:
            for pid in live:
                try:stop(pid)
                except ChildProcessError:pass
    if problems and failed is None:
        if OUT.is_dir():dump(OUT/'review.json',problems)
        raise Unsettled('未生成有效窗口，运行日志 '+str(problems)[:1000])
    return results
