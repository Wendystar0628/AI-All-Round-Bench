"""Measured cylindrical gears and splines. See GEARS.md for emitted evidence."""
from __future__ import annotations

from collections import Counter
from dataclasses import replace
from itertools import combinations
import math
from types import SimpleNamespace

import numpy as np
from shapely import affinity

from common.model import finite
from .gears_profile import (BASE_PITCH, EPS, PROFILE, TAU, Unresolved, analyse, base_pitch_interval,
                            discover, locate, norm, refit_base, require)
from .gears_spline import gaps, match, pair
from .gears_strength import bending, certify_stock
from .gears_sweep import Station
from .kinematics_model import AXIS_TOL


def _failure(exc):
    if isinstance(exc, Unresolved):
        return dict(unresolved=True, **exc.measurements)
    if isinstance(exc, ValueError) and not isinstance(exc, np.linalg.LinAlgError):
        return dict(unresolved=False)
    return dict(unresolved=True, checker_error=type(exc).__name__)


def _init(ctx):
    if not hasattr(ctx, "_gear_bands"):
        ctx._gear_bands = {}
        ctx._gear_cache = {}
        ctx._gear_rims = {}
        ctx._gear_stock = {}
        ctx._gear_roots = {}
        ctx._gear_duplicates = set()
        ctx._gear_aligned = False
        ctx._gear_rows = {}
        ctx.unresolved_meshes = []
        ctx.shaft_splines = {}


def _moved_band(band, rot, offset):
    """Move an already measured band by an X-preserving rigid placement."""
    d = rot[1:, 1:]
    flip = rot[0, 0] < 0
    center = d @ band.center + offset[1:]
    x = tuple(sorted(rot[0, 0]*v + offset[0] for v in band.x))
    outline = affinity.affine_transform(band.outline, [*d.ravel(), *offset[1:]])
    pieces = []
    for p in (reversed(band.pieces) if flip else band.pieces):
        lo, hi = sorted(rot[0, 0]*v + offset[0] for v in (p.lo, p.hi))
        ctl = tuple(np.column_stack((q[:, :2] @ d.T, q[:, 2])) for q in p.controls)
        q = replace(p, xy=p.xy @ d.T, normal=d @ p.normal, lo=lo, hi=hi, controls=ctl,
                    center=None if p.center is None else d @ p.center)
        pieces.append(q.reverse() if flip else q)
    return replace(band, x=x, center=center, pieces=pieces, outline=outline)


def _get(ctx, name):
    _init(ctx)
    if name not in ctx._gear_bands:
        item = ctx.parts[name]
        # Re-use only the measured geometry of an identical input solid. A
        # changed rotation is applied to every point, normal and control pole.
        m = np.asarray(item.initial)
        key = item.digest
        bands = None
        if key in ctx._gear_cache:
            old, bands, errors = ctx._gear_cache[key]
            rot = m[:3, :3] @ old[:3, :3].T
            off = m[:3, 3] - rot @ old[:3, 3]
            if np.max(abs(rot - np.eye(3))) < 1e-13:
                dx, dy, dz = m[:3, 3] - old[:3, 3]
                bands = [replace(b, x=(b.x[0] + dx, b.x[1] + dx), center=b.center + [dy, dz],
                                 outline=affinity.translate(b.outline, dy, dz)) for b in bands]
            elif (np.max(abs(rot[0, 1:])) < 1e-13 and np.max(abs(rot[1:, 0])) < 1e-13
                  and np.max(abs(rot.T @ rot - np.eye(3))) < 1e-13):
                bands = [_moved_band(b, rot, off) for b in bands]
            else:
                bands = None
        if bands is None:
            bands, errors = discover(ctx.world[name])
            ctx._gear_cache[key] = (m.copy(), bands, errors)
        ctx._gear_bands[name] = (bands, errors)
    return ctx._gear_bands[name][0]


def _catalog(ctx, part):
    data = ctx.library.get(ctx.standard.get(part), {})
    if data.get("spline") == "MG-HUB":
        return ctx.interface["motor"]["rotor_bore"]
    return data.get("spline") if isinstance(data.get("spline"), dict) else None


