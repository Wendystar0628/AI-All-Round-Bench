"""Custom-part form, material compatibility and minimum wall checks (FORMS.md)."""

from __future__ import annotations

from collections import defaultdict
import math

import numpy as np
from common.resolution import FIT

from .forms_surface import boundary
from .forms_wall import Band, wall, remainder


def _exterior_bands(ctx, name, box):
    """Full outside bands, measured on their own axis before projection to X."""
    from common.joints import axial_range
    from .joints_geometry import X, EPS, HINT, aligned, continuous_group
    from .parts_faces import _complete

    seen = set()
    for f in ctx.reg.features(name):
        if (f.kind != "cylinder" or f.bore or f.index in seen or not aligned(f.axis, X)):
            continue
        group = continuous_group(ctx, name, f)
        seen.update(g.index for g in group)
        spans = [axial_range(g, f.p, f.axis) for g in group]
        lo, hi = min(a for a, _ in spans), max(b for _, b in spans)
        ends = f.p + np.outer([lo, hi], f.axis)
        if np.max(np.linalg.norm(ends[:, 1:], axis=1)) > HINT + EPS:
            continue
        # Compare to the actual eccentric, possibly tilted cylinder. Internal
        # shoulders do not reach the exterior on all four transverse sides.
        extent = f.radius * np.sqrt(1 - f.axis[1:]**2)
        skin = np.sort(ends[:, 1:], axis=0) + np.array([-extent, extent])
        if np.max(abs(skin - box[:, 1:])) > FIT + EPS:
            continue
        # Suppress STEP seams but retain every real opening in the trimmed wall.
        if _complete(group, f.p, f.axis, lo, hi):
            yield (f.radius, *sorted(ends[:, 0]))


def _outer_case(ctx, evidence, use, possible):
    """Trace exterior case continuations across verified flush seams.

    Being in the base body alone is insufficient: stationary plate carriers,
    internal bearing spacers and the parking guides need not be casing parts.
    """
    if not getattr(ctx,"interface",{}).get("output_seal"):
        return
    from .parts_faces import boxes, land_band
    bb = boxes(ctx)
    spec = ctx.interface["output_seal"]
    lo,hi = spec["x_mm"]
    diameter = spec["bore_diameter_mm"]
    if ctx.base is None:
        return
    fixed = {n for n in bb if n not in ctx.standard and ctx.body_of.get(n)==ctx.base}
    links = []
    for jid in sorted(ctx.valid_joints):
        j = ctx.joints.get(jid,{})
        if j.get("type") in ("weld","fixed") and set(j["parts"]) <= fixed:
            links.append((jid,*j["parts"]))
    skins = {}

    def turns(n):
        if n not in skins:
            skins[n] = list(_exterior_bands(ctx, n, bb[n]))
        return skins[n]

    # An independent seal carrier is not a casing by virtue of its groove.
    # Count the bore as an outer case end only when its full outside band
    # continues across a measured rigid seam. Ignore nested sleeves.
    seal_ends = set()
    for name in {s for _, a, b in links for s in (a,b)}:
        box = bb[name]
        if (box[0,0] > lo+FIT or box[1,0] < hi-FIT
                or np.min(box[1,1:]-box[0,1:]) < diameter-FIT):
            continue
        if land_band(ctx,[name],lo,hi,diameter,bore=True).get("ok"):
            seal_ends.add(name)
    for jid,a,b in links:
        if not seal_ends.intersection((a,b)):
            continue
        for r,x0,x1 in turns(a):
            if not any(abs(r-R)<=FIT and min(abs(x0-y1),abs(x1-y0))<=FIT
                       for R,y0,y1 in turns(b)):
                continue
            if any(bb[c][0,0] <= lo+FIT and bb[c][1,0] >= hi-FIT
                   and np.max(abs(bb[c][:,1:])) > r+FIT
                   and any(R>r+FIT and y0<=lo+FIT and y1>=hi-FIT for R,y0,y1 in turns(c))
                   for c in fixed - {a,b}):
                continue
            for name in seal_ends.intersection((a,b)):
                use(name, "housing", "output_seal_skin:"+jid)

    changed = True
    while changed:
        changed = False
        for jid,a,b in links:
            if "housing" in evidence[b]:
                a,b = b,a
            if "housing" not in evidence[a] or "housing" in evidence[b]:
                continue
            # Require an observed case interface upstream of the seam.
            if not any(s!="role" for s in evidence[a]["housing"]):
                continue
            try:
                if any(abs(r-R)<=FIT and min(abs(x0-y1),abs(x1-y0))<=FIT
                       for r,x0,x1 in turns(a) for R,y0,y1 in turns(b)):
                    use(b,"housing","exterior:"+jid)
                    changed = True
            except Exception:
                possible(b,"housing")


