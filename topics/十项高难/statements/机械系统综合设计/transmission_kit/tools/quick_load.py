"""Run from an answer workspace with the supplied CAD Python."""
from pathlib import Path
import sys

if __name__ == "__main__":
    tools = Path(__file__).resolve().parent
    sys.path.insert(0, str(tools))
    from transmission.quick_load import main
    raise SystemExit(main(["--kit", str(tools.parent), *sys.argv[1:]]))
