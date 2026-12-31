"""Child-side control ABI. The parent receives fixed-length numeric replies only."""
import importlib.util
import inspect
import json
import math
import os
from pathlib import Path
import random
import sys


def synchronous(value):
    if inspect.isawaitable(value) or inspect.isgenerator(value) or inspect.isasyncgen(value):
        if inspect.iscoroutine(value) or inspect.isgenerator(value):
            value.close()
        raise TypeError("reset and step must be synchronous, not generators or coroutines")
    return value


def run():
    stream = sys.stdin.buffer
    # Controller prints go into its log, not into the fixed-size response pipe.
    wire = os.fdopen(os.dup(sys.stdout.fileno()), "wb", buffering=0)
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    spec = json.loads(stream.readline())
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from sdk.actions import packet_for, action_arrays
    event = spec["course"].get("event", "obstacle")
    packet = packet_for(event)
    seed = 117
    random.seed(seed)
    import numpy as np
    np.random.seed(seed)
    # Distinguish an unavailable runtime from failure while loading the submission.
    wire.write(b"RD")
    sys.path.insert(0, str(Path.cwd()))
    module = importlib.util.spec_from_file_location("controller", Path.cwd() / "controller.py")
    controller = importlib.util.module_from_spec(module)
    sys.modules["controller"] = controller
    module.loader.exec_module(controller)
    if "torch" in sys.modules:
        torch = sys.modules["torch"]
        torch.set_num_threads(1)
        torch.manual_seed(seed)
    synchronous(controller.reset(event, spec["course"]))
    wire.write(b"OK")
    for payload in stream:
        action = synchronous(controller.step(json.loads(payload)))
        try:
            target, feedforward, *extra = action_arrays(action, event)
            reply = packet.pack(*target, *feedforward, *extra)
        except (TypeError, ValueError, OverflowError) as exc:
            print(exc, file=sys.stderr, flush=True)
            wire.write(packet.pack(*([math.nan] * (packet.size // 8))))
            return
        wire.write(reply)


if __name__ == "__main__":
    run()
