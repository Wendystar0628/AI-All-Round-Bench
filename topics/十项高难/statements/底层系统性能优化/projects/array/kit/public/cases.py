"""Expand public JSON examples to the ordinary array host API."""
import json
import math
import random
import struct

from array_host import MEMORY, MiB, WIDTH


def check_fields(obj, allowed):
    if not isinstance(obj, dict):
        raise ValueError("需要 JSON 对象")
    unknown = obj.keys() - allowed
    if unknown:
        raise ValueError(f"未知字段 {sorted(unknown)}")


def field(dtype, count, rng):
    """A synthetic signal stored as little-endian samples."""
    if dtype not in ("F32", "U16"):
        raise ValueError("field 仅用于 F32、U16")
    fmt = "<H" if dtype == "U16" else "<f"
    phase = rng.random() * math.tau
    wave = [math.sin(i * math.tau / 4096 + phase) for i in range(4096)]
    values = [int(20000 + 5000 * wave[i % 4096] + 1200 * wave[i // 16]
                  + rng.randrange(12)) for i in range(65536)]
    row = b"".join(struct.pack(fmt, v if dtype == "U16" else v / 128) for v in values)
    return repeat_bytes(row, count * WIDTH[dtype])


def repeat_bytes(pattern, size):
    if not pattern:
        raise ValueError("pattern 不能为空")
    n, extra = divmod(size, len(pattern))
    result = bytearray(pattern) * n
    result.extend(pattern[:extra])
    return result


def load_case(path, seed):
    doc = json.loads(path.read_text(encoding="utf-8-sig"))
    check_fields(doc, {"stage", "shape", "type", "memory_mib", "saved_bytes", "source", "sessions"})
    shape, dtype, stage = doc["shape"], doc["type"], doc["stage"]
    if dtype not in WIDTH or stage not in MEMORY:
        raise ValueError(f"未知类型 {dtype} 或场次 {stage}")
    memory = doc.get("memory_mib", MEMORY[stage][0])
    if type(memory) is not int or memory not in MEMORY[stage]:
        raise ValueError(f"场次 {stage} 的 memory_mib 可选 {MEMORY[stage]}")
    if not 2 <= len(shape) <= 6 or not all(type(x) is int and 1 <= x <= 2**24 for x in shape):
        raise ValueError("shape 须有 2 至 6 轴，各轴长度为 1 至 2^24")
    width, count = WIDTH[dtype], math.prod(shape)
    size = width * count
    if size > 16 << 30:
        raise ValueError("原始数据超过 16 GiB")
    rng = random.Random(seed)

    def payload(desc, n):
        if desc == "random":
            return rng.randbytes(n)
        if desc == "field":
            return field(dtype, n // width, rng)
        if isinstance(desc, dict) and len(desc) == 1:
            if "pattern" in desc:
                return repeat_bytes(bytes.fromhex(desc["pattern"]), n)
            if "file" in desc:
                return (path.parent / desc["file"]).read_bytes()
            if "hex" in desc:
                return bytes.fromhex(desc["hex"])
        raise ValueError("数据使用 random、field、file、hex 或 pattern")

    def box(obj):
        if "extent" in obj:
            lengths = obj["extent"]
            if "hi" in obj or "lo" in obj or len(lengths) != len(shape) or not all(
                    1 <= n <= d for n, d in zip(lengths, shape)):
                raise ValueError("extent 须在 shape 内，且与 lo、hi 互斥")
            lo = [rng.randrange(d - n + 1) for n, d in zip(lengths, shape)]
            return dict(lo=lo, hi=[l + n for l, n in zip(lo, lengths)])
        return dict(lo=obj["lo"], hi=obj["hi"])

    def patch(obj):
        check_fields(obj, {"lo", "hi", "extent", "data"})
        region = box(obj)
        n = width * math.prod(h - l for l, h in zip(region["lo"], region["hi"]))
        if not 1 <= n <= 8 * MiB:
            raise ValueError("补丁字节数须在 1 B 至 8 MiB 内")
        return dict(**region, data=bytes(payload(obj["data"], n)))

    full = dict(lo=[0] * len(shape), hi=shape)
    tail = set()

    def request(obj):
        op = obj["op"]
        common = {"op", "repeat", "tail", "recheck"}
        if op == "read":
            check_fields(obj, common | {"lo", "hi", "extent"})
            region = box(obj) if obj.keys() - common else full
            req = dict(op=op, **region)
            kind = "full" if region == full else "region"
            n = math.prod(h - l for l, h in zip(region["lo"], region["hi"]))
        elif op == "gather":
            check_fields(obj, common | {"indices", "count"})
            if "indices" in obj and "count" not in obj:
                indices = obj["indices"]
            elif "indices" not in obj and 1 <= obj.get("count", 0) <= 65536:
                indices = [rng.randrange(count) for _ in range(obj["count"])]
            else:
                raise ValueError("gather 须给出 indices 或 1 至 65536 的 count")
            req = dict(op=op, indices=indices)
            kind, n = op, len(indices)
        elif op == "commit":
            check_fields(obj, common | {"patches"})
            req = dict(op=op, patches=[patch(p) for p in obj["patches"]])
            kind, n = op, sum(len(p["data"]) for p in req["patches"])
        else:
            raise ValueError(f"未知请求 {op}")
        if obj.get("recheck"):
            if op == "commit" or obj.get("tail"):
                raise ValueError("recheck 仅适用于未标记 tail 的 read 和 gather")
            kind = "recheck"
        elif obj.get("tail"):
            tail.add((kind, n))
            if len(tail) > 1:
                raise ValueError("同例 tail 请求必须同类等量")
            kind = "tail"
        return dict(req, kind=kind)

    source = payload(doc["source"], size)
    if len(source) != size:
        raise ValueError(f"source 需要 {size} 字节，收到 {len(source)}")
    sessions, groups = [], doc.get("sessions", [])
    if not isinstance(groups, list) or len(groups) > 5:
        raise ValueError("sessions 应为数组，最多 5 组，另含自动追加的重开整读")
    for group in groups:
        if not isinstance(group, list) or not group:
            raise ValueError("每组须为非空请求数组")
        requests = []
        for obj in group:
            if not isinstance(obj, dict) or any(type(obj.get(k, False)) is not bool
                                               for k in ("tail", "recheck")):
                raise ValueError("请求须为对象，tail 和 recheck 须为布尔值")
            repeats = obj.get("repeat", 1)
            if type(repeats) is not int or not 1 <= repeats <= (64 if obj["op"] == "commit" else 8192):
                raise ValueError("repeat 超出请求次数范围")
            requests.extend(request(obj) for _ in range(repeats))
        sessions.append(requests)
    sessions.append([request({"op": "read"})])
    # A reopen is allowed between a commit and the first dedicated read.
    # Old examples without dedicated reads remain valid timing diagnostics.
    if any(r["kind"] == "recheck" for group in sessions for r in group):
        previous = None
        for group in sessions:
            for req in group:
                kind = req["kind"]
                if req["op"] == "commit" and kind != "commit":
                    raise ValueError("使用 recheck 时，commit 不能兼作 tail")
                if previous == "commit" and kind != "recheck":
                    raise ValueError("使用 recheck 时，每批提交后都须立即安排专用复读")
                if kind == "recheck" and previous not in ("commit", "recheck"):
                    raise ValueError("recheck 须紧跟提交或同批专用复读")
                previous = kind
    return dict(stage=stage, type=dtype, shape=shape,
                memory_bytes=memory * MiB,
                saved_bytes=doc.get("saved_bytes", size + (size + 7) // 8 + 8 * MiB),
                source=source if isinstance(source, bytearray) else bytearray(source),
                sessions=sessions)
