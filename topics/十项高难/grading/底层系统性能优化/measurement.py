"""WSL 私有判分的路径核对、构建与场级检查点。"""
import hashlib
import importlib
import json
import os
import stat
import subprocess
import tempfile
import traceback
from pathlib import Path

from scoring import VERSIONS, check

CPUS = "0,2,4,6,8,10,12,14"


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2)
    tmp = path.with_suffix(".writing")
    tmp.write_text(text + "\n", encoding="utf-8")
    tmp.replace(path)


def digest(path):
    """核对续接对象的路径、文件类型、执行权限、符号链接目标和内容，不跟随树内链接。"""
    h = hashlib.sha256()

    def add(p):
        st = p.lstat()
        h.update(os.fsencode(p.relative_to(path)) + b"\0")
        h.update(st.st_mode.to_bytes(4, "little"))
        if stat.S_ISLNK(st.st_mode):
            h.update(os.fsencode(os.readlink(p)) + b"\0")
        elif stat.S_ISDIR(st.st_mode):
            for child in sorted(p.iterdir()):
                add(child)
        elif stat.S_ISREG(st.st_mode):
            h.update(st.st_size.to_bytes(8, "little"))
            with p.open("rb") as stream:
                for block in iter(lambda: stream.read(1 << 20), b""):
                    h.update(block)
                if st.st_size >= 1<<30 and hasattr(os, "posix_fadvise"):
                    os.posix_fadvise(stream.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
        else:
            raise ValueError(f"非普通文件 {p}")

    add(path)
    return h.hexdigest()


def ext4(path):
    path = Path(path).resolve(strict=True)
    kind = subprocess.check_output(["stat", "-f", "-c", "%T", "--", path], text=True).strip()
    check(path.is_dir() and kind in ("ext2/ext3", "ext4"), f"须使用 WSL ext4 目录 {path}")
    return path


def checkpoint(directory, action, *, allow_partial=False):
    """一项一次。待补测的尝试单独归档，不覆盖前次记录。"""
    terminal = {"valid", "invalid", "invalid_task"}
    if allow_partial:
        terminal.add("partial")
    record = directory / "record.json"
    if record.exists():
        row = read(record)
        check(row["status"] in terminal, "无效检查点")
        return row
    directory.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(dir=directory, prefix="attempt-"))
    print(directory, flush=True)
    try:
        row = action(work)
        check(row["status"] in terminal or row["status"] == "pending", "裁判状态未知")
        check(row["status"] == "valid" or row.get("reason"), "裁判缺少故障原因")
        row["attempt"] = work.name
        save(record if row["status"] != "pending" else work/"pending.json", row)
    except Exception as exc:
        (work/"exception.txt").write_text(traceback.format_exc(), encoding="utf-8")
        row = {"status": "pending", "reason": f"{type(exc).__name__}: {exc}", "attempt": work.name}
        save(work/"pending.json", row)
    print(row["status"], row.get("reason", ""), flush=True)
    return row


def stage_run(task, stage, spec, out, kit, cases, cpus, path, guard=None):
    allow_partial = bool(spec.get("case_scoring"))
    paired = spec.get("params",{}).get("comparison")
    def run(work, replay=False):
        if paired is not None:
            import live_pairs
            check(paired == live_pairs.POLICY and allow_partial and guard is None,
                  "临场对照须使用独立实例和本轮基准")
            return live_pairs.measure(task,stage,out=out,kit=kit,cases=cases,work=work,cpus=cpus,
                                      settings=spec["settings"],params=spec["params"],replay=replay)
        # 制题时的单轨迹自检只产出原始读数，不接收判分参数。
        check(not spec.get("params") and guard is None, "只允许制题自检使用单轨计量")
        measure = importlib.import_module(f"{task}_grade").measure
        options = {"allow_partial": True} if allow_partial else {}
        row = measure(stage,out=out,kit=kit,cases=cases,work=work,cpus=cpus,
                      calibration=spec.get("settings", {}),**options)
        return dict(row, task=task, stage=stage, **VERSIONS)

    replay = paired is not None and (path/"record.json").is_file()
    row = checkpoint(path, run, allow_partial=allow_partial)
    if replay:
        attempt = row["attempt"]
        check(Path(attempt).name == attempt and attempt.startswith("attempt-"), "场次路径不符")
        # 整场续接也要核对单例及原始轨迹。缺失证据时不另测一组替换已结案数据。
        restored = run(path/attempt, replay=True)
        check(row == dict(restored, attempt=attempt), "已结案场次与各实例不符")
    return row


def build(task, answer, kit, cpus, path, guard=None):
    def run(work):
        from runner import build as clean_build
        check(guard is None, "本卷不以历史探针代替实测")
        row = clean_build(task,answer=answer,kit=kit,work=work,cpus=cpus)
        if row["status"] == "valid":
            row["artifact"] = digest(work/"out")
        return row

    row = checkpoint(path, run)
    out = path/row["attempt"]/"out"
    return row, out
