"""十项全能网站的数据、榜单与正式成绩快照。"""
from datetime import date
import math
from pathlib import Path
import re

from export_core import (
    confirmed_registry, date_of, item, load_confirmed, public_cost, public_fields, public_model, read_json,
    registry, save_confirmed, session, write_json, write_stems,
)
import layout


def one(x):
    """Round a score to one decimal for display, preserving a missing score."""
    return None if x is None else float(f'{x:.1f}')


def num(x):
    """Weights as plain numbers: 15 rather than 15.0."""
    return int(x) if float(x).is_integer() else x


def load_tasks(ctx):
    """Join this site's presentation copy to the ordered categories and tasks in its manifest. Order, keys and
    weights come from the manifest; copy missing from tasks_meta.json falls back to the manifest's names."""
    meta = read_json(ctx.project / 'meta' / 'tasks_meta.json')
    topic = ctx.topic
    category_meta = {cat['key']: cat for cat in meta.get('categories', [])}
    by_source = {t['source']: t for cat in meta.get('categories', []) for t in cat.get('tasks', [])}
    if missing := [n for n in topic.tasks if n not in by_source]:
        print('提示：tasks_meta.json 还没有这些题的展示文案，先用题名：' + '、'.join(missing))

    categories, number = [], 0
    for category in topic.categories:
        cat = category_meta.get(category['key'], {})
        tasks = []
        for n, src in topic.tasks.items():
            if src.category != category['key']:
                continue
            number += 1
            t = by_source.get(n, {})
            name_en = t.get('name_en', n)
            tasks.append({
                'key': src.key, 'path': f'{src.category}/{src.key}', 'no': number, 'category': src.category,
                'name': n, 'name_en': name_en, 'short': t.get('short', n), 'short_en': t.get('short_en', name_en),
                'weight': num(src.weight or 0), 'minutes': src.minutes, 'kind': src.group,
                'brief': t.get('brief', ''), 'brief_en': t.get('brief_en', ''),
                'deliverable': t.get('deliverable', src.deliverable), 'deliverable_en': t.get('deliverable_en', ''),
                'statement': src.statement.relative_to(layout.BENCH).as_posix(),
                '_source': n, '_terms': t.get('terms', []), '_score_notes': t.get('score_notes', {}),
            })
        name = category.get('name', category['key'])
        en = cat.get('en', name)
        categories.append({
            'key': category['key'], 'name': name, 'en': en, 'short': cat.get('short', name),
            'short_en': cat.get('short_en', en), 'icon': category['key'], 'weight': num(category.get('weight', 0)),
            'kind': tasks[0]['kind'] if tasks else None,
            'brief': cat.get('brief', ''), 'brief_en': cat.get('brief_en', ''), 'tasks': tasks,
        })
    return categories, meta.get('sections', [])


def ranks(values):
    """{id: rank} by score, highest first; equal one-decimal scores share a rank (1, 2, 2, 4); None gets None."""
    scored = sorted((v for v in values.values() if v is not None), reverse=True)
    return {k: (None if v is None else scored.index(v) + 1) for k, v in values.items()}


def rank_records(records, categories):
    ids = list(records)
    overall = ranks({i: records[i]['total'] for i in ids})
    by_cat = {c['key']: ranks({i: records[i]['categories'][c['key']] for i in ids}) for c in categories}
    by_task = {t['key']: ranks({i: records[i]['tasks'][t['key']] for i in ids}) for c in categories for t in c['tasks']}
    for i in ids:
        records[i]['rank'] = overall[i]
        records[i]['category_ranks'] = {c: by_cat[c][i] for c in by_cat}
        records[i]['task_ranks'] = {t: by_task[t][i] for t in by_task}
    return sorted(ids, key=lambda i: (overall[i] is None, overall[i] or 0, ids.index(i)))


