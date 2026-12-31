"""External actions on instances, in the measured assembly coordinate frame."""

from __future__ import annotations

from collections import defaultdict
from math import fsum, sqrt
import numpy as np

from common.resolution import FIT, ROUND_OFF
from .loads_model import finite, positive
from .stress_balance import Action, vector
from .stress_connections import X, spline_region, spline_result

ZERO = np.zeros(3)


def _force_error(exc):
    from .stress import _error
    return _error(exc, "force_path")


def _inertia_shares(ctx, links, bid):
    """Same rotating masses as the support solve, including axial followers."""
    origin = links.axis(bid)
    moments = {}
    for p in sorted(ctx.parts):
        owner = ctx.body_of.get(p)
        body = ctx.bodies.get(owner, {})
        if body.get("motion") in ("spin_slide", "slide"):
            owner = body.get("parent")
        if owner == bid:
            d = vector(ctx.com[p])[1:] - origin[1:]
            mass = positive(ctx.mass[p])
            inertia = positive(ctx.inertia[p][0, 0]) + mass * (d @ d) * 1e-6
            moments[p] = inertia, 1000 * sqrt(inertia / mass)
    total = positive(fsum(i for i, _ in moments.values()))
    return {p: (i / total, radius) for p, (i, radius) in moments.items()}


def _element_plate(ctx, e, name, p, engaged):
    jid = e["plate_joints"][p]
    if jid not in ctx.valid_joints:
        raise ValueError("移动花键未实测挂接")
    g = ctx.gear[jid]
    parts = ctx.joints[jid]["parts"]
    if p not in parts or len(set(parts))!=2:
        raise ValueError("片齿与索引的两侧不符")
    i = parts.index(p)
    cap = ctx.library[ctx.standard[p]]["spline_length_mm"]
    dx = e["direction"][0]*e["travel_mm"][p] if engaged else 0.
    center,reg = spline_region(g,i,dx,cap)
    rims = g.get("rims",ctx.joints[jid].get("rims",()))
    if len(rims)==2:
        plate,host = [ctx.rim_data[rims[k]] for k in (i,1-i)]
        a,b = plate["x_mm"]
        c,d = host["x_mm"]
        lo,hi = max(c,a+dx),min(d,b+dx)
        if hi<=lo or hi-lo < cap-FIT-ROUND_OFF:
            raise ValueError("片齿未保持全厚挂接")
        cap = min(cap, hi-lo)
        center[0] = (lo+hi)/2
        reg["x"] = (center[0]-cap/2, center[0]+cap/2)
    return jid,parts[1-i],g,cap,center,reg


