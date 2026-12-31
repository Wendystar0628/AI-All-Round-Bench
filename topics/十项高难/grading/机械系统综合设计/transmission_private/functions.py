"""Operational evidence for the measured driveline, including service circuits."""

from __future__ import annotations

from collections import Counter, defaultdict
from functools import cached_property

from race_score import DRIVES, PAIRS
from transmission.endurance import good

STARTS = ("1", "R1", "R2")
LOAD = frozenset(
    """gear_bending gear_contact element_rating unit.speed stress support_balance
    support_rating support_sliding support_damage support_life support_loss loss loss.unit metrics""".split()
)
STATE_TESTS = LOAD - {"metrics", "support_life", "loss", "loss.unit", "support_loss"}


class Evidence:
    def __init__(self, data):
        self.groups = defaultdict(list)
        self.keys = defaultdict(list)
        self.states = defaultdict(list)
        self.circuits = defaultdict(list)
        self.facts = data["facts"]
        self.data = data
        for r in data["checks"]:
            g = r["group"]
            self.groups[g].append(r)
            self.keys[g, r["id"]].append(r)
            if "state" in r:
                self.states[r["state"]].append(r)
            if g == "oil" and r.get("circuit"):
                self.circuits[r["circuit"]].append(r)
        # A declaration can fail before it produces a physical pack. Keep
        # those errors for integrity, but do not demand a pressure circuit
        # or a speed trial for a name that has no measured locking faces.
        self.controls = {e: c for e, c in self.facts["controls"].items()
                         if self.passed("element", e + ":lock")}
        self.presses = {e for e, control in self.controls.items()
                        if control["installed"] and self.passed("element", e + ":mechanism")
                        and self.passed("element", e + ":press")
                        and all((r.get("value") or 0) > 0 and (r.get("capacity_Nm") or 0) > 0
                                for r in self.keys["element", e + ":press"])}
        self.pressure_states = {
            k: set(r["pressure_states"]) for k, rows in self.circuits.items()
            for r in rows if r["id"].startswith("summary/") and "pressure_states" in r
        }
        # Required IDs come from the physical inventory, never from the
        # subset of load trials that happened to return a value.
        self.support_ids = set(self.facts.get("load_supports", (r["id"] for r in self.groups["support"])))
        self.supports = [r for r in self.groups["support"] if r["id"] in self.support_ids]
        self.seated = bool(self.support_ids and self.support_ids == {r["id"] for r in self.supports}
                           and all(map(good, self.supports)))
        self.speed_units = {r["id"] for r in self.groups["input.part"] if r.get("standard")
                            and r.get("role") in ("oil_seal", "rotary_seal", "rotor")}
        # A rotary seal positively identified as loose has no running speed.
        # The required output seal and motor are never optional replacements.
        mounted = {r["unit"] for r in self.groups["unit.speed"] if r.get("installed") is not False}
        loose = {r["unit"] for r in self.groups["unit.speed"] if r.get("installed") is False} - mounted
        detached = {r["id"] for r in self.groups["input.part"]
                    if r.get("role") == "rotary_seal" and r["id"] in loose}
        self.speed_units -= detached
        unbuilt = self.facts["controls"].keys() - self.controls.keys()
        for state, rows in self.states.items():
            self.states[state] = [
                r for r in rows
                if not (r["group"] == "unit.speed" and r.get("unit") in detached)
                and not (r["group"] == "element_rating" and r.get("element") in unbuilt)
            ]

    def passed(self, g, key):
        rr = self.keys[g, key]
        return bool(rr) and all(good(r) for r in rr)

    def whole(self, groups, necessary):
        return all(self.groups[g] for g in necessary) and all(
            good(r) for g in groups for r in self.groups[g]
        )

    def path(self, *keys):
        return all(self.passed(g, k) for k in ("initial", *keys) for g in ("motion", "clearance"))

    def _circuit(self, name):
        c = self.facts["oil"].get(name, {})
        if not c:
            return False
        # The record carries the original circuit name. Row ids escape '/' and '%'.
        rows = self.circuits[name]
        port = next((r for r in rows if r["id"].startswith("port/")), None)
        if not port or not (good(port) or (
            port.get("diameter_only") and not port.get("unresolved")
        )):
            return False

        def working_end(t):
            if not (t["valid"] and t["connected"]):
                return False
            if c["kind"] == "pressure":
                return (t["kind"] == "chamber" and t["side"] == "apply"
                        and t["element"] and t["element"] == c["element"])
            return c["kind"] == "lube" and (
                (t["kind"] == "outlet" and t["support"])
                or (t["kind"] == "chamber" and t["side"] == "return" and t["element"])
            )

        # Charge an undersize inlet to the valve interface. Recover the
        # independent hydraulic result only when the measured summary failed
        # solely on that inlet. Never waive a missing outlet or a failed route.
        summary = next((r for r in rows if r["id"].startswith("summary/")), None)
        if not good(port):
            return bool(
                port.get("edge_ok") and port.get("spacing_ok") and port.get("diameter_ok") is False
                and summary and summary.get("port_ok") is False
                and all(summary.get(k) and c.get(k) for k in (
                    "physical", "geometry", "submitted", "connected", "sealed", "isolated", "separate", "flow"
                ))
                and summary.get("missing_supports") == [] and summary.get("missing_support_bodies") == []
                and c["targets"] and all(working_end(t) and t.get("flow") for t in c["targets"])
                and all(good(r) for r in rows if r is not port and r is not summary)
            )
        # The public summary covers the mandatory outlets (including omitted ones),
        # sealing, isolation, flow and both submitted fluid-domain positions.
        return bool(
            c["connected"] and c["flow"] and c["targets"]
            and all(working_end(t) for t in c["targets"])
            and summary
            and all(good(r) for r in rows)
        )

    @cached_property
    def circuits_ok(self):
        return {name: self._circuit(name) for name in self.facts["oil"]}

    def oil_status(self):
        # Each engaged pack needs its own independent supply. The common lube
        # circuit serves the rotating train. Check each circuit just once.
        controls, oil = self.controls, self.facts["oil"]
        names = Counter(v["circuit"] for v in controls.values())
        pressure = {}
        for element, control in controls.items():
            key = control["circuit"]
            circuit = oil.get(key, {})
            pressure[element] = bool(
                key and names[key] == 1 and circuit.get("kind") == "pressure"
                and circuit.get("element") == element and self.circuits_ok[key]
            )
        service = [k for k, c in oil.items() if c["kind"] == "lube"]
        lube = len(service) == 1 and self.circuits_ok[service[0]]
        # Mechanical completeness is checked at the point of use. A faulty
        # retaining ring does not turn a measured hydraulic circuit into a leak.
        system = bool(
            0 < len(controls) <= 8 and len(oil) == len(controls) + 1
            and all(pressure.values()) and lube
            # All registered circuits were checked above.
            # Keep independent findings such as unassigned terminals binding.
            and all(good(r) for r in self.groups["oil"] if r.get("circuit") not in oil)
        )
        return pressure, lube, system

    def functions(self):
        data, f = self.data, self.facts
        states, logic = data["states"], data["logic"]
        admitted = f["admitted"]
        controls = self.controls
        pressure, lube, system = self.oil_status()
        strength = f["gear_strength"]
        duties = admitted["duties"]
        powered = {}
        for s in DRIVES:
            state = states.get(s, {})
            ratio = duties.get(s, {})
            first = bool(
                admitted["network"]
                and s in admitted["powered"]
                and ratio.get("usable")
                and not ratio.get("duplicate_of")
                and state.get("ratio_ok")
                and state.get("dof") == 1
                and self.passed("kinematics", "state/" + s + "/ratio")
            )
            rated = bool(first and strength.get(s, {}).get("passed") and state.get("balance_ok"))
            motion = self.path(s + "/engage", s + "/steady")
            engaged = state.get("engaged")
            actuators = engaged is not None and self.presses.issuperset(engaged)
            oil = lube and engaged is not None and all(
                pressure.get(e, False) and s in self.pressure_states.get(controls[e]["circuit"], ())
                for e in engaged)
            powered[s] = dict(ratio=first, rated=rated, motion=motion, actuators=actuators, oil=oil)
        adjacent = {}
        for a, b in PAIRS:
            edge = data["edges"].get(a, {})
            phase = edge.get("stages", {})
            both = (powered[a], powered[b])
            legal = bool(
                all(q["ratio"] for q in both)
                and edge.get("exchange")
                and edge.get("independent")
                and edge.get("endpoints_ok")
                and self.passed("shift", f"edge/{a}/exchange")
                and self.passed("shift", f"edge/{a}/independent")
            )

            ready = (legal and self.path(f"edge/{a}/apply", f"edge/{a}/release")
                     and good(phase.get("endpoints", {})) and self.passed("shift", f"edge/{a}/endpoints"))

            def reached(*fields):
                return ready and all(good(phase.get(k, {})) and self.passed("shift", f"edge/{a}/{k}")
                                     for k in fields)

            adjacent[a] = dict(exchange=legal, up=reached("transfer", "speed"), down=reached("reverse"))
        any_drive = any(row["ratio"] for row in powered.values())
        n = bool(
            any_drive
            and logic.get("neutral")
            and "N" in admitted["solved"]
            and states.get("N", {}).get("dof") == 2
            and states["N"].get("terminal_rank") == 2
            and self.path("N/engage", "N/steady", "N/output")
        )
        p = bool(
            any_drive
            and logic.get("park")
            and "P" in admitted["solved"]
            and f["locked"]
            and states.get("P", {}).get("dof") == 1
            and states["P"].get("command_ok") and states.get("N", {}).get("command_ok")
            and set(states["P"].get("engaged", ())) == set(states["N"].get("engaged", ()))
            and self.path("P/engage")
        )
        changes = logic.get("start_elements", {})
        counts = Counter(changes.get(k) for k in STARTS)
        starts = {}
        for s in STARTS:
            act = changes.get(s)
            starts[s] = bool(
                n
                and powered[s]["ratio"]
                and powered[s]["motion"]
                and powered[s]["actuators"]
                and powered[s]["oil"]
                and act
                and counts[act] == 1
                and set(states[s]["engaged"]) == set(states["N"]["engaged"]) | {act}
                and act not in states["N"]["engaged"]
            )
        return dict(powered=powered, adjacent=adjacent, auxiliary=dict(N=n, P=p, starts=starts),
                    system_oil=system)
