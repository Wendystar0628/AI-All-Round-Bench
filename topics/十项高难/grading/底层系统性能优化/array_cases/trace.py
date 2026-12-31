"""Generate request order, coordinates and update payloads independently of the driver."""

from hashlib import shake_256
from math import prod
from struct import unpack_from

from .spec import BOXES, EDGE, halve, prefix, width


class Stream:
    def __init__(self, key, meta, purpose, version):
        self.xof = shake_256(key + (prefix(meta) + f"{purpose}/{version}").encode("ascii"))
        self.buf = b""
        self.pos = 0

    def below(self, m):
        limit = (1 << 64) // m * m
        while True:
            if self.pos == len(self.buf):
                self.buf = self.xof.digest(max(4096, self.pos * 2))
            x, = unpack_from("<Q", self.buf, self.pos)
            self.pos += 8
            if x < limit:
                return x % m

    def shuffle(self, items):
        for i in range(len(items)-1, 0, -1):
            j = self.below(i+1)
            items[i], items[j] = items[j], items[i]


def words(key, meta, purpose, version, count):
    w = width(meta["type"])
    src = Stream(key, meta, purpose, version).xof.digest(8 * count)
    if w == 8:
        return src
    out = bytearray(w * count)
    for i in range(w):
        out[i::w] = src[i::8]
    return bytes(out)


def region(lo, size):
    return dict(lo=list(lo), hi=[a+b for a,b in zip(lo, size)])


def random_box(rng, shape, size):
    return region([rng.below(n-k+1) for n,k in zip(shape, size)], size)


def flat(shape, coords):
    index = 0
    for n,x in zip(shape, coords):
        index = index*n+x
    return index


def gather(kind, indices):
    return dict(op="gather", kind=kind, indices=indices)


def full(shape):
    return dict(op="read", kind="full", lo=[0]*len(shape), hi=list(shape))


def point_in(rng, shape, box):
    coords = [a+rng.below(b-a) for a,b in zip(box["lo"],box["hi"])]
    return flat(shape, coords)


