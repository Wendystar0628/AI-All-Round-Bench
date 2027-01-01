"""十项审美网站的作品下载包：每个型号每道题一个包。

网页作品打成双击就能看的单个 html（脚本、样式、图片、字体全部内联，模块脚本先用 esbuild 打成一个包），
打好后在无头 Chrome 里和原作品逐帧比对；比对不过的退回压缩包，只收打开作品要用的文件并附打开说明，
同样逐帧比对。其他作品打成压缩包。
包里只放模型自己交的作品：题面、平台发的材料、作答过程文件和杂物都去掉。产物和 manifest.json 写到
website/.build-cache/aesthetics/packages/，来源没变就不重做。规则见 ../docs/downloads.md。

  python website/topics/aesthetics/tools/package.py [--model 厂商/型号] [--task 题key] [--force]
"""
from __future__ import annotations

import argparse
import io
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import zipfile
from collections import Counter
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
BENCH = HERE.parents[3]
sys.path.insert(0, str(BENCH / 'orchestrator'))

import common  # noqa: E402
import layout  # noqa: E402
import models  # noqa: E402
from topic import topic as registered_topic  # noqa: E402
from single_page import DOC_NAME, DOC_SUFFIX, fingerprint, pack, submitted, verify  # noqa: E402

TOPIC = 'aesthetics'
CACHE = BENCH / 'website' / '.build-cache' / TOPIC
PACKAGES = CACHE / 'packages'
WORK = CACHE / 'package-work'

NO_DOWNLOAD = {'clay-render', 'mv-design'}                   # 白模渲染和 MV设计不提供下载（MV 作答里有第三方的角色插画和歌曲）
MUST_SINGLE = {'creative-web'}                               # 创意网页设计必须是单个 html
DELIVERED = {'type-logo': ('logos/',)}                       # 题面规定的成品，展示页不一定全读到，压缩包照收
MAX_BYTES = 100 * 1024 * 1024                                # GitHub Pages 单个文件的上限
ZIP_TIME = (1980, 1, 1, 0, 0, 0)

NOTES = {
    'html': ('单个网页文件，下载后用 Chrome 打开即可观看。', 'A single HTML file: download it and open it in Chrome.'),
    'web-zip': ('压缩包：解压后按包里的打开说明，用本地网页服务器打开。',
                'ZIP archive: unzip it and open it through a local web server, as the included guide explains.'),
    'no-entry': ('压缩包：模型交出的全部文件。作品缺少入口页面，不能作为网页打开。',
                 'ZIP archive with everything the model handed in. The work has no entry page, so it cannot be opened as a web page.'),
    'zip': ('压缩包：作品的全部文件，PNG 等无损图转成 WebP。', "ZIP archive with all of the work's files; PNG and other lossless images are converted to WebP."),
}
GUIDE_NAME = '打开说明-How-to-open.txt'
GUIDE = """打开说明

这件作品要通过本地网页服务器打开，直接双击 index.html 可能会缺内容。
1. 解压后，在 index.html 所在的文件夹里打开终端（PowerShell 或命令提示符）。
2. 运行：python -m http.server 8000
   （装了 Node.js 的话，也可以运行 npx serve，再打开它显示的地址。）
3. 用 Chrome 打开 http://localhost:8000/

How to open

Serve this work from a local web server; double-clicking index.html may leave parts missing.
1. Unzip it and open a terminal in the folder that contains index.html.
2. Run: python -m http.server 8000
   (With Node.js installed you can run npx serve instead and open the address it prints.)
3. Open http://localhost:8000/ in Chrome.
"""
# ---------- 压缩包 ----------

LOSSLESS_IMAGES = {'.png', '.bmp', '.tif', '.tiff'}
VIDEO_SUFFIXES = {'.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v'}   # 视频不进包（不传到 GitHub）
TEXT_SUFFIXES = {'.html', '.htm', '.js', '.mjs', '.css', '.json', '.svg', '.md', '.txt', '.py', '.glsl', '.frag', '.vert'}
WEBP_QUALITY = 80


