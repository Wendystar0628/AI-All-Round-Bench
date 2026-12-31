"""Low-poly sports body. All millimetre profiles live in the original MJCF link frames.

There are no textures, bones to solve, or extra simulation joints. Pieces of the
same material on the same link share one indexed mesh. For display only.
"""
from collections import defaultdict
from math import cos, sin, pi, copysign
import xml.etree.ElementTree as ET

# RGB in sRGB space. Small left/right markers remain visible from behind.
PALETTE = dict(porcelain="e3ebf1", ice="b3c3d0", navy="183b76", blue="265fa9",
               frame="202f41", graphite="394d62", visor="101f34", steel="7994a8",
               aqua="05dfdf", orange="ff812e", rubber="172534")


def build():
    parts = defaultdict(lambda: ([], []))

    def loft(link, color, rows, *, axis="z", n=10, shape=.78):
        # Rings run from low to high on the chosen axis. Each ring is
        # (position, radius u, radius v, centre u, centre v, optional edge lift).
        points, tris = parts[link, color]
        base = len(points)
        def curve(a):
            return copysign(abs(a)**shape, a)
        for i, row in enumerate(rows):
            h, ru, rv, cu, cv, edge = (*row, *([0.]*(6-len(row))))
            for j in range(n):
                a = 2*pi*(j+.5)/n
                u, v = curve(cos(a)), curve(sin(a))
                x, y, z = cu+ru*u, cv+rv*v, h+edge*abs(v)
                pt = {"z": (x,y,z), "y": (y,z,x), "x": (z,x,y)}[axis]
                points.append(tuple(round(k/1000, 7) for k in pt))
                if i:
                    k = base + n*(i-1)
                    a, b = k+j, k+(j+1)%n
                    tris.extend(((a,b,b+n), (a,b+n,a+n)))
        end = base+n*(len(rows)-1)
        for j in range(1,n-1):
            tris.extend(((base,base+j+1,base+j), (end,end+j,end+j+1)))

    def ring(link, color, y, z, r, width, x=0, n=12):
        loft(link,color,[(y-width/2,r,r,z,x),(y+width/2,r,r,z,x)],
             axis="y",n=n,shape=1)

    def motor(link, z, span, r, sign, marker):
        ring(link,"frame",0,z,r,2*span, n=12)
        ring(link,"steel",sign*(span+1),z,r*.86,4)
        ring(link,marker,sign*(span+3.5),z,r*.66,3)
        ring(link,"graphite",sign*(span+5.5),z,r*.51,3)

    # The three-axis waist and pelvis stay rigidly attached to their original links.
    loft("pelvis","frame",[(-55,65,80,4),(-25,91,132),(39,100,146),(92,89,122)],n=12)
    loft("pelvis","porcelain",[(-46,17,48,61),(-14,28,93,67,0,14),
                              (52,30,142,69,0,22),(87,23,121,63,0,10)],n=12,shape=.66)
    loft("pelvis","graphite",[(62,91,122),(78,96,130),(105,92,108),(139,76,97)],n=12)
    loft("pelvis","navy",[(84,96,112),(96,96,111)],n=12)
    body="torso"
    loft(body,"frame",[(0,72,87),(35,91,111),(126,91,108),(223,89,128),(351,87,134)],n=12)
    for z, width in ((16,99),(74,108),(132,117)):
        loft(body,"ice",[(z,17,width*.65,76,0,9),(z+26,22,width*.86,74,0,15),
                          (z+52,16,width,76,0,13)],n=8)
    # A continuous V-shaped breastplate and the narrow edge below it.
    loft(body,"navy",[(152,64,84,9,0,32),(205,98,132,1,0,42),(281,100,142,0,0,27),
                       (353,89,137,0,0,1)],n=12,shape=.68)
    loft(body,"porcelain",[(180,90,92,9,0,46),(218,102,131,4,0,38),(290,108,145,0,0,22),
                            (351,100,143,0,0,9),(390,81,105,0,0,-11),(399,65,83,0,0,-12)],
         n=12,shape=.61)
    loft(body,"navy",[(270,5,43,104,0,19),(290,7,99,102,0,26),
                      (308,5,103,101,0,22)],n=8,shape=.58)
    loft(body,"aqua",[(288,3,28,109,0,8),(295,3,40,109,0,10)],n=6,shape=.7)
    loft(body,"graphite",[(164,11,58,-87),(242,19,91,-91),(346,16,86,-90),
                            (378,10,46,-84)],n=8,shape=.55)
    for z in (259,279,299):
        loft(body,"steel",[(z,3,43,-109),(z+6,3,43,-109)],n=6,shape=.5)
    loft(body,"graphite",[(369,65,67),(415,56,55),(440,44,44),(501,50,50)],n=12)
    loft(body,"steel",[(413,55,55),(424,53,53)],n=12)
    # Smooth compact helmet, no additional neck actuator.
    loft(body,"porcelain",[(451,42,48,17),(466,64,62,12),(517,91,83,0),(573,109,94,-1),
                            (621,95,85,-5),(658,66,65,-6),(676,31,34,-4),(680,12,18,-4)],
         n=16,shape=.88)
    loft(body,"visor",[(498,36,47,54),(515,48,69,53),(578,64,93,48),
                       (598,58,88,49),(609,48,76,49)],n=16,shape=.81)
    loft(body,"aqua",[(564,17,64,97,0,2),(571,17,65,97,0,2)],n=12,shape=.73)
    for s,p,mark in ((1,"L_","aqua"),(-1,"R_","orange")):
        ring(body,"graphite",89*s,564,36,12,n=12)
        ring(body,mark,96*s,564,23,4,n=12)
        ring(body,"navy",99*s,564,16,3,n=10)

        thigh=p+"thigh"
        loft(thigh,"graphite",[(-404,42,41),(-368,54,53),(-295,52,55),
                               (-110,62,66),(-30,65,68),(3,56,64)],n=10)
        loft(thigh,"porcelain",[(-376,44,45,8,0,11),(-335,56,55,4),(-170,73,69,1),
                                (-114,72,69),(-67,59,59,4,0,-15)],n=10)
        loft(thigh,mark,[(-207,71,69,0,0,7),(-191,73,71,0,0,7)],n=10)
        loft(thigh,"navy",[(-338,13,4,-7,55*s),(-288,21,7,-4,60*s),
                          (-219,17,6,-5,66*s)],n=6)
        motor(thigh,-435,55,56,s,mark)
        loft(thigh,"ice",[(-461,17,32,41),(-431,26,49,42),(-393,18,44,37)],n=8)
        shin=p+"shin"
        loft(shin,"frame",[(-411,31,32),(-346,37,36),(-154,46,45),(-44,45,43),(-20,36,37)])
        loft(shin,"blue",[(-364,35,32,3),(-306,43,39,4),(-151,54,51),(-88,48,49),
                          (-53,35,38,0,0,-14)])
        loft(shin,"porcelain",[(-330,9,13,40),(-270,13,26,39),(-140,15,37,40),
                                (-102,12,34,41),(-80,9,25,39)],n=8)
        loft(shin,mark,[(-332,11,5,5,36*s),(-226,12,5,12,45*s)],n=6)
        loft(shin,"graphite",[(-394,39,40),(-370,42,41),(-345,41,39)],n=10)
        motor(shin,-425,34,36,s,mark)

        foot=p+"foot"
        loft(foot,"rubber",[(-90,123,51,50),(-83,136,56,50),(-63,136,56,50),
                             (-55,126,53,50)],n=12,shape=.43)
        loft(foot,"porcelain",[(-61,128,51,49),(-39,116,49,42),(-25,85,45,19),
                                (-9,61,44,-2)],n=12,shape=.57)
        loft(foot,"navy",[(-61,126,55,50),(-49,116,52,50)],n=10,shape=.48)
        loft(foot,mark,[(-55,42,4,56,s*51),(-42,29,4,72,s*49)],n=6)
        loft(foot,"graphite",[(-35,41,26,64),(-19,32,24,50),(-10,18,23,46)],n=6)

        arm=p+"upperarm"
        loft(arm,"frame",[(-297,35,35),(-243,39,41),(-84,45,45),(-24,53,54),
                           (0,54,54),(40,35,36)])
        loft(arm,"porcelain",[(-263,39,36,3),(-234,47,44),(-130,52,53),
                              (-80,47,48)],n=10)
        loft(arm,"navy",[(-120,49,52),(-107,51,53)],n=10)
        loft(arm,"porcelain",[(-73,44,40,0,12*s),(-53,54,56,0,6*s),
                              (-9,61,62,0,3*s),(32,47,44),(54,26,27)],n=10)
        loft(arm,mark,[(-78,50,51,0,7*s),(-60,55,57,0,7*s)],n=10)
        motor(arm,-315,40,41,s,mark)
        fore=p+"forearm"
        loft(fore,"frame",[(-254,23,23),(-226,31,32),(-45,36,35),(-26,29,33)])
        loft(fore,"blue",[(-217,29,32,4),(-179,37,36,2),(-87,46,43),
                           (-46,42,44),(-29,27,32)],n=10)
        loft(fore,"ice",[(-192,8,17,31),(-87,10,27,36),(-58,6,19,36)],n=8)
        loft(fore,mark,[(-221,33,34,1),(-205,35,35,1)],n=10)
        ring(fore,"steel",0,-265,22,41,n=10)
        hand=p+"hand"
        loft(hand,"rubber",[(-96,13,44),(-84,17,48),(-31,17,46),(-10,13,31)],n=8,shape=.42)
        loft(hand,"porcelain",[(-91,6,38,-12),(-68,10,44,-11),(-20,7,33,-11)],n=8,shape=.6)
        loft(hand,mark,[(-55,3,29,-20),(-48,3,31,-20)],n=6)
        for digit, length, tip in (("thumb",42,35),("index",45,44),("middle",45,44)):
            for num,dim in ((1,length),(2,tip)):
                f=p+digit+"_"+str(num)
                r=10 if digit=="thumb" else 11
                # Thumb's local negative Z points forward in the zero pose.
                loft(f,"steel" if num==1 else "graphite",
                     [(-dim-4,r*.67,r*.7),(-dim+2,r,r),(-2,r,r),(4,.8*r,.8*r)],n=6)
                ring(f,"frame",0,0,r*.92,r*2,n=8)
                if num==2:
                    loft(f,"rubber",[(-dim-r,5,6),(-dim,11,10),(-dim+16,10,10)],n=6)
    return dict(parts)


