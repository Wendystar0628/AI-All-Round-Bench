"""十项全能设计题复测。优先使用同卷 Opus 实评，仅在缺少 Opus 时估算。"""
import argparse
import json
import math
import re
import sys
from pathlib import Path


def normalize(name):
    name = re.sub(r'(?<![\d.])0+(?=\d)', '', re.sub(r'\s+', '', name))
    return re.sub(r'[（(][^（）()]*[）)]$', '', name) or name


def number(value):
    return type(value) in (float, int) and math.isfinite(value)


def read_sheet(path):
    text = path.read_text(encoding='utf-8-sig')
    if path.suffix.lower() != '.md':
        return json.loads(text)
    title = re.search(r'^#\s+(.+?)\s*·\s*评分表[（(]([^）)]+)[）)]', text, re.M)
    if not title or re.search(r'历史配对拟合|Opus\s*(估算|拟合)|仅复用 Sol|本表由.*拟合', text, re.I):
        raise ValueError('请使用原始实评表')
    items = []
    for line in text.splitlines():
        if not line.strip().startswith('|'):
            continue
        parts = [s.strip() for s in line.strip().strip('|').split('|')]
        if len(parts) < 3 or not re.fullmatch(r'\d+(?:\.\d+)?', parts[1]):
            continue
        try:
            score = float(parts[-1])
        except ValueError:
            raise ValueError(f'{parts[0]} 缺少有效得分') from None
        items.append(dict(name=parts[0], max=float(parts[1]), score=score))
    if not items:
        raise ValueError('空白评分表，请提供已填的原始分项')
    return dict(task=title[1], grader=title[2], complete=True, items=items)


def scores(result, spec, role):
    if not isinstance(result, dict) or result.get('complete') is not True:
        raise ValueError(f'{role} 需要完整实评结果')
    if ('fit' in result or result.get('synthetic') or 'opus_fitted' in result or 'fit_version' in result
            or result.get('score_source') in ('fitted', 'estimated') or result.get('opus_source') == 'fitted'):
        raise ValueError('不得把拟合结果当成实评')
    if result.get('task', spec['name']) not in (spec['name'], spec['key']):
        raise ValueError(f'{role} 题名不符')
    allowed = {'sol': ('GPT 6.1 Sol', 'Sol', 'codex'), 'opus': ('Claude Opus 5.5', 'Opus 5.5', 'opus_cli', 'claude')}
    if 'grader' in result and result['grader'] not in allowed[role]:
        raise ValueError(f'{role} 评分员不符')
    if not isinstance(result.get('items'), list):
        raise ValueError('缺少分项列表')
    out = {}
    for item in result['items']:
        if not isinstance(item, dict) or not isinstance(item.get('name'), str):
            raise ValueError('无效分项')
        key = normalize(item['name'])
        if key not in spec['items'] or key in out:
            raise ValueError(f'未知或重复分项 {key}')
        full, value = item.get('max'), item.get('score')
        if not number(full) or full != spec['items'][key]['max']:
            raise ValueError(f'{key} 满分与本版指南不符')
        if not number(value) or not 0 <= value <= full:
            raise ValueError(f'{key} 得分无效')
        out[key] = value
    if out.keys() != spec['items'].keys():
        raise ValueError('缺少分项 ' + '、'.join(sorted(spec['items'].keys() - out.keys())))
    return out


def estimate_gap(spec, rates, total):
    """Return the Opus minus Sol gap, choosing exactly one calibration."""
    items = spec['items']
    lo, hi = spec['sol_range']
    bounded = min(hi, max(lo, total))
    local = spec.get('estimate')
    if local:
        method = local['method']
        if method == 'ae_item_contrast' and spec['key'] == 'ae-editor':
            width = local['width']

            def contrast(key):
                return math.fsum(v['max'] * min(width, max(-width, rates[key] - rates[j]))
                                 for j, v in items.items()) / 100

            delta = local['offset'] + local['slope'] * (bounded - 65) / 25
            delta += math.fsum(v['max'] * v['contrast'] * contrast(k) for k, v in items.items())
        elif method == 'os_shortfall' and spec['key'] == 'nested-os':
            gap = math.fsum(v['max'] * max(0., local['cutoff'] - rates[k]) for k, v in items.items())
            delta = local['offset'] + local['slope'] * min(gap, local['limit'])
        elif method == 'jelly_median_hinge' and spec['key'] == 'jelly-tank':
            delta = local['offset'] + local['slope'] * max(0., bounded - local['pivot'])
        else:
            raise ValueError('逐题参数与题目不匹配')
        return min(total, max(-total, delta))
    if spec['key'] in ('ae-editor','nested-os','jelly-tank'):
        raise ValueError('缺少逐题参数，请使用与脚本配套的 opus_fit.json')
    variance = math.fsum(v['max'] * (rates[k] - total / 100) ** 2
                         for k, v in items.items()) / 100
    z = (bounded - 65) / 25
    a, b, c, d = spec['coefficients']
    delta = a + b*z + c*z*z + d*variance
    return delta * total / lo if total < lo else delta


