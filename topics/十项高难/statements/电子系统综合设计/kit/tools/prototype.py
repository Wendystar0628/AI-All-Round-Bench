"""Public schematic-only M00 development test. No PCB or grading output."""
import argparse
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile
import time
from types import SimpleNamespace

SCOPE='M00 原理图试算'
CONTACT_OHM=1.e-5


def export(cat, folder, out):
    from formal import ANSWER, Invalid, config, dump, inventory, need, perform, read_json
    from import_board import project, schematic
    info=inventory(ANSWER)
    missing=[p for p in info['missing'] if p.endswith(('.kicad_sch','.kicad_pro'))]
    need(not missing,'缺少原理图工程 '+', '.join(missing))
    source=ANSWER/'board'
    try:
        tv=read_json(source/'main.kicad_pro')['text_variables']
        cfg=config(tv['KIT_CONFIG'])
        stack=cat.stacks[tv.get('KIT_STACKUP',next(iter(cat.stacks)))]
    except (KeyError,TypeError,ValueError,UnicodeError) as exc:
        raise Invalid('请检查工程变量 '+str(exc)) from exc
    for path in source.rglob('*.kicad_sch'):
        try:body=path.read_text(encoding='utf-8-sig')
        except UnicodeError as exc:raise Invalid('原理图文件编码不正确 '+path.name) from exc
        for name in re.findall(r'\(property\s+"Sheet\s*file"\s+"([^"]+)"',body,re.I):
            need(not any(c in name for c in ('\\','$',':')) and not name.startswith('/')
                 and '..' not in Path(name).parts,'层次页路径必须在 board 内')
            need((path.parent/name).is_file(),'缺少层次页 '+name)
        f=folder/path.relative_to(source)
        f.parent.mkdir(exist_ok=True,parents=True)
        f.write_text(body,encoding='utf-8')
    dump(folder/'main.kicad_pro',project(stack,cfg))
    lib=cat.root/'parts/symbols'
    entries=[f'(lib (name "{name}")(type "KiCad")(uri "{lib}/{name}.kicad_sym")(options "")(descr ""))'
             for name in ('KJ','power')]
    (folder/'sym-lib-table').write_text('(sym_lib_table (version 7)\n'+'\n'.join(entries)+')\n',encoding='utf-8')
    perform(['kicad-cli','sch','export','netlist','--format','kicadxml','-o','source.xml','main.kicad_sch'],cwd=folder)
    shutil.copyfile(folder/'source.xml',out/'source.xml')
    perform(['kicad-cli','sch','erc','--format','json','--severity-error','-o','erc.json','main.kicad_sch'],cwd=folder)
    erc=read_json(folder/'erc.json')
    dump(out/'erc.json',erc)
    issues=[v for page in erc['sheets'] for v in page['violations'] if v['severity']=='error']
    need(not issues,f'ERC {len(issues)} 项，详见 erc.json。'+' / '.join(v['description'] for v in issues[:4]))
    records,connections=schematic(folder,cat)
    return cfg,records,connections,info['design_id']


def circuit(cat,out=None,scope=SCOPE):
    from formal import OUT
    with tempfile.TemporaryDirectory() as tmp:
        return _circuit(cat,Path(tmp),OUT if out is None else out,scope)

def _circuit(cat,folder,out,scope):
    from formal import VERSION, need, dump
    from import_board import Part, control_contacts, relation
    cfg,records,connections,design_id=export(cat,folder,out)
    parts={}; pins={}; ports={}
    for ref,(pid,fit) in records.items():
        rec=cat.part(pid)
        nets={}
        for j,role in enumerate(rec['pins'],1):
            key=(ref,str(j))
            pins[key]=nets[role]=connections.get(key)
        p=Part(ref,rec,None,None,False,fit,None,[],nets)
        parts[ref]=p
        if p.kind=='port':
            name=rec['port']
            need(fit and name not in ports,'端口重复或未实装 '+name)
            ports[name]=ref
    missing={'PPLUS','PMINUS','U','V','W','CTRL'}-ports.keys()
    need(not missing,'缺少端口 '+', '.join(sorted(missing)))
    control_contacts(ports['CTRL'],pins,parts)
    byref=sorted((p for p in parts.values() if p.fit),key=lambda p:p.ref)
    sensors=[p.ref for p in byref if p.kind=='ntc']
    if 'temp_ref' in cfg:need(cfg['temp_ref'] in sensors,'temp_ref 须指向实装测温元件')
    probe=cfg.get('temp_ref',sensors[0] if len(sensors)==1 else None)
    d=SimpleNamespace(cfg=cfg,terminal=ports,temp_ref=probe,parts=parts,byref=byref,design_id=design_id)
    # The same checks can run before layout. PCB-dependent rows are absent.
    from delivery import examine
    d.connections=connections
    doc=examine(d,folder,schematic_only=True)
    dump(out/'delivery.json',doc)
    d.drawing=doc['counts']
    if scope=='SCHEMATIC':
        from structural import schematic_scope
        d.scope=schematic_scope(d)
    # Keep one internal node per net. This pin bundle is only a convenient
    # Deck node allocator; it is not an IC or an extra physical terminal.
    nets=relation({k:v for k,v in pins.items() if parts[k[0]].fit})
    links=[]
    for j,net in enumerate(sorted(map(sorted,nets)),1):
        centre=('@nodes',str(j))
        for pin in net:
            links.append((pin,centre,CONTACT_OHM))
    centres=SimpleNamespace(ref='@nodes',pid='@nodes',kind='port',nets={},
                            data={'pins':[str(i+1) for i in range(len(nets))]})
    d.byref=byref+[centres]
    dump(out/'check.json',dict(release=VERSION,prototype=True,scope=scope,
         design_id=design_id,erc_errors=0,electrical_scope=getattr(d,'scope',None),
         fitted=len(byref),pins=len(pins),nets=len(nets),temp_ref=probe,
         contact_ohm_at_20C=CONTACT_OHM,board_checked=False,priced=False))
    return d,dict(links=links,prototype=True)


