"""Offline engineering viewer for assembled transmissions."""

from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile


def _finite(raw):
    if not math.isfinite(value := float(raw)):
        raise argparse.ArgumentTypeError("需要有限数值")
    return value


def _plane(raw):
    if raw is None:
        return None
    axis, value = raw
    if axis.upper() not in ("X", "Y", "Z"):
        raise ValueError("剖切轴应为 X、Y 或 Z")
    return axis.upper(), _finite(value)


def parser():
    p = argparse.ArgumentParser(
        prog="view.py",
        allow_abbrev=False,
        description="用真实装配几何、实测运动解和无损平衡生成 PNG 图纸。长度 mm，角度 °。",
    )
    p.add_argument("answer", type=Path, help="answer/assembly.json")
    p.add_argument("--kit", type=Path, default=Path("transmission_kit"), help="随题资料目录")
    p.add_argument("--cache", type=Path, default=Path("scratch/view"), help="独立缓存目录")
    files = p.add_mutually_exclusive_group(required=True)
    files.add_argument("--output", "-o", type=Path, help="图纸 PNG 路径")
    files.add_argument(
        "--batch", type=Path, help="由多组命令行参数数组组成的 JSON 文件，共享一次装配加载"
    )
    p.add_argument("--data", type=Path, help="另存图内测量值、位姿、图例与提示的 JSON 文件")
    p.add_argument("--width", type=int, help="输出宽度 900 至 3600 px，默认 1800，力矩图自动适配")
    group = p.add_argument_group("状态与位姿")
    group.add_argument("--state", type=str.upper, help="1 至 12、R1、R2、N 或 P。默认装配位")
    group.add_argument("--angle", type=_finite, default=0.0, help="驱动轴角增量（度）")
    group.add_argument(
        "--drive", choices=("input", "output"), default="input", help="N 挡可独立转输出轴"
    )
    group.add_argument("--progress", type=_finite, help="0 至 1，接合行程或装入路程比例")
    modes = p.add_argument_group("专项图，默认绘制整机").add_mutually_exclusive_group()
    modes.add_argument("--pair", metavar=("A", "B"), nargs=2, help="整件三维最近点和局部剖面")
    modes.add_argument("--joint", metavar="ID", help="指定配合面、间距及圆柱配合尺寸")
    modes.add_argument("--profile", metavar="ID", help="啮合或花键关系的实形齿廓")
    modes.add_argument("--step", metavar="ID", help="装入步骤，各级序号以点分隔")
    modes.add_argument("--element", metavar="NAME", help="片组、活塞、缸体与回位构件")
    modes.add_argument("--parking", action="store_true", help="仅显示驻车件、弹簧及输出锁止件")
    modes.add_argument("--circuit", metavar="NAME", help="流体域 STEP 和提交的通路投影")
    modes.add_argument(
        "--torque", action="store_true", help="状态实测传扭关系和转速矩阵，需 --state"
    )
    p.add_argument("--duty", action="store_true", help="传扭关系图采用运行谱载荷")
    p.add_argument("--hosts", action="store_true", help="油路图同时显示宿主")
    p.add_argument("--target", help="油路图仅标出指定终点的通路")
    group = p.add_argument_group("投影、剖切与筛选")
    section = group.add_mutually_exclusive_group()
    section.add_argument("--section", metavar=("AXIS", "MM"), nargs=2, help="截面法向轴及该轴上的坐标（mm）")
    section.add_argument(
        "--cut", metavar=("AXIS", "MM"), nargs=2, help="三维视图移除靠近观察者的一侧"
    )
    section.add_argument("--solid", action="store_true", help="片组改用三维视图")
    group.add_argument(
        "--camera",
        choices=("iso", "rear", "x", "y", "z", "nx", "ny", "nz"),
        default="iso",
        help="投影方向，详见 tools/README.md",
    )
    group.add_argument(
        "--center", metavar=("X", "Y", "Z"), type=_finite, nargs=3, help="视窗中心的整机坐标"
    )
    group.add_argument("--span", metavar="MM", type=_finite, help="局部视窗物理宽度")
    group.add_argument(
        "--color",
        choices=("instance", "group", "role", "body", "material", "speed"),
        help="着色依据，speed 按稳态转速倍率",
    )
    for flag, word in (("--show", "显示"), ("--hide", "隐藏")):
        group.add_argument(
            flag,
            metavar="SELECTOR",
            action="append",
            default=[],
            help=word
            + "实例名或 group:、role:、body:、standard:、material: 选择器，可重复，支持通配符",
        )
    return p


