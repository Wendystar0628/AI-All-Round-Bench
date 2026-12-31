"""从明确指定的同版来源取得十项高难专用材料。不会调用或安装目标程序。"""
import argparse
from contextlib import closing
from hashlib import sha256
import http.client
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
BLOCK = 1024 * 1024


def sources(key):
    manifest = HERE / ("judge-parts.json" if key == "judge" else "materials.json")
    pins = json.loads(manifest.read_bytes())[key]
    for i, item in enumerate(pins):
        name = item["name"]
        if (Path(name).name != name or name in ("", ".", "..") or "/" in name or "\\" in name
                or (key == "judge" and name != f"judge-{i:03d}.part")):
            raise ValueError("材料清单的路径不合法")
    if not pins:
        raise ValueError("材料清单为空")
    return pins


def require_folder(path, create=False):
    if not path.is_absolute():
        path = Path.cwd() / path
    if path.resolve().is_relative_to(REPO):
        raise ValueError("请使用仓库外的主持人专用目录，勿把材料放进仓库或答卷")
    if create:
        path.mkdir(parents=True, mode=0o700, exist_ok=True)
    if not path.is_dir() or path.is_symlink() or is_junction(path):
        raise ValueError(f"请指定实际目录 {path}")
    return path.resolve(strict=True)


def is_junction(path):
    return getattr(path, "is_junction", lambda: False)()


class FixedOrigin(HTTPRedirectHandler):
    # 仅向调用者指定的镜像发送认证信息。
    def redirect_request(self, *args):
        return None


def request(base, name, token=None):
    parsed = urlsplit(base)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
            or parsed.password is not None or parsed.fragment or parsed.query
            or "\\" in base or any(c.isspace() for c in base)):
        raise ValueError("请使用不含内嵌凭据、查询或片段的 HTTPS 目录")
    headers = {"Accept-Encoding": "identity", "User-Agent": "DecathlonHard-Setup/1"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(base.rstrip("/") + "/" + name, headers=headers)
    try:
        response = build_opener(FixedOrigin).open(req, timeout=90)
    except HTTPError as exc:
        exc.close()
        raise ValueError(f"镜像返回 HTTP {exc.code}，请检查访问权限和路径") from None
    except URLError:
        raise ValueError("连不上指定镜像。请核对网络、证书和访问权限") from None
    if response.status != 200:
        response.close()
        raise ValueError("镜像未返回完整文件")
    return response


def local(path, spec):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size != spec["bytes"]:
        raise ValueError(f"{path.name} 类型或大小错误，请检查来源")
    return path.open("rb")


def transfer(stream, spec, dest=None):
    digest = sha256()
    size = 0
    while data := stream.read(BLOCK):
        size += len(data)
        if size > spec["bytes"]:
            raise ValueError("超过登记长度")
        digest.update(data)
        if dest is not None:
            dest.write(data)
    if size != spec["bytes"] or digest.hexdigest() != spec["sha256"]:
        raise ValueError(f"{spec['name']} 长度或 SHA-256 不匹配")


def stage(row, directory, *, source=None, mirror=None, token=None):
    target = directory / row["name"]
    if os.path.lexists(target):
        with local(target, row) as stream:
            transfer(stream, row)
        return "已核验"
    if source is None and mirror is None:
        raise FileNotFoundError(f"缺少 {target.name}")
    stream = local(source / row["name"], row) if source else request(mirror, row["name"], token)
    part = None
    try:
        with closing(stream), tempfile.NamedTemporaryFile(dir=directory, delete=False) as f:
            part = Path(f.name)
            transfer(stream, row, f)
        if os.name == "nt":
            part.rename(target)
        else:
            os.link(part, target)
    finally:
        if part:
            part.unlink(missing_ok=True)
    return "已还原"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    kinds = tuple(json.loads((HERE / "materials.json").read_bytes()))
    if (HERE / "judge-parts.json").is_file():
        kinds += ("judge",)
    parser.add_argument("kind", choices=kinds)
    parser.add_argument("--dir", type=Path, required=True, help="专用目录，与仓库和作答目录分开")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="只读核验，不联网")
    mode.add_argument("--source-dir", type=Path, help="含原件的本地目录")
    mode.add_argument("--mirror", help="获准使用的 HTTPS 根目录，文件直接位于此目录下")
    parser.add_argument("--bearer-env", help="若镜像需要 Bearer 认证，指定存放令牌的环境变量名")
    args = parser.parse_args()
    token = os.environ.get(args.bearer_env) if args.bearer_env else None
    if args.bearer_env and (not args.mirror or not token or not token.isascii() or
                            any(not 33 <= ord(c) <= 126 for c in token)):
        parser.error("请检查镜像和令牌环境变量")
    dest = require_folder(args.dir, create=not args.check)
    if args.kind == "judge" and os.name == "posix" and dest.stat().st_mode & 0o077:
        raise ValueError("系统优化评分分片仅供评分机使用，请指定权限 0700 的私有目录")
    rows = sources(args.kind)
    for i, row in enumerate(rows, 1):
        result = stage(row, dest, source=args.source_dir, mirror=args.mirror, token=token)
        print(f"{i}/{len(rows)} {row['name']} {result}", flush=True)
    print("指定材料与发行摘要一致。请继续分题安装与环境预检。")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, http.client.HTTPException) as exc:
        sys.exit(f"准备未完成，保留已有材料。{exc}")