def _measured_uses(ctx):
    """Role selections cannot authorize a different measured use.

    Evidence is kept at instance granularity. A whole rigid group must never
    inherit one of its member's material requirements.
    """
    evidence = defaultdict(lambda: defaultdict(list))
    candidates = defaultdict(set)

    def use(name, role, source):
        if isinstance(name,str) and name in ctx.parts and name not in ctx.standard:
            evidence[name][role].append(source)

    def possible(name, role):
        if isinstance(name,str) and name in ctx.parts and name not in ctx.standard:
            candidates[name].add(role)

    for name, p in ctx.parts.items():
        if name not in ctx.standard:
            use(name,p.role,"role")

    # Finite interfaces have already been intersected by parts. A partial
    # landing still belongs to the case, whatever the declared primary use.
    from .parts_faces import front, valve, stator_seat
    for fn in (front, valve, stator_seat):
        if not getattr(ctx,"interface",None) and not hasattr(ctx,fn.__name__):
            continue
        landing = getattr(ctx,fn.__name__,None)
        if not isinstance(landing,dict):
            landing = fn(ctx)
        for name in landing.get("parts",()):
            use(name, "housing", fn.__name__)

    _outer_case(ctx,evidence,use,possible)

    gears = set()
    for rid, rim in ctx.rim_data.items():
        p = rim.get("part")
        if not rim.get("ok"):
            if rim.get("kind") == "gear":
                possible(p,"gear")
            continue
        if rim.get("kind") == "gear":
            use(p,"gear",rid)
            gears.add(p)
        elif rim.get("kind") == "spline" and rim.get("side") == "external":
            lo, hi = rim["x_mm"]
            x0, x1 = ctx.interface["envelope"]["x_mm"]
            if lo < x0 or hi > x1:
                use(p,"shaft",rid)
    for key in ("input","output"):
        p = ctx.inputs.get(key)
        data = getattr(ctx,"shaft_splines",{}).get(key,{})
        if data.get("ok") and data.get("part") == p:
            use(p,"shaft",key)
        else:
            possible(p,"shaft")
    rod = ctx.inputs.get("rod")
    possible(rod,"rod")
    profiles = ctx.park.get("profiles",{})
    working = {pid for data in ctx.park.get("contacts",{}).values()
               for pid in data.get("profiles",())}
    if ctx.park.get("hole",{}).get("ok"):
        use(rod,"rod","actuator")
    for pid, r in profiles.items():
        if r.get("output") and pid in working:
            use(r["part"],"lock",pid)
        elif r.get("output"):
            possible(r["part"],"lock")
        if r.get("part") == rod:
            use(rod,"rod",pid)
    for jid, pair in ctx.park.get("contacts",{}).items():
        if ctx.joints.get(jid,{}).get("type") != "park_contact":
            continue
        for p in pair.get("parts",()):
            if p == rod:
                use(p,"rod",jid)
            if pair.get("lock") or (p != rod and ctx.body_of.get(p) != ctx.base):
                use(p,"lock",jid)

    for name, e in ctx.elements.items():
        measured = ctx.element_data.get(name,{})
        checks = measured.get("checks",{})
        for key,role,verified in (
            ("piston","piston",("end_face:0","guides","chamber:apply")),
            ("backplate","backplate",("end_face:1","ring")),
            ("cylinder","drum",("guides","chamber:apply")),
        ):
            p = e.get(key)
            # A chamber drilled into the housing is not a second use.
            if key == "cylinder" and "housing" in evidence.get(p,{}):
                continue
            if measured.get("ok") or any(checks.get(i) for i in verified):
                use(p,role,name)
            else:
                possible(p,role)

    for jid, j in ctx.joints.items():
        if j["type"] != "spline" or j.get("mode") != "slide":
            continue
        for i,p in enumerate(j["parts"]):
            mate = ctx.parts[j["parts"][1-i]]
            if mate.role not in ("friction_plate","steel_plate") or not mate.standard:
                continue
            if "housing" in evidence.get(p,{}):
                continue
            # The external member is the hub. The internally toothed host
            # encloses the plate as a drum, irrespective of friction lining.
            role = "hub" if i == 0 else "drum"
            if ctx.gear.get(jid,{}).get("ok") or jid in ctx.valid_joints:
                use(p,role,jid)
            else:
                possible(p,role)

    for sid,r in ctx.support_data.items():
        if not (r.get("ok") and r.get("radial")):
            continue
        p,b = r.get("journal"),r.get("bore")
        if b in gears:
            use(p,"gear_pin",sid)
        elif ctx.bodies.get(r.get("body"),{}).get("motion") == "carried":
            if any(ctx.body_of.get(g) == r["body"] for g in gears) and ctx.body_of.get(p) == r.get("other"):
                use(p,"gear_pin",sid)

    # A verified plug remains a plug even if another part of its circuit leaks.
    for row in ctx.rows:
        if row.get("group")=="oil" and row.get("ok") and row.get("plug"):
            use(row["plug"],"plug",row["id"])
    for circuit in ctx.fluid.values():
        for seg in circuit.get("segments",()):
            if not isinstance(seg,dict) or not isinstance(seg.get("plugs"),list):
                continue
            for rec in seg["plugs"]:
                if not isinstance(rec,dict):
                    continue
                p = rec.get("part")
                if ctx.oil.get(circuit.get("name"),{}).get("ok"):
                    use(p,"plug",circuit["name"])
                else:
                    possible(p,"plug")

    return evidence,candidates