def validate(opt):
    if opt.answer.is_dir():
        opt.answer /= "assembly.json"
    opt.section = _plane(opt.section)
    opt.cut = _plane(opt.cut)
    if opt.width is not None and not 900 <= opt.width <= 3600:
        raise ValueError("--width 应在 900 至 3600 像素之间")
    if opt.span is not None and opt.span <= 0:
        raise ValueError("--span 必须为正数")
    if opt.color == "speed" and (not opt.state or opt.circuit):
        raise ValueError("转速着色需要选定机械状态，不能用于油路图")
    if opt.torque:
        if not opt.state:
            raise ValueError("传扭图需要指定 --state")
        if any(
            (
                opt.section,
                opt.cut,
                opt.solid,
                opt.center,
                opt.span,
                opt.color,
                opt.show,
                opt.hide,
                opt.camera != "iso",
                opt.angle,
                opt.progress is not None,
                opt.drive != "input",
            )
        ):
            raise ValueError("传扭关系图仅使用 --state、--duty 和图纸输出参数")
    if opt.duty and (not opt.torque or opt.state in ("N", "P")):
        raise ValueError("--duty 仅适用于动力挡的传扭关系图")
    if not opt.circuit and (opt.hosts or opt.target):
        raise ValueError("--hosts 和 --target 需要 --circuit")
    if opt.step and opt.state:
        raise ValueError("装入路径采用装配位，不能同时指定 --state")
    if opt.drive == "output" and opt.state != "N":
        raise ValueError("仅 N 挡可固定输入轴、转动输出轴")
    if opt.angle and not opt.state:
        raise ValueError("--angle 需要指定 --state")
    if opt.progress is None:
        opt.progress = 0.5 if opt.step else 1.0
    elif not opt.state and not opt.step:
        raise ValueError("--progress 需要 --state 或 --step")
    if not 0 <= opt.progress <= 1:
        raise ValueError("行程比例须在 0 至 1 之间")
    if opt.solid and not opt.element:
        raise ValueError("--solid 用于取消 --element 的默认剖面")
    if opt.output.suffix.lower() != ".png":
        raise ValueError("--output 需要 .png 文件")
    if opt.data and opt.data.suffix.lower() != ".json":
        raise ValueError("--data 需要 .json 文件")
    for path in (opt.output, opt.data, opt.cache):
        if path is None:
            continue
        if any(
            path.resolve().is_relative_to(d)
            for d in (opt.answer.resolve().parent, opt.kit.resolve())
        ):
            raise ValueError("图纸、数据和缓存须保存在 answer 和题包目录外")
    return opt


def render(ctx, opt):
    """Return (PIL image, JSON-compatible witness data) for a validated request."""
    from .context import clean
    from .runner import run
    from .view_prepare import prepare
    from .view_sheet import sheet_png

    if opt.state and opt.state not in ctx.cases["state_limits"]:
        raise ValueError("未知挡位 " + opt.state)
    run(ctx, modules=["kinematics" if opt.state else "springs"])
    if opt.torque:
        from .view_torque import torque_sheet

        image, data = torque_sheet(ctx, opt.state, opt.duty, opt.width)
    else:
        scene = prepare(ctx, opt)
        image = sheet_png(scene, opt.camera, opt.width or 1800)
        data = scene.export()
    return image, clean(dict(format="transmission-view/1", size_px=list(image.size), **data))


def _write(path, writer):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False) as f:
        temporary = Path(f.name)
    try:
        with temporary.open("wb") as f:
            writer(f)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def requests(p, args):
    """Validate all destinations before opening the expensive CAD context."""
    if not args.batch:
        return [validate(args)]
    defaults = p.parse_args([str(args.answer), "--batch", str(args.batch)])
    for field, value in vars(args).items():
        if field not in ("kit", "cache") and value != getattr(defaults, field):
            raise ValueError("批处理时请将各图的查看选项放在 JSON 数组内")
    jobs = json.loads(args.batch.read_text(encoding="utf-8-sig"))
    if not isinstance(jobs, list) or not jobs:
        raise ValueError("批处理文件需要非空数组")
    result = []
    used = {args.batch.resolve()}
    for i, row in enumerate(jobs, 1):
        if not isinstance(row, list) or not all(isinstance(token, str) for token in row):
            raise ValueError(f"批处理第 {i} 项需要命令行参数字符串数组")
        if any(
            token.split("=", 1)[0] in ("--batch", "--kit", "--cache", "--help", "-h")
            for token in row
        ):
            raise ValueError(f"批处理第 {i} 项不能指定题包、缓存、帮助或嵌套批处理")
        opt = validate(
            p.parse_args(
                [str(args.answer), "--kit", str(args.kit), "--cache", str(args.cache), *row]
            )
        )
        for destination in (opt.output, opt.data):
            if destination is None:
                continue
            if destination.resolve() in used:
                raise ValueError(f"批处理输出重复 {destination}")
            used.add(destination.resolve())
        result.append(opt)
    return result


def save(ctx, opt):
    from PIL.PngImagePlugin import PngInfo

    image, data = render(ctx, opt)
    payload = json.dumps(data, allow_nan=False, ensure_ascii=False, sort_keys=True, indent=2)
    info = PngInfo()
    info.add_itxt("transmission", payload, zip=True)
    _write(opt.output, lambda f: image.save(f, format="PNG", pnginfo=info))
    if opt.data:
        _write(opt.data, lambda f: f.write((payload + "\n").encode("utf-8")))
    print(f"{opt.output}  ({image.width} × {image.height})", flush=True)
    for warning in data.get("warnings", []):
        print("view.py · " + warning, file=sys.stderr)


def main(argv=None):
    p = parser()
    try:
        jobs = requests(p, p.parse_args(argv))
        from .context import Context

        first = jobs[0]
        ctx = Context(first.answer, first.kit, first.cache)
        status = 0
        for opt in jobs:
            try:
                save(ctx, opt)
            except Exception as exc:
                if len(jobs) == 1:
                    raise
                print(f"view.py · {opt.output} · {type(exc).__name__} · {exc}", file=sys.stderr)
                status = 2
        return status
    except KeyError as exc:
        print(f"view.py · 找不到指定的记录或字段 {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"view.py · {type(exc).__name__} · {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
