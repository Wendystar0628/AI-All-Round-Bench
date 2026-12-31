"""编译裁判、启动器、六支正式对手、两支陪练和标定用的中间程序，并更新随题发放的练习程序。"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil

from common import BIN, HERE, KIT, compile_cpp

RAW = HERE.parents[2] / 'authoring/算法对抗/双艇竞速/原始资料'
# 正式对手的键与 baselines.json 一致。A、B 是陪练。最后四支只在标定时用来衔接。
SOURCES = {
    'arena': HERE / 'arena.cpp',
    'launch': HERE / 'launch.cpp',
    'tejas': RAW / 'tejas/csb.cpp',
    'matsearch': RAW / 'mattsoh/mad_pod_bot_search.cpp',
    'matv4': RAW / 'mattsoh/mad_pod_bot_v4.cpp',
    'mattsoh': RAW / 'mattsoh/mad_pod_bot.cpp',
    'nova101': RAW / 'novapod/novapod_submit_v101_candidate.cpp',
    'novapod': RAW / 'novapod/novapod_v115b_g7b_submit.cpp',
    'A': RAW / 'inoryy/main.cpp',
    'B': RAW / 'mattsoh/mad_pod_bot_v5.cpp',
    'regis770': RAW / 'regis/maspodlegend770thbestalltime.cpp',
    'regis245': RAW / 'regis/madpod_best245thlegendbeam.cpp',
    'nova90': RAW / 'novapod/novapod_submit_v90.cpp',
    'nova108': RAW / 'novapod/novapod_v108_lattice.cpp',
}


def build(name):
    compile_cpp(SOURCES[name], BIN / name,
                () if name in ('arena', 'launch') else ('-std=gnu++17', '-w', '-Wno-narrowing'))
    print(name, (BIN / name).stat().st_size, flush=True)


if __name__ == '__main__':
    BIN.mkdir(exist_ok=True)
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(build, SOURCES))
    for name, target in (('arena', 'tools/arena'), ('A', 'sparring/A'), ('B', 'sparring/B')):
        (KIT / target).parent.mkdir(exist_ok=True)
        shutil.copyfile(BIN / name, KIT / target)
