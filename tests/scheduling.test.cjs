'use strict';
const assert=require('assert/strict');
const hour=3600000, ten=600000;
function fresh(){
  const file=require.resolve('./learning-fixture.cjs');
  delete require.cache[file];
  const f=require(file);
  f.P=f.YQ.Personal;
  return f;
}
function question(f,skill,lv='N5'){
  const q=f.P.diagnostic(lv).find(x=>x.skill===skill);
  assert(q,lv+' '+skill);
  return q.id;
}
for(const lv of ['N5','N4','N3','N2','N1']){
  const f=fresh(),{C,state,day,YQ,S}=f,id=question(f,'spell',lv);
  const stage=YQ.Progress.getCurrentStage().stage,cards=JSON.stringify(S.getAllCards());
  const start=f.now;
  for(let i=0;i<5;i++){
    C.record(id,'spell',true);
    const v=C.evidence(id,'spell');
    assert.deepEqual([v.n,v.right,v.run,v.last,v.due],[i+1,i+1,1,f.now,start+day]);
    f.advance(60000);
  }
  assert.equal(C.day().answers,5);
  assert.equal(state.practiceLog.length,1);
  assert.equal(state.practiceLog[0].ok,true);
  assert.equal(YQ.Progress.getCurrentStage().stage,stage);
  assert.equal(JSON.stringify(S.getAllCards()),cards);
  const v=C.evidence(id,'spell');
  console.log(lv,'n/right/run',v.n,v.right,v.run,'days',(v.due-start)/day);
}
for(const first of [false,true]){
  const f=fresh(),{C,P,state,day}=f,id=question(f,'spell');
  if(first)C.record(id,'spell',true);
  f.advance(60000);
  C.record(id,'spell',false);
  const due=f.now+ten,v=C.evidence(id,'spell');
  assert.deepEqual([v.run,v.trend,v.due],[0,.35,due]);
  f.advance(ten+1);
  C.record(id,'spell',true);
  assert.deepEqual([v.n,v.right,v.run,v.trend,v.due],[first?3:2,first?2:1,0,.35,due]);
  assert.equal(state.practiceLog.length,1);
  assert.equal(state.practiceLog[0].ok,first);
  assert.equal(P.weak('N5'),null);
  f.advance(day);
  assert.equal(P.weak('N5').id,id);
  C.record(id,'spell',true);
  assert.deepEqual([v.run,v.trend,v.due],[1,.35*.65,f.now+day]);
  f.advance(hour);
  C.record(id,'spell',true);
  assert.deepEqual([v.run,v.trend,v.due],[1,.35*.65,f.now-hour+day]);
  console.log('first',first,'error minutes',ten/60000,'next run/trend',v.run,v.trend);
}
{
  const f=fresh(),{C,P,day}=f,id=question(f,'spell');
  C.record(id,'spell',false);
  f.advance(day);
  C.record(id,'recall',true);
  C.record(id,'recall',true);
  assert.equal(C.evidence(id,'recall').run,2);
  assert.equal(C.evidence(id,'recall').due,f.now+3*day);
  assert.equal(C.day().returns,2);
  assert.equal(C.day().seen[id],f.now);
  assert.equal(P.weak('N5').skill,'spell');
  C.record(id,'meaning',false);
  f.advance(ten);
  assert.equal(P.weak('N5').skill,'spell');
  C.skip(id);
  f.advance(1);
  C.record(id,'recall',true);
  assert.equal(P.weak('N5'),null);
  assert(C.valid(JSON.parse(f.data.yq_coach_v1)));
  f.advance(day);
  assert.equal(P.weak('N5').id,id);
  assert(!C.day().skipped[id]);
  console.log('skip reset, returns',C.day().returns);
}
{
  const f=fresh(),{C,P,day}=f,id=question(f,'listen');
  C.record(id,'listen',false,{verified:true});
  f.advance(day);
  assert.equal(P.weak('N5').skill,'listen');
  C.configure(null,'daily',10,true);
  assert.equal(P.weak('N5'),null);
  C.configure(null,'daily',10,false);
  assert.equal(P.weak('N5').id,id);
}
{
  const f=fresh(),{C,P,day}=f,id='k:あ';
  C.record(id,'kana',false);
  f.advance(day);
  assert.equal(P.weak('S0',{hira:['い']}),null);
  assert.equal(P.weak('S0',{hira:['あ']}).id,id);
  for(let i=0;i<5;i++)C.record(id,'kana',true);
  const v=C.evidence(id,'kana');
  assert.deepEqual([v.n,v.right,v.run,v.due],[6,5,1,f.now+day]);
  assert.equal(P.weak('S0'),null);
  console.log('S0 kana',v.n,v.right,v.run);
}
{
  const f=fresh(),{C,day}=f,id=question(f,'meaning');
  const start=new Date(f.now).setHours(23,59,0,0);
  f.advance(start-f.now);
  C.record(id,'meaning',true);
  const v=C.evidence(id,'meaning');
  for(const elapsed of [2*60000,3*hour,6*hour-1,6*hour]){
    f.advance(start+elapsed-f.now);
    C.record(id,'meaning',true);
    assert.equal(v.last,f.now);
    assert.equal(v.run,elapsed<6*hour?1:2);
    assert.equal(v.due,elapsed<6*hour?start+day:f.now+3*day);
  }
  assert.equal(f.state.practiceLog.length,2);
  console.log('midnight hours', (v.promotedAt-start)/hour,'run',v.run);
}
{
  const f=fresh(),{C,P,YQ,day}=f,ws=YQ.WordPlan.members('N2').slice(22,26);
  assert.equal(ws.length,4);
  for(let i=0;i<4;i++){
    if(i)f.advance(day);
    for(const w of ws)C.word(w,'spell',true);
  }
  const v=C.evidence(YQ.WordPlan.id(ws[3]),'spell');
  assert.equal(P.tune('spell').factor,1.1);
  assert.deepEqual([v.run,v.due-f.now],[4,Math.round(14*day*1.1)]);
  console.log('tuned days',(v.due-f.now)/day);
}
{
  const f=fresh(),{C,P,day}=f,id=question(f,'spell');
  C.record(id,'spell',false);
  f.advance(day);
  C.record(id,'recall',true);
  const today=C.day();
  delete today.skipped;
  assert(C.valid(C.prefs()));
  assert.equal(P.weak('N5'),null);
  f.advance(day);
  assert.equal(P.weak('N5').id,id);
  C.record(id,'spell',true);
  const v=C.evidence(id,'spell');
  delete v.promotedAt;
  assert(C.valid(C.prefs()));
  f.advance(hour);
  C.record(id,'spell',true);
  assert.equal(v.run,1);
  f.advance(day);
  C.record(id,'spell',true);
  assert.equal(v.run,2);
  const raw=JSON.parse(f.data.yq_coach_v1);
  assert.equal(raw.v,1);
  assert(C.valid(raw));
  for(const bad of [null,-1,1.5,'1',v.last+1]){
    raw.items[id].spell.promotedAt=bad;
    assert(!C.valid(raw));
  }
  for(const bad of [null,[],true,{bad:true},{[id]:false},{[id]:'yes'}]){
    assert(!C.valid({...C.prefs(),day:{...C.day(),skipped:bad}}));
  }
  console.log('legacy version',raw.v,'run',v.run);
}
{
  const f=fresh(),{C,day}=f,id=question(f,'spell');
  const start=new Date(f.now).setHours(23,55,0,0);
  f.advance(start-f.now);
  C.record(id,'spell',true);
  f.advance(60000);
  C.record(id,'spell',false);
  f.advance(60000);
  C.record(id,'spell',false);
  const v=C.evidence(id,'spell'),due=f.now+ten,trend=.35*.65+.35;
  assert.deepEqual([v.run,v.due,v.trend],[0,due,trend]);
  for(const elapsed of [4*60000,20*60000,6*hour-1]){
    f.advance(start+elapsed-f.now);
    C.record(id,'spell',true);
    assert.deepEqual([v.run,v.due,v.trend],[0,due,trend]);
  }
  f.advance(1);
  C.record(id,'spell',true);
  assert.deepEqual([v.run,v.due,v.trend],[1,f.now+day,trend*.65]);
}