class Applied:
    def __init__(self,ctx,links,state,case,record):
        self.ctx, self.links = ctx,links
        self.state, self.case = state,case
        self.kin, self.kind = ctx.states[state],case["kind"]
        self.record = record
        self.actions = defaultdict(list)
        self.errors = defaultdict(list)
        self._body_forces()
        self._external()
        self._elements()

    def fail(self,p,reason):
        b = self.ctx.body_of.get(p)
        if b is not None:
            self.errors[b].append(str(reason))

    def add(self,p,c,ref,source,f=ZERO,m=ZERO,region=None):
        p = self.links.owner(p)
        b = self.ctx.body_of[p]
        a = Action(p,c,f,m,source,ref,region or {})
        self.actions[b].append(a)
        return a

    def _body_forces(self):
        ctx,case = self.ctx,self.case
        # The support solve supplies only the qualified orbital harmonic.
        # Never derive this correction from other (possibly unbalanced) loads.
        couples = {}
        for bid, residual in case.get("inertial_residual_Nm", {}).items():
            try:
                torque = -1000 * finite(residual)
                reference = 1000 * case.get("inertial_reference_Nm", {}).get(bid, 0.)
                for p, (share, radius) in _inertia_shares(ctx, self.links, bid).items():
                    couples[p] = torque * share, radius, reference * share
            except Exception as exc:
                self.errors[bid].append(f"公转惯性偶矩分配失败 {exc}")

        def forces():
            yield from case.get("forces", ())
            # A centred part may have no translational acceleration.
            for p in tuple(couples):
                yield dict(part=p, ref=p, source="inertia", point_mm=ctx.com[p], force_N=ZERO)

        for q in forces():
            p = q.get("part")
            try:
                c = vector(q["point_mm"])
                f = vector(q["force_N"])
                m = vector(q.get("moment_Nm",ZERO))*1000
                region = {}
                if q.get("source")=="inertia":
                    # Equilibrium uses the original centroid. For the cut
                    # alone represent the distributed inertia by its radius
                    # of gyration so that a bore cannot receive a point load.
                    if p in couples:
                        correction, radius, reference = couples.pop(p)
                        m[0] += correction
                        region.update(r=(radius,radius), ring=True, solve_reference_N=reference/100)
                    if p in self.links.plate_hosts:
                        p = self.links.plate_hosts[p]
                    if "x_work_mm" in q:
                        c = c.copy()
                        c[0] = q["x_work_mm"]
                        moving = self.links.followers.get(ctx.body_of.get(p))
                        if moving and moving in self.kin["engaged"]:
                            c[0] -= ctx.element_data[moving]["dx"]
                if not np.any(f) and not np.any(m):
                    continue
                region["x"] = (q.get("x0",c[0]),q.get("x1",c[0]))
                if q["source"] == "bench_lock":
                    region.update(r=q["r_mm"], ring=True)
                self.add(p,c,q["ref"],q["source"],f,m,region)
            except Exception as exc:
                self.fail(p,exc)
        for sid in case.get("unresolved_supports",()):
            s = ctx.supports.get(sid,{})
            for b in (s.get("body"),s.get("other")):
                if b is not None:
                    self.errors[b].append(f"{sid} 的支承反力未解")

    def _external(self):
        ctx,kin,state = self.ctx,self.kin,self.state
        moving = state not in ("N","P")
        drive = float(ctx.cases["max_input_torque_Nm"]) if moving else 0.
        motor = drive*ctx.cases["motor_torque_Nm"]/ctx.cases["max_input_torque_Nm"]
        engine = drive*ctx.cases["engine_torque_Nm"]/ctx.cases["max_input_torque_Nm"]
        output = -drive*kin["ratio"] if moving else 0.
        if self.kind=="park":
            output = float(self.case.get("torque_Nm",self.case.get("torq_Nm")))
        for key,t in (("input",engine),("output",output)):
            p = ctx.inputs.get(key)
            try:
                row = ctx.shaft_splines.get(key)
                # 缺失或未通过的外花键没有可用齿形，只影响这条承载路径。
                if not row or not row.get("ok"):
                    raise ValueError("未取得合格的轴端花键实测数据")
                if row["part"]!=p:
                    raise ValueError("轴端实测齿圈与输入输出件不符")
                if self.kind == "park" and key == "output" and ctx.park.get("external"):
                    # Load and lock act on different sections of the exposed
                    # spline. Using the whole rim would cancel part of this load.
                    row = ctx.park["load_band"]
                c,reg = spline_region(row)
                self.add(p,c,key,"interface",m=t*1000*X,region=reg)
                ans = spline_result(ctx,row,[p],t)
            except Exception as exc:
                ans = _force_error(exc)
                if t:
                    self.fail(p,"轴端花键传力未证实")
            self.record("spline",("interface",key),ans,parts=[p] if p else [],interface=key)
        for role,T in (("rotor",motor),("stator",-motor)):
            number = ctx.interface["motor"][role]
            units = [p for p,spec in ctx.standard.items() if spec==number]
            if len(units)!=1:
                b = ctx.body_of.get(ctx.inputs.get("input")) if role=="rotor" else ctx.base
                self.errors[b].append("电机转子或定子不唯一")
                continue
            p = units[0]
            if p in getattr(ctx, "detached_base", ()):
                self.fail(p,"电机定子未与前端基座刚接")
                continue
            try:
                self.add(p,ctx.com[p],role,"motor",m=1000*T*X)
            except Exception as exc:
                self.fail(p,exc)

    def _axial(self,name,e,engaged):
        # A spring presses the steel-side fixed seat.  When engaged the
        # clamping load flows through the pack/backplate and the retaining
        # ring into the measured groove host.  At release it closes through
        # the actual release stop.  The fluid reaction closes at the cylinder.
        ctx = self.ctx
        cylinder = e["cylinder"]
        positive = vector(e["direction"])
        yz = e["yz"]
        def pair(p,q,mag):
            if p==q or not mag:
                return
            for owner,sign in ((p,1),(q,-1)):
                self.add(owner,[ctx.com[owner][0],*yz],name,"axial",f=sign*mag*positive)
        for spring,rec in e["springs"].items():
            peers = [q for q in rec["parts"] if ctx.body_of.get(q)==e["a"]]
            if len(peers)!=1:
                raise ValueError(f"{spring} 没有唯一回位固定座")
            force = rec["f1"] if engaged else rec["f0"]
            pair(self.links.owner(peers[0]),cylinder,force)
            moving = next(p for p in rec["parts"] if p!=peers[0])
            pair(e["piston"],self.links.owner(moving),force)
        if engaged:
            host = self.links.owner(e["ring_host"])
            if host!=cylinder:
                force = e.get("ratings",{}).get(self.state,{}).get("clamp_N",e.get("fa"))
                if force is None or force < 0:
                    raise ValueError("压紧载荷未能确认")
                pair(host,cylinder,force)
        else:
            seats = []
            for sid in ctx.elements[name]["release_stops"]:
                parts = [self.links.owner(p) for p in ctx.joints[sid]["parts"]]
                if ctx.body_of.get(parts[0])==e["a"]:
                    parts.reverse()
                seats.append(tuple(parts))
            if not seats:
                raise ValueError("无实际分离止挡")
            if set(seats)!={(e["piston"],cylinder)}:
                kind = "max" if self.kind=="max" else "zero"
                f = e["return_force"][self.state][kind]
                if f is None or f>1e-8:
                    raise ValueError("分离止挡的压向反力未确认")
                for moving,p in sorted(seats):
                    pair(p,cylinder,f/len(seats))
                    pair(e["piston"],moving,f/len(seats))

    def _elements(self):
        ctx = self.ctx
        used = set()
        elements = sorted(getattr(ctx, "logic", {}).get("physical_elements", ctx.elements))
        for name in elements:
            raw = ctx.elements[name]
            e = ctx.element_data.get(name,{})
            engaged = name in self.kin["engaged"]
            for p in raw["plates"]:
                jid = e.get("plate_joints",{}).get(p)
                parts = ctx.joints.get(jid,{}).get("parts",[p])
                try:
                    if not e.get("ok"):
                        raise ValueError("片组传力结构未证实")
                    jid,host,g,cap,c,reg = _element_plate(ctx,e,name,p,engaged)
                    used.add(jid)
                    z = int(e["interfaces"])
                    k = e["plates"].index(p)
                    factor = (1 if k in (0,z) else 2)/z * (1 if k%2==0 else -1)
                    total = self.kin["torque"][name] if engaged else 0.
                    T = total*factor
                    self.add(host,c,jid,"plate",m=T*1000*X,region=reg)
                    ans = spline_result(ctx,g,parts,T,cap)
                    ans["interfaces"] = 1 if k in (0,z) else 2
                except Exception as exc:
                    ans = _force_error(exc)
                    if engaged:
                        for q in parts:
                            self.fail(q,f"{name} 的 {p} 未证实挂接")
                self.record("spline",("plate",p),ans,parts=parts,element=name,
                            joint=jid,member=p)
            if e.get("ok"):
                try:
                    self._axial(name,e,engaged)
                except Exception as exc:
                    self.fail(e["cylinder"],f"{name} 轴向反力未解 {exc}")
        # A verified sliding spline used solely to prevent piston spin
        # transmits no nominal torque at constant angular velocity.
        for name in elements:
            e = ctx.elements[name]
            for jid in e.get("anti_rotation",()):
                j = ctx.joints.get(jid,{})
                if j.get("type")!="spline" or jid in used:
                    continue
                try:
                    if jid not in ctx.valid_joints or not ctx.element_data.get(name,{}).get("ok"):
                        raise ValueError("活塞止转花键未证实")
                    ans = spline_result(ctx,ctx.gear[jid],j["parts"],0.)
                except Exception as exc:
                    ans = _force_error(exc)
                self.record("spline",("aux",jid),ans,parts=j["parts"],element=name,joint=jid)
