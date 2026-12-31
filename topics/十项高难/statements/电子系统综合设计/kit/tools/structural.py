"""Static checks on the submitted geometry. Geometry imports stay local for receipt verification."""
from collections import Counter, defaultdict
from math import fsum, isfinite
import csv
import re

PHASES='UVW'
PORTS=set(PHASES)|{'PPLUS','PMINUS','CTRL'}
MECHANICAL={'outline','mounts','interfaces','clearance'}

def _functional(d):
    from switchroles import phase_fets,phase_nodes
    supply={k:next(iter(d.parts[d.terminal[k]].nets.values())) for k in PORTS-{'CTRL'} if k in d.terminal}
    # The rails are shared evidence. A missing phase endpoint only removes
    # that phase. Completeness of all six ports gates the board separately.
    if not {'PPLUS','PMINUS'}<=supply.keys():
        return {p:False for p in PHASES},{}
    nodes=phase_nodes(d)
    fets=phase_fets(d)
    pins=Counter(n for part in d.byref for n in part.nets.values() if n)
    distinct=bool(supply['PPLUS'] and supply['PMINUS'] and supply['PPLUS']!=supply['PMINUS'])
    active={p:bool(distinct and nodes[p] and len(fets[p])>=2
                   and not any(n in nodes[p] for k,n in supply.items() if k!=p)
                   and all(pins[supply[k]]>=2 for k in ('PPLUS','PMINUS'))
                   and any(pins[d.parts[r].nets['G']]>=2 for r in fets[p])) for p in PHASES}
    return active,nodes

def _bom(root,parts):
    from formal import read_csv
    groups=defaultdict(list)
    if not (root/'bom.csv').is_file():return False,['缺少 bom.csv']
    try:rows=read_csv(root/'bom.csv')
    except (csv.Error,UnicodeError,ValueError):return False,['BOM 格式不可读']
    if not rows or list(rows[0])!=['ref','part_id','value','footprint','qty','unit','fit']:
        return False,['BOM 表头或内容错误']
    for row in rows:groups[row.get('ref') or ''].append(row)
    errors=[]
    for ref in sorted(parts.keys()|groups.keys()):
        p=parts.get(ref)
        if not p or groups[ref]!=[dict(ref=ref,part_id=p.pid,value=p.data['value'],
                                      footprint='KJ:'+p.pid,qty='1',unit='pcs',fit=str(int(p.fit)))]:
            errors.append(ref)
    return True,errors

def _parity(d,pcbpins):
    from import_board import relation
    diff=relation(d.connections)^relation(pcbpins)
    bad=set()
    for ref in d.parts.keys()|d.records.keys():
        p=d.parts.get(ref)
        if p and p.kind in ('mount','tim') and ref not in d.records:continue
        if p is None or d.records.get(ref)!=(p.pid,p.fit):bad.add(ref)
    return dict(refs=sorted(bad),groups=sorted(sorted('.'.join(k) for k in group) for group in diff))

def _physical(d,pcbpins):
    """Check reachability from every pad, not just pad adjacency or the ratsnest text."""
    from import_board import pcb
    def endpoint(p):return (p.GetParentFootprint().GetReference(),p.GetNumber())
    groups=defaultdict(set)
    for key,net in pcbpins.items():
        if net:groups[net].add(key)
    pads=defaultdict(list)
    for fp in d.board.GetFootprints():
        for pad in fp.Pads():
            key=endpoint(pad)
            if key in pcbpins:pads[key].append(pad)
    native=d.board.GetConnectivity()
    split={}
    mixed=set()
    from formal import Incomplete
    for net,ends in groups.items():
        if len(ends)<2:continue
        islands=defaultdict(set)
        for key in ends:
            for pad in pads[key]:
                reached={endpoint(q) for q in native.GetConnectedItems(pad) if isinstance(q,pcb.PAD)}
                if reached-ends:mixed.add(net)
                islands[frozenset((reached&ends)|{key})].add(key)
        if any(seen!=island for island,seen in islands.items()) or set().union(*islands)!=ends:
            raise Incomplete('KiCad 焊盘双向可达性不一致 '+net)
        if len(islands)>1:
            split[net]=sorted(sorted('.'.join(k) for k in island) for island in islands)
    return split,sorted(mixed),sum(len(ps)>1 for ps in groups.values())

