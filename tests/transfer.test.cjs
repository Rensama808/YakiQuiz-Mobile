'use strict';
// Run beside learning-fixture.cjs after applying the candidates.
const f=require('./learning-fixture.cjs');
const {assert,YQ,C,K,state,day,advance,actions,ctx}=f, P=YQ.Personal;
const stages=['S0','N5','N4','N3','N2','N1'];
function step(cmd){
  const token=f.html.match(/data-v="([0-9]+):exit"/)[1];
  const el={getAttribute:()=>token+':'+cmd};
  actions.peStep(el);
  actions.peStep(el); // stale double tap
}
function reset(){
  C.reset();K.reset();state.lessons={};state.practiceLog=[];advance(day);
}
function due(v){advance(Math.max(day,v.due-f.now));}
function answer(stage,ok){
  const q=P.weak(stage);
  assert(q);
  P.before(stage,null,()=>{});
  assert(!f.html.includes('原句对照'));
  assert.equal(f.html.includes('换句验证'),!!q.transfer);
  if(q.transfer)assert(!f.html.includes(q.original.ja));
  const n=C.evidence(q.id,q.skill).n, before=state.stats.answered||0;
  step(q.options.findIndex(x=>(x===q.right)===ok));
  assert.equal(C.evidence(q.id,q.skill).n,n+1);
  assert.equal(state.stats.answered,before+1);
  assert.equal(f.html.includes('原句对照'),!!q.transfer);
  if(q.transfer)assert(f.html.includes(q.original.ja)&&f.html.includes(q.original.zh));
  step('next');
}
const counts={N5:0,N4:0,N3:0,N2:0,N1:0};
let total=0;
for(const [uid,node] of Object.entries(K.lessons)){
  const lv=node.lesson.lv, original=K.practice(node.lesson);
  if(lv==='S0'){assert.equal(original.length,0);continue;}
  for(const point of node.points){
    total++;
    reset();
    const id=point.id, first=point.examples[0];
    const old=original.find(x=>x.point===id);
    assert(old && old.answerZh===first.zh);
    state.lessons[uid]=1;
    assert.equal(P.weak(lv),null);
    const pair=K.transfer(id);
    C.record(id,'use',true);
    const v=C.evidence(id,'use');
    assert.equal(P.weak(lv),null);
    advance(day);
    if(!pair){assert.equal(P.weak(lv),null);continue;}
    counts[lv]++;
    assert.equal(v.run,1);
    assert.equal(P.weak(stages[stages.indexOf(lv)-1]),null);
    delete state.lessons[uid];
    assert.equal(P.weak(lv),null);
    state.lessons[uid]=1;
    const q=P.weak(lv);
    assert(q && q.transfer && q.review && q.id===id && q.skill==='use',id);
    assert(point.examples.slice(1).some(x=>x.ja===q.head && x.zh===q.right));
    assert.notEqual(q.head,first.ja);assert.notEqual(q.right,first.zh);
    assert.equal(q.options.length,3);assert.equal(new Set(q.options).size,3);
    assert.equal(q.options.filter(x=>x===q.right).length,1);
    for(const option of q.options.filter(x=>x!==q.right)){
      assert(node.points.some(p=>p.id!==id && p.examples[0].zh===option && p.examples[0].ja!==q.head));
    }
    assert.deepEqual(K.practice(node.lesson),original);
    const stage=YQ.Progress.getCurrentStage().stage, lessons=JSON.stringify(state.lessons);
    answer(lv,true);
    assert.equal(v.transferN,2);assert.equal(v.right,2);
    assert.equal(JSON.parse(f.data.yq_coach_v1).items[id].use.transferN,2);
    assert.equal(JSON.parse(f.data.yq_points_v1)[id].right,1);
    assert.deepEqual(Object.keys(C.prefs().items),[id]);
    assert.deepEqual(Object.keys(C.prefs().items[id]),['use']);
    assert.equal(YQ.Progress.getCurrentStage().stage,stage);
    assert.equal(JSON.stringify(state.lessons),lessons);
    assert.equal(state.practiceLog.length,2);
    assert(C.valid(JSON.parse(f.data.yq_coach_v1)));
    due(v);
    assert.equal(P.weak(lv).head,old.q);
    assert(!P.weak(lv).transfer);
  }
}
assert.equal(total,84);
assert.deepEqual(counts,{N5:7,N4:5,N3:7,N2:3,N1:5});
console.log('Reviewed transfer points / '+total,counts);

