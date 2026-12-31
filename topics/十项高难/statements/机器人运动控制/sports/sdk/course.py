"""Single-lane obstacle course. All lengths are in metres and hinges rotate about +Y.

Practice and competition use the same public course dictionary and MJCF.
All contact coefficients and passive hinge damping are fixed at construction.
"""
from __future__ import annotations

import math
import xml.etree.ElementTree as ET


# name, event type, leading/trailing scoring planes, takeoff and landing heights
_STATIONS = (
    ("Steps", "step", 1.44, 5.50, .20, .65),
    ("Big Wheel", "grip", 7., 10., .65, .50),
    ("Tilting Ladders", "grip", 14., 20., .62, .50),
    ("Over Wall", "wall", 24.60, 25.80, 0., 0.),
    ("Rings", "grip", 30.50, 36.50, .50, .40),
    ("Balance Beam", "beam", 40., 46.10, .30, .30),
    ("Climbing Holds", "grip", 50., 56., .62, .50),
    ("Under Wall", "under", 60.40, 61.60, 0., 0.),
    ("Flying Hoops", "grip", 65., 71., .60, .50),
    ("Giant Steps", "step", 75., 80.50, .35, .35),
    ("Wheels", "grip", 84., 90., .50, .35),
    ("Finish Wall", "curve", 94.50, 100., 0., 3.50),
)


def stations():
    """The shared first landing is also station 2's only valid start."""
    rows = []
    for i, (name, kind, a, b, zin, zout) in enumerate(_STATIONS, 1):
        start = [-1.50 if i == 1 else 5.50 if i == 2 else a-1, a, zin]
        end = [b, 7. if i == 1 else b+1, zout] if i < 12 else [98., 100.50, zout]
        levels = {
            "step": [1, 2, 3, "exit"],
            "grip": ["loaded", a+(b-a)/3, a+2*(b-a)/3, "exit"],
            "wall": ["support_or_clear", 25.20, "whole_body_over", "exit"],
            "under": ["entered", 61., "whole_body_under", "exit"],
            "beam": ["loaded", 43.05, 45.10, "exit"],
            "curve": [.60, 1.50, "deck", "button"],
        }[kind]
        row = dict(station=i, name=name, kind=kind, a=a, b=b, entry=start,
                   exit=end, half_width=1.20, levels=levels)
        if i in (4, 8):
            row.update(wall_x=(a+b)*.5, thickness=.12, height=1.50,
                       clearance=.70 if i == 8 else 0.)
        rows.append(row)
    return rows


# All masks are against body=1, shoe=2, hand=4. A single shape can carry several
# disjoint masks, but each robot collider sees exactly one physical contact shape.
# Only the pendant rings can hit adjacent pendants, using their own mask (8).
_PAIRS = {
    "track": ((1, .45), (2, 1.05), (4, .85)),
    "lip": ((1, .45), (2, 1.05), (4, 1.10)),
    "grip": ((3, .45), (4, 1.10)),
    "mat": ((1, .45), (6, .80)),
    "frame": ((7, .45),),
}
_COLORS = {
    "asphalt": "243853", "mat": "1d2b43", "track": "467598", "side": "354d64",
    "run": "139e9f", "return": "364f6e", "post": "263949", "rail": "738fab",
    "accent": "ff7044", "grip": "ffc55a", "ivory": "e1f3ee", "tread": "2dc6ad",
    "wall": "26748e", "hot": "ff4d4e", "blue": "3878b0", "digit": "93f4d5",
}
_HINGE = {
    # mass, pivot inertia, centre of mass offset, spring, viscous coefficient, limit
    2: (16., 8., 0., 0., 2.50, 0),
    3: (9., 2.20, .25, 45., 7., 12),
    5: (1.20, .48, .58, 0., .55, 48),
    9: (2.40, 1.45, .68, 0., .90, 45),
    11: (6., 1., 0., 0., .80, 0),
}
_LIMIT = dict(solreflimit="0.005 1", solimplimit="0.95 0.99 0.001 0.5 2", margin="0")
_SOL = dict(condim="4", solref="0.005 1", solimp="0.95 0.99 0.001 0.5 2",
            gap="0", margin="0", priority="1")


def _vec(values):
    return " ".join(f"{x:.12g}" for x in values)


