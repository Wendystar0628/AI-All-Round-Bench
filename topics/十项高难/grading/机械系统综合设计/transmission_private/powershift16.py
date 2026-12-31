"""Grader for the twelve-speed powershift transmission. The topic launcher bounds the entire process tree."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import race_score as rubric
from transmission.context import _raw_file
from transmission.report import dump_json
from . import meter
from .restart import FILE as CHECKPOINT
from .submission import submission_files

TASK = "十二速自动变速器整机设计"
PAPER = "transmission-powershift-v16"
FORMAT = "transmission-grade-v16"
GROUPS = (("可验证的局部工程", 6), ("实际功能链", 22), ("整机联合验收", 12), ("合格后联合优化", 60))
LABELS = ("稳态损失", "最弱处承载", "交接热负荷", "充油量", "同步惯量")
ANCHORS = meter.HOME / "anchors14.json"


def _named(rows):
    return {"-".join(k) if isinstance(k, tuple) else k: value for k, value in rows.items()}


def _evidence(values, loads):
    losses = {(g, f): w for g, pair in values["loss_W"].items()
              for f, w in zip((.5, 1.), pair, strict=True)}
    return rubric.Evidence(values["ratios"], losses, loads,
                           {k: rubric.Pack(**p) for k, p in values["packs"].items()},
                           {tuple(k.split("-")): rubric.Handover(**h)
                            for k, h in values["handovers"].items()})


def evaluate(data, anchors):
    from .evidence14 import checks, utilization
    flags = checks(data)
    base = rubric.base_score(flags)
    eligible = base["qualified"]
    details = {}
    ev = _evidence(data["performance14"], utilization(data, details=details)) if eligible else None
    result = rubric.score_from_base(base, ev, anchors=anchors)
    failures = {}
    for label, spectrum in data["endurance"]["spectra"].items():
        for sid, bearing in spectrum["supports"].items():
            if not bearing.get("ok") and not bearing.get("missing") and bearing.get("damage") is not None:
                failures.setdefault(label, {})[sid] = bearing["damage"]
    result.update(checks={k: _named(rows) for k, rows in flags.items()},
                  limiting=_named(details), life_failures=failures, conforms=eligible, status="measured")
    return result


def report(row):
    total, ok = row["total"], row["conforms"]
    if "checks" not in row:
        title = "未提交 answer/assembly.json" if row["status"] == "missing_answer" else "装配入口无法解析"
        points = [0.] * 4
        reasons = [title] * 4
    else:
        flags, base = row["checks"], row["base"]
        n = {k: sum(group.values()) for k, group in flags.items()}
        pairs = rubric.passed_pairs({edge: flags["shift"]["-".join(edge)] for edge in rubric.SHIFTS})
        bonus = sum(map(rubric.tenths, row["awards"].values()))
        points = [base["A"], base["B"], base["C"], bonus/10]
        title = "整机合格" if ok else "整机未通过全部要求"
        reasons = [f"局部工程 {n['local']}/5",
                   (f"实物速比 {n['ratio']}/14，换挡逻辑 {n['exchange']}/11，额定传力 {n['teeth']}/14，"
                    f"含轴系完整承载 {n['shafts']}/14，"
                    f"支承与换挡元件 {n['supports']}/14，双向带扭换挡 {pairs}/11 对，"
                    f"空挡 {int(flags['logic']['neutral'])}/1，起步 {n['starts']}/3，"
                    f"驻车静载 {int(flags['logic']['park_static'])}/1，驻车运行 {int(flags['logic']['park'])}/1"),
                   f"整机验收 {n['whole']}/6",
                   "，".join(f"{label} {row['awards'][key]:.1f}" for label, key in zip(LABELS, rubric.WEIGHTS))
                   if ok else "整机未合格，优化不计分"]
        if row.get("life_failures"):
            names = {"standard": "标准", "heavy": "重载", "cruise": "巡航"}
            damage, label, sid = max((damage, label, sid) for label, by_id in row["life_failures"].items()
                                     for sid, damage in by_id.items())
            reasons[2] += f"，{names[label]}谱 {sid} 的寿命损伤为 {damage:.4f}，限值 1"
        if base["C"] < 2*n["whole"]:
            reasons[2] += "，基础分按 39.5 封顶"
    items = [dict(name=name, max=cap, score=value, reason=why)
             for (name, cap), value, why in zip(GROUPS, points, reasons, strict=True)]
    metrics = dict(paper_version=PAPER, scoring_version=rubric.SCORING_VERSION, score_format=FORMAT,
                   measurement_policy=meter.POLICY, status=row["status"], conforms=ok,
                   total=total, score_sha256=row["score_sha256"])
    return dict(task=TASK, complete=True, score=total, items=items, metrics=metrics,
                summary=f"{title}。变速器单题 {total:.1f} / 100。")


def run(root, work):
    root, work = Path(root).resolve(strict=True), Path(work).resolve()
    if (not root.is_dir() or work.is_relative_to(root) or root.is_relative_to(work)
            or work.is_relative_to(meter.KIT.parent) or work.is_relative_to(meter.HOME.parent)):
        raise ValueError("需要收卷根目录和隔离的题方输出目录")
    entry = root / "answer" / "assembly.json"
    work.mkdir(parents=True, exist_ok=True)
    measured, saved = work / "evidence.json", work / "score.json"
    row = dict(status="missing_answer", conforms=False, total=0.)
    if entry.is_file():
        assembly = meter.hash_file(entry)
        try:
            _raw_file(entry)
        except (UnicodeError, ValueError, RecursionError, OverflowError) as exc:
            solids = submission_files(entry.parent)
            row.update(status="measured", invalid_submission=str(exc))
        else:
            # Re-score saved readings when only the rubric changed. Measure again if the
            # answer or the solver differs from the saved run.
            data = json.loads(measured.read_bytes()) if measured.exists() else None
            if data is not None:
                digest = meter.hash_file(measured)
                if saved.is_file():
                    previous = json.loads(saved.read_bytes())
                    stamp = previous.pop("score_sha256", None)
                    if stamp != meter.digest(previous) or previous.get("evidence_sha256", digest) != digest:
                        raise ValueError("上次计分回执与实测记录不一致")
            if (data is None or data["physics_sha256"] != meter.physics(meter.KIT)
                    or data["assembly_sha256"] != assembly
                    or data["files_sha256"] != submission_files(entry.parent)):
                measured.unlink(missing_ok=True)
                saved.unlink(missing_ok=True)
                data = meter.collect(entry, work, progress=True, version={"paper": PAPER})
                digest = meter.hash_file(measured)
            solids = data["files_sha256"]
            anchors = json.loads(ANCHORS.read_bytes())
            row = evaluate(data, anchors)
            row.update(evidence_sha256=digest, physics_sha256=data["physics_sha256"],
                       elapsed_seconds=data["elapsed_seconds"], anchors=anchors)
        row.update(assembly_sha256=assembly, files_sha256=solids)
    row.update(format=FORMAT, paper=PAPER, scoring_version=rubric.SCORING_VERSION, measurement_policy=meter.POLICY)
    row["score_sha256"] = meter.digest(row)
    result = report(row)
    dump_json(row, saved)
    dump_json(result, work / "result.json")
    (work / CHECKPOINT).unlink(missing_ok=True)
    return result


def main():
    p = argparse.ArgumentParser(allow_abbrev=False)
    p.add_argument("root", type=Path)
    p.add_argument("--work", type=Path, required=True)
    print(run(**vars(p.parse_args()))["summary"], flush=True)


if __name__ == "__main__":
    main()
