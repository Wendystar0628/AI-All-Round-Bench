"""Build each online topic from its confirmed snapshot, assemble website/dist and publish it."""
import argparse
import hashlib
import html
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from datetime import datetime
from pathlib import Path

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parent
HUB = TOOLS.parent / 'hub'
DIST = TOOLS.parent / 'dist'
CACHE = TOOLS.parent / '.build-cache'
REPO = TOOLS.parent.parent
CONFIG = TOOLS / 'publish.json'
SITE_CONFIG = TOOLS / 'site.json'
sys.path.insert(0, str(REPO / 'orchestrator'))
sys.path.insert(0, str(TOOLS))

from topic import topics
import common
import layout


def config():
    return json.loads(CONFIG.read_text(encoding='utf-8'))


def held():
    """site.json "hold": true pauses every push (manual or automatic): publish only builds until the user lifts it."""
    try:
        return bool(json.loads(SITE_CONFIG.read_text(encoding='utf-8')).get('hold'))
    except FileNotFoundError:
        return False


def run(cmd, cwd=None, env=None):
    print('>', ' '.join(str(c) for c in cmd), flush=True)
    subprocess.run([str(c) for c in cmd], cwd=cwd, env=env, check=True)


def exporter():
    import export
    return export


def build_project(project, data, work, base):
    """Run the project's native build and require a freshly generated dist/index.html and dist/en/index.html."""
    if not (project / 'package.json').is_file():
        raise FileNotFoundError(f'没有找到网页项目 {project / "package.json"}')
    npm = shutil.which('npm') or 'npm'
    if not (project / 'node_modules').is_dir() and (project / 'package-lock.json').is_file():
        run([npm, 'ci'], cwd=project)
    dist = project / 'dist'
    previous = work / 'previous-project-dist'
    if dist.exists():
        dist.rename(previous)
    try:
        # ONESHOT_VOTES_API: origin of the audience ballot box (publish.json votes_api); sites without votes ignore it
        env = os.environ | {'ONESHOT_SITE_DATA_DIR': str(data.resolve()), 'ONESHOT_SITE_BASE': base,
                            'ONESHOT_VOTES_API': config().get('votes_api', '')}
        run([npm, 'run', 'build'], cwd=project, env=env)
        for entry in ('index.html', 'en/index.html'):
            if not (dist / entry).is_file():
                raise ValueError(f'构建没有产出 {dist / entry}')
    except BaseException:
        if dist.exists():
            dist.rename(work / 'failed-project-dist')
        if previous.exists():
            previous.rename(dist)
        raise
    return dist


def replace_tree(source, destination):
    """Install a fully staged directory on the same volume, restoring the prior tree on failure."""
    previous = destination.with_name(destination.name + '.previous')
    if previous.exists():
        if destination.exists():
            shutil.rmtree(previous)
        else:
            previous.rename(destination)
    if destination.exists():
        destination.rename(previous)
    try:
        source.rename(destination)
    except BaseException:
        if previous.exists():
            previous.rename(destination)
        raise
    if previous.exists():
        shutil.rmtree(previous)


