"""Offline assessment. Only the prescribed declarative assembly is consumed."""
from pathlib import Path
import argparse
import hashlib
import json
import math
import os
import tempfile
import time
import traceback

import common as c
_IMPORT_ERROR = None
try:
    import numpy as np
    from machine.model import Model
    from judge_core import static, drives, events, fit, interventions, eligibility, normalize
    from judge_core.rubric import Book, Plan, COUNTS, RUBRIC, ITEMS, DIMENSIONS
    from judge_core.match import Mapping
    from judge_core.scenarios import Trial, Registry, SHORT_LIMITS, FEED_LIMITS, WITH_STOCK
except Exception as exc:
    # A damaged dependency must still permit the CLI to write an unscored receipt.
    if __name__ != '__main__':
        raise
    _IMPORT_ERROR = exc

TITLE = '空间推理与三维运动重建'
VERSION = 16
FILES = {'inputs': c.PUBLIC/'inputs.json', 'model': c.STANDARD/'model.jsonl',
         'manifest': c.STANDARD/'manifest.json', 'contacts': c.STANDARD/'contacts.json',
         'scenarios': c.STANDARD/'inputs.json'}
RELEASE = c.HERE/'release/spatial-public.json'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def native(x):
    if isinstance(x, np.generic):
        return x.item()
    if isinstance(x, np.ndarray):
        return x.tolist()
    raise TypeError(type(x).__name__)


def canonical_json(data):
    return json.dumps(data, sort_keys=True, allow_nan=False, separators=(',', ':'), default=native).encode()


def public_version():
    return 'spatial-' + c.read(RELEASE)['tree_sha256'][:16] if RELEASE.is_file() else 'working-copy'


def find_input(p):
    p = Path(p)
    if p.is_dir():
        return p/'model.jsonl' if (p/'model.jsonl').is_file() else p/'answer/model.jsonl'
    return p


def store_report(out, doc, *, deadline=None):
    out.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(doc, ensure_ascii=False, allow_nan=False, separators=(',', ':'), default=native)
    with tempfile.NamedTemporaryFile(mode='w', dir=out.parent, prefix='trial-', suffix='.tmp',
                                     encoding='utf8', newline='\n', delete=False) as f:
        name = Path(f.name)
        try:
            f.write(data + '\n')
            f.close()
            check_time(deadline, 'receipt')
            os.replace(name, out)
        finally:
            f.close()
            name.unlink(missing_ok=True)


def check_time(deadline, stage):
    if deadline is not None and (not math.isfinite(deadline) or time.time() >= deadline):
        raise TimeoutError('评分时限已到，未完成阶段 ' + stage)