def to_webp(data):
    """无损图转 WebP（质量 80、中档压缩速度），有透明就保留；认不出的图返回 None。"""
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.load()
            keep_alpha = im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info
            im = im.convert('RGBA' if keep_alpha else 'RGB')
            buf = io.BytesIO()
            im.save(buf, 'WEBP', quality=WEBP_QUALITY, method=4)
            return buf.getvalue()
    except (OSError, ValueError, Image.DecompressionBombError):
        return None


def compress_images(members, web, keep=()):
    """包里的无损图（PNG、BMP、TIFF）换成 WebP；keep 里的图保留原格式。
    - 普通压缩包：每张图转了变小就换。
    - 网页作品的压缩包：代码或文本里按文件名写到的图，同名的一起换成 WebP，并把文本里的文件名一并改成 .webp，
      作品照样打开；文本里没写到名字的图（如交付的分层图）也转，变小了就换。运行时拼出原名去读的图，
      打开压缩包内容时会 404，由 web_zip() 放进 keep。"""
    texts = {arc for arc, _ in members if Path(arc).suffix.lower() in TEXT_SUFFIXES}
    images = [arc for arc, _ in members if Path(arc).suffix.lower() in LOSSLESS_IMAGES and arc not in keep]
    # 已有同名 WebP 或多个源图会落到同一个路径时保留原图，避免字典覆盖作品。
    targets = Counter(Path(arc).with_suffix('.webp').as_posix().casefold() for arc in images)
    existing = {arc.casefold() for arc, _ in members}
    conflicts = {arc for arc in images if (out := Path(arc).with_suffix('.webp').as_posix().casefold()) in existing
                 or targets[out] > 1}
    if web:   # 同名的图要么一起换、要么都不换，文本里的文件名才改得对
        held = {Path(arc).name for arc in conflicts.union(keep)}
        images = [arc for arc in images if Path(arc).name not in held]
    else:
        images = [arc for arc in images if arc not in conflicts]
    data = dict(members)
    if not web:
        for arc in images:
            webp = to_webp(data[arc])
            if webp and len(webp) < len(data[arc]):
                del data[arc]
                data[Path(arc).with_suffix('.webp').as_posix()] = webp
        return list(data.items())
    corpus = '\n'.join(data[a].decode('utf-8', 'ignore') for a in texts)
    groups = {}
    for arc in images:
        groups.setdefault(Path(arc).name, []).append(arc)
    for name, arcs in groups.items():
        if name not in corpus:
            continue
        converted = {arc: to_webp(data[arc]) for arc in arcs}
        if not all(converted.values()):
            continue
        new = Path(name).with_suffix('.webp').name
        pattern = re.compile(r'(?<![\w.\-])' + re.escape(name))
        for arc, webp in converted.items():
            del data[arc]
            data[Path(arc).with_suffix('.webp').as_posix()] = webp
        for arc in texts:
            raw = data[arc]
            try:
                s = raw.decode('utf-8')
            except UnicodeDecodeError:
                continue
            if name in s:
                data[arc] = pattern.sub(new, s).encode('utf-8')
    for arc in images:   # 文本里没写到名字的图（如交付的分层图）照普通压缩包处理
        if arc in data:
            webp = to_webp(data[arc])
            if webp and len(webp) < len(data[arc]):
                del data[arc]
                data[Path(arc).with_suffix('.webp').as_posix()] = webp
    return list(data.items())


def write_zip(target: Path, top: str, members):
    """内容相同就得到完全相同的文件：条目按路径排序，时间戳、权限和压缩级别固定。"""
    tmp = target.with_suffix('.zip.tmp')
    with zipfile.ZipFile(tmp, 'w') as z:
        for arc, data in sorted(members):
            info = zipfile.ZipInfo(f'{top}/{arc}', date_time=ZIP_TIME)
            info.create_system, info.external_attr = 3, 0o100644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data, compresslevel=9)
    os.replace(tmp, target)


