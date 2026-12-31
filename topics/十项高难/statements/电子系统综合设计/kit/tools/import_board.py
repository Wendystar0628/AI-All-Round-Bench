"""Rebuild public KiCad source data. Net equivalence compares terminal partitions, never names."""
from __future__ import annotations
import math,shutil,xml.etree.ElementTree as ET,tempfile,re
from dataclasses import dataclass
import numpy as np
import shapely as sh
from shapely import affinity
import pcbnew as pcb
from formal import *

MM=1e6

@dataclass
class Part:
    ref:str
    data:dict
    at:tuple
    angle:float
    back:bool
    fit:bool
    body:object
    pads:list
    nets:dict
    @property
    def pid(self):return self.data['id']
    @property
    def kind(self):return self.data['kind']
    @property
    def par(self):return self.data['params']

def xy(pt):
    return (round(pt.x/MM-100,7),round(100-pt.y/MM,7))

def outline(s):
    return [xy(s.CPoint(i)) for i in range(s.PointCount())]

def polygonset(ps):
    for i in range(ps.OutlineCount()):
        exterior=outline(ps.COutline(i))
        holes=[outline(ps.CHole(i,j)) for j in range(ps.HoleCount(i))]
        if len(exterior)>=3:
            geom=sh.Polygon(exterior,[h for h in holes if len(h)>=3])
            if not geom.is_valid:geom=geom.buffer(0)
            if geom.area>1e-9:yield geom

def copper_shape(obj,layer):
    ps=pcb.SHAPE_POLY_SET()
    obj.TransformShapeToPolygon(ps,layer,0,3000,pcb.ERROR_INSIDE)
    return sh.union_all(list(polygonset(ps)))

def pad_holes(parts,holes):
    """One finish per through bore. A port-only contact is included in the terminal tariff."""
    pads=[(q['shape'],p.kind=='port') for p in parts for q in p.pads]
    tree=sh.STRtree([g for g,_ in pads])
    filled=ports=0
    for xy0,dia in holes:
        p=sh.Point(xy0)
        inside=[pads[i][1] for i in tree.query(p,predicate='dwithin',distance=dia/2)
                if pads[i][0].distance(p)<dia/2-1.e-7]
        if inside:
            if all(inside):ports+=1
            else:filled+=1
    return filled,ports

def project(s,conf):
    rules=dict(min_clearance=s['gap_mm'],min_connection=0,min_track_width=s['line_mm'],
               min_copper_edge_clearance=s['edge_mm'],min_hole_clearance=s['gap_mm'],
               min_hole_to_hole=.25,min_through_hole_diameter=s['hole_mm'],
               min_via_annular_width=s['annulus_mm'],min_via_diameter=round(s['hole_mm']+2*s['annulus_mm'],5),
               min_microvia_drill=s['hole_mm'],min_microvia_diameter=.6,min_resolved_spokes=2,
               min_silk_clearance=0.0,min_text_height=.1,min_text_thickness=.01,
               max_error=.003,solder_mask_clearance=0.0,solder_mask_min_width=0.0,solder_mask_to_copper_clearance=0.0)
    return dict(meta=dict(filename='main.kicad_pro',version=3),board={'design_settings':{'rules':rules,'drc_exclusions':[]}},
                net_settings={'classes':[dict(name='Default',wire_width=6,bus_width=12,clearance=s['gap_mm'],track_width=.25,via_diameter=.65,via_drill=.30)]},
                text_variables={'KIT_STACKUP':s['id'],'KIT_CONFIG':json.dumps(conf,separators=(',',':'))})

