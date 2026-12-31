"""十二速动力换挡变速器计分。只接收题方测量与独立标定。"""
from dataclasses import dataclass
from math import floor, fsum, isfinite, tau


SCORING_VERSION = 19

# 挡位 -> (目标速比, 名义输入转速 rpm, 名义输入扭矩 N·m)
BENCH = {
    "1": (12.750, 1500, 1300), "2": (6.936, 1600, 1250),
    "3": (4.194, 1700, 1150), "4": (3.097, 1800, 1050),
    "5": (2.772, 1800, 950), "6": (1.792, 1800, 900),
    "7": (1.000, 1750, 850), "8": (0.910, 1700, 800),
    "9": (0.738, 1650, 750), "10": (0.673, 1600, 700),
    "11": (0.566, 1550, 650), "12": (0.527, 1500, 600),
    "R1": (-8.890, 1300, 900), "R2": (-4.689, 1400, 700),
}
DRIVES = tuple(BENCH)
PAIRS = tuple((str(i), str(i + 1)) for i in range(1, 12))
SHIFTS = tuple(edge for a, b in PAIRS for edge in ((a, b), (b, a)))
POINTS = {(g, f): n * t * f * tau / 60
          for g, (_, n, t) in BENCH.items() for f in (0.5, 1.0)}
CHECKS = {
    "local": ("gears", "mounts", "connections", "packs", "hydraulics"),
    "ratio": DRIVES,
    "exchange": PAIRS,
    "teeth": DRIVES,
    "shafts": DRIVES,
    "supports": DRIVES,
    "shift": SHIFTS,
    "logic": ("neutral", "park_static", "park"),
    "starts": ("1", "R1", "R2"),
    "acceptance": ("physical", "spectra"),
    "whole": ("interfaces", "assembly", "movement", "oil", "durability", "integrity"),
}
WEIGHTS = dict(loss_fraction=16, peak_utilization=16, heat_J_cm2=12,
               fill_cm3=8, inertia_kg_m2=8)


@dataclass(frozen=True)
class Pack:
    """有效摩擦面积为全部工作界面之和，活塞面积只计算受油净面积。"""
    active_mm2: float
    piston_mm2: float
    stroke_mm: float


@dataclass(frozen=True)
class Handover:
    high_only: str   # 较大速比挡独有的片组
    low_only: str    # 较小速比挡独有的片组
    inertia_kg_m2: float  # 固定输出转速下的内部等效同步惯量


@dataclass(frozen=True)
class Evidence:
    ratios: dict
    loss_W: dict
    utilization: dict  # 每个动力挡和每个有向交接的最大归一化利用率
    packs: dict
    handovers: dict


def _keys(data, expected):
    if not isinstance(data, dict) or data.keys() != set(expected):
        raise ValueError("测量集合缺项、多项或编号错误")


def _number(x, *, positive=False):
    if type(x) not in (int, float) or not isfinite(x) or x < 0 or (positive and x == 0):
        raise ValueError("实测量不在定义域")
    return x


def passed_pairs(shifts):
    """The two directions of one loaded handover share a single score."""
    return sum(shifts[a, b] and shifts[b, a] for a, b in PAIRS)


def tenths(points):
    """非负分值折成整数个 0.1 分，半格向上。"""
    return floor(points * 10 + .5)


def base_score(checks):
    _keys(checks, CHECKS)
    for group, names in CHECKS.items():
        _keys(checks[group], names)
        if any(type(x) is not bool for x in checks[group].values()):
            raise ValueError("未解项不等同于设计失败")
    for g in DRIVES:
        if (checks["teeth"][g] or checks["supports"][g]) and not checks["ratio"][g]:
            raise ValueError("无正确传动路径不能证明该挡承载")
        if checks["shafts"][g] and not checks["teeth"][g]:
            raise ValueError("完整承载须先证明该挡额定齿轮传力或直接挡传力")
    if checks["logic"]["park"] and not checks["logic"]["park_static"]:
        raise ValueError("驻车运行须先证明双向锁止承载")
    for a, b in PAIRS:
        if checks["exchange"][a, b] and not (checks["ratio"][a] and checks["ratio"][b]):
            raise ValueError("换挡两端须有实物速比")
        if (checks["shift"][a, b] or checks["shift"][b, a]) and not checks["exchange"][a, b]:
            raise ValueError("带扭换挡须有有效的共同约束")
    count = {k: sum(rows.values()) for k, rows in checks.items()}
    a = 6 * count["local"] / len(CHECKS["local"])
    b = fsum((7 * count["ratio"] / len(DRIVES),
              3 * count["exchange"] / len(PAIRS),
              2 * (count["teeth"] + count["shafts"]) / len(DRIVES),
              3 * count["supports"] / len(DRIVES),
              3 * passed_pairs(checks["shift"]) / len(PAIRS),
              0.5 * count["logic"], 0.5 * count["starts"] / len(CHECKS["starts"])))
    # 先汇总各挡及双向换挡的分数，不能逐挡取整。
    a10, b10, c10 = tenths(a), tenths(b), 20 * count["whole"]
    passed = all(count[k] == len(names) for k, names in CHECKS.items())
    if not passed:
        c10 = min(c10, 395 - a10 - b10)
    return dict(A=a10/10, B=b10/10, C=c10/10, points=(a10+b10+c10)/10,
                qualified=passed)


