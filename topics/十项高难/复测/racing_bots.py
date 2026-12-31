"""在独立复测副本里调整双艇八支固定程序的墙钟。绝不编译或改写选手代码。"""

from hashlib import sha256
import json
import math
import os
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from typing import NamedTuple

import build_racing


class Bot(NamedTuple):
    source: str
    family: str
    first_ms: float
    step_ms: float


# 与 grading/算法对抗/双艇竞速/build.py 和本版固定程序一一对应。
BOTS = {
    "A": Bot("inoryy/main.cpp", "search", 294, 42.6),
    "B": Bot("mattsoh/mad_pod_bot_v5.cpp", "hybrid", 800, 55),
    "tejas": Bot("tejas/csb.cpp", "search", 140, 140),
    "matsearch": Bot("mattsoh/mad_pod_bot_search.cpp", "search", 800, 55),
    "matv4": Bot("mattsoh/mad_pod_bot_v4.cpp", "hybrid", 800, 55),
    "mattsoh": Bot("mattsoh/mad_pod_bot.cpp", "hybrid", 800, 55),
    "nova101": Bot("novapod/novapod_submit_v101_candidate.cpp", "hybrid", 770, 54),
    "novapod": Bot("novapod/novapod_v115b_g7b_submit.cpp", "hybrid", 800, 60),
}
RAW = "authoring/算法对抗/双艇竞速/原始资料"
BIN = "grading/算法对抗/双艇竞速/bin"
KIT = "statements/算法对抗/racing"
# 另外六支的原始文件和产物已锁在外部文件清单中。
IN_REPO = {
    f"{RAW}/inoryy/main.cpp": "80566a8064048385d9b7e028185906029473f9397531886b057951d740779926",
    f"{RAW}/tejas/csb.cpp": "907883b59315f022855ec98cb5fa87f5aebf25ecbbb8922d4fd1258523edceaf",
    f"{BIN}/A": "a91ec001fc3356a0c58abed87745368430d4d0a6fa402042ee8b5bcdb39faa64",
    f"{BIN}/tejas": "8b3a7204206a03d94cff75531400aa4f95397308e5f774b4cfc14d32e98aa3f2",
    f"{KIT}/racing.hpp": "768a0de851bee95f2c3bef7b356e8c5bac42e8d5ca09757b3244c20088273680",
    f"{KIT}/config.json": "82958ab92f2956add02b44cc81ac5de93bc24ffa48b53b031350b17592901263",
}


def budgets(ratios):
    """按首回合、常规回合分别换算。允许每支程序独立实测或预先划分的两组实测。"""
    if not isinstance(ratios, dict) or set(ratios) not in ({"search", "hybrid"}, set(BOTS)):
        raise ValueError("对手计时需要完整的搜索与混合两类，或八支独立程序的墙钟吞吐比")
    records = {}
    for name, bot in BOTS.items():
        rates = ratios[name if name in ratios else bot.family]
        if not isinstance(rates, dict) or set(rates) != {"first", "step"}:
            raise ValueError(f"{name} 缺少首回合或常规回合的墙钟吞吐比")
        ref = {"first": bot.first_ms, "step": bot.step_ms}
        local = {}
        for phase, value in rates.items():
            if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
                raise ValueError(f"{name} {phase} 墙钟吞吐比无效")
            ms = ref[phase] / value
            if not math.isfinite(ms) or not 0.001 <= ms <= 2**31 - 1:
                raise ValueError(f"{name} 的换算时长超出原程序的计时范围")
            # tejas 的原判定仅以整数毫秒比较，每 100 次推演检查一次。
            local[phase] = max(1, math.floor(ms + .5)) if name == "tejas" else ms
        records[name] = dict(family=bot.family, reference_ms=ref, local_ms=local,
                             clock_ratio=dict(rates))
    return records


def _once(data, marker, replacement=None):
    old = marker.encode()
    if data.count(old) != 1:
        raise ValueError(f"内部计时标记不唯一或不存在 {marker}")
    return data if replacement is None else data.replace(old, replacement.encode())


