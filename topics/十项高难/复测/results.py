"""生成外部复测空表或本机报告。只读取专题清单和指定的本地表，不执行裁判。"""

import argparse
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import json
from pathlib import Path
import re


MANIFEST = Path(__file__).resolve().parents[1] / "专题.json"
STATUS = {"not_run": "未测", "pending": "技术未决", "measured": "本机实测", "diagnostic": "仅诊断"}
COMPARISON = {"unknown": "未验证", "different": "条件不同", "verified": "已核对"}
IDENTITY = ("release", "model", "effort", "run")


def unique(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"重复字段 {key}")
        obj[key] = value
    return obj


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)


def template(manifest):
    tasks = manifest["tasks"]
    if (manifest["id"] != "decathlonhard"
            or manifest["evaluation"]["scoring"]["method"] != "weighted_mean"
            or len(tasks) != 10 or len({t["key"] for t in tasks}) != 10
            or any(t["weight"] != 10 for t in tasks)):
        raise ValueError("清单与当前十题等权规则不符，请核对发布版")
    rows = {}
    for t in tasks:
        rows[t["key"]] = dict(
            paper_version=t.get("paper_version"), scoring_version=t.get("scoring_version"),
            status="not_run", score=None, evidence="", answer_diff="", grading_diff="",
            comparison="unknown", comparison_evidence="",
        )
    return dict(schema=1, **dict.fromkeys(IDENTITY, ""), tasks=rows)


def cell(value):
    if value is None:
        return "—"
    return " ".join(str(value).split()).replace("|", "／") or "—"


def validate(key, row, expected):
    if not isinstance(row, dict) or row.keys() != expected.keys():
        raise ValueError(f"{key} 字段与空表不同")
    for field in ("paper_version", "scoring_version"):
        if type(row[field]) is not type(expected[field]) or row[field] != expected[field]:
            raise ValueError(f"{key} 的题目或计分依据与清单不符")
    for field in ("status", "comparison", "answer_diff", "grading_diff", "evidence", "comparison_evidence"):
        if not isinstance(row[field], str):
            raise ValueError(f"{key} 的 {field} 应为文本")
    state, score = row["status"], row["score"]
    if state not in STATUS or row["comparison"] not in COMPARISON:
        raise ValueError(f"{key} 状态或对照标记无效")
    if state != "not_run" and not row["evidence"].strip():
        raise ValueError(f"{key} 缺少回执或诊断记录位置")
    if state != "measured":
        if score is not None or row["comparison"] != "unknown":
            raise ValueError(f"{key} 未取得本机实测分，score 须为 null，comparison 须为 unknown")
        return
    if type(score) not in (int, float) or not 0 <= score <= 100:
        raise ValueError(f"{key} 缺少 0 到 100 的有效本机实测分")
    if not row["answer_diff"].strip() or not row["grading_diff"].strip():
        raise ValueError(f"{key} 须分别填写作答和评分条件差异")
    if row["comparison"] == "verified" and not row["comparison_evidence"].strip():
        raise ValueError(f"{key} 缺少题目和条件核对证据")


def compare(manifest, data, keys, reference):
    """用发布版型号明细中的显示分对照。历史明细不含完整卷号，需人工核对版本。"""
    raw = reference.read_bytes()
    page = raw.decode("utf-8-sig")
    heading = re.search(r"^# (.+)$", page, re.M)
    overall = re.search(r"^- 总分：(\d+(?:\.\d+)?)（已出 10/10 题）", page, re.M)
    if not heading or not overall:
        raise ValueError("对照文件须为同版已出齐十题的型号明细，不能用暂计成绩或总榜")
    titles = {t.get("display_name", t.get("name", t["key"])): t["key"] for t in manifest["tasks"]}
    public = {}
    for line in page.splitlines():
        if not line.startswith("|"):
            continue
        fields = [s.strip() for s in line.split("|", 3)]
        if len(fields) != 4 or fields[1] not in titles:
            continue
        key = titles[fields[1]]
        if key in public or not re.fullmatch(r"\d+(?:\.\d+)?", fields[2]):
            raise ValueError(f"对照文件的 {key} 题分重复或缺失")
        public[key] = Decimal(fields[2])
    if (len(public) != 10 or max(public.values()) > 100 or Decimal(overall[1]) > 100):
        raise ValueError("对照文件的题名、题数或分数范围与本版不符")
    lines = ["", f"## 与 {cell(heading[1])} 的公开明细对照", "",
             f"文件 SHA-256 为 {hashlib.sha256(raw).hexdigest()}。",
             "仅列主持人核实同版且条件可比的题。差值按显示精度计算，正数表示本机较高。", "",
             "| 项目 | 本机 | 公开明细 | 差值 |", "|---|---:|---:|---:|"]
    valid = [k for k in keys if data["tasks"][k]["comparison"] == "verified"]
    if not valid:
        raise ValueError("所选范围还没有核实可比的题目，请先只报本机结果")
    for key in valid:
        local = Decimal(str(data["tasks"][key]["score"])).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        lines.append(f"| {key} | {local} | {public[key]} | {local-public[key]:+.2f} |")
    if len(valid) == 10:
        local = (sum(Decimal(str(data["tasks"][k]["score"])) for k in valid) / 10).quantize(
            Decimal("0.1"), rounding=ROUND_HALF_UP)
        base = Decimal(overall[1])
        lines.append(f"| 总分 | {local} | {base} | {local-base:+.1f} |")
    return lines


