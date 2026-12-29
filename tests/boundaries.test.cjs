'use strict';
// Boundaries regression for rework items #4 and #5. Host runs this after merging
// the Android sources. It never reads the big question file from disk: the bank
// is filtered in memory from f.ctx.YQ_QUESTIONS, and the flick mainline is driven
// through its real entry (cpNode -> startLesson -> stepSuccess -> finishLesson).
const assert = require('node:assert/strict');
const file = require.resolve('./learning-fixture.cjs');
function fresh() {
  delete require.cache[file];
  const f = require(file);
  f.YQ.go = f.navigate;
  return f;
}
const el = v => ({ getAttribute: () => String(v) });
const attr = map => ({ getAttribute: k => (k in map ? String(map[k]) : '') });

// ---------------------------------------------------------------------------
// Minimal DOM / timer scaffolding so flick.js can mount and run offline. The
// fixture's 45s idle alarm is preserved; every other timeout is queued locally
// and flushed in lockstep with the fixture clock.
// ---------------------------------------------------------------------------
function scaffold(f) {
  const ctx = f.ctx, doc = ctx.document;
  function makeEl(id) {
    const e = {
      id: id || '', nodeType: 1, className: '', innerHTML: '', textContent: '', hidden: false,
      style: {}, children: [], parentNode: null, isConnected: true, offsetWidth: 0,
      scrollLeft: 0, scrollWidth: 0, __l: {}, __attrs: {}, __inserted: [],
      classList: { add() {}, remove() {}, contains() { return false; } },
      setAttribute(k, v) { e.__attrs[k] = String(v); },
      getAttribute(k) { return k in e.__attrs ? e.__attrs[k] : null; },
      removeAttribute(k) { delete e.__attrs[k]; },
      appendChild(c) { e.children.push(c); c.parentNode = e; return c; },
      removeChild(c) { e.children = e.children.filter(x => x !== c); c.parentNode = null; return c; },
      contains() { return true; },
      querySelector() { return null; }, querySelectorAll() { return []; },
      addEventListener(t, fn) { (e.__l[t] || (e.__l[t] = [])).push(fn); },
      removeEventListener(t, fn) { e.__l[t] = (e.__l[t] || []).filter(x => x !== fn); },
      insertAdjacentHTML(pos, html) { e.__inserted.push(html); },
      getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
      matches() { return false; }
    };
    return e;
  }
  const byIdMap = {};
  doc.getElementById = id => byIdMap[id] || (byIdMap[id] = makeEl(id));
  doc.createElement = () => makeEl('');
  doc.querySelector = () => null;
  doc.body = makeEl('body');

  const realSet = ctx.setTimeout, realClear = ctx.clearTimeout;
  let queue = [], qid = 0, clock = 0;
  ctx.setTimeout = (fn, ms) => {
    if (ms === 45000) return realSet(fn, ms);
    const id = 't' + (++qid);
    queue.push({ id, fn, at: clock + (ms || 0) });
    return id;
  };
  ctx.clearTimeout = id => {
    if (typeof id === 'string') queue = queue.filter(t => t.id !== id);
    else realClear(id);
  };
  ctx.setInterval = () => 0;
  ctx.clearInterval = () => {};

  const winL = {};
  const realAdd = ctx.addEventListener;
  ctx.addEventListener = (t, fn, cap) => { (winL[t] || (winL[t] = [])).push(fn); return realAdd(t, fn, cap); };
  ctx.removeEventListener = (t, fn) => { winL[t] = (winL[t] || []).filter(x => x !== fn); };
  function emitWin(t, e) { (winL[t] || []).slice().forEach(fn => fn(e)); }

  function flush(end) {
    for (;;) {
      const hit = queue.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!hit) break;
      queue.splice(queue.indexOf(hit), 1);
      clock = hit.at;
      hit.fn();
    }
    clock = end;
  }
  function tick(ms) { f.advance(ms); flush(clock + ms); }
  function active(ms) {
    while (ms > 0) { const dt = Math.min(ms, 30000); tick(dt); ms -= dt; f.emit('pointerdown'); }
  }

  const keys = {};
  ['a', 'ka', 'sa', 'ta', 'na', 'ha', 'ma', 'ya', 'ra', 'wa', 'mod', 'back'].forEach(id => {
    const k = makeEl('key-' + id);
    k.setAttribute('data-fk-key', id);
    k.matches = sel => sel === '.fk-key';
    keys[id] = k;
  });
  let panel = null;
  const mountEl = doc.getElementById('fk-mount');
  mountEl.appendChild = c => { panel = c; c.parentNode = mountEl; return c; };
  function dispatch(target, type, e) { (target.__l[type] || []).slice().forEach(fn => fn(e)); }
  function press(id) {
    dispatch(panel, 'pointerdown', { target: keys[id], pointerId: 1, clientX: 100, clientY: 200, preventDefault() {} });
    emitWin('pointerup', { pointerId: 1, clientX: 100, clientY: 200 });
  }
  function flick(id, dx, dy) {
    dispatch(panel, 'pointerdown', { target: keys[id], pointerId: 1, clientX: 100, clientY: 200, preventDefault() {} });
    emitWin('pointerup', { pointerId: 1, clientX: 100 + dx, clientY: 200 + dy });
  }
  return { tick, active, press, flick, keys, byId: doc.getElementById };
}