def _domains(d,nodes,split,short):
    from testability import group
    roles=defaultdict(set)
    phase={net:k for k,ns in nodes.items() for net in ns}
    pins=Counter(n for p in d.byref for n in p.nets.values() if n)
    for p in d.byref:
        for role,n in p.nets.items():
            if not n or pins[n]<2:continue
            kind=group(p,role)
            if n in phase:roles[phase[n]].add(n)
            elif kind:roles['feedback' if kind in ('sense','protection') else kind].add(n)
    # A rail pin shared with a measurement or logic component remains a rail.
    # Count a broken power net once, never again as a feedback defect.
    roles['feedback']-=roles['power']
    roles['drive']-=roles['power']
    bad=set(split)|set(short)
    # Count affected functions only once. Additional nets never improve an existing domain.
    return {k:dict(present=bool(roles[k]),failed=sorted(roles[k]&bad))
            for k in [*PHASES,'power','drive','feedback']}

def _regions(d,errors):
    """Group overlapping clearance violations on the same conductors and layer."""
    import shapely as sh
    from import_board import copper_shape
    from scipy.sparse.csgraph import connected_components
    from scipy.sparse import coo_matrix
    objs={q.m_Uuid.AsString():q for q in d.board.GetTracks()}
    for fp in d.board.GetFootprints():
        objs.update({q.m_Uuid.AsString():q for q in fp.Pads()})
    objs.update({q.m_Uuid.AsString():q for q in d.board.Zones()})
    regions=defaultdict(list)
    shorts=set()
    extra=[]
    for i,err in enumerate(errors):
        kind=err['type']
        if kind=='unconnected_items':continue
        items=[objs.get(o.get('uuid')) for o in err.get('items',())]
        nets=sorted(set(x.GetNetname() for x in items if x is not None))
        m=re.search(r'actual\s+(-?[\d.]+)\s*mm',err['description'])
        gap=float(m.group(1)) if m else None
        if kind=='shorting_items' or (kind=='clearance' and gap is not None and gap<=0):
            shorts.update(nets or ['?'])
        if kind!='clearance' or len(items)!=2 or any(x is None for x in items):
            extra.append(dict(rule=kind,rows=[i],nets=nets))
            continue
        layer=next((j for j in d.layers if all(x.IsOnLayer(j) for x in items)),None)
        if layer is None:
            extra.append(dict(rule=kind,rows=[i],nets=nets))
            continue
        a,b=(copper_shape(x,layer) for x in items)
        # A slight buffer covers the polygonization tolerance of both objects.
        margin=d.stack['gap_mm']/2+.003
        zone=a.buffer(margin).intersection(b.buffer(margin))
        if gap is None:
            gap=float(a.distance(b))
            if gap<=0:shorts.update(nets or ['?'])
        regions[(d.board.GetLayerName(layer),tuple(nets))].append((zone,i,gap))
    for (layer,nets),rows in sorted(regions.items()):
        geom=[r[0] for r in rows]
        src,dst=sh.STRtree(geom).query(geom,predicate='intersects')
        n=len(rows)
        count,labels=connected_components(coo_matrix(([1]*len(src),(src,dst)),shape=(n,n)),directed=False)
        for label in range(count):
            members=[r for r,k in zip(rows,labels) if k==label]
            extra.append(dict(rule='clearance',layer=layer,nets=list(nets),
                              rows=[r[1] for r in members],gap_mm=min(r[2] for r in members)))
    return extra,sorted(shorts)


def schematic_scope(d):
    active,_=_functional(d)
    return sum(active.values())/3


