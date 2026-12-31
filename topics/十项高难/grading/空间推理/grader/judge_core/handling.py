"""Find the working surfaces along the submitted receiver's actual stroke.

The normal trial identifies faces once. Product independently checks every
contact, its timing and the history of the same blank on every trial.
"""
from itertools import combinations
from typing import NamedTuple

import numpy as np

from common import settings
from simulation.material import tray_contact
from simulation.carry import Surface, TOL


KINDS = {'face', 'tray', 'eject', 'left', 'right', 'endstop', 'seat'}


class Pad(NamedTuple):
    part: str
    axis: int
    sign: int
    hit: np.ndarray
    normal: np.ndarray
    pose: np.ndarray


def frame(i, sign, j, side):
    """A proper relabelling of the solid's axes, with no change to its pose."""
    x = np.eye(3)[i] * sign
    y = np.eye(3)[j] * side
    return np.column_stack((x, y, np.cross(x, y)))


def discover(track, rotor, moving):
    m = track.m
    stock = settings()['stock']
    W = track.world(None)
    spindle = W[rotor]
    if spindle.ndim != 3 or rotor in track.broken:
        return {}
    x = spindle[:, 0, 3]
    stroke = np.ptp(x)
    if stroke <= 0:
        return {}
    # At the retracted end the cut face has travelled with the receiver.
    # The axial origin on a shaft is arbitrary. Only its displacement counts.
    rear = stock['front'] + stock['kerf'] + stroke
    length = stock['length']
    at = np.flatnonzero(x >= x.max() - 1.e-8)
    axis = spindle[at, :3, 3]
    winners = {}

    def offer(kind, part, P, score):
        g = m.parts[part]['g']
        dims = abs(P.T) @ g[1:] if g[0] == 'box' else g[1:]
        # Tie-break in physical space, independent of file order and paint.
        key = (score, *m.home[part][:3, 3], *dims, *(m.home[part][:3,:3] @ P).flat)
        if kind not in winners or key < winners[kind][0]:
            winners[kind] = key, (part, P, [g[0], *dims])

    def usable(p):
        return p not in m.bad and not any(b in track.broken for b in m.ancestors(p))

    boxes = []
    for p in sorted(moving, key=lambda k: (*m.home[k][:3,3], str(m.parts[k]['g']), *m.home[k][:3,:3].flat)):
        g = m.parts[p]['g']
        if g[0] not in ('tube', 'box') or not usable(p):
            continue
        pose = m.place(p, W)
        if pose.ndim != 3:
            continue
        T = pose[at]
        d = T[:, :3, 3] - axis
        if g[0] == 'tube':
            # A sleeve around the billet cannot push its annular end.
            if g[1] <= 6 or g[2] >= 8 or np.min(abs(T[:,0,0])) < .999:
                continue
            tip = T[:,0,3] - abs(T[:,0,0]) * g[3] / 2
            centred = np.linalg.norm(d[:,1:],axis=1) < .30
            if not centred.any():
                continue
            lo, hi = tip[centred].min(), tip[centred].max()
            if lo < rear + length and hi >= rear + length - TOL and hi > lo:
                offer('eject', p, frame(0, np.sign(T[0,0,0]), 1, 1), lo)
            continue
        half = np.array(g[1:]) / 2
        radius = np.linalg.norm(half)
        # Most of the machine never enters the handling volume.
        near = (np.linalg.norm(d[:,1:],axis=1) <= radius + stock['across'])
        near &= (T[:,0,3]+radius >= stock['front']) & (T[:,0,3]-radius <= rear+length)
        if not near.any():
            continue
        boxes.append((p, half, T, near))
        for i in np.flatnonzero(np.max(abs(T[:,0,:3]),axis=0) > .999):
            for j in range(3):
                if i == j:
                    continue
                for sign in (-1,1):
                    if 2*half[i] >= .75 * length:
                        P = frame(i, 1, j, sign)
                        plate = T.copy()
                        plate[:,:3,:3] = T[:,:3,:3] @ P
                        support, a, b = tray_contact(plate, abs(P.T) @ (2*half), axis, stock)
                        support &= (a-.6 <= rear) & (rear <= b+.6)
                        if support.any():
                            offer('tray', p, P, -int(support.sum()))
                    # The edge facing the rotating blank is on the positive
                    # axial end of the tool.
                    sx = np.sign(T[:,0,i])
                    edge = T[:,:3,3] + T[:,:3,i]*(sx*half[i])[:,None] + T[:,:3,j]*(sign*half[j])
                    r = np.linalg.norm(edge[:,1:] - axis[:,1:],axis=1)
                    hit = near & (abs(T[:,0,i])>.999) & (abs(edge[:,0]-rear)<.65) & (r<6.25)
                    if hit.any() and r.max() > stock['across']/2:
                        n = np.flatnonzero(hit)[0]
                        P = frame(i, sx[n], j, -sign)[:,[0,2,1]]
                        P[:,1] *= -1
                        offer('face', p, P, float(r[hit].min()))

    def chosen():
        return {kind: value for kind, (_, value) in winners.items()}

    if 'eject' not in winners:
        return chosen()
    # Locate the two opposed faces on the turned land and the end stop
    # against the rear annulus, in one and the same horizontal pose.
    front = winners['eject'][0][0]
    base = axis.copy()
    base[:,0] = front - length
    stops, jaws = [], []
    for p, half, T, near in boxes:
        for j in range(3):
            for sign in (-1,1):
                normal = sign*T[:,:3,j]
                delta = T[:,:3,3] + normal*half[j] - base
                r = np.linalg.norm(delta[:,1:],axis=1)
                hit = near & (abs(delta[:,0])<=TOL) & (normal[:,0]>.9995) & (r>6.2) & (r<12.9)
                if hit.any():
                    stops.append(Pad(p, j, sign, hit, normal, T))
                grip = near & (delta[:,0]>=20.5) & (delta[:,0]<=28) & (abs(r-11)<=TOL)
                grip &= (abs(normal[:,0])<.02) & (np.sum(normal[:,1:]*delta[:,1:],axis=1)<-.998*r)
                if grip.any():
                    jaws.append(Pad(p, j, sign, grip, normal, T))

    # Select the trio together. Never combine the best individual pads
    # from different instants or different clamps.
    contact = None
    for a,b in combinations(jaws,2):
        if a.part == b.part:
            continue
        pair = a.hit & b.hit & (np.sum(a.normal*b.normal,axis=1)<-.9995)
        if not pair.any():
            continue
        for stop in stops:
            if stop.part in (a.part,b.part):
                continue
            times = np.flatnonzero(pair & stop.hit)
            if times.size and (contact is None or times[0] < contact[0]):
                contact = times[0],a,b,stop
    if contact is None:
        return chosen()
    n,a,b,stop = contact
    if tuple(a.normal[n,1:].round(8)) < tuple(b.normal[n,1:].round(8)):
        a,b = b,a
    for pad,kind,direction in ((a,'left',1),(b,'right',-1)):
        i = np.argmax(abs(pad.pose[n,0,:3]))
        P = frame(i,np.sign(pad.pose[n,0,i]),pad.axis,pad.sign*direction)
        offer(kind,pad.part,P,int(n))
    i = np.argmax(abs(stop.pose[n,1,:3]))
    P = frame(stop.axis,stop.sign,i,np.sign(stop.pose[n,1,i]))
    offer('endstop',stop.part,P,int(n))

    # Predict the foot only to locate candidates. The ledger must still
    # prove continuous grip, seating, release, withdrawal and dwell.
    rel = a.pose[:,:3,:3] @ a.pose[n,:3,:3].T
    upright = np.flatnonzero((rel[:,2,0]>.99995) & (np.arange(len(rel))>n))
    if not upright.size:
        return chosen()
    centre = (a.pose[:,:3,3]+b.pose[:,:3,3])/2
    foot = centre[upright] + rel[upright] @ (base[n]-centre[n])
    for v,row in m.parts.items():
        g = row['g']
        if v in moving or g[0]!='box' or not usable(v):
            continue
        S = m.home[v]
        i = np.argmax(abs(S[2,:3]))
        if abs(S[2,i])<.9995:
            continue
        normal = S[:3,i]*np.sign(S[2,i])
        centre = S[:3,3]+normal*g[1+i]/2
        gap = np.linalg.norm(foot-centre,axis=1)
        for l in np.flatnonzero((gap<13.) & (abs(foot[:,2]-centre[2])<1.)):
            plane = Surface(v,S[None],centre[None],normal[None],np.array(g[1:])/2,i)
            if plane.supports(0,foot[l]):
                j = np.argmax(abs(S[0,:3]))
                P = frame(i,np.sign(S[2,i]),j,np.sign(S[0,j]))[:,[1,2,0]]
                offer('seat',v,P,float(gap[l]))
                break
    return chosen()