def _material(ctx, p, evidence, possible):
    mat = ctx.materials.get(p.material,{})
    allowed = set(mat.get("roles",())) if not mat.get("library_only",True) else set()
    denied = sorted(set(evidence)-allowed)
    pending = sorted(possible-set(evidence)-allowed)
    result = dict(ok=not denied and not pending, value=len(denied), max_value=0,
                  material=p.material, declared=p.role, required=sorted(evidence),
                  evidence={k:sorted(set(v)) for k,v in evidence.items()},
                  incompatible=denied, unverified_uses=pending)
    if denied:
        result.update(reason="材料未获准用于实际功能 " + ", ".join(denied))
    elif pending:
        result.update(reason="尚未核实可能与材料不相容的用途 " + ", ".join(pending),
                      dependency="measured_uses")
    return result


def _local_band(item, row, parking):
    ids = tuple(sorted(set(int(i) for i in row["faces"])))
    if not ids:
        raise ValueError("missing measured tooth flank faces")
    x0,x1 = (row["x0"],row["x1"]) if parking else row["x_mm"]
    root,tip = (row["r_root"],row["r_tip"]) if parking else (row["root_mm"],row["tip_mm"])
    y,z = row["center"][1:]
    internal = row["internal"] if parking else row["side"] == "internal"
    if not (x1 > x0 and min(root,tip)>0 and root != tip and (root > tip) == internal and
            all(math.isfinite(v) for v in (x0,x1,y,z,root,tip))):
        raise ValueError("inconsistent measured root and tip")
    rot, base = item.initial[:3,:3],item.initial[:3,3]
    start, end = (tuple(rot.T @ ([x,y,z]-base)) for x in (x0,x1))
    return Band(start,end,float(root),float(tip),ids)


