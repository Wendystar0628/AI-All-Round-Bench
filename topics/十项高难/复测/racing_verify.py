"""双艇独立换边对照。仅用固定对手，输出非计分诊断，不读取答卷或更新标尺。"""
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import statistics
import subprocess

SCHEMA = "arena-pair-v14/racing-v1/diagnostic-1"
JUDGE = Path("grading/算法对抗/双艇竞速")
KIT = Path("statements/算法对抗/racing")
RATINGS = {"tejas": -801.1, "matsearch": -300.7, "matv4": 84.6,
           "mattsoh": 518.0, "nova101": 1332.6, "novapod": 2000.0}
# 制题说明的 912 局表。每行左方在两队 48 局中取胜的场数。
# 陪练 A 未参加历史标定。独立赛只取相邻六组和 A，不需要标定中间程序。
HISTORY = {("A", "tejas"): None, ("tejas", "matsearch"): 2,
           ("matsearch", "matv4"): 5, ("matv4", "B"): 9, ("B", "mattsoh"): 9,
           ("mattsoh", "nova101"): 0, ("nova101", "novapod"): 2}
TIMING = ("first_cpu_ms", "max_cpu_ms", "max_wall_ms")


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def _read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _save(path, data):
    with path.open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, allow_nan=False, indent=2)
        f.write("\n")


def _hash(path):
    _require(not path.is_symlink() and path.is_file(), f"缺少可信常规文件 {path}")
    return sha256(path.read_bytes()).hexdigest()


def _slots(tracks):
    _require(type(tracks) is int and 1 <= tracks <= 24, "独立对照赛道数应为 1 至 24")
    return [(f"{a}-{b}-{seed}-{side}", seed, *order)
            for seed in range(72065101, 72065101 + tracks)
            for a, b in HISTORY for side, order in enumerate(((a, b), (b, a)))]


def _validate_games(games, slots):
    _require(isinstance(games, dict) and set(games) == {s[0] for s in slots}, "换边对照记录不全")
    for key, seed, left, right in slots:
        row = games[key]
        _require(row["seed"] == seed and type(row["winner"]) is int and row["winner"] in (0, 1)
                 and type(row["turns"]) is int and 0 <= row["turns"] <= 500
                 and row["reason"] in ("limit", "timeout", "finish", "fault")
                 and [s["name"] for s in row["seats"]] == [left, right], f"赛位或判局信息不符 {key}")
        fault = False
        for seat in row["seats"]:
            _require(seat["fault"] in (None, "cpu", "wall", "output", "exit"), f"未知故障 {key}")
            fault |= bool(seat["fault"])
            for field in TIMING:
                value = seat[field]
                _require(type(value) in (int, float) and math.isfinite(value) and value >= 0,
                         f"无效计时 {key} {field}")
        _require(fault == (row["reason"] == "fault"), f"判负和故障记录矛盾 {key}")


def _win(row, bot):
    return row["seats"][row["winner"]]["name"] == bot


def _latency(games):
    result = {}
    for bot in (*RATINGS, "A", "B"):
        samples = [seat for row in games.values() if row["reason"] != "fault"
                   for seat in row["seats"] if seat["name"] == bot]
        result[bot] = {
            k: {"median": statistics.median(values), "peak": max(values), "n": len(values)}
            for k in TIMING if (values := [s[k] for s in samples])
        }
    return result


