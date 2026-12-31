"""Measured junctions, their admissible reactions and section 3.4 ratings."""

from __future__ import annotations

from collections import defaultdict
from math import hypot, pi, sqrt, tau
import cadquery as cq
import numpy as np

from common.resolution import FIT, ROUND_OFF
from .body_frames import body_frame
from .stress_balance import Joint, perpendicular, unit, vector
from .stress_sections import Patch, CylPatch
from .stress_geometry import _boolean

EYE = np.eye(3)
X = EYE[0]


def strength(ctx, parts, property_name):
    result = min(float(ctx.materials[ctx.parts[p].material][property_name]) for p in parts)
    if not np.isfinite(result) or result <= 0:
        raise ValueError("材料许用值未确认")
    return result


def spline_dimensions(row, cap=None):
    z = row["teeth"]
    if np.isscalar(z):
        z = [z]
    h,d,b = map(float,(row["h_mm"],row["dm_mm"],row["width_mm"]))
    if cap is not None:
        b = min(b,float(cap))
    if "x_mm" in row:
        x0,x1 = row["x_mm"]
        span = float(x1)-float(x0)
        if not np.isfinite(span) or span < b-FIT-ROUND_OFF:
            raise ValueError("花键实测重合区间不足")
        b = min(b, span)
    if (not row.get("ok") or len(set(z))!=1 or z[0]!=int(z[0]) or z[0]<3
            or not np.isfinite([h,d,b]).all() or not (0.<h<d and b>0.)):
        raise ValueError("花键全齿挂接及有效长宽未证实")
    return int(z[0]),h,d,b


def spline_pressure(row, torque_Nm, cap=None):
    z,h,d,b = spline_dimensions(row,cap)
    return 1.3 * 2 * abs(float(torque_Nm)) * 1000 / (d*z*h*b)


def spline_region(row, index=0, dx=0., cap=None):
    _,h,d,b = spline_dimensions(row,cap)
    c = vector(row["centers"][index] if "centers" in row else row["center"]).copy()
    x0,x1 = row.get("x_mm", (c[0]-b/2,c[0]+b/2))
    c[0] = (x0+x1)/2+dx
    return c, dict(x=(c[0]-b/2,c[0]+b/2), r=((d-h)/2,(d+h)/2), ring=True)


def spline_result(ctx, row, parts, torque_Nm, cap=None):
    maximum = strength(ctx,parts,"bearing_MPa")
    z,h,d,b = spline_dimensions(row,cap)
    v = spline_pressure(row,torque_Nm,cap)
    ans = dict(ok=v<=maximum+1e-9, value=v, max_value=maximum,
               teeth=z, h_mm=h, dm_mm=d, width_mm=b, torque_Nm=float(torque_Nm))
    if not ans["ok"]:
        ans["reason"] = "花键或挂片齿挤压应力超限"
    return ans


def weld_result(ctx, mate, action):
    """Combine tangential force and normal moment of one solved reaction."""
    area, rmax, jp = (float(mate[k]) for k in ("area","max_r","J"))
    normal = unit(mate["n"])
    if min(area,rmax,jp)<=0. or area<12.-1e-9:
        raise ValueError("焊接有效截面未证实")
    tangential = action.force - (action.force @ normal)*normal
    F = float(np.linalg.norm(tangential))
    M = float(abs(action.moment @ normal))
    v = F/area + M*rmax/jp
    maximum = strength(ctx,mate["parts"],"shear_MPa")
    ans = dict(ok=v<=maximum+1e-9,value=v,max_value=maximum, area_mm2=area,
               Jp_mm4=jp, r_max_mm=rmax, shear_N=F, normal_moment_Nm=M/1000,
               direct_MPa=F/area, torsion_MPa=M*rmax/jp)
    if not ans["ok"]:
        ans["reason"] = "焊接区切向力与扭矩的合成切应力超限"
    return ans


