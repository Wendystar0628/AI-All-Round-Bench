"""Builds greenhouse_final.blend from greenhouse_whitebox.blend.

    blender --background greenhouse_whitebox.blend --python source/build.py -- [--out greenhouse_final.blend] [--cache DIR] [--nobake] [--skip fx,...]

Textures are synthesised with numpy on the first run (about three minutes) and cached; everything is packed into the .blend.
"""
import argparse
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from gh import core, textures, art, prep, world, materials, assign, lights, fx, look  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--out", default=os.path.join(ROOT, "greenhouse_final.blend"))
ap.add_argument("--cache", default=os.path.join(ROOT, "scratch", "cache", "tex"))
ap.add_argument("--nobake", action="store_true")
ap.add_argument("--skip", default="")
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
skip = set(a.skip.split(","))
T0 = time.time()


def step(name, fn, *args):
    t = time.time()
    r = fn(*args)
    print(f"[build] {name:<12} {time.time() - t:6.1f}s", flush=True)
    return r


step("textures", textures.ensure, a.cache)
step("labels", art.ensure, a.cache)
step("prep", prep.run, a.cache)
step("images", core.load_images, a.cache)
step("groups", core.build_groups)
step("world", world.build)
step("materials", assign.run)
if "fx" not in skip:
    step("fx", fx.build)
L, P = step("lights", lights.build)
step("look", look.build)
if not a.nobake:
    step("bake", lights.bake, P[0])
for im in list(bpy.data.images):
    if im.users == 0:
        bpy.data.images.remove(im)
bpy.context.scene.frame_set(1)
os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.out), compress=True, copy=False)
print(f"[build] saved {a.out}  {os.path.getsize(a.out) / 1e6:.0f} MB  total {time.time() - T0:.0f}s", flush=True)
