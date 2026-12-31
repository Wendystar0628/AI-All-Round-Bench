"""Public KJ entry point, launched in the offline tool environment."""
import sys,argparse,time,traceback
import criteria
from formal import *
from costing import calculate,component_floor
from boardtests import TESTS
def self_test(cat):
    import numpy as np,scipy,skfem,pcbnew,gmsh,shapely as sh
    from importlib import metadata
    import kschlint,delivery,delivery_pcb
    from spice import exercise,check_pivot
    from copper import sheet
    from controller import Controller
    from collections import Counter
    root=cat.root/'parts'
    parts={p.stem for p in (root/'footprints/KJ.pretty').glob('*.kicad_mod')}
    shapes={p.stem for p in (root/'shapes').glob('*.step')}
    if parts!=shapes or parts!=cat.parts.keys():raise Incomplete('元件封装或模型文件缺失')
    if not (root/'symbols/KJ.kicad_sym').is_file():raise Incomplete('符号库缺失')
    if abs(component_floor(cat)-cat.batch['floor_cny'])>1e-8:raise Incomplete('价格校核未通过')
    chi=perform(['kicad-cli','version']).strip()
    ng=perform(['ngspice','-v'])
    r=read_json(cat.root/'tools/runtime.json')
    if not chi.startswith(r['kicad']) or r['ngspice'] not in ng:raise Incomplete('环境版本错误')
    # Floating three-terminal sheet. Check zero common-mode response and reciprocity.
    g,tri=sheet(sh.box(0,0,4,1),[(j,(.5+j*1.5,.5),.18) for j in range(3)],.2)
    if np.max(abs(g.sum(axis=1)))>1.e-8 or not np.allclose(g,g.T) or g[0,1]>=0:raise Incomplete('铜层校核失败')
    import tempfile
    from edgefield import solver,peec
    from scipy.optimize import milp
    with tempfile.TemporaryDirectory() as tmp:
        strip=peec([[((0,0,0),(15,0,0),1.,.035,False)],
                    [((15,0,.2),(0,0,.2),1.,.035,False)]],solver(tmp))
    if not 0<strip['L_nH']<100 or not milp([-1.],bounds=(0,1),integrality=1).success:
        raise Incomplete('换流或探针夹具自检失败')
    e=exercise(8)
    return dict(ok=True,release=VERSION,python=sys.version.split()[0],kicad=chi,ngspice=r['ngspice'],
                delivery=delivery.SCHEMA,kschlint=kschlint.__version__,
                fasterhenry='0.2.0',loop_nH=strip['L_nH'],probe_solver='HiGHS',
                scikit_fem=skfem.__version__,motulator=metadata.version('motulator'),scipy=scipy.__version__,
                gmsh=gmsh.__version__,triangles=tri,spice_samples=e['points'],callbacks=e['steps'],
                pivot_error_V=check_pivot(),
                parts=len(parts),families=Counter(p['kind'] for p in cat.parts.values()),shapes=len(shapes),
                symbols=sum(bool(p['pins']) for p in cat.parts.values()),quote_rows=sum(map(len,cat.prices.values())),
                stackups=sorted(cat.stacks),cases=['SCHEMATIC',*TESTS,*[p.stem for p in sorted((cat.root/'cases/public').glob('*.json'))]])
def inspect_answer(cat,delivery=False,partial=False):
    import import_board
    d=import_board.Design(ANSWER,cat,delivery=delivery,partial=partial)
    result=d.status()
    dump(OUT/'check.json',result)
    return d
def fixture_gaps(out,fixtures):
    from feedback import edge_id,rail_rows
    missing={}
    if 'faults' in fixtures:
        missing.update((r['id'],r['missing']) for r in read_json(out/'faults.json')['cases'] if r.get('missing'))
    if 'edge' in fixtures:
        for r in read_json(out/'edge.json')['rows']:
            if criteria.edge_unresolved(r):
                missing[edge_id(r)]=r.get('missing') or r.get('loss_error') or '换流对照预载未匹配'
    if 'rails' in fixtures:
        missing.update((name,r['missing']) for _,name,r in rail_rows(read_json(out/'rails.json')) if r.get('missing'))
    return missing

def preview(c,spec,status,single=False):
    """Keep independent electrical readings when a fixture or window needs review."""
    fixtures=[] if spec['id'].split('-')[0]=='M00' else ['edge']
    gaps=fixture_gaps(c.out,fixtures)
    try:
        if single:
            c.sweep([(spec,None)])
            dump(c.out/'summary.json',dict(initial_only=True,tests=[c.results[spec['id']]['summary']]))
            result=None
        else:
            result=c.preview(spec)
    except (Incomplete,Unsettled) as exc:
        limits=c.thermal_limits
        missing={k:v for k,v in c.missing.items() if k not in limits}
        groups={k:v for k,v in c.group_missing.items() if k not in limits}
        status.update(missing={**gaps,**missing},group_missing=groups,partial=sorted(c.results),fixtures=fixtures)
        if spec.get('family')=='M07' and spec['id'] in c.pairs:
            status['pair']=c.pairs[spec['id']]
        if not single and spec.get('family') in ('M01','M04'):
            from mission import partial_signals
            status['signals']=partial_signals(c,spec)
        if limits:
            status['thermal_limits']='thermal_limits.json'
            if isinstance(exc,Unsettled) and not (gaps or missing or groups):
                raise Invalid('稳态热越限，见 thermal_limits.json') from exc
        raise
    if gaps:
        status.update(missing=gaps,partial=sorted(c.results),fixtures=fixtures,electrical_complete=True)
        raise Unsettled('换流校准未完成，已保留电气测量')
    return result

