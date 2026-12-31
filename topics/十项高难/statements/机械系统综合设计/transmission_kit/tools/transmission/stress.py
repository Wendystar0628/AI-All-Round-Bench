"""Transmission checks 3.4: instance equilibrium, junctions, sections and pins.

All rows report physical measurements in kit units.  The only entry point
required by the runner is run(ctx).  No submitted force, section size,
capacity or self-reported material property is consumed.
"""

from __future__ import annotations

from collections import defaultdict
import json
from math import isfinite
from time import perf_counter
import numpy as np

from .stress_balance import Body, InfeasibleBalance
from .loads_model import load_bodies
from .stress_connections import (Connections, strength, spline_result, weld_result,
                                 fastener_results)
from .stress_forces import Applied
from .stress_geometry import SectionModel, SectionGeometryError
from .stress_phase import STILL
from .stress_parking import Locked
from . import stress_pins as pins
from . import stress_sections as sections
from . import stress_followers as followers


def _error(reason, dependency="connection"):
    message = str(reason) or "物理量未解"
    if isinstance(reason, InfeasibleBalance):
        return dict(ok=False, reason=message)
    result = dict(ok=False, unresolved=True, reason=message)
    # These are internal failures of a verified model, never measured overloads.
    if isinstance(reason, (SectionGeometryError, LookupError, AttributeError, TypeError, ArithmeticError,
                           AssertionError, np.linalg.LinAlgError, RuntimeError)):
        result.update(checker_error=type(reason).__name__)
    else:
        result.update(dependency=dependency)
    return result


def _value(row):
    # A solver failure must survive reduction even if another phase was overloaded.
    if row.get("checker_error"):
        return 3, 0.
    # A physical violation is stronger evidence than an unresolved case.
    rank = 0 if row.get("ok") else (2 if row.get("overload") or not row.get("unresolved") else 1)
    number = row.get("value",row.get("relative_residual"))
    return rank,abs(float(number)) if number is not None else 0.


def _policy(ctx):
    # An overload trial is a shallow copy with different external forces.
    # Never carry a decision from the nominal load into such a trial.
    policy = getattr(ctx, "stress_decisions", None)
    return policy if policy is not None and policy.ctx is ctx else None


class Envelope:
    def __init__(self,ctx,state):
        self.ctx = ctx
        self.state = state
        self.data = {}
        self.case = {}
        self.policy = _policy(ctx)
        self.certify = bool(self.policy and self.policy.certify(state))
        self.section_proof = None
        self.worst_ratio = 1.
        self.pending = [] if getattr(ctx, "checks", None) else None

    def omit_sections(self):
        if self.section_proof is None:
            return False
        self.policy.note(self.state, dict(scope="remaining_sections",
                                          group="stress", id=self.section_proof))
        return True

    def __call__(self,check,key,ans,**details):
        if self.pending is not None and check in ("section_plane", "section_cylinder"):
            self.pending.append((self.case, [(check, key, ans, details)]))
            return
        # Opposed static lock trials are separate proofs. A high-speed
        # envelope cannot establish (or erase) either signed load case.
        identity = [self.state, check, key]
        if self.case.get("kind") == "park":
            identity.append(self.case.get("torque_Nm", self.case.get("torq_Nm")))
        label = json.dumps(identity,separators=(",",":"),ensure_ascii=False)
        current = self.data.get(label)
        unknown = int(ans.get("unresolved",False)) + int((current or {}).get("unresolved_cases",0))
        cause = (current or {}).get("unresolved_reason") or ans.get("reason","未确认全部工况")
        # A later failed phase must not erase an earlier missing
        # prerequisite (or vice versa) when keeping a single witness.
        dependency = (current or {}).get("dependency") or ans.get("dependency")
        if current is not None and _value(current)>=_value(ans):
            current["cases"] += 1
            if unknown:
                current.update(unresolved=True,unresolved_cases=unknown,unresolved_reason=cause)
                if dependency:
                    current["dependency"] = dependency
            return
        row = dict(state=self.state,check=check,cases=1+(current["cases"] if current else 0))
        if self.case:
            row["case"] = self.case.get("kind")
            row["theta_rad"] = self.case.get("theta_rad",0.)
            if row["case"]=="park":
                row["parking_case"] = self.case.get("case_id", self.case.get("park_id"))
                row["parking_torque_Nm"] = identity[-1]
        row.update(details)
        row.update(ans)
        if not ans.get("ok") and not ans.get("unresolved"):
            row["overload"] = True
        if unknown:
            row.update(unresolved=True,unresolved_cases=unknown,unresolved_reason=cause)
            if dependency:
                row["dependency"] = dependency
        self.data[label] = row
        if (self.policy and self.state in self.ctx.duty
                and check in ("section_plane","section_cylinder")
                and row.get("overload") and not row.get("unresolved")
                and row.get("max_value",0.)>0 and row.get("value") is not None):
            ratio = row["value"]/row["max_value"]
            if isfinite(ratio):
                self.worst_ratio = max(self.worst_ratio,ratio)
        if self.policy and self.section_proof is None and self.policy.decided(self.state, row):
            self.section_proof = label

    def finish(self):
        if self.pending is not None:
            self.ctx.checks.records.append(self)
            return
        for key in sorted(self.data):
            self.ctx.emit("stress",key,**self.data[key])