def build_zeros(ctx, models, scores, categories):
    """zeros.json for 0分盘点: the written reason ({kind, zh, en}) of every 0 the exported scores hold, by task key and
    model id. Reasons live in zero-reasons.json by task name and model key and always follow that file (the confirmed
    snapshot freezes scores only); a 0 without a written reason is listed, and the page falls back to the grader's
    anomaly note."""
    path = ctx.project / 'publish' / 'zero-reasons.json'
    written = read_json(path) if path.is_file() else {}
    key_of = {m['id']: m['key'] for m in models}
    reasons, missing = {}, []
    for c in categories:
        for t in c['tasks']:
            by = written.get(t['_source'], {})
            for i, r in scores['scores'].items():
                if r['tasks'].get(t['key']) != 0:
                    continue
                if key_of[i] in by:
                    reasons.setdefault(t['key'], {})[i] = by[key_of[i]]
                else:
                    missing.append(f'{t["_source"]} {key_of[i]}')
    if missing:
        print('提示：这些 0 分还没写原因（zero-reasons.json）：' + '；'.join(missing))
    return {'reasons': reasons}


def build_search(models, categories, sections):
    items = [item('model', m['id'], m['name'], m['name'], m['short'],
                  [*m.get('aliases', []), m['vendor'], m['agent'], m['key']])
             for m in models]
    items += [item('task', t['key'], t['name'], t['name_en'], t['short'], [t['short_en'], *t['_terms']],
                   category=c['key'], short_en=t['short_en'])
              for c in categories for t in c['tasks']]
    items += [item('category', c['key'], c['name'], c['en'], c['short'], [c['short_en']], short_en=c['short_en'])
              for c in categories]
    items += [item('section', s['id'], s['name'], s['en'], s['name'], [],
                   **({'parent': s['parent']} if s.get('parent') else {}))
              for s in sections]
    return {'items': items}


def load_costs(topic_id):
    import costs
    return costs.load(topic_id)


def cost_source(source):
    return public_fields(source, ('name', 'name_en', 'url', 'fetched', 'usd_cny'))


def complete_record(record, categories):
    keys = {t['key'] for c in categories for t in c['tasks']}
    tasks = record.get('tasks')
    if not isinstance(tasks, dict) or tasks.keys() != keys:
        return False
    return all(type(n) in (int, float) and math.isfinite(n) for n in (record.get('total'), *tasks.values()))


def display_order(graders, labels):
    # The graders whose results count for the site: those with a label in
    # meta/graders.json, direct graders first, then paired results under their
    # label, in the file's order. The site shows task scores only; graders give
    # the anomaly notes (anonymous) and the update times.
    order = {name: i for i, name in enumerate(labels)}
    shown = [entry for entry in graders.items() if entry[1]['public_name'] in order]
    return sorted(shown, key=lambda entry: (
        entry[0] != entry[1]['public_name'], order[entry[1]['public_name']]))


def pending_state(ctx, model, name, row):
    if row['state'] == 'no_score':
        return 'unscored'
    if row['state'] in ('pending', 'grading'):
        return 'testing'
    why = row['note']
    if why == '缺少提交':
        return 'missing' if session(ctx, model, name).get('closed') else 'testing'
    return {'未评完': 'testing', '评分失败': 'failed', '未给总分': 'unscored'}[why]


def latest_result_time(task, model, graders):
    # Archives can acquire new mtimes during a move. Only on-site result files
    # participate in the website's historical "updated" date.
    ref = task.ref(model)
    stamps = []
    for key, row in graders:
        if row.get('result'):
            for phase in row['phase'].split('+'):
                live = layout.grading_dir(ref, key, phase) / 'result.json'
                try:
                    stamps.append(live.stat().st_mtime)
                except FileNotFoundError:
                    continue
    return max(stamps, default=None)