def _node(root, tag, **props):
    return ET.SubElement(root, tag, {
        k: _vec(v) if isinstance(v, (tuple, list)) else str(v)
        for k, v in props.items()
    })


class _Scene:
    def __init__(self, root):
        self.world = root.find("worldbody")
        self.asset = root.find("asset")
        if self.asset is None:
            self.asset = ET.SubElement(root, "asset")
        if self.world is None:
            self.world = ET.SubElement(root, "worldbody")
        self.rows = stations()
        self.geoms = {}
        self.hinges = []
        self.dynamics = []
        self.serial = 0
        self.mesh_cache = {}
        self.mesh_vertices = {}
        self.objects = {}
        for name, value in _COLORS.items():
            rgb = [int(value[i:i+2], 16) / 255. for i in (0, 2, 4)]
            _node(self.asset, "material", name="ob_"+name, rgba=rgb+[1.],
                  specular=.12 if name != "rail" else .35, shininess=.20)
        self.s = 0

    def visual(self, color, shape, body=None, **p):
        """Paint, typography and fixtures outside the competition envelope."""
        self.serial += 1
        _node(self.world if body is None else body, "geom", name=f"ob_art_{self.serial}",
              type=shape, material="ob_"+color, mass=0, contype=0, conaffinity=0,
              group=2, **p)

    def paint(self, color, pos, half_size, body=None, **p):
        self.visual(color, "box", body, pos=pos, size=half_size, **p)

    def shape(self, kind, i, color, shape, body=None, *, label=None, surface=None,
              material=None, **params):
        """Bind colliders to one semantic contact region even across curved seams."""
        self.serial += 1
        key = label or f"ob_{self.s:02d}_{kind}_{i:02d}"
        base = f"{key}_{self.serial:04d}"
        if material is None:
            material = {"grip":"grip", "lip":"lip", "pad":"mat", "frame":"frame",
                        "button":"frame"}.get(kind, "track")
        record = self.objects.setdefault(key, dict(station=self.s, kind=kind, index=i,
            material=material, parts=[]))
        descriptor = dict(shape=shape, body=body.get("name") if body is not None else "world", **params)
        if shape == "mesh":
            descriptor["vertices"] = self.mesh_vertices[params["mesh"]]
        record["parts"].append(descriptor)
        pairings = _PAIRS[material]
        if self.s == 5 and body is not None:
            pairings += ((8, .50),)
        for n, (mask, mu) in enumerate(pairings):
            name = f"{base}_{mask}"
            style = (dict(material="ob_"+color, group=0) if n == 0
                     else dict(rgba="0 0 0 0", group=3))
            _node(self.world if body is None else body, "geom", name=name, type=shape,
                  contype=8 if mask == 8 else 0, conaffinity=mask, mass=0,
                  friction=(mu, .002, 0), **style, **_SOL, **params)
            meta = dict(station=self.s, id=key, kind=kind, index=i,
                        material="grip" if material == "lip" else material,
                        forbidden=kind == "frame", mask=mask, friction=mu)
            if surface is not None:
                meta["surface"] = surface
            self.geoms[name] = meta

    def box(self, kind, i, color, pos, half_size, body=None, **kw):
        self.shape(kind, i, color, "box", body, size=half_size, pos=pos, **kw)

    def rod(self, kind, i, color, a, b, radius, body=None, cap=True, **kw):
        self.shape(kind, i, color, "capsule" if cap else "cylinder", body,
                   fromto=(*a, *b), size=radius, **kw)

    def prism(self, kind, i, color, points, **kw):
        """A convex set of vertices, expressed in the parent body's coordinates."""
        origin = tuple(sum(v) / len(points) for v in zip(*points))
        verts = _vec(round(a-o, 10) for v in points for a, o in zip(v, origin))
        mesh = self.mesh_cache.get(verts)
        if mesh is None:
            mesh = f"ob_mesh_{len(self.mesh_cache)}"
            _node(self.asset, "mesh", name=mesh, vertex=verts)
            self.mesh_cache[verts] = mesh
            self.mesh_vertices[mesh] = [list(round(a-o, 10) for a, o in zip(v, origin))
                                        for v in points]
        self.shape(kind, i, color, "mesh", pos=origin, mesh=mesh, **kw)

    def plane(self, kind, i, color, x0, x1, y0, y1, z00, z10=None, z01=None):
        """Solid swept quadrilateral, without a second floor behind the top."""
        z10 = z00 if z10 is None else z10
        z01 = z00 if z01 is None else z01
        z11 = z10 + z01 - z00
        low = -.12
        top = [x0, x1, y0, y1, z00, z10, z01]
        if z10 == z00 == z01:
            self.box(kind, i, color, ((x0+x1)/2, (y0+y1)/2, (z00+low)/2),
                     ((x1-x0)/2, (y1-y0)/2, (z00-low)/2), surface=top)
        else:
            ends = [(x0,y0,z00), (x1,y0,z10), (x1,y1,z11), (x0,y1,z01)]
            self.prism(kind, i, color, ends+[(x,y,low) for x,y,z in ends], surface=top)

    def hinge(self, i, xyz):
        m, j, d, k, c, stop = _HINGE[self.s]
        name = f"ob_{self.s:02d}_hinge_{i}"
        body = _node(self.world, "body", name=name+"_body", pos=xyz)
        iy = j - m*d*d
        _node(body, "inertial", pos=(0,0,-d), mass=m, diaginertia=(.60*iy,iy,.60*iy))
        limit = math.radians(stop)
        bounds = dict(limited="true", range=(-limit, limit), **_LIMIT) if stop else dict(limited="false")
        _node(body, "joint", name=name, type="hinge", axis=(0,1,0), pos=(0,0,0),
              damping=c, stiffness=k, armature=0, frictionloss=0, **bounds)
        self.hinges.append(name)
        self.dynamics.append(dict(name=name, station=self.s, index=i, pivot=list(xyz),
                                  axis=[0,1,0], mass=m, inertia=j, offset=d, stiffness=k,
                                  damping=c, limit=limit if stop else None))
        return body

    def arc(self, body, i, radius, centre, axes, start, end, grip=True):
        # A rounded capsule cap extends 16 mm past its nominal endpoint.
        # At material boundaries, cut both sections in the same radial plane
        # instead. A 32-point section and a 0.33 mm outer chord keep the
        # combined radial error below 0.42 mm. Full wheels have no such seam.
        split = self.s in (5, 9)
        pitch = .00033/(radius+.016) if split else .00045/radius
        n = math.ceil((end-start) / (2 * math.acos(1 - pitch)))
        def point(angle):
            p = list(centre)
            p[axes[0]] += radius * math.cos(angle)
            p[axes[1]] += radius * math.sin(angle)
            return p
        def section(t):
            for j in range(32):
                phi = math.tau*j/32
                p = list(centre)
                r = radius + .016*math.cos(phi)
                p[axes[0]] += r*math.cos(t)
                p[axes[1]] += r*math.sin(t)
                p[3-sum(axes)] += .016*math.sin(phi)
                yield p
        role, color = ("grip","grip") if grip else ("frame","rail")
        a = point(start)
        for j in range(1, n+1):
            t = start + (end-start)*j/n
            b = point(t)
            if split and (j <= 2 or j > n-2):
                v = list(section(t - (end-start)/n)) + list(section(t))
                self.prism(role, i, color, v, body=body)
            else:
                self.rod(role, i, color, a, b, .016, body)
            a = b


