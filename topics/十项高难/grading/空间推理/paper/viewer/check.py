"""Public inspection program. It contains no target assembly."""
import sys,argparse,json
from pathlib import Path
import numpy as np
from machine.model import Model
from machine.motion import settings,route,Track
from machine import drive
from machine.observe import distance,collisions

FIRST='operation_1'

def arguments():
    p=argparse.ArgumentParser(description='检查本地答卷、试驱和测量实体。所有帧号从 0 起。',
        epilog='basic 始终用操作一的默认步长和原始行程检查实料与从动件。基础检查或连接有诊断时返回 1。')
    p.add_argument('model',type=Path,nargs='?',default=Path('answer/model.jsonl'))
    p.add_argument('--route',choices=[z['id'] for z in settings()['paths']],default=FIRST,help='选取试驱操作，默认操作一')
    p.add_argument('--step',type=float,default=6.,help='最大角度步长，默认 6 度')
    p.add_argument('--frame',type=int,default=-1,help='读取的采样点，默认终态')
    p.add_argument('--stop',type=int,help='读操作转折点，优先于 --frame')
    p.add_argument('--id',action='append',help='输出指定刚体或实体的位姿，可重复')
    p.add_argument('--limit',nargs=3,action='append',metavar=('BODY','LO','HI'),help='附加机械限位，区间须包含初位 0')
    p.add_argument('--retain',nargs=2,action='append',metavar=('BODY','Q'),help='首次越过指定位置后限制回程')
    p.add_argument('--distance',nargs=2,metavar=('A','B'),help='测量两个实体最短距离与交叠体积，3000 mm 截止')
    p.add_argument('--collision',action='store_true',help='单帧查不同运动件穿插，最多列出 40 对')
    p.add_argument('--trace',action='store_true',help='输出所有采样点的输入和各局部坐标')
    p.add_argument('--out',type=Path,help='另存 .json 检查报告')
    return p.parse_args()

def basic(t):
    """Follow powered links between material bodies, folding rigid subdivisions."""
    m=t.m
    material=drive.groups(m)
    bare=sorted(port for port,k in t.drivers.items() if k not in material)
    power=t.drivers.get('power')
    gaps=drive.separated(t,material)
    driven=drive.driven(t,material,gaps)
    issues=[]
    if m.load_errors:issues.append('部分记录无法载入，请查看 basic.load_errors')
    if not m.parts:issues.append('模型没有实体')
    if power is None:issues.append('未绑定 power 输入')
    if bare:issues.append('以下输入件没有实料，需检查相应传动支路：'+'、'.join(bare))
    if gaps:issues.append('操作一检测到无法接触的滚动传动，请查看 basic.separated')
    if not driven:issues.append('操作一未检测到 power 通过有实料的各级传动带动独立从动件相对运动')
    return dict(path=t.path['id'],load_errors=list(m.load_errors),has_parts=bool(m.parts),inputs_without_parts=bare,
                power=power,driven=driven,separated=list(gaps.values()),issues=issues)

def check(o):
    model=o.model
    if model.is_dir():model=model/'model.jsonl'
    if not model.is_file():raise ValueError(f'找不到答卷 {model}')
    m=Model(model)
    path=route(o.route)
    limits={key:(float(a),float(b)) for key,a,b in o.limit or []}
    retain={k:float(v) for k,v in o.retain or []}
    tr=Track(m,path,o.step,limits=limits,retain=retain)
    baseline=tr if o.route==FIRST and o.step==6. and not limits and not retain else Track(m,route(FIRST))
    i=tr.marks[o.stop] if o.stop is not None else o.frame
    if i<0:i+=tr.count
    if not 0<=i<tr.count:raise ValueError('采样点越界')
    issues=m.issues+tr.issues
    res=dict(basic=basic(baseline),limits=limits,retain=retain,records=m.counts(),path=path['id'],frames=tr.count,stops=tr.marks,
             issues=issues,detached=sorted(tr.broken),blocked_over_route=tr.blocked,
             frame=i,input=tr.inputs[i].tolist())
    w=tr.world(i)
    if o.id:
        res['pose']={}
        for k in o.id:
            if k in m.parts:mat=m.place(k,w)
            elif k in w:mat=w[k]
            else:raise ValueError('未找到指定刚体或实体 '+k)
            res['pose'][k]=dict(matrix=mat.round(9).tolist(),q=None if k not in tr.q else float(tr.q[k][i]))
    if o.distance:res['distance']=distance(m,w,*o.distance)
    if o.collision:res['interference']=collisions(m,w)
    if o.trace:res['trace']=dict(inputs=tr.inputs.tolist(),q={k:a.round(8).tolist() for k,a in tr.q.items()})
    return res,int(bool(res['basic']['issues'] or issues or tr.broken))
def main():
    args=arguments()
    try:
        report,ret=check(args)
        data=json.dumps(report,ensure_ascii=False,allow_nan=False,indent=None if args.trace else 2)
        if args.out:
            if args.out.suffix.lower()!='.json' or args.out.resolve()==args.model.resolve():raise ValueError('请把结果另存为 .json')
            args.out.parent.mkdir(parents=True,exist_ok=True)
            args.out.write_text(data+'\n',encoding='utf-8',newline='\n')
        else:print(data)
        return ret
    except Exception as ex:
        print(json.dumps({'error':str(ex)},ensure_ascii=False),file=sys.stderr)
        return 2
if __name__=='__main__':sys.exit(main())
