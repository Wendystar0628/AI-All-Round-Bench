"""Structural board-test access on actual connected copper. No fault-yield extrapolation."""
from collections import defaultdict
import math
import warnings

RADIUS=.35
PITCH=1.27
FREE_PITCH=1.40

def group(part,role):
    if role in ('VSS','VDD','DC_BUS_NEG','DC_BUS_POS','AGND','DGND','AUX_RTN') or part.kind=='reg':
        return 'power'
    if part.kind=='port':
        if role.startswith('PHASE'):return 'power'
        if role.startswith('PWM'):return 'drive'
        if role in ('ENABLE','ENABLE_B','RESET_N','FAULT_N'):return 'protection'
        return 'sense'
    if part.kind=='fet':return 'drive' if role=='G' else 'power'
    if part.kind=='driver':
        if role in ('EN','FLT'):return 'protection'
        return 'drive'
    if part.kind in ('sense','ntc','ref','shunt'):return 'sense'
    if part.kind in ('cmp','and','inv','latch'):return 'protection'
    return None

def targets(d):
    """Use fitted component pin roles and pad geometry. A net name alone never adds a target."""
    import shapely as sh
    nets=defaultdict(list)
    groups=defaultdict(set)

    for p in d.byref:
        pins=[q for q in p.pads if q['net']]
        for q in pins:
            role=p.data['pins'][int(q['pin'])-1]
            k=group(p,role)
            if k:groups[q['net']].add(k)
            nets[q['net']].append((q['xy'],int(q['back']),p.ref,q['pin'],p.kind=='port'))
    targets={net:sorted(set(rows)) for net,rows in sorted(nets.items()) if groups[net]
             and len(set((r[2],r[3]) for r in rows))>1}
    pairs=set()
    for face in (False,True):
        pads=[q for p in d.byref if p.back==face for q in p.pads if q['net'] in targets]
        tree=sh.STRtree([q['shape'] for q in pads])
        for i,q in enumerate(pads):
            for j in tree.query(q['shape'],predicate='dwithin',distance=1.+1.e-6):
                if j>i and pads[j]['net']!=q['net']:
                    pairs.add(tuple(sorted((q['net'],pads[j]['net']))))
    # A guard short to either DC rail is a separate structural test, even with wide pitch.
    for port in ('PPLUS','PMINUS'):
        rail=d.ports[port].pads[0]['net']
        if rail in targets:
            pairs.update(tuple(sorted((rail,k))) for k in targets if k!=rail)
    # Keep geometry, not net names or reference designators, as the fixture tie-break.
    targets=dict(sorted(targets.items(),key=lambda kv:sorted(r[:2] for r in kv[1])))
    rank={net:i for i,net in enumerate(targets)}
    return targets,{net:sorted(groups[net]) for net in targets},sorted(pairs,key=lambda p:sorted(map(rank.get,p)))

def assembly(d):
    import shapely as sh
    issues=[]; stencils=[]; contacts=0
    for face in (0,1):
        fitted=[p for p in d.byref if p.kind not in ('tim','mount') and int(p.back)==face]
        pads=[(p,q) for p in fitted for q in p.pads]
        tree=sh.STRtree([q['shape'] for p,q in pads])
        for i,(p,q) in enumerate(pads):
            a=q['shape']
            for j in tree.query(a,predicate='dwithin',distance=.20):
                if j<=i:continue
                b,z=pads[j]
                gap=a.distance(z['shape'])
                if p!=b and gap<.20-1.e-6:
                    issues.append(dict(kind='pad_gap',refs=[p.ref,b.ref],gap_mm=gap))
            if p.kind=='port':continue
            contacts+=1
            # The assembler generates its own apertures from the pad library, not from a user's paste edits.
            land=next(z for z in p.data['pads'] if z['pin']==q['pin'])
            w,h=land['w'],land['h']
            big=p.kind=='fet' and w*h>=4.
            nx,ny=(math.ceil(w/1.5),math.ceil(h/1.5)) if big else (1,1)
            factor=.80 if big else .95
            x,y=w*factor/nx,h*factor/ny
            ratio=x*y/(.20*(x+y))
            if big:
                stencils.append(dict(ref=p.ref,pin=q['pin'],columns=nx,rows=ny,opening_mm=[x,y],
                                     n=nx*ny,area_ratio=ratio,area_fraction=factor**2))
            if min(x,y)<.15 or ratio<.66:
                issues.append(dict(kind='release',refs=[p.ref],pin=q['pin'],ratio=ratio))
        for p in fitted:
            for i in tree.query(p.body,predicate='dwithin',distance=.10):
                r,q=pads[i]
                gap=p.body.distance(q['shape'])
                if r!=p and gap<.10-1.e-6:
                    issues.append(dict(kind='body_to_pad',refs=[p.ref,r.ref],gap_mm=gap))
    return contacts,stencils,issues