def _track(o):
    # The venue plinth is below the full collider deck. No part of the marked
    # return strip or transfer ramps depends on its visual surface for support.
    o.paint("asphalt", (49.50,0,-.245), (52.20,6.20,.12))
    for sign in (-1,1):
        o.paint("accent",(49.50,sign*6.11,-.122), (52.18,.039,.002))
        o.paint("rail",(49.50,sign*4.08,-.061), (51.,.115,.06))
    for row in o.rows:
        s = o.s = row["station"]
        a, b = row["a"], row["b"]
        if s != 2:
            x, xx, z = row["entry"]
            o.plane("entry", 1, "run", x, xx, -1.2, 1.2, z)
            o.paint("ivory", (a-.055,0,z+.0006), (.035,1.19,.0005))
        if s != 12:
            x, xx, z = row["exit"]
            o.plane("exit", 1, "run", x, xx, -1.2, 1.2, z)
            o.paint("ivory", (b+.055,0,z+.0006), (.035,1.19,.0005))
            if s != 1:
                nx, _, nz = o.rows[s]["entry"]
                o.plane("transit", 1, "track", xx, nx, -1.2, 1.2, z, nz)
        if s in (4, 8):
            o.plane("transit", 2, "track", a, b, -1.2, 1.2, 0.)
        elif s != 12:
            o.plane("pad", 1, "mat", a, b, -1.2, 1.2, 0.)
        if s < 12:
            for y in (-1.17, 1.17):
                o.paint("accent", ((a+b)*.5,y,.0005), ((b-a)*.5,.026,.0004))
        _marker(o, s, a)
    o.s = 0
    o.paint("ivory", (0,0,.201), (.026,1.20,.0005))
    for i, sign in enumerate((-1, 1), 1):
        y0, y1 = sorted((2.75*sign,3.95*sign))
        o.plane("return", i, "return", -1.50, 100.50, y0, y1, 0.)
        o.paint("ivory", (49.50,sign*3.91,.0007), (51,.028,.0005))
        o.paint("rail", (49.50,sign*2.79,.0007), (51,.018,.0005))
        for x in range(1, 101, 5):
            for side in (-1, 1):
                o.paint("ivory", (x, sign*3.35+side*.12, .0009),
                        (.205,.033,.0003), euler=(0,0,side*.66))
        y0, y1 = sorted((1.2*sign, 2.75*sign))
        last = -1.50
        for row in o.rows:
            x, xx, z = row["entry"]
            if last < x:
                o.s = 0
                o.plane("side", i, "side", last, x, y0, y1, 0.)
            o.s = row["station"]
            o.plane("ramp_return", i, "blue", x, xx, y0, y1,
                    z if sign > 0 else 0., z if sign > 0 else 0., z if sign < 0 else 0.)
            last = xx
        o.s = 0
        o.plane("side", i, "side", last, 100.50, y0, y1, 0.)


