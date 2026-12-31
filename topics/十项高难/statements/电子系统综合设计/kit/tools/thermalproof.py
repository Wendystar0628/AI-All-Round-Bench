"""Portable arithmetic checks on a thermal solver's recorded certificate."""
import math

METHOD='steady_dual_lower_bound_v1'
_numbers={
    'air_C','sink_C','limit_C','max_limit_C','loss_W','heat_W','balance_W',
    'floor_W','weighted_heat_K','weighted_boundary_K','max_weight_K_W',
    'residual_l1','roundoff_K','lower_bound_C',
}
_fields=_numbers | {
    'group_id','window_id','stage','method','ref','node','grid_nodes',
    'step_status','converged','within_limits',
}

def lower_bound(e):
    low=min(e['air_C'],e['sink_C'])
    # Spend the entire permitted port-power discrepancy at the most
    # thermally sensitive node, even if the measured discrepancy is smaller.
    tol=max(.01,.005*abs(e['loss_W']))
    return math.fsum((low,e['weighted_heat_K'],e['weighted_boundary_K'],
        -e['max_weight_K_W']*tol,-e['residual_l1']*(e['max_limit_C']-low),-e['roundoff_K']))

def validate_evidence(e):
    """Check schema and inequality. Reproducing the weights requires the source PCB."""
    if type(e) is not dict or e.keys()!=_fields:return False
    if any(type(e[k]) is not str or not e[k].strip()
           for k in ('group_id','window_id','stage','method','ref','step_status')):return False
    if e['method']!=METHOD or e['stage']!=e['window_id']+'.steady':return False
    if e['within_limits'] is not False or e['converged'] is not False:return False
    if e['step_status'] not in ('confirmed','not_required'):return False
    if any(type(e[k]) is not int for k in ('node','grid_nodes')):return False
    if not 0<=e['node']<e['grid_nodes']:return False
    try:
        if any(type(e[k]) not in (int,float) or not math.isfinite(e[k]) for k in _numbers):return False
        lo=min(e['air_C'],e['sink_C'])
        if not lo<e['limit_C']<=e['max_limit_C']:return False
        if e['ref']=='PCB' and e['limit_C']!=130.:return False
        if not 0.<e['floor_W']<=e['heat_W'] or e['loss_W']<=0.:return False
        tol=max(.01,.005*e['loss_W'])
        if max(abs(e['balance_W']),abs(e['heat_W']-e['loss_W']))>tol:return False
        if e['max_weight_K_W']<=0. or e['roundoff_K']<1.e-7 or e['residual_l1']<0.:return False
        if not 0.<e['weighted_heat_K']<=e['max_weight_K_W']*e['floor_W']+e['roundoff_K']:return False
        span=abs(e['air_C']-e['sink_C'])
        if not 0.<=e['weighted_boundary_K']<=span*(1.+e['residual_l1'])+e['roundoff_K']:return False
        value=lower_bound(e)
        return (math.isclose(value,e['lower_bound_C'],rel_tol=0.,abs_tol=1.e-9)
                and min(value,e['lower_bound_C'])>e['limit_C']+1.e-7)
    except (ValueError,OverflowError):
        return False
