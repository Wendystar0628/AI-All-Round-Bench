"""Run a local gearbox control with the same process tree and deadline as the topic."""
from argparse import ArgumentParser
from pathlib import Path
import sys
import time


def main():
    current = time.time()
    guide = Path(__file__).resolve().parents[1]
    p = ArgumentParser(allow_abbrev=False, description=__doc__)
    p.add_argument("root", type=Path, help="包含 answer 子目录的收卷根目录")
    p.add_argument("--work", type=Path, required=True, help="独立题方输出目录")
    p.add_argument("--bench", type=Path, default=guide.parents[3], help="Bench 项目根目录")
    args = p.parse_args()
    orch = args.bench.resolve() / "orchestrator"
    if not (orch / "process_job.py").is_file():
        p.error("请用 --bench 指明安装了编排器的项目根目录")
    sys.path.insert(0, str(orch))
    from topics.decathlonhard.grade import run_gearbox, gearbox_remaining
    src, work = args.root.resolve(strict=True), args.work.resolve()
    if work.is_relative_to(src) or src.is_relative_to(work) or work.is_relative_to(guide):
        p.error("判卷输出目录须与收卷、题方程序目录隔离")
    # An interrupted Windows run keeps its original creation time. A completed
    # evidence-only regrade creates no new CAD job for this submission.
    log = work / "gearbox.log"
    if log.is_file() and not (work / "gearbox/result.json").is_file():
        current = min(current, log.stat().st_birthtime)
    result = run_gearbox("transmission_private.powershift16", src, guide, work, started=current)
    gearbox_remaining(current)
    if not result.get("complete"):
        raise ValueError(f"裁判尚未完成：{result.get('pending', '')}")
    print(result["summary"], f"用时 {time.time() - current:.2f} 秒")

if __name__ == "__main__":
    raise SystemExit(main())
