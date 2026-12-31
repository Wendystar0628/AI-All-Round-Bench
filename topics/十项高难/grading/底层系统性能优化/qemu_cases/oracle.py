"""Independent host calculation. Only the input side is copied to ext4."""
import hashlib
from pathlib import Path
import struct
import subprocess as sp

HERE = Path(__file__).resolve().parent


def seed(nonce):
    return struct.unpack_from("<I", hashlib.sha256(bytes.fromhex(nonce) + bytes(12)).digest())[0]


def stream(key, count, index=0):
    return b"".join(hashlib.sha256(key[:16] + struct.pack("<IQ", index, i)).digest()
                    for i in range((count + 31) // 32))[:count]


def tokens(nonce, count):
    for i in range(count):
        k = i * 11 % 32
        yield nonce[k:] + nonce[:k]


def dispatch(variant, x):
    mask = 0xffffffff
    result = bytearray()
    for i in range(3 << 18):
        a = i ^ variant
        b = ((a ^ (a >> 16)) * 0x7feb352d) & mask
        c = ((b ^ (b >> 15)) * 0x846ca68b) & mask
        y = c ^ (c >> 16)
        code = y % (2 if i >> 18 == 1 else 8)
        for j in range(code + 1):
            x = ((x ^ y) * (17 + 2*code) + j) & mask
        if (i + 1) % (1 << 18) == 0:
            result.extend(struct.pack("<I", x))
    return bytes(result)


def calculate(name, tree, out, key, nonces, small, holdout):
    first = Path(str(out) + ".1")
    x = seed(nonces[0])
    if name == "C1":
        data = stream(key, 1 << 20)
        (tree / "data").write_bytes(data)
        first.write_bytes(data[(x % 256) * 4096: (x % 256 + 1) * 4096])
    elif name == "C2":
        results = []
        for program in range(32):
            x = program + 1
            for ch in nonces[0].encode():
                x = (x*257 + ch) % 2**32
            for i in range(3072 + 17*program):
                if (x >> (program % 16)) & 1:
                    x = (x >> 3) ^ (x*(17 + 2*program))
                else:
                    x = 32*x + (x ^ (0x89ab97 * program + i))
                x %= 2**32
            results.append(x)
        first.write_bytes(struct.pack("<32I", *results))
    elif name == "G4":
        compression(tree, key, x, first)
    elif name == "G2":
        import apps
        first.write_bytes(b"".join(apps.reference(tree, t) for t in tokens(nonces[0], 4)))
    else:
        if name == "G3":
            (tree / "data").write_bytes(stream(key, 32 * 640 * 360 * 3 // 2))
        if name == "P1":
            (tree / "data").write_bytes(stream(key, 32 << 20))
        reference = tree.parent / "host-ref"
        if not reference.exists():
            sp.run(["g++", "-O3", "-std=c++17", "-ffp-contract=off",
                    HERE / "reference.cpp", "-o", reference], check=True)
        sp.run([reference, name, str(int.from_bytes(key[:4], "little")), str(int(small) | (int(holdout) << 1)),
                out, *(str(seed(nc)) for nc in nonces)], cwd=tree, check=True)
    if name.startswith("G"):
        import shutil
        temp = first.with_suffix(".body")
        first.rename(temp)
        with first.open("wb") as f, temp.open("rb") as src:
            f.write(dispatch(int.from_bytes(key[:4], "little"), x))
            shutil.copyfileobj(src, f)
        temp.unlink()


def compression(tree, key, x, first):
    import ctypes as c
    from compression import zstd
    library = c.CDLL("libzstd.so.1")
    if library.ZSTD_versionNumber() != 10507:
        raise ValueError("G4 reference expects Zstandard 1.5.7")
    library.ZSTD_compress.argtypes = [c.c_void_p, c.c_size_t, c.c_void_p, c.c_size_t, c.c_int]
    library.ZSTD_compress.restype = c.c_size_t
    parts = []
    for i in range(2):
        short = stream(key, 251, 3*i)
        long = stream(key, 384 << 10, 3*i + 1)
        random = stream(key, 6 << 20, 3*i + 2)
        part = (short * 18000 + long * 6 + random + long * 4 + short * 9000)[:16 << 20]
        parts.append(part)
    (tree / "data").write_bytes(b"".join(parts))
    with first.open("wb") as f:
        for j, level in enumerate((3, 9)*6):
            src = parts[(j + j//2 + x) % 2]
            dst = c.create_string_buffer(len(src) * 2)
            size = library.ZSTD_compress(dst, len(dst), src, len(src), level)
            if size > len(dst) or zstd.decompress(dst[:size]) != src:
                raise ValueError("Zstandard round trip")
            f.write(struct.pack("<Q", size))
            f.write(dst[:size])
            f.write(struct.pack("<Q", len(src)))
            f.write(src)
