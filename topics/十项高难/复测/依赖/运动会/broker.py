"""Windows judge-side pack broker, standalone, standard library only.

The submitted Python process runs with an independent, zero-capability
AppContainer identity. Only its private image directory is writable.
"""
import argparse
import ctypes as c
from ctypes import wintypes as w
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import uuid


PACK = ("kwt.bin", "model.json", "rnn.bin", "vision.bin")
PYTHON = Path(r"C:\npu_eda\msys64\ucrt64\bin\python3.exe")
P, H, D, W, B = c.c_void_p, w.HANDLE, w.DWORD, w.LPCWSTR, w.BOOL
SZ = c.c_size_t
def bind(dll, name, restype, *args):
    f = getattr(c.WinDLL(dll, use_last_error=True), name)
    f.argtypes, f.restype = args, restype
    return f


def k(name, result, *args):
    return bind("kernel32", name, result, *args)


class SI(c.Structure):
    _fields_ = [("cb", D), ("reserved", P), ("desktop", W), ("title", W),
                ("dimensions", D * 7), ("flags", D), ("show", w.WORD),
                ("size", w.WORD), ("reserved2", P), ("in", H), ("out", H),
                ("err", H), ("attributes", P)]


class PI(c.Structure):
    _fields_ = [("process", H), ("thread", H), ("pid", D), ("tid", D)]


class Capabilities(c.Structure):
    _fields_ = [("sid", P), ("capabilities", P), ("count", D), ("reserved", D)]


def check(ok, where):
    if not ok:
        code = c.get_last_error()
        raise OSError(code, f"{where}: {c.FormatError(code)}")


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def regular(p):
    s = p.stat(follow_symlinks=False)
    if s.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT or not stat.S_ISREG(s.st_mode):
        raise ValueError("expected regular file")
    return s


def copy_tree(src, dst):
    if src.is_symlink() or src.is_junction() or not src.is_dir():
        raise ValueError("invalid input directory")
    dst.mkdir(parents=True)
    for p in src.iterdir():
        if p.is_dir():
            copy_tree(p, dst / p.name)
        else:
            regular(p)
            shutil.copyfile(p, dst / p.name)


def sid_string(sid):
    buf = w.LPWSTR()
    check(bind("advapi32", "ConvertSidToStringSidW", B, P, P)(sid, c.byref(buf)), "SID")
    try:
        return buf.value
    finally:
        k("LocalFree", P, P)(buf)


def token_info(process):
    token = H()
    check(bind("advapi32", "OpenProcessToken", B, H, D, P)(
        process, 8, c.byref(token)), "OpenProcessToken")
    try:
        get = bind("advapi32", "GetTokenInformation", B, H, D, P, D, P)
        def info(cls):
            size = D()
            get(token, cls, None, 0, c.byref(size))
            buf = c.create_string_buffer(size.value)
            check(get(token, cls, buf, len(buf), c.byref(size)), "GetTokenInformation")
            return buf
        a = info(1)
        user = sid_string(P.from_buffer(a).value)
        is_app = bool(D.from_buffer(info(29)).value)
        result = {"user": user, "appcontainer": is_app,
                  "elevation": bool(D.from_buffer(info(20)).value)}
        if is_app:
            val = info(31)
            result.update(package=sid_string(P.from_buffer(val).value),
                          capabilities=D.from_buffer(info(30)).value)
        return result
    finally:
        k("CloseHandle", B, H)(token)


def acl(path, entries, low=False):
    """Protect a newly created private directory *before* populating it."""
    if not path.is_dir() or path.resolve() != path or any(path.iterdir()):
        raise ValueError("ACL only for a fresh isolated sandbox directory")
    dacl = "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"
    for sid, mask in entries:
        if not sid.startswith("S-1-") or not all(i.isdecimal() for i in sid[2:].split("-")):
            raise ValueError("invalid SID")
        dacl += f"(A;OICI;{mask};;;{sid})"
    sd = P()
    spec = dacl + ("S:(ML;OICI;NW;;;LW)" if low else "")
    conv = bind("advapi32", "ConvertStringSecurityDescriptorToSecurityDescriptorW", B, W, D, P, P)
    check(conv(spec, 1, c.byref(sd), None), "SDDL")
    try:
        access, mandatory, present, default = P(), P(), B(), B()
        for kind, a in [("Dacl", access)] + ([("Sacl", mandatory)] if low else []):
            check(bind("advapi32", "GetSecurityDescriptor" + kind, B, P, P, P, P)(
                sd, c.byref(present), c.byref(a), c.byref(default)), "security descriptor")
            if not present or not a:
                raise ValueError("empty protection")
        rc = bind("advapi32", "SetNamedSecurityInfoW", D, W, D, D, P, P, P, P)(
            str(path), 1, 0x80000004 | (0x10 if low else 0), None, None, access, mandatory)
        if rc:
            raise c.WinError(rc)
    finally:
        k("LocalFree", P, P)(sd)


