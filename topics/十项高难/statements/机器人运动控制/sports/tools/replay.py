"""View a saved public start or recorded poses, without re-running a controller."""
import argparse
import json
from pathlib import Path
import struct
import sys
import time
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mujoco as mj
import numpy as np

from sdk.world import EVENTS, EVENT_NAMES, event_dir

PREFIX = {"obstacle": "ob", "bmx": "bx", "climb": "cl"}


def read_event(run, requested):
    if run is None:
        return requested or "obstacle"
    meta = json.loads((run / "summary.json").read_bytes())
    event = meta.get("event")
    if event not in EVENTS or (requested is not None and requested != event):
        raise ValueError("Select a matching event directory containing a single event summary.")
    return event


def load_world(run, event=None, *, body="original"):
    """Read existing coordinates only. No controller, warmup or time integration."""
    event = read_event(run, event)
    base = event_dir(event)
    source = base / "scene.xml"
    if body == "light":
        from sdk.display import display_xml
        xml = display_xml(source)
    elif body == "original":
        xml = source.read_text(encoding="utf8")
    else:
        raise ValueError("Unknown body style")
    model = mj.MjModel.from_xml_string(xml)
    data = mj.MjData(model)
    if run:
        meta = json.loads((run / "summary.json").read_bytes())
        from sdk.progress import SCORING_RULE
        if meta.get("rules_version") != 4 or meta.get("scoring_rule") != SCORING_RULE:
            raise ValueError("Replay requires a recording made with "+SCORING_RULE)
        with np.load(run/"replay"/"states.npz", allow_pickle=False) as record:
            ts, q = record["time_ms"], record["qpos"]
        if (ts.ndim != 1 or not len(ts) or ts[0] != 0 or not np.all(np.diff(ts) > 0)
                or q.shape != (len(ts), model.nq) or not np.isfinite(q).all()):
            raise ValueError("Recording and installed scene are incompatible")
    else:
        state = json.loads((base / "start.json").read_bytes())
        q = np.asarray([state["qpos"]], dtype=np.float64)
        if (state.get("event") != event or state.get("version") != 4
                or q.shape != (1, model.nq) or not np.isfinite(q).all()):
            raise ValueError("Saved start and installed scene are incompatible")
        ts = np.array([0])
    data.qpos[:] = q[0]
    return model, data, ts, q


def pose(model, data, qpos, t_ms=0, event="obstacle"):
    data.qpos[:] = qpos
    data.qvel[:] = 0.
    data.time = .001 * t_ms
    if event == "bmx":
        from sdk.bmx import position_gate
        position_gate(model, data, t_ms)
    mj.mj_fwdPosition(model, data)


def track(data, camera, event):
    camera.lookat[:] = data.qpos[:3]
    camera.lookat[2] += {"bmx": -.19, "climb": .16}.get(event, -.07)


def view(model, data, camera, name, event="obstacle"):
    if name in ("robot", "free"):
        camera.type = mj.mjtCamera.mjCAMERA_FREE
        camera.fixedcamid = -1
        camera.lookat[:] = data.qpos[:3]
        camera.distance, camera.azimuth, camera.elevation = 7.5, 83, -18
        if name == "robot":
            track(data, camera, event)
            camera.distance, camera.azimuth, camera.elevation = {
                "obstacle": (2.85, 145, -8), "bmx": (2.75, 99, -10),
                "climb": (3.08, 22, -8)}[event]
    else:
        camera.type = mj.mjtCamera.mjCAMERA_FIXED
        camera.fixedcamid = int(model.cam(name).id)


