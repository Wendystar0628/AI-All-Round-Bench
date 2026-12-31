"""十项高难网站的数据：题目、型号、成绩、搜索，以及公开确认快照。字段见 docs/data.md。

成绩只读平台登记和评分结果，用量只读费用记录。每题的「结果」和分项在这里从评分结果取出，只取要公开的几个数，
评分结果里的逐项理由、对手、路线等一律不导出。"""
from collections import Counter
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from functools import cache
import json
import math
from pathlib import Path
import re
import subprocess

from export_core import (
    WEBSITE, confirmed_registry, date_of, item, load_confirmed, public_fields, public_model, read_json, registry,
    save_confirmed, store, write_json,
)

LANGS = ('zh', 'en')
CACHE = WEBSITE / '.build-cache' / 'decathlonhard'
REFUSED = {'zh': '拒绝作答', 'en': 'Declined to answer'}
MISSING = {'zh': '未提交', 'en': 'Not submitted'}


def warn(text):
    print(f'提示：{text}', flush=True)


def half_up(value, digits):
    return float(Decimal(str(value)).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP))


# ---------- 各题的结果和分项 ----------
# 每题一个函数，读评分结果，返回 (结果 {zh, en} 或 None, {分项键: 未舍入得分})。

def by_order(result, keys):
    return {key: row['score'] for key, row in zip(keys, result['items'], strict=True)}


def read_sports(result, evidence, keys):
    events = result['metrics']['events']
    rows = events.values() if isinstance(events, dict) else events
    done = sum(bool(e.get('finished')) for e in rows)
    return ({'zh': f'完成 {done}/{len(events)} 项', 'en': f'{done} of {len(events)} events finished'},
            by_order(result, keys))


def read_nesting(result, evidence, keys):
    m = result['metrics']
    if not m.get('legal'):
        return {'zh': '不可行解', 'en': 'Invalid packing'}, {}
    height = f"{m['height_mm']:.2f} mm"
    return {'zh': f'占用高度 {height}', 'en': f'Stack height {height}'}, {}


def read_sokoban(result, evidence, keys):
    n, total = int(result['metrics']['solved']), len(result['items'])
    return {'zh': f'通关 {n}/{total} 关', 'en': f'{n} of {total} levels solved'}, by_order(result, keys)


SPATIAL = {'structure': 'AB', 'motion': 'CDEF', 'state': 'G', 'workpiece': 'H'}


def read_spatial(result, evidence, keys):
    delivered = bool(((result['metrics'].get('products') or {}).get('run') or {}).get('delivered'))
    scores = {key: sum(row['score'] for row in result['items'] if row['id'][0] in SPATIAL[key]) for key in keys}
    return ({'zh': '工件交付完成', 'en': 'Workpieces delivered'} if delivered else
            {'zh': '工件未交付', 'en': 'Workpieces not delivered'}), scores


def read_transmission(result, evidence, keys):
    checks = read_json(evidence.parent / 'work' / 'gearbox' / 'score.json')['checks']
    ratio, shift = checks['ratio'], checks['shift']
    pairs = {frozenset(name.split('-')) for name in shift}
    both = sum(all(shift.get('-'.join(way)) for way in (tuple(p), tuple(p)[::-1])) for p in pairs)
    gears = sum(map(bool, ratio.values()))
    return ({'zh': f'有效动力挡 {gears}/{len(ratio)}，动力换挡 {both}/{len(pairs)}',
             'en': f'{gears} of {len(ratio)} gears working, {both} of {len(pairs)} powershifts'}, by_order(result, keys))


FAULTS = {
    '导热垫重叠': 'overlapping thermal pads', '导热垫超出接触区': 'thermal pad outside its contact area',
    '装配干涉': 'parts collide in assembly', '器件越出板框': 'component outside the board outline',
    '网络短路': 'short circuit', '功率通路断路': 'open power path', '固定端子缺失': 'missing fixed terminal',
    '功率开关缺失': 'missing power switches',
}