def prepare(root,cat,temp,checks=None):
    info=inventory(root)
    missing=[f for f in info['missing'] if checks is None or f!='bom.csv']
    need(not missing,'缺少 '+str(missing))
    board=root/'board'
    try:
        proj=read_json(board/'main.kicad_pro')
        tv=proj['text_variables']
        stack=cat.stacks[tv['KIT_STACKUP']]
        conf=config(tv['KIT_CONFIG'])
    except (KeyError,TypeError,ValueError,UnicodeError) as e:raise Invalid('检查项目变量或叠层 '+str(e)) from e
    # Ignore all submitted rule overrides, caches, rescue files, macros and preferences.
    for src in board.rglob('*.kicad_sch'):
        try:text=src.read_text(encoding='utf-8-sig')
        except UnicodeError as exc:raise Invalid('原理图应为 UTF-8 文本 '+src.name) from exc
        for q in re.findall(r'\(property\s+"Sheet\s*file"\s+"([^"]+)"',text,re.I):
            need('..' not in Path(q).parts and not q.startswith(('/','\\')) and '\\' not in q and '$' not in q and ':' not in q,'层次页路径必须在 board 内')
            need((src.parent/q).is_file(),'缺少层次页 '+q)
        f=temp/src.relative_to(board)
        f.parent.mkdir(exist_ok=True,parents=True)
        f.write_text(text,encoding='utf-8')
    shutil.copyfile(board/'main.kicad_pcb',temp/'main.kicad_pcb')
    for category,lib in [('fp','footprints/KJ.pretty'),('sym','symbols/KJ.kicad_sym')]:
        uri=(cat.root/'parts'/lib).resolve()
        if not uri.exists():raise Incomplete('题包缺少 '+lib)
        other=''
        if category=='sym':
            power=(cat.root/'parts/symbols/power.kicad_sym').resolve()
            other=f'  (lib (name "power")(type "KiCad")(uri "{power}")(options "")(descr "power"))\n'
        (temp/(category+'-lib-table')).write_text(f'({category}_lib_table\n  (version 7)\n  (lib (name "KJ")(type "KiCad")(uri "{uri}")(options "")(descr "KJ"))\n{other})\n')
    dump(temp/'main.kicad_pro',project(stack,conf))
    # The embedded symbols are the source of the netlist. Library search never points into the answer.
    perform(['kicad-cli','sch','export','netlist','--format','kicadxml','-o','source.xml','main.kicad_sch'],cwd=temp)
    perform(['kicad-cli','sch','erc','--format','json','--severity-error','-o','erc.json','main.kicad_sch'],cwd=temp)
    erc=read_json(temp/'erc.json')
    issues=[e for page in erc['sheets'] for e in page['violations'] if e['severity']=='error']
    if checks is not None:
        dump(OUT/'erc.json',erc)
        checks['erc_errors']=issues
    elif issues:
        if OUT.is_dir():dump(OUT/'erc.json',erc)
        raise Invalid(f'ERC {len(issues)} 项，详见 erc.json。'+' / '.join(e['description'] for e in issues[:4]))
    return stack,conf,info

def schematic(temp,cat):
    try:tree=ET.parse(temp/'source.xml')
    except (ET.ParseError,OSError) as exc:raise Incomplete('KiCad 未导出可读的 XML 网表') from exc
    symbols={}
    for symbol in tree.findall('./libparts/libpart'):
        key=(symbol.get('lib'),symbol.get('part'))
        pins=[(pin.get('num'),pin.get('name')) for pin in symbol.findall('./pins/pin')]
        need(len(pins)==len(dict(pins)),'重复符号引脚 '+str(key))
        symbols[key]=dict(pins)
    records={}
    for comp in tree.findall('./components/comp'):
        ref=comp.attrib['ref']
        need(ref not in records and re.fullmatch(r'[A-Za-z][A-Za-z0-9_.-]{0,63}',ref),'位号重复或格式错误 '+ref)
        fields={x.get('name'):x.text for x in comp.findall('fields/field')}
        props={x.get('name'):x.get('value','') for x in comp.findall('property')}
        pid=fields.get('KIT_PART',props.get('KIT_PART'))
        need(pid,f'{ref} 缺 KIT_PART')
        rec=cat.part(pid)
        library=comp.find('libsource')
        need(library is not None and (library.get('lib'),library.get('part'))==('KJ',pid),
             f'{ref} 原理图符号应为 KJ:{pid}')
        need(symbols.get(('KJ',pid))=={str(i):role for i,role in enumerate(rec['pins'],1)},
             f'{ref} 符号引脚角色与目录不一致')
        footprint=comp.findtext('footprint','')
        need(footprint=='KJ:'+pid,f'{ref} 原理图封装应为 KJ:{pid}')
        need(comp.findtext('value')==rec['value'],f"{ref} 标称值与目录不一致，应为 {rec['value']}")
        if rec['kind']=='port':
            need(fields.get('KIT_PORT',props.get('KIT_PORT'))==rec['port'],f'{ref} KIT_PORT 不符')
        need('exclude_from_board' not in props and 'exclude_from_bom' not in props,f'{ref} 不得忽略计价或装配')
        records[ref]=(pid,'dnp' not in props)
    need(bool(records),'原理图中未导出器件')
    conns={}
    for net in tree.findall('./nets/net'):
        for node in net.findall('node'):
            ref,pin=node.get('ref'),node.get('pin')
            need(ref in records and pin in {str(i+1) for i in range(len(cat.parts[records[ref][0]]['pins']))},f'未知元件或脚 {ref}.{pin}')
            key=(ref,pin)
            need(key not in conns,f'重复管脚 {ref}.{pin}')
            conns[key]=net.get('code')
    return records,conns