def predict(sol, spec):
    """按题估计总分差，再将各分项投影到这个总分。仅使用同题 Sol 实测分。"""
    items = spec['items']
    total = math.fsum(sol.values())
    if not total:
        return dict.fromkeys(items, 0.0)
    rates = {k: sol[k] / v['max'] for k, v in items.items()}
    delta = estimate_gap(spec, rates, total)
    # 没有任何实测得分的分项不补分。其他分项只在各自满分内调整。
    free = {k: v for k, v in items.items() if sol[k] > 0}
    target = min(sum(v['max'] for v in free.values()), max(0.0, total + delta))
    if not target:
        return dict.fromkeys(items, 0.0)
    initial = {k: rates[k] + v['bias'] + v['slope'] * (rates[k] - total/100)
               for k, v in free.items()}

    def value(key, shift):
        return free[key]['max'] * min(1.0, max(0.0, initial[key] + shift))

    left, right = -max(initial.values()), 1 - min(initial.values())
    for _ in range(55):
        mid = (left + right) / 2
        if math.fsum(value(k, mid) for k in free) < target:
            left = mid
        else:
            right = mid
    return {k: value(k, right) if k in free else 0.0 for k in items}


def combine(spec, version, sol_result, opus_result=None):
    sol = scores(sol_result, spec, 'sol')
    measured = opus_result is not None
    if measured and isinstance(opus_result, dict):
        for field in ('submission_id', 'submission_sha256'):
            if field in sol_result and field in opus_result and sol_result[field] != opus_result[field]:
                raise ValueError('Sol 与 Opus 使用的提交不同')
    peer = scores(opus_result, spec, 'opus') if measured else predict(sol, spec)

    def parts(x, y):
        return dict(sol=x, opus_measured=y if measured else None,
                    opus_fitted=None if measured else y, combined=(x+y)/2)

    result = dict(task=spec['name'], score_source='measured' if measured else 'fitted',
                  **parts(math.fsum(sol.values()), math.fsum(peer.values())))
    if not measured:
        lo, hi = spec['sol_range']
        local = spec.get('estimate')
        result['fit'] = dict(version=version, synthetic=True, source_grader='codex',
                             task_key=spec['key'], scope='task' if local else 'shared',
                             calibration=local['method'] if local else 'base',
                             error_p90=spec['error_p90'], extrapolation=not lo <= result['sol'] <= hi)
        if local:
            result['fit']['error_mae'] = spec['error_mae']
    result['items'] = [dict(name=k, max=v['max'], **parts(sol[k], peer[k]))
                       for k, v in spec['items'].items()]
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--task', required=True, help='专题清单中的题目 key 或中文题名')
    parser.add_argument('--sol', required=True, type=Path, help='Sol 实评表 .md 或 result.json')
    parser.add_argument('--opus', type=Path, help='同卷独立 Opus 实评，有此参数时禁止拟合')
    parser.add_argument('--output', type=Path, help='新建 JSON 文件，省略时输出到终端')
    args = parser.parse_args()
    try:
        package = json.loads(Path(__file__).with_suffix('.json').read_bytes())
        spec = next((t for t in package['tasks'].values() if args.task in (t['key'], t['name'])), None)
        if spec is None:
            raise ValueError('仅支持六道主动设计题')
        if args.opus and args.opus.samefile(args.sol):
            raise ValueError('两位评分员应使用各自的独立实评')
        sol = read_sheet(args.sol)
        opus = read_sheet(args.opus) if args.opus else None
        if args.opus and opus is None:
            raise ValueError('Opus 实评文件为空')
        data = combine(spec, package['version'], sol, opus)
        text = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + '\n'
        if args.output:
            with args.output.open('x', encoding='utf-8') as f:
                f.write(text)
        else:
            sys.stdout.reconfigure(encoding='utf-8')
            sys.stdout.write(text)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
