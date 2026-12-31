"""Measure wet shift elements before kinematics and rate them after oil and balance."""

from __future__ import annotations

from collections import Counter, defaultdict
from math import pi

import numpy as np
from common.geometry import bounds

from . import elements_support as supports
from .elements_geometry import (
    COAX, CONTACT, EPS, adjacent_faces, chamber, end_contact, inside, near, require, std_band,
)
from .elements_ratings import pressure, ratings


def _blank(name, row):
    """Only the named indices survive from the entry. No claimed dimensions."""
    return dict(name=name, ok=False, mechanical_ok=False, sides=[], hosts=row["sides"],
                plates=row["plates"], seal_ids=row["seals"], spring_ids=row["springs"],
                piston=row["piston"], cylinder=row["cylinder"], backplate=row["backplate"],
                ring=row["ring"], circuit=row["circuit"], type=row["type"],
                plate_joints={}, plate_torque={}, seals={}, springs={}, adjacent=[],
                release_parts=[], end_areas=[None,None], travel_mm={}, floats={},
                capacity_Nm=None, tc=None, fa=None, force_limit=None, fs0=None, fs1=None,
                ratings={}, return_force={}, checks={})


def _roles(ctx, part, *roles):
    item = ctx.parts[part]
    require(not item.standard and set(roles) & set(ctx.materials[item.material]["roles"]),
            f"{part} material does not allow its measured function")


def _sides(ctx, e):
    require(not any(p in getattr(ctx, "detached_base", ()) for p in e["hosts"]),
            "pack side is not attached to the seated housing", dependency="rigid_group")
    require(all(p in ctx.body_of for p in e["hosts"]), "missing pack side assignment",
            dependency="body")
    a, b = [ctx.body_of[p] for p in e["hosts"]]
    require(a != b and all(ctx.bodies[i]["motion"] in ("spin", "base") for i in (a,b)),
            "pack requires two distinct fixed-axis sides")
    require((ctx.base in (a,b)) == (e["type"] == "brake"), "brake/clutch type mismatch")
    e.update(a=a, b=b, sides=[a,b])
    for host in (a,b):
        if host != ctx.base and host in ctx.axes:
            require(np.linalg.norm(np.asarray(ctx.axes[host])[1:] - e["yz"]) <= COAX+EPS,
                    f"{host} rotation axis does not coincide with pack")
    for p in (e["cylinder"],e["backplate"]):
        require(supports.joined(ctx, p, e["hosts"][0]), f"{p} not attached to steel side")
    _roles(ctx, e["piston"], "piston")
    _roles(ctx, e["backplate"], "backplate")
    _roles(ctx, e["cylinder"], "drum", *(["housing"] if a == ctx.base else []))
    return dict(bodies=[a,b], type=e["type"])


