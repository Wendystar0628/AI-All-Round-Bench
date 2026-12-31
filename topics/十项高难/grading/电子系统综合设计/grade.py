"""Local program judge. Runs only with the publisher's kit and a read-only submission."""
from pathlib import Path
import sys
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
kit=here.parents[1]/'statements/电子系统综合设计/kit'
sys.path.insert(0,str(kit/'tools'))
from host import main
if __name__=='__main__':
    argv=sys.argv[1:]
    if not argv or argv[0]!='grade':argv=['grade',*argv]
    if sys.platform=='win32':
        from wsl_cores import judge_cores
        with judge_cores():
            code=main(argv,judge=here,kit=kit)
    else:
        code=main(argv,judge=here,kit=kit)
    sys.exit(code)