def track_islands(metal,via):
    """Connected copper components, including barrels. Floating copper gets no probe credit."""
    import numpy as np
    import shapely as sh
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from copper import poly_iter
    geom=[]; layer=[]; rows=[]; cols=[]
    for j,region in metal:
        for part in poly_iter(region):
            geom.append(part);layer.append(j)
    tree=sh.STRtree(geom)
    for pt in via:
        ids=tree.query(sh.Point(pt),predicate='intersects')
        for i in ids[1:]:
            rows.append(ids[0]);cols.append(i)
    graph=coo_matrix((np.ones(len(rows)),(rows,cols)),shape=(len(geom),)*2)
    _,labels=connected_components(graph,directed=False)
    def component(x,j,margin):
        p=sh.Point(x)
        for i in tree.query(p,predicate='intersects'):
            if layer[i]==j and (not margin or geom[i].boundary.distance(p)>=margin-1.e-6):
                return int(labels[i])
        return None
    return component

def sections(pts,external,metal,holes,pads,contacts,last):
    """Cut only this net. Check the copper component containing each physical end."""
    import numpy as np
    import shapely as sh
    span,a,b=max((math.dist(x,z),x,z) for i,(x,*_) in enumerate(pts) for z,*_ in pts[i+1:])
    if span<3.:return None
    start=np.array(a);end=np.array(b)
    axis=(end-start)/span
    along=np.array([-axis[1],axis[0]])*150.
    def access(mid):
        halves=[]
        for side,at in ((-1,a),(1,b)):
            cut=mid+.05*side*axis
            clip=sh.Polygon([cut-along,cut+along,cut+along+150*side*axis,cut-along+150*side*axis])
            halfmetal=[(j,m.intersection(clip)) for j,m in metal]
            remain=[v for v,_ in holes if (np.array(v)-mid)@axis*side>.05]
            component=track_islands(halfmetal,remain)
            ids={component(x,last*face,0) for x,face,*_ in pts if x==at}
            ids.discard(None)
            direct=any(component(x,last*face,0) in ids for x,face in external)
            pins=[i for i,z in contacts if (np.array(z['xy_mm'])-mid)@axis*side>=.40 and
                  component(z['xy_mm'],last*(z['side']=='B'),0) in ids]
            halves.append((direct,pins))
        return halves
    baseline=access((start+end)*.5)
    expanded=[]
    for region in (25,50,75):
        skipped=[]
        row=dict(region_pct=region,at_pct=None,skipped=skipped,halves=[])
        for delta in (0,-5,5,-10,10):
            at=region+delta
            mid=start+(at/100)*(end-start)
            line=sh.LineString([mid-along,mid+along])
            if any(p.distance(line)<=.05 for p in pads):reason='穿过实装焊盘'
            elif any(line.distance(sh.Point(v))<=r+.05 for v,r in holes):reason='穿过过孔钻孔'
            else:
                row.update(at_pct=at,halves=baseline if at==50 else access(mid))
                break
            skipped.append(dict(at_pct=at,reason=reason))
        expanded.append(row)
    return dict(ends_mm=[a,b],halves=baseline,expanded=expanded)