class Examiner:
    """The published judge requires a sealed plan. Only development can generate one."""

    def __init__(self, *, deadline=None, building=False):
        self.deadline = deadline
        self.stage = 'verify'
        self.book = None
        check_time(deadline, self.stage)
        seal = None if building else c.verify_release(VERSION)
        if _IMPORT_ERROR is not None:
            raise RuntimeError(f'评分依赖未载入 {_IMPORT_ERROR}') from _IMPORT_ERROR
        self.version = 'working-copy' if building else public_version()
        self.basis = seal['basis_sha256'] if seal else None
        self.hash = {k: c.sha(p) for k, p in FILES.items()}
        self.plan = None
        if not building and (seal or RUBRIC.exists()):
            plan = Plan.read(RUBRIC, self.hash)
            if seal:
                rows = [dict(id=i.id, name=i.name, system=i.group, method=i.column,
                             max=i.points) for i in ITEMS]
                if (seal['items'] != rows or seal['dimensions'] != DIMENSIONS
                        or seal['counts'] != plan.counts):
                    raise ValueError('评分分项或测点数量与发行依据不一致')
            self.plan = plan
            COUNTS.update(plan.counts)
        self.ref = c.reference()
        self.meta = c.read(FILES['manifest'])['objects']
        if self.ref.issues or set(self.meta) != set(self.ref.source):
            raise ValueError('标准机与归属表不一致')
        from judge_core.reference import reference_registry
        self.runs = reference_registry(self.ref)
        check_time(deadline, 'reference')

    def reference_plan(self):
        """Measure a fresh public-format reference, never an answer, to define the plan."""
        self.book = book = Book()
        self.baseline = result = self._measure(FILES['model'].read_bytes(), book)
        if not result['assessment']['eligible']:
            raise ValueError('标准机未通过资格检查')
        self.plan = book.freeze_reference()
        COUNTS.update(self.plan.counts)
        return self.plan

    def _measure(self, raw, book):
        timers = {}
        last = time.perf_counter()

        def stage(name):
            nonlocal last
            now = time.perf_counter()
            timers[self.stage] = round(now - last, 4)
            last = now
            check_time(self.deadline, self.stage)
            self.stage = name

        self.stage = 'parse'
        if len(raw) > 32*1024*1024:
            m = Model([])
            m.issues = [dict(id='file', message='文件超过 32 MiB')]
            m.load_errors = tuple(m.issues)
        else:
            m = Model(raw)
        m, normalization = normalize.canonicalize(m)
        stage('match')
        groups = Mapping(self.ref, m, self.meta)
        stage('support')
        inventory = static.grade(groups, book)
        stage('trials')
        tr = Trial(groups, self.runs)
        tr.A.prepare()
        stage('drive')
        activity = drives.grade(tr, book)
        static.motion(tr, book)
        stage('events')
        events.engagement(tr, book)
        events.memory(tr, book)
        events.coordinated(tr, book)
        stage('production')
        events.production(tr, book)
        stage('clearance')
        scan = fit.examine(tr, book)
        if scan.get('budget_reached'):
            raise RuntimeError('必测净空区间超出核验预算')
        stage('interventions')
        paths = interventions.grade(tr, book)
        stage('eligibility')
        decision = eligibility.inspect(tr, paths)
        if (type(decision['eligible']) is not bool or not isinstance(decision['violations'], list)
                or decision['eligible'] == bool(decision['violations'])):
            raise ValueError('资格结论与实证不符')
        decision.update(activity=activity, restrictions=len(interventions.PANELS),
                        responses=len(paths), unique_axes=len(tr.travel))
        stage('ledger')
        diagnostics = []
        products = {}
        for name, t in tr.A._t.items():
            p = tr.A._p.get(name)
            if t.issues or t.broken or (p and (p.issues or p.obstructions)):
                diagnostics.append(dict(case=name, broken=sorted(t.broken),
                                        issues=t.issues + (p.issues if p else []),
                                        obstructions=p.obstructions if p else []))
            if p:
                products[name] = dict(events=len(p.events), delivered=p.delivered,
                                      interruptions=[e for e in p.events
                                                     if e['kind'] in ('early', 'lost', 'blocked')],
                                      ledger=p.events)
        counts = tr.A.counts()
        omitted = set(counts['unexercised'])
        limited = set(SHORT_LIMITS) | set(FEED_LIMITS)
        if (not omitted <= limited or counts['planned'] != 16
                or set(counts['cases']) != set(tr.A.routes) - omitted
                or any(n != 1 for n in counts['cases'].values())
                or set(counts['products']) != set(WITH_STOCK) - omitted):
            raise ValueError('必测工况、产品履历或试驱次数不符')
        # Intervention may legitimately block a linkage or interrupt a handoff.
        # Keep the diagnostics. Its measured response is assessed in G.
        ordinary_issues = [d for d in diagnostics if d['case'] not in limited]
        all_good = bool(decision['eligible'] and not m.issues and not m.bad
                        and not ordinary_issues and not omitted
                        and scan['complete'] and not inventory['missing']
                        and inventory['supported'] == inventory['solids'])
        stage('settlement')
        return dict(inventory=inventory, normalization=normalization, issues=m.issues,
                    diagnostics=diagnostics, products=products, assessment=decision, scan=scan,
                    correspondence=dict(parts=groups.parts, bodies=groups.bodies, work=groups.work,
                                        work_parts={k:m.work[v]['part'] for k,v in groups.work.items()}),
                    complete_measurement=all_good, timing=timers, operating=counts)

    def score(self, raw):
        start = time.perf_counter()
        check_time(self.deadline, 'submission')
        if self.plan is None:
            self.reference_plan()
        self.book = book = Book(self.plan)
        data = self._measure(raw, book)
        result = book.result(data['complete_measurement'], eligible=data['assessment']['eligible'])
        point_table = self.plan.document(self.hash)
        score_basis = dict(self.hash, submission=digest(raw),
                           rubric=digest(canonical_json(point_table)), basis_sha256=self.basis)
        metrics = result['metrics']
        metrics.update(data, score_basis=score_basis, paper_version=self.version,
                       scoring_version=VERSION, basis_sha256=self.basis)
        payload = [metrics[k] for k in ('paper_version', 'scoring_version', 'score_basis',
                                        'integrity', 'raw_score', 'assessment', 'products')]
        payload.append(result['items'])
        metrics['evidence_sha256'] = digest(canonical_json(payload))
        result.update(task=TITLE, machine_name=c.MACHINE_NAME, complete=True)
        metrics['seconds'] = round(time.perf_counter() - start, 4)
        check_time(self.deadline, 'settlement')
        return result


