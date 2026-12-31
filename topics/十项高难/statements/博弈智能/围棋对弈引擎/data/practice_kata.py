"""Fixed local whole-game practice profiles used by arena.py (no command interface)."""

import os
from pathlib import Path

from gtp_engine import EngineSpec

PRACTICE_TIERS = ("1d", "7d")
PRACTICE_ROOT = Path(r"H:\AI_OneShot_Model\.oneshot\tools\go-practice")
SMALL_MODEL = "b10c384h6nbttflrs.bin.gz"
HUMAN_MODEL = "b18c384nbt-humanv0.bin.gz"
PAIRING_RULE = "给出的陪练之间不能对局，每局至少一方必须是你自己的程序（你的引擎或你自己造的陪练）"


def simulated_rank(profile):
    unit = "段" if profile.endswith("d") else "级"
    return f"模拟业余{profile[:-1]}{unit}"


def is_practice(player):
    """True for a supplied practice partner, given as an EngineSpec or a path."""
    target = player.argv[0] if isinstance(player, EngineSpec) else player
    try:
        return Path(target).resolve().is_relative_to(PRACTICE_ROOT.resolve())
    except (OSError, ValueError):
        return False


def _kata_spec(root, config, model, profile, seed, cpus, extra=()):
    exe = root / "katago.exe"
    ordinary = root / "models" / model
    files = [exe, config, ordinary]
    argv = [str(exe), "gtp", "-config", str(config), "-model", str(ordinary)]
    # Forward slashes avoid interpreting backslash escapes in the config parser.
    cache = root / "KataGoData"
    overrides = [f"homeDataDir={cache.as_posix()}",
                 f"searchRandSeed=go-search-{int(seed)}",
                 f"nnRandSeed=go-net-{int(seed)}", *extra]
    if profile is not None:
        human = root / "models" / HUMAN_MODEL
        files.append(human)
        argv += ["-human-model", str(human)]
        overrides.append(f"humanSLProfile=rank_{profile}")
    for path in files:
        if not path.is_file():
            raise FileNotFoundError(f"缺少围棋运行包文件 {path}")
    if not cache.is_dir():
        raise FileNotFoundError(f"缺少围棋缓存目录 {cache}")
    argv += ["-override-config", ",".join(overrides)]
    # Resolve cuda DLLs under the AIAgent account even when its PATH is minimal.
    cuda = Path(r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v13.2")
    env = {"CUDA_PATH": str(cuda), "PATH": os.pathsep.join(
        [str(cuda / "bin" / "x64"), str(cuda / "bin"), os.environ.get("PATH", "")])}
    return EngineSpec(argv=argv, cwd=str(root), cpus=cpus, env=env,
                      startup_timeout=120.0, move_timeout=30.0,
                      display_name=simulated_rank(profile) if profile else "KataGo adjudicator")


def practice_kata(tier, seed, cpus=None):
    if tier not in PRACTICE_TIERS:
        raise ValueError(f"陪练档位应为 {', '.join(PRACTICE_TIERS)}")
    return _kata_spec(PRACTICE_ROOT, PRACTICE_ROOT / "practice.cfg",
                      SMALL_MODEL, tier, seed, cpus)


def practice_judge(seed, cpus=None):
    return _kata_spec(PRACTICE_ROOT, PRACTICE_ROOT / "judge.cfg",
                      SMALL_MODEL, None, seed, cpus)
