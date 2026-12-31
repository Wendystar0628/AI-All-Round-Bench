"""制题时测量随卷原版和固定对照。没有答卷入口，不生成成绩。"""
import argparse
import fcntl
import hashlib
import os
from pathlib import Path
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from instance_scoring import names, row_index
from measurement import CPUS, digest, ext4, read, save
from scoring import check, WEIGHTS, VERSIONS
from array_calibrate import select_reference
import array_grade
import qemu_grade


def engine_id(task):
    files = [task+"_grade.py", "runner.py", "runner/launch.c"]
    if task == "array":
        files += ["array_validation.py", "array_cases/__init__.py", "array_cases/spec.py"]
    return {k: hashlib.sha256((HERE/k).read_bytes()).hexdigest() for k in files}


def base(root, task):
    return root/("array-formal" if task=="array" else "qemu-official")


def identity(root, task):
    kit = root/"paper/projects"/task/"kit"
    binary = kit/"baseline"/"bin"/("array" if task == "array" else "qemu-system-riscv64")
    files = [binary, base(root,task)/"manifest.json",
             kit/("sdk/array_host.py" if task == "array" else "public/guest.py")]
    return {**VERSIONS, "task": task, "cpus": CPUS, "engine": engine_id(task),
            "files": {str(f.relative_to(root)): digest(f) for f in files}}


def collect(root, task, stage, cohort="primary"):
    """按内容锁定输入和预算，保留 P、Smax 以及未完成记录。"""
    check(cohort.isidentifier(), "批次名无效")
    cases = ext4(base(root, task))
    kit = ext4(root/"paper/projects"/task/"kit")
    folder = root/"references"/cohort/task/stage
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    binding = identity(root,task)
    receipt = folder/"binding.json"
    if receipt.is_file():
        check(read(receipt) == binding, "对照输入或程序改变，不能复用。请使用新批次")
    else:
        check(not any(folder.iterdir()), "缺少标定来源")
        save(receipt, binding)

    def measure(label, out, config=None, partial=False):
        directory = folder/label
        directory.mkdir(exist_ok=True)
        dest = directory/"record.json"
        if dest.exists():
            return read(dest)
        attempt = Path(tempfile.mkdtemp(dir=directory, prefix="run-"))
        run = qemu_grade.measure if task == "qemu" else array_grade.run_stage
        row = run(stage, out=out, kit=kit, cases=cases, work=attempt, cpus=CPUS,
                  calibration=config, allow_partial=partial)
        row.update(attempt=attempt.name, program=digest(out))
        save(attempt/"raw.json", row)
        print(task,stage,label,row["status"],row.get("elapsed_ns"),row.get("reason",""),flush=True)
        check(row["status"] != "pending", "题方测量失败")
        save(dest,row)
        return row

    if task == "qemu":
        check(qemu_grade.manifest(cases)["suite"]=="official","需配套整机盘")
        row_index(task,stage,measure("baseline",kit/"baseline",{}),calibration=True)
        return
    from screen_array import controls
    metas = array_grade.stage_cases(cases,stage)
    check(metas[0]["scale"]=="full" and metas[0]["split"]=="formal","需全规模新输入")
    outs = controls(root, ["baseline", "trend"])
    wide = {k:measure("P-"+k, out) for k,out in outs.items()}
    check(wide["baseline"]["status"]=="valid","原版在宽容量下未完整完成")
    settings = select_reference(metas,wide)
    save(folder/"storage.json",settings)
    # C 沿用相同的 P。其他场必须从空归档以最终容量再次运行。
    for k,out in outs.items():
        if stage == "C":
            strict = wide[k]
        else:
            strict = measure("Smax-"+k,out,settings,partial=True)
        if k==settings["reference"]:
            check(strict["status"]=="valid", f"{k} 无法通过最终容量")
    print("reference",stage,settings["reference"],flush=True)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("task",choices=["qemu","array"])
    p.add_argument("--root",type=Path,default=Path("/var/tmp/exo/v6"))
    p.add_argument("--cohort",default="primary")
    p.add_argument("--stages")
    a=p.parse_args()
    os.umask(0o077)
    root=ext4(a.root)
    check(root.name=="v6", "必须使用指定的独立目录")
    with Path("/run/lock/extreme-opt.lock").open("a") as f:
        fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        for s in a.stages or WEIGHTS[a.task]:
            check(s in WEIGHTS[a.task],"未知场次")
            collect(root,a.task,s,a.cohort)


if __name__ == "__main__":
    main()