// Independent reference predicate for the public star contract (item #4).
function refValidStar(q) {
  if (!q || q.t !== 'star') return false;
  if (!Array.isArray(q.oa) || q.oa.length !== 4) return false;
  if (!Array.isArray(q.o) || q.o.length < 4) return false;
  if (!Array.isArray(q.a) || q.a.length !== 1) return false;
  const ans = q.a[0];
  if (!Number.isInteger(ans) || ans < 0 || ans >= q.o.length) return false;
  const seen = new Set();
  for (const v of q.oa) {
    if (!Number.isInteger(v) || v < 0 || v > 3 || seen.has(v)) return false;
    seen.add(v);
  }
  const tokens = String(q.s || '').match(/\[\s*★\s*\]|\[\s*[_＿]+\s*\]/g) || [];
  if (tokens.length !== 4) return false;
  let pos = -1, stars = 0;
  tokens.forEach((t, i) => { if (t.includes('★')) { stars++; pos = i; } });
  return stars === 1 && q.oa[pos] === ans;
}

// ---------------------------------------------------------------------------
// #4 — startGrammar eligibility on the real, in-memory bank.
// ---------------------------------------------------------------------------
{
  const f = fresh();
  const stars = f.ctx.YQ_QUESTIONS.filter(q => q.t === 'star');
  assert.equal(stars.length, 574, 'public bank star count');
  const snapshot = JSON.stringify(stars);
  const valid = stars.filter(refValidStar);
  const invalid = stars.filter(q => !refValidStar(q));
  assert.equal(valid.length, 474, '474 legal stars');
  assert.equal(invalid.length, 100, '100 rejected stars');
  assert.equal(stars.filter(q => !Array.isArray(q.oa) || q.oa.length !== 4).length, 32, '32 missing oa');
  const conflict = stars.filter(q => Array.isArray(q.oa) && q.oa.length === 4 && !refValidStar(q));
  assert.equal(conflict.length, 68, '68 star-slot conflicts');
  assert(conflict.some(q => q.i === 'jpnotes-n3-l35-019'), 'known bad id is a conflict');

  const Q = f.ctx.YQ_QUIZ;
  const validIds = new Set(valid.map(q => q.i));
  const invalidIds = new Set(invalid.map(q => q.i));
  for (const level of ['', 'N1']) {
    assert(Q.startGrammar({ mode: 'big', level, questions: stars }), 'big starts at level ' + JSON.stringify(level));
    const s = Q.session();
    assert.equal(s.questions.length, 474, 'accepts exactly the legal stars at level ' + JSON.stringify(level));
    const ids = new Set(s.questions.map(q => q.i));
    assert(s.questions.every(q => refValidStar(q)), 'every accepted star is legal');
    for (const id of invalidIds) assert(!ids.has(id), 'rejected id absent: ' + id);
    for (const id of validIds) assert(ids.has(id), 'legal id kept: ' + id);
    assert(!ids.has('jpnotes-n3-l35-019'));
    Q.clear();
  }
  // Filtering must not be a level trick: the rejected set is identical at '' and N1.
  assert.equal(JSON.stringify(stars), snapshot, 'source bank untouched');

  // Micro practice never takes star/order at all.
  assert.equal(Q.startGrammar({ mode: 'micro', level: '', questions: stars }), false);

  // History replay still renders an invalid star (filter is entry-only).
  const bad = conflict[0];
  const html = Q.reviewCard({ q: bad, ans: bad.a, ok: false }, 0);
  assert(typeof html === 'string' && html.length > 0, 'history review still renders');
  assert.doesNotMatch(html, /undefined/);
}