def display_xml(source):
    """Replace the visible trim on a *view-only copy*. Never rewrite the contest scene."""
    root = ET.parse(source).getroot()
    asset = root.find("asset")
    for name, hex_rgb in PALETTE.items():
        rgb = " ".join(f"{v/255:.5f}" for v in bytes.fromhex(hex_rgb))
        ET.SubElement(asset,"material",name="lite_"+name,rgba=rgb+" 1",specular=".26",
                      shininess=".4", emission=".26" if name in ("orange","aqua") else "0")
    links = {b.get("name"): b for b in root.find("./worldbody/body[@name='pelvis']").iter("body")}
    for body in links.values():
        for geom in body.findall("geom"):
            if not geom.get("material","").startswith("rb_"):
                continue
            if geom.get("name"):
                geom.attrib.pop("material", None)
                geom.set("rgba","0 0 0 0")
            else:
                body.remove(geom)
    for (link, color), (verts, faces) in build().items():
        name = "lite_" + link + "_" + color
        ET.SubElement(asset, "mesh", name=name,
                      vertex=" ".join(f"{x:.7f}" for v in verts for x in v),
                      face=" ".join(str(k) for face in faces for k in face))
        ET.SubElement(links[link], "geom", type="mesh", mesh=name,
                      material="lite_"+color, group="2", mass="0", contype="0", conaffinity="0")
    return ET.tostring(root, encoding="unicode")