class Verifier:
    def __init__(self,ctx,*,section_links=None):
        self.ctx = ctx
        # For independent parking cuts all reactions and local frames
        # were solved on the coordinator. Reuse the exact frame there.
        self.links = Connections(ctx) if section_links is None else section_links
        self.bodies = {}
        self.follower_frames = {}
        self.models = {}
        self.pins = {}
        self.selected = set(ctx.only.get("members",()))
        self.section_times = defaultdict(float)
        self.parking_pool = None
        if section_links is None:
            self._prepare()

    def _independent(self,record,kin):
        """Physical interface ratings and retention do not need a solved
        reaction network. Never infer internal branch torques here."""
        ctx = self.ctx
        state = record.state
        moving = state not in ("N","P")
        shaft = getattr(ctx,"shaft_splines",{})
        entries = [("input",float(ctx.cases["engine_torque_Nm"]) if moving else 0.)]
        if moving and kin.get("solved") and kin.get("ratio") is not None:
            entries.append(("output",-float(kin["ratio"])*ctx.cases["max_input_torque_Nm"]))
        elif state=="P":
            entries.extend(("output",t) for t in ctx.cases["parking"]["output_torques_Nm"])
        elif state=="N":
            entries.append(("output",0.))
        for name,t in entries:
            p = ctx.inputs.get(name)
            q = shaft.get(name,{})
            if not p or p!=q.get("part") or not q.get("ok"):
                continue
            try:
                if state == "P" and name == "output":
                    q = getattr(ctx, "park", {}).get("load_band", q)
                ans = spline_result(ctx,q,[p],t)
            except Exception as exc:
                ans = _error(exc)
            record("spline",("interface",name),ans,parts=[p],interface=name)
        q = shaft.get("rotor",{})
        jid = q.get("joint")
        if (q.get("ok") and jid in ctx.valid_joints and jid not in self.links.invalid
                and ctx.joints[jid].get("mode")=="fixed"):
            parts = ctx.joints[jid]["parts"]
            t = float(ctx.cases["motor_torque_Nm"]) if moving else 0.
            try:
                ans = spline_result(ctx,ctx.gear[jid],parts,t)
            except Exception as exc:
                ans = _error(exc)
            record("spline",("joint",jid),ans,joint=jid,parts=parts,interface="rotor")
        for (p,sids),seat in self.pins.items():
            ans = _error(seat,"pin_seats") if isinstance(seat,Exception) else dict(seat,ok=True)
            record("pin_ends",(p,sids),ans,parts=[p],member=p,supports=list(sids))
        for items in self.links.joints.values():
            for j in items:
                if j.source!="fastener":
                    continue
                unit = j.data["hardware"]
                if ctx.parts[unit].role!="pin":
                    continue
                gap = j.data["hardware_data"].get("axial_gap")
                if gap is not None:
                    ok = -1e-9<=gap<=.20+1e-9
                    ans = dict(ok=ok,value=gap,max_value=.20)
                    if not ok:
                        ans.update(reason="定位销游隙超限")
                    record("dowel_stops",(j.ref,unit),ans,hardware=unit,joint=j.ref,
                           parts=[*j.parts,unit])

    def _prepare(self):
        from .body_frames import body_frame

        ctx,links = self.ctx,self.links
        for bid in sorted(load_bodies(ctx)):
            body = ctx.bodies[bid]
            # Axially floating plates and pistons have their own measured
            # closed-force paths (elements and Applied._axial).
            if body.get("motion") in ("slide","spin_slide"):
                continue
            try:
                parts = tuple(p for p in body["parts"] if p in links.parts)
                if bid not in ctx.valid_bodies:
                    raise ValueError("刚体归属或传力连接未通过实体核验")
                if links.errors.get(bid):
                    raise ValueError(" / ".join(links.errors[bid][:3]))
                frame = body_frame(ctx, bid)
                center = np.array(frame.origin, dtype=float)
                if frame.motion != "park_slide":
                    center[0] = np.mean([ctx.com[p][0] for p in parts])
                self.bodies[bid] = Body(parts,links.joints[bid],center)
            except Exception as exc:
                self.bodies[bid] = exc
        for p,sids in pins.candidates(ctx):
            if self.selected and p not in self.selected:
                continue
            key = p,tuple(sorted(sids))
            try:
                seat = pins.pin_seats(ctx,p,sids)
                self.pins[key] = seat
            except Exception as exc:
                self.pins[key] = exc

    def _model(self,p,axis,limits=None):
        key = (p,tuple(axis[1:]),tuple(limits or []))
        checks = getattr(self.ctx, "checks", None)
        models = checks.pin_models if checks and limits is not None else self.models
        if key not in models:
            try:
                models[key] = SectionModel(self.ctx.world[p],axis,limits)
            except Exception as exc:
                models[key] = exc
        model = models[key]
        if isinstance(model,Exception):
            raise model
        return model

    def _pins(self,record):
        ctx = self.ctx
        for (p,sids),seat in self.pins.items():
            key = (p,sids)
            meta = dict(parts=[p],member=p,supports=list(sids))
            if isinstance(seat,Exception):
                record("pin_ends",key,_error(seat,"pin_seats"),**meta)
                record("pin_bending",key,_error(seat,"pin_seats"),**meta)
                continue
            record("pin_ends",key,dict(seat,ok=True),**meta)
            try:
                force = pins.local_reaction(record.case,p,sids)
                model = self._model(p,seat["axis"],seat["seats_mm"])
                result = pins.pin_bending(model,seat["radius_mm"],force,
                                          strength(ctx,[p],"bending_MPa"))
            except Exception as exc:
                result = _error(exc)
            record("pin_bending",key,result,**meta)

    def _joint(self,record,j,reactions):
        ctx = self.ctx
        ref = j.ref
        parts = list(j.parts)
        meta = dict(joint=ref,parts=parts)
        e = reactions[0]
        # Reactions and moments come from the same solved physical pose.
        # Only the final stress is reduced across trials by Envelope.
        if j.source=="weld":
            try:
                result = weld_result(ctx,j.data["mate"],e)
            except Exception as exc:
                result = _error(exc)
            record("weld",ref,result,**meta)
        elif j.source=="fastener":
            unit = j.data["hardware"]
            meta["parts"] = [*parts,unit]
            try:
                for check,key,ans in fastener_results(ctx,j,e):
                    record(check,(ref,key),ans,**meta)
            except Exception as exc:
                record("fastener",(ref,unit),_error(exc),hardware=unit,**meta)
        elif j.source=="spline":
            try:
                rotor = ctx.interface["motor"]["rotor"]
                if any(ctx.standard.get(p)==rotor for p in parts):
                    motor = ctx.shaft_splines["rotor"]
                    if not motor.get("ok") or motor.get("joint")!=ref:
                        raise ValueError("转子配对花键全长未证实")
                    meta["interface"] = "rotor"
                ans = spline_result(ctx,ctx.gear[ref],parts,e.moment[0]/1000)
            except Exception as exc:
                ans = _error(exc)
            record("spline",("joint",ref),ans,**meta)

    def _section(self,record,bid,p,actions):
        if self.selected and p not in self.selected:
            return
        ctx = self.ctx
        if p in ctx.standard or ctx.bodies[bid].get("motion")=="park_slide":
            return
        if not actions:
            return
        try:
            axis = self.links.axis(bid)
            if self.links.section_errors.get(p):
                raise ValueError(" / ".join(self.links.section_errors[p][:2]))
            # Keep only actions able to contribute to the torsional integral.
            # A finite weld footprint can contribute even at zero net torque.
            actions = [q for q in actions
                       if abs(q.twist(axis)) + getattr(q,"variation",STILL).twist > 0.
                       or ("patch" in q.region and not q.region["patch"].ring and
                           (np.any(q.force[1:]) or getattr(q,"variation",STILL).force))]
            if not actions:
                return
            limit = strength(ctx,[p],"shear_MPa")
            if hasattr(record, "defer_cut"):
                record.defer_cut(bid,p,axis,limit,actions)
                return
            if getattr(record, "pending", None) is not None:
                ctx.checks.section(record, bid, p, axis, limit, actions)
                return
            model = self._model(p,axis)
            error = None
        except Exception as exc:
            error = exc
        for flag,check in ((False,"section_plane"),(True,"section_cylinder")):
            if check in getattr(record,"verified",()):
                continue
            started = perf_counter()
            try:
                if error is not None:
                    raise error
                ans = sections.check(model,actions,flag,limit,
                                     certify=record.certify,
                                     samples=getattr(ctx,"score_samples",None),
                                     worst=getattr(record,"worst_ratio",1.),
                                     provisional=getattr(record,"provisional",False))
                ans["axis"] = axis
            except Exception as exc:
                ans = _error(exc)
            self.section_times[p,check] += perf_counter()-started
            record(check,p,ans,member=p,body=bid,parts=[p])

    def _failed(self,record,bid,reason,actions=()):
        ctx = self.ctx
        msg = _error(reason)
        members = ctx.bodies[bid]["parts"]
        record("balance",bid,msg,body=bid,parts=members)
        # A physically impossible balance is conclusive for this body, but
        # cannot prove that a particular weld or cut was overloaded.
        if not msg.get("unresolved"):
            msg = dict(ok=False, unresolved=True, dependency="balance", reason=msg["reason"])
        affected = {a.part for a in actions}
        if not hasattr(self, "_attachments"):
            self._attachments = defaultdict(list)
            for jid,row in ctx.joints.items():
                self._attachments[ctx.body_of.get(row["parts"][0])].append((jid,row))
        for jid,row in self._attachments.get(bid, ()):
            kind = row["type"]
            meta = dict(parts=row["parts"],joint=jid)
            if kind=="weld":
                record("weld",jid,msg,**meta)
            elif kind=="spline" and row.get("mode")=="fixed":
                record("spline",("joint",jid),msg,**meta)
            elif kind=="fixed":
                for unit in row.get("hardware",()):
                    record("fastener",(jid,unit),msg,hardware=unit,**meta)
            else:
                continue
            affected.update(row["parts"])
        for p in sorted(affected):
            if (p in ctx.standard or ctx.bodies[bid].get("motion")=="park_slide"
                    or (self.selected and p not in self.selected)):
                continue
            for check in ("section_plane","section_cylinder"):
                record(check,p,msg,parts=[p],member=p,body=bid)

    def _balance(self,record,bid,body,applied):
        actions = applied.actions[bid]
        if isinstance(body,(str,Exception)):
            self._failed(record,bid,body,actions)
            return
        if applied.errors.get(bid):
            self._failed(record,bid," / ".join(applied.errors[bid][:3]),actions)
            return
        if not actions and not body.joints:
            return
        try:
            reactions = list(body.reactions(actions))
        except Exception as exc:
            self._failed(record,bid,exc,actions)
            return
        record("balance",bid,dict(ok=True,unknowns=body.solver.A.shape[1],
                                  rank=body.solver.rank,**body.evidence),
               body=bid,parts=list(body.parts))
        if self.ctx.bodies[bid]["motion"]=="park_slide":
            for j,pair in reactions:
                self._joint(record,j,pair)
            return True
        grouped = defaultdict(list)
        for a in actions:
            grouped[a.part].append(a)
        for j,pair in reactions:
            self._joint(record,j,pair)
            if j.source.startswith("piston_"):
                followers.transmit(self.ctx,applied,j,pair[0],record)
            for a in pair:
                grouped[a.part].append(a)
        for p,acts in grouped.items():
            if record.omit_sections():
                break
            if (self.parking_pool is not None and record.case.get("kind")=="park"
                    and p not in self.ctx.standard
                    and (not self.selected or p in self.selected)):
                self.parking_pool.add(record.case,bid,p,acts,self.links.axis(bid))
            else:
                self._section(record,bid,p,acts)
        return True

    def _followers(self,record,applied):
        for bid,name in self.links.followers.items():
            actions = applied.actions[bid]
            if (not self.links.joints.get(bid) and not applied.errors.get(bid)
                    and not any(np.any(a.force) or np.any(a.moment) for a in actions)):
                continue
            engaged = name in applied.kin["engaged"]
            key = bid,engaged
            try:
                if key not in self.follower_frames:
                    self.follower_frames[key] = followers.frame(self.ctx,self.links,name,engaged)
                valid = self._balance(record,bid,self.follower_frames[key],applied)
            except Exception as exc:
                valid = False
                self._failed(record,bid,exc,actions)
            if not valid:
                host = self.ctx.element_data[name]["a"]
                applied.errors[host].append(f"{name} 活塞或随动件反力未解")

    def body(self, record, bid, body, load):
        try:
            self._balance(record, bid, body, load)
        except Exception as exc:
            self._failed(record, bid, exc, load.actions[bid])

    def state(self,state, *, collector=None):
        ctx = self.ctx
        record = Envelope(ctx,state) if collector is None else collector
        kin = ctx.states.get(state,{})
        cases = ctx.loads.get(state,{}).get("cases",())
        if not kin.get("balance_ok") or not kin.get("solved") or not cases:
            record("balance","missing",_error("极限工况三维载荷或传动平衡未解","support_balance"),parts=[])
            self._independent(record,kin)
            record.finish()
            return
        missing = {"max","zero"}-{c.get("kind") for c in cases}
        for kind in sorted(missing):
            record("balance",("case",kind),_error("缺少额定或静止工况","support_balance"),parts=[])
        if state=="P":
            self.parking_pool = Locked()
            measured = {c.get("torque_Nm",c.get("torq_Nm")) for c in cases if c.get("kind")=="park"}
            for t in sorted(set(ctx.cases["parking"]["output_torques_Nm"])-measured):
                record("balance",("park",t),_error("缺少已解的驻车承载反力","parking"),
                       parts=[ctx.inputs["output"]] if "output" in ctx.inputs else [],torque_Nm=t)
        for i,case in enumerate(cases):
            record.case = case
            try:
                load = Applied(ctx,self.links,state,case,record)
            except Exception as exc:
                record("balance",("case",i),_error(exc,"support_balance"),parts=[])
                continue
            self._pins(record)
            self._followers(record,load)
            if collector is None:
                for bid,body in self.bodies.items():
                    self.body(record, bid, body, load)
            else:
                collector.collect(self, load)
        if self.parking_pool is not None:
            if not (record.policy and record.policy.parking(self, record, self.parking_pool)):
                self.parking_pool.finish(self,record)
            self.parking_pool = None
        record.finish()


def run(ctx):
    """Run on verified geometry and solved nominal/local reaction cases."""
    checks = getattr(ctx, "checks", None)
    verifier = Verifier(ctx)
    only = set(ctx.only.get("states",()))
    policy = _policy(ctx)
    if policy and policy.distribute(verifier):
        checks.strength()
        return
    for state in ctx.cases["state_limits"]:
        if only and state not in only:
            continue
        if policy and policy.skip_state(state):
            continue
        start = perf_counter()
        verifier.section_times.clear()
        try:
            verifier.state(state)
        except Exception as exc:
            ctx.emit("stress",f"{state}/unresolved",check="balance",
                     state=state,parts=[],**_error(exc))
        if policy and policy.progress:
            top = sorted(verifier.section_times.items(),key=lambda item:-item[1])[:3]
            summary = " ".join(f"{part!r}/{kind}={t:.2f}s" for (part,kind),t in top)
            policy.progress(f"{state} done {perf_counter()-start:.3f}s  {summary}")
    if checks and checks.records:
        checks.strength()
