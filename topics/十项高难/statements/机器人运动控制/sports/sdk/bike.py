"""Passive single-speed bicycle and the rider's mechanical interfaces.

Only the public joint controller drives the rider. The bike has no motors.
Coordinates are metres in the uncompressed frame, +Y to rider's left.
"""
from __future__ import annotations

import math
import xml.etree.ElementTree as ET

import mujoco as mj
import numpy as np

from . import robot

SIDES = ("L", "R")
GEAR = 44 / 16
FRAME = (-1.355, 0., 3.)
START = (-1.005, 0., 4.04)
START_QUAT = (1., 0., 0., 0.)
F = (1.1, 0., .255)
R = (0., 0., .255)
P = (.4, 0., .305)
STEER = (-math.cos(math.radians(72)), 0., math.sin(math.radians(72)))
JOINTS = ("bike_steer", "bike_front", "bike_rear", "bike_crank",
          "bike_L_pedal", "bike_R_pedal")


def start_pose():
    """Inverse kinematics of the published 38 degree foot, -26 degree palm pose."""
    q = np.zeros(43)
    q[:6] = [-.08981393, .1143017, -1.06498665, 1.52558384, .20776991, -.14524545]
    q[6:12] = [.05642389, -.07205601, -.55311510, 1.58254663, -.36417215, .09148886]
    q[14] = np.deg2rad(35.)
    q[15:22] = [-1.06387315,.51445848,-.90484682,.84896032,1.09175907,.48143106,.21451770]
    q[22:29] = q[15:22] * [1,-1,-1,1,-1,1,-1]
    q[29:] = np.tile(np.deg2rad([0, -30, -50, 18, 85, 18, 85]), 2)
    return q


def start_command():
    q = start_pose()
    q[29:] = np.tile(np.deg2rad([0, -36, -56, 26, 89, 26, 89]), 2)
    # Static feedforward in Nm, qfrc_bias minus the joint projections of
    # roughly 59 N per hand and 235 N per pedal. No wheel or free-base input.
    return q, np.array([
        0, -13.0360191, 22.9016836, -34.6091511, 4.26003184, 0,
        0, 7.38837439, -35.8092279, -69.5716059, 4.21527649, 0,
        0, 0, 11.9601606,
        16.4933703, -1.92340371, -7.30071930, -8.32466341, .737336608, 3.81831275, 0,
        16.4933703, 1.92340371, 7.30071930, -8.32466341, -.737336608, 3.81831275, 0,
        *([0., .02922, .00353, .03836, .009225, .03836, .009225]*2)])


def _vec(x):
    return " ".join(f"{v:.13g}" for v in x)


