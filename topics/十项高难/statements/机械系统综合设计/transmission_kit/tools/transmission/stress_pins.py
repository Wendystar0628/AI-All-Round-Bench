"""Offset gear pins: measured end seats, local reactions and bending."""

from __future__ import annotations

from math import hypot
import numpy as np

from common.resolution import ASSEMBLY
from .kinematics_model import AXIS_TOL
from .loads_model import pin_groups as candidates
from .stress_connections import spline_region
from .stress_geometry import EPS, SectionModel, turned_extreme


def modulus(profiles, d):
    """Bending axis is perpendicular to transverse force d.

    Covariance here is the area integral of (p-c)(p-c)^T.  Its quadratic
    form in the force direction is the inertia *about the bending axis*.
    """
    length = hypot(*d)
    if length < 1e-12:
        raise ValueError("横向合力方向未确定")
    d = np.asarray(d, float) / length
    A = sum(p.area for p in profiles)
    if A <= 1e-10:
        raise ValueError("两支点之间未找到连续的轴销材料")
    c = sum(p.area*p.center for p in profiles)/A
    J = sum(float(d @ p.cov @ d) + p.area*((p.center-c)@d)**2 for p in profiles)
    dist = max(max(p.extreme(d)-c@d,p.extreme(-d)+c@d) for p in profiles)
    if J <= 0. or dist <= 0.:
        raise ValueError("轴销截面模量非正")
    return dict(W_mm3=float(J/dist), area_mm2=float(A), centroid_yz_mm=c,
                I_mm4=float(J), fiber_mm=float(dist))


def _pin_material(pieces, radius):
    # Disjoint carrier rims at a pin section carry no local bending.
    return [p for p in pieces if p.rmin < radius-EPS]


def _sections(model, radius):
    """Reuse measured pin sections across directions, speeds and gears."""
    cache = vars(model).setdefault("pin_sections", {})
    if radius not in cache:
        invariant, directional = [], []
        for layer in model.layers:
            a,b = layer.a,layer.b
            turn = turned_extreme(model,layer,a,b,1.,1.)
            if turn is not None:
                quotient,x,_,(jp,outer,area) = turn
                invariant.append(dict(W_mm3=.5/quotient,location_mm=x,area_mm2=area,
                                      centroid_yz_mm=[0.,0.],I_mm4=jp/2,fiber_mm=outer))
                continue
            choices = [((a+b)/2,layer.nominal)]
            if layer.varying:
                # One-sided shoulders and the centres of lateral oil holes.
                pad = min(ASSEMBLY, (b-a)/4)
                for x in (a+pad, b-pad, a, b):
                    if model.x0+EPS < x < model.x1-EPS:
                        choices.append((x,model.plane(x)))
            for x,profiles in choices:
                pieces = _pin_material(profiles,radius)
                if not pieces:
                    raise ValueError("轴销支承间无有效截面")
                if len(pieces) == 1 and not pieces[0].branches:
                    invariant.append(dict(modulus(pieces,[1.,0.]), location_mm=x))
                else:
                    directional.append((x,pieces))
        cache[radius] = min(invariant, key=lambda q:q["W_mm3"], default=None), directional
    return cache[radius]


def pin_bending(model, radius, vector, limit):
    """Use the resultant's own direction at this physical pose."""
    vector = np.asarray(vector, float)
    F = float(np.linalg.norm(vector))
    L = model.x1 - model.x0
    if not L > EPS or not np.isfinite(F) or vector.shape != (2,):
        raise ValueError("轴销跨度或局部横向合力未解")
    d = vector/F if F > 1e-10 else np.array([1.,0.])
    M = F*L/4
    worst, directional = _sections(model, radius)
    for x, pieces in directional:
        section = modulus(pieces,d)
        if worst is None or section["W_mm3"] < worst["W_mm3"]:
            worst = dict(section, location_mm=x)
    if not worst:
        raise ValueError("轴销支承间无有效截面")
    stress = M/worst["W_mm3"]
    result = dict(worst, ok=stress<=limit+1e-9, value=stress, max_value=limit,
                  span_mm=L, F_N=F, force_yz_N=vector, bending_Nmm=M, unresolved=False)
    if not result["ok"]:
        result["reason"] = "轴销弯曲应力超限"
    return result