// #4 — sample eligible items, not the first 5/20 raw items. The fixture's
// sample() takes the first n; force ineligible items to the front on purpose.
{
  const { ctx, actions, state, YQ } = fresh();
  const Q = ctx.YQ_QUIZ, D = ctx.YQ_DATA;
  const bad = ctx.YQ_QUESTIONS.filter(q => q.t === 'star' && !refValidStar(q));
  const choices = ctx.YQ_QUESTIONS.filter(q => q.t === 'choice');
  assert(Q.startGrammar({ mode: 'micro', level: 'N1', questions: choices.slice(0, 16) }));
  const previous = Q.session();
  YQ.shuffle = a => a.slice().sort((x, y) => Number(x.t === 'choice') - Number(y.t === 'choice'));
  actions.resultAgain5();
  assert.notEqual(Q.session(), previous, 'again starts a new session even when orders shuffle first');
  assert.equal(Q.session().questions.length, 5);
  assert(Q.session().questions.every(q => q.t === 'choice'));

  state.settings.level = 'N1';
  for (const n of [5, 60]) {
    D.randomQuestions = () => bad.slice(0, n).concat(choices.slice(0, 60 - n));
    Q.clear();
    actions.practiceExam();
    const { questions, subtitle } = Q.session();
    assert.equal(new Set(questions.map(q => q.i)).size, 20, 'valid and distinct after rejecting ' + n);
    assert.equal(questions.length, 20);
    assert.match(subtitle, /20 题/);
    assert(questions.every(q => q.t !== 'star' || refValidStar(q)));
  }

  actions.practiceMicroLevel(el('N1'));
  state.wrong = [{ id: choices[31].i }];
  D.questionsOfLevel = () => bad.concat(choices);
  actions.practiceMicro5();
  assert.equal(Q.session().questions.length, 5);
  assert.equal(Q.session().questions[0].i, choices[31].i, 'eligible weak items retain priority');
  const tiny = choices.filter(q => Q.withinLevel(q, 'N5')).slice(0, 3);
  state.settings.level = 'N5';
  D.questionsOfLevel = level => { assert.equal(level, 'N5'); return tiny.concat(tiny); };
  actions.practiceExam();
  assert.equal(Q.session().questions.length, 3, 'no duplicates or cross-level fill');
  assert.match(Q.session().subtitle, /3 题/);
}