// Equal dates, skill, trend and lesson bonuses. Insert the corrected item first.
{
  const f=fresh(),{C,P,day}=f,a='k:あ',b='k:い';
  C.record(a,'kana',false);
  C.record(b,'kana',false);
  const v=C.evidence(a,'kana'),other=C.evidence(b,'kana');
  f.advance(60000);
  C.record(a,'kana',true);
  assert.deepEqual([v.corrected,v.n,v.right,v.run,v.due,v.trend],[true,2,1,0,other.due,other.trend]);
  assert.equal(other.corrected,undefined);
  assert.equal(C.day().answers,3);
  assert.equal(f.state.practiceLog.length,2);
  assert(f.state.practiceLog.every(x=>!x.ok));
  const raw=JSON.parse(f.data.yq_coach_v1),saved=raw.items[a].kana;
  assert.equal(saved.corrected,true);
  assert(C.valid(raw));
  saved.corrected=false;
  assert(C.valid(raw));
  delete saved.corrected;
  assert(C.valid(raw));
  for(const bad of [null,0,1,'true',[],{}]){
    saved.corrected=bad;
    assert(!C.valid(raw));
  }
  f.advance(day);
  assert.equal(P.weak('S0').id,b);
  C.skip(b);
  assert.equal(P.weak('S0').id,a);
  C.record(a,'kana',false);
  assert.equal(v.corrected,undefined);
  assert.equal(v.due,f.now+ten);
  C.record(a,'kana',true);
  assert.equal(v.corrected,true);
  assert.equal(v.run,0);
  f.advance(day);
  C.record(a,'kana',true);
  assert.equal(v.corrected,undefined);
  assert.equal(v.run,1);
  assert.equal(v.due,f.now+day);
  assert.equal(JSON.parse(f.data.yq_coach_v1).items[a].kana.corrected,undefined);
  console.log('kana priority',b,'then',a,'promoted run',v.run);
}
// Three extra overdue days outweigh the temporary correction penalty.
{
  const f=fresh(),{C,P,day}=f,a='k:あ',b='k:い';
  C.record(a,'kana',false);
  C.record(a,'kana',true);
  f.advance(3*day);
  C.record(b,'kana',false);
  f.advance(day);
  assert.equal(P.weak('S0').id,a);
}
// Same competition as the daily meaning retries versus an unresolved spelling miss.
{
  const f=fresh(),{C,P,day}=f,list=P.diagnostic('N5');
  const a=list.find(q=>q.skill==='meaning').id,b=list.find(q=>q.skill==='spell').id;
  C.record(a,'meaning',false);
  C.record(a,'meaning',true);
  C.record(a,'recall',true);
  C.record(b,'spell',false);
  f.advance(day);
  assert.equal(P.weak('N5').id,b);
  C.skip(b);
  assert.equal(P.weak('N5').id,a);
  assert.equal(P.weak('N5').skill,'meaning');
}

