"""评一份答卷：编译，与六支正式对手各比 48 局，换算成绩。中断后用同一输出目录继续。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess

from common import HERE, LIMITS, compile_cpp, play
from rating import VERSION, performance

JOBS = 6


def prepare(source, out):
    """返回不能比赛的原因，可以比赛时返回 None。"""
    if not source.is_file():
        return 'missing'
    raw = source.read_bytes()
    try:
        if b'\0' in raw or len(raw.decode('utf-8')) > LIMITS['max_source_chars']:
            return 'invalid_source'
    except UnicodeDecodeError:
        return 'invalid_source'
    try:
        compile_cpp(source, out / 'player', capture_output=True)
    except subprocess.CalledProcessError as exc:
        (out / 'compile.log').write_bytes(exc.stderr)
        if exc.stderr.startswith(b'bwrap:'):  # 沙箱没启动，不是答卷的问题
            raise
        return 'compile_error'
    return None


def series(out):
    panel = json.loads((HERE / 'baselines.json').read_bytes())['ratings']
    seeds = json.loads((HERE / 'seeds.json').read_bytes())
    slots = [(name, track, seat) for track in range(len(seeds)) for name in panel for seat in (0, 1)]
    games = out / 'games'
    games.mkdir(exist_ok=True)

    def one(slot):
        name, track, seat = slot
        pair = (name, 'player') if seat else ('player', name)
        return play(games, f'{name}-{track + 1:02d}{"ba"[seat == 0]}', seeds[track], *pair, player=out / 'player')

    stats = {name: dict(wins=0, losses=0) for name in panel}
    faults, broken = {}, []
    with ThreadPoolExecutor(JOBS) as pool:
        for n, (slot, game) in enumerate(zip(slots, pool.map(one, slots)), 1):
            name, track, seat = slot
            me, other = game['seats'][seat], game['seats'][1 - seat]
            if other['fault'] and not me['fault']:
                broken.append(f'{name}-{track + 1:02d}{"ba"[seat == 0]}')
            stats[name]['wins' if game['winner'] == seat else 'losses'] += 1
            if me['fault']:
                faults[me['fault']] = faults.get(me['fault'], 0) + 1
            if n % 48 == 0:
                print(f'{n}/{len(slots)}', flush=True)
    if broken:  # 对手故障的局作废，再次运行时补赛
        for key in broken:
            (games / f'{key}.json').unlink()
        raise SystemExit(f"对手故障 {len(broken)} 局（{'、'.join(broken)}），已作废。再次运行即可补赛。")
    wins = sum(s['wins'] for s in stats.values())
    return dict(status='complete', games=len(slots), wins=wins, losses=len(slots) - wins,
                **performance(wins, list(panel.values())), by_opponent=stats, faults=faults)


def run(answer, out):
    out.mkdir(parents=True, exist_ok=True)
    status = prepare(answer / 'racing/player.cpp', out)
    report = dict(status=status, games=0, score_100=0.0, score=0.0) if status else series(out)
    report['version'] = VERSION
    (out / 'result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return report


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--answer', type=Path, required=True, help='答案目录，内含 racing/player.cpp')
    ap.add_argument('--out', type=Path, required=True)
    args = ap.parse_args()
    report = run(args.answer.resolve(), args.out.resolve())
    print(json.dumps({k: v for k, v in report.items() if k != 'version'}, ensure_ascii=False))
