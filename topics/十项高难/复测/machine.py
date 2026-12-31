"""十项高难复测。只读 Windows 硬件，逐题建议作答资源，不启动作答或修改系统。"""

import ctypes as C
import platform
import struct
import sys


# 对应当前参考机的发卷资源和平台调度余量。这里只列作答用核，裁判另行配置。
RESERVE_MIB = 8 * 1024
_CORE = struct.Struct("<IIBB20xHQH6x")  # x64 SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX，第一组掩码


def _topology(data, affinity):
    """先在系统内划分效率等级，再过滤本进程不可用的逻辑处理器。"""
    rows, seen, pos = [], 0, 0
    while pos < len(data):
        if pos + _CORE.size > len(data):
            raise RuntimeError("处理器拓扑记录不完整")
        relation, size, _, efficiency, groups, mask, group = _CORE.unpack_from(data, pos)
        if relation or size < _CORE.size or pos + size > len(data) or groups != 1 or group:
            raise RuntimeError("只支持单处理器组的 Windows x64 核心拓扑")
        if not mask or mask & seen:
            raise RuntimeError("物理核的逻辑处理器掩码为空或重复")
        rows.append((efficiency, mask))
        seen |= mask
        pos += size
    if not affinity or affinity & ~seen:
        raise RuntimeError("进程亲和性与系统拓扑不一致，请重新探测")
    levels = {level for level, _ in rows}
    cores = []
    for level, mask in rows:
        # Windows 的 EfficiencyClass 值越高，性能级别越高。单等级不猜测核型。
        kind = "U" if len(levels) == 1 else ("P" if level == max(levels) else "E")
        cpus = [i for i in range(64) if mask & affinity & (1 << i)]
        if cpus:
            cores.append({"kind": kind, "cpus": cpus, "efficiency_class": level})
    return sorted(cores, key=lambda c: c["cpus"][0]), levels


def _display():
    """只读取显示适配器名称和驱动报告的显存，不能据此认定计算后端可用。"""
    import winreg

    class Display(C.Structure):
        _fields_ = [("size", C.c_uint32), ("name", C.c_wchar * 32),
                    ("model", C.c_wchar * 128), ("flags", C.c_uint32),
                    ("id", C.c_wchar * 128), ("key", C.c_wchar * 128)]

    enum = C.WinDLL("user32").EnumDisplayDevicesW
    enum.argtypes = [C.c_wchar_p, C.c_uint32, C.POINTER(Display), C.c_uint32]
    enum.restype = C.c_int
    adapters = {}
    item = Display(C.sizeof(Display))
    index = 0
    while enum(None, index, C.byref(item), 0):
        index += 1
        # 不把远程桌面、串流软件等虚拟显示器名称写入复测记录。
        if not item.model or item.flags & 8 or not item.id.upper().startswith("PCI\\"):
            continue
        ram = None
        prefix = "\\registry\\machine\\"
        if item.key.lower().startswith(prefix):
            try:
                with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, item.key[len(prefix):]) as key:
                    value = winreg.QueryValueEx(key, "HardwareInformation.qwMemorySize")[0]
                    if isinstance(value, int) and value > 0:
                        ram = value // (1024 * 1024)
            except OSError:
                pass
        adapters[item.model] = ram or adapters.get(item.model)
    return "、".join(adapters) or "未识别", next(iter(adapters.values())) if len(adapters) == 1 else None


def detect():
    """采集当前进程可见的单组 x64 拓扑，不采集设备 ID、用户名和文件路径。"""
    if sys.platform != "win32" or C.sizeof(C.c_void_p) != 8 or platform.machine().upper() not in ("AMD64", "X86_64"):
        raise RuntimeError("自动探测需要 Windows 和 x64 Python，请在宿主机运行")
    import winreg

    class Memory(C.Structure):
        _fields_ = [("size", C.c_uint32), ("load", C.c_uint32), ("total", C.c_uint64),
                    ("available", C.c_uint64), ("remaining", C.c_uint64 * 5)]

    k = C.WinDLL("kernel32", use_last_error=True)
    length = C.c_uint32()
    topology = k.GetLogicalProcessorInformationEx
    topology.argtypes = [C.c_int, C.c_void_p, C.POINTER(C.c_uint32)]
    if topology(0, None, C.byref(length)) or C.get_last_error() != 122:  # ERROR_INSUFFICIENT_BUFFER
        raise RuntimeError("无法查询系统核心拓扑大小")
    data = C.create_string_buffer(length.value)
    mask, system_mask = C.c_size_t(), C.c_size_t()
    mem = Memory(C.sizeof(Memory))
    if not (topology(0, data, C.byref(length))
            and k.GetProcessAffinityMask(C.c_void_p(-1), C.byref(mask), C.byref(system_mask))
            and k.GlobalMemoryStatusEx(C.byref(mem))):
        raise RuntimeError(f"硬件探测失败，Windows 错误 {C.get_last_error()}")
    cores, levels = _topology(data.raw[:length.value], mask.value)
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
        cpu = winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
    gpu, vram = _display()
    notes = []
    if mask.value != system_mask.value:
        notes.append("当前进程的 CPU 亲和性受限，建议仅使用本次可见的逻辑处理器。")
    if len(levels) == 1:
        notes.append("Windows 只报告一个核等级，以 U 标记，不推断性能核或能效核。")
    elif len(levels) > 2:
        notes.append("Windows 报告多个能效等级，最高性能级记 P，其余记 E 并优先使用其中较快的核。")
    return {"os": f"Windows x64 build {sys.getwindowsversion().build}", "cpu": cpu,
            "cores": cores, "affinity": sorted(i for core in cores for i in core["cpus"]),
            "memory_mib": mem.total // 2**20, "available_mib": mem.available // 2**20,
            "gpu": gpu, "gpu_memory_mib": vram, "notes": notes}


