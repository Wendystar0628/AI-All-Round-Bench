"""Evaluate user-selected alternatives without modifying the source or producing scores."""
from pathlib import Path
import argparse, json, os, sys, time
sys.dont_write_bytecode=True
TOOLS=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(TOOLS))

def launch():
    import host
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--answer',type=Path,default=Path('answer'))
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--variants',type=Path,help='JSON array of {parts, config} objects')
    query=p.add_mutually_exclusive_group()
    query.add_argument('--case',help='一个公开工况组编号，例如 M04B。省略时为 M00')
    query.add_argument('--test',help='一条初温电气记录，例如 M04B-drive。只运行这一个窗口')
    a=p.parse_args()
    if not a.answer.is_dir():p.error('未找到作答目录')
    out=a.out.resolve()
    for path in (a.answer.resolve(),TOOLS.parent):
        if out.is_relative_to(path) or path.is_relative_to(out):p.error('输出目录需与输入分开')
    try:
        variants=json.loads(a.variants.read_text('utf-8-sig')) if a.variants else [{}]
        if not isinstance(variants,list) or not variants:p.error('试算表需要非空 JSON 数组')
        job=json.dumps(dict(variants=variants,case=a.case,test=a.test),ensure_ascii=False,allow_nan=False)
        out.mkdir(exist_ok=True,parents=True)
        if any(out.iterdir()):p.error('请使用新的输出目录')
        with (out/'plan.json').open('x',encoding='utf-8') as f:f.write(job)
    except (ValueError,OSError) as e:p.error(str(e))
    return host.main(['run','--answer',str(a.answer),'--out',str(a.out),'--cmd',
                      'cd /tmp && exec python -B /kit/tools/dev/iterate.py --inside'])

def variation(board,row):
    from formal import need,config
    from copy import copy
    from dataclasses import replace
    need(isinstance(row,dict) and set(row)<= {'parts','config'},'每个试算项只接受 parts 和 config')
    values=row.get('config',{})
    parts=row.get('parts',{})
    need(isinstance(parts,dict) and isinstance(values,dict),'试算字段必须是对象')
    model=copy(board)
    model.cfg=config({**board.cfg,**values})
    model.parts=dict(board.parts)
    model.records=dict(board.records)
    for ref,pid in parts.items():
        base=model.parts.get(ref)
        need(base and base.fit and base.kind not in ('port','mount','tim'),'不能替换该位号 '+ref)
        need(isinstance(pid,str) and pid in board.cat.parts,'未知料号 '+str(pid))
        item=board.cat.parts[pid]
        for key in ('kind','package','body_mm','pins','pads'):
            need(item[key]==base.data[key],ref+' 替换前后不兼容 '+key)
        model.parts[ref]=replace(base,data=item)
        model.records[ref]=(pid,True)
    model.byref=[model.parts[p.ref] for p in board.byref]
    sensors=[p.ref for p in model.byref if p.kind=='ntc']
    if 'temp_ref' in model.cfg:need(model.cfg['temp_ref'] in sensors,'测温位号无效')
    model.temp_ref=model.cfg.get('temp_ref',sensors[0] if len(sensors)==1 else None)
    return model

def trial(index):
    import batch
    from formal import OUT,dump,Invalid,Incomplete,Unsettled
    from campaign import Campaign
    from costing import calculate
    from engine import preview
    t=time.monotonic()
    out=OUT/f'{index:03d}'
    out.mkdir()
    batch.OUT=out
    result=dict(folder=out.name,action='simulate',case=selection['id'],initial_only=single)
    if single:
        result.update(speed=selection.get('speed'),supply_V=selection.get('bus'))
    try:
        board=variation(source,variants[index])
        price=calculate(board,out)
        result.update(config=board.cfg,unit_cny=price['unit_cny'])
        # Geometry is common to the batch. Drive rails and pulse energy are
        # specific to this variant, including single-window electrical tests.
        cu=dict(network)
        if selection['id'].split('-')[0]!='M00':
            from boardtests import measure
            measure(board,cu,out,'EDGE')
        c=Campaign(board,cu,public=True,out=out,workers=workers)
        preview(c,selection,result,single)
        if single and selection['id'].split('-')[0] in ('M01','M04','M04B','M10'):
            from mission import stats
            from criteria import load
            measured=c.results[selection['id']]
            reading=stats(selection,measured)
            keys=('id','target_Nm','speed','torque_bias_ratio','torque_ripple_ratio','available','coverage','valid')
            result['initial_signal']={**{k:reading[k] for k in keys if k in reading},
                                      **load(selection,measured['summary'])}
        result.update(ok=True,measurements=len(c.results))
    except (Invalid,Incomplete,Unsettled) as exc:
        result.update(ok=False,status='design' if isinstance(exc,Invalid) else 'review',message=str(exc))
    result['elapsed_s']=time.monotonic()-t
    dump(out/'status.json',result)
    return result

def inside():
    global source,variants,network,selection,single,workers
    t=time.monotonic()
    from formal import OUT,BASE,read_json,dump,table,need,Catalog,Invalid,Incomplete,Unsettled
    try:
        import multiprocessing
        from concurrent.futures import ProcessPoolExecutor
        from engine import inspect_answer
        from copper import extract
        plan=read_json(OUT/'plan.json')
        cases=[read_json(p) for p in sorted((BASE/'cases/public').glob('*.json'))]
        single=plan['test'] is not None
        options={v['id']:v for g in cases for v in g['tests']} if single else {g['id']:g for g in cases}
        key=plan['test'] if single else (plan['case'] if plan['case'] is not None else 'M00')
        need(key in options,'请选择公开编号 '+' '.join(options))
        selection=options[key]
        loaded=time.monotonic()
        source=inspect_answer(Catalog())
        variants=plan['variants']
        checked=time.monotonic()
        network=extract(source)
        table(OUT/'copper.csv',network['summary'],['net','ports','reference','max_to_reference_mohm','projection'])
        prepared=time.monotonic()
        count=len(variants)
        cores=min(4,len(os.sched_getaffinity(0)))
        parallel=min(count,cores)
        workers=max(1,cores//parallel)
        print(f'{key} · {count} 组试算 · 共用一次工程校验和铜层提取 · {cores} 核',flush=True)
        if parallel==1:
            results=[trial(i) for i in range(count)]
        else:
            with ProcessPoolExecutor(parallel,mp_context=multiprocessing.get_context('fork')) as pool:
                results=list(pool.map(trial,range(count)))
        code=max((0 if r['ok'] else 2 if r['status']=='design' else 3) for r in results)
        status=dict(ok=code==0,selection=key,initial_only=single,variants=results,cores=cores,elapsed_s=time.monotonic()-t,
                    imports_s=loaded-t,check_s=checked-loaded,copper_s=prepared-checked)
        dump(OUT/'status.json',status)
        print(json.dumps(status,ensure_ascii=False),flush=True)
        return code
    except Exception as exc:
        code=2 if isinstance(exc,Invalid) else 3 if isinstance(exc,(Unsettled,Incomplete)) else 4
        dump(OUT/'status.json',dict(ok=False,code=code,message=str(exc)))
        if code==4:raise
        print(str(exc),file=sys.stderr)
        return code
if __name__=='__main__':sys.exit(inside() if sys.argv[1:]==['--inside'] else launch())
