"""双艇竞速：由总胜场反推表现 Elo，再按三段直线换算得分。"""
from decimal import Decimal, ROUND_HALF_UP
from math import fsum

VERSION = 1
PER_OPPONENT = 48
GAMES = 288
# 评分曲线。最强对手固定为 2000 Elo，与它实力相当得满分。
NODES = ((-400, 0), (400, 20), (1200, 50), (2000, 100))


def cents(number):
    return float(Decimal(str(number)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def convert(elo):
    """表现 Elo 换算为未舍入的单项分（百分制）。"""
    if elo <= NODES[0][0]:
        return float(NODES[0][1])
    for (x0, y0), (x1, y1) in zip(NODES, NODES[1:]):
        if elo <= x1:
            return y0 + (y1 - y0) * (elo - x0) / (x1 - x0)
    return float(NODES[-1][1])


def expected(elo, ratings):
    return PER_OPPONENT * fsum(1 / (1 + 10 ** ((r - elo) / 400)) for r in ratings)


def performance(wins, ratings):
    """ratings 为六支对手的固定 Elo。全胜、全负没有有限的表现 Elo。"""
    if wins in (0, GAMES):
        full = 100.0 if wins else 0.0
        return dict(elo=None, score_100=full, score=full / 2)
    lo, hi = min(ratings) - 4000, max(ratings) + 4000
    for _ in range(64):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if expected(mid, ratings) < wins else (lo, mid)
    elo = (lo + hi) / 2
    raw = convert(elo)
    return dict(elo=cents(elo), score_100=cents(raw), score=cents(raw / 2))
