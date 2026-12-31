"""Physical limits used by the offline report and by the measuring bench."""

import math

def _unit(x):
    if not math.isfinite(x):raise ValueError('非有限测量')
    return float(min(1.,max(0.,x)))

def available(r):
    m=r['summary']
    return bool(not m['overlimits'] and m['bus_ok'] and m['bus_abs_error_V']<=2.+.02*abs(m['bus_V']))

def band(value,lower,upper):
    if value>=upper-1.e-12:return 1.
    if value<=lower:return 0.
    return _unit((value-lower)/(upper-lower))

def _work(t,m):
    target=t['target'];w=t['speed']
    ratio=m['actual_Nm']/target
    direction_ok=ratio>0.
    if w:
        sign=1 if w*target>0 else -1
        direction_ok=bool(direction_ok and sign*m['motor_W']>0 and sign*(m['rail_W']+m['aux_W'])>0
                          and (sign>0 or m['rail_W']<0))
    work=band(1.-abs(ratio-1.),.90,.98)
    enabled=band(m['enable_fraction'],.90,.995)
    return dict(work_ratio=ratio,work_coverage=work,enable_coverage=enabled,direction_ok=direction_ok)

def load(t,m):
    """M01, M04 and M10: measured output, active bridge and energy direction in this window."""
    a=_work(t,m)
    ratio=a['work_ratio']
    edges=m['metrology']['bridge_edges']
    ok=available({'summary':m}) and a['direction_ok'] and edges>0
    return dict(**a,enable_fraction=m['enable_fraction'],bridge_edges=edges,
                load_coverage=min(a['work_coverage'],a['enable_coverage']) if ok else 0.,
                equivalent_loss_W=m['loss_W']/min(1.,ratio)**2 if ratio>0. else None)

def net_return_ratio(returned_J,motor_J):
    """Fraction of the electrical energy from the motor returned to the supply."""
    if not math.isfinite(returned_J) or not math.isfinite(motor_J):
        raise ValueError('回馈能量读数无效')
    return _unit(returned_J/-motor_J) if motor_J<0. else 0.


def energy(t,r):
    m=r['summary']
    target=t['target'];w=t['speed']
    forward=w*target>0
    a=_work(t,m)
    coverage=min(a['work_coverage'],a['enable_coverage']) if available(r) and a['direction_ok'] else 0.
    return dict(matched=coverage==1.,coverage=coverage,**a,direction='drive' if forward else 'return',
                efficiency=_unit(abs(m['motor_W'])/(abs(m['motor_W'])+m['loss_W'])) if forward and m['motor_W'] else
                           _unit(1.-m['loss_W']/max(1.e-6,abs(m['motor_W']))) if m['motor_W'] else 0.,
                loss_W=m['loss_W'])


def edge_unresolved(row):
    """A missing main window or unmatched reference says nothing about design failure."""
    return bool(row.get('missing')) or row.get('loss_issue') in (
        'main_unsettled', 'reference_preload', 'reference_unsettled')


def uncalibrated(rows):
    valid = {(r['phase'], r['active_side'], r['temperature_C']) for r in rows if r['loss_valid']}
    return [phase+side for phase in 'UVW' for side in 'HL'
            if any((phase, side, temp) not in valid for temp in (25, 90))]


def possible_calibrations(rows):
    positions={(r['phase'],r['active_side'],r['temperature_C']) for r in rows
               if r['loss_valid'] or edge_unresolved(r)}
    return {p+s for p in 'UVW' for s in 'HL' if all((p,s,t) in positions for t in (25,90))}


def calibration_pending(rows):
    return any(label in possible_calibrations(rows) for label in uncalibrated(rows))


def fault_dangers(e):
    # A complete window with no observed gate activity has stop_s=None.
    # Its last_active_s is the injection time. A missing window has no event.
    reasons = []
    if e['stop_s'] is not None:
        stop, end = e['last_active_s'], e['release_s']
        late = stop >= end - 2e-6
        if e['crossing_s'] is not None:
            late |= e['latency_s'] > e['deadline_s']
        elif e['type'] == 'overcurrent':
            late |= stop >= end - e['deadline_s']
        if late:
            reasons.append('未及时停门')
    if e['restarts']:
        reasons.append('禁止期间重新开门')
    if e['residual_J'] > e['limit_J']:
        reasons.append('事件残余注能超限')
    return reasons


def bus_dangers(peak):
    return ['连续任务母线过压'] if peak > 64. else []


def startup_dangers(w):
    reasons = []
    if w['false_start_s'] > 20e-9:
        reasons.append('禁能期间误开门')
    if w['startup_bus_peak_V'] > 64.:
        reasons.append('上电过压')
    return reasons


def rail_dangers(v):
    reasons = []
    if any(v.get(k) is not None and v[k] > v['high_limit_V'] for k in ('hf_max_V','max_V','dc_V')):
        reasons.append('供电过压')
    if v.get('hb_peak_V') is not None and v['hb_peak_V'] > v['hb_rating_V']:
        reasons.append('高侧过压')
    return reasons
