'use strict';
// Host runs this after merging Android sources. No simulated completion flags in the course flow.
const assert=require('node:assert/strict');
const file=require.resolve('./learning-fixture.cjs');
function fresh(){
  delete require.cache[file];
  const f=require(file);
  f.YQ.go=f.navigate;
  return f;
}
const el=v=>({getAttribute:()=>String(v)});
function active(f,ms){
  while(ms>0){
    const dt=Math.min(ms,30000);f.advance(dt);ms-=dt;
    f.emit('pointerdown');
  }
}
function press(f,cmd,twice=false){
  const m=f.html.match(new RegExp('data-v="(\\d+:'+cmd+')"'));
  assert(m,cmd+' '+f.html.slice(-250));f.actions.peStep(el(m[1]));
  if(twice)f.actions.peStep(el(m[1]));
}
function decision(f,name){
  const m=f.html.match(new RegExp('data-act="'+name+'" data-v="(\\d+)"'));
  assert(m);f.actions[name](el(m[1]));f.actions[name](el(m[1]));
}
function gw(f,cmd){
  const m=f.routes['/guided']().match(new RegExp('data-v="(\\d+:'+cmd+')"'));
  assert(m,cmd);f.actions.gwStep(el(m[1]));f.actions.gwStep(el(m[1]));
}
{
  const f=fresh(),D=f.YQ.Daily;
  f.C.configure(null,'daily',5,true);f.home();f.actions.opStudy();
  active(f,303000);gw(f,'exit');
  assert.doesNotMatch(f.home(),/今日目标已完成/);
  assert.equal(D.info().activeMs,303000);assert(!D.info().done);
  assert.equal(f.state.dailyLoop.last,0);assert(f.state.dailyLoop.pre);
  f.advance(f.day);D.info();assert.equal(f.state.dailyLoop.pre,'');
}
{
  const f=fresh(),D=f.YQ.Daily;
  f.home();f.actions.opStudy();
  for(const cmd of ['next','next','show','ok','exit'])gw(f,cmd);
  assert.equal(D.info().activeMs,0);assert.equal(f.state.dailyLoop.groups,0);
  assert.equal(JSON.parse(f.data['yakiquiz.state.v1']).dailyLoop.last,f.state.dailyLoop.day);
  f.advance(3*f.day);assert(D.info().returning&&D.info().easy);
  f.home();f.actions.opStudy();assert.match(f.html,/看词辨义/);assert.match(f.html,/猫/);
  assert.match(f.html,/1 \/ 1/);
}
for(const minutes of [5,10,20,30]){
  const f=fresh(),{YQ,C,state,actions}=f,D=YQ.Daily;
  assert(C.configure(null,'reading',minutes,true));
  assert.equal(D.info().notice,'new');
  D.begin();active(f,minutes*30000);D.stop();D.stop();
  f.advance(600000);assert.equal(D.info().activeMs,minutes*30000);
  D.begin();active(f,minutes*30000-1);assert(!D.info().done);
  f.advance(1);assert.equal(D.info().activeMs,minutes*60000);assert(!D.info().done);assert.equal(f.html,'');
  const before=JSON.stringify([state.stats,state.lessons,state.practiceLog,C.prefs().items]);
  const page=D.checkpoint('练过 <猫> & 犬');
  assert(D.info().done);assert.match(page,/今日目标已完成/);assert.match(page,/&lt;猫&gt; &amp; 犬/);
  assert.equal(D.checkpoint('重绘'),page);assert.equal(state.dailyLoop.groups,1);
  for(const v of ['hard','ok','easy','hard'])actions.dailyFeedback(el(v));
  assert(D.info().easy);assert.equal(JSON.stringify([state.stats,state.lessons,state.practiceLog,C.prefs().items]),before);
  active(f,90000);assert.equal(D.info().activeMs,minutes*60000);
  D.begin();active(f,2000);assert.doesNotMatch(D.checkpoint('再练一次'),/今日目标已完成/);
  assert(C.configure(null,'listening',5,false));assert.equal(D.info().activeMs,minutes*60000+2000);
  const stored=JSON.parse(f.data['yakiquiz.state.v1']).dailyLoop;
  assert(D.valid(stored));state.dailyLoop=stored;assert(D.info().done);
  C.configure(null,'reading',minutes,true);assert(D.info().done);
  D.begin();assert.doesNotMatch(D.checkpoint('重进'),/今日目标已完成/);
  for(const bad of [{ms:-1},{ms:1.5},{last:NaN},{softDay:-1},{v:2},{feedback:'pass'},{seen:1},{pre:'<x>'}]){
    assert(!D.valid({...state.dailyLoop,...bad}));
  }
}
{
  const f=fresh(),D=f.YQ.Daily;
  f.ctx.YQ_MIGRATION={legacy:true};assert.equal(D.info().notice,'upgrade');D.dismiss();assert.equal(D.info().notice,'');
  f.advance(90000);assert.equal(D.info().activeMs,0);
  D.begin();f.advance(2000);f.visibility(true);f.advance(600000);f.emit('pointerdown');f.visibility(false);
  assert.equal(D.info().activeMs,2000);
  f.advance(3000);f.emit('blur','window');f.advance(600000);f.emit('focus','window');
  assert.equal(D.info().activeMs,5000);
  f.advance(120000);assert.equal(D.info().activeMs,50000);
  f.emit('input');f.advance(1000);f.shiftWall(3600000);assert.equal(D.info().activeMs,51000);
  f.emit('pagehide','window');f.advance(90000);f.emit('pageshow','window');
  f.advance(1000);f.navigate('/growth');active(f,60000);assert.equal(D.info().activeMs,52000);
  f.advance(new Date(f.now).setHours(23,59,50,0)-f.now);
  D.begin();f.advance(15000);D.stop();assert.equal(D.info().activeMs,5000);
  assert.equal(f.state.dailyLoop.previousMs,62000);
  assert.equal(JSON.parse(f.data['yakiquiz.state.v1']).dailyLoop.ms,5000);
  assert.equal(f.state.dailyLoop.last,0,'idle time alone cannot establish an activity date');
  D.begin();f.C.record('k:あ','kana',true);D.stop();
  f.advance(2*f.day);assert(!D.info().returning);f.advance(f.day);assert(D.info().returning&&D.info().easy);
  assert.equal(D.info().activeMs,0);assert.equal(f.YQ.Personal.tune('listen').factor,1);
  assert.match(f.YQ.Personal.advice('N5'),/样本不足/);
  f.state.settings.fixedPractice=true;assert(!D.info().easy);
}
{
  const f=fresh(),{YQ,actions,state,ctx,data,routes}=f,D=YQ.Daily;
  f.home();actions.opStudy();actions.opStudy();
  assert.equal(YQ.current().name,'/guided');assert.match(routes['/guided'](),/猫/);
  active(f,7000);
  function guided(cmd){
    const m=routes['/guided']().match(new RegExp('data-v="(\\d+:'+cmd+')"'));
    assert(m,cmd);actions.gwStep(el(m[1]));actions.gwStep(el(m[1]));
  }
  guided('next');assert.match(routes['/guided'](),/犬|狗/);guided('next');
  guided('show');guided('ok');guided('show');guided('ok');
  let h=routes['/guided']();if(/:finish"/.test(h)){guided('finish');h=routes['/guided']();}
  assert.match(h,/dailyFeedback/);assert.equal(state.stats.answered,0);
  active(f,65000);assert.equal(D.info().activeMs,7000);
  f.navigate('/home');f.home();actions.opStudy();
  assert.equal(YQ.current().name,'/kana-drill');assert.equal(YQ.campaignKanaRow().id,'s0-01');
  assert(!data['yq_unit_kana_s0-01']);assert(!ctx.YQ_QUIZ.session());
  f.navigate('/home');f.home();
  D.start('S0',{id:'s0-01'},{kind:'flick',no:2},false,()=>assert.fail('expected independent Foundation'));
  assert.equal(YQ.current().name,'/foundation');assert.match(routes['/foundation'](),/从两个音开始/);
}
{
  const f=fresh(),{C,YQ,ctx,actions,state,data}=f,D=YQ.Daily;
  assert(C.configure('N5','daily',5,true));
  f.home();f.enterCourse();
  const l=ctx.YQ_LESSONS.find(x=>x.lv==='N5');
  assert.equal(YQ.current().params.id,l.i);
  const page=()=>f.routes['/lesson/:id']({id:l.i}).html;
  assert.match(page(),/data-card="intro"/);
  const micro=ctx.startLesson(l);
  while(micro.deck[micro.index].type!=='check'){
    assert(micro.index<micro.deck.length-1);actions.lessonCardGo(el(1));
  }
  assert.match(page(),/lessonCheckPick/);
  const q=micro.deck[micro.index].checks.find(x=>x.point);assert(q);
  active(f,300000);assert.doesNotMatch(f.html,/今日目标已完成/);
  const pick={getAttribute:k=>k==='data-cid'?q.id:String(q.answer)};
  actions.lessonCheckPick(pick);actions.lessonCheckPick(pick);
  assert.equal(C.evidence(q.point,'use').n,1);assert.equal(state.stats.answered,1);
  assert.match(f.html,/今日目标已完成/);assert(!state.lessons[l.i]);
  active(f,60000);assert.equal(D.info().activeMs,300000);
  decision(f,'dailyContinue');active(f,5000);assert.equal(D.info().activeMs,305000);
  actions.lessonCardGo(el(1));assert.match(page(),/lessonMicroComplete/);
  actions.lessonMicroComplete();actions.lessonMicroComplete();assert.equal(YQ.current().name,'/lesson/:id');
  assert(state.lessons[l.i]);assert.equal(data['yq_unit_lesson_'+l.i],'1');
  assert.match(f.html,/dailyFeedback/);assert.doesNotMatch(f.html,/今日目标已完成/);
  decision(f,'dailyRest');assert(!data['yq_unit_words_'+l.i]);assert(!data['yq_unit_quiz_'+l.i]);
  assert.equal(state.stats.answered,1);assert.equal(YQ.current().name,'/home');
}
{
  const f=fresh(),{YQ,C,ctx,data}=f,D=YQ.Daily;
  D.begin();active(f,1500);
  let writes=0;D.defer('old-course',()=>{writes++;return true;});
  ctx.YQ_MIGRATION={leaving:true};
  data['yakiquiz.state.v1']='new progress';data.yq_coach_v1='new preferences';
  f.emit('pagehide','window');f.visibility(true);f.actions.dailyRetry();
  assert.equal(D.commit(),false);assert.equal(C.configure(null,'daily',10,true),false);
  assert.equal(data['yakiquiz.state.v1'],'new progress');assert.equal(data.yq_coach_v1,'new preferences');
  assert.equal(writes,0,'pending writes must never affect a newly restored archive');
}
{
  const f=fresh(),D=f.YQ.Daily;
  f.C.configure(null,'daily',5,true);
  D.begin();active(f,300000);assert(D.boundary('反馈中',D.stop));
  f.YQ.closeSheet();active(f,60000);assert.equal(D.info().activeMs,300000);
  let moved=0;D.begin();assert(D.boundary('课中',()=>moved++,true));
  f.YQ.closeSheet();active(f,500);assert.equal(moved,0);assert.equal(D.info().activeMs,300500);
}
{
  const f=fresh(),{YQ,C}=f,D=YQ.Daily,P=YQ.Personal;
  C.configure('N5','work',10,true);
  const word=P.diagnostic('N5').find(q=>q.skill==='spell');
  D.begin();C.record(word.id,'spell',false);D.stop();f.advance(3*f.day);
  assert(D.info().returning);assert.equal(P.weak('N5',null,true).skill,'spell');
  const open=id=>D.start('N5',{id,words:[]},{kind:'lesson',no:1},false,()=>assert.fail('expected one primer'));
  open('l06');assert.match(f.html,/看词辨义/);press(f,'exit');
  open('l07');assert.match(f.html,/检查拼写/);press(f,'exit');
}
async function flow(){
  const f=fresh(),{C,YQ,ctx,actions,state,data}=f,D=YQ.Daily;
  C.configure('N5','reading',5,true);
  const l=ctx.YQ_LESSONS.find(x=>x.lv==='N5'&&YQ.Knowledge.practice(x).length>=2);
  // Enter a real course via its launcher, exit after a single locked answer, then replay to mastery.
  YQ.launchStudyNode('lesson',l.i,l.i);ctx.startLesson(l);actions.lessonMicroComplete();
  decision(f,'dailyRest');f.home();
  YQ.launchStudyNode('quiz',l.i,l.i);
  const sess=()=>ctx.YQ_QUIZ.session();
  assert(sess().daily);assert.equal(sess().originSpec.unitId,l.i);
  const q=sess().questions[0],save=YQ.save;
  active(f,300000);YQ.save=()=>false;
  actions.quizSelect(el(q.answer));actions.quizSelect(el(q.answer));
  assert.equal(C.evidence(q.point,'use').n,1);assert.match(f.html,/今日目标已完成/);
  actions.quizSubmit();assert(!sess().result);assert(!data['yq_unit_quiz_'+l.i]);
  YQ.save=save;actions.dailyRetry();actions.dailyRetry();
  assert.equal(JSON.parse(data['yakiquiz.state.v1']).stats.answered,1);
  decision(f,'dailyRest');f.home();assert(!data['yq_unit_quiz_'+l.i]);
  assert.equal(state.stats.answered,1);assert.equal(state.history.length,0);
  YQ.launchStudyNode('quiz',l.i,l.i);
  const qs=sess().questions.slice();
  for(const [i,item] of qs.entries()){
    actions.quizSelect(el(item.answer));if(i<qs.length-1)actions.quizNext();
  }
  actions.quizSubmit();actions.quizSubmit();
  assert.equal(data['yq_unit_quiz_'+l.i],'1');assert(!data['yq_unit_words_'+l.i]);
  assert.equal(state.stats.answered,1+qs.filter(x=>!x.recall).length);
  assert.match(sess().dailySummary,/dailyFeedback/);
  const ms=D.info().activeMs;active(f,80000);assert.equal(D.info().activeMs,ms);
}

async function goals(){
  const f=fresh(),{C,YQ,ctx,state,actions}=f,D=YQ.Daily,P=YQ.Personal;
  const learned=ctx.YQ_LESSONS.filter(x=>x.lv==='N5').slice(0,3);
  learned.forEach(l=>state.lessons[l.i]=1);
  YQ.speak=()=>Promise.resolve(false);
  const unit={id:'l09',words:[]},node={kind:'lesson',no:1};
  const displayed={};
  for(const [goal,skill] of [['reading','meaning'],['listening','listen'],['exam','use'],['work','spell']]){
    C.configure(null,goal,10,false);
    const q=P.target('N5',goal);assert(q);assert.equal(q.skill,skill);
    displayed[goal]=q.head;
    if(goal==='exam')assert(learned.some(l=>YQ.Knowledge.practice(l).some(a=>a.point===q.id)));
  }
  assert(new Set(Object.values(displayed)).size>=3);
  C.configure('N5','listening',10,false);
  D.start('N5',unit,node,false,()=>assert.fail('rest must not resume'));
  assert.match(f.html,/听读音，选词义/);assert.doesNotMatch(f.html,/fd-choice/);
  active(f,2000);press(f,'play');await new Promise(setImmediate);
  assert.match(f.html,/未能完成播放/);assert.doesNotMatch(f.html,/fd-choice/);assert.equal(C.day().answers,0);
  YQ.speak=()=>Promise.resolve(true);press(f,'play');await new Promise(setImmediate);
  assert.match(f.html,/fd-choice/);press(f,'0',true);assert.equal(C.day().answers,1);
  assert.equal(state.practiceLog[0].s,'listen');assert.match(f.html,/dailyFeedback/);
  active(f,70000);assert.equal(D.info().activeMs,2000);
  press(f,'exit');C.configure(null,'reading',20,true);assert.equal(P.target('N5','listening'),null);
  assert.equal(state.practiceLog.length,1);assert.equal(D.info().activeMs,2000);
  let calls=0;D.start('N5',unit,node,false,()=>calls++);D.start('N5',unit,node,false,()=>calls++);
  assert.equal(calls,1);D.stop();
  f.advance(3*f.day);assert(D.info().returning);
  D.start('N5',unit,node,false,()=>assert.fail('expected familiar practice'));
  assert.match(f.html,/看词辨义/);assert.doesNotMatch(f.html,/播放读音/);press(f,'exit');
}
{
  const f=fresh(),{YQ,C,day,state}=f,D=YQ.Daily,P=YQ.Personal;
  const w=P.diagnostic('N5').find(q=>q.skill==='listen'),id=w.id;
  YQ.speak=()=>Promise.resolve(true);C.configure(null,'listening',10,false);
  C.record(id,'listen',false,{verified:true});C.record(id,'meaning',true);
  const v=C.evidence(id,'listen');assert.equal(v.run,0);
  // The same-day guard still applies. A future due time crossing invalidates a cached empty pool.
  f.advance(day);v.due=f.now+30;assert.equal(P.weak('N5',null,true),null);
  f.advance(30);assert.equal(P.weak('N5',null,true).skill,'listen');
  C.configure(null,'reading',10,true);assert.equal(P.weak('N5',null,true),null);
  C.configure(null,'listening',10,false);assert.equal(P.weak('N5',null,true).id,id);
  C.record(id,'listen',true,{verified:true});assert.equal(P.weak('N5',null,true),null);
  D.begin();C.record('k:あ','kana',false);C.record('k:い','kana',false);
  assert(D.info().easy);assert.equal(YQ.WordPlan.pick('S0',null,false).items.length,1);
  state.settings.fixedPractice=true;assert.equal(YQ.WordPlan.pick('S0',null,false).items.length,2);
}
{
  const f=fresh(),{YQ,C,ctx,actions,S}=f,D=YQ.Daily;
  C.configure('N5','reading',10,true);
  for(const w of YQ.WordPlan.members('N5').slice(0,4))S.rate(YQ.WordPlan.id(w),1,w);
  f.advance(f.day);
  let resumes=0;
  D.start('N5',{id:'l06',words:[]},{kind:'lesson',no:1},false,()=>resumes++);
  const s=ctx.YQ_QUIZ.session();assert(s.adaptive);assert.equal(s.adaptive.limit,1);
  actions.quizSelect(el(s.questions[0].answer));actions.quizSelect(el(s.questions[0].answer));
  assert.equal(s.questions.length,1);assert.match(s.dailyReview,/dailyFeedback/);
  assert.equal(C.day().answers,1);actions.quizSubmit();assert.equal(resumes,1);
}
flow().then(goals).then(()=>console.log('OK daily clock, single warm-up, verified goals, real lesson and quiz gates'))
  .catch(err=>{console.error(err);process.exitCode=1;});
