"""Run the physical windows once. Keep raw recordings for inspection."""
import gzip, json, os, time, tempfile, traceback
from pathlib import Path
from contextlib import contextmanager
from formal import OUT, Incomplete, read_json, dump
from campaign import Campaign


class Calibration:
    """RAILS supplies EDGE. PWM needs their energy correction only at metering."""
    def __init__(self, d, cu, deadline):
        self.d=d
        self.cu=cu
        self.deadline=deadline
        self.cpus={12,14,24,26}  # reserve two P and two E cores until EDGE ends
        self.board=None

    @contextmanager
    def running(self):
        from boardtests import measure
        with tempfile.TemporaryDirectory() as folder:
            self.output=Path(folder)/'calibration.json'
            self.pid=os.fork()
            if not self.pid:
                try:
                    os.sched_setaffinity(0,self.cpus)
                    board=measure(self.d,self.cu,OUT,stages=('RAILS','EDGE'),deadline=self.deadline)
                    tmp=self.output.with_suffix('.tmp')
                    dump(tmp,dict(board=board,switching=self.cu['switching'],
                                  pending=self.cu.get('calibration_pending',False)))
                    tmp.replace(self.output)
                except BaseException:
                    traceback.print_exc()
                    os._exit(1)
                os._exit(0)
            try:
                yield self
                self.reserved(wait=True)
            finally:
                if self.pid:
                    import batch
                    batch.stop(self.pid)

    def reserved(self,wait=False):
        if not self.pid:return set()
        pid,status=os.waitpid(self.pid,0 if wait else os.WNOHANG)
        if not pid:return self.cpus
        self.pid=None
        if status:raise Incomplete('供电与换流校准进程异常退出')
        data=read_json(self.output)
        self.cu.update(switching=data['switching'],calibration_pending=data['pending'])
        self.board=data['board']
        return set()

    def meter(self,deck,s,c,trace):
        from meter import evaluate
        # A worker forked before calibration completed has its own copy of cu.
        if 'switching' not in deck.cu:
            while not self.output.exists():
                if time.monotonic()>=self.deadline:raise Incomplete('未取得换流校准')
                time.sleep(.02)
            deck.cu['switching']=read_json(self.output)['switching']
        return evaluate(deck,s,c,trace)


class MeasuredCampaign(Campaign):
    def __init__(self,d,cu,deadline=None,fixture=None):
        cpus=os.sched_getaffinity(0)
        if fixture is not None and cpus!=set(range(0,28,2)):
            raise RuntimeError('正式测量需要 0 至 26 的 14 个偶数编号处理器')
        super().__init__(d,cu,deadline=deadline,workers=min(14,len(cpus)))
        self.fixture=fixture
        if fixture is not None:self.calibration=Calibration(d,cu,deadline)
        self.records=OUT/'completed'
        self.records.mkdir(exist_ok=True)

    def save(self,name,r,*,fault=False):
        dest=self.records/(name+'.json.gz')
        with gzip.open(dest,'wt',encoding='utf-8',compresslevel=1) as target:
            json.dump(dict(result=r),target,allow_nan=False,separators=(',',':'))
        if not fault:super().save(name,r)

    def run_jobs(self,ready,finish,fail,priority):
        if self.fixture is None:
            return super().run_jobs(ready,finish,fail,priority)
        import batch, faults
        # Faults use the uncalibrated copper input used by the independent
        # physical fixture. Main jobs use the calibrated spatial model.
        fixture_cu={k:v for k,v in self.cu.items() if k not in ('switching','spatial','calibration_pending')}
        plan={t['id']:t for t in faults._plan(self.d,False,self.fixture)}
        if set(plan)&priority.keys():raise ValueError('板级与主窗标识重复')
        rows={};missing={}
        inputs=[(t,None) for t in plan.values()]
        start=time.monotonic()
        finished=[]
        def solve(d,cu,t,heat,fine,trace):
            if t['id'] in plan:
                return faults._one(d,fixture_cu,t,None,fine,False)
            return batch.solve_deck(batch.Deck(d,cu,t,heat,fine),self.calibration.meter,trace)
        def complete(key,row):
            if key not in plan:
                self.calibration.reserved(wait=True)
                return finish(key,row)
            self.save(key,row,fault=True)
            rows[key]=row
            finished.append(time.monotonic())
        def failed(key,why):
            if key not in plan:return fail(key,why)
            missing[key]=why
            finished.append(time.monotonic())
        # Keep shorter fault runs available to fill free slots while thermal
        # prerequisites are being resolved. No physical branch is omitted.
        priority.update({name:t['cycles'] for name,t in plan.items()})
        batch.batch(self.d,self.cu,inputs,fine=self.fine,trace=True,workers=self.workers,
                    solver=solve,ready=ready,completed=complete,failed=failed,
                    priority=priority,total=len(priority),deadline=self.deadline,reserved=self.calibration.reserved)
        for name in plan.keys()-rows.keys()-missing.keys():missing[name]='[deadline] 未完成'
        self.fault_item=faults.evaluate(self.d,fixture_cu,OUT,fault_fixture=self.fixture,
                                        measured=(rows,missing))
        self.fault_item.update(seconds=max(finished,default=start)-start,
                               overlaps_main=True)
