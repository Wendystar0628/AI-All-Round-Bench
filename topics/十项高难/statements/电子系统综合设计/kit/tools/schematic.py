"""Schematic-only closed-loop tests. The host can verify receipts without the solver."""
import math
from statistics import fmean
from pathlib import Path
import json

SCHEMA = 'KJ-schematic'
PHASES = 'UVW'


def _plan(cases):
    tests = cases['tests']
    if (len(tests) != 2 or len({t['id'] for t in tests}) != len(tests)
            or {t['target'] for t in tests} != {-27, 27}):
        raise ValueError('原理图试验需独立的正反带载记录')
    if 'limits' in cases:
        targets=cases['limits']['tracking_full']
        if (not isinstance(targets,dict) or targets.keys()!={t['id'] for t in tests}
                or any(type(x) not in (int,float) or not 0<x<=1 for x in targets.values())):
            raise ValueError('原理图短测逐窗响应目标无效')
    for t in tests:
        if (t['cycles'] != 32 or t['window'] != 18 or t['bus'] not in (42,48,54)
                or not 25 <= t['initial'] <= 45 or t['target'] != 9*t['speed']
                or t['schedule'] != [[0,0],[.0007,t['target']]]
                or any(t[k] != 0 for k in ('mismatch','tolerance','adc_gain','lsb','jitter'))):
            raise ValueError('原理图试验条件异常')
    return tests


def _row(test, m):
    # Only the actual phase switches are considered, never a braking/auxiliary FET.
    active = sorted({phase for r in m['stress'].values() if r.get('switches',0)
                     for phase in r.get('motor_phases',())})
    fields = ('id','cycles','request_Nm','actual_Nm','tracking','enable_fraction',
              'adc_ok_fraction','missed','bus_feedback_V','bus_V','bus_abs_error_V',
              'bus_ok','overlimits','solver_seconds','mesh')
    phases = ('phase_bias_A','phase_sample_p99_A','phase_use_p99_A')
    return dict({k:m[k] for k in fields}, **{k:m['metrology'][k] for k in phases},
                active_phases=active, target_Nm=test['target'],coverage=m['coverage'])


def _qualities(rows, limits):
    def unit(x):
        return max(0.,min(1.,x))
    def precision(error, limit):
        return limit/max(limit,abs(error))
    def quality(row):
        full=limits['tracking_full'][row['id']]
        output=unit(min(row['tracking']/full,row['enable_fraction'],
                        (row['actual_Nm']/row['target_Nm'])/full))
        active=len(row['active_phases'])/3.
        if not active or not output:
            return 0.,0.,0.
        # Prevent a silent current chain earning precision credit at zero output.
        loaded=min(output,row['adc_ok_fraction'])
        sensing=loaded*fmean(precision(x,limits[key]) for name,key in (
            ('phase_bias_A','bias_A'),('phase_sample_p99_A','sample_A'),
            ('phase_use_p99_A','use_A')) for x in row[name])
        bus=precision(row['bus_abs_error_V'],limits['bus_error_V']) if row['bus_ok'] else 0.
        drive=output*active*bus if not row['overlimits'] else 0.
        return output,sensing,drive
    values=[quality(row) for row in rows]
    keys=('output','sensing','drive')
    if not values:raise ValueError('原理图短测无记录')
    return dict(zip(keys,map(fmean,zip(*values))))


def _review(report,tests):
    return dict(design_id=report['design_id'],tests=tests,missing=report['missing'])