def branch_sections(pts,external,metal,holes,pads,contacts,last):
    """Isolate off-axis terminal clusters with a circumferential break.
    A contact must stay on the actual terminal island after clipping all layers.
    """
    import shapely as sh
    xypts=sorted(set(x for x,*_ in pts))
    if len(xypts)<3:return []
    _,a,b=max((math.dist(x,z),x,z) for i,x in enumerate(xypts) for z in xypts[i+1:])
    sections=[]
    for center in xypts:
        if center in (a,b):continue
        far=max(xypts,key=lambda x:math.dist(x,center))
        span=math.dist(center,far)
        if span<3.:continue
        circ=sh.Point(center)
        chosen=None
        # Do not let short decoupling stubs hide the longer branch that feeds them.
        for r in (2.5,2.,3.,1.5,3.5,4.):
            if span<r+1:continue
            disk=circ.buffer(r,quad_segs=32)
            if any(disk.boundary.distance(p)<=.05 for p in pads):continue
            if any(abs(math.dist(center,v)-r)<=dia+.052 for v,dia in holes):continue
            chosen=r
            break
        if chosen is None:continue
        halves=[]
        for side,at in ((-1,center),(1,far)):
            clip=circ.buffer(r+.05*side,quad_segs=32)
            cut=[(j,m.intersection(clip) if side<0 else m.difference(clip)) for j,m in metal]
            remain=[v for v,_ in holes if (math.dist(v,center)-r)*side>.05]
            islands=track_islands(cut,remain)
            ids={islands(x,last*f,0) for x,f,*_ in pts if x==at}
            ids.discard(None)
            direct=any(islands(x,last*f,0) in ids for x,f in external)
            pins=[i for i,z in contacts if (math.dist(z['xy_mm'],center)-r)*side>=.402 and
                  islands(z['xy_mm'],last*(z['side']=='B'),0) in ids]
            halves.append((direct,pins))
        sections.append(dict(center_mm=center,radius_mm=r,other_mm=far,halves=halves))
    return sections

def critical_report(cuts,groups,contacts,setup,missed,expanded):
    selected={id(c) for c in setup}
    chosen={i for i,c in enumerate(contacts) if id(c) in selected}
    records={};gaps=[];coverage={};total=hits=0
    for key,labels in groups.items():
        if 'power' in labels:continue
        rows=[]
        for cut in cuts.get(key,{}).get('branches',[]):
            ends=[]
            for direct,pins in cut['halves']:
                n=len(chosen.intersection(pins))
                ends.append(dict(direct=direct,candidates=len(pins),selected=n,accessible=direct or n>0))
            ok=all(z['accessible'] for z in ends)
            if not ok:gaps.append(dict(net=key,center_mm=cut['center_mm']))
            total+=1;hits+=int(ok)
            rows.append(dict(center_mm=cut['center_mm'],radius_mm=cut['radius_mm'],
                             other_mm=cut['other_mm'],ends=ends,accessible=ok))
        if rows:records[key]=rows
        value=expanded.get(key,{}).get('coverage')
        if value is None:value=1.
        if rows:value=min(value,sum(x['accessible'] for x in rows)/len(rows))
        coverage[key]=0. if key in missed else value
    results={}
    for g in ('drive','sense','protection'):
        members={k:v for k,v in coverage.items() if g in groups[k]}
        if members:
            results[g]=dict(nets=members,coverage=math.fsum(members.values())/len(members))
    return dict(critical_groups=results,critical_coverage=min((x['coverage'] for x in results.values()),default=0.),
                branch_cuts=records,branch_gaps=gaps,branch_total=total,branch_accessible=hits)

