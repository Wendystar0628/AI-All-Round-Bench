"""01 ヒバナ -Reloaded- · 题名锁定模块。

  概念单     CONCEPT（下面）
  笔画标注   strokes.py
  笔画处理   letters.py（方言「冷刃」、浊点换火花碎片、ナ的十字交叉擦出火花）
  主体元素   emblem.py（门闩上的心形挂锁）
  英文       english.py（-Reloaded- 和它的两根发丝、「UNFINISHED」弹窗、底线带）
  颜色层     layers.py（每层一个 render）；图层表 LAYERS 和入场在本文件
出图：python topics/审美全能/设计/logo/lockups/build/lockup.py hibana-reloaded-mv
"""
import math
from lockupkit.geom import union, diff, rect, poly, move, stroke_line
from lockupkit.run import Layer
from . import letters as LT, emblem as EM, english as EN, layers as LY
from .strokes import STROKES  # noqa: F401  （--strokes 用）

KEY = 'hibana-reloaded-mv'
TEXT = LT.TEXT
FONT = LT.FONT

CONCEPT = {
    '题名': 'ヒバナ -Reloaded-', '类别': 'MV设计',
    '一句话概念': '锁死的门闩上擦出一粒猩红的火花：冷白的ヒバ像刀，ナ的十字交叉处裂开、迸出火花；门闩上挂着一把心形的锁，心口裂了一道缝，光从缝里烧出来。',
    '气质词': ['冷峻', '锋利', '炽烈'], '物件': '门闩上的心形挂锁', '动作': '擦出火花、锁死',
    '同源媒介': '静止画 MV 的片名卡：炭灰的密室、冷白的硬光字、只有一点猩红；冰冷的引号弹窗',
    '方言': '冷刃：思源宋体 Heavy 片假名的骨架整笔重画；起笔削成往左上挑的刺，收笔是针尖或一刀斜切，没有一处圆；短弧换成硬角，长撇顺刀留弧收成针尖；竖撇粗、提横的细端收得更细；每一笔沿中线起一道刃脊，两个面一明一暗，像刀身',
    '骨架': '三个字一行，字距紧；签名字「ナ」放大 1.18 倍、头顶高出一截；角度只用水平、竖直和刀角（约 58°）',
    '母题落点': {'高潮': '「ナ」的十字交叉——两笔相撞的地方就是擦出火花的地方：横和撇在交叉处各裂开一道缝，缝里一颗四芒的火花（片头飞来的星落在这里）',
               '呼应': 'バ的两个浊点换成两片火花碎片，顺着火花迸出去的方向'},
    '主体元素': '心形挂锁：刻面的冷钢心（沿边一圈刻线）、锁眼、方折的锁梁；心口一道裂缝劈到心尖，缝里和锁眼里透出猩红；当连接件——「ナ」的横伸成门闩，锁梁挂在门闩上，门闩穿过锁梁伸进画面；锁挂在两扇门之间的竖缝上，缝里漏一线冷光，身后两圈没画完的波纹（缝和波纹合起来也像一枚准星）',
    '英文分工': '-Reloaded- 是题名的第二段（Bodoni 粗斜体），两头的连字符画成两根发丝、端头一片火花碎片；「UNFINISHED」冷的引号弹窗塞在ナ和锁之间的空当（空隙小词）；底线带 A SPARK BEHIND THE LOCKED DOOR',
    '颜色角色': {'字面': '冷白：ヒバ和 -Reloaded- 是冷白的硬光字，逆光的一圈利边', '主题色': '炭灰（底板的暗渍、锁身）',
               '阴影': '炭灰的暗调', '高光': '受光一侧的利边、火花的白芯',
               '点缀': '猩红：签名字「ナ」自发光的猩红为主，火花的芯烧白；心口的裂缝和锁眼里的光为呼应；火花溅出的几粒余烬',
               '共用金属': '冷钢（门闩、锁梁）'},
    '检查': '去色、遮掉锁和火花只剩字、缩到缩略图、白底黑底',
}

