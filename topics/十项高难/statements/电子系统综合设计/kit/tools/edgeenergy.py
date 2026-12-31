"""Couple paired switching measurements back to the main electrical and thermal ledger."""
from collections import defaultdict
import numpy as np
from formal import Unsettled
from spice import T


def losses(switching, temperatures, currents, vbus, *, activity):
    """Additional irreversible watts for each part and PWM period.

    The active turn-on arm is selected by the sign of phase current. Each
    template already includes the complementary arm; never add a second event
    for the opposite side of the same period.
    """
    if not switching:
        return {}
    iabc=np.asarray(currents,dtype=float)
    bus=np.asarray(vbus,dtype=float)
    if bus.ndim!=1 or iabc.shape!=(3,bus.size):
        raise Unsettled('换流校准拍数不一致')
    out=defaultdict(lambda:np.zeros_like(bus))
    curves=defaultdict(dict)
    for entry in switching:
        phase='UVW'.index(entry['phase'])
        side=entry['active_side']
        curves[phase,side][entry['temperature_C']]=entry
    for (phase,side),ends in curves.items():
        # Missing main windows have no waveform, current or template.
        # Do not extrapolate one temperature across a missing endpoint.
        if 25. not in ends or 90. not in ends:continue
        cold,hot=(ends[temp] for temp in (25.,90.))
        if not cold['valid'] or not hot['valid']:
            continue
        if not 30.<=cold['pre_A']<=46. or not 30.<=hot['pre_A']<=46.:
            raise Unsettled('换流校准预载超出区间')
        amps=np.maximum(0.,iabc[phase]*(1 if side=='H' else -1))
        driven=cold['driven']
        if not driven or set(driven)!=set(hot['driven']) or any(
                r not in activity or np.shape(activity[r])!=bus.shape for r in driven):
            raise Unsettled('换流校准与实测桥臂记录不匹配')
        enabled=np.logical_or.reduce([activity[r] for r in driven])
        # One paired transfer per active PWM period. A clamped, inhibited, or
        # non-switching phase is not a switching event. No reverse battery credit.
        scale=enabled*amps*np.maximum(0.,bus)*(1.e-6/(48.*T))
        for ref in cold['extra_uJ']:
            temp=temperatures.get(ref,25.) if hasattr(temperatures,'get') else temperatures
            ratio=np.clip((float(temp)-25.)/65.,0.,1.)
            extra=(1-ratio)*cold['extra_uJ'][ref]/cold['pre_A']+ratio*hot['extra_uJ'][ref]/hot['pre_A']
            if not np.isfinite(extra) or extra<0.:
                raise Unsettled('换流校准差额非法')
            out[ref]+=scale*extra
    return dict(out)