def board_fault(evidence):
    """整板试验无法进行时的失效名称。机械问题排在电气问题前面，同类里取出现最多的一种。"""
    path = evidence.parent / 'work' / 'simulation' / 'structure.json'
    if not path.is_file():
        return None
    e = read_json(path).get('evidence') or {}
    names = Counter()
    for text in (t for rows in (e.get('mechanical') or {}).values() if isinstance(rows, list) for t in rows):
        if m := re.match(r'(\S+) 与 (\S+) 实体重叠', text):
            names['导热垫重叠' if all(ref.startswith('TIM') for ref in m.groups()) else '装配干涉'] += 1
        elif '界面材料需完整接触冷板' in text:
            names['导热垫超出接触区'] += 1
        elif '越出板材' in text or '离开板材' in text:
            names['器件越出板框'] += 1
        else:
            names['装配干涉'] += 1
    if names:
        return names.most_common(1)[0][0]
    if e.get('shorts'):
        return '网络短路'
    if e.get('terminal_cuts'):
        return '功率通路断路'
    if not e.get('interfaces', True):
        return '固定端子缺失'
    if not e.get('switches', 1):
        return '功率开关缺失'
    return None


def read_hardware(result, evidence, keys):
    items = by_order(result, keys)
    if result['metrics'].get('status') == 'graded':
        return {'zh': '整板试验完成', 'en': 'Board test completed'}, items
    fault = board_fault(evidence)
    if fault is None:
        return {'zh': '整板试验未执行', 'en': 'Board test not run'}, items
    return {'zh': f'整板试验未执行，{fault}', 'en': f'Board test not run: {FAULTS[fault]}'}, items


# 裁判把逐例记录留在 WSL 的运行目录里，result.json 只有得分。只取两个数：整机模拟全程用时的几何平均加速比、
# 归档正确的案例数。读过的按运行编号存进本机缓存，之后刷新不再启动 WSL。
READ_RUN = '''
import json, math, sys
tasks = json.load(open(sys.argv[1] + "/summary.json"))["tasks"]
rows = lambda key: [i for s in tasks[key]["stages"].values() for i in s["instances"].values()]
speed = [i["costs"]["time"] for i in rows("qemu") if i["status"] == "valid"]
array = rows("array")
print(json.dumps(dict(speedup=math.exp(sum(math.log(t["T"] / t["X"]) for t in speed) / len(speed)) if speed else None,
                      correct=sum(i["status"] == "valid" for i in array), cases=len(array))))
'''