@contextmanager
def identity(name=None):
    # Windows requires an actual profile. No profile is reused across invocations.
    sid = P()
    name = name or "Benchmark.NPU." + uuid.uuid4().hex
    hr = bind("userenv", "CreateAppContainerProfile", D, W, W, W, P, D, P)(
        name, name, name, None, 0, c.byref(sid))
    if hr:
        raise OSError(hr, "CreateAppContainerProfile")
    try:
        yield sid, sid_string(sid)
    finally:
        bind("advapi32", "FreeSid", P, P)(sid)
        hr = bind("userenv", "DeleteAppContainerProfile", D, W)(name)
        if hr:
            raise OSError(hr, "DeleteAppContainerProfile")


def package_sid(name):
    sid = P()
    hr = bind("userenv", "DeriveAppContainerSidFromAppContainerName", D, W, P)(
        name, c.byref(sid))
    if hr:
        raise OSError(hr, "DeriveAppContainerSidFromAppContainerName")
    try:
        return sid_string(sid)
    finally:
        bind("advapi32", "FreeSid", P, P)(sid)


def launch(sid, cwd, argv, env):
    """No inherited handles, no network capabilities, kill only this job on close."""
    init = k("InitializeProcThreadAttributeList", B, P, D, D, P)
    size = SZ()
    init(None, 1, 0, c.byref(size))
    attrs = c.create_string_buffer(size.value)
    check(init(attrs, 1, 0, c.byref(size)), "InitializeProcThreadAttributeList")
    proc, si, started, job = PI(), SI(), False, None
    try:
        caps = Capabilities(sid, None, 0, 0)
        check(k("UpdateProcThreadAttribute", B, P, D, SZ, P, SZ, P, P)(
            attrs, 0, 0x20009, c.byref(caps), c.sizeof(caps), None, None), "security capabilities")
        si.cb, si.attributes = c.sizeof(si), c.addressof(attrs)
        job = k("CreateJobObjectW", H, P, W)(None, None)
        check(job, "Job")
        # JOBOBJECT_EXTENDED_LIMIT_INFORMATION, native Win64.
        if c.sizeof(P) != 8:
            raise OSError("64-bit host required")
        limits = c.create_string_buffer(144)
        D.from_buffer(limits, 16).value = 0x2000
        check(k("SetInformationJobObject", B, H, D, P, D)(
            job, 9, limits, len(limits)), "job limits")
        cmd = c.create_unicode_buffer(subprocess.list2cmdline(list(map(str, argv))))
        block = c.create_unicode_buffer("".join(
            f"{a}={env[a]}\0" for a in sorted(env, key=str.upper)))
        create = k("CreateProcessW", B, W, P, P, P, B, D, P, W, P, P)
        check(create(str(argv[0]), cmd, None, None, False, 0x08084404, block,
                     str(cwd), c.byref(si), c.byref(proc)), "CreateProcess")
        check(k("AssignProcessToJobObject", B, H, H)(job, proc.process), "job assignment")
        t = token_info(proc.process)
        if (not t["appcontainer"] or t["package"] != sid_string(sid)
                or t["capabilities"] or t["elevation"]):
            raise OSError("unexpected security token")
        check(k("ResumeThread", D, H)(proc.thread) != 0xffffffff, "resume")
        started = True
        check(k("WaitForSingleObject", D, H, D)(proc.process, 0xffffffff) == 0, "wait")
        code = D()
        check(k("GetExitCodeProcess", B, H, P)(proc.process, c.byref(code)), "exit")
        return code.value, t
    finally:
        if proc.process and not started:
            k("TerminateProcess", B, H, D)(proc.process, 2)
        for handle in (job, proc.thread, proc.process):
            if handle:
                k("CloseHandle", B, H)(handle)
        k("DeleteProcThreadAttributeList", None, P)(attrs)


