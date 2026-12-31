"""Private file operations for standalone measurement and control archives."""

from hashlib import sha256
import json


def write_json(path, value):
    data = json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2)
    with path.open("x", encoding="utf-8", newline="\n") as f:
        f.write(data + "\n")


def submission_files(answer):
    """Bind saved evidence to the assembly's own geometry without reopening any STEP in CAD."""
    result = {}
    for folder in ("parts", "fluid"):
        for path in (answer / folder).rglob("*"):
            if path.is_file() and path.suffix.lower() in (".step", ".stp"):
                if not path.resolve().is_relative_to(answer.resolve()):
                    continue
                with path.open("rb") as file:
                    digest = sha256()
                    for data in iter(lambda: file.read(1024 * 1024), b""):
                        digest.update(data)
                result[path.relative_to(answer).as_posix()] = digest.hexdigest()
    return result
