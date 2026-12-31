"""Rebuild the OS-only launchers on Windows using MinGW."""
from pathlib import Path
import tempfile,subprocess,shutil,sys,os
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from common import HERE,VIEWER
def compile_all(private_only=False):
    with tempfile.TemporaryDirectory(prefix='lathe-bin-') as td:
        temp=Path(td)
        source=temp/'launch.cpp'
        shutil.copyfile(Path(__file__).with_name('player_launcher.cpp'),source)
        for flag,dest in [('SPATIAL_GRADER',[HERE/'judge.exe']),('VIEW_SUBMISSION',[HERE/'demo/open-answer.exe']),('PUBLIC_PLAYER',[VIEWER/'view.exe',VIEWER/'check.exe'])]:
            if private_only and flag=='PUBLIC_PLAYER':continue
            subprocess.run(['g++','-std=c++17','-static','-s','-O2','-municode','-D'+flag,'launch.cpp','-o','tool.exe'],cwd=td,check=True)
            for f in dest:
                f.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(temp/'tool.exe',f)
                print(f)
if __name__=='__main__':compile_all('--private-only' in sys.argv)