def _reference(spec):
    """解释 i7-14700KF 的参考核组。0–15 为 8 个双线程 P 核，16–27 为 E 核。"""
    ids = []
    for part in spec.split(","):
        first, _, last = part.partition("-")
        ids.extend(range(int(first), int(last or first) + 1))
    if not ids or len(ids) != len(set(ids)) or min(ids) < 0 or max(ids) >= 28:
        raise ValueError("请核对专题清单中的参考处理器编号")
    if min(ids) >= 16:
        return ids, "E", 1
    if max(ids) < 16:
        count = len({i // 2 for i in ids})
        if len(ids) in (count, 2 * count):
            return ids, "P", len(ids) // count
    raise ValueError("参考核组已变更，请先核对物理核及 SMT 分布")


def plan(machine, task):
    """在独立开卷的假设下构造一份建议。blocked 表示本次条件不足，不代替成绩。"""
    resources = task["answer_resources"]
    memory = resources.get("memory_mib")
    notes, blocked = [], []
    result = {"cpus": [], "memory_mib": memory, "notes": notes, "blocked": blocked}
    cores = machine["cores"]
    all_ids = [i for core in cores for i in core["cpus"]]
    if (not cores or any(not c["cpus"] or c["kind"] not in ("P", "E", "U") for c in cores)
            or len(all_ids) != len(set(all_ids)) or any(type(i) is not int or not 0 <= i < 64 for i in all_ids)):
        raise ValueError("物理核分组无效，请重新探测")
    if set(machine.get("affinity", all_ids)) != set(all_ids):
        raise ValueError("可见核组与进程亲和性不符，请重新探测")
    need = (memory or 0) + RESERVE_MIB
    if machine["available_mib"] < need:
        blocked.append(f"当前可用 {machine['available_mib']} MiB，按单题预算加 8 GiB 预留需 {need} MiB。请释放资源后重新探测。")
    if task["key"] == "go-engine":
        result["cpus"] = sorted(all_ids)
        notes.append("共享当前可见的 CPU、可用内存和显存。单独开卷与原机共享负载有差异，记录实际情况。")
        notes.append("开卷前另测围棋运行包、陪练和 GPU 后端。显示适配器名称不能证明运行环境可用。")
        return result

    ids, kind, width = _reference(resources["cpus"])
    count = len(ids) // width
    if len(cores) < count or len(all_ids) < len(ids):
        blocked.append(f"需至少 {count} 个独立物理核和 {len(ids)} 个逻辑处理器。当前可见 {len(cores)} 核、{len(all_ids)} 线程。")
        return result
    # 先保留核型和每核线程数，再尽量沿用原编号。缺少 SMT 时另补独立核。
    order = "PUE" if kind == "P" else "EUP"
    ranked = sorted(cores, key=lambda c: (order.index(c["kind"]), -c.get("efficiency_class", 0),
                                          len(c["cpus"]) < width, c["cpus"][0] not in ids, c["cpus"][0]))
    selected = ranked[:count]
    cpus = [i for c in selected for i in c["cpus"][:width]]
    if len(cpus) < len(ids):
        notes.append("原机为 4 核双线程，本机用额外物理核补齐 8 个逻辑处理器，需记录并验证并行性能差异。")
        for core in ranked[count:]:
            selected.append(core)
            cpus.extend(core["cpus"][:len(ids) - len(cpus)])
            if len(cpus) == len(ids):
                break
    if any(c["kind"] != kind for c in selected):
        notes.append(f"参考机使用 {kind} 核，本机含替代核型。保留线程上限并记录吞吐差异。")
    result["cpus"] = sorted(cpus)
    if task["key"] in ("hardware", "software", "arena"):
        notes.append("上述编号仅适用于 Windows。另核对 WSL 可见核、内存和宿主与来宾的合计用量。")
    return result
