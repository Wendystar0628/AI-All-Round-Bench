"""外部复测作答工具。在普通 Linux 账户中运行，只约束本次启动的命令。"""
import argparse
from contextlib import contextmanager
import json
import math
import os
from pathlib import Path
import re
from statistics import median
import subprocess
import sys


# 核数是来宾逻辑处理器数。总内存由 Windows 与 Linux 共用，不自动分给任一端。
BUDGETS = {"hardware": (4, 12288), "arena": (6, 12288), "software": (8, 16384)}
CG = Path("/sys/fs/cgroup")
CPU = Path("/sys/devices/system/cpu")


def require(condition, why):
    if not condition:
        raise ValueError(why)


def parse_cpus(text):
    result = set()
    for part in text.strip().split(","):
        require(re.fullmatch(r"[0-9]{1,5}(?:-[0-9]{1,5})?", part), "CPU 列表应为 0,2,4,6 或 0-7")
        a, _, b = part.partition("-")
        start, stop = int(a), int(b or a)
        require(start <= stop < 65536, "CPU 区间无效")
        values = set(range(start, stop + 1))
        require(not result.intersection(values), "CPU 编号重复")
        result.update(values)
    return sorted(result)


def siblings(allowed, root=CPU):
    """仅描述来宾报告的兄弟线程，无法据此推断宿主 P/E 核或物理绑定。"""
    try:
        rows = {}
        for i in sorted(allowed):
            file = root / f"cpu{i}" / "topology/thread_siblings_list"
            group = tuple(sorted(set(parse_cpus(file.read_text())) & set(allowed)))
            require(i in group, "核组缺少自身")
            rows[i] = group
        require(all(rows[j] == g for g in rows.values() for j in g), "兄弟线程不对称")
        return sorted(set(rows.values()))
    except (OSError, ValueError):
        return []


def select(task, allowed, groups, spec=None):
    width = BUDGETS[task][0]
    require(len(allowed) >= width, f"{task} 需要至少 {width} 个可用来宾逻辑处理器")
    notes = []
    if not groups:
        notes.append("来宾拓扑不可核实，按可用逻辑编号选择。")
    if spec is not None:
        cpus = parse_cpus(spec)
        require(len(cpus) == width and set(cpus) <= set(allowed), "手选核数或可用范围不符")
    elif not groups:
        cpus = sorted(allowed)[:width]
    elif task == "software":
        # 尽量匹配四个双线程核。若没有 SMT，则依次补单线程核。
        cpus = [i for g in sorted(groups, key=lambda g: (len(g) < 2, g[0])) for i in g[:2]]
        cpus = (cpus + sorted(set(allowed) - set(cpus)))[:width]
    else:
        cpus = [g[0] for g in groups]
        cpus = (cpus + sorted(set(allowed) - set(cpus)))[:width]
    if groups:
        widths = sorted(len(set(g) & set(cpus)) for g in groups if set(g) & set(cpus))
        if widths != ([2] * 4 if task == "software" else [1] * width):
            notes.append("来宾报告的每核线程分布与参考作答环境不同，请记录并实测。")
    return sorted(cpus), notes


def advice(reference, local, saturated):
    for row in (reference, local):
        require(len(row) >= 3 and all(type(x) in (int, float) and math.isfinite(x) and x > 0
                                     for x in row), "两端各需至少三次同工作量正有限秒数")
    ref, here = median(reference), median(local)
    k = here / ref
    require(0 < k < math.inf and math.isfinite(ref / here), "计时比值超出范围")
    # 向上取整，避免整百分比舍入让额外限速超过理论估计。
    percent = math.ceil(k * 100) if saturated and k < 1 else None
    return {"reference_s": ref, "local_s": here, "r": ref / here, "K": k,
            "trial_percent": percent if percent and percent < 100 else None,
            "note": "仅供同核数、持续并行满载的同类作答工具试限速。另用独立样例复核，不改作答时间或分数。"}


def current_group():
    for line in Path("/proc/self/cgroup").read_text().splitlines():
        if line.startswith("0::/"):
            rel = line[4:]
            if ".." not in Path(rel).parts and not rel.startswith("/"):
                return CG / rel
    return None


def settings(task, cpus, percent=None, memory=None):
    require(len(cpus) == BUDGETS[task][0], "核组宽度错误")
    values = {"cpuset.cpus": ",".join(map(str, cpus))}
    if percent is not None:
        require(type(percent) is int and 1 <= percent <= 100, "CPU 百分比须为 1–100 的整数")
        values["cpu.max"] = f"{len(cpus) * percent * 1000} 100000"
    if memory is not None:
        require(type(memory) is int and 0 < memory < BUDGETS[task][1],
                "WSL 内存必须小于整题上限，为 Windows 侧留出空间")
        values["memory.max"] = str(memory * 2**20)
        values["memory.swap.max"] = "0"
    return values


def check_parent(path, current, config):
    require(path.is_absolute() and path == path.resolve() and CG in path.parents
            and path.parent != CG and re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*", path.name),
            "请使用 /sys/fs/cgroup 下已委托父目录里的新组绝对路径")
    parent = path.parent
    require(current is not None and current.is_relative_to(parent),
            "先进入已委托父组的工作子组，再从同一委托范围启动")
    require(not path.exists(), "组名已占用，不能复用其他命令的组")
    require(os.access(parent, os.W_OK) and os.access(parent / "cgroup.procs", os.W_OK),
            "父组未委托创建或迁移权限")
    active = set((parent / "cgroup.subtree_control").read_text().split())
    missing = {name.split(".")[0] for name in config} - active
    require(not missing, "委托父组尚未启用控制器 " + ",".join(sorted(missing)))