def verify(report, cases, directory=None, *, schema=SCHEMA):
    """Validate the official schedule, individual observations and derived qualities."""
    if (report['schema'] != schema or report['board_checked'] is not False
            or report['priced'] is not False or report.get('erc')!=report.get('scope')
            or not 0 <= report['scope'] <= 1):
        raise ValueError('原理图回执或电气覆盖不符')
    tests=_plan(cases)
    rows=report['cases']
    if type(rows) is not list:raise ValueError('原理图短测结果应为逐窗列表')
    missing=report.get('missing',{})
    if (not isinstance(missing,dict) or set(missing)-{t['id'] for t in tests}
            or any(not isinstance(reason,str) or not reason.strip() for reason in missing.values())):
        raise ValueError('原理图缺测编号或原因异常')
    if missing or 'measured_count' in report:
        if type(report.get('measured_count')) is not int or report['measured_count']!=len(rows):
            raise ValueError('原理图实测数量与逐窗记录不符')
    measured=[t for t in tests if t['id'] not in missing]
    for t,r in zip(measured,rows,strict=True):
        if (r['id']!=t['id'] or r['target_Nm']!=t['target'] or r['cycles']!=t['cycles']
                or not math.isclose(r['request_Nm'],t['target'],abs_tol=1.e-8)
                or not 0<=r['missed']<t['cycles'] or type(r['bus_ok']) is not bool
                or type(r['overlimits']) is not list
                or r['active_phases']!=sorted(set(PHASES).intersection(r['active_phases']))):
            raise ValueError('原理图短测条件或响应异常')
        for k in ('tracking','adc_ok_fraction','enable_fraction','coverage'):
            if not 0<=r[k]<=1:
                raise ValueError('原理图短测有效比例异常')
        for k in ('phase_bias_A','phase_sample_p99_A','phase_use_p99_A'):
            if len(r[k])!=3 or not all(math.isfinite(x) for x in r[k]):
                raise ValueError('原理图三相采样记录异常')
        for k in ('bus_feedback_V','bus_abs_error_V','actual_Nm','bus_V','solver_seconds'):
            if not math.isfinite(r[k]):
                raise ValueError('原理图记录含非有限值')
        if directory is not None:
            path=Path(directory)/'schematic'/'measurements'/(t['id']+'.json')
            m=json.loads(path.read_bytes())['summary']
            if _row(t,m)!=r:
                raise ValueError('原理图回执与逐窗记录不符')
            step=m.get('step_check')
            if missing and (not isinstance(step,dict) or step.get('status') not in ('confirmed','not_required')):
                raise ValueError('原理图部分回执包含未确认的测量')
    if directory is not None:
        path=Path(directory)/'schematic'
        check=json.loads((path/'check.json').read_bytes())
        if (json.loads((path/'delivery.json').read_bytes())['counts']!=report['drawing']
                or check['design_id']!=report['design_id'] or check['erc_errors']!=0
                or check['electrical_scope']!=report['scope']):
            raise ValueError('原理图交付记录或版本不符')
        if missing:
            if json.loads((path/'review.json').read_bytes())!=_review(report,tests):
                raise ValueError('原理图缺测记录与工况或回执不符')
            for name in missing:
                src=path/'measurements'/(name+'.json')
                if src.exists() and 'coverage' in json.loads(src.read_bytes())['summary']:
                    raise ValueError('原理图已完成记录不能同时标为缺测')
    if missing:
        if 'quality' in report:raise ValueError('缺测的原理图不得汇总质量')
        return None
    qualities=_qualities(rows,cases['limits'])
    actual=report.get('quality')
    if (type(actual) is not dict or actual.keys()!=qualities.keys()
            or any(type(actual[k]) not in (float,int)
                   or not math.isclose(actual[k],v,abs_tol=1.e-12,rel_tol=0.)
                   for k,v in qualities.items())):
        raise ValueError('原理图短测质量复算不符')
    return actual


def measure(cat,cases=None,deadline=None,fine=False):
    from formal import BASE,OUT,Incomplete,Unsettled,dump,read_json
    from campaign import Campaign
    from measurements import tracked
    from prototype import circuit
    public=cases is None
    if public:
        cases=read_json(BASE/'cases/schematic.json')
    tests=_plan(cases)
    folder=OUT/'schematic'
    folder.mkdir(exist_ok=True)
    path=OUT/'schematic.json'
    path.unlink(missing_ok=True)
    (folder/'review.json').unlink(missing_ok=True)
    d,cu=circuit(cat,out=folder,scope='SCHEMATIC')
    session=Campaign(d,cu,fine=fine,public=public,out=folder,workers=2,deadline=deadline)
    # A new invocation must not reuse an earlier trace.
    for t in tests:
        for suffix in ('.json','.csv.gz'):
            (session.log/(t['id']+suffix)).unlink(missing_ok=True)
    session.sweep([(t,None) for t in tests],require_all=False)
    ids={t['id'] for t in tests}
    if (session.results.keys()&session.missing.keys() or
            (session.results.keys()|session.missing.keys())-ids):
        raise Incomplete('原理图短测结果与缺测记录冲突')
    missing={}
    rows=[]
    for t in tests:
        name=t['id']
        if name not in session.results:
            missing[name]=session.missing.get(name,'[missing] 未收到原理图短测结果')
            continue
        result=session.results[name]
        m=result['summary']
        if m['id']!=name:
            raise Incomplete('原理图短测记录错位')
        try:
            m['coverage']=tracked(result,t['window'])
        except Unsettled as exc:
            # The existing raw record remains available for numerical review.
            missing[name]='[numerical] '+str(exc)
            continue
        # Campaign.sweep persists summaries before the coverage is measured.
        dump(session.log/(t['id']+'.json'),dict(summary=m,heat_W=result['heat']))
        rows.append(_row(t,m))
    report=dict(schema=SCHEMA,board_checked=False,priced=False,design_id=d.design_id,
                drawing=d.drawing,scope=d.scope,erc=d.scope,cases=rows)
    if missing:
        report.update(missing=missing,measured_count=len(rows))
        dump(folder/'review.json',_review(report,tests))
    if not public:
        if not missing:report['quality']=_qualities(rows,cases['limits'])
        verify(report,cases,OUT)
    dump(path,report)
    return report