def _exceptions(ctx):
    bands = defaultdict(list)
    sources = defaultdict(list)
    specialized = defaultdict(set)
    problems = defaultdict(list)
    paired = {pid for data in ctx.park.get("contacts",{}).values()
              for pid in data.get("profiles",())}
    for parking, table in ((False,ctx.rim_data),(True,ctx.park.get("profiles",{}))):
        for rid in sorted(table):
            r = table[rid]
            name = r.get("part")
            if name not in ctx.parts or name in ctx.standard or not r.get("ok",parking):
                continue
            if parking and rid not in paired:
                continue
            try:
                indices = set(map(int,r["faces"]))
                if not parking or r.get("output") and r.get("teeth",0) > 0:
                    band = _local_band(ctx.parts[name],r,parking)
                    if band not in bands[name]:
                        bands[name].append(band)
                        tag = {"profile":rid} if parking else {"rim":rid}
                        x = [r["x0"],r["x1"]] if parking else list(r["x_mm"])
                        sources[name].append(dict(index=-len(bands[name]),x_mm=x,
                                                  root_mm=band.root,tip_mm=band.tip,**tag))
                specialized[name].update(indices)
            except Exception as exc:
                problems[name].append(f"{rid}: {exc}")
    return bands,specialized,problems,sources


def _failure(exc):
    return dict(ok=False, reason=f"{type(exc).__name__}: {exc}",
                unresolved=True, checker_error=type(exc).__name__)


def measure_part(part, bands, special, limit):
    """Local geometry only. All identical instances keep the same face order."""
    faces = part.solid.Faces()
    try:
        residual = remainder(faces, bands)
        candidates = special - set(residual)
    except Exception as exc:
        residual = exc
        candidates = set()
    try:
        models, rows = boundary(faces, candidates)
    except Exception as exc:
        models = {}
        rows = {tag: _failure(exc) for tag in ("surface", "area", "angle")}
    try:
        if isinstance(residual, Exception):
            raise residual
        thickness = wall(faces, models, bands, limit, residual)
    except Exception as exc:
        thickness = _failure(exc)
    return rows, thickness


def run(ctx):
    """Share local measurements, then emit evidence in the original instance order."""
    uses, pending = _measured_uses(ctx)
    bands, special, problems, sources = _exceptions(ctx)
    instances, jobs = {}, {}
    for name, p in ctx.parts.items():
        if name in ctx.standard or p.interface:
            continue
        limit = 5. if "housing" in uses[name] else 2.
        key = p.digest, tuple(bands[name]), frozenset(special[name]), limit
        instances[name] = key
        jobs.setdefault(key, (name, bands[name], special[name], limit))

    pool_map = getattr(getattr(ctx, "checks", None), "part_forms", None)
    if pool_map is None:
        results = (measure_part(ctx.parts[name], *args) for name, *args in jobs.values())
    else:
        results = pool_map(jobs.values())
    measured = dict(zip(jobs, results, strict=True))
    for name, key in instances.items():
        p, limit = ctx.parts[name], key[-1]
        rows, wall_row = measured[key]
        result = {"material": _material(ctx, p, uses[name], pending[name]), **rows}
        thickness = dict(wall_row)
        thickness.setdefault("min_value",limit)
        if sources[name]:
            thickness["root_sections"] = sources[name]
        if ("housing" in pending[name] and limit < 5. and thickness.get("ok")
                and thickness.get("lower_mm",0.) < 5.-1.e-9):
            thickness.update(ok=False,dependency="housing",reason="缺少壳体用途核验结果",
                             possible_min_mm=5.)
        if problems[name] and not thickness.get("checker_error"):
            thickness.update(ok=False,dependency="tooth_boundary",reason="实测齿部边界不完整",
                             detail=problems[name])
        # Reused files share local measurements only. Report positions in the
        # initial assembly, even for differently oriented copies of the part.
        for field in ("start_mm","exit_mm"):
            if field in thickness:
                thickness[field] = p.initial[:3,:3] @ thickness[field] + p.initial[:3,3]
        result["wall"] = thickness
        for item, row in result.items():
            ctx.emit("forms", f"{name}/{item}", parts=[name], item=item, **row)