def model_record(ctx, model, categories, labels):
    evaluation = ctx.topic.evaluation
    key = model['key']
    per = evaluation.task_scores(key)
    overall = evaluation.model_scores(key)
    tasks = {}
    done = set()
    info = {}
    newest = None
    for category in categories:
        for meta in category['tasks']:
            task = ctx.topic.tasks[meta['_source']]
            row = per[task.name]
            graders = display_order(row['graders'], labels)
            detail = {}
            if row['state'] == 'done' and row['score'] is not None:
                tasks[task.key] = one(row['score'])
                done.add(task.name)
                stamp = latest_result_time(task, model['key'], graders)
                if stamp is not None:
                    newest = stamp if newest is None else max(newest, stamp)
            else:
                tasks[task.key] = None
                detail['state'] = pending_state(ctx, key, task.name, row)
            anomalies = [{'text': g['result']['anomaly']} for _, g in graders
                         if g.get('result') and g['result'].get('anomaly')]
            note = meta.get('_score_notes', {}).get(key)
            if row.get('source') in ('manual', 'no_score'):
                detail['source'] = row['source']
                if row['source'] == 'manual':
                    note = note or row['reason']
                else:
                    note = f'无分数。{row["reason"]}'
            if note:
                anomalies.append({'text': note})
            if anomalies:
                detail['anomaly'] = anomalies
            if detail:
                info[task.key] = detail
    complete = overall['complete'] and len(done) == len(ctx.topic.tasks)
    record = {
        'total': one(overall['total']) if complete else None,
        'kinds': {g['key']: one(overall['groups'][g['key']]) if all(
            t.name in done for t in ctx.topic.tasks.values() if t.group == g['key']) else None
            for g in ctx.topic.groups},
        'categories': {c['key']: one(overall['categories'][c['key']]) if all(
            t['_source'] in done for t in c['tasks']) else None for c in categories},
        'tasks': tasks,
        'status': 'ranked' if complete else 'testing',
        'done': len(done),
        'task_info': info,
    }
    return record, newest


def live_data(ctx, categories):
    entries = registry(ctx, include_audited=True)
    source, costs = load_costs(ctx.topic.id)
    labels = read_json(ctx.project / 'meta' / 'graders.json')
    records, times = {}, []
    for m in entries:
        row, timestamp = model_record(ctx, m, categories, labels)
        row['cost'] = public_cost(costs.get(m['key'], {}))
        records[m['id']] = row
        if timestamp is not None:
            times.append(timestamp)
    order = rank_records(records, categories)
    scores = {'updated': date_of(max(times)) if times else None, 'cost_source': cost_source(source),
              'order': order, 'scores': {i: records[i] for i in order}, 'notice': None}
    return [public_model(ctx, m) for m in entries], scores


def confirmed_data(ctx, categories):
    if ctx.include_private:
        raise ValueError('正式数据只能使用公开参测登记')
    try:
        snapshot = load_confirmed(ctx)
    except FileNotFoundError as exc:
        raise SystemExit(f'{ctx.topic.id} 缺少已确认成绩快照，不能正式发布') from exc
    entries = confirmed_registry(ctx, snapshot)
    models = [public_model(ctx, entries[m['id']], m.get('tested'))
              for m in snapshot['models'] if m['id'] in entries]
    scores = snapshot['scores']
    scores['scores'] = {m['id']: scores['scores'][m['id']] for m in models}
    if not all(complete_record(r, categories) for r in scores['scores'].values()):
        raise SystemExit('已确认快照含未完成全套的模型')
    source, costs = load_costs(ctx.topic.id)
    scores['cost_source'] = cost_source(source)
    for m in models:
        record = scores['scores'][m['id']]
        record['cost'] = public_cost(costs.get(m['key'], {}))
        for info in record.get('task_info', {}).values():
            if 'anomaly' in info:
                info['anomaly'] = [{'text': a['text']} for a in info['anomaly']]
    scores['order'] = rank_records(scores['scores'], categories)
    path = ctx.project / 'publish' / 'notice.json'
    notice = read_json(path).get('notice') if path.is_file() else None
    scores['notice'] = notice
    if notice:
        models, scores['scores'], scores['order'] = [], {}, []
    return models, scores


def confirm(ctx, model: str) -> None:
    if ctx.include_private:
        raise ValueError('确认成绩只使用公开参测登记')
    entry = next((m for m in registry(ctx, include_audited=True) if m['key'] == model), None)
    if entry is None:
        raise SystemExit(f'{ctx.topic.id} 没有公开登记这个型号：{model}')
    categories, _ = load_tasks(ctx)
    labels = read_json(ctx.project / 'meta' / 'graders.json')
    row, latest = model_record(ctx, entry, categories, labels)
    if row['status'] != 'ranked' or not complete_record(row, categories):
        raise SystemExit(f'{ctx.topic.id} 确认正式成绩需要全套 {len(ctx.topic.tasks)} 题完整且无评分缺口：{model}')
    try:
        snapshot = load_confirmed(ctx)
    except FileNotFoundError:
        snapshot = {'models': [], 'scores': {'updated': None, 'scores': {}}}
    mid = entry['id']
    tested = public_model(ctx, entry)['tested']
    snapshot['models'] = [m for m in snapshot['models'] if m['id'] != mid] + [
        {'id': mid, 'key': model, 'tested': tested}]
    scores = snapshot['scores']
    scores['scores'][mid] = row
    if latest is not None:
        scores['updated'] = date_of(latest)
    scores['order'] = rank_records(scores['scores'], categories)
    save_confirmed(ctx, snapshot, model)