def _marker(o, s, x):
    # Keep art outside even the full reach of a runner in the return aisle.
    y = 5.70
    o.paint("post", (x,y,.82), (.64,.044,.94))
    o.paint("accent", (x,y-.047,1.64), (.64,.005,.052))
    o.paint("run", (x,y-.047,.52), (.64,.005,.046))
    segments = ("abcdef","bc","abdeg","abcdg","bcfg","acdfg","acdefg",
                "abc","abcdefg","abcdfg")
    for offset, digit in zip((-.25,.25), f"{s:02d}"):
        for ch in segments[int(digit)]:
            dx, dz = {"a":(0,2),"b":(1,1),"c":(1,-1),"d":(0,-2),
                      "e":(-1,-1),"f":(-1,1),"g":(0,0)}[ch]
            o.paint("digit", (x+offset+dx*.15,y-.047,1.09+dz*.183),
                    (.143,.007,.023) if not dx else (.023,.007,.158))


def _steps(o, giant=False):
    o.s = 10 if giant else 1
    xs = [75.75,77.75,79.75] if giant else [1.67,2.87,4.07,5.27]
    hx, hy, off = (.375,.40,.12) if giant else (.23,.30,.22)
    for j, x in enumerate(xs):
        y = off * (-1)**j
        top = .45 if giant else .20+.15*j
        bottom = 0. if giant else top-.06
        # The rounded top is a loft, not a stack of overlapping contact boxes.
        pts = [(x+u*hx,y+v*hy,bottom) for u in (-1,1) for v in (-1,1)]
        for k in range(5):
            theta = math.pi*k/8
            cut = .01*(1-math.cos(theta))
            z = top - .01*(1-math.sin(theta))
            pts += [(x+u*(hx-cut),y+v*(hy-cut),z) for u in (-1,1) for v in (-1,1)]
        o.prism("step", j+1, "tread" if j % 2 == 0 else "run", pts,
                surface=[x-hx,x+hx,y-hy,y+hy,top,top,top])
        o.paint("ivory", (x+hx-.055,y,top+.0006), (.025, hy-.035,.0004))
        if not giant:
            o.rod("frame", j+1, "post", (x,y,0),(x,y,bottom),.05,cap=False)


