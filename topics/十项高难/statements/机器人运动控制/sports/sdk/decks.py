"""Tyre contact at finite takeoff and landing lips, in world metres."""
from math import cos, hypot, sin
import numpy as np
from . import bmx


def _surface_patch(center, axis, origin, basis, half_x, half_y, skew):
    """Closest point between the tube centre circle and a finite top face.

    In the interior the extremum is analytic. By a lip the normal can point
    towards an edge or a corner. Refine distance to the clipped parallelogram
    on the actual rim rather than extending the plane into the slot.
    """
    p = basis @ (center-origin)
    if (abs(p[0]) > half_x+.256 or abs(p[1]) > half_y+half_x*abs(skew)+.256
            or p[2] < -.001 or p[2] > .256):
        return None
    a = basis @ axis
    down = a*a[2]
    down[2] -= 1.
    length = np.linalg.norm(down)
    if length < 1.e-9:
        down = np.array([1.,0.,0.])
        length = 1.
    u = down*(.230/length)
    ring = p+u
    if abs(ring[0]) <= half_x and abs(ring[1]-skew*ring[0]) <= half_y:
        distance = ring[2]
        if distance >= .025 or distance < -.045:
            return None
        return (origin + basis[:2].T@ring[:2], basis[2], .025-distance)
    # Orthogonally project onto the infinite slanted strip. If its nearest
    # point lies past a lip the minimum is on that terminal segment.
    def project(x,y):
        offset = y-skew*x
        excess = offset-min(half_y,max(-half_y,offset))
        sx = min(half_x,max(-half_x,x+skew*excess/(1.+skew*skew)))
        sy = min(skew*sx+half_y,max(skew*sx-half_y,y))
        return sx,sy

    # At the lip find the closest point on the tyre centreline.
    v = np.cross(a, u)
    def measure(t):
        x = p[0] + cos(t)*u[0] + sin(t)*v[0]
        y = p[1] + cos(t)*u[1] + sin(t)*v[1]
        z = p[2] + cos(t)*u[2] + sin(t)*v[2]
        sx,sy = project(x,y)
        return (x-sx)**2 + (y-sy)**2 + z*z
    step = np.pi/16
    theta = min((step*i for i in range(32)), key=measure)
    for _ in range(24):
        step *= .5
        theta = min((theta-step,theta,theta+step),key=measure)
    ring = p + u*cos(theta) + v*sin(theta)
    on = np.array([*project(ring[0],ring[1]),0.])
    r = ring-on
    distance = np.linalg.norm(r)
    if distance >= .025 or distance < 1.e-10 or r[2] <= 0.:
        return None
    return origin + basis.T@on, basis.T@r / distance, .025-distance


def _lip_patch(center, axis, edge, inward):
    """The last or first 0.60 horizontal metres of a straight, unbanked ramp."""
    x, y, tx, ty, *_ = bmx._plan(edge)
    z, grade = bmx._height(edge)
    length = hypot(1.,grade)
    basis = np.array(((tx/length,ty/length,grade/length),
                      (-ty,tx,0.),
                      (-tx*grade/length,-ty*grade/length,1./length)))
    # Inward points back along the approach (-1) or down the landing (+1).
    # Both width and offset are measured along the transverse axis. Convert
    # the horizontal offset derivative to metres per metre of sloped road.
    half = .30*length
    off = bmx.offset(edge)
    skew = (bmx.offset(edge+inward*.55)-off)/(inward*.55*length)
    origin = np.array([x,y,z]) + inward*half*basis[0] + (off+inward*half*skew)*basis[1]
    hit = _surface_patch(center,axis,origin,basis,half,bmx.half_width(edge),skew)
    if hit is None:
        return None
    point,n,depth = hit
    dx,dy = point[0]-x,point[1]-y
    station = edge + inward*max(0.,inward*(dx*tx+dy*ty))
    off = dy*tx-dx*ty
    return station,off,point,n,depth,*bmx.material(station)


def patches(center, axis, s_hint, previous=None):
    """Return axle station and the compressed tyre patch, if there is one."""
    s, _ = bmx.locate(center[0], center[1], s_hint)
    for a,b in bmx.SLOTS:
        # A wheel reaches at most .255 m from its axle. Within .30 m of
        # an edge every possible contact lies on that .60 m finite face.
        if a-.30 <= s <= b+.30:
            if s <= a+.30:
                patch = _lip_patch(center,axis,a,-1)
            elif s >= b-.30:
                patch = _lip_patch(center,axis,b,1)
            else:
                return s,[]
            break
    else:
        patch = bmx.wheel_contact(center,axis,s,previous)
    # A wheel falling below a deck must never be launched back up by the
    # infinite back of the analytical top face. Use the same one-sided depth
    # limit as the finite lip model (25 mm tube + 45 mm below the face).
    return s, [("road", patch)] if patch is not None and 0. < patch[4] <= .070 else []
