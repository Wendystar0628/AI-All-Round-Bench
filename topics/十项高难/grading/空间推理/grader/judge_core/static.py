"""One installed correspondence supplies the assembly and profile measurements."""
from collections import Counter, defaultdict

import numpy as np
from scipy.spatial.distance import cdist

from judge_core.curves import linear, linears
from judge_core.drives import family
from judge_core.match import dotangle, host, joint, norm, position
from machine.model import solid
from tools.support import contacts


def placement_clusters(M):
    """Estimate support from actual installation paths; contact alone is not strength."""
    a=M.ans
    M.support_quality={}
    if not a.parts:return set(),0
    comps,_=contacts(a,a.world({},0),limit=1.25)
    supplied=set()
    for component in comps:
        # Any fixed material can contribute to the bed. A tiny fixed marker
        # or a floating fixture cannot substitute for an entire base.
        fixed=[k for k in component if host(a,k)=='world' and k not in a.bad]
        feet=[]
        for k in fixed:
            shape=solid(a.parts[k]['g'])
            z=shape.transform(np.ascontiguousarray(a.home[k][:3,:])).bounding_box()[2]
            feet.append((linear(z,(20.,100.)),shape.volume()))
        # Take at most a litre of material nearest the support plane. More
        # material higher up can neither dilute a good bed nor mask a gap.
        remaining=1_000_000.
        score=0.
        for proximity,volume in sorted(feet,reverse=True):
            amount=min(remaining,volume)
            score+=amount*proximity
            remaining-=amount
            if remaining<=0.:break
        strength=min(1.,score/1_000_000.)
        M.support_quality.update(dict.fromkeys(component,strength))
        if strength>=.5:supplied.update(component)
    return supplied,len(comps)


def grade(M,book):
    """Inspection diagnostics only. No still component releases another joint's credit."""
    R,A=M.ref,M.ans
    M.grounded,n=placement_clusters(M)
    return dict(corresponding=len(M.parts),solids=len(A.parts),supported=len(M.grounded),
                connected_components=n,moving_correspondences=len(M.bodies)-1,
                valid_work_matches=len(M.work),missing=len(R.parts)-len(M.parts),
                extra=len(A.parts)-len(M.parts))


def _layout(M,k,r,a):
    err=norm(r.centre-a.centre)
    span=norm(r.size)
    position=linear(err,(5.+.01*span,90.+.12*span))
    angle=dotangle(r.axis,a.axis)
    line=linear(angle,(2.,24.))
    radial=None
    if joint(M.ref,k)[0]=='r':
        # Evaluate axis separation at the level of the installed material.
        ref=r.point+r.axis*((r.centre-r.point)@r.axis)
        radial=norm(np.cross(ref-a.point,a.axis))
        line=.5*line+.5*linear(radial,(3.,46.))
    layout=float(np.mean(linears(np.log(np.maximum(a.size,.01)/np.maximum(r.size,.01)),(.08,.72))))
    mount=float(M.bodies.get(r.parent)==a.parent)
    support=np.average([M.support_quality.get(p,0.) for p in a.parts],
                       weights=[solid(g).volume() for g in a.geom])
    return dict(position=position,axis_fit=line,layout=layout,mount=mount,support=float(support),
                centre_error_mm=err,axis_angle_deg=angle,axis_offset_mm=radial,
                reference_parent=r.parent,submitted_parent=a.parent,
                reference_size_mm=r.size.tolist(),submitted_size_mm=a.size.tolist())


def _shape(M,r,a):
    # Reuse the installed correspondence. No second fitting pass may
    # move a feature to a different carrier or lend it to another axis.
    index={p:j for j,p in enumerate(a.parts)}
    pairs=[(i,index[M.parts[p]]) for i,p in enumerate(r.parts) if M.parts.get(p) in index]
    if not pairs:return dict(profile=0.,fit=0.,spacing=0.,paired=0)
    ids,js=np.asarray(pairs).T
    weights=np.array([M.weight[p] for p in r.parts])
    weights=weights[ids]/weights.sum()
    profiles=[M.form[r.parts[i]] for i in ids]
    # Compare dimensions and offsets in the local bore / guide system.
    # Neither a shift of the entire installation nor axial re-zeroing
    # changes these distances.
    gap=abs(r.radial[ids]-a.radial[js])
    width=abs(r.width[ids]-a.width[js])
    fits=.55*linears(gap,(.5,4.))+.45*linears(width,(.75,6.))
    # A flipped axis convention must not reverse the actual layout.
    sign=1. if r.axis@a.axis>=0. else -1.
    delta=abs(r.along[ids]-sign*a.along[js])
    distances=np.linalg.norm(r.offsets[ids],axis=1)
    error=abs(distances-np.linalg.norm(a.offsets[js],axis=1))
    intervals=.5*linears(delta,(1.,10.))+.5*linears(error,(1.,10.))
    neighbour_error=None
    if len(ids)>1:
        rr=cdist(r.offsets[ids],r.offsets[ids])
        aa=cdist(a.offsets[js],a.offsets[js])
        np.fill_diagonal(rr,np.inf)
        near=np.argsort(rr,axis=1)[:,:min(3,len(ids)-1)]
        differences=np.take_along_axis(abs(rr-aa),near,axis=1)
        neighbour_error=float(np.mean(differences))
        intervals=.5*intervals+.5*np.mean(linears(differences,(.8,8.)),axis=1)
    return dict(profile=min(1.,float(weights@profiles)),fit=min(1.,float(weights@fits)),
                spacing=min(1.,float(weights@intervals)),neighbour_error_mm=neighbour_error,
                paired=len(ids),radial_error_mm=float(np.mean(gap)),width_error_mm=float(np.mean(width)),
                axial_error_mm=float(np.mean(delta)),spacing_error_mm=float(np.mean(error)))


