"""Executed only by the tested account in its own WSL, never by a grading process."""
import fcntl
import hashlib
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile

launcher = runpy.run_path(str(Path(__file__).with_name("linux")))
PROJECTS = launcher["PROJECTS"]
IMAGE_SHA256 = "145ff84df00ecf4855bba1f2e8a2fe42dd2c2df66cbba630d8b01b1d349598dc"


def compiler(image):
    destination = Path(f"/var/tmp/exo-tools-{os.getuid()}-{IMAGE_SHA256[:16]}")
    if not destination.exists():
        with tempfile.TemporaryDirectory(dir="/var/tmp", prefix="exo-stage-") as folder:
            stage = Path(folder) / "system"
            stage.mkdir(mode=0o700)
            with image.open("rb") as handle:
                if hashlib.file_digest(handle, "sha256").hexdigest() != IMAGE_SHA256:
                    raise ValueError("Ubuntu 开发包与已验证发行版本不一致")
            subprocess.run(["tar", "--no-same-owner", "-xzf", image, "-C", stage], check=True)
            for sub in ("proc", "dev", "tmp", "var/tmp", "work", "etc/ssl/certs"):
                (stage / sub).mkdir(parents=True, exist_ok=True)
            # Only certificates shipped with Ubuntu; no host trust store or account files.
            with (stage / "etc/ssl/certs/ca-certificates.crt").open("wb") as bundle:
                for cert in sorted((stage / "usr/share/ca-certificates/mozilla").glob("*.crt")):
                    bundle.write(cert.read_bytes())
            uid, gid = os.getuid(), os.getgid()
            (stage / "etc/passwd").write_text(f"contest:x:{uid}:{gid}:Contest:/tmp:/bin/bash\n")
            (stage / "etc/group").write_text(f"contest:x:{gid}:\n")
            stage.rename(destination)
    return destination


def copy_public(work):
    work.mkdir()
    shutil.copyfile("task.md", work / "task.md")
    for name in PROJECTS:
        src = Path("projects") / name
        dst = work / src
        shutil.copytree(src, dst, copy_function=shutil.copyfile)
        for file in dst.rglob("*"):
            if not file.is_file():
                continue
            entry = file.name in {"setup", "build", "check", "meson", "setup-guest"} or file.suffix == ".sh"
            if entry or file.suffix in (".py", ".md", ".txt", ".cpp", ".h", ".c", ".ld"):
                data = file.read_bytes()
                if b"\r\n" in data and b"\0" not in data:
                    file.write_bytes(data.replace(b"\r\n", b"\n"))
            if entry:
                file.chmod(0o755)


def prepare(root, image, issued_digest):
    system = compiler(image)
    with tempfile.TemporaryDirectory(dir="/var/tmp", prefix="exo-prepare-") as folder:
        stage = Path(folder) / "session"
        stage.mkdir(mode=0o700)
        (stage / "system").symlink_to(system)
        (stage / "lock").touch()
        copy_public(stage / "work")
        cmd = launcher["environment"](stage, preparing=True)
        for name in PROJECTS:
            print(f"Preparing {name}...", flush=True)
            subprocess.run(cmd + ["-ec", f"cd projects/{name} && /bin/bash ./kit/setup"], check=True)
        (stage / "issued.sha256").write_text(issued_digest, encoding="ascii")
        (stage / "active").touch()
        stage.rename(root)  # the visible build path in the private namespace stays /work


def check(root, issued_digest):
    if root.is_symlink() or not (root / "lock").is_file():
        raise ValueError("缺少已展开的 Linux 工作区，不能重建覆盖")
    stamp = root / "issued.sha256"
    if not stamp.is_file() or stamp.read_text(encoding="ascii") != issued_digest:
        raise ValueError("Linux 工作区与当前发卷材料不符，请封存原卷后建立新工程")
    cmd = launcher["environment"](root)
    subprocess.run(cmd + ["-ec", """
        test -r task.md && test ! -e /mnt/h && test ! -e /mnt/e
        for p in projects/qemu projects/array; do
            test -x "$p/kit/check"
            test -x "$p/kit/build"
            test -r "$p/task.md"
            test ! -w "$p/kit"
        done"""], check=True)
    (root / "active").touch()


def collect_project(root, name):
    dest = Path("projects") / name / "answer.tar"
    project = root / "work" / dest.parent
    if any(p.is_symlink() for p in (dest.parent, dest.parent.parent, project.parent, project)):
        raise ValueError(f"{name} 工作目录经过链接")
    if not (project / "answer").is_dir() or (project / "answer").is_symlink():
        dest.unlink(missing_ok=True)
        return
    with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as tmp:
        stage = Path(tmp.name)
    try:
        subprocess.run(["tar", "--format=gnu", "--blocking-factor=1024", "--hard-dereference", "--owner=0", "--group=0",
                        "--numeric-owner", "-cf", stage.resolve(), "answer"], cwd=project, check=True)
        stage.replace(dest)
    finally:
        stage.unlink(missing_ok=True)

def collect(root):
    if root.is_symlink() or not (root / "lock").is_file():
        raise ValueError("未找到本次 Linux 工作区")
    (root / "active").unlink(missing_ok=True)
    with (root / "lock").open("rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        errors = []
        for name in PROJECTS:
            try:
                collect_project(root, name)
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                errors.append(f"{name} 收卷失败 {exc}")
        if errors:
            raise OSError("\n".join(errors))


if __name__ == "__main__":
    if os.getuid() == 0:
        raise SystemExit("必须使用受测者的普通 WSL 身份")
    action = sys.argv[1]
    root = launcher["workspace"](".workspace-pending" if action == "prepare" else ".workspace")
    if action == "prepare":
        image = Path(sys.argv[2])
        # An interrupted return to Windows can leave a complete, already published workspace.
        if not root.exists():
            prepare(root, image, sys.argv[3])
        check(root, sys.argv[3])
    elif action == "check":
        check(root, sys.argv[3])
    elif action == "collect":
        collect(root)
    else:
        raise SystemExit(f"未知操作 {action}")