def _stack(ctx, e):
    plates = e["plates"]
    require(len(plates) >= 3 and len(plates)%2 and len(plates) == len(set(plates)),
            "alternating, distinct plates with two steel ends required")
    specs = [ctx.parts[p].standard for p in plates]
    require(all(s.get("role") == ("friction_plate" if i%2 else "steel_plate")
                for i,s in enumerate(specs)), "wrong sequence or non-library plate")
    require(len({s["series"] for s in specs}) == 1, "mixed plate series")
    require(all(ra["spline_side"] != rb["spline_side"] for ra,rb in zip(specs,specs[1:])),
            "plate teeth on same side")
    ri, ro = specs[0]["friction_inner_mm"], specs[0]["friction_outer_mm"]
    yz = e["yz"]
    intervals = [std_band(ctx,p,s["thickness_mm"],yz) for p,s in zip(plates,specs)]
    sign = 1 if sum(intervals[-1]) > sum(intervals[0]) else -1
    # All mating rings must be coplanar at contact. Misaligned nominally
    # coaxial teeth do not establish a complete annular working interface.
    for p, q, a, b in zip(plates,plates[1:],specs,specs[1:]):
        steel, ps, pf = (a,p,q) if a["role"] == "steel_plate" else (b,q,p)
        info = steel["spline"]
        if steel["spline_side"] == "E":
            si, so = steel["plain_radius_mm"], info["external_root_radius_mm"]
        else:
            si = info["external_tip_radius_mm"] + info["radial_clearance_mm"]
            so = steel["plain_radius_mm"]
        off = np.linalg.norm(ctx.parts[ps].initial[1:3,3]-ctx.parts[pf].initial[1:3,3])
        require(si+off <= ri+CONTACT+EPS and so-off >= ro-CONTACT-EPS,
                f"{ps}, {pf} incomplete friction ring overlap")
        u, v = ctx.parts[ps].initial[:3,0], ctx.parts[pf].initial[:3,0]
        require(np.linalg.norm(np.cross(u,v))*ro <= CONTACT+EPS,
                f"{ps}, {pf} end faces are tilted apart")
    z = len(plates)-1
    e.update(z=z, interfaces=z, ri=ri, ro=ro, ri_mm=ri, ro_mm=ro,
             intervals=intervals, direction=[sign,0,0], af=pi*(ro**2-ri**2),
             rm=2*(ro**3-ri**3)/(3*(ro**2-ri**2)), mu=specs[1]["mu_static"],
             p_limit=min(s["pressure_limit_MPa"] for s in specs),
             v_limit=min(s["speed_limit_m_s"] for s in specs))
    return dict(series=specs[0]["series"], yz=yz, interfaces=z, direction=e["direction"],
                ri_mm=ri, ro_mm=ro)


def _stroke(ctx, e):
    intervals = e["intervals"]
    z, sign = e["z"], e["direction"][0]
    near_end = 0 if sign > 0 else 1
    gaps = [float(sign*(b[near_end]-a[1-near_end])) for a,b in zip(intervals,intervals[1:])]
    s = sum(gaps)
    h = s/z
    e.update(s=s, stroke_mm=s, dx=sign*s, gaps=gaps, h=h)
    require(inside(h,.10,.25), f"stroke per interface {h:g} mm outside [0.10, 0.25]",
            value=h,min_value=.10,max_value=.25,stroke_mm=s,gaps_mm=gaps)
    deviation = max(abs(g-h) for g in gaps)
    require(deviation <= CONTACT + EPS, f"unequal actual release gaps {gaps}",
            value=h,min_value=.10,max_value=.25,stroke_mm=s,gaps_mm=gaps,
            max_deviation_mm=deviation,gap_tolerance_mm=CONTACT)
    e["travel_mm"][e["piston"]] = s
    for i,p in enumerate(e["plates"]):
        # Close each measured gap once. Successive differences at contact
        # telescope exactly for co-planar plates instead of accumulating
        # round-off from (z-i)*mean_gap on a long stack. The equal-gap
        # tolerance and the measured total stroke are checked above.
        travel = sum(gaps[i:])
        e["travel_mm"][p] = travel
        # All free oil gaps can collect on either side. The stroke-end
        # stack fixes the upper limit while a pile at release fixes the lower.
        e["floats"][p] = sorted((-sign*sum(gaps[:i]),sign*travel))
    for i,(a,b) in enumerate(zip(e["plates"], e["plates"][1:])):
        adjacent_faces(ctx,a,b,sign,f"pack/{e['name']}/interface/{i}")
        e["adjacent"].append((a,b))
    return dict(value=h, min_value=.10, max_value=.25, stroke_mm=s, dx=e["dx"], gaps_mm=gaps,
                max_deviation_mm=deviation,gap_tolerance_mm=CONTACT)


def _end(ctx, e, i, stops):
    idx = 0 if i == 0 else -1
    p = e["plates"][idx]
    q = e["piston"] if i == 0 else e["backplate"]
    n = e["direction"][0] * (-1 if i == 0 else 1)
    x = e["intervals"][idx][0 if n < 0 else 1]
    area, points = end_contact(ctx, p, q, n, x, e["yz"], f"pack/{e['name']}/end/{i}")
    e["end_areas"][i] = area
    stops[i] = points
    e["adjacent"].append((q,p) if i == 0 else (p,q))
    return dict(value=area, min_value=0., x_mm=x, witnesses=len(points))


