"""把影片模板的字体转成网页用的 WOFF2，写到 src/assets/fonts/ 和 src/styles/fonts.css。

    uv run --no-project --with fonttools --with brotli python website/topics/decathlonhard/scripts/fonts.py

思源宋体按 unicode-range 切片。本站文字里出现的字排在前面，按出现次数分成小片，常用字在同几片里，
浏览器只下载页面用到的几片。站上大量加字以后重跑一次，片会重新分。
"""
from collections import Counter
from pathlib import Path
import re

from fontTools import subset
from fontTools.ttLib import TTFont

SITE = Path(__file__).resolve().parents[1]
BENCH = SITE.parents[2]
SRC = BENCH / 'videos/topics/decathlonhard/template/fonts'      # 只读
OUT, CSS = SITE / 'src/assets/fonts', SITE / 'src/styles/fonts.css'

LATIN = sorted({*range(0x20, 0x7F), *range(0xA0, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2212, 0x20AC})
# 中文里的引号、破折号、省略号和间隔号归思源宋体，不给西文字体
CJK_PUNCT = {0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0xB7}
WESTERN = [c for c in LATIN if c not in CJK_PUNCT]
DIGITS = [ord(c) for c in '0123456789']
WIDTH = 610                      # 等宽数字的字宽


def ranges(codes):
    codes, out = sorted(codes), []
    for c in codes:
        if out and c == out[-1][1] + 1:
            out[-1][1] = c
        else:
            out.append([c, c])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in out)


def cut(source, codes, name, features, edit=None):
    font = TTFont(SRC / source)
    codes = [c for c in codes if c in font.getBestCmap()]
    opts = subset.Options(layout_features=features, hinting=False, notdef_outline=True, drop_tables=['DSIG'])
    s = subset.Subsetter(opts)
    s.populate(unicodes=codes)
    s.subset(font)
    if edit:
        edit(font)
    font.flavor = 'woff2'
    font.save(OUT / name)
    return codes


def tabular(font):
    """数字改成同一字宽，字形在格里居中。Libre Bodoni 自带的数字宽窄不一，竖着排对不齐。"""
    glyf, hmtx, gvar, cmap = font['glyf'], font['hmtx'], font['gvar'], font.getBestCmap()
    for c in DIGITS:
        g = cmap[c]
        points, control = glyf._getCoordinatesAndControls(g, hmtx.metrics)
        for v in gvar.variations[g]:                       # 末尾四个是字宽控制点，各字重同宽
            v.calcInferredDeltas(points, control.endPts)
            half = round(v.coordinates[-3][0] / 2)
            v.coordinates = [(round(x) - half, round(y)) for x, y in v.coordinates[:-4]] + [(0, 0)] * 4
        dx = round((WIDTH - hmtx[g][0]) / 2)
        glyf[g].coordinates.translate((dx, 0))
        glyf[g].recalcBounds(glyf)
        hmtx[g] = (WIDTH, glyf[g].xMin)
    del font['HVAR']


def corpus():
    """本站文字、再到专题和影片文档里的用字次数"""
    han = lambda s: Counter(c for c in s if ord(c) > 0x2E7F or ord(c) in CJK_PUNCT)
    read = lambda files: han(''.join(f.read_text(encoding='utf-8', errors='ignore') for f in files if f.is_file()))
    own = [f for d in ('src', 'content', 'meta', 'docs') for f in (SITE / d).rglob('*') if f.suffix in {'.json', '.js', '.md', '.html'}]
    near = [*(BENCH / 'topics/十项高难').rglob('*.md'), *(BENCH / 'videos/topics/decathlonhard/docs').rglob('*.md')]
    return read(own), read(near)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.woff2'):
        old.unlink()
    css = ['/* 由 scripts/fonts.py 生成，不手改 */']

    def face(family, name, weight, codes, style='normal'):
        css.append(f'@font-face{{font-family:"{family}";font-style:{style};font-weight:{weight};font-display:swap;'
                   f'src:url("../assets/fonts/{name}") format("woff2");unicode-range:{ranges(codes)}}}')

    face('Bodoni', 'bodoni.woff2', '400 700', cut('LibreBodoni.ttf', WESTERN, 'bodoni.woff2', ['kern', 'liga', 'mark', 'ccmp', 'locl']))
    face('Bodoni', 'bodoni-italic.woff2', '400 700', cut('LibreBodoni-Italic.ttf', WESTERN, 'bodoni-italic.woff2', ['kern', 'liga', 'mark', 'ccmp', 'locl']), 'italic')
    face('Bodoni Num', 'bodoni-num.woff2', '400 700', cut('LibreBodoni.ttf', DIGITS, 'bodoni-num.woff2', [], tabular))
    face('Mono', 'mono.woff2', '100 800', cut('JetBrainsMono.ttf', WESTERN, 'mono.woff2', ['ccmp', 'mark']))

    own, near = corpus()
    have = set(TTFont(SRC / 'SerifSC.ttf').getBestCmap())
    latin = [c for c in WESTERN if c in have]
    face('Song', 'song-latin.woff2', '200 900', cut('SerifSC.ttf', latin, 'song-latin.woff2', ['kern', 'ccmp', 'locl']))
    rest = have - set(latin)
    order = lambda counts, chars: sorted(chars, key=lambda c: (-counts[chr(c)], c))
    used = order(own, [c for c in rest if own[chr(c)]])
    known = order(near, [c for c in rest if not own[chr(c)] and near[chr(c)]])
    rare = sorted(c for c in rest if not own[chr(c)] and not near[chr(c)])
    slices = [group[i:i + n] for group, n in ((used, 130), (known, 220), (rare, 420)) for i in range(0, len(group), n)]
    for i, codes in enumerate(slices, 1):
        name = f'song-{i:02}.woff2'
        face('Song', name, '200 900', cut('SerifSC.ttf', codes, name, ['kern', 'palt', 'halt', 'locl', 'ccmp', 'vert', 'vrt2']))
    CSS.write_text('\n'.join(css) + '\n', encoding='utf-8', newline='\n')
    size = sum(f.stat().st_size for f in OUT.glob('*.woff2'))
    print(f'{len(slices)} 片宋体，本站用字 {len(used)} 个在前 {-(-len(used) // 130)} 片，共 {size / 1e6:.1f} MB')


main()