def _paired_library(ctx, rid):
    return any(rid in j.get("rims", ()) and any(_catalog(ctx, p) for p in j["parts"])
               for j in ctx.joints.values() if j["type"] == "spline")


def _rim(ctx, rid):
    _init(ctx)
    if rid in ctx._gear_duplicates:
        raise ValueError("duplicate physical rim index")
    if rid in ctx._gear_rims:
        return ctx._gear_rims[rid]
    if rid in ctx.rim_data and not ctx.rim_data[rid].get("ok"):
        saved = ctx.rim_data[rid]
        raise (Unresolved if saved.get("unresolved") else ValueError)(saved["reason"])
    row = ctx.rims[rid]
    part = row["part"]
    try:
        band = locate(row, _get(ctx, part))
        is_standard = _paired_library(ctx, rid) or _catalog(ctx, part) is not None
        for role, code in (("input", "IN-SPLINE"), ("output", "OUT-SPLINE")):
            if ctx.inputs.get(role) == part:
                lo, hi = ctx.interface["shaft_profiles"][code]["x_mm"]
                is_standard |= min(hi, band.x[1]) > max(lo, band.x[0])
        tol = .02 if row["kind"] == "spline" and is_standard else PROFILE
        item = ctx.parts[part]
        # Translated copies share verified stock and transverse curves.
        # Measure position, phase pairing, stroke and axial engagement per copy.
        pos = next(i for i, b in enumerate(_get(ctx, part)) if b is band)
        key = (item.digest, np.asarray(item.initial)[:3, :3].tobytes(), pos, band.faces,
               row["kind"], tol)
        if key in ctx._gear_stock:
            r = replace(ctx._gear_stock[key], band=band)
        else:
            r = analyse(band, row["kind"], tolerance=tol)
            certify_stock(ctx.world[part], r)
            ctx._gear_stock[key] = r
        data = r.as_dict(part)
        ctx._gear_rims[rid] = r
        ctx.rim_data[rid] = data
        ctx._gear_rows[rid] = ctx.emit(
            "rim", rid, True, parts=[part], rim=rid, value=r.error, max_value=tol,
            **{k: v for k, v in data.items() if k not in ("ok", "part", "faces")})
        if row["kind"] == "gear":
            mat = ctx.parts[part].material
            valid = part not in ctx.standard and "gear" in ctx.materials.get(mat, {}).get("roles", ())
            ctx.emit("rim_material", rid, valid, parts=[part], rim=rid, material=mat,
                     **({} if valid else {"reason": "material not approved for a transmission gear"}))
        return r
    except Exception as exc:
        evidence = _failure(exc)
        ctx.rim_data[rid] = dict(ok=False, part=part, kind=row["kind"], side=row["side"],
                                 reason=str(exc), **evidence)
        ctx.issue("rim", rid, str(exc), parts=[part], rim=rid,
                  **evidence)
        raise


def rim_profile(ctx, rid):
    """The measured world Y,Z boundary, CCW and without a repeated endpoint."""
    r = _rim(ctx, rid)
    return r.points + r.center


def match_spline(ctx, rid, spec):
    return match(_rim(ctx, rid), spec)


def spline_gaps(ctx, joint_id, part):
    """Return points Nx3, outward normals Nx3, nearest measured gaps N (mm)."""
    j = ctx.joints[joint_id]
    require(j["type"] == "spline" and ctx.gear[joint_id]["ok"], "unmeasured spline")
    k = j["parts"].index(ctx.ref(part))
    a, b = (_rim(ctx, j["rims"][i]) for i in (k, 1 - k))
    return gaps(a, b, ctx.gear[joint_id]["x_mm"])


