"""Engineering handoff. Electrical authority stays with the original KiCad netlist."""
from collections import Counter, defaultdict
from pathlib import Path
import tempfile
import xml.etree.ElementTree as ET

from formal import Incomplete, perform
from kschlint.model import load_project
from kschlint.checks import lint_project
from switchroles import phase_fets, phase_nodes

SCHEMA='KJ-delivery'

def issue(group,code,ref,message,**details):
    return dict(group=group,code=code,ref=ref,message=message,counted=True,**details)

def inside(page,x,y):
    return 0 <= x <= page.paper[0] and 0 <= y <= page.paper[1]

def wire_style(w):
    stroke=w.node.child('stroke')
    if not stroke:return True
    width=stroke.child('width')
    mm=float(width.arg(0)) if width else 0.
    color=stroke.child('color')
    if color:
        r,g,b,a=map(float,color.atoms())
        # KiCad writes (0 0 0 0) for an unspecified colour.
        if (r or g or b or a) and (a<.8 or .2126*r+.7152*g+.0722*b>165):return False
    return not mm or mm>=.1

def local_groups(project,tmp,connections,instances):
    """Re-export a disposable copy. Keep hierarchical pins, drop name-only jumps.
    Use the original reference, sheet instance and physical pin as the identity.
    """
    omitted=[]
    with tempfile.TemporaryDirectory() as folder:
        dest=Path(folder)
        for page in project.files.values():
            name=Path(page.path).relative_to(tmp)
            target=dest/name
            target.parent.mkdir(parents=True,exist_ok=True)
            skip=[node for node in page.root.children() if node.name in ('label','global_label')]
            # Implicit power symbols cannot act as shortcuts between isolated stubs.
            skip.extend(s.node for s in page.symbols if s.is_power)
            for w in page.wires:
                if w.kind!='wire':continue
                if not wire_style(w) or not all(inside(page,*pt) for pt in w.pts):
                    skip.append(w.node)
                    omitted.append(dict(source=str(name),uuid=w.uuid,at=w.pts[0]))
            chunks=[]
            offset=0
            for node in sorted(skip,key=lambda n:n.start):
                chunks.append(page.text[offset:node.start])
                offset=node.end
            target.write_text(''.join(chunks)+page.text[offset:],encoding='utf8')
        (dest/'main.kicad_pro').write_bytes((tmp/'main.kicad_pro').read_bytes())
        perform(['kicad-cli','sch','export','netlist','--format','kicadxml',
                 '-o','local.xml','main.kicad_sch'],cwd=dest)
        tree=ET.parse(dest/'local.xml')
    if instance_map(tree)!=instances:raise Incomplete('局部追线前后 KiCad 器件实例不一致')
    groups={}
    for i,net in enumerate(tree.findall('./nets/net')):
        nodes=[(x.get('ref'),x.get('pin')) for x in net.findall('node')]
        if not nodes:continue
        codes={connections.get(k) for k in nodes}
        if len(codes)>1 or (None in codes and len(nodes)>1):
            raise Incomplete('局部追线副本混入不同原始网络')
        for key in nodes:
            if key in groups:raise Incomplete('局部追线重复引脚')
            groups[key]=i
    return groups,omitted

