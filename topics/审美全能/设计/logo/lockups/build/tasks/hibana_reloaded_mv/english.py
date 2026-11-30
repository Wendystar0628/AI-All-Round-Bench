"""01 ヒバナ -Reloaded- · 英文（舞台坐标）。英文一类字体：Didone（Libre Bodoni，斜体和正体）。

  -Reloaded-  题名的第二段：Bodoni 粗斜体；两头的连字符画成两根发丝（和字最细的笔画同粗），外端是一片火花碎片
  弹窗小词    「UNFINISHED」：冷的引号弹窗（直角引号是两只发丝的角），塞在「ナ」右下、撇和锁之间的空当里（空隙小词）
  底线带      A SPARK BEHIND THE LOCKED DOOR：小型大写拉开字距，坐在一根发丝上
"""
from lockupkit.geom import union, rect, move
from lockupkit.latin import text_path
from lockupkit.surgery import shard
from lockupkit import paths

DIDONE = paths.DIDONE
DIDONE_I = paths.DIDONE_I
HYPHEN_Y = 0.214          # Bodoni 斜体连字符的中线（em，基线往上）


def reloaded(x, base, size, hair, lead=46, trail=78, gap=10, wght=700):
    """-Reloaded-：返回 {'word' 字, 'dash' 两根连字符发丝和端头的火花碎片, 'x0', 'x1' 字的左右, 'dash_y'}。
    x 是左边那根连字符的起点；字从 x + lead + gap 开始"""
    xw = x + lead + gap
    word, w = text_path(DIDONE_I, 'Reloaded', size, xw, base, tracking=-0.005, location={'wght': wght})
    b = word.bounds
    y = base - HYPHEN_Y * size
    # 斜体连字符的发丝：左边一根接到 R 的左下，右边一根从 d 后面伸出去
    x_l1 = b[0] - gap + 0.06 * size
    x_r0 = b[2] + gap
    left = rect(x, y - hair / 2, x_l1, y + hair / 2)
    right = rect(x_r0, y - hair / 2, x_r0 + trail, y + hair / 2)
    tips = union(shard((x - 26, y), (x + 4, y), 7.5, 0.55), shard((x_r0 + trail + 30, y), (x_r0 + trail - 4, y), 7.5, 0.55))
    return {'word': word, 'dash': union(left, right, tips), 'x0': b[0], 'x1': b[2], 'dash_y': y,
            'dash_r': (x_r0, x_r0 + trail + 30), 'top': b[1]}


def caps(text, x, base, size=12, track=0.27, wght=500):
    """小型大写拉开字距"""
    return text_path(DIDONE, '  '.join(text.split()), size, x, base, tracking=track, location={'wght': wght})


def popup(x, y, word='UNFINISHED', size=10.5, track=0.26, hair=1.6, pad=(10, 7)):
    """冷的引号弹窗：左上一只「、右下一只」（发丝的直角），中间一行小型大写。x, y 是弹窗左上角。返回 {'text', 'marks', 'box'}"""
    t, w = text_path(DIDONE, word, size, 0, 0, tracking=track, location={'wght': 600})
    cap = 0.72 * size
    W = w + pad[0] * 2
    H = cap + pad[1] * 2
    t = move(t, x + pad[0], y + pad[1] + cap)
    arm = 12
    mk = union(rect(x, y, x + arm, y + hair), rect(x, y, x + hair, y + arm),
               rect(x + W - arm, y + H - hair, x + W, y + H), rect(x + W - hair, y + H - arm, x + W, y + H))
    return {'text': t, 'marks': mk, 'box': (x, y, x + W, y + H)}
