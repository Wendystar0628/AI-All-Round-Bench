"""编译、沙箱和单局对战。只在 WSL Ubuntu 里运行，需要 root。"""
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
KIT = HERE.parents[2] / 'statements/算法对抗/racing'
BIN = HERE / 'bin'
CONFIG = json.loads((KIT / 'config.json').read_bytes())
LIMITS = CONFIG['limits']


def sandbox(args, out, files, *, match=False, **kwargs):
    cmd = ['bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--clearenv',
           '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'LANG', 'C.UTF-8',
           '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
           '--dir', '/work', '--chdir', '/work', '--bind', str(out), '/out']
    if match:  # launch 需要 chroot，把两份程序各关进自己的目录
        cmd += ['--uid', '0', '--gid', '0', '--cap-add', 'CAP_SYS_CHROOT']
    else:
        Path(out).chmod(0o777)
        cmd += ['--uid', '65534', '--gid', '65534', '--ro-bind', '/usr', '/usr',
                '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64']
    for name, path in files.items():
        cmd += ['--ro-bind', str(path), '/work/' + name]
    return subprocess.run([*cmd, '--', *args], check=True, **kwargs)


def compile_cpp(source, target, flags=(), **kwargs):
    """在沙箱里静态编译一份 C++ 源码。"""
    with TemporaryDirectory(prefix='racing-') as tmp:
        command = ['timeout', '-k', '2', str(LIMITS['compile_wall_sec']),
                   'prlimit', f"--cpu={LIMITS['compile_cpu_sec']}", '--as=2147483648',
                   'g++', *CONFIG['compile_flags'], *flags, 'player.cpp', '-lm', '-o', '/out/program']
        sandbox(command, tmp, {'player.cpp': source, 'racing.hpp': KIT / 'racing.hpp'}, **kwargs)
        shutil.copyfile(Path(tmp) / 'program', target)
        Path(target).chmod(0o755)


def play(folder, key, seed, first, second, player=None):
    """比一局，返回结果。选手名为 player 时按答卷预算计时，其余程序不限 CPU。已有结果直接沿用。"""
    done = folder / f'{key}.json'
    if done.is_file():
        return json.loads(done.read_bytes())
    files = {'arena': BIN / 'arena', 'launch': BIN / 'launch'}
    args = ['./arena', '--seed', str(seed), '--result', '/out/game.json', '--replay', '/out/game.txt']
    for option in ('first_wall_ms', 'step_wall_ms', 'mem_mb', 'stack_mb'):
        args += ['--' + option.replace('_', '-'), str(LIMITS[option])]
    args += ['--first-ms', str(LIMITS['first_cpu_ms']), '--step-ms', str(LIMITS['step_cpu_ms'])]
    for seat, name in enumerate((first, second)):
        files[f'seat{seat}/player'] = player if name == 'player' else BIN / name
        args += ['--bot', name, f'./launch /work/seat{seat}'] + ([] if name == 'player' else ['--untimed'])
    with TemporaryDirectory(prefix='racing-') as tmp:
        sandbox(args, tmp, files, match=True, timeout=900)
        shutil.copyfile(Path(tmp) / 'game.txt', folder / f'{key}.txt')
        part = folder / f'{key}.part'
        shutil.copyfile(Path(tmp) / 'game.json', part)
        part.replace(done)
    return json.loads(done.read_bytes())
