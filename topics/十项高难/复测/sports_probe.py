"""由 auto_sports.measure 在运动会专用虚拟环境中调用，只加载题方材料。"""

from hashlib import sha256
from importlib import metadata, util
import json
import os
from pathlib import Path
import shutil
import sys
import time


def check(ok, message):
    if not ok:
        raise ValueError(message)


def environment(public):
    import ctypes
    import platform
    check(sys.platform == "win32" and sys.getwindowsversion().build >= 22000
          and platform.machine().upper() in ("AMD64", "X86_64") and sys.maxsize > 2**32
          and platform.python_implementation() == "CPython" and sys.version_info[:3] == (3, 12, 10)
          and sys.prefix != sys.base_prefix, "请使用 Windows 11 x64 的 CPython 3.12.10 独立虚拟环境")
    check(not ctypes.windll.shell32.IsUserAnAdmin(), "运动会隔离运行需要普通权限账户")
    versions = {}
    for line in (public / "requirements.txt").read_text(encoding="utf-8-sig").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        package, expected = line.strip().split("==")
        versions[package] = metadata.version(package)
        check(versions[package] == expected, f"需要 {package}=={expected}")
    for key in ("OPENBLAS", "OMP", "MKL", "BLIS", "NUMEXPR"):
        os.environ[key + "_NUM_THREADS"] = "1"
    return versions


def scene(event, stand, steps):
    """用原样例固定驱动，截取公开观测。控制器测量不反向改变采样轨迹。"""
    from sdk.world import World, event_dir, _plain
    source = event_dir(event)
    world = World(event, source=source)
    world.reset()
    world.verify_start(source / "start.json")
    stand.reset(event, world.course)
    observations = []
    start = time.perf_counter_ns()
    for tick in range(steps):
        if tick % 10 == 0:
            observations.append(world.observe())
            action = stand.step(observations[-1])
        world.advance(action)
    wall = (time.perf_counter_ns() - start) / 1e9
    check(world.time_ms == steps, "仿真步数不完整")
    snapshot = json.dumps([observations, world.data.qpos.round(7), world.data.qvel.round(7)],
                          allow_nan=False, default=_plain)
    stamp = json.dumps(json.loads(snapshot), sort_keys=True).encode()
    return world.course, observations, wall, sha256(stamp).hexdigest()


def main(topic, folder, mask, physics_only):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import auto_sports as spec
    public = topic / spec.PUBLIC
    versions = environment(public)
    sys.path[:0] = [str(topic / spec.JUDGE), str(public)]
    from official import process_affinity
    from isolated import MeetRuntime, controller_factory
    from sdk.world import DT, CONTROL_STEPS, WARMUP
    from sdk.controller_process import INIT_CPU, CPU_BASE, CPU_FRAME
    check(process_affinity() == mask, "运动会校准未使用指定核组")
    check((DT, CONTROL_STEPS, WARMUP) == (0.001, 10, 500)
          and (INIT_CPU, CPU_BASE, CPU_FRAME) == (30., 1., .005), "请使用原版运动会 SDK")
    example = util.spec_from_file_location("stand", public / "examples/stand/controller.py")
    stand = util.module_from_spec(example)
    example.loader.exec_module(stand)
    answer = folder / "controller"
    if not physics_only:
        answer.mkdir()
        shutil.copyfile(Path(__file__).with_name("sports_control.py"), answer / "controller.py")
    samples = {event: [] for event in spec.EVENTS}
    with MeetRuntime(len(spec.EVENTS) * (spec.ROUNDS + 1)) as runtime:
        for n in range(spec.ROUNDS + 1):
            # 轮换顺序，避免总是把某一类负载排在最前。
            for event in spec.EVENTS[n % 3:] + spec.EVENTS[:n % 3]:
                course, frames, wall, state = scene(event, stand, spec.STEPS)
                if physics_only:
                    samples[event].append(dict(physics=wall, state=state, steps=spec.STEPS))
                    continue
                digest = sha256()
                log = folder / f"{n}-{event}.log"
                with runtime.container(answer, mask) as box:
                    with controller_factory(box)(box.answer, log) as child:
                        child.reset(course)
                        for i in range(spec.REQUESTS):
                            reply = child.step(frames[i % len(frames)])
                            digest.update(reply["target"].round(7).tobytes())
                        check(child.calls == child.requests == len(child.cpu_by_request) == spec.REQUESTS,
                              "未完成固定控制请求数")
                        samples[event].append(dict(init=child.init_cpu, action=child.control_cpu,
                                                   physics=wall, state=state, output=digest.hexdigest(),
                                                   steps=spec.STEPS, requests=child.calls))
    data = dict(versions=versions, samples=samples, mask=mask)
    (folder / "samples.json").write_text(json.dumps(data, allow_nan=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), sys.argv[4] == "practice")