// #4 — synthetic order/choice/star edges, no data files touched.
{
  const f = fresh();
  const Q = f.ctx.YQ_QUIZ;
  const base = { t: 'star', s: 'A [_] B [_] C [★] D [_] E', o: ['w', 'x', 'y', 'z'], a: [2], oa: [0, 1, 2, 3] };
  const mk = (i, over) => Object.assign({}, base, { i }, over);
  const good = mk('syn-good', {});
  const bads = [
    mk('syn-nooa', { oa: undefined }),
    mk('syn-dup', { oa: [0, 1, 1, 3] }),
    mk('syn-oob', { oa: [0, 1, 2, 4] }),
    mk('syn-conflict', { a: [1] }),
    mk('syn-aa', { a: [0, 1] }),
    mk('syn-slots', { s: 'A [_] B [★] C [_] D' }),
    mk('syn-ansoob', { a: [4] })
  ];
  const ordGood = { i: 'syn-ord', t: 'order', s: 'x', o: ['a', 'b', 'c'], a: [2, 0, 1] };
  const ordBadDup = { i: 'syn-ord-dup', t: 'order', s: 'x', o: ['a', 'b', 'c'], a: [0, 0, 1] };
  const ordBadOob = { i: 'syn-ord-oob', t: 'order', s: 'x', o: ['a', 'b', 'c'], a: [0, 1, 3] };
  const chGood = { i: 'syn-ch', t: 'choice', s: 'q', o: ['x', 'y'], a: 1 };
  const chBad = { i: 'syn-ch-bad', t: 'choice', s: 'q', o: ['x', 'y'], a: 2 };
  const chNoAns = { i: 'syn-ch-noans', t: 'choice', s: 'q', o: ['x', 'y'] };
  const all = [good, ...bads, ordGood, ordBadDup, ordBadOob, chGood, chBad, chNoAns];
  assert(Q.startGrammar({ mode: 'big', level: '', questions: all }));
  const ids = new Set(Q.session().questions.map(q => q.i));
  assert.equal(ids.size, 3, 'only the three legal synthetic questions enter');
  for (const ok of ['syn-good', 'syn-ord', 'syn-ch']) assert(ids.has(ok), ok);
  for (const b of [...bads, ordBadDup, ordBadOob, chBad, chNoAns]) assert(!ids.has(b.i), b.i);
  Q.clear();
  assert(Q.startGrammar({ mode: 'micro', level: '', questions: [good, ordGood, chGood] }));
  assert.deepEqual(Array.from(Q.session().questions, q => q.i), ['syn-ch'], 'micro keeps only clean choice');
  Q.clear();
}

// ---------------------------------------------------------------------------
// #5 — flick mainline: real stepSuccess -> commit + boundary, finishLesson sole
// settlement, no observer, pause/resume, no premature page turn or level skip.
// ---------------------------------------------------------------------------
const LESSON_A = [
  s => s.press('a'), s => s.flick('a', -30, 0), s => s.flick('a', 0, -30), s => s.flick('a', 30, 0), s => s.flick('a', 0, 30),
  s => s.press('ka'), s => s.flick('ka', -30, 0), s => s.flick('ka', 0, -30), s => s.flick('ka', 30, 0), s => s.flick('ka', 0, 30)
];
{
  const f = fresh();
  const sc = scaffold(f);
  f.run('js/flick');
  const { YQ, C, ctx, actions, state, data } = f, D = YQ.Daily;
  ctx.MutationObserver = function () { throw new Error('MutationObserver must not be constructed'); };
  assert.doesNotMatch(f.src('js/screens'), /MutationObserver|watchFlick/, 'observer removed from screens.js');
  C.configure(null, 'daily', 5, true);
  let commits = 0, bounds = 0, checks = 0;
  const oc = D.commit, ob = D.boundary, ok = D.checkpoint;
  D.commit = function () { commits++; return oc.apply(D, arguments); };
  D.boundary = function () { bounds++; return ob.apply(D, arguments); };
  D.checkpoint = function () { checks++; return ok.apply(D, arguments); };

  actions.cpNode(attr({ 'data-kind': 'flick', 'data-unit': 's0-01', 'data-lesson': '' }));
  assert.equal(YQ.current().name, '/flick-drill');
  assert(YQ.dailyCampaign('flick'), 'mainline campaign context active');
  const page = f.routes['/flick-drill']();
  assert(page && typeof page.after === 'function');
  page.after();
  const target = sc.byId('fk-target'), label = sc.byId('fk-step-label');
  assert.equal(target.textContent, 'あ');

  sc.active(1000);
  LESSON_A[0](sc);                       // real step 1 success
  assert.equal(commits, 1);
  assert.equal(bounds, 1);
  assert.equal(checks, 0, 'no settlement before the budget');
  assert.equal(f.html, '', 'no premature sheet');
  assert.equal(label.textContent, 'STEP 01 / 10', 'page must not turn before the advance delay');
  sc.tick(750);
  assert.equal(label.textContent, 'STEP 02 / 10');
  assert.equal(target.textContent, 'い');

  sc.active(300000);                     // reach the 5-minute budget
  LESSON_A[1](sc);                       // real step 2 success -> safe boundary pauses
  assert.equal(commits, 2);
  assert.equal(bounds, 2);
  assert.equal(checks, 0, 'boundary uses its own private checkpoint');
  assert(D.paused());
  assert.match(f.html, /dailyContinue/);
  assert.match(f.html, /练过滑行输入 · い/);
  assert.doesNotMatch(f.html, /undefined/);
  assert(D.info().done);
  assert.equal(state.dailyLoop.groups, 1);
  assert.equal(label.textContent, 'STEP 02 / 10', 'page must not turn behind the pause sheet');

  const m = f.html.match(/data-act="dailyContinue" data-v="(\d+)"/);
  assert(m);
  actions.dailyContinue(el(m[1])); actions.dailyContinue(el(m[1])); // repeated click handled once
  assert(!D.paused());
  sc.tick(750);
  assert.equal(label.textContent, 'STEP 03 / 10', 'continue resumes the same lesson');

  for (let i = 2; i < 10; i++) { LESSON_A[i](sc); sc.tick(750); }
  assert.equal(commits, 10, 'one commit per real step');
  assert.equal(bounds, 9, 'boundary offered between steps, never on the last');
  assert.equal(checks, 1, 'finishLesson is the sole final settlement');
  assert.equal(state.dailyLoop.groups, 2);
  assert.equal(data['yq_unit_flick_s0-01'], '1', 'campaign node cleared exactly at finish');
  assert.equal(sc.byId('fk-finish').hidden, false);
  assert.equal(sc.byId('fk-finish-sub').textContent, '本课全部步骤完成。');
  const recap = sc.byId('fk-finish-sub').__inserted.join('');
  assert.match(recap, /练过滑行输入 · こ/);
  assert.doesNotMatch(recap, /undefined/);
  assert(data['yq_flick_done_a'], 'lesson completion recorded');
}

