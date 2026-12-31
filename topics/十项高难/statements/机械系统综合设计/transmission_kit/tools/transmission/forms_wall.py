"""Minimum first-exit normal chord over the specified wall features.

Use analytic pair bounds to skip safe pairs. Check the remaining candidates
at extrema, one-sided transitions and fixed face and edge stations.
"""

from __future__ import annotations

from dataclasses import dataclass
import math

import cadquery as cq
import numpy as np
from common.resolution import ASSEMBLY, FIT
from OCP.BRepAdaptor import BRepAdaptor_Curve2d, BRepAdaptor_Surface
from OCP.BRep import BRep_Tool
from OCP.BRepTopAdaptor import BRepTopAdaptor_FClass2d
from OCP.GeomAbs import GeomAbs_BSplineCurve
from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector
from OCP.TopAbs import TopAbs_IN, TopAbs_ON
from OCP.gp import gp_Lin, gp_Pnt, gp_Pnt2d, gp_Dir

from common.geometry import bounds, nearest
from .forms_surface import EPS, support, _same


INF = math.inf
EXIT = math.radians(30 + EPS)
COS = math.cos(EXIT)
SIN = math.sin(EXIT)
ROUND = 1.e-11  # roundoff guard for dot products and analytical distances


@dataclass(frozen=True)
class Band:
    start: tuple
    end: tuple
    root: float
    tip: float
    faces: tuple

    def root_face(self):
        a = np.asarray(self.start)
        h = self.end - a
        length = np.linalg.norm(h)
        if length <= 0 or min(self.root, self.tip) <= 0 or self.root == self.tip:
            raise ValueError("degenerate tooth band")
        shell = cq.Solid.makeCylinder(self.root, length, tuple(a), tuple(h/length))
        face = next(f for f in shell.Faces() if f.geomType() == "CYLINDER")
        if self.root > self.tip:
            face = cq.Face(face.wrapped.Reversed())
        return face

    def masks_end(self, point):
        d = point - self.start
        axis = np.subtract(self.end, self.start)
        length = np.linalg.norm(axis)
        z = d @ axis / length
        if min(abs(z), abs(z-length)) > 1.e-7:
            return False
        r = np.linalg.norm(d-axis*z/length)
        return min(self.root, self.tip)-EPS < r < max(self.root, self.tip)+EPS


def _extent(box, direction):
    d = box*direction
    return float(d.min(axis=0).sum()), float(d.max(axis=0).sum())


def _gap(a, b):
    delta = np.maximum(0., np.maximum(a[0]-b[1], b[0]-a[1]))
    return math.sqrt(delta @ delta)


def _angle(a, b):
    return math.acos(max(-1., min(1., float(a @ b))))


class Patch:
    def __init__(self, index, face, model):
        self.index = index
        self.face = face
        self.box = bounds(face)
        self.model = model
        self.uv = face.uvBounds()
        self.adaptor = BRepAdaptor_Surface(face.wrapped)
        self.classifier = None
        self.samples = set()
        self.features_checked = False
        self.native = model is not None and not model.equivalent
        if model is None:
            return
        self.precise = model.tilt <= 1.e-13 and model.error <= 1.e-10
        if model.kind == "CYLINDER" and self.native:
            s = self.adaptor.Cylinder()
            p = np.array(s.Location().Coord())
            d = np.array(s.Axis().Direction().Coord())
            self.span = tuple(sorted(float((p+v*d) @ model.axis) for v in self.uv[2:]))
        else:
            self.span = _extent(self.box, model.axis)

    def normal(self, u, v):
        n, p = self.face.normalAt(float(u),float(v))
        return np.asarray(n.toTuple()), np.asarray(p.toTuple())

    def contains(self, u, v):
        if self.classifier is None:
            self.classifier = BRepTopAdaptor_FClass2d(self.face.wrapped, 1.e-10)
        return self.classifier.Perform(gp_Pnt2d(float(u),float(v)))


