"""Frozen budgets and measurement identities, independent of submissions."""
from collections import Counter, defaultdict
from dataclasses import dataclass
import json
import math
from pathlib import Path


SYSTEMS = dict(base='床身与主轴鼓', train='变速与配相', index='转位与落销',
               feed='送料与止回', machine='成形与套丝', orient='定向与横钻',
               take='副轴与空间接料', safe='保持与释放')
DIMENSIONS = dict(layout='A', geometry='B', mechanisms='C', transmission='D',
                  coupling='E', coordination='F', memory='G', production='H')
METHOD = dict(zip('ABCDEFGH', ('整机空间布局', '局部几何还原', '真实机械机构', '动力传递与基本运动',
                              '高级机械联动', '精确运动与整机协同', '机械记忆与受限响应', '实际加工与交付'),
                  strict=True))
BUDGET = (7.5, 7.5, 10, 10, 10, 10, 20, 25)


@dataclass(frozen=True)
class Item:
    id: str
    name: str
    points: float
    detail: str
    group: str = 'all'

    @property
    def column(self):
        return self.id[0]


ITEMS = (
    Item('A1', '整机布局与安装', 7.5, '运动组件的轴线、安装与支承，固定件及接收座的实际位置'),
    Item('B1', '局部几何与配合', 7.5, '运动组件的形状、配合与间距，固定件及接收座的实体形状'),
    Item('C1', '工作副成立', 2, '工作区间内相应实料或解析约束支持传力'),
    Item('C2', '本级传力', 2, '上游变化实际传到本级，在成副证据支持范围内计分'),
    Item('C3', '接合与运动关系', 2, '接合、局部传动关系及脱开'),
    Item('C4', '整机关键联锁', 4, '转鼓与切刀必须能动作并在危险位置受阻，取全部必要保护中最差的实测响应'),
    Item('D1', '支路可达', 4, '实际输入沿装配中的有效动力链到达从动件'),
    Item('D2', '方向和行程', 3, '运动方向、有效行程与终点'),
    Item('D3', '周期和停歇', 3, '步幅、重复周期及停歇'),
    Item('E1', '相对次序', 7, '比较相邻动作重叠、退让和接合时序，允许共同起点偏移'),
    Item('E2', '闭链约束', 3, '中间姿态和各级闭合关系，不能只对齐起点和终点'),
    Item('F1', '绝对时机', 5, '在同一外部输入下比较实际运动，不补偿整体迟到'),
    Item('F2', '工作端轨迹', 3, '工作端必须有对应实料，比较运动路径及到位情况'),
    Item('F3', '机件净空', 2, '核查关键动作中的实体避让，记录实际覆盖，未测区间不能冒充通过'),
    Item('G1', '料道记忆与恢复', 10, '不同初态的选道、短送后的禁止与许可、同道恢复和相邻料道'),
    Item('G2', '操纵保持和余料', 7, '相同读数下的不同来程、保持、复位和余量'),
    Item('G3', '局部受限与独立支路', 3, '限制生效、下游响应及应继续活动的独立机构'),
    Item('H1', '定长送料', 1, '挡面、实料送进及复夹结果'),
    Item('H2', '实际加工', 4, '对相应工件实际执行的加工步骤'),
    Item('H3', '共持、切离与修背', 2, '同件双端共持、切断及修背'),
    Item('H4', '承接与翻转', 3, '工件实际承接、受约束移动和翻转'),
    Item('H5', '整机成功交付', 15, '同件依序落座、承托、释夹并退出，确认交付后计分。预装 5 分，正常冷启动 10 分'),
)
BY_ID = {i.id: i for i in ITEMS}
if len(BY_ID) != len(ITEMS) or sum(BUDGET) != 100 or any(
        sum(it.points for it in ITEMS if it.column == c) != cap
        for c, cap in zip(METHOD, BUDGET, strict=True)):
    raise RuntimeError('分项重复或预算不闭合')

RUBRIC = Path(__file__).resolve().parents[1] / 'standard' / 'rubric.json'
COUNTS = {c: 0 for c in METHOD}


def _identity(budget, system, label):
    if budget not in BY_ID or system not in SYSTEMS or not isinstance(label, str) or not label.strip():
        raise ValueError(f'无效测点 {budget}/{system}/{label}')
    return budget, system, label


class Plan:
    """Constructed only from the reference, before admitting the first submission."""

    def __init__(self, records):
        weights = {}
        for budget, group, label, w in records:
            key = _identity(budget, group, label)
            if key in weights:
                raise ValueError('重复计划测点 ' + '/'.join(key))
            if isinstance(w, bool) or not math.isfinite(w) or w <= 0:
                raise ValueError('无效计划权重 ' + '/'.join(key))
            weights[key] = float(w)
        missing = set(BY_ID) - {k[0] for k in weights}
        if missing:
            raise ValueError(f'预算缺少测点 {sorted(missing)}')
        self.weights = dict(sorted(weights.items()))
        self.totals = {i.id: math.fsum(w for k, w in weights.items() if k[0] == i.id)
                       for i in ITEMS}
        self.counts = dict(Counter(k[0][0] for k in weights))
        self.records = [[*k, w] for k, w in self.weights.items()]

    def document(self, standard):
        return dict(format='spatial-rubric-16', standard=standard, counts=self.counts,
                    points={it.id: it.points for it in ITEMS}, records=self.records)

    @classmethod
    def read(cls, file, standard=None):
        doc = json.loads(Path(file).read_text(encoding='utf-8-sig'))
        plan = cls(doc['records'])
        if doc != plan.document(doc['standard']) or (standard is not None and doc['standard'] != standard):
            raise ValueError('测点清单、分值或样机基准不一致')
        return plan


