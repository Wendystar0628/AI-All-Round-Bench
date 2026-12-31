"""Nominal torsion at the finite danger sections of checks 3.4."""

from __future__ import annotations

from math import atan2, fsum, hypot, isfinite, pi, acos, sqrt
import cadquery as cq
import numpy as np
from common.resolution import ASSEMBLY

from common.geometry import bounds
from .stress_geometry import (Profile, EPS, EX, _boolean, _proj_radial_bounds,
                              props, turn_radii)
from .stress_network import Network, _adjacent
from .stress_phase import STILL


class CylPatch:
    """Complete measured cylindrical weld, possibly on an offset pin."""
    def __init__(self, x, center_yz, radius):
        self.x = tuple(sorted(x))
        self.center = np.asarray(center_yz, float)
        self.d = hypot(*self.center)
        self.arm = radius
        self.r = (abs(self.d-radius), self.d+radius)
        self.ring = self.d < EPS
        self.mirror = self.center/self.d if self.d>EPS else None

    def partial(self, t, radial):
        if not radial:
            return (t-self.x[0])/(self.x[1]-self.x[0]), np.zeros(2)
        c = min(1.,max(-1.,(t*t-self.d**2-self.arm**2)/(2*self.d*self.arm)))
        return 1.-acos(c)/pi, -self.center*(self.arm/(pi*self.d))*sqrt(max(0.,1.-c*c))


class Patch:
    """Finite weld/contact surface.  Integrate the actual subface area.

    The resultant force is uniform over the area.  A free couple at the
    centroid is split by area.  Using the centroid of each cut subface keeps
    the moment of an off-axis force when the loading is not axisymmetric.
    """

    def __init__(self, face, axis):
        self.face = face.translate((0., -axis[1], -axis[2]))
        self.area, self.center, _ = props(self.face)
        self.box = bounds(self.face)
        self.x = tuple(self.box[:, 0])
        self.r = _proj_radial_bounds(self.box)
        self.ring = False
        self.discs = None
        self.mirror = None
        self._cache = {}
        if self.x[1] - self.x[0] < 2e-7:
            self.x = (self.center[0],)*2
            profiles = [Profile(f) for f in self.face.Faces()]
            self.r = min(p.rmin for p in profiles), max(p.rmax for p in profiles)
            self.ring = len(profiles) == 1 and not profiles[0].branches
            self.discs = self._circular_loops(profiles)
        self.arm = max(hypot(y-self.center[1], z-self.center[2])
                       for y in self.box[:,1] for z in self.box[:,2])

    def _circular_loops(self,profiles):
        """Recognize complete circular outer loops and subtract holes."""
        circles = {}
        for p in profiles:
            if len(p.circles)!=len(p.face.Edges()):
                return None
            for o,r,a,b in p.circles:
                key = tuple(np.round([*o,r],8))
                if key not in circles:
                    circles[key] = [o,r,0.]
                circles[key][2] += b-a
        if not all(abs(abs(c[2])-2*pi)<1e-8 for c in circles.values()):
            return None
        pieces = [(o,r,1 if span>0 else -1) for o,r,span in circles.values()]
        if abs(sum(sign*pi*r*r for _,r,sign in pieces)-self.area)>1e-7:
            return None
        return pieces

    def _lens(self,t):
        # Two circular segments. Their transverse first moments about the
        # common chord cancel, leaving only centre offsets.
        area = 0.
        first = np.zeros(2)
        for o,r,sign in self.discs:
            d = hypot(*o)
            if d>=t+r:
                continue
            if d+r<=t:
                fixed,local = 0.,pi*r*r
            elif d+t<=r:
                fixed,local = pi*t*t,0.
            else:
                x = (t*t-r*r+d*d)/(2*d)
                y = d-x
                h = sqrt(max(0.,t*t-x*x))
                fixed = t*t*acos(max(-1.,min(1.,x/t))) - x*h
                local = r*r*acos(max(-1.,min(1.,y/r))) - y*h
            area += sign*(fixed+local)
            first += sign*local*o
        return np.clip(area/self.area,0.,1.),(first-area*self.center[1:])/self.area

    def partial(self, t, radial):
        key = radial, t
        if key in self._cache:
            return self._cache[key]
        lo, hi = self.r if radial else self.x
        if t <= lo+EPS:
            return 0., np.zeros(2)
        if t >= hi-EPS:
            return 1., np.zeros(2)
        if self.ring:
            return (t*t-lo*lo)/(hi*hi-lo*lo), np.zeros(2)
        if radial and self.discs:
            result = self._lens(t)
            if len(self._cache)<4096:
                self._cache[key] = result
            return result
        if radial:
            tool = cq.Solid.makeCylinder(t, self.x[1]-self.x[0]+2, (self.x[0]-1,0,0), EX)
        else:
            end = self.box[1]+1
            start = self.box[0]-1
            end[0] = t
            tool = cq.Solid.makeBox(*(end-start), tuple(start))
        cut = _boolean(self.face, tool)
        if not cut.Faces():
            return 0., np.zeros(2)
        a, c, _ = props(cut)
        f = max(0., min(1., a/self.area))
        result = (f, f*(c[1:]-self.center[1:]))
        if len(self._cache) < 4096:
            self._cache[key] = result
        return result


