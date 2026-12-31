"""Parallel examiner for independent full-solid tests, with ordered reduction."""

from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor
from contextlib import contextmanager
from multiprocessing import get_context
from multiprocessing.shared_memory import SharedMemory
import os
import pickle
from time import perf_counter


class _Solids(pickle.Pickler):
    """Store the whole OCC scene once, preserving shared face identities."""

    def __init__(self, stream):
        super().__init__(stream, protocol=5)
        from cadquery import Shape
        self.shape = Shape
        self.indices, self.items = {}, []

    def persistent_id(self, obj):
        if not isinstance(obj, self.shape):
            return None
        key = id(obj)
        if key not in self.indices:
            self.indices[key] = len(self.items)
            self.items.append(obj)
        return self.indices[key]


def _pack(value):
    from cadquery import Compound
    from io import BytesIO
    stream = BytesIO()
    solids = _Solids(stream)
    solids.dump(value)
    shapes = Compound.makeCompound(solids.items)
    return pickle.dumps((shapes, [s.forConstruction for s in solids.items],
                         stream.getvalue()), protocol=5)


def _unpack(blob):
    from io import BytesIO
    # Iterating a compound restores the specific TopoDS_Face, Edge etc.
    # The default per-shape loader only restores an untyped TopoDS_Shape.
    compound, flags, raw = pickle.loads(blob)
    shapes = list(compound)
    for shape, flag in zip(shapes, flags, strict=True):
        shape.forConstruction = flag
    reader = pickle.Unpickler(BytesIO(raw))
    reader.persistent_load = shapes.__getitem__
    return reader.load()


def _read(name):
    # Only a live, coordinator-created, anonymous snapshot is accepted.
    # Neither a participant file nor a saved score is ever unpickled.
    block = SharedMemory(name=name)
    try:
        return _unpack(block.buf)
    finally:
        block.close()


def _boot(name):
    global _inspection, _verifier, _scene
    _inspection = _read(name)
    _verifier = _scene = None


def _wet(name):
    from transmission.oil_volume import _fixture, _observed, OilError, machining_coverage
    segment = _inspection.segments[name]
    try:
        wet = _observed(_fixture, _inspection, segment)
    except Exception:
        # No OilError witness. The coordinator may already have rebuilt a peer.
        return None, None
    if isinstance(wet, OilError):
        return wet, None
    try:
        machining = _observed(machining_coverage, _inspection, segment, segment.actual)
    except Exception:
        machining = None
    return wet, machining


def _oil_routes(blob, jobs):
    """Use final wet geometry and junctions, not the older worker snapshot."""
    from types import SimpleNamespace
    from transmission.oil_routes import _measure_route
    from transmission.oil_volume import OilError, _observed
    try:
        circuit = _unpack(blob)
    except Exception:
        return {}  # No reusable evidence. Measure this batch on the coordinator.
    cache = SimpleNamespace(region_cache={}, path_cache={})
    results = {}
    for name, index in jobs:
        upper = float("inf")
        def observe(value):
            nonlocal upper
            upper = min(upper, float(value))

        try:
            result = _observed(
                _measure_route, cache, circuit, circuit.openings[name], circuit.row["routes"][index], observe
            )
        except Exception:
            continue
        if isinstance(result, OilError):
            result.upper = upper
        results[name] = result
    return results


def _separation(pair):
    from transmission.oil_isolation import _pair
    from transmission.oil_volume import _observed
    t = _inspection
    if not hasattr(t, "largest"):
        t.largest, t.range_cache, t.profiles = {}, {}, {}
    segments = []
    for name, end, measured in pair:
        s = t.segments[name]
        s.measured = measured
        t.largest[s] = s.actual_end if end else s.actual
        segments.append(s)
    try:
        result = _observed(_pair, t, *segments)
    except Exception:
        result = None  # Re-evaluate on the coordinator for the original witness.
    return tuple(s.name for s in segments), result


def _read_solid(path):
    from hashlib import sha256
    from transmission.step_integrity import read_step
    try:
        digest = sha256(path.read_bytes()).hexdigest()
        solid = read_step(path)
    except (ValueError, OSError) as exc:
        return None, str(exc)
    return digest, _pack(solid)


