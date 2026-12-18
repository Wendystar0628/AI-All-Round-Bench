"""Topic isolation, public snapshots, local registrations and live refreshes."""
from contextlib import ExitStack, redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import export as site
import export_core as core


class UnlimitedPreview(unittest.TestCase):
    def test_local_partial_scores_do_not_receive_a_total_or_leak_to_public(self):
        ctx = site.context('decathlon', include_private=True, live=True)
        plugin = site.plugin(ctx)
        categories, _ = plugin.load_tasks(ctx)
        tasks = [t for c in categories for t in c['tasks']]
        sample = next(c for c in categories if len(c['tasks']) > 1)
        first = sample['tasks'][0]
        model = {'key': 'Example/Model', 'id': 'sample'}
        published = {'scores': {'sample': {'status': 'ranked', 'total': 40, 'kinds': {}, 'categories': {},
                                            'tasks': {t['key']: 40 for t in tasks}}}}
        with TemporaryDirectory() as tmp, patch.object(plugin, 'layout', SimpleNamespace(BENCH=Path(tmp))):
            root = Path(tmp) / 'orchestrator/if-line/decathlon/unlimited'
            core.write_json(root / 'registry.json', {'variants': {'Example/Model': {'batch': 999, 'local_preview': True}}})
            def build():
                return plugin.build_unlimited(ctx, [model], published, categories)
            def finish(t):
                core.write_json(root / 'runs/Example/Model' / t['_source'] / 'grading/state.json',
                                {'state': 'done', 'score': 0, 'ended': '2026-01-01'})
            self.assertEqual(build()['order'], [])
            finish(first)
            row = build()['scores']['sample']
            self.assertEqual((row['status'], row['done']), ('testing', 1))
            self.assertEqual(row['tasks'][first['key']], 0)
            self.assertIsNone(row['tasks'][sample['tasks'][1]['key']])
            self.assertIsNone(row['categories'][sample['key']])
            self.assertIsNone(row['total'])
            self.assertIsNone(row['gain']['total'])
            self.assertIsNone(row['rank'])
            self.assertIsNone(row['time'])
            for t in tasks:
                finish(t)
            (root / 'report.md').write_text('## Example/Model\n' + ''.join(
                f"| {t['_source']} | done | 30 | 10 | 40 |\n" for t in tasks), encoding='utf-8')
            row = build()['scores']['sample']
            self.assertEqual((row['status'], row['rank'], row['total']), ('ranked', 1, 0))
            self.assertEqual(row['time']['total'], 40 * len(tasks))
            public = core.Context(ctx.topic, ctx.project, False, False)
            self.assertEqual(plugin.build_unlimited(public, [model], published, categories)['order'], [])