def _wheels(o, big=False):
    o.s = 2 if big else 11
    r = .80 if big else .45
    locations = [(8.50,3.10)] if big else [(84.8,2.75),(86.3,3.),(87.8,3.),(89.3,2.75)]
    for i, (x,z) in enumerate(locations, 1):
        body = o.hinge(i, (x,0,z))
        o.rod("frame", i, "accent", (0,-.1,0),(0,.1,0),.045,body,False)
        o.rod("frame", i, "rail", (-r,0,0),(r,0,0),.012,body)
        o.rod("frame", i, "rail", (0,0,-r),(0,0,r),.012,body)
        o.arc(body, i, r, (0,0,0), (0,2), 0., math.tau)
        o.paint("accent", (0,0,-r*.8), (.013,.013,.06), body)
        # Fixed outer bearings are non-traversable. Keep the moving wheel unobstructed.
        for sg in (-1, 1):
            o.rod("frame", i, "post", (x,.100*sg,z),(x,.18*sg,z),.032,cap=False)
            o.rod("frame", i, "post", (x,.17*sg,z),(x,.17*sg,4.30),.018,cap=False)
        o.box("frame", 80+i, "post", (x,0,4.33), (.045,.205,.03))


def _ladders(o):
    o.s = 3
    for i,x in enumerate((15.35,17.05,18.75), 1):
        b = o.hinge(i, (x,0,3.))
        o.rod("frame", i, "rail", (0,-.34,0),(0,.34,0),.025,b,False)
        for v in (-.30,.30):
            o.rod("frame", i, "rail", (-.6,v,-.46),(.6,v,-.46),.012,b)
            for u in (-.6,.6):
                o.rod("frame", i, "post", (0,v,0),(u,v,-.46),.012,b)
        for j,u in enumerate((-.6,-.2,.2,.6)):
            k = 4*(i-1)+j+1
            for low,high,legal in ((-.3,-.25,False),(-.25,.25,True),(.25,.3,False)):
                o.rod("grip" if legal else "frame", k, "grip" if legal else "rail",
                      (u,low,-.46),(u,high,-.46),.016,b,False)


def _rings(o, flying=False):
    o.s = 9 if flying else 5
    xs = (65.9,68.,70.1) if flying else (31.3,32.2,33.1,34.,34.9,35.8)
    z = 3.20 if flying else 3.15
    for i,x in enumerate(xs, 1):
        b = o.hinge(i, (x,0,z))
        o.rod("frame", i, "accent", (0,-.1,0),(0,.1,0),.025,b,False)
        if not flying:
            o.rod("frame",i,"rail",(0,0,0),(0,0,-.58),.009,b)
            for j in (0,1):
                o.arc(b,i,.11,(0,0,-.69),(1,2),j*math.pi,(j+1)*math.pi,j==1)
        else:
            r = .249
            gap = .04 / r
            for v in (-r, r):
                o.rod("frame",i,"rail",(0,0,0),(0,v,-.75),.009,b)
            for mid in (math.pi/2, 3*math.pi/2):
                o.arc(b,i,r,(0,0,-.75),(0,1),mid-gap,mid+gap,False)
                o.arc(b,i,r,(0,0,-.75),(0,1),mid+gap,mid+math.pi-gap,True)


def _beam(o):
    o.s = 6
    # Mitered at x=43.05. Width 0.16 measured normal to each segment.
    half = .08 * math.hypot(3.05,.775)/3.05
    nodes = ((40.,0.), (43.05,.775), (46.10,0.))
    for i, (x,y) in enumerate(nodes, 1):
        o.rod("frame",i,"post",(x,y,0),(x,y,.20),.05,cap=False)
    for i, ab in enumerate(zip(nodes,nodes[1:]), 1):
        # Seal the cut against single-precision vertex rounding at the centre.
        # With no allowance a vertical ray can pass through a 0.1 micron slit.
        join = (1 if i == 1 else -1)*2e-7
        pts = [(x+join if x == 43.05 else x,y+v,z)
               for x,y in ab for v in (-half,half) for z in (.20,.30)]
        o.prism("beam",i,"tread",pts,label="ob_06_beam",
                surface=[ab[0][0],ab[1][0],-half,.775+half,.30,.30,.30])
    o.objects["ob_06_beam"].update(centreline=[list(p) for p in nodes],
                                    normal_width=.16, height=.30)


def _holds(o):
    o.s = 7
    for j in range(6):
        i = j+1
        x,y = 50.60+.96*j, .10*(-1)**j
        o.box("frame",i,"rail",(x,y,2.66),(.05,.115,.08))
        for side in (-1,1):
            o.box("frame",i,"post",(x,y+side*.085,2.53),(.02,.01,.05))
        o.rod("grip",i,"grip",(x,y-.075,2.50),(x,y+.075,2.50),.016,cap=False)