def reroute_check(temp,checks=None):
    perform(['kicad-cli','pcb','drc','--all-track-errors','--refill-zones','--save-board','--format','json','--severity-all','-o','drc.json','main.kicad_pcb'],cwd=temp)
    drc=read_json(temp/'drc.json')
    if not all(isinstance(drc.get(k),list) for k in ('violations','unconnected_items')):
        raise Incomplete('KiCad DRC 缺少违规或未连接记录')
    # A thermal or dangling-via warning is advisory. Actual open and short
    # circuits remain fatal even if a tool classifies them as warnings.
    issues=drc['unconnected_items']+[e for e in drc['violations']
        if e.get('severity')=='error' or e.get('type') in ('unconnected_items','shorting_items')]
    if checks is not None:
        dump(OUT/'drc.json',drc)
        checks['drc_errors']=issues
        return sum(e.get('severity')=='warning' for e in drc['violations'])
    if issues:
        dump(OUT/'drc.json',drc)
        def describe(e):
            return ' '.join([e['type'],e['description']]+[i.get('description','') for i in e.get('items',[])])
        raise Invalid(f'DRC {len(issues)} 项，详见 drc.json。'+ ' / '.join(map(describe,issues[:4])))
    warnings=drc['violations']
    if any(e.get('severity') not in ('warning','exclusion') for e in warnings):
        raise Incomplete('KiCad DRC 严重性标记异常')
    if warnings:dump(OUT/'drc.json',drc)
    return sum(e['severity']=='warning' for e in warnings)

def relation(nets):
    groups=defaultdict(set)
    for pin,k in nets.items():
        if k is not None and k!='':groups[k].add(pin)
    return {frozenset(ps) for ps in groups.values() if len(ps)>1}

def control_contacts(ref,nets,parts):
    nc=nets[ref,'18']
    need(not nc or sum(n==nc for n in nets.values())==1,'保留脚18不得连接')
    for pin in ('7','20'):
        net=nets[ref,pin]
        need(net and any(n==net and r!=ref and parts[r].fit and parts[r].kind!='port'
                         for (r,k),n in nets.items()),'使能脚'+pin+'须接入实装电路')
    need(nets[ref,'7']!=nets[ref,'20'],'两路使能须独立连接')

def read_bom(root,parts):
    try:rows=read_csv(root/'bom.csv')
    except (ValueError,csv.Error,UnicodeError) as e:raise Invalid('BOM 应为 UTF-8 CSV') from e
    seen=set()
    for row in rows:
        need(list(row)==['ref','part_id','value','footprint','qty','unit','fit'],'BOM 表头或分隔符错误')
        r=row['ref']
        need(r in parts and r not in seen,'BOM 位号错误 '+str(r))
        p=parts[r]
        need(row['part_id']==p.pid and row['value']==p.data['value'] and row['footprint']=='KJ:'+p.pid and row['unit']=='pcs' and row['qty']=='1' and row['fit']==str(int(p.fit)),'BOM 与设计不符 '+r)
        seen.add(r)
    need(seen==parts.keys(),'BOM 缺项 '+','.join(sorted(parts.keys()-seen)))