def _exclusive(row):
    return [p for p in (row["piston"], row["backplate"], row["ring"], *row["plates"],
                        *row["springs"], *row["seals"]) if p]


def _ownership(ctx, e, used):
    row = ctx.elements[e["name"]]
    shared = [p for p in _exclusive(row) if used[p] != 1]
    require(not shared, f"repeated or shared actuator hardware {shared}")
    require(len(set([e["piston"],e["cylinder"],e["backplate"]])) == 3,
            "distinct piston, cylinder and backplate required")
    return dict(parts_count=len(_exclusive(row)))


def _reachable(ctx, e, row):
    """Prove gross travel of the pack at the assembly angular phase.

    For plate i the range relative to the piston is exactly the range
    relative to the fixed backing. At any pressure all feasible offsets
    are contained in the release ranges where either limit is attainable.
    The measured RT shape shrinks within its release shape in either seat
    frame, so its largest envelope also occurs at release. Arbitrary
    angular phases and running clearances are separate motion checks.
    """
    from .assembly_sweep import Sweeper
    sweeper = Sweeper(ctx)
    piston = e["piston"]
    moving = set(e["travel_mm"])-set(e["plates"])
    fixed = set(e["hosts"]) | {e["cylinder"],e["backplate"],*e["release_parts"]}
    if e.get("ring_host"):
        fixed.update([e["ring_host"],e["ring"]])
    for jid in [*e["plate_joints"].values(),*row["anti_rotation"],*row["guides"]]:
        j = ctx.joints[jid]
        for p in (*j["parts"],*j.get("opposite",{}).get("parts",[])):
            if p not in e["plates"] and not supports.joined(ctx,p,piston):
                fixed.add(p)
    for spring in e["springs"].values():
        fixed.update(p for p in spring["parts"] if not supports.joined(ctx,p,piston))
    for sid in e["seal_ids"]:
        if supports.joined(ctx, sid, e["cylinder"]):
            fixed.add(sid)
    fixed.difference_update(moving)
    methods = Counter()

    def sweep(a, b, interval):
        x0,x1 = interval
        result = sweeper.check(a,b,[x0,0,0],[x1,0,0])
        if not result["ok"]:
            require(False, f"{a} vs {b} axial motion [{x0:g}, {x1:g}] mm: {result}",
                    **{k:result[k] for k in ("unresolved","dependency","checker_error") if k in result})
        methods[result["method"]] += 1

    for p in sorted(moving):
        for q in sorted(fixed):
            sweep(p,q,(0.,e["dx"]))
    for p in e["plates"]:
        for q in sorted(moving | fixed | set(e["springs"])):
            sweep(p,q,e["floats"][p])
    return dict(sweeps=sum(methods.values()),methods=dict(methods))


def _chamber_candidates(ctx, e):
    """Reject a second actuating surface even on an unlisted circuit."""
    out = defaultdict(list)
    for circuit in ctx.fluid.values():
        for seg in circuit.get("segments",[]):
            if not isinstance(seg,dict):
                continue
            openings = seg.get("openings",[])
            if not isinstance(openings,list):
                openings = []
            openings = [o for o in openings if isinstance(o,dict) and o.get("kind") == "chamber"]
            if seg.get("element") != e["name"] and not any(
                    o.get("part") == e["piston"] for o in openings):
                continue
            if len(openings) != 1:
                out["invalid"].append((circuit,seg,None))
                continue
            op = openings[0]
            side = op.get("side")
            out[side if side in ("apply","return") else "invalid"].append((circuit,seg,op))
    return out


