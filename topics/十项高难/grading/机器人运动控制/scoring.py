"""Private event and three-event scoring. Only trusted in-process judge summaries are inputs."""
from fractions import Fraction
from functools import lru_cache
import json
from pathlib import Path
from math import dist, isfinite

from sdk import bmx, boulder, loads
from sdk.progress import (BMX_WEIGHTS, EVENT_NAMES, LEVELS, TIMEOUTS, SCORING_RULE,
                          PROGRESS_POINTS, SPEED_POINTS, CONTROL_POINTS,
                          REFERENCE_TOTAL_MS, obstacle_splits, speed_ratios)
from sdk.referee import RaceJudge  # Retain the original obstacle-only import path.


EVENT_SCORING = {'obstacle':'7.0','bmx':'9.0','climb':'8.0'}
MEET_VERSION = '11.0'
COMMON = {'overload', 'finish', 'timeout', 'controller_error', 'invalid_action', 'budget'}
END_REASONS = {
    'obstacle': {'outside', 'skip', 'second_failure', 'return_side_exit'},
    'bmx': {'fall'},
    'climb': {'outside', 'fall', 'forbidden'},
}


def _display(value):
    """Round an exact, nonnegative value half up only at display time."""
    cents = (200 * value.numerator + value.denominator) // (2 * value.denominator)
    return f'{cents // 100}.{cents % 100:02d}'


def _timeline(times, n, k, end):
    if (not isinstance(times, list) or len(times) != n
            or any(type(t) is not int or not 1 <= t <= end for t in times[:k])
            or any(t is not None for t in times[k:])
            or any(a > b for a, b in zip(times, times[1:k]))):
        raise ValueError('missing, late or out-of-order checkpoint time')


@lru_cache(maxsize=1)
def _climb_spec():
    path = Path(boulder.__file__).resolve().parents[1]/"data/events/climb/course.json"
    course = json.loads(path.read_bytes())
    return course["gates"],course["holds"]


def _climb_proofs(row, k, elapsed, times):
    # The live climbing judge verifies contact. Here we check the recorded sequence.
    rows = row.get('gate_proofs')
    if not isinstance(rows, list) or len(rows) != k:
        raise ValueError('missing climbing evidence')
    last = row.get('release_ms')
    if last is not None and (type(last) is not int or not 10 <= last <= elapsed):
        raise ValueError('invalid climbing release')
    gates,holds = _climb_spec()
    for i,record in enumerate(rows):
        mode = boulder.ROWS[i][3]
        if (last is None or times[i] - last < boulder.DWELL[mode]
                or not isinstance(record,dict) or record.get('mode') != mode
                or record.get('i')!=i+1 or record.get('t_ms')!=times[i]):
            raise ValueError('inconsistent gate proof or premature confirmation')
        keys = record.get('contacts')
        if (not isinstance(keys,list) or len(keys)!=(2 if mode=='split' else 1)
                or any(not isinstance(x,list) or len(x)!=2
                       or x[0] not in ('L_hand','R_hand','L_foot','R_foot')
                       or not isinstance(x[1],str) for x in keys)):
            raise ValueError('invalid climbing support')
        if any(point not in gates[i]["eligible"] for _,point in keys):
            raise ValueError('climbing point outside its gate set')
        if (mode == 'split' and (keys[0][0]==keys[1][0] or keys[0][1]==keys[1][1]
                or dist(holds[keys[0][1]]['P'], holds[keys[1][1]]['P']) < .65)
                or mode in ('press','finish','catch','bear') and not keys[0][0].endswith('_hand')
                or mode in ('press','finish') and keys[0][1]!=f'M{i+1:02d}'
                or mode == 'step' and (not keys[0][0].endswith('_foot') or keys[0][1]!=f'P{i+1:02d}')):
            raise ValueError('wrong climbing contact type')
        last = times[i]