def trace(d,groups):
    """Fixed functional observations, never a percentage of components or wires."""
    phases=phase_fets(d)
    nodes=phase_nodes(d)
    pin={(p.ref,role):groups.get((p.ref,str(i))) for p in d.byref
         for i,role in enumerate(p.data['pins'],1)}
    def get(ref,role):return pin.get((ref,role))
    def port(phase):
        ref=d.terminal[phase]
        return get(ref,d.parts[ref].data['pins'][0])
    supply={next(iter(d.parts[d.terminal[name]].nets.values())) for name in ('PPLUS','PMINUS')}
    supply.update(p.nets[k] for p in d.byref for k in ('VDD','VSS') if k in p.nets)
    # Paths may traverse fitted series elements. Supply, shunt-to-ground and
    # decoupling branches are not a way to join otherwise unrelated drawings.
    path={name:defaultdict(set) for name in ('gate','output')}
    drive=set()
    for p in d.byref:
        if p.kind in ('driver','and','inv','latch','cmp'):
            drive.update(get(p.ref,k) for k in ('LO','HO','Y','OK','OUT') if k in p.nets and p.nets[k] not in supply)
        if p.kind not in ('res','ind','shunt','diode'):continue
        roles=('P','N') if p.kind=='shunt' else p.data['pins']
        a,b=(get(p.ref,k) for k in roles)
        if None in (a,b) or any(n in supply for n in p.nets.values()):continue
        for name,graph in path.items():
            if name=='output' and (p.kind=='diode' or p.par.get('ohm',0)>.1):continue
            graph[a].add(b)
            graph[b].add(a)
    def reaches(start,kind,stops):
        if start is None:return False
        todo=[start]
        seen=set()
        while todo:
            i=todo.pop()
            if i in stops:return True
            seen.add(i)
            todo.extend(path[kind][i]-seen)
        return False
    result={}
    for phase,keys in phases.items():
        gates=sorted(r for r in keys if not reaches(get(r,'G'),'gate',drive))
        terms=[(r,k,get(r,k)) for r in sorted(keys) for k in ('D','S')
               if d.parts[r].nets[k] in nodes[phase]-supply]
        # Test the two accepted endpoint types on the phase net.
        output=bool(terms) and all(reaches(i,'output',{port(phase)}|{j for s,z,j in terms if r!=s and z!=k})
                   for r,k,i in terms)
        result[phase]=dict(switches=sorted(keys),untraced_gates=gates,
                           gate=bool(keys) and not gates,output=output)
    return result

def functional_trace(d,groups):
    """Compare reachable local pin pairs with actual KiCad-net pairs, without postulating a topology."""
    def links(terminal):
        adj=defaultdict(set)
        terms=defaultdict(set)
        roots=[]
        for p in d.byref:
            pin={role:terminal(p,i,p.nets.get(role)) for i,role in enumerate(p.data['pins'],1)}
            if p.kind in ('res','ind') and None not in (pin['P'],pin['N']):
                adj[pin['P']].add(pin['N'])
                adj[pin['N']].add(pin['P'])
            if p.kind=='shunt':
                for role in pin:terms['sense'].add((p.ref,role,pin[role]))
            if p.kind in ('cmp','and','inv','latch','driver'):
                for role in ('OUT','OK','Y','FLT'):
                    if role in pin:terms['protect'].add((p.ref,role,pin[role]))
            roles={'sense':('INP','INN'),'latch':('TRIP_N',),'driver':('EN',),
                   'port':('FAULT_N',),'fet':('G',)}.get(p.kind,())
            group='sense' if p.kind=='sense' else 'auxiliary' if p.kind=='fet' else 'protect'
            for k in roles:
                if k in pin and pin[k] is not None:roots.append((group,p.ref,k,pin[k]))
        powers={terminal(p,i,p.nets.get(role)) for p in d.byref for i,role in enumerate(p.data['pins'],1)
                if role in ('VDD','VSS','AGND','DGND','AUX_RTN','DC_BUS_POS','DC_BUS_NEG')}
        motor=set().union(*phase_fets(d).values())
        paths=set()
        for group,ref,k,x in roots:
            if group=='auxiliary' and ref in motor:continue
            seen=set();todo=[x]
            while todo:
                key=todo.pop()
                if key in powers or key in seen:continue
                seen.add(key);todo.extend(adj[key]-seen)
            for other,role,net in terms['sense' if group=='sense' else 'protect']:
                if net in seen and ref!=other:paths.add((group,ref,k,other,role))
        return paths
    full=links(lambda p,i,n:n or None)
    visible=links(lambda p,i,n:groups.get((p.ref,str(i))) if n else None)
    return [dict(kind=g,ref=ref,pin=k,other=other,role=role,traced=(g,ref,k,other,role) in visible)
            for g,ref,k,other,role in sorted(full)]

def instance_map(tree):
    return {part.get('ref'):(part.find('sheetpath').get('tstamps','/').rstrip('/'),
                              tuple(part.findtext('tstamps','').split()))
            for part in tree.findall('./components/comp')}

