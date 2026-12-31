"""Build a self-contained local replay of one submitted assembly."""
import os,sys,argparse
from pathlib import Path
from machine.motion import settings
from machine.playback import export

def choose():
    if os.name!='nt':return None
    import ctypes as ct
    from ctypes import wintypes as w
    class OFN(ct.Structure):
        _fields_=[('lStructSize',w.DWORD),('hwndOwner',w.HWND),('hInstance',w.HINSTANCE),
            ('lpstrFilter',w.LPCWSTR),('lpstrCustomFilter',w.LPWSTR),('nMaxCustFilter',w.DWORD),('nFilterIndex',w.DWORD),
            ('lpstrFile',w.LPWSTR),('nMaxFile',w.DWORD),('lpstrFileTitle',w.LPWSTR),('nMaxFileTitle',w.DWORD),
            ('lpstrInitialDir',w.LPCWSTR),('lpstrTitle',w.LPCWSTR),('Flags',w.DWORD),('nFileOffset',w.WORD),
            ('nFileExtension',w.WORD),('lpstrDefExt',w.LPCWSTR),('lCustData',w.LPARAM),('lpfnHook',ct.c_void_p),
            ('lpTemplateName',w.LPCWSTR),('pvReserved',ct.c_void_p),('dwReserved',w.DWORD),('FlagsEx',w.DWORD)]
    file=ct.create_unicode_buffer(32768)
    dlg=OFN()
    dlg.lStructSize=ct.sizeof(OFN);dlg.lpstrTitle='选择答卷文件'
    dlg.lpstrFilter='声明模型 (*.jsonl)\0*.jsonl\0全部文件\0*.*\0\0'
    dlg.nFilterIndex=1;dlg.lpstrFile=ct.cast(file,w.LPWSTR);dlg.nMaxFile=len(file)
    dlg.Flags=0x1000|0x800|8|4|0x80000
    if ct.windll.comdlg32.GetOpenFileNameW(ct.byref(dlg)):return Path(file.value)
    return None

def main():
    parser=argparse.ArgumentParser(description='把一个三维声明模型编译成离线 HTML 回放。无参数时选择文件。')
    parser.add_argument('model',nargs='?',type=Path,help='答卷 model.jsonl')
    parser.add_argument('--html',type=Path,help='仅生成指定 HTML，不启动浏览器。省略时在当前目录生成 out/replay.html 并打开')
    parser.add_argument('--route',action='append',choices=[p['id'] for p in settings()['paths']],help='仅导出指定操作，可重复')
    parser.add_argument('--label',help='来源名称')
    args=parser.parse_args()
    src=args.model
    if src is None:
        if args.html:src=Path('answer/model.jsonl')
        else:src=choose()
        if not src:return 0
    try:
        dst=args.html or Path.cwd()/'out'/'replay.html'
        if src.is_dir():src=src/'model.jsonl'
        if not src.is_file():raise ValueError(f'找不到文件 {src}')
        pack=export(src,dst,args.route,args.label or '答卷 · '+src.parent.name+' / '+src.name)
        print(dst.resolve())
        print('实体',pack['n']['parts'],'活动副',pack['n']['movable'],'操作',len(pack['history']))
        if not args.html:
            if os.name=='nt':os.startfile(str(dst.resolve()))
            else:
                import webbrowser
                webbrowser.open(dst.resolve().as_uri())
        return 0
    except Exception as exc:
        print('无法生成回放',exc,file=sys.stderr)
        if os.name=='nt' and not args.html:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0,str(exc),'无法生成回放',0x10)
        return 2
if __name__=='__main__':sys.exit(main())
