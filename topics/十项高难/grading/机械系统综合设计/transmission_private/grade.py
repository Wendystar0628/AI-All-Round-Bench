"""Stress decisions used by the private meter."""
from __future__ import annotations

from pathlib import Path

from .functions import LOAD, STATE_TESTS

KIT = Path(__file__).resolve().parents[3] / "statements" / "机械系统综合设计" / "transmission_kit"


def _parking_part(job):
    """Evaluate one part's locked-output phases on its own measured solid."""
    from copy import copy
    from types import SimpleNamespace
    from transmission.stress import Envelope, Verifier
    from transmission.stress_parking import Locked
    from . import parallel

    bid, part, axis, errors, payload = job
    ctx = copy(parallel._inspection.ctx)
    ctx.rows = []
    ctx.checks = None
    ctx.stress_decisions = StressDecisions(ctx)
    record = Envelope(ctx, "P")
    record.pending = []  # reduce once on the coordinator by signed lock trial
    links = SimpleNamespace(axis=lambda _: axis, section_errors={part: errors})
    verifier = Verifier(ctx, section_links=links)
    locked = Locked()
    for i, group in enumerate(parallel._unpack(payload)):
        locked.slots[bid, part, i] = group
    locked.finish(verifier, record)
    return record.pending


class StressDecisions:
    """Only a measured failure may settle a physical check early."""
    def __init__(self, ctx, progress=None):
        self.ctx = ctx
        self.progress = progress
        self.skipped = {}
        self.failed_load = None
        self.failed_states = set()
        self.blocked = {}
        for row in ctx.rows:
            if (row["group"] not in LOAD or row["ok"] or row.get("unresolved")
                    or row.get("dependency") or row.get("missing")):
                continue
            if self.failed_load is None:
                self.failed_load = row
            if row["group"] in STATE_TESTS and "state" in row:
                self.failed_states.add(row["state"])
                if (getattr(getattr(ctx, "checks", None), "grading", False)
                        and row["group"] in ("gear_contact", "gear_bending")
                        and row["state"] in ctx.duty
                        and not row.get("checker_error") and not row.get("numerical_error")):
                    self.blocked.setdefault(row["state"], row)

    def certify(self, state):
        # For a potentially complete powered state retain the measured
        # maxima used for the strength and local section checks.
        return state not in self.ctx.duty or state in self.failed_states

    def distribute(self, verifier):
        # Separate powerflow jobs on all large machines. N/P require
        # different fixtures and are measured separately when applicable.
        ctx = self.ctx
        checks = getattr(ctx, "checks", None)
        if not checks or not checks.pool or any(ctx.only.values()):
            return False
        order = tuple(ctx.cases["state_limits"])
        if (order[-2:] != ("N", "P") or set(order[:-2]) != set(ctx.duty)
                or len(order) < 4 or not verifier.bodies):
            return False
        from .strength_pool import distribute
        needed = [s for s in order[:-2] if not self.skip_state(s)]
        if needed:
            distribute(verifier, needed)
        for state in order[-2:]:
            if not self.skip_state(state):
                verifier.state(state)
        return True

    def parking(self, verifier, record, locked):
        """Share one cut model per member across all its distinct footprints."""
        if record.pending is None or record.omit_sections():
            return False
        from .parallel import _pack
        groups = {}
        for key, group in locked.slots.items():
            groups.setdefault(key[:2], []).append(group)
        if len(groups) < 2:
            return False
        checks = self.ctx.checks
        checks.log("parallel parking", len(groups), "parts", len(locked.slots), "footprints")
        def tasks():
            # Actions and distributions carry the whole wrench. Only the
            # case identity is used by Envelope once these have been solved.
            names = ("kind", "theta_rad", "case_id", "park_id", "torque_Nm", "torq_Nm")
            for (bid, part), batches in groups.items():
                compact = [[({k: case[k] for k in names if k in case}, actions)
                             for case, actions in batch] for batch in batches]
                yield (bid, part, verifier.links.axis(bid),
                       verifier.links.section_errors.get(part), _pack(compact))
        # A label includes the part. Preserve the original order for every
        # label, including ties. Each direction retains its own envelope.
        for pending in checks.pool.map(_parking_part, tasks()):
            record.pending.extend(pending)
        return True

    def decided(self, state, row):
        if row.get("checker_error") or row.get("numerical_error"):
            return False
        if state == "P":
            # A running failure cannot decide a separate static lock trial.
            return row.get("case") == "park" and not row["ok"] and not row.get("unresolved")
        if state in self.ctx.duty:
            if self.failed_load is None or row.get("unresolved"):
                return False
            # An unloaded 1:1 transmission may still prove a direct drive.
            kin = self.ctx.states.get(state, {})
            ratio = kin.get("ratio_exact")
            if ratio and ratio[0] == ratio[1] and not any((kin.get("mesh") or {}).values()):
                return False
            if row.get("check") == "balance":
                return not row["ok"]
            return (row.get("check") in ("section_plane", "section_cylinder")
                    and row.get("zero_section"))
        return not row["ok"] and not row.get("unresolved")

    def note(self, state, reason):
        self.skipped.setdefault(state, reason)

    def skip_state(self, state):
        # Only a measured tooth failure decides the same shaft award.
        # Support and pack failures must leave these cuts available.
        if state in self.blocked:
            row = self.blocked[state]
            self.note(state, dict(scope="state_strength", group=row["group"], id=row["id"]))
            return True
        if self.progress:
            self.progress(state)
        return False
