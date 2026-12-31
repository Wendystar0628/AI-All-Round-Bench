"""Independent, byte-oriented reference. Used to freeze, check and replay cases offline."""

from hashlib import sha256
from itertools import product
from math import prod
from pathlib import Path

from .spec import MIB, width


class Reference:
    def __init__(self, meta, source):
        self.src = memoryview(source).cast("B")
        self.shape = meta["shape"]
        self.w = width(meta["type"])
        self.strides = [self.w*prod(self.shape[i+1:]) for i in range(len(self.shape))]
        if self.src.nbytes != self.w*prod(self.shape):
            raise ValueError("wrong reference length")

    def rows(self, box):
        lo, hi = box["lo"], box["hi"]
        if not len(lo) == len(hi) == len(self.shape) or any(
            not (0 <= a < b <= n) for a,b,n in zip(lo,hi,self.shape)
        ):
            raise ValueError("invalid region")
        # Merge complete innermost axes and return offsets of contiguous byte runs.
        axis = len(lo)-1
        while axis and lo[axis] == 0 and hi[axis] == self.shape[axis]:
            axis -= 1
        length = (hi[axis]-lo[axis])*self.strides[axis]
        start = lo[axis]*self.strides[axis]
        spans = [range(a*s,b*s,s) for a,b,s in zip(lo[:axis],hi[:axis],self.strides)]
        for coords in product(*spans):
            yield start+sum(coords), length

    def region(self, req):
        if req["lo"] == [0]*len(self.shape) and req["hi"] == self.shape:
            return self.src
        if (req["lo"][:-1] == [0]*(len(self.shape)-1)
                and req["hi"][:-1] == self.shape[:-1]
                and 0 <= req["lo"][-1] == req["hi"][-1]-1 < self.shape[-1]):
            words = self.src.cast({1:"B", 2:"H", 4:"I", 8:"Q"}[self.w])
            return words[req["lo"][-1]::self.shape[-1]].tobytes()
        data = bytearray()
        for offset,n in self.rows(req):
            data.extend(self.src[offset:offset+n])
        return bytes(data)

    def apply(self, patches):
        for patch in patches:
            pos, data = 0, memoryview(patch["data"])
            for offset,n in self.rows(patch):
                self.src[offset:offset+n] = data[pos:pos+n]
                pos += n
            if pos != len(data):
                raise ValueError("wrong patch length")

    def answer(self, req):
        if req["op"] == "read":
            return self.region(req)
        if req["op"] == "gather":
            points = req["indices"]
            if not 1 <= len(points) <= 65536 or not (0 <= min(points) <= max(points) < len(self.src)//self.w):
                raise ValueError("invalid gather")
            return b"".join(self.src[i*self.w:(i+1)*self.w] for i in points)
        raise ValueError("unexpected request")


def compare(stream, expected, loc):
    data = memoryview(expected)
    for offset in range(0, len(data), 8*MIB):
        chunk = data[offset:offset+8*MIB]
        got = stream.read(len(chunk))
        # bytes equality is implemented by memcmp, including NaNs and signed zero.
        if got != bytes(chunk):
            first = next((j for j,(a,b) in enumerate(zip(got,chunk)) if a != b), len(got))
            raise ValueError(f"{loc} output mismatch at byte {offset+first}")


def replay(case, capture=None):
    """Replay a freshly loaded case, optionally checking per-process raw output files."""
    ref = Reference(case, case["source"])
    version = reads = total = 0
    for i, session in enumerate(case["sessions"]):
        file = (Path(capture) / case["id"] / f"{i}.raw").open("rb") if capture else None
        try:
            for j, req in enumerate(session):
                if req["op"] == "commit":
                    ref.apply(req["patches"])
                    version += 1
                else:
                    expected = ref.answer(req)
                    if sha256(expected).hexdigest() != req["answer_sha256"]:
                        raise ValueError("reference differs from frozen request")
                    if file:
                        compare(file, expected, f"{case['id']} session {i} request {j} version {version}")
                    reads += 1
                    total += len(expected)
                if version != req["version"]:
                    raise ValueError("wrong request version")
            if file and file.read(1):
                raise ValueError("extra output after session")
        finally:
            if file:
                file.close()
    if version != case["commits"] or total != case["read_bytes"] or reads != case["reads"]:
        raise ValueError("incomplete replay")
    return reads, total, version
