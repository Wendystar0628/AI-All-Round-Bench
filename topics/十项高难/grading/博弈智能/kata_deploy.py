"""Install the minimal offline practice bundle and seed its TensorRT timing cache."""

import ctypes
from pathlib import Path
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
SOURCE = (HERE.parents[3] / "orchestrator" / "tools" / "go" /
          "katago-v1.17.2-trt10.16.1-cuda13.2")
TARGET = Path(r"H:\AI_OneShot_Model\.oneshot\tools\go-practice")
# Import closure of katago.exe plus TensorRT's dynamically loaded RTX 4080 builder.
RUNTIME = (
    "katago.exe", "nvinfer_10.dll", "nvonnxparser_10.dll",
    "nvinfer_builder_resource_sm89_10.dll", "libprotobuf.dll", "z.dll", "zip.dll",
    "libssl-3-x64.dll", "libcrypto-3-x64.dll", "abseil_dll.dll", "msvcp140.dll",
    "vcruntime140.dll", "vcruntime140_1.dll", "bz2.dll",
)
MODELS = ("b10c384h6nbttflrs.bin.gz", "b18c384nbt-humanv0.bin.gz")


def deploy():
    if not ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x40):
        raise ctypes.WinError()
    (TARGET / "models").mkdir(parents=True, exist_ok=True)
    cache = TARGET / "KataGoData" / "trtcache"
    cache.mkdir(parents=True, exist_ok=True)
    for name in RUNTIME:
        shutil.copy2(SOURCE / name, TARGET / name)
    for name in MODELS:
        shutil.copy2(SOURCE / "models" / name, TARGET / "models" / name)
    shutil.copy2(HERE / "kata_human.cfg", TARGET / "practice.cfg")
    shutil.copy2(HERE / "kata_judge.cfg", TARGET / "judge.cfg")
    # Existing archive timing data for precisely the small network and batch size 32.
    # Human data is built by warmup on this machine and survives redeployment.
    for file in (SOURCE / "KataGoData" / "trtcache").glob("*tune-2ae571cad198_ex19x19_b32_fp16"):
        if not (cache / file.name).exists():
            shutil.copy2(file, cache / file.name)
    subprocess.run(["icacls", str(TARGET / "KataGoData"), "/grant:r",
                    r"AIAgent:(OI)(CI)(M)"], check=True,
                   creationflags=subprocess.IDLE_PRIORITY_CLASS)
    print(TARGET)


if __name__ == "__main__":
    deploy()
