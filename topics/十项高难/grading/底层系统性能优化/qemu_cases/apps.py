"""Build the G1 image-processing library and G2 event ledger on a guest disk."""
from hashlib import sha256
from pathlib import Path
import struct


# The .i sources have no includes or macros, and are independent translation units.
LIB = {
    "pixels": """
void pixels(unsigned char *p, unsigned x) {
    for (unsigned i = 0; i < 65536; i++) {
        x = x * 1664525u + 1013904223u;
        p[i] = x >> 24;
    }
}
""",
    "filter": """
void filter(const unsigned char *src, unsigned char *dst) {
    for (unsigned i = 0; i < 65536; i++)
        dst[i] = (src[(i - 1) & 65535] + 2*src[i] + src[(i+1) & 65535] + 2) >> 2;
}
""",
    "cdf": """
void cdf(const unsigned char *p, unsigned *h) {
    for (unsigned i = 0; i < 65536; i++) h[p[i]]++;
    for (unsigned v = 1; v < 256; v++) h[v] += h[v-1];
}
""",
    "equalize": """
void equalize(const unsigned char *p, const unsigned *h, unsigned long *out) {
    for (unsigned i = 0; i < 65536; i++) {
        unsigned adjusted = (h[p[i]] * 255 + 32768) / 65536;
        out[i / 1024] += (i+1) * adjusted;
    }
}
""",
    "driver": """
extern void pixels(unsigned char *, unsigned);
extern void filter(const unsigned char *, unsigned char *);
extern void cdf(const unsigned char *, unsigned *);
extern void equalize(const unsigned char *, const unsigned *, unsigned long *);
extern long write(int, const void *, unsigned long);
static unsigned char a[65536], b[65536];
static unsigned h[256];
static unsigned long out[64];
int main(int argc, char **argv) {
    if (argc != 2) return 1;
    unsigned x = SALTu;
    for (const char *s = argv[1]; *s; ++s) x = 257*x + *s;
    pixels(a, x);
    filter(a, b);
    cdf(b, h);
    equalize(b, h, out);
    return write(1, out, sizeof out) != sizeof out;
}
""",
}

LEDGER = """
import struct, sys
rates = dict(zip(('open','post','close'), RATES))
challenge = int(sys.argv[1], 16)
accounts = {}
bad = [0, 0, 0]
with open('/records', 'rb') as f:
    for line in f:
        fields = line.decode('ascii').rstrip().split(',')
        try:
            title = fields[0]
            rate = rates[fields[1]]
            amount = int(fields[2])
            tag = fields[3]
        except IndexError:
            bad[0] += 1
        except KeyError:
            bad[1] += 1
        except ValueError:
            bad[2] += 1
        else:
            factor = 1 + ((challenge >> (len(tag) & 63)) & 15)
            accounts[title] = accounts.get(title, 0) + amount * rate * factor
ordered = sorted(accounts.items(), key=lambda pair: (pair[1], pair[0]))
missing = set()
total = 0
for i in range(1024):
    title = 'a%04d' % ((challenge + i * 271) % 5120)
    try:
        total += accounts[title] * (i+1)
    except KeyError:
        missing.add(title)
out = bytearray(struct.pack('<IIIqII', *bad, total, len(ordered), len(missing)))
for key, value in ordered:
    out.extend(struct.pack('<Iq', int(key[1:]), value))
for key in sorted(missing):
    out.extend(struct.pack('<I', int(key[1:])))
sys.stdout.buffer.write(out)
"""


def prepare(name: str, root: Path, seed: bytes):
    tag = sha256(seed + name.encode()).digest()
    if name == "G1":
        salt = int.from_bytes(tag[:4], "little")
        (root / "salt").write_bytes(tag[:4])
        src = root / "src"
        src.mkdir(exist_ok=True)
        for key, code in LIB.items():
            (src / f"{key}.i").write_text(code.replace("SALT", str(salt)), encoding="ascii")
    elif name == "G2":
        rates = (1 + tag[0] % 7, 8 + tag[1] % 7, 15 + tag[2] % 7)
        (root / "rates").write_bytes(bytes(rates))
        (root / "ledger.py").write_text(LEDGER.replace("RATES", repr(rates)), encoding="ascii")
        with (root / "records").open("wb") as dst:
            for i in range(65536):
                h = sha256(tag + i.to_bytes(8, "little")).digest()
                key, amount = struct.unpack_from("<HH", h)
                prefix = f"a{key % 4096:04d}"
                kind = ("open", "post", "close")[h[4] % 3]
                row = f"{prefix},{kind},{amount-32768},{h.hex()[:h[5] % 63 + 1]}"
                if h[6] == 0:
                    row = prefix
                elif h[6] == 1:
                    row = f"{prefix},unknown,0,0"
                elif h[6] == 2:
                    row = f"{prefix},{kind},?,0"
                dst.write((row + "\n").encode("ascii"))
    else:
        raise ValueError(name)


def reference(root: Path, nonce: str) -> bytes:
    """Independent host oracle. Use a dense numeric ledger and sort by value only."""
    challenge = int(nonce, 16)
    rates = (root / "rates").read_bytes()
    totals = [None] * 5120
    bad = [0, 0, 0]
    rows = (root / "records").read_bytes().splitlines()
    if len(rows) != 65536:
        raise ValueError("wrong G2 record count")
    for record in rows:
        if b"," not in record:
            bad[0] += 1
        elif b",unknown," in record:
            bad[1] += 1
        elif b",?," in record:
            bad[2] += 1
        else:
            key, event, amount, token = record.split(b",")
            n = int(key[1:])
            rate = rates[(b"open", b"post", b"close").index(event)]
            scale = challenge // (2 ** len(token)) % 16 + 1
            totals[n] = (totals[n] or 0) + rate * scale * int(amount)
    accounts = [(i, v) for i, v in enumerate(totals) if v is not None]
    accounts.sort(key=lambda x: x[1])
    requests = [(challenge % 5120 + 271*i) % 5120 for i in range(1024)]
    missing = sorted(i for i in requests if totals[i] is None)
    aggregate = sum(j * (totals[i] or 0) for j, i in enumerate(requests, 1))
    return (struct.pack("<IIIqII", *bad, aggregate, len(accounts), len(missing))
            + b"".join(struct.pack("<Iq", *pair) for pair in accounts)
            + b"".join(i.to_bytes(4, "little") for i in missing))