def _end_candidates(ctx,p,o,r):
    """Use the midpoint of each measured transverse restraint on the pin."""
    for jid, m in ctx.mates.items():
        if not (m.get("ok") and jid in ctx.valid_joints and p in m.get("parts",())):
            continue
        kind = ctx.joints[jid].get("type")
        if kind not in ("weld","fixed","spline"):
            continue
        peer = next(q for q in m["parts"] if q != p)
        if kind == "spline":
            # Only the rigid joint certified by joints_fixed.fixed_spline
            # has bilateral stops and two transverse reaction stations.
            if (ctx.joints[jid].get("mode") == "fixed" and m.get("rigid")
                    and ctx.body_of.get(peer) == ctx.body_of[p]):
                center, _ = spline_region(ctx.gear[jid], m["parts"].index(p))
                if hypot(*(center[1:] - o[1:])) <= AXIS_TOL + 1e-9:
                    yield jid, peer, center[0], "spline"
            continue
        pilot = m.get("pilot")
        if pilot and abs(pilot["axis"][0])>.99999998 and (
                np.linalg.norm(np.subtract(np.asarray(pilot["origin"])[1:],o[1:]))<=.002+1e-9):
            yield jid, peer, (pilot["x0"]+pilot["x1"])/2, "pilot"
            continue
        if m.get("surface") == "cylinder":
            if (abs(m["axis"][0])>.99999998 and
                    np.linalg.norm(np.subtract(m["origin"][1:],o[1:])) <= .002+1e-9):
                yield jid,peer,(m["x0"]+m["x1"])/2,"cylinder"
            continue
        if abs(m["n"][0]) < .99999998:
            continue
        center = m["center"]
        offset = np.linalg.norm(np.subtract(center[1:],o[1:]))
        if offset <= r+m.get("max_r",0.)+EPS:
            yield jid,peer,center[0],"face"


def _integral(ctx,p,o,r,x0,x1):
    """Recognize a journal growing directly from a connected carrier web.

    A free cap alone is insufficient. The integrated end must run to the
    carrier axis, to another verified carrier seat, or to a fixed joint
    off the journal. At the adjoining slab it must enlarge continuously
    out of the measured journal surface.
    """
    adjacent = []
    for f in ctx.reg.features(p):
        if f.kind != "cylinder" or f.bore or abs(f.axis[0]) < .99999998:
            continue
        if abs(f.radius-r) > .02 or np.linalg.norm(f.p[1:]-o[1:]) > .002+EPS:
            continue
        lo,hi = sorted((f.p[0]+f.axis[0]*f.low, f.p[0]+f.axis[0]*f.high))
        if min(x1,hi)-max(x0,lo)>EPS:
            adjacent.extend([lo,hi])
    if not adjacent:
        return
    parent_axis = ctx.axes.get(ctx.body_of[p], [0.,0.,0.])
    offset = hypot(*np.subtract(parent_axis[1:],o[1:]))
    for x,sign in [(min(adjacent),-1),(max(adjacent),1)]:
        # A genuine finite web continues past the end shoulder.
        at = x+sign*ASSEMBLY
        try:
            probe = SectionModel(ctx.world[p],o,(at-ASSEMBLY/2,at+ASSEMBLY/2))
            for L in probe.layers:
                for q in L.nominal:
                    if q.rmin >= r or q.rmax <= r+EPS:
                        continue
                    anchor = q.rmax >= offset-EPS and offset>r
                    for jid,m in ctx.mates.items():
                        if not m.get("ok") or p not in m.get("parts",()) or not m.get("rigid"):
                            continue
                        c = m.get("center")
                        if c and (c[0]-x)*sign>=-EPS and hypot(*np.subtract(c[1:],o[1:])) > r:
                            anchor = True
                    if anchor:
                        yield "integral", p, x, "web"
                        break
        except (ValueError,RuntimeError,IndexError):
            continue


def pin_seats(ctx,p,sids):
    rows = [ctx.support_data[s] for s in sids]
    axis = np.asarray(rows[0]["origin"],float)
    r = min(q["diameter"]/2 for q in rows)
    lo,hi = min(q["x0"] for q in rows),max(q["x1"] for q in rows)
    ends = list(_end_candidates(ctx,p,axis,r))
    def split():
        return ([q for q in ends if q[2] <= lo+1e-9], [q for q in ends if q[2]>=hi-1e-9])
    left,right = split()
    if not left or not right:
        ends.extend(_integral(ctx,p,axis,r,lo,hi))
        left,right = split()
    if not left or not right:
        raise ValueError("轴销两端未同时受到实体支承，或受力区越出两支点")
    a,b = max(left,key=lambda x:x[2]), min(right,key=lambda x:x[2])
    return dict(span_mm=b[2]-a[2], seats_mm=[a[2],b[2]], seat_joints=[a[0],b[0]],
                seat_parts=[a[1],b[1]], seat_types=[a[-1],b[-1]], loaded_mm=[lo,hi],
                axis=axis, radius_mm=r)


def local_reaction(case,p,sids):
    resultant = np.zeros(2)
    for sid in sids:
        points = [q for q in case.get("forces",()) if q.get("part")==p
                  and q.get("source")=="support" and q.get("ref")==sid]
        if (case.get("kind")=="park" and not points and case.get("ok")
                and sid not in case.get("unresolved_supports",())):
            # The parking solver omits identically zero reaction pairs.
            continue
        if len(points)!=2 or sid in case.get("unresolved_supports",()):
            raise ValueError("未取得轴销两处四分点局部支承反力")
        for q in points:
            resultant += np.asarray(q["local_force_N"],float)[1:]
    return resultant