def _summary(games, slots, reference=None):
    """发生故障时整条赛道的两边均不用于胜负统计，仍保存原始故障。"""
    _validate_games(games, slots)
    faults = {key: {s["name"]: s["fault"] for s in row["seats"] if s["fault"]}
              for key, row in games.items() if row["reason"] == "fault"}
    pairs = []
    for (a, b), old in HISTORY.items():
        valid, skipped = [], []
        series = [(key, seed) for key, seed, first, second in slots if (first, second) == (a, b)]
        for key, seed in series:
            reverse = key[:-1] + "1"
            if key in faults or reverse in faults:
                skipped.append(seed)
            else:
                valid.extend([key, reverse])
        n = len(valid)
        wins = sum(_win(games[key], a) for key in valid)
        pair = {"left": a, "right": b, "games": n, "wins": wins, "losses": n - wins,
                "left_win_rate": wins / n if n else None, "excluded_seeds": skipped,
                "historical_wins": old, "historical_games": 48 if old is not None else 0,
                "delta_vs_history": wins / n - old / 48 if n and old is not None else None}
        if reference is not None and not faults:
            ref_wins = sum(_win(reference[key], a) for key in valid)
            gains = sum(_win(games[key], a) and not _win(reference[key], a) for key in valid)
            lost = sum(_win(reference[key], a) and not _win(games[key], a) for key in valid)
            pair.update(reference_wins=ref_wins, flipped_to_left=gains, flipped_to_right=lost,
                        delta_vs_reference=(wins - ref_wins) / n,
                        track_win_deltas=[sum(int(_win(games[k], a)) - int(_win(reference[k], a))
                                              for k in valid[i:i+2]) for i in range(0, n, 2)])
        pairs.append(pair)
    notes = ["这是独立对手赛，不改 Elo，不推算答卷分数。每组样本有限，胜负变化也受搜索随机性影响。"]
    if faults:
        notes.append("存在程序故障，含故障的赛道双边剔除，不作跨机结论。请检查故障记录。")
    elif reference is None:
        notes.append("缺少同赛位参考机记录。历史 912 局只有部分对阵的汇总数据，不足以证实跨机等效。")
    else:
        notes.append("已按赛位核对胜负和时延。检查独立对照与已冻结预算，不能用同一批结果反复选参。")
    paired = reference is not None and not faults
    status = "incomplete" if faults else "paired" if paired else "reference_missing"
    reasons = dict(Counter(g["reason"] for g in games.values()))
    summary = dict(games=len(games), valid_games=sum(p["games"] for p in pairs),
                   fault_games=len(faults), reasons=reasons)
    comparison = ({f"{p['left']}/{p['right']}": p["delta_vs_reference"] for p in pairs}
                  if paired else None)
    return dict(status=status, summary=summary, comparison=comparison,
                complete=not faults, paired=paired, faults=faults, reasons=reasons,
                pairs=pairs, latency_ms=_latency(games),
                reference_latency_ms=_latency(reference) if reference is not None and not faults else None,
                notes=notes)


def _mounted(path):
    path = path.resolve()
    _require(len(path.drive) == 2 and path.drive[1] == ":", "双艇验证需在 WSL 可见的本地盘上运行")
    return "/mnt/" + path.drive[0].lower() + "/" + path.relative_to(path.anchor).as_posix()


# 只加载题方 common.py。双方均按固定对手模式运行，沿用正式的隔离器、时钟及内存保护。
# 在 WSL 内部复制可执行文件，避免 Windows 挂载盘上无执行位的问题。
_GUEST = r"""
from concurrent.futures import ThreadPoolExecutor
import importlib.util, json, os, shutil, sys, tempfile
from pathlib import Path
from queue import SimpleQueue

params = json.load(sys.stdin)
cpus = params["cpus"]
ids = set(cpus)
if not ids <= os.sched_getaffinity(0):
    sys.exit("WSL CPU set unavailable")
os.sched_setaffinity(0, ids)
if os.sched_getaffinity(0) != ids:
    sys.exit("WSL CPU set mismatch")
pairs = SimpleQueue()
for i in range(0, len(cpus), 2):
    pairs.put(cpus[i:i+2])

def pin_pair():
    pair = pairs.get_nowait()
    os.sched_setaffinity(0, pair)
    if os.sched_getaffinity(0) != set(pair):
        raise RuntimeError("WSL worker CPU pair mismatch")

out = Path(params["out"])
if not out.is_dir() or any(out.iterdir()):
    sys.exit("output directory must be empty")
spec = importlib.util.spec_from_file_location("race_check", params["common"])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
with tempfile.TemporaryDirectory(prefix="arena-check-", dir="/tmp") as temp:
    m.BIN = Path(temp)
    for name in params["names"]:
        shutil.copyfile(Path(params["bin"]) / name, m.BIN / name)
        (m.BIN / name).chmod(0o755)
    def play(slot):
        m.play(out, *slot)
    with ThreadPoolExecutor(params["jobs"], initializer=pin_pair) as pool:
        for _ in pool.map(play, params["slots"]):
            pass
"""