reset();
const id='s:l06:0', node=K.lessons.l06, examples=node.points[0].examples;
state.lessons.l06=1;
K.evidence(id,false);
const v=C.evidence(id,'use');
advance(600001);assert.equal(P.weak('N5'),null);
advance(day);
assert.equal(P.weak('N5').head,examples[0].ja);
answer('N5',true);
assert.equal(v.run,1);assert.equal(v.transferN,undefined);
due(v);
const saved=JSON.stringify(v), log=JSON.stringify(state.practiceLog);
let resumed=0;
for(let i=0;i<3;i++)assert.equal(P.weak('N5').head,examples[1].ja);
P.before('N5',null,()=>resumed++);
step('skip');
assert.equal(resumed,1);assert.equal(P.weak('N5'),null);
assert.equal(JSON.stringify(v),saved);assert.equal(JSON.stringify(state.practiceLog),log);
advance(day);
assert(P.weak('N5').transfer);
answer('N5',false);
assert.equal(v.run,0);assert.equal(v.transferN,v.n);
assert.equal(JSON.parse(f.data.yq_points_v1)[id].wrong,2);
due(v);assert(!P.weak('N5').transfer);answer('N5',true);
assert.equal(v.transferN,undefined);
due(v);assert(P.weak('N5').transfer);
advance(10*day);C.record('s:l06:1','use',false);advance(day);
assert.equal(P.weak('N5',{id:'l06'}).id,'s:l06:1');
C.skip('s:l06:1');
assert(P.weak('N5').transfer);
for(const ex of [examples[0],examples[1],node.points[1].examples[0]]){
  for(const key of ['ja','zh']){
    const old=ex[key];
    ex[key]=key==='ja'?'別の表現。':'另一种意思。';
    assert.equal(P.weak('N5'),null);
    ex[key]=old;
  }
}
const distractor=node.points[1].examples[0], row=node.lesson.sec[1].ex[0];
for(const [field,index] of [['ja',0],['zh',2]]){
  const old=distractor[field],raw=row[index];
  row[index]=node.lesson.sec[0].ex[1][index];distractor[field]=examples[1][field];
  assert.equal(P.weak('N5'),null);
  row[index]=raw;distractor[field]=old;
}
assert(!K.transfer('s:l06:1'));
assert(!P.diagnostic('N5').some(q=>q.transfer));
actions.backupSave();assert(f.file);

// A same-day correction can justify a later alternate, never a same-day one.
reset();state.lessons.l06=1;
K.evidence(id,false);K.evidence(id,true);
assert.equal(P.weak('N5'),null);
advance(day);assert(P.weak('N5').transfer);
const target=examples[1].ja;
examples[1].ja='条件不符。';
assert.equal(P.weak('N5').head,examples[0].ja);
assert(!P.weak('N5').transfer);
examples[1].ja=target;
answer('N5',true);
assert.equal(C.evidence(id,'use').transferN,3);
C.record(id,'use',true);
assert.equal(C.evidence(id,'use').transferN,undefined);
due(C.evidence(id,'use'));assert(P.weak('N5').transfer);

const key=word=>node.words.find(w=>w.w===word).key;
const student=key('学生'), teacher=key('先生'), friend=key('友達');
function spell(id){
  const q=P.weak('N5');assert.equal(q.id,id);
  P.before('N5',null,()=>{});
  assert(!/同字|已学首句/.test(f.html));
  const get=ctx.document.getElementById;
  ctx.document.getElementById=k=>k==='peInput'?{value:q.right}:null;
  step('spell');ctx.document.getElementById=get;
  const html=f.html;step('next');return html;
}
// Same deadlines. The student is in the first sentence, the teacher only shares 生.
reset();
C.record(friend,'spell',false);C.record(student,'spell',false);
advance(day);
assert.equal(P.weak('N5').id,friend);
state.lessons.l06=1;
assert.equal(P.weak('N5').id,student);
C.record(teacher,'meaning',false);
const feedback=spell(student);
assert.match(feedback,/已学首句 · 学生（がくせい） → A は B です/);
assert(!feedback.includes('同字'));
assert.equal(C.evidence(teacher,'meaning').n,1);
assert.equal(C.evidence(student,'meaning'),undefined);
reset();state.lessons.l06=1;
C.record(friend,'spell',false);C.record(teacher,'spell',false);
advance(day);
assert.equal(P.weak('N5').id,friend);
C.record(student,'spell',true);
assert.equal(P.weak('N5').id,friend);
C.record(student,'spell',false);
assert.equal(P.weak('N5').id,teacher);
const same=spell(teacher);
assert.match(same,/同字「生」· 学生（がくせい）/);
assert(!/同音|同义|已学首句/.test(same));
assert.equal(C.evidence(student,'spell').n,2);
assert.equal(C.evidence(teacher,'use'),undefined);
// One overdue day is worth five points, more than both associations combined.
reset();state.lessons.l06=1;
C.record(friend,'spell',false);advance(day);
C.record(student,'spell',false);C.record(teacher,'spell',false);advance(day);
assert.equal(P.weak('N5').id,friend);
// A wrong reading key cannot create a shared-character reference.
reset();state.lessons.l06=1;
C.record(teacher,'spell',false);C.record(f.S.vocabKey('学生','せんせい'),'spell',false);
advance(day);
assert(!spell(teacher).includes('同字'));
reset();state.lessons.l01=1;
C.record('k:あ','kana',false);advance(day);
const kana=P.weak('S0',{hira:['あ']});
assert(kana && kana.skill==='kana' && !kana.transfer);
P.before('S0',{hira:['あ']},()=>{});
assert(!f.html.includes('含此假名'));
step(kana.options.indexOf(kana.right));
assert.match(f.html,/含此假名 · あさ/);
assert(!/句型|换句验证|原句对照|已学首句/.test(f.html));
step('next');
console.log('PASS transfer queue, original retry, evidence, association and S0');

