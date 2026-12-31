"""在开卷前还原已登记的第三方文件。下载和构建均在卷外，只有通过发行校验的文件才能落位。"""
from hashlib import file_digest
from http.client import HTTPException
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from zipfile import BadZipFile


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def checksum(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def verify(path, spec):
    if not path.is_file() or path.stat().st_size != spec["bytes"] or checksum(path) != spec["sha256"]:
        raise ValueError(f"{path.name} 大小或 SHA-256 与发行版不一致")


def target(topic, name):
    # 路径由本版受信清单指定，不允许上游路径或联接点重定向写入。
    path = topic
    for part in name.split("/"):
        if part in ("", ".", "..") or any(c in part for c in "\\:"):
            raise ValueError(f"无效发行路径 {name}")
        path = path / part
        if path.is_symlink() or path.is_junction():
            raise ValueError(f"路径含链接 {name}")
    return path


def install(src, dst, spec):
    """在目标文件系统内先校验再发布，已有文件一律不覆盖。"""
    dst.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=dst.parent, prefix=".fetch-", delete=False) as f:
        part = Path(f.name)
    try:
        shutil.copyfile(src, part)
        verify(part, spec)
        if "cpp" in spec or "copy" in spec:
            part.chmod(0o755)
        if os.name == "nt":
            part.rename(dst)  # Windows 下若目标已存在则失败
        else:
            os.link(part, dst)
    finally:
        part.unlink(missing_ok=True)


def download(urls, dst, limit, expected=None):
    errors = []
    opener = build_opener(NoRedirect)
    for url in urls:
        loc = urlsplit(url)
        if loc.scheme != "https" or not loc.hostname or loc.username or loc.password or loc.fragment:
            raise ValueError("仅支持无内嵌凭据的 HTTPS 来源")
        for attempt in range(2):
            try:
                req = Request(url, headers={"User-Agent": "AI-OneShot-Bench-retest/1", "Accept-Encoding": "identity"})
                total = 0
                with opener.open(req, timeout=45) as res, dst.open("wb") as f:
                    if res.status != 200:
                        raise ValueError(f"意外的 HTTP 状态 {res.status}")
                    while block := res.read(1024 * 1024):
                        total += len(block)
                        if total > limit:
                            raise ValueError("下载超过规定大小")
                        f.write(block)
                    if res.headers.get("Content-Length") and int(res.headers["Content-Length"]) != total:
                        raise OSError("下载不完整")
                if expected:
                    verify(dst, expected)
                return loc.hostname
            except (HTTPException, OSError, ValueError) as exc:
                dst.unlink(missing_ok=True)
                transient = isinstance(exc, (HTTPException, OSError))
                if isinstance(exc, HTTPError):
                    transient = exc.code in {408, 429, 500, 502, 503, 504}
                if transient and not attempt:
                    time.sleep(1)
                    continue
                errors.append(f"{loc.hostname} {exc}")
                break
    raise OSError("，".join(errors) or "没有可用下载地址")


def restore_input(spec, work, options):
    name = Path(spec["path"]).name
    if options.source_dir:
        for src in (options.source_dir / name, options.source_dir / spec["path"]):
            if src.is_file():
                verify(src, spec)
                return src, "本地原件"
    if options.offline:
        raise FileNotFoundError(f"离线目录缺少 {name}")
    urls = [spec["url"], *spec.get("fallback_urls", [])]
    if options.mirror:
        urls.insert(0, options.mirror.rstrip("/") + "/" + name)
    dst = work / name
    return dst, download(urls, dst, spec["bytes"], spec)


def java_jar(topic, spec, work, options):
    from build_paint import build
    teams = json.loads((topic / "authoring/算法对抗/涂色大战/sources.json").read_bytes())["teams"]
    team, = [t for t in teams if t["id"] == spec["java_team"]]
    if team["sha256"] != spec["sha256"] or not re.fullmatch(r"[a-f0-9]{40}", team["commit"]):
        raise ValueError("Java 队伍和发行清单不符")
    repo = team["repository"].removeprefix("https://github.com/")
    if not re.fullmatch(r"battlecode-archive/[a-zA-Z0-9-]+", repo):
        raise ValueError("非登记的 Java 来源")
    name = team["id"] + ".zip"
    archive = options.source_dir / name if options.source_dir else None
    if not archive or not archive.is_file():
        if options.offline:
            raise FileNotFoundError(f"离线目录缺少 {name}")
        archive = work / name
        urls = [f"https://codeload.github.com/{repo}/zip/{team['commit']}"]
        if options.mirror:
            urls.insert(0, options.mirror.rstrip("/") + "/" + name)
        download(urls, archive, 32 * 1024 * 1024)
    build_dir = work / "build"
    build_dir.mkdir()
    return build(topic, team, archive, build_dir, options.jdk), f"JDK 21 / {team['commit'][:12]}"


def priority(spec):
    if "url" in spec:
        return 0
    if "java_team" in spec:
        return 1
    if "cpp" in spec:
        return 2
    if "copy" in spec:
        return 3
    raise ValueError(f"未登记还原方式 {spec['path']}")


def produce(topic, spec, by_path, work, options):
    if "url" in spec:
        return restore_input(spec, work, options)
    if "java_team" in spec:
        return java_jar(topic, spec, work, options)
    if "copy" in spec:
        return target(topic, spec["copy"]), "复用同版陪练 B"
    from build_racing import build
    source, = [s for s in by_path.values() if Path(s["path"]).name == spec["cpp"] and "url" in s]
    path = target(topic, source["path"])
    if not path.is_file():
        raise ValueError(f"缺少编译所需的 {path.name}")
    verify(path, source)
    return build(topic, path, work, options.distro), f"WSL {options.distro} / {path.name}"


def fetch(topic, manifest, options):
    keys = set(options.task or manifest)
    specs = [s for key in manifest if key in keys for s in manifest[key]]
    by_path = {s["path"]: s for s in specs}
    if len(by_path) != len(specs):
        raise ValueError("外部文件清单含重复路径")
    if not specs:
        print("所选题目没有列入本清单的外部文件。")
        return
    ok = 0
    restored = 0
    missing_nova = False
    for spec in sorted(specs, key=priority):
        name = spec["path"]
        try:
            dst = target(topic, name)
            if dst.exists():
                try:
                    verify(dst, spec)
                except ValueError as exc:
                    raise ValueError(f"{exc}，保留现有文件，请先另存并排查") from exc
                ok += 1
                continue
            if options.check:
                raise FileNotFoundError("缺件")
            print(f"准备 {name}", flush=True)
            with TemporaryDirectory(prefix="oneshot-fetch-") as tmp:
                src, how = produce(topic, spec, by_path, Path(tmp), options)
                verify(src, spec)
                install(src, dst, spec)
            print(f"已核验 {dst.name}（{how}）", flush=True)
            restored += 1
            ok += 1
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, BadZipFile) as exc:
            if "/novapod/" in name:
                missing_nova = True
            print(f"未完成 {name}  {exc}", file=sys.stderr, flush=True)
    print(f"外部文件通过 {ok}/{len(specs)}，本次还原 {restored}，未完成 {len(specs)-ok}。", flush=True)
    if missing_nova:
        print("NovaPod 原仓曾返回 404。请用 --source-dir 指向含四份原始 .cpp 的目录，"
              "或用 --mirror 指定获准的 HTTPS 镜像再运行 fetch --task arena。", file=sys.stderr)
    if ok != len(specs):
        raise ValueError("请按《外部文件准备》排查失败项后重试。已通过的文件将直接复用。")