def placed(fp,rec):
    ref=fp.GetReference()
    at=xy(fp.GetPosition())
    angle=fp.GetOrientationDegrees()
    back=bool(fp.IsFlipped())
    dx,dy,dz=rec['body_mm']
    body=affinity.translate(affinity.rotate(sh.box(-dx/2,-dy/2,dx/2,dy/2),angle,origin=(0.,0.)),*at)
    pads=[]
    allowed=[dict(k) for k in rec['pads']]
    for pad in fp.Pads():
        pin=str(pad.GetNumber())
        x,y=xy(pad.GetPosition())
        a=math.radians(angle)
        ux=(x-at[0])*math.cos(a)+(y-at[1])*math.sin(a)
        uy=((x-at[0])*math.sin(a)-(y-at[1])*math.cos(a))*(-1 if back else 1)
        wh=(pad.GetSizeX()/MM,pad.GetSizeY()/MM)
        need(abs(math.sin(math.radians(pad.GetOrientationDegrees()-angle)))<1e-5,f'{ref}.{pin} 焊盘方向有变')
        offset=pad.GetOffset()
        need(offset.x==0 and offset.y==0 and not pad.GetChamferPositions(),f'{ref}.{pin} 不接受偏移或切角焊盘')
        match=next((k for k in allowed if k['pin']==pin and max(abs(v-k[name]) for v,name in zip((ux,uy,*wh),('x','y','w','h')))<.0001),None)
        need(match is not None,f'{ref}.{pin} 焊盘位置或尺寸不符，局部坐标 {ux:.5f},{uy:.5f}，尺寸 {wh}')
        allowed.remove(match)
        if rec['kind']=='mount':
            need(pad.GetAttribute()==pcb.PAD_ATTRIB_NPTH and abs(pad.GetDrillSizeX()/MM-3.4)<.0001 and pad.GetDrillSizeX()==pad.GetDrillSizeY() and pad.GetShape()==pcb.PAD_SHAPE_CIRCLE,'安装孔必须是3.4 mm非金属化圆孔')
            continue
        need(pad.GetAttribute()==pcb.PAD_ATTRIB_SMD and pad.IsOnLayer(fp.GetLayer()) and not pad.IsOnLayer(pcb.F_Cu if back else pcb.B_Cu) and pad.GetShape() in [pcb.PAD_SHAPE_RECT,pcb.PAD_SHAPE_ROUNDRECT],f'{ref}.{pin} 需使用原始表贴焊盘')
        need(pad.IsOnLayer(pcb.B_Mask if back else pcb.F_Mask),f'{ref}.{pin} 阻焊未开窗')
        poly=copper_shape(pad,fp.GetLayer())
        need(poly.area>=.96*wh[0]*wh[1],f'{ref}.{pin} 焊盘形状不符')
        pads.append(dict(pin=pin,net=pad.GetNetname(),xy=(x,y),shape=poly,back=back))
    need(not allowed,ref+' 焊盘缺失')
    need(not fp.IsNetTie(),'不允许添加封装内短接')
    for draw in fp.GraphicalItems():
        need(not draw.IsOnCopperLayer() and draw.GetLayer()!=pcb.Edge_Cuts,'封装内请勿添加铜图形或板框 '+ref)
    nets={}
    for pad in pads:
        role=rec['pins'][int(pad['pin'])-1]
        need(nets.setdefault(role,pad['net'])==pad['net'],f'{ref}.{role} 异网')
    return Part(ref,rec,at,angle,back,not fp.IsDNP(),body,pads,nets)

