"""Exercise assembly, independent build failures, and Pages redirects using temporary projects."""
from contextlib import ExitStack, redirect_stderr, redirect_stdout
from io import StringIO
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from website.tools import publish


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8')


def script_result(file, path):
    html = file.read_text(encoding='utf-8')
    script = re.search(r'<script>(.*?)</script>', html, re.S).group(1)
    # Run the exact inline script shipped to the browser, including its 404 loop guard.
    code = """
const [script, pathname] = process.argv.slice(1);
const result = {url: null, canonical: null};
const location = {pathname, search:'?w=3%2F2', hash:'#rubric', replace:url => result.url = url};
const document = {createElement:() => ({}), head:{append:el => result.canonical = el.href}};
eval(script);
console.log(JSON.stringify(result));
"""
    return json.loads(subprocess.check_output(['node', '-e', code, script, path], text=True))


class PublishTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.hub = self.root / 'hub'
        self.dist = self.root / 'dist'
        self.version = 1
        self.failed = set()
        self.missing_output = set()
        states = {'first': 'online', 'second': 'online', 'draft': 'draft', 'absent': 'none'}
        self.topics = {key: SimpleNamespace(id=key, website_status=state, content_dir=self.root / 'registry' / key)
                       for key, state in states.items()}
        self.projects = {k: self.root / k for k in states if states[k] != 'none'}
        for project in [self.hub, *self.projects.values()]:
            project.mkdir()
            write(project / 'package.json', '{}')
        self.declaration = {'title': '旧站', 'link_text': '前往新址',
                            'routes': ['en/models/sample/index.html', 'about/index.html', 'custom.html'],
                            'fallback': True}
        write(self.projects['first'] / 'publish/legacy-routes.json', json.dumps(self.declaration))

        def context(key):
            return SimpleNamespace(topic=self.topics[key], project=self.projects[key])

        def export(ctx, dest, formal):
            key = ctx.topic.id
            self.assertTrue(formal)
            self.assertEqual(ctx.topic.website_status, 'online')
            write(dest / 'content.json', json.dumps({'version': self.version}))
            return {'id': key, 'url': f'/{key}/', 'updated': self.version}

        def hub_data(directory, cards):
            write(directory / 'topics.json', json.dumps({'topics': cards}))

        plugin = SimpleNamespace(export=export, summary=lambda card, out: [f"[{card['id']}]"])
        api = SimpleNamespace(context=context, plugin=lambda ctx: plugin, write_hub=hub_data)
        stack.enter_context(patch.object(publish, 'topics', return_value=self.topics))
        stack.enter_context(patch.multiple(publish, CACHE=self.root / 'cache', HUB=self.hub, DIST=self.dist))
        stack.enter_context(patch.object(publish, 'exporter', return_value=api))
        stack.enter_context(patch.object(publish, 'run', side_effect=self.run_command))
        self.log = stack.enter_context(redirect_stdout(StringIO()))

    def run_command(self, cmd, cwd=None, env=None):
        self.assertEqual(cmd[1:], ['run', 'build'])
        self.assertFalse((cwd / 'dist').exists())
        source = Path(env['ONESHOT_SITE_DATA_DIR'])
        self.assertTrue(source.is_absolute())
        self.assertEqual(env['ONESHOT_SITE_BASE'], '/' if cwd == self.hub else f'/{cwd.name}/')
        dist = cwd / 'dist'
        shutil.copytree(source, dist / 'data')
        if cwd.name in self.failed:
            raise subprocess.CalledProcessError(2, cmd)
        write(dist / 'index.html', f'{cwd.name} {self.version}')
        if cwd.name in self.missing_output:
            return
        write(dist / 'en/index.html', f'{cwd.name} English {self.version}')
        if cwd != self.hub:
            write(dist / 'en/models/sample/index.html', 'topic model')
            write(dist / 'about/index.html', 'topic about')
            write(dist / 'custom.html', 'topic standalone route')
            write(dist / 'new/index.html', 'topic-only route')

    def cards(self):
        data = json.loads((self.dist / 'data/topics.json').read_text(encoding='utf-8'))
        return {c['id']: c['updated'] for c in data['topics']}

    def test_served_routes_canonical_and_404(self):
        lines = publish.build()
        self.assertTrue(any('[second]' in line for line in lines))
        self.assertIn('3 个旧网址跳转页', lines[-1])
        self.assertEqual((self.dist / 'index.html').read_text(), 'hub 1')
        self.assertEqual((self.dist / 'en/index.html').read_text(), 'hub English 1')
        self.assertEqual((self.dist / 'first/index.html').read_text(), 'first 1')
        self.assertEqual((self.dist / 'first/en/index.html').read_text(), 'first English 1')
        self.assertTrue((self.dist / '.nojekyll').is_file())
        domain = (self.dist / 'CNAME').read_text().strip()
        self.assertEqual(self.cards(), {'first': 1, 'second': 1})
        self.assertFalse((self.dist / 'draft').exists())
        self.assertFalse((self.projects['draft'] / 'dist').exists())
        for name, target in [('en/models/sample/index.html', '/first/en/models/sample/'),
                             ('custom.html', '/first/custom.html')]:
            page = self.dist / name
            self.assertIn(f'<link rel="canonical" href="https://{domain}{target}">', page.read_text(encoding='utf-8'))
            self.assertEqual(script_result(page, '/' + name)['url'], target + '?w=3%2F2#rubric')
        self.assertFalse((self.dist / 'new/index.html').exists())
        self.assertIn('<title>旧站</title>', (self.dist / 'about/index.html').read_text(encoding='utf-8'))
        missing = self.dist / '404.html'
        self.assertEqual(script_result(missing, '/retired/item'), {
            'url': '/first/retired/item?w=3%2F2#rubric', 'canonical': f'https://{domain}/first/retired/item'})
        self.assertEqual(script_result(missing, '/en/retired/item/'), {
            'url': '/first/en/retired/item/?w=3%2F2#rubric', 'canonical': f'https://{domain}/first/en/retired/item/'})
        for current in ('/', '/index.html', '/en', '/en/', '/en/index.html', '/first', '/first/retired/item', '/second/dead/'):
            self.assertIsNone(script_result(missing, current)['url'])

    def test_routes_never_shadow_mounts_existing_files_or_the_404_page(self):
        path = self.projects['first'] / 'publish/legacy-routes.json'
        for route in ('second/not-built.html', 'en/index.html', '404.html', 'custom.html', '../outside.html',
                      str(self.root / 'outside.html'), '..\\..\\outside.html'):
            with self.subTest(route=route):
                declaration = self.declaration | {'routes': self.declaration['routes'] + [route]}
                write(path, json.dumps(declaration))
                self.assertIn('3 个旧网址跳转页', publish.build()[-1])
                self.assertEqual((self.dist / 'en/index.html').read_text(), 'hub English 1')
                self.assertIn('页面未找到', (self.dist / '404.html').read_text(encoding='utf-8'))
                self.assertFalse((self.dist / 'second/not-built.html').exists())
                self.assertFalse((self.root / 'outside.html').exists())

    def test_first_declared_topic_claims_unknown_paths(self):
        write(self.projects['second'] / 'publish/legacy-routes.json', json.dumps(self.declaration))
        self.assertIn('3 个旧网址跳转页', publish.build()[-1])
        self.assertEqual(script_result(self.dist / '404.html', '/retired/item')['url'], '/first/retired/item?w=3%2F2#rubric')

    def test_one_topic_falls_back_including_its_hub_card(self):
        publish.build()
        self.version = 2
        self.failed.add('first')
        publish.build()
        self.assertEqual(self.cards(), {'first': 1, 'second': 2})
        self.assertEqual((self.dist / 'first/index.html').read_text(), 'first 1')
        self.assertEqual((self.dist / 'second/index.html').read_text(), 'second 2')
        self.assertEqual((self.dist / 'index.html').read_text(), 'hub 2')

    def test_confirm_cannot_publish_an_old_build_or_skip_the_requested_topic(self):
        service = publish.exporter()
        plugin = service.plugin(None)
        plugin.confirm = lambda ctx, model: None
        with patch.object(publish, 'deploy') as upload, patch.object(publish.sys.stdout, 'reconfigure', create=True):
            for cached in (False, True):
                if cached:
                    self.failed.clear()
                    publish.build()
                self.failed.add('first')
                with self.assertRaisesRegex(SystemExit, 'first'):
                    publish.main(['--confirm', 'first', 'Test/Sample'])
                upload.assert_not_called()
                if cached:
                    self.assertEqual(self.cards(), {'first': 1, 'second': 1})
                else:
                    self.assertFalse(self.dist.exists())

    def test_draft_and_unlisted_sites_never_change_confirmation(self):
        plugin = publish.exporter().plugin(None)
        with patch.object(plugin, 'confirm', create=True) as confirm, \
                patch.object(publish.sys.stdout, 'reconfigure', create=True), \
                patch.object(publish, 'deploy') as upload, redirect_stderr(StringIO()):
            for key in ('draft', 'absent'):
                with self.assertRaises(SystemExit):
                    publish.main(['--confirm', key, 'Test/Sample'])
            confirm.assert_not_called()
            upload.assert_not_called()

    def test_missing_deploy_cli_does_not_require_a_second_push(self):
        publish.build()
        cfg = {'branch': 'gh-pages', 'domain': 'example.test', 'pages_repo': 'Test/Pages', 'dcdn_profile': 'test'}
        for phase in ('wait_pages', 'refresh_dcdn'):
            with self.subTest(phase=phase), patch.object(publish, 'run') as command, \
                    patch.object(publish.subprocess, 'run', return_value=SimpleNamespace(stdout='fixture')), \
                    patch.object(publish, 'wait_pages', return_value=True), \
                    patch.object(publish, phase, side_effect=FileNotFoundError(phase)):
                publish.deploy(cfg)
                self.assertEqual(sum('push' in c.args[0] for c in command.call_args_list), 1)
                self.assertIn(phase, self.log.getvalue())

    def test_fallback_must_respect_changes_to_publication_scope(self):
        for path in (self.projects['first'] / 'publish/confirmed.json',
                     self.projects['first'] / 'publish/notice.json',
                     self.topics['first'].content_dir / '参测.json'):
            with self.subTest(path=path):
                self.failed.clear()
                publish.build()
                self.failed.add('first')
                write(path, '{"updated":true}')
                with self.assertRaisesRegex(SystemExit, 'first'):
                    publish.build()
                self.assertEqual(self.cards(), {'first': 1, 'second': 1})

    def test_preview_never_waits_on_remote_vote_service(self):
        plugin = publish.exporter().plugin(None)
        export = plugin.export

        def with_ballot(ctx, data, formal):
            write(data / 'votable.json', '{}')
            return export(ctx, data, formal)

        plugin.export = with_ballot
        write(publish.CACHE / 'topics/first/site/data/votes.json', '{"tasks":{}}')
        with patch.object(publish.sys.stdout, 'reconfigure', create=True), \
                patch.object(publish.urllib.request, 'urlopen') as request, patch.object(publish, 'deploy') as upload:
            publish.main(['--no-upload'])
            request.assert_not_called()
            upload.assert_not_called()
        self.assertTrue((self.dist / 'first/data/votes.json').is_file())
        self.assertFalse((self.dist / 'second/data/votes.json').exists())

    def test_first_failure_without_cache_cannot_publish_an_empty_site(self):
        self.failed.add('second')
        with self.assertRaisesRegex(SystemExit, 'second'):
            publish.build()
        self.assertFalse(self.dist.exists())
        publish.build(allow_partial=True)
        self.assertEqual(self.cards(), {'first': 1})
        self.topics['first'].website_status = 'draft'
        with self.assertRaises(SystemExit):
            publish.build(allow_partial=True)
        self.assertEqual(self.cards(), {'first': 1})

    def test_missing_cache_cannot_remove_a_previously_mounted_site(self):
        publish.build()
        (publish.CACHE / 'topics/first').rename(self.root / 'moved-cache')
        self.failed.add('first')
        with self.assertRaisesRegex(SystemExit, 'first'):
            publish.build()
        self.assertEqual(self.cards(), {'first': 1, 'second': 1})

    def test_failed_hub_build_keeps_previous_assembled_site(self):
        publish.build()
        self.version = 2
        self.missing_output.add('hub')
        with self.assertRaisesRegex(ValueError, 'index.html'):
            publish.build()
        self.assertEqual((self.hub / 'dist/index.html').read_text(), 'hub 1')
        self.assertEqual(self.cards(), {'first': 1, 'second': 1})

    def test_mid_assembly_withdrawal_keeps_the_previous_site(self):
        publish.build()
        self.version = 2
        assemble = publish.assemble
        def change_notice(*args, **kwargs):
            write(self.projects['first'] / 'publish/notice.json', '{"notice":"paused"}')
            return assemble(*args, **kwargs)
        with patch.object(publish, 'assemble', side_effect=change_notice), self.assertRaisesRegex(SystemExit, '公开范围'):
            publish.build()
        self.assertEqual((self.dist / 'index.html').read_text(), 'hub 1')
        self.assertEqual(self.cards(), {'first': 1, 'second': 1})


if __name__ == '__main__':
    unittest.main()
