"""Bradley–Terry likelihood and the score scale in section 10 of the Go task."""
import math

ELO_PER_LOG_ODDS = 400 / math.log(10)


def probability(rating, opponent):
    delta = (rating - opponent) / ELO_PER_LOG_ODDS
    e = math.exp(-abs(delta))
    return 1 / (1 + e) if delta >= 0 else e / (1 + e)


def fit_ladder(tiers, games, pseudo_wins=0.0):
    """Fit BT with first tier at zero. A game is (a, b, score_a), or (winner, loser)."""
    # The normal judge reads the frozen opponent ratings and never needs NumPy.
    import numpy as np

    if not math.isfinite(pseudo_wins) or pseudo_wins < 0:
        raise ValueError("每对每方的伪胜数必须有限且非负")
    size = len(tiers)
    if size < 2 or len(set(tiers)) != size:
        raise ValueError("校准需要至少两档且名称互不相同")
    idx = {name: i for i, name in enumerate(tiers)}
    wins = np.zeros((size, size), dtype=int)
    draws = np.zeros_like(wins)
    for game in games:
        if len(game) == 2:
            a, b = game
            score = 1
        else:
            a, b, score = game
        if a not in idx or b not in idx or a == b or score not in (0, 0.5, 1):
            raise ValueError("校准记录中的档位或得分无效")
        i, j = idx[a], idx[b]
        if score == 0.5:
            draws[i, j] += 1
            draws[j, i] += 1
        elif score == 1:
            wins[i, j] += 1
        else:
            wins[j, i] += 1
    points = wins + draws / 2
    # Each draw contributes positive score in both directions.
    reach = points > 0
    np.fill_diagonal(reach, True)
    for k in range(size):
        reach |= reach[:, [k]] & reach[[k], :]
    finite_mle = bool(reach.all())
    if not finite_mle and pseudo_wins == 0:
        i, j = map(int, np.argwhere(~reach)[0])
        raise ValueError(f"无有限最大似然解：{tiers[i]} 到 {tiers[j]} 缺少有向胜局路径；"
                         "请增加不同种子的换边循环赛。若持续分离，调整或增设过渡档后重新校准。")

    i, j = np.triu_indices(size, 1)
    # Pseudo-wins go only to pairs that actually met, so unplayed pairs do not pull tiers together.
    played = (points + points.T)[i, j] > 0
    n = (points + points.T)[i, j] + 2 * pseudo_wins * played
    w = points[i, j] + pseudo_wins * played
    design = np.eye(size)[i, 1:] - np.eye(size)[j, 1:]
    theta = np.zeros(size - 1)

    def likelihood(x):
        d = design @ x
        return float(np.sum(w * d - n * np.logaddexp(0, d)))

    for _ in range(100):
        d = design @ theta
        p = np.exp(-np.logaddexp(0, -d))
        gradient = design.T @ (w - n * p)
        info = (design.T * (n * p * (1 - p))) @ design
        if np.max(np.abs(gradient)) < 1e-9 + n.sum() * 1e-12:
            break
        step = np.linalg.solve(info, gradient)
        before = likelihood(theta)
        fraction = 1.0
        while fraction > 1e-8 and likelihood(theta + fraction * step) < before - 1e-12:
            fraction *= 0.5
        if fraction <= 1e-8:
            raise ValueError("校准似然优化未收敛，不能冻结")
        theta += fraction * step
    else:
        raise ValueError("校准似然优化未收敛，不能冻结")

    cov = np.zeros((size, size))
    cov[1:, 1:] = np.linalg.inv(info) * ELO_PER_LOG_ODDS ** 2
    ratings = np.r_[0, theta] * ELO_PER_LOG_ODDS
    gaps = []
    for a in range(size - 1):
        b = a + 1
        se = math.sqrt(max(0, cov[a, a] + cov[b, b] - 2 * cov[a, b]))
        gap = float(ratings[b] - ratings[a])
        gaps.append({"lower": tiers[a], "upper": tiers[b], "gap": gap,
                     "se": se, "approx_95_interval": [gap - 1.96 * se, gap + 1.96 * se]})
    return {"ratings": dict(zip(tiers, ratings.tolist())),
            "wins_matrix": wins.tolist(), "draws_matrix": draws.tolist(),
            "points_matrix": points.tolist(), "games": int(points.sum()), "adjacent": gaps,
            "method": "symmetric_pseudo_wins" if pseudo_wins else "unregularized_mle",
            "pseudo_wins_per_side_per_pair": pseudo_wins, "finite_unregularized_mle": finite_mle}


def validate_ratings(ratings):
    if (len(ratings) < 2 or not all(math.isfinite(r) for r in ratings)
            or any(b - a <= 1e-7 for a, b in zip(ratings, ratings[1:]))):
        raise ValueError("档位实力值并非严格递增或存在数值并列；检查相邻档战绩，"
                         "增加不同种子的换边对局，或调整档位后重新校准")


def performance_rating(pair, games_per_opponent, points):
    """Fit one performance Elo to two equally sampled opponents, smoothing once in total."""
    validate_ratings(pair)
    if len(pair) != 2 or type(games_per_opponent) is not int or games_per_opponent < 1:
        raise ValueError("定级赛须有两档对手，各下相同的正整数局")
    n = 2 * games_per_opponent
    if not 0 <= points <= n or (2 * points) % 1:
        raise ValueError("定级赛积分无效")
    target = (points + 0.5) / (n + 1)
    # Against either opponent alone, this offset would yield exactly the target.
    offset = ELO_PER_LOG_ODDS * math.log((points + 0.5) / (n - points + 0.5))
    low, high = pair[0] + offset, pair[1] + offset
    for _ in range(64):
        mid = (low + high) / 2
        if sum(probability(mid, opponent) for opponent in pair) < 2 * target:
            low = mid
        else:
            high = mid
    return (low + high) / 2


def rating_se(rating, pair, games_per_opponent):
    """Approximate sampling error with the two opponents held fixed."""
    ps = [probability(rating, opponent) for opponent in pair]
    return ELO_PER_LOG_ODDS / math.sqrt(games_per_opponent * sum(p * (1 - p) for p in ps))


def rating_scale(ratings, tiers, games_per_opponent):
    validate_ratings(list(ratings.values()))
    opponents = {tier: 1000 + ratings[tier] - ratings[tiers[0]] for tier in tiers}
    values = list(opponents.values())
    validate_ratings(values)
    return {"opponent_elo": opponents,
            "min_elo": performance_rating(values[:2], games_per_opponent, 0),
            "max_elo": values[-1]}


def score_from_elo(rating, scale):
    """Map unrounded Elo linearly to 100 points. Drawing level with the strongest tier is full marks."""
    lo, hi = scale["min_elo"], scale["max_elo"]
    if not math.isfinite(rating) or not lo < hi:
        raise ValueError("Elo 或换算范围无效")
    fraction = min(1, max(0, (rating - lo) / (hi - lo)))
    return math.floor(1000 * fraction + 0.5) / 10