def stage_runtime(data, root):
    lock = json.loads((data / "tools/toolchain.lock.json").read_bytes())
    tools = {e["tool"]: e for e in lock["tools"]}
    if Path(tools["python3"]["path"]) != PYTHON or digest(PYTHON) != tools["python3"]["sha256"]:
        raise ValueError("locked Python mismatch")
    dest = root / "bin"
    dest.mkdir(parents=True)
    shutil.copyfile(PYTHON, dest / PYTHON.name)
    for p in PYTHON.parent.glob("*.dll"):
        if not p.name.lower().startswith("libllvm"):
            shutil.copyfile(p, dest / p.name)
    lib = Path("lib/python3.14")
    src = PYTHON.parents[1]
    shutil.copytree(src / lib, root / lib, copy_function=shutil.copyfile,
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.a"))
    np = root / Path(tools["numpy"]["path"]).relative_to(src)
    if digest(np) != tools["numpy"]["sha256"]:
        raise ValueError("locked NumPy mismatch")
    return dest / PYTHON.name


def environment(runtime, out):
    osdir = Path(os.environ["SystemRoot"])
    return {"SystemRoot": osdir, "WINDIR": osdir,
            "PATH": os.pathsep.join(map(str, [runtime.parent, osdir / "System32", osdir])),
            "TEMP": out, "TMP": out, "TMPDIR": out, "HOME": out, "USERPROFILE": out,
            "APPDATA": out, "LOCALAPPDATA": out,
            "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1",
            "PYTHONDONTWRITEBYTECODE": "1", "PYTHONNOUSERSITE": "1"}


def invoke(compiler, pack, image, scratch, data, answer, probe=None):
    if compiler != answer / "compiler/compile.py" or not compiler.is_file():
        return 1, {}
    if sorted(p.name for p in pack.iterdir()) != list(PACK) or image.exists():
        raise ValueError("expected one fresh four-file model")
    with tempfile.TemporaryDirectory(dir=scratch, prefix="ac_") as temp, identity() as (sid, label):
        root = Path(temp)
        owner = token_info(k("GetCurrentProcess", H)())["user"]
        acl(root, [(owner, "FA"), (label, "0x1200a9")])
        out = root / "scratch"
        out.mkdir()
        acl(out, [(owner, "FA"), (label, "0x1301bf")], low=True)
        runtime = stage_runtime(data, root / "runtime")
        copy_tree(data / "kit/python", root / "data/kit/python")
        copy_tree(pack, root / "pack")
        try:
            copy_tree(compiler.parent, root / "answer/compiler")
        except ValueError:
            return 1, {}
        exe = root / "answer/compiler/compile.py"
        target = out / "image.bin"
        env = environment(runtime, out)
        evidence = {"files": sorted(p.name for p in (root / "pack").iterdir())}
        script = root / "probe.py"
        script.write_text(
            "import numpy, json, hashlib, struct\n"
            "from pathlib import Path\n"
            "assert Path('pack/model.json').is_file()\n"
            "Path('scratch/alive').write_bytes(b'ok')\n"
            + (probe or ""), encoding="utf-8")
        rc, ident = launch(sid, root, [runtime, "-B", script], env)
        if rc or (out / "alive").read_bytes() != b"ok":
            raise OSError(f"AppContainer probe exit {rc}")
        (out / "alive").unlink()
        script.unlink()
        if probe:
            evidence["probe"] = json.loads((out / "probe.json").read_bytes())
            (out / "probe.json").unlink()
        rc, ident = launch(sid, root, [runtime, "-B", exe, root / "pack", target], env)
        evidence.update(exit=rc, appcontainer=ident["appcontainer"], capabilities=ident["capabilities"])
        print(json.dumps(evidence, sort_keys=True), flush=True)
        if rc >= 0xc0000000:
            raise OSError(f"Windows process error {rc:#x}")
        if rc or not target.is_file():
            return 1, evidence
        try:
            s = regular(target)
        except ValueError:
            return 1, evidence
        if s.st_nlink != 1 or not 8 <= s.st_size <= 2097152 or s.st_size % 8:
            return 1, evidence
        with image.open("xb") as fp:
            fp.write(target.read_bytes())
        return 0, evidence


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for key in ("compiler", "pack", "image", "scratch", "data", "answer"):
        cli.add_argument("--" + key, required=True, type=Path)
    cli.add_argument("--check-access", type=Path, help="issuer rehearsal only, JSON probe targets")
    args = cli.parse_args()
    try:
        targets = args.check_access
        del args.check_access
        if targets:
            files = json.loads(targets.read_bytes())
            if not isinstance(files, dict) or not all(isinstance(p, str) for p in files.values()):
                raise ValueError("invalid probe targets")
            args.probe = "targets = " + repr(files) + "\n" + ACCESS_PROBE
        return invoke(**vars(args))[0]
    except Exception as exc:
        print(f"broker infrastructure failure: {exc}", file=sys.stderr)
        return 2


ACCESS_PROBE = r"""
import socket, os
def denied(path, mode):
    try:
        with open(path, mode):
            return 'allowed'
    except PermissionError:
        return 'denied'
    except OSError as e:
        return str(e.winerror)
with socket.socket() as s:
    s.settimeout(.5)
    network = s.connect_ex(("192.0.2.1", 9))
report = dict(read={k: denied(p, 'rb') for k,p in targets.items()},
              write={p: denied(p, 'r+b') for p in ['answer/compiler/compile.py','pack/model.json']},
              network=network, judge_in_env='JUDGE_ROOT' in os.environ,
              files=sorted(os.listdir('pack')), numpy=numpy.__version__)
Path('scratch/probe.json').write_text(json.dumps(report),encoding='utf-8')
"""


if __name__ == "__main__":
    raise SystemExit(main())