def add_bike(root, course):
    """Create exactly seven rigid bodies, 9.40 kg. Collision IDs are public."""
    world, asset = root.find("worldbody"), root.find("asset")
    colors = dict(frame=".94 .22 .045", steel=".54 .64 .73", rubber=".042 .053 .066",
                  grip=".035 .14 .19", saddle=".065 .084 .118", hub=".94 .65 .15",
                  rim=".19 .27 .34", guard=".1 .18 .25")
    for key, color in colors.items():
        ET.SubElement(asset, "material", name="bike_"+key,
                      rgba=color+(" .06" if key=="guard" else " 1"),
                      specular=".16" if key in ("rubber", "grip") else ".4")
    registry = course.setdefault("geoms", {})
    course["bike"] = dict(mass=9.4, wheelbase=1.1, tyre_major=.230, tyre_minor=.025,
                          gear=GEAR, crank_length=.165, grip_radius=.016,
                          steering_limit=math.radians(35.), brake_Nm=38.,
                          joints=list(JOINTS), frame_pos=list(FRAME))

    def body(parent, key, xyz, mass, com, inertia):
        b = ET.SubElement(parent, "body", name="bike_"+key, pos=_vec(xyz))
        ET.SubElement(b, "inertial", mass=str(mass), pos=_vec(com),
                      diaginertia=_vec(inertia))
        return b

    def hinge(b, name, damping, axis=(0,1,0), **kw):
        ET.SubElement(b,"joint",name="bike_"+name,type="hinge",axis=_vec(axis),
                      damping=str(damping), **kw)

    def geom(b,key,shape,mat,size,pos=None,ends=None,bit=8,aff=1023,mu=.55,**kw):
        if pos is not None:
            kw["pos"] = _vec(pos)
        if ends is not None:
            kw["fromto"] = _vec(ends)
        if key is not None:
            name = "bike_"+key
            kw.update(name=name, contype=str(bit), conaffinity=str(aff),
                      friction=f"{mu} .002 0", priority="1", condim="4")
            registry[name] = dict(id=name, kind="bike", material=mat,
                                  body=b.get("name"), mask=bit, friction=mu)
        else:
            kw.update(contype="0", conaffinity="0", group="2")
        ET.SubElement(b, "geom", type=shape, material="bike_"+mat, size=_vec(size), **kw)

    def rod(b,key,a,z,r,mat="frame"):
        geom(b, key, "capsule", mat, [r], ends=(*a,*z))

    def headset(z):
        return (1.155+z*STEER[0]/STEER[2],0.,z)

    frame = body(world,"frame",FRAME,4.30,(.460,0,.466),(.078,.395,.344))
    ET.SubElement(frame,"freejoint",name="bike_root")
    seat = (.302,0,.610)
    outline = (P,headset(.570),headset(.720),seat,P)
    for i,(a,b) in enumerate(zip(outline,outline[1:])):
        rod(frame,f"tube_{i}",a,b,.019)
    for label, pin in (("bb",P),("top",seat),("rear",R)):
        rod(frame,label+"_boss",(pin[0],-.040,pin[2]),(pin[0],.040,pin[2]),
            .016 if label!="rear" else .008,"steel")
    # Rounded saddle. Support vertices sample the 8 mm fillet.
    pts = []
    for x in (-1,1):
        for y in (-1,1):
            for z in (-1,1):
                for a in np.linspace(0,math.pi/2,6):
                    for b in np.linspace(0,math.pi/2,6):
                        pts.extend((x*(.082+.008*math.sin(a)*math.cos(b)),
                                    y*(.026+.008*math.sin(a)*math.sin(b)),
                                    z*(.009+.008*math.cos(a))))
    ET.SubElement(asset,"mesh",name="bike_seat_pad",vertex=_vec(pts))
    geom(frame,"saddle","mesh","saddle",[1],(.296,0,.635),mesh="bike_seat_pad")
    fork = body(frame,"fork",(0,0,0),1.55,(.988,0,.690),(.111,.087,.046))
    hinge(fork,"steer",.35,STEER,pos="1.155 0 0",limited="true",
          range=_vec(np.deg2rad([-35.,35.])))
    rod(fork,"stem_1",headset(.720),headset(.787),.014,"steel")
    rod(fork,"stem_2",headset(.787),(.960,0,.820),.014,"steel")
    for label, parent, center, mass, inertia in (
            ("front",fork,F,1.15,(.030,.059,.030)), ("rear",frame,R,1.35,(.034,.067,.034))):
        wheel = body(parent,label,center,mass,(0,0,0),inertia)
        hinge(wheel,label,.002)
        geom(wheel,label+"_guard","cylinder","guard",[.210,.012],(0,0,0),
             quat=".7071067812 .7071067812 0 0",bit=32)
        geom(wheel,None,"cylinder","hub",[.025,.021],(0,0,0),
             quat=".7071067812 .7071067812 0 0")
        # This ring handles rider, bike and start-gate impacts only. Road
        # contact uses a single analytic torus patch, independent of spoke phase.
        def ring(j,r):
            t = math.tau*j/96
            return (r*math.cos(t),0.,r*math.sin(t))
        for j in range(96):
            geom(wheel,f"{label}_tyre_{j:02}","capsule","rubber",[.025],
                 ends=(*ring(j,.230),*ring(j+1,.230)),bit=16)
            if j%3 == 0:
                rod(wheel,None,ring(j,.205),ring(j+3,.205),.008,"rim")
            if j%6 == 0:
                rod(wheel,None,(0,0,0),ring(j,.205),.0025,"steel")
    crank = body(frame,"crank",P,.65,(0,0,0),(.0034,.0067,.0089))
    hinge(crank,"crank",.025)
    geom(crank,None,"cylinder","hub",[.088,.002],(0,-.053,0),
         quat=".7071067812 .7071067812 0 0")
    for i,side in enumerate(SIDES):
        s = 1 if i==0 else -1
        rod(frame,side+"_stay_low",(0,s*.04,.255),(.4,s*.04,.305),.009)
        rod(frame,side+"_stay_high",(0,s*.04,.255),(.302,s*.04,.61),.009)
        rod(fork,side+"_blade",(1.1,s*.049,.255),(1.,s*.049,.548),.013,"steel")
        rod(fork,side+"_crown",(1.,s*.049,.548),headset(.570),.013,"steel")
        bars = ((.96,0,.82),(.96,.11*s,.82),(.96,.2*s,.98),(.96,.24*s,.98))
        for j,(a,b) in enumerate(zip(bars,bars[1:])):
            rod(fork,f"{side}_bar_{j}",a,b,.014,"steel")
        geom(fork,side+"_grip","cylinder","grip",[.016,.070],(.960,.310*s,.980),
             quat=".7071067812 .7071067812 0 0",bit=256<<i,mu=1.)
        axle = (s*.165,s*.145,0.)
        rod(crank,side+"_arm",(0,s*.065,0.),(s*.165,s*.065,0.),.009,"steel")
        rod(crank,side+"_axle",(s*.165,s*.065,0.),axle,.006,"steel")
        pedal = body(crank,side+"_pedal",axle,.2,(0,0,0),(.000156,.000169,.000295))
        hinge(pedal,side+"_pedal",.003)
        geom(pedal,side+"_pedal","box","saddle",[.048,.046,.015],(0,0,0),
             bit=64<<i,aff=1023-2,mu=.85)
        ET.SubElement(pedal,"site",name="bike_"+side+"_clip",
                      pos="0 0 .015",size=".003",rgba="0 0 0 0")
        # Distinguish the ordinary contact pair underneath each cleat.
        # Opposite shoes and all other moving parts retain collision response.
        for part in ("sole","toe","heel","instep"):
            shoe = world.find(f".//geom[@name='rb_{side}_{part}']")
            shoe.set("conaffinity",str(7|(128>>i)))
    return frame

