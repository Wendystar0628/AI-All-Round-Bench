"""Wet clutch/brake ratings per checks §3.3. No fitted or user-rated constants."""

from __future__ import annotations

from math import isfinite, pi, tau

from .elements_geometry import EPS, MeasurementError, require


def _static(cases, chambers, engaged):
    command = "engaged_MPa" if engaged else "released_MPa"
    return (cases[command]*chambers["apply"]["area_mm2"]
            - cases["lube_MPa"]*chambers.get("return",{}).get("area_mm2", 0.))


def pressure(ctx, e):
    """The static apply force is constant and RT force increases linearly.
    It therefore suffices to test the fully compressed spring(s)."""
    e.update(tc=None,capacity_Nm=None,force_limit=None)
    chambers = ctx.chambers[e["name"]]
    stat = _static(ctx.cases,chambers,True)
    fa = stat-e["fs1"]
    e.update(fa=fa, applied_oil_N=stat, released_oil_N=_static(ctx.cases,chambers,False))
    require(fa > 0., f"apply force does not overcome RT spring(s), net {fa:g} N",
            value=fa,min_value=0.,strict_min=True,static_oil_N=stat,
            spring_released_N=e["fs0"],spring_applied_N=e["fs1"])
    tc = e["mu"]*fa*e["rm"]*e["z"]/1000
    require(isfinite(tc) and tc > 0., "invalid friction capacity")
    if e["ok"]:
        e["tc"] = tc
    if all(e["end_areas"]):
        seats = []
        for i,(a,b) in enumerate(((e["piston"], e["plates"][0]),
                                  (e["backplate"], e["plates"][-1]))):
            limit = min(ctx.materials[ctx.parts[p].material]["bearing_MPa"] for p in (a,b))
            seats.append(dict(parts=[a,b], area_mm2=e["end_areas"][i],
                              pressure_MPa=fa/e["end_areas"][i], limit_MPa=limit))
        e["end_pressure"] = seats
        if "ring_limit" in e:
            e["force_limit"] = min(e["ring_limit"], e["af"]*e["p_limit"],
                                   *(v["area_mm2"]*v["limit_MPa"] for v in seats))
    # No fluid route is assumed. Only a mechanically complete assembly
    # can contribute capacity to the loaded shift solver.
    if e["mechanical_ok"]:
        e["capacity_Nm"] = tc
    return dict(value=fa, min_value=0., strict_min=True, static_oil_N=stat,
                spring_released_N=e["fs0"], spring_applied_N=e["fs1"],
                capacity_Nm=tc, force_limit_N=e["force_limit"],
                face_pressure_MPa=fa/e["af"], effective_mean_radius_mm=e["rm"])


def centrifugal(c, rpm, rho):
    """Additional axial force in N for the prescribed oil-filled chamber.

    The radial datum belongs to the measured, locally sealed co-rotating
    domain. A blocked inlet on another member affects supply availability,
    but it cannot change the radial integral of a verified local domain.
    """
    if rpm == 0:
        return 0.
    r0 = c.get("r0")
    require(c.get("valid") and c.get("local_sealed",c.get("sealed",False))
            and isinstance(r0,(float,int)) and not isinstance(r0,bool)
            and isfinite(r0) and 0 <= r0 <= c["ri"] + EPS,
            "unverified local co-rotating oil boundary or minimum radius")
    a, b, r = c["ri"]*.001, c["ro"]*.001, r0*.001
    omega = rpm*tau/60
    return pi*rho*omega**2*(b*b-a*a)*(.5*(b*b+a*a)-r*r)/2


def return_load(cases, chambers, rpm, fs0):
    """At both pressure limits, static oil loads are position-independent.
    In a uniform annular cavity the minimum wet radius does not change
    during travel. Linear RT force is weakest at the release stop.
    """
    stat = _static(cases, chambers, False)
    additional = {side:centrifugal(ch,rpm,cases["oil_density_kg_m3"])
                  for side,ch in chambers.items()}
    oil = stat + additional["apply"] - additional.get("return", 0.)
    needed = 1.2*max(0., stat, oil)
    return dict(oil_N=oil, static_oil_N=stat, centrifugal_N=additional,
                min_required_N=needed, spring_N=fs0, net_N=oil-fs0, net_static_N=stat-fs0,
                adequate=bool(fs0 > 0 and fs0+EPS >= needed))


def _rpm(rpm, body, base):
    value = rpm.get(body,0. if body == base else None)
    require(value is not None and isfinite(value), "missing measured shaft rpm")
    return float(value)