def candidates(d,netpins,metal,vias,groups):
    """Count only effective electrical contacts. Candidate guard distances include fixture error."""
    import numpy as np
    import shapely as sh
    from import_board import pcb, xy, MM
    last=len(d.layers)-1
    regions=defaultdict(list);drills=defaultdict(list)
    for (name,j),m in metal.items():
        if name in netpins:regions[name].append((j,m))
    pads=defaultdict(list)
    for part in d.byref:
        for pad in part.pads:pads[pad['net']].append(pad['shape'])
    for net,x,dia in vias:drills[net].append((x,dia/2))
    external={k:[(row[0],row[1]) for row in pts if row[4]] for k,pts in netpins.items()}
    valid=defaultdict(list); rejected=[]
    holes=sh.STRtree([sh.Point(pt).buffer(dia/2) for _,pt,dia in vias])
    mounts=sh.STRtree([sh.Point(a) for a in d.cat.fit['mounts_mm']])
    for face,mask in ((0,pcb.F_Mask),(1,pcb.B_Mask)):
        j=last*face
        fitted=[p for p in d.byref if int(p.back)==face and p.kind!='mount']
        bodies=[p.body for p in fitted]
        if not face:
            center=np.mean([a['xy'] for a in d.ports['CTRL'].pads],axis=0)
            half=np.array(d.cat.fit['ctrl_shroud_mm'])/2
            bodies.append(sh.box(*(center-half),*(center+half)))
        bodies=sh.STRtree(bodies)
        paste=sh.STRtree([q['shape'] for p in fitted for q in p.pads])
        loose=[(q['xy'],sh.Point(q['xy']).distance(q['shape'].boundary),q['net'],'dnp')
               for p in d.parts.values() if not p.fit and int(p.back)==face for q in p.pads]
        for draw in d.board.GetDrawings():
            if (draw.GetLayer()==mask and isinstance(draw,pcb.PCB_SHAPE) and
                    draw.GetShape()==pcb.SHAPE_T_CIRCLE and draw.IsSolidFill()):
                loose.append((xy(draw.GetCenter()),(draw.GetRadius()+draw.GetWidth()/2)/MM,'','mask'))
        keys=[n for n in netpins if (n,j) in metal]
        copper=sh.STRtree([metal[n,j] for n in keys])
        for pos,r,net,kind in sorted(set(loose)):
            p=sh.Point(pos); why=None
            if r<RADIUS-1.e-6:why='diameter'
            elif d.outline.boundary.distance(p)<.90 or not d.outline.covers(p):why='board_edge'
            elif len(bodies.query(p,predicate='dwithin',distance=.65)):why='body'
            elif len(mounts.query(p,predicate='dwithin',distance=d.cat.fit['head_r_mm']+.65)):why='fastener'
            elif len(paste.query(p,predicate='dwithin',distance=r+.15)):why='solder'
            elif len(holes.query(p,predicate='dwithin',distance=r+.10)):why='drill'
            else:
                # A DNP pad uses the library aperture. Graphic windows must lie within the same copper land.
                names=[keys[i] for i in copper.query(p,predicate='intersects')
                       if metal[keys[i],j].boundary.distance(p)>=r+(.05 if kind=='mask' else 0.)-.001]
                if len(names)!=1 or (net and net!=names[0]):why='copper'
                else:net=names[0]
            entry=dict(xy_mm=pos,side='FB'[face],type=kind)
            if why:rejected.append(dict(entry,reason=why))
            else:valid[net].append(entry)
    # A plated barrel makes the opposite face usable only if it actually joins the relevant net.
    contacts=[]; cuts={}
    for net,pts in netpins.items():
        first=len(contacts)
        if valid[net]:
            component=track_islands(regions[net],[v for v,_ in drills[net]])
            valid_ids={component(x,last*face,0) for x,face,*_ in pts}
            valid_ids.discard(None)
            for entry in valid[net]:
                if component(entry['xy_mm'],last*(entry['side']=='B'),0) in valid_ids:
                    contacts.append(dict(entry,net=net))
                else:rejected.append(dict(entry,reason='floating'))
        case=sections(pts,external[net],regions[net],drills[net],pads[net],
                      list(enumerate(contacts[first:],first)),last)
        if case:
            if 'power' not in groups[net]:
                case['branches']=branch_sections(pts,external[net],regions[net],drills[net],pads[net],
                                                  list(enumerate(contacts[first:],first)),last)
            cuts[net]=case
    return contacts,external,cuts,rejected

def requirements(nets,contacts,external,cuts):
    """Independent structural trials. A central section reusing the baseline counts once."""
    pins=defaultdict(list)
    for i,c in enumerate(contacts):pins[c['net']].append(i)
    for net in nets:
        yield 'net',net,0,[(bool(external[net]),pins[net])]
        if net not in cuts:continue
        case=cuts[net]
        yield 'baseline',net,0,case['halves']
        for i,q in enumerate(case.get('expanded',[])):
            if q['halves'] and q['at_pct']!=50:yield 'expanded',net,i,q['halves']
        for i,q in enumerate(case.get('branches',[])):
            yield 'branch',net,i,q['halves']