def _play(judge, games, binaries, cpus, jobs, distro, slots, names):
    params = dict(common=_mounted(judge / "common.py"), out=_mounted(games),
                  bin=_mounted(binaries), cpus=cpus, jobs=jobs, slots=slots, names=names)
    command = ["wsl.exe", "--distribution", distro, "--user", "root", "--cd", "/tmp",
               "--exec", "/usr/bin/python3", "-I", "-B", "-c", _GUEST]
    try:
        result = subprocess.run(command, input=json.dumps(params).encode(), capture_output=True,
                                timeout=120 + 910 * math.ceil(len(slots) / jobs))
    except subprocess.TimeoutExpired as exc:
        raise ValueError("独立赛超时，保留现场。检查 WSL 里的对局是否已停止，再尝试新一轮。") from exc
    if result.returncode:
        data = result.stderr or result.stdout
        detail = data.decode("utf-16-le" if b"\0" in data[:100] else "utf-8", "replace")[-1200:]
        raise ValueError(f"对照环境故障，保留已有赛位，不生成完整诊断。{detail}")


def _check_reference(ref, basis, slots):
    _require(ref["schema"] == SCHEMA and ref["basis"] == basis, "独立赛版本、原对手或赛程不一致")
    _require(ref["complete"] is True and ref["status"] == "reference_missing",
             "参考机需提供完整的独立原始赛程")
    _validate_games(ref["games"], slots)
    _require(all(r["reason"] != "fault" for r in ref["games"].values()), "参考记录含故障赛位")
    _require(ref["conditions"]["applied"] is False and ref["binaries"] == basis["original_bots"],
             "参考机须使用原版预算及原版对手程序")
    return ref["games"]


def _calibration_link(record, ref):
    cal = record["calibration"]
    link = dict(capture=record["reference_capture"], measured=cal["measurement_sha256"],
                reference=cal["reference_sample_sha256"])
    if ref is not None:
        origin = ref["calibration"]
        _require(origin["capture"] is True and origin["reference"] is None
                 and link["capture"] is False and link["reference"]
                 and link["reference"] == origin["measured"],
                 "参考赛与本卷采用的双艇测量记录不同，请提供同一批次的参考数据和对照赛")
    return link