def _parallel_cylinders(a, b):
    m, n = a.model, b.model
    if m.axis @ n.axis > 0:
        lo, hi = b.span
    else:
        lo, hi = -b.span[1], -b.span[0]
    # Along a cylinder normal, the axial coordinate is constant. Axial
    # sections that merely meet at an end have no smooth interior pair.
    if a.native and b.native and max(lo, a.span[0]) >= min(hi, a.span[1]):
        return INF
    v = n.origin-m.origin
    r, s = m.radius, n.radius
    d = np.linalg.norm(v-m.axis*(m.axis @ v))
    if d <= ROUND:
        t = m.sign*r + n.sign*s
        if t <= 0:
            return INF if a.native and b.native or t < -EPS else 0.
        return t
    # The ray starts at -sign_A*r*d_ray relative to A. Project the offset
    # onto d_ray to get x. At exit, the square root below must be >= cos(30)*s.
    # Each admissible interval has its extrema at the endpoints.
    q = math.sqrt(max(0., d*d-(s*SIN)**2))
    best = INF
    for x,y in ((-d,-q), (q,d)):
        vals = [m.sign*r+u+n.sign*math.sqrt(max(0.,s*s-(d-u)*(d+u))) for u in (x,y)]
        if max(vals) >= -ROUND:
            best = min(best, max(0., min(vals)))
    return best


def _orthogonal_events(m, n, e):
    """Untrimmed extrema on the normal-angle boundary of two perpendicular axes.

    A ray d is perpendicular to A. An exit normal is perpendicular to B.
    Their only shared component lies along E = A x B, so |d_E * n_E| >= cos(30).
    With u = 1/|d_E| the objective on either active boundary is linear or
    quadratic in u. Each continuous interval may be further restricted by trims.
    """
    delta = (n.origin-m.origin) @ e
    for sign in (-1,1):
        v = sign*delta
        radius = n.sign*n.radius
        events = [(1.,1.), (1.,COS), (1./COS,1.)]
        vertex = -v/(2*radius*COS)
        if 1. < vertex < 1./COS:
            events.append((vertex,COS*vertex))
        yield [(m.sign*m.radius + (v+radius*c)*u, sign, u, c) for u,c in events]


def _skew_cylinders(m, n, cross, sine):
    if sine <= SIN:
        return 0.
    # A ray is perpendicular to A and within 30 degrees of a normal of B.
    # Bound its projection onto the common perpendicular, then project the
    # origin, exit and the two radial offsets onto that perpendicular.
    e = cross/sine
    if abs(m.axis @ n.axis) <= 1.e-14:
        return min((max(0., min(row)[0]) for row in _orthogonal_events(m,n,e)
                    if max(row)[0] >= -ROUND),default=INF)
    c = math.sqrt(max(0., 1.-(SIN/sine)**2))
    if c < 1.e-8:
        return 0.
    delta = abs(float((n.origin-m.origin) @ e))
    lo = (COS - SIN*math.sqrt(max(0.,1-c*c))/c)*n.radius
    common = COS-abs(float(m.axis @ n.axis))*(SIN/sine)**2
    if common > 0:
        lo = max(lo, common*n.radius)
    hi = n.radius/c
    if n.sign < 0:
        lo, hi = -hi, -lo
    best = INF
    for x,y in ((delta,delta/c), (-delta/c,-delta)):
        if m.sign*m.radius + y + hi >= -ROUND:
            best = min(best, max(0.,m.sign*m.radius+x+lo))
    return best


def _plane_round(a, b, plane_first):
    m, n = a.model, b.model
    if n.kind == "SPHERE":
        z0 = z1 = float(n.origin @ m.axis)
    else:
        dot = float(m.axis @ n.axis)
        if abs(dot) > SIN+ROUND:
            return INF
        start = float((n.origin-n.axis*(n.axis @ n.origin)) @ m.axis)
        z0, z1 = sorted(start+dot*s for s in b.span)
    d0, d1 = m.origin @ m.axis-z1, m.origin @ m.axis-z0
    r = n.sign*n.radius
    if plane_first:
        lo, hi = d0+min(r, COS*r), d1+max(r,COS*r)
    else:
        # The cylinder/sphere is the origin of the ray. Here a is the target.
        lo, hi = r+min(d0,d0/COS), r+max(d1,d1/COS)
    return INF if hi < -ROUND else max(0.,lo)


