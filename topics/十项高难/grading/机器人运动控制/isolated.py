"""One new Windows AppContainer and one accounting job per official controller.

Only the organizer calls this module. Local practice continues to use the normal
SDK subprocess. No fall-back to an ordinary process if isolation is unavailable.
"""
from contextlib import contextmanager, ExitStack
import importlib.util
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
from uuid import uuid4

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[3]
PUBLIC = HERE.parents[1] / "statements" / "机器人运动控制" / "sports"
sys.path.insert(0, str(PUBLIC))
from sdk.controller_process import Controller

# Allow for variation in CPU time between local practice and the isolated judge.
GRADING_STEP_CPU_MULTIPLIER = 3

def load_sandbox():
    if sys.platform != "win32":
        raise RuntimeError("Formal judging requires the Windows python-sports runtime")
    file = PROJECT / "orchestrator/topics/decathlonhard/grading/software_worker/winbox.py"
    spec = importlib.util.spec_from_file_location("sports_winbox", file)
    box = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(box)
    return box


def entries(root):
    """Visit the submission's own files. Links and junctions are skipped, never followed."""
    for path in sorted(root.iterdir()):
        st = path.lstat()
        if st.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            continue
        if stat.S_ISDIR(st.st_mode):
            yield from entries(path)
        else:
            yield path


def install_python(dest):
    """Copy the contest interpreter and its pinned numerical packages only."""
    src = Path(sys.base_prefix)
    if sys.prefix == sys.base_prefix:
        raise RuntimeError("Run with python-sports, not the system Python")
    for file in [*src.glob("*.dll"), src / "python.exe"]:
        shutil.copyfile(file, dest / file.name)
    ignore = shutil.ignore_patterns("__pycache__", "test", "tests", "idlelib", "tkinter",
                                   "ensurepip", "site-packages", "*.pyc")
    for name in ("DLLs", "Lib"):
        shutil.copytree(src / name, dest / name, ignore=ignore, copy_function=shutil.copyfile)
    target = dest / "Lib/site-packages"
    target.mkdir()
    site = Path(sys.prefix) / "Lib/site-packages"
    for name in ("numpy", "numpy.libs", "scipy", "scipy.libs", "mujoco", "glfw", "OpenGL",
                 "absl", "etils", "fsspec", "zipp", "typing_extensions.py"):
        if (site / name).is_file():
            shutil.copyfile(site / name, target / name)
        else:
            # numpy.testing imports numpy._core.tests._natype during normal SciPy imports.
            shutil.copytree(site / name, target / name, copy_function=shutil.copyfile,
                            ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    for meta in site.glob("*.dist-info"):
        shutil.copytree(meta, target / meta.name, copy_function=shutil.copyfile, ignore=ignore)
    return dest / "python.exe"


class Payload:
    def __init__(self, runtime, sid, sidstr, affinity, tmp):
        self.win, self.root = runtime.win, runtime.root
        self.sid, self.sidstr = sid, sidstr
        self.count, self.affinity = 0, affinity
        self.tmp = tmp
        self.win.br.acl(tmp, [(self.win.parent["user"], "FA"), (sidstr, "0x1301bf")], low=True)
        self.answer = self.win.Box.folder(self, "answer")
        self.sports, self.python = runtime.sports, runtime.python

    def environment(self):
        return dict(self.win.Box.environment(self),
                    NUMEXPR_NUM_THREADS="1", BLIS_NUM_THREADS="1", MPLBACKEND="Agg")

    def launch(self, output):
        return self.win.Sandboxed(
            self, [self.python, "-I", "-B", "-X", "utf8", "-u", self.sports / "sdk/_controller.py"],
            cwd=self.answer, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=output,
            creationflags=subprocess.CREATE_NO_WINDOW, bufsize=65536)


class MeetRuntime(ExitStack):
    """One private image per invocation, created only if an event needs to run."""
    def __init__(self, slots):
        super().__init__()
        self.slots = slots
        self.root = None

    def _stage(self):
        self.win = win = load_sandbox()
        folder = self.enter_context(TemporaryDirectory(prefix="sport-"))
        root = Path(folder).resolve()
        owner = (win.parent["user"], "FA")
        win.br.acl(root, [owner])
        # Restrict the two read-only trees to this invocation's fresh profiles.
        # Derive the SIDs up front, but create and destroy each profile separately.
        names = ["OneShot.Sports." + uuid4().hex for _ in range(self.slots)]
        self.profiles = {name: win.br.package_sid(name) for name in names}
        if len(set(self.profiles.values())) != self.slots:
            raise RuntimeError("AppContainer identities must be distinct")
        readers = [(sid, "0x1200a9") for sid in self.profiles.values()]
        self.sports = root / "sports"
        for directory in (root / "python", self.sports):
            directory.mkdir()
            win.br.acl(directory, [owner, *readers])
        self.python = install_python(root / "python")
        shutil.copytree(PUBLIC, self.sports, dirs_exist_ok=True, copy_function=shutil.copyfile,
                        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        self.root = root

    @contextmanager
    def container(self, answer, affinity):
        if self.root is None:
            self._stage()
        if not self.profiles:
            raise RuntimeError("No unused AppContainer identity")
        name, expected = self.profiles.popitem()
        with self.win.br.identity(name) as (sid, sidstr):
            if sidstr != expected:
                raise RuntimeError("Unexpected AppContainer identity")
            with TemporaryDirectory(prefix="tmp-", dir=self.root) as tmp:
                box = Payload(self, sid, sidstr, affinity, Path(tmp))
                try:
                    # Windows redirects TMP/TEMP below the supplied LOCALAPPDATA.
                    # Populate the redirected directory under this profile's low ACL.
                    (box.tmp / "Packages" / name.lower() / "AC" / "Temp").mkdir(parents=True)
                    # Preserve the public ../sports layout, with a fresh answer per event.
                    for path in entries(answer):
                        target = box.answer / path.relative_to(answer)
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(path, target)
                    yield box
                finally:
                    shutil.rmtree(box.answer)


def controller_factory(box):
    class RestrictedController(Controller):
        step_cpu_multiplier = GRADING_STEP_CPU_MULTIPLIER

        def _launch(self):
            from sdk._job import ControllerJob
            if self.answer != box.answer or box.count:
                raise RuntimeError("Unexpected controller directory or reused worker")
            self.job = ControllerJob(affinity=box.affinity)
            box.job = self.job.handle
            with self.log_path.open("wb") as output:
                self.proc = box.launch(output)
    return RestrictedController
