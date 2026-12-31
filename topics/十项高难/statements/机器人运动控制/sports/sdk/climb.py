"""Finite bouldering walls. All supports use physical friction and contact."""
from __future__ import annotations

from itertools import product
import math
import xml.etree.ElementTree as ET

import numpy as np

from . import boulder as route

_ANGLE = math.radians(5.)
_C, _S = math.cos(_ANGLE), math.sin(_ANGLE)
N = np.array([-_C, 0., -_S])
V = np.array([-_S, 0., _C])
L = np.array([0., 1., 0.])
START = (-.920 * _S / _C - .365, 0., .920)
START_QUAT = (1., 0., 0., 0.)

# Loaded four-contact equilibrium (radians and N m) for the fixed public model.
# Solved once with zero velocities and accelerations. The free root has no motor.
# No constraint, body force, or special actuator is used during warm-up.
_START_ANGLES = (
    0.948177343282251, -0.264254716990855, -1.30055949379283, 1.91380099776744, -0.665215700076879, 0.191986217719376,
    0, 0, -0.313846763670346, 0.517134712872638, -0.204398973242569, -0.000710758944143756,
    0, 0, 0,
    -0.365197928675049, 2.5995352758224, 0.420999595519812, 1.90164443046145, 2.46596522816728, -0.520162222301122, 0.632229813571678,
    -2.3313026044004, 0.217766476100584, -0.427239147595692, 1.36977279420869, 0.847996142349477, 1.12554712664788, 0.515462050625501,
    0, -0.558505360638185, -0.837395481599144, 0.381354441560761, 1.41185149548774, 0.381354441560761, 1.41185801884144,
    0, -0.558505360638185, -0.83665739483298, 0.381354441560761, 1.40933551473785, 0.381354441560761, 1.40933745898214,
)
_START_FEEDFORWARD = (
    -1.92050934792887, -2.27597345715838, 0.775133157432442, -3.55827875671831, 13.9872370549575, -5.32362842605782,
    3.62750430930294e-13, -11.3475476252629, -14.9984776292775, -44.7072894870309, -21.0075639618597, -11.347540621686,
    2.7186032656333, -7.13578458303537, 17.6902517982203,
    13.934412102653, 2.59955795789421, -4.91965162474709, 27.7990610382023, 1.71273800429106, 2.76205358797608, -0.0658384186074616,
    6.78019559390245, 3.16848411328532, -0.886260194570739, 4.0935969720789, 0.540186885720199, 2.54956831278016, 0.0985819355417709,
    -0.00203622275896151, -3.41676014909272, -1.62748415299586, 1.80841671278081, 1.38065858190024, 1.80841651807762, 1.38067519993514,
    0.0030495244077644, -2.79421007250974, -1.3304224169025, 1.16727249304212, 0.882636436145092, 1.16726657865556, 0.88263374631647,
)


def start_pose():
    return np.array(_START_ANGLES)


def start_command():
    return start_pose(), np.array(_START_FEEDFORWARD)

def _pt(y,z,d=0.):
    return np.array([-(z*_S+d)/_C, y, z])

def _node(parent, tag, **kw):
    def attr(v):
        if isinstance(v, (list, tuple, np.ndarray)):
            return ' '.join(f'{x:.14g}' for x in v)
        return str(v)
    return ET.SubElement(parent, tag, {k: attr(v) for k,v in kw.items()})

def _rounded(half, radius):
    # Convex Minkowski sum with a sampled sphere. Exact planar face extents.
    points = set()
    for signs in product((-1,1), repeat=3):
        for i in range(6):
            for j in range(6):
                a, b = i*math.pi/10, j*math.pi/10
                v = math.cos(a)*math.cos(b),math.cos(a)*math.sin(b),math.sin(a)
                points.add(tuple(round(k*(h-radius+radius*q),10)
                                 for k,h,q in zip(signs,half,v)))
    return sorted(points)