def fixture(nets,contacts,external,cuts,pairs):
    """One fixed fixture. Preserve nominal access before optimising contact loss."""
    import numpy as np
    import shapely as sh
    from scipy.optimize import milp, Bounds, LinearConstraint
    from scipy.sparse import coo_matrix
    from formal import Incomplete
    n=len(contacts)
    z=n+2
    expense=[15000]*n+[0,0,550000]
    value=[0]*(n+3)
    rows=[];cols=[];vals=[];ub=[]
    def limit(items,maximum):
        for col,x in items:rows.append(len(ub));cols.append(col);vals.append(x)
        ub.append(maximum)
    def var(v):
        value.append(v);expense.append(0);return len(value)-1
    limit([(n,1),(n+1,1),(z,-1)],1)
    close=[]
    for face in (0,1):
        pins=[i for i,a in enumerate(contacts) if a['side']=='FB'[face]]
        tree=sh.STRtree([sh.Point(contacts[i]['xy_mm']) for i in pins])
        for j,i in enumerate(pins):
            limit([(i,1),(n+face,-1)],0)
            for k in tree.query(tree.geometries[j],predicate='dwithin',distance=FREE_PITCH):
                if k>=j:continue
                other=pins[k]
                dist=math.dist(contacts[i]['xy_mm'],contacts[other]['xy_mm'])
                if dist<=PITCH-1.e-6:limit([(i,1),(other,1)],1)
                elif dist<FREE_PITCH:close.append((i,other,1.-pitch_quality(dist)))
    access={}
    for key in nets:
        j=access[key]=var(3)
        limit([(j,1)]+[(i,-1) for i,p in enumerate(contacts) if p['net']==key],int(bool(external[key])))
    shorts=[]
    for pair in pairs:
        j=var(1);shorts.append(j)
        for k in pair:limit([(j,1),(access[k],-1)],0)
    opens={}
    for key,case in cuts.items():
        j=opens[key]=var(2)
        for direct,pins in case['halves']:
            limit([(j,1)]+[(i,-1) for i in pins],int(direct))
    def solve(objective=None,integer_count=None):
        # Integer coefficients. One coverage unit dominates every possible price difference.
        charge=np.array(expense)//5000
        cost=charge-(charge.sum()+1)*np.array(value) if objective is None else objective
        mat=coo_matrix((vals,(rows,cols)),shape=(len(ub),len(cost))).tocsc()
        integrality=np.ones(len(cost))
        if integer_count is not None:integrality[integer_count:]=0
        with warnings.catch_warnings():
            warnings.filterwarnings('ignore',message=r"Unrecognized options detected: .*threads.*",
                                    category=RuntimeWarning)
            opt=milp(cost,integrality=integrality,bounds=Bounds(0,1),
                     constraints=LinearConstraint(mat,-np.inf,ub),options={'mip_rel_gap':0.,'threads':1,'time_limit':30.})
        if not opt.success:raise Incomplete('探针夹具未解出 '+str(opt.message))
        chosen=opt.x.copy()
        chosen[:integer_count]=np.rint(chosen[:integer_count])
        if np.max(np.abs(opt.x-chosen))>1.e-5 or np.any(mat@chosen>np.asarray(ub)+1.e-6):
            raise Incomplete('针床求解不满足间距或可达约束')
        return chosen[:integer_count].astype(int)
    chosen=solve()
    # Retain every baseline measurement, but allow different pins to perform it.
    for j,v in enumerate(value):
        if v and chosen[j]:limit([(j,-1)],-1)
    value[:]=[0]*len(value)
    for case in cuts.values():
        valid=[q for q in case.get('expanded',[]) if q['halves']]
        for q in valid:
            j=var(6//len(valid))  # lcm(1,2,3) gives each measurable net exactly six units
            for direct,pins in q['halves']:
                limit([(j,1)]+[(i,-1) for i in pins],int(direct))
    if len(value)>len(chosen):chosen=solve()
    # Preserve each covered line cut, then optimise off-axis branches on the same pins.
    for j,v in enumerate(value):
        if v and chosen[j]:limit([(j,-1)],-1)
    value[:]=[0]*len(value)
    for case in cuts.values():
        for q in case.get('branches',[]):
            j=var(1)
            for direct,pins in q['halves']:
                limit([(j,1)]+[(i,-1) for i in pins],int(direct))
    if len(value)>len(chosen):chosen=solve()
    for j,v in enumerate(value):
        if v and chosen[j]:limit([(j,-1)],-1)
    value[:]=[0]*len(value)
    robust=[]
    for _,_,_,ends in requirements(nets,contacts,external,cuts):
        # Each non-connector end needs two different selected locations.
        needs=[pins for direct,pins in ends if not direct]
        if not needs or any(len(pins)<2 for pins in needs):continue
        j=var(1);robust.append(j)
        for pins in needs:limit([(j,2)]+[(i,-1) for i in pins],0)
    if robust:chosen=solve()
    if close and chosen[:n].sum():
        # At fixed retention and price the pin count is fixed: a second face
        # costs 550000, not an integer multiple of a pin (15000).
        if robust:limit([(j,-1) for j in robust],-sum(chosen[j] for j in robust))
        limit([(i,x//5000) for i,x in enumerate(expense) if x],
              sum(x//5000*chosen[i] for i,x in enumerate(expense) if x))
        count=len(value)
        penalty={i:var(0) for i in sorted({x for a,b,_ in close for x in (a,b)})}
        worst=var(0)
        for i,j,loss in close:
            for end in (i,j):limit([(i,loss),(j,loss),(penalty[end],-1)],loss)
        for col in penalty.values():limit([(col,1),(worst,-1)],0)
        objective=np.zeros(len(value))
        objective[list(penalty.values())]=1.
        objective[worst]=sum(chosen[:n])
        chosen=solve(objective,count)
    setup=[contact for i,contact in enumerate(contacts) if chosen[i]]
    missed=[k for k,j in access.items() if not chosen[j]]
    bridges=[pair for pair,j in zip(pairs,shorts) if not chosen[j]]
    gaps=[k for k,j in opens.items() if not chosen[j]]
    return setup,missed,bridges,gaps

def expanded_report(cuts,contacts,setup,net_coverage):
    """Each net with a midpoint test contributes once, even if every extra cut is obstructed."""
    selected={id(c) for c in setup}
    chosen={i for i,c in enumerate(contacts) if id(c) in selected}
    records={};gaps=[];unmeasurable=[];fractions=[]
    for net,case in cuts.items():
        rows=[]
        for q in case['expanded']:
            ends=[]
            for direct,pins in q['halves']:
                hits=len(chosen.intersection(pins))
                ends.append(dict(direct=direct,candidates=len(pins),selected=hits,accessible=direct or hits>0))
            ok=all(z['accessible'] for z in ends) if ends else None
            reason='、'.join(side+('无可达接触' if not z['candidates'] else '固定针床未选中')
                            for side,z in zip(('首端','末端'),ends) if not z['accessible'])
            if not ends:reason='所有候选截面均受阻'
            if ok is False:gaps.append(f"{net}@{q['region_pct']}")
            rows.append(dict(region_pct=q['region_pct'],at_pct=q['at_pct'],skipped=q['skipped'],
                             ends=ends,accessible=ok,reason=reason))
        total=sum(z['accessible'] is not None for z in rows)
        hits=sum(z['accessible'] is True for z in rows)
        baseline=all(direct or not chosen.isdisjoint(pins) for direct,pins in case['halves'])
        coverage=hits/total if total else None
        if not total:unmeasurable.append(net)
        # Keep missing sections distinct from failed sections for the branch and category checks.
        fractions.append(coverage if total else float(baseline))
        records[net]=dict(total=total,accessible=hits,coverage=coverage,
                          baseline_accessible=baseline,sections=rows)
    return dict(expanded=records,expanded_unmeasurable=unmeasurable,expanded_gaps=gaps,
                expanded_total=sum(r['total'] for r in records.values()),
                expanded_accessible=sum(r['accessible'] for r in records.values()),
                expanded_coverage=math.fsum(fractions)/len(fractions) if fractions else net_coverage)

def pitch_quality(distance):
    return max(0.,min(1.,(distance-PITCH)/(FREE_PITCH-PITCH)))

def contact_trials(nets,contacts,external,cuts,setup):
    # Store indices into the final fixture, not into the unselected candidate pool.
    lookup={id(c):i for i,c in enumerate(setup)}
    selected={i:lookup[id(c)] for i,c in enumerate(contacts) if id(c) in lookup}
    return [dict(kind=kind,net=net,index=index,
                 ends=[dict(direct=bool(direct),probes=sorted(selected[i] for i in pins if i in selected))
                       for direct,pins in ends])
            for kind,net,index,ends in requirements(nets,contacts,external,cuts)]

def robustness(detail,trials):
    """Recount independent access requirements on a single, immutable fixture."""
    contacts=detail['contacts']
    nets=set().union(*detail['groups'].values())
    connectors=set(detail['connector_nets'])
    bynet=defaultdict(list)
    for i,c in enumerate(contacts):
        if (c['net'] not in nets or c['side'] not in ('F','B') or len(c['xy_mm'])!=2 or
                not all(math.isfinite(v) for v in c['xy_mm'])):raise ValueError('探针位置无效')
        bynet[c['net']].append(i)
    if (len(contacts)!=detail['probes'] or len(nets)!=detail['critical_nets'] or
            not connectors<=nets or nets-connectors-set(bynet)!=set(detail['unreachable'])):
        raise ValueError('关键网络与夹具记录不一致')
    expected={('net',net,0):None for net in nets}
    for net in detail['cut_ends_mm']:
        expected['baseline',net,0]=None
        for j,row in enumerate(detail['expanded'][net]['sections']):
            if row['at_pct'] is not None and row['at_pct']!=50:
                expected['expanded',net,j]=row['ends']
        for j,row in enumerate(detail['branch_cuts'].get(net,[])):
            expected['branch',net,j]=row['ends']
    records=[]
    direct_only=0
    for r in trials:
        kind,net,index,ends=r['kind'],r['net'],r['index'],r['ends']
        key=kind,net,index
        if key not in expected or type(index)!=int or len(ends)!=(1 if kind=='net' else 2):
            raise ValueError('单针试验编号或端点错误')
        check=expected.pop(key)
        seen=set()
        for j,e in enumerate(ends):
            pins=e['probes']
            if (type(e['direct'])!=bool or (e['direct'] and net not in connectors)
                    or any(type(i)!=int or i not in bynet[net] for i in pins)
                    or pins!=sorted(set(pins)) or seen.intersection(pins)):
                raise ValueError('单针试验接触编号错误')
            seen.update(pins)
            if kind=='net' and (e['direct']!=(net in connectors) or pins!=bynet[net]):
                raise ValueError('单针试验与网络可达性不符')
            if check is not None and (check[j]['direct']!=e['direct'] or check[j]['selected']!=len(pins)):
                raise ValueError('单针试验与切断记录不符')
        accessible=all(e['direct'] or e['probes'] for e in ends)
        if kind=='baseline' and accessible==(net in detail['open_gaps']):
            raise ValueError('基准开路与针位不符')
        retained=all(e['direct'] or len(e['probes'])>=2 for e in ends)
        # All-connector trials always survive. Unreachable probe ends still count.
        direct_only+=all(e['direct'] for e in ends)
        records.append(dict(kind=kind,net=net,index=index,ends=ends,retained=retained))
    if expected:raise ValueError('单针试验记录不全')
    count=sum(r['retained'] for r in records)
    pitch=[]
    for i,c in enumerate(contacts):
        dist,near=min(((math.dist(c['xy_mm'],d['xy_mm']),j) for j,d in enumerate(contacts)
                       if i!=j and d['side']==c['side']),default=(None,None))
        if dist is not None and dist<=PITCH-1.e-6:raise ValueError('夹具针距不足')
        pitch.append(dict(probe=i,nearest=near,distance_mm=dist,quality=1. if dist is None else pitch_quality(dist)))
    q=[r['quality'] for r in pitch]
    clearance=.5*(math.fsum(q)/len(q)+min(q)) if q else float(bool(nets) and nets==connectors)
    return dict(retention=count/max(1,len(records)),clearance=clearance,retained=count,total=len(records),
                probe_total=len(records)-direct_only,probe_retained=count-direct_only,
                requirements=records,pitch=pitch)

def verify_robustness(detail):
    """Standard-library receipt replay; the CAD solver is not required on the host."""
    given=detail['robustness']
    actual=robustness(detail,given['requirements'])
    counts=('total','retained','probe_total','probe_retained')
    if (any(type(given.get(k)) is not int or given[k]!=actual[k] for k in counts)
            or given['requirements']!=actual['requirements'] or len(given['pitch'])!=len(actual['pitch'])
            or any(not math.isclose(given[k],actual[k],rel_tol=0.,abs_tol=1.e-9) for k in ('retention','clearance'))):
        raise ValueError('夹具鲁棒性记录不符')
    for a,b in zip(actual['pitch'],given['pitch']):
        if (a['probe']!=b['probe'] or a['nearest']!=b['nearest']
                or (a['distance_mm'] is None)!=(b['distance_mm'] is None)
                or any(not math.isclose(a[k],b[k],rel_tol=0.,abs_tol=1.e-9)
                       for k in ('quality','distance_mm') if a[k] is not None)):
            raise ValueError('针距记录不符')
    return actual

def analyse(d):
    from copper import geometry
    nets,groups,pairs=targets(d)
    metal,_,vias,_=geometry(d)
    contacts,external,cuts,rejected=candidates(d,nets,metal,vias,groups)
    setup,missed,bridges,gaps=fixture(nets,contacts,external,cuts,pairs)
    joints,stencils,issues=assembly(d)
    faces=len({p['side'] for p in setup})
    charges=dict(probes=15000*len(setup),second_side=550000*int(faces==2),
                 supplementary=80000*len(missed)+30000*len(gaps))
    extra=sum(charges.values())
    passed=bool(nets and pairs and not issues and not missed and not bridges and len(gaps)<=2)
    net_coverage=(len(nets)-len(missed))/max(1,len(nets))
    report=expanded_report(cuts,contacts,setup,net_coverage)
    report.update(critical_report(cuts,groups,contacts,setup,missed,report['expanded']))
    summary=(f'支路 {report["branch_accessible"]}/{report["branch_total"]}，最弱类别 {report["critical_coverage"]:.2%}，'
             f'关键网络 {len(nets)-len(missed)}/{len(nets)}，异网短接 {len(pairs)-len(bridges)}/{len(pairs)}，'
             f'跨区开路 {len(cuts)-len(gaps)}/{len(cuts)}，扩展截面 {report["expanded_accessible"]}/{report["expanded_total"]}，'
             f'扩展开路按网覆盖 {report["expanded_coverage"]:.2%}，'
             f'无有效截面 {len(report["expanded_unmeasurable"])} 网，装配问题 {len(issues)}，增费 {extra/1e6:.3f} 元/片。')
    result=dict(passed=passed,summary=summary,detail='testability.json',extra_micro_cny=extra)
    by_group={key:[n for n in groups if key in groups[n]] for key in sorted({z for gs in groups.values() for z in gs})}
    data=dict(result,critical_nets=len(nets),accessible_nets=len(nets)-len(missed),
              short_total=len(pairs),short_accessible=len(pairs)-len(bridges),
              open_total=len(cuts),open_accessible=len(cuts)-len(gaps),probes=len(setup),faces=faces,
              unreachable=missed,open_gaps=gaps,bridge_gaps=bridges,assembly_issues=issues,groups=by_group,
              apertures=stencils,printed_pads=joints,tariff_micro_cny=charges,
              contacts=setup,rejected=rejected,connector_nets=[k for k,v in external.items() if v],
              cut_ends_mm={k:v['ends_mm'] for k,v in cuts.items()},eligible=len(contacts),**report)
    data['robustness']=robustness(data,contact_trials(nets,contacts,external,cuts,setup))
    return result,data

def evaluate(d,cu,out):
    from formal import dump
    # The batch quote and the assembled-board review reuse a single layout/fixture solution.
    if not hasattr(d,'_fixture'):
        d._fixture=analyse(d)
    result,data=d._fixture
    if out is not None:dump(out/'testability.json',data)
    return result.copy()

