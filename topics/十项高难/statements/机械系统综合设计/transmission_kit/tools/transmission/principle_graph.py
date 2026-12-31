"""Measure the same assembly as an ideal transmission, without modifying its engineering evidence."""
from __future__ import annotations

from collections import Counter, defaultdict
from copy import copy
from fractions import Fraction
from math import dist

from common.geometry import bounds
from .context import _name, clean
from .kinematics import _command, _duplicates, _numbers
from .kinematics_model import AXIS_TOL, BAD_DATA, MAX_ELEMENTS, Network, yz
from .principle_contacts import coupling, journal


def _indices(ctx, rows, key, errors):
    counts = Counter(r["id"] for r in rows if isinstance(r, dict) and isinstance(r.get("id"), str))
    for index, row in enumerate(rows):
        try:
            if not isinstance(row, dict):
                raise ValueError("expected an object")
            name = _name(row.get("id"))
            if counts[name] != 1:
                raise ValueError("repeated id")
            parts = ctx._refs(row[key])
            if len(parts) != 2 or any(p in ctx.invalid_parts for p in parts):
                raise ValueError("two verified parts required")
            pair = [ctx.body_of[p] for p in parts]
            if pair[0] == pair[1]:
                raise ValueError("both sides on one rigid body")
            yield name, dict(row, **{key: parts}), pair
        except BAD_DATA as exc:
            errors.append(f"{key}[{index}]: {exc}")


def _supports(ctx, journals, errors):
    """Determine axes from measured supports only. Every branch must end at a rigid base."""
    rigid = {r["body"] for r in ctx.rows if r["group"] == "rigid_group" and r["ok"]}
    rigid = {b for b in rigid if not ctx.invalid_parts.intersection(ctx.bodies[b]["parts"])}
    ctx.support_data = {k: v for k, v in ctx.support_data.items() if v.get("ok") and v["radial"]}
    for name, row, pair in _indices(ctx, journals, "parts", errors):
        try:
            body, other = _name(row["body"]), _name(row["other"])
            if {body, other} != set(pair) or ctx.bodies[body]["motion"] not in ("spin", "carried"):
                raise ValueError("journal body/other disagree with physical sides")
            origin = journal(ctx, row)
            ctx.support_data[("ideal", name)] = dict(ok=True, radial=True, body=body, other=other,
                                                     origin=origin)
        except (*BAD_DATA, RuntimeError) as exc:
            errors.append(f"journal/{name}: {exc}")
    by_body = defaultdict(list)
    for s in ctx.support_data.values():
        by_body[s["body"]].append(s)
    ctx.valid_bodies = {ctx.base} & rigid
    ctx.axes = {}
    pending = set(by_body) & rigid
    while pending:
        ready = {b for b in pending if all(s["other"] in ctx.valid_bodies for s in by_body[b])}
        if not ready:
            break
        pending -= ready
        for b in sorted(ready):
            record = ctx.bodies[b]
            origin = by_body[b][0]["origin"]
            axis = yz(origin)
            try:
                for s in by_body[b]:
                    other = s["other"]
                    if dist(axis, yz(s["origin"])) > AXIS_TOL:
                        raise ValueError("non-coaxial journals on one member")
                    if record["motion"] == "carried":
                        if (other != record["parent"] or ctx.bodies[other]["motion"] != "spin"
                                or dist(axis, yz(ctx.axes[other])) <= AXIS_TOL):
                            raise ValueError("missing measured eccentric support on the given carrier")
                    elif record["motion"] != "spin" or other != ctx.base and (
                            ctx.bodies[other]["motion"] != "spin"
                            or dist(axis, yz(ctx.axes[other])) > AXIS_TOL):
                        raise ValueError("spinning journal must use the base or a coaxial shaft")
                ctx.axes[b] = origin
                ctx.valid_bodies.add(b)
            except BAD_DATA as exc:
                errors.append(f"body/{b}: {exc}")
    for b in sorted(pending):
        errors.append(f"body/{b}: journal chain missing or cyclic")


