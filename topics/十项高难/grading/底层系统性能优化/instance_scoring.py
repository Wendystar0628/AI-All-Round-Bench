"""逐例计分与标定共用的计量函数。输入清单与权重独立于答卷进度。"""
from math import fsum, isclose
from statistics import median

from scoring import RELEASE, WEIGHTS, VERSIONS, check, positive

Q_COUNTS = dict(G=4, P=2, C=3, M=2, S=2)
A_FAMILIES = dict(C="AMTD", R="NDPTV", L="PNTM", U="PVNT", M="NDVT")
STAGE_NS = 120_000_000_000
EDGE_NS = 2_000_000_000


def names(task, stage, edges=False):
    if task == "qemu":
        return [stage+str(i+1) for i in range(Q_COUNTS[stage])]
    check(task == "array", "分题不存在")
    ids = [stage+str(i) for i in range(len(A_FAMILIES[stage]))]
    return ids + ([stage+"E"] if edges else [])


def weights(task, stage):
    """分题原分；各指标的分母在开卷前固定，边界案无份额。"""
    ids = names(task, stage)
    table = {i: {} for i in ids}
    for key, total in WEIGHTS[task][stage].items():
        if key == "storage":
            # 对 C/U/M，所有非噪声族在各自场内各出现一次。
            units = [int(f != "N") for f in A_FAMILIES[stage]]
        elif task == "array" and stage == "M":
            units = [1, 1, 2, 2]
        else:
            units = [1]*len(ids)
        for i, n in zip(ids, units, strict=True):
            if n:
                table[i][key] = total*n/sum(units)
    return table