// The same academy lesson can have several S0 starting rows. They do not
// own one another's course flags, even when selected from an active lesson.
{
  const f=fresh(), sc=scaffold(f), {YQ, ctx, data, state}=f;
  f.run('js/flick'); f.C.configure('S0','daily',5,true);
  const spoken=[];YQ.speak=v=>{spoken.push(v);return Promise.resolve(true);};
  const show=()=>f.routes['/flick-drill']().after();
  const starts=['あ','か','し','な','み','り','が','っ'];
  starts.forEach((ch,i)=>{
    const id='s0-0'+(i+1);YQ.launchStudyNode('flick',id);show();
    assert(YQ.dailyCampaign('flick',id));assert.equal(sc.byId('fk-target').textContent,ch);
    assert.match(sc.byId('fk-step-label').textContent,/STEP 01/);f.navigate('/home');
    assert(!data['yq_unit_flick_'+id]);
  });
  YQ.launchStudyNode('flick','s0-04');show();ctx.YQ_FLICK.startLesson('ka');show();
  assert(!YQ.dailyCampaign('flick'));assert.equal(sc.byId('fk-target').textContent,'か');
  for (const step of LESSON_A.slice(5)) { step(sc); sc.tick(750); }
  assert.equal(state.dailyLoop.groups,0);assert(!data['yq_unit_flick_s0-04']);
  assert(!data['yq_unit_flick_s0-02']);assert(!data.yq_flick_done_a);assert(data.yq_flick_done_ka);
  assert.equal(sc.byId('fk-finish').hidden,false);
  f.navigate('/home');YQ.launchStudyNode('flick','s0-08');show();
  const ls=ctx.localStorage,put=ls.setItem, partial='yq_flick_done_s0-08';
  ls.setItem=(k,v)=>{if(k!==partial)put(k,v);};
  sc.flick('ta',0,-30);sc.press('mod');sc.tick(750);assert.equal(sc.byId('fk-target').textContent,'ゃ');
  sc.press('ya');sc.press('mod');sc.tick(750);
  assert.equal(data['yq_unit_flick_s0-08'],'1');assert(!data['yq_unit_flick_s0-07']);
  assert(!data.yq_flick_done_dakuon);assert.equal(state.dailyLoop.groups,1);
  assert(!data[partial]);assert(ctx.YQ_ARCHIVE.hasPending(partial));
  ls.setItem=put;f.actions.dailyRetry();assert(data[partial]);assert(!ctx.YQ_ARCHIVE.hasPending(partial));
  assert.equal(spoken.length,0,'quiet input must not auto-read single keypresses');
  console.log('OK all eight S0 entry rows, free switch, partial record, retry and quiet keypresses');
}

