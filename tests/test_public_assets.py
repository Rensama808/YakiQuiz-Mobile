"""Small, offline failure cases. No native builds, private data or repository writes."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


TOOLS = Path(__file__).resolve().parents[1] / 'tools'
sys.path.insert(0, str(TOOLS))
import audit_questions as bank
import sync_assets as assets


class TempRepo(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.src = self.root / assets.SOURCE
        self.dst = self.root / assets.MIRROR

    def put(self, path, text='content'):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')


class MirrorTest(TempRepo):
    def setUp(self):
        super().setUp()
        for rel in ['index.html', 'css/page.css', 'js/atlas.js', 'data/nested/x.js',
                    'fonts/font.woff2', 'audio/kana/test.mp3']:
            self.put(self.src / rel)

    def run_sync(self, write=False):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            status = assets.sync(self.root, write)
        return status, out.getvalue()

    def test_drift_refresh_exclusions_and_no_deletion(self):
        for rel in ['atlas/library.js', 'tts/voice', 'audio/native/test.mp3',
                    'js/bridge.android.js', 'js/ios/bridge.js']:
            self.put(self.src / rel)
        self.put(self.dst / 'js/device.ios.js', 'local')
        self.put(self.dst / 'atlas/keep', 'local')
        self.assertEqual(self.run_sync()[0], 1)
        self.assertFalse((self.dst / 'index.html').exists())
        self.assertEqual(self.run_sync(True)[0], 0)
        self.assertEqual(self.run_sync()[0], 0)
        for path in ['js/atlas.js', 'data/nested/x.js', 'audio/kana/test.mp3']:
            self.assertEqual((self.dst / path).read_bytes(), b'content')
        for path in ['atlas/library.js', 'tts/voice', 'audio/native/test.mp3',
                     'js/bridge.android.js', 'js/ios/bridge.js']:
            self.assertFalse((self.dst / path).exists())
        self.assertEqual((self.dst / 'atlas/keep').read_bytes(), b'local')
        self.assertEqual((self.dst / 'js/device.ios.js').read_bytes(), b'local')
        self.put(self.dst / 'fonts/font.woff2', 'changed')  # same size; compare bytes
        self.put(self.dst / 'js/unknown.js')
        rc, log = self.run_sync(True)
        self.assertEqual(rc, 1)
        self.assertIn('IOS-ONLY (not removed) js/unknown.js', log)
        self.assertIn('CHANGED fonts/font.woff2', log)
        self.assertEqual((self.dst / 'fonts/font.woff2').read_bytes(), b'changed')
        self.assertTrue((self.dst / 'js/unknown.js').exists())
        (self.dst / 'js/unknown.js').unlink()
        self.assertEqual(self.run_sync(True)[0], 0)
        self.assertEqual((self.dst / 'fonts/font.woff2').read_bytes(), b'content')

    def test_missing_source_and_link_are_not_silent(self):
        (self.src / 'index.html').unlink()
        with self.assertRaisesRegex(ValueError, 'missing source'):
            self.run_sync(True)
        self.put(self.src / 'index.html')
        if sys.platform != 'win32':  # Windows developer mode is not required for these tests.
            self.dst.mkdir(parents=True)
            (self.dst / 'js').symlink_to(self.src / 'js', target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'not following link'):
                self.run_sync(True)


class AuditTest(TempRepo):
    def setUp(self):
        super().setUp()
        self.data = self.src / 'data'
        self.put(self.data / 'grammars.js', 'window.YQ_GRAMMARS=[{"i":"n5-g","l":"N5","p":"a","m":"b"}];')
        self.put(self.data / 'lessons.js', "window.YQ_LESSONS = [{i:'l01',lv:'N5',stage:1,quiz:"
                 "[{q:'why?',o:['a','b'],a:0,e:'ok'}]}];\n(function() {})();")
        unit_ids = ['l01'] + [f's0-{i:02}' for i in range(1, 9)]
        units, extras = [], {}
        for uid in unit_ids:
            rows = [[uid + str(j), 'why', 'a', 'b', 'c', 'explain'] for j in range(3)]
            units.append('unit(' + json.dumps([uid, 'a', 'b', 'c', 'd', 'e', *rows[:2]])[1:-1] + ');')
            extras[uid] = rows[-1]
        self.put(self.src / 'js/foundation_data.js', '\n'.join(units) + '\nvar alternate=' + json.dumps(extras) + ';')
        self.q = dict(i='n5-q', l='N5', t='choice', s='a?', p='pick', e='because',
                      st='original', sn='test', g='n5-g', a=[0], o=[['A'], ['B'], ['C'], ['D']])
        self.star = dict(self.q, i='n5-star', t='star', s='[_] [★] [_] [_]', a=[3], oa=[1, 3, 0, 2])
        self.order = dict(self.q, i='n5-order', t='order', s='order', a=[2, 0, 1, 3])

    def questions(self, *rows):
        self.put(self.data / 'questions.js', 'window.YQ_QUESTIONS=' + json.dumps(rows) + ';')

    def findings(self, *rows):
        self.questions(*rows)
        return {i['code'] for i in bank.audit(self.src)['issues']}

    def test_indices_metadata_and_duplicates(self):
        self.assertEqual(self.findings(self.q, self.star, self.order), set())
        self.assertIn('invalid-answer', self.findings(dict(self.q, a=[True])))
        self.assertIn('invalid-answer', self.findings(dict(self.q, a=[4])))
        self.assertIn('missing-answer', self.findings(dict(self.q, a=[])))
        self.assertIn('invalid-order', self.findings(dict(self.order, a=[0, 1, 1, 3])))
        self.assertIn('missing-star-order', self.findings(dict(self.star, oa=None)))
        self.assertIn('star-conflict', self.findings(dict(self.star, a=[0])))
        self.assertIn('invalid-star-order', self.findings(dict(self.star, oa=[0, 1, 2])))
        self.assertIn('invalid-star-slots', self.findings(dict(self.star, s='[★][★]')))
        self.assertEqual(self.findings(dict(self.star, s='（ ） [ ★ ] ___ ___')), set())
        self.assertIn('invalid-kind', self.findings(dict(self.q, t={})))
        self.assertIn('missing-stem', self.findings(dict(self.q, s='  ')))
        self.assertIn('invalid-options', self.findings(dict(self.q, o=None)))
        self.assertIn('missing-explanation', self.findings(dict(self.q, e='')))
        self.assertIn('invalid-level', self.findings(dict(self.q, l='N9')))
        self.assertIn('broken-grammar-link', self.findings(dict(self.q, g='absent')))
        self.assertIn('unlinked-jlpt', self.findings(dict(self.q, g=self.q['i'], st='jlpt')))
        self.assertIn('duplicate-question', self.findings(self.q, dict(self.q, i='n5-other', o=self.q['o'][::-1])))
        self.assertIn('duplicate-id', self.findings(self.q, self.q))
        self.assertEqual(self.findings(dict(self.q, o=[[' A '], ['Ａ'], ['']])), {'empty-option', 'duplicate-option'})
        with self.assertRaises(ValueError):
            bank.parse("[{q: doNotExecute()}]", True)
        with self.assertRaisesRegex(ValueError, 'duplicate object key'):
            bank.parse('{"a":1,"a":2}')

    def test_embedded_questions_and_baseline_gate(self):
        def cli(*args):
            return subprocess.run([sys.executable, '-B', str(TOOLS / 'audit_questions.py'), '--json', *args],
                                  cwd=self.root, capture_output=True, timeout=5)
        self.questions(dict(self.star, a=[0]))
        raw = cli()
        self.assertEqual(raw.returncode, 1, raw.stderr)
        item, = json.loads(raw.stdout)['issues']
        self.assertEqual(item['location'], 'data/questions.js[0]')
        self.put(self.root / 'known.json', json.dumps({'star-conflict:n5-star': item['fingerprint']}))
        args = ('--baseline', 'known.json')
        self.assertEqual(cli(*args).returncode, 0)
        self.questions(dict(self.star, a=[1]))
        self.assertEqual(cli(*args).returncode, 1, 'changed issue with same ID and count')
        self.questions(self.star)
        self.assertEqual(cli(*args).returncode, 1, 'retire fixed issues from the baseline')
        lesson = self.data / 'lessons.js'
        self.put(lesson, lesson.read_text(encoding='utf-8').replace('a:0', 'a:2'))
        self.assertIn('invalid-answer', self.findings(self.q))
        foundation = self.src / 'js/foundation_data.js'
        self.put(foundation, foundation.read_text(encoding='utf-8').replace('"s0-01":', '"orphan":'))
        self.assertIn('invalid-variant', self.findings(self.q))
        self.put(self.data / 'questions.js', 'window.YQ_QUESTIONS=[];')
        self.assertEqual(cli().returncode, 2)


if __name__ == '__main__':
    unittest.main()