# ------------------------------------------------------------------ 版式（舞台像素；画板左上 = 介绍页上锁定的原点）

ARTBOARD = (1100, 520)
S, SH = 236, 278                  # ヒ、バ 的字号；签名字「ナ」的字号
XH, BH = 60, 312                  # ヒ 的原点、基线（ヒ 的刺尖落在 x≈100）
XB, BB = 290, 312                 # バ
XN, BN = 503, 328                 # ナ
BOLT_X1 = 1004                    # 门闩伸到这里（再往外是伸进画面的几何线）
BOLT_W = 7.0                      # 门闩粗
LOCK = (870, 300)                 # 心的中心
HAIR = 2.4                        # 发丝线宽 = 本题最细的笔画（-Reloaded- 的发丝）
REL = dict(x=100, base=422, size=86, trail=58)   # -Reloaded-：左边那根连字符的起点、基线（= 收底的基线）、字号、右边那根的长
BASE = 422                        # 收底的基线：-Reloaded- 坐在上面；底线带接在右边那根连字符后面、和它同一条中线
POP = (660, 250)                  # 「UNFINISHED」弹窗的左上角


def arc_hair(cx, cy, r, a0, a1, w):
    """一段发丝圆弧（屏幕角度，度）"""
    n = max(12, int(abs(a1 - a0) / 3))
    pts = [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
    return stroke_line(pts, w)


def geometry(tok):
    T = LT.letters()
    T['ヒ'].place(XH, BH, S)
    T['バ'].place(XB, BB, S)
    T['ナ'].place(XN, BN, SH)
    na = T['ナ']
    spark_c = na.to_stage(LT.SPARK)
    tip = na.to_stage((952, 500))
    bolt_y = tip[1]
    E = EM.emblem(LOCK, bolt_y=bolt_y)
    # 门闩：从「ナ」横的箭头尖里抽出来的一根冷钢杆，穿过锁梁，末端一刀斜切；锁梁的左腿压在它前面（那一段挖掉）
    bx0 = tip[0] - 30
    bolt = poly([(bx0, bolt_y - BOLT_W / 2), (BOLT_X1 - 8, bolt_y - BOLT_W / 2), (BOLT_X1, bolt_y + BOLT_W / 2), (bx0, bolt_y + BOLT_W / 2)])
    lx, rx, sw = E['legs']
    bolt_vis = diff(bolt, rect(lx - sw / 2 - 1.6, bolt_y - 10, lx + sw / 2 + 1.6, bolt_y + 10))
    glyphs = [g.stage_path() for g in T]
    text = union(glyphs)
    hero = glyphs[2]
    char_y = [(g.base - 0.80 * g.size, g.base + 0.03 * g.size) for g in T]
    spark = na.stage(LT.spark())
    R = EN.reloaded(REL['x'], REL['base'], REL['size'], HAIR, trail=REL['trail'])
    R['base'] = REL['base']
    pop = EN.popup(*POP)
    # 底线带：接在右边那根连字符的火花碎片后面，小型大写的中线对齐连字符（一句话从 -Reloaded- 里接着说下去）
    caps, cw = EN.caps('A SPARK BEHIND THE LOCKED DOOR', 0, 0)
    cx0 = R['dash_r'][1] + 12
    caps = move(caps, cx0, R['dash_y'] + 4.5)
    band_line = rect(cx0 + cw + 12, R['dash_y'] - HAIR * 0.3, cx0 + cw + 48, R['dash_y'] + HAIR * 0.3)
    # 锁后面两圈波纹：锁梁弹开时荡出去的，各缺一段（没画完）
    kx, ky = LOCK[0], LOCK[1] - 6
    ripples = [arc_hair(kx, ky, 116, -150, 38, HAIR * 0.55), arc_hair(kx, ky, 132, -36, 48, HAIR * 0.45),
               arc_hair(kx, ky, 132, 150, 196, HAIR * 0.45)]
    # 门缝：锁挂在两扇门之间那道竖缝上（门闩横着跨过它），缝里漏出一线冷光；靠锁的一段亮，往两头断成长—短—短；碰到底线带断开
    seam = []
    cy0, cy1 = R['dash_y'] - 9, R['dash_y'] + 7
    for y0, y1 in ((96, 112), (118, 126), (132, 216), (370, cy0), (cy1, cy1 + 12), (cy1 + 18, cy1 + 24), (cy1 + 30, cy1 + 34)):
        seam.append(rect(LOCK[0] - 0.8, y0, LOCK[0] + 0.8, y1))
    seam = union(seam)
    G = {
        'title': T, 'text': text, 'hero': hero, 'glyphs': glyphs, 'char_y': char_y, 'spark': spark, 'spark_c': spark_c,
        'bolt': bolt, 'bolt_vis': bolt_vis, 'bolt_x0': bx0, 'bolt_y': bolt_y, 'emblem': E, 'rel': R, 'pop': pop, 'caps': caps,
        'band_line': band_line, 'ripples': ripples, 'seam': seam,
        # 底板的几团（cx, cy, rx, ry, 浓度）：字一行、-Reloaded- 一行、锁一团，连成一片
        'plate_blobs': [(452, 214, 400, 118, 1.0), (330, 398, 262, 52, 0.95), (874, 282, 132, 150, 1.0), (640, 330, 200, 70, 0.8), (250, 330, 190, 46, 0.85)],
        'baseline': BASE,
        'tag': {'x': 104, 'y': 58},
        'star': {'x': round(spark_c[0], 2), 'y': round(spark_c[1], 2), 's': 17, 'long': 3.0, 'tall': 2.4},
        'anchors': {'spark': [round(spark_c[0], 2), round(spark_c[1], 2)], 'lock': [LOCK[0], LOCK[1]],
                    'keyhole': [kx, ky], 'bolt_end': [BOLT_X1, round(bolt_y, 2)]},
        # 伸进画面的那一根：门闩的延长（门闩是「ナ」横的延伸），线宽 = 发丝；冷白，越远越淡
        'geo': {'out': {'x': BOLT_X1, 'y': round(bolt_y, 2), 'dx': 1, 'dy': 0, 'len': 120, 'route': 'swing', 'lead': 36,
                        'overshoot': False, 'w': HAIR, 'cap': 'butt', 'rgb': '226,232,238', 'stops': [[0, 0.9], [0.6, 0.55], [1, 0.12]]}},
        'enter': {'geo': {'at': 0.64, 'dur': 0.3}, 'star': {'at': HIT - 0.01, 'dur': 0.12}, 'tag': {'at': 0.1, 'dur': 0.24}},
    }
    return G


# ------------------------------------------------------------------ 图层（从后往前）和入场
# at、dur 占整段入场的比例（片头一格 0.8 秒、介绍页 2.4 秒）。故事是“锁上，擦出火花”（kind 见 ae.js「01 ヒバナ -Reloaded-」）：
#   暗渍从火花那一点一格一格地漫开（错帧的台阶）；冷白的ヒバ像冷光管通电，闪两下亮定；「ナ」先是没点着的冷铁色，已经读得清；
#   锁从上面落下来挂好，门闩从「ナ」的横里抽出来、穿过锁梁——锁死的那一刻擦出火花：交叉处一闪（矢量星芒同时亮），「ナ」过曝一下落成猩红；
#   心口的裂缝随后烧亮，两圈波纹绕着锁眼荡出去（各缺一段）；-Reloaded- 滑进来，「UNFINISHED」弹窗闪出来，底线带从左往右拉开，
#   门闩的延长线最后伸进画面。
HIT = 0.36                                                    # 门闩锁死、擦出火花的那一刻（整段进度）


def _spark_at():
    k = SH / 1000
    return [round(XN + LT.SPARK[0] * k, 1), round(BN - LT.SPARK[1] * k, 1)]


SPK = _spark_at()
KEYHOLE = [LOCK[0], LOCK[1] - 6]

LAYERS = [
    Layer('plate', 'plate', LY.render_plate, enter={'at': 0.0, 'dur': 0.3, 'kind': 'grow', 'from': SPK, 'soft': 0.4, 'steps': 7}),
    Layer('seam', 'line', LY.render_seam, enter={'at': 0.02, 'dur': 0.2, 'kind': 'wipe', 'dir': 'down', 'soft': 0.2}),
    Layer('ripples', 'line', LY.render_ripples, enter={'at': 0.46, 'dur': 0.26, 'kind': 'trace', 'from': KEYHOLE, 'start': -90, 'soft': 0.08}),
    Layer('shackle', 'emblem', LY.render_shackle, enter={'at': 0.06, 'dur': 0.2, 'kind': 'focus', 'dy': -22, 'blur': 5}),
    Layer('bolt', 'emblem', LY.render_bolt, enter={'at': 0.24, 'dur': 0.12, 'kind': 'wipe', 'dir': 'right', 'soft': 0.06}),
    Layer('lock', 'emblem', LY.render_lock, enter={'at': 0.06, 'dur': 0.2, 'kind': 'focus', 'dy': -22, 'blur': 5}),
    Layer('crack', 'emblem', LY.render_crack, enter={'at': 0.42, 'dur': 0.16, 'kind': 'ignite', 'dark': 0}),
    Layer('text', 'text', LY.render_text, enter={'at': 0.02, 'dur': 0.18, 'kind': 'hibana-flicker', 'jolt': 6}),
    Layer('hero', 'hero', LY.render_hero, enter={'at': 0.04, 'dur': 0.46, 'kind': 'hibana-strike', 'hit': round((HIT - 0.04) / 0.46, 3)}),
    Layer('band', 'line', LY.render_band, enter={'at': 0.5, 'dur': 0.22, 'kind': 'wipe', 'dir': 'right', 'soft': 0.1}),
    Layer('reloaded', 'en', LY.render_reloaded, enter={'at': 0.3, 'dur': 0.22, 'kind': 'slide', 'dx': -26}),
    Layer('popup', 'en', LY.render_popup, enter={'at': 0.56, 'dur': 0.14, 'kind': 'hibana-flicker', 'pattern': [[0, 0], [0.2, 1], [0.35, 0], [0.55, 1]]}),
    Layer('caps', 'en', LY.render_caps, enter={'at': 0.5, 'dur': 0.24, 'kind': 'wipe', 'dir': 'right', 'soft': 0.1}),
    Layer('spark', 'glint', LY.render_spark, enter={'at': HIT - 0.01, 'dur': 0.12, 'kind': 'flash'}),
]


def small(tok):
    """一行：ヒバナ -Reloaded-。刃形留着，火花的缝不开（小了看不清）；签名字「ナ」是自发光的猩红；-Reloaded- 是 Bodoni 粗斜体，
    两根连字符是两段细线"""
    T = LT.letters(detail='small')
    size = 640                                               # -Reloaded- 的字号（字体单位，汉字 1000）
    word, w = EN.text_path(EN.DIDONE_I, 'Reloaded', size, 150, 0, tracking=-0.005, location={'wght': 700})
    y = EN.HYPHEN_Y * size
    dash = union(rect(30, -y - 14, 128, -y + 14), rect(150 + w + 22, -y - 14, 150 + w + 120, -y + 14))
    rel = union(word, dash).transform(1, 0, 0, -1, 0, 0)     # 舞台（y 朝下）→ 字体单位（y 朝上）
    chars = [g.path() for g in T] + [rel]
    adv = [0.94, 0.96, 0.98, (150 + w + 130) / 1000]

    def face(C, mask, tone):
        return LY.phosphor_small(C, mask, tone, tok)
    return {'chars': chars, 'hero': 2, 'face': face, 'advance': adv}
