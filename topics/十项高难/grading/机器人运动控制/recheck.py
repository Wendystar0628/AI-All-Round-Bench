"""Re-simulate archived commands using this installation. Never executes an answer.

Use only on the organizer's own local outputs. It checks physical consistency.
The live worker, CPU accounting and provenance must be verified separately.
"""
import argparse
from pathlib import Path
import json
import sys

import mujoco as mj
import numpy as np

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "statements" / "机器人运动控制" / "sports"
sys.path[:0] = [str(HERE), str(PUBLIC)]

from scoring import aggregate, combine
from sdk import loads
from sdk.measurements import Measurements
from sdk.trial import new_judge
from sdk.world import World, EVENTS, EVENT_NAMES, event_dir, _plain


def read(path):
    return json.loads(path.read_bytes())


def require(stmt, message):
    if not stmt:
        raise ValueError(message)


def normalized(value):
    return json.loads(json.dumps(value,allow_nan=False,default=_plain))


def verify_loads(raw,row):
    # Independent cumulative sums on per-ms scalars. Use small absolute tolerances
    # only for cancellation in the subtraction of these large cumulative sums.
    # Exact regenerated samples and the online judge are both checked separately.
    n = row["elapsed_ms"]
    require(raw.shape==(n+250,9) and np.isfinite(raw).all(),"lost limb readings")
    if not n:
        return
    prefix = np.zeros((n+251,9))
    np.cumsum(raw,axis=0,out=prefix[1:])
    worst = np.zeros(n)
    for i,w in enumerate(loads.WINDOWS):
        means = (prefix[251:]-prefix[251-w:-w])/w
        severity = ((means-loads.soft(row["event"])[i])/(loads.H[i]-loads.soft(row["event"])[i])).max(axis=1)
        np.maximum(worst,severity,out=worst)
    stop = row["reason"]=="overload"
    require(not np.any(worst[:n-int(stop)]>1.+1.e-7),"missed structural overload")
    if stop:
        require(worst[-1]>=1.-1.e-7,"invalid structural overload")
    start = 1
    for g in row["load_groups"]:
        require(g["from_ms"] == start <= g["confirm_ms"] <= n, "load group gap or overlap")
        peak = g["peak"]
        require(start <= peak["t_ms"] <= g["confirm_ms"], "load peak outside group")
        i = loads.CHANNELS.index(peak["channel"])
        end = peak["t_ms"]+250
        value = raw[end-peak["window_ms"]:end,i].mean()
        r = worst[start-1:g["confirm_ms"]].max()
        start = g["confirm_ms"] + 1
        require(abs(value-peak["value"])<1.e-7 and abs(r-peak["severity"])<1.e-7 and
                abs(1.-r-g["quality_ppm"]/1.e6)<6.e-7,"load peak or group changed")


def verify_event(folder,*,allow_preview=False,expected_event=None):
    folder = Path(folder)
    row = read(folder/"summary.json")
    result = read(folder/"result.json")
    event = row["event"]
    preview = row["preview"]
    require(type(preview) is bool and (allow_preview or not preview),"preview result")
    require(event in EVENTS and expected_event in (None,event),"event mismatch")
    scored = aggregate(row,preview=preview)
    require(result.get("simulator")==f"MuJoCo {mj.__version__}" and
            result.get("scope")==event+"-only" and result.get("complete") is (not preview) and
            all(result.get(k)==v for k,v in scored.items()),"inconsistent result.json")
    source = event_dir(event)
    w = World(event,source=source)
    j = new_judge(w.course)
    j.consume(w.reset())
    w.verify_start(source/"start.json")
    require(j.entry and row["event_name"]==EVENT_NAMES[event],"incorrect starting state")
    n = row["elapsed_ms"]
    width = 87 if event=="bmx" else 86
    count = (n+9)//10
    actions = folder/"actions.f64"
    fault = row["reason"] in ("controller_error","invalid_action","budget")
    require(actions.stat().st_size==count*width*8 and row["controller_frames"]==count,
            "command count mismatch")
    require(row["controller_requests"] in ((count,count+1) if fault else (count,)),
            "request count mismatch")
    commands = np.fromfile(actions,dtype="<f8").reshape(count,width)
    require(np.isfinite(commands).all(),"non-finite command")
    require(not fault or n%10==0,"failure outside a control tick")
    trace = Measurements(w)
    with np.load(folder/"replay"/"states.npz",allow_pickle=False) as states:
        ts, q = states["time_ms"],states["qpos"]
        require(np.array_equal(ts,[*range(0,n,20),n]) and
                q.shape==(len(ts),w.model.nq) and np.array_equal(q[0],w.data.qpos),
                "invalid initial state or replay clock")
    sample = 1
    for t in range(n):
        require(not j.done,f"archived actions after physical stop at {t} ms")
        if t%10==0:
            c = commands[t//10]
            action = {"target":c[:43],"feedforward":c[43:86]}
            if event=="bmx":
                action["brake"]=float(c[86])
        j.consume(w.advance(action))
        trace.sample()
        if ts[sample]==t+1:
            require(np.array_equal(q[sample],w.data.qpos),f"state mismatch at {t+1} ms")
            sample += 1
    reason = row["reason"]
    if not j.done:
        require(fault or (preview and reason=="stopped"),"record claims an unobserved stop")
    actual = normalized(j.finish(reason))
    require(all(k in row and row[k]==v for k,v in actual.items()),"regenerated verdict differs")
    require(row["energy_remaining_J"]==w.servo.energy_left,"power account mismatch")
    events = [json.loads(line) for line in (folder/"events.jsonl").read_bytes().splitlines()]
    require(events==normalized(j.events),"regenerated events differ")
    measured = trace.arrays()
    with np.load(folder/"measurements.npz",allow_pickle=False) as archive:
        require(set(archive.files)==set(measured),"incomplete mechanical record")
        for k,values in measured.items():
            require(np.array_equal(values,archive[k]),f"mechanical record differs in {k}")
    verify_loads(measured["limb"],row)
    print(f'{EVENT_NAMES[event]}  {n} ms  {count} 帧  {result["score_display"]} 分，逐步复算一致',flush=True)
    return result


def verify(folder,*,allow_preview=False):
    folder=Path(folder)
    official=read(folder/"result.json")
    if official.get("scope")!="sports-all":
        return verify_event(folder,allow_preview=allow_preview)
    parts = [verify_event(folder/key,allow_preview=allow_preview,expected_event=key) for key in EVENTS]
    meet = combine(parts,preview=official["preview"])
    require(all(official.get(k)==v for k,v in meet.items()),"mismatched meet result")
    require(all(r["submission"]==official["submission"] and
                r["simulator"]==official["simulator"] for r in parts),"inconsistent event labels")
    print("预览合卷" if official["preview"] else "三项合卷",meet["score_display"],"复算一致")
    return official


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run",type=Path,required=True)
    parser.add_argument("--allow-preview",action="store_true",help="also accept marked practice previews")
    args=parser.parse_args()
    verify(args.run,allow_preview=args.allow_preview)
