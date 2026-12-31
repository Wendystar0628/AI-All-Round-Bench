"""Visual architecture of the rooftop course. No collision or judge geometry."""
from math import cos, sin
import xml.etree.ElementTree as ET

import numpy as np

from .bmx import STREET_Z as GROUND


def spectator_stops():
    """Camera, infield sign centre and exit direction, in riding order."""
    from . import bmx
    return (
        ("bx_start",         3.6, -5.1, 1),
        ("bx_jump_view",    20.4, -5.1, 1),
        ("bx_stepup_view",  35.95,-5.1, 1),
        ("bx_roof_view",    44.5, -5.1, 1),
        ("bx_bend1",        55.0, bmx.Y1/2, -1),
        ("bx_double_view",  42.75,bmx.Y1+4.6, -1),
        ("bx_drop_view",    25.95,bmx.Y1+4.8, -1),
        ("bx_bend2",        15.0, (bmx.Y1+bmx.Y2)/2, 1),
        ("bx_stairs_view",  21.9, bmx.Y2+4., 1),
        ("bx_finish",       35.0, bmx.Y2+4., 1),
    )


def _facades(track, blocks, frame, glass, sill):
    """Inset industrial glazing under the riding surface, on solid spans only."""
    def panel(a, b, sign, z, h, depth, colour):
        # The wall can turn sideways. Follow its two edges rather than
        # stretching a straight window across a change of direction.
        n = int(np.ceil((b-a)/.48))
        samples = np.linspace(a,b,n+1)
        run = [track._plan(t)[:4] for t in samples]
        v = [track.offset(t) + sign*track.half_width(t) for t in samples]
        for j in range(n):
            face = []
            for i, d in ((j,0.),(j+1,0.),(j+1,depth),(j,depth)):
                x,y,tx,ty = run[i]
                u = v[i]+sign*d
                face.append((x-ty*u,y+tx*u,z))
            if sign < 0:
                face.reverse()
            pts = np.array(face)
            blocks.setdefault(colour,[]).append(np.vstack((pts,pts+[0.,0.,h])))

    for start,end in ((-3.,54.),(78.,116.),(136.,track.BUFFER)):
        spans = [(a,b) for a,b in track.SLOTS if start<a<end]
        for a,b in zip([start]+[r for _,r in spans],[l for l,_ in spans]+[end]):
            if b-a < 2.:
                continue
            edges = np.linspace(a,b,1+round((b-a)/2.55))
            for left,right in zip(edges,edges[1:]):
                lo,hi = left+.19, right-.19
                head = min(track._height(s)[0] for s in np.linspace(lo,hi,11))-.5
                for z in np.arange(GROUND+.82,head-1.25,2.65):
                    for sign in (-1,1):
                        panel(lo,hi,sign,z,1.25,.041,frame)
                        panel(lo+.09,hi-.09,sign,z+.16,.97,.063,glass)
                        mid = (lo+hi)*.5
                        panel(mid-.043,mid+.043,sign,z+.14,1.01,.082,frame)
                        panel(lo,hi,sign,z,.085,.13,sill)


