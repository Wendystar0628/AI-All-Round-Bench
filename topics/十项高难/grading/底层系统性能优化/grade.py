"""独立入口。正式及独立实验共用冻结量尺。"""
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import judge

if __name__ == "__main__":
    try:
        sys.exit(judge.main(__file__))
    except Exception as exc:
        print(f"未通过核验或未出分，{type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(2)
