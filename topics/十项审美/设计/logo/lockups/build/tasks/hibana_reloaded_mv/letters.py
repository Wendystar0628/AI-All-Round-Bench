"""01 ヒバナ -Reloaded- · 笔画处理（字体单位，1000 em，y 朝上）。

方言「冷刃」：思源宋体 Heavy 片假名的骨架，三个字的每一笔都按同一把刀重画——
  1. 刃     宋体的圆头圆尾一律削成刃：起笔的头削成往左上挑的一根刺，收笔是针尖或一刀斜切，没有一处圆；
  2. 硬折   短弧换成硬角（ヒ的竖弯在底角一刀倒角、提的头是一个硬钩）；长撇顺刀留弧，弧收成针尖；
  3. 一把刀 斜切都用同一个刀角（KNIFE），火花碎片也顺着它；
  4. 对比   竖、撇粗，提和横的细端收得更细（冷、利）。
呼应：所有的点（バ的浊点）换成火花碎片——两头尖的细菱，顺着火花迸出去的方向。
高潮：「ナ」的十字交叉处被擦出一粒火花：横和撇在交叉处各裂开一道缝，缝里是一颗四芒的火花（spark()，单独一层画）；
     火花的中心记在锚点 spark（片头飞来的星落在这里）。「ナ」的横向右伸成门闩（排版里接，见 __init__.py）。
"""
import math
import numpy as np
from lockupkit.geom import diff, poly
from lockupkit.strokes import Title
from lockupkit.surgery import shard
from lockupkit import paths
from .strokes import STROKES

FONT = paths.SONG_HEAVY
TEXT = 'ヒバナ'

KNIFE = 58.0                       # 刀角：斜切口和火花碎片的走向（度，从水平量）
SPARK = (490.0, 512.0)             # 「ナ」十字交叉的中心（字体单位）


def bez(p0, p1, p2, p3, n=28):
    t = np.linspace(0, 1, n)[:, None]
    P = [np.array(p, float) for p in (p0, p1, p2, p3)]
    return (1 - t) ** 3 * P[0] + 3 * (1 - t) ** 2 * t * P[1] + 3 * (1 - t) * t ** 2 * P[2] + t ** 3 * P[3]


def sweep(curve, wfun, head_l=(), head_r=(), tail=()):
    """沿一条中线长一把刃：左右两边按 wfun(t) 的宽偏出去。head_l / head_r 是起笔一端左、右两边另加的点（刺、肩），
    tail 是收笔一端另加的点（斜切口；不给就是针尖）。左 = 顺着走向的左手边。"""
    c = np.asarray(curve, float)
    n = len(c)
    L, R = [], []
    for i in range(n):
        d = c[min(i + 1, n - 1)] - c[max(i - 1, 0)]
        d = d / (np.linalg.norm(d) + 1e-9)
        nn = np.array([-d[1], d[0]])
        w = wfun(i / (n - 1))
        L.append(c[i] + nn * w / 2)
        R.append(c[i] - nn * w / 2)
    pts = list(head_l)[::-1] + [tuple(q) for q in L] + list(tail) + [tuple(q) for q in R[::-1]] + list(head_r)
    return poly(pts)


# ------------------------------------------------------------------ 重画的笔画（字体单位）

def hi_ti():
    """ヒ的提：从竖里长出来、往右上一路加粗，收成一个往上挑的硬钩"""
    return poly([(340, 316), (716, 440), (762, 520), (590, 676), (606, 604), (618, 552), (346, 384)])


def hi_shuwan():
    """ヒ的竖弯：头削成往左上挑的刺，竖直落下，底角一刀倒角，往右一路收成一把斜切的刃"""
    return poly([(170, 718), (266, 784), (394, 664), (366, 604), (366, 176), (412, 128), (760, 166), (912, 152),
                 (836, 30), (310, -20), (246, 64), (248, 646)])


def ba_pie():
    """バ的撇：头削成往左上挑的刺和一个硬肩，顺刀弯下去收成针尖"""
    c = bez((390, 452), (370, 320), (228, 168), (2, 40), 30)
    return sweep(c, lambda t: 178 * (1 - t) ** 0.8 + 2, head_l=[(476, 470)], head_r=[(262, 580), (352, 606)])


def ba_na():
    """バ的捺：针尖起笔，顺刀弯下去一路加粗，收笔一刀斜切"""
    c = bez((506, 588), (650, 500), (782, 380), (800, 236), 30)
    return sweep(c, lambda t: 6 + 172 * t ** 0.85, tail=[(888, 236), (716, 92)])


def na_heng():
    """ナ的横：左端一根往左下挑的刺，往右加粗，收成箭头一样的刃（全量锁定里再往右伸成门闩）"""
    return poly([(44, 554), (128, 500), (430, 530), (690, 574), (800, 598), (952, 500), (800, 446), (542, 450),
                 (300, 396), (198, 356)])


def na_pie():
    """ナ的撇：头削成刺和硬肩，竖直落下穿过横，顺刀弯向左下收成针尖"""
    c = bez((492, 470), (488, 250), (400, 60), (190, -84), 30)
    return sweep(c, lambda t: 128 * (1 - t) ** 0.75 + 2,
                 head_l=[(552, 640), (576, 704)], head_r=[(428, 700), (356, 758), (458, 816)])


def spark_shard(s, length=230, w=66, k=0.6):
    """一片火花碎片（浊点的新形）：顺着火花迸出去的方向，尾在左上、头在右下，两头尖"""
    c = s.point(0.5)
    a = math.radians(-KNIFE)
    d = np.array([math.cos(a), math.sin(a)])
    t, h = c - d * length * 0.45, c + d * length * 0.55
    return shard(tuple(t), tuple(h), w, k)


def star4(cx, cy, rx, ry, waist, rot=0.0):
    """四芒：横向 rx、竖向 ry，腰收到 waist（字体单位）"""
    pts = []
    for i in range(8):
        a = math.radians(rot + 45 * i)
        r = (rx if i % 4 == 0 else ry) if i % 2 == 0 else waist
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return poly(pts)


def spark_slot():
    """十字交叉处裂开的缝：比火花大一圈的四芒，横、竖两向裂进横画和撇里"""
    x, y = SPARK
    return star4(x, y, 178, 168, 46)


def spark():
    """缝里的那颗火花：细长的四芒（横芒顺着横画、竖芒顺着撇的上段），比缝小一圈留出一道暗缝"""
    x, y = SPARK
    return star4(x, y, 150, 140, 18)


def letters(detail='full'):
    """返回排版前的 Title。detail='small' 给小形态：火花的缝不开（小了看不清），只留字形"""
    T = Title(FONT, TEXT, STROKES)
    T.s('ヒ1').variant(hi_ti())
    T.s('ヒ2').variant(hi_shuwan())
    T.s('バ1').variant(ba_pie())
    T.s('バ2').variant(ba_na())
    T.q(type='点').variant(spark_shard)
    T.s('ナ1').variant(na_heng())
    T.s('ナ2').variant(na_pie())
    T['ナ'].anchors['spark'] = SPARK
    if detail == 'full':
        T['ナ'].op(lambda p: diff(p, spark_slot()))
    return T
