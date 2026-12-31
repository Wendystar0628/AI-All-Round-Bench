"""Verify the UNC CThead snapshot and read the first 64 slices as little-endian U16."""
import argparse
from hashlib import sha256
from pathlib import Path
from tarfile import open as open_tar

ROOT = Path(__file__).resolve().parent
FILES = {
    "CThead.tar.gz": "b176037ed1bde45eaff3b94fce1e02037680c515009df5bf00747210b449bbfa",
    "CThead.info": "f03ce056830b20aa03d29f24bde2ee0cf02ff6fe041b50562cb23330ed7b05fb",
    "Announcement": "4ce4cf6e1ae8bf1cb33c786b999ad45a4699a7c53c604ef3e3c6e9f3c97e4ed8",
}
EXPECTED = "939e91fbede8f3f5446af97eb9187b6f492ec287edd7fb5b0c24715aed334f80"


def extract_volume() -> bytes:
    for name, digest in FILES.items():
        if sha256((ROOT / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"unexpected snapshot for {name}")
    names = [f"CThead.{i}" for i in range(1, 114)]
    with open_tar(ROOT / "CThead.tar.gz", "r:gz") as archive:
        members = {entry.name: entry for entry in archive.getmembers()}
        if len(archive.getmembers()) != 113 or set(members) != set(names):
            raise ValueError("unexpected CT members")
        if any(not item.isfile() or item.size != 256*256*2 for item in members.values()):
            raise ValueError("unexpected CT slice shape")
        selected = set(names[:64])
        # Read in the archive's physical order, then join in numeric order.
        data = {name: archive.extractfile(item).read()
                for name, item in members.items() if name in selected}
    raw = bytearray(b"".join(data[name] for name in names[:64]))
    raw[::2], raw[1::2] = raw[1::2], raw[::2]
    if len(raw) != 8 * 1024 * 1024 or sha256(raw).hexdigest() != EXPECTED:
        raise ValueError("unexpected U16LE volume")
    return bytes(raw)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="create a new headerless U16LE file")
    args = parser.parse_args()
    volume = extract_volume()
    print(f"UNC CThead.1..64  shape=(64,256,256)  U16LE  bytes={len(volume)}")
    print("SHA256", sha256(volume).hexdigest())
    if args.output:
        with args.output.open("xb") as stream:
            stream.write(volume)