def _round_self(a, b):
    m = a.model
    if m.kind == "SPHERE":
        return 2*m.radius if m.sign > 0 else INF
    if m.kind == "TORUS" and m.radius > m.minor:
        # In one meridian plane a ray can intersect the same tube on the
        # same side (diameter) or the tube opposite across the rotation axis.
        if m.sign < 0:
            return 2*(m.radius-m.minor)
        if a is b and a.native and a.uv[3]-a.uv[2] < math.pi - ROUND:
            return 2*m.radius
        return 2*m.minor
    if m.kind == "CONE":
        if 2*m.radius > EXIT+ROUND or m.sign < 0:
            return INF
        z = max(0., a.span[0] - m.origin @ m.axis)
        return 2*z*math.sin(m.radius)/math.cos(2*m.radius)
    return 0.


def _lower(a, b):
    """Lower bound for ray a -> b. Infinity excludes the ordered pair."""
    m, n = a.model, b.model
    if m is None or n is None:
        return 0.
    if {m.kind,n.kind} == {"PLANE","CONE"}:
        plane,cone = (m,n) if m.kind == "PLANE" else (n,m)
        dot = plane.axis @ cone.axis
        normal = (math.sin(cone.radius)*cone.sign*dot +
                  math.cos(cone.radius)*math.sqrt(max(0.,1.-dot*dot)))
        if normal < math.cos(EXIT + m.tilt + n.tilt)-ROUND:
            return INF
    if not (a.precise and b.precise):
        if m.kind == n.kind == "PLANE" and -m.axis @ n.axis < math.cos(EXIT+m.tilt+n.tilt):
            return INF
        if {m.kind,n.kind} == {"PLANE","CYLINDER"} and abs(m.axis @ n.axis) > math.sin(EXIT+m.tilt+n.tilt):
            return INF
        if a is b and m.kind in ("CYLINDER", "SPHERE"):
            if m.sign < 0:
                return INF
            return max(0., (m.radius-m.error)*(math.cos(m.tilt)+math.cos(EXIT+m.tilt)))
        return 0.
    if m.kind == n.kind == "PLANE":
        cos = -m.axis @ n.axis
        if cos < COS-ROUND:
            return INF
        if np.linalg.norm(m.axis+n.axis) <= ROUND:
            t = (n.origin - m.origin) @ n.axis
            return INF if t < -ROUND else max(0.,t)
        lo, hi = _extent(a.box, n.axis)
        h = n.origin @ n.axis
        return INF if h < lo-ROUND else max(0., (h-hi)/cos)
    if m.kind == n.kind == "CYLINDER":
        v = np.cross(m.axis, n.axis)
        s = np.linalg.norm(v)
        return _parallel_cylinders(a,b) if s <= ROUND else _skew_cylinders(m,n,v,s)
    if m.kind == "PLANE" and n.kind in ("CYLINDER","SPHERE"):
        return _plane_round(a,b,True)
    if n.kind == "PLANE" and m.kind in ("CYLINDER","SPHERE"):
        return _plane_round(b,a,False)
    if a is b or _same(m,n):
        return _round_self(a,b)
    return 0.


