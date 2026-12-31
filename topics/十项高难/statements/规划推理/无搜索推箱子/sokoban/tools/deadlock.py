#!/usr/bin/env python3
r"""确定性的推箱子不可解判定引擎。

供随题工具和离线评分端共享。只能识别部分无解局面，未报警不保证可解。

各项检查如下。
  L1. 静态目标反拉不可达死格（Simple Dead Squares）
  L2. 玩家侧单箱不可达死格
  L3. 最大不动点双向冻结死锁（Greatest Fixed Point Freeze Deadlock）
  L4. 对角线阶梯链死锁
  L5. 冻结转墙玩家连通域 + 1-箱可达二分图最大匹配死锁（Hall 容量定理）
  L6. 封闭围栏缩减棋盘精确反证（Closed-Corral Reduced-Board Exhaustion，
      确定性固定节点上限 CORRAL_STATE_CAP，与机器快慢无关）
"""
from collections import deque
from dataclasses import dataclass
from typing import Dict, FrozenSet, List, Optional, Set, Tuple

Pos = Tuple[int, int]
DIRS: Tuple[Pos, ...] = ((-1, 0), (1, 0), (0, -1), (0, 1))
CORRAL_STATE_CAP = 800
CORRAL_MAX_ZONE_BOXES = 8
DIAG_MAX_CHAIN = 24


@dataclass(frozen=True)
class DeadlockVerdict:
    dead: bool
    code: str = ""
    reason: str = ""
    frozen: FrozenSet[Pos] = frozenset()


