"""Classify verified parts and identify the physical driveline."""
from __future__ import annotations

from collections import defaultdict
from itertools import combinations


AREAS = ("housing", "input", "output", "gearing", "elements", "supports", "oil", "parking")
SEALS = {"rotary_seal", "piston_seal", "static_seal", "o_ring", "oil_seal"}


def _known(ctx, candidates):
    return {n for n in candidates if isinstance(n, str) and n in ctx.parts}


def _parts(row, simple, arrays):
    result = [row.get(k) for k in simple]
    for k in arrays:
        values = row.get(k)
        if isinstance(values, (list, tuple)):
            result.extend(values)
    return result


def expand(graph, seeds):
    found = {n for n in seeds if n}
    stack = list(found)
    while stack:
        u = stack.pop()
        for v in graph[u]:
            if v not in found:
                found.add(v)
                stack.append(v)
    return found


def _endpoint(ctx, key):
    """Identify the actual spinning member even on a short internal shaft.

    Kinematics checks its axis and rejects a conflicting external spline.
    The complete machine's interface tests verify extension and spline fit.
    """
    name = ctx.inputs.get(key)
    if not name or name not in ctx.world:
        return None
    body = ctx.body_of.get(name)
    if body not in ctx.valid_bodies or ctx.bodies[body]["motion"] != "spin":
        return None
    return body


