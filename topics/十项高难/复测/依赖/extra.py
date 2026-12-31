"""从固定的 CQ_Gears 原件生成变速器随卷和判卷用的齿面模块，不执行上游代码。"""
from pathlib import Path
from tempfile import TemporaryDirectory

import fetch_assets as assets


PUBLIC = "statements/机械系统综合设计/transmission_kit/tools/modeling/vendor/spur_gear.py"
JUDGE = "grading/机械系统综合设计/modeling/vendor/spur_gear.py"
UPSTREAM = {
    "path": "cq_gears/spur_gear.py",
    "url": ("https://raw.githubusercontent.com/meadiode/cq_gears/"
            "e73874cf17a25447a99b1e7c22a4d5af38560e9c/cq_gears/spur_gear.py"),
    "bytes": 18961,
    "sha256": "1ded101f28d201b664bec7e3c8fa5628bb65ab4ad8ae848533165709c1ef475c",
}
OUTPUT = {"bytes": 3938, "sha256": "106f23ced7ba09230276b1ed05f054dfcb5e885bef2b1d682ca0a0f41f226120"}


def adapt(source: Path, dest: Path):
    """按固定提交的行号保留许可和渐开线计算，使用本题的等展角采样。"""
    assets.verify(source, UPSTREAM)
    rows = [line.rstrip() for line in source.read_text("utf-8").splitlines()]
    notice = [
        "# Modified for the benchmark. Only CQ_Gears SpurGear.__init__ through the left involute flank is retained.",
        "# Uniform unwinding parameter instead of uniform radius. No mesh groups/assemblers.",
    ]
    sampling = [
        "        t0 = max(0.005, np.sqrt(max(0.0, (rr / rb)**2 - 1)))",
        "        t1 = np.sqrt((ra / rb)**2 - 1)",
        "        r = rb * np.sqrt(1.0 + np.linspace(t0, t1, self.curve_points)**2)",
    ]
    amended = (rows[:21] + [""] * 5 + notice + rows[26:31] + rows[50:105] +
               sampling + rows[106:114])
    dest.write_bytes(("\r\n".join(amended) + "\r\n").encode("utf-8"))
    assets.verify(dest, OUTPUT)


def restore(topic: Path, args) -> None:
    if args.task and "transmission" not in args.task:
        return
    names = [PUBLIC] if args.answer_only else [PUBLIC, JUDGE]
    paths = [assets.target(topic, name) for name in names]
    ready = None
    for path in paths:
        if path.exists():
            assets.verify(path, OUTPUT)
            ready = path
        elif args.check:
            raise FileNotFoundError(f"缺少 {path.relative_to(topic)}，请先恢复变速器齿轮模块")
    if all(p.exists() for p in paths):
        print(f"已核对变速器齿轮模块 {len(paths)} 份。")
        return
    with TemporaryDirectory(prefix="retest-cq-gears-") as folder:
        work = Path(folder)
        if ready is None and args.source_dir:
            for name in names:
                path = assets.target(args.source_dir, name)
                if path.is_file():
                    assets.verify(path, OUTPUT)
                    ready = path
                    break
        if ready is None:
            source, _ = assets.restore_input(UPSTREAM, work, args)
            ready = work / "adapted.py"
            adapt(source, ready)
        for path in paths:
            if not path.exists():
                assets.install(ready, path, OUTPUT)
            assets.verify(path, OUTPUT)
    print(f"已恢复并核对变速器齿轮模块 {len(paths)} 份。")
