"""Shared observations for the electrical test windows."""
from formal import *
import math,numpy as np
from spice import T
from criteria import available,band
def unit(x):
    if not math.isfinite(x):raise Unsettled('非有限测量')
    return float(min(1.,max(0.,x)))
def avg(x):
    xs=list(x)
    return float(math.fsum(xs)/len(xs))
def service(r,a,b=None,width=20):
    # A disabled tick remains in the denominator.
    if not available(r):return 0.
    return tracking(np.asarray(r['torque'][a:b]),np.asarray(r['request'][a:b]),np.asarray(r['valid'][a:b]),width)

def tracking(x,y,ok,width):
    if not len(x):raise Incomplete('空服务窗')
    group=np.arange(0,len(x),width)
    counts=np.diff(np.r_[group,len(x)])
    target=np.add.reduceat(y,group)/counts
    actual=np.add.reduceat(x,group)/counts
    cover=np.add.reduceat(ok.astype(float),group)/counts
    q=np.clip(1-abs(target-actual)/np.maximum(.25,abs(target)),0.,1.)
    return unit(np.dot(q*cover,counts)/len(x))
def tracked(r,a,b=None):
    # Never grant even the 2% tolerance to a missing cycle.
    return min(unit(service(r,a,b)/.98),unit(np.mean(r['valid'][a:b])))

def pair(t,normal,abnormal):
    from sensing2 import paired_exposure
    f=dict(abnormal['summary']['fault'])
    f.update(paired_exposure(f,normal['protection_trace'],abnormal['protection_trace']))
    a,b,n=t['watch_start'],t['watch_end'],t['cycles']
    if not 0<=a<b<n:raise Incomplete('正常保护对照缺少观察段或尾段')
    if any(len(normal[k])!=n for k in ('request','torque','valid','fault_n')):
        raise Incomplete('正常保护对照记录与规定拍数不符')
    span=service(normal,a,b,5)
    tail=service(normal,b,n,5)
    response=reference_response(normal['request'])
    ref=tracking(response[a:b],np.asarray(normal['request'][a:b]),np.ones(b-a),5)
    fault=float(min(normal['fault_n'][a:b]))
    tail_fault=float(min(normal['fault_n'][b:n]))
    valid=all(normal['valid'][a:b])
    tail_valid=all(normal['valid'][b:n])
    stop=not (valid and tail_valid and fault>=2. and tail_fault>=2.)
    active=bool(available(normal) and min(span,tail)>=.9 and not stop)
    limits=abnormal['summary']['overlimits']
    yes=bool(f['passed'] and active and not limits)
    energy_valid=bool(f['physical_ok'] and active and not limits)
    return dict(passed=yes,normal_quality=span,normal_tail_quality=tail,
                normal_fault_min_V=fault,normal_tail_fault_min_V=tail_fault,
                normal_valid=valid,normal_tail_valid=tail_valid,reference_quality=ref,
                normal_pass=active,false_trip=stop,energy_valid=energy_valid,event=f)

def reference_response(command):
    # One command hold plus one ADC/PWM transfer. The 1 kHz bandwidth
    # is the fixed controller's, never fitted to a submitted board.
    from scipy.signal import lfilter
    a=math.exp(-T*2*math.pi*1000)
    return lfilter([0.,0.,1.-a],[1.,-a],np.asarray(command,dtype=float))

def zero_lag_s(cmd,torque,valid,sign):
    """Signed delay between command and first confirmed torque crossing."""
    command=np.asarray(cmd)*sign
    actual=np.asarray(torque)*sign
    ok=np.asarray(valid,dtype=bool)
    if command.ndim!=1 or command.shape!=actual.shape or actual.shape!=ok.shape:
        raise Incomplete('换向采样长度不一致')
    def crossing(samples,i):
        left,right=samples[i],samples[i+1]
        return i+float(-left/(right-left))
    reference=np.flatnonzero((command[:-1]<0.) & (command[1:]>=0.))
    if not len(reference):raise Incomplete('换向指令未向目标侧过零')
    # Interpolate only across adjacent valid samples. A second consecutive
    # sample on the destination side confirms the first without delaying it.
    hits=np.flatnonzero((actual[:-2]<0.) & (actual[1:-1]>=0.) & (actual[2:]>=0.)
                       & ok[:-2] & ok[1:-1] & ok[2:])
    if not len(hits):return None
    return float((crossing(actual,hits[0])-crossing(command,reference[0]))*T)

def boundary(t,r):
    a,b=t['out_slice'];c,d=t['in_slice']
    if not 0<a<b<c<d<=len(r['torque']):raise Incomplete('换向窗口错误')
    # Normalize by the platform amplitude even where the instantaneous setpoint is zero.
    amp=abs(t['target'])
    y=np.asarray(r['torque'][b:c]);cmd=np.asarray(r['request'][b:c])
    if not len(y) or not amp or cmd[0]*cmd[-1]>=0:raise Incomplete('换向指令未过零')
    valid=np.asarray(r['valid'][b:c],bool)
    cover=float(np.mean(valid)) if available(r) else 0.
    iae=float(np.mean(abs(y-cmd))/amp)
    expected=reference_response(r['request'])[b:c]
    reference_error=float(np.mean(abs(expected-cmd))/amp)
    sign=math.copysign(1.,t['target'])
    delay=zero_lag_s(cmd,y,valid,sign)
    coverage=min(band(min(service(r,a,b),service(r,c,d)),.50,.90),
                 band(r['summary']['enable_fraction'],.90,.99))
    lag=np.percentile(np.abs(r['use_error'][b:c]),95,axis=0)
    valid_read=min(coverage,cover,float(np.mean(r['sample_valid'][b:c])))
    return dict(coverage=cover,valid_read=valid_read,mae_ratio=iae,reference_error=reference_error,
                zero_lag_s=delay,late_p95_A=lag.tolist())

def impulse(g,t,r,*,segments=False):
    i=g['pulse_start'];j=g['flat_start']
    base=abs(g['tests'][0]['target'])
    sign=math.copysign(1.,t['target'])
    cmd=np.asarray(r['request'])*sign
    torque=np.asarray(r['torque'])*sign
    desired=np.maximum(0.,cmd-base)
    valid=np.asarray(r['valid'])
    delivered=np.maximum(0.,desired-np.abs(torque-cmd))*valid
    # Keep the entire measured transient (including the start of the flat
    # top). Only unobserved time is extended from the final settled window.
    rest=g['duration']-(len(cmd)-i)*T
    if not (0<i<j<=t['window']<len(cmd) and rest>0):raise Incomplete('冲击积分窗口错误')
    values=np.stack((desired,delivered,desired*valid))
    if not available(r):values[1:]=0.
    totals=T*values[:,i:].sum(axis=1)+rest*values[:,t['window']:].mean(axis=1)
    want,got,covered=map(float,totals)
    baseline=band(service(r,i-20,i),.50,.90)
    credit=min(unit(got/(.97*want)),unit(covered/want))
    result=dict(target_Nms=want,delivered_Nms=got,base_factor=baseline,progress=baseline*credit)
    if not segments:return result
    blocks=[]
    for v in r['scan_heat']:
        if v['start']<i:continue
        blocks.append(T*values[1:,v['start']:v['end']].sum(axis=1))
    blocks.append(rest*values[1:,t['window']:].mean(axis=1))
    if not np.allclose(np.sum(blocks,axis=0),totals[1:]):raise Incomplete('冲击热步与转矩积分不一致')
    return result,blocks
