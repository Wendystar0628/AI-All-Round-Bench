"""Public checkpoint timing for practice and the three event judges."""
from fractions import Fraction

EVENT_NAMES = {'obstacle': '百米障碍竞速', 'bmx': '自行车障碍赛', 'climb': '固定线路抱石攀岩'}
LEVELS = {'obstacle': 48, 'bmx': 25, 'climb': 44}
TIMEOUTS = {'obstacle': 180_000, 'bmx': 150_000, 'climb': 90_000}

BMX_MARKS = (
    10, 17, 24.6, 29, 34, 38.9, 42, 47.6, 53, 68, 78, 84, 88.5,
    91, 95.4, 102, 110.1, 115, 125, 136, 141.25, 142.8, 145, 151, 160,
)
BMX_REFERENCE_MS = (
    2290, 2950, 3910, 4180, 4690, 5460, 5560, 6240, 6680,
    7980, 8860, 9410, 10030, 10110, 11020, 11300, 12300,
    12630, 13530, 14500, 14990, 15120, 15320, 15850, 16700,
)
BMX_WEIGHTS = (4,) * LEVELS["bmx"]
CLIMB_REFERENCE_MS = (
    620, 990, 1390, 1800, 2320, 2860, 3270, 3860, 4270,
    4670, 5040, 6180, 6540, 7070, 7470, 8050, 8530, 8920,
    9330, 9900, 10280, 10680, 11910, 12460, 13110, 13660, 14210,
    14750, 15320, 15830, 16390, 16760, 17190, 18490, 18910, 19320,
    19770, 20290, 20900, 21520, 22090, 22680, 23270, 24040,
)

# Each row is relative to the previous station exit, not the preceding checkpoint.
REFERENCE_POINTS_MS = (
    (650, 850, 1050, 1300),
    (340, 425, 660, 900),
    (625, 935, 1370, 1800),
    (725, 870, 1025, 1200),
    (730, 1060, 1530, 2000),
    (500, 1020, 1410, 1600),
    (625, 950, 1415, 1875),
    (710, 875, 1050, 1250),
    (570, 925, 1425, 1925),
    (660, 1050, 1445, 1600),
    (560, 935, 1430, 1925),
    (890, 1100, 2150, 2625),
)
REFERENCE_TOTAL_MS = {"obstacle": 20_000, "bmx": BMX_REFERENCE_MS[-1], "climb": CLIMB_REFERENCE_MS[-1]}
CUMULATIVE_REFERENCE_MS = {
    "obstacle": tuple(sum(prev[-1] for prev in REFERENCE_POINTS_MS[:j]) + point
                      for j, row in enumerate(REFERENCE_POINTS_MS) for point in row),
    "bmx": BMX_REFERENCE_MS,
    "climb": CLIMB_REFERENCE_MS,
}
SCORING_RULE = "sports-2027-r8"
PROGRESS_POINTS, SPEED_POINTS, CONTROL_POINTS = 40, 40, 20
if PROGRESS_POINTS + SPEED_POINTS + CONTROL_POINTS != 100:
    raise ValueError("event points must sum to 100")

if (len(REFERENCE_POINTS_MS)!=12 or sum(row[-1] for row in REFERENCE_POINTS_MS)!=20_000
        or any(not 0<a<b<c<d for a,b,c,d in REFERENCE_POINTS_MS)
        or sum(BMX_WEIGHTS)!=100 or len(set(BMX_WEIGHTS))!=1 or len(BMX_WEIGHTS)!=LEVELS["bmx"]):
    raise ValueError("invalid obstacle or cycling targets")
for key,table in CUMULATIVE_REFERENCE_MS.items():
    if (len(table)!=LEVELS[key] or table[-1]!=REFERENCE_TOTAL_MS[key]
            or any(a>=b for a,b in zip((0,)+table,table))):
        raise ValueError("invalid cumulative clock")


