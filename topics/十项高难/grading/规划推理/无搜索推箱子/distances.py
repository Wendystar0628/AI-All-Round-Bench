"""整图与分区精确剩余推数。直接运行本文件，离线重建评分端距离表。"""
import hashlib
import json
import struct
import zlib
from collections import deque
from functools import lru_cache
from pathlib import Path


PARTITIONED = {"07": 8, "08": 4}
EXACT = ("01", "02", "03", "05", *PARTITIONED, "09")
DIRECTORY = Path(__file__).resolve().parent / "distances"
ENTRY = struct.Struct("<QH")
DELTAS = ((-1, 0), (1, 0), (0, -1), (0, 1))


def fingerprint(lv):
    # 绑定格子编号和完整初态，避免换关后误读旧表。换行符不影响校验。
    data = [lv.lid, sorted(lv.checker.inside), sorted(lv.goals), sorted(lv.boxes0), lv.player0]
    return hashlib.sha256(json.dumps(data).encode()).hexdigest()


def bits(mask):
    while mask:
        bit = mask & -mask
        yield bit
        mask ^= bit


class Board:
    def __init__(self, lv):
        self.index = {p: 1 << i for i, p in enumerate(sorted(lv.checker.inside))}
        if len(self.index) > 58:
            raise ValueError("距离表编码最多支持 58 个内部格")
        self.floor = (1 << len(self.index)) - 1
        self.goals = self.mask(lv.goals)
        alive = self.mask(lv.checker.alive)
        self.neighbors = {}
        self.pulls = {}
        for (r, c), x in self.index.items():
            self.neighbors[x] = 0
            self.pulls[x] = []
            for dr, dc in DELTAS:
                dest = self.index.get((r + dr, c + dc), 0)
                behind = self.index.get((r + 2 * dr, c + 2 * dc), 0)
                self.neighbors[x] |= dest
                # 正向路线从初态出发，能到达终态的箱位一定不在静态死格。
                if dest & alive and behind:
                    self.pulls[x].append((dest, behind))

    def mask(self, squares):
        return sum(self.index[p] for p in squares)

    def flood(self, boxes, start):
        pending = seen = start
        while pending:
            bit = pending & -pending
            pending ^= bit
            new = self.neighbors[bit] & ~(seen | boxes)
            pending |= new
            seen |= new
        return seen

    @staticmethod
    def pack(boxes, region):
        # 低六位为人物连通区最小格的编号（从 1 起）。不记录箱子身份。
        return (boxes << 6) | (region & -region).bit_length()

    def key(self, boxes, player):
        b = self.mask(boxes)
        return self.pack(b, self.flood(b, self.index[player]))

    def remaining(self, table, boxes, player):
        return table.get(self.key(boxes, player))

    def build(self):
        """每条反向边正好撤回一推。所有可能的通关人物连通区同时作为零距离起点。"""
        todo = deque()
        dist = {}
        empty = self.floor ^ self.goals
        while empty:
            region = self.flood(self.goals, empty & -empty)
            empty ^= region
            dist[self.pack(self.goals, region)] = 0
            todo.append((self.goals, region))
        while todo:
            boxes, region = todo.popleft()
            depth = dist[self.pack(boxes, region)] + 1
            for x in bits(boxes):
                for dest, behind in self.pulls[x]:
                    # 人能站到原推箱位置 dest，且后退格 behind 未被占据。
                    if not (dest & region) or behind & boxes:
                        continue
                    new_boxes = boxes ^ x ^ dest
                    new_region = self.flood(new_boxes, behind)
                    key = self.pack(new_boxes, new_region)
                    if key not in dist:
                        dist[key] = depth
                        todo.append((new_boxes, new_region))
        return dist


def connected(cells, start):
    """忽略箱子，取得 start 所在的四邻接连通块。"""
    seen = {start}
    stack = [start]
    while stack:
        r, c = stack.pop()
        for dr, dc in DELTAS:
            q = (r + dr, c + dc)
            if q in cells and q not in seen:
                seen.add(q)
                stack.append(q)
    return frozenset(seen)


