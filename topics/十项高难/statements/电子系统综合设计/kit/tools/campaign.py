"""The same dependency graph and measurements serve practice and evaluation."""
import csv,gzip,time
from graphlib import TopologicalSorter
from formal import OUT,Incomplete,Unsettled,dump
from batch import batch
from thermal import Thermal
from measurements import tracked,pair,boundary
from criteria import energy
import heatcycle as hc

def export_trace(path,rows):
    with gzip.open(path,'wt',encoding='utf-8',newline='',compresslevel=2) as f:
        out=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        out.writeheader()
        out.writerows(rows)

def plan(groups):
    """Declare only real dependencies. Each node is one electrical measurement."""
    jobs={};parents={};members={}
    for g in groups:
        group=g['id'];family=g['family'];tests=g['tests']
        if group in members:raise Incomplete('工况组重复 '+group)
        members[group]=[]
        def add(test,name,*needs):
            if name in jobs:raise Incomplete('工况名称重复 '+name)
            jobs[name]=(g,test)
            parents[name]=tuple(dict.fromkeys(needs))
            members[group].append(name)
        for i,t in enumerate(tests):
            n=t['id']
            if family=='M08' and i:
                add(t,n,tests[0]['id']+'-hot')
                continue
            add(t,n)
            if family=='M02':
                add(t,n+'-hot',*(j['id'] for j in tests))
            elif family in ('M01','M08'):
                add(t,n+'-hot',n)
            elif family=='M04':
                add(t,n+'-hot',n,tests[0]['id'])
            elif family=='M07' and not i:
                add(t,n+'-hot',n,tests[1]['id'])
    return jobs,parents,members

def priorities(jobs,parents):
    # Longest remaining chain in PWM periods. Start the continuous history
    # first: it has two serial thermal prerequisites before the actual event.
    costs={n:t['cycles'] for n,(_,t) in jobs.items()}
    longest=costs.copy()
    for n in reversed(list(TopologicalSorter(parents).static_order())):
        for dep in parents[n]:
            longest[dep]=max(longest[dep],costs[dep]+longest[n])
    return longest