def _island_map(d,splits):
    """Only internal IDs change. Names of the original board stay unchanged."""
    known={p.GetNetname() for p in [*d.board.GetTracks(),*d.board.Zones()]}
    known.update(n for p in d.parts.values() for n in p.nets.values())
    prefix='@KJ_ISLAND:'
    while any(n and n.startswith(prefix) for n in known):prefix+=':'
    return {net:{pin:prefix+str(i)+':'+net for i,row in enumerate(rows) for pin in row}
            for net,rows in splits.items()}

def _electrical_parts(d,names):
    from copy import copy
    physical={}
    for ref,part in d.parts.items():
        p=copy(part)
        p.pads=[dict(q) for q in p.pads]
        p.nets=dict(p.nets)
        for q in p.pads:
            net=q['net']
            if net not in names:continue
            role=p.data['pins'][int(q['pin'])-1]
            q['logical_net']=net
            p.nets[role]=q['net']=names[net][ref+'.'+q['pin']]
        physical[ref]=p
    return physical

def _critical_cuts(d,physical):
    """Only an actual loss of all switch paths from a phase or DC terminal blocks the drive."""
    from types import SimpleNamespace
    from switchroles import _conductors,_group
    def attached(parts):
        live=[p for p in parts.values() if p.fit]
        graph=_conductors(SimpleNamespace(byref=live))
        switches={p.nets[k] for p in live if p.kind=='fet' for k in ('D','S')}
        return {k for k in PORTS-{'CTRL'} if k in d.terminal
                and _group(graph,next(iter(parts[d.terminal[k]].nets.values()))) & switches}
    return sorted(attached(d.parts)-attached(physical))

def apply_islands(d):
    """Run after delivery checks so parity and native drawings retain their original nets."""
    splits=d.structure['evidence']['splits']
    if not splits:return
    d.island_names=_island_map(d,splits)
    d.parts=_electrical_parts(d,d.island_names)
    d.byref=[d.parts[p.ref] for p in d.byref]
    d.ports={name:d.parts[p.ref] for name,p in d.ports.items()}

def _metrics(e):
    scope=sum(e['phases'].values())/3
    if set(e['phases'])!=set(PHASES) or any(type(x)!=bool for x in e['phases'].values()):
        raise ValueError('无效的功能域范围')
    parity=e['parity']
    domains=e['domains']
    severity=defaultdict(float)
    for region in e['regions']:
        scale=1.
        if 'gap_mm' in region:
            scale=max(.05,min(1.,1-region['gap_mm']/e['min_gap_mm']))
        severity[region['rule']]+=scale
    def connected(key):
        row=domains[key]
        return float(row['present'] and not row['failed'])
    coverage=(.4*sum(connected(k) and e['phases'][k] for k in PHASES)/3
              +.2*scope*fsum(connected(k) for k in ('drive','power','feedback')))
    score=dict(erc=scope/(1+len(e['erc_errors'])+bool(e.get('interface_error'))),
               parity=scope/(1+.25*len(parity['refs'])+.125*len(parity['groups'])),
               bom=scope/(1+.25*len(e['bom_errors'])) if e['bom_readable'] else 0.,
               mechanical=scope*sum(k not in e['mechanical'] for k in MECHANICAL)/4,
               connectivity=min(coverage,1.),
               process=scope/(1+fsum(severity.values())) if e['routed'] else 0.)
    blockers=[]
    if e['terminal_cuts']:blockers.append('功率端至开关的通路断开 '+', '.join(e['terminal_cuts']))
    if e['shorts']:blockers.append('异网短接 '+', '.join(e['shorts']))
    if not e['interfaces']:blockers.append('固定端口缺失或重复')
    if not e['switches']:blockers.append('无实装功率开关')
    if e.get('interface_error'):blockers.append(e['interface_error'])
    if 'outline' in e['mechanical'] or 'clearance' in e['mechanical']:
        blockers.append('原板几何或装配超出可复建范围')
    manufacturing=(not blockers and not e['drc_errors'] and not e['mechanical']
                   and not e['erc_errors'] and not parity['refs'] and not parity['groups']
                   and e['bom_readable'] and not e['bom_errors'] and not e['regions'])
    return dict(quality=score,scope=scope,blocked=bool(blockers),manufacturable=bool(manufacturing),
                reason=' / '.join(blockers) or ('' if manufacturing else '制造或交付检查不通过，见静态记录'),
                erc_errors=len(e['erc_errors']),delivery_ready=e['interfaces'] and e['instances_present'],
                material_cny=sum(x['qty']*x['unit_micro_cny'] for x in e['materials'])/1.e6)