def decorate(root):
    from . import bmx as track
    world = root.find("worldbody")
    asset = root.find("asset")
    ink,steel,ice = ".048 .094 .145", ".22 .33 .39", ".57 .71 .75"
    orange,blue = ".88 .18 .065", ".024 .49 .54"
    white = ".96 .98 .96"
    paving = (".34 .415 .436", ".355 .426 .444")
    seats = (".20 .34 .38", ".24 .39 .42", ".32 .44 .46")
    ground = GROUND
    # Batch rigid boxes by colour. Keep every visual out of all contact masks.
    blocks = {}
    signs = np.array([[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
                      [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]])
    triangles = np.array([0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4,
                          1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7])
    def box(pos,size,col,yaw=0.):
        pts = signs*np.array(size)*.5
        if yaw:
            c,s = cos(yaw),sin(yaw)
            pts = pts@np.array([[c,s,0],[-s,c,0],[0,0,1]])
        blocks.setdefault(col,[]).append(pts+pos)

    # A continuous level plaza under the *whole* course.
    stripe = 122./28
    for i in range(28):
        box((-32.+(i+.5)*stripe,-13.,ground-.05),(stripe,82.,.10),paving[i%2])

    _facades(track,blocks,".10 .16 .21",".205 .30 .335",".41 .45 .46")

    # A quiet, distant skyline beyond both stands. Neutral colours keep
    # the bright road, the vehicle and the ten signs in the foreground.
    concrete, windows = ".42 .51 .55", ".31 .415 .465"
    for side in (-1,1):
        for i,height in enumerate((14.,21.,16.,17.,24.,15.,19.,12.,23.,16.,20.)):
            x = -15.+9.*i
            y = -13.+side*(35.+2.*(i%3))
            roof = ground+height+side*1.5
            box((x,y,(roof+ground)*.5),(8.65,7.,roof-ground),concrete)
            box((x,y,roof+.85),(4.,3.2,1.7),windows)
            for z in np.arange(ground+2.,roof-.9,2.75):
                box((x,y-side*3.52,z),(7.75,.06,1.55),windows)
            for dx in (-1.44,1.44):
                box((x+dx,y-side*3.56,(roof+ground)*.5),(.25,.14,roof-ground),concrete)
        for i,height in enumerate((17.,11.,14.,10.,15.,13.,12.)):
            x = 29.+side*(51.+2.*(i%2))
            y = -40.+9.*i
            box((x,y,ground+.5*height),(8.,8.98,height),concrete)
            box((x,y,ground+height+.7),(4.,4.,1.4),windows)
            for z in np.arange(ground+2.,ground+height-.75,2.9):
                box((x-side*4.01,y,z),(.09,7.45,1.35),windows)

    # The stands sit on a raised concourse. Keep the seat banks and front rail
    # in muted colours so only the course equipment has bright accents.
    for side,y,concourse in ((1,6.70,-1.80),(-1,track.Y3-4.35,-6.40)):
        box((29.,y+side*3.88,(ground+concourse)*.5),(75.,7.92,concourse-ground),steel)
        box((29.,y+side*1.50,concourse+.030),(75.,3.,.06),".32 .4 .41")
        box((29.,y,concourse+.9),(75.,.17,.07),seats[2])
        for i in range(25):
            box((-7+i*3,y,concourse+.44),(2.97,.14,.88),seats[0])
            box((-7+i*3,y-side*.12,(ground+concourse)*.5),
                (.23,.3,concourse-ground),seats[2])
            for level in np.arange(ground+1.4,concourse-.75,2.55):
                box((-5.5+i*3,y-side*.12,level),(2.72,.1,1.32),ink)
                box((-5.5+i*3,y-side*.19,level+.13),(2.61,.07,.85),seats[0])
                box((-5.5+i*3,y-side*.22,level),(.09,.1,1.32),steel)
        for bay in range(5):
            center=-.5+bay*14.65
            for row in range(6):
                z=concourse+.25+row*.41
                cy=y+side*(3.45+row*.73)
                box((center,cy,(concourse+z)*.5),(13.93,.73,z-concourse),steel)
                box((center,cy,z+.026),(13.90,.68,.052),ink)
                for j in range(21):
                    if j==10:
                        continue
                    x=center+(j-10)*.625
                    color=seats[(j//5+row//3+bay)%len(seats)]
                    box((x,cy,z+.128),(.54,.485,.21),color)
                    box((x,cy+side*.2,z+.31),(.54,.095,.27),color)
                box((center,cy,z+.075),(.69,.69,.102),seats[2])
            for k in (-1,1):
                box((center+6.85*k,y+side*7.59,concourse+1.82),(.115,.115,3.63),steel)
            box((center,y+side*7.59,concourse+3.5),(13.94,.15,.28),seats[0])

    # Teal/ivory and vermilion kerbs are paint on the actual banked surface.
    for idx,(a,b,sign,_) in enumerate(track._TURNS):
        count = int(b-a)
        for j in range(count):
            for side in [-1,1]:
                path=[]
                for s in np.linspace(a+j,a+j+1.,12):
                    inner=track.half_width(s)-.32
                    for v in sorted([side*inner,side*(inner+.185)]):
                        path.append(track.surface(s,v)+[0,0,.010])
                accent=orange if side==sign else blue
                track._ribbon(root,f"bx_kerb{idx}_{j}_{side}",path,accent if j%2==0 else white,.005)

    # Start and finish gantries are purely visual, with the beams above the
    # riding envelope. Individual posts are kept clear of the shoulder.
    # Five-column lettering on both faces. Merge each horizontal stroke.
    glyphs = {"A":(14,17,17,31,17,17,17), "S":(15,16,16,14,1,1,30),
              "T":(31,4,4,4,4,4,4), "R":(30,17,17,30,20,18,17),
              "F":(31,16,16,30,16,16,16), "I":(31,4,4,4,4,4,31),
              "N":(17,25,25,21,19,19,17), "H":(17,17,17,31,17,17,17)}
    def print_word(word,x,y,z,side):
        step = .084
        for i,key in enumerate(word):
            for r,mask in enumerate(glyphs[key]):
                row = f"{mask:05b}"
                a = row.find("1")
                while a >= 0:
                    b = (row+"0").index("0",a)
                    u = 6*(i-(len(word)-1)*.5)+(a+b-5)*.5
                    box((x+side*.32,y+side*step*u,z+3.57+step*(3-r)),
                        (.02,step*(b-a),step),white)
                    a = row.find("1",b)
    for x,y,z,hw,word,color in ((-2.13,0.,3.,3.36,"START",orange),
                                 (40.68,track.Y3,track._height(160.)[0],2.25,"FINISH",blue)):
        for k in (-1,1):
            cy=y+hw*k
            box((x,cy,(ground+z+3.64)/2),(.45,.40,z+3.64-ground),ink)
            box((x,cy,z+.34),(.87,.69,.69),steel)
            for j in range(3):
                box((x,cy,z+.93+.56*j),(.465,.42,.25),color)
            box((x,cy,z+3.50),(.64,.52,1.02),color)
        box((x,y,z+3.55),(.60,2*hw,.84),ink)
        box((x,y,z+4.00),(.63,2*hw,.115),color)
        box((x,y,z+3.18),(.633,2*hw,.067),ice)
        for side in (-1,1):
            print_word(word,x,y,z,side)
        for k in range(-7,8):
            for j in (0,1):
                if (k+j)%2:
                    box((x-.125+.25*j,y+.25*k,z+4.069),(.25,.25,.02),white)

    # Low, two-digit infield boards. No distance, scoring plane or pit overlay.
    digits = ((7,5,5,5,7),(2,6,2,2,7),(7,1,7,4,7),(7,1,7,1,7),(5,5,7,1,1),
              (7,4,7,1,7),(7,4,7,5,7),(7,1,1,1,1),(7,5,7,5,7),(7,5,7,1,7))
    for number,(_,x,y,facing) in enumerate(spectator_stops(),1):
        color = orange if number <= 4 else blue
        box((x,y,ground+.026),(3.74,1.95,.055),ink)
        box((x-1.71*facing,y,ground+.07),(.32,1.95,.06),color)
        for k,digit in enumerate(divmod(number,10)):
            for row,bits in enumerate(digits[digit]):
                for col in range(3):
                    if bits & (4>>col):
                        u = x+(4*k+col-3)*.272
                        box((u,y+(2-row)*.272,ground+.074),(.272,.272,.042),white)
        for side in (-1,1):
            box((x+1.48*facing,y+side*.266,ground+.074),(.15,.68,.042),color,side*facing*.57)

    for index,(colour, parts) in enumerate(blocks.items()):
        pts = np.concatenate(parts)
        origin = pts.mean(axis=0)
        # Explicit faces keep the disconnected drawings as render geometry.
        faces = (np.arange(len(parts))[:,None]*8 + triangles).ravel()
        name={paving[0]:"bx_infield",paving[1]:"bx_infield_stripe"}.get(colour,f"bx_decor{index}")
        ET.SubElement(asset,"mesh",name=name,vertex=track._vec((pts-origin).ravel()),
                      face=" ".join(map(str,faces)),smoothnormal="false")
        ET.SubElement(world,"geom",type="mesh",mesh=name,name=name,pos=track._vec(origin),
                      contype="0",conaffinity="0",group="2",rgba=colour+" 1")