class Inventory:
    def __init__(self, ctx):
        self.ctx = ctx
        self.rows = defaultdict(list)
        self.verified = {}
        # Inventory needs only these groups. Keep the heavy stress and path
        # histories out of this index. Duplicate witnesses must all pass.
        relevant = {"interface", "mount", "support", "rim", "base_seat",
                    "element", "parking", "oil"}
        for row in ctx.rows:
            group = row["group"]
            if group in relevant:
                self.rows[group].append(row)
                key = group, row["id"]
                self.verified[key] = (self.verified.get(key, True) and row["ok"]
                                      and not row.get("unresolved"))
        self.areas = {name: set() for name in AREAS}
        self.shafts = {key: _endpoint(ctx, key) for key in ("input", "output")}
        self.physical = defaultdict(set)
        self.fixed = defaultdict(set)
        self.gearing = set()
        self._map()
        self._transmission()
        self.unclassified = set(ctx.parts) - set().union(*self.areas.values())

    def _map(self):
        ctx, areas = self.ctx, self.areas
        def passed(group, key):
            return self.verified.get((group, key), False)

        # Interface measurements identify the participating parts independent
        # of their free-form labels. Multi-function parts remain in each role.
        for r in self.rows["interface"]:
            kind = r["id"].split(".")[0]
            group = {"front": "housing", "motor": "input", "input": "input",
                     "output": "output", "parking": "parking", "valve": "oil"}.get(kind)
            if group and r["ok"]:
                areas[group].update(_known(ctx, r.get("parts", ())))
        for key, body in self.shafts.items():
            if body:
                areas[key].add(ctx.inputs[key])
        for n, item in ctx.parts.items():
            if item.role in {"rotor", "stator"} and n in ctx.standard and (
                    passed("interface", "motor." + item.role) or n in areas["input"]):
                areas["input"].add(n)
            if item.role == "oil_seal" and n in ctx.standard and passed("mount", n):
                areas["output"].add(n)
            if item.role in {"bearing", "bushing"} and n in ctx.standard and passed("mount", n):
                areas["supports"].add(n)
            if n in ctx.standard and item.role in SEALS and passed("mount", n):
                areas["oil"].add(n)
        for info in ctx.support_data.values():
            if not info.get("ok"):
                continue
            areas["supports"].update(_known(ctx, info.get("parts", ())))
            for face in info.get("axial_faces", {}).values():
                if isinstance(face, dict):
                    areas["supports"].update(_known(ctx, face.get("parts", ())))
            areas["supports"].update(_known(ctx, info.get("point_parts", ())))
            unit = info.get("unit")
            if unit in ctx.parts:
                areas["supports"].add(unit)
        for r in self.rows["support"]:
            if r["ok"]:
                areas["supports"].update(_known(ctx, r.get("parts", ())))
        for rid, rim in ctx.rims.items():
            if rim["kind"] == "gear" and passed("rim", rid):
                self.gearing.add(rim["part"])
        for jid, row in ctx.joints.items():
            a, b = row["parts"]
            kind = row["type"]
            if kind == "mesh" and jid in ctx.valid_joints:
                self.gearing.update([a, b, row["carrier"]])
            if jid not in ctx.valid_joints:
                continue
            if kind == "bearing":
                areas["supports"].update((a, b))
            if kind == "spring":
                group = "parking" if ctx.parts[a].role == "parking_spring" else "elements"
                areas[group].update((a, b))
            if kind in ("fixed", "weld") or (kind == "spline" and row.get("mode") == "fixed"):
                self.fixed[a].add(b)
                self.fixed[b].add(a)
        # A brace, guide or drum rigidly attached to the seated casing is
        # part of its structure. Only follow verified links inside that body.
        if ctx.base in ctx.valid_bodies and passed("base_seat", ctx.base):
            members = set(ctx.bodies[ctx.base]["parts"])
            seats = {n for r in self.rows["base_seat"] if r["id"] == ctx.base for n in r["parts"]}
            links = {n: self.fixed[n] & members for n in members}
            areas["housing"].update(expand(links, seats & members))
        for name, row in ctx.elements.items():
            # A stack or measured set of mounts supplies local structure even
            # when the fluid supply, release spring or stroking evidence fails.
            parts = _known(ctx, _parts(row, ("piston", "cylinder", "backplate", "ring"),
                                       ("plates", "sides", "seals", "springs")))
            present = any(r["ok"] and r.get("element") == name and
                          r.get("item") in ("plate", "stack", "guides", "end_face", "sides")
                          for r in self.rows["element"])
            if present:
                areas["elements"].update(parts)
        if ctx.park.get("external"):
            if self.shafts["output"] and ctx.park.get("locked") and passed("parking", "structure"):
                areas["parking"].add(ctx.inputs["output"])
        elif any(r["ok"] and (r["id"] == "structure" or r["id"].startswith(("profiles/", "contacts/")))
                 for r in self.rows["parking"]):
            areas["parking"].update(_known(ctx, _parts(ctx.parking, ("output_lock",), ("members", "springs"))))
        for name, circuit in ctx.fluid.items():
            if name not in ctx.oil:
                continue
            confirmed_hosts = {r.get("segment") for r in self.rows["oil"]
                               if r.get("circuit") == name and r["ok"] and
                               r["id"].startswith(("wet/", "rebuild/", "feature/", "chamber/"))}
            for seg in circuit["segments"]:
                if not isinstance(seg, dict):
                    continue
                if not ctx.oil[name].get("geometry") and (not isinstance(seg.get("name"), str)
                        or seg["name"] not in confirmed_hosts):
                    continue
                host = seg.get("host")
                if isinstance(host, str) and host in ctx.parts:
                    areas["oil"].add(host)
                for table in ("plugs", "features", "openings"):
                    for record in (seg.get(table) if isinstance(seg.get(table), list) else ()):
                        if isinstance(record, dict):
                            names = _known(ctx, _parts(record, ("part", "journal", "cover",
                                            "inner_seal", "outer_seal"), ("seals",)))
                            areas["oil"].update(names)
        # Load-bearing links from physical rims include the rigid shafts,
        # pins, carriers and hubs actually attached to those links.
        for n in expand(self.fixed, self.gearing):
            if ctx.body_of.get(n) != ctx.base:
                areas["gearing"].add(n)
        for role in ("input", "output"):
            if self.shafts[role]:
                sources = {ctx.inputs.get(role)}
                for n in expand(self.fixed, sources):
                    if ctx.parts[n].role in ("shaft", "hub", "rotor", "spacer"):
                        areas[role].add(n)
        # Affix fasteners to actual hosts, never using the proposed fastener count.
        for r in self.rows["mount"]:
            name = r["id"]
            if not r["ok"] or name not in ctx.parts:
                continue
            if ctx.parts[name].role in ("screw", "pin"):
                for group, names in areas.items():
                    if names.intersection(r.get("parts", ())):
                        names.add(name)

    def _transmission(self):
        """Only installed torque links establish connectivity.

        Material and process limits are evaluated on the actual application
        (tooth rating, seat pressure, section strength, manufacture). A stock
        violation cannot change a rigid body's measured angular constraints.
        """
        ctx = self.ctx
        detached = set(getattr(ctx, "detached_base", ()))

        def connect(bodies):
            bodies = sorted({b for b in bodies if b and b != ctx.base})
            for a, b in combinations(bodies, 2):
                self.physical[a].add(b)
                self.physical[b].add(a)
        gears = {}
        for jid, j in ctx.joints.items():
            if j["type"] == "mesh":
                members = [*j["parts"], j["carrier"]]
                gears[jid] = members
                if jid in ctx.valid_joints and detached.isdisjoint(members):
                    connect(ctx.body_of.get(p) for p in members)
        self.invalid_controls = set()
        for name, row in ctx.elements.items():
            data = ctx.element_data.get(name, {})
            if data.get("ok") and detached.isdisjoint(row["sides"]):
                connect(data.get("sides", ()))
            else:
                self.invalid_controls.add(name)
        self.ends = {n for n in self.shafts.values() if n}
        self.connected = expand(self.physical, self.ends)
        self.both = (len(self.ends) == 2 and self.shafts["output"] in
                     expand(self.physical, [self.shafts["input"]]))
        self.meshes = {k for k, parts in gears.items()
                       if any(ctx.body_of.get(p) in self.connected for p in parts)}
        for jid in self.meshes:
            if jid in ctx.valid_joints:
                self.areas["gearing"].update(p for p in ctx.joints[jid]["parts"]
                                             if ctx.body_of.get(p) == ctx.base)
        self.network = self.both and all(detached.isdisjoint(gears[k]) for k in self.meshes)
