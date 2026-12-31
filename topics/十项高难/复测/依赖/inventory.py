"""发卷前检查实际文件，不下载、不编译。分题准备工具与制卷入口共用同一组摘要。"""
import json
from pathlib import Path
import fetch_assets as assets
from 依赖 import arena, extra, spatial
from 依赖.kj import kit as electronics
from 依赖.linux import kit as systems


def files(topic, key, baselines=None):
    if key == "arena":
        for path, (_, digest) in arena.FILES.items():
            yield path, "authoring" if path == arena.REFEREE else "answer", digest
    if key == "hardware":
        for path, spec in electronics.FILES.items():
            yield path, "answer", spec["sha256"]
    if key == "transmission":
        yield extra.PUBLIC, "answer", extra.OUTPUT["sha256"]
        yield extra.JUDGE, "grading", extra.OUTPUT["sha256"]
    if key == "spatial":
        recipe = json.loads((spatial.FOLDER / "spatial.json").read_bytes())
        for root, path, digest in spatial.inventory(topic, False, recipe):
            yield root + "/" + path, "grading" if root == spatial.GRADER else "answer", digest
    if key == "software":
        for name, spec in systems.manifest()["files"].items():
            if not name.endswith("/qemu-10.2.1.tar.xz"):
                digest = (baselines or {}).get(name, spec["sha256"]) if name in systems.QEMU_ALIASES else spec["sha256"]
                yield systems.original(name), "answer", digest


def check_materials(topic: Path, key, issues, baselines=None):
    counts = {}
    try:
        for name, stage, digest in files(topic, key, baselines):
            path = topic / name
            if not path.is_symlink() and path.is_file() and assets.checksum(path) == digest:
                continue
            counts[stage] = counts.get(stage, 0) + 1
            if counts[stage] <= 3:
                issues[stage].append(name + ("（与发行摘要不符）" if path.exists() else ""))
    except (KeyError, OSError, ValueError) as exc:
        issues["answer"].append(f"无法完整核对 {key} 的随卷依赖。{exc}")
    for stage, count in counts.items():
        message = f"请执行 复测/依赖/prepare.py --task {key}"
        if stage == "answer":
            message += " --answer-only"
        issues[stage].append(f"本阶段共 {count} 项需恢复。{message}")
