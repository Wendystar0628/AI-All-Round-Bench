"""Independent calculations for the public disks."""
import hashlib
from pathlib import Path
import struct

from guest import digest

MASK = (1 << 64) - 1


def nonces(seed, count):
    return [hashlib.shake_128(f"{seed}:{i}".encode()).hexdigest(16)
            for i in range(1, count+1)]


def expected(name, cpus, inputs):
    data = Path(__file__).with_name("input.txt").read_bytes()[:32]
    previous = 0
    for r, nonce in enumerate(inputs, 1):
        x = r*17 + cpus
        for a, b in zip(data, nonce.encode(), strict=True):
            x = (x*257 + (a ^ b)) & MASK
        if name == "boot":
            for i in range(1024):
                x = ((x ^ (x >> 13)) * 1000003 + i) & MASK
        elif name == "mixed":
            rows = []
            for i in range(65536):
                v = ((x + 2654435761*i) >> 16) & 0xffffffff
                if (v % 1024) % 5 == x % 5:
                    rows.append((v % 1024, i, v))
            for _, i, v in sorted(rows):
                x = (31*x + i + (v << 32)) & MASK
        elif name == "smp":
            a, b = 6364136223846793005, 1442695040888963407
            for _ in range(18):
                a, b = a*a & MASK, b*(a+1) & MASK
            s, x = x, 0
            for k in range(256):
                x = (17*x + a*(s+k) + b) & MASK
        elif name == "pages":
            s = x
            for j in range(8192):
                i = (s + 1031*j) % 8192
                x = (31*x + (s+i if i % 32 else s ^ i)) & MASK
        elif name == "switch":
            s = x ^ previous
            x = s+r
            for p in range(4):
                x = 17*x + s+p+r + sum((s+17*p+k) % 2048 for k in range(64))
            previous = x = x & MASK
        else:
            raise ValueError(name)
        yield digest(nonce, struct.pack("<Q24x", x), cpus)
