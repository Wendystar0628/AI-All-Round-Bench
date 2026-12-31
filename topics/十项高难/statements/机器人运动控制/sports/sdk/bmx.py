"""自行车障碍赛。Station s measures horizontal distance along the reference plan.

Use the same continuous surface for bicycle loads, checkpoints and the map.
v is the signed horizontal offset towards the rider's left at station s.
"""
from __future__ import annotations

from bisect import bisect_right
from math import cos, hypot, pi, radians, sin, sqrt, tan
import xml.etree.ElementTree as ET

import numpy as np

from .progress import BMX_MARKS, BMX_REFERENCE_MS, BMX_WEIGHTS

route_length = 160.
BUFFER = 176.
# Physical street elevation, also used by the visual city floor.
STREET_Z = -9.25
SUPPORT_N, SUPPORT_MS, VERIFY_MS = 60., 20, 5000
RIDE_WINDOW_MS, RIDE_FRACTION = 250, .50
_TURNS = ((54.,78.,-1,60.), (116.,136.,1,64.))
_SECTIONS = (0.,54.,78.,116.,136.,160.)
# Each void separates independent solid profiles. s is the reference station,
# not the path length on the diagonal approaches. Every lip has a planar run.
SLOTS = ((17.5,23.3),(34.5,37.4),(42.65,46.3),(84.8,86.9),(91.4,93.7),
         (103.4,108.7),(140.,140.68),(141.58,142.26),(143.16,143.84),(151.4,156.1))
LEAPS = SLOTS[:6]+SLOTS[-1:]
STAIRS = SLOTS[6:9]
_TABLES = (
    ((12.,-.8,0.), (16.5,.16,.38), (17.5,.54,.38)),
    ((23.3,-.04,-.52),(24.55,-.69,-.52),(28.5,-1.72,0.),(30.,-1.72,0.),
     (33.5,-.84,.53),(34.5,-.31,.53)),
    ((37.4,.21,-.22),(38.2,.034,-.22),(41.85,-.28,.05),(42.65,-.24,.05)),
    ((46.3,-1.82,-.65),(47.4,-2.535,-.65),(52.6,-4.225,0.),(78.,-4.225,0.),
     (81.,-4.225,0.),(84.,-3.821,.27),(84.8,-3.605,.27)),
    ((86.9,-3.225,-.14),(87.7,-3.337,-.14),(90.6,-3.18,.30),(91.4,-2.94,.30)),
    ((93.7,-2.52,-.31),(94.5,-2.768,-.31),(99.55,-3.84,0.),
     (102.6,-3.02,.40),(103.4,-2.70,.40)),
    ((108.7,-3.58,-.56),(109.7,-4.14,-.56),(115.,-5.624,0.),(140.,-5.624,0.)),
    ((140.68,-5.689,0.),(141.58,-5.689,0.)),
    ((142.26,-5.754,0.),(143.16,-5.754,0.)),
    ((143.84,-5.819,0.),(147.,-5.819,0.),(150.6,-5.026,.38),(151.4,-4.722,.38)),
    ((156.1,-5.252,-.48),(157.1,-5.732,-.48),(160.,-6.428,0.),(176.,-6.428,0.)),
)
_MATERIALS = (12.,32.,46.3,51.,80.,98.,110.,114.,137.,146.)
_WIDTHS = ((-3.,6.),(4.,6.),(15.6,1.9),(17.5,1.9),(23.3,1.65),(24.55,1.65),
           (29.,2.65),(33.5,1.85),(34.5,1.85),(37.4,1.65),(42.65,1.65),
           (46.3,2.4),(47.4,2.4),(54.,2.70),(78.,2.70),
           (84.,1.8),(84.8,1.8),(86.9,1.65),(91.4,1.65),(93.7,1.85),(94.5,1.85),
           (98.,2.35),(102.6,1.75),(103.4,1.75),(108.7,1.8),(109.7,1.8),
           (116.,2.50),(136.,2.50),(139.,2.10),(145.2,2.10),(149.8,2.4),
           (151.4,2.4),(156.1,2.65),(157.1,2.65),(160.,3.60),(176.,3.60))