def _joint_inputs(ctx, j):
    parts, ids = j["parts"], j["rims"]
    kind = "gear" if j["type"] == "mesh" else "spline"
    require(j["type"] in ("mesh", "spline"), "not a toothed joint")
    require(len(set(parts)) == 2, "a rim cannot engage its own part")
    for rid, name in zip(ids, parts, strict=True):
        if rid not in ctx.rims:
            raise Unresolved(f"missing rim index {rid}", dependency="rim")
        require(ctx.rims[rid]["part"] == name, "rim index belongs to another part")
        require(ctx.rims[rid]["kind"] == kind, "inconsistent relationship and rim type")
    if kind == "spline":
        require(j.get("mode") in ("fixed", "slide"), "invalid spline mode")
    rims = [_rim(ctx, rid) for rid in ids]
    if "internal" in j:
        require(j["internal"] == [r.internal for r in rims] and
                all(type(b) is bool for b in j["internal"]), "contradictory internal tooth flags")
    if "sector" in j:
        require(j["sector"] == [False, False], "gear sectors not permitted")
    if "direction" in j:
        d = finite(j["direction"], (3,))
        require(abs(d[0]) >= math.cos(math.radians(2)) * np.linalg.norm(d),
                "axis hint selects a different direction")
    if "axis_hints" in j:
        hints = finite(j["axis_hints"], (2, 3))
        for point, name, rim in zip(hints, parts, rims):
            best = min(norm(b.center - point[1:]) for b in _get(ctx, name))
            require(norm(rim.center - point[1:]) <= best + EPS, "contradictory mesh axis hints")
    x = [max(r.x[0] for r in rims), min(r.x[1] for r in rims)]
    require(x[0] < j["hint"][0] < x[1], "joint section outside continuous overlap")
    return rims, dict(parts=list(parts), rims=list(ids), teeth=[r.teeth for r in rims],
                      internal=[r.internal for r in rims], width_mm=x[1] - x[0], x_mm=x,
                      centers=[[sum(x) / 2, *r.center] for r in rims],
                      section_x_mm=np.linspace(*x, 5).tolist(), prismatic=True)


def _radii(a, b):
    require(not (a.internal and b.internal), "two internal gears")
    if a.internal or b.internal:
        inner, outer = (a, b) if a.internal else (b, a)
        require(inner.teeth > outer.teeth, "internal gear must have more teeth than its pinion")
        den = inner.teeth - outer.teeth
    else:
        den = a.teeth + b.teeth
    d = float(norm(a.center - b.center))
    require(d > EPS, "coincident gear axes")
    return [d * r.teeth / den for r in (a, b)]


def _compatibility(a, b, radii):
    for r, pitch_r in zip((a, b), radii):
        require(0 < r.base < pitch_r, "base radius not below working pitch radius")
        require(min(r.tip, r.active_root) - EPS <= pitch_r <= max(r.tip, r.active_root) + EPS,
                "working pitch circle misses the involute")
    return abs(TAU * (a.base / a.teeth - b.base / b.teeth))


def _align_bases(ctx, joints):
    """Certify one set of base radii for the complete mesh graph.

    Independent best fits are sufficient in the usual case. Close to the
    pitch limit the best fits may disagree even though *other* fits within
    the contour tolerance are compatible. Difference constraints between
    neighbours are propagated as closed intervals. Every resulting shape
    is checked again before any fit in the connected component is changed.
    """
    links, caps = {}, {}
    for j in joints:
        if j["type"] != "mesh":
            continue
        u, v = j["rims"]
        if not all(r in ctx._gear_rims and r not in ctx._gear_duplicates for r in (u, v)):
            continue
        if any(ctx.rims[r]["part"] != p or ctx.rims[r]["kind"] != "gear"
               for r, p in zip((u, v), j["parts"])):
            continue
        a, b = ctx._gear_rims[u], ctx._gear_rims[v]
        if not max(a.x[0], b.x[0]) < j["hint"][0] < min(a.x[1], b.x[1]):
            continue
        try:
            radii = _radii(a, b)
        except ValueError:
            continue
        links.setdefault(u, set()).add(v)
        links.setdefault(v, set()).add(u)
        for rid, r, radius in zip((u, v), (a, b), radii):
            caps[rid] = min(caps.get(rid, math.inf), (radius - EPS) * TAU / r.teeth)
    unseen = set(links)
    while unseen:
        start = min(unseen)
        stack, component = [start], {start}
        while stack:
            new = links[stack.pop()] - component
            component.update(new)
            stack.extend(new)
        unseen.difference_update(component)
        members = sorted(component)
        rims = {rid: ctx._gear_rims[rid] for rid in members}
        initial = {rid: r.base * TAU / r.teeth for rid, r in rims.items()}
        if all(initial[i] <= caps[i] and all(abs(initial[i]-initial[j]) <= BASE_PITCH + EPS
                                             for j in links[i]) for i in members):
            continue
        lo, hi = {}, {}
        for i, rim in rims.items():
            lo[i], hi[i] = base_pitch_interval(rim)
            hi[i] = min(hi[i], caps[i])
        def propagate():
            for _ in members:
                changed = False
                for i in members:
                    lower = max(lo[i], max(lo[j] for j in links[i]) - BASE_PITCH)
                    upper = min(hi[i], min(hi[j] for j in links[i]) + BASE_PITCH)
                    if lower > upper + 1e-12:
                        return False
                    if (lower, upper) != (lo[i], hi[i]):
                        lo[i], hi[i], changed = lower, upper, True
                if not changed:
                    break
            return True
        if not propagate():
            continue
        selected = {}
        for i, rim in rims.items():
            value = min(hi[i], max(lo[i], initial[i]))
            lo[i] = hi[i] = value
            try:
                selected[i] = refit_base(rim, value * rim.teeth / TAU)
            except ValueError:
                break
            if not propagate():
                break
        else:
            for i, rim in selected.items():
                ctx._gear_rims[i] = rim
                fields = dict(base_mm=rim.base, A_rad=rim.A, profile_bound_mm=rim.error)
                ctx.rim_data[i].update(fields)
                ctx._gear_rows[i].update(value=rim.error, **fields)