def fastener_results(ctx, joint, action):
    data = joint.data["hardware_data"]
    name = joint.data["hardware"]
    is_pin = ctx.parts[name].role=="pin"
    d = float(data["diameter"])
    axial = abs(float(action.force @ joint.data["axis"]))
    shear = float(np.linalg.norm(action.force -
                            (action.force @ joint.data["axis"])*joint.data["axis"]))
    area = pi*d*d/4
    if d<=0. or min(data["lengths"])<=0.:
        raise ValueError("紧固杆或杆孔承压长度未证实")
    def result(v, maximum, **details):
        ans = dict(ok=v<=maximum+1e-9,value=v,max_value=maximum,
                   hardware=name,diameter_mm=d,**details)
        if not ans["ok"]:
            ans["reason"] = "紧固件或杆孔应力超限"
        return ans
    typ = "pin" if is_pin else "screw"
    yield typ+"_shear",name,result(shear/area,strength(ctx,[name],"shear_MPa"),
                                   shear_N=shear, area_mm2=area)
    if is_pin:
        gap = float(data["axial_gap"])
        rec = result(gap,.20)
        if gap < -1e-9 or not rec["ok"]:
            rec.update(ok=False,reason="定位销两端止挡或轴向总游隙不合格")
        yield "dowel_stops",name,rec
    else:
        yield "screw_tension",name,result(axial/area,strength(ctx,[name],"bending_MPa"),
                                           tension_N=axial, area_mm2=area)
    for p, length in zip(joint.parts,data["lengths"]):
        yield "hole_bearing",(name,p),result(
            shear/(d*length),strength(ctx,[p],"bearing_MPa"), host=p, length_mm=length,
            shear_N=shear, area_mm2=d*length)


def contact_patch(ctx, mate, *, stroke=None):
    """Reconstruct a verified weld on A, or a sliding guide on its fixed side B."""
    a, b = mate["parts"]
    aa, bb = ctx.world[a].Faces(), ctx.world[b].Faces()
    fa = cq.Compound.makeCompound([aa[i] for i in mate["ia"]])
    fb = cq.Compound.makeCompound([bb[i] for i in mate["ib"]])
    if mate.get("surface", "plane") == "plane":
        # Free travel clips a small intrusion to zero. The projection between
        # the actual trimmed planes still needs its signed normal component.
        n = unit(mate["n"])
        pa = aa[mate["ia"][0]].Center()
        pb = bb[mate["ib"][0]].Center()
        offset = vector((pb - pa).toTuple()) @ n
        if stroke is None:
            fb = fb.translate(tuple(-offset * n))
        else:
            fa = fa.translate(tuple(stroke * X + (offset - stroke * n[0]) * n))
    return _boolean(fa, fb)


def _shape_patch(ctx,m,axis):
    center = vector(m["center"])
    if m.get("surface")=="cylinder":
        r = float(m["radius"])
        if (abs(m["axis"][0])>1.-1e-10 and
                abs(m["area"]-tau*r*(m["x1"]-m["x0"]))<=max(1e-6,1e-8*m["area"])):
            return CylPatch((m["x0"],m["x1"]),center[1:]-axis[1:],r)
    patch = Patch(contact_patch(ctx, m),axis)
    if abs(patch.area-m["area"])>max(1e-5,1e-6*m["area"]):
        raise ValueError("焊区实测交面和固定连接记录不一致")
    if m.get("surface")=="cylinder":
        # Even a cylinder interrupted by through holes has constant radius
        # about its own axis. An AABB diagonal is not a radial extent.
        d = unit(m["axis"])
        radial = vector(m["origin"])[1:]-axis[1:]
        if abs(d[0])>1.-1e-10:
            off = hypot(*radial)
            if off<=1e-9:
                off = 0.
            patch.r = (abs(off-r),off+r)
        center_arm = center[1:]-axis[1:]
        dist = hypot(*center_arm)
        if (dist>1e-9 and abs(center_arm[0]*d[2]-center_arm[1]*d[1])<1e-8 and
                abs(m["area"]-tau*r*m["length"])<=max(1e-6,1e-8*m["area"])):
            patch.mirror = center_arm/dist
    return patch


def _hardware_regions(m, data):
    """Strip positions of the measured engagements along the actual rod."""
    out = {}
    axis = unit(data["axis"])
    o = vector(data["origin"])
    if "ranges" in data:
        for part,(a,b) in zip(m["parts"], data["ranges"]):
            out[part] = dict(x=tuple(sorted((o[0]+a*axis[0],o[0]+b*axis[0]))))
    return out


