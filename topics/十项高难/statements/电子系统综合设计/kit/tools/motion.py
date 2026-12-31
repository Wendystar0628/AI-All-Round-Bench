"""Shared continuous mechanical excitation. Speed in rad/s, angle electrical radians."""
import numpy as np

def ramps(test):
    points=test.get('motion',[(0.,test['speed'])])
    prev=0.
    terms=[]
    for a,b in zip(points,points[1:]):
        slope=(b[1]-a[1])/(b[0]-a[0])
        if slope!=prev:terms.append((a[0],slope-prev))
        prev=slope
    if prev:terms.append((points[-1][0],-prev))
    return points[0][1],terms

def trajectory(test,t):
    w0,terms=ramps(test)
    w=np.full_like(t,w0,dtype=float)
    integral=w0*t
    for start,slope in terms:
        dt=np.maximum(0.,t-start)
        w+=slope*dt
        integral+=.5*slope*dt**2
    return test['theta']+90.*integral,w

def spice_motion(test,start):
    w0,terms=ramps(test)
    w=f'({w0})'
    e=f'(({w0})*(time-({start})))'
    for at,a in terms:
        dt=f'max(0,time-({start+at:.13g}))'
        w+=f'+({a:.13g})*{dt}'
        e+=f'+({a*.5:.13g})*{dt}*{dt}'
    return f'({w})',f'({e})'
