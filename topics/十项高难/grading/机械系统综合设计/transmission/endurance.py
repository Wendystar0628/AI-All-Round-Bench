"""Measured life spectra reusing the rated assembly and duty forces."""
from __future__ import annotations

import json
from math import fsum, isclose, isfinite, pi
from pathlib import Path

DUTIES = tuple(map(str, range(1, 13))) + ("R1", "R2")
DOUBLED = dict(standard=(), heavy=("1", "2", "3", "4", "R1", "R2"),
               cruise=("9", "10", "11", "12"))
SOURCES = ("mesh", "drag", "support", "seal_motor")


def require(condition, why):
    if not condition:
        raise ValueError(why)


def valid(x):
    return type(x) in (int, float) and isfinite(x) and x >= 0


def good(r):
    return r.get("ok") is True and not r.get("unresolved")


def load_schedule(ctx):
    doc = json.loads((Path(ctx.kit) / "conditions/endurance.json").read_bytes())
    require(doc["format"] == "transmission-endurance-v2"
            and doc["hours_each"] == ctx.cases["duty_hours"] == 6000
            and set(ctx.duty) == set(DUTIES) and set(doc["spectra"]) == set(DOUBLED),
            "incomplete endurance specification")
    base = ctx.cases
    require((base["engine_torque_Nm"], base["motor_torque_Nm"], base["max_input_torque_Nm"],
             base["shift"]["input_torque_Nm"]) == (1150, 450, 1600, 800),
            "base loads have been changed")
    for name, twice in DOUBLED.items():
        table = doc["spectra"][name]
        count = table["numerators"]
        require(set(count) == set(DUTIES) and all(
            type(n) is int and n > 0 and abs(n - ctx.duty[s]["time_fraction"] *
                                            (200 if s in twice else 100)) < 1e-10
            for s, n in count.items()) and sum(count.values()) == table["denominator"]
            and (name != "standard" or table["denominator"] == 100),
            "wrong duty weights: " + name)
    fractions = base.get("efficiency_fractions")
    require("levels" not in doc and fractions == [0.5, 1.0]
            and all(valid(x) for x in fractions)
            and base["shift"].get("transfer_s") == 0.080
            and base["shift"].get("speed_s") == 0.120,
            "wrong dual-load or shift schedule")
    return doc


def duty_summary(ctx, schedule):
    """Only durations change. Combine actual per-state forces, local damage and watts."""
    result = {}
    life = {r["support"] for r in ctx.rows if r["group"] == "support_life" and r.get("support")}
    life.update(r["support"] for r in ctx.rows if r["group"] == "support_damage" and r.get("support"))
    losses = {}
    for state in DUTIES:
        measure = ctx.losses.get(state, {})
        p = ctx.duty[state]
        pin = p["input_rpm"] * p["input_torque_Nm"] * pi / 30
        watts = measure.get("loss_W")
        terms = measure.get("subtotal_W", {})
        if (not measure.get("missing") and valid(watts) and watts < pin
                and valid(measure.get("input_W")) and isclose(pin, measure["input_W"])
                and set(terms) == set(SOURCES) and all(valid(v) for v in terms.values())
                and isclose(fsum(terms.values()), watts, abs_tol=1e-8)):
            losses[state] = (pin, watts)
    for label, table in schedule["spectra"].items():
        w = {s: n/table["denominator"] for s, n in table["numerators"].items()}
        incomplete = sorted(set(DUTIES) - losses.keys())
        power = loss = None
        components = {}
        if not incomplete:
            power, loss = [fsum(w[s]*losses[s][i] for s in DUTIES) for i in (0, 1)]
            components = {k: fsum(w[s]*ctx.losses[s]["subtotal_W"][k] for s in DUTIES)
                          for k in SOURCES}
        supports = {}
        for sid in sorted(life):
            terms = {}
            for s in DUTIES:
                r = ctx.duty_loads.get(s, {}).get("supports", {}).get(sid, {})
                if not valid(r.get("damage")) or not valid(r.get("damage_upper")):
                    continue
                # Each original row carries exactly 6000 * f_standard hours.
                factor = w[s] / ctx.duty[s]["time_fraction"]
                terms[s] = dict(damage=factor*r["damage"],
                                upper=factor*max(r["damage"], r["damage_upper"]),
                                hours=w[s]*schedule["hours_each"])
            missing = sorted(set(DUTIES)-terms.keys())
            damage = upper = None
            if not missing:
                damage = fsum(x["damage"] for x in terms.values())
                upper = fsum(x["upper"] for x in terms.values())
            supports[sid] = dict(damage=damage, upper=upper, by_state=terms, missing=missing,
                                 life_hours=6000/damage if damage else None,
                                 infinite=damage == 0, ok=upper is not None and upper <= 1+1e-9,
                                 unresolved=not missing and damage <= 1+1e-9 < upper)
        result[label] = dict(
            time_fraction=w, hours=6000, supports=supports, missing_states=incomplete,
            average_input_W=power, loss_W=loss, components_W=components,
            efficiency=1-loss/power if power else None,
            life_ok=all(good(r) for r in supports.values()),
            ok=not incomplete and all(good(r) for r in supports.values()))
    return result


def measure(ctx, schedule=None):
    return dict(spectra=duty_summary(ctx, load_schedule(ctx) if schedule is None else schedule))