def mechanical(parts,outline,fit,ports,checks=None):
    def check(group,ok,why):
        if checks is None:need(ok,why)
        elif not ok:checks.setdefault(group,[]).append(why)
    need(outline.is_valid and outline.geom_type=='Polygon' and outline.area>1,'板框必须是一片连通板材')
    center=sh.Point(0,0)

    check('outline',float(np.max(np.linalg.norm(sh.get_coordinates(outline),axis=1)))<=fit['outer_r_mm']+.003,'板外形超出安装半径')
    check('outline',center.distance(outline)>=fit['inner_r_mm']-.006,'板形侵入穿轴区域')
    cold=sh.Point(0,0).buffer(fit['coldplate_r_mm'][1],quad_segs=192).difference(sh.Point(0,0).buffer(fit['coldplate_r_mm'][0],quad_segs=192))
    # Nominal full TIM contact, with ordinary parts clear of all coldplate positions.
    sweep=cold.buffer(fit['coldplate_shift_max_mm'])
    holes=list(map(tuple,fit['mounts_mm']))
    fixtures={}
    surfaces={False:[],True:[]}
    footprint_area=0.
    for p in parts.values():
        ref=p.ref
        if p.kind=='mount':
            check('mounts',p.fit and not p.back,'安装件装配面错误 '+ref)
            near=next((h for h in holes if math.dist(h,p.at)<=fit.get('mount_tol_mm',.10)+.00001),None)
            check('mounts',near is not None,'安装孔偏位 '+ref)
            if near is not None:holes.remove(near)
            check('mounts',outline.covers(sh.Point(p.at).buffer(2.7)),'安装孔跨板边或余材不足1 mm '+ref)
            continue
        for pad in p.pads:
            check('clearance',outline.buffer(.002).covers(pad['shape']),'焊盘离开板材 '+ref+'.'+pad['pin'])
        if not p.fit:continue
        body=p.body;h=p.data['body_mm'][2]
        check('clearance',outline.buffer(.002).covers(body),ref+' 实体越出板材')
        if p.kind=='port':
            port=p.data['port']
            check('interfaces',port not in fixtures and not p.back,ref+' 端口重复或面别有误')
            fixtures[port]=p
            for pad in p.pads:
                r=ports[port,pad['pin']]
                check('interfaces',math.dist(pad['xy'],(float(r['x_mm']),float(r['y_mm'])))<=.100001 and abs((p.angle+180)%360-180)<.0001,'固定端口位置或方向 '+ref)
        if p.kind=='tim':
            check('clearance',p.back and cold.buffer(.002).covers(body),ref+' 界面材料需完整接触冷板')
        else:
            check('clearance',h<=(fit['bottom_mm'] if p.back else fit['top_mm']),ref+' 元件超高')
            if p.back and body.intersection(sweep).area>1e-4:check('clearance',h<=-fit['coldplate_z_mm']-fit['coldplate_tol_mm'],ref+' 侵入冷板')
        check('clearance',min(sh.Point(m).distance(body) for m in fit['mounts_mm'])>=fit['head_r_mm']-.001,ref+' 与安装件干涉')
        for prior in surfaces[p.back]:
            check('clearance',body.intersection(prior.body).area<1e-5,f'{ref} 与 {prior.ref} 实体重叠')
        surfaces[p.back].append(p)
        footprint_area+=body.area
    check('mounts',not holes,'缺安装孔 '+str(holes))
    check('interfaces',set(fixtures)=={'PPLUS','PMINUS','U','V','W','CTRL'},'固定端子缺失')
    if 'CTRL' in fixtures:check('interfaces',not fixtures['CTRL'].pads or fixtures['CTRL'].pid=='KJ_CTRL','控制端子型号错误')
    # The controller housing enters from the lid above the blade contacts.
    cx,cy=float(ports['CTRL','1']['x_mm']),float(ports['CTRL','1']['y_mm'])
    cx=.5*(cx+float(ports['CTRL','20']['x_mm']))
    w,h=fit['ctrl_shroud_mm']
    footprint=sh.box(cx-w/2,cy-h/2,cx+w/2,cy+h/2)
    for p in surfaces[False]:
        if p.kind!='port' and p.data['body_mm'][2]>fit['ctrl_shroud_gap_mm']:
            check('clearance',p.body.intersection(footprint).area<1e-5,p.ref+' 与控制端子外接护罩干涉')
    return fixtures,footprint_area