// The same first sentence is rendered once, while ordinary word feedback
// still has its dictionary example even before a lesson is complete.
assert.equal(feedback.split(examples[0].ja).length-1,1);
reset();
{
  const W=YQ.WordPlan;
  const w=stages.slice(1).flatMap(lv=>W.members(lv)).find(word=>{
    if(!word.ex || !word.m || !/^[ぁ-んァ-ヶー]+$/.test(word.r) || K.byWord[W.id(word)])return false;
    const x=P.link(W.id(word),word.lv);
    return x && !x.uid && x.ex.ja && !word.m.includes(x.ex.ja);
  });
  assert(w,'word-book spelling sample with a dictionary example');
  const wid=W.id(w), example=P.link(wid,w.lv).ex.ja;
  C.record(wid,'spell',false);advance(day);
  const q=P.weak(w.lv);
  assert(q && q.id===wid && q.skill==='spell');
  P.before(w.lv,null,()=>{});
  assert(!f.html.includes(example) && !f.html.includes('词典例句'));
  const get=ctx.document.getElementById;
  try{
    ctx.document.getElementById=k=>k==='peInput'?{value:q.right}:null;
    step('spell');
  }finally{ctx.document.getElementById=get;}
  assert(f.html.includes('词典例句') && f.html.includes(K.ruby(example)));
  assert(!f.html.includes('已学首句'));
  step('next');
}
// Company employee occurs in a later example, so link must survive without a first-sentence note.
reset();state.lessons.l06=1;
{
  const employee=key('会社員');
  C.record(employee,'spell',false);advance(day);
  const html=spell(employee);
  assert(html.includes('已学例句') && html.includes(K.ruby(examples[1].ja)));
  assert(!html.includes('已学首句'));
}

// An unavailable foundation miss cannot demote an overdue transfer below
// a fresh successful spelling review or an already corrected miss.
reset();state.lessons.l06=1;
K.evidence(id,true);advance(10*day);
C.record('s:foundation:s0-01','kana',false);
C.record(friend,'spell',true);
C.record(teacher,'spell',false);C.record(teacher,'spell',true);
advance(day);
assert(P.weak('N5').transfer);
C.skip(id);
assert.equal(P.weak('N5').id,teacher);
P.before('N5',null,()=>{});
assert(!f.html.includes('上次这里没答对'));
assert(f.html.includes('已到复习时间'));
step('skip');
assert.equal(P.weak('N5').id,friend);

// Both kinds of successful review must yield to a real unresolved miss.
// Once it is skipped, the higher-scoring successful review wins again.
reset();state.lessons.l06=1;
K.evidence(id,true);C.record(friend,'spell',true);advance(10*day);
C.record(teacher,'spell',false);advance(day);
const unit={words:[node.words.find(w=>w.key===friend)]};
assert.equal(P.weak('N5',unit).id,teacher);
assert.equal(P.weak('N5',{id:'l06'}).id,teacher);
C.skip(teacher);
assert.equal(P.weak('N5',unit).id,friend);
assert(P.weak('N5',{id:'l06'}).transfer);

reset();state.lessons.l06=1;
K.evidence(id,true);advance(day);
{
  const history=C.evidence(id,'use');
  for(const bad of [undefined,null,false,0,-1,1.5,'1',{},[],history.n+1,Number.MAX_SAFE_INTEGER+1]){
    history.transferN=bad;
    assert(P.weak('N5').transfer);
  }
  history.transferN=history.n;
  assert.equal(P.weak('N5').head,examples[0].ja);
  assert(!P.weak('N5').transfer);
  answer('N5',true);
  assert.equal(history.transferN,undefined);
  due(history);
  assert(P.weak('N5').transfer);
  answer('N5',true);
  assert.equal(history.transferN,history.n);
  due(history);
  assert(!P.weak('N5').transfer);
  history.transferN=history.n-1;
  assert(P.weak('N5').transfer);
}
assert.match(P.panel(),/记忆稳定度.*近 30 天独立错答.*逾期.*减少新词.*固定模式恢复原排期顺序和新词策略/);
console.log('PASS example fallback, review tiers, correction copy and alternate transitions');