def write_png(path, rgb):
    def part(tag, data):
        return (struct.pack(">I", len(data)) + tag + data
                + struct.pack(">I", zlib.crc32(tag + data)))
    height, width, _ = rgb.shape
    image = b"".join(b"\x00" + row.tobytes() for row in rgb)
    path.parent.mkdir(exist_ok=True, parents=True)
    with path.open("xb") as out:
        out.write(b"\x89PNG\r\n\x1a\n")
        out.write(part(b"IHDR", struct.pack(">2I5B", width, height, 8, 2, 0, 0, 0)))
        out.write(part(b"IDAT", zlib.compress(image)))
        out.write(part(b"IEND", b""))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, help="directory containing replay/states.npz")
    parser.add_argument("--event", choices=EVENTS, help="default obstacle, or auto-detect from --run")
    parser.add_argument("--body", choices=("light", "original"), default="light",
                        help="lightweight shell (default) or the original MJCF geometry")
    parser.add_argument("--camera", default="robot", help="robot, free, start, overview or a named MJCF camera")
    parser.add_argument("--at", type=float, default=0., help="initial playback time in seconds")
    parser.add_argument("--png", type=Path, help="render one frame instead of opening a window")
    args = parser.parse_args()
    event = read_event(args.run, args.event)
    m, d, ts, q = load_world(args.run, event, body=args.body)
    prefix = PREFIX[event]
    cameras = [m.cam(i).name for i in range(m.ncam)]
    if args.camera in ("start", "overview"):
        args.camera = f"{prefix}_{args.camera}"
    if args.camera not in ("robot", "free", *cameras):
        parser.error("Unknown camera. Choose robot, free or " + ", ".join(cameras))
    keys_by_code = {ord("O"): prefix+"_overview", ord("S"): prefix+"_start",
                    ord("R"): "robot", ord("F"): "free"}
    if event == "bmx":
        from sdk.stadium import spectator_stops
        extra = [stage[0] for stage in spectator_stops()]
    else:
        extra = [c for c in cameras if c not in keys_by_code.values()]
    keys_by_code.update({ord(k): c for k, c in zip("1234567890-=", extra)})
    current = None
    def seek(t):
        nonlocal current
        index = np.searchsorted(ts, t, side="right") - 1
        if current != index:
            pose(m, d, q[index], int(ts[index]), event)
            current = index
    tm = float(np.clip(1000*args.at, 0, ts[-1]))
    seek(tm)
    if args.png:
        cam = mj.MjvCamera()
        view(m, d, cam, args.camera, event)
        with mj.Renderer(m, height=900, width=1600, max_geom=max(10000, m.ngeom+100)) as renderer:
            renderer.update_scene(d, camera=cam)
            write_png(args.png, renderer.render())
        print(args.png.resolve())
        return
    import mujoco.viewer as viewer
    from queue import SimpleQueue
    keys = SimpleQueue()
    print(EVENT_NAMES[event], "| R: robot | F: free | O: overview | S: start")
    print(" | ".join(f"{k}: {c}" for k,c in zip("1234567890-=", extra)))
    print("P: pause / resume | J L: seek +/- 1s | Home: restart | Esc: close")
    with viewer.launch_passive(m, d, key_callback=keys.put,
                               show_left_ui=False, show_right_ui=False) as window:
        name = args.camera
        view(m, d, window.cam, name, event)
        playing = bool(len(ts) > 1)
        last = time.perf_counter()
        while window.is_running():
            now = time.perf_counter()
            if playing:
                tm = min(float(ts[-1]), tm + (now-last)*1000)
                if tm >= ts[-1]:
                    playing = False
            last = now
            with window.lock():
                while not keys.empty():
                    code = keys.get()
                    if code in keys_by_code:
                        name = keys_by_code[code]
                        view(m, d, window.cam, name, event)
                    if code == ord("P") and len(ts) > 1:
                        if tm >= ts[-1]:
                            tm = 0.
                        playing = not playing
                    if code in (ord("J"), ord("L")):
                        tm = float(np.clip(tm+(-1000 if code == ord("J") else 1000), 0, ts[-1]))
                    if code == 268:
                        tm = 0.
                seek(tm)
                if name == "robot":
                    track(d, window.cam, event)
            window.sync()
            time.sleep(.015)


if __name__ == "__main__":
    main()
