"""Optional, offline review plots. Source files stay read-only. No grading inputs."""
from pathlib import Path
import tempfile
from delivery_pcb import check_job
from formal import ANSWER, read_json, read_csv, perform, dump, table, need, Incomplete
from import_board import prepare
from testability import evaluate

PCB='main.kicad_pcb'
SCH='main.kicad_sch'

def documents(d,alerts):
    sch=d.delivery['schematic']
    broken=sorted(x['ref'] for x in d.delivery['issues'] if x['group']=='links')
    silk=[a.GetText() for a in d.board.GetDrawings()
          if hasattr(a,'GetText') and a.GetLayerName() in ('F.Silkscreen','B.Silkscreen')]
    if not silk:alerts.append('未找到板级丝印文字。请复核端口、极性、1 脚和版本标识，包括封装自身的标识。')
    extras=[f['path'] for f in d.files['files'] if f['path'].endswith(('.kicad_prl','.zip','.bak','.lck','~'))]
    if extras:alerts.append('清理答卷内的会话、备份或锁文件，见 local_files。')
    return dict(pcb=sch['pcb'],pages=sch['pages'],traces=sch['traces'],unlinked_refs=broken,
                delivery=d.delivery['counts'],layout_hints=len(sch['advisory']),
                board_silk=silk,local_files=extras)

def positions(d,tmp,assembly,alerts):
    raw={row['Ref']:row for row in read_csv(tmp/'pos.csv')}
    groups={'placement':[],'special':[],'dnp':[]}
    cols=['ref','part_id','value','footprint','kind','fit','side','x_mm','y_mm','kicad_deg','source']
    for ref,p in sorted(d.parts.items()):
        group='dnp' if not p.fit else 'special' if p.kind in ('port','mount','tim') else 'placement'
        x,y=p.at
        side='bottom' if p.back else 'top'
        angle=p.angle
        source='PCB'
        if p.fit and ref in raw:
            row=raw[ref]
            # POS has +Y up, with board axis at (100,-100). Never mirror bottom here.
            rx,ry=float(row['PosX'])-100,float(row['PosY'])+100
            if max(abs(rx-x),abs(ry-y))>0.00001 or row['Side']!=side:
                alerts.append(ref+' 的 KiCad 贴装坐标或面别与封装锚点有差异，表内使用 PCB 数据。')
            else:
                x,y,angle,source=rx,ry,float(row['Rot']),'POS'
        elif group=='placement':
            alerts.append(ref+' 未进入 KiCad 贴装导出，表内暂用 PCB 数据，检查封装的贴装排除属性。')
        groups[group].append(dict(ref=ref,part_id=p.pid,value=p.data['value'],footprint='KJ:'+p.pid,
                                  kind=p.kind,fit=int(p.fit),side=side,x_mm=round(x,6),y_mm=round(y,6),
                                  kicad_deg=angle,source=source))
    for name,rows in groups.items():table(assembly/(name+'.csv'),rows,cols)
    return {k:len(v) for k,v in groups.items()}

def export(d,out):
    root=out/'preview'
    need(not root.exists(),'预览请使用新的 --out 目录，避免不同版本的制板文件混在一起。')
    fab=root/'fab'
    assembly=root/'assembly'
    sch=root/'schematic'
    for folder in (fab,assembly,sch):folder.mkdir(parents=True)
    alerts=[]
    with tempfile.TemporaryDirectory() as temp:
        tmp=Path(temp)
        prepare(ANSWER,d.cat,tmp)
        def cli(*args):
            perform(['kicad-cli',*map(str,args)],cwd=tmp)
        docs=documents(d,alerts)
        cli('sch','export','svg','-o',str(sch)+'/',SCH)
        cli('pcb','drc','--schematic-parity','--refill-zones','--save-board','--all-track-errors',
            '--format','json','--severity-all','-o',root/'parity.json',PCB)
        result=read_json(root/'parity.json')
        parity={k:len(result[k]) for k in ('schematic_parity','violations','unconnected_items')}
        if any(parity.values()):alerts.append('请检查 parity.json 的图板差异、DRC 及未连项，按类型处理。')
        layers=['F.Cu',*['In%d.Cu'%n for n in range(1,d.stack['layers']-1)],'B.Cu',
                'F.Mask','B.Mask','F.Silkscreen','B.Silkscreen','Edge.Cuts']
        cli('pcb','export','gerbers','--layers',','.join(layers),'--no-protel-ext','-o',str(fab)+'/',PCB)
        cli('pcb','export','drill','--excellon-separate-th','--excellon-units','mm',
            '--drill-origin','absolute','-o',str(fab)+'/',PCB)
        for side,layer in [('top','F'),('bottom','B')]:
            cli('pcb','export','svg','--mode-single','--layers',f'{layer}.Fab,{layer}.Silkscreen,Edge.Cuts',
                '--exclude-drawing-sheet','--page-size-mode','2','--black-and-white',
                '--crossout-DNP-footprints-on-fab-layers',*(['--mirror'] if layer=='B' else []),
                '-o',assembly/(side+'.svg'),PCB)
        cli('pcb','export','pos','--side','both','--units','mm','--format','csv','--exclude-dnp',
            '-o',tmp/'pos.csv',PCB)
        counts=positions(d,tmp,assembly,alerts)
        if len(list(sch.glob('*.svg')))!=len(docs['pages']) or len(list(fab.glob('*.gbr')))!=len(layers) or not list(fab.glob('*.drl')):
            raise Incomplete('请检查原理图页、Gerber 图层或钻孔输出是否齐全。')
    stack_check=check_job(fab,d.stack,alerts)
    fixture=evaluate(d,None,root)
    if not fixture['passed']:alerts.append('量产专项有未满足项，见 testability.json。')
    report=dict(purpose='仅用于题内工程复核，未做工厂放行。',documents=docs,parity=parity,counts=counts,
                stack=d.stack,plotted_stack_mm=stack_check,layers=layers,fabrication=sorted(x.name for x in fab.iterdir()),
                coordinates='CSV 为轴心原点、顶视 X 右 Y 上、mm，保留 KiCad 角度。仅底面装配图镜像。制板图和钻孔共用绝对原点。',
                stencil='按 spec/production.md 从目录焊盘、实装状态和器件类型生成，见 testability.json。无原始 Paste 图层。',
                dfm=fixture['summary'],alerts=alerts,
                inspect=['按页核对可见导线、结点、极性和信号去向','复核每一面位号、1 脚、装配方向与未装件',
                         '复核板框、层序、钻孔、阻焊、试针接触和特殊装配'])
    dump(root/'review.json',report)
    return dict(index='preview/review.json',counts=counts,parity=parity,alerts=alerts)