def topic_card(ctx, models, scores):
    topic = ctx.topic
    by_id = {m['id']: m for m in models}
    ranked = [mid for mid in scores['order'] if scores['scores'][mid]['rank'] is not None]
    items = [{'model': {k: by_id[mid][k] for k in ('id', 'name', 'vendor', 'logo', 'effort')},
              'value': scores['scores'][mid]['total'], 'max': 100} for mid in ranked[:3]]
    look = read_json(ctx.project / 'meta' / 'card.json')
    notice = {}
    for lang in ('zh', 'en'):
        copy = read_json(ctx.project / 'src' / 'i18n' / lang / 'common.json')['rankNotice']
        notice[lang] = f"{copy['title']}\n{copy['scope']}"
    return {
        'id': topic.id, 'name': topic.name, 'name_en': topic.name_en, 'status': topic.website_status,
        'url': f'/{topic.id}/', 'accent': look['accent'], 'about': look['about'],
        'updated': scores['updated'] or date.today().isoformat(),
        'stats': [
            {'label': {'zh': '题目', 'en': 'Tasks'}, 'value': len(topic.tasks)},
            {'label': {'zh': '类别', 'en': 'Categories'}, 'value': len(topic.categories)},
            {'label': {'zh': '上榜型号', 'en': 'Ranked models'}, 'value': len(ranked)},
        ],
        'feature': {'kind': 'ranking', 'title': {'zh': '前 3 名', 'en': 'Top 3'}, 'notice': notice, 'items': items},
    }


def report_times(path):
    """{(型号, 题名): (原作答分钟, 合计分钟)} from the if-line report.md (run.py report): one `## 型号` section per model,
    one table row per task; 「60.0（限时）」 reads as 60.0, a dash as None."""
    def minutes(cell):
        match = re.match(r'\d+(?:\.\d+)?', cell)
        return float(match.group()) if match else None

    times, variant = {}, None
    if not path.is_file():
        return times
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.startswith('## '):
            variant = line[3:].strip()
        elif variant and line.startswith('| ') and not line.startswith('| 题目'):
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if len(cells) >= 5:
                times[(variant, cells[0])] = (minutes(cells[2]), minutes(cells[4]))
    return times