def run(a,status):
    cat=Catalog()
    if a.self_test:
        out=self_test(cat)
        dump(OUT/'self-test.json',out)
        return out
    electrical=a.fine_electrical or a.fine
    copper=a.fine_copper or a.fine
    status['precision']={'copper':None,'electrical':None,'thermal':None}
    if a.action=='simulate':
        options={p.stem:p for p in (BASE/'cases/public').glob('*.json')}
        name=a.case or 'M00'
        status['case']=name
        if name=='SCHEMATIC':
            from schematic import measure
            status['prototype']=True
            status['precision']['electrical']='fine' if electrical else 'standard'
            report=measure(cat,fine=electrical)
            if report.get('missing'):
                status.update(missing=report['missing'],partial=sorted(r['id'] for r in report['cases']))
                raise Unsettled('原理图短测有运行错误，见日志')
            return report
        need(name in TESTS or name in options,'可用工况 '+' '.join(('SCHEMATIC',*TESTS,*sorted(options))))
        spec=read_json(options[name]) if name in options else None
    document=a.action in ('check','pack')
    d=inspect_answer(cat,delivery=document,partial=True)
    structure={k:v for k,v in d.structure.items() if k!='quality'}
    dump(OUT/'structure.json',structure)
    status.update(structure=True,delivery=document and hasattr(d,'delivery') and d.delivery is not None,
                  manufacturable=structure['manufacturable'],blocked=structure['blocked'],
                  material_cny=structure['material_cny'],price='material_only')
    if status['delivery'] and d.delivery.get('error'):
        status['delivery_error']=d.delivery['error']
    if a.action=='pack':dump(OUT/'files.json',d.files)
    if structure['blocked']:
        raise Invalid(structure['reason'])
    if a.action!='simulate':
        price=calculate(d,OUT)
        status['price']='full'
        if a.action=='cost':return price
    status['precision']['copper']='fine' if copper else 'standard'
    from copper import extract
    cu=extract(d,copper)
    table(OUT/'copper.csv',cu['summary'],['net','ports','reference','max_to_reference_mohm','projection'])
    record=dict(**d.status(),triangles=cu['triangles'],resistive_links=len(cu['links']))
    if document:record['unit_cny']=price['unit_cny']
    dump(OUT/'check.json',record)
    if 'delivery_error' in status:raise Incomplete(status['delivery_error'])
    if document and (not structure['manufacturable'] or not status['delivery']):
        raise Invalid(structure['reason'] or '工程交付检查缺少对象')
    if a.action=='check':return dict(**record,delivery=d.delivery['counts'],report='delivery.json')
    if a.action=='pack':
        result=dict(ok=True,files=len(d.files['files']),fitted=len(d.byref),unit_cny=price['unit_cny'])
        result.update(delivery=d.delivery['counts'],report='delivery.json')
        if a.preview:
            from handoff import export
            result['preview']=export(d,OUT)
        return result
    if name in TESTS:
        from boardtests import measure
        if name in ('BOARD','FAULTS','FAULTS_QUICK'):
            status['precision']['electrical']='fine' if electrical else 'standard'
        results=measure(d,cu,OUT,name,fine=electrical)
        missing=fixture_gaps(OUT,results)
        if missing:
            status.update(missing=missing,fixtures=list(results))
            raise Unsettled('板级专项有运行错误，见日志')
        return dict(ok=True,case=name,results=results)
    # M00 intentionally remains a cheap smoke test. Full cases use the same
    # gate-rail and dynamic switching calibration as the private campaign.
    if name!='M00':
        from boardtests import measure
        measure(d,cu,OUT,'EDGE')
    from campaign import Campaign
    status['precision']['electrical']='fine' if electrical else 'standard'
    if spec['family'] in ('M01','M02','M04','M07','M08'):
        status['precision']['thermal']='fine' if a.fine else 'standard'
    c=Campaign(d,cu,electrical,public=True,thermal_fine=a.fine)
    return preview(c,spec,status)
def main():
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['check','pack','simulate','cost'])
    p.add_argument('--case')
    p.add_argument('--self-test',action='store_true')
    p.add_argument('--preview',action='store_true')
    p.add_argument('--fine',action='store_true')
    p.add_argument('--fine-copper',action='store_true')
    p.add_argument('--fine-electrical',action='store_true')
    a=p.parse_args()
    start=time.monotonic()
    status=dict(action=a.action,case=a.case)
    def report_failure(category,msg,code,cause):
        status.update(ok=False,status=category,cause=cause,message=str(msg),elapsed_s=time.monotonic()-start)
        dump(OUT/'status.json',status)
        print(json.dumps(status,ensure_ascii=False),file=sys.stderr,flush=True)
        return code
    try:
        out=run(a,status)
        status.update(ok=True,status='ok',elapsed_s=time.monotonic()-start)
        if a.preview:status['preview']=True
        dump(OUT/'status.json',status)
        print(json.dumps(out,ensure_ascii=False,indent=2,default=lambda x:x.tolist()),flush=True)
        return 0
    except Invalid as e:return report_failure('design',e,2,'design')
    except Incomplete as e:return report_failure('review',e,3,'environment')
    except Unsettled as e:return report_failure('review',e,3,'numerical')
    except Exception as e:
        traceback.print_exc()
        return report_failure('tool',e,4,'tool')
if __name__=='__main__':sys.exit(main())
