"""用固定工作量的成对计时选择作答核组。只读 JSON，不执行负载或改分。"""

import argparse
import json
import math
import statistics
from pathlib import Path


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"JSON 键重复：{key}")
        obj[key] = value
    return obj


def name(value, field):
    if not isinstance(value, str) or not value.strip() or value != value.strip():
        raise ValueError(f"{field} 需要无首尾空格的非空名称")
    return value


def positive(value):
    return type(value) in (int, float) and math.isfinite(value) and value > 0


def seconds(samples, label):
    if not isinstance(samples, list) or len(samples) < 3 or not all(map(positive, samples)):
        raise ValueError(f"{label} 至少需要 3 次完整计时，每次为正的有限秒数")
    return statistics.median(samples)


def check_rows(rows, label, ids):
    if not isinstance(rows, list) or not rows:
        raise ValueError(f"{label} 需要至少一个独立样例")
    for row in rows:
        if not isinstance(row, dict) or row.keys() - {"id", "reference_s", "local_s", "block", "count"}:
            raise ValueError(f"{label} 样例格式错误或含未知字段")
        key = name(row.get("id"), "id")
        if key in ids:
            raise ValueError(f"样例 {key} 重复，校准与验证需要独立输入")
        ids.add(key)
        if "block" in row:
            name(row["block"], "block")
        count = row.get("count", 1)
        if type(count) is not int or count < 1:
            raise ValueError(f"{key} 的 count 需要正整数")
        if not isinstance(row.get("local_s"), dict) or not row["local_s"]:
            raise ValueError(f"{key} 缺少本地核组计时")
        for group in row["local_s"]:
            name(group, "核组")


def duration(reference, local):
    if not all(map(positive, (reference, local, reference / local, local / reference))):
        raise ValueError("计时或倍率超出计算范围")
    return {"reference_s": reference, "local_s": local, "r": reference / local, "K": local / reference}


def evaluate(rows, group):
    cases, blocks = {}, {}
    for row in rows:
        key = row["id"]
        ref = seconds(row.get("reference_s"), f"{key} 参考机")
        local = seconds(row["local_s"].get(group), f"{key} 核组 {group}")
        cases[key] = duration(ref, local)
        # 同一分支的 count 次调用依次执行，同一块的不同分支同时启动。
        count = row.get("count", 1)
        block = ("block", row["block"]) if "block" in row else ("single", key)
        blocks.setdefault(block, []).append((ref * count, local * count))

    def predict(aggregate):
        return duration(*(aggregate(i) for i in (0, 1)))

    branches = [pair for block in blocks.values() for pair in block]
    factors = [max(c["r"], c["K"]) for c in cases.values()]
    return {
        "group": group,
        "worst_factor": max(factors),
        "mean_abs_log": math.fsum(map(math.log, factors)) / len(factors),
        "cases": cases,
        "serial": predict(lambda i: math.fsum(p[i] for p in branches)),
        "overlap": predict(lambda i: max(p[i] for p in branches)),
        "by_block": predict(lambda i: math.fsum(max(p[i] for p in b) for b in blocks.values())),
    }


def calibrate(data):
    if not isinstance(data, dict) or set(data) != {"kind", "reference", "calibration", "validation"}:
        raise ValueError("输入须包含且仅包含 kind、reference、calibration、validation")
    if data["kind"] not in ("example", "measured"):
        raise ValueError("kind 只能是 example 或 measured")
    name(data["reference"], "reference")
    train, validation = data["calibration"], data["validation"]
    ids = set()
    check_rows(train, "calibration", ids)
    groups = train[0]["local_s"].keys()
    if any(row["local_s"].keys() != groups for row in train):
        raise ValueError("所有校准样例须有相同的候选核组，不能跳过缺测样例")
    ranking = sorted((evaluate(train, g) for g in groups),
                     key=lambda a: (a["worst_factor"], a["mean_abs_log"], a["group"]))
    closest = ranking[0]["group"]
    check_rows(validation, "validation", ids)
    for row in validation:
        if row["local_s"].keys() - groups:
            raise ValueError(f"{row['id']} 含未参与校准的核组")
        for group, values in row["local_s"].items():
            if group != closest:
                seconds(values, f"{row['id']} 核组 {group}")
    # 验证计时不参与选组。即使偏差很大，也不使用同一份验证样例重选。
    return {
        "kind": data["kind"],
        "reference": data["reference"],
        "closest_group": closest,
        "ranking": ranking,
        "validation": evaluate(validation, closest),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="计时数据 JSON，格式见 example.json")
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)
        result = calibrate(data)
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, ValueError, ArithmeticError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