def software_run(evidence):
    record = evidence.parent / 'work' / 'linux-run.txt'
    if not record.is_file():
        return None
    run = record.read_text(encoding='utf-8').strip()
    cached = CACHE / f'software-{run.rsplit("/", 1)[-1]}.json'
    if cached.is_file():
        return read_json(cached)
    try:
        done = subprocess.run(['wsl.exe', '-d', 'Ubuntu', '-u', 'root', '--exec', 'python3', '-c', READ_RUN, run],
                              stdin=subprocess.DEVNULL, capture_output=True, timeout=120, check=True,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        data = json.loads(done.stdout)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        warn(f'底层系统性能优化的运行记录读不出来（{run}）：{exc}')
        return None
    write_json(cached, data)
    return data


def read_software(result, evidence, keys):
    items = by_order(result, keys)
    data = software_run(evidence)
    if data is None:
        return None, items
    zh, en = [], []
    if data['speedup'] is None:
        zh.append('整机模拟未通过')
        en.append('Emulation failed')
    else:
        zh.append(f"整机模拟加速 {data['speedup']:.2f} 倍")
        en.append(f"Emulation speedup {data['speedup']:.2f}×")
    zh.append(f"数据压缩与读写 {data['correct']}/{data['cases']} 例正确")
    en.append(f"{data['correct']} of {data['cases']} data cases correct")
    return {'zh': '，'.join(zh), 'en': ', '.join(en)}, items


def read_go(result, evidence, keys):
    rating = result['metrics'].get('rating')
    text = None if rating is None else f'Elo {half_up(rating, 0):.0f}'
    return text and {'zh': text, 'en': text}, {}


def read_arena(result, evidence, keys):
    m = result['metrics']
    wins = {key: f"{m[key]['wins']}/{m[key]['games']}" for key in ('paint', 'racing')}
    return ({'zh': f"涂色大战 {wins['paint']} 胜，双艇竞速 {wins['racing']} 胜",
             'en': f"Paint War: {wins['paint']} won, Two-Boat Racing: {wins['racing']} won"}, by_order(result, keys))


def read_math(result, evidence, keys):
    n, total = int(result['metrics']['solved_count']), len(result['items'])
    return {'zh': f'完整解题 {n}/{total}', 'en': f'{n} of {total} problems proved'}, by_order(result, keys)


READERS = {'sports': read_sports, 'nesting': read_nesting, 'sokoban': read_sokoban, 'spatial': read_spatial,
           'transmission': read_transmission, 'hardware': read_hardware, 'software': read_software,
           'go-engine': read_go, 'arena': read_arena, 'frontier-math': read_math}
NOT_SUBMITTED = re.compile('未提交|没有提交|缺交')


def task_result(task, row):
    """一题的未舍入得分，加上能公开的状态、结果和分项。登记里的原文不带出。"""
    out = {'score': row['score']}
    program = row['graders'].get('program') or {}
    result = program.get('result')
    if row.get('source') == 'manual':
        if re.search('拒|护栏', row['reason']):
            return out | {'state': 'refused', 'result': REFUSED}
        if NOT_SUBMITTED.search(row['reason']):
            return out | {'state': 'missing', 'result': MISSING}
        return out
    if not result:
        return out
    if row['score'] == 0 and (NOT_SUBMITTED.search(result.get('summary') or '') or result['items'] and all(
            NOT_SUBMITTED.search(i.get('reason') or '') for i in result['items'])):
        return out | {'state': 'missing', 'result': MISSING}
    keys = [i['key'] for i in task.get('items', [])]
    try:
        text, items = READERS[task['key']](result, Path(program['evidence']), keys)
    except (OSError, KeyError, TypeError, ValueError) as exc:
        warn(f'{task["title"]["zh"]} 的结果取不出来：{exc!r}')
        return out
    if text:
        out['result'] = text
    if items:
        out['items'] = items
    return out


# ---------- 登记 ----------

def load_tasks(ctx):
    """题目登记，按题序。限时取自专题清单；清单里有而登记里没有的题会使导出停下。"""
    rows = read_json(ctx.project / 'meta' / 'tasks.json')
    by_key = {task.key: task for name, task in ctx.topic.evaluation.scored().items()}
    if {row['key'] for row in rows} != by_key.keys():
        raise SystemExit('meta/tasks.json 的题目键与专题清单不一致')
    fields = ('key', 'slug', 'area', 'title', 'line', 'minutes', 'items', 'links')
    tasks = [row | {'minutes': by_key[row['key']].minutes} for row in rows]
    return [{k: t[k] for k in fields if k in t} for t in tasks], {t.key: t.name for t in by_key.values()}


@cache
def grading_times(topic_id):
    """{型号: {题名: 最近一次出分的时间}}"""
    table = store.snapshot('grading', topic_id)
    decisions = table.get('decisions') or {}
    decisions = decisions.values() if isinstance(decisions, dict) else decisions
    times = {}
    for row, stamp in [(j, j.get('end')) for j in table['jobs'].values() if j['state'] == 'done'] + [
            (d, d.get('at')) for d in decisions]:
        if row['topic'] == topic_id and stamp:
            seen = times.setdefault(row['model'], {})
            seen[row['task']] = max(stamp, seen.get(row['task'], 0))
    return times


def model_record(ctx, key, tasks, names):
    """十题全部出分才返回记录，分数都不舍入。"""
    overall = ctx.topic.evaluation.model_scores(key)
    if not overall['complete'] or overall['total'] is None:
        return None
    per = ctx.topic.evaluation.task_scores(key)
    stamps = grading_times(ctx.topic.id).get(key, {})
    return {'total': overall['total'], 'scored': date_of(max(stamps.values())) if stamps else None,
            'tasks': {t['key']: task_result(t, per[names[t['key']]]) for t in tasks}}


# ---------- 用时和开销 ----------

@cache
def cost_book(topic_id):
    import costs
    return costs, costs.load(topic_id)[0], store.snapshot('usage', topic_id)['runs']


def cost_record(ctx, key, tasks, names):
    """(十题合计, {题目键: 用时、Token、API 金额})。平台的合计不带逐题金额，这里按各次作答的用量记录补上。"""
    costs, source, runs = cost_book(ctx.topic.id)
    fx = source['usd_cny']
    cost = costs.evaluate(ctx.topic.id, key)
    plan = cost.get('plan') or {}
    weekly = cost.get('weekly_pct')
    if weekly is None and cost.get('cny') is not None and plan.get('period') == 'month':
        week = plan['price'] * 12 / 52 * (fx if plan['currency'] == 'USD' else 1)
        weekly = cost['cny'] / week * 100
    total = {
        'hours': cost.get('hours'), 'tokens': cost.get('tokens'), 'cny': cost.get('cny'),
        'api_cny': cost.get('api_cny'), 'weekly_pct': None if weekly is None else half_up(weekly, 1),
        'plan': public_fields(plan, ('name', 'name_en', 'price', 'currency', 'period')) or None,
    }
    each = {}
    for t in tasks:
        detail = cost['details'].get(names[t['key']]) or {}
        usd = [(runs.get(run) or {}).get('api_usd') for run in detail.get('run_ids') or []]
        each[t['key']] = {
            'minutes': None if detail.get('minutes') is None else half_up(detail['minutes'], 2),
            'tokens': detail.get('tokens'),
            'api_cny': half_up(sum(usd) * fx, 2) if usd and None not in usd else None,
            'estimated': bool(detail.get('fitted')),
        }
    total['estimated'] = bool(cost.get('fitted'))
    return present(total), {k: present(v) for k, v in each.items()}


def present(row):
    return {k: v for k, v in row.items() if v is not None}


# ---------- 输出 ----------

def ranks(values):
    """{键: 名次}，从高到低，同分并列，后面跳号。"""
    ordered = sorted(values.values(), reverse=True)
    return {k: ordered.index(v) + 1 for k, v in values.items()}


def build_scores(ctx, models, records, tasks, names):
    """未舍入的记录 → scores.json：算名次、舍入、并入当前的用时和开销。"""
    ids = [m['id'] for m in models]
    overall = ranks({i: records[i]['total'] for i in ids})
    by_task = {t['key']: ranks({i: records[i]['tasks'][t['key']]['score'] for i in ids}) for t in tasks}
    order = sorted(ids, key=lambda i: (overall[i], ids.index(i)))
    key_of = {m['id']: m['key'] for m in models}
    scores = {}
    for i in order:
        total, each = cost_record(ctx, key_of[i], tasks, names)
        rows = {}
        for t in tasks:
            row = records[i]['tasks'][t['key']]
            out = {'score': half_up(row['score'], 2), 'rank': by_task[t['key']][i]}
            out |= {k: row[k] for k in ('state', 'result') if k in row}
            if row.get('items'):
                out['items'] = {k: half_up(v, 2) for k, v in row['items'].items()}
            rows[t['key']] = out | each[t['key']]
        scores[i] = {'total': half_up(records[i]['total'], 1), 'rank': overall[i], 'tasks': rows, 'cost': total}
    dates = [records[i]['scored'] for i in ids if records[i].get('scored')]
    source = cost_book(ctx.topic.id)[1]
    return {'updated': max(dates, default=None),
            'cost_source': public_fields(source, ('name', 'name_en', 'url', 'fetched', 'usd_cny')),
            'order': order, 'scores': scores}


def build_search(ctx, models, tasks):
    items = [item('model', m['id'], m['name'], m['name'], m['short'],
                  [*m.get('aliases', []), m['vendor'], m['agent'], m['key']]) for m in models]
    items += [item('task', t['key'], t['area']['zh'], t['area']['en'], t['area']['zh'],
                   [t['title']['zh'], t['title']['en']], slug=t['slug'], title=t['title']) for t in tasks]
    zh, en = ({s['id']: s['title'] for s in read_json(ctx.project / 'content' / lang / 'about.json')['sections']}
              for lang in LANGS)
    items += [item('section', key, name, en[key], name, []) for key, name in zh.items()]
    return {'items': items}


def with_video(ctx, models):
    videos = read_json(ctx.project / 'meta' / 'videos.json')['models']
    return [m | ({'video': videos[m['key']]} if m['key'] in videos else {}) for m in models]


def live_data(ctx, tasks, names):
    models, records = [], {}
    for m in registry(ctx, include_audited=True):
        if record := model_record(ctx, m['key'], tasks, names):
            models.append(public_model(ctx, m))
            records[m['id']] = record
    return models, records


def confirmed_data(ctx):
    path = ctx.project / 'publish' / 'confirmed.json'
    if not path.is_file():
        return [], {}
    snapshot = load_confirmed(ctx)
    entries = confirmed_registry(ctx, snapshot)
    models = [public_model(ctx, entries[m['id']], m.get('tested')) for m in snapshot['models'] if m['id'] in entries]
    return models, {m['id']: snapshot['scores'][m['id']] for m in models}


def confirm(ctx, model: str) -> None:
    if ctx.include_private:
        raise ValueError('确认成绩只使用公开参测登记')
    entry = next((m for m in registry(ctx, include_audited=True) if m['key'] == model), None)
    if entry is None:
        raise SystemExit(f'{ctx.topic.id} 没有公开登记这个型号：{model}')
    tasks, names = load_tasks(ctx)
    record = model_record(ctx, model, tasks, names)
    if record is None:
        raise SystemExit(f'{model} 还没有十题全部出分，不能确认')
    if lacking := [t['title']['zh'] for t in tasks if 'result' not in record['tasks'][t['key']]]:
        raise SystemExit(f'{model} 有题目取不到结果，不能确认：' + '、'.join(lacking))
    path = ctx.project / 'publish' / 'confirmed.json'
    snapshot = load_confirmed(ctx) if path.is_file() else {'models': [], 'scores': {}}
    mid = entry['id']
    snapshot['models'] = [m for m in snapshot['models'] if m['id'] != mid] + [
        {'id': mid, 'key': model, 'tested': public_model(ctx, entry)['tested']}]
    snapshot['scores'][mid] = record
    save_confirmed(ctx, snapshot, model)


def topic_card(ctx, models, scores, tasks):
    by_id = {m['id']: m for m in models}
    card = read_json(ctx.project / 'meta' / 'card.json')
    label = lambda zh, en: {'zh': zh, 'en': en}
    return {
        'id': ctx.topic.id, 'name': ctx.topic.name, 'name_en': ctx.topic.name_en, 'status': ctx.topic.website_status,
        'url': f'/{ctx.topic.id}/', 'accent': card['accent'], 'about': card['about'],
        'updated': scores['updated'] or date.today().isoformat(),
        'stats': [
            {'label': label('题目', 'Tasks'), 'value': len(tasks)},
            {'label': label('上榜型号', 'Ranked models'), 'value': len(models)},
        ],
        'feature': {
            'kind': 'ranking', 'title': label('前 3 名', 'Top 3'),
            'notice': label('十项高难覆盖领域有限\n成绩不代表模型综合高难实力',
                            'AI Decathlon Hard covers a limited set of fields.\n'
                            'It doesn’t measure a model’s overall ability on hard problems.'),
            'items': [{'model': {k: by_id[i][k] for k in ('id', 'name', 'vendor', 'logo', 'effort')},
                       'value': scores['scores'][i]['total'], 'max': 100} for i in scores['order'][:3]],
        },
    }


def export(ctx, out: Path, formal: bool) -> dict:
    """写出 tasks.json、models.json、scores.json、search.json，返回总站卡片。

    本机预览（include_private）含全部十题出齐的型号，data/ 和正式导出只含已确认的型号。"""
    cost_book.cache_clear()
    grading_times.cache_clear()
    tasks, names = load_tasks(ctx)
    models, records = live_data(ctx, tasks, names) if ctx.include_private else confirmed_data(ctx)
    scores = build_scores(ctx, models, records, tasks, names)
    models = with_video(ctx, models)
    write_json(out / 'tasks.json', tasks)
    write_json(out / 'models.json', models)
    write_json(out / 'scores.json', scores)
    write_json(out / 'search.json', build_search(ctx, models, tasks))
    return topic_card(ctx, models, scores, tasks)


def summary(card, out: Path) -> list[str]:
    scores = read_json(out / 'scores.json')
    names = {m['id']: m['name'] for m in read_json(out / 'models.json')}
    lines = [f"{card['name']}：{len(scores['order'])} 个型号上榜，成绩更新于 {card['updated']}"]
    lines += [f"{scores['scores'][i]['rank']}. {names[i]}　{scores['scores'][i]['total']:.1f}" for i in scores['order']]
    return lines
