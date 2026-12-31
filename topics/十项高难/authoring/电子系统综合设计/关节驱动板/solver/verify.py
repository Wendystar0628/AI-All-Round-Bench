"""Run in the shipped KJ container. Check the real solver and both implicit meters."""
from ctypes import CDLL, c_double, c_int, c_void_p, create_string_buffer, byref
import numpy as np
from scipy.sparse import csc_matrix
from spice import Solve, T, check_pivot


def check_factors():
    """Vary one column, row scales, and full panels. Check against dense LAPACK."""
    lib=CDLL('libngspice.so.0')
    def function(name, result, *args):
        f=getattr(lib, 'klu_'+name)
        f.argtypes=args
        f.restype=result
        return f
    p=c_void_p
    defaults=function('defaults',c_int,p)
    analyze=function('analyze',p,c_int,p,p,p)
    factor=function('factor',p,p,p,p,p,p)
    refactor=function('refactor',c_int,p,p,p,p,p,p)
    solve=function('solve',c_int,p,p,c_int,c_int,p,p)
    free_numeric=function('free_numeric',c_int,p,p)
    free_symbolic=function('free_symbolic',c_int,p,p)
    common=create_string_buffer(2048)
    assert defaults(common)
    c_double.from_buffer(common).value=.5  # first member of 45.2 klu_common
    rng=np.random.default_rng(402)
    worst=0.
    tests=0
    for size in (11,47,108,197):
        # Sparse arms feeding a dense section, plus an isolated singleton.
        a=np.zeros((size,size))
        for col in range(1,size-1):
            a[col,col+1]=a[col+1,col]=-1.
        count=2*size//3
        a[-count:,-count:]=-rng.random((count,count))
        np.fill_diagonal(a,np.abs(a).sum(axis=1)+2.)
        y=csc_matrix(a)
        ap,ai=y.indptr.ctypes.data,y.indices.ctypes.data
        sym=p(analyze(size,ap,ai,common))
        assert sym
        num=p(factor(ap,ai,y.data.ctypes.data,sym,common))
        assert num
        try:
            for k in range(40):
                i=(k*3+2)%size
                if k%4==1:a[i,i]*=1.4
                if k%4==2:a[i,:]*=1.25
                if k%4==3:a[-count:,-count:]*=1.01
                y.data[:]=a[y.indices,np.repeat(np.arange(size),np.diff(y.indptr))]
                assert refactor(ap,ai,y.data.ctypes.data,sym,num,common)
                rhs=rng.normal(size=size)
                x=rhs.copy()
                assert solve(sym,num,size,1,x.ctypes.data,common)
                ref=np.linalg.solve(a,rhs)
                err=np.max(abs(x-ref))
                worst=max(worst,float(err))
                assert err<1e-12 and np.max(abs(a@x-rhs))<1e-12
                tests+=1
        finally:
            free_numeric(byref(num),common)
            free_symbolic(byref(sym),common)
    print('LAPACK comparison',tests,'max_abs',worst)


def check_meter():
    cycles=6
    deck=['KJ passive terminals','Vx0 src 0 external','R1 src h1 1.363346635e-3',
          'C1 h1 0 1u','R2 h1 0 2k','Vx6 track 0 external','R3 track h2 1k',
          'R4 h1 h3 10k','Vb vbusfb 0 2','Vt vtempfb 0 1','Vf vfault 0 3',
          '.save v(src) v(h1) v(h2) v(h3) v(vbusfb) v(vtempfb) v(vfault) @r1[i]',
          '.options klu pivrel=.5 method=gear maxord=2 itl4=65','.tran 1u 400u 0 3u','.end']
    start=100e-6
    s=Solve(deck,[start,cycles,6,.4e-6,3e-6,45e-6,-1,-1,0,-1,-1,0],lambda *_:(.6,.5,.4))
    a,b,t=s['src'],s['h1'],s['time']
    assert np.array_equal(s['@r1[i]'],(a-b)*s.conductance('r1'))
    at=np.searchsorted(t-start,np.arange(cycles+1)*T-1e-13)
    dt=np.diff(t)*.5
    measured=np.empty(cycles)
    r=1.363346635e-3
    s.lib.kj_joule(a,b,r,dt,at,cycles,measured)
    watts=(a-b)**2/r
    acc=np.r_[0.,np.cumsum(dt*(watts[1:]+watts[:-1]))]
    np.testing.assert_array_equal(measured,np.diff(acc[at])/T)
    print('RESask and Joule integration',s.size,'samples')


if __name__=='__main__':
    check_factors()
    check_meter()
    print('switched pivot error (V)',check_pivot())