def main(argv=None):
    p = argparse.ArgumentParser(description='空间推理离线机械评分。请指定收卷文件与独立回执路径。')
    p.add_argument('--submission', type=Path, required=True)
    p.add_argument('--output', type=Path, required=True)
    p.add_argument('--deadline', help='平台给定的绝对截止时间（Unix 秒）')
    args = p.parse_args(argv)
    engine = None
    src = find_input(args.submission).resolve()
    dst = args.output.resolve()
    if (src == dst or dst.suffix.lower() != '.json' or dst in FILES.values()
            or dst.is_relative_to(c.PUBLIC)
            or any(dst.is_relative_to(c.HERE/k) for k in ('standard', 'release', 'platform',
                       'judge_core', 'runtime', 'tools', 'validation', 'tests', 'demo'))):
        print('请将 .json 回执另存到独立工作目录')
        return 2
    raw = None
    try:
        deadline = None if args.deadline is None else float(args.deadline)
        check_time(deadline, 'input')
        if not src.is_file():
            raise FileNotFoundError('未收到答卷文件 ' + str(src))
        raw = src.read_bytes()
        engine = Examiner(deadline=deadline)
        report = engine.score(raw)
        engine.stage = 'receipt'
        check_time(deadline, 'receipt')
        store_report(dst, report, deadline=deadline)
        check_time(deadline, 'receipt')
        m = report['metrics']
        a = m['assessment']
        print(f"{c.MACHINE_NAME}  {report['score']:.2f} / 100    {len(report['items'])} 项    {m['measurements']} 条测量")
        if a['eligible']:
            print(f"按完成度计分  分项合计 {m['raw_score']:.8f}  运动从动件 {len(a['driven'])} 个。")
        else:
            print('全卷零分  ' + ', '.join(sorted({x['code'] for x in a['violations']})))
        print('分列  ' + '  '.join(f'{k} {v:.4f}' for k, v in report['summary']['columns'].items()))
        print(dst)
        return 0
    except Exception as exc:
        # Incomplete technical work never becomes either a numeric zero or a rescaled subset.
        stage = engine.stage if engine is not None else ('input' if raw is None else 'verify')
        metrics = dict(pending=[f'{stage} · {type(exc).__name__} · {exc}'], stage=stage,
                       scoring_version=VERSION, score_basis={'submission': digest(raw) if raw is not None else None})
        detail = dict(task=TITLE, machine_name=c.MACHINE_NAME, complete=False, score=None, metrics=metrics)
        if engine is not None:
            metrics.update(paper_version=engine.version, basis_sha256=engine.basis)
            if engine.book is not None:
                detail['partial_evidence'] = {
                    k: [dict(item, relative_weight=w) for w, item in rows]
                    for k, rows in engine.book.entries.items()}
        try:
            store_report(dst, detail)
        except (TypeError, ValueError, OverflowError):
            detail.pop('partial_evidence', None)
            store_report(dst, detail)
        traceback.print_exc()
        return 2


if __name__ == '__main__':
    raise SystemExit(main())

