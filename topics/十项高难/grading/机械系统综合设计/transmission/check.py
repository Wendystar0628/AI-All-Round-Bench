"""Command line front end to the XII mechanical checks."""

from __future__ import annotations
import argparse
import json
from pathlib import Path
import sys

from .context import Context
from .endurance import duty_summary, load_schedule
from .report import dump_json, report
from .runner import STAGES, run


def parser():
    p = argparse.ArgumentParser(description="十二速动力换挡变速器整机实体检查", allow_abbrev=False)
    p.add_argument("answer", type=Path, help="assembly.json 或所在目录")
    p.add_argument("--kit", type=Path, default=Path(__file__).resolve().parents[2],
                   help="含 materials.json 的题包根目录")
    p.add_argument("--cache", type=Path, default=Path("scratch/check"), help="独立的可写缓存目录")
    p.add_argument("--output", "-o", type=Path, help="JSON 报告，省略时写标准输出")
    p.add_argument("--module", "-m", dest="modules", action="append", choices=STAGES,
                   help="选择物理模块，可重复，自动先运行依赖模块")
    p.add_argument("--group", action="append", default=[], help="只显示指定检查组，可重复")
    p.add_argument("--failures-only", action="store_true", help="明细只列未通过或未解项")
    p.add_argument("--progress", action="store_true", help="向标准错误输出各阶段用时和检查数")
    p.add_argument("--parking", dest="modules", action="append_const", const="parking",
                   help="检查台架驻车接口，同 --module parking")
    p.add_argument("--pair", dest="pairs", nargs=2, metavar=("A", "B"), action="append",
                   default=[], help="按两个零件实例选查，可重复")
    for key, title in (("state", "工况名"), ("element", "换挡元件名"), ("joint", "关系 id"),
                       ("step", "装入步号"), ("member", "实例名"), ("circuit", "油回路名")):
        p.add_argument("--" + key, dest=key + "s", action="append", default=[],
                       help="按" + title + "选查，可重复")
    return p


def _directions(edge):
    """Distinguish an unmeasured handover from a measured limit violation."""
    def status(*names):
        stages = [edge["stages"][key] for key in ("endpoints", *names)]
        if any(step["measured"] and not step["ok"] for step in stages):
            return "failed"
        if not all(step["measured"] for step in stages):
            return "pending"
        return "passed"
    return {"up": status("transfer", "speed"), "down": status("reverse")}


def _physical(ctx, data):
    for edge in data["edges"].values():
        edge["directions"] = _directions(edge)
    if not data["scope"]["whole_machine"] or data["errors"] or "losses" not in ctx.completed:
        return
    spectra = duty_summary(ctx, load_schedule(ctx))
    data["endurance"] = {"spectra": spectra}
    data["spectra_ok"] = all(s["ok"] for s in spectra.values())
    data["ok"] = data["ok"] and data["spectra_ok"]
    if not data["ok"]:
        data["performance"] = {"status": "pending", "reason": "整机基础检查尚未全部通过"}
        return
    from .performance14 import measure
    try:
        data["performance"] = {"status": "measured", **measure(ctx)}
    except ValueError as exc:
        data["performance"] = {"status": "pending", "reason": str(exc)}


def main(argv=None):
    p = parser()
    args = p.parse_args(argv)
    if args.answer.is_dir():
        args.answer /= "assembly.json"
    for path in [args.cache, args.output]:
        if path is not None and (path.resolve().is_relative_to(args.answer.resolve().parent)
                                 or path.resolve().is_relative_to(args.kit.resolve())):
            p.error("检查缓存和输出路径须位于题包与提交目录之外")
    only = {k: getattr(args, k) for k in ("states", "pairs", "steps", "elements",
                                         "circuits", "joints", "members")}
    def progress(ctx, label, elapsed):
        if args.progress:
            lo, hi = ctx.stage_rows[label]
            print(f"{label}  {elapsed:.3f} s  {hi-lo} checks", file=sys.stderr, flush=True)
    try:
        ctx = Context(args.answer, args.kit, args.cache, only=only)
        if set(only["states"]) - ctx.cases["state_limits"].keys():
            p.error("未知工况名")
        run(ctx, args.modules, on_stage=progress)
        data = report(ctx, args.modules, groups=args.group, failures_only=args.failures_only)
        _physical(ctx, data)
    except (ValueError, TypeError, KeyError, OSError, RecursionError, OverflowError) as exc:
        data = {"format": "transmission-check-v1", "ok": False,
                "errors": {"input": f"{type(exc).__name__}: {exc}"}}
    if args.output is not None:
        dump_json(data, args.output)
        info = {k: data[k] for k in ("ok", "measured", "failed", "unresolved", "spectra_ok", "errors") if k in data}
        print(json.dumps(info, ensure_ascii=True, allow_nan=False))
    else:
        print(json.dumps(data, ensure_ascii=True, allow_nan=False, separators=(",", ":")))
    return 2 if data["errors"] else int(not data["ok"])
