"""Public data contract and immutable catalog. No submitted code is imported."""
from __future__ import annotations
import csv,math,json,os,re,subprocess,statistics,hashlib
from collections import defaultdict
from pathlib import Path
from functools import lru_cache

BASE=Path(__file__).resolve().parents[1]
ANSWER=Path('/submission')
OUT=Path('/output')
VERSION='KJ'
class Invalid(Exception):
    """A verifiable submission error."""
class Incomplete(Exception):
    """A missing or inconsistent organizer resource."""
class Unsettled(Exception):
    """A numerical run did not reach a valid endpoint."""

def need(test,why):
    if not test:raise Invalid(why)

def read_json(p):
    return json.loads(Path(p).read_bytes())

def read_csv(p):
    with Path(p).open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))

def dump(path,data):
    def asnum(x):
        if hasattr(x,'tolist'):return x.tolist()
        raise TypeError(type(x))
    Path(path).write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,indent=2,default=asnum)+'\n',encoding='utf-8')

def table(path,rows,fields=None):
    rows=list(rows)
    with Path(path).open('w',encoding='utf-8',newline='') as f:
        out=csv.DictWriter(f,fieldnames=fields or list(rows[0]),lineterminator='\n')
        out.writeheader();out.writerows(rows)

def perform(cmd,cwd=None,timeout=100):
    try:r=subprocess.run(cmd,cwd=cwd,capture_output=True,text=True,errors='replace',timeout=timeout)
    except (OSError,subprocess.TimeoutExpired) as ex:raise Incomplete(f'{cmd[0]} 未完成 {ex}') from ex
    if r.returncode:
        err=(r.stderr+r.stdout).strip()
        # KiCad 10 returns 3 for input errors. Only the initial imports can
        # invalidate a source. Failures exporting derived files need review.
        if cmd[0]=='kicad-cli' and r.returncode==3:
            sch=cmd[1:4]==['sch','export','netlist'] and err=='Failed to load schematic'
            pcb=cmd[1:3]==['pcb','drc'] and re.fullmatch(
                r"Failed to load board: .+ in 'main\.kicad_pcb', line \d+, offset \d+\.",err)
            if sch or pcb:raise Invalid(f'KiCad 无法导入 {cmd[-1]} {err[-1600:]}')
        raise Incomplete(f'{cmd[0]} 退出码 {r.returncode} {err[-1600:]}')
    return r.stdout

class Catalog:
    def __init__(self,root=BASE):
        self.root=root
        data=read_json(root/'parts/devices.json')
        self.parts={a['id']:a for a in data}
        self.prices=defaultdict(list)
        for row in read_csv(root/'prices/purchase.csv'):
            self.prices[row['part_id']].append((int(row['min_qty']),int(row['unit_micro_cny'])))
        for seq in self.prices.values():seq.sort()
        self.stacks={x['id']:x for x in read_json(root/'prices/stackups.json')}
        self.process=read_json(root/'prices/process.json')
        self.batch=read_json(root/'prices/batch.json')
        self.fit=read_json(root/'mechanical/fit.json')
        self.ports=read_csv(root/'plant/ports.csv')
        self.spec=read_json(root/'plant/limits.json')
        if len(self.parts)!=len(data) or not data:raise Incomplete('目录标识重复')
        if self.parts.keys()!=self.prices.keys():raise Incomplete('物料报价表缺项')
        if self.stacks.keys()!=self.process.keys():raise Incomplete('叠层报价表缺项')
        for pid,row in self.parts.items():
            seq=self.prices[pid]
            if seq[0][0]!=1 or min(x[1] for x in seq)<0 or len({x[0] for x in seq})!=len(seq):
                raise Incomplete('报价区间错误 '+pid)
            if len(set(row['pins']))!=len(row['pins']) or set(x['pin'] for x in row['pads'] if x['pin'])!={str(i+1) for i in range(len(row['pins']))}:
                raise Incomplete('焊盘编号错误 '+pid)
    def part(self,key):
        need(key in self.parts,f'未知题包料号 {key}')
        return self.parts[key]
    def price(self,pid,count):
        candidates=[(n,p) for n,p in self.prices[pid] if n<=count]
        if not candidates:raise Incomplete('缺少价格 '+pid)
        return candidates[-1]