def _roots(ctx, jid, data, rims):
    roots = []
    for k, (part, rid, rim, radius) in enumerate(zip(data["parts"], data["rims"], rims,
                                                    data["radii_mm"])):
        key = (rid, radius)
        try:
            if key not in ctx._gear_roots:
                ctx._gear_roots[key] = bending(ctx.world[part], rim, radius)
            result = ctx._gear_roots[key]
            roots.append(result)
            ctx.emit("gear_root", f"{jid}/{k}", True, joint=jid, parts=[part], rim=rid,
                     value=result["h_over_s2"], **result)
        except Exception as exc:
            roots.append(None)
            ctx.issue("gear_root", f"{jid}/{k}", str(exc), joint=jid, parts=[part], rim=rid,
                      **_failure(exc))
    data["roots"] = roots
    data["roots_ok"] = all(r is not None for r in roots)


def _rating(ctx, group, jid, suffix, data, value, lo, hi, **fields):
    ok = lo - EPS <= value <= hi + EPS
    ctx.emit(group, f"{jid}/{suffix}", ok, joint=jid, parts=data["parts"], rims=data["rims"],
             value=value, min_value=lo, max_value=hi, **fields,
             **({} if ok else {"reason": "out of range: " + suffix}))
    return bool(ok)


def _scan_pair(a, b, radii, parts):
    """Run both driver directions and the original continuous proof, without a Context."""
    sweeps = None
    try:
        stations = (Station(a, b, radii), Station(b, a, radii[::-1]))
        sweeps = [s.sweep(part) for s, part in zip(stations, parts)]
        return sweeps, stations[0].continuous()
    except ValueError as exc:
        # Preserve station measurements for diagnostics if the continuous check fails.
        return sweeps, exc


def _scan_jobs(ctx):
    submit = getattr(getattr(ctx, "checks", None), "submit", None)
    meshes = [(k, j) for k, j in sorted(ctx.joints.items())
              if j["type"] == "mesh" and k not in ctx.gear]
    if submit is None or len(meshes) < 8:
        return {}
    # Send the measured arrays and exact placement, never OCC solids or a
    # nominal tooth template. Whole-rim pitch alignment is already complete.
    outlines = {}
    jobs = {}
    counts = Counter(frozenset(j["rims"]) for _, j in meshes)
    for jid, j in meshes:
        if counts[frozenset(j["rims"])] > 1 or ctx._gear_duplicates.intersection(j["rims"]):
            continue
        try:
            a, b = (ctx._gear_rims[rid] for rid in j["rims"])
            if a.kind != "gear" or b.kind != "gear":
                continue
            radii = _radii(a, b)
            if _compatibility(a, b, radii) > BASE_PITCH + EPS:
                continue
        except (KeyError, ValueError):
            continue  # The regular verifier reports this input in order.
        for rid, r in zip(j["rims"], (a, b)):
            if rid not in outlines:
                outlines[rid] = SimpleNamespace(
                    points=r.points, work=r.work, tooth_id=r.tooth_id, center=r.center,
                    teeth=r.teeth, internal=r.internal, pitch=r.pitch,
                    periodic_error=r.periodic_error, rolling_error=r.rolling_error)
        jobs[jid] = submit(_scan_pair, *(outlines[r] for r in j["rims"]), radii, j["parts"])
    return jobs


