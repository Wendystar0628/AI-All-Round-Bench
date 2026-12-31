"""Fixed folded walls, permitted contact sets and ordered gates. SI units."""
from math import radians, tan

from .progress import CLIMB_REFERENCE_MS

BANDS = (
    ((-1.45, 0), (1.14, 0), (2.33, 0.4), (3.7, 0.08), (5.37, 0.56), (6.32, 0.28), (7.38, 0.28)),
    ((8.85, 0.052), (10.59, 0.272), (12.24, 0.502), (13.33, 0.062), (15.41, 0.422), (16.95, 0.062), (18.02, 0.062)),
    ((19.52, 1.304), (21.46, 0.789), (22.63, 1.449), (23.81, 1.019), (24.87, 1.469), (26.78, 0.979), (27.73, 1.439), (28.74, 1.439)),
    ((30.27, 2.213), (31.98, 2.433), (33.01, 1.763), (34.3, 2.343), (36.08, 1.563), (38.02, 2.263), (38.73, 2.263)),
)
Z_LAYERS = ((0.20, 6.60), (0.20, 2.70, 3.60, 6.60), (0.20, 6.60), (0.20, 6.60))
# Gate s,d,z, contact class, primary mount (s,z,angle), step mount (s,z).
ROWS = (
    (0.78, 0.569, 1.36, "open", (0.78, 2.06, 12), (0.78, 0.76)),  # 1
    (1.64, 0.781, 1.75, "open", (1.64, 2.45, -21), (1.64, 1.15)),  # 2
    (2.60, 0.992, 2.12, "open", (2.60, 2.82, 22), None),  # 3
    (3.40, 0.831, 2.52, "step", None, (3.40, 1.92)),  # 4
    (3.02, 1.023, 3.36, "press", (3.02, 3.58, 0), (3.21, 2.76)),  # 5
    (2.02, 1.197, 3.90, "bear", (2.02, 4.63, 52), None),  # 6
    (2.83, 1.166, 4.60, "open", (2.83, 5.30, -38), None),  # 7
    (3.92, 1.027, 4.16, "split", (3.92, 4.86, 21), (3.92, 3.56)),  # 8
    (4.92, 1.366, 3.95, "open", (4.92, 4.65, -24), None),  # 9
    (5.90, 1.210, 3.62, "open", (5.90, 4.32, 14), (5.90, 3.02)),  # 10
    (6.84, 1.105, 3.83, "open", (6.84, 4.53, 0), (7.12, 3.23)),  # 11
    (9.35, 1.741, 4.00, "catch", (9.16, 4.7, -27), (9.36, 3.14)),  # 12
    (10.16, 1.874, 4.35, "open", (10.16, 5.05, 31), (10.16, 3.75)),  # 13
    (11.09, 2.017, 3.76, "bear", (11.09, 4.49, -34), None),  # 14
    (11.84, 1.968, 3.38, "bear", (11.84, 4.11, 51), None),  # 15
    (12.77, 1.523, 2.73, "bear", (12.77, 3.46, -53), None),  # 16
    (13.70, 0.978, 2.08, "open", (13.7, 2.78, 32), (13.7, 1.48)),  # 17
    (14.57, 0.892, 1.55, "open", (14.57, 2.25, -14), (14.57, 0.95)),  # 18
    (15.21, 1.423, 2.24, "open", (15.21, 2.94, 37), None),  # 19
    (15.84, 1.773, 2.99, "press", (15.84, 3.21, 0), None),  # 20
    (16.59, 1.821, 3.64, "open", (16.59, 4.34, -26), None),  # 21
    (17.48, 1.726, 4.20, "open", (17.48, 4.9, 6), (17.76, 3.6)),  # 22
    (20.02, 2.296, 4.10, "catch", (19.83, 4.8, 35), (20.03, 3.51)),  # 23
    (20.87, 1.939, 3.49, "split", (20.87, 4.19, -24), (20.87, 2.89)),  # 24
    (22.05, 2.073, 2.81, "bear", (22.05, 3.54, 61), None),  # 25
    (20.91, 1.718, 2.02, "open", (20.5, 2.72, -12), (20.91, 1.42)),  # 26
    (22.01, 1.768, 1.46, "step", None, (22.01, 0.86)),  # 27
    (23.21, 1.918, 1.47, "step", None, (23.21, 0.87)),  # 28
    (24.37, 2.039, 1.95, "step", None, (24.37, 1.35)),  # 29
    (25.34, 2.253, 2.83, "open", (25.34, 3.53, -41), None),  # 30
    (26.25, 2.235, 3.60, "bear", (26.25, 4.33, 49), None),  # 31
    (27.20, 2.191, 3.39, "open", (27.2, 4.09, -28), (27.2, 2.79)),  # 32
    (28.20, 2.374, 2.90, "open", (28.2, 3.6, 0), (28.48, 2.3)),  # 33
    (30.77, 3.049, 3.22, "catch", (30.58, 3.92, -35), (30.78, 2.21)),  # 34
    (31.62, 3.089, 2.54, "open", (31.62, 3.24, 21), None),  # 35
    (32.44, 2.858, 1.88, "open", (32.44, 2.58, 3), (32.44, 1.28)),  # 36
    (33.57, 2.676, 2.18, "open", (33.57, 2.88, 37), None),  # 37
    (34.63, 2.987, 2.96, "open", (34.63, 3.66, -40), (34.63, 2.36)),  # 38
    (35.65, 2.534, 3.46, "split", (35.65, 4.16, 36), (35.65, 2.86)),  # 39
    (34.85, 2.992, 4.12, "press", (34.85, 4.34, 0), (35.24, 3.52)),  # 40
    (33.84, 3.093, 4.76, "bear", (33.84, 5.49, 54), None),  # 41
    (34.93, 3.147, 5.37, "bear", (34.93, 6.1, -47), None),  # 42
    (36.37, 2.598, 5.15, "open", (36.37, 5.85, -13), (36.37, 4.55)),  # 43
    (37.27, 3.001, 5.58, "finish", (37.27, 6.09, 0), (37.27, 4.98)),  # 44
)
EXTRA = ((9.19, 4.02, 17), (15.43, 3.84, -25), (19.93, 4.1, -22), (30.67, 3.2, 25), (12.34, 4.67, 10), (33.23, 5.48, -24))
LAUNCH = (11, 22, 33)
LAND = (12, 23, 34)
# Horizontal catch shelves. Top extends 0.11 m beyond this d reference.
CATCH_D = {"P12": 2.261, "P23": 2.816, "P34": 3.569}
DWELL = dict(open=20, bear=40, press=60, step=60, split=60, catch=60, finish=250)
PITCH = tan(radians(5.))