def num(x,lo,hi,name):
    need(type(x) in (float,int) and math.isfinite(x) and lo<=x<=hi,f'{name} 需在 [{lo}, {hi}]')
    return x

def config(raw):
    # Channel mapping is indexed by phase. -1 marks the sole inferred phase.
    try:
        d=json.loads(raw) if isinstance(raw,str) else raw
        keys={'mode','dead_us','slots_us','phase_map','v_per_a','zero_v','bus_scale','temp_v0','temp_slope'}
        need(type(d)==dict and set(d)-{'temp_ref'}==keys,f'KIT_CONFIG 需要字段 {sorted(keys)}')
        if 'temp_ref' in d:need(isinstance(d['temp_ref'],str) and 1<=len(d['temp_ref'])<=64,'测温位号应为字符串')
        need(type(d['mode']) is int and d['mode'] in (3,6),'mode 只能是3或6')
        need(d['dead_us'] in (.2,.4,.8),'dead_us 范围')
        s=d['slots_us']
        need(isinstance(s,list) and 1<=len(s)<=2,'slots_us 数量')
        for t in s:need(2*num(t,2,47,'slot')==int(2*t),'slot 步进为0.5 μs')
        need(len(s)==1 or s[1]-s[0]>=2,'采集间隔过短')
        m=d['phase_map']
        need(isinstance(m,list) and len(m)==3 and all(type(x) is int and -1<=x<=2 for x in m) and len(set(m))==3,'phase_map 重复或越界')
        for key in ('v_per_a','zero_v'):
            need(isinstance(d[key],list) and len(d[key])==3,f'{key} 应含三个数')
        for x in d['v_per_a']:need(abs(num(x,-.25,.25,'v_per_a'))>=.0005,'v_per_a 过小')
        for x in d['zero_v']:num(x,0.,3.3,'zero_v')
        num(d['bus_scale'],.005,.06,'bus_scale')
        num(d['temp_v0'],0,3.3,'temp_v0')
        need(abs(num(d['temp_slope'],-.08,.08,'temp_slope'))>=.0001,'温度斜率过小')
        return d
    except (ValueError,TypeError,KeyError) as exc:raise Invalid('非法 KIT_CONFIG '+str(exc)) from exc

def inventory(root=ANSWER):
    missing=[s for s in ['board/main.kicad_pro','board/main.kicad_pcb','board/main.kicad_sch','bom.csv'] if not (root/s).is_file()]
    records=[]
    for f in root.rglob('*'):
        need(not f.is_symlink(),'不接受链接 '+f.name)
        if f.is_dir():continue
        need(f.is_file(),'不接受设备或管道')
        rel=f.relative_to(root)
        need(rel.parts[0]=='board' or rel.as_posix()=='bom.csv','answer 只收 board/ 和 bom.csv')
        if f.suffix.lower() in {'.exe','.bat','.cmd','.dll','.py','.js','.sh','.so','.ps1','.lnk'}:raise Invalid('答卷请移除脚本与可执行文件 '+f.name)
        records.append(dict(path=rel.as_posix(),bytes=f.stat().st_size))
    # Only combine feedback for the exact same source files across commands.
    records.sort(key=lambda x:x['path'])
    identity=hashlib.sha256()
    for item in records:
        identity.update(item['path'].encode('utf-8')+b'\0')
        with (root/item['path']).open('rb') as src:
            identity.update(hashlib.file_digest(src,'sha256').digest())
    return {'release':VERSION,'files':records,'design_id':identity.hexdigest(),'missing':missing}
