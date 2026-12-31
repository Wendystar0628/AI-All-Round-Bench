"""Local board fixtures. Physics is shared by the public tester and the sealed run."""
import time
from formal import Incomplete, Unsettled, read_json, dump
CASES={'DFM':'testability','RAILS':'rails','EDGE':'edge','FAULTS':'faults'}
TESTS=(*CASES,'FAULTS_QUICK','BOARD')

def cutoff(deadline,seconds):
    end=time.monotonic()+seconds
    return end if deadline is None else min(end,deadline)

def remaining(deadline,seconds,*,fixed=False):
    """ngspice accepts a reduced timeout. PEEC has fixed 20/30 s calls."""
    if deadline is None:return seconds
    left=deadline-time.monotonic()
    if left<=0 or (fixed and left<seconds):
        raise Unsettled('[deadline] 夹具剩余时间不足')
    return min(left,seconds)

def measure(d,cu,out,case='BOARD',deadline=None,fault_fixture=None,*,fine=False,stages=None):
    keys=list(CASES) if case=='BOARD' else [case.removesuffix('_QUICK')]
    if stages is not None:keys=list(stages)
    board={};supply=None;switching=None
    for key in keys:
        label=CASES[key]
        start=time.monotonic()
        if key=='DFM':
            import testability
            item=testability.evaluate(d,cu,out)
        elif key=='EDGE':
            import edgecheck
            item=edgecheck.evaluate(d,cu,out,rails=supply,deadline=deadline)
        elif key=='RAILS':
            import rails
            item=rails.evaluate(d,cu,out,deadline=deadline)
        else:
            import faults
            item=faults.evaluate(d,cu,out,quick=case=='FAULTS_QUICK',deadline=deadline,
                                 fault_fixture=fault_fixture,fine=fine)
        if (type(item.get('passed')) is not bool or not item.get('summary') or item.get('detail')!=label+'.json'):
            raise Incomplete(key+' 记录不完整')
        path=out/item['detail']
        detail=read_json(path)
        if not isinstance(detail,dict) or not detail:raise Incomplete(key+' 缺少逐项实测')
        if key=='RAILS':supply=detail
        if key=='EDGE':
            from criteria import calibration_pending
            switching=detail['switching']
            if calibration_pending(detail['rows']):cu['calibration_pending']=True
        item=dict(item,seconds=time.monotonic()-start)
        board[label]=item
        print(key,item['summary'],flush=True)
    if case=='BOARD' and stages is None:dump(out/'board.json',board)
    if switching is not None:cu['switching']=switching
    return board