def _rate(ctx, e, name, state):
    data = e["ratings"][name] = dict(ok=False,operable=False,oil_available=False)
    group = "element_rating"
    parts = e["plates"]
    ename = e["name"]
    key = f"{ename}:{name}"
    base = dict(element=ename,state=name)
    flags = {}
    data["checks"] = flags

    def emit(label, passed, members, reason, **values):
        flags[label] = bool(passed)
        if not passed:
            values["reason"] = reason
        ctx.emit(group, f"{key}:{label}",passed,parts=members,item=label,**base,**values)

    def unresolved(label, reason, members, dependency):
        emit(label,False,members,str(reason),unresolved=True,dependency=dependency)

    if not e["ok"] or not state.get("solved"):
        unresolved("unresolved", "no measured state or pack kinematics", parts,
                   "element" if not e["ok"] else "kinematics")
        return
    engaged = ename in state["engaged"]
    data["engaged"] = engaged
    chambers = ctx.chambers.get(ename,{})
    verified = bool(e.get("mechanical_ok") and e.get("fs0") is not None and "apply" in chambers)
    data["oil_available"] = bool(chambers and "apply" in chambers and
        all(c.get("valid") and c.get("connected") and c.get("sealed") and c.get("flow")
            and c.get("physical") and c.get("local_sealed",True)
            and (name in c["pressure_states"] if "pressure_states" in c else c.get("pressure_known"))
            for c in chambers.values()))
    base["oil_available"] = data["oil_available"]
    data["plate_torque"] = {}
    actuator = [e["piston"],e["cylinder"],*e["spring_ids"]]
    rpm = state.get("rpm",{})
    try:
        steel = _rpm(rpm,e["a"],ctx.base)
        delta = steel-_rpm(rpm,e["b"],ctx.base)
        velocity = abs(delta)*tau/60*e["ro"]/1000
        data.update(delta_rpm=delta, speed_m_s=velocity)
        emit("speed", velocity <= e["v_limit"]+EPS, parts, "excess relative rim speed",
             value=velocity, max_value=e["v_limit"], delta_rpm=delta, radius_mm=e["ro"])
    except MeasurementError as exc:
        unresolved("speed", exc, parts, "kinematics")
    if engaged:
        fa = e.get("fa")
        if fa is None or fa <= 0:
            for label in ("capacity", "pressure", "ring_load", "end_pressure"):
                unresolved(label, "no positive measured apply force", actuator, "element.press")
            return
        data.update(oil_N=e["applied_oil_N"], spring_N=e["fs1"], clamp_N=fa, stop_N=0.)
        if state.get("balance_ok") and e["name"] in state.get("torque", {}) and e.get("tc") is not None:
            torque = float(state["torque"][ename])
            tc = e["tc"]
            data.update(torque_Nm=torque, capacity_Nm=tc,
                        plate_torque={p:f*torque for p,f in e["plate_torque"].items()})
            emit("capacity", tc+EPS >= 1.25*abs(torque), parts, "insufficient static capacity",
                 value=tc, min_value=1.25*abs(torque), torque_Nm=torque,
                 interface_torque_Nm=torque/e["z"], plate_torque_Nm=data["plate_torque"])
        else:
            unresolved("capacity","missing torque balance or measured capacity",parts,
                       "element.press" if e.get("tc") is None else "kinematics")
        p = fa/e["af"]
        data["face_pressure_MPa"] = p
        emit("pressure",p <= e["p_limit"]+EPS,parts,"excess friction face pressure",
             value=p,max_value=e["p_limit"],area_mm2=e["af"],clamp_N=fa)
        if e.get("ring_limit") is not None:
            emit("ring_load",fa <= e["ring_limit"]+EPS,
                 [e["backplate"],e["ring"],e["ring_host"]],"retaining ring overload",
                 value=fa,max_value=e["ring_limit"])
        else:
            unresolved("ring_load","no verified retaining ring load path",[e["backplate"]],"element.ring")
        if "end_pressure" in e:
            end = e["end_pressure"]
            ratio = max(p["pressure_MPa"]/p["limit_MPa"] for p in end)
            emit("end_pressure", all(p["pressure_MPa"] <= p["limit_MPa"]+EPS for p in end),
                 [e["piston"],parts[0],parts[-1],e["backplate"]],"end seat overload",
                 value=ratio,max_value=1.,contacts=end)
        else:
            unresolved("end_pressure","no verified loaded end contacts",actuator,"element.end_face")
    else:
        data.update(clamp_N=0.,torque_Nm=0.,plate_torque={p:0. for p in parts})
        # Return is independently measurable even if the thrust ring is
        # damaged or missing. An unverified chamber is never treated as dry.
        if not (e["checks"].get("seal") and "apply" in chambers and e.get("fs0") is not None):
            unresolved("return","missing chamber or spring evidence",actuator,
                       "element.spring" if e.get("fs0") is None else "element.chamber")
            return
        fs0 = e["fs0"]
        zero = _static(ctx.cases,chambers,False)
        data.update(spring_N=fs0, static_oil_N=zero, static_stop_N=max(0.,fs0-zero))
        e["return_force"][name] = {"zero":zero-fs0,"max":None}
        try:
            steel = _rpm(rpm,e["a"],ctx.base)
            result = return_load(ctx.cases,chambers,steel,fs0)
            data.update(result)
            data["stop_N"] = max(0.,-result["net_N"])
            e["return_force"][name]["max"] = result["net_N"]
            emit("return",result["adequate"],actuator,"insufficient spring return margin",
                 value=fs0,min_value=result["min_required_N"], rpm=steel,
                 strict_min=result["min_required_N"] == 0.,
                 oil_N=result["oil_N"],static_oil_N=zero,centrifugal_N=result["centrifugal_N"],
                 spring_applied_N=e["fs1"],r0_mm={s:c.get("r0") for s,c in chambers.items()},
                 local_sealed={s:c.get("local_sealed",c.get("sealed")) for s,c in chambers.items()})
        except MeasurementError as exc:
            unresolved("return",exc,actuator,"kinematics" if e["a"] not in rpm and
                       e["a"] != ctx.base else "oil")
    data["ok"] = verified and bool(flags) and all(flags.values())
    data["operable"] = bool(data["ok"] and data["oil_available"] and state.get("ok",True)
                            and state.get("command_ok",True))


def ratings(ctx):
    """Per-state ratings, leaving successful independent checks available."""
    for ename,e in sorted(ctx.element_data.items()):
        for name,state in sorted(ctx.states.items()):
            try:
                _rate(ctx,e,name,state)
            except Exception as exc:
                ctx.issue("element_rating",f"{ename}:{name}:unresolved", str(exc),
                          element=ename,state=name,item="unresolved",unresolved=True,
                          checker_error=type(exc).__name__,
                          parts=e.get("plates",[]))