def hotspots(key, meta, version):
    # Distinct 64 KiB windows at least half an array apart. A returns after B.
    rng = Stream(key, meta, "hotspots", version)
    n = prod(meta["shape"])
    window = 65536 // width(meta["type"])
    a = rng.below(n//4 - window + 1)
    b = 3*n//4 + rng.below(n//4 - window + 1)
    return (b,a) if rng.below(2) else (a,b)


def ordinary(key, meta, version):
    shape, stage = meta["shape"], meta["stage"]
    n, window = prod(shape), 65536//width(meta["type"])
    rng = Stream(key, meta, "read", version)
    if stage == "C":
        return [gather("point", [rng.below(n)]) for _ in range(8)] + [full(shape)]
    a, b = hotspots(key, meta, version)

    def burst(start):
        items = []
        for kind, count, repeat in (("point",1,8),("g16",16,2),("g128",128,1)):
            for _ in range(repeat):
                points = [start + rng.below(window) for _ in range(count)]
                points[-1] = points[0]
                items.append(gather(kind, points))
        return items

    hot = burst(a)
    remote = burst(b)
    # Repeat true coordinates after the switch, while preserving global random gathers.
    revisit = hot[:6] + [hot[8]]
    scattered = [gather("point", [rng.below(n)]) for _ in range(10)]
    for _ in range(3):
        points = [rng.below(n) for _ in range(16)]
        points[-1] = points[0]
        scattered.append(gather("g16", points))

    slices = []
    for axis in range(len(shape)):
        size = list(shape)
        size[axis] = 1
        for _ in range(1 if axis else 2):
            kind = "frame" if axis == 0 else f"axis{axis}"
            slices.append(dict(op="read", kind=kind, **random_box(rng, shape, size)))
    for _ in range(8):
        size = [shape[0]] + [1]*(len(shape)-1)
        slices.append(dict(op="read", kind="line", **random_box(rng, shape, size)))
    size = halve(shape, 10)
    for j in range(8):
        if j == 0:
            box = region([0]*len(shape), size)
        elif j == 7:
            box = region([n-k for n,k in zip(shape,size)], size)
        else:
            box = random_box(rng, shape, size)
        slices.append(dict(op="read", kind="box", **box))
    Stream(key, meta, "order", version).shuffle(slices)
    requests = (hot + slices[:6] + remote + scattered + slices[6:-4] + revisit + slices[-4:])
    # Do not always warm the cache. The final full read also verifies all untouched bytes.
    start = version != meta["commits"] and (meta["index"] + version) % 2
    requests.insert(0 if start else len(requests), full(shape))
    return requests


def tail_reads(key, meta, version, written):
    rng = Stream(key, meta, "tail", version)
    shape = meta["shape"]
    n, window = prod(shape), 65536//width(meta["type"])
    for j in range(8):
        if j % 2 == 0:
            indices = [rng.below(n) for _ in range(64)]
        elif written:
            indices = [point_in(rng, shape, written[rng.below(len(written))]) for _ in range(64)]
        else:
            start = rng.below(n-window+1)
            indices = [start+rng.below(window) for _ in range(64)]
        indices[-1] = indices[0]
        yield gather("tail", indices)


def box_size(meta, size):
    dims = [1 << (d.bit_length()-1) for d in meta["shape"]]
    ratio = prod(dims)*width(meta["type"]) // size
    result = halve(dims, ratio.bit_length()-1)
    if prod(result)*width(meta["type"]) != size:
        raise ValueError("update must cover an integral number of words")
    return result


def anchors(meta):
    shape = meta["shape"]
    size = box_size(meta, meta["patch_bytes"])
    origin = [(n-k)//2 for n,k in zip(shape, size)]
    # Straddle the centre plane. The second box covers exactly half of the first.
    overlap = list(origin)
    overlap[0] += size[0]//2
    restore = [n-k-1 for n,k in zip(shape, size)]
    adjacent = box_size(meta, 4096)
    near = list(origin)
    near[-1] -= adjacent[-1]
    return (region(origin, size), region(overlap, size), region(restore, size),
            region(near, adjacent))


def intersects(a,b):
    return all(x < v and y < u for x,u,y,v in zip(a["lo"],a["hi"],b["lo"],b["hi"]))


def update_boxes(key, meta):
    shape, total = meta["shape"], BOXES[meta["stage"]]
    size = box_size(meta, meta["patch_bytes"])
    first, second, restore, near = anchors(meta)
    reserved = [first, second, restore, near]
    previous = []
    for v in range(meta["commits"]):
        rng = Stream(key, meta, "update", v)
        keep = total//2
        if meta["stage"] in "UM":
            hot = (v + meta["index"] + (meta["split"] == "holdout")) % 2
            keep = total*(1+2*hot)//4
        rng.shuffle(previous)
        extras = previous[:keep-3]
        while len(extras) < total-3:
            if meta["id"] == "U2":
                size = size[-1:] + size[:-1]
            for _ in range(4096):
                box = random_box(rng, shape, size)
                if meta["id"] == "U2" and all(x % k == 0 for x,k in zip(box["lo"],size)):
                    continue
                if not any(intersects(box, other) for other in reserved):
                    extras.append(box)
                    break
            else:
                raise ValueError("failed to place a patch outside the protected neighbourhood")
        yield [first, second, extras[0], restore, *extras[1:]]
        previous = extras


def rechecks(key, meta, version, boxes):
    """Four independent gathers then one untouched adjacent 4 KiB rectangle."""
    rng = Stream(key, meta, "recheck", version)
    shape = meta["shape"]
    first, second, restore, near = anchors(meta)
    # Include both sides of the within-batch overlap and the most recent patch.
    focus = [flat(shape, b["lo"]) for b in (first, second, restore, boxes[-1])]
    focus += [point_in(rng, shape, boxes[-1]) for _ in range(27)]
    focus += [point_in(rng, shape, b) for b in boxes]
    while len(focus) < 127:
        focus.append(point_in(rng, shape, boxes[rng.below(len(boxes))]))
    # The first half of box zero is modified in successive batches and not erased by box one.
    old = dict(lo=first["lo"], hi=[second["lo"][0], *first["hi"][1:]]) if version > 1 else near
    a, _ = hotspots(key, meta, (version-1)//4*4 if meta["stage"] == "U" else version-1)
    window = 65536//width(meta["type"])
    for points in (focus, [point_in(rng, shape, old) for _ in range(127)],
                   [point_in(rng, shape, near) for _ in range(127)],
                   [a+rng.below(window) for _ in range(127)]):
        yield gather("recheck", [*points, points[0]])
    yield dict(op="read", kind="recheck", **near)


def edge_trace(key, meta):
    shape = meta["shape"]
    n = prod(shape)
    rng = Stream(key, meta, "edge", 0)
    starts = [0, 256, 257, 17*257-1, n-2, n-1]
    for group in range(5):
        v = group*16
        session = [dict(full(shape), version=v)]
        if group == 4:
            indices = [i%n for i in range(65536)]
            Stream(key, meta, "order", v).shuffle(indices)
            session.append(dict(gather("edge", indices), version=v))
        else:
            for i in range(16):
                p = starts[i%len(starts)] if i%2 == 0 else rng.below(n)
                if i in (1, 15):
                    p = n-1
                lo = [0,p//(17*257),p//257%17,p%257]
                patch = region(lo, [1]*4)
                patch["data"] = (EDGE[(v+3)%len(EDGE)] ^ rng.below(1<<16)).to_bytes(4,"little")
                v += 1
                session.append(dict(op="commit", kind="commit", version=v, patches=[patch]))
                near = [p, max(0,p-1), min(n-1,p+1), p]
                session.append(dict(gather("edge", near), version=v))
        yield session


def trajectory(key, meta, reference):
    """Yield request iterators. The freezing caller replays each commit before advancing."""
    if meta["edge"]:
        yield from edge_trace(key, meta)
        return
    w = width(meta["type"])
    count = meta["patch_bytes"] // w
    stage = meta["stage"]
    interval = 4 if stage == "U" else 1
    changes = iter(update_boxes(key, meta))
    written = []
    saved = {}

    def session(start):
        nonlocal written
        for v in range(start, min(start + interval, meta["commits"] + 1)):
            if v and stage in "LUM":
                for req in rechecks(key, meta, v, written):
                    yield dict(req, version=v)
            reads = ordinary(key, meta, v) if v == start else []
            if stage in "LUM":
                # Delay the cold-start tail group until after the first local reads.
                slots = list(tail_reads(key, meta, v, written))
                if reads:
                    for j, req in reversed(list(enumerate(slots))):
                        reads.insert((j+1)*(len(reads)-1)//(len(slots)+1), req)
                else:
                    reads = slots
            for req in reads:
                yield dict(req, version=v)
            if v == meta["commits"]:
                break
            boxes = next(changes)
            patches = []
            for j, box in enumerate(boxes):
                if stage == "U" and j in (0,3) and v%4 == 0:
                    saved[j] = bytes(reference.region(box))
                if stage == "U" and j in (0,3) and v%4 == 3:
                    data = saved[j]
                elif j%4 == 0:
                    data = words(key, meta, f"data-{j}", v, count)
                    if j == 0 and meta["type"] == "F32":
                        # Include exact NaN payloads and both signs of zero in scored cases.
                        bits = b"".join(x.to_bytes(4,"little") for x in EDGE)
                        data = bits + data[len(bits):]
                elif j%4 == 1:
                    data = bytes(w*count)
                elif j%4 == 2:
                    data = words(key, meta, f"data-{j}", v, 1) * count
                else:
                    data = reference.region(box).translate(bytes(range(255,-1,-1)))
                patches.append(dict(box, data=data))
            yield dict(op="commit", kind="commit", version=v+1, patches=patches)
            written = boxes

    for start in range(0, meta["commits"]+1, interval):
        yield session(start)
