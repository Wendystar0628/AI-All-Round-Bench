"""Grade the two parts of 算法对抗 (Windows). Finished parts are reused, unfinished ones continue."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
RACING = HERE / '双艇竞速'
sys.path.insert(0, str(RACING))
from rating import GAMES, VERSION as RACING_VERSION

PAINT = HERE / '涂色大战'
KIT = HERE.parents[1] / 'statements/算法对抗/Battlecode2025'
ENGINE = r'Battlecode2025\engine\battlecode25-java-3.1.0.jar'
PAINT_GAMES = 450
PAINT_VERSION = 5


def read(path):
    return json.loads(path.read_bytes())


def mounted(path):
    if len(path.drive) != 2 or not path.is_absolute():
        raise ValueError(f'WSL 评分需要本机绝对路径 {path}')
    return '/mnt/' + path.drive[0].lower() + '/' + path.relative_to(path.anchor).as_posix()


def matches(mode, out, answer=None):
    # 在工作目录里编译裁判并开赛（start）或续赛（resume）。
    jdk = Path(os.environ.get('JAVA_HOME', ''))
    if mode == 'start':
        out.mkdir()
        shutil.copytree(KIT, out/KIT.name)
    subprocess.run([jdk/'bin/javac.exe', '-proc:none', '--release', '21', '-encoding', 'UTF-8',
                    '-classpath', ENGINE, '-d', 'judge', r'Battlecode2025\Battle.java', HERE/'Grade.java'],
                   cwd=out, check=True)
    subprocess.run([jdk/'bin/java.exe', '-Xmx1g', '-Dfile.encoding=UTF-8', f"-Dpaint.bots={PAINT/'bots'}",
                    '-Dpaint.jobs=6', '-classpath', f'judge;{ENGINE}', 'Grade', mode,
                    *([answer] if mode == 'start' else [])], cwd=out, check=True,
                   creationflags=subprocess.BELOW_NORMAL_PRIORITY_CLASS)  # 涂色不计时，让着计时的竞速


def paint(answer, out):
    if not (answer / 'player/RobotPlayer.java').is_file():
        return dict(status='missing', version=PAINT_VERSION, games=0, score_100=0, score=0)
    if not (out/'result.json').exists():
        # 编译出的队伍还没落盘就断开时，从头开赛。
        if out.exists() and not (out/'classes/player/RobotPlayer.class').is_file():
            shutil.rmtree(out)
        matches('resume' if out.exists() else 'start', out, answer)
    return read(out/'result.json')


def racing(answer, out):
    if not (answer/'racing/player.cpp').is_file():
        return dict(status='missing', version=RACING_VERSION, games=0, score_100=0, score=0)
    if not (out/'result.json').exists():
        subprocess.run(['wsl.exe','-d','Ubuntu','--exec','python3','-B',mounted(RACING/'judge.py'),
                        '--answer',mounted(answer),'--out',mounted(out)], check=True)
    return read(out/'result.json')


def item(name, data):
    errors = dict(missing='未提交规定入口文件', invalid_submission='Java 编译或入口检查失败',
                  invalid_source='源码不符合提交规格', compile_error='C++ 编译失败或超限')
    if data['status'] != 'complete':
        reason = errors[data['status']]
    elif name == '双艇竞速':
        rating = f"{data['elo']:.2f}" if data['elo'] is not None else (
            '无有限上界（全胜）' if data['wins'] == GAMES else '无有限下界（全负）')
        reason = (f"六支对手换边共 {data['wins']}/{GAMES} 胜，表现 Elo {rating}，"
                  f"单项 {data['score_100']:.2f}/100，计入合卷 {data['score']:.2f}/50")
    else:
        rating = f"{data['elo']:.2f}" if data['elo'] is not None else (
            '无有限上界（全胜）' if data['wins'] == PAINT_GAMES else '无有限下界（全负）')
        direct = data['opponents']['OldButGold']
        reason = (f"七队 75 图换边共 {data['wins']}/{PAINT_GAMES} 胜，表现 Elo {rating}，"
                  f"对 Old But Gold 实际 {direct['wins']}/150 胜（{direct['win_rate']:.2%}），等效胜率 {data['equivalent_rate']:.2%}，"
                  f"单项 {data['score_100']:.2f}/100，计入合卷 {data['score']:.2f}/50")
    return dict(name=name, max=50, score=data['score'], reason=reason)


def run(answer, out):
    out.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(2) as pool:  # 两部分同时跑
        a, b = pool.submit(paint, answer, out/'paint'), pool.submit(racing, answer, out/'racing')
    a, b = a.result(), b.result()
    items = [item('涂色大战',a), item('双艇竞速',b)]
    total = sum(Decimal(str(i['score'])) for i in items)
    summary = (f"涂色大战 {a['score_100']:.2f}/100（折合 {a['score']:.2f}/50），"
               f"双艇竞速 {b['score_100']:.2f}/100（折合 {b['score']:.2f}/50），合计 {total:.2f}/100。")
    report = dict(task='算法对抗', complete=True, items=items, score=float(total), summary=summary,
                  metrics=dict(paper_version='arena-pair-v14', scoring_version=11, paint=a, racing=b))
    (out/'result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--answer', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    print(run(args.answer.resolve(), args.out.resolve())['summary'])
