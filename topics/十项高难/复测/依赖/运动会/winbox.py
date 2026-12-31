"""Run only the public worker payload under a private capability-free AppContainer."""
import ctypes as c
import importlib.util
from pathlib import Path
import subprocess
import os, sys, uuid, shutil, tempfile
from contextlib import contextmanager

BASE=Path(__file__).resolve().parent
PROJECT=next(p for p in BASE.parents if (p/"factory4/isolation/broker.py").is_file())
SPEC=importlib.util.spec_from_file_location("package_broker", PROJECT/"factory4/isolation/broker.py")
br=importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(br)
P,H,D,B,W,SZ=br.P,br.H,br.D,br.B,br.W,br.SZ
k,check=br.k,br.check
if sys.version_info[:2]!=(3,12) or c.windll.shell32.IsUserAnAdmin():
    raise SystemExit("Use the non-elevated Windows 3.12 worker")
parent=br.token_info(k("GetCurrentProcess",H)())
if parent["elevation"]:raise RuntimeError("elevated owner")
NO_WINDOW=0x08000000

class Sandboxed(subprocess.Popen):
    """Allow only the three explicitly inherited standard pipes and no capabilities."""
    def __init__(self,box,argv,**kw):
        self.box=box
        if not Path(argv[0]).is_absolute() or kw.get('shell'):raise ValueError(argv[0])
        self.argv=list(map(str,argv))
        for name in ('stdin','stdout','stderr'):
            if kw.get(name) is None:kw[name]=subprocess.DEVNULL
        kw['env']=box.environment()
        super().__init__(self.argv,**kw)

    def _execute_child(self, args, executable, preexec_fn, close_fds, pass_fds, cwd, env,
                       startupinfo, creationflags, shell, p2cread, p2cwrite, c2pread, c2pwrite,
                       errread, errwrite, *unused):
        si,proc=br.SI(),br.PI()
        attrs=None
        ok=False
        try:
            init=k("InitializeProcThreadAttributeList",B,P,D,D,P)
            size=SZ();init(None,2,0,c.byref(size))
            attrs=c.create_string_buffer(size.value)
            check(init(attrs,2,0,c.byref(size)),"attribute list")
            caps=br.Capabilities(self.box.sid,None,0,0)
            update=k("UpdateProcThreadAttribute",B,P,D,SZ,P,SZ,P,P)
            check(update(attrs,0,0x20009,c.byref(caps),c.sizeof(caps),None,None),"sandbox")
            handles=[int(x) for x in (p2cread,c2pwrite,errwrite)]
            if any(i<=0 for i in handles): raise ValueError("Missing standard handles")
            unique=list(dict.fromkeys(handles))
            arr=(H*len(unique))(*unique)
            check(update(attrs,0,0x20002,c.byref(arr),c.sizeof(arr),None,None),"standard handles")
            si.cb,si.attributes,si.flags=c.sizeof(si),c.addressof(attrs),0x101
            for key,val in zip(("in","out","err"),handles):setattr(si,key,val)
            cmd=c.create_unicode_buffer(subprocess.list2cmdline(self.argv))
            block=c.create_unicode_buffer("".join(f"{a}={env[a]}\0" for a in sorted(env,key=str.upper)))
            create=k("CreateProcessW",B,W,P,P,P,B,D,P,W,P,P)
            check(create(self.argv[0],cmd,None,None,True,0x08080404,block,str(cwd),c.byref(si),c.byref(proc)),"container launch")
            t=br.token_info(proc.process)
            if not t["appcontainer"] or t["package"]!=self.box.sidstr or t["capabilities"] or t["elevation"]:
                raise RuntimeError("Unconfined worker")
            check(k("AssignProcessToJobObject",B,H,H)(self.box.job,proc.process),"job assignment")
            check(k("ResumeThread",D,H)(proc.thread)!=0xffffffff,"resume")
            self._handle=subprocess.Handle(proc.process)
            self.pid,self._child_created=proc.pid,True
            self.box.count+=1
            ok=True
        finally:
            if proc.process and not ok:
                k("TerminateProcess",B,H,D)(proc.process,2)
                k("CloseHandle",B,H)(proc.process)
            if proc.thread:k("CloseHandle",B,H)(proc.thread)
            if attrs:k("DeleteProcThreadAttributeList",None,P)(attrs)
            self._close_pipe_fds(p2cread,p2cwrite,c2pread,c2pwrite,errread,errwrite)