def _gear_pair(ctx, jid, rims, data, scan=None):
    a, b = rims
    radii = _radii(a, b)
    data["radii_mm"] = radii
    data["base_pitch_mm"] = [TAU * r.base / r.teeth for r in rims]
    delta = _compatibility(a, b, radii)
    data["base_pitch_delta_mm"] = delta
    data.update(value=delta, max_value=BASE_PITCH)
    _roots(ctx, jid, data, rims)
    if delta > BASE_PITCH + EPS:
        raise Unresolved(f"no common verified fit within the {BASE_PITCH:g} mm base pitch limit")
    sweeps, proof = scan if scan is not None else _scan_pair(a, b, radii, data["parts"])
    if sweeps is None:
        raise proof
    data["sweeps"] = sweeps
    data["contact_ok"] = True
    for k in ("backlash_min_mm", "backlash_max_mm", "lower_pp_mm", "upper_pp_mm", "alpha_deg"):
        data[k] = (min if k == "backlash_min_mm" else max)(s[k] for s in sweeps)
    ratings = []
    for i, s in enumerate(sweeps):
        for metric, lo, hi in (("backlash_min_mm", .06, .30), ("backlash_max_mm", .06, .30),
                               ("lower_pp_mm", 0, .015), ("upper_pp_mm", 0, .015)):
            ratings.append(_rating(ctx, "mesh_accuracy", jid, f"{i}/{metric}", data,
                                   s[metric], lo, hi, driver=s["driver"], metric=metric,
                                   samples=s["samples"], distinct_samples=s["distinct_samples"]))
    data["accuracy_ok"] = all(ratings)
    if isinstance(proof, Exception):
        raise proof
    data.update(proof)


def _spline_pair(ctx, jid, rims, data):
    a, b = rims
    specs = [_catalog(ctx, part) for part in data["parts"] if _catalog(ctx, part) is not None]
    data.update(pair(a, b, specs))
    for p in data["parts"]:
        cat = ctx.library.get(ctx.standard.get(p), {})
        if "spline_length_mm" in cat:
            length = cat["spline_length_mm"]
            require(data["width_mm"] + EPS >= length, "plate teeth not engaged through full thickness")
            data["width_mm"] = min(data["width_mm"], length)
    data["accuracy_ok"] = _rating(ctx, "spline_accuracy", jid, "backlash_mm", data,
                                  data["backlash_min_mm"], .02, .35)
    data["roots"] = []
    data["roots_ok"] = True


def measure_joint(ctx, jid, *, scan=None):
    """On-demand physical check for one mesh or spline. Used by the viewer."""
    _init(ctx)
    if jid in ctx.gear:
        return ctx.gear[jid]
    j = ctx.joints[jid]
    kind = j["type"]
    data = dict(ok=False, parts=j["parts"], rims=j["rims"], continuous_ok=False)
    ctx.gear[jid] = data
    try:
        rims, inputs = _joint_inputs(ctx, j)
        data.update(inputs)
        key = frozenset(j["rims"])
        require(sum(row.get("type") == kind and frozenset(row["rims"]) == key
                    for row in ctx.joints.values()) == 1, "duplicate pair of tooth bands")
        if kind == "mesh":
            if not ctx._gear_aligned:
                _align_bases(ctx, [j])
                rims = [_rim(ctx, rid) for rid in j["rims"]]
            _gear_pair(ctx, jid, rims, data, scan)
        else:
            _spline_pair(ctx, jid, rims, data)
        ctx.allow(jid, *j["parts"], *(r.band.faces for r in rims), rigid=False)
        data["ok"] = True
        # Fixed spline restraint is only promoted by joints.fixed_spline
        # after both axial stops and the complete local freedom test pass.
        if kind == "mesh" or j["mode"] == "slide":
            ctx.valid_joints.add(jid)
    except Exception as exc:
        data["reason"] = str(exc)
        # A failing single rim can have a scalar tooth count. Never publish
        # it as the two-element count expected for a measured relationship.
        if getattr(exc, "measurements", None):
            data["rim_failure"] = exc.measurements
        if any(r not in ctx.rims or not ctx.rim_data.get(r, {"ok":True})["ok"] for r in j["rims"]):
            data.update(dependency="rim", unresolved=True)
        else:
            data.update(_failure(exc))
    public = {k: v for k, v in data.items() if k not in ("ok", "sweeps", "roots")}
    if "sweeps" in data:
        public["sweeps"] = [{k: v for k, v in s.items() if not isinstance(v, list)}
                            for s in data["sweeps"]]
    ctx.emit(kind, jid, data["ok"], joint=jid, **public)
    return data