class _Principle(Network):
    """Reuse the measured mesh, orbit and pack checks, never the engineering motion ledger."""

    def __init__(self, ctx, couplings, errors):
        self.ideal = couplings
        self.notes = errors
        super().__init__(ctx)

    def elements(self):
        super().elements()
        ctx = self.ctx
        raw = ctx.raw.get("elements", [])
        if not isinstance(raw, list):
            self.errors.append("elements must be an array")
            raw = []
        names = {r["name"] for r in raw if isinstance(r, dict) and isinstance(r.get("name"), str)}
        taken = set()
        for r in raw:
            if not isinstance(r, dict) or not isinstance(r.get("sides"), list):
                continue
            try:
                taken.add(frozenset(ctx.body_of[p] for p in ctx._refs(r["sides"])))
            except BAD_DATA:
                pass
        self.element_count = len(raw) + len(self.ideal)
        if self.element_count > MAX_ELEMENTS:
            self.errors.append(f"more than {MAX_ELEMENTS} real and ideal controls combined")
            return
        for name in list(self.sides):
            row = ctx.elements[name]
            parts = [row[k] for k in ("piston", "backplate", "ring", "cylinder")]
            parts.extend(p for k in ("plates", "springs", "seals") for p in row[k])
            if ctx.invalid_parts.intersection(parts):
                del self.sides[name]
                self.element_errors[name] = "invalid pack part"
        proposed = defaultdict(list)
        for name, row, pair in _indices(ctx, self.ideal, "sides", self.notes):
            try:
                ends = frozenset(pair)
                if name in names or ends in taken:
                    raise ValueError("a real pack already declares this id or pair")
                if not ends <= ctx.valid_bodies:
                    raise ValueError("unverified coupling host or journal")
                moving = sorted(ends - {ctx.base})
                axis = ctx.axes[moving[0]]
                if any(ctx.bodies[b]["motion"] != "spin"
                       or dist(yz(axis), yz(ctx.axes[b])) > AXIS_TOL for b in moving):
                    raise ValueError("coupling requires fixed coaxial hosts")
                coupling(ctx, row, axis)
                proposed[ends].append((name, tuple(pair)))
            except (*BAD_DATA, RuntimeError) as exc:
                self.notes.append(f"coupling/{name}: {exc}")
        for group in proposed.values():
            if len(group) == 1:
                self.sides.update(group)
            else:
                for name, _ in group:
                    self.element_errors[name] = "repeated ideal coupling pair"

    def check_terminal(self, label, terminal):
        super().check_terminal(label, terminal)
        ctx = self.ctx
        part = ctx.inputs[label]
        if part in ctx.standard:
            raise ValueError("external shaft must be custom-made")
        if ctx.shaft_splines.get(label, {}).get("ok"):
            return
        low, high = bounds(ctx.world[part])
        x = 0 if label == "input" else 880
        if not (low[0] <= x + 0.02 and high[0] >= x - 0.02 and
                all(low[i] <= 0 <= high[i] for i in (1, 2))):
            raise ValueError("physical shaft missing at interface plane")

    def check_followers(self):
        # A bearing carries load, but cannot be a torque path between the terminals.
        links = [set((*m.bodies, m.carrier)) - {self.base} for m in self.meshes.values()]
        links.extend(set(pair) - {self.base} for pair in self.sides.values())
        reachable = {self.input}
        while True:
            before = len(reachable)
            for link in links:
                if reachable & link:
                    reachable.update(link)
            if len(reachable) == before:
                break
        if self.input == self.output or self.output not in reachable:
            self.errors.append("no physical transmission between distinct terminals")
        for name, pair in list(self.sides.items()):
            if not reachable.intersection(pair):
                self.element_errors[name] = "no drive connection"
                del self.sides[name]