class Box:
    def __init__(self,root,sid,sidstr):
        self.root,self.sid,self.sidstr=root,sid,sidstr
        self.count=0
        self.job=k("CreateJobObjectW",H,P,W)(None,None);check(self.job,"job")
        limits=c.create_string_buffer(144)
        D.from_buffer(limits,16).value=0x2000
        check(k("SetInformationJobObject",B,H,D,P,D)(self.job,9,limits,len(limits)),"job limit")
        self.tmp=self.folder("temp",True)
    def folder(self,name,writable=False):
        p=self.root/name;p.mkdir()
        br.acl(p,[(parent["user"],"FA"),(self.sidstr,"0x1301bf" if writable else "0x1200a9")],low=writable)
        return p
    def environment(self):
        d={name:os.environ[name] for name in ("SystemRoot","WINDIR","SystemDrive") if name in os.environ}
        d.update(TMP=str(self.tmp),TEMP=str(self.tmp),USERPROFILE=str(self.tmp),PATH=str(Path(os.environ["SystemRoot"])/'System32'),
                 OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MKL_NUM_THREADS='1')
        d.update(APPDATA=str(self.tmp),LOCALAPPDATA=str(self.tmp),HOME=str(self.tmp),TMPDIR=str(self.tmp))
        return d
    def install_python(self):
        src=Path(sys.executable).parent
        dst=self.folder("python")
        for f in [*src.glob('*.dll'),src/'python.exe']:shutil.copyfile(f,dst/f.name)
        shutil.copytree(src/'DLLs',dst/'DLLs',copy_function=shutil.copyfile)
        shutil.copytree(src/'Lib',dst/'Lib',ignore=shutil.ignore_patterns('site-packages','test','tests','idlelib','tkinter','ensurepip','__pycache__'),copy_function=shutil.copyfile)
        for mod in ('numpy','numpy.libs'):
            sp=Path('Lib/site-packages')/mod
            shutil.copytree(src/sp,dst/sp,ignore=shutil.ignore_patterns('tests','__pycache__'),copy_function=shutil.copyfile)
        return str(dst/'python.exe')
    def run(self,args,**opts):
        timeout=opts.pop('timeout',60)
        data=opts.pop('input',None)
        with Sandboxed(self,args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**opts) as proc:
            try:
                out,err=proc.communicate(data,timeout=timeout)
            except subprocess.TimeoutExpired:
                proc.kill();proc.communicate()
                raise
            return subprocess.CompletedProcess(args,proc.returncode,out,err)

@contextmanager
def box():
    with tempfile.TemporaryDirectory(prefix='swsecure-',dir=BASE) as tmp:
        root=Path(tmp).resolve()
        with br.identity("OneShot.SW."+uuid.uuid4().hex) as (sid,sidstr):
            b=Box(root,sid,sidstr)
            try:yield b
            finally:
                k("CloseHandle",B,H)(b.job)
                print("isolated processes",b.count,flush=True)

def python_test(b,python):
    probe="""import sys,numpy as np
print(np.arange(3).sum(),sys.stdin.readline().strip())
try:open(sys.argv[1],'rb')
except PermissionError:print('isolation ok')
else:raise RuntimeError('unguarded private file')
"""
    q=b.run([python,'-B','-I','-c',probe,str(BASE/'winbox.py')],cwd=b.tmp,input=b"probe\n")
    print("python",q.returncode,q.stdout,q.stderr[:420])
    assert q.returncode==0 and b'isolation ok' in q.stdout and b'3 probe' in q.stdout

def java_test(b):
    java=shutil.which('java')
    q=b.run([java,'-version'],cwd=b.tmp)
    print("java",q.returncode,q.stdout,q.stderr[:420])
    assert q.returncode==0 and b'17.' in q.stderr

if __name__=='__main__':
    with box() as b:
        java_test(b)
        python_test(b,b.install_python())