# ---------- 网页作品的压缩包只收打开要用的文件 ----------

WEB_TEXT = {'.html', '.htm', '.js', '.mjs', '.cjs', '.css', '.json', '.svg', '.webmanifest'}
QUOTED = re.compile(r'''(['"`])([^'"`\r\n]{1,300}?)\1|url\(\s*([^'")\s]+)\s*\)''')


def referenced(files, read):
    """从 index.html 出发，顺着页面、脚本、样式里写到的路径找到的作品文件：引号里的整段路径、url(…)，
    以及 `logos/${id}/final.png` 这类拼接路径的固定前缀下的全部文件。"""
    present, found, queue = set(files), {'index.html'}, ['index.html']
    while queue:
        rel = queue.pop()
        if Path(rel).suffix.lower() not in WEB_TEXT:
            continue
        base = posixpath.dirname(rel)
        for m in QUOTED.finditer(read(rel)):
            ref = (m.group(2) or m.group(3) or '').split('#', 1)[0].split('?', 1)[0].strip()
            if not ref or re.match(r'[a-zA-Z][a-zA-Z0-9+.-]*:|//', ref):
                continue
            hits = set()
            for root in (base, ''):
                if '${' in ref:
                    prefix = ref.split('${', 1)[0]
                    joined = posixpath.join(root, prefix.lstrip('/'))
                    stem = posixpath.normpath(joined) + ('/' if joined.endswith('/') else '')
                    if '/' in stem.strip('/'):
                        hits |= {f for f in present if f.startswith(stem)}
                else:
                    hits.add(posixpath.normpath(posixpath.join(root, ref.lstrip('/'))))
            for hit in hits & present - found:
                found.add(hit)
                queue.append(hit)
    return found


def web_core(task, files, read, served):
    """打开作品要用的文件：页面写到的、原作品打开时实际请求过的、题面规定的成品，以及根部的 README、许可证和来源说明。"""
    docs = {f for f in files if '/' not in f and DOC_NAME.search(f) and Path(f).suffix.lower() in DOC_SUFFIX}
    delivered = {f for f in files if f.startswith(DELIVERED.get(task.category, ()))}
    return sorted(referenced(files, read) | (set(served) & set(files)) | docs | delivered)


def web_zip(answer, copy, work, task, files, served):
    """网页作品的压缩包：只收打开作品要用的文件，转好 WebP 后的包内容放进文件夹，经本地网页服务器打开，
    和原作品一样逐帧走完整段。缺的作品文件（404）补进来，按原名读却被转成 WebP 的图保留原格式，再走一遍，
    最多四轮；还要没有新增报错。画面不比，见 verify() 的 frames。"""
    keep = set(web_core(task, files, lambda rel: (copy / rel).read_text(encoding='utf-8', errors='ignore'), served))
    original = set()
    for _ in range(4):
        members = compress_images([(rel, (copy / rel).read_bytes()) for rel in sorted(keep)
                                   if Path(rel).suffix.lower() not in VIDEO_SUFFIXES], web=True, keep=original)
        folder = work / 'core'
        shutil.rmtree(folder, ignore_errors=True)
        for arc, data in members:
            (folder / arc).parent.mkdir(parents=True, exist_ok=True)
            (folder / arc).write_bytes(data)
        check = verify(answer, folder, work / 'verify-core', frames=False)
        missing = set(check.pop('missing'))
        check.pop('served')
        more, renamed = missing & set(files) - keep, missing & keep - original
        if not (more or renamed):
            break
        keep |= more
        original |= renamed
    shutil.rmtree(work / 'core', ignore_errors=True)
    if check['passed']:
        shutil.rmtree(work / 'verify-core', ignore_errors=True)
    return members, sorted(keep), check