def _state(net, name):
    ctx = net.ctx
    row = dict(engaged=[], command_ok=False, solved=False, ok=False, dof=None, terminal_rank=None,
               ratio_exact=None, ratio=None, error=None, ratio_ok=False, speed={}, speed_out={},
               errors=[], duplicates=[])
    try:
        _command(net, name, row)
        if net.errors:
            raise ValueError("unresolved physical transmission")
        space = net.state_space(row["engaged"], park=name == "P")
        ip, op = net.input, net.output
        row.update(dof=space.dof, terminal_rank=space.projection(ip, op))
        basis = space.drive(ip, op) if name == "N" else space.drive(ip)
        if not basis:
            raise ValueError("jammed shaft or undetermined internal rotation")
        row.update(speed=_numbers(basis[0]), solved=True)
        if name == "N":
            row.update(ok=True, speed_out=_numbers(basis[1]))
        elif name == "P":
            # An ideal output stop tests only the command. No parking capacity is inferred.
            neutral = ctx.states["N"]
            if not neutral["ok"] or neutral["engaged"] != row["engaged"]:
                raise ValueError("P requires the solved N command")
            row["ok"] = True
        else:
            if not basis[0][op]:
                raise ValueError("input drive gives zero output")
            actual = 1 / basis[0][op]
            target = Fraction(str(ctx.duty[name]["target_ratio"]))
            error = abs(actual / target - 1)
            row.update(ok=actual * target > 0, ratio_exact=[actual.numerator, actual.denominator],
                       ratio=float(actual), error=float(error),
                       ratio_ok=actual * target > 0 and error <= Fraction(str(ctx.cases["ratio_relative_tolerance"])))
            if not row["ok"]:
                row["errors"].append("wrong drive direction")
            elif not row["ratio_ok"]:
                row["errors"].append("ratio outside specified relative tolerance")
    except BAD_DATA as exc:
        row["errors"].append(str(exc))
    return row


def _edge(net, a, b):
    left, right = net.ctx.states[a], net.ctx.states[b]
    x, y = set(left["engaged"]), set(right["engaged"])
    valid = left["ok"] and right["ok"] and left["ratio_exact"] != right["ratio_exact"]
    common = sorted(x & y)
    row = dict(a=a, b=b, common=common, endpoints_ok=valid, exchange=False, independent=False,
               dof=None, terminal_rank=None, ok=False)
    if valid:
        free = net.state_space(common)
        rank = free.projection(net.input, net.output)
        row.update(exchange=len(x - y) == len(y - x) == 1, independent=free.dof == rank == 2,
                   dof=free.dof, terminal_rank=rank)
        row["ok"] = row["exchange"] and row["independent"]
    return row


def measure(ctx):
    """Return the optional kinematic self-check as JSON-ready data."""
    view = copy(ctx)
    view.park, view.states = {}, {}
    notes = []
    block = ctx.raw.get("principle", {})
    if not isinstance(block, dict) or set(block) - {"journals", "couplings"}:
        return dict(network=False, states={}, edges={}, logic={}, axes={}, sides={},
                    errors=["expected a principle object with journals and/or couplings"])
    journals, couplings = block.get("journals", []), block.get("couplings", [])
    if not isinstance(journals, list) or not isinstance(couplings, list):
        return dict(network=False, states={}, edges={}, logic={}, axes={}, sides={},
                    errors=["journals and couplings must be arrays"])
    _supports(view, journals, notes)
    net = _Principle(view, couplings, notes)
    for name in (*ctx.duty, "N", "P"):
        view.states[name] = _state(net, name)
    _duplicates(view)
    edges = {str(i): _edge(net, str(i), str(i+1)) for i in range(1, 12)}
    neutral = view.states["N"]
    starts = {}
    if neutral["ok"]:
        common = set(neutral["engaged"])
        for name in ("1", "R1", "R2"):
            entry = view.states[name]
            locked = set(entry["engaged"])
            if entry["ok"] and common < locked and len(locked - common) == 1:
                starts[name] = next(iter(locked - common))
    errors = [*net.errors, *notes, *(f"{k}: {v}" for k, v in net.element_errors.items())]
    logic = dict(neutral=neutral["ok"], park=view.states["P"]["ok"],
                 starts=len(set(starts.values())) == 3, start_elements=starts,
                 elements=0 < net.element_count == len(net.sides) <= MAX_ELEMENTS and not net.errors,
                 element_count=net.element_count, errors=errors)
    return clean(dict(network=not net.errors, states=view.states, edges=edges, logic=logic,
                      errors=errors, axes=view.axes, sides=net.sides))