def report(manifest, data, task=None, reference=None):
    expected = template(manifest)
    if (not isinstance(data, dict) or data.keys() != expected.keys()
            or type(data["schema"]) is not int or data["schema"] != 1
            or not isinstance(data["tasks"], dict) or data["tasks"].keys() != expected["tasks"].keys()):
        raise ValueError("请保留 init 生成的结构和全部十个任务键")
    if any(not isinstance(data[field], str) for field in IDENTITY):
        raise ValueError("版本、型号、推理强度和批次须为文本")
    keys = [task] if task is not None else list(expected["tasks"])
    if task is not None and task not in expected["tasks"]:
        raise ValueError(f"未知任务键 {task}")
    lines = [
        "# 十项高难本机复测", "",
        " · ".join(cell(data[k]) for k in IDENTITY), "",
        "| 题目 | 状态 | 本机原分 | 作答差异 | 评分差异 | 回执或日志 | 对照 | 对照依据 |",
        "|---|---|---:|---|---|---|---|---|",
    ]
    scores = []
    for key in keys:
        row = data["tasks"][key]
        validate(key, row, expected["tasks"][key])
        if row["status"] == "measured":
            scores.append(Decimal(str(row["score"])))
        fields = (key, STATUS[row["status"]],
                  row["score"], row["answer_diff"], row["grading_diff"], row["evidence"],
                  COMPARISON[row["comparison"]], row["comparison_evidence"])
        lines.append("| " + " | ".join(map(cell, fields)) + " |")
    if scores and any(not data[field].strip() for field in IDENTITY):
        raise ValueError("有实测分时请填写 release、model、effort、run")
    lines.extend(["", f"本次列出 {len(keys)} 题，取得本机实测分 {len(scores)} 题。"])
    if len(scores) == 10:
        total = (sum(scores) / 10).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        lines.append(f"本机总分 **{total} / 100**。")
        if all(row["comparison"] == "verified" for row in data["tasks"].values()):
            lines.append("主持人已逐项标记核对，请按《结果记录》人工确认同一公开版本后对照。")
        elif reference is None:
            lines.append("存在条件不同或尚未验证的题目，仅报告本机结果。")
    if reference is not None:
        lines.extend(compare(manifest, data, keys, reference))
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("init", help="新建空表").add_argument("file", type=Path)
    show = commands.add_parser("report", help="输出本机 Markdown 报告")
    show.add_argument("file", type=Path)
    show.add_argument("--task", help="只列出指定任务键")
    show.add_argument("--reference", type=Path, help="已人工核实同版的公开型号明细 Markdown")
    show.add_argument("--out", type=Path, help="另存为新文件")
    args = parser.parse_args()
    try:
        manifest = load(MANIFEST)
        if args.action == "init":
            target = args.file
            text = json.dumps(template(manifest), ensure_ascii=False, indent=2) + "\n"
        else:
            target = args.out
            text = report(manifest, load(args.file), args.task, args.reference)
        if target is None:
            print(text, end="")
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("x", encoding="utf-8") as handle:
                handle.write(text)
    except (OSError, KeyError, TypeError, ValueError, ArithmeticError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
