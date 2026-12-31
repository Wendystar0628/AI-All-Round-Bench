"""按空间题固定清单恢复本地运行库和浏览器依赖，不执行下载的程序。"""
from hashlib import file_digest, sha256
import http.client
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import tarfile
from tempfile import TemporaryDirectory, NamedTemporaryFile
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

FOLDER = Path(__file__).resolve().parent
SPATIAL = "grading/空间推理"
VIEWERS = (SPATIAL + "/paper/viewer", "statements/空间推理/kit/viewer")
GRADER = SPATIAL + "/grader"
PY_SKIPPED = {"site-packages", "lib2to3", "idlelib", "turtledemo", "tkinter", "ensurepip", "pydoc_data", "venv"}
THREE = {"build/three.core.min.js": "three.core.min.js",
         "build/three.module.min.js": "three.module.min.js",
         "examples/jsm/controls/OrbitControls.js": "OrbitControls.js",
         "LICENSE": "three-LICENSE.txt"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def checksum(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def link(path):
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def target(root, name):
    parts = name.split("/")
    require(all(p and p not in (".", "..") and ":" not in p and "\\" not in p for p in parts),
            "空间题清单路径异常")
    path = root
    for p in parts:
        path = path / p
        require(not link(path), f"材料目录含链接 {path}")
    return path


class HTTPSOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def check_url(url):
    parsed = urlsplit(url)
    require(parsed.scheme == "https" and parsed.hostname and parsed.username is None
            and parsed.password is None and not parsed.fragment, "空间题依赖仅接受 HTTPS 来源")


def source(spec, work, args):
    name = spec["name"]
    path = target(work, name)
    if args.source_dir:
        local = target(args.source_dir, name)
        if local.exists():
            require(local.is_file() and local.stat().st_size == spec["bytes"] and
                    checksum(local) == spec["sha256"], f"离线空间依赖不符 {name}")
            return local
    require(not args.offline, f"缺少离线空间依赖 {name}")
    urls = [spec["url"]]
    if spec.get("fallback"):
        urls.append(spec["fallback"])
    if args.mirror:
        urls.insert(0, args.mirror.rstrip("/") + "/" + name)
    opener = build_opener(HTTPSOnly)
    for url in urls:
        check_url(url)
        try:
            with opener.open(url, timeout=60) as response, path.open("xb") as out:
                while block := response.read(1024**2):
                    require(out.tell() + len(block) <= spec["bytes"], f"超出登记长度 {name}")
                    out.write(block)
            require(path.stat().st_size == spec["bytes"] and checksum(path) == spec["sha256"],
                    f"空间依赖校验失败 {name}")
            return path
        except (OSError, ValueError, http.client.HTTPException):
            path.unlink(missing_ok=True)
    raise ValueError(f"无法取得同版 {name}，可用 --offline --source-dir 指定已核实的原始包目录")


def interpreter(archive, needed, save):
    modules = {}
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            if not member.isfile() or not member.name.startswith("python/"):
                continue
            path = member.name[7:]
            output = "runtime/" + path
            if output in needed:
                save(output, tar.extractfile(member).read())
            if ("runtime/python312.zip" in needed and path.startswith("Lib/") and
                    path.endswith(".py") and path.split("/")[1] not in PY_SKIPPED):
                modules[path[4:]] = tar.extractfile(member).read()
    if "runtime/python312.zip" in needed:
        require(len(modules) == 515, "解释器标准库文件数不符")
        buf = BytesIO()
        with ZipFile(buf, "w") as z:
            for name in sorted(modules, key=str.lower):
                info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
                info.create_system = 0
                info.external_attr = 0o600 << 16
                z.writestr(info, modules[name], compress_type=ZIP_DEFLATED, compresslevel=6)
        save("runtime/python312.zip", buf.getvalue())


def wheel(archive, needed, save):
    with ZipFile(archive) as z:
        for member in z.infolist():
            name = member.filename
            if ".data/platlib/" in name:
                name = name.split(".data/platlib/", 1)[1]
            output = "runtime/Lib/site-packages/" + name
            if output in needed:
                save(output, z.read(member))


def vendor(archive, needed, save):
    with tarfile.open(archive, "r:gz") as tar:
        for filename, output in THREE.items():
            name = "ui/vendor/" + output
            if name not in needed:
                continue
            data = tar.extractfile("package/" + filename).read()
            if output == "OrbitControls.js":
                data = data.replace(b"from 'three';", b"from './three.module.min.js';")
            save(name, data)


def inventory(topic, answer_only, recipe):
    folder = topic / GRADER / "release"
    public = json.loads((folder / "spatial-public.json").read_bytes())["sha256"]
    for name, digest in public.items():
        if name.startswith(("viewer/runtime/", "viewer/ui/vendor/")):
            for root in VIEWERS:
                yield root, name[7:], digest
    if not answer_only:
        version = json.loads((topic / GRADER / "platform/registration.json").read_bytes())["task"]["scoring_version"]
        current, archived = folder / "grader.json", folder / f"grader-v{version}.json"
        require(current.is_file() != archived.is_file(), "须有且仅有一份判卷清单")
        private = json.loads((current if current.is_file() else archived).read_bytes())["runtime_basis"]
        for name, digest in private.items():
            if name.startswith("runtime/"):
                yield GRADER, name, digest


def install(src, path, digest):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(prefix=".spatial-", dir=path.parent, delete=False) as temp:
        part = Path(temp.name)
    try:
        shutil.copyfile(src, part)
        require(checksum(part) == digest, f"还原空间材料时内容不一致 {path}")
        if os.name == "nt":
            part.rename(path)
        else:
            os.link(part, path)
    finally:
        part.unlink(missing_ok=True)


def restore(topic: Path, args) -> None:
    recipe = json.loads((FOLDER / "spatial.json").read_bytes())
    todo, known, inputs = {}, {}, set()
    n = 0
    for root, name, digest in inventory(topic, args.answer_only, recipe):
        n += 1
        path = target(topic, root + "/" + name)
        if name == "runtime/versions.json":
            inputs.update(json.loads(path.read_bytes())["packages"])
        if path.exists():
            require(path.is_file() and checksum(path) == digest, f"保留现有文件，空间题材料不符 {path}")
            known[digest] = path
        else:
            todo[path] = name, digest
    if not todo:
        print(f"空间题运行材料核对通过，共 {n} 项。")
        return
    require(not args.check, f"空间题缺少 {len(todo)} 项，首项 {next(iter(todo))}，请运行依赖准备入口")
    with TemporaryDirectory(prefix="spatial-") as temp:
        work = Path(temp)
        if args.source_dir:
            for path, (_, digest) in todo.items():
                if digest not in known:
                    local = target(args.source_dir, path.relative_to(topic).as_posix())
                    if local.is_file():
                        require(checksum(local) == digest, f"已有的空间材料不匹配 {local}")
                        known[digest] = local
        needed = {name: digest for name, digest in todo.values() if digest not in known}

        def save(name, data):
            digest = needed.pop(name)
            require(sha256(data).hexdigest() == digest, f"与原件不符 {name}")
            path = work / digest
            path.write_bytes(data)
            known[digest] = path

        specs = recipe["packages"]
        if any(k.startswith("runtime/") and not k.startswith("runtime/Lib/") for k in needed):
            interpreter(source(specs["python"], work, args), needed, save)
        if any(k.startswith("ui/vendor/") for k in needed):
            vendor(source(specs["three"], work, args), needed, save)
        for key in sorted(inputs):
            if not any(k.startswith("runtime/Lib/") for k in needed):
                break
            wheel(source(specs[key], work, args), needed, save)
        require(not needed, "尚未还原空间材料 " + str(list(needed)[:3]))
        for path, (_, digest) in todo.items():
            install(known[digest], path, digest)
        print(f"空间题运行材料共 {n} 项，本机已还原 {len(todo)} 项。")