class Distribution:
    """Moment about the measured spin axis and where it enters material."""

    def __init__(self, action, axis):
        self.T = action.twist(axis)
        self.ref = action.ref
        self.source = action.source
        self.yz = action.point[1:] - np.asarray(axis[1:])
        self.angle = atan2(self.yz[1],self.yz[0])
        self.force = action.force[1:]
        self.variation = getattr(action,"variation",STILL)
        self.delta = self.variation.twist
        self.partial_arm_moment = 0.
        reg = action.region
        r = hypot(*self.yz)
        # Scale the arithmetic error by the wrench before cancellation. The
        # 100 mm lever is the force/couple normalization of the reaction solve.
        self.scale = abs(action.moment[0]) + max(100., r) * hypot(*self.force)
        self.reference = reg.get("solve_reference_N", 0.) * 100.
        self.r = tuple(sorted(reg.get("r", (r,r))))
        self.x = tuple(sorted(reg.get("x", (action.point[0],)*2)))
        self.patch = reg.get("patch")
        self.ring = bool(reg.get("ring", False))
        if self.patch is not None:
            self.r, self.x = self.patch.r, self.patch.x
            self.ring = self.patch.ring
            if not self.ring:
                self.delta += self.patch.arm*self.variation.force
                d = self.patch.mirror
                tangent = (hypot(*self.force) if d is None else
                           abs(self.force[0]*d[1]-self.force[1]*d[0]))
                self.partial_arm_moment = self.patch.arm*tangent
        if not all(isfinite(v) for v in (*self.x,*self.r,self.T)) or min(self.r) < -EPS:
            raise ValueError("非有限或负的受力区参数")
        self.distributed = max(self.x[1]-self.x[0], self.r[1]-self.r[0]) > EPS
        self.geometry_key = self.x, self.r, self.ring, tuple(self.yz)

def _radial_area(model, nodes, r):
    # Composite midpoint quadrature on actual material layers. A disconnected
    # rim cannot contribute just because it intersects the same cylinder.
    return r*sum((hi-lo)*u.span.width(r) for u in nodes
                 for lo,hi in (model.layers[u.layer].cylinder_span(r),))


def _network(model, radial):
    attr = "_cyl_net" if radial else "_flat_net"
    if not hasattr(model, attr):
        setattr(model, attr, Network(model, radial))
    return getattr(model, attr)