def measure(data):
    """以 28 个稳态点、11 对交接和 22 个有向过程构造五项指标。"""
    _keys(data.ratios, DRIVES)
    _keys(data.loss_W, POINTS)
    _keys(data.utilization, DRIVES + SHIFTS)
    _keys(data.handovers, PAIRS)
    for g, (target, _, _) in BENCH.items():
        actual = data.ratios[g]
        if (type(actual) not in (int, float) or not isfinite(actual)
                or abs(actual - target) > 0.01 * abs(target) + 1e-12):
            raise ValueError("实测速比不符合动力挡要求")
    for key, power in POINTS.items():
        if _number(data.loss_W[key]) >= power:
            raise ValueError("损失不得达到输入功率")
    peak = max(_number(u, positive=True) for u in data.utilization.values())
    if peak > 1:
        raise ValueError("存在额定载荷超限，不能领取优化分")
    if not 1 <= len(data.packs) <= 8:
        raise ValueError("接合元件数量错误")
    fills = {}
    for name, p in data.packs.items():
        _number(p.active_mm2, positive=True)
        fills[name] = (_number(p.piston_mm2, positive=True)
                       * _number(p.stroke_mm, positive=True) / 1000)

    heat, fill, inertia = {}, {}, {}
    for a, b in PAIRS:
        h = data.handovers[a, b]
        if h.high_only == h.low_only or not {h.high_only, h.low_only} <= fills.keys():
            raise ValueError("交接元件相同或缺失")
        hi, lo = data.ratios[a], data.ratios[b]
        out_rpm = .75 * min(3200, 2800 / hi)
        peak_w = (hi - lo) * 800 * out_rpm * tau / 60
        # 扭矩交接与变速两段均为线性，反向沿同一路径返回。
        energy_j = peak_w * (.080 + .120) / 2
        heat[a, b] = energy_j * 100 / data.packs[h.low_only].active_mm2
        fill[a, b] = fills[h.low_only]
        fill[b, a] = fills[h.high_only]
        inertia[a, b] = _number(h.inertia_kg_m2, positive=True)
    return dict(loss_fraction=fsum(data.loss_W.values()) / fsum(POINTS.values()),
                peak_utilization=peak, heat_J_cm2=max(heat.values()),
                fill_cm3=max(fill.values()), inertia_kg_m2=fsum(inertia.values()) / len(PAIRS))


def score(checks, data=None, *, anchors=None):
    return score_from_base(base_score(checks), data, anchors=anchors)


def score_from_base(base, data=None, *, anchors=None):
    if not base["qualified"]:
        return dict(base=base, values={}, awards=dict.fromkeys(WEIGHTS, 0.0), total=base["points"])
    if data is None or anchors is None:
        raise ValueError("合格整机须有本卷实测与独立标定")
    _keys(anchors, WEIGHTS)
    values = measure(data)
    awards = {}
    for key, full in WEIGHTS.items():
        start, target = anchors[key]
        if _number(target, positive=True) >= _number(start, positive=True):
            raise ValueError("每项均越小越好，目标须严格低于起评值")
        p = max(0.0, min(1.0, (start - values[key]) / (start - target)))
        awards[key] = full * p * (0.6 + 0.4 * p)
    # 只对合计取整。按余数分配末位，使各项回执相加仍等于总分。
    bonus = tenths(fsum(awards.values()))
    units = {k: floor(v * 10) for k, v in awards.items()}
    order = sorted(units, key=lambda k: units[k] - awards[k] * 10)
    for k in order[:bonus - sum(units.values())]:
        units[k] += 1
    return dict(base=base, values=values, awards={k: v/10 for k,v in units.items()},
                total=(400 + bonus)/10)
