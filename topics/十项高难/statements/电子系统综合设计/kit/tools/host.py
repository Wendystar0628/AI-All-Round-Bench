"""Offline launch. Only the public kit, the read-only input and the output are mounted."""
from pathlib import Path
import time,argparse,hashlib,json,os,subprocess,sys,tempfile,shutil
HERE=Path(__file__).resolve().parent
KIT=HERE.parent

def system():
    import fcntl
    r=json.loads((HERE/'runtime.json').read_bytes())
    digest=r['sha256']
    archive=Path(os.environ.get('KJ_TOOLS',r['path']))/(digest[:16]+'.tar.gz')
    home=Path('/var/tmp')/('kj1-%s-%s'%(os.getuid(),digest[:16]))
    home.mkdir(exist_ok=True,mode=0o700)

    if home.is_symlink() or home.stat().st_uid!=os.getuid() or (home.stat().st_mode & 0o022):raise OSError('runtime permissions')
    dest=home/'root'
    with (home/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if not dest.is_dir():
            with tempfile.TemporaryDirectory(dir=home) as tmp:
                local=Path(tmp)/'rt.tgz'
                shutil.copyfile(archive,local)
                with local.open('rb') as f:
                    if hashlib.file_digest(f,'sha256').hexdigest()!=digest:raise OSError('运行环境与发行版本不匹配')
                stage=Path(tmp)/'base'
                stage.mkdir()
                subprocess.run(['tar','--no-same-owner','-xzf',local,'-C',stage],check=True)
                stage.rename(dest)
    return dest

def translate(x):
    if os.name=='nt' and Path(x).is_absolute():
        p=Path(x)
        return '/mnt/'+p.drive[0].lower()+'/'+p.relative_to(p.anchor).as_posix()
    return x.replace('\\','/')

def enter(argv,judge=None,kit=KIT):
    if os.name=='nt':
        entry=(Path(judge)/'grade.py' if judge else HERE/'host.py')
        args=[translate(v) if i and argv[i-1] in ('--answer','--out') else v for i,v in enumerate(argv)]
        guard=['/usr/bin/timeout','-k','3s','1170s'] if judge else []
        return subprocess.call(['wsl.exe','--exec',*guard,'/usr/bin/python3','-I','-B',translate(str(entry)),*args],
                               timeout=1185 if judge else None)
    started=time.monotonic()
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['check','pack','simulate','cost','run'] if judge is None else ['grade'])
    p.add_argument('--answer',type=Path,default=Path('answer'))
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--case',default=None)
    p.add_argument('--self-test',action='store_true')
    p.add_argument('--check-only',action='store_true')
    p.add_argument('--preview',action='store_true')
    p.add_argument('--fine',action='store_true')
    p.add_argument('--fine-copper',action='store_true')
    p.add_argument('--fine-electrical',action='store_true')
    p.add_argument('--cmd')
    a=p.parse_args(argv)
    if a.preview and (a.action!='pack' or a.self_test or a.check_only):p.error('--preview 仅由 pack.py 单独使用')
    out=a.out.resolve()
    ans=a.answer.resolve()
    kit=Path(kit).resolve()
    if a.action!='run' and not a.self_test and not ans.is_dir():
        print('未找到作答目录',ans,file=sys.stderr);return 2
    if a.action=='run' and (not a.cmd or judge):p.error('run 需要 --cmd')
    for protected in [ans,kit]+([Path(judge).resolve()] if judge else []):
        if out.is_relative_to(protected) or protected.is_relative_to(out):p.error('输出路径应与输入分开')
    out.mkdir(exist_ok=True,parents=True)
    if judge:
        root=system()
    allowed=sorted(os.sched_getaffinity(0))
    # The judge owns its host for the duration of the measurement.
    # WSL exposes 14 sibling pairs on the reference host. Running a second
    # worker on the same core slows down the serial electrothermal chain.
    requested=list(range(0,28,2)) if judge else [0,2,4,6]
    cpus=requested if set(requested).issubset(allowed) else allowed[:len(requested)]
    os.sched_setaffinity(0,cpus)
    if not judge:
        # Include first-use extraction in the same four-CPU practice budget.
        root=system()
    # The WSL account needs no apt, sudo, network, or access to the grading environment.
    b=[root/'usr/bin/bwrap','--unshare-all','--hostname','localhost','--die-with-parent','--new-session','--cap-drop','ALL','--ro-bind',root,'/',
       '--dev','/dev','--proc','/proc','--tmpfs','/tmp','--ro-bind',kit,'/kit','--bind',out,'/output',
       '--clearenv']
    env=dict(HOME='/tmp',PATH='/usr/bin:/bin',PYTHONPATH='/opt/py:/kit/tools',LANG='C.UTF-8',TZ='UTC',
             KICAD_CONFIG_HOME='/tmp/kiconfig',KICAD_STOCK_DATA_HOME='/usr/share/kicad',MPLCONFIGDIR='/tmp/mpl',
             OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',PYTHONDONTWRITEBYTECODE='1',SPICE_SCRIPTS='/usr/share/kj',
             SPICE_EXEC_DIR='/usr/bin',SPICE_LIB_DIR='/usr/share/ngspice',PYTHONHASHSEED='0',
             FREEROUTING__USAGE_AND_DIAGNOSTIC_DATA__DISABLE_ANALYTICS='true',
             FREEROUTING__USER_DATA_PATH='/tmp/freerouting')
    # libngspice looks up the numerical user ID on startup. Keep this namespace
    # unprivileged and provide only the current, anonymous account in its passwd file.
    if os.getuid()!=0:
        identity=root.parent/'identity'
        identity.mkdir(mode=0o700,exist_ok=True)
        for file,content in (
            ('passwd',f'contest:x:{os.getuid()}:{os.getgid()}:contest:/tmp:/bin/bash\nnobody:x:65534:65534:Guest:/tmp:/bin/bash\n'),
            ('group',f'contest:x:{os.getgid()}:\nnogroup:x:65534:\n')):
            dst=identity/file
            if not dst.exists() or dst.read_text()!=content:
                with tempfile.NamedTemporaryFile(dir=identity,delete=False,mode='w') as temp:
                    temp.write(content)
                os.replace(temp.name,dst)
            b+=['--ro-bind',dst,'/etc/'+file]
    if judge:env['KJ_DEADLINE']=str(started+1130.)
    for k,v in env.items():b.extend(['--setenv',k,v])
    if ans.is_dir():b+=['--ro-bind',ans,'/submission']
    if judge:b+=['--ro-bind',Path(judge).resolve(),'/judge']
    if a.action=='run':
        b+=['--chdir','/output','--','/bin/bash','-ec',a.cmd]
    else:
        b+=['--chdir','/tmp','--','/usr/bin/python','-B','/judge/evaluate.py' if judge else '/kit/tools/engine.py',a.action]
        if a.case:b+=['--case',a.case]
        if a.self_test:b+=['--self-test']
        if a.fine:b+=['--fine']
        if a.fine_copper:b+=['--fine-copper']
        if a.fine_electrical:b+=['--fine-electrical']
        if a.preview:b+=['--preview']
    code=subprocess.call(b,stdin=subprocess.DEVNULL,timeout=max(1.,started+1160.-time.monotonic()) if judge else None)
    return code if code>=0 else 4

def main(argv,**kwargs):
    try:return enter(argv,**kwargs)
    except (OSError,subprocess.SubprocessError) as e:
        print('题包环境错误',e,file=sys.stderr);return 3

if __name__=='__main__':sys.exit(main(sys.argv[1:]))