def _plane_stats(model, nodes, t, pad):
    pieces = [u.p for u in nodes]
    if pieces:
        layer = model.layers[nodes[0].layer]
        if layer.varying:
            # Linear turned sections admit the exact one-sided radii at a
            # station. No search for the worst point between stations.
            coeffs = turn_radii(model,layer)
            if coeffs is not None:
                base,slope = coeffs
                ri,ro = base + slope*(t-layer.a)
                stats = (pi/2*(ro**4-ri**4),ro,pi*(ro**2-ri**2))
                return t, stats, 1
            if t in (layer.a, layer.b) and not any(abs(t-x) < ASSEMBLY for x in model.centers):
                t = max(layer.a+pad, min(t,layer.b-pad))
            profiles = model.plane(t)
            if len(pieces) == len(layer.pieces) == len(profiles) == 1:
                pieces = profiles
            else:
                pieces = [p for p in profiles if any(p is u or _adjacent(p,u) for u in pieces)]
    stats = (sum(p.J for p in pieces), max((p.rmax for p in pieces), default=0.),
             sum(p.area for p in pieces))
    return t, stats, len(pieces)


def _section_metrics(model, nodes, radial, band, a, b):
    '''Both one-sided limits and the midpoint, independent of torque.'''
    mid = (a+b)/2
    pad = min(ASSEMBLY, (b-a)/4)
    angular = radial and any(u.span.left is not None for u in nodes)
    rows = []
    for t in (a,mid,b):
        if radial:
            # An angular strip can shrink to a tangent at a geometric
            # event. Evaluate both load and area at the same interior cut.
            if angular and t in (band.a,band.b):
                t = a+pad if t == a else b-pad
            info = _radial_area(model,nodes,t)
            factor = 1./(t*info) if t*info > 0 else float('inf')
            count = len(nodes)
        else:
            t,info,count = _plane_stats(model,nodes,t,pad)
            factor = info[1]/info[0] if info[0] > 0 else float('inf')
        rows.append((t,mid,factor,info,count))
    return rows


def _stations(net, loads):
    rows = []
    for a,b,nodes,band in net.effective(loads):
        subset = None if nodes is band.nodes else tuple(u.index for u in nodes)
        key = a,b,subset
        if key not in net.metrics:
            net.metrics[key] = _section_metrics(net.model,nodes,net.radial,band,a,b)
        rows.extend(net.metrics[key])
    return rows


class StationTables:
    """Per-solid numeric geometry shared across the rated load cases.

    The material slices depend on where loads enter, never on their magnitude.
    Keep these tables outside the CAD model so the next worker need not import
    all the same faces. A changed load location always triggers a fresh cut.
    """
    def __init__(self, shape, axis, tables):
        self.axis = axis
        self.shape = shape
        self.tables = tables
        self.model = None
        self.splits = {}

    def stations(self, radial, loads):
        from types import SimpleNamespace
        key = radial, tuple(w.geometry_key for w in loads)
        rows = self.tables.get(key)
        if rows is None:
            if self.model is None:
                from .stress_geometry import SectionModel
                self.model = SectionModel(self.shape, self.axis)
            rows = _stations(_network(self.model, radial), loads)
            # This is only a cache. Keep highly variable contacts local.
            if len(self.tables) < 32:
                self.tables[key] = rows
        solver = self.splits.setdefault(radial, SimpleNamespace(radial=radial))
        return solver, rows


def _torques(net, rows, loads):
    '''Reuse area splits, never the wrenches or the resulting stress.'''
    # A different force can have the same application site. Conversely, a
    # change of footprint or loaded branch must not inherit an old split.
    key = tuple((w.geometry_key, w.patch) for w in loads), tuple(r[0] for r in rows)
    if getattr(net, '_split_key', None) != key:
        fractions = np.empty((len(rows),len(loads)))
        arms = []
        positions = np.array([r[0] for r in rows])
        midpoints = np.array([r[1] for r in rows])
        for j,w in enumerate(loads):
            a,b = w.r if net.radial else w.x
            if b-a <= EPS:
                fractions[:,j] = midpoints > a
            elif w.patch is None or w.ring:
                # Uniform tooth pressure gives dT proportional to r dr;
                # torque is uniform along a finite tooth width.
                f = ((positions**2-a*a)/(b*b-a*a) if net.radial else (positions-a)/(b-a))
                fractions[:,j] = np.clip(f,0.,1.)
            else:
                lever = np.zeros((len(rows),2))
                fractions[:,j] = positions >= b-EPS
                for i in np.flatnonzero((positions > a+EPS) & (positions < b-EPS)):
                    fractions[i,j],lever[i] = w.patch.partial(positions[i],net.radial)
                arms.append((j,lever))
        net._split_key = key
        net._splits = fractions,arms
    fractions,arms = net._splits
    T = np.einsum('ij,j->i', fractions, [w.T for w in loads])
    for j,lever in arms:
        y,z = loads[j].force
        T += lever[:,0]*z-lever[:,1]*y
    return T,fractions