# ---------- 每个包 ----------

def read_json(path: Path):
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else None


def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    os.replace(tmp, path)


def intact(state, stem):
    if not isinstance(state, dict) or state.get('file') not in (stem + '.html', stem + '.zip'):
        return False
    path = PACKAGES / state['file']
    return path.is_file() and state.get('bytes') == path.stat().st_size > 0


def package(ident, task, answer: Path, force):
    stem = f'{ident.id}_{task.key}'
    work = WORK / stem
    files = submitted(task, answer)
    if not files:   # 作答目录里只有平台发的东西：没交作品，不出包
        shutil.rmtree(work, ignore_errors=True)
        return None, False
    fp = fingerprint(answer, files)
    try:
        state = None if force else read_json(work / 'state.json')
    except ValueError:
        state = None
    if (intact(state, stem) and state.get('fingerprint') == fp
            and (state.get('core_check') or {}).get('passed', True)
            and (task.category not in MUST_SINGLE or state['kind'] == 'html')):
        return state, False
    # 重做失败时仍用旧状态配对旧包，避免之后局部刷新清单时漏掉它。
    for name in ('files', 'single'):
        if (work / name).exists():
            shutil.rmtree(work / name)
    copy = work / 'files'
    for rel in files:
        (copy / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(answer / rel, copy / rel)
    # 旧包留到新包做好再原子替换（main 最后删掉清单外的文件），重打期间导出照样拿得到旧包
    PACKAGES.mkdir(parents=True, exist_ok=True)
    check, core_check, served, packed = None, None, [], files
    if 'index.html' in files:
        stage = work / 'single'
        stage.mkdir(parents=True)
        candidate = stage / f'{stem}.html'
        try:
            check = pack(copy, answer, files, candidate, work / 'verify')
            served = check.pop('served')
            check.pop('missing')
        except (OSError, UnicodeDecodeError, RuntimeError, subprocess.SubprocessError, ValueError) as exc:
            check = {'passed': False, 'reasons': [f'打包或比对出错：{exc}']}
        if check['passed']:
            os.replace(candidate, PACKAGES / f'{stem}.html')
            shutil.rmtree(stage)
            shutil.rmtree(work / 'verify', ignore_errors=True)
    if check and check['passed']:
        kind, note, file = 'html', NOTES['html'], f'{stem}.html'
    else:
        members = None
        if check:   # 网页作品的压缩包：只收打开要用的文件；这样打不开时才退回整个作品目录
            core_members, core, core_check = web_zip(answer, copy, work, task, files, served)
            if core_check['passed']:
                members, packed = core_members, core
        if members is None:
            members = compress_images([(rel, (copy / rel).read_bytes()) for rel in packed
                                       if Path(rel).suffix.lower() not in VIDEO_SUFFIXES], web=check is not None)
        if check:
            members.append((GUIDE_NAME, GUIDE.encode('utf-8')))
        file = f'{stem}.zip'
        write_zip(PACKAGES / file, stem, members)
        kind = 'zip'
        note = NOTES['web-zip' if check else 'no-entry' if 'index.html' in task.deliverable else 'zip']
    shutil.rmtree(copy)
    state = {'fingerprint': fp, 'model': ident.key, 'task': task.key, 'file': file,
             'bytes': (PACKAGES / file).stat().st_size, 'kind': kind, 'note': {'zh': note[0], 'en': note[1]},
             'files': len(packed), 'check': check, 'core_check': core_check}
    write_json(work / 'state.json', state)
    return state, True


def main():
    ap = argparse.ArgumentParser(description='打十项审美网站的作品下载包，写 manifest.json。')
    ap.add_argument('--model', action='append', default=[], help='厂商/型号 或网址标识，可重复；不给就全做')
    ap.add_argument('--task', action='append', default=[], help='题 key 或题名，可重复；不给就全做')
    ap.add_argument('--force', action='store_true', help='来源没变也重做')
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')

    CACHE.mkdir(parents=True, exist_ok=True)
    try:
        with common.singleton(CACHE / 'package.lock', timeout_s=10):
            return build_packages(args)
    except TimeoutError as exc:
        raise SystemExit('下载包正在由另一进程生成，请等它结束后重试。') from exc


def build_packages(args):
    topic = registered_topic(TOPIC)
    identities = {m.key: m for m in models.identities(include_private=True)}
    people = [identities[key] for key in topic.participants(include_private=True)]
    tasks = [t for t in topic.tasks.values() if t.category not in NO_DOWNLOAD]
    for value in args.model:
        if not any(value in (m.key, m.id) for m in people):
            raise SystemExit(f'没有参测型号 {value}')
    for value in args.task:
        if not any(value in (t.key, t.name) for t in tasks):
            raise SystemExit(f'没有可下载的题 {value}')

    entries, problems = [], []
    manifest = PACKAGES / 'manifest.json'
    previous = {(e['model'], e['task']): e for e in (read_json(manifest) or {}).get('packages', [])}
    retired = set()
    for ident in people:
        for task in tasks:
            stem, answer = f'{ident.id}_{task.key}', layout.answer_dir(task.ref(ident.key))
            chosen = ((not args.model or any(v in (ident.key, ident.id) for v in args.model))
                      and (not args.task or any(v in (task.key, task.name) for v in args.task)))
            prior = previous.get((ident.key, task.key))
            if chosen and prior:
                retired.add(prior['file'])
            # 作答目录清理掉以后沿用上次的包（同作品图）；要撤下一个包，删掉 package-work/<包名> 再运行
            if chosen and answer.is_dir():
                state, built = package(ident, task, answer, args.force)
                if state is None:
                    print(f'跳过  {stem}：作答目录里没有模型交的文件', flush=True)
                    continue
                check = state['check']
                result = '—' if check is None else ('比对通过' if check['passed'] else '单页比对没过：' + '；'.join(check['reasons']))
                core = state.get('core_check')
                if core is not None:
                    result += '；压缩包' + ('只收打开要用的文件，比对通过' if core['passed']
                                          else '只收打开要用的文件时比对没过，退回整个作品目录：' + '；'.join(core['reasons']))
                print(f'{"重做" if built else "沿用"}  {state["file"]:<48} {state["bytes"] / 1048576:7.2f} MB  {result}', flush=True)
            else:
                state = read_json(WORK / stem / 'state.json')
                if not state and not chosen:
                    state = prior
                if not state:
                    continue
                if not intact(state, stem):
                    problems.append(f'{stem}：包缺失或大小不符，未列入清单')
                    continue
            if not (state.get('core_check') or {}).get('passed', True):
                problems.append(f'{state["file"]}：只收打开要用的文件时比对没过，包里是整个作品目录')
            if task.category in MUST_SINGLE and state['kind'] != 'html':
                problems.append(f'{state["file"]}：创意网页设计必须是单个 html，比对没过，先用了压缩包')
            if state['bytes'] > MAX_BYTES:
                problems.append(f'{state["file"]}：超过 100 MB，GitHub Pages 放不下')
            entries.append({k: state[k] for k in ('model', 'task', 'file', 'bytes', 'kind', 'note')})

    PACKAGES.mkdir(parents=True, exist_ok=True)
    write_json(manifest, {'packages': entries})
    # 只回收上次清单中已被替换或撤下的包，其他文件及工作目录不由本次刷新处理。
    for name in retired - {e['file'] for e in entries}:
        if re.fullmatch(r'[a-zA-Z0-9_-]+\.(?:html|zip)', name):
            (PACKAGES / name).unlink(missing_ok=True)
    print(f'{len(entries)} 个包，清单 {PACKAGES / "manifest.json"}')
    for line in problems:
        print('要处理：' + line)
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