def _shafts(ctx):
    for role, key in (("input", "IN-SPLINE"), ("output", "OUT-SPLINE"), ("rotor", "MG-HUB")):
        motor = role == "rotor"
        if motor:
            spec = ctx.interface["motor"]["rotor_bore"]
            names = [n for n, std in ctx.standard.items() if std == ctx.interface["motor"]["rotor"]]
        else:
            spec = ctx.interface["shaft_profiles"][key]
            names = [ctx.inputs[role]] if role in ctx.inputs else []
        result = dict(ok=False)
        try:
            if not names:
                raise Unresolved("missing shaft or rotor instance", dependency="input")
            require(len(names) == 1, "ambiguous shaft or rotor instance")
            part = names[0]
            result["part"] = part
            require(motor or part not in ctx.standard, "external shaft must be custom made")
            candidates = []
            for rid, rim in ctx._gear_rims.items():
                if (ctx.rims[rid]["part"] == part and rid not in ctx._gear_duplicates
                        and rim.kind == "spline" and rim.internal == motor):
                    lo, hi = spec["x_mm"]
                    if min(hi, rim.x[1]) > max(lo, rim.x[0]):
                        candidates.append((rid, rim))
            if not candidates:
                raise Unresolved("missing shaft or rotor spline band", dependency="rim")
            require(len(candidates) == 1, "ambiguous shaft or rotor spline band")
            rid, rim = candidates[0]
            result.update(rim=rid, x_mm=list(rim.x), center=[sum(rim.x)/2, *rim.center])
            result.update(match(rim, spec))
            require(result["ok"], "incorrect shaft spline phase or nominal profile")
            require(norm(rim.center) <= .02 + EPS, "off-axis shaft or rotor spline")
            require(rim.x[0] <= lo + .02 + EPS and rim.x[1] >= hi - .02 - EPS,
                    "incomplete shaft or rotor spline length")
            if motor:
                joints = [(jid, d) for jid, d in ctx.gear.items() if d.get("ok")
                          and d["rims"][1] == rid and ctx.joints[jid].get("mode") == "fixed"]
                require(len(joints) == 1, "no unique fixed spline to rotor")
                jid, d = joints[0]
                result.update(joint=jid, hub=d["parts"][0], width_mm=d["width_mm"],
                              h_mm=d["h_mm"], dm_mm=d["dm_mm"])
                require(d["width_mm"] >= hi - lo - .02 - EPS, "incomplete MG-HUB engagement")
        except Exception as exc:
            result.update(ok=False, reason=str(exc), **_failure(exc))
        ctx.shaft_splines[role] = result
        ctx.emit("shaft_spline", role, result["ok"], parts=names, profile=key,
                 value=result.get("profile_error_mm"), max_value=.02,
                 **{k: v for k, v in result.items() if k != "ok"})


def _potential(a, b):
    if a.kind != b.kind or min(a.x[1], b.x[1]) <= max(a.x[0], b.x[0]) + EPS:
        return False
    d = float(norm(a.center - b.center))
    if a.kind == "spline":
        if a.internal == b.internal or d > AXIS_TOL + EPS or a.teeth != b.teeth:
            return False
        inner, outer = (a, b) if a.internal else (b, a)
        return (outer.root < inner.tip < outer.tip < inner.root and
                abs(outer.tip - outer.root - inner.root + inner.tip) < .05)
    try:
        return _compatibility(a, b, _radii(a, b)) <= BASE_PITCH + EPS
    except ValueError:
        return False