def _chamber(ctx, e, candidates, side, seats):
    require(len(candidates[side]) == 1, f"expected exactly one {side} chamber",
            dependency="fluid" if not candidates[side] else None)
    circuit, seg, op = candidates[side][0]
    require(isinstance(seg.get("features"), list) and len(seg["features"]) == 1
            and isinstance(seg["features"][0],dict)
            and seg["features"][0].get("kind") == "chamber",
            "variable chamber segment must have exactly one matching feature")
    info = chamber(ctx, e, circuit, seg, seg["features"][0], op, seats)
    ctx.chambers[e["name"]][side] = info
    for part in info["seals"]:
        motion = e["seals"][part]
        if motion["host"] == e["piston"]:
            e["travel_mm"][part] = e["s"]
    return {k:v for k,v in info.items() if k not in ("shape", "compressed_shape","element")}


def _sealed(ctx, e, candidates, circuits, seal_match):
    entries = ctx.chambers[e["name"]]
    require(seal_match, "installed PS seals disagree with chamber index", dependency="element.inventory")
    require(e["circuit"], "missing pressure circuit", dependency="fluid")
    require(circuits[e["circuit"]] == 1, "shared pressure circuit")
    require("invalid" not in candidates and "apply" in entries and
            len(entries) == sum(len(v) for v in candidates.values()),
            "unverified or additional chamber", dependency="element.chamber")
    seals = [p for d in entries.values() for p in d["seals"]]
    require(len(set(seals)) == len(seals) and set(seals) == set(e["seal_ids"]),
            "PS list does not match distinct inner and outer seals")
    for p in e["seal_ids"]:
        require(p in e["seals"] and e["seals"][p]["ok"], f"unverified seal {p}")
    if "return" in entries:
        a, b = entries["apply"],entries["return"]
        for k in ("shape","compressed_shape"):
            require(not a[k].intersect(b[k]).Solids(), "apply and return pressure domains overlap")
    return dict(seals=seals, chambers=sorted(entries))


def _inventory(ctx, e, role, seats):
    """Do not let a second physically mounted RT/PS disappear from the load sum."""
    attached = set()
    if role == "return_spring":
        mounted = ((p,m.get("parts",[])) for p,m in ctx.spring_data.items())
        declared = e["spring_ids"]
    else:
        mounted = ((p,[m["parts"][1] for _,m in rows]) for p,rows in seats.items())
        declared = e["seal_ids"]
    for p,hosts in mounted:
        if ctx.parts[p].standard.get("role") == role and any(
            supports.joined(ctx, h, e["piston"]) for h in hosts
        ):
            attached.add(p)
    require(set(declared) == attached,
            f"{role} index inconsistent with piston mounts {sorted(attached^set(declared))}")
    return dict(mounted=sorted(attached))