def time_limits(task, stage):
    """只用公开工作量分配硬限。原版实测和答卷表现均不参与分配。"""
    ids = names(task, stage)
    if task == "qemu":
        return dict.fromkeys(ids, STAGE_NS // len(ids))
    from array_cases.spec import inventory
    from array_grade import limits
    encoding = {m["id"]: limits(m)[2] for m in inventory("formal", "full")
                if m["stage"] == stage and not m["edge"]}
    check(list(encoding) == ids, "主案编码预算清单不完整")
    shared = (STAGE_NS - EDGE_NS - sum(encoding.values())) // len(ids)
    check(shared > 0, "本场编码上限之和未留下读写预算")
    caps = {i: encoding[i] + shared for i in ids}
    caps[stage+"E"] = EDGE_NS
    return caps


def check_headroom(task, stage, observations):
    """开发验收单向检查。即使不通过，也不根据测量记录改动截止时间。"""
    caps = time_limits(task, stage)
    check(caps.keys() == observations.keys(), "时限观测不完整")
    for i, readings in observations.items():
        check(readings and all(type(v) is int and v > 0 for v in readings), "时限样本无效")
        check(max(readings)*5 <= caps[i]*4,
              f"{task}/{i} 的固定时限未留下 25% 余量，请复核工作量与观测条件")


def raw_costs(task, stage, row, r=None):
    """原版、理论和正式记录共同使用的成本单位。"""
    if task == "qemu":
        x = row["rounds_ns"]
        check(len(x) == (8 if stage == "S" else 1), "工作轮数不符")
        active = sum(positive(t) for t in x)
        whole = positive(row["boot_ns"]) + active + positive(row["shutdown_ns"])
        check(row.get("elapsed_ns", whole) == whole, "整机计时不守恒")
        v = dict(time=whole, peak=positive(row.get("extra_bytes", row.get("peak"))))
        if stage == "S":
            check(len(r) == 8, "压力场缺少原版轮时")
            from qemu_grade import work_cost
            v["work"] = work_cost(x, r)
        elif stage != "C":
            v["work"] = active
        return v
    values = {}
    for key in weights(task, stage)[row["id"]]:
        if key == "storage":
            values[key] = positive(row["max_bytes"])/positive(row["raw_bytes"])
        else:
            values[key] = positive(row["values"][key]["samples"])
    return values


def row_index(task, stage, record, *, calibration=False):
    check(record["task"] == task and record["stage"] == stage and
          record["status"] in (("valid",) if calibration else ("valid", "partial")),
          f"{task}/{stage} 记录不符")
    check(all(record.get(k) == v for k, v in VERSIONS.items()), "计量记录的版本不符")
    cases = record["cases"]
    check([row["id"] for row in cases] == names(task, stage, True), "实例清单或次序不符")
    for row in cases:
        if task == "array":
            check(row["edge"] == row["id"].endswith("E"), "边界案身份不符")
        status = row.get("status", "valid" if calibration else None)
        check(status == "valid" or (status == "invalid" and record["status"] == "partial"
              and row.get("reason")), f"{row['id']} 未取得有效裁决")
    return {row["id"]: row for row in cases}


def fit(task, stage, samples, targets, sources):
    """接收每个案例的同条件原版观测列表，保留原始数值以备复算。"""
    table = weights(task, stage)
    check(samples.keys() == table.keys() == targets.keys() == sources.keys(), "原版或理论清单不完整")
    cases = {}
    bad = []
    for i in table:
        r = None
        if task == "qemu" and stage == "S":
            r = [median(v) for v in zip(*(a["rounds_ns"] for a in samples[i]), strict=True)]
        seen = [raw_costs(task, stage, a, r) for a in samples[i]]
        goals = raw_costs(task, stage, targets[i], r) if task == "qemu" else targets[i]
        check(len(seen) and seen[0].keys() == goals.keys(), f"{i} 计量项与理论项不符")
        cells = {}
        for k, e in goals.items():
            obs = [positive(a[k]) for a in seen]
            t = median(obs)
            if positive(e) >= t:
                bad.append(f"{i}/{k} T={t:g} E={e:g}")
            cells[k] = dict(T=t, E=e, observations=obs)
        cases[i] = dict(source=sources[i], costs=cells, reference_ns=r)
    check(not bad, "以下目标未优于原版，禁止冻结：" + "，".join(bad))
    params = dict(instances=cases, **VERSIONS)
    validate(task, stage, params)
    return params


def validate(task, stage, params):
    check(all(params.get(k) == v for k,v in VERSIONS.items()), "逐例标定与本题不符")
    table = weights(task, stage)
    cases = params["instances"]
    check(cases.keys() == table.keys(), f"{task}/{stage} 标定案例数不符")
    for i, row in cases.items():
        allowed = ("baseline",) if task == "qemu" else ("Smax", "P")
        check(row["source"] in allowed, f"{i} 原版来源错误")
        keys = set(table[i])
        if task == "qemu" and stage != "C":
            keys.add("work")
        r = row["reference_ns"]
        if task == "qemu" and stage == "S":
            check(len(r) == 8 and all(positive(t) for t in r), "S 轮时标定有误")
        else:
            check(r is None, f"{i} 非压力场不能配置轮权")
        check(row["costs"].keys() == keys, f"{i} 缺少标定")
        for key, cell in row["costs"].items():
            obs = [positive(v) for v in cell["observations"]]
            check(obs and median(obs) == cell["T"] and positive(cell["E"]) < cell["T"],
                  f"{i}/{key} 端点不成立")
        if task == "qemu" and stage in ("G","P","M"):
            # 单轮的工作段是全程的真子区间。S 的加权成本则可能大于墙钟。
            wall, active = (row["costs"][k] for k in ("time", "work"))
            check(wall["E"] > active["E"] and
                  all(w > a for w,a in zip(wall["observations"], active["observations"], strict=True)),
                  f"{i} 全程必须包含工作、启动与收尾")


def calculate(task, stage, record, params):
    validate(task, stage, params)
    rows = row_index(task, stage, record)
    from live_pairs import POLICY, check_series, comparison
    policy = params.get("comparison")
    check(record.get("comparison") == policy == POLICY, "本轮记录与计量策略不符")
    for row in rows.values():
        if row.get("edge"):
            check_series(task,stage,row)
    detail = {}
    totals = {}
    for i, shares in weights(task, stage).items():
        row = rows[i]
        valid = row["status"] == "valid"
        cfg = params["instances"][i]
        measurements, rounds = comparison(task,stage,row,cfg)
        subtotals = {}
        for k, share in shares.items():
            if not valid:
                subtotals[k] = dict(weight=share,points=0.,full=False,p=0.)
                totals.setdefault(k,[]).append((share,0.,0.,0.))
                continue
            group = [measurements[k]]
            if k == "time" and "work" in measurements:
                group.append(measurements["work"])
            p = min(q["p"] for q in group)
            points = share*p
            subtotals[k] = dict(weight=share, points=points, full=p == 1, p=p)
            limits = (None, None) if any(q["low"] is None for q in group) else (
                share*min(q["low"] for q in group), share*min(q["high"] for q in group))
            totals.setdefault(k, []).append((share, points, *limits))
        detail[i] = dict(status=row["status"], source=cfg["source"], costs=measurements,
                         reference_ns=rounds, comparison=policy,
                         metrics=subtotals, points=fsum(m["points"] for m in subtotals.values()))
    summary = {}
    for k, parts in totals.items():
        w, score = fsum(v[0] for v in parts), fsum(v[1] for v in parts)
        if any(v[2] is None for v in parts):
            band = dict(estimated=False,low=None,high=None)
        else:
            band = dict(estimated=True,low=fsum(v[2] for v in parts),high=fsum(v[3] for v in parts))
        expected = WEIGHTS[task][stage][k]
        check(isclose(w, expected), f"{stage}/{k} 权重不守恒")
        summary[k] = dict(weight=expected, points=min(score,expected),
                          sensitivity=band, full=all(v[0]==v[1] for v in parts))
    points = fsum(m["points"] for m in summary.values())
    return dict(RELEASE, task=task, stage=stage, metrics=summary, instances=detail, points=points)
