"""Fixed KJ measurement and control. No motor-current truth is available at this boundary."""
import math
from types import SimpleNamespace as NS
import numpy as np
from motulator.drive import model
from motulator.drive.control import sm
from spice import T

def gaincode(v,offset,gain):
    return np.clip(np.floor(v*(4096./3.3)*(1+gain)+offset),0,4095)

class Controller:
    def __init__(self,config,test):
        self.cfg=config;self.test=test;self.N=test['cycles']
        self.clocks=np.arange(self.N)*T
        self.request=np.interp(self.clocks,*zip(*test['schedule']))
        from motion import trajectory
        self.theta,self.omega=trajectory(test,self.clocks)
        self.iest=np.zeros((self.N,3));self.sensed=np.zeros((self.N,3))
        self.used=np.zeros((self.N,3));self.good=np.zeros(self.N,dtype=bool)
        self.ord=np.zeros(self.N,dtype=int)
        self.diag=np.zeros((self.N,3))
        self.low_codes=np.zeros((self.N,2),dtype=int)
        self.low_ok=np.zeros((self.N,2),dtype=bool)
        self.feedback=np.zeros((self.N,2))
        self.duty=np.zeros((self.N,3));self.cal=None
        self.zeros=np.array(config['zero_v'])
        self.scales=np.array(config['v_per_a'])
        self.present=np.array(config['phase_map'])>=0
        self.mapping=config['phase_map']
        self.offset=test.get('lsb',0.)
        self.adcg=test.get('adc_gain',0.)
        self.count=0;self.restart=0;self._setup()
    def _setup(self):
        motor=model.SynchronousMachinePars(n_p=10,R_s=.045,L_d=110e-6,L_q=110e-6,psi_f=.010)
        par=sm.CurrentVectorControllerCfg(i_s_max=90,alpha_c=2*math.pi*1000,alpha_ref=2*math.pi*1000,T_s=T,sensorless=False)
        self.sys=sm.VectorControlSystem(sm.CurrentVectorController(motor,par))
        self.req=0.
        self.sys.set_torque_ref(lambda t:self.req/9.)
        self.sensor=model.DriveSensors(i_c=model.Sensor(convert=np.asarray),theta_M=model.Sensor(),w_M=model.Sensor())
        self.obj=NS(sensors=self.sensor)
    def __call__(self,k,s):
        t=k*T
        observed=np.array(s[:12]).reshape(2,6)
        if not k:
            self.cal=gaincode(observed[0,:3],self.offset,self.adcg)
            # At startup an ADC channel outside the allowed offset window is not zeroed.
            self.cal=np.where(np.abs(self.cal*3.3/4096-self.zeros)<=.050,self.cal,self.zeros*4096/3.3)
            if 'calibration' in self.test:self.cal=np.asarray(self.test['calibration'],dtype=float)
        choose=0
        for j in range(len(self.cfg['slots_us'])):
            v=observed[j,:3]
            if all(.0<=v[i]<3.3 for i in self.mapping if i>=0):choose=j
        self.ord[k]=choose
        a=observed[choose]
        self.diag[k]=a[3:]
        val=a[:3]
        self.sensed[k]=val
        ok=all(0<=val[i]<3.3 for i in self.mapping if i>=0)
        code=gaincode(val,self.offset,self.adcg)
        curr=(code-self.cal)*3.3/4096/self.scales
        est=curr[self.mapping].copy()
        if -1 in self.mapping:est[~self.present]=-est[self.present].sum()
        self.iest[k]=est
        # The slow ADC is updated once per millisecond from the delivered terminals.
        if k%20==0:
            self.codes=gaincode(a[3:5],self.offset,self.adcg)
            self.slow_ok=(a[3:5]>=0.)&(a[3:5]<3.3)
            low=self.codes*3.3/4096.
            self.bus=float(low[0]/self.cfg['bus_scale'])
            self.temp=float((low[1]-self.cfg['temp_v0'])/self.cfg['temp_slope'])
        self.low_codes[k]=self.codes
        self.low_ok[k]=self.slow_ok
        self.feedback[k]=self.bus,self.temp
        self.good[k]=bool(k and ok)
        self.count=0 if ok else self.count+1
        in_fault=self.test.get('fault_start',self.N)<=k<self.test.get('fault_end',-1)
        if self.count>=2 and not in_fault:self.restart=max(self.restart,k+40)
        if not ok:est=self.used[k-1] if k and self.count==1 else np.zeros(3)
        self.used[k]=est
        if k>0 and (k==self.test.get('off_end',-1) or k==self.restart):self._setup()
        self.req=float(self.request[k])
        self.sensor.i_c.out.y=est
        self.sensor.theta_M.out.y=float(self.theta[k]/10)
        self.sensor.w_M.out.y=float(self.omega[k]*9)
        self.sensor.u_dc.out.y=max(3.,min(70.,self.bus))
        dt,duty=self.sys(self.obj)
        if not math.isclose(dt,T,abs_tol=1.e-13):raise ValueError('控制周期不符')
        if 'abuse_duty' in self.test and self.test['abuse_start']<=k<self.test['abuse_end']:
            # A faulty modulator can keep switching while driving a large phase current.
            high=self.test['abuse_duty']
            duty=np.full(3,1.-high)
            duty[self.test['leg']]=high
        elif k<self.restart:duty=np.full(3,-1.)
        self.duty[k]=duty
        return duty