class Connections:
    """Rigid contacts known before the first state is solved."""

    def __init__(self, ctx):
        self.ctx = ctx
        self.owners = {}
        self.followers = {}
        self.plate_hosts = {}
        self.parts = {p for body in ctx.bodies.values() for p in body.get("parts",())}
        self.parts.difference_update(getattr(ctx, "detached_base", ()))
        self.used_stops, self.hardware, self.splines = set(),set(),set()
        self.joints = defaultdict(list)
        self.errors = defaultdict(list)
        self.invalid = {}
        self.section_errors = defaultdict(list)
        self._hosts()
        self._build()

    def _hosts(self):
        ctx = self.ctx
        for name,e in ctx.element_data.items():
            if not e.get("ok"):
                continue
            if e.get("piston") in ctx.body_of:
                self.followers[ctx.body_of[e["piston"]]] = name
            for p,jid in e.get("plate_joints",{}).items():
                if jid in ctx.valid_joints:
                    self.plate_hosts[p] = next(t for t in ctx.joints[jid]["parts"] if t!=p)
        for p in self.parts:
            self.owners[p] = p
        for jid,m in ctx.mates.items():
            if not m.get("ok") or jid not in ctx.valid_joints:
                continue
            a,b = m["parts"]
            if m.get("kind")=="groove":
                self.owners[a]=b
            for h in m.get("hardware",{}):
                self.owners[h] = a
        for q in ctx.support_data.values():
            u = q.get("unit")
            if u and q.get("ok"):
                peers = [p for p in q["parts"] if ctx.body_of.get(p)==ctx.body_of.get(u)]
                if len(peers)==1:
                    self.owners[u] = peers[0]
        for jid,m in ctx.mates.items():
            if not m.get("ok") or jid not in ctx.valid_joints:
                continue
            a,b = m["parts"]
            if a not in ctx.standard or a in self.owners:
                continue
            if ctx.body_of.get(a)==ctx.body_of.get(b) and b in self.parts:
                self.owners[a] = b

    def owner(self,p):
        if p in self.parts:
            return p
        q = self.owners.get(p)
        if q not in self.parts:
            raise ValueError("未确认库件载荷传给哪一实际宿主")
        return q

    def axis(self,bid):
        if bid in self.followers:
            return vector([0.,*self.ctx.element_data[self.followers[bid]]["yz"]])
        return vector(body_frame(self.ctx, bid).shaft_origin)

    def _build(self):
        ctx = self.ctx
        for jid,row in sorted(ctx.joints.items()):
            kind = row.get("type")
            if kind not in ("fixed","weld","spline") or (kind=="spline" and row.get("mode")!="fixed"):
                continue
            parts = row["parts"]
            bid = ctx.body_of.get(parts[0])
            m = ctx.mates.get(jid,{})
            # Rigid groups already prove connectivity using only measured
            # joints. An unverified seam supplies no reaction. If it was
            # indispensable, its host failed that independent group check.
            if kind == "weld" and jid not in ctx.valid_joints:
                continue
            if self.parts.isdisjoint(parts):
                continue
            try:
                if jid not in ctx.valid_joints or not m.get("ok"):
                    raise ValueError("刚性传力区未通过实体核验")
                if not all(p in self.parts and ctx.body_of.get(p)==bid for p in parts):
                    raise ValueError("连接两侧不属于同一已核实刚体")
                if kind=="weld":
                    link = self._weld(jid,m,bid)
                    self.joints[bid].append(link)
                elif kind=="fixed":
                    self.joints[bid].extend(list(self._fixed(jid,m)))
                else:
                    self.joints[bid].extend(list(self._spline(jid,m)))
            except Exception as exc:
                self.invalid[jid] = str(exc)
                for b in {ctx.body_of.get(p) for p in parts}:
                    if b is not None:
                        self.errors[b].append(f"{jid}: {exc}")
        if ctx.base is not None:
            try:
                from .parts_faces import front
                record = getattr(ctx,"front",None)
                if not record or "threads" not in record:
                    record = front(ctx)
                holes = record["threads"]
                if not record.get("ok") or not holes:
                    raise ValueError("安装面与十二个外部承力孔未全部实测")
                seen = set()
                for i,h in enumerate(holes):
                    p = h["part"]
                    if not h.get("ok") or p not in self.parts or ctx.body_of[p]!=ctx.base:
                        raise ValueError("前端安装孔未由壳体承载")
                    c = vector(h["center"])
                    key = tuple(c.round(6))
                    if key in seen:
                        raise ValueError("前端安装孔重复")
                    seen.add(key)
                    self.joints[ctx.base].append(
                        Joint.make([p],"front",str(i+1),c,forces=EYE))
            except Exception as exc:
                self.errors[ctx.base].append(str(exc))

    def _weld(self,jid,m,bid):
        regions = {}
        # The measured weld itself is rated in every case. Only shaft cuts
        # require an intersection patch about the shaft's rotational axis.
        if self.ctx.bodies[bid]["motion"] != "park_slide":
            try:
                patch = self._weld_patch(jid, m, self.axis(bid))
                regions = {p:dict(patch=patch) for p in m["parts"]}
            except Exception as exc:
                for p in m["parts"]:
                    self.section_errors[p].append(f"{jid}: {exc}")
        return Joint.make(m["parts"],"weld",jid,m["center"],forces=EYE,moments=EYE,
                          mate=m,regions=regions)

    def _weld_patch(self, jid, m, axis):
        checks = getattr(self.ctx, "checks", None)
        if checks is None:
            return _shape_patch(self.ctx, m, axis)
        # Geometry alone is shared across load cases.
        key = jid, tuple(axis)
        if key not in checks.welds:
            checks.welds[key] = _shape_patch(self.ctx, m, axis)
        return checks.welds[key]

    def _fixed(self,jid,m):
        n = unit(m["n"])
        yield Joint.make(m["parts"],"contact",jid,m["center"],forces=[-n],positive=[0],mate=m)
        if not m["hardware"]:
            raise ValueError("缺少实测紧固件")
        for p,h in sorted(m["hardware"].items()):
            if p in self.hardware:
                raise ValueError("同一杆件重复承载")
            self.hardware.add(p)
            d = unit(h["axis"])
            if d@n < 0:
                d = -d
            axes = list(perpendicular(d))
            pos = []
            if self.ctx.parts[p].role == "screw":
                # Tension pulls part A towards B. Compression is carried
                # by the real mating face, never by a negative tension.
                axes.append(d)
                pos = [2]
            elif self.ctx.parts[p].role != "pin":
                raise ValueError("非库内紧固杆或定位销")
            yield Joint.make(m["parts"],"fastener",jid,h["center"],forces=axes,positive=pos,
                             hardware=p,hardware_data=h,axis=d,regions=_hardware_regions(m,h))

    def _spline(self,jid,m):
        ctx = self.ctx
        g = ctx.gear[jid]
        key = tuple(sorted(g.get("rims",ctx.joints[jid].get("rims",[]))))
        if not key or key in self.splines:
            raise ValueError("重复或未确认的花键齿圈")
        self.splines.add(key)
        c,region = spline_region(g)
        if not m.get("rigid") or jid not in ctx.valid_joints:
            raise ValueError("固定花键全周互锁及小位移未确认")
        signs = {np.sign(float(s["n"][0]))*(-1 if s.get("inverted") else 1)
                 for s in m.get("stops",()) if s["joint"] in ctx.valid_joints}
        if (not {-1,1}<=signs or not -1e-9<=float(m.get("axial_gap",1))<=.20+1e-9):
            raise ValueError("固定花键缺少双侧定位")
        # A fully interlocking fixed spline constrains both transverse
        # translations and both tilts. Two transverse reactions on the
        # measured axis supply those four components without introducing
        # any free bending couple. Only the stops can supply axial thrust.
        lo,hi = region["x"]
        for fraction in (.25,.75):
            at = c.copy()
            at[0] = lo+fraction*(hi-lo)
            yield Joint.make(m["parts"],"spline_radial",jid,at,forces=EYE[1:])
        yield Joint.make(m["parts"],"spline",jid,c,moments=[X],
                         regions={p:region for p in m["parts"]},mate=m)
        for stop in m["stops"]:
            ref = stop["joint"]
            if ref in self.used_stops:
                continue
            self.used_stops.add(ref)
            a,b = map(self.owner,stop["parts"])
            if a==b:
                continue
            if ctx.body_of[a]!=ctx.body_of[b] or ref not in ctx.valid_joints:
                raise ValueError("轴向限位传力路径未确认")
            yield Joint.make([a,b],"stop",ref,stop["center"],forces=[-unit(stop["n"])],
                             positive=[0])