def _drive(state):
    """One independent physical state from the frozen kinematic assembly."""
    from copy import copy
    from transmission.loads import Layout, _state
    ctx = copy(_inspection.ctx)
    ctx.rows, ctx.loads, ctx.duty_loads, ctx._load_models = [], {}, {}, {}
    _state(Layout(ctx), state)
    # Reattach the original layout, solution and context in the coordinator.
    # Serializing those here would copy the entire CAD graph for each gear.
    for model in ctx._load_models.values():
        model.ctx = model.layout = model.kin = None
    return ctx.rows, ctx.loads[state], ctx.duty_loads, ctx._load_models


def _step(label, prepared=None):
    global _verifier
    from transmission import assembly
    ctx = _inspection.ctx
    if _verifier is None:
        _verifier = assembly._Verifier(ctx, assembly.steps(ctx))
    ctx.rows = []
    step = _verifier.plan[label]
    _verifier.verify(step, defer=True, prepared=prepared)
    return ctx.rows, _verifier.checks


def _part_forms(job):
    from transmission.forms import measure_part
    name, bands, special, limit = job
    return measure_part(_inspection.ctx.parts[name], bands, special, limit)


def _sections(job):
    # Each job contains one physical part, with the full sequence of actions
    # from every requested load case. Build expensive cut geometry just once.
    from transmission.stress import sections, _error
    from .strength_pool import _restore_actions
    part, axis, data, tables = job
    output = []
    model = sections.StationTables(_inspection.ctx.world[part], axis, tables)
    for limit, actions, certify in _unpack(data):
        _restore_actions(actions)
        pair = []
        for radial in (False, True):
            try:
                row = sections.check(model, actions, radial, limit, certify=certify)
                row["axis"] = axis
            except Exception as exc:
                row = _error(exc)
            pair.append(row)
        output.append(pair)
    return output, tables


def _motion(item):
    global _scene
    from transmission.motion import failure
    from .radial import Scene
    envelopes, item = item
    if _scene is None:
        _scene = Scene(_inspection.ctx, envelopes)
    results = []
    _scene.counts.clear()
    endpoints_by_pair = {}
    for names, tr, required, active, bands, same, installed, crossing, endpoints in item:
        _scene.endpoints[names] = endpoints_by_pair.setdefault(names, endpoints if endpoints is not None else {})
        if crossing:
            _scene.crossings[names] = crossing
        if installed is not None:
            _scene.installed[names] = installed
        try:
            row = _scene._pair(names, tr, required, active, bands, same=same)
        except Exception as exc:
            row = failure("motion geometry unresolved: " + str(exc), unresolved=True,
                          checker_error=type(exc).__name__)
        results.append((row, _scene.endpoints.pop(names)))
    return results, dict(_scene.counts)


def _freeze(ctx, payload):
    # Avoid capturing the pool, progress callbacks and diagnostic rows in
    # the worker graph. Restore all aliases before doing any further work.
    checks, rows = ctx.checks, ctx.rows
    ctx.checks, ctx.rows = None, []
    try:
        return _pack(payload)
    finally:
        ctx.checks, ctx.rows = checks, rows


@contextmanager
def _snapshot(ctx, payload):
    data = _freeze(ctx, payload)
    block = SharedMemory(create=True, size=len(data))
    try:
        block.buf[:] = data
        del data
        yield block.name
    finally:
        block.close()
        block.unlink()