def _patch(name, data, record):
    """只匹配本版唯一的计时位置。字节级替换保留原有换行、模型数据和搜索逻辑。"""
    original = data
    local = record["local_ms"]
    first, step = local["first"], local["step"]
    rate = record["clock_ratio"]
    r0, r = repr(float(rate["first"])), repr(float(rate["step"]))
    if name == "A":
        _once(data, "time_limit *= 0.3;")
        _once(data, "opp.solve(time_limit*0.15)")
        data = _once(data, "r ? 0.142 : 0.98", f"r ? 0.142/{r} : 0.98/{r0}")
    elif name == "tejas":
        _once(data, "auto startTime = system_clock::now();")
        _once(data, "myPod();")
        # 每局一个进程，myPod 每回合调用一次。首回合标记只消费一次。
        data = _once(data, "auto endTime = 0;",
                     "auto endTime = 0; static bool oneshot_opening = true; "
                     f"const int oneshot_ms = oneshot_opening ? {first} : {step}; "
                     "oneshot_opening = false;")
        data = _once(data, "endTime < 140", "endTime < oneshot_ms")
    elif name in ("B", "matsearch", "matv4", "mattsoh"):
        _once(data, "budget = 55, firstBudget = 800;")
        _once(data, "S.think(st, limit)")
        # 正式启动器清空环境。直接改传给搜索器的时长，消除 MPR_TIME_MS 对首回合的联动。
        data = _once(data, "tk.turn == 0 ? firstBudget : budget;",
                     f"tk.turn == 0 ? {first} : {step};")
    elif name == "nova101":
        # V101 的 49% 和 84% 截止点已相对于 bud。另有常规回合 2500 μs 的复用窗。
        _once(data, "bud*490")
        _once(data, "bud*840")
        _once(data, "bud*1000.0")
        cap = "bud=aA(bud,w.aJ?54.0:770.0);"
        data = _once(data, cap, cap + f"bud/=(w.aJ?{r}:{r0});")
        data = _once(data, "zbO dI 2500)", f"zbO dI {max(1, math.floor(2500 / rate['step'] + .5))})")
    elif name == "novapod":
        # V115b 有多个绝对安全余量和阶段截止点。统一把真实耗时换回参考毫秒，
        # 不改 800/60、分段常量、节点上限和物理时间。
        _once(data, "n 亿?800.:60.")
        _once(data, "#define 什 1e-6")
        _once(data, "#define 亿 ==1")
        _once(data, "#define 乣 Ի()")
        data = _once(data, "U ヅ;", "static double oneshot_rate = 1.0; U ヅ;")
        data = _once(data, "(テ()-t)*什", "(テ()-t)*什*oneshot_rate")
        data = _once(data, "n++){Й(p,4)", f"n++){{oneshot_rate=(n==1?{r0}:{r});Й(p,4)")
    else:
        raise ValueError(f"未知对手 {name}")
    # 比率为一仍先校验标记，然后直接复用冻结产物。
    return original if local == record["reference_ms"] else data


def _read_verified(topic, path, expected):
    file = topic / path
    if not file.is_file() or file.is_symlink():
        raise ValueError(f"缺少固定程序文件 {path}，请先执行 fetch --task arena")
    data = file.read_bytes()
    if sha256(data).hexdigest() != expected.get(path):
        raise ValueError(f"固定程序原件摘要不匹配 {path}")
    return data


def _write(path, data):
    """仅替换新建本地副本中的程序。临时文件与目标处于同一文件系统。"""
    with NamedTemporaryFile(dir=path.parent, prefix=".bot-", delete=False) as stream:
        part = Path(stream.name)
    try:
        part.write_bytes(data)
        part.chmod(0o755)
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)


def _publish(targets):
    written = []
    try:
        for path, old, new in targets:
            if path.is_symlink() or (path.read_bytes() if path.exists() else None) != old:
                raise ValueError(f"本地副本在编译期间发生变化 {path}")
            if old != new:
                _write(path, new)
                written.append((path, old))
            if path.read_bytes() != new:
                raise ValueError(f"本地程序写入复核失败 {path}")
    except BaseException:
        for path, old in reversed(written):
            if old is None:
                path.unlink(missing_ok=True)
            else:
                _write(path, old)
        raise