def run_verification(topic: Path, folder: Path, binaries: Path, cpus: list[int], jobs: int,
                     distro: str = "Ubuntu", reference: dict | None = None, tracks: int = 4,
                     *, calibration: dict | None = None) -> dict:
    """显式启动独立对照。topic 是已部署的可信评分副本，folder 是独立的新空目录。"""
    folder, binaries, topic = folder.resolve(), binaries.resolve(), topic.resolve()
    judge = topic / JUDGE
    _require(folder.is_dir() and not folder.is_relative_to(topic) and not any(folder.iterdir()),
             "需在评分副本以外提供独立空目录")
    _require(binaries == (judge / "bin").resolve(), "必须使用同一份已部署的双艇程序")
    _require(isinstance(cpus, list) and cpus and all(type(c) is int and c >= 0 for c in cpus)
             and type(jobs) is int and 1 <= jobs <= 6 and len(set(cpus)) == len(cpus) == 2 * jobs,
             "需核对 WSL 实际核组，每个赛位按顺序预留两个不同的逻辑处理器")
    _require(isinstance(distro, str) and distro.strip() and not distro.startswith("-"), "WSL 发行版不符")
    setup = _read(topic / "arena.json")
    _require((setup["cpus"], setup["workers"], setup["distro"]) == (cpus, jobs, distro),
             "赛位配置必须与本次评分副本一致")
    seeds = _read(judge / "seeds.json")
    _require(len(seeds) == len(set(seeds)) == 24, "正式赛程不完整")
    board = _read(judge / "baselines.json")
    _require(board == dict(version=1, top_elo=2000, ratings=RATINGS), "冻结对手版本不匹配")
    slots = _slots(tracks)
    _require(not ({s[1] for s in slots} & (set(seeds) | set(range(900000, 900024)))),
             "独立赛种子与正式或历史标定赛道冲突")
    names = (*RATINGS, "A", "B")
    original = {n: setup["bots"][n]["original_binary_sha256"] for n in names}
    binaries_now = {n: _hash(binaries / n) for n in names}
    _require(all(binaries_now[n] == setup["bots"][n]["binary_sha256"] for n in names),
             "对手程序与部署记录不符")
    basis = dict(original_bots=original, tracks=tracks,
                 files={n: _hash(judge/n) for n in ("common.py", "bin/arena", "bin/launch",
                                                       "baselines.json", "seeds.json")},
                 physics_sha256=_hash(topic / KIT / "racing.hpp"))
    paired = _check_reference(reference, basis, slots) if reference is not None else None
    conditions = dict(cpus=cpus, workers=jobs, distro=distro, applied=setup["applied"],
                      limits=_read(topic / KIT / "config.json")["limits"])
    header = dict(schema=SCHEMA, basis=basis, binaries=binaries_now, conditions=conditions,
                  calibration=calibration)
    _save(folder / "protocol.json", header)
    output = folder / "games"
    output.mkdir()
    _play(judge, output, binaries, cpus, jobs, distro, slots, [*names, "arena", "launch"])
    results = {key: _read(output / f"{key}.json") for key, *_ in slots}
    _require(all((output / f"{key}.txt").stat().st_size > 0 for key, *_ in slots), "缺少完整回放")
    summary = _summary(results, slots, paired)
    report = dict(**header, games=results, **summary)
    if reference is not None:
        report["reference_conditions"] = reference["conditions"]
        report["reference_games_sha256"] = sha256(
            json.dumps(paired, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    _save(folder / "verification.json", report)
    return report


def verify(topic: Path, run: Path, out: Path, reference: Path | None = None) -> dict:
    """仅供 retest.py verify --matches-out 显式调用，不接受选手程序。"""
    run, topic = run.resolve(), topic.resolve()
    _require(not out.resolve().is_relative_to(topic), "不可把诊断写进题库")
    for part in ("work", "submission", "judge"):
        _require(not out.resolve().is_relative_to(run/part), "独立诊断目录不得混入作答或评分材料")
    judge = run / "judge"
    record = _read(run / "record.json")
    _require(record["task"] == "arena", "需要算法对抗的发卷记录")
    setup = _read(judge / "arena.json")
    for rel in ("common.py", "baselines.json", "seeds.json", "bin/arena", "bin/launch"):
        _require(_hash(judge / JUDGE / rel) == _hash(topic / JUDGE / rel),
                 f"独立赛与发行版组件不一致 {rel}")
    _require(_hash(judge / KIT / "racing.hpp") == _hash(topic / KIT / "racing.hpp"),
             "物理头文件不符")
    for name in (*RATINGS, "A", "B"):
        src = topic / (KIT / "sparring" if name in ("A", "B") else JUDGE / "bin") / name
        _require(_hash(src) == setup["bots"][name]["original_binary_sha256"],
                 f"原版对手不一致 {name}")
    ref = _read(reference) if reference is not None else None
    if ref is not None:
        _require(ref["conditions"]["limits"] == _read(topic / KIT / "config.json")["limits"],
                 "参考机未使用发行版时限")
    return run_verification(judge, out, judge / JUDGE / "bin", setup["cpus"], setup["workers"],
                            setup["distro"], ref, calibration=_calibration_link(record, ref))