def _walls(o):
    for s,x in [(4,25.2),(8,61.)]:
        o.s = s
        over = s == 4
        kind = "wall" if over else "under"
        radius,alt = (.02,1.5) if over else (.01,.7)
        # Rounded faces are part of the collision hull, including the protected lip.
        lo,hi = (0.,1.45) if over else (.75,1.50)
        o.box(kind,1,"wall",(x,0,(lo+hi)*.5),(.06,1.2,(hi-lo)*.5))
        edge = [(x-.06, alt+(-.05 if over else .05)), (x+.06, alt+(-.05 if over else .05))]
        for sign in (-1,1):
            for j in range(8):
                a = math.pi*j/14
                edge.append((x+sign*(.06-radius+radius*math.cos(a)),
                             alt+(-1 if over else 1)*radius*(1-math.sin(a))))
        o.prism("lip" if over else "under",1,"grip" if over else "accent",
                [(u,v,w) for u,w in edge for v in (-1.2,1.2)])
        for side in (-1,1):
            o.paint("accent",(x+.0606*side,0,1.32 if over else .91),(.0005,1.2,.042))


def _finish(o):
    o.s = 12
    R, r, x0, z0 = 3.50, .02, 94.50, 3.50
    stop = math.acos(r/(R+r))
    cx = x0 + math.sqrt((R+r)**2 - r*r)
    cz = z0 - r
    split = math.pi/2 - .05/R
    def face(theta):
        return x0 + R*math.sin(theta), z0-R*math.cos(theta)
    # Chords meet flush. The lower ends expand away from the concave contact side.
    # Each collision hull is convex, never create a hull across the entire ramp.
    count = 64
    angles = [split*j/count for j in range(count+1)]+[stop]
    for j,(a,b) in enumerate(zip(angles,angles[1:])):
        x,z = face(a)
        xx,zz = face(b)
        edge = [(x,z),(xx,zz),(xx,-.12),(x,-.12)]
        lip = j == count
        o.prism("lip" if lip else "curve",1,"grip" if lip else "wall",
                [(u,v,w) for u,w in edge for v in (-1.2,1.2)])
    # The external fillet touches the ramp on the ray pointing *back* to
    # the centre of curvature. Its other end is tangent to the flat top.
    edge = [(cx-r*math.sin(stop*(1-j/10)),
             cz+r*math.cos(stop*(1-j/10))) for j in range(11)]
    edge += [(98.05,3.5),(98.05,3.45),(cx,3.45)]
    o.prism("lip",1,"grip",[(u,v,w) for u,w in edge for v in (-1.2,1.2)])
    # Close off the full front of the summit, below the narrow rubber lip.
    x1 = face(stop)[0]
    o.box("frame",2,"wall",((x1+98.05)/2,0,1.665),((98.05-x1)/2,1.2,1.785))
    o.plane("deck",1,"run",98.05,100.50,-1.20,1.20,3.5)
    # Painted edge guides track the actual faceted surface and terminate before
    # the rounded lip. A continuous visual mesh avoids alternating seam normals.
    for i,(lo,hi,color) in enumerate(((-1.2,-1.14,"ivory"),(-1.14,1.14,"wall"),
                                       (1.14,1.2,"ivory"))):
        verts,faces = [],[]
        for j,theta in enumerate(angles[:-1]):
            x,z = face(theta)
            for y in (lo,hi):
                verts.extend([x-96-.0004*math.sin(theta),y,z-1.75+.0004*math.cos(theta)])
            if j:
                u = 2*j-2
                faces.extend([u,u+2,u+1,u+1,u+2,u+3])
        name = f"ob_finish_band_{i}"
        _node(o.asset,"mesh",name=name,vertex=verts,face=faces,inertia="shell")
        o.visual(color,"mesh",pos=(96,0,1.75),mesh=name)
    o.paint("ivory",(99.86,0,3.5007),(.035,1.19,.0005))
    o.box("frame",1,"post",(100.07,0,4.225),(.03,.15,.725))
    # The central guide is fixed to the backing plate. The sliding cap covers
    # the guide, leaving the original 20 mm of travel and its face unchanged.
    o.rod("frame",3,"rail",(100.02,0,4.8),(100.04,0,4.8),.020,cap=False)
    body = _node(o.world,"body",name="ob_button_body",pos=(100.01,0,4.80))
    _node(body,"inertial",pos=(0,0,0),mass=.15,diaginertia=(.0009075,.00045875,.00045875))
    _node(body,"joint",name="ob_button",type="slide",axis=(1,0,0),limited="true",
          range=(0,.020),stiffness=1100,damping=16,armature=0,frictionloss=0,**_LIMIT)
    o.rod("button",1,"hot",(-.01,0,0),(.01,0,0),.11,body,False)
    # Sensors distinguish the front disk from side and rear contacts.


