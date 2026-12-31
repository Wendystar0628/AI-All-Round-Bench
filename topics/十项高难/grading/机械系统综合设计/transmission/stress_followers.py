"""Axially sliding piston members and the reaction paths into their hosts."""

from __future__ import annotations

import numpy as np

from .stress_balance import Action, Body, Joint, vector
from .stress_connections import X, EYE, contact_patch, spline_region, spline_result
from .stress_geometry import props


def _guide_joints(ctx, links, raw, e, dx):
    for jid in raw["guides"]:
        row = ctx.joints[jid]
        m = ctx.mates[jid]
        if not m.get("ok") or jid not in ctx.valid_joints:
            raise ValueError("活塞径向导向未确认")
        moving,fixed = row["parts"]
        a,b = m["span_a"]
        c,d = m["span_b"]
        lo,hi = max(a+dx,c),min(b+dx,d)
        if hi<=lo:
            raise ValueError("当前行程的活塞导向无重合段")
        for t in (.25,.75):
            x = lo+t*(hi-lo)
            yz = m["origin"][1:]
            yield Joint.make([moving],"piston_guide",jid,[x-dx,*yz],
                             forces=EYE[1:],partner=links.owner(fixed),work=[x,*yz])
    for jid in raw["anti_rotation"]:
        row = ctx.joints[jid]
        if jid not in ctx.valid_joints:
            raise ValueError("活塞止转传力区未确认")
        if row["type"]=="spline":
            g = ctx.gear[jid]
            k = next(i for i,p in enumerate(row["parts"])
                     if ctx.body_of[p]==ctx.body_of[e["piston"]])
            moving,fixed = row["parts"][k],row["parts"][1-k]
            ra,rb = [ctx.rim_data[q] for q in row["rims"]]
            a,b = (ra,rb) if k==0 else (rb,ra)
            lo = max(a["x_mm"][0]+dx,b["x_mm"][0])
            hi = min(a["x_mm"][1]+dx,b["x_mm"][1])
            data = dict(g,width_mm=hi-lo,x_mm=[lo,hi])
            c,reg = spline_region(data,k)
            local = dict(reg,x=(lo-dx,hi-dx))
            yield Joint.make([moving],"piston_spline",jid,c-dx*X,moments=[X],
                             partner=links.owner(fixed),work=c,regions={moving:local},
                             work_region=reg,mesh=data,element=e["name"])
        else:
            for plane in ctx.mates[jid]["planes"]:
                moving,fixed = plane["parts"]
                c = vector(plane["center"])
                # At both limits of travel the measured overlap belongs to
                # the two finite trimmed faces. Recompute the overlap centre
                # instead of shifting both faces by the piston displacement.
                if dx:
                    _,c,_ = props(contact_patch(ctx, plane, stroke=dx))
                yield Joint.make([moving],"piston_plane",jid,c-dx*X,
                                 forces=[-vector(plane["n"])],positive=[0],
                                 partner=links.owner(fixed),work=c)


def frame(ctx,links,name,engaged):
    raw,e = ctx.elements[name],ctx.element_data[name]
    bid = ctx.body_of[e["piston"]]
    if not e.get("ok") or bid not in ctx.valid_bodies:
        raise ValueError("活塞构件或止转关系未确认")
    dx = e["dx"] if engaged else 0.
    relevant = [*links.joints[bid], *_guide_joints(ctx,links,raw,e,dx)]
    return Body(ctx.bodies[bid]["parts"],relevant,[ctx.com[e["piston"]][0],*e["yz"]])


def transmit(ctx,applied,j,e,record):
    name = j.data["partner"]
    host = ctx.body_of[name]
    reaction = Action(name,j.data["work"],-e.force,-e.moment,j.source,j.ref,
                      dict(j.data.get("work_region",{}),
                           solve_reference_N=e.region.get("solve_reference_N",0.)))
    applied.actions[host].append(reaction)
    if j.source=="piston_spline":
        parts = ctx.joints[j.ref]["parts"]
        result = spline_result(ctx,j.data["mesh"],parts,e.moment[0]/1000.)
        record("spline",("aux",j.ref),result,parts=parts,joint=j.ref,element=j.data["element"])