class Design:
    def __init__(self,root,cat,delivery=False,partial=False):
        checks={} if partial else None
        self.partial=partial
        self.cat=cat
        with tempfile.TemporaryDirectory() as tmp:
            temp=Path(tmp)
            self.stack,self.cfg,self.files=prepare(root,cat,temp,checks)
            self.records,self.connections=schematic(temp,cat)
            self.warnings=reroute_check(temp,checks)
            self.board=b=pcb.LoadBoard(str(temp/'main.kicad_pcb'))
            if not b:raise Incomplete('KiCad 已通过 DRC，未能重新读取铺铜后的 PCB')
            self.layers=[pcb.F_Cu]+[b.GetLayerID('In%d.Cu'%i) for i in range(1,self.stack['layers']-1)]+[pcb.B_Cu]
            need(b.GetCopperLayerCount()==len(self.layers) and -1 not in self.layers,'叠层与板层数不符')
            need(abs(b.GetDesignSettings().GetBoardThickness()/MM-1.6)<.005,'板厚需为1.60 mm')
            ps=pcb.SHAPE_POLY_SET()
            need(b.GetBoardPolygonOutlines(ps,False),'KiCad 无法还原板框')
            self.outline=sh.union_all(list(polygonset(ps)))
            self.parts={};pcbpins={}
            for fp in b.GetFootprints():
                ref=fp.GetReference()
                need(ref not in self.parts and re.fullmatch(r'[A-Za-z][A-Za-z0-9_.-]{0,63}',ref),'PCB 位号格式错误或重复 '+ref)
                name=fp.GetFPIDAsString()
                need(name.startswith('KJ:'),'未知封装 '+ref+' '+name)
                rec=cat.part(name[3:])
                need(fp.GetValue()==rec['value'],ref+' PCB 标称值不符')
                fields=fp.GetFieldsText()
                need(fields.get('KIT_PART',rec['id'])==rec['id'],ref+' PCB 属性冲突')
                obj=placed(fp,rec)
                if not partial and (rec['kind'] not in ('mount','tim') or ref in self.records):
                    need(self.records.get(ref)==(obj.pid,obj.fit),ref+' 图板料号或实装状态不一致')
                self.parts[ref]=obj
                for pad in obj.pads:pcbpins[ref,pad['pin']]=pad['net']
            if not partial:need(self.records.keys()<=self.parts.keys(),'PCB 少元件 '+str(self.records.keys()-self.parts.keys()))
            a,z=relation(self.connections),relation(pcbpins)
            if not partial and a!=z:
                diff=sorted(sorted(x) for x in a^z)
                raise Invalid('原理图与实板连接不一致 '+str([s[:7] for s in diff[:4]]))
            ports={(r['port_id'],r['pin']):r for r in cat.ports}
            mechanical_issues={} if partial else None
            self.ports,self.occupied=mechanical(self.parts,self.outline,cat.fit,ports,mechanical_issues)
            if partial:
                checks['mechanical']=mechanical_issues
                if 'CTRL' in self.ports:
                    try:control_contacts(self.ports['CTRL'].ref,pcbpins,self.parts)
                    except Invalid as exc:checks['interface_error']=str(exc)
            else:
                control_contacts(self.ports['CTRL'].ref,pcbpins,self.parts)
                read_bom(root,self.parts)
            self.byref=sorted([p for p in self.parts.values() if p.fit],key=lambda p:p.ref)
            self.terminal={pid:key.ref for pid,key in self.ports.items()}
            sensors=[p.ref for p in self.byref if p.kind=='ntc']
            if 'temp_ref' in self.cfg:need(self.cfg['temp_ref'] in sensors,'temp_ref 须指向实装测温元件')
            self.temp_ref=self.cfg.get('temp_ref',sensors[0] if len(sensors)==1 else None)
            holes=[]
            for tr in b.GetTracks():
                if isinstance(tr,pcb.PCB_VIA):
                    holes.append((xy(tr.GetPosition()),tr.GetDrillValue()/MM))
                    need(tr.GetViaType()==pcb.VIATYPE_THROUGH and not tr.IsBlindVia() and not tr.IsBuriedVia(),'仅支持通孔')
                else:need(tr.GetLayer() in self.layers,'走线层无效')
            self.vias=len(holes)
            self.pad_vias,self.port_vias=pad_holes(self.byref,holes)
            for item in b.GetDrawings():need(not item.IsOnCopperLayer(),'铜层图形请改用走线或铺铜')
            if partial:
                from structural import assess
                self.structure=assess(self,root,checks,pcbpins)
                dump(OUT/'structure.json',self.structure)
            if delivery and (not partial or self.structure['delivery_ready']):
                from delivery import examine
                self.delivery=examine(self,temp)
                dump(OUT/'delivery.json',self.delivery)
            if partial and self.structure['evidence']['splits']:
                # Preserve original schematic/PCB checks above, then use the
                # physical conductor identities for all downstream board tests.
                from structural import apply_islands
                apply_islands(self)
    def status(self):
        structure=getattr(self,'structure',{})
        delivery_error=getattr(self,'delivery',{}).get('error')
        return dict(ok=structure.get('manufacturable',True) and not delivery_error,delivery_error=delivery_error,
                    release=VERSION,design_id=self.files['design_id'],stack=self.stack['id'],area_mm2=self.outline.area,
                    erc_errors=structure.get('erc_errors',0),pad_vias=self.pad_vias,port_vias=self.port_vias,temp_ref=self.temp_ref,
                    layers=len(self.layers),drc_warnings=self.warnings,filled=True,via_count=self.vias,
                    fitted=len(self.byref),footprints=len(self.parts),pins=sum(len(p.pads) for p in self.parts.values()),
                    nets=len(relation(self.connections)),terminals=self.terminal,config=self.cfg)