def build_climb(root):
    world = root.find('worldbody')
    asset = root.find('asset')
    if asset.find("material[@name='cl_wall']") is not None:
        raise ValueError('climbing wall already installed')
    geoms, objects, meshes, holds = {}, {}, {}, {}
    colors = dict(wall='38516e', grip='f7821f', cheek='de3e19', foothold='0dabad',
                  start='f9b42e', ground='28364b', press='ffbb37', step='20cfd2')
    for name,value in colors.items():
        rgb = [int(value[i:i+2],16)/255 for i in (0,2,4)]
        _node(asset,'material',name='cl_'+name,rgba=rgb+[1.],specular=.17,shininess=.14)

    def add(kind, ident, loc, half=None, *, rad=0., parent=world, ref=None,
            axes=None, endpoints=None, mesh=None):
        parts = objects.setdefault(ident, dict(id=ident, parts=[]))['parts']
        seq = len(parts)
        index = int(ident[1:]) if ident.startswith(('H','F','M','P','X')) else 0
        if mesh is not None:
            geo = dict(type='mesh', mesh=mesh, pos=list(loc))
        elif endpoints is None:
            geo = dict(type='box', size=half, pos=list(loc))
            if axes is not None:
                geo['xyaxes'] = list(np.concatenate(axes))
            if rad:
                key = (*half, rad)
                if key not in meshes:
                    name = 'cl_mesh_' + str(len(meshes))
                    meshes[key] = name
                    vertices = _rounded(half,rad)
                    _node(asset,'mesh',name=name,vertex=np.ravel(vertices))
                geo.pop('size')
                geo.update(type='mesh', mesh=meshes[key])
        else:
            geo = dict(type='cylinder', fromto=list(np.ravel(endpoints)), size=(.017,))
        parts.append(dict(kind=kind, half_size=half, bevel=rad, body=parent.get('name','world'),**geo))
        pairs = [(1,.45),(2,1.15),(4,.45)]
        if kind in ('grip','cheek','press'):
            pairs[-1] = (4,1.25)
        for i,(mask,mu) in enumerate(pairs):
            name = f'cl_{ident}_{seq}_{mask}'
            style = dict(material='cl_'+kind) if not i else dict(group=3,rgba=(0,0,0,0))
            _node(parent,'geom',name=name,contype=0,conaffinity=mask,
                  mass=0,priority=1,friction=(mu,.002,0.),**style,**geo)
            geoms[name]=dict(id=ident,kind=kind,index=index,mask=mask,
                             friction=mu,**(ref or {}))


    def basis(s,z):
        depth, ds, dz = route.face(s,z)
        n, u = np.array([-1.,ds,-dz]), np.array([ds,1.,0.])
        n /= np.linalg.norm(n)
        u /= np.linalg.norm(u)
        return np.array(route.centre(s,depth,z)), u, n, np.cross(u,n)

    panels = []
    for k, (band, heights) in enumerate(zip(route.BANDS,route.Z_LAYERS)):
        for (lo,_),(hi,_) in zip(band,band[1:]):
            for low, high in zip(heights,heights[1:]):
                p,u,n,w = basis((lo+hi)*.5,(low+high)*.5)
                origin = p + (.060,0.,0.)
                verts = [basis(s,z)[0] + (dx,0.,0.) - origin
                         for s,z,dx in product((lo,hi),(low,high),(0.,.120))]
                tag = f'wall{len(panels):02d}'
                _node(asset,'mesh',name='cl_'+tag,vertex=np.ravel(verts))
                ref = dict(P=p.tolist(),N=n.tolist(),U=u.tolist(),W=w.tolist(),
                           wall=k,s_limits=[lo,hi],z_limits=[low,high],thickness_x=.120)
                panels.append(dict(id=tag, **ref))
                add('wall',tag,origin,mesh='cl_'+tag,ref=ref)
    # Only the small right shoe pad is exempt during release.
    for j,(a,b,g,h) in enumerate(((-6.,-.490,-44.,3.),(-.13,1.,-44.,3.),
                                  (-.49,-.13,-44.,-.190),(-.49,-.13,0.,3.),
                                  (-.49,-.13,-.190,0.))):
        kind = 'start' if j == 4 else 'ground'
        add(kind,kind,((a+b)/2,(g+h)/2,-.05),((b-a)/2,(h-g)/2,.05))

    def mount(ident,s,z,angle=0,*,foot=False,shelf=False,initial=False):
        wall = route.wall_index(s)
        pos,left,n,up = basis(s,z)
        a = math.radians(angle)
        u,w = left*math.cos(a)+up*math.sin(a),up*math.cos(a)-left*math.sin(a)
        center = _pt(-s,z,.120) if initial else pos+.120*n
        if shelf:
            # Top face at z; embed back into the fold. Positive s goes to world -y.
            center = pos - (.16 if foot else .24,0.,0.)
            if ident in route.CATCH_D:
                center[0] = -route.CATCH_D[ident]
            u,n,w = L,np.array([-1.,0.,0.]),np.array([0.,0.,1.])
        ref = dict(P=center.tolist(),U=u.tolist(),W=w.tolist(),N=n.tolist(),
                   wall=wall,angle_deg=angle,progress=not initial, mount_sz=[s,z])
        ref["surface"] = (("step" if foot else "press") if shelf else
                          ("foothold" if foot else "grip"))
        holds[ident]=ref
        if shelf:
            depth = .24 if foot else .32
            width = .36 if foot else .38
            if ident in route.CATCH_D:
                width, depth = 1., route.CATCH_D[ident]+.11+pos[0]
            elif foot and int(ident[1:]) in route.LAUNCH:
                depth = route.ROWS[int(ident[1:])-1][1] - route.LAUNCH_SETBACK + pos[0]
            size = (.5*(depth+.11),width*.5,.05)
            box = pos + ((.11-depth)*.5,0.,-.05)
            ref.update(top_center=(box+(0.,0.,.05)).tolist(),top_half=size[:2])
            add('step' if foot else 'press',ident,box,size,ref=ref)
            return

        def block(kind, offset, d, height, half, rad):
            add(kind,ident,center+offset*u+(d-.120)*n+height*w,half,
                rad=rad,axes=(u,n),ref=ref)
        if foot:
            block('foothold',0.,.083,-.046,(.088,.083,.046),.006)
        else:
            add('grip',ident,None,endpoints=(center-.100*u,center+.100*u),ref=ref)
            for sg in (-1,1):
                block('cheek',sg*.144,.0825,-.0315,(.044,.0825,.0835),.005)
            block('cheek',0.,.040,-.105,(.100,.040,.010),.004)
            block('cheek',0.,.010,-.0455,(.100,.010,.0495),.003)

    mount('H01',-.245,1.810,-6,initial=True)
    mount('H02',.245,1.930,9,initial=True)
    mount('F01',-.285,.390,foot=True,initial=True)
    for i, (_,_,_,mode,hand,foot) in enumerate(route.ROWS,1):
        if hand:
            mount(f'M{i:02d}',*hand,shelf=mode=='press')
        if foot:
            mount(f'P{i:02d}',*foot,foot=True,shelf=mode=='step' or i in route.LAUNCH or i in route.LAND)
    for i,hand in enumerate(route.EXTRA,1):
        mount(f'X{i:02d}',*hand)

    def camera(name,position,target,fov):
        forward = np.subtract(target,position)
        right = np.cross(forward,[0,0,1])
        up = np.cross(right,forward)
        _node(world,'camera',name='cl_'+name,pos=position,
              xyaxes=np.r_[right/np.linalg.norm(right),up/np.linalg.norm(up)], fovy=fov)
    camera('start',(-3.65,-1.94,1.58),(-.20,0.,1.07),39.)
    camera('overview',(-35.,-18.64,5.40),(-1.75,-18.64,3.35),42.)
    camera('finish',(-6.583,-35.23,5.6),(-2.883,-36.43,5.25),51.)
    for name,band in zip("ABCD",route.BANDS):
        y = -.5*(band[0][0]+band[-1][0])
        d = route.face(-y,3.40)[0]
        camera(name,(-9.6-d,y,3.95),(-d,y,3.40),46.)
    _node(world,'light',name='cl_key',type='directional',pos=(-4.,-3.,8.),
          dir=(.75,.4,-.55),diffuse=(.30,.305,.31),ambient=(.035,.035,.035),castshadow='false')
    gates = route.gates(holds)
    return dict(event='climb',version=1,time_limit=90.,control_dt=.01,
                geoms=geoms,objects=objects,holds=holds,stations=[],gates=gates,
                rules=dict(progress_units=len(gates), timing_ms=1, dwell_ms=route.DWELL),
                apparatus=dict(hinges=[],bands=route.BANDS,layers=route.Z_LAYERS,panels=panels,
                               launch=route.LAUNCH,land=route.LAND))