def _prepare(topic, ratios):
    table = budgets(ratios)
    manifest = json.loads((topic / "复测/外部文件.json").read_bytes())
    try:
        external = {s["path"]: s["sha256"] for s in manifest["arena"]}
        if len(external) != len(manifest["arena"]):
            raise ValueError("双艇外部文件清单有重复项")
    except (TypeError, KeyError) as exc:
        raise ValueError("双艇外部文件清单格式不符") from exc
    expected = external | IN_REPO
    kit = {file: _read_verified(topic, f"{KIT}/{file}", expected)
           for file in ("config.json", "racing.hpp")}
    prepared = {}
    for name, bot in BOTS.items():
        source = _read_verified(topic, f"{RAW}/{bot.source}", expected)
        binary = _read_verified(topic, f"{BIN}/{name}", expected)
        patched = _patch(name, source, table[name])
        prepared[name] = (patched, binary)
        table[name].update(source_sha256=sha256(source).hexdigest(),
                           patched_source_sha256=sha256(patched).hexdigest(),
                           original_binary_sha256=sha256(binary).hexdigest(),
                           rebuilt=source != patched)
    return table, prepared, kit


def verify_sources(topic: Path, ratios: dict, records: dict) -> None:
    """用原版材料只读复算计时改动与记录。实际部署产物的摘要由调用方核对。"""
    if not isinstance(records, dict) or set(records) != set(BOTS):
        raise ValueError("双艇对手清单与冻结版本不符")
    table, _, _ = _prepare(topic, ratios)
    for name, expected in table.items():
        row = records[name]
        if (not isinstance(row, dict) or any(row.get(k) != v for k, v in expected.items())
                or (not expected["rebuilt"] and row.get("binary_sha256") != row["original_binary_sha256"])):
            raise ValueError(f"双艇对手 {name} 的计时、源码或原始程序记录不符")


def build_all(topic: Path, work: Path, judge_bin: Path, ratios: dict, distro: str = "Ubuntu") -> dict:
    """验证八支原版，在临时目录构建，再整体部署到本次 run/judge 的评分和陪练副本。"""
    topic, work, judge_bin = map(Path, (topic, work, judge_bin))
    local = work.resolve().parent.parent
    if (local.is_relative_to(topic.resolve()) or local.name != "judge"
            or work.resolve() != local / "statements/算法对抗" or judge_bin.resolve() != local / BIN):
        raise ValueError("只允许在本轮独立 run/judge 目录里适配对手")
    practice = work / "racing/sparring"
    if not judge_bin.is_dir() or not practice.is_dir() or practice.resolve() != local / KIT / "sparring":
        raise ValueError("缺少独立裁判或陪练程序目录，或存在目录链接")
    table, prepared, kit = _prepare(topic, ratios)
    copies = {}
    for name, (_, binary) in prepared.items():
        paths = [judge_bin / name]
        if name in ("A", "B"):
            paths.append(practice / name)
        for path in paths:
            if path.is_symlink() or path.is_junction() or (path.exists() and path.read_bytes() != binary):
                raise ValueError(f"本地副本含未识别的程序，不覆盖 {path}")
            copies[path] = binary if path.exists() else None

    built = {}
    with TemporaryDirectory(prefix="oneshot-opponents-") as raw:
        # 编译期间始终使用先前核验过的同一份头文件和编译参数。
        root = Path(raw)
        (root / KIT).mkdir(parents=True)
        for name, data in kit.items():
            (root / KIT / name).write_bytes(data)
        for name, (patched, binary) in prepared.items():
            if table[name]["rebuilt"]:
                src = root / (name + ".cpp")
                src.write_bytes(patched)
                out = root / (name + "-build")
                out.mkdir()
                binary = build_racing.build(root, src, out, distro).read_bytes()
            built[name] = binary
            table[name]["binary_sha256"] = sha256(binary).hexdigest()
    _publish([(p, old, built[p.name]) for p, old in copies.items()])
    return {"bots": table, "distro": distro, "version": 1}