class TopicExports(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        self.root = Path(stack.enter_context(TemporaryDirectory()))
        self.hub = self.root / 'hub'
        self.topics = {key: SimpleNamespace(id=key, name=key, name_en=key, website_status=status, coming_soon=None)
                       for key, status in [('first', 'online'), ('second', 'draft'), ('hidden', 'none')]}
        stack.enter_context(patch.multiple(site, HUB=self.hub, CACHE=self.root / 'cache',
                                           topics=lambda: self.topics, topic=self.topics.__getitem__))
        stack.enter_context(patch.object(site.layout, 'site_project', side_effect=lambda key: self.root / key))
        stack.enter_context(redirect_stdout(StringIO()))
        self.calls = []
        self.value = 40

        def export(ctx, out, formal):
            key = ctx.topic.id
            self.calls.append((key, ctx.include_private, ctx.live, formal))
            value = 20 if formal else self.value
            card = {'id': key, 'updated': '2026-01-02', 'stats': [{'value': value}]}
            core.write_json(out / 'fixture.json', card)
            return card

        stack.enter_context(patch.object(site, 'plugin', return_value=SimpleNamespace(export=export)))

    def index(self, name):
        return core.read_json(self.hub / name / 'topics.json')['topics']

    def test_refresh_preserves_other_cards_and_skips_no_site(self):
        site.refresh_previews()
        public = self.index('data')
        local = self.index('data-local')
        self.assertEqual([r['id'] for r in public], ['first'])
        self.assertEqual(public[0]['stats'][0]['value'], 20)
        self.assertEqual([r['id'] for r in local], ['first', 'second'])
        self.assertTrue((self.root / 'first/data-local/fixture.json').is_file())
        self.assertFalse((self.root / 'second/data').exists())
        self.assertFalse((self.root / 'hidden').exists())
        self.calls.clear()
        self.value = 72
        site.main(['--topic', 'first', '--live'])
        self.assertEqual(self.calls, [('first', False, True, False), ('first', True, True, False)])
        after = self.index('data-local')
        self.assertEqual(after[0]['stats'][0]['value'], 72)
        self.assertEqual(after[1], local[1])
        self.assertEqual(self.index('data'), public)
        self.calls.clear()
        site.main(['--topic', 'hidden'])
        self.assertEqual(self.calls, [])

    def test_coming_soon_topics_get_a_card_until_they_have_one(self):
        line = {'zh': '一句', 'en': 'One line'}
        self.topics['hidden'].coming_soon = self.topics['second'].coming_soon = line
        site.refresh_previews()
        soon = {'id': 'hidden', 'name': 'hidden', 'name_en': 'hidden', 'status': 'soon', 'about': line}
        self.assertEqual(self.index('data'), [self.index('data')[0], soon | {'id': 'second', 'name': 'second', 'name_en': 'second'}, soon])
        self.assertEqual([r['id'] for r in self.index('data-local')], ['first', 'second', 'hidden'])
        self.assertNotIn('status', self.index('data-local')[1])

    def test_partial_refresh_recomputes_announcements_when_other_topic_goes_online(self):
        self.topics['second'].coming_soon = {'zh': '旧预告', 'en': 'Old'}
        site.refresh_previews()
        self.topics['second'].website_status = 'online'
        self.topics['second'].coming_soon = {'zh': '新预告', 'en': 'New'}
        site.refresh_previews('first')
        self.assertEqual(self.index('data')[1]['about']['en'], 'New')
        site.refresh_previews('second')
        self.assertNotIn('status', self.index('data')[1])

    def test_formal_requires_an_online_topic_and_separate_out(self):
        out = self.root / 'formal'
        site.main(['--topic', 'first', '--formal', '--out', str(out)])
        self.assertEqual(self.calls, [('first', False, False, True)])
        self.assertTrue((out / 'fixture.json').is_file())
        for args in (['--out', str(out)], ['--formal'], ['--formal', '--out', str(out)],
                     ['--topic', 'second', '--formal', '--out', str(out)],
                     ['--topic', 'first', '--live', '--formal', '--out', str(out)],
                     ['--topic', 'first', '--formal', '--out', str(self.root / 'first/data/nested')]):
            with self.subTest(args=args), redirect_stderr(StringIO()), self.assertRaises(SystemExit):
                site.main(args)

    def test_registration_visibility_and_topic_fields(self):
        icon = self.root / 'mark/test.svg'
        icon.parent.mkdir()
        icon.touch()

        def identity(key, private=False):
            return SimpleNamespace(key='Test/' + key, id=key, name=key, short=key, aliases=[],
                                   vendor='Test', region='test', logo='test', private=private)

        def participant(key, audit=False):
            return SimpleNamespace(agent='agent-' + key, effort='medium', tested=None, audit=audit)

        identities = [identity('shared'), identity('held'), identity('local', private=True)]
        first = self.topics['first']
        first.participants = lambda include_private: ({
            'Test/shared': participant('first'), 'Test/held': participant('held', audit=True),
        } | ({'Test/local': participant('local')} if include_private else {}))
        second = self.topics['second']
        second.participants = lambda include_private: {'Test/shared': participant('second')}
        with patch.object(core.models, 'identities', side_effect=lambda include_private: identities if include_private else identities[:2]), \
                patch.object(core.layout, 'vendor_icons', return_value=self.root):
            public = core.registry(site.context('first'))
            audited = core.registry(site.context('first'), include_audited=True)
            local = core.registry(site.context('first', include_private=True), include_audited=True)
            other = core.registry(site.context('second', include_private=True))
        self.assertEqual([m['id'] for m in public], ['shared'])
        self.assertEqual([m['id'] for m in audited], ['shared', 'held'])
        self.assertEqual([m['id'] for m in local], ['shared', 'held', 'local'])
        self.assertEqual([(m['key'], m['agent']) for m in other], [('Test/shared', 'agent-second')])


class ArtworkExports(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.art = site._load_plugin('aesthetics', Path(__file__).resolve().parents[1] / 'topics/aesthetics')
        self.enterContext(redirect_stdout(StringIO()))

    def test_failed_launch_and_empty_workspace_do_not_revive_old_votes(self):
        art = self.art
        records = {'failed': {'closed': True, 'launch_failed': True}, 'running': {'closed': False},
                   'empty': {}, 'history': {}, 'submitted': {}}
        entries = [{'id': key, 'key': key} for key in records]
        ctx = SimpleNamespace(topic=SimpleNamespace(id='aesthetics', task=lambda name: SimpleNamespace(ref=str)))
        categories = [{'tasks': [{'key': 'game', '_name': '题名', 'download': True}]}]
        shot = {'images': [{'file': 'a', 'thumb': 'b', 'width': 1, 'height': 1, 'thumb_width': 1, 'thumb_height': 1}],
                'sources': {'a': [1, 1]}}
        for key in ('empty', 'submitted'):
            (self.root / key).mkdir()
        (self.root / 'empty-assets').mkdir()
        (self.root / 'history-assets').mkdir()
        (self.root / 'history-assets' / 'screen.jpg').write_bytes(b'fixture')
        with patch.object(art, 'session', side_effect=lambda ctx, model, name: records[model]), \
                patch.object(art.layout, 'assets_dir', side_effect=lambda topic, model, task: self.root / (model + '-assets')), \
                patch.object(art.layout, 'answer_dir', side_effect=lambda key: self.root / key), \
                patch.object(art.packaging, 'submitted', side_effect=lambda task, path: path.name == 'submitted'), \
                patch.object(art.shots, 'work', return_value=shot):
            works, _ = art.build_works(ctx, entries, categories, {}, set(), set())
        self.assertEqual(set(works['game']), {'history', 'submitted', 'running'})
        self.assertEqual(art.votable(works), {'game': ['history', 'submitted']})

    def test_only_current_packages_fitting_the_host_are_exported(self):
        packages = []
        for name, size in [('good', 3), ('truncated', 2), ('huge', 5)]:
            (self.root / name).write_bytes(b'0' * size)
            packages.append({'file': name, 'bytes': max(size, 3), 'model': name, 'task': 'fixture'})
        core.write_json(self.root / 'manifest.json', {'packages': packages})
        with patch.multiple(self.art.packaging, PACKAGES=self.root, MAX_BYTES=4):
            self.assertEqual(list(self.art.load_packages()), [('good', 'fixture')])


if __name__ == '__main__':
    unittest.main()
