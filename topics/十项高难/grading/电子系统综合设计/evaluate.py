"""One measurement campaign for the circuit, board performance and value."""
import os,sys,traceback,time,subprocess
from formal import *
from points import assess_board,blocked_score,score,COLD_RUNS,FAMILIES
from engine import inspect_answer
from costing import calculate,component_floor
from copper import extract
from recording import MeasuredCampaign

def plan(root):
    cases=[read_json(f) for f in sorted(root.glob('*.json'))]
    index=read_csv(root/'index.csv')
    ids=[r['test'] for r in index]
    actual=[t['id'] for g in cases for t in g['tests']]
    if len(set(ids))!=len(ids) or sorted(ids)!=sorted(actual):raise Incomplete('裁判工况索引有误')
    if len(cases)!=sum(FAMILIES.values()) or len(actual)!=COLD_RUNS:raise Incomplete('裁判组不完整')
    return cases
def publish(payload):
    dest=OUT/'result.json'
    tmp=dest.with_suffix('.tmp')
    dump(tmp,payload)
    tmp.replace(dest)
    print(payload.get('summary',payload.get('pending','')),flush=True)
def schematic_job(deadline):
    import schematic
    try:
        schematic.measure(Catalog(),read_json('/judge/schematic_cases.json'),deadline=deadline)
    except Invalid as exc:
        dump(OUT/'schematic_invalid.json',dict(kind='design',reason=str(exc)))
    except Exception as exc:
        traceback.print_exc()
        dump(OUT/'schematic_pending.json',dict(reason=f'{type(exc).__name__} {exc}'))

def prepare(cat,deadline):
    # Separate working directories. Schematic tests do not use routed copper.
    for name in ('schematic.json','schematic_pending.json','schematic_invalid.json',
                 'structure.json','delivery.json','check.json','drc.json','erc.json','design_invalid.json'):
        (OUT/name).unlink(missing_ok=True)
    stage=time.monotonic()
    job=subprocess.Popen([sys.executable,'-B',__file__,'schematic'])
    reason=''
    try:
        try:
            # The schematic job already verifies its drawing. Board handoff
            # exports belong to check.py / pack.py and do not affect scoring.
            d=inspect_answer(cat,delivery=False,partial=True)
        except Invalid as exc:
            if (OUT/'structure.json').is_file():
                raise Incomplete(f'静态检查后交付提取失败 {exc}') from exc
            d=None
            reason=str(exc)
            dump(OUT/'design_invalid.json',dict(kind='design',reason=reason))
        if job.wait(timeout=max(1.,deadline-time.monotonic())):
            raise Incomplete('原理图试验进程未正常结束')
    finally:
        if job.poll() is None:job.kill();job.wait()
    if (OUT/'schematic_pending.json').is_file():
        raise Incomplete(read_json(OUT/'schematic_pending.json')['reason'])
    if (OUT/'schematic_invalid.json').is_file():
        schematic=None
        reason=' / '.join(filter(None,(reason,read_json(OUT/'schematic_invalid.json')['reason'])))
    else:
        schematic=read_json(OUT/'schematic.json')
    if d is not None:
        dump(OUT/'structure.json',d.structure)
    print('入场与原理图 %.2f s'%(time.monotonic()-stage),flush=True)
    return d,schematic,reason

def independent_readings(cases,session,readings):
    """A verified thermal cutout does not invalidate independent records."""
    from mission import partial_signals
    done={r['id'] for r in readings}
    signals={}
    for g in cases:
        if g['id'] in done or g['family'] not in ('M01','M04'):continue
        signals.update((v['id'],v) for v in partial_signals(session,g))
    return dict(group_missing=session.group_missing,signals=signals,proven=session.proven,
                pairs={k:v for k,v in session.pairs.items() if k not in done},
                thermal_limits=list(session.thermal_limits.values()))

def grade(deadline):
    cat=Catalog()
    if abs(component_floor(cat)-cat.batch['floor_cny'])>1.e-8:raise Incomplete('成本下界与工艺不匹配')
    cases=plan(Path('/judge/cases'))
    d,schematic,why=prepare(cat,deadline)
    timing=dict(start=start,admission_end=time.monotonic())
    dump(OUT/'stages.json',timing)
    if d is None:return blocked_score(None,schematic,why)
    if d.structure['blocked']:
        return blocked_score(d.structure,schematic,d.structure['reason'])
    cu=extract(d)
    timing['copper_end']=time.monotonic()
    table(OUT/'copper.csv',cu['summary'],['net','ports','reference','max_to_reference_mohm','projection'])
    from boardtests import measure
    session=MeasuredCampaign(d,cu,deadline=deadline,fixture=read_json('/judge/fault_fixture.json'))
    with session.calibration.running() as calibration:
        cost=calculate(d,OUT)
        publish_meta=dict(d.status(),delivery_exported=False,
                          triangles=cu['triangles'],resistive_links=len(cu['links']),unit_cny=cost['unit_cny'])
        dump(OUT/'check.json',publish_meta)
        board=measure(d,cu,OUT,stages=('DFM',))
        timing['fixture_end']=time.monotonic()
        print('主窗、校准与故障联合调度',session.workers,'路，剩余 %.2f s'%(deadline-time.monotonic()),flush=True)
        readings=session.collect(cases)
    timing['measure_end']=time.monotonic()
    dump(OUT/'stages.json',timing)
    board.update(calibration.board)
    dump(OUT/'windows.json',readings)
    dump(OUT/'missing.json',session.missing)
    dump(OUT/'group_missing.json',session.group_missing)
    board['faults']=session.fault_item
    board=assess_board(board,OUT)
    known=independent_readings(cases,session,readings)
    report=score(readings,cost,cat.batch,cases,board,session.missing,known,
                 structure=d.structure,schematic=schematic)
    reports=[r['summary'] for name,r in session.results.items() if name not in session.missing]
    fields=['id','solver_seconds','cycles','request_Nm','target_Nm','actual_Nm','coverage',
            'loss_W','switching_W','raw_loss_W','rail_W','aux_W','motor_W','balance_W','motor_balance_W',
            'bus_delivered_A','bus_delivered_cycle','bus_return_A','bus_return_cycle',
            'full_bus_peak_V','full_bus_peak_cycle']
    table(OUT/'measurements.csv',({k:r[k] if k in r else r['metrology'][k] for k in fields}
                                for r in sorted(reports,key=lambda r:r['id'])),fields)
    if len(reports)!=report['metrics']['electrical_runs']:raise Incomplete('实测窗口数错误')
    report['metrics'].update(workers=session.workers,
        max_balance_W=max((abs(r['balance_W']) for r in reports),default=0.),
        max_motor_balance_W=max((abs(r['motor_balance_W']) for r in reports),default=0.))
    return report
if __name__=='__main__':
    start=time.monotonic()
    deadline=min(start+1130.,float(os.environ['KJ_DEADLINE']))
    if sys.argv[1:]==['schematic']:
        schematic_job(deadline)
        sys.exit(0)
    try:
        publish(dict(complete=False,score=None,pending='测量中'))
        for name in ('windows.json','review.json','missing.json','group_missing.json'):
            (OUT/name).unlink(missing_ok=True)
        report=grade(deadline)
        if report['complete'] and time.monotonic()>=deadline:raise Incomplete('超出判卷时限')
        report['metrics']['runtime_s']=time.monotonic()-start
        publish(report)
    except Exception as e:
        traceback.print_exc()
        publish(dict(complete=False,score=None,pending=f'{type(e).__name__} {e}',
                     metrics=dict(status='pending',runtime_s=time.monotonic()-start)))