class Rays:
    def __init__(self, patches, bands):
        self.parts = {a.face:a for a in patches}
        self.bands = bands
        self.intersector = IntCurvesFace_ShapeIntersector()
        self.shape = cq.Compound.makeCompound(list(self.parts))
        self.intersector.Load(self.shape.wrapped, 1.e-9)
        boxes = np.array([a.box for a in patches])
        self.maximum = np.linalg.norm(boxes[:,1].max(0)-boxes[:,0].min(0))+1.
        self.best = INF
        self.record = {}
        self.count = 0

    def test(self,a,u,v):
        if (u,v) in a.samples:
            return
        a.samples.add((u,v))
        if a.contains(u,v) != TopAbs_IN:
            return
        normal, p = a.normal(u,v)
        if a.index >= 0 and any(b.masks_end(p) for b in self.bands):
            return
        self.count += 1
        ray = -normal
        h = self.intersector
        h.Perform(gp_Lin(gp_Pnt(*p), gp_Dir(*ray)), -1.e-7, self.maximum)
        if not h.IsDone():
            raise RuntimeError("wall ray intersection failed")
        start, hits = False, []
        for k in range(1,h.NbPnt()+1):
            t = h.WParameter(k)
            if abs(t) <= 1.e-8:
                if not h.Face(k).IsSame(a.face.wrapped):
                    return
                start = True
            elif t > 0:
                hits.append((t,k))
        if not start or not hits:
            return
        hits.sort()
        t, k = hits[0]
        if t >= self.best or (len(hits)>1 and hits[1][0]-t < 1.e-8):
            return
        q = self.parts[cq.Face(h.Face(k))]
        if h.State(k) != TopAbs_IN:
            # A periodic seam inside a bore is a smooth exit, unlike a rim.
            if h.State(k) != TopAbs_ON or not q.native or q.model.kind != "CYLINDER":
                return
            vertex = cq.Vertex.makeVertex(*h.Pnt(k).Coord())
            edges = [e for e in q.face.Edges() if e.distance(vertex) < 1.e-7]
            if not edges or not all(BRep_Tool.IsClosed_s(e.wrapped,q.face.wrapped) for e in edges):
                return
        n, point = q.normal(h.UParameter(k), h.VParameter(k))
        if q.index >= 0 and any(b.masks_end(point) for b in self.bands):
            return
        if np.linalg.norm(point-(p+t*ray)) > 1.e-8 or ray @ n < COS:
            return
        self.best = float(t)
        self.record = dict(indices=[a.index,q.index], start_mm=p, exit_mm=point,
                           exit_angle_deg=math.degrees(_angle(ray,n)))

    def center(self, a):
        u, U, v, V = a.uv
        self.test(a,(u+U)/2,(v+V)/2)
        self.test(a,u+.381966*(U-u),v+.39181*(V-v))

    def around(self, a, point, stop):
        if self.best <= stop+EPS:
            return
        u, v = a.face.paramAt(cq.Vector(*point))
        self.test(a,u,v)
        if self.best <= stop+EPS:
            return
        for offset in (FIT,ASSEMBLY):
            du,dv = a.adaptor.UResolution(offset),a.adaptor.VResolution(offset)
            for x,y in ((1,1),(-1,1),(1,-1),(-1,-1),(1,0),(-1,0),(0,1),(0,-1)):
                self.test(a,u+x*du,v+y*dv)
                if self.best <= stop+EPS:
                    return

    def features(self,a):
        """Test the trim once, even if several candidate pairs refer to it."""
        if a.features_checked:
            return
        a.features_checked = True
        u,U,v,V = a.uv
        for x in (.25,.5,.75):
            for y in (.25,.5,.75):
                self.test(a,u+x*(U-u),v+y*(V-v))
        du,dv = a.adaptor.UResolution(FIT),a.adaptor.VResolution(FIT)
        for e in a.face.Edges():
            if BRep_Tool.Degenerated_s(e.wrapped):
                continue
            c = BRepAdaptor_Curve2d(e.wrapped,a.face.wrapped)
            x,y = c.Value((c.FirstParameter()+c.LastParameter())/2).Coord()
            for s,t in ((du,0),(-du,0),(0,dv),(0,-dv)):
                self.test(a,x+s,y+t)

    def events(self, a, b, stop):
        """Try exact stationary and angle-boundary chords, then test real trims."""
        m,n = a.model,b.model
        if not (a.precise and b.precise) or abs(m.axis @ n.axis) > 1.e-14:
            return
        if m.kind == n.kind == "CYLINDER":
            e = np.cross(m.axis,n.axis)
            for events in _orthogonal_events(m,n,e):
                for t,sign,u,c in sorted(events):
                    if t <= 0 or t >= self.best+EPS:
                        continue
                    for y in (-1,1):
                        for z in (-1,1):
                            d = (sign/u)*e + y*math.sqrt(max(0.,1.-1./u**2))*n.axis
                            off = z*n.sign*n.radius*math.sqrt(max(0.,1.-c*c))
                            p = (m.origin + m.axis*((n.origin-m.origin) @ m.axis + off)
                                 - m.sign*m.radius*d)
                            self.test(a,*a.face.paramAt(cq.Vector(*p)))
                            if self.best <= stop+EPS:
                                return
        elif m.kind == "PLANE" and n.kind == "CYLINDER":
            s = sum(b.span)/2 - n.axis @ n.origin
            q = n.origin+n.axis*s-n.sign*n.radius*m.axis
            p = q+m.axis*((m.origin-q) @ m.axis)
            self.test(a,*a.face.paramAt(cq.Vector(*p)))

    def bore_edge_limit(self, a, b, p, q, distance):
        """Certify a one-sided limit at a circular end of a second bore.

        A ray normal to a bore enters material along the increasing radius.
        Radial projection onto that bore is continuous near q. Projecting
        interior points of b approaching q thus gives nearby smooth starts.
        Check first exit, both one-sided normals and the actual trims before
        using this limiting value. The edge itself is not a smooth ray exit.
        """
        if (self.bands or self.record.get("indices") != [a.index,b.index]
                or not 0. < distance < self.best <= distance+FIT
                or not a.native or not b.native or b.model.kind != "PLANE"
                or a.model.kind != "CYLINDER" or a.model.sign > 0):
            return
        d = (q-p)/distance
        angle = float(b.model.axis @ d)
        if angle <= COS+EPS or np.linalg.norm(a.model.distance_and_normal(p)[1]+d)>1.e-10:
            return
        head,tip = cq.Vertex.makeVertex(*p),cq.Vertex.makeVertex(*q)
        if a.face.distance(head) > EPS or any(
                e.distance(head)<1.e-7 and not BRep_Tool.IsClosed_s(e.wrapped,a.face.wrapped)
                for e in a.face.Edges()):
            return
        edges = [e for e in b.face.Edges() if e.distance(tip)<1.e-7]
        if len(edges)!=1 or not edges[0].IsClosed() or edges[0].geomType()!="CIRCLE":
            return
        edge = edges[0]
        if edge.distance(tip)>EPS:
            return
        others = [f for f in self.parts.values() if f is not b and edge in f.face.Edges()]
        if len(others)!=1:
            return
        c = others[0]
        if (not c.native or c.model is None or c.model.kind!="CYLINDER" or c.model.sign>0
                or np.linalg.norm(np.cross(c.model.axis,b.model.axis))>ROUND
                or abs(edge.Length()-math.tau*c.model.radius)>1.e-7
                or c.model.distance_and_normal(q)[1] @ d <= EPS):
            return
        if any(e != edge and e.distance(tip)<1.e-7 and
               not BRep_Tool.IsClosed_s(e.wrapped,c.face.wrapped) for e in c.face.Edges()):
            return
        # The source radius grows, the second bore is approached from
        # outside, and b is planar. None can have an earlier intersection.
        rest = [f.face for f in self.parts.values() if f not in (a,b,c)]
        segment = cq.Edge.makeLine(cq.Vector(*p),cq.Vector(*q))
        if rest and nearest(segment,cq.Compound.makeCompound(rest))[0] <= 1.e-7:
            return
        self.record = dict(indices=[a.index,b.index],start_mm=p,exit_mm=q,
                           exit_angle_deg=math.degrees(_angle(d,b.model.axis)),
                           edge_limit=True,adjacent_index=c.index,nearby_mm=self.best)
        self.best = float(distance)