def verify(report):
    """Recompute partial credit from the static receipt, also outside the KiCad runtime."""
    try:
        e=report['evidence']
        expected=_metrics(e)
        if report!={**expected,'evidence':e}:raise ValueError('静态回执汇总与证据不一致')
        if (any(type(report[k]) is not bool for k in ('manufacturable','blocked','delivery_ready'))
            or any(type(e[k]) is not bool for k in ('bom_readable','interfaces','instances_present','routed'))
            or not 0<e['min_gap_mm']<1):
            raise ValueError('静态检查状态或工艺限值异常')
        if (len({r['part_id'] for r in e['materials']})!=len(e['materials'])
            or any(type(r[k]) is not int or r[k]<minimum for r in e['materials']
                   for k,minimum in [('qty',1),('unit_micro_cny',0)])):
            raise ValueError('材料批次或报价无效')
        if sorted(i for r in e['regions'] for i in r['rows'])!=[
                i for i,v in enumerate(e['drc_errors']) if v['type']!='unconnected_items']:
            raise ValueError('工艺违规区域与原生 DRC 对应不全')
        failed=set(e['splits'])|set(e['shorts'])
        if any(not set(row['failed'])<=failed or type(row['present']) is not bool
               for row in e['domains'].values()):
            raise ValueError('功能域与物理断路或短接记录不一致')
        if set(e['mechanical'])-MECHANICAL or any(not isfinite(q) or not 0<=q<=1 for q in expected['quality'].values()):
            raise ValueError('静态质量范围无效')
        if not isfinite(expected['material_cny']) or expected['material_cny']<0:raise ValueError('材料价异常')
    except (KeyError,TypeError,AttributeError,ArithmeticError) as exc:
        raise ValueError('静态证据字段不完整') from exc
    return True

def assess(d,root,checks,pcbpins):
    from formal import Incomplete
    phases,nodes=_functional(d)
    parity=_parity(d,pcbpins)
    readable,bom=_bom(root,d.parts)
    split,mixed,nets=_physical(d,pcbpins)
    regions,shorts=_regions(d,checks['drc_errors'])
    shorts=sorted(set(mixed)|set(shorts))
    if split and not any(e['type']=='unconnected_items' for e in checks['drc_errors']):
        raise Incomplete('DRC 与原生焊盘连通性不一致')
    terminal_cuts=_critical_cuts(d,_electrical_parts(d,_island_map(d,split))) if split else []
    batch=d.cat.batch['boards']
    materials=[dict(part_id=pid,qty=count,unit_micro_cny=d.cat.price(pid,count*batch)[1])
               for pid,count in sorted(Counter(p.pid for p in d.byref).items())]
    evidence=dict(checks,phases=phases,parity=parity,bom_errors=bom,
                  bom_readable=readable,
                  interfaces=set(d.ports)==PORTS and sum(p.kind=='port' for p in d.byref)==len(PORTS),
                  instances_present=d.records.keys()<=d.parts.keys(),
                  switches=sum(p.kind=='fet' for p in d.byref),
                  domains=_domains(d,nodes,split,shorts),splits=split,shorts=shorts,terminal_cuts=terminal_cuts,
                  multi_pin_nets=nets,regions=regions,min_gap_mm=d.stack['gap_mm'],
                  routed=bool(d.board.GetTracks() or d.board.Zones()),materials=materials)
    result=dict(_metrics(evidence),evidence=evidence)
    verify(result)
    return result