def _dry(ctx, e, ids):
    """Check the entire travel against the wet region, not just the first pose.

    Seals and piston move on the same line. A cross-section through each
    chamber has one fixed-radius working band and two guide gaps. In the
    fixed frame each band grows from one end. In the piston frame, a
    fixed-groove guide gap translates by less than its axial span, so
    the two endpoint bands cover its swept domain. Spring occupancy
    shrinks with stroke. Solve interval overlap
    directly to avoid combining physically incompatible positions.
    """
    def overlaps(a, da, b, db, x, dx, y, dy):
        lo, hi = 0., 1.
        for q, slope in ((b-x,db-dx),(y-a,dy-da)):
            if abs(slope) <= EPS:
                if q <= CONTACT + EPS:
                    return False
            elif slope > 0:
                lo = max(lo, (CONTACT-q)/slope)
            else:
                hi = min(hi, (CONTACT-q)/slope)
        return hi > lo+EPS

    forbidden = []
    for ch in ctx.chambers[e["name"]].values():
        f, p, dx = ch["x_floor"], ch["x_face"], ch["dx"]
        si, so = [e["seals"][i] for i in ch["seals"]]
        bands = [(si["piston_r"], so["piston_r"], p, dx),
                 (si["cylinder_r"], si["piston_r"], si["wet_x"], si["dx"]),
                 (so["piston_r"], so["cylinder_r"], so["wet_x"], so["dx"])]
        for ri,ro,x,d in bands:
            a,b = sorted(((f,0.),(x,d)))
            for name, spring in e["springs"].items():
                u,v = sorted(((spring["x0"],spring["dx0"]),(spring["x1"],spring["dx1"])))
                if min(spring["ro"],ro) > max(spring["ri"],ri)+CONTACT+EPS and overlaps(*a,*b,*u,*v):
                    forbidden.append(name)
        for jid in ids:
            # The main cavity is largest at one endpoint. A PS installed
            # in a stationary groove can expose more gap wall at the other.
            j = ctx.joints[jid]
            if j["type"] == "spline":
                faces = [(ctx.rim_data[r]["part"],ctx.rim_data[r]["faces"]) for r in j["rims"]]
            else:
                faces = [(m[k],m["i"+k]) for m in ctx.mates[jid]["planes"] for k in ("a","b")]
            for part, indices in faces:
                peak = 1 if (p-f)*dx > 0 else 0
                group = supports._surface_list(ctx, part, indices)
                moving = supports.joined(ctx,part,e["piston"])
                ends = (0,1) if moving and (not si["dx"] or not so["dx"]) else (peak,)
                for endpoint in ends:
                    wet = ch["compressed_shape"] if endpoint else ch["shape"]
                    if endpoint and moving:
                        wet = wet.translate((-dx,0,0))
                    low, high = bounds(wet)
                    for face in group:
                        c,d = bounds(face.face)
                        if np.any(d < low-EPS) or np.any(c > high+EPS):
                            continue
                        if wet.intersect(face.face).Faces():
                            forbidden.append(jid)
                            break
    require(not forbidden, f"RT or anti-rotation surfaces in oil {sorted(set(forbidden))}")
    return dict(anti_rotation=ids)


