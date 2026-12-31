"""Read a practice folder. No controller import, score, or simulation."""
import argparse
import json
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sdk import loads,robot
from sdk.world import EVENTS
from sdk.progress import SCORING_RULE


def report(run):
    row = json.loads((run/"summary.json").read_bytes())
    if (row.get("rules_version") != 4 or row.get("event") not in EVENTS
            or row.get("scoring_rule") != SCORING_RULE):
        raise ValueError("Select one event directory for " + SCORING_RULE)
    n = row["elapsed_ms"] + 1
    print(row["event_name"], row["reason"], n-1, "ms",
          f'进度 {row["progress_units"]}/{len(row["checkpoint_ms"])}')
    with np.load(run/"measurements.npz",allow_pickle=False) as f:
        raw,used,twist = f["limb"],f["paired_ratio"],f["twist"]
        if (raw.shape != (n+249,9) or used.shape != (n,4) or twist.shape != (n,6)
                or f["channels"].tolist() != list(loads.CHANNELS)
                or not np.array_equal(f["time_ms"],np.arange(n))):
            raise ValueError("Lost or incompatible measurement samples")
        if n == 1:
            print("仅完成预热，未进入比赛物理步。")
            return
        print("各对峰值占用与限幅毫秒数")
        for i,pair in enumerate(robot.PAIRS):
            r = used[1:,i]
            print(f"  {str(pair):10s} {r.max():.5f}   {np.count_nonzero(r>robot.SHARED_CAP)} ms")
        print("各弹性轴最大变形与储能")
        for j,i in enumerate(robot.SEA):
            peak = np.max(np.abs(twist[1:,j]))
            print(f"  {robot.JOINT_NAMES[i]:22s} {peak:.6f} rad    {peak*peak*robot.SEA_K[j]/2:.4f} J")
        # Prefix sums serve diagnostics only. Official windows are updated online.
        prefix = np.zeros((len(raw)+1,9))
        np.cumsum(raw,axis=0,out=prefix[1:])
        print("各部位最大平均载荷及对应末毫秒，括号为计分线和硬限")
        for i,window in enumerate(loads.WINDOWS):
            means = (prefix[251:]-prefix[251-window:-window])/window
            for j,name in enumerate(loads.CHANNELS):
                k = int(means[:,j].argmax())
                print(f"  {window:3d} ms  {name:13s} {means[k,j]:10.3f} @ {k+1:6d} ms"
                      f"   ({loads.soft(row['event'])[i,j]:.0f} / {loads.H[i,j]:.0f})")
        if "equipment" in f:
            tab = dict(zip(f["equipment_fields"].tolist(),f["equipment"].T))
            for wheel,label in (("front","前轮"),("rear","后轮")):
                normal = tab[wheel+"_N"]
                k = int(normal[1:].argmax())+1
                print(f'{label}峰值法向力 {normal[k]:.2f} N，'
                      f'车轴里程 {tab[wheel+"_s"][k]:.3f} m，{k} ms')
    for proof in row.get("gate_proofs",[]):
        print(f'  G{proof["i"]:02d} {proof["mode"]} {proof["t_ms"]} ms {proof["contacts"]}')
    for g in row["load_groups"]:
        p = g["peak"]
        print(f'  {g["first"]}–{g["last"]} 级  {g["from_ms"]}–{g["confirm_ms"]} ms'
              f'  L={g["quality_ppm"]/1.e6:.6f}  {p["channel"]} @ {p["t_ms"]} ms')
    if row["overload"]:
        print("硬限终止",row["overload"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run",type=Path,required=True,help="event directory or all-event practice root")
    run = parser.parse_args().run
    if (run/"measurements.npz").is_file():
        report(run)
    else:
        for key in EVENTS:
            report(run/key)