def wall_index(s):
    for k, band in enumerate(BANDS):
        if band[0][0] <= s <= band[-1][0]:
            return k
    raise ValueError("No support in an air gap")


def face(s, z):
    """Return outward depth and its derivatives with respect to s and z."""
    k = wall_index(s)
    band = BANDS[k]
    for (a, b), (c, d) in zip(band, band[1:]):
        if a <= s <= c:
            ds = (d-b)/(c-a)
            slope = .15 if k == 2 else PITCH
            depth = b + ds*(s-a) + slope*z
            if k == 1:
                depth += (.95-PITCH)*min(.90,max(0.,z-2.70))
                if 2.70 < z < 3.60:
                    slope = .95
            return depth, ds, slope
    raise ValueError(s)


# Same takeoff lip relative to the gate on all three walls.
_first = ROWS[LAUNCH[0]-1]
LAUNCH_SETBACK = _first[1] - (face(*_first[5])[0] + .24)


def centre(s,d,z):
    return [-d, -s, z]


def gates(holds):
    result = []
    for i, (s,d,z,mode,main,foot) in enumerate(ROWS,1):
        # Locality is by mount, not by a required order of grasping.
        wall = wall_index(s)
        nearby = sorted(name for name, h in holds.items()
                        if h.get('wall') == wall and h.get('progress')
                        and abs(-h['P'][1]-s) <= 1.26 and abs(h['P'][2]-z) <= 1.50)
        if mode == 'bear':
            # Consecutive hanging gates occupy separate overhead grip zones.
            nearby = [key for key in nearby if holds[key]["surface"] == "grip"
                      and abs(-holds[key]["P"][1]-s) <= .68
                      and .25 <= holds[key]["P"][2]-z <= 1.18]
        if mode == 'catch':
            nearby = [f'M{i:02d}', {12:'X01',23:'X03',34:'X04'}[i]]
        if mode in ('press','finish'):
            nearby = [f'M{i:02d}']
        if mode == 'step':
            nearby = [f'P{i:02d}']
        tight = i in LAUNCH or i in LAND
        result.append(dict(i=i, wall=wall, mode=mode, sd_z=[s,d,z], center=centre(s,d,z),
                           half_mm=[150 if tight else 360, 270, 340],
                           eligible=nearby, dwell_ms=DWELL[mode],reference_ms=CLIMB_REFERENCE_MS[i-1]))
    return result