def _fixed(M,book):
    """Use the same solid assignment for the receiving fixture and fixed supports."""
    r=M.ref
    seats={r.owner(w['part']) for w in r.work.values() if w['kind']=='seat'}
    groups=defaultdict(list)
    for p in M.owned['world']:
        key=M.group(p)
        if r.owner(p) in seats:
            key='seat'
        elif key=='base' and r.owner(p)=='frame':
            # Only the reference defines these regions. A submitted bed can
            # have any fixed hierarchy, names, local origins or equivalent cuts.
            key='feet' if position(r,p)[2]<53. else 'bed'
        groups[key].append(p)
    anchors={'seat','feet','bed'}
    ref=M.ref_assemblies.get('drum')
    drum=M.ans_assemblies.get(M.bodies.get('drum'))

    def fit(p):
        # A change of rotor origin or sign must not move its physical axis.
        if not drum:return 0.
        a=position(M.ans,M.parts[p])
        b=position(r,p)
        return linear(norm((a-drum.axis_at(a))-(b-ref.axis_at(b))),'point')

    for key,parts in groups.items():
        weight=1. if key in anchors else 1./len(groups.keys()-anchors)
        group=M.group(parts[0])
        fixed=[p for p in parts if M.attachment(p)]
        total=sum(M.weight[p] for p in parts)
        placement=sum(M.weight[p]*linear(M.error[p],'point')*
                      (.7+.3*M.support_quality[M.parts[p]]) for p in fixed)/total
        profile=sum(M.weight[p]*M.form[p]*M.angle[p] for p in fixed)/total
        shape=profile
        if key in ('feet','bed'):
            relative=sum(M.weight[p]*M.form[p]*M.angle[p]*fit(p) for p in fixed)/total
            shape=.5*(profile+relative)
        data=dict(body=None,family='fixed',reference_parts=len(parts),paired=len(fixed),
                  observable=1.,max_error_mm=max((M.error[p] for p in fixed),default=None))
        if not fixed:
            data.update(state='missing',reason='未匹配到固定实料')
        book.add(group,'A','mount.fixed/'+key,placement,weight,geometry=placement,**data)
        if key in ('feet','bed'):
            data.update(profile=profile,drum_fit=relative)
        book.add(group,'B','shape.fixed/'+key,shape,weight,geometry=shape,**data)


def motion(tr,book):
    """Each column shares 4 points across fixed regions and 3.5 across moving assemblies."""
    M=tr.M
    _fixed(M,book)
    axes=[k for k in M.movers if k not in ('power','request','reset')]
    counts=Counter((M.group(k),family(k)) for k in axes)
    for k in axes:
        group=M.group(k)
        fam=family(k)
        weight=3.5/(len(counts)*counts[group,fam])
        u=M.bodies.get(k)
        r=M.ref_assemblies.get(k)
        a=M.ans_assemblies.get(u)
        observable=tr.observable.get(k,0.)
        evidence=dict(body=u,family=fam,observable=observable,reference_parts=len(M.owned[k]),
                      submitted_parts=len(a.parts) if a else 0)
        if r and a:
            mount=_layout(M,k,r,a)
            shape=_shape(M,r,a)
        else:
            evidence.update(state='missing',reason='未匹配到带实料的对应运动件')
            mount=dict(position=0.,axis_fit=0.,layout=0.,mount=0.,support=0.)
            shape=dict(profile=0.,fit=0.,spacing=0.,paired=0)
        placement=(.16*mount['position']+.14*mount['axis_fit']+.10*mount['layout']
                   +.30*mount['mount']+.30*mount['support'])
        local=.40*shape['profile']+.35*shape['fit']+.25*shape['spacing']
        book.add(group,'A','mount.'+k,min(observable,placement),weight,geometry=placement,**evidence,**mount)
        book.add(group,'B','shape.'+k,min(observable,local),weight,geometry=local,**evidence,**shape)