def _overlap(a,b,rays,d):
    """For opposed planes only, check the actual projected footprints."""
    moved = b.face.translate(cq.Vector(*(a.model.axis*d)))
    common = a.face.intersect(moved)
    patches = common.Faces()
    if not patches:
        return False
    for f in patches:
        center = np.asarray(f.Center().toTuple())
        rays.around(a,center,d)
        if rays.best <= d+EPS:
            break
        for e in f.Edges()[:4]:
            point = np.asarray(e.positionAt(.47).toTuple())
            rays.around(a,point,d)
            if rays.best <= d+EPS:
                break
    return True


def _axial_bounds(f, axis):
    """Support a local STEP frame unrelated to the assembly's X direction."""
    if f.geomType() == "EXTRUSION":
        # OCCT's generic spline bounding box grows by Precision::Confusion.
        # The convex hull of the basis poles avoids cutting a spurious sliver.
        a = BRepAdaptor_Surface(f.wrapped)
        c = a.BasisCurve()
        if c.GetType() == GeomAbs_BSplineCurve:
            curve = c.BSpline()
            coords = np.array([curve.Pole(i+1).Coord() for i in range(curve.NbPoles())]) @ axis
            dv = float(axis @ a.Direction().Coord())
            lo,hi = sorted(dv*s for s in f.uvBounds()[2:])
            return coords.min()+lo, coords.max()+hi
    if abs(axis).max() == 1. and np.count_nonzero(axis)==1:
        return _extent(bounds(f),axis)
    plane = cq.Plane((0,0,0),normal=tuple(axis))
    return bounds(f.transformShape(plane.fG))[:,2]


