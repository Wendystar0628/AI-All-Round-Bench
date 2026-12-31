"""Paths and reproducible data I/O for the private workbench."""
from pathlib import Path
import os, sys, hashlib, json
os.environ.setdefault('OMP_NUM_THREADS','1')
os.environ['OPENBLAS_NUM_THREADS']='1'
MACHINE_NAME='八主轴全机械自动车床'
HERE=Path(__file__).resolve().parent
PUBLIC=HERE.parent/'paper'
VIEWER=PUBLIC/'viewer'
if str(VIEWER) not in sys.path: sys.path.insert(0,str(VIEWER))
STANDARD=HERE/'standard'
REPORTS=HERE/'validation'
def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))
def sha(path):
    with Path(path).open('rb') as stream: return hashlib.file_digest(stream,"sha256").hexdigest()
def put(path,txt):
    p=Path(path)
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(txt,encoding='utf-8',newline='\n')
def dump(path,data,small=False):
    put(path,json.dumps(data,ensure_ascii=False,allow_nan=False,indent=None if small else 2,separators=(',',':') if small else None)+'\n')
def rows(path,data):
    put(path,''.join(json.dumps(x,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n' for x in data))

def condition(path):
    # Only private trials have a physical charge and associated channel presets.
    return dict(path,channels=path['bars'])

def settings():
    cfg=read(STANDARD/'inputs.json')
    cfg['paths']=[condition(p) for p in cfg['paths']]
    return cfg

def route(name=None):
    from machine.motion import route as select
    return select(name,settings())

def reference():
    from machine.model import Model
    model=Model(STANDARD/'model.jsonl')
    model.work={}
    for row in read(STANDARD/'contacts.json'):
        k=row['id']
        if (row['type']!='work' or k in model.source or
            row['part'] not in model.parts or
            any(v not in model.parts for v in row.get('jaws',[])) or
            any(row[v] not in model.bodies for v in ('rotor','feed') if v in row)):
            raise ValueError('私有测点记录有误 '+k)
        model.work[k]=row
        model.source[k]=None
    manifest=read(STANDARD/'manifest.json')
    if (manifest['counts']['work']!=len(model.work) or
        {k:row['kind'] for k,row in model.work.items()}!=manifest['contacts'] or
        set(model.source)!=set(manifest['objects'])):
        raise ValueError('装配或工作面与私有清单不符')
    return model

def tree_sha(values):
    return hashlib.sha256(json.dumps(values,sort_keys=True).encode()).hexdigest()

def grading_manifest(version):
    folder=HERE/'release'
    current=folder/'grader.json'
    archived=folder/f'grader-v{version}.json'
    if current.exists() and archived.exists():
        raise ValueError('存在多份判卷清单，请使用同一发行包')
    return archived if archived.exists() else current

def verify_release(version):
    """Check both trees before accepting a file. The development copy has no seals."""
    folder=HERE/'release'
    paper=folder/'spatial-public.json'
    grader=grading_manifest(version)
    if not (paper.exists() or grader.exists() or (HERE/'platform/registration.json').exists()):
        return None
    public=read(paper)
    seal=read(grader)
    registration=read(HERE/'platform/registration.json')['task']
    if not (version==seal['scoring_version']==public['scoring_version']==registration['scoring_version']
            and seal['public']==public['tree_sha256']==tree_sha(public['sha256'])
            and registration['paper_version']=='spatial-'+seal['public'][:16]
            and tree_sha(seal['runtime_basis'])==seal['basis_sha256']):
        raise ValueError('公开卷、评分依据与登记信息不一致')
    for root,hashes in ((PUBLIC,public['sha256']),(HERE,seal['runtime_basis'])):
        for name,expected in hashes.items():
            file=root/name
            if not file.resolve().is_relative_to(root) or sha(file)!=expected:
                raise ValueError('发行文件不符 '+name)
    return seal