def build_unlimited(ctx, models, scores, categories):

    """unlimited.json: the 不限时 line (orchestrator/if-line/<topic>/unlimited), for the batches listed in
    meta/unlimited.json. A model continued its own timed answers, each task up to the registry's total_cap_minutes
    (the timed part included), graded again by the same guide. Task scores come from runs/<型号>/<题名>/grading/
    state.json; a task the line did not reopen keeps the model's site score only when that score is already full.
    Totals, kinds and categories go through the topic's own aggregation, exactly as the main line; gains are the
    one-decimal unlimited value minus the one-decimal main value shown on the site. Times come from report.md
    (原作答, 合计); a task not reopened keeps its timed answering time from the main line's usage records.
    A model under `compared` (meta/unlimited.json) continued answers of another effort than its site row: its scores,
    the timed scores it is compared with and its times come from that file in the line's folder (a task past the cap
    is graded on its snapshot at the cap), and its record carries that effort."""
    import usage  # read only: the timed answering time of a task the line did not reopen
    config = read_json(ctx.project / 'meta' / 'unlimited.json')
    root = layout.BENCH / 'orchestrator' / 'if-line' / ctx.topic.id / config.get('condition', 'unlimited')
    empty = {'updated': None, 'cap_minutes': None, 'order': [], 'scores': {}}
    reg_path = root / 'registry.json'
    if not reg_path.is_file():
        return empty
    reg = read_json(reg_path)
    batches = set(config.get('batches', []))
    skip = set(config.get('exclude', []))
    variants = reg.get('variants', {})
    preview = {k for k, v in variants.items() if ctx.include_private and v.get('local_preview') is True}
    wanted = [k for k, v in variants.items() if (v.get('batch', 1) in batches or k in preview) and k not in skip]
    by_key = {m['key']: m for m in models}
    times = report_times(root / 'report.md')
    evaluation = ctx.topic.evaluation
    keys = [(c, t) for c in categories for t in c['tasks']]
    records, stamps = {}, []

    def record_of(per, shown, task_time):
        """One model's record: its scores aggregated as on the main line, the timed values it is compared with
        (main), the gains and the times."""
        done = {name for name, row in per.items() if row['score'] is not None}
        complete = len(done) == len(keys)
        overall = evaluation._aggregate(per)
        record = {
            'total': one(overall['total']) if complete else None,
            'kinds': {g['key']: one(overall['groups'][g['key']]) if all(
                t.name in done for t in ctx.topic.tasks.values() if t.group == g['key']) else None
                for g in ctx.topic.groups},
            'categories': {c['key']: one(overall['categories'][c['key']]) if all(
                t['_source'] in done for t in c['tasks']) else None for c in categories},
            'tasks': {t['key']: one(per[t['_source']]['score']) for c, t in keys},
            'status': 'ranked' if complete else 'testing',
            'done': len(done),
        }

        def gain(a, b):
            return None if a is None or b is None else one(a - b)
        record['main'] = shown
        record['gain'] = {
            'total': gain(record['total'], shown['total']),
            **{part: {k: gain(record[part][k], shown[part].get(k)) for k in record[part]}
               for part in ('kinds', 'categories', 'tasks')},
        }
        original = sum(v['original'] for v in task_time.values())
        total = sum(v['total'] for v in task_time.values())
        record['time'] = ({'original': round(original, 1), 'total': round(total, 1),
                           'ratio': round(total / original, 2)} if len(task_time) == len(keys) and original else None)
        record['task_time'] = task_time
        return record

    for variant in wanted:
        model = by_key.get(variant)
        main = scores['scores'].get(model['id']) if model else None
        if main is None or main.get('status') != 'ranked':
            continue
        per, task_time, ended, missing = {}, {}, [], []
        for c, t in keys:
            name = t['_source']
            run = root / 'runs' / variant / name
            state_file = run / 'grading' / 'state.json'
            state = read_json(state_file) if state_file.is_file() else {}
            original, total = times.get((variant, name), (None, None))
            if state.get('state') == 'done' and isinstance(state.get('score'), (int, float)):
                per[name] = {'score': float(state['score']), 'state': 'done'}
                if state.get('ended'):
                    ended.append(state['ended'])
                kept = False
            elif not run.exists() and main['tasks'].get(t['key']) == 100:
                # full marks within the time limit: the line had nothing to continue
                per[name] = {'score': 100.0, 'state': 'done'}
                original = total = usage.task_runtime(ctx.topic.id, variant, name)['minutes']
                kept = True
            else:
                missing.append(name)
                continue
            if original is None or total is None:
                missing.append(name)
                continue
            task_time[t['key']] = {'original': round(original, 1), 'total': round(total, 1),
                                   'ratio': round(total / original, 2) if original else None,
                                   **({'kept': True} if kept else {})}
        if missing and variant in preview:
            if not per:
                continue
            for name in missing:
                per.setdefault(name, {'score': None, 'state': 'pending'})
        elif missing:
            print(f'不限时：{variant} 还缺 {"、".join(missing)}，暂不导出')
            continue
        shown = {'total': main['total'], 'kinds': main['kinds'], 'categories': main['categories'], 'tasks': main['tasks']}
        record = record_of(per, shown, task_time)
        # The full wall-time total may still be waiting for grading. Only use
        # a price computed after all continuations ended, for these same runs.
        folder = root / 'runs' / variant
        quote = folder / 'api-offpeak.json'
        cost = main.get('cost') or {}
        if cost.get('api_period') == 'offpeak' and quote.is_file():
            snapshot = read_json(quote)
            amount = snapshot.get('offpeak_cny')
            end_times = snapshot.get('ended', {})
            if (type(amount) in (int, float) and math.isfinite(amount) and amount >= 0
                    and snapshot.get('timed_tokens') == cost.get('tokens')
                    and set(end_times) == {t['_source'] for _, t in keys}
                    and all(end and (folder / name / 'done.json').is_file()
                            and read_json(folder / name / 'done.json').get('end') == end
                            for name, end in end_times.items())):
                record['api_offpeak_cny'] = one(amount)
                subscription = snapshot.get('subscription_offpeak_cny')
                if (type(subscription) in (int, float) and math.isfinite(subscription)
                        and subscription >= 0 and cost.get('method') == 'credits'):
                    record['subscription_offpeak_cny'] = one(subscription)
        records[model['id']] = record
        stamps += ended
    for variant, spec in config.get('compared', {}).items():
        model = by_key.get(variant)
        if not model or (scores['scores'].get(model['id']) or {}).get('status') != 'ranked':
            continue
        compared = read_json(root / spec['file'])
        cap = reg.get('total_cap_minutes')
        per, base, task_time = {}, {}, {}
        for c, t in keys:
            name = t['_source']
            row = compared['tasks'][name]
            score = row['unlimited']
            if score == 'snapshot':
                score = read_json(root / 'runs' / compared['snapshot_variant'] / name / 'grading' / 'state.json')['score']
            per[name] = {'score': float(score), 'state': 'done'}
            base[name] = {'score': float(row['max_timed']), 'state': 'done'}
            original = min(row['original_minutes'], ctx.topic.tasks[name].minutes)
            total = min(row['total_minutes'], cap) if cap else row['total_minutes']
            task_time[t['key']] = {'original': round(original, 1), 'total': round(total, 1), 'ratio': round(total / original, 2)}
        timed = evaluation._aggregate(base)
        shown = {'total': one(timed['total']),
                 'kinds': {g['key']: one(timed['groups'][g['key']]) for g in ctx.topic.groups},
                 'categories': {c['key']: one(timed['categories'][c['key']]) for c in categories},
                 'tasks': {t['key']: one(base[t['_source']]['score']) for c, t in keys}}
        records[model['id']] = record_of(per, shown, task_time) | {'effort': spec['effort']}
    order = rank_records(records, categories) if records else []
    return {
        'updated': max(stamps)[:10] if stamps else None,
        'cap_minutes': reg.get('total_cap_minutes'),
        'order': order,
        'scores': {i: records[i] for i in order},
    }