class Campaign:
    def __init__(self,d,cu,fine=False,public=False,out=OUT,workers=None,deadline=None,thermal_fine=None):
        self.d=d;self.cu=cu;self.fine=fine
        self.thermal_fine=fine if thermal_fine is None else thermal_fine
        self.group_missing={}
        self.pairs={}
        self.load_thermal={}
        self.thermal_limits={}
        # Only certified physical limits can resolve an unmeasured node.
        self.proven=set()
        self.workers=workers or (3 if public else 8)
        self.out=out;self.deadline=deadline
        self.results={};self.missing={};self.thermal=None
        self.prediction={};self.hot_fields={};self.thermal_seeds={}
        self.log=out/'measurements'
        self.log.mkdir(parents=True,exist_ok=True)

    def save(self,name,r):
        trace=r.pop('trace',[])
        if trace:export_trace(self.log/(name+'.csv.gz'),trace)
        dump(self.log/(name+'.json'),dict(summary=r['summary'],heat_W=r['heat']))

    def sweep(self,tests,*,require_all=True):
        """Single initial-temperature measurements for the development tool."""
        if not tests:return
        def finished(name,r):
            self.save(name,r)
            self.results[name]=r
        batch(self.d,self.cu,tests,fine=self.fine,trace=True,workers=self.workers,
              completed=finished,failed=self.failed,deadline=self.deadline)
        if require_all:self.check_preview()

    def failed(self,name,reason):
        self.missing[name]=str(reason)

    def thermal_problem(self,name,exc):
        if isinstance(exc,hc.ThermalLimit):
            if not hc.validate_evidence(exc.evidence):raise Incomplete('热限证据无效')
            self.thermal_limits[name]=exc.evidence
            self.proven.add(name)
            dump(self.out/'thermal_limits.json',self.thermal_limits)
        return str(exc)

    def prepare(self,g,t,name):
        """Bind each warmed test to its cold zero code and the intended heat field."""
        f=g['family'];group=g['id'];tasks=g['tests'];th=self.thermal
        heated=(name!=t['id'] or (f=='M08' and name==tasks[1]['id']))
        if heated and self.cu.get('calibration_pending'):
            raise Unsettled('换流能量对照缺测，不能建立自发热温场')
        if f=='M08' and name==tasks[1]['id']:
            warm=self.results[tasks[0]['id']+'-hot']
            field,info=hc.steady(th,g,warm,self.hot_fields[group])
            info['within_limits']=bool(info['within_limits'] and self.thermal_seeds[group]['within_limits'])
            self.thermal_seeds[group]=info
            # The transient starts from the full physical field. Only the
            # electrical model needs temperatures inside its input range.
            self.hot_fields[group]=field
            return dict(t,calibration=warm['summary']['calibration']),th.field(hc.clamp_field(th,field))
        n=t['id']
        if f=='M02' and t.get('pulse'):
            # Integrate the observed leading edge separately from the plateau.
            t=dict(t,heated_by='pulse',step=20)
        if name==n:return t,None
        cold=self.results[n]
        if f=='M01':
            T,self.prediction[n]=hc.steady(th,g,cold,t['initial'])
            grid=self.hot_fields[n]=hc.clamp_field(th,T)
        elif f=='M02':
            if group not in self.hot_fields:
                T,info=hc.pulse_seed(th,g,self.results,self.thermal_fine)
                self.thermal_seeds[group]=info
                self.hot_fields[group]=T
            grid=hc.clamp_field(th,self.hot_fields[group])
        else:
            # Both M04 directions share the drive seed. M07 starts from
            # its loaded normal control. M08 has a separate hot preload.
            if group not in self.hot_fields:
                seed=tasks[1] if f=='M07' else tasks[0]
                T,info=hc.steady(th,g,self.results[seed['id']],seed['initial'])
                self.thermal_seeds[group]=info
                self.hot_fields[group]=hc.clamp_field(th,T)
            grid=self.hot_fields[group]
        return dict(t,id=name,calibration=cold['summary']['calibration']),th.field(grid)

    def run_jobs(self,ready,finish,fail,priority):
        batch(self.d,self.cu,[],fine=self.fine,trace=True,workers=self.workers,
              completed=finish,failed=fail,ready=ready,total=len(priority),
              priority=priority,deadline=self.deadline)

    def collect(self,groups):
        (self.out/'thermal_limits.json').unlink(missing_ok=True)
        jobs,parents,members=plan(groups)
        if any(g['family'] in ('M01','M02','M04','M07','M08') for g in groups):
            self.thermal=Thermal(self.d,self.cu,self.thermal_fine)
        graph=TopologicalSorter(parents)
        graph.prepare()
        def finish(name,r):
            # A completed sibling can prove loading even if another solve fails.
            test=jobs[name][1]
            r['summary'].update(coverage=tracked(r,test['window']),target_Nm=test.get('target',0.))
            self.save(name,r)
            self.results[name]=r
            graph.done(name)
        def fail(name,reason):
            self.failed(name,reason)
            graph.done(name)
        def ready():
            queued=[]
            # A failed prerequisite may expose another node without
            # starting a child. Drain these chains before returning to the pool.
            while names:=graph.get_ready():
                for name in names:
                    if self.deadline is not None and time.monotonic()>=self.deadline:
                        fail(name,'超出总时限')
                        continue
                    blocked=[n for n in parents[name] if n in self.missing]
                    if blocked:
                        if all(n in self.proven for n in blocked):self.proven.add(name)
                        fail(name,'缺少前置窗口 '+', '.join(blocked))
                        continue
                    try:
                        t,heat=self.prepare(*jobs[name],name)
                    except Unsettled as exc:
                        fail(name,self.thermal_problem(name,exc))
                        continue
                    queued.append((t,heat))
            return queued

        self.run_jobs(ready,finish,fail,priorities(jobs,parents))
        for name in jobs.keys()-self.results.keys()-self.missing.keys():
            self.failed(name,'超出总时限，前置窗口未完成')
        readings=[]
        for g in groups:
            names=members[g['id']]
            if g['family'] in ('M01','M04'):
                from mission import load_thermal
                errors=[]
                for t in g['tests']:
                    hot=t['id']+'-hot'
                    if hot not in self.results:continue
                    try:self.load_thermal[t['id']]=load_thermal(self,g,t)
                    except Unsettled as exc:errors.append((hot,self.thermal_problem(hot,exc)))
                if errors:
                    if all(n in self.proven for n,_ in errors):self.proven.add(g['id'])
                    self.group_missing[g['id']]=' / '.join(n+' '+why for n,why in errors)
                    continue
            try:
                # The M07 reversal and the overcurrent pair are measured independently.
                if g['family'] in ('M05','M07'):
                    normal,event=g['tests'][-2:]
                    if normal['id'] in self.results and event['id'] in self.results:
                        self.pairs[g['id']]=pair(normal,self.results[normal['id']],self.results[event['id']])
                if any(n in self.missing for n in names):continue
                readings.append(self.measure(g))
            except Unsettled as exc:
                self.group_missing[g['id']]=self.thermal_problem(g['id'],exc)
            except Incomplete as exc:
                if g['family']!='M07' or g['id'] not in self.pairs:raise
                self.group_missing[g['id']]='换向测量未完成 '+str(exc)
        return readings

    def measure(self,g):
        f=g['family'];jobs=g['tests']
        out=dict(id=g['id'],family=f)
        r=self.results
        tests=[r[t['id']] for t in jobs]
        if f=='M00':
            out['short']=tests[0]['summary']
        elif f=='M01':
            data=[]
            for t,cold in zip(jobs,tests,strict=True):
                name=t['id']
                hot=r[name+'-hot']
                a=self.load_thermal[name][0]
                # A clipped seed cannot demonstrate operation within limits.
                safe=a['within_limits'] and self.prediction[name]['within_limits']
                q=min(tracked(cold,t['window']),tracked(hot,t['window'])) if safe else 0.
                data.append(dict(id=name,theta=t['theta'],position=t.get('position',0),
                    target_Nm=t['target'],progress=q,initial=self.prediction[name],
                    final=a,
                    hot_Nm=hot['summary']['actual_Nm'],hot_loss_W=hot['summary']['loss_W']))
            den=sum(abs(v['target_Nm']) for v in data)
            out.update(loads=data,progress=sum(abs(v['target_Nm'])*v['progress'] for v in data)/den)
        elif f=='M02':
            key=g['id']
            out.update(hc.pulse_train(self.thermal,g,r,self.thermal_fine,self.hot_fields[key],self.thermal_seeds[key]))
        elif f=='M04':
            items=[energy(t,v) for t,v in zip(jobs,tests,strict=True)]
            out.update({v['direction']:v for v in items})
        elif f=='M05':
            out['pairs']=[self.pairs[g['id']]]
        elif f=='M07':
            out.update(transition=boundary(jobs[0],tests[0]),pair=self.pairs[g['id']])
        elif f not in ('M08','M10'):raise Incomplete('未知工况组 '+f)
        from mission import attach
        attach(self,g,out)
        return out

    def check_preview(self):
        if self.missing or self.group_missing:
            gaps={**self.missing,**self.group_missing}
            dump(self.out/'review.json',gaps)
            raise Unsettled('本组未完成。'+'，'.join(f'{n} {reason}' for n,reason in gaps.items()))

    def preview(self,g):
        readings=self.collect([g])
        self.check_preview()
        out=readings[0]
        data=[a['summary'] for a in self.results.values()]
        dump(self.out/'summary.json',dict(case=out,tests=data))
        first=True
        with (self.out/'signals.csv').open('w',encoding='utf-8',newline='') as target:
            for x in data:
                with gzip.open(self.log/(x['id']+'.csv.gz'),'rt',encoding='utf-8') as source:
                    if not first:source.readline()
                    for line in source:target.write(line)
                    first=False
        return dict(ok=True,case=out['id'],windows=len(data),summary='summary.json',waveforms='signals.csv',
                    readings={k:v for k,v in out.items() if isinstance(v,(float,int)) or k in ('short','drive','return','segments','pairs','startup')})