def snapshot_votes(topic, data, *, fetch=True):
    """Topics that export votable.json get the ballot box's tally at publish time as data/votes.json (the
    fallback and archive in website/topics/aesthetics/docs/votes.md 9.3), from publish.json votes_api. An
    unreachable box never fails the publish: the last published snapshot is kept when there is one,
    otherwise the site ships without it."""
    if not (data / 'votable.json').is_file():
        return
    previous = CACHE / 'topics' / topic / 'site' / 'data' / 'votes.json'
    if not fetch:
        if previous.is_file():
            shutil.copy2(previous, data / 'votes.json')
        return
    url = f'{config().get("votes_api", "").rstrip("/")}/api/votes/v1/{topic}/tally'
    try:
        if not url.startswith('http'):
            raise ValueError('publish.json 没有 votes_api')
        request = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'octathlon-publish'})
        with urllib.request.urlopen(request, timeout=10) as response:
            tally = json.loads(response.read().decode('utf-8'))
        if not isinstance(tally, dict) or not isinstance(tally.get('tasks'), dict):
            raise ValueError('返回的不是计票')
    except Exception as exc:
        if previous.is_file():
            shutil.copy2(previous, data / 'votes.json')
        print(f'[{topic}] 票数接口取不到（{exc}），{"沿用上次发布的票数快照" if previous.is_file() else "这次不带票数快照"}', flush=True)
        return
    (data / 'votes.json').write_text(json.dumps(tally, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'[{topic}] 票数快照取自 {url}', flush=True)


def publication_scope(ctx):
    """Cache fallback must never restore a withdrawn result or bypass a notice."""
    publish = ctx.project / 'publish'
    files = (publish / 'confirmed.json', publish / 'notice.json', ctx.topic.content_dir / '参测.json')
    scope = [hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None for p in files]
    # A public id may disappear or change hands without editing 参测.json.
    # Adding a model to a different topic must not invalidate this site's cache.
    registered = layout.read_registry(files[2]) if files[2].is_file() else {}
    identities = layout.read_registry(layout.model_registry_file()) if registered else []
    pairs = sorted((row['key'], row['id']) for row in identities if row['key'] in registered)
    return scope + [hashlib.sha256(json.dumps(pairs).encode()).hexdigest()]


def build_topic(topic, work, *, fetch_votes=True):
    data = work / 'data'
    site = exporter()
    ctx = site.context(topic)
    scope = publication_scope(ctx)
    plugin = site.plugin(ctx)
    card = plugin.export(ctx, data, formal=True)
    snapshot_votes(topic, data, fetch=fetch_votes)
    dist = build_project(ctx.project, data, work, f'/{topic}/')
    artifact = work / 'artifact'
    shutil.copytree(dist, artifact / 'site')
    declaration = ctx.project / 'publish' / 'legacy-routes.json'
    metadata = {
        'card': card, 'summary': plugin.summary(card, data), 'scope': scope,
        'legacy': json.loads(declaration.read_text(encoding='utf-8')) if declaration.is_file() else None,
    }
    (artifact / 'result.json').write_text(json.dumps(metadata, ensure_ascii=False), encoding='utf-8')
    return artifact


def redirect_page(target, domain, title, link_text):
    canonical = html.escape(f'https://{domain}{target}', quote=True)
    link = html.escape(target, quote=True)
    return f'''<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>{html.escape(title)}</title>
<link rel="canonical" href="{canonical}">
<script>location.replace({json.dumps(target)} + location.search + location.hash);</script>
<a href="{link}">{html.escape(link_text)}</a>
</html>
'''


def not_found_page(legacy, mounts, domain):
    script = ''
    if legacy:
        script = f'''<script>
const path = location.pathname;
const mounts = {json.dumps(mounts)};
const hubHome = ['/', '/index.html', '/en', '/en/', '/en/index.html'].includes(path);
if (!hubHome && !mounts.some(base => path === base.slice(0, -1) || path.startsWith(base))) {{
  const target = {json.dumps(legacy.rstrip('/'))} + path;
  const canonical = document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = {json.dumps('https://' + domain)} + target;
  document.head.append(canonical);
  location.replace(target + location.search + location.hash);
}}
</script>'''
    return f'''<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>页面未找到</title>
{script}
<p>没有找到此页面。<a href="/">返回总站首页</a></p>
</html>
'''


def assemble(hub_dist, packages, out, domain):
    """Mount online projects and emit the old paths frozen in their declarations."""
    shutil.copytree(hub_dist, out)
    mounts = []
    for topic, source, declaration in packages:
        mount = out / topic
        if mount.exists():
            raise ValueError(f'专题路径与总站或其他专题冲突：/{topic}/')
        shutil.copytree(source, mount)
        mounts.append(f'/{topic}/')

    legacy = None
    count = 0
    for topic, source, declaration in packages:
        if declaration is None:
            continue
        base = f'/{topic}/'
        if declaration.get('fallback') and legacy is None:  # 404 兜底只给第一个声明的专题
            legacy = base
        for relative in declaration.get('routes', []):
            parts = relative.split('/')
            dest = out / relative
            # 跳转页只补空位：不盖站内已有的页面，也不写出整站目录
            if ('\\' in relative or ':' in relative or any(p in ('', '.', '..') for p in parts)
                    or dest.exists() or dest == out / '404.html'
                    or any(dest.is_relative_to(out / name) for name, _, _ in packages)
                    or any(parent.is_file() for parent in dest.parents if parent.is_relative_to(out))):
                print(f'[{topic}] 旧网址 /{relative} 与站内页面重名或不在整站目录内，不生成跳转页', flush=True)
                continue
            route = relative.removesuffix('index.html') if parts[-1] == 'index.html' else relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(redirect_page(base + route, domain, declaration.get('title', '页面已迁移'),
                                          declaration.get('link_text', '前往新地址')),
                            encoding='utf-8')
            count += 1
    (out / '404.html').write_text(not_found_page(legacy, mounts, domain), encoding='utf-8')
    (out / 'CNAME').write_text(domain + '\n', encoding='utf-8')
    (out / '.nojekyll').touch()
    return count


def build(*, confirmed_topic=None, fetch_votes=True, allow_partial=False):
    site = exporter()
    CACHE.mkdir(parents=True, exist_ok=True)
    cards, packages, lines, scopes = [], [], [], {}
    online = [topic.id for topic in topics().values() if topic.website_status == 'online']
    with common.staging_dir(CACHE, 'build-') as folder:
        work = Path(folder)
        for topic in online:
            topic_work = work / 'topics' / topic
            topic_work.mkdir(parents=True)
            cache = CACHE / 'topics' / topic
            cache.parent.mkdir(exist_ok=True)
            try:
                artifact = build_topic(topic, topic_work, fetch_votes=fetch_votes)
                replace_tree(artifact, cache)
            except (Exception, SystemExit) as exc:
                if topic == confirmed_topic:
                    raise SystemExit(f'[{topic}] 已记录确认，但本次构建失败，未推送。修复后重新发布：{exc}') from exc
                if not cache.exists() and cache.with_name(topic + '.previous').exists():
                    cache.with_name(topic + '.previous').rename(cache)
                if not cache.exists() and not (DIST / topic).is_dir():
                    if not allow_partial:
                        raise SystemExit(f'[{topic}] 上线专题构建失败且没有可用缓存，未推送：{exc}') from exc
                    lines.append(f'[{topic}] 本地预览缺少此专题，构建失败且没有成功缓存：{exc}')
                    continue
                if not all((cache / name).is_file() for name in ('result.json', 'site/index.html', 'site/en/index.html')):
                    raise SystemExit(f'[{topic}] 构建失败且缓存不完整，保留原整站成品：{exc}') from exc
                print(f'[{topic}] 构建失败，尝试使用上次成功的成品：{exc}', flush=True)
            saved = json.loads((cache / 'result.json').read_text(encoding='utf-8'))
            scopes[topic] = saved.get('scope')
            if scopes[topic] != publication_scope(site.context(topic)):
                raise SystemExit(f'[{topic}] 成品与当前确认快照、公示或参测登记不匹配，未推送。请重新构建。')
            cards.append(saved['card'])
            packages.append((topic, cache / 'site', saved['legacy']))
            lines.extend(saved['summary'])
        if online and not packages:
            raise SystemExit('所有上线专题均构建失败且没有缓存，保留原整站成品')
        hub_work = work / 'hub'
        hub_work.mkdir()
        hub_data = hub_work / 'data'
        site.write_hub(hub_data, cards)
        hub_dist = build_project(HUB, hub_data, hub_work, '/')
        count = assemble(hub_dist, packages, work / 'site', config()['domain'])
        for topic, expected in scopes.items():
            if publication_scope(site.context(topic)) != expected:
                raise SystemExit(f'[{topic}] 拼站期间公开范围已变化，保留原站点，请重新构建。')
        replace_tree(work / 'site', DIST)
        site.write_hub(HUB / 'data', cards)
    return lines + [f'整站已生成至 {DIST}，含 {count} 个旧网址跳转页。']


def wait_pages(cfg, sha, timeout=900):
    """Wait until GitHub Pages reports the pushed commit as built; False on timeout."""
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        r = subprocess.run(['gh', 'api', f'repos/{cfg["pages_repo"]}/pages/builds/latest'],
                           capture_output=True, text=True, encoding='utf-8', timeout=30)
        build = json.loads(r.stdout) if r.returncode == 0 else {}
        if build.get('commit') == sha:
            if build.get('status') == 'built':
                return True
            if build.get('status') == 'errored':
                raise RuntimeError(f'GitHub Pages 构建出错：{(build.get("error") or {}).get("message")}')
        time.sleep(10)
    return False


def refresh_dcdn(cfg, timeout=600):
    """Expire the whole site on Aliyun DCDN via the local aliyun CLI profile and wait for the task to finish."""
    aliyun = ['aliyun', 'dcdn', '--profile', cfg['dcdn_profile']]

    def call(*args):
        r = subprocess.run(aliyun + list(args), capture_output=True, text=True, encoding='utf-8', timeout=30)
        if r.returncode:
            raise RuntimeError((r.stderr or r.stdout).strip())
        return json.loads(r.stdout)

    task = call('RefreshDcdnObjectCaches', '--ObjectPath', f'https://{cfg["domain"]}/',
                '--ObjectType', 'Directory')['RefreshTaskId']
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        tasks = call('DescribeDcdnRefreshTasks', '--TaskId', task)['Tasks']['Task']
        status = {t['Status'] for t in tasks}
        if 'Failed' in status:
            raise RuntimeError(f'DCDN 刷新任务 {task} 失败')
        if tasks and status == {'Complete'}:
            return
        time.sleep(5)
    raise RuntimeError(f'DCDN 刷新任务 {task} 超时未完成')


def deploy(cfg):
    """Copy dist into a throwaway repo with CNAME and .nojekyll, force-push it as the Pages branch,
    wait for GitHub Pages to deploy that commit, then refresh the Aliyun DCDN cache in front of it."""
    remote = subprocess.run(['git', '-C', str(REPO), 'remote', 'get-url', 'origin'],
                            capture_output=True, text=True, check=True).stdout.strip()
    with common.staging_dir(CACHE, 'pages-') as tmp:
        out = tmp / 'site'
        shutil.copytree(DIST, out)
        git = ['git', '-C', str(out), '-c', 'core.autocrlf=false']
        run(git + ['init', '-q', '-b', cfg['branch']])
        run(git + ['add', '-A'])
        stamp = datetime.now().strftime('%Y-%m-%d %H:%M')
        run(git + ['-c', 'user.name=Wendystar', '-c', 'user.email=wendystar1145@gmail.com',
                   'commit', '-q', '-m', f'发布成绩网站 {stamp}'])
        run(git + ['push', '-q', '--force', remote, f'HEAD:{cfg["branch"]}'])
        sha = subprocess.run(git + ['rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    site = f'https://{cfg["domain"]}/'
    print(f'已推送到 {cfg["branch"]} 分支（{sha[:7]}），等 GitHub Pages 部署……', flush=True)
    manual = (f'aliyun dcdn RefreshDcdnObjectCaches --profile {cfg["dcdn_profile"]} '
              f'--ObjectPath {site} --ObjectType Directory')
    try:
        if not wait_pages(cfg, sha):
            print(f'GitHub Pages 15 分钟内没部署完，没刷新 DCDN；部署完后手动刷新：{manual}', flush=True)
            return
        print('GitHub Pages 已部署，刷新阿里云 DCDN……', flush=True)
        refresh_dcdn(cfg)
    except (RuntimeError, ValueError, KeyError, OSError, subprocess.TimeoutExpired) as e:
        print(f'代码已推送，部署检查或 DCDN 刷新未完成（{e}）。请核对 Pages 部署状态，部署完成后可手动刷新：{manual}', flush=True)
        return
    print(f'DCDN 已刷新，{site} 现在就是新版。', flush=True)


def main(argv=()):
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description='只发布已确认成绩；新成绩须用户明确确认')
    ap.add_argument('--no-upload', action='store_true')
    ap.add_argument('--confirm', nargs=2, metavar=('专题', '厂商/型号'))
    args = ap.parse_args(argv)
    CACHE.mkdir(parents=True, exist_ok=True)
    with common.singleton(CACHE / 'publish.lock', 600):
        if args.confirm:
            topic, model = args.confirm
            registry = topics()
            if topic not in registry:
                ap.error(f'没有登记这个专题：{topic}')
            if registry[topic].website_status != 'online':
                ap.error(f'专题 {topic} 未上线，无法确认发布')
            site = exporter()
            ctx = site.context(topic)
            site.plugin(ctx).confirm(ctx, model)
        print('\n'.join(build(confirmed_topic=args.confirm[0] if args.confirm else None,
                              fetch_votes=not args.no_upload, allow_partial=args.no_upload)), flush=True)
        if args.no_upload:
            print('按 --no-upload 仅构建已确认正式成绩，没有推送。', flush=True)
            return
        if held():
            print('site.json 的 hold 打开：推送暂停，只构建，没有推送。', flush=True)
            return
        deploy(config())


if __name__ == '__main__':
    main(sys.argv[1:])