def feedback(d, session, name):
    from formal import OUT, dump, read_csv
    raw=session.results[name]
    m=raw['summary']; k=m['metrology']
    rows=read_csv(OUT/'signals.csv')
    phases={phase:dict(bias_A=k['phase_bias_A'][i],sample_p99_A=k['phase_sample_p99_A'][i],
                       used_p99_A=k['phase_use_p99_A'][i]) for i,phase in enumerate('UVW')}
    outputs={ref:p for ref,p in m['stress'].items() if 'supply_min_V' in p}
    gates={ref:p for ref,p in m['stress'].items() if 'motor_phases' in p}
    low=[int(v['cycle']) for v in rows if float(v['fault_n_V'])<2.]
    result=dict(scope=SCOPE,prototype=True,board_checked=False,priced=False,
                request_Nm=m['request_Nm'],actual_Nm=m['actual_Nm'],tracking=m['tracking'],
                phases=phases,missed=m['missed'],gates=gates,
                supply=dict(bus_min_V=k['bus_min_V'],bus_peak_V=k['bus_peak_V'],
                            bus_feedback_V=m['bus_feedback_V'],rail_W=m['rail_W'],
                            drivers=outputs,regulator_heat_W={p.ref:raw['heat'].get(p.ref) for p in d.byref if p.kind=='reg'}),
                fault_low_cycles=low,overlimits=m['overlimits'],
                notice='原理图初温诊断。未验证布线、散热、制造、成本及实际保护能力。')
    result.update(drawing=d.drawing,report='delivery.json')
    dump(OUT/'prototype.json',result)
    return result


def simulate():
    from formal import BASE, OUT, Catalog, Incomplete, Invalid, Unsettled, read_json, dump
    from campaign import Campaign
    start=time.monotonic()
    common=dict(action='simulate',prototype=True,case='M00')
    dump(OUT/'status.json',dict(common,ok=False,status='running',message='原理图试算中'))
    try:
        d,cu=circuit(Catalog())
        group=read_json(BASE/'cases/public/M00.json')
        group['id']=SCOPE
        if group['family']!='M00' or len(group['tests'])!=1 or group['tests'][0].get('mismatch'):
            raise Incomplete('M00 需要单个无布局失配的初温工况')
        run=Campaign(d,cu,public=True)
        run.preview(group)
        result=feedback(d,run,group['tests'][0]['id'])
        dump(OUT/'status.json',dict(common,ok=True,delivery=True,elapsed_s=time.monotonic()-start))
        print(json.dumps(result,ensure_ascii=False,indent=2))
        return 0
    except Exception as exc:
        code=2 if isinstance(exc,Invalid) else 3 if isinstance(exc,(Incomplete,Unsettled)) else 4
        error=dict(common,ok=False,status={2:'design',3:'review',4:'tool'}[code],
                   elapsed_s=time.monotonic()-start,message=f'{type(exc).__name__} {exc}')
        dump(OUT/'status.json',error)
        print(json.dumps(error,ensure_ascii=False),file=sys.stderr)
        if code==4:raise
        return code


def main():
    if sys.argv[1:]==['--inside'] and Path(__file__).resolve()==Path('/kit/tools/prototype.py'):
        return simulate()
    import host
    cli=argparse.ArgumentParser(description='仅用原理图与项目配置在公开 M00 台架试算。')
    cli.add_argument('--answer',type=Path,default=Path('answer'))
    cli.add_argument('--out',type=Path,required=True)
    a=cli.parse_args()
    if not a.answer.is_dir():cli.error('未找到原理图工程目录 '+str(a.answer))
    return host.main(['run','--answer',str(a.answer.resolve()),'--out',str(a.out.resolve()),
                      '--cmd','cd /tmp && /usr/bin/python -B /kit/tools/prototype.py --inside'])


if __name__=='__main__':sys.exit(main())