def _bmx_timing(row, k, elapsed, finished, times):
    """During verification the clock can run on. Only a verified finish earns candidate time."""
    limit = TIMEOUTS['bmx']
    candidate = row.get('candidate_ms')
    actual = row.get('actual_confirm_ms')
    _timeline(actual, LEVELS['bmx'], k, elapsed)
    if type(row.get("confirmed_weight")) is not int or row["confirmed_weight"] != sum(BMX_WEIGHTS[:k]):
        raise ValueError("inconsistent bicycle checkpoint weights")
    ridden = row.get('ridden_m')
    if (not isinstance(ridden, list) or len(ridden) != LEVELS['bmx']
            or any(v is not None for v in ridden[k:])):
        raise ValueError('自行车分段骑行记录缺失或超出已确认进度')
    for i, v in enumerate(ridden[:k]):
        length = bmx.BMX_MARKS[i] - (bmx.BMX_MARKS[i-1] if i else 0.)
        if (type(v) not in (int,float) or not isfinite(v)
                or not length*bmx.RIDE_FRACTION - 1.e-9 <= v <= length + 1.e-9):
            raise ValueError('自行车分段骑行距离不符')
    aborted = row.get('aborted_candidate_ms')
    if aborted is not None:
        if (candidate is not None or row['reason'] != 'timeout'
                or type(aborted) is not int or not 1 <= aborted <= limit < elapsed <= aborted+bmx.VERIFY_MS):
            raise ValueError('自行车补验撤销时刻不符')
        deadline = elapsed
    elif candidate is None:
        if finished or elapsed > limit:
            raise ValueError('小轮车缺少有效的候选冲线时刻')
        deadline = limit
    else:
        # An expired or withdrawn candidate is cleared. An early attempt
        # cannot end the entire race by timing out its 5-second window.
        if (row['reason'] == 'timeout' or type(candidate) is not int or not 1 <= candidate <= limit
                or not candidate <= elapsed <= candidate + bmx.VERIFY_MS):
            raise ValueError('小轮车候选冲线或补验超过时限')
        deadline = candidate + bmx.VERIFY_MS
    if finished:
        # The rim can cross while several gates still await a single landing.
        # Cap their pace clocks only. Quality uses actual confirmation times.
        if any(limit < t < elapsed for t in actual[:-1]):
            raise ValueError('主时限后待验断面必须与终点同组确认')
        if (times[-1] != candidate or actual[-1] != elapsed
                or times[:-1] != [min(t, candidate) for t in actual[:-1]]):
            raise ValueError('小轮车终点或待验断面的计速时间与确认记录不符')
    elif actual != times or any(t > limit for t in actual[:k]):
        raise ValueError('小轮车未完赛时只能计入主时限内实际确认的断面')
    return deadline