# (station, lateral offset left, derivative). Straight across air and on
# the adjoining tyre contact strips. Elsewhere use C1 Hermite transitions.
_OFFSETS = ((.6,0.,0.),(16.5,-.53,.35),(24.55,2.2875,.35),
            (33.5,1.70,-.27),(38.2,.431,-.27),(41.85,-.30,-.08),
            (47.4,-.744,-.08),(54.,0.,0.),(78.,0.,0.),
            (84.,-1.38,.135),(87.7,-.8805,.135),(90.6,.03,.34),
            (94.5,1.356,.34),(102.6,2.646,-.37),(109.7,.019,-.37),
            (116.,0.,0.),(176.,0.,0.))
_KNOTS = tuple(row[0] for row in _WIDTHS)
_SHIFT_KNOTS = tuple(row[0] for row in _OFFSETS)
_SAMPLE = .05


def _smooth(u):
    return u*u*(3.-2.*u)


def width(s):
    i = bisect_right(_KNOTS, s)
    if i == 0 or i == len(_WIDTHS):
        return _WIDTHS[i-1 if i else 0][1]
    a, x = _WIDTHS[i-1]
    b, y = _WIDTHS[i]
    return x + (y-x)*_smooth((s-a)/(b-a))


def half_width(s):
    return .5*width(s)


def offset(s):
    """Offset left of the reference line, including diagonal ramps."""
    i = bisect_right(_SHIFT_KNOTS,s)
    if not 0 < i < len(_OFFSETS):
        return 0.
    return _hermite(s, _OFFSETS[i-1], _OFFSETS[i])[0]


def _hermite(s,left,right):
    a,h,k=left
    b,z,m=right
    length=b-a
    u=(s-a)/length
    c=3*(z-h)-length*(2*k+m)
    d=2*(h-z)+length*(k+m)
    return h+u*(length*k+u*(c+u*d)), k+u*(2*c+3*u*d)/length


def gap(s):
    return any(a < s < b for a,b in SLOTS)


def corridor(s):
    return half_width(s)


def material(s):
    """Return (effective sliding/static friction, rolling coefficient)."""
    i = bisect_right(_MATERIALS, s+.5)
    hard = float(i % 2 == 0)
    if i and s < _MATERIALS[i-1]+.5:
        u = s - _MATERIALS[i-1] + .5
        hard = 1.-hard + (2.*hard-1.)*_smooth(u)
    return .8 + .1*hard, .013 - .005*hard


def _height(s):
    if s <= .60:
        return 3., 0.
    if s < 12.:
        a = pi*(s-.60)/11.40
        return 1.1+1.9*cos(a), -1.9*pi/11.4*sin(a)
    for row in _TABLES:
        if row[0][0] <= s <= row[-1][0]:
            for i in range(1,len(row)):
                if s <= row[i][0]:
                    return _hermite(s,row[i-1],row[i])
    if s >= BUFFER:
        return _TABLES[-1][-1][1],0.
    # Chord is a reference height only. There is no surface in a void.
    for i,(a,b) in enumerate(SLOTS):
        if a<s<b:
            h=_TABLES[i][-1][1]
            k=(_TABLES[i+1][0][1]-h)/(b-a)
            return h+(s-a)*k,k
    raise ValueError(s)


def _angle(t, length, sign):
    a, k = .10*length, sign*pi/(.90*length)
    if t < a:
        return k*t*t/(2*a), k*t/a
    if t > length-a:
        return sign*pi-k*(length-t)**2/(2*a), k*(length-t)/a
    return k*(t-.5*a), k


def _make_axes():
    # Gauss integration once. Cubic interpolation of the clothoid thereafter.
    nodes, weights = np.polynomial.legendre.leggauss(5)
    x = y = s = 0.
    turns, lines = [], []
    forward = 1
    for a, b, sign, peak in _TURNS:
        lines.append((x-forward*s, y, forward))
        x += forward*(a-s)
        length = b-a
        angle = 0. if forward == 1 else -pi
        row = [(x, y, float(forward), 0.)]
        for i in range(round(length/_SAMPLE)):
            for node, w in zip(nodes, weights):
                h, _ = _angle((i+.5+.5*float(node))*_SAMPLE, length, sign)
                x += .5*_SAMPLE*float(w)*cos(angle+h)
                y += .5*_SAMPLE*float(w)*sin(angle+h)
            h, _ = _angle((i+1)*_SAMPLE, length, sign)
            row.append((x, y, cos(angle+h), sin(angle+h)))
        turns.append(row)
        s = b
        forward *= -1
    lines.append((x-forward*s, y, forward))
    return turns, lines


