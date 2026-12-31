"""Restore the two independent Linux submissions into a new directory."""
import argparse
import os
import shutil
from pathlib import Path, PurePosixPath
import tarfile
from tempfile import TemporaryDirectory


def _unpack(archive, project):
    root = project / "answer"
    seen = {}

    def checked(member, dest):
        """Skip entries that would land outside answer/. The rest of the submission is still graded."""
        path = PurePosixPath(member.name)
        target = project / path
        if path.parts[:1] != ("answer",) or ".." in path.parts or not (member.isdir() or member.isreg() or member.issym()):
            return None
        # The collector snapshots each path once. An ambiguous archive needs
        # recovery before a build can be attributed to the submitted files.
        # tarfile may filter the same directory header again to set permissions.
        if seen.setdefault(path, member.offset) != member.offset:
            raise ValueError(f"收卷包中路径重复 {path}")
        if member.issym():
            link = Path(member.linkname)
            if link.is_absolute() or not (target.parent / link).resolve().is_relative_to(root):
                return None
        # GNU tar writes symlinks as symlinks. No entry is allowed to write through one.
        if any(parent.is_symlink() for parent in target.parents if parent != project and parent.is_relative_to(project)):
            raise ValueError(f"收卷包内路径经过符号链接 {path}")
        return tarfile.data_filter(member, dest)

    project.mkdir(parents=True)
    try:
        with tarfile.open(archive, "r:") as stream:
            stream.extractall(project, filter=checked)
        if not root.is_dir() or root.is_symlink():
            raise ValueError("收卷包缺少 answer/ 根目录")
    except (tarfile.TarError, EOFError, RuntimeError) as exc:
        raise ValueError(f"无法还原 {archive}: {exc}") from exc


def restore(submission, out, tasks=("qemu", "array")):
    """Return missing project names. A corrupt receipt or unsafe archive is not a missing answer."""
    submission = Path(submission)
    out = Path(out).absolute()
    tasks = tuple(tasks)
    if not tasks or set(tasks) - {"qemu", "array"} or len(tasks) != len(set(tasks)):
        raise ValueError("须指定互不重复的 qemu 或 array")
    if os.name != "posix":
        raise ValueError("请在 Linux 文件系统还原答案")
    if out.exists() or out.is_symlink():
        raise FileExistsError(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    missing = []
    with TemporaryDirectory(dir=out.parent, prefix=".restore-") as stage:
        restored = Path(stage) / "submission"
        (restored / "projects").mkdir(parents=True)
        for project in tasks:
            source = submission / "projects" / project / "answer.tar"
            if any(p.is_symlink() for p in (source, source.parent, source.parent.parent, submission)):
                raise ValueError(f"收卷路径经过链接 {source}")
            if not source.exists():
                missing.append(project)
                continue
            if not source.is_file():
                raise ValueError(f"收卷路径不是文件 {source}")
            # Put the sequential copy on ext4 before reading thousands of small tar headers.
            local = Path(stage) / f"{project}.tar"
            with source.open("rb") as src, local.open("wb") as dst:
                shutil.copyfileobj(src, dst, 4 << 20)
            _unpack(local, restored / "projects" / project)
        restored.rename(out)
    return tuple(missing)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=["restore"])
    cli.add_argument("--submission", type=Path, required=True)
    cli.add_argument("--out", type=Path, required=True)
    args = cli.parse_args()
    print("missing", restore(args.submission, args.out))