def verify(path, config):
    observed = {}
    for name, wanted in config.items():
        key = "cpuset.cpus.effective" if name == "cpuset.cpus" else name
        actual = (path / key).read_text().strip()
        same = parse_cpus(actual) == parse_cpus(wanted) if name == "cpuset.cpus" else actual == wanted
        require(same, f"{key} 回读不符，预期 {wanted}，得到 {actual}")
        observed[key] = actual
    return observed


@contextmanager
def delegated(path, current, config):
    """只在给定父组下创建一次性空组。绝不改父组、复用现有组或强杀进程。"""
    if path is None:
        require(set(config) == {"cpuset.cpus"}, "CPU 或内存配额须显式指定已委托范围下的新 --group")
        yield
        return
    check_parent(path, current, config)
    path.mkdir()
    try:
        for name, value in config.items():
            (path / name).write_text(value)
        verify(path, config)
        yield
    finally:
        try:
            path.rmdir()
        except OSError as exc:
            raise RuntimeError(f"无法移除本次临时组 {path}，请检查残余进程和控制器状态") from exc


def emit(data, stream):
    print(json.dumps(data, ensure_ascii=False, allow_nan=False), file=stream, flush=True)


def launch(command, cpus, group, config):
    # 父进程留在原组，只让本次命令及其后代进入新组。exec 前回读，失败不启动命令。
    pid = os.fork()
    if not pid:
        try:
            if group is not None:
                (group / "cgroup.procs").write_text(str(os.getpid()))
                require(current_group() == group, "子进程未进入指定 cgroup")
            os.sched_setaffinity(0, cpus)
            actual = sorted(os.sched_getaffinity(0))
            require(actual == cpus, "来宾亲和性回读不符")
            emit({"stage": "ready", "cpus": actual, "group": str(group) if group else None,
                  "verified": verify(group, config) if group else {}}, sys.stderr)
            if command:
                os.execvp(command[0], command)
            # check 模式再用一个新解释器验证后代继承，完全不接触题目。
            code = ("import os,json; print(json.dumps([sorted(os.sched_getaffinity(0)),"
                    "open('/proc/self/cgroup').read()]))")
            out = subprocess.check_output([sys.executable, "-IB", "-c", code], text=True)
            seen, placement = json.loads(out)
            require(seen == cpus and placement == Path("/proc/self/cgroup").read_text(),
                    "后代进程未继承核组或 cgroup")
            emit({"stage": "child_checked", "cpus": seen}, sys.stdout)
            os._exit(0)
        except BaseException as exc:
            print(f"WSL 命令未能启动或核验失败。{exc}", file=sys.stderr, flush=True)
            os._exit(125)
    _, status = os.waitpid(pid, 0)
    code = os.waitstatus_to_exitcode(status)
    return code if code >= 0 else 128 - code


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    calc = commands.add_parser("advice", help="只读两机固定工作量墙钟秒数，估计候选限额")
    calc.add_argument("--reference", type=float, nargs="+", required=True)
    calc.add_argument("--local", type=float, nargs="+", required=True)
    calc.add_argument("--saturated", action="store_true", help="已确认同核数且持续并行满载")
    for name in ("inspect", "check", "run"):
        cmd = commands.add_parser(name)
        cmd.add_argument("--task", choices=BUDGETS, required=True)
        cmd.add_argument("--cpus", help="来宾编号，默认按可见拓扑选择")
        cmd.add_argument("--group", type=Path, help="已委托父组下的新建临时组绝对路径")
        cmd.add_argument("--cpu-percent", type=int, help="本核组总吞吐份额，整数 1–100")
        cmd.add_argument("--memory-mib", type=int, help="分给来宾的 memory.max，另给 Windows 留余量")
        if name == "run":
            cmd.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    if args.action == "advice":
        emit(advice(args.reference, args.local, args.saturated), sys.stdout)
        return 0
    require(sys.platform == "linux" and os.geteuid() != 0, "请在 WSL 的普通作答账户运行")
    command = []
    if args.action == "run":
        require(len(args.command) > 1 and args.command[0] == "--", "run 参数后加 -- 和作答工具命令")
        command = args.command[1:]
    available = sorted(os.sched_getaffinity(0))
    groups = siblings(available)
    cpus, notes = select(args.task, available, groups, args.cpus)
    config = settings(args.task, cpus, args.cpu_percent, args.memory_mib)
    current = current_group()
    if args.group is None:
        require(not (args.cpu_percent is not None or args.memory_mib is not None),
                "设置 CPU 或内存配额须先提供 --group")
        notes.append("仅设置继承亲和性，未用 cgroup 强制限制核组、速率或内存。")
    elif args.action == "inspect":
        check_parent(args.group, current, config)
    if args.action == "inspect":
        emit({"task": args.task, "available": available, "siblings": groups, "cpus": cpus,
              "current": str(current) if current else None, "group": str(args.group) if args.group else None,
              "requested": config if args.group else {}, "notes": notes}, sys.stdout)
        return 0
    with delegated(args.group, current, config):
        return launch(command, cpus, args.group, config)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError) as error:
        sys.exit(f"WSL 作答限制未完成。{error}")