def _fixtures(o):
    # Fixed structures above the active volume. All surfaces a robot can reach
    # inside the single lane have a forbidden 'frame' collision tag.
    for s in (2,3,5,7,9,11):
        o.s = s
        row = o.rows[s-1]
        a,b = row["a"],row["b"]
        o.box("frame",90,"post",((a+b)/2,0,4.36),((b-a)/2+.10,.073,.06))
        for x in (a,b):
            o.box("frame",91,"rail",(x,0,4.38),(.065,5.84,.08))
            for side in (-1,1):
                o.paint("post",(x,side*5.90,2.13),(.065,.065,2.25))
        if s in (2,11):
            continue
        for item in o.dynamics:
            if item["station"] != s:
                continue
            x,y,z = item["pivot"]
            o.rod("frame",92,"post",(x,y,z+.025),(x,y,4.30),.022,cap=False)
        if s == 7:
            for i in range(6):
                x,y = 50.60+.96*i, .10*(-1)**i
                o.rod("frame",93,"post",(x,y,2.74),(x,y,4.30),.022,cap=False)


def _views(o):
    def camera(name, pos, target, fovy):
        dx,dy,dz = (u-v for u,v in zip(target,pos))
        h = math.hypot(dx,dy)
        length = math.hypot(h,dz)
        right = (dy/h,-dx/h,0)
        up = (-dx*dz/(h*length), -dy*dz/(h*length), h/length)
        _node(o.world,"camera",name="ob_"+name,pos=pos,xyaxes=right+up,fovy=fovy)
    camera("start", (-4.,-4.,3.65), (5.,0.,1.25), 49)
    camera("overview", (49.5,-35.,65.), (49.5,0.,0.), 53)
    for row in o.rows:
        s = row["station"]
        x = (row["a"]+row["b"])*.5
        z = 2. if s == 12 else 1.35 if s in (2,3,5,7,9,11) else .55
        camera(f"cam{s:02d}",(x-.62,-7.20,z+2.40),(x,0,z),48)
    if not o.world.findall("light"):
        _node(o.world,"light",name="ob_ambient",type="directional",pos=(45,-8,15),
              dir=(.35,.48,-1),diffuse=(.40,.40,.42),ambient=(.10,.10,.10),
              specular=(.08,.08,.08),castshadow="false")


def build_obstacle(root):
    """Append the arena to an MJCF root and return its serialisable descriptions."""
    if root.find(".//body[@name='ob_button_body']") is not None:
        raise ValueError("obstacle already appended")
    o = _Scene(root)
    _track(o)
    _steps(o)
    _wheels(o, True)
    _ladders(o)
    _walls(o)
    _rings(o)
    _beam(o)
    _holds(o)
    _rings(o, True)
    _steps(o, True)
    _wheels(o)
    _finish(o)
    _fixtures(o)
    _views(o)
    return {
        "event": "obstacle", "time_limit":180., "control_dt":.010,
        "stations": o.rows, "geoms":o.geoms, "objects":o.objects, "start":[-.3,0.,1.15],
        "apparatus":dict(hinges=o.hinges, button="ob_button", axis=[1,0,0],
                         trigger=.012, travel=.020, centre=[100.,0.,4.80],
                         spring=1100., damping=16., mass=.15, dynamics=o.dynamics),
        "gates":dict(stations=o.rows, lane=[-1.2,1.2], outer=[-3.95,3.95],
                     length=[-1.5,100.5], side=[1.2,2.75], return_lane=[2.75,3.95],
                     finish=[100.,0.,4.8]),
    }