// A dismissed budget sheet must release the already-locked flick step, and
// must not award a node for merely closing the sheet or tapping twice.
{
  const f = fresh(), sc = scaffold(f);
  f.run('js/flick');
  f.C.configure(null, 'daily', 5, true);
  f.actions.cpNode(attr({ 'data-kind': 'flick', 'data-unit': 's0-01', 'data-lesson': '' }));
  f.routes['/flick-drill']().after();
  sc.active(300000); LESSON_A[0](sc);
  assert(f.YQ.Daily.paused());
  f.YQ.closeSheet(); f.YQ.closeSheet(); sc.tick(750);
  assert(!f.YQ.Daily.paused());
  assert.equal(sc.byId('fk-target').textContent, 'い');
  LESSON_A[1](sc); sc.tick(750);
  assert.equal(sc.byId('fk-target').textContent, 'う');
  assert(!f.data['yq_unit_flick_s0-01']);
}

// #5 — free academy practice stays off the daily ledger; muted study never autoplays.
{
  const f = fresh();
  const sc = scaffold(f);
  f.run('js/flick');
  const { YQ, C, ctx, state, data } = f, D = YQ.Daily;
  C.configure(null, 'daily', 5, true);   // muted
  const speaks = [];
  YQ.speak = t => { speaks.push(t); return Promise.resolve(true); };
  let commits = 0, bounds = 0, checks = 0;
  const oc = D.commit, ob = D.boundary, ok = D.checkpoint;
  D.commit = function () { commits++; return oc.apply(D, arguments); };
  D.boundary = function () { bounds++; return ob.apply(D, arguments); };
  D.checkpoint = function () { checks++; return ok.apply(D, arguments); };

  const WORD_INPUT = {
    'あい': [s => s.press('a'), s => s.flick('a', -30, 0)],
    'えき': [s => s.flick('a', 30, 0), s => s.flick('ka', -30, 0)],
    'かさ': [s => s.press('ka'), s => s.press('sa')],
    'きって': [s => s.flick('ka', -30, 0), s => s.flick('ta', 0, -30), s => s.press('mod'), s => s.flick('ta', 30, 0)],
    'おはよう': [s => s.flick('a', 0, 30), s => s.press('ha'), s => s.flick('ya', 0, 30), s => s.flick('a', 0, -30)],
    'ありがとう': [s => s.press('a'), s => s.flick('ra', -30, 0), s => s.press('ka'), s => s.press('mod'), s => s.flick('ta', 0, 30), s => s.flick('a', 0, -30)]
  };
  f.ctx.YQ_FLICK.startLesson('words');
  assert.equal(YQ.current().name, '/flick-drill');
  assert(!YQ.dailyCampaign('flick'), 'no campaign context for free practice');
  f.routes['/flick-drill']().after();
  sc.active(1000);
  WORD_INPUT['あい'].forEach(fn => fn(sc));
  assert(!speaks.includes('あい'), 'muted study must not autoplay the word');
  assert.equal(commits, 0); assert.equal(bounds, 0); assert.equal(checks, 0);
  sc.tick(1400);
  C.configure(null, 'daily', 5, false);  // unmute
  WORD_INPUT['えき'].forEach(fn => fn(sc));
  assert(speaks.includes('えき'), 'unmuted autoplay still works');
  sc.tick(1400);
  sc.active(300000);                     // even past budget, free practice never opens the sheet
  for (const w of ['かさ', 'きって', 'おはよう', 'ありがとう']) { WORD_INPUT[w].forEach(fn => fn(sc)); sc.tick(1400); }
  assert.equal(commits, 0); assert.equal(bounds, 0); assert.equal(checks, 0);
  assert.equal(f.html, '', 'free practice never opens the daily boundary sheet');
  assert.equal(D.info().activeMs, 0);
  assert.equal(state.dailyLoop ? state.dailyLoop.groups : 0, 0);
  assert.equal(sc.byId('fk-finish').hidden, false);
  assert(data['yq_flick_done_words'], 'free lesson still records its own completion');
}