def export(ctx, out: Path, formal: bool) -> dict:
    categories, sections = load_tasks(ctx)
    models, scores = confirmed_data(ctx, categories) if formal else live_data(ctx, categories)
    static = formal or not ctx.live or not (out / 'tasks.json').is_file() or any(
        not (out / 'stems' / c['key'] / f'{t["key"]}.json').is_file()
        for c in categories for t in c['tasks'])
    write_json(out / 'scores.json', scores)
    write_json(out / 'models.json', models)
    write_json(out / 'search.json', build_search(models, categories, sections))
    write_json(out / 'zeros.json', build_zeros(ctx, models, scores, categories))
    write_json(out / 'unlimited.json', build_unlimited(ctx, models, scores, categories))
    if static:
        tasks = [c | {'tasks': [{k: v for k, v in t.items() if not k.startswith('_')} for t in c['tasks']]}
                 for c in categories]
        write_json(out / 'tasks.json', tasks)
        write_stems(ctx, categories, out)
    return topic_card(ctx, models, scores)


def summary(card: dict, out: Path) -> list[str]:
    models = {m['id']: m['name'] for m in read_json(out / 'models.json')}
    scores = read_json(out / 'scores.json')
    lines = [f'[{card["id"]}] {card["name"]}  成绩日期 {scores["updated"]}，{len(models)} 个模型']
    for mid in scores['order']:
        s = scores['scores'][mid]
        lines.append(f'  {s["rank"] or "评测中"}  {models[mid]}  {"—" if s["total"] is None else s["total"]}'
                     + ('' if s['rank'] else f'（已出 {s["done"]} 题）'))
    return lines
