"""Copy only library files to a local project. Never creates a schematic, PCB, layout or BOM."""
import argparse,sys,shutil
sys.dont_write_bytecode=True
from formal import *
def stackup_block(stack):
    """KiCad native setup > stackup, using the selected process dimensions."""
    n=stack['layers']
    result=['(stackup', '\t(layer "F.SilkS" (type "Top Silk Screen"))',
            '\t(layer "F.Paste" (type "Top Solder Paste"))',
            '\t(layer "F.Mask" (type "Top Solder Mask") (thickness 0))']
    for i in range(n):
        outer=i in (0,n-1)
        name='F.Cu' if i==0 else 'B.Cu' if i==n-1 else f'In{i}.Cu'
        copper=stack['outer_um' if outer else 'inner_um']/1000
        result.append(f'\t(layer "{name}" (type "copper") (thickness {copper:g}))')
        if i<n-1:
            mm=stack['dielectrics_mm'][i]
            kind='prepreg' if i%2==0 else 'core'
            result.append(f'\t(layer "dielectric {i+1}" (type "{kind}") (thickness {mm:g}) (material "FR4"))')
    result.extend(['\t(layer "B.Mask" (type "Bottom Solder Mask") (thickness 0))',
                   '\t(layer "B.Paste" (type "Bottom Solder Paste"))',
                   '\t(layer "B.SilkS" (type "Bottom Silk Screen"))',')'])
    return '\n'.join(result)

def prepare(root,all_parts=False):
    cat=Catalog()
    dest=root/'board'
    selected=set(cat.parts) if all_parts else {r['part_id'] for r in read_csv(root/'bom.csv')}
    for pid in sorted(selected):cat.part(pid)
    if not selected:raise Invalid('没有选中元件')
    src=BASE/'parts'
    files={dest/name:src/'symbols'/name for name in ('KJ.kicad_sym','power.kicad_sym','LICENSE-power.txt')}
    for key in sorted(selected):
        files[dest/'KJ.pretty'/(key+'.kicad_mod')]=src/'footprints/KJ.pretty'/(key+'.kicad_mod')
        files[dest/'KJ.3dshapes'/(key+'.step')]=src/'shapes'/(key+'.step')
    for kind,sub in [('fp','KJ.pretty'),('sym','KJ.kicad_sym')]:
        data='('+kind+'_lib_table\n  (version 7)\n  (lib (name "KJ")(type "KiCad")(uri "$'+'{KIPRJMOD}/'+sub+'")(options "")(descr "KJ"))\n)\n'
        if kind=='sym':
            data=data[:-2]+'  (lib (name "power")(type "KiCad")(uri "$'+'{KIPRJMOD}/power.kicad_sym")(options "")(descr "KiCad PWR_FLAG"))\n)\n'
        files[dest/(kind+'-lib-table')]=data.encode('utf-8')
    for target,source in files.items():
        if target.exists():
            content=target.read_bytes();required=source if isinstance(source,bytes) else source.read_bytes()
            if content!=required:
                if target.name in ('fp-lib-table','sym-lib-table') and b'"KJ"' in content:continue
                # Allow an existing official symbol file with the alternate pin-name display.
                if target.name=='KJ.kicad_sym':
                    import re
                    def normalized(data):
                        return re.sub(rb'\(pin_names\s*\(offset (?:0|0\.508|0\.762)\)(?:\s*\(hide yes\))?\s*\)', b'(pin_names)',data)
                    if normalized(content)==normalized(required):continue
                raise Invalid('已有内容不同，请先检查 '+str(target))
    for target,source in files.items():
        if target.exists():continue
        target.parent.mkdir(exist_ok=True,parents=True)
        if isinstance(source,bytes):target.write_bytes(source)
        else:shutil.copyfile(source,target)
    print(f'本地 KJ 库就绪，{len(selected)} 个封装及对应实体。')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--answer',type=Path,default=Path('answer'))
    p.add_argument('--all',action='store_true')
    p.add_argument('--stackup',help='输出指定工艺的 KiCad 原生叠层片段，不写入工程')
    args=p.parse_args()
    if args.stackup is not None:
        if args.all:p.error('--stackup 与 --all 分开使用')
        options=Catalog().stacks
        if args.stackup not in options:p.error('可用工艺 '+' '.join(options))
        print(stackup_block(options[args.stackup]))
        sys.exit(0)
    try:prepare(args.answer,args.all)
    except (Invalid,OSError,KeyError) as e:sys.exit(str(e))
