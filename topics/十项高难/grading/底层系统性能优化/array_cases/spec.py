"""Private workload inventory. No keys or sample data are stored in the source tree."""

from math import prod

MIB = 1 << 20
FORMAT = 4  # Several commits per U process and dedicated read-after-write groups.
ROUNDS = dict(C=1, R=1, L=2, U=16, M=3)
MEMORY = dict(C=512, R=2048, L=192, U=512, M=512)
BOXES = dict(C=8, R=16, L=32, U=64, M=64)
SNAPSHOT_WINDOWS = ((1, 2, 3, 5, 6, 7), (9, 10, 11, 13, 14, 15))
CASES = {
    "C": [(64,"U16",(128,512,512),"A"), (128,"F32",(16,64,128,256),"M"),
          (256,"F64",(32,32,32,32,32),"T"), (5120,"F32",(80,256,256,256),"D")],
    "R": [(64,"F16",(8192,4096),"N"), (128,"U8",(32,64,256,256),"D"),
          (256,"U16",(8,16,32,64,512),"P"), (512,"F32",(128,64,128,128),"T"),
          (2560,"F32",(40,256,256,256),"V")],
    "L": [(64,"I16",(128,512,512),"P"), (192,"BF16",(48,64,128,256),"N"),
          (384,"U32",(12,16,32,128,128),"T"), (768,"U8",(12,16,16,32,64,128),"M")],
    "U": [(64,"I8",(32,16,16,8,32,32),"P"), (128,"F32",(128,512,512),"V"),
          (256,"I32",(64,64,128,128),"N"), (512,"F64",(64,64,128,128),"T")],
    "M": [(64,"U64",(2048,4096),"N"), (128,"I64",(64,512,512),"D"),
          (1536,"F32",(96,64,256,256),"V"), (1024,"F32",(64,128,128,256),"T")],
}
EDGE = [0, 0x80000000, 1, 0x80000001, 0x007fffff, 0x7f800000, 0xff800000,
        0x7fc01234, 0xffc04567, 0x7f800123, 0xff812345]


def width(dtype):
    return int(dtype.lstrip("BFIU")) // 8


def halve(shape, count):
    dims = list(shape)
    for _ in range(count):
        axis = max((i for i,n in enumerate(dims) if n%2 == 0), key=dims.__getitem__)
        dims[axis] //= 2
    return dims


def inventory(split, scale):
    if split not in ("dev", "holdout", "formal") or scale not in ("mini", "full"):
        raise ValueError("unknown dataset variant")
    if scale == "mini" and split != "dev":
        raise ValueError("only the development set can be reduced")
    for stage, cases in CASES.items():
        for i, (mb, dtype, dims, family) in enumerate(cases + [(0,"F32",(1,3,17,257),"edge")]):
            edge = family == "edge"
            w = width(dtype)
            if not edge and prod(dims)*w != mb*MIB:
                raise ValueError("inconsistent inventory")
            shape = list(dims)
            if scale == "mini" and not edge:
                shape = [1 << (d.bit_length()-1) for d in shape]
                shape = halve(shape, (prod(shape)*w//(2*MIB)).bit_length()-1)
                if stage == "C" and family == "M":
                    # All 256 KiB mixed groups must fit inside individual frames.
                    shape = [8,32,32,64]
            if edge:
                payload = w
            elif scale == "mini":
                payload = 256
            elif stage == "M":
                # 64 框共 2/4/4/8 MiB。最小案三批 6 MiB，低于 N/8+1 MiB。
                payload = 1024 * (32, 64, 64, 128)[i]
            else:
                payload = 1024 * ((8,16,32,32)[i] if stage == "U" else 4)
            ident = stage+("E" if edge else str(i))
            irregular = 0
            if ident in ("C1", "C2", "U3", "M3"):
                irregular = 32 if split == "holdout" else 64
            elif ident in ("C3", "M1"):
                irregular = 16 if split == "holdout" else 32
            yield dict(id=ident, stage=stage, index=i, irregular_run=irregular,
                       family=family, edge=edge, type=dtype, shape=shape,
                       memory_bytes=MIB*(48 if stage == "L" and i >= 2 else MEMORY[stage]),
                       raw_bytes=prod(shape)*w, split=split, scale=scale,
                       score_units=0 if edge else (2 if ident in ("M2","M3") else 1),
                       patch_bytes=payload, commits=64 if edge else ROUNDS[stage])


def prefix(meta):
    return f"{meta['split']}/{meta['stage']}/{meta['index']}/"
