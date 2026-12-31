"""双艇竞速练习。同一条赛道换边各比一局。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory, mkdtemp

ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / 'config.json').read_bytes())
LIMITS = CONFIG['limits']
REASONS = dict(finish='完赛', timeout='超时计数归零', limit='满 500 回合比进度', fault='对方故障')
FAULTS = dict(cpu=' CPU 超时', wall='墙钟超时', exit='程序退出', output='输出不合规')


def build(source, target):
    raw = source.read_bytes()
    if b'\0' in raw or len(raw.decode('utf-8')) > LIMITS['max_source_chars']:
        raise SystemExit(f"{source} 必须是无 NUL 的 UTF-8 源码，最多 {LIMITS['max_source_chars']} 个字符。")
    key = hashlib.sha256(raw + (ROOT / 'racing.hpp').read_bytes() + (ROOT / 'config.json').read_bytes()).hexdigest()
    cached = ROOT / 'runs/.build' / key
    if not cached.is_file():
        cached.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['g++', *CONFIG['compile_flags'], '-I', str(ROOT), str(source), '-lm', '-o', str(target)], check=True)
        part = cached.with_name(target.parent.name + target.name)  # 几个练习进程可能同时写缓存
        shutil.copyfile(target, part)
        part.replace(cached)
    shutil.copyfile(cached, target)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('player', type=Path, help='己方 C++17 源码')
    ap.add_argument('--vs', default='A', help='A、B 或另一份 .cpp 源码')
    ap.add_argument('--seed', type=int, default=42, help='第一条赛道的种子')
    ap.add_argument('--pairs', type=int, default=1, help='赛道条数，种子依次加 1，每条换边两局')
    ap.add_argument('--jobs', type=int, default=1, help='同时进行的局数，每局占用两个处理器')
    ap.add_argument('--out', type=Path, help='新建的结果目录，默认在 racing/runs/ 下')
    args = ap.parse_args()
    if not sys.platform.startswith('linux'):
        ap.error('只支持 Linux。在 PowerShell 中用 wsl.exe --exec python3 运行。')
    sparring = args.vs in ('A', 'B')
    if args.out:
        out = args.out.resolve()
        out.mkdir(parents=True)
    else:
        (ROOT / 'runs').mkdir(exist_ok=True)
        out = Path(mkdtemp(prefix='games-', dir=ROOT / 'runs'))
    with TemporaryDirectory(prefix='racing-') as tmp:
        work = Path(tmp)
        shutil.copyfile(ROOT / 'tools/arena', work / 'arena')
        build(args.player, work / 'me')
        if sparring:
            shutil.copyfile(ROOT / 'sparring' / args.vs, work / 'opponent')
        else:
            build(Path(args.vs), work / 'opponent')
        for name in ('arena', 'me', 'opponent'):
            (work / name).chmod(0o755)

        def play(n):
            seed, seat, key = args.seed + n // 2, n % 2, f'{n + 1:04d}'
            command = ['./arena', '--seed', str(seed), '--replay', str(out / f'{key}.txt'), '--result', str(out / f'{key}.json')]
            for option in ('first_wall_ms', 'step_wall_ms', 'mem_mb', 'stack_mb'):
                command += ['--' + option.replace('_', '-'), str(LIMITS[option])]
            command += ['--first-ms', str(LIMITS['first_cpu_ms']), '--step-ms', str(LIMITS['step_cpu_ms'])]
            me = ['--bot', 'me', './me', '--log', str(out / f'{key}.log')]
            other = ['--bot', args.vs if sparring else 'other', './opponent'] + (['--untimed'] if sparring else [])
            subprocess.run(command + (other + me if seat else me + other), cwd=work, check=True)
            return key, seat, json.loads((out / f'{key}.json').read_bytes())

        wins = 0
        with ThreadPoolExecutor(args.jobs) as pool:
            for key, seat, game in pool.map(play, range(2 * args.pairs)):
                me, other = game['seats'][seat], game['seats'][1 - seat]
                won = game['winner'] == seat
                wins += won
                reason = '己方' + FAULTS[me['fault']] if me['fault'] else REASONS[game['reason']]
                print(f"{key}  种子 {game['seed']}  {'后手' if seat else '先手'}  {'胜' if won else '负'}  {reason}  "
                      f"{game['turns']} 回合  过点 {me['passed']}:{other['passed']}  "
                      f"己方 CPU 首回合 {me['first_cpu_ms']:.0f} ms，其余最高 {me['max_cpu_ms']:.1f} ms", flush=True)
    print(f'对 {args.vs} 共 {2 * args.pairs} 局，{wins} 胜 {2 * args.pairs - wins} 负。记录在 {out}')


if __name__ == '__main__':
    main()