def remainder(faces, bands):
    """Keep non-working material on side faces extending past a complete band."""
    remaining = {}
    for band in bands:
        start = np.asarray(band.start)
        axis = np.subtract(band.end, start, dtype=float)
        length = np.linalg.norm(axis)
        axis /= length
        x0 = float(axis @ start)
        x1 = x0+length
        cutter = None
        for i in band.faces:
            if i < 0 or i >= len(faces):
                raise ValueError("tooth boundary index out of range")
            parts = []
            for patch in remaining.get(i,(faces[i],)):
                lo,hi = _axial_bounds(patch,axis)
                if x0-EPS <= lo and hi <= x1+EPS:
                    continue
                if hi <= x0 or lo >= x1:
                    parts.append(patch)
                    continue
                if cutter is None:
                    cutter = cq.Solid.makeCylinder(max(band.root,band.tip)+1.,length,
                                                   tuple(start),tuple(axis))
                residual = patch.cut(cutter).Faces()
                if not residual and any(
                    (np.asarray(v.toTuple()) @ axis < x0-EPS or
                     np.asarray(v.toTuple()) @ axis > x1+EPS) for v in patch.Vertices()
                ):
                    raise ValueError("unresolved tooth end trim")
                parts.extend(residual)
            remaining[i] = tuple(parts)
    return {i:parts for i,parts in remaining.items() if parts}


def _prepare(faces, models, bands, residual=None):
    removed = {i for r in bands for i in r.faces}
    if residual is None:
        residual = remainder(faces,bands)
    result = []
    for i,face in enumerate(faces):
        for piece in (residual.get(i,()) if i in removed else (face,)):
            m = models[i] if i in models else support(piece)
            result.append(Patch(i,piece,m))
    for j,r in enumerate(bands):
        f = r.root_face()
        result.append(Patch(-1-j, f, support(f)))
    return result


