"""双轮读数试验。只在内存里加一只指示器，不改变示例文件。"""
import json
from pathlib import Path

from machine.model import Model
from machine.motion import Track


def main():
    lines = Path(__file__).with_name("model.jsonl").read_text("utf-8").splitlines()
    rows = [json.loads(line) for line in lines if line.strip()]
    # 指示器只供读数，不给双轮提供动力。阈值的单位是小轮转角（度）。
    rows.append(dict(type="body", id="indicator", j="ty",
                     law=dict(k="bistable", lane=0, src="roller", reset="roller",
                              threshold=480, release=1080, travel=1)))
    model = Model(rows)
    angles = [0, 120, 240, 360, 396, 540, 720]
    path = dict(id="demo", stops=[[a, 0, 0] for a in angles])
    window = {"roller": [(120, 396, 0, 240)]}
    for state, limits in [(1, {}), (1, window), (0, window)]:
        run = Track(model, dict(path, channels=[[20, state]]), windows=limits)
        if model.issues or run.issues or run.broken:
            raise ValueError((model.issues, run.issues, run.broken))
        print("state", state, "windows", limits)
        print("power_deg   roller_deg   indicator_mm")
        for i in run.marks:
            print(f"{run.inputs[i, 0]:9.0f}   {run.q['roller'][i]:10.0f}   "
                  f"{run.q['indicator'][i]:12.0f}")


if __name__ == "__main__":
    main()