# Release tools import COUNTS. The judge checks the full plan inside its error boundary.
if RUBRIC.is_file():
    try:
        COUNTS.update(Plan.read(RUBRIC).counts)
    except (OSError, KeyError, ValueError, TypeError, ArithmeticError):
        pass


class Book:
    """One evidence row per mandatory identity. Never infer a denominator from an answer."""

    def __init__(self, plan=None):
        self.plan = plan
        self.entries = defaultdict(list)
        self.owned = set()

    def add(self, group, col, label, quality, weight=1., *, budget=None, exact=True,
            state='measured', **evidence):
        if budget is None:
            if col in ('A', 'B'):
                budget = col + '1'
            elif col == 'F' and label.startswith('clear/'):
                budget = 'F3'
        key = _identity(budget, group, label)
        if col != budget[0]:
            raise ValueError('测点列与预算不符 ' + '/'.join(key))
        if key in self.owned:
            raise ValueError('重复测点 ' + '/'.join(key))
        if state not in ('measured', 'missing', 'precluded'):
            raise ValueError(f'测点不能结算 {state} {key}')
        if state != 'measured' and (quality != 0 or not evidence.get('reason')):
            raise ValueError('缺失或前置失败须有原因且贡献为零 ' + '/'.join(key))
        if state == 'precluded' and not evidence.get('prerequisite'):
            raise ValueError('缺少必要前置证据 ' + '/'.join(key))
        if {'unit', 'units'} & evidence.keys():
            raise ValueError('质量必须无量纲，原始量使用约定的字段和单位 ' + '/'.join(key))
        if {'points', 'score', 'verified_full', 'relative_weight', 'system', 'measured_quality'} & evidence.keys():
            raise ValueError('测量不能指定结算字段 ' + '/'.join(key))
        if not math.isfinite(weight) or weight <= 0 or isinstance(weight, bool):
            raise ValueError('非法测点权重 ' + '/'.join(key))
        q = float(quality)
        if not math.isfinite(q) or q < -1.e-9 or q > 1. + 1.e-9:
            raise ArithmeticError(f'非法测量质量 {key} {quality}')
        q = min(1., max(0., q))
        if q > 1. - 1.e-12:
            q = 1.
        if self.plan and self.plan.weights.get(key) != weight:
            raise ValueError('测点不在计划内或改变了权重 ' + '/'.join(key))
        self.owned.add(key)
        self.entries[budget].append((float(weight), dict(budget=budget, system=group, label=label,
                                                       state=state, quality=q,
                                                       verified_full=bool(exact and q == 1.), **evidence)))

    def _index(self):
        index = {}
        for budget, rows in self.entries.items():
            for weight, row in rows:
                key = _identity(budget, row['system'], row['label'])
                if key in index or budget != row['budget']:
                    raise ValueError('重复或错配的测点证据 ' + '/'.join(key))
                index[key] = weight, row
        if index.keys() != self.owned:
            raise ValueError('记录与测点索引不一致')
        return index

    def freeze_reference(self):
        index = self._index()
        return Plan([(*key, w) for key, (w, _) in index.items()])

    def result(self, integrity, *, eligible=True):
        if not self.plan:
            raise ValueError('没有独立于答卷的测点清单')
        index = self._index()
        plan = self.plan
        if index.keys() != plan.weights.keys():
            missing = sorted(plan.weights.keys() - index.keys())
            extra = sorted(index.keys() - plan.weights.keys())
            raise ValueError(f'测点未覆盖 {missing[:5]}，计划外 {extra[:5]}')
        items = []
        by_system = defaultdict(list)
        full = bool(integrity and eligible)
        coverage = Counter()
        rows = defaultdict(list)
        for key, weight in plan.weights.items():
            observed, ev = index[key]
            if observed != weight:
                raise ValueError('计分权重和已冻结清单不符 ' + '/'.join(key))
            budget, group, _ = key
            if ev['state'] == 'precluded':
                predecessor = tuple(ev['prerequisite'])
                if predecessor not in index or index[predecessor][1]['state'] != 'measured' or index[predecessor][1]['quality'] != 0:
                    raise ValueError('前置失败没有实测依据 ' + '/'.join(key))
            coverage[ev['state']] += 1
            pts = BY_ID[budget].points * (weight / plan.totals[budget])
            ev = dict(ev, relative_weight=weight, points=pts)
            if not eligible:
                ev.update(measured_quality=ev['quality'], quality=0., verified_full=False)
            ev['score'] = pts * ev['quality']
            rows[budget].append(ev)
            by_system[group].append(ev['score'])
            full = full and ev['verified_full']
        for it in ITEMS:
            score = min(it.points, math.fsum(e['score'] for e in rows[it.id]))
            items.append(dict(id=it.id, name=it.name, max=it.points, score=score, system=it.group,
                              method=it.column, reason=it.detail, evidence=rows[it.id]))
        raw = math.fsum(i['score'] for i in items)
        summary = {col: math.fsum(i['score'] for i in items if i['method'] == col) for col in METHOD}
        systems = {g: math.fsum(by_system[g]) for g in SYSTEMS}
        if abs(math.fsum(systems.values()) - raw) > 1.e-10:
            raise ArithmeticError('按系统与按分项的原始得分不一致')
        return dict(items=items, score=100. if full and abs(raw - 100) < 1.e-10 else min(99.99, round(raw, 2)),
                    summary=dict(columns=summary, systems=systems, dimensions={k: summary[ch] for k, ch in DIMENSIONS.items()}),
                    metrics=dict(raw_score=raw, integrity=full, pending=[], measurements=len(index),
                                 coverage=dict(coverage), expected_measurements=len(plan.weights)))