// Hint folding follows immediate answers while scheduling follows spaced evidence.
for(const [id,skill] of [['s:foundation:s0-01','kana'],['s:foundation:l07','use']]){
  const f=fresh(),{C,day}=f;
  const answer=ok=>C.record(id,skill,ok);
  answer(true);
  const v=C.evidence(id,skill),start=f.now;
  assert.deepEqual([v.hintRun,v.run,v.due],[1,1,start+day]);
  f.advance(60000);
  answer(true);
  assert.deepEqual([v.hintRun,v.run,v.due],[2,1,start+day]);
  answer(true);
  assert.equal(v.hintRun,2);
  answer(false);
  const due=f.now+ten;
  assert.deepEqual([v.hintRun,v.run,v.due,v.trend],[0,0,due,.35]);
  answer(true);
  assert.equal(v.hintRun,1);
  answer(true);
  assert.deepEqual([v.hintRun,v.run,v.due,v.trend,v.corrected],[2,0,due,.35,true]);
  assert.deepEqual([v.n,v.right,C.day().answers],[6,5,6]);
  const saved=JSON.parse(f.data.yq_coach_v1);
  assert(C.valid(saved));
  assert.equal(saved.items[id][skill].hintRun,2);
  for(const bad of [-1,3,1.5,true,null,'2']){
    saved.items[id][skill].hintRun=bad;
    assert(!C.valid(saved));
  }
  delete saved.items[id][skill].hintRun;
  assert(C.valid(saved));
  f.advance(day);
  answer(true);
  assert.deepEqual([v.hintRun,v.run,v.due],[2,1,f.now+day]);
  delete v.hintRun;
  answer(true);
  assert.deepEqual([v.hintRun,v.run],[2,1]);
  delete v.hintRun;
  answer(false);
  assert.deepEqual([v.hintRun,v.run],[0,0]);
  console.log(id,'attempts',v.n,'hint/run after miss',v.hintRun,v.run);
}
{
  const f=fresh(),{C}=f,id='s:atlas4:v3-read-025';
  C.record(id,'use',false);
  const v=C.evidence(id,'use'),due=v.due;
  f.advance(ten+1);
  C.record(id,'use',true);
  assert.deepEqual([v.corrected,v.run,v.due,v.hintRun],[true,0,due,undefined]);
  assert(C.valid(C.prefs()));
  const saved=JSON.parse(f.data.yq_coach_v1);
  saved.items[id].use.hintRun=1;
  assert(!C.valid(saved));
}