def _description(event):
    n, limit = LEVELS[event], TIMEOUTS[event]
    ref = REFERENCE_TOTAL_MS[event]
    rule = {
        'scoring_rule': SCORING_RULE,
        'levels': n, 'limit_ms': limit, 'reference_ms': ref,
        'reference_ms_ratio': [ref,1],
        'clock': 'elapsed simulation ms since the start signal',
        'index': f'i = 1..{n} in course order',
        'checkpoint_ms': (
            'actual confirmation for DNF. On verified finish, min(actual confirmation, candidate_ms) for planes 1-24 and candidate_ms for the finish'
            if event == 'bmx' else
            'first ordered confirmation; one gate per window' if event == 'climb' else
            'first confirmed time; obstacle clocks restart at the preceding station exit'),
        'checkpoint_speed': 'v(R,m) = min(R/m, 100*R/(100*R+m))',
        'cumulative_reference_ms': list(CUMULATIVE_REFERENCE_MS[event]),
        'load_group': 'First step after previous actual confirmation through this actual confirmation, inclusive. Rolling 20/250 ms readings remain continuous.',
        'checkpoint_clock': 'm = checkpoint_ms[i-1], R = reference_points_ms[i-1]',
        'points': {
            'progress': PROGRESS_POINTS, 'speed': SPEED_POINTS, 'control': CONTROL_POINTS,
            'P': 'k/N, k confirmed checkpoints out of N',
            'v_i': 'checkpoint_speed[i-1]',
            'L_i': 'load_quality_ppm[i-1] / 1000000',
            'V': 'sum(v_i for i in 1..k) / N',
            'Q': 'sum(L_i for i in 1..k) / N',
            'score': f'{PROGRESS_POINTS}*P + {SPEED_POINTS}*V + {CONTROL_POINTS}*Q',
        },
        'weight_denominator':100 if event=='bmx' else n,
        'weights':list(BMX_WEIGHTS) if event=='bmx' else [1]*n,
        'unreached': {'checkpoint_ms': None, 'checkpoint_speed': 0.0, 'load_quality_ppm': None},
    }
    if event == 'obstacle':
        rule.update(
            reference_points_ms=[list(row) for row in REFERENCE_POINTS_MS],
            station_start_ms='0 for station 1, otherwise the first legal previous exit; no reset on retries',
            checkpoint_elapsed_ms='checkpoint_ms - station_start_ms, strictly positive',
            station_elapsed_ms='elapsed time to the fourth checkpoint of each station; null until passed',
            checkpoint_clock='m = checkpoint_elapsed_ms[i-1], R = reference_points_ms[(i-1)//4][(i-1)%4]',
        )
    else:
        rule['reference_points_ms'] = list(BMX_REFERENCE_MS if event=='bmx' else CLIMB_REFERENCE_MS)
    return rule


SPEED_RULES = {event: _description(event) for event in LEVELS}


def pace(reference_ms, measured_ms):
    """Exact strictly decreasing pace factor. Valid positive times never score a perfect 1."""
    if (type(reference_ms) is not int or reference_ms<=0
            or type(measured_ms) is not int or measured_ms<=0):
        raise ValueError("pace requires positive integer milliseconds")
    # Speed relative to the reference, with a strictly decreasing cap near 1.
    # Both branches agree at measured_ms / reference_ms = 100 / 99.
    return min(Fraction(reference_ms, measured_ms),
               Fraction(100*reference_ms,100*reference_ms+measured_ms))


def speed_ratio(event, i, t_ms, *, station_start_ms=None):
    """Exact coefficient for a 1-based checkpoint at absolute race time t_ms."""
    if event not in LEVELS or type(i) is not int or not 1 <= i <= LEVELS[event]:
        raise ValueError('invalid event or checkpoint index')
    if t_ms is None:
        return Fraction(0)
    if type(t_ms) is not int or t_ms<=0:
        raise ValueError('a positive integer timestamp in simulation ms is required')
    if t_ms > TIMEOUTS[event]:
        return Fraction(0)
    if event == 'obstacle':
        station, point = divmod(i-1,4)
        if station == 0 and station_start_ms is None:
            station_start_ms = 0
        if (type(station_start_ms) is not int or not 0 <= station_start_ms < t_ms
                or (station_start_ms == 0) != (station == 0)):
            raise ValueError('obstacle time must be strictly later than the previous exit')
        return pace(REFERENCE_POINTS_MS[station][point],t_ms-station_start_ms)
    refs = BMX_REFERENCE_MS if event=="bmx" else CLIMB_REFERENCE_MS
    return pace(refs[i-1],t_ms)


def obstacle_splits(times):
    """Per-point and per-station elapsed milliseconds, with nulls for unreached goals."""
    if len(times) != LEVELS['obstacle']:
        raise ValueError('wrong obstacle checkpoint count')
    durations = []
    for j, t in enumerate(times):
        start = times[4*(j//4)-1] if j >= 4 else 0
        if t is None:
            durations.append(None)
        elif type(t) is not int or type(start) is not int or t <= start:
            raise ValueError('missing previous exit or nonpositive obstacle duration')
        else:
            durations.append(t-start)
    return durations, durations[3::4]


def speed_ratios(event, checkpoint_ms):
    """Use the same local clock for all four checkpoints of an obstacle station."""
    if event not in LEVELS or len(checkpoint_ms) != LEVELS[event]:
        raise ValueError('wrong checkpoint count')
    if event == 'obstacle':
        return [speed_ratio(event, j+1, t, station_start_ms=checkpoint_ms[j//4*4-1] if j >= 4 else 0)
                for j, t in enumerate(checkpoint_ms)]
    return [speed_ratio(event, i, t) for i, t in enumerate(checkpoint_ms, 1)]


def speed_table(event, checkpoint_ms):
    """Convert the timestamp list to the numeric array used in observations."""
    return list(map(float, speed_ratios(event, checkpoint_ms)))