def _drive(W, free, tyre, brake, initial=None):
    """Implicit coupling of tread contacts, clutch and brake.

    End velocities are free + W @ load. Rows 0:3 and 3:6 are wheel normal,
    forward and lateral. Last three rows are rear-minus-geared-crank, front and
    rear spin. W already includes dt and elimination of the cleat constraints.
    Projection on a disc enforces the shared friction circle even on a bank.
    """
    clutch, rear, count = 6, 8, 9
    f = np.zeros(count) if initial is None else np.array(initial,dtype=float)
    scale = 1. / np.maximum(W.diagonal(), 1e-10)
    eye = np.eye(count)
    best, error = f, np.inf
    for _ in range(16):
        v = free + W @ f
        A, residual = eye.copy(), f.copy()
        for i, (depth, mu, crr) in enumerate(tyre):
            n, w = 3*i, clutch+1+i
            if depth <= 0:
                continue
            normal = 180000*depth - 450*v[n]
            if normal <= 0:
                continue
            residual[n] -= normal
            A[n] += 450*W[n]
            t = slice(n+1, n+3)
            step = min(scale[n+1], scale[n+2])
            trial = f[t] - step*v[t]
            radius = mu*max(0., f[n])
            mag = math.hypot(*trial)
            if mag <= radius:
                residual[t] = step*v[t]
                A[t] = step*W[t]
            elif mag > 0 and f[n] > 0:
                unit = trial / mag
                residual[t] -= radius*unit
                A[t] -= (radius/mag)*(eye[:2,:2]-np.outer(unit,unit)) @ (eye[t]-step*W[t])
                A[t,n] -= mu*unit
            rate = math.tanh(2*v[w])
            roll = .255*crr
            residual[w] += roll*f[n]*rate
            A[w] += (2*roll*f[n]*(1-rate*rate))*W[w]
            A[w,n] += roll*rate
        if f[clutch] - scale[clutch]*v[clutch] > 0:
            residual[clutch], A[clutch] = scale[clutch]*v[clutch], scale[clutch]*W[clutch]
        if brake > 0:
            bound = 38*brake
            trial = f[rear] - scale[rear]*v[rear]
            if abs(trial) < bound:
                residual[rear] = scale[rear]*v[rear]
                A[rear] = scale[rear]*W[rear]
            else:
                residual[rear] -= math.copysign(bound,trial)
        norm = max(abs(residual))
        if norm < error:
            best, error = f, norm
        if norm < 1e-8:
            break
        delta = np.linalg.solve(A, residual)
        f = f - delta * (.5 if norm > error*1.05 else 1.)
    return best


def _axis_angle(matrix):
    quat, vec = np.empty(4), np.empty(3)
    mj.mju_mat2Quat(quat, matrix.reshape(9))
    mj.mju_quat2Vel(vec, quat, 1.)
    return vec