def check(model,actions,radial,limit,*,certify=False,worst=1.,provisional=False,samples=None):
    '''All paths evaluate the same finite, phase-specific test.

    A batch of locked parking cases may pass together. If it cannot, the
    caller splits that internal batch and measures the real cases separately.
    No upper estimate of a batch can ever be reported as an overload.
    '''
    loads = [Distribution(a, model.axis) for a in actions]
    loads = [w for w in loads if abs(w.T)+w.delta+w.partial_arm_moment > 0.]
    # Use the same relative balance accuracy for the whole part and each
    # cut. The local torque can already be a difference of large wrenches.
    scale = fsum(w.scale + w.partial_arm_moment for w in loads)
    scale = max(scale, max((w.reference for w in loads), default=0.))
    tolerance = 2e-9 * scale
    if abs(fsum(w.T for w in loads)) > tolerance:
        raise ValueError("承扭件的外载对实测轴未平衡")
    result = dict(max_value=float(limit), intervals=0, stations=0,
                  torsion_regions=len(loads), ok=True, unresolved=False)
    magnitude = fsum(abs(w.T)+w.partial_arm_moment+w.delta for w in loads)
    if magnitude <= tolerance:
        return dict(result,value=0.,upper_MPa=0.)
    if isinstance(model, StationTables):
        net, rows = model.stations(radial, loads)
    else:
        net = _network(model,radial)
        rows = _stations(net,loads)
    result.update(intervals=len(rows)//3,stations=len(rows))
    if not rows:
        return dict(result,value=0.,upper_MPa=0.)
    factors = np.array([r[2] for r in rows])
    if certify and any(w.patch is not None and not w.ring for w in loads):
        # This can skip expensive finite weld clipping only if even the
        # complete patch moments pass at every measured net section.
        high = np.max(factors)*magnitude
        if high < limit:
            return dict(result,upper_MPa=float(high),certified_by_bound=True)
    torques,fractions = _torques(net,rows,loads)
    stress = np.zeros(len(rows))
    np.multiply(abs(torques),factors,out=stress,where=abs(torques)>tolerance)
    index = int(stress.argmax())
    peak = float(stress[index])
    high = peak
    if any(w.delta for w in loads):
        # Only the parking grouper supplies variation. Integrate the
        # variation on either side of each fixed cut, taking the tighter.
        deltas = np.array([w.delta for w in loads])
        extra = np.einsum('ij,j->i',fractions,deltas)
        extra = np.maximum(0.,np.minimum(extra,deltas.sum()-extra))
        envelope = abs(torques)+extra
        upper = np.zeros_like(envelope)
        np.multiply(envelope,factors,out=upper,where=envelope>tolerance)
        high = float(np.max(upper))
        if peak <= limit+1e-9 < high:
            return dict(result,ok=False,value=peak,
                        upper_MPa=high if isfinite(high) else None, split_group=True)
    if certify and high <= limit+1e-9:
        return dict(result,upper_MPa=high,certified_by_bound=True)
    if samples is not None:
        samples["section_checks"] += 1
    result.update(value=peak if isfinite(peak) else None, sampled=True,
                  upper_MPa=high if isfinite(high) else None,ok=peak<=limit+1e-9)
    if peak:
        t,_,_,info,count = rows[index]
        result.update(location_mm=float(t),torque_Nm=float(torques[index])/1000,components=count)
        if radial:
            result.update(area_mm2=info)
        else:
            result.update(Jp_mm4=info[0],r_max_mm=info[1],area_mm2=info[2])
    if not result["ok"]:
        if not isfinite(peak):
            result.update(zero_section=True, reason="有传扭而有效材料为零")
        else:
            result["reason"] = "截面切应力超限"
    return result
