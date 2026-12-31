"""Thin synchronous adapter to the installed shared ngspice. Use only generated netlists."""
import ctypes as c, numpy as np
from formal import *
from time import perf_counter
ptr=c.POINTER(c.c_double)
hook=c.CFUNCTYPE(c.c_int,c.c_int,ptr,ptr)
T=5e-5
# A single worker owns this shared integer. Zero is startup, k + 1 marks a
# real PWM callback and -1 means ngspice returned to the measurement code.
progress=None
@lru_cache(maxsize=1)
def load():
    lib=c.CDLL('/opt/py/bridge.so')
    lib.kj_run.argtypes=[c.POINTER(c.c_char_p),ptr,hook]
    lib.kj_run.restype=c.c_int
    lib.kj_vec.argtypes=[c.c_char_p,c.POINTER(c.c_int)]
    lib.kj_vec.restype=ptr
    lib.kj_log.restype=c.c_char_p
    array=np.ctypeslib.ndpointer(dtype=np.float64,ndim=1,flags='C_CONTIGUOUS')
    lib.kj_joule.argtypes=[array,array,c.c_double,array,
                          np.ctypeslib.ndpointer(dtype=np.int64,ndim=1,flags='C_CONTIGUOUS'),
                          c.c_int,array]
    lib.kj_joule.restype=None
    return lib

class Solve:
    def __init__(self,net,settings,step):
        start=perf_counter()
        self.lib=load()
        deck=[str(s).encode('ascii') for s in net]
        buf=(c.c_char_p*(len(deck)+1))(*deck,None)
        x=(c.c_double*len(settings))(*settings)
        self.error=None
        self.startup_seconds=None
        @hook
        def tick(k,sample,duty):
            try:
                if k==0:self.startup_seconds=perf_counter()-start
                if progress is not None:progress.value=k+1
                u=step(k,sample)
                for j in range(3):
                    if not math.isfinite(u[j]):raise ValueError('调制非有限')
                    duty[j]=u[j]
                return 0
            except Exception as e:
                self.error=e
                return 1
        self.n=int(self.lib.kj_run(buf,x,tick))
        if progress is not None:progress.value=-1
        self.seconds=perf_counter()-start
        self.log=self.lib.kj_log().decode('ascii','replace')
        if self.error:raise Unsettled('控制更新失败 '+str(self.error))
        if self.n<=0 or 'simulation(s) aborted' in self.log or 'Timestep too small' in self.log:
            raise Unsettled('ngspice 未走完时窗 '+self.log[-1300:])
        raw=self['time']
        self.size=len(raw)
        if abs(raw[-1]-(settings[0]+settings[1]*T))>1e-13:
            raise Unsettled('未达到规定结束时刻')

    def conductance(self,name):
        # These are linear, unit-scale resistors at a fixed per-window
        # temperature. Read the value parsed by SPICE, including its rounding.
        n=c.c_int()
        value=self.lib.kj_vec(('@'+name+'[resistance]').encode('ascii'),c.byref(n))
        if not value or n.value!=1 or not 0.<value[0]<math.inf:
            raise Incomplete('线性支路阻值缺失 '+name)
        return 1./value[0]

    def __getitem__(self,key):
        n=c.c_int()
        p=self.lib.kj_vec(key.encode('ascii'),c.byref(n))
        if not p or n.value<1:raise Incomplete('波形缺失 '+key+' '+self.log[-350:])
        if n.value!=getattr(self,'size',n.value):raise Unsettled('波形长度不一致 '+key)
        v=np.ctypeslib.as_array(p,(n.value,))
        if not np.all(np.isfinite(v)):raise Unsettled('波形存在非有限值 '+key)
        return v

def check_pivot():
    # Two switched shunts and a lossless gyrator. When S1/S2 open, KCL
    # gives y=1 and x=-2 (S3 off) or x=-4/7 (S3 on) to roundoff.
    # Both candidate voltages turn S3 on, so its state is unambiguous.
    # A fixed pivot order loses the small term and makes S3 chatter.
    net=['KJ pivot check','.options klu pivrel=.5 method=gear maxord=2 itl4=65',
         'I1 0 h1 1','I2 0 h2 2','G1 h1 0 h2 0 1','G2 h2 0 h1 0 -1',
         'Vgate h3 0 PWL(0 1 10u 1 11u 0)',
         'S1 h1 0 h3 0 sw1','S2 h2 0 h3 0 sw1',
         '.model sw1 sw(ron=.1 roff=1e16 vt=.5 vh=.01)',
         'S3 h2 0 0 h1 load','.model load sw(ron=.7 roff=1e16 vt=.5 vh=.01)',
         'Vb vbusfb 0 2','Vt vtempfb 0 1','Vf vfault 0 3',
         '.tran .1u 51u 0 1u','.end']
    s=Solve(net,[1e-6,1,6,.4e-6,3e-6,45e-6,-1,-1,0,-1,-1,0],lambda *_:(.5,.5,.5))
    x,y=s['h1'],s['h2']
    error=max(abs(x[0]-8/101),abs(y[0]-21/101),abs(x[-1]+4/7),abs(y[-1]-1))
    if error>1e-12:raise Incomplete(f'KLU switched gyrator error {error:g} V')
    return float(error)

def exercise(n=5):
    params=[100e-6,n,6,.4e-6,3e-6,45.e-6,-1,-1,0,-1,-1,0]
    deck=['KJ unit interface','Vx0 src 0 external','R1 src h1 1k','C1 h1 0 1n','Vx6 track 0 external',
          'R2 track h2 1k','R3 h1 h3 10k','Vb vbusfb 0 2','Vt vtempfb 0 1','Vf vfault 0 3',
          '.save v(src) v(h1) v(h2) v(h3) v(vbusfb) v(vtempfb) v(vfault) v(track) @r1[p]',
          f'.tran 1u {params[0]+n*T} 0 3u','.end']
    log=[]
    def fn(k,adc):
        log.append(tuple(adc[:12]))
        return [.6,.5,.4]
    s=Solve(deck,params,fn)
    if len(log)!=n or not 3.29<s['src'].max()<3.31 or s['track'].max()<3.29 or s['@r1[p]'].max()<.001:
        raise Incomplete('电路采样自检失败 '+str(log[:2]))
    return dict(points=s.size,steps=n,seconds=s.seconds,peak=float(s['h1'].max()),log=s.log[-400:])
if __name__=='__main__':print(exercise(),exercise(100))