def wall(faces, models, bands, limit, residual=None):
    patches = _prepare(faces,models,bands,residual)
    if not patches:
        raise ValueError("no wall surfaces")
    rays = Rays(patches,bands)
    unknown = [a.index for a in patches if a.model is None]
    for a in (patches if len(patches)<=36 else patches[:12]+patches[-4:]):
        rays.center(a)
    boxes = np.asarray([a.box for a in patches])
    cutoff = min(rays.best, max(20.,3*limit)) if len(patches) > 70 else rays.best
    cutoff = min(cutoff, rays.maximum)
    # Broad phase: any pair skipped here contributes at least cutoff.
    lower = cutoff
    candidates = []
    pairs = 0
    for i,a in enumerate(patches):
        gap = np.maximum(0., np.maximum(boxes[:,0]-a.box[1], a.box[0]-boxes[:,1]))
        dist = np.linalg.norm(gap,axis=1)
        for j in np.flatnonzero(dist < cutoff+ROUND):
            b = patches[j]
            pairs += 1
            if not a.model or not b.model:
                continue
            bound = _lower(a,b)
            lo = max(0., float(dist[j])-ROUND, bound-ROUND)
            if lo < cutoff-EPS:
                candidates.append((lo,i,int(j)))
            else:
                lower = min(lower,lo)
    feature_pairs = 0
    cache = {}
    for lo,i,j in sorted(candidates):
        a,b = patches[i],patches[j]
        if lo >= rays.best-EPS:
            lower = min(lower,lo)
            continue
        if a.model.kind == b.model.kind == "PLANE" and lo >= limit-EPS:
            # The UV midpoint of an annular face lies in its hole. Approach
            # a regular point of a rim from both sides along the face.
            for f in (a,b):
                if rays.best <= lo+EPS:
                    break
                edges = f.face.Edges()
                if edges:
                    point = np.asarray(edges[0].positionAt(.393).toTuple())
                    rays.around(f,point,lo)
        if lo >= rays.best-EPS or (lo >= limit-EPS and len(patches)>70):
            lower = min(lower,lo)
            continue
        rays.center(a)
        if lo < rays.best-EPS:
            rays.events(a,b,lo)
        if a is not b and lo < rays.best-EPS:
            key = (min(i,j),max(i,j))
            if key not in cache:
                cache[key] = nearest(a.face,b.face)
            d, p, q = cache[key]
            if i > j:
                p,q = q,p
            lo = max(lo, d-ROUND)
            if lo < rays.best-EPS:
                rays.around(a,p,lo)
                rays.around(b,q,lo)
                if lo < rays.best-EPS:
                    rays.bore_edge_limit(a,b,p,q,d)
                    rays.bore_edge_limit(b,a,q,p,d)
        if lo >= min(limit,rays.best)-EPS:
            lower = min(lower,lo)
            continue
        if a.native and b.native and a.model.kind == b.model.kind == "PLANE":
            if np.linalg.norm(a.model.axis+b.model.axis) < ROUND:
                d = (b.model.origin-a.model.origin) @ b.model.axis
                if not _overlap(a,b,rays,d):
                    continue
        if lo < min(limit,rays.best)-EPS:
            feature_pairs += 1
            rays.features(a)
            rays.features(b)
        lower = min(lower,lo)
    if unknown:
        lower = 0.
    lower = max(0., min(lower, rays.best))
    measured = math.isfinite(rays.best)
    exact = measured and rays.best-lower <= EPS
    failed = rays.best < limit-EPS
    ok = not failed and not unknown and (measured or bool(lower >= limit-EPS))
    result = dict(ok=ok, value=rays.best if measured else lower, min_value=limit,
                  lower_mm=lower, upper_mm=rays.best if measured else None, units="mm",
                  measurement="minimum" if exact else ("feature_minimum" if measured else "lower"),
                  excluded_bands=len(bands), ordered_pairs=pairs, rays=rays.count,
                  feature_pairs=feature_pairs, **rays.record)
    if failed:
        result["reason"] = "实测内法线首次出界距离低于下限"
    elif unknown:
        result.update(dependency="surface", reason="缺少可识别的支承曲面",
                      unresolved_faces=unknown[:16])
    elif not ok:
        result.update(unresolved=True, checker_error="wall_ray",
                      reason="无法在规定特征处取得有效壁厚截线")
    return result