class Bike:
    """One bicycle per world. All motion is produced by forces in the same step."""

    def __init__(self, model, course):
        m = self.m = model
        self.dt = float(m.opt.timestep)
        self.frame = m.body("bike_frame").id
        self.pelvis = m.body("pelvis").id
        # Body ancestry covers every physical part, independent of riding style.
        self.contact_roots = m.body_rootid[m.geom_bodyid]
        self.rider_contact = False
        self.wheels = [m.body("bike_"+s).id for s in ("front","rear")]
        self.feet = [m.body(s+"_foot").id for s in SIDES]
        self.pedals = [m.body("bike_"+s+"_pedal").id for s in SIDES]
        self.shoes = [[m.geom("rb_"+s+"_"+p).id for p in
                       ("sole","toe","heel","instep")] for s in SIDES]
        self.sites = [m.site(s+"_cleat").id for s in SIDES]
        self.pads = [m.geom("bike_"+s+"_pedal").id for s in SIDES]
        self.bars = [m.geom("bike_"+s+"_grip").id for s in SIDES]
        self.hand = {m.geom(name).id: (SIDES.index(info["side"]),info["part"])
                     for name,info in robot.robot_geom_metadata().items() if info["kind"]=="hand"}
        self.road = {m.geom(name).id for name,info in course["geoms"].items()
                     if info["kind"] in ("gate","road")}
        self.tyres = set(np.flatnonzero(m.geom_contype == 16))
        self.qadr = np.array([m.joint(n).qposadr[0] for n in JOINTS])
        self.vadr = np.array([m.joint(n).dofadr[0] for n in JOINTS])
        self.bq = m.joint("bike_root").qposadr[0]
        self.bv = m.joint("bike_root").dofadr[0]
        self.J = np.zeros((23,m.nv))
        self.mass = np.empty((m.nv,m.nv))
        self.damping = np.diag(self.dt*m.dof_damping)
        # Include the relative-rate damping of each fixed transmission.
        for i, damping in zip(robot.SEA, robot.SEA_D):
            name = robot.JOINT_NAMES[i]
            a, b = (int(m.joint(j).dofadr[0]) for j in (name,"rotor_"+name))
            self.damping[np.ix_([a,b],[a,b])] += self.dt*damping*np.array([[1.,-1.],[-1.,1.]])
        self._tmp = np.empty((6,m.nv))

    def _ordinary(self, i, enabled):
        # Each pedal has a distinct mask. Leave the opposite pedal enabled.
        mask = 7 | (128>>i) | ((64<<i) if enabled else 0)
        self.m.geom_conaffinity[self.shoes[i]] = mask
        self.m.body_conaffinity[self.feet[i]] = mask

    def reset(self,d):
        d.qpos[self.bq:self.bq+7] = [*FRAME,1.,0.,0.,0.]
        d.qpos[self.qadr] = [0,0,0,0,*np.deg2rad([38.,38.])]
        self._signature = None
        self.surface_ids = [[],[]]
        self.hint = [-.255,-1.355]
        self.prev = [None,None]
        self.latched = [True,True]
        self.clearing = [False,False]
        self.base_offset = np.zeros((2,3))
        self.base_rot = np.tile(np.eye(3),(2,1,1))
        self.hold = np.zeros(2,dtype=int)
        self.uplift = np.zeros(2,dtype=int)
        self.sidepull = np.zeros(2,dtype=int)
        self.reclip = np.zeros(2,dtype=int)
        self.cooldown = np.zeros(2,dtype=int)
        self.last_drive = np.zeros(9)
        self._guess = np.zeros(self.m.nv)
        self.lock_load = np.zeros((2,6))
        self.pedal_wrenches = []
        self._patch_forces = []
        self.normal = np.zeros(2)
        self.brake, self.stand = 0., True
        self.grip_ready = [False,False]
        self.tyre_s = [None,None]
        for i in range(2):
            self._ordinary(i,False)

    def _link(self,d,i):
        R = d.xmat[self.pedals[i]].reshape(3,3)
        foot = d.xmat[self.feet[i]].reshape(3,3)
        shoe = d.xpos[self.feet[i]] + foot @ np.array([.105,0.,-.090])
        point = d.xpos[self.pedals[i]] + .015*R[:,2]
        pos = R.T @ (shoe-point)
        orient = R.T @ foot
        return shoe, R, pos, orient

    def _release_patch(self,d,i):
        # A rotating pedal can swap the deepest edge every millisecond. Clip
        # its upper face to the actual sole footprint. Each vertex has its
        # own one-sided velocity bound; separated corners may close the gap.
        self._patch_forces = []
        shoe,plate = self.feet[i],self.pedals[i]
        frame = d.xmat[shoe].reshape(3,3)
        center = d.xpos[shoe]
        T = frame.T @ d.xmat[plate].reshape(3,3)
        origin = frame.T @ (d.xpos[plate]-center)
        plate_half = self.m.geom_size[self.pads[i]]
        x, y, z = plate_half
        corners = np.array([[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]]) @ T.T + origin
        polygon = list(corners) if T[2,2] > .7 else []
        for k,sign,edge in ((0,-1,.067),(0,1,.167),(1,-1,.055),(1,1,.055)):
            if not polygon:
                break
            clipped = []
            a = polygon[-1]
            for b in polygon:
                da,db = sign*a[k]-edge, sign*b[k]-edge
                if (da>0.) != (db>0.):
                    clipped.append(a+(b-a)*(da/(da-db)))
                if db<=0.:
                    clipped.append(b)
                a = b
            polygon = clipped
        rows = []
        for p in sorted(polygon,key=lambda x:-x[2])[:6]:
            gap = -.090-p[2]
            if gap > .012:
                continue
            point = center+frame@p
            mj.mj_jac(self.m,d,self._tmp[:3],None,point,shoe)
            mj.mj_jac(self.m,d,self._tmp[3:],None,point,plate)
            row = frame[:,2] @ (self._tmp[:3]-self._tmp[3:])
            rows.append((row, -max(0.,gap)/self.dt))
            self._patch_forces.append((point, frame[:,2].copy()))
        if rows and rows[0][1] == 0.:
            return rows
        # At a sole side or round shoe lip the box projection can be empty.
        pair = np.empty(6)
        low, point, normal = 0., None, None
        for g in self.shoes[i]:
            depth = mj.mj_geomDistance(self.m,d,g,self.pads[i],.05,pair)
            if depth < low:
                low = depth
                point = .5*(pair[:3]+pair[3:])
                normal = (pair[:3]-pair[3:])/depth
        if point is None:
            return []
        mj.mj_jac(self.m,d,self._tmp[:3],None,point,self.feet[i])
        mj.mj_jac(self.m,d,self._tmp[3:],None,point,self.pedals[i])
        self._patch_forces = [(point, normal)]
        return [(normal @ (self._tmp[:3]-self._tmp[3:]),0.)]

    def _jacobians(self,d):
        from .decks import patches
        dt, m, J = self.dt, self.m, self.J
        J.fill(0.)
        self._unilateral = []
        self._foot_points = []
        compliance = np.ones(14)
        targets = np.zeros(14)
        for i in range(2):
            j = 6*i
            if not self.latched[i]:
                if self.clearing[i]:
                    # mj_forward above refreshed geom poses. The post-step
                    # body kinematics alone would leave geomDistance stale.
                    if all(mj.mj_geomDistance(m,d,g,self.pads[i],.05,None)>=0.
                           for g in self.shoes[i]):
                        self.clearing[i] = False
                        self._ordinary(i,True)
                    else:
                        for k,(row,lower) in enumerate(self._release_patch(d,i)):
                            J[j+k] = row
                            compliance[j+k] = 1.e-8
                            targets[j+k] = lower
                            self._unilateral.append(j+k)
                            self._foot_points.append((i,j+k,*self._patch_forces[k]))
                continue
            shoe, R, pos, orient = self._link(d,i)
            self._foot_points.append((i,j,shoe,R))
            # Evaluate both point velocities at the shoe point. J.T applies
            # equal/opposite forces there and preserves angular momentum.
            mj.mj_jac(m,d,J[j:j+3],J[j+3:j+6],shoe,self.feet[i])
            mj.mj_jac(m,d,self._tmp[:3],self._tmp[3:],shoe,self.pedals[i])
            J[j:j+6] -= self._tmp
            J[j:j+3] = R.T @ J[j:j+3]
            J[j+3:j+6] = R.T @ J[j+3:j+6]
            angle = _axis_angle(orient @ self.base_rot[i].T)
            compliance[j:j+3] = 1./(350+180000*dt)
            compliance[j+3:j+6] = 1./(.8+80*dt)
            targets[j:j+3] = -180000*compliance[j]*(pos-self.base_offset[i])
            targets[j+3:j+6] = -80*compliance[j+3]*angle

        if self.stand:
            J[12,self.bv+1] = 1.
            J[13,self.bv+3:self.bv+6] = d.xmat[self.frame].reshape(3,3)[0]
            compliance[12:14] = 0.
        self.solved_axles = d.xpos[self.wheels].tolist()
        self._patches = []
        surfaces = []
        for i,body in enumerate(self.wheels):
            axle = d.xmat[body].reshape(3,3)[:,1]
            station, active = patches(d.xpos[body],axle,self.hint[i],self.prev[i])
            self.hint[i] = float(station)
            if not active:
                self.tyre_s[i] = self.prev[i] = None
                surfaces.append((0.,0.,0.))
                continue
            name, patch = active[0]
            self._patches.append((i,name,patch))
            s, _, point, n, depth, mu, crr = patch
            self.tyre_s[i], self.prev[i] = float(s), point
            surfaces.append((float(depth),float(mu),float(crr)))
            j = 14+3*i
            forward = np.cross(axle,n)
            length = np.linalg.norm(forward)
            if length < 1e-9:
                forward = np.cross(np.eye(3)[np.argmin(abs(n))],n)
                length = np.linalg.norm(forward)
            forward /= length
            directions = np.array([n,forward,np.cross(n,forward)])
            mj.mj_jac(m,d,self._tmp[:3],None,point,body)
            J[j:j+3] = directions @ self._tmp[:3]
        signature = tuple(i for i,_,_ in self._patches)
        if signature != self._signature:
            self.last_drive.fill(0.)
            self._signature = signature
        J[-3,self.vadr[2:4]] = [1.,-GEAR]
        J[-2,self.vadr[1]] = 1.
        J[-1,self.vadr[2]] = 1.
        return compliance,targets,surfaces

    def before_step(self,d,t_ms,brake):
        self.stand = t_ms < 0
        self.brake = min(1.,max(0.,float(brake))) if self.grip_ready[1] and not self.stand else 0.
        # Use the same force solve as the integrator for the unloaded prediction.
        m = self.m
        d.qfrc_applied[:] = self._guess
        mj.mj_forward(m,d)
        compliance, target, tyre = self._jacobians(d)
        J = self.J
        # The last reaction is only a Newton initial guess. Subtract that
        # guess from the free acceleration, retaining current grip contacts.
        # The final velocity includes implicitfast's joint damping derivative.
        mj.mj_fullM(m,self.mass,d.qM)
        effective = self.mass
        if d.nefc:
            A = d.efc_J.reshape(d.nefc,m.nv)
            mj.mj_constraintUpdate(m,d,A@d.qacc-d.efc_aref,None,1)
            hessian_A = A * ((d.efc_state==1)*d.efc_D)[:,None]
            for contact in d.contact:
                a, n = contact.efc_address, contact.dim
                if a >= 0 and d.efc_state[a] == 4:
                    hessian_A[a:a+n] = contact.H[:n*n].reshape(n,n)@A[a:a+n]
            effective = self.mass + A.T@hessian_A
        resp = np.linalg.solve(effective, np.column_stack((J.T,self._guess)))
        resp[:,-1] = d.qacc-resp[:,-1]
        resp = np.linalg.solve(self.mass+self.damping,self.mass@resp)
        W = self.dt * (J @ resp[:,:-1])
        W[np.arange(14),np.arange(14)] += compliance
        velocity = J @ (d.qvel+self.dt*resp[:,-1])
        if self._unilateral:
            loads,drive = self._release_solve(W,target,velocity,tyre)
        else:
            loads,drive = self._solve(W,target,velocity,tyre)
        # Store the solver-side shoe wrench before _clips can change the latch.
        self.pedal_wrenches = []
        for side, row, point, direction in self._foot_points:
            if self.latched[side]:
                self.pedal_wrenches.append((side, point, direction @ loads[row:row+3],
                                            direction @ loads[row+3:row+6]))
            else:
                self.pedal_wrenches.append((side, point, direction*loads[row], None))
        self.lock_load[:] = -loads[:12].reshape(2,6)
        self.lock_load[np.logical_not(self.latched)] = 0.
        self.last_drive = drive
        self.normal.fill(0.)
        self.surface_ids = [[],[]]
        self.contacts = []
        for wheel,name,patch in self._patches:
            fn = max(0.,float(drive[3*wheel]))
            self.normal[wheel] = fn
            if fn > 0.:
                self.surface_ids[wheel].append(name)
                self.contacts.append((wheel,name,float(patch[0]),float(patch[1]),fn))
        self._guess[:] = J[:14].T @ loads + J[14:].T @ drive
        d.qfrc_applied[:] = self._guess

    def _release_solve(self,W,target,velocity,tyre):
        # Active set for a patch: no tensile reaction, no further compression.
        inactive = set()
        for _ in range(4*len(self._unilateral)+4):
            A = W.copy()
            rhs = target.copy()
            for k in inactive:
                A[:,k] = A[k,:] = 0.
                A[k,k] = 1.
                rhs[k] = velocity[k]
            loads,drive = self._solve(A,rhs,velocity,tyre)
            pull = min(self._unilateral,key=lambda k: loads[k])
            if loads[pull] < -1.e-8:
                inactive.add(pull)
                continue
            if not inactive:
                break
            residual = velocity[:14] + W[:14,:14] @ loads + W[:14,14:] @ drive - target
            closing = min(inactive,key=lambda k: residual[k])
            if residual[closing] >= -1.e-8:
                break
            inactive.remove(closing)
        loads[self._unilateral] = np.maximum(0.,loads[self._unilateral])
        return loads,drive

    def _solve(self,W,target,velocity,tyre):
        # Eliminate the implicit bilateral springs and preparation stand.
        rhs = np.column_stack((target-velocity[:14],W[:14,14:]))
        elim = np.linalg.solve(W[:14,:14],rhs)
        coupling = W[14:,:14]
        free = velocity[14:] + coupling @ elim[:,0]
        reduced = W[14:,14:] - coupling @ elim[:,1:]
        if self.stand:
            # The lateral support and the rear static patch are nearly
            # redundant. Select the small-reaction solution at zero slip
            # instead of balancing two opposing friction-limit reactions.
            reduced[5,5] += 1.e-7
        drive = _drive(reduced,free,tyre,self.brake,self.last_drive)
        return elim[:,0]-elim[:,1:] @ drive, drive

    def capture(self,d):
        m = self.m
        normal = np.zeros(2)
        radial = np.zeros((2,3,3))
        self.other_normal = 0.
        self.press = np.zeros(2)
        self.rider_contact = False
        force = np.empty(6)
        for j, contact in enumerate(d.contact):
            if contact.efc_address < 0:
                continue
            g1,g2 = contact.geom
            mj.mj_contactForce(m,d,j,force)
            if force[0] <= 0:
                continue
            if not self.rider_contact:
                a,b = self.contact_roots[g1],self.contact_roots[g2]
                if ((a == self.pelvis and b == self.frame) or
                        (a == self.frame and b == self.pelvis)):
                    self.rider_contact = True
            for g,h,sign in ((g1,g2,1.),(g2,g1,-1.)):
                if g in self.road and h not in self.tyres:
                    self.other_normal += force[0]
                elif g in self.bars and h in self.hand:
                    i = self.bars.index(g)
                    side,part = self.hand[h]
                    if i != side:
                        continue
                    axis = d.geom_xmat[g].reshape(3,3)[:,2]
                    vector = contact.pos-d.geom_xpos[g]
                    along = float(vector @ axis)
                    if abs(along) >= .070 or abs(contact.frame[:3] @ axis) > .5:
                        continue
                    vector -= along*axis
                    radius = np.linalg.norm(vector)
                    if radius <= 1.e-10:
                        continue
                    normal[i] += force[0]
                    if part != "palm":
                        k = ("thumb","index","middle").index(part.split("_")[0])
                        radial[i,k] += vector*(force[0]/radius)
                elif g in self.pads:
                    i = self.pads.index(g)
                    if h in self.shoes[i] and sign*(contact.frame[:3] @ d.xmat[self.pedals[i]].reshape(3,3)[:,2])>.9:
                        self.press[i] += force[0]
        self.bar_normal = normal
        for i,(thumb,index,middle) in enumerate(radial):
            opposed = min(thumb @ index,thumb @ middle) < 0.
            self.hold[i] = self.hold[i]+1 if opposed and normal[i]>=30 else 0
            self.grip_ready[i] = bool(self.hold[i]*self.dt>=.020-1e-12)

    def _clips(self,d):
        for i in range(2):
            shoe,R,pos,angle = self._link(d,i)
            if self.latched[i]:
                f = self.lock_load[i]
                self.uplift[i] = self.uplift[i]+1 if f[2]>=600 else 0
                self.sidepull[i] = self.sidepull[i]+1 if abs(f[1])>=350 else 0
                delta = np.abs(pos-self.base_offset[i])
                if (max(self.uplift[i],self.sidepull[i])*self.dt>=.015-1e-12 or
                    (delta >= [.008,.006,.008]).any() or
                    np.linalg.norm(_axis_angle(angle @ self.base_rot[i].T))>=math.pi/12):
                    self.latched[i] = False
                    self.clearing[i] = True
                    self.cooldown[i] = round(.1/self.dt)
                    self.reclip[i] = 0
            else:
                self.cooldown[i] = max(0,self.cooldown[i]-1)
                if self.cooldown[i] or self.clearing[i]:
                    self.reclip[i] = 0
                    continue
                d1,d2 = np.empty((3,self.m.nv)),np.empty((3,self.m.nv))
                mj.mj_jac(self.m,d,d1,None,shoe,self.feet[i])
                mj.mj_jac(self.m,d,d2,None,shoe,self.pedals[i])
                ready = (self.press[i]>=30 and np.linalg.norm(pos)<=.002 and
                         min(angle[0,0],angle[2,2])>=math.cos(math.pi/90)
                         and np.linalg.norm((d1-d2) @ d.qvel)<=.15)
                self.reclip[i] = self.reclip[i]+1 if ready else 0
                if self.reclip[i]*self.dt>=.020-1e-12:
                    self.latched[i] = True
                    self.base_offset[i] = pos.copy()
                    self.base_rot[i] = angle.copy()
                    self.sidepull[i] = self.uplift[i] = 0
                    self._ordinary(i,False)

    def _raw(self,d):
        rot = d.xmat[self.frame].reshape(3,3)
        q,dq = d.qpos[self.qadr],d.qvel[self.vadr]
        return dict(frame_pos=d.xpos[self.frame].tolist(),
                    frame_quat=d.qpos[self.bq+3:self.bq+7].tolist(),
                    frame_vel=d.qvel[self.bv:self.bv+3].tolist(),
                    frame_omega=(rot@d.qvel[self.bv+3:self.bv+6]).tolist(),
                    steer=float(q[0]),steer_rate=float(dq[0]),
                    wheel_rate=dq[1:3].tolist(),crank=float(q[3]),crank_rate=float(dq[3]),
                    pedal=q[4:6].tolist(),pedal_rate=dq[4:6].tolist(),latched=list(self.latched),
                    grip_ready=list(self.grip_ready),grounded=(self.normal>0).tolist(),
                    brake=self.brake)

    def after_step(self,d,t_ms,frame):
        self._clips(d)
        centers = d.xpos[self.wheels]
        axes = d.xmat[self.wheels].reshape(2,3,3)[:,:,1]
        R = d.xmat[self.frame].reshape(3,3)
        origin = d.xpos[self.frame]
        rider_b = R.T @ (d.xpos[self.pelvis]-origin)
        com = (60*d.subtree_com[self.pelvis]+9.4*d.subtree_com[self.frame])/69.4
        gap = -centers[0,0]-.230*math.sqrt(max(0.,1.-axes[0,0]**2))-.025
        raw = self._raw(d)
        raw.update(self.equipment(d))
        frame.update(patches=self.contacts,
                     solved_axles=self.solved_axles,rider_contact=self.rider_contact)
        raw.update(stand=self.stand,front_gate_gap_m=float(gap),
                   lock_load=self.lock_load.tolist(),grip_normal=self.bar_normal.tolist(),
                   drive=self.last_drive.tolist())
        frame.update(com=com.tolist(),pelvis_b=rider_b.tolist(),axles=centers.tolist(),
                     axes=axes.tolist(),latched=list(self.latched),
                     tyre_normal=self.normal.tolist(),tyre_s=list(self.tyre_s),
                     other_normal=float(self.other_normal),bike=raw)

    def equipment(self,d):
        return dict(surface=[list(names) for names in self.surface_ids], tyre_normal=self.normal.tolist(),
                    axle_s=list(self.hint))

    def observation(self,d):
        data = self._raw(d)
        for key,v in data.items():
            if key in ("latched","grounded","grip_ready"):
                continue
            digits = 5 if key=="frame_quat" else 4 if key in ("steer","crank","pedal") else 3
            data[key] = np.round(v,digits).tolist()
        for key,value in self.equipment(d).items():
            if key == "surface":
                data[key] = value
            else:
                data[key] = np.round(value,5).tolist()
        return data