// #5 — leaving / switching mid-lesson must not settle or count a completion.
{
  const f = fresh();
  const sc = scaffold(f);
  f.run('js/flick');
  const { YQ, C, actions, state, data } = f, D = YQ.Daily;
  C.configure(null, 'daily', 5, true);
  let checks = 0;
  const ok = D.checkpoint;
  D.checkpoint = function () { checks++; return ok.apply(D, arguments); };
  actions.cpNode(attr({ 'data-kind': 'flick', 'data-unit': 's0-01', 'data-lesson': '' }));
  f.routes['/flick-drill']().after();
  sc.active(1000);
  sc.press('a');                         // one real step, then abandon
  sc.tick(750);
  f.navigate('/home');
  assert.equal(checks, 0, 'abandoning never settles');
  assert.equal(f.html, '');
  assert(!data['yq_unit_flick_s0-01'], 'no completion flag on abort');
  assert.equal(state.dailyLoop.groups, 0);
}

// #5 — a goal reached on the final check still opens feedback. Dismissing it,
// redrawing the locked card, and reviewing the summary never count as practice.
{
  const f = fresh(), { C, YQ, ctx, actions } = f, D = YQ.Daily;
  C.configure('N5', 'daily', 5, true);
  YQ.speak = () => assert.fail('quiet lesson must not auto-play');
  f.home(); f.enterCourse();
  const l = ctx.YQ_LESSONS.find(x => x.lv === 'N5');
  const page = () => f.routes['/lesson/:id']({ id: l.i }).html;
  const m = ctx.startLesson(l);
  while (m.deck[m.index].type !== 'check') {
    assert(m.index < m.deck.length - 1);
    actions.lessonCardGo(el(1));
  }
  const checks = m.deck[m.index].checks;
  assert.equal(checks.length, 2);
  for (const q of checks) {
    for (let i = 0; i < 5; i++) { f.advance(30000); f.emit('pointerdown'); }
    actions.lessonCheckPick(attr({ 'data-cid': q.id, 'data-i': q.answer }));
  }
  assert.match(f.html, /今日目标已完成/);
  YQ.closeSheet(); page(); f.advance(30000);
  assert.equal(D.info().activeMs, 300000);
  actions.lessonCardGo(el(1));
  const summary = page();
  assert.match(summary, /本课回顾/);
  assert.equal((summary.match(/data-act="lessonMicroComplete"/g) || []).length, 1);
  f.advance(12000);
  assert.equal(D.info().activeMs, 300000);
  assert(!f.state.lessons[l.i]);
}

// #5 — lesson check feedback must never print "练过 · undefined" for legacy data.
{
  const f = fresh();
  const { C, YQ, ctx, actions } = f;
  C.configure('N5', 'daily', 5, true);
  f.home(); f.enterCourse();
  const l = ctx.YQ_LESSONS.find(x => x.lv === 'N5');
  assert.equal(YQ.current().params.id, l.i);
  const micro = ctx.startLesson(l);
  while (micro.deck[micro.index].type !== 'check') {
    assert(micro.index < micro.deck.length - 1);
    actions.lessonCardGo(el(1));
  }
  const chk = micro.deck[micro.index].checks[0];
  delete chk.ja; delete chk.prompt;      // legacy check without sentence/prompt
  const active = ms => { while (ms > 0) { const dt = Math.min(ms, 30000); f.advance(dt); ms -= dt; f.emit('pointerdown'); } };
  active(300000);
  const pick = { getAttribute: k => (k === 'data-cid' ? chk.id : String(chk.answer)) };
  actions.lessonCheckPick(pick);
  assert.match(f.html, /练过 · /);
  assert.doesNotMatch(f.html, /undefined/);
}

console.log('OK boundaries: star/order eligibility at startGrammar, real flick mainline commit/boundary, finishLesson sole settlement, muted no-autoplay, no observer, no undefined');
