"""Chinese area scoring, no suicide, positional superko. GTP coordinates at the API."""

from functools import lru_cache
import re


KOMI = 7.0
COLUMNS = "ABCDEFGHJKLMNOPQRSTUVWXYZ"
_COLOR = {"B": 1, "BLACK": 1, "W": 2, "WHITE": 2}
_NAME = (None, "B", "W")


def _color(color):
    try:
        return _COLOR[color.upper()]
    except (AttributeError, KeyError):
        raise ValueError(f"invalid color: {color}") from None


def _size(size):
    if not isinstance(size, int) or not 2 <= size <= len(COLUMNS):
        raise ValueError(f"unsupported board size: {size}")


def normalize_vertex(vertex, size=19):
    """Return a canonical GTP vertex, including lowercase 'pass'."""
    _size(size)
    if not isinstance(vertex, str) or not vertex.isascii():
        raise ValueError(f"invalid vertex: {vertex}")
    vertex = vertex.upper()
    if vertex == "PASS":
        return "pass"
    if not re.fullmatch(r"[A-HJ-Z][1-9][0-9]?", vertex, flags=re.ASCII):
        raise ValueError(f"invalid vertex: {vertex}")
    if vertex[0] not in COLUMNS[:size] or int(vertex[1:]) > size:
        raise ValueError(f"vertex outside board: {vertex}")
    return vertex


def to_sgf(vertex, size=19):
    """GTP A1 is the lower left. SGF aa is the upper left."""
    vertex = normalize_vertex(vertex, size)
    if vertex == "pass":
        return ""
    return chr(97 + COLUMNS.index(vertex[0])) + chr(97 + size - int(vertex[1:]))


def from_sgf(point, size=19):
    _size(size)
    if point == "" or (point == "tt" and size <= 19):
        return "pass"
    if not isinstance(point, str) or not re.fullmatch(r"[a-z]{2}", point):
        raise ValueError(f"invalid SGF point: {point}")
    x, y = (ord(c) - 97 for c in point)
    if x >= size or y >= size:
        raise ValueError(f"SGF point outside board: {point}")
    return COLUMNS[x] + str(size - y)


@lru_cache(maxsize=24)
def _neighbors(size):
    result = []
    for p in range(size * size):
        x, y = p % size, p // size
        adjacent = []
        if x:
            adjacent.append(p - 1)
        if x + 1 < size:
            adjacent.append(p + 1)
        if y:
            adjacent.append(p - size)
        if y + 1 < size:
            adjacent.append(p + size)
        result.append(tuple(adjacent))
    return tuple(result)


class Board:
    """Play explicit colors. The caller owns turn order and termination."""

    def __init__(self, size=19):
        _size(size)
        self.size = size
        self._cells = bytes(size * size)
        self._history = {self._cells}
        self._adj = _neighbors(size)
        self.captures = {"B": 0, "W": 0}

    def _index(self, vertex):
        vertex = normalize_vertex(vertex, self.size)
        if vertex == "pass":
            raise ValueError("pass has no board point")
        return (int(vertex[1:]) - 1) * self.size + COLUMNS.index(vertex[0])

    def _vertex(self, point):
        return COLUMNS[point % self.size] + str(point // self.size + 1)

    def at(self, vertex):
        return _NAME[self._cells[self._index(vertex)]]

    def apply_setup(self, black=(), white=(), empty=()):
        """Apply SGF setup edits together, beginning a fresh superko history."""
        changes = {}
        for color, vertices in ((1, black), (2, white), (0, empty)):
            for vertex in vertices:
                p = self._index(vertex)
                if p in changes and changes[p] != color:
                    raise ValueError(f"conflicting setup at {vertex}")
                changes[p] = color
        cells = bytearray(self._cells)
        for p, color in changes.items():
            cells[p] = color
        self._cells = bytes(cells)
        self._history = {self._cells}

    def empty_vertices(self):
        return [self._vertex(p) for p, stone in enumerate(self._cells) if not stone]

    def _group(self, cells, start):
        """Return connected points of the same color and all adjacent other colors."""
        color = cells[start]
        points = {start}
        boundary = set()
        stack = [start]
        while stack:
            for q in self._adj[stack.pop()]:
                if cells[q] != color:
                    boundary.add(cells[q])
                elif q not in points:
                    points.add(q)
                    stack.append(q)
        return points, boundary

    def _after(self, color, point):
        if self._cells[point]:
            raise ValueError("occupied point")
        cells = bytearray(self._cells)
        cells[point] = color
        opponent = 3 - color
        examined = set()
        captured = 0
        for q in self._adj[point]:
            if cells[q] == opponent and q not in examined:
                group, boundary = self._group(cells, q)
                examined.update(group)
                if 0 not in boundary:
                    captured += len(group)
                    for stone in group:
                        cells[stone] = 0
        if not captured and all(cells[q] for q in self._adj[point]):
            if 0 not in self._group(cells, point)[1]:
                raise ValueError("suicide")
        position = bytes(cells)
        if position in self._history:
            raise ValueError("positional superko")
        return position, captured

    def play(self, color, vertex):
        """Apply a legal move atomically and return the number of stones captured."""
        stone = _color(color)
        vertex = normalize_vertex(vertex, self.size)
        if vertex == "pass":
            return 0
        self._cells, captured = self._after(stone, self._index(vertex))
        self._history.add(self._cells)
        self.captures[_NAME[stone]] += captured
        return captured

    def is_legal(self, color, vertex):
        try:
            stone = _color(color)
            vertex = normalize_vertex(vertex, self.size)
            if vertex != "pass":
                self._after(stone, self._index(vertex))
        except ValueError:
            return False
        return True

    def dead_stones(self, dead):
        """Expand occupied GTP points to entire connected chains on the final board."""
        marked = set()
        for vertex in dead:
            p = self._index(vertex)
            if not self._cells[p]:
                raise ValueError(f"dead stone on empty point: {vertex}")
            if p not in marked:
                marked.update(self._group(self._cells, p)[0])
        return [self._vertex(p) for p in sorted(marked)]

    def score(self, dead=(), komi=KOMI):
        """Count live stones plus single-color empty regions. Positive margin favors Black."""
        cells = bytearray(self._cells)
        for vertex in self.dead_stones(dead):
            cells[self._index(vertex)] = 0
        areas = [0, cells.count(1), cells.count(2)]
        seen = set()
        for p, stone in enumerate(cells):
            if stone or p in seen:
                continue
            region, border = self._group(cells, p)
            seen.update(region)
            owner = next(iter(border)) if len(border) == 1 else 0
            areas[owner] += len(region)
        return {"black_area": areas[1], "white_area": areas[2], "neutral": areas[0],
                "komi": komi, "margin": areas[1] - areas[2] - komi}