def drawings(d,tmp):
    xml=ET.parse(tmp/'source.xml')
    instances=instance_map(xml)
    project=load_project(str(tmp/'main.kicad_sch'))
    root='/'+project.pages[0].sch.uuid
    pages={page.path:page.sch for page in project.pages}
    items={(path,s.uuid):s for path,page in pages.items() for s in page.symbols}
    issues=[]
    board=getattr(d,'board',None)
    pcb={}
    if board:
        block=board.GetTitleBlock()
        pcb=dict(title=block.GetTitle().strip(),rev=block.GetRevision().strip(),date=block.GetDate().strip())
    sheets=[]
    for sheet in xml.findall('./design/sheet'):
        path=root+sheet.get('tstamps','/').rstrip('/')
        row=dict(page=sheet.get('number'),sheet=sheet.get('name'),path=path)
        row.update({k:(sheet.findtext('title_block/'+k) or '').strip() for k in ('title','rev','date')})
        sheets.append(row)
    if set(pages)!={row['path'] for row in sheets} or len(pages)!=len(sheets):
        raise Incomplete('原生页实例与 KiCad 页表不一致')
    for info in ([pcb] if pcb else [])+sheets:
        errors=[label for k,label in [('title','标题'),('rev','版本'),('date','日期')] if not info[k]]
        if errors:
            ref='PCB' if info is pcb else info['page']+' '+info['sheet']
            issues.append(issue('titles','title_block',ref,'核对标题栏 / '+'、'.join(errors)))
    revisions={row['rev'] for row in [pcb,*sheets] if row.get('rev')}
    if len(revisions)>1:
        issues.append(issue('titles','revision','项目','版次不统一 / '+'、'.join(sorted(revisions))))
    refs={fp.GetReference():fp.GetPath().AsString() for fp in board.GetFootprints()} if board else {}
    for ref,(relative,ids) in sorted(instances.items()):
        path=root+relative
        if board and refs[ref] not in {path+'/'+ts for ts in ids}:
            issues.append(issue('links','sheet_link',ref,'PCB 封装未关联对应的原理图实例',path=path))
        if d.parts[ref].kind in ('mount','tim'):continue
        if not ids:raise Incomplete('网表缺少符号实例 '+ref)
        for ts in ids:
            symbol=items.get((path,ts))
            if not symbol:raise Incomplete('无法核对原生符号实例 '+ref)
            fields={f.name:f for f in symbol.fields}
            defects=[]
            for name in ('Reference','Value'):
                f=fields.get(name)
                if not f or f.hidden or not f.value.strip():defects.append(name+' 缺失或隐藏')
                elif min(f.style.size_w,f.style.size_h)<.8:defects.append(name+' 字宽或字高小于 0.8 mm')
                elif not inside(pages[path],f.x,f.y):defects.append(name+' 锚点在纸外')
            if defects:
                issues.append(issue('fields','symbol_fields',ref,'、'.join(defects),path=path,uuid=ts))
    groups,omitted=local_groups(project,tmp,d.connections,instances)
    traces=trace(d,groups)
    for phase,row in traces.items():
        for key,what in [('gate','门极驱动'),('output','相端功率')]:
            if not row[key]:
                issues.append(issue('local',key,phase,what+'缺少可复查的原生导线路径',
                                    switches=row['untraced_gates'] if key=='gate' else row['switches']))
    try:
        hints=[f.to_dict() for f in lint_project(project)]
        for hint in hints:hint['file']=str(hint['file']).removeprefix(str(tmp)+'/')
    except Exception as exc:
        hints=[dict(code='lint_unavailable',message=str(exc))]
    return dict(issues=issues,pages=sheets,pcb=pcb,instances=len(instances),traces=traces,
                omitted_wires=omitted,advisory=hints,functional_trace=functional_trace(d,groups))

def examine(d,tmp,*,schematic_only=False):
    """Inspect derived drawings only. Electrical import and ERC run before this step."""
    schema='KJ-drawing' if schematic_only else SCHEMA
    try:
        sch=drawings(d,tmp)
        issues=sch.pop('issues')
        if schematic_only:
            counts={k:sum(x['group']==k for x in issues) for k in ('local','fields','titles')}
            return dict(schema=schema,counts=counts,issues=issues,schematic=sch)
        from delivery_pcb import examine as inspect_pcb
        pcb=inspect_pcb(d,tmp)
        issues.extend(pcb.pop('issues'))
        counts=Counter(x['group'] for x in issues if x.get('counted') is True)
        for name in ['titles','fields','links','local',*pcb['counts']]:counts.setdefault(name,0)
        if any(counts[k]!=v for k,v in pcb['counts'].items()):raise Incomplete('板级交付问题计数不一致')
        return dict(schema=schema,counts=dict(counts),issues=issues,schematic=sch,board=pcb)
    except (MemoryError,TimeoutError):
        raise
    except Exception as exc:
        # A failed exporter proves neither a clean drawing nor a failed circuit.
        return dict(schema=schema,counts=None,error=f'交付诊断未完成 / {type(exc).__name__} {exc}')