class Checks:
    """Keep the immutable measured solids for one submission and no longer."""

    motion_window = 8
    grading = True

    def __init__(self, log):
        self.log = log
        # A CAD worker deserializes an entire independent OCC scene.
        # Leave memory for the coordinator, measured loads and cut results.
        self.count = min(8, max(1, (os.cpu_count() or 1) - 2))
        self.early = None
        self.drive_jobs = {}
        self.planned = None
        self.pool = self.scene = None
        self.welds, self.pin_models, self.station_tables = {}, {}, {}
        self.begin()

    def enable(self, ctx):
        # Even a small assembly can contain complex moving solids.
        if self.count > 1 and len(ctx.parts) > 1:
            self.count = min(self.count, len(ctx.parts))
            ctx.checks = self

    def submit(self, fn, *args):
        if self.early is None:
            self.early = ProcessPoolExecutor(max_workers=min(8, self.count),
                                             mp_context=get_context("spawn"))
        return self.early.submit(fn, *args)

    def read_solids(self, ctx):
        from transmission.context import answer_file
        rows = ctx.raw.get("parts")
        if not isinstance(rows, list) or self.count < 2:
            return
        paths = {}
        for row in rows:
            if isinstance(row, dict) and "standard" not in row:
                try:
                    path = answer_file(ctx.root, "parts", row.get("file"))
                    paths[path] = path.stat().st_size
                except (OSError, TypeError, ValueError, RuntimeError):
                    continue
        if len(paths) < 2:
            return
        jobs = {p: self.submit(_read_solid, p)
                for p in sorted(paths, key=paths.get, reverse=True)}
        for path, task in jobs.items():
            digest, data = task.result()
            ctx._shape_cache[path] = digest, _unpack(data) if digest is not None else data
        self.log("parallel STEP", len(paths), "unique files")

    def finish_early(self):
        if self.early is not None:
            self.early.shutdown(cancel_futures=True)
            self.early = None

    def _start(self, inspection):
        self.finish_early()
        start = perf_counter()
        self.world = inspection.ctx.world
        scene = _snapshot(inspection.ctx, inspection)
        name = scene.__enter__()
        self.scene = scene
        self.log("pool snapshot seconds", round(perf_counter()-start, 2))
        self.pool = ProcessPoolExecutor(
            max_workers=self.count, mp_context=get_context("spawn"),
            initializer=_boot, initargs=(name,))

    def wet(self, inspection):
        self._start(inspection)
        self.log("parallel", self.count, "workers", len(inspection.segments), "oil segments")
        return self.pool.map(_wet, inspection.segments)

    def oil_routes(self, circuit, jobs):
        # A single pressure endpoint uses one task. Keep adjacent lubrication
        # paths together to reuse the region and common-prefix edge distances.
        try:
            blob = _pack(circuit)
        except Exception:
            return ()  # Fall back to the same local measurement.
        lanes = min(8, self.count)
        size = (len(jobs) + lanes - 1) // lanes
        return [self.pool.submit(_oil_routes, blob, jobs[i:i+size])
                for i in range(0, len(jobs), size)]

    def separation(self, jobs):
        results = self.pool.map(_separation, jobs, chunksize=4)
        self.dispatch_steps()
        return results

    def start_loads(self, ctx):
        # Loads use the installed mechanics and kinematics, never hydraulic
        # availability or the later actuator rating marks.
        self.drives_started = perf_counter()
        self.drive_jobs = {s: self.pool.submit(_drive, s) for s in ctx.cases["state_limits"]}
        self.log("parallel loads", len(self.drive_jobs), "states")

    def collect_loads(self, layout):
        ctx = layout.ctx
        if list(ctx.cases["state_limits"]) != list(self.drive_jobs):
            raise ValueError("load plan changed during inspection")
        start = perf_counter()
        for state in ctx.cases["state_limits"]:
            rows, load, duties, models = self.drive_jobs.pop(state).result()
            ctx.rows.extend(rows)
            ctx.loads[state] = load
            ctx.duty_loads.update(duties)
            for key, model in models.items():
                model.ctx, model.layout, model.kin = ctx, layout, ctx.states[state]
                ctx._load_models[key] = model
        self.log("loads wall including overlap", round(perf_counter()-self.drives_started, 2),
                 "wait", round(perf_counter()-start, 2))

    def resume(self, ctx):
        """An oil-complete snapshot can restore the immutable worker scene."""
        if not getattr(ctx, "checks", None) or "oil" not in ctx.completed:
            return
        if "motion" in ctx.completed:
            return
        from types import SimpleNamespace
        from . import radial
        excluded = ("loads", "duty_loads", "_load_models", "stress_decisions")
        saved = {k: vars(ctx).pop(k) for k in excluded if k in vars(ctx)}
        try:
            self._start(SimpleNamespace(ctx=ctx))
        finally:
            vars(ctx).update(saved)
        if "loads" not in ctx.completed:
            self.start_loads(ctx)
        if "assembly" not in ctx.completed:
            self.planned = ctx
            self.dispatch_steps()
        else:
            radial.prefetch(self, ctx)

    def start_steps(self, ctx):
        # Assembly needs installed joints, springs, shift and parking data.
        # These are already fixed before the hydraulic tests. No load result
        # or later acceptance mark is read while measuring a local step.
        self.start_loads(ctx)
        # Submit the hydraulic isolation batch first; an unrelated long
        # assembly step must never block the coordinator at the end of oil.
        self.planned = ctx

    def dispatch_steps(self):
        ctx, self.planned = self.planned, None
        if ctx is None:
            return
        from . import radial
        radial.prefetch(self, ctx)

    def assembly(self, verifier):
        self.dispatch_steps()
        # A failed assembly predicate settles this item.
        # Retain actual measurements and all errors from every launched batch.
        plan = verifier.plan
        prepared = {}
        for key, step in plan.items():
            prepared[key] = []
            for kind, result in verifier.prerequisites(step):
                if not result["ok"]:
                    verifier.step, verifier.checks = step, {}
                    verifier.row(kind, dict(result, remaining_steps_not_needed=len(plan)))
                    self.log("assembly decided", key, kind, "before sweeps")
                    return
                prepared[key].append((kind, result))
        order = list(plan)
        for start in range(0, len(order), self.count):
            batch = order[start:start + self.count]
            tasks = {k: self.pool.submit(_step, k, prepared[k]) for k in batch}
            first = None
            for key, task in tasks.items():
                rows, checks = task.result()
                verifier.ctx.rows.extend(rows)
                verifier.finish(plan[key], checks)
                if first is None and not verifier.ctx.rows[-1]["ok"]:
                    first = verifier.ctx.rows[-1]
            if first is not None:
                first["remaining_steps_not_needed"] = len(order) - start - len(batch)
                self.log("assembly decided", first["id"], "after", start + len(batch), "steps")
                return

    def begin(self):
        self.cuts, self.records, self.cut_slots = {}, [], {}

    def section(self, record, body, part, axis, limit, actions):
        # A reused immutable action list represents the very same solved
        # pose. Share its measurements, retaining each angle for reduction.
        key = id(record), part, id(actions)
        slot = self.cut_slots.get(key)
        if slot is None:
            slot = self.cut_slots[key] = []
            job = self.cuts.setdefault((part, tuple(axis)), [])
            job.append((slot, body, limit, actions, record.certify))
        record.pending.append((record.case, slot))

    def strength(self):
        # The same mechanical section is evaluated in the original state
        # order, including both limiting speeds. Reductions are ordered too.
        settled = {id(slot) for record in self.records if record.omit_sections()
                   for _, slot in record.pending if not slot}
        if settled:
            self.cuts = {k: pending for k, cases in self.cuts.items()
                         if (pending := [case for case in cases if id(case[0]) not in settled])}
            self.log("decided section requests", len(settled))
        # A cut model is shared by all loads of one part. Launch the most
        # complex solids first, without changing the case reduction order.
        def cost(key):
            faces = len(self.world[key[0]].Faces())
            return faces * (1 + len(self.cuts[key]))
        order = sorted(self.cuts, key=cost, reverse=True)
        started = perf_counter()
        self.log("sections", len(order), "parts", len(self.records), "states")
        def requests():
            for part, axis in order:
                cases = self.cuts[part, axis]
                yield part, axis, _pack([case[2:] for case in cases]), self.station_tables.get((part, axis), {})
        from concurrent.futures import as_completed
        jobs = {self.pool.submit(_sections, req): key for key, req in zip(order, requests(), strict=True)}
        for i, future in enumerate(as_completed(jobs), 1):
            key = jobs[future]
            values, self.station_tables[key] = future.result()
            if i % 32 == 0:
                self.log("section models", i, "of", len(order), "seconds",
                         round(perf_counter() - started, 2))
            part, _ = key
            for (slot, body, _, _, _), pair in zip(self.cuts[key], values, strict=True):
                for check, row in zip(("section_plane", "section_cylinder"), pair, strict=True):
                    slot.append((check, part, row, dict(member=part, body=body, parts=[part])))
        self.log("sections complete", len(order), "seconds", round(perf_counter() - started, 2))
        for record in self.records:
            pending, record.pending = record.pending, None
            for record.case, events in pending:
                for check, key, row, meta in events:
                    record(check, key, row, **meta)
            record.finish()
        self.begin()

    def part_forms(self, jobs):
        # The existing worker scene holds the very same STEP solids. A job
        # carries only the identified face indices and applicable wall limit.
        return self.pool.map(_part_forms, jobs)

    def skip_motion(self, ctx):
        from .evidence14 import needs_motion
        if (any(not r["ok"] for r in ctx.rows)
                and not needs_motion(ctx.states, ctx.logic, ctx.rows)):
            ctx.motion["shortcut"] = "no_eligible_path"
            self.log("motion decided by failed prerequisites")
            return True
        return False

    def motion(self, scene, requests):
        if not requests:
            return
        # Each batch uses the exact same canonical tracks as the serial
        # solver. Publish the answers in candidate order, never finish order.
        args = [(*arg, scene.crossings.get(arg[0]), scene.endpoints.get(arg[0]))
                for arg in requests.values()]
        size = max(1, min(12, len(args) // (self.count * 5)))
        from . import radial
        shared = radial.publish(self, scene)
        stage = scene.ctx.rows[-1] if getattr(scene.ctx, "rows", None) else {}
        marker = stage.get("id") if stage.get("group") == "motion" else None
        window = getattr(scene, "window_keys", ())
        if window:
            marker = ",".join(window)
        if marker:
            self.log("motion phase", marker, "new pairs", len(args))
        # A single finite contact can dominate a batch. Start moving work
        # faces individually so neighboring plates cannot block one another.
        start = perf_counter()
        heavy, ordinary = {}, []
        for i, (names, tracks, required, patches, *_) in enumerate(args):
            if required and (patches or any(t.floating for t in tracks)):
                heavy.setdefault(names, []).append(i)
            else:
                ordinary.append(i)
        # Group *one* physical pair's related paths, never adjacent plates.
        # Keep the pool available for concurrent equilibrium and cut jobs.
        # Parking events can put most work on a single pair. Keep nearby
        # poses together but let more than one worker serve a long stroke.
        batches = [ids[i:i+4] for ids in sorted(heavy.values(), key=len, reverse=True)
                   for i in range(0, len(ids), 4)]
        batches.extend(ordinary[n:n+size] for n in range(0, len(ordinary), size))
        from concurrent.futures import wait, FIRST_COMPLETED
        ordered = [None] * len(args)
        pending = {}
        remaining = iter(batches)
        while True:
            while len(pending) < self.count * 4:
                group = next(remaining, None)
                if group is None:
                    break
                future = self.pool.submit(_motion, (shared, [args[i] for i in group]))
                pending[future] = group
            if not pending:
                break
            finished, _ = wait(pending, return_when=FIRST_COMPLETED)
            for future in finished:
                rows, counts = future.result()
                scene.counts.update(counts)
                for i, result in zip(pending.pop(future), rows, strict=True):
                    ordered[i] = result
        if marker:
            self.log("motion phase complete", marker, "seconds", round(perf_counter()-start, 2),
                     "independent pairs", len(heavy))
        for (same, key), (row, endpoints) in zip(requests, ordered, strict=True):
            if endpoints:
                # Parallel paths for the same parts may contribute different
                # endpoints. Merge raw measurements; do not overwrite a peer.
                table = scene.endpoints.setdefault(key if same else key[0], {})
                for identity, evidence in endpoints.items():
                    if len(table) >= 32:
                        break
                    table.setdefault(identity, evidence)
            if same:
                scene.installed[key] = dict(row, required_mm=0.)
            else:
                scene.sweeps[key] = row

    def close(self):
        from . import radial
        try:
            self.finish_early()
            if self.pool is not None:
                self.pool.shutdown(cancel_futures=True)
        finally:
            radial.close(self)
            if self.scene is not None:
                self.scene.__exit__(None, None, None)