class SoundDeadlockChecker:
    """预计算单关静态表，逐推检查能否证明已进入死局。"""

    def __init__(self, w: int, h: int, walls: Set[Pos], goals: Set[Pos], player0: Pos):
        self.w = w
        self.h = h
        self.walls = frozenset(walls)
        self.goals = frozenset(goals)
        self.goal_list = sorted(goals)
        self.goal_index = {g: i for i, g in enumerate(self.goal_list)}

        # 1. 可通行内部格（从初态人物位置忽略箱子洪泛）
        inside: Set[Pos] = {player0}
        q = deque([player0])
        while q:
            r, c = q.popleft()
            for dr, dc in DIRS:
                np = (r + dr, c + dc)
                if 0 <= np[0] < h and 0 <= np[1] < w and np not in self.walls and np not in inside:
                    inside.add(np)
                    q.append(np)
        self.inside = frozenset(inside)

        # 2. L1: 静态反拉可达格（alive）与各目标单箱反拉距离表
        self.goal_pull_dist: List[Dict[Pos, int]] = []
        alive: Set[Pos] = set()
        for g in self.goal_list:
            dm: Dict[Pos, int] = {g: 0}
            dq = deque([g])
            while dq:
                r, c = dq.popleft()
                d = dm[(r, c)]
                for dr, dc in DIRS:
                    # 正向推：人站 p=(r-2dr,c-2dc) 推箱从 x=(r-dr,c-dc) 到 (r,c)
                    x = (r - dr, c - dc)
                    p = (r - 2 * dr, c - 2 * dc)
                    if x in self.inside and p in self.inside and x not in dm:
                        dm[x] = d + 1
                        dq.append(x)
            self.goal_pull_dist.append(dm)
            alive.update(dm.keys())
        self.alive = frozenset(alive)

        # 3. L2: 玩家侧单箱不可达表 + 单箱静态可达目标位掩码
        self._build_sidedead_and_goal_masks()

        # 4. L5 缓存：按永久冻结箱子集合 F* 缓存每个剩余目标的反拉可达格
        self._weff_pull_cache: Dict[FrozenSet[Pos], Dict[Pos, Set[Pos]]] = {}
        # 5. L6 缓存：同一次检查内缓存 (F*, zone, player_min_cell, corral_id) -> bool
        self._corral_cache: Dict[Tuple, bool] = {}

    def _build_sidedead_and_goal_masks(self) -> None:
        # 对每个地板格 c，计算去掉 c 后 inside\{c} 的连通分量（最多 4 个）
        self.side_label: Dict[Pos, Optional[Dict[Pos, int]]] = {}
        for c in self.inside:
            comp: Dict[Pos, int] = {}
            k = 0
            for dr, dc in DIRS:
                nb = (c[0] + dr, c[1] + dc)
                if nb not in self.inside or nb in comp:
                    continue
                comp[nb] = k
                q = deque([nb])
                while q:
                    ur, uc = q.popleft()
                    for d2r, d2c in DIRS:
                        v = (ur + d2r, uc + d2c)
                        if v != c and v in self.inside and v not in comp:
                            comp[v] = k
                            q.append(v)
                k += 1
            self.side_label[c] = comp if k > 1 else None

        def get_side(box_pos: Pos, player_pos: Pos) -> int:
            lbl = self.side_label.get(box_pos)
            if lbl is None:
                return 0
            return lbl.get(player_pos, -1)

        self._get_side = get_side

        # 对每个目标 g 做反向 BFS，顺便记录 (box_pos, side_k) -> 可达目标 bitmask
        self.side_goal_mask: Dict[Tuple[Pos, int], int] = {}
        for gi, g in enumerate(self.goal_list):
            bit = 1 << gi
            visited: Set[Tuple[Pos, int]] = set()
            q = deque()
            max_k = 4 if self.side_label.get(g) is not None else 1
            for k in range(max_k):
                st = (g, k)
                visited.add(st)
                q.append(st)
                self.side_goal_mask[st] = self.side_goal_mask.get(st, 0) | bit
            while q:
                y, ky = q.popleft()
                for dr, dc in DIRS:
                    x = (y[0] - dr, y[1] - dc)
                    p = (y[0] - 2 * dr, y[1] - 2 * dc)
                    if x not in self.inside or p not in self.inside:
                        continue
                    if get_side(y, x) != ky:
                        continue
                    kx = get_side(x, p)
                    if kx < 0:
                        continue
                    u = (x, kx)
                    if u not in visited:
                        visited.add(u)
                        q.append(u)
                        self.side_goal_mask[u] = self.side_goal_mask.get(u, 0) | bit

    def _is_blocked_wall_or_set(self, p: Pos, bset: Set[Pos]) -> bool:
        return not (0 <= p[0] < self.h and 0 <= p[1] < self.w) or p in self.walls or p in bset

    def greatest_fixed_point_frozen(self, boxes: Set[Pos], extra_walls: FrozenSet[Pos] = frozenset()) -> Set[Pos]:
        """L3: 计算最大不动点永久冻结集合 F*（绝对无误报）。"""
        F = set(boxes)
        walls = self.walls | extra_walls if extra_walls else self.walls
        alive = self.alive
        h, w = self.h, self.w

        def blocked_axis(pos: Pos, dr: int, dc: int) -> bool:
            p1 = (pos[0] - dr, pos[1] - dc)
            p2 = (pos[0] + dr, pos[1] + dc)
            if not (0 <= p1[0] < h and 0 <= p1[1] < w) or p1 in walls or p1 in F:
                return True
            if not (0 <= p2[0] < h and 0 <= p2[1] < w) or p2 in walls or p2 in F:
                return True
            if p1 not in alive and p2 not in alive:
                return True
            return False

        changed = True
        while changed and F:
            changed = False
            to_remove = []
            for b in F:
                if not (blocked_axis(b, 1, 0) and blocked_axis(b, 0, 1)):
                    to_remove.append(b)
            if to_remove:
                for b in to_remove:
                    F.remove(b)
                changed = True
        return F

    def _diag_chain_dead(self, boxes: Set[Pos], pushed_to: Pos, player: Pos) -> bool:
        """L4: 对角线阶梯链死锁检测（100% 数学精确）。"""
        walls = self.walls
        goals = self.goals
        h, w = self.h, self.w

        def is_wall(p: Pos) -> bool:
            return not (0 <= p[0] < h and 0 <= p[1] < w) or p in walls

        def blocked(p: Pos) -> bool:
            return is_wall(p) or p in boxes

        def is_inner(p: Pos) -> bool:
            if p == player or blocked(p):
                return False
            r, c = p
            return (
                blocked((r - 1, c))
                and blocked((r + 1, c))
                and blocked((r, c - 1))
                and blocked((r, c + 1))
            )

        def check_chain(c0: Pos, delta: int) -> bool:
            # 沿 (dr=+1, dc=delta) 方向扫描内格 I_0..I_{k-1}
            # 对偶偏移：a = (-1, 0)（上），b = (0, -delta)（R 链为左，L 链为右）
            k = 0
            while k < DIAG_MAX_CHAIN and is_inner((c0[0] + k, c0[1] + k * delta)):
                k += 1
            if k == 0 or (k >= DIAG_MAX_CHAIN and is_inner((c0[0] + k, c0[1] + k * delta))):
                return False
            last = (c0[0] + k - 1, c0[1] + (k - 1) * delta)
            a = (-1, 0)
            b = (0, -delta)

            wall_start = is_wall((c0[0] + a[0], c0[1] + a[1])) and is_wall((c0[0] + b[0], c0[1] + b[1]))
            cap_a = (c0[0] - 1, c0[1] - delta)
            if not wall_start and not blocked(cap_a):
                return False

            wall_end = is_wall((last[0] - a[0], last[1] - a[1])) and is_wall((last[0] - b[0], last[1] - b[1]))
            cap_b = (last[0] + 1, last[1] + delta)
            if not wall_end and not blocked(cap_b):
                return False

            c_a = (not wall_start) and (cap_a in boxes) and (cap_a not in goals)
            c_b = (not wall_end) and (cap_b in boxes) and (cap_b not in goals)

            has = [False] * (k + 1)
            bad = [False] * (k + 1)
            ng = [False] * k

            def add_pair(m: int, p: Pos) -> None:
                if p in boxes:
                    has[m] = True
                    if p not in goals:
                        bad[m] = True

            for m in range(k):
                x = (c0[0] + m, c0[1] + m * delta)
                ng[m] = x not in goals
                add_pair(m, (x[0] + a[0], x[1] + a[1]))
                add_pair(m, (x[0] + b[0], x[1] + b[1]))
            add_pair(k, (last[0] - a[0], last[1] - a[1]))
            add_pair(k, (last[0] - b[0], last[1] - b[1]))

            memo: Dict[Tuple[int, int], bool] = {}

            def seg_dead(lo: int, hi: int) -> bool:
                key = (lo, hi)
                if key in memo:
                    return memo[key]
                sa = c_a if lo == 0 else ng[lo - 1]
                sb = c_b if hi == k - 1 else ng[hi + 1]
                obl = sa or sb or any(bad[m] for m in range(lo, hi + 2))
                if not obl:
                    memo[key] = False
                    return False
                for m in range(lo, hi + 1):
                    if has[m + 1]:
                        d = (sa or bad[lo] or ng[lo]) if m == lo else seg_dead(lo, m - 1)
                        if not d:
                            memo[key] = False
                            return False
                    if has[m]:
                        d = (sb or bad[hi + 1] or ng[hi]) if m == hi else seg_dead(m + 1, hi)
                        if not d:
                            memo[key] = False
                            return False
                memo[key] = True
                return True

            return seg_dead(0, k - 1)

        seen: Set[Tuple[Pos, int]] = set()
        tr, tc = pushed_to
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if dr == 0 and dc == 0:
                    continue
                n = (tr + dr, tc + dc)
                if not is_inner(n):
                    continue
                for delta in (1, -1):
                    c0 = n
                    steps = 0
                    while is_inner((c0[0] - 1, c0[1] - delta)):
                        c0 = (c0[0] - 1, c0[1] - delta)
                        steps += 1
                        if steps > DIAG_MAX_CHAIN:
                            break
                    if steps > DIAG_MAX_CHAIN:
                        continue
                    key = (c0, delta)
                    if key in seen:
                        continue
                    seen.add(key)
                    if check_chain(c0, delta):
                        return True
        return False

    def _weff_goal_reach(self, frozen: FrozenSet[Pos]) -> Dict[Pos, Set[Pos]]:
        """计算以 walls ∪ frozen 为永久墙时，每个剩余目标的 1-箱反拉可达格集合（带缓存）。"""
        cached = self._weff_pull_cache.get(frozen)
        if cached is not None:
            return cached
        eff_inside = self.inside - frozen
        res: Dict[Pos, Set[Pos]] = {}
        for g in self.goal_list:
            if g in frozen:
                continue
            reach: Set[Pos] = {g}
            q = deque([g])
            while q:
                r, c = q.popleft()
                for dr, dc in DIRS:
                    x = (r - dr, c - dc)
                    p = (r - 2 * dr, c - 2 * dc)
                    if x in eff_inside and p in eff_inside and x not in reach:
                        reach.add(x)
                        q.append(x)
            res[g] = reach
        self._weff_pull_cache[frozen] = res
        return res

    def _bipartite_matching_dead(self, unfrozen: List[Pos], frozen: FrozenSet[Pos], player: Pos) -> bool:
        """L5: 1-箱可达目标二分图最大匹配（Hall 定理），匹配数不足则 100% 无解。"""
        if not unfrozen:
            return False
        rem_goals = [g for g in self.goal_list if g not in frozen]
        if len(rem_goals) < len(unfrozen):
            return True

        weff_reach = self._weff_goal_reach(frozen) if frozen else None
        adj: List[List[int]] = []
        for b in unfrozen:
            smask = self.side_goal_mask.get((b, self._get_side(b, player)), 0)
            if smask == 0:
                return True
            edges: List[int] = []
            for gi, g in enumerate(rem_goals):
                orig_idx = self.goal_index[g]
                if not (smask & (1 << orig_idx)):
                    continue
                if weff_reach is not None and b not in weff_reach[g]:
                    continue
                edges.append(gi)
            if not edges:
                return True
            adj.append(edges)

        # 贪心初始化 + DFS 增广路最大匹配（n <= 48，耗时 <0.1 ms）
        match_g = [-1] * len(rem_goals)
        matched = 0
        unmatched_boxes = []
        for bi, edges in enumerate(adj):
            found = False
            for gi in edges:
                if match_g[gi] == -1:
                    match_g[gi] = bi
                    matched += 1
                    found = True
                    break
            if not found:
                unmatched_boxes.append(bi)

        for bi in unmatched_boxes:
            seen = [False] * len(rem_goals)

            def dfs(u: int) -> bool:
                for gi in adj[u]:
                    if seen[gi]:
                        continue
                    seen[gi] = True
                    if match_g[gi] == -1 or dfs(match_g[gi]):
                        match_g[gi] = u
                        return True
                return False

            if dfs(bi):
                matched += 1
            else:
                return True
        return matched < len(unfrozen)

    def _corral_reduced_dead(self, boxes: Set[Pos], frozen: FrozenSet[Pos], player: Pos) -> bool:
        """L6: 封闭围栏缩减棋盘精确反证（确定性上限 CORRAL_STATE_CAP，100% 无误报）。"""
        # 1. 计算真实棋盘上玩家可达空格 P_real
        p_real: Set[Pos] = {player}
        q = deque([player])
        while q:
            r, c = q.popleft()
            for dr, dc in DIRS:
                np = (r + dr, c + dc)
                if np in self.inside and np not in boxes and np not in p_real:
                    p_real.add(np)
                    q.append(np)

        unreach_empty = (self.inside - boxes) - p_real
        if not unreach_empty:
            return False

        # 2. 拆分为各个独立围栏连通分量 K
        rem_goals = self.goals - frozen
        eff_inside = self.inside - frozen
        visited_u: Set[Pos] = set()
        for start in sorted(unreach_empty):
            if start in visited_u:
                continue
            corral: Set[Pos] = {start}
            visited_u.add(start)
            cq = deque([start])
            while cq:
                r, c = cq.popleft()
                for dr, dc in DIRS:
                    np = (r + dr, c + dc)
                    if np in unreach_empty and np not in visited_u:
                        visited_u.add(np)
                        corral.add(np)
                        cq.append(np)

            # 找与围栏 4-相邻的所有未冻结箱子，并向外扩展一层相连的未冻结箱子（防止双层箱子塞口漏检）
            zone_set: Set[Pos] = set()
            for cr, cc in corral:
                for dr, dc in DIRS:
                    nb = (cr + dr, cc + dc)
                    if nb in boxes and nb not in frozen:
                        zone_set.add(nb)
            extra_layer: Set[Pos] = set()
            for zr, zc in zone_set:
                for dr, dc in DIRS:
                    nb = (zr + dr, zc + dc)
                    if nb in boxes and nb not in frozen and nb not in zone_set:
                        extra_layer.add(nb)
            if len(zone_set) + len(extra_layer) <= CORRAL_MAX_ZONE_BOXES:
                zone_set |= extra_layer
            if not zone_set or len(zone_set) > CORRAL_MAX_ZONE_BOXES:
                continue

            has_off_goal_zone = any(b not in rem_goals for b in zone_set)
            has_empty_goal_inside = any(c in rem_goals for c in corral)
            if not has_off_goal_zone and not has_empty_goal_inside:
                continue

            # 仅当 Case 5A (Z 有未归位箱子) 或 Case 5B (围栏内含空目标) 才启动缩减 BFS
            # 对缩减棋盘 (eff_inside, Z, player) 做有界完全 BFS
            # 只要满足以下任一逃脱条件即立刻返回 False (UNKNOWN)：
            #   - 达到状态上限 CORRAL_STATE_CAP
            #   - 玩家在缩减棋盘上到达围栏内任意一格（围栏被打开）
            #   - Case 5A 且所有 Z 箱子全部落入 rem_goals
            #   - Case 5B 且任一 Z 箱子进入围栏（边界被打破）
            zone_init = tuple(sorted(zone_set))

            def player_comp_and_key(zset: Set[Pos], p0: Pos) -> Tuple[Set[Pos], Pos]:
                comp = {p0}
                pq = deque([p0])
                min_p = p0
                while pq:
                    rr, cc = pq.popleft()
                    for dr, dc in DIRS:
                        np = (rr + dr, cc + dc)
                        if np in eff_inside and np not in zset and np not in comp:
                            comp.add(np)
                            if np < min_p:
                                min_p = np
                            pq.append(np)
                return comp, min_p

            pcomp0, pmin0 = player_comp_and_key(zone_set, player)
            if pcomp0 & corral:
                continue

            cache_key = (frozen, zone_init, pmin0, has_off_goal_zone, has_empty_goal_inside, frozenset(corral))
            if cache_key in self._corral_cache:
                if self._corral_cache[cache_key]:
                    return True
                continue

            seen_states: Set[Tuple[Tuple[Pos, ...], Pos]] = {(zone_init, pmin0)}
            bfs_q = deque([(zone_init, pcomp0)])
            escaped = False
            states = 0

            while bfs_q:
                states += 1
                if states > CORRAL_STATE_CAP:
                    escaped = True
                    break
                ztup, pcomp = bfs_q.popleft()
                zset = set(ztup)
                for bi, b in enumerate(ztup):
                    br, bc = b
                    for dr, dc in DIRS:
                        p_stand = (br - dr, bc - dc)
                        b_next = (br + dr, bc + dc)
                        if p_stand not in pcomp:
                            continue
                        if b_next not in eff_inside or b_next in zset:
                            continue
                        if b_next not in self.alive:
                            continue
                        new_zset = (zset - {b}) | {b_next}
                        # 检查是否在缩减棋盘下直接触发冻结死锁（仅当 Z 含未归位箱子）
                        if has_off_goal_zone:
                            fz = self.greatest_fixed_point_frozen(new_zset, frozen)
                            if any(fb not in rem_goals for fb in fz):
                                continue
                        # 检查逃脱条件
                        if has_empty_goal_inside and not has_off_goal_zone and b_next in corral:
                            escaped = True
                            break
                        if has_off_goal_zone and all(x in rem_goals for x in new_zset):
                            escaped = True
                            break
                        new_pcomp, new_pmin = player_comp_and_key(new_zset, b)
                        if new_pcomp & corral:
                            escaped = True
                            break
                        new_ztup = tuple(sorted(new_zset))
                        st_key = (new_ztup, new_pmin)
                        if st_key not in seen_states:
                            seen_states.add(st_key)
                            bfs_q.append((new_ztup, new_pcomp))
                    if escaped:
                        break
                if escaped:
                    break

            dead_corral = not escaped
            self._corral_cache[cache_key] = dead_corral
            if dead_corral:
                return True
        return False

    def check_state(self, boxes: Set[Pos], player: Pos, pushed_to: Optional[Pos] = None) -> DeadlockVerdict:
        """对当前局面执行 6 级精确不可解判定。仅在数学严格证明无解时返回 dead=True。"""
        if boxes == self.goals:
            return DeadlockVerdict(dead=False)

        # L1: 静态死格（O(1)）
        if pushed_to is not None and pushed_to not in self.alive:
            return DeadlockVerdict(
                dead=True,
                code="STATIC_DEAD_SQUARE",
                reason=f"箱子被推入静态死格 {list(pushed_to)}，此后无法到达任何目标点",
            )
        for b in boxes:
            if b not in self.alive:
                return DeadlockVerdict(
                    dead=True,
                    code="STATIC_DEAD_SQUARE",
                    reason=f"箱子位于静态死格 {list(b)}，无法到达任何目标点",
                )

        # L2: 玩家侧单箱不可达死格（O(|B|)）
        for b in boxes:
            if b not in self.goals:
                sk = self._get_side(b, player)
                if sk < 0 or self.side_goal_mask.get((b, sk), 0) == 0:
                    return DeadlockVerdict(
                        dead=True,
                        code="PLAYER_SIDE_DEAD",
                        reason=f"箱子 {list(b)} 与人物当前所在连通侧隔离，即使清空其余箱子也无法再推向任何目标",
                    )

        # L3: 最大不动点冻结死锁
        frozen_set = self.greatest_fixed_point_frozen(boxes)
        bad_frozen = sorted(b for b in frozen_set if b not in self.goals)
        if bad_frozen:
            return DeadlockVerdict(
                dead=True,
                code="FREEZE_DEADLOCK",
                reason=f"发生永久双向冻结死锁，非目标格箱子 {[list(x) for x in bad_frozen[:4]]} 永远无法再移动",
                frozen=frozenset(frozen_set),
            )

        # L4: 对角线阶梯链死锁（仅在刚推箱位置 8 邻域扫描）
        if pushed_to is not None and self._diag_chain_dead(boxes, pushed_to, player):
            return DeadlockVerdict(
                dead=True,
                code="DIAGONAL_CHAIN_DEADLOCK",
                reason=f"箱子 {list(pushed_to)} 周边形成封闭对角线阶梯锁链，所有向内推入分支均必然死锁",
                frozen=frozenset(frozen_set),
            )

        # L5a: 冻结转墙后的玩家连通域闭环（把被永久墙隔离的箱子吸收进 F*）
        if frozen_set:
            eff_inside = self.inside - frozen_set
            pcomp = {player}
            pq = deque([player])
            while pq:
                r, c = pq.popleft()
                for dr, dc in DIRS:
                    np = (r + dr, c + dc)
                    if np in eff_inside and np not in pcomp:
                        pcomp.add(np)
                        pq.append(np)
            for b in list(boxes - frozen_set):
                if b not in pcomp:
                    if b not in self.goals:
                        return DeadlockVerdict(
                            dead=True,
                            code="UNREACHABLE_BOX",
                            reason=f"冻结箱子已将区域封死，人物永远无法再接触未归位箱子 {list(b)}",
                            frozen=frozenset(frozen_set),
                        )
                    frozen_set.add(b)

        frozen_fs = frozenset(frozen_set)
        unfrozen = sorted(boxes - frozen_set)

        # L5b: 1-箱可达目标二分图最大匹配死锁（Hall 容量定理）
        if self._bipartite_matching_dead(unfrozen, frozen_fs, player):
            return DeadlockVerdict(
                dead=True,
                code="BIPARTITE_MATCHING_DEADLOCK",
                reason="剩余未归位箱子与可达空目标点的二分图最大匹配数不足（局部区域目标容量赤字），已不可能通关",
                frozen=frozen_fs,
            )

        # L6: 封闭围栏缩减棋盘精确反证
        if self._corral_reduced_dead(boxes, frozen_fs, player):
            return DeadlockVerdict(
                dead=True,
                code="CORRAL_DEADLOCK",
                reason="封闭围栏缩减棋盘完全穷举无解（即使移除围栏外全部其余箱子也无法打开围栏或归位），已不可能通关",
                frozen=frozen_fs,
            )

        return DeadlockVerdict(dead=False, frozen=frozen_fs)
