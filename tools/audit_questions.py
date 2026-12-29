"""Audit the public YakiQuiz question bank and embedded exercises without running JS."""
import argparse
import ast
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata


ASSETS = Path('android/app/assets')
LEVELS = ('S0', 'N5', 'N4', 'N3', 'N2', 'N1')
LEVEL_ID = re.compile(r'^(?:jpnotes-|real-)?(n[1-5])(?:-|$)', re.I)
# Keep aligned with quiz.js STAR_TOKEN. The marker is a position, not an option index.
STAR_SLOTS = re.compile(r'\[\s*★\s*\]|★|\[\s*[_＿]+\s*\]|[_＿]{2,}|（\s*）|\(\s*\)')
# The lesson and foundation literals use single quotes and bare object keys.
# Convert only literal tokens. Calls, expressions and unsupported syntax fail closed.
TOKEN = re.compile(r'''("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([a-zA-Z_$][\w$]*)(?=\s*:)''')


def unique_object(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError(f'duplicate object key {key!r}')
        out[key] = value
    return out


def parse(text, js_literal=False):
    def token(match):
        quoted, bare = match.groups()
        return json.dumps(bare if bare else ast.literal_eval(quoted))

    def invalid(value):
        raise ValueError(f'non-JSON constant {value}')

    if js_literal:
        text = TOKEN.sub(token, text)
    return json.loads(text, object_pairs_hook=unique_object, parse_constant=invalid)


def load_array(root, name):
    path = root / 'data' / (name + '.js')
    text = path.read_text(encoding='utf-8-sig')
    # lessons.js also contains a legacy rendering adapter after the data assignment.
    pattern = rf'^window\.YQ_{name.upper()}\s*=\s*(\[.*?\])\s*;'
    if name != 'lessons':
        pattern += r'\s*\Z'
    match = re.search(pattern, text, re.M | re.S)
    if not match:
        raise ValueError(f'{path}: expected a static array assignment')
    try:
        rows = parse(match[1], name == 'lessons')
    except (SyntaxError, ValueError) as exc:
        raise ValueError(f'{path}: {exc}') from exc
    if not isinstance(rows, list) or not rows:
        raise ValueError(f'{path}: empty or invalid bank')
    return rows


def load_foundation(root):
    path = root / 'js/foundation_data.js'
    text = path.read_text(encoding='utf-8-sig')
    units = re.findall(r'^\s*unit\((.*?)\);\s*$', text, re.M | re.S)
    alternate = re.search(r'^\s*var alternate\s*=\s*(\{.*?\});', text, re.M | re.S)
    if not units or len(units) != len(re.findall(r'^\s*unit\s*\(', text, re.M)) or not alternate:
        raise ValueError(f'{path}: expected static unit calls and alternate map')
    try:
        return [parse('[' + args + ']', True) for args in units], parse(alternate[1], True)
    except (ValueError, SyntaxError) as exc:
        raise ValueError(f'{path}: {exc}') from exc


def clean(value):
    if not isinstance(value, str):
        return ''
    return ''.join(unicodedata.normalize('NFKC', value).split())


def index(value, size):
    return type(value) is int and 0 <= value < size  # bool is not an index


def permutation(values, size):
    return (isinstance(values, list) and len(values) == size and
            all(index(v, size) for v in values) and len(set(values)) == size)


def audit(root):
    grammars = load_array(root, 'grammars')
    questions = load_array(root, 'questions')
    lessons = load_array(root, 'lessons')
    units, alternate = load_foundation(root)
    issues, seen, by_id, linked = [], {}, {}, set()
    counts = Counter(grammars=len(grammars), questions=len(questions), lessons=len(lessons))

    def check(row, where, uid):
        def report(code, detail, review=False):
            issues.append(dict(code=code, severity='review' if review else 'error',
                               location=where, id=uid, detail=detail,
                               fingerprint=fingerprint([uid, code, detail, review, row])))
        return report

    def identify(row, where, ids, allowed, level_key='l'):
        uid = row.get('i') if isinstance(row, dict) else None
        uid = uid if clean(uid) else ''
        report = check(row, where, uid)
        if not uid:
            report('missing-id', 'i')
        elif uid in ids:
            report('duplicate-id', f'first: {ids[uid]}')
        else:
            ids[uid] = where
        level = row.get(level_key) if isinstance(row, dict) else None
        if level not in allowed:
            report('invalid-level', repr(level))
        elif (match := LEVEL_ID.match(uid)) and match[1].upper() != level:
            report('id-level', f'{match[1].upper()} vs {level}', True)
        return uid, level, report

    def exercise(report, uid, kind, stem, prompt, options, answer, explanation, order=None, lesson=False):
        if not clean(stem):
            report('missing-stem', 's/q')
        if not clean(explanation):
            report('missing-explanation', 'e')
        if not isinstance(options, list) or len(options) < 2:
            report('invalid-options', 'expected two or more options')
            options = []
        texts = []
        for pos, option in enumerate(options):
            text = clean(option[0] if isinstance(option, list) and option and not lesson else option)
            if not text:
                report('empty-option', f'o[{pos}]')
            elif text in texts:
                report('duplicate-option', f'o[{texts.index(text)}] and o[{pos}]')
            texts.append(text)
        if clean(stem) and texts and all(texts):
            key = (kind, clean(stem), clean(prompt), tuple(sorted(texts)))
            if key in seen:
                report('duplicate-question', f'also {seen[key]}', True)
            else:
                seen[key] = uid
        size = len(options)
        if answer is None or answer == []:
            report('missing-answer', 'a')
        elif kind == 'order':
            if not permutation(answer, size):
                report('invalid-order', f'a={answer!r} must permute 0..{size - 1}')
        else:
            answers = answer if isinstance(answer, list) and not lesson else [answer]
            if (not all(index(v, size) for v in answers) or len(set(answers)) != len(answers)
                    or (kind == 'star' and len(answers) != 1)):
                report('invalid-answer', f'a={answer!r}, options={size}')
        # quiz.js skips star items without oa and grades full order against oa,
        # not a; compare the slot denoted by the star with the single-answer metadata.
        if kind == 'star':
            tokens = STAR_SLOTS.findall(stem if isinstance(stem, str) else '')
            slots = ['★' if '★' in token else '_' for token in tokens]
            if size != 4 or len(slots) != 4 or slots.count('★') != 1:
                report('invalid-star-slots', 'need four tiles, three [_] and one [★]')
            if order is None:
                report('missing-star-order', 'oa: full order unavailable')
            elif not permutation(order, 4):
                report('invalid-star-order', f'oa={order!r} must permute 0..3')
            elif len(slots) == 4 and slots.count('★') == 1 and answer not in (None, []):
                pos = slots.index('★')
                if answer not in (order[pos], [order[pos]]):
                    report('star-conflict', f'a={answer!r} vs oa[{pos}]={order[pos]}')

    ids = {}
    for n, g in enumerate(grammars):
        uid, level, report = identify(g, f'data/grammars.js[{n}]', ids, LEVELS[1:])
        if uid:
            by_id[uid] = level
        if not isinstance(g, dict) or not all(clean(g.get(k)) for k in ('p', 'm')):
            report('incomplete-grammar', 'p/m')

    ids = {}
    for n, q in enumerate(questions):
        uid, level, report = identify(q, f'data/questions.js[{n}]', ids, LEVELS[1:])
        if not isinstance(q, dict):
            continue
        kind, gid = q.get('t'), q.get('g')
        if kind not in ('choice', 'order', 'star'):
            report('invalid-kind', repr(kind))
            kind = 'invalid'
        # data.js supports level-based practice without a dictionary hit. A real-exam
        # self-reference is a mapping gap, not evidence of an incorrect answer.
        if not clean(gid) or gid not in by_id:
            if uid and gid == uid and q.get('st') == 'jlpt':
                report('unlinked-jlpt', 'self reference; no grammar entry', True)
            else:
                report('broken-grammar-link', f'g={gid!r}')
        else:
            linked.add(gid)
            if level != by_id[gid]:
                report('grammar-level', f'{level} vs {gid} ({by_id[gid]})', True)
        for key in ('p', 'st', 'sn'):
            if not clean(q.get(key)):
                report('missing-field', key)
        opts = q.get('o')
        if isinstance(opts, list):
            harder = []
            for pos, opt in enumerate(opts):
                if isinstance(opt, list) and len(opt) > 3:
                    if opt[3] not in LEVELS[1:]:
                        report('invalid-option-level', f'o[{pos}][3]={opt[3]!r}')
                    elif level in LEVELS and LEVELS.index(opt[3]) > LEVELS.index(level):
                        harder.append(pos)
            if harder:
                report('option-above-level', f'{level}: indices {harder}', True)
        exercise(report, uid, kind, q.get('s'), q.get('p'), opts, q.get('a'), q.get('e'), q.get('oa'))

    ids, expected = {}, {f's0-{i:02}' for i in range(1, 9)}
    for n, lesson in enumerate(lessons):
        loc = f'data/lessons.js[{n}]'
        uid, level, report = identify(lesson, loc, ids, LEVELS, 'lv')
        if not isinstance(lesson, dict):
            continue
        if level == 'N5' and uid:
            expected.add(uid)
        if level in LEVELS and (type(lesson.get('stage')) is not int or lesson['stage'] != LEVELS.index(level)):
            report('lesson-stage', f'{level} vs {lesson.get("stage")!r}')
        rows = lesson.get('quiz')
        if not isinstance(rows, list) or not rows:
            report('missing-quiz', 'quiz')
            continue
        for j, q in enumerate(rows):
            counts['lessonQuestions'] += 1
            ref = f'{uid}/quiz/{j}'
            notify = check(q, f'{loc}.quiz[{j}]', ref)
            if not isinstance(q, dict):
                notify('invalid-quiz', 'expected object')
                continue
            exercise(notify, ref, 'choice', q.get('q'), '', q.get('o'), q.get('a'), q.get('e'), lesson=True)

    registered = set()
    for n, unit in enumerate(units):
        loc = f'js/foundation_data.js:unit[{n}]'
        uid = unit[0] if unit and clean(unit[0]) else ''
        report = check(unit, loc, uid)
        if uid not in expected or uid in registered:
            report('invalid-unit-link', 'expected a unique S0 row or N5 lesson')
        registered.add(uid)
        if len(unit) != 8 or not all(clean(v) for v in unit[:6]):
            report('invalid-unit', 'expected six labels and two questions')
        for j, row in enumerate([*unit[6:], alternate.get(uid)]):
            counts['foundationQuestions'] += 1
            ref = f'{uid}/variant/{j}'
            notify = check(row, f'{loc}.items[{j}]', ref)
            if not isinstance(row, list) or len(row) != 6 or not clean(row[1]):
                notify('invalid-variant', 'expected stimulus, prompt, key, two distractors and explanation')
                continue
            exercise(notify, ref, 'choice', row[0], row[1], row[2:5], 0, row[5], lesson=True)
    for uid in sorted((expected - registered) | (alternate.keys() - registered)):
        check(uid, 'js/foundation_data.js', uid)('missing-unit', 'unmatched lesson or alternate')

    return dict(counts=dict(counts), grammarWithoutQuestions=sorted(by_id.keys() - linked), issues=issues)


def fingerprint(value):
    canonical = json.dumps(value, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode('ascii')).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--json', action='store_true', help='emit all findings and source locations as JSON')
    parser.add_argument('--baseline', type=Path, help='gate new/changed issues against a reviewed snapshot')
    args = parser.parse_args()
    try:
        result = audit(Path.cwd() / ASSETS)
        known = {}
        if args.baseline:
            snapshot = parse(args.baseline.read_text(encoding='utf-8'))
            if not isinstance(snapshot, dict) or not all(isinstance(v, str) and re.fullmatch('[0-9a-f]{64}', v) for v in snapshot.values()):
                raise ValueError('expected an issue fingerprint map')
            known = snapshot
    except (ValueError, OSError) as exc:
        print(f'Question audit failed: {exc}', file=sys.stderr)
        return 2
    new = 0
    for issue in result['issues']:
        key = f"{issue['code']}:{issue['id']}"
        issue['known'] = known.get(key) == issue['fingerprint']
        if issue['known']:
            del known[key]
        else:
            new += 1
    result['summary'] = dict(byCode=dict(Counter(i['code'] for i in result['issues'])),
                             bySeverity=dict(Counter(i['severity'] for i in result['issues'])),
                             total=len(result['issues']), unaccepted=new, staleBaseline=sorted(known))
    if args.json:
        print(json.dumps(result, indent=2))
    else:
        for issue in result['issues']:
            status = ('known:' if issue['known'] else '') + issue['severity']
            print(f"{status} {issue['code']} {issue['location']} {issue['id']!r}: {issue['detail']!r}")
        print('Scanned:', result['counts'])
        print('Unreferenced grammar entries (informational):', len(result['grammarWithoutQuestions']))
        print('Findings:', result['summary'])
        if args.baseline and result['issues']:
            print('Baseline mode reports existing issues, not a clean bank.')
    return int(new > 0 or bool(known))


if __name__ == '__main__':
    sys.exit(main())