def _validate(row, preview):
    if not isinstance(row, dict) or 'run' in row or 'trial' in row or 'trials' in row:
        raise ValueError('expected one event summary')
    event = row.get('event')
    if event not in LEVELS or row.get('preview', preview) is not preview:
        raise ValueError('unknown event or mixed preview status')
    n, limit = LEVELS[event], TIMEOUTS[event]
    k, ms, elapsed = row.get('progress_units'), row.get('progress_ms'), row.get('elapsed_ms')
    times = row.get('checkpoint_ms')
    reason = row.get('reason')
    if (any(type(i) is not int for i in (k, ms, elapsed))
            or not (0 <= k <= n and 0 <= ms <= elapsed)
            or row.get('progress', k / n) != k / n
            or row.get('finished') is not (k == n)
            or (reason == 'finish') != (k == n)
            or not (reason in COMMON or reason in END_REASONS[event] or (preview and reason == 'stopped'))
            or row.get('time_ms') != (ms if k == n else None)
            or (k == n and type(row['time_ms']) is not int)):
        raise ValueError('inconsistent event summary')
    _timeline(times, n, k, min(limit, elapsed))
    if ms != (times[k-1] if k else 0):
        raise ValueError('inconsistent last progress time')
    if event == 'obstacle' and (row.get('passed', k // 4) != k // 4 or row.get('level', k % 4) != k % 4):
        raise ValueError('inconsistent obstacle station or level')
    if event == 'bmx':
        deadline = _bmx_timing(row, k, elapsed, k == n, times)
    else:
        deadline = limit
        if elapsed > limit or (k == n and ms != elapsed):
            raise ValueError('event outside time limit')
    if reason == 'timeout' and elapsed != deadline:
        raise ValueError('premature timeout')
    if event == 'climb':
        _climb_proofs(row, k, elapsed, times)
    return event, n, k, times


def _check_peak(peak, start, end, event):
    if not isinstance(peak,dict):
        raise ValueError("missing load peak")
    t, value = peak.get("t_ms"), peak.get("value")
    if (type(t) is not int or not start <= t <= end
            or type(value) not in (int,float) or not isfinite(value) or value < 0
            or peak.get("window_ms") not in loads.WINDOWS
            or peak.get("channel") not in loads.CHANNELS):
        raise ValueError("invalid load peak or timestamp")
    win, col = loads.WINDOWS.index(peak["window_ms"]), loads.CHANNELS.index(peak["channel"])
    r = loads.severity(win,col,value,event)
    if loads.detail((r,t,9*win+col,value),event) != peak:
        raise ValueError("inconsistent load threshold or window")
    return r


def _qualities(row, event, n, k):
    values, groups = row.get("load_quality_ppm"), row.get("load_groups")
    if (not isinstance(values,list) or len(values)!=n or not isinstance(groups,list)
            or any(type(x) is not int or not 0 <= x <= loads.PPM for x in values[:k])
            or any(x is not None for x in values[k:])):
        raise ValueError("invalid load quality sequence")
    times = row["actual_confirm_ms" if event == "bmx" else "checkpoint_ms"]
    i = prior = 0
    for group in groups:
        if i >= k or not isinstance(group,dict):
            raise ValueError("unexpected checkpoint evidence")
        t = times[i]
        start = prior + 1
        r = _check_peak(group.get("peak"),start,t,event)
        j = i+1
        while j < k and times[j] == t:
            j += 1
        ppm = loads.quality(r)
        if (r >= 1. or any(q != ppm for q in values[i:j])
                or (group.get("first"),group.get("last"),group.get("from_ms"),
                    group.get("confirm_ms"),group.get("quality_ppm")) != (i+1,j,start,t,ppm)):
            raise ValueError("checkpoint quality does not match load evidence")
        i, prior = j, t
    if i != k:
        raise ValueError("missing checkpoint evidence")
    if row["reason"] == "overload":
        end = row["elapsed_ms"]
        if end <= prior or _check_peak(row.get("overload"), end, end,event) < 1.:
            raise ValueError("invalid overload stop")
    elif "overload" not in row or row["overload"] is not None:
        raise ValueError("inconsistent overload flag")
    return [Fraction(x, loads.PPM) for x in values[:k]]


def _parts(event, k, ratios, qualities):
    """Each confirmed level earns one independent progress, speed and load contribution."""
    n = LEVELS[event]
    p = Fraction(k, n)
    # Pace is proportional to relative speed up to the cap. No powers or load multipliers.
    speed_terms = [v / n for v in ratios[:k]]
    control_terms = [q / n for q in qualities]
    v = sum(speed_terms, Fraction())
    q = sum(control_terms, Fraction())
    progress = PROGRESS_POINTS * p
    speed = SPEED_POINTS * v
    control = CONTROL_POINTS * q
    score = progress + speed + control
    cap = 100 * p
    if not (0 <= v <= p <= 1 and 0 <= q <= p and progress <= score <= cap <= 100):
        raise ArithmeticError("inconsistent scoring components")
    zeros = [0.] * (n-k)
    return score, dict(
        weighted_progress=float(p), speed_fraction=float(v), control_fraction=float(q),
        reference_ms=REFERENCE_TOTAL_MS[event], checkpoint_weight=[1/n]*n,
        checkpoint_progress_score=[PROGRESS_POINTS/n]*k + zeros,
        checkpoint_speed_score=[float(SPEED_POINTS*t) for t in speed_terms] + zeros,
        checkpoint_control_score=[float(CONTROL_POINTS*t) for t in control_terms] + zeros,
        progress_score=float(progress), speed_score=float(speed), control_score=float(control),
        unlocked_speed_max=float(SPEED_POINTS*p), unlocked_control_max=float(CONTROL_POINTS*p),
        unlocked_score_max=float(cap))


def _score(row, preview):
    event, n, k, times = _validate(row, preview)
    ratios = speed_ratios(event, times)
    speed = list(map(float, ratios))
    if row.get('checkpoint_speed', speed) != speed:
        raise ValueError('inconsistent checkpoint speed')
    quality = _qualities(row,event,n,k)
    total,parts = _parts(event,k,ratios,quality)
    progress = Fraction(k,n)
    out = dict(version=EVENT_SCORING[event],scoring_rule=SCORING_RULE,**parts,
               event=event, event_name=EVENT_NAMES[event], preview=preview, run=row,
               summary_text=f'{EVENT_NAMES[event]}已确认 {k}/{n} 级，{"预览" if preview else "单项"} {_display(total)} 分',
               reason=row['reason'], finished=row['finished'], elapsed_ms=row['elapsed_ms'],
               time_ms=row.get('time_ms'), progress=float(progress), progress_units=k,
               progress_ms=row['progress_ms'], checkpoint_ms=times.copy(), checkpoint_speed=speed,
               load_quality_ppm=row["load_quality_ppm"].copy(),
               rank_key=[-float(total), -k, row['progress_ms']],
               score=float(total), score_display=_display(total))
    if event == 'obstacle':
        elapsed, station = obstacle_splits(times)
        if (row.get('checkpoint_elapsed_ms', elapsed) != elapsed
                or row.get('station_elapsed_ms', station) != station):
            raise ValueError('inconsistent obstacle station timing')
        out.update(checkpoint_elapsed_ms=elapsed, station_elapsed_ms=station)
    if event == 'bmx':
        out.update(confirmed_weight=row["confirmed_weight"], ridden_m=row["ridden_m"].copy(),
                   aborted_candidate_ms=row.get("aborted_candidate_ms"),
                   candidate_ms=row.get('candidate_ms'), actual_confirm_ms=row['actual_confirm_ms'].copy())
    return out, total


def aggregate(row, *, preview=False):
    """Compute one event from the current run, without rounding the score before ranking."""
    return _score(row, preview)[0]


def combine(results, *, preview=False):
    """Mean of three distinct event scores. Missing or faulty environments never count as zero."""
    events = {}
    total = Fraction(0)
    for item in results:
        if (not isinstance(item, dict) or item.get('preview') is not preview
                or item.get('event') in events or item.get('complete', not preview) is not (not preview)):
            raise ValueError('duplicate event, missing result or mixed preview status')
        # Use only the exact first-passage times in memory. No replay or external result loading.
        expected, score = _score(item.get('run'), preview)
        if any(item.get(key) != value for key, value in expected.items()):
            raise ValueError('event result does not match its own timing records')
        events[expected['event']] = item
        total += score
    if events.keys() != LEVELS.keys():
        raise ValueError('a combined result requires all three events')
    score = total / 3
    return dict(version=MEET_VERSION, scoring_rule=SCORING_RULE, scope='sports-all', preview=preview, complete=not preview,
                events={event: events[event] for event in LEVELS},
                score=float(score), score_display=_display(score), rank_key=[-float(score)])