def _all_bands(ctx):
    """Scan unindexed geometry while the workers test the registered pairs."""
    for name in sorted(ctx.world):
        if name in ctx.standard and _catalog(ctx, name) is None:
            continue
        if name not in ctx._gear_bands and len(ctx.world[name].Faces()) < 12:
            continue
        try:
            bands = _get(ctx, name)
        except Exception as exc:
            yield name, None, exc
            continue
        yield name, bands, None


def _audit(ctx, inventory):
    # Search beyond the table. A removed row is not permission to remove an
    # otherwise independent constraint from the mechanism.
    indexed = {(ctx.rims[rid]["part"], r.band.faces) for rid, r in ctx._gear_rims.items()}
    all_rims = [(rid, ctx.rims[rid]["part"], r) for rid, r in ctx._gear_rims.items()]
    for name, bands, error in inventory:
        if error is not None:
            ctx.issue("gear_index", "scan/" + name, str(error), parts=[name], **_failure(error))
            continue
        for n, band in enumerate(bands):
            if (name, band.faces) in indexed:
                continue
            for k in ("gear", "spline"):
                try:
                    r = analyse(band, k)
                except ValueError:
                    continue
                all_rims.append((None, name, r))
                if k == "gear" or name in ctx.standard:
                    ctx.issue("gear_index", f"unlisted/{name}/{n}", "unindexed complete tooth band",
                              parts=[name], x_mm=list(r.x), teeth=r.teeth, kind=k)
                break
    # A failed or deliberately misaddressed relationship does not account
    # for an independent physical pairing on the parts which actually carry
    # the teeth. Otherwise a dummy joint could hide a real constraint.
    paired = {frozenset(d["rims"]) for d in ctx.gear.values() if d.get("ok")}
    for i, ((ra, pa, a), (rb, pb, b)) in enumerate(combinations(all_rims, 2)):
        if pa == pb or frozenset((ra, rb)) in paired:
            continue
        if _potential(a, b):
            ctx.unresolved_meshes.append([pa, pb])
            ctx.issue("gear_index", f"pair/{i}", "potential unregistered tooth engagement",
                      parts=[pa, pb], rims=[ra, rb], unresolved=True, dependency="joint")
    shafts = {d.get("rim") for d in ctx.shaft_splines.values() if d.get("ok")}
    used = {rid for ids in paired for rid in ids}
    for rid, r in sorted(ctx._gear_rims.items()):
        if rid not in used and rid not in shafts:
            ctx.issue("gear_index", "unused/" + rid, "tooth band has no registered mate",
                      parts=[ctx.rims[rid]["part"]], rim=rid)


def run(ctx):
    """Check geometry before kinematics. A broken rim only affects its dependants."""
    _init(ctx)
    owners = {}
    for rid in sorted(ctx.rims):
        try:
            r = _rim(ctx, rid)
        except Exception:
            continue  # _rim records a separate failure with the real part and reason.
        part = ctx.rims[rid]["part"]
        key = (part, r.band.faces, r.x)
        if key in owners:
            both = [owners[key], rid]
            ctx._gear_duplicates.update(both)
            ctx.issue("gear_index", "duplicate/" + rid, "one physical rim registered twice",
                      parts=[part], rims=both)
            for k in both:
                ctx.rim_data[k]["ok"] = False
        else:
            owners[key] = rid
    _align_bases(ctx, ctx.joints.values())
    ctx._gear_aligned = True
    scans = _scan_jobs(ctx)
    inventory = list(_all_bands(ctx)) if scans else _all_bands(ctx)
    for jid, j in sorted(ctx.joints.items()):
        if j["type"] in ("mesh", "spline"):
            # Worker faults propagate to the examiner. Only geometric failures
            # returned by the solver are considered by the ordinary verifier.
            scan = scans.pop(jid).result() if jid in scans else None
            measure_joint(ctx, jid, scan=scan)
    _shafts(ctx)
    _audit(ctx, inventory)