class Room(Board):
    """各区的箱子不能进入中央通道。把整条通道收缩成一个只能行走的节点。"""

    def __init__(self, lv, cells, hub):
        self.cells = cells
        # 局部状态的高八位留给房间编号和终局约束。
        if len(cells) > 49:
            raise ValueError("房间超出距离表编码范围")
        self.index = {p: 1 << i for i, p in enumerate(sorted(cells), 1)}
        self.floor = (1 << (len(cells) + 1)) - 1
        self.goals = self.mask(lv.goals & cells)
        self.neighbors = {1: 0}
        self.pulls = {}
        live = lv.checker.alive & cells
        for (r, c), x in self.index.items():
            self.neighbors[x] = 0
            self.pulls[x] = []
            for dr, dc in DELTAS:
                q = (r + dr, c + dc)
                back = (r + 2 * dr, c + 2 * dc)
                if q in hub:
                    self.neighbors[x] |= 1
                    self.neighbors[1] |= x
                elif q in cells:
                    self.neighbors[x] |= self.index[q]
                if (r, c) in live and q in live and (back in cells or back in hub):
                    self.pulls[x].append((self.index[q], self.index.get(back, 1)))

    def key(self, boxes, player):
        b = self.mask(boxes & self.cells)
        # 任何别的房间的人物，在本区投影为通道入口。
        return self.pack(b, self.flood(b, self.index.get(player, 1)))

    def tables(self):
        """同一局面分别求任意结束、归位后可退出、途中到过通道三种最少推数。"""
        free, leave, through = {}, {}, {}
        for require_exit in (False, True):
            todo = deque()
            seen = set()
            empty = self.floor ^ self.goals
            while empty:
                region = self.flood(self.goals, empty & -empty)
                empty ^= region
                touched = bool(region & 1)
                if not require_exit or touched:
                    state = (self.goals, region, touched)
                    seen.add(state)
                    todo.append((state, 0))
            while todo:
                (boxes, region, touched), depth = todo.popleft()
                key = self.pack(boxes, region)
                if require_exit:
                    leave[key] = depth
                else:
                    free.setdefault(key, depth)
                    if touched:
                        through[key] = depth
                for x in bits(boxes):
                    for y, z in self.pulls[x]:
                        if not (region & y) or boxes & z:
                            continue
                        new_boxes = boxes ^ x ^ y
                        new_region = self.flood(new_boxes, z)
                        # 可达通道时可空走过去再回来，不增加推数。
                        state = (new_boxes, new_region, touched or bool(new_region & 1))
                        if state not in seen:
                            seen.add(state)
                            todo.append((state, depth + 1))
        return free, leave, through


class Partition:
    """仅适用中央通道永远不能放箱子、各房间仅经这条通道互通的关卡。"""

    def __init__(self, lv):
        interior = lv.checker.inside
        corridor = interior - lv.checker.alive
        if lv.player0 not in corridor or lv.boxes0 & corridor:
            raise ValueError("初态与分区前提不符")
        hub = connected(corridor, lv.player0)
        self.rooms = []
        remaining = interior - hub
        while remaining:
            cells = connected(remaining, min(remaining))
            remaining -= cells
            if len(lv.goals & cells) != len(lv.boxes0 & cells):
                raise ValueError("房间的箱子与目标数量不相等")
            self.rooms.append(Room(lv, cells, hub))
        if len(self.rooms) != PARTITIONED[lv.lid]:
            raise ValueError("地图分区数量变化，请复核关卡")

    def build(self):
        table = {}
        for i, room in enumerate(self.rooms):
            for kind, entries in enumerate(room.tables()):
                prefix = ((i * 3 + kind) << 56)
                table.update((prefix | k, v) for k, v in entries.items())
        return table

    def remaining(self, table, boxes, player):
        # 最后一间可以不退出。若还有其他房间未完成，最后一间的路径
        # 必须能在某个时刻经过通道，才能插入其他房间的工作。
        keys = [room.key(boxes, player) for room in self.rooms]
        undone = sum((key >> 6) != room.goals for room, key in zip(self.rooms, keys))
        exit_costs = [table.get(((i * 3 + 1) << 56) | key) for i, key in enumerate(keys)]
        best = None
        for i, key in enumerate(keys):
            others = undone - int((key >> 6) != self.rooms[i].goals)
            kind = 2 if others else 0
            last = table.get(((i * 3 + kind) << 56) | key)
            rest = exit_costs[:i] + exit_costs[i + 1:]
            if last is not None and None not in rest:
                cost = last + sum(rest)
                if best is None or cost < best:
                    best = cost
        return best


def make_board(lv):
    return Partition(lv) if lv.lid in PARTITIONED else Board(lv)


def exact_lookup(lv, expected):
    board = make_board(lv)
    table = read_table(lv.lid, fingerprint(lv))
    if board.remaining(table, lv.boxes0, lv.player0) != expected:
        raise ValueError(f"{lv.lid} 初态最少推数与锚点不符")
    return lambda boxes, player: board.remaining(table, boxes, player)


def write_table(lv, expected):
    board = make_board(lv)
    dist = board.build()
    if board.remaining(dist, lv.boxes0, lv.player0) != expected:
        raise ValueError(f"{lv.lid} 初态最少推数与锚点不符")
    data = b"".join(ENTRY.pack(k, v) for k, v in sorted(dist.items()))
    header = dict(version=1, board=fingerprint(lv), states=len(dist), sha256=hashlib.sha256(data).hexdigest())
    path = DIRECTORY / (lv.lid + ".bin")
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(json.dumps(header).encode() + b"\n" + zlib.compress(data, 9))
    print(f"{lv.lid}  {len(dist):,} 条记录，初态 {expected} 推，{path.stat().st_size:,} 字节")


@lru_cache(maxsize=len(EXACT))
def read_table(lid, board_hash):
    path = DIRECTORY / (lid + ".bin")
    header, payload = path.read_bytes().split(b"\n", 1)
    meta = json.loads(header)
    raw = zlib.decompress(payload)
    if (meta["version"] != 1 or meta["board"] != board_hash
            or len(raw) != meta["states"] * ENTRY.size
            or hashlib.sha256(raw).hexdigest() != meta["sha256"]):
        raise ValueError(f"{lid} 距离表不匹配，请检查地图并运行 distances.py 重建")
    return dict(ENTRY.iter_unpack(raw))


if __name__ == "__main__":
    import score

    anchors = json.loads((score.HERE / "anchors.json").read_text(encoding="utf-8"))["levels"]
    for lid in EXACT:
        write_table(score.Level(lid), anchors[lid]["record_pushes"])