def _verify(ctx, row, seats, slides, used, circuits):
    name = row["name"]
    e = _blank(name,row)
    ctx.element_data[name] = e
    ctx.chambers[name] = {}
    e["yz"] = ctx.parts[row["plates"][0]].initial[1:3,3].tolist()

    def test(label, parts, fn, *args, tag=None):
        suffix = label if tag is None else f"{label}:{tag}"
        key = f"{name}:{suffix}"
        fields = dict(element=name, item=label, parts=[p for p in parts if p])
        try:
            details = fn(ctx,e,*args)
            ctx.emit("element",key,True,**fields,**details)
            value = True
        except Exception as exc:
            fields.update(getattr(exc,"measurements",{}))
            if not isinstance(exc,ValueError):
                fields.update(unresolved=True, checker_error=type(exc).__name__)
            ctx.issue("element", key, str(exc), **fields)
            value = False
        e["checks"][suffix] = value
        return value

    plates = e["plates"]
    owned = test("ownership",_exclusive(row),_ownership,used)
    sides = test("sides",[*e["hosts"],e["piston"],e["cylinder"],e["backplate"]],_sides)
    stack = test("stack",plates,_stack)
    if not stack:
        return
    stroke = test("stroke",plates,_stroke)
    stops = [None,None]
    end_faces = [test("end_face",[p,q],_end,i,stops,tag=str(i)) for i,(p,q) in
                 enumerate(((plates[0],e["piston"]),(plates[-1],e["backplate"])))]
    if not stroke:
        return
    # The plate and piston checks need measured sides. Keep other checks independent.
    attached = [test("plate",[p],supports.plate,i,slides,stops,tag=p)
                for i,p in enumerate(plates) if e["sides"]]
    actuator = [e["piston"],e["cylinder"]]
    guides = bool(e["sides"]) and test("guides",actuator,supports.guide_set,row["guides"])
    anti = guides and test("anti_rotation",actuator,supports.anti_rotation,
                           row["guides"],row["anti_rotation"])
    stop = test("release",actuator,supports.release,row["release_stops"],seats)
    ring = test("ring",[e["ring"],e["backplate"]],supports.ring,seats)
    if anti:
        piston_body = ctx.body_of[e["piston"]]
        for p, bid in ctx.body_of.items():
            if bid == piston_body and supports.joined(ctx,p,e["piston"]):
                e["travel_mm"][p] = e["s"]
    springs = [test("spring",[p],supports.spring,p,tag=p) for p in e["spring_ids"]]
    spring_match = test("inventory",e["spring_ids"],_inventory,"return_spring",seats,tag="RT")
    spring_ok = bool(springs) and all(springs) and spring_match
    if spring_ok:
        e["fs0"] = sum(s["f0"] for s in e["springs"].values())
        e["fs1"] = sum(s["f1"] for s in e["springs"].values())
    elif not springs:
        ctx.issue("element", f"{name}:spring", "missing RT spring", item="spring",
                  element=name, parts=actuator, dependency="mount")
    # Kinematic engagement never depends on an inferred hydraulic connection.
    positioned = all([owned,sides,stack,stroke,*end_faces,*attached,guides,anti,stop])
    e["ok"] = positioned and test("reach",[*actuator,*plates],_reachable,row)
    ctx.emit("element", f"{name}:lock", e["ok"], item="lock", element=name,
             parts=[*actuator,*plates,e["backplate"]], interfaces=e["z"],
             **({} if e["ok"] else dict(reason="mechanical locking evidence incomplete",
                                         dependency="element.reach" if positioned else "element")))
    candidates = _chamber_candidates(ctx,e)
    for side in ("apply","return"):
        if side == "apply" or side in candidates:
            test("chamber",actuator,_chamber,candidates,side,seats,tag=side)
    seal_match = test("inventory",e["seal_ids"],_inventory,"piston_seal",seats,tag="PS")
    sealed = test("seal",e["seal_ids"],_sealed,candidates,circuits,seal_match)
    dry = sealed and anti and test("dry",e["spring_ids"],_dry,row["anti_rotation"])
    e["mechanical_ok"] = all((e["ok"],ring,spring_ok,sealed,dry))
    ctx.emit("element", f"{name}:mechanism", e["mechanical_ok"], item="mechanism", element=name,
             parts=_exclusive(row), spring_released_N=e["fs0"], spring_applied_N=e["fs1"],
             **({} if e["mechanical_ok"] else dict(reason="unverified actuator mechanism",
                                                    dependency="element")))
    if sealed and spring_ok:
        test("press",actuator,pressure)


def run(ctx):
    """Use measured teeth and joints, emit independently diagnosable findings."""
    seats = supports.seat_index(ctx)
    slides = defaultdict(list)
    for jid,j in ctx.joints.items():
        if j["type"] == "spline" and j.get("mode") == "slide":
            for p in j["parts"]:
                slides[p].append(jid)
    used = Counter(p for row in ctx.elements.values() for p in _exclusive(row))
    # Independent chambers may share the same cylinder. A cylinder must
    # nevertheless never do double duty as another pack's exclusive part.
    for row in ctx.elements.values():
        cylinder = row["cylinder"]
        if used[cylinder]:
            used[cylinder] += 1
    circuits = Counter(row["circuit"] for row in ctx.elements.values())
    for name,row in sorted(ctx.elements.items()):
        try:
            _verify(ctx,row,seats,slides,used,circuits)
        except Exception as exc:
            ctx.issue("element", f"{name}:incomplete", f"{type(exc).__name__}: {exc}",
                      unresolved=True, element=name, item="incomplete", parts=row["plates"],
                      checker_error=type(exc).__name__)
    for p,item in ctx.parts.items():
        if item.role in ("return_spring","steel_plate","friction_plate","piston_seal","piston"):
            if used[p] != 1:
                ctx.issue("element", f"unused/{p}", "unindexed or multiply indexed pack part",
                          item="coverage", parts=[p], value=used[p], min_value=1,max_value=1)


__all__ = ["run","ratings"]
