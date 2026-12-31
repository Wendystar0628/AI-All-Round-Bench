"""输入格式和临场评分。只按当次完整实例结算。"""
from math import fsum, isfinite, log1p, nextafter

VERSION = "extreme-opt-2-v2"
SCORING_VERSION = 7
# 已封存的输入、体积预算和原始计量保留制作版本，禁止将旧观测改写为新评分。
VERSIONS = {"paper_version": VERSION, "scoring_version": 6}
RELEASE = {"paper_version": VERSION, "scoring_version": SCORING_VERSION}
TIME_POWER = 1.5
NAMES = {"qemu": "跨架构整机模拟优化", "array": "高维数据无损压缩与读写优化"}
ARRAY_KEYS = ("storage", "gather", "slice", "full", "encode", "commit", "peak", "tail")
TIMES = {"time", "gather", "slice", "full", "encode", "commit"}
WEIGHTS = {
    # 这里用分题百分制，最终在 paper 中折半一次。
    "qemu": {s: {"time": w, "peak": 2} for s, w in zip("GPCMS", (24, 18, 10, 18, 20))},
    "array": {s: {k: w for k, w in zip(ARRAY_KEYS, row, strict=True) if w} for s, row in {
        "C": (20, 0, 0, 0, 0, 0, 0, 0),
        "R": (0, 8, 8, 4, 0, 0, 0, 0),
        "L": (0, 2, 2, 2, 4, 4, 4, 2),
        "U": (2, 2, 2, 2, 0, 8, 0, 4),
        "M": (2, 2, 2, 2, 2, 6, 2, 2),
    }.items()},
}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def positive(x, minimum=0):
    check(type(x) in (int, float) and isfinite(x) and x > minimum,
          f"缺失、非有限或过低的读数 {x!r}")
    return x


def progress(x, T, E):
    """峰值和压缩体积以成本倒数的增量计分。"""
    positive(x)
    if x >= T:
        return 0.0
    if x <= E:
        return 1.0
    # 两因子都在 (0,1)，各自随 x 增大而不增。端点只由原始成本决定。
    p = (E/x) * ((T-x)/(T-E))
    return min(nextafter(1., 0.), max(nextafter(0., 1.), p))


def time_progress(x, T, E):
    """按对数加速进度给分，端点先用未舍入的成本判断。"""
    check(positive(E) < positive(T), "时间目标须优于原版")
    if positive(x) >= T:
        return 0.
    if x <= E:
        return 1.
    q = log1p((T-x)/x) / log1p((T-E)/E)
    return min(nextafter(1.,0.), max(nextafter(0.,1.), q**TIME_POWER))


def stage_score(task, stage, record, params):
    from instance_scoring import calculate
    return calculate(task,stage,record,params)


def pending_items(tasks):
    """仍会影响成绩的题方故障。已确认整题无效时无需补测该题的其余场次。"""
    faults = {}
    for task, report in tasks.items():
        if report["status"] == "invalid_task":
            continue
        if report["status"] == "pending":
            faults[task] = report["reason"]
        for stage, row in report.get("stages", {}).items():
            if row["status"] == "pending":
                faults[f"{task}/{stage}"] = row["reason"]
    return faults


def paper(tasks):
    """仅汇总已结案的分题。题方缺测不能折算成答卷零分。"""
    check(not pending_items(tasks), "裁判故障待补测，不能结算总分")
    raw, items = {}, []
    for name, title in NAMES.items():
        t = tasks[name]
        if t["status"] == "invalid_task":
            raw[name], reasons = 0, [t["reason"]]
        else:
            check(t["status"] == "done", f"{name} 尚未结案")
            check(set(t["stages"]) == WEIGHTS[name].keys(), "场次不全")
            points, reasons = [], []
            for s, row in t["stages"].items():
                status = row["status"]
                check(status in ("valid", "invalid", "partial"),
                      f"{name}/{s} 未取得有效裁决")
                got = 0 if status == "invalid" else row.get("points")
                check(type(got) in (float, int) and 0 <= got <= sum(WEIGHTS[name][s].values()), "场分越界")
                points.append(got)
                if row["status"] != "valid":
                    reasons.append(f"{s} 场折合 {got / 2:.4g} 分，{row.get('reason', '未通过')}")
            raw[name] = fsum(points)
        items.append({"name": title, "max": 50, "score": raw[name] / 2,
                      **({"reason": "。".join(reasons)} if reasons else {})})
    total = fsum(i["score"] for i in items)
    return {"complete": True, "task": "底层系统性能优化", "items": items, "score": total,
            "metrics": {**raw, "total": total, **RELEASE}}


def paper_sensitivity(tasks):
    """仅在 paper 确认结案后汇总同向扰动，供私有诊断。不能当作置信区间。"""
    check(not pending_items(tasks), "裁判故障待补测，不能汇总")
    if any(m["sensitivity"].get("estimated") is False
           for task in tasks.values() if task["status"] != "invalid_task"
           for stage in task["stages"].values() if stage["status"] in ("valid", "partial")
           for m in stage["metrics"].values()):
        return {"estimated": False, "low": None, "high": None,
                "reason": "缺少同条件重复观测，未估计运行间波动"}
    def total(side):
        halves = []
        for task in tasks.values():
            if task["status"] == "invalid_task":
                continue
            valid = (s for s in task["stages"].values() if s["status"] in ("valid", "partial"))
            points = [fsum(m["sensitivity"][side] for m in s["metrics"].values()) for s in valid]
            halves.append(fsum(points) / 2)
        return fsum(halves)
    return {"low": total("low"), "high": total("high")}
