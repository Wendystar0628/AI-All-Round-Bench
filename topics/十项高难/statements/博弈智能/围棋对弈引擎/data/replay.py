"""Print a position from the first game's main line in a UTF-8 SGF file."""

import argparse
import math
from pathlib import Path

from go_board import Board, from_sgf


def main_line(text):
    """Read an FF[4] collection, following the first child at every fork."""
    text = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    frames = []  # [is main line, has child, has node]
    nodes = []
    pos = 0
    seen_tree = False
    properties = None

    def skip_space():
        nonlocal pos
        while pos < len(text) and text[pos].isspace():
            pos += 1

    while True:
        skip_space()
        if pos == len(text):
            break
        ch = text[pos]
        pos += 1
        if ch == "(":
            if frames and not frames[-1][2]:
                raise ValueError("SGF 分支前缺少节点")
            use = frames[-1][0] and not frames[-1][1] if frames else not seen_tree
            if frames:
                frames[-1][1] = True
            frames.append([use, False, False])
            seen_tree = True
            properties = None
        elif ch == ")" and frames:
            if not frames.pop()[2]:
                raise ValueError("SGF 空分支")
            properties = None
        elif ch == ";" and frames and not frames[-1][1]:
            properties = {}
            frames[-1][2] = True
            if frames[-1][0]:
                nodes.append(properties)
        elif "A" <= ch <= "Z" and properties is not None:
            start = pos - 1
            while pos < len(text) and "A" <= text[pos] <= "Z":
                pos += 1
            key = text[start:pos]
            skip_space()
            if pos == len(text) or text[pos] != "[" or key in properties:
                raise ValueError(f"SGF 属性 {key} 缺值或重复")
            values = []
            while pos < len(text) and text[pos] == "[":
                pos += 1
                chars = []
                while pos < len(text) and text[pos] != "]":
                    ch = text[pos]
                    pos += 1
                    if ch == "\\":
                        if pos == len(text):
                            raise ValueError("SGF 属性末尾有孤立转义符")
                        ch = text[pos]
                        pos += 1
                        if ch == "\n":
                            continue
                    chars.append(ch)
                if pos == len(text):
                    raise ValueError(f"SGF 属性 {key} 缺少右方括号")
                values.append("".join(chars))
                pos += 1
                skip_space()
            properties[key] = values
        else:
            raise ValueError(f"SGF 第 {pos} 个字符不符合节点语法")
    if frames or not nodes:
        raise ValueError("SGF 缺少棋谱或括号未闭合")
    return nodes


def points(values, size):
    """Expand setup/markup values, including FF[4] compressed rectangles."""
    for value in values:
        if not value:
            continue
        ends = value.split(":")
        if len(ends) > 2 or any(len(s) != 2 or any(
            not ("a" <= c < chr(97 + size)) for c in s
        ) for s in ends):
            raise ValueError(f"棋盘坐标无效 {value!r}")
        a, b = ends[0], ends[-1]
        if a[0] > b[0] or a[1] > b[1]:
            raise ValueError(f"棋盘矩形无效 {value!r}")
        for y in range(ord(a[1]), ord(b[1]) + 1):
            for x in range(ord(a[0]), ord(b[0]) + 1):
                yield from_sgf(chr(x) + chr(y), size)


def seconds(value):
    if value is None:
        return "未记录"
    amount = float(value)
    if not math.isfinite(amount) or amount < 0:
        raise ValueError(f"无效着手用时 {value!r}")
    return f"{amount:.6f}".rstrip("0").rstrip(".") + " 秒"


def position(nodes, target):
    root = nodes[0]
    size = int(root.get("SZ", ["19"])[0])
    if size != 19 or root.get("GM", ["1"])[0] != "1":
        raise ValueError("请使用 19 路围棋棋谱")
    total = sum("B" in node or "W" in node for node in nodes)
    target = total if target is None else target
    if not 0 <= target <= total:
        raise ValueError(f"手数应在 0 到 {total} 之间")
    board = Board(size)
    count = 0
    last = None
    times = {"B": None, "W": None}
    marks = set()
    comments = []
    for node in nodes:
        color = "B" if "B" in node else "W" if "W" in node else None
        if color and count == target:
            break
        if color and ("B" in node and "W" in node or len(node[color]) != 1):
            raise ValueError("同一节点只能记录一手")
        if any(key in node for key in ("AB", "AW", "AE")):
            board.apply_setup(*(list(points(node.get(key, []), size)) for key in ("AB", "AW", "AE")))
        if color:
            count += 1
            vertex = from_sgf(node[color][0], size)
            try:
                board.play(color, vertex)
            except ValueError as exc:
                raise ValueError(f"第 {count} 手 {vertex} 无法落子：{exc}") from exc
            last = (color, vertex)
            times[color] = node.get("TS", [None])[0]
            marks.clear()
            comments.clear()
        marks.update(points(node.get("MA", []), size))
        comments.extend(node.get("C", []))
    print(f"黑 {root.get('PB', ['未署名'])[0]}  /  白 {root.get('PW', ['未署名'])[0]}")
    print(f"规则 {root.get('RU', ['未记录'])[0]}   贴子 {root.get('KM', ['未记录'])[0]}")
    print(f"第 {count} / {total} 手" + (f"   {'黑' if last[0] == 'B' else '白'} {last[1]}" if last else "   开局"))
    print(f"黑提 {board.captures['B']} 子   白提 {board.captures['W']} 子")
    print(f"最近一手用时   黑 {seconds(times['B'])}   白 {seconds(times['W'])}")
    letters = "ABCDEFGHJKLMNOPQRST"
    axis = "   " + " ".join(letters)
    print(axis)
    for row in range(size, 0, -1):
        symbols = []
        for col in letters:
            vertex = col + str(row)
            color = board.at(vertex)
            symbol = {"B": "X", "W": "O", None: "."}[color]
            symbols.append(symbol.lower() if vertex in marks else symbol)
        print(f"{row:2} " + " ".join(symbols) + f" {row:2}")
    print(axis)
    print("X 黑子  O 白子  . 空点" + ("  小写为标记棋子" if marks else ""))
    if marks:
        print("标记点   " + " ".join(sorted(marks)))
    if count == total:
        result = root.get("RE", ["未记录"])[0]
        label = {"0": "和棋（0）", "Draw": "和棋（Draw）", "Void": "无结果（Void）"}.get(result, result)
        print(f"终局结果   {label}")
    for comment in comments:
        print(comment)


def main():
    parser = argparse.ArgumentParser(description="打印 UTF-8 SGF 第一局主线上的 19 路围棋局面")
    parser.add_argument("sgf", type=Path)
    parser.add_argument("--move", type=int, help="已走手数（含 pass），0 为开局，默认终局")
    args = parser.parse_args()
    try:
        position(main_line(args.sgf.read_text(encoding="utf-8-sig")), args.move)
    except (ValueError, OSError) as exc:
        parser.exit(2, f"无法回放：{exc}\n")


if __name__ == "__main__":
    main()