_ARCS, _LINES = _make_axes()
Y1, Y2 = _LINES[1][1], _LINES[2][1]
Y3 = Y2  # The entire finishing straight now follows the second turn.


def _plan(s):
    """X,Y, tangent, curvature, signed bank angle, bank derivative."""
    k = bisect_right(_SECTIONS, s, 1, len(_SECTIONS)-1)-1
    if not k % 2:
        x, y, sign = _LINES[k//2]
        return x+sign*s, y, sign, 0., 0., 0., 0.
    j = k//2
    a, b, sign, peak = _TURNS[j]
    t, length = s-a, b-a
    i = min(int(t/_SAMPLE), len(_ARCS[j])-2)
    u = t/_SAMPLE - i
    x, y, tx, ty = _ARCS[j][i]
    X, Y, ux, uy = _ARCS[j][i+1]
    w = _smooth(u)
    p, q = _SAMPLE*u*(1.-u)**2, _SAMPLE*u*u*(u-1.)
    x += w*(X-x) + tx*p + ux*q
    y += w*(Y-y) + ty*p + uy*q
    h, curvature = _angle(t, length, sign)
    length_ramp = .4*length
    u = min(1., min(t, length-t)/length_ramp)
    bank = sign*radians(peak)
    slope = bank*30.*u*u*(1.-u)**2 / length_ramp
    forward = _LINES[j][2]
    return (x, y, forward*cos(h), forward*sin(h), curvature,
            bank*u**3*(10.+u*(6.*u-15.)), slope if t < length/2 else -slope)


def heading(s):
    """Forward heading in radians, continuously varying between -pi and 0."""
    k = bisect_right(_SECTIONS, s, 1, len(_SECTIONS)-1)-1
    if not k % 2:
        return 0. if _LINES[k//2][2] > 0 else -pi
    a, b, sign, _ = _TURNS[k//2]
    return _angle(s-a, b-a, sign)[0] + (0. if k == 1 else -pi)


def _patch(s, v):
    x, y, tx, ty, k, bank, db = _plan(s)
    if bank:
        r = tan(bank)
        h = _height(s)[0]-v*r
        dh = -v*(1.+r*r)*db
    else:
        r = 0.
        h, dh = _height(s)
    J = 1.-k*v
    return x-v*ty, y+v*tx, h, tx, ty, J, dh/J, -r


def surface(s, v=0.):
    return np.array(_patch(float(s), float(v))[:3])


def normal(s, v=0.):
    _, _, _, tx, ty, _, p, q = _patch(float(s), float(v))
    return np.array([ty*q-tx*p, -tx*q-ty*p, 1.])/sqrt(1.+p*p+q*q)


_STATIONS = np.arange(-3., 176.01, .5)
_XY = np.array([_plan(float(s))[:2] for s in _STATIONS])


def locate(x, y, s_hint=None):
    """Orthogonal horizontal station and signed offset. Never clip to the track."""
    x, y = float(x), float(y)
    if s_hint is None:
        s = float(_STATIONS[np.argmin((_XY[:, 0]-x)**2+(_XY[:, 1]-y)**2)])
    else:
        s = float(s_hint)
    for _ in range(10):
        cx, cy, tx, ty, k, _, _ = _plan(s)
        dx, dy = x-cx, y-cy
        v = dy*tx-dx*ty
        ds = (dx*tx+dy*ty)/max(.25, 1.-k*v)
        if abs(ds) < 1.e-10:
            break
        s += max(-8., min(8., ds))
    return s, v


def swept_inside(p0, p1, s_hint=None):
    """Geometry diagnostic only. The race never judges a swept boundary."""
    x, y = float(p0[0]), float(p0[1])
    X, Y = float(p1[0]), float(p1[1])
    a, v = locate(x, y, s_hint)
    b, V = locate(X, Y, a)
    if s_hint is not None and abs(a-s_hint) > 4.:
        return False

    def check(x, y, a, v, X, Y, b, V):
        if min(a, b) < -3.-1.e-9 or max(a, b) > 176.+1.e-9:
            return False
        gap = min(corridor(a)-abs(v-offset(a)), corridor(b)-abs(V-offset(b)))
        size = (X-x)**2 + (Y-y)**2
        if gap < -1.e-9 or abs(b-a) > 1.55*sqrt(size)+1.e-8:
            return False
        # Clearance includes the width tapers and diagonal transfers.
        # A bound on the second derivative controls the chord sag. No
        # discontinuous lateral teleport is possible at either jump.
        if gap > .65*size or size < 1.e-10:
            return True
        mx, my = (x+X)/2., (y+Y)/2.
        c, w = locate(mx, my, (a+b)/2.)
        return (check(x,y,a,v,mx,my,c,w) and check(mx,my,c,w,X,Y,b,V))
    return check(x, y, a, v, X, Y, b, V)


def wheel_contact(center_xyz, axle_unit_xyz, s_hint=None, previous_xyz=None):
    """Normal projection of the 230 mm tube centre circle. Return signed depth."""
    cx, cy, cz = map(float, center_xyz)
    ax, ay, az = map(float, axle_unit_xyz)
    s, v = locate(cx, cy, s_hint)
    if not (-3.5 <= s <= 176.5 and abs(v-offset(s)) < half_width(s)+.6):
        return None
    for _ in range(14):
        x, y, z, tx, ty, j, p, q = _patch(s, v)
        nz = 1./sqrt(1.+p*p+q*q)
        nx, ny = (ty*q-tx*p)*nz, (-tx*q-ty*p)*nz
        dot = nx*ax+ny*ay+nz*az
        dx, dy, dz = ax*dot-nx, ay*dot-ny, az*dot-nz
        length = sqrt(dx*dx+dy*dy+dz*dz)
        if length < .10:
            return _rim_search(center_xyz, axle_unit_xyz, s, previous_xyz)
        r = .23/length
        rx, ry, rz = cx+r*dx-x, cy+r*dy-y, cz+r*dz-z
        h = rx*nx + ry*ny + rz*nz
        ds = (rx*tx + ry*ty + h*nz*p) / j
        dv = ry*tx - rx*ty + h*nz*q
        if abs(ds)+abs(dv) < 1.e-8:
            if gap(s) or not (-3. <= s <= 176. and abs(v-offset(s)) <= half_width(s)+1.e-10):
                return None
            return (s, v, np.array([x,y,z]), np.array([nx,ny,nz]), .025-h, *material(s))
        s, v = s+ds, v+dv
        if not (-3.6 <= s <= 176.6 and abs(v-offset(s)) < half_width(s)+.8):
            return None
    return _rim_search(center_xyz, axle_unit_xyz, s, previous_xyz)


def _rim_search(center, axle, s0, previous):
    """Near a wheel lying flat, sample the whole circle and refine local minima."""
    a = np.asarray(axle, dtype=float)
    u = np.cross(a, [1.,0.,0.] if abs(a[0]) < .9 else [0.,1.,0.])
    u *= .23 / np.linalg.norm(u)
    w = np.cross(a, u)
    def probe(theta):
        P = center + u*cos(theta) + w*sin(theta)
        s, v = locate(P[0], P[1], s0)
        for _ in range(8):
            x, y, z, tx, ty, j, p, q = _patch(s, v)
            rx, ry = P[0]-x, P[1]-y
            h = (P[2]-z-p*(rx*tx+ry*ty)-q*(ry*tx-rx*ty))/(1.+p*p+q*q)
            ds, dv = (rx*tx+ry*ty+h*p)/j, ry*tx-rx*ty+h*q
            if abs(ds)+abs(dv)<1.e-8:
                break
            s, v = s+ds, v+dv
        if gap(s) or not (-3. <= s <= 176. and abs(v-offset(s)) <= half_width(s)+1.e-10):
            return None
        X = surface(s, v)
        distance = float((P-X) @ normal(s,v))
        return (round(distance, 10), float(np.linalg.norm(X-previous)) if previous is not None else 0., s, v)
    step = pi/24.
    vals = [probe(i*step) for i in range(48)]
    choices = [r for r in vals if r is not None]
    if not choices:
        return None
    for i, r in enumerate(vals):
        if r is None or any(q is not None and q < r for q in (vals[i-1], vals[(i+1)%48])):
            continue
        t, dt = i*step, step
        for _ in range(20):
            dt *= .5
            r, t = min((v, a) for a in (t-dt,t,t+dt) if (v:=probe(a)) is not None)
        choices.append(r)
    distance, _, s, v = min(choices)
    return s, v, surface(s,v), normal(s,v), .025-distance, *material(s)


def gate_angle(t_ms):
    return .5*pi*_smooth(min(1., max(0., t_ms/310.)))


def gate_rate(t_ms):
    u = min(1., max(0., t_ms/310.))
    return 3.*pi*u*(1.-u)/.310


def position_gate(model, data, t_ms):
    """Set the passive falling start barrier before each solve and replay pose."""
    theta = gate_angle(t_ms)
    i = model.body_mocapid[model.body("bx_gate").id]
    data.mocap_quat[i] = cos(theta/2.), 0., sin(theta/2.), 0.
    data.mocap_pos[i] = 0., 0., 3.
    model.geom_conaffinity[model.geom("bx_gate_face").id] = 1023 if t_ms < 310 else 0


def _vec(a):
    return " ".join(f"{float(val):.10g}" for val in a)


def _map():
    gates = []
    for i,s in enumerate(BMX_MARKS,1):
        x,y,tx,ty,*_ = _plan(s)
        gates.append(dict(i=i,s=s,center=[x-ty*offset(s),y+tx*offset(s),_height(s)[0]],normal=[tx,ty,0.],
                          half_width=half_width(s),section=min(5,bisect_right(_SECTIONS,s)),
                          weight=BMX_WEIGHTS[i-1], reference_ms=BMX_REFERENCE_MS[i-1]))
    sections = [dict(section=i+1, a=a, b=b, kind="bend" if i%2 else "straight")
                for i, (a,b) in enumerate(zip(_SECTIONS, _SECTIONS[1:]))]
    for turn, row in zip(_TURNS, sections[1::2]):
        a, b, sign, peak = turn
        row.update(radius=.9*(b-a)/pi, transition=.1*(b-a), peak_bank_deg=sign*peak,
                   bank_transition=.4*(b-a), angle_deg=sign*180)
    return dict(event="bmx", name="自行车障碍赛", route_length=route_length,
                buffer_end=BUFFER, start=-3., sections=sections, gates=gates, geoms={}, objects={},
                track=dict(tables=_TABLES,hill=[.60,12.,3.,-.8],
                           width_knots=_WIDTHS,gaps=SLOTS,leaps=LEAPS,stairs=STAIRS,
                           offsets=_OFFSETS,offset_law="cubic Hermite (s,v,dv/ds)",
                           transitions=_MATERIALS,transition_length=1.,
                           hard=[.90,.008],soil=[.80,.013],lane_y=[0.,Y1,Y2]),
                rules=dict(support_N=SUPPORT_N, support_ms=SUPPORT_MS, verify_ms=VERIFY_MS,
                           street_z_m=STREET_Z, ride_window_ms=RIDE_WINDOW_MS,
                           min_ridden_fraction=RIDE_FRACTION),
                apparatus=dict(gate="bx_gate",gate_face="bx_gate_face",hinge=[0.,0.,3.],
                    gate_height=.50,gate_width=6.,gate_duration_ms=310,
                    tolerance=dict(plane_m=1.e-9,support_N=SUPPORT_N,support_ms=SUPPORT_MS,verify_ms=VERIFY_MS)))


def _camera(world, name, pos, target, fovy):
    x,y,z = (b-a for a,b in zip(pos,target))
    h, l = hypot(x,y), hypot(x,y,z)
    axes = (y/h,-x/h,0.,-x*z/(l*h),-y*z/(l*h), h/l)
    ET.SubElement(world,"camera",name=name,pos=_vec(pos),xyaxes=_vec(axes),fovy=str(fovy))


def build_bmx(root):
    """Append the fixed track and start gate. No bike or robot is attached here."""
    course = _map()
    ET.SubElement(root,"size",nuserdata="1")
    world = root.find("worldbody")
    gate = ET.SubElement(world,"body",name="bx_gate",mocap="true",pos="0 0 3")
    ET.SubElement(gate,"geom",name="bx_gate_face",type="box",pos=".001 0 .25",
                  size=".001 3 .25",contype="2048",conaffinity="1023",condim="1",
                  friction="0 0 0",priority="2",density="0",rgba=".97 .32 .08 1")
    course["geoms"]["bx_gate_face"]=dict(kind="gate",id="bx_gate",forbidden=False)
    course["objects"]["bx_gate"]=dict(kind="gate",geoms=["bx_gate_face"])
    _camera(world,"bx_start",(-7.90,-4.40,5.70),(.10,0.,4.38),49.)
    _camera(world,"bx_overview",(29.1,-14.65,58.3),(29.1,-12.6,-3.2),41.)
    _camera(world,"bx_finish",(32.,Y3-8.7,.6),(34.9,Y3,-4.88),46.)
    for i, (start, end, side, _) in enumerate(_TURNS, 1):
        m = (start+end)/2.
        eye = surface(m,0.) + [side*12.,-7.,9.]
        _camera(world,f"bx_bend{i}",eye,surface(m,0.)+[side*2.,0.,.15],54.)
    _camera(world,"bx_jump_view",(16.,-10.6,5.2),(20.,1.2,.10),45.)
    _camera(world,"bx_stepup_view",(32.,-7.6,2.75),(36.,1.,-.23),43.)
    _camera(world,"bx_roof_view",(41.,-10.,3.),(45.,-.45,-1.),42.)
    _camera(world,"bx_double_view",(47.,Y1-10.,2.6),(42.8,Y1,-3.20),45.)
    _camera(world,"bx_drop_view",(22.,Y1-10.,5.35),(26.,Y1+.35,-4.12),42.)
    _camera(world,"bx_stairs_view",(21.,Y2+5.4,-2.2),(22.,Y2,-5.72),40.)
    _add_track(root,course)
    return course


def _collider(root, course, key, name, kind, xyz, attrs):
    ET.SubElement(root.find("worldbody"),"geom",name=name,type=kind,
                  pos=_vec(xyz),contype="1024",conaffinity="1007",priority="2",group="3",
                  friction=".5 .002 0",rgba=".18 .21 .26 0",**attrs)
    course["geoms"][name] = dict(kind="road",id=key,forbidden=False)
    course["objects"][key]["geoms"].append(name)


def _add_track(root,course):
    # Break geometry at every change of material profile, width or support.
    asset = root.find("asset")
    cuts = sorted({*_KNOTS, *_SHIFT_KNOTS, *_SECTIONS, .6, *(s for row in _TABLES for s,_,_ in row)})
    for i, (a,b) in enumerate(zip(cuts,cuts[1:])):
        if gap(.5*(a+b)) or any(left<=a and b<=right for left,right,*_ in _TURNS):
            continue
        key = f"bx_straight{i}"
        course["objects"][key] = dict(kind="road",a=a,b=b,geoms=[])
        if (abs(half_width(a)-half_width(b)) > 1.e-8 or abs(offset(a)-offset(b)) > 1.e-8
                or abs(offset(.5*(a+b))-offset(a)) > 1.e-8):
            step = .04
            marks = np.linspace(a,b,int(np.ceil((b-a)/step))+1)
            for k,(s,t) in enumerate(zip(marks,marks[1:])):
                pts = np.array([surface(u,offset(u)+side*half_width(u)) for u in (s,t) for side in (-1,1)])
                origin = pts.mean(axis=0)
                pts -= origin
                pts = np.vstack((pts,pts-[0.,0.,.05]))
                name = f"bx_taper{i}_{k}"
                ET.SubElement(asset,"mesh",name=name,vertex=_vec(pts.ravel()))
                _collider(root,course,key,name,"mesh",origin,dict(mesh=name))
            continue
        mid = (a+b)/2.
        center = surface(mid,offset(mid))
        half = half_width(mid)
        name = f"bx_run{i}"
        # The analytical tyre surface is authoritative. Resolve the same
        # vertical profile on the body collision mesh, including the two banks.
        count = max(2,int(np.ceil((b-a)/.025))+1)
        heights = np.array([_height(float(s))[0] for s in np.linspace(a,b,count)])
        if _plan(mid)[2]<0:
            heights=heights[::-1]
        low, high = float(heights.min()), float(heights.max())
        if high-low < 1.e-8:
            center[2] -= .05
            _collider(root,course,key,name,"box",center,dict(size=_vec(((b-a)/2.,half,.05))))
            continue
        center[2]=low
        row=" ".join(f"{v:.7f}" for v in ((heights-low)/(high-low)))
        ET.SubElement(asset,"hfield",name=name,nrow="2",ncol=str(count),
                      size=_vec(((b-a)/2.,half,high-low,.05)),elevation=row+" "+row)
        _collider(root,course,key,name,"hfield",center,dict(hfield=name))
    _height_tiles(root,course)
    _paint(root)
    from .stadium import decorate
    decorate(root)


def _height_tiles(root, course):
    asset = root.find("asset")
    for i,(a,b,sign,peak) in enumerate(_TURNS):
        key = f"bx_road_{2*i+2:02}"
        obj = course["objects"][key] = dict(kind="road",a=a,b=b,geoms=[])
        grid = np.arange(a-.4,b+.401,.002)
        path = np.asarray([_plan(float(z)) for z in grid])
        half = half_width(a)
        # A transverse strip follows the local centreline tangent.
        cuts = np.linspace(a,b,round((b-a)/.15)+1)
        W = int(np.ceil(2*half/.055))+1
        for j,(s0,s1) in enumerate(zip(cuts,cuts[1:])):
            s = (s0+s1)*.5
            x,y,tx,ty,k,_,_ = _plan(s)
            ext = (s1-s0)*.5*(1.+max(abs(k),abs(_plan(s0)[4]),abs(_plan(s1)[4]))*half)+1.e-6
            # Limit the height mismatch where neighbouring tangents meet,
            # including near the inner edge of the tightest bank.
            H = int(np.ceil(2*ext/.016))+1
            X = np.linspace(-ext,ext,H)[None,:]
            Y = np.linspace(half,-half,W)[:,None]
            rx, ry = x + tx*X-ty*Y, y + ty*X+tx*Y
            U = s + X/(1.-k*Y)
            def at(column):
                return np.interp(U,grid,path[:,column])
            dx, dy = rx-at(0), ry-at(1)
            U += (dx*at(2)+dy*at(3))/(1.-k*Y)
            V = (ry-at(1))*at(2)-(rx-at(0))*at(3)
            Z = _height(s)[0]-V*np.tan(at(5))
            low, high = float(Z.min()),float(Z.max())
            size = max(1.e-7,high-low)
            name=f"bx_h{i}_{j}"
            ET.SubElement(asset,"hfield",name=name,nrow=str(W),ncol=str(H),
                          size=_vec((ext,half,size,.05)),
                          elevation=" ".join(f"{v:.6f}" for v in ((Z-low)/size).ravel()))
            h=.5*heading(s)
            _collider(root,course,key,name,"hfield",(x,y,low),
                      dict(hfield=name,quat=_vec((cos(h),0.,0.,sin(h)))))


def _ribbon(root, name, points, rgb, thickness, cols=2):
    """A continuous watertight visual skin. Not a second contact surface."""
    pts = np.array(points,dtype=float)
    origin = pts.mean(axis=0)
    pts -= origin
    n = len(pts)
    # Only perimeter vertices need a matching vertex at the plinth.
    edges = ([*range(0,n,cols)]+[*range(n-cols+1,n)]+
             [*range(n-cols-1,cols-2,-cols)]+[*range(cols-2,0,-1)])
    foot = pts[edges]-[0.,0.,thickness or 0.]
    if thickness is None:  # Fill the underside down to the visual infield.
        foot[:,2] = -9.27-origin[2]
    verts = np.vstack((pts,foot))
    faces = []
    def quad(i,j,k,l):
        faces.extend((i,j,k, i,k,l))
    for i in range(n-cols):
        if i%cols != cols-1:
            quad(i,i+cols,i+cols+1,i+1)
    for j,i in enumerate(edges):
        k = (j+1)%len(edges)
        quad(i,n+j,n+k,edges[k])
    lo = {v:n+i for i,v in enumerate(edges)}
    for i in range(0,n-cols,cols):
        quad(lo[i],lo[i+cols-1],lo[i+2*cols-1],lo[i+cols])
    ET.SubElement(root.find("asset"),"mesh",name=name,
                  vertex=_vec(verts.ravel()),face=" ".join(map(str,faces)))
    ET.SubElement(root.find("worldbody"),"geom",name=name,type="mesh",mesh=name,
                  pos=_vec(origin),contype="0",conaffinity="0",group="2",rgba=rgb+" 1")


def _paint(root):
    asphalt, clay = ".19 .255 .31", ".69 .33 .16"
    chalk, gold = ".97 .96 .87", "1 .72 .14"
    # Surfacing breaks at physical gaps and changes in material or banking only.
    cuts=sorted({-3.,176.,*_MATERIALS,*_SECTIONS,*(p for gap_pair in SLOTS for p in gap_pair)})
    for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
        if gap((a+b)*.5):
            continue
        curved = a in (54.,116.)
        samples = np.linspace(a,b,int(np.ceil((b-a)/(.05 if curved else .095)))+1)
        cols = 15 if curved else 2
        road, left, right = [], [], []
        for s in samples:
            w = half_width(s)
            v = offset(s)
            p, q = surface(s,v-w), surface(s,v+w)
            road.extend(np.linspace(p,q,cols) if curved else [p,q])
            edge = min(.14,.24*w)
            left.extend([surface(s,v+w-edge)+[0,0,.008],surface(s,v+w-.04)+[0,0,.008]])
            right.extend([surface(s,v+.04-w)+[0,0,.008],surface(s,v+edge-w)+[0,0,.008]])
        banks = np.asarray(road).reshape(-1,cols,3)[:,[0,-1]].reshape(-1,3)
        soil = material((a+b)*.5)[0] < .85
        _ribbon(root, f"bx_wall{i}", banks-[0.,0.,.12], ".375 .32 .28" if soil else ".29 .35 .39",None)
        _ribbon(root, f"bx_skin{i}", road, clay if soil else asphalt, .12,cols)
        _ribbon(root, f"bx_left{i}", left, chalk, .008)
        _ribbon(root, f"bx_right{i}", right, chalk, .008)
    def mark(name,a,b,u,v,color):
        _ribbon(root,name,[surface(s,t+offset(s))+[0,0,.012] for s in (a,b) for t in (u,v)],color,.006)
    mark("bx_start_line",-.13,0.,-3.,3.,chalk)
    for i in range(12):
        for j in range(2):
            mark(f"bx_goal{i}_{j}",160.+.3*j,160.+.3*(j+1),-1.8+.3*i,-1.8+.3*(i+1),
                 chalk if (i+j)%2 else ".055 .075 .095")
    world = root.find("worldbody")
    for i,s in enumerate((6.,13.,28.,39.5,50.,61.,71.,80.,88.5,96.5,101.,112.,122.,131.,137.,147.,158.,165.,171.)):
        for j,sign in enumerate((-1,1)):
            points = []
            for t in np.linspace(s,s+.75,12):
                a = sign*min(.93,half_width(t)*.60)*(1.-(t-s)/.75)
                points.extend([surface(t,offset(t)+a+v)+[0,0,.009] for v in (-.105,.105)])
            _ribbon(root,f"bx_arrow{i}_{j}",points,gold,.006)
    for i in range(12):
        ET.SubElement(world.find("body[@name='bx_gate']"),"geom",name=f"bx_gate_stripe{i}",
                      type="box",size=".002 .12 .238",pos=_vec((-.002,-2.75+i*.5,.25)),
                      quat=_vec((cos(.2),sin(.2),0.,0.)),group="2",density="0",
                      contype="0",conaffinity="0",rgba=chalk+" 1")
