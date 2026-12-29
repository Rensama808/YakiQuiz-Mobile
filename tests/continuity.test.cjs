'use strict';
// Exercise real storage transitions and the actual launchers, not replacement algorithms.
const assert = require('node:assert/strict');
const fixture = require.resolve('./learning-fixture.cjs');
function fresh() {
  delete require.cache[fixture];
  const f = require(fixture);
  f.YQ.go = f.navigate;
  f.YQ.toast = () => {};
  f.YQ.todayCount = () => f.state.stats.answered || 0;
  f.ctx.navigator = {};
  f.ctx.location.href = 'file:///offline/index.html#/home';
  f.ctx.history = {replaceState(){}};
  f.ctx.clearInterval = f.ctx.removeEventListener = f.ctx.document.removeEventListener = () => {};
  f.ctx.document.querySelectorAll = () => [];
  f.ctx.setInterval = () => 1;
  return f;
}
function refuse(f, keys, silent) {
  const ls = f.ctx.localStorage, set = ls.setItem;
  ls.setItem = (k,v) => {
    if (!keys.includes(k)) return set(k,v);
    if (!silent) throw Error('quota');
  };
  return () => {ls.setItem = set;};
}
for (const silent of [true,false]) {
  const f = fresh(), {C,K,YQ,ctx,data,actions} = f, D = YQ.Daily, R = YQ.Recall;
  const point = K.practice(ctx.YQ_LESSONS.find(l=>l.lv==='N5'))[0].point;
  assert(C.configure('S0','daily',5,false));
  const keys = ['yq_coach_v1','yq_progress_v1','yq_points_v1','yq_interleave_v1','yq_s0_sent_v1'];
  const allow = refuse(f,keys,silent);
  assert.equal(C.configure('N3','work',20,true),false);
  assert.equal(C.configure('N4','reading',30,true),false);
  K.evidence(point,false); K.evidence(point,true);
  R.starterWord('v:猫|ねこ'); R.starterWord('v:犬|いぬ');
  assert.equal(YQ.Progress.toggleS0Sentence(0).count,1);
  assert.equal(YQ.Progress.toggleS0Sentence(1).count,2);
  assert.equal(D.commit(),false);
  actions.backupSave();assert(!f.file);
  allow(); actions.backupSave();assert(f.file);
  const exported = ctx.YQ_ARCHIVE.unpack(f.file);
  assert.equal(JSON.parse(exported.yq_progress_v1).startStage,'N4');
  const coach = JSON.parse(exported.yq_coach_v1);
  assert.deepEqual([coach.goal,coach.minutes,coach.quiet],['reading',30,true]);
  const v = JSON.parse(exported.yq_points_v1)[point];
  assert.deepEqual([v.right,v.wrong,v.missed],[1,1,false]);
  assert.equal(Object.keys(JSON.parse(exported.yq_interleave_v1).starter).length,2);
  assert.equal(Object.keys(JSON.parse(exported.yq_s0_sent_v1).done).length,2);
  assert.equal(ctx.YQ_ARCHIVE.hasPending(),false);
  assert.equal(JSON.parse(data.yq_progress_v1).startStage,'N4');
  console.log('OK latest value + export after',silent?'silent refusal':'quota');
}
{
  const f = fresh(), {ctx,C,YQ,data,state,run} = f;
  run('js/kana_drills');
  ctx.YQ_MIGRATION={ok:true,legacy:false};
  C.configure(null,'media',30,true);
  const basic='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  const letters=basic+Array.from(basic.slice(0,19),c=>String.fromCharCode(c.charCodeAt(0)+96)).join('');
  assert.equal(new Set(letters).size,65);
  for (const ch of letters) YQ.KanaDrills.recordResult(ch,true);
  const release=refuse(f,['yq_kana_stats_v1'],false);
  YQ.KanaDrills.recordResult('あ',false); release();
  YQ.KanaDrills.recordResult('あ',true);
  assert(YQ.Daily.commit());
  assert.equal(JSON.parse(data.yq_kana_stats_v1).totalAnswered,67);
  assert.equal(JSON.parse(data.yq_kana_stats_v1).items['あ'].wrong,1);
  const read=ctx.localStorage.getItem;
  ctx.localStorage.getItem=k=>{if(k==='yq_kana_stats_v1')throw Error('intermittent');return read(k);};
  assert.equal(YQ.KanaDrills.getStats().totalAnswered,67);ctx.localStorage.getItem=read;
  assert(!data.yq_progress_v1);
  run('js/progress');
  assert.equal(YQ.Progress.stageComplete('S0'),false);
  assert.equal(YQ.Progress.getSnapshot().activeStage,'S0');
  assert(!Object.keys(data).some(k=>k.startsWith('yq_unit_')));
  ctx.YQ_MIGRATION.legacy=true;
  run('js/progress');assert.equal(YQ.Progress.getSnapshot().activeStage,'S0');
  delete state.dailyLoop;delete state.foundation;
  run('js/progress');assert.equal(YQ.Progress.getProfile().startStage,'N5','real pre-route learner');
  console.log('OK 67 kana results across failed write; only old routes inherit 70%');
}
for(const later of [false,true]){
  const f=fresh(),{YQ,actions,data}=f,key='yq_unit_kana_s0-01';
  YQ.launchStudyNode('kana','s0-01');assert(YQ.dailyCampaign('kana'));
  const allow=refuse(f,[key],true);
  assert.equal(YQ.completeCampaignNode(key),false);
  actions.backupSave();assert(!f.file);assert(!data[key]);
  if(later){YQ.cancelCampaignNode();YQ.launchStudyNode('kana','s0-01');}
  allow();actions.backupSave();assert.equal(JSON.parse(f.file).data[key],'1');
  assert.equal(YQ.dailyCampaign('kana'),later);
  actions.dailyRetry();assert.equal(YQ.dailyCampaign('kana'),later);
  console.log('OK campaign retry retains only subsequent visit:',later);
}
{
  const f=fresh(),{YQ,C,ctx,K,data}=f;
  const point=K.practice(ctx.YQ_LESSONS.find(l=>l.lv==='N5'))[0].point;
  const allow=refuse(f,['yq_points_v1','yq_progress_v1'],false);
  K.evidence(point,true); C.configure('N3','daily',10,false);allow();
  ctx.YQ_MIGRATION={leaving:true};
  const snapshot=JSON.stringify(data);
  K.evidence(point,false);YQ.Recall.starterWord('v:犬|いぬ');YQ.Progress.toggleS0Sentence(0);
  f.actions.dailyRetry(); f.emit('pagehide','window');assert(!YQ.Daily.commit());
  assert.equal(JSON.stringify(data),snapshot);
  console.log('OK pagehide and pending retries cannot overwrite restored data');
}
{
  const f=fresh(),{YQ,C,state}=f,id='k:あ';
  C.record(id,'kana',true,{assisted:true});assert(!C.evidence(id,'kana'));
  const start=new Date(f.now).setHours(23,59,0,0); f.advance(start-f.now);
  C.record(id,'kana',false);const v=C.evidence(id,'kana'),due=v.due;
  f.advance(12*60000);C.record(id,'kana',true);assert.deepEqual([v.run,v.due],[0,due]);
  f.advance(6*3600000);C.record(id,'kana',true);assert.equal(v.run,1);
  assert.equal(state.practiceLog.length,2);
  C.configure(null,'daily',5,true);const D=YQ.Daily;D.begin();
  for(let i=0;i<10;i++){f.advance(30000);f.emit('pointerdown');}
  D.stop();assert.equal(D.info().done,false);
  assert.match(f.routes['/daily'](),/今天已学 5 \/ 5 分钟/);
  assert.doesNotMatch(f.routes['/daily'](),/已完成|断签保护已开启|今日剩余/);
  D.begin();D.checkpoint('练过假名');assert.match(f.routes['/daily'](),/今日目标已完成/);
  console.log('OK first miss just before midnight; one clock and one goal');
}
{
  const f = fresh(), {ctx,YQ,state,actions,data,run}=f, toast=[];
  data.yq_points_v1=JSON.stringify({'s:l06:0':{right:'2'}});
  run('js/knowledge');YQ.Knowledge.evidence('s:l06:0',false);
  assert.equal(JSON.parse(data.yq_points_v1)['s:l06:0'].wrong,1);
  const q=ctx.YQ_DATA.questions.find(q=>!q.oa&&q.a!=null);
  const answer=Array.isArray(q.a)?q.a[0]:q.a;
  let showed;ctx.YQ_QUIZ.showHistory=result=>{showed=result;};YQ.toast=text=>toast.push(text);
  const h={id:'old',total:2,correct:1};state.history.push(h);
  const open=()=>actions.openHistory({getAttribute:()=>h.id});
  open();assert(!showed);assert.match(toast.pop(),/数据缺失/);
  h.qids=['vanished-question',q.i];h.answers=[-1,answer];open();
  assert.equal(showed.details.length,1);assert.equal(showed.details[0].ok,true);
  assert.equal(showed.total,2);assert.equal(showed.correct,1);
  console.log('OK partial old knowledge records and missing question IDs');
}
{
  // Exercise actual tile checks and feedback in the fixture; expose handlers only in this VM.
  function drill(mode) {
    const f=fresh(),{ctx,YQ,C,vm,src}=f;
    const code=src('js/word_drills').replace('  YQ.WordDrills = {', `
      global.testDrill={read:()=>session, draw:renderTiles, place:placeTile, retry:retryTiles, remove:unslot,
        next:nextWord, hint:hintFirstMora, audio:hintAudio, reveal:revealTiles, speak:speakWord,
        page:renderPage, again:againDeck, retryGroup:retryMissed,
        pick:pickQuickChoice, check:checkQuickSpell, quick:renderQuick, summary:renderSummary};
      YQ.WordDrills = {`);
    vm.runInContext(code,ctx,{timeout:2000});
    YQ.speak=()=>Promise.resolve(false);
    C.configure('N5','work',10,mode!=='quick');
    if(mode==='quick')f.navigate('/word-drill?mode=quick&level=N5');
    else YQ.launchStudyNode('words','l06','l06');
    f.routes['/word-drill']();
    const p=ctx.testDrill, s=p.read();assert.equal(s.mode,mode);
    const w=s.words[0], id=YQ.WordPlan.id(w);
    function solve(){
      const t=mode==='quick'?s.quick.spell:s.tiles;
      t.target.forEach((_,i)=>p.place('t'+i));
      if(mode==='quick')p.check();
      assert(t.correct);
    }
    return {f,s,p,id,w,solve};
  }
  for(const hint of ['hint','audio']){
    const {f,s,p,id,w,solve}=drill('tiles');
    f.S.rate(id,3,w);const before=JSON.stringify(f.S.getCard(id));
    p[hint]({classList:{}});solve();
    assert.equal(f.C.evidence(id,'spell'),undefined);
    assert.equal(JSON.stringify(f.S.getCard(id)),before);
    assert(!f.state.stats.answered);assert.equal(s.stats.firstTry,0);
    assert.match(p.draw(),/独立拼写/);
  }
  {
    const {p,s,f,id,solve}=drill('tiles');
    const t=s.tiles, size=t.target.length;
    const wrong=t.bank.find(x=>x.mora!==t.target[0]);assert(wrong);
    const ids=[wrong.id,...t.bank.filter(x=>x!==wrong).slice(0,size-1).map(x=>x.id)];
    ids.forEach(p.place);assert(!t.correct);assert.equal(f.C.evidence(id,'spell').n,1);
    const v=JSON.stringify(f.S.getCard(id));assert.equal(f.S.getCard(id).due,f.now+600000);
    p.retry();ids.forEach((_,i)=>p.remove(i));solve();
    assert.equal(JSON.stringify(f.S.getCard(id)),v);
    assert.equal(f.C.evidence(id,'spell').n,1);assert.equal(s.stats.graded,1);
    assert.deepEqual([f.state.stats.answered,f.state.stats.correct],[1,0]);
    console.log('OK hint, audio hint and immediate correction do not extend recall');
  }
  (async()=>{
    for(const heard of [false,true]){
      const {p,s,f,id,w,solve}=drill('quick');
      const q=s.quick, correct=q.choices.findIndex(x=>x.ok);assert(correct>=0);
      p.pick(correct);assert.equal(q.picked,'','no grading without a prompt');
      f.YQ.speak=()=>Promise.resolve(heard);
      p.speak(w,false,{classList:{}});await new Promise(setImmediate);
      assert.equal(q.heard,heard);assert.equal(q.visual,!heard);
      if(!heard)assert.match(p.quick(),/不计听力/);
      const timer=f.ctx.setTimeout;f.ctx.setTimeout=(fn,t)=>t===430?fn():timer(fn,t);
      p.pick(correct);assert.equal(q.step,'spell');solve();
      assert.equal(f.C.evidence(id,heard?'listen':'meaning').n,1);
      assert(!f.C.evidence(id,heard?'meaning':'listen'));
      assert.equal(!!f.C.evidence(id,'spell'),heard);
      assert.equal(f.S.getCard(id)?.reps||0,heard?1:0);
    }
    for(const result of ['bad','absent']){
      const {p,s,f,id,w,solve}=drill('quick');
      const q=s.quick;
      if(result==='absent')delete f.YQ.speak;
      else f.YQ.speak=()=>Promise.resolve(true);
      p.speak(w,false,{classList:{}});await new Promise(setImmediate);
      assert.equal(q.visual,result==='absent');
      const timer=f.ctx.setTimeout;f.ctx.setTimeout=(fn,t)=>t===1400?fn():timer(fn,t);
      p.pick(q.choices.findIndex(x=>!x.ok));assert.equal(q.step,'spell');
      const first=JSON.stringify(f.S.getCard(id));assert.equal(f.S.getCard(id).due,f.now+600000);
      solve();assert.equal(JSON.stringify(f.S.getCard(id)),first);
      assert(!f.C.evidence(id,'spell'));assert.equal(s.stats.firstTry,0);
    }
    console.log('OK quick listening, missing voice and no second grade on correction');
    for(const action of ['new','repair','changed']){
      const {f,s,p}=drill('tiles'), {YQ,C,S,data,state}=f, flag='yq_unit_words_l06';
      const ids=s.words.map(YQ.WordPlan.id), id=ids.at(-1);
      assert.equal(s.campaignId,'l06');
      if(action==='new'){
        const others=YQ.WordPlan.members('N5').filter(w=>!ids.includes(YQ.WordPlan.id(w))&&w.r.length>=3&&w.r.length<=6);
        for(const w of others.slice(0,24))S.rate(YQ.WordPlan.id(w),1,w);
        f.advance(11*60000);assert(S.getDueCards('vocab',600).length>=12);
      }
      function answer(ok){
        p.page();const tile=p.read().tiles;
        if(ok){tile.target.forEach((_,i)=>p.place('t'+i));assert(tile.correct);}
        else {
          const wrong=tile.bank.find(x=>x.mora!==tile.target[0]);assert(wrong);
          [wrong,...tile.bank.filter(x=>x!==wrong).slice(0,tile.target.length-1)].forEach(x=>p.place(x.id));
          assert(!tile.correct);assert.match(p.page(),/data-wd-act="reveal"/);p.reveal();
        }
        p.next();
      }
      ids.forEach((_,i)=>answer(i!==ids.length-1));
      for(let round=1;round<=2;round++){assert.equal(s.retryPass,round);answer(false);}
      assert(s.done);assert(!data[flag]);assert.match(p.page(),/retryRestart/);
      assert.doesNotMatch(p.page(),/againDeck|retryMissed|交接/);
      const evidence=()=>JSON.stringify([C.evidence(id,'spell'),S.getCard(id)]);
      const before=evidence();assert.equal(S.getCard(id).reps,1);assert.equal(C.evidence(id,'spell').right,0);
      const attempts=state.stats.answered;assert.equal(attempts,ids.length);
      if(action==='new'){
        // Also protect against a queued tap from a stale version of the results page.
        p.again();const free=p.read();assert(!free.daily);assert(!YQ.wordRecallContext());
        assert(free.words.length>0);assert(!free.words.map(YQ.WordPlan.id).includes(id));
        free.words.forEach(()=>answer(true));assert(free.done);assert(!data[flag]);
      }else{
        p.retryGroup();assert(p.read().inRetry);assert.equal(p.read().words.length,1);
        if(action==='changed')YQ.launchStudyNode('words','l07','l07');
        answer(true);assert.equal(state.stats.answered,attempts);
        assert.equal(data[flag],action==='repair'?'1':undefined);
        assert(!data.yq_unit_words_l07);
        if(action==='repair'){
          assert.match(p.page(),/againDeck/);p.retryGroup();answer(true);
          assert.equal(state.stats.answered,attempts);
        }
      }
      assert.equal(evidence(),before);console.log('OK two failed loops →',action,'with exact ownership');
    }

  })().catch(err=>{console.error(err);process.exitCode=1;});
}

{
  const f=fresh(),{C,K,state,ctx}=f;
  const lesson=ctx.YQ_LESSONS.find(l=>l.lv==='N5');state.lessons[lesson.i]=1;
  const point=K.practice(lesson)[0].point;
  K.evidence(point,true);f.advance(f.day);
  f.advance(new Date(f.now).setHours(23,59,0,0)-f.now);
  K.evidence(point,false);const v=C.evidence(point,'use'),due=v.due;
  const pending=()=>C.plan('N5').weak.some(x=>x.id===point);
  f.advance(120000);assert(!pending(),'weak flag cannot bypass 10-minute due');
  f.advance(480000);assert(pending());
  K.evidence(point,true);assert.deepEqual([v.run,v.due],[0,due]);
  f.advance(6*3600000);K.evidence(point,true);assert.equal(v.run,1);
  console.log('OK previous-day success, late miss, due gate and 6-hour retention');
}
// The fallback recogniser is a word course, not the grammar quiz for the same ID.
// Return to a stale quiz after switching courses, or retry the same question set.
for (const branch of ['changed', 'words', 'quiz', 's0words']) {
  const f=fresh(), {YQ, C, state, data, ctx, actions}=f;
  const starter=branch==='s0words', kind=branch==='quiz'?'quiz':'words';
  const id=starter?'s0-01':'l06', key='yq_unit_'+kind+'_'+id;
  C.configure(starter?'S0':'N5','daily',5,true);
  YQ.launchStudyNode(starter?'s0words':kind,id,id);
  assert(YQ.dailyCampaign(kind,id));
  assert.equal(YQ.completeCampaignNode(kind),false,'a kind alone must not clear an active unit');
  assert.equal(YQ.completeCampaignNode(),false,'a missing course key is not a grade');
  const quiz=ctx.YQ_QUIZ, first=quiz.session(), title=first.title;
  assert(first.daily);assert.equal(first.mode,kind==='words'?'campaignWords':'drill');
  const point=first.questions[0].point;
  function answerGroup(miss) {
    const s=quiz.session();
    for(let i=0;i<s.questions.length;i++){
      const q=s.questions[i];assert(i<30);assert.equal(s.index,i);
      assert(q.options.length>=2);if(kind==='words')assert.equal(new Set(q.options).size,q.options.length);
      const pick=miss&&(!i||q._requeue)?(q.answer+1)%q.options.length:q.answer;
      if(!i){actions.quizSelect({getAttribute:()=>'-1'});assert(!s.locked[0]);}
      actions.quizSelect({getAttribute:()=>String(pick)});
      assert(s.locked[i]);if(i+1<s.questions.length)actions.quizNext();
    }
  }
  answerGroup(branch!=='changed');
  if(branch==='changed'){
    f.navigate('/home');YQ.WordDrills={openTiles(){f.navigate('/word-drill?mode=tiles');return true;}};
    YQ.launchStudyNode('words','l07','l07');f.navigate('/quiz');
    const before=JSON.stringify([state.stats,state.dailyLoop.groups]);
    assert.equal(quiz.session().title,title);actions.quizSubmit();assert(first.result.passed);
    assert.equal(JSON.stringify([state.stats,state.dailyLoop.groups]),before);
    assert(!data[key]);assert(!data.yq_unit_words_l07);assert(YQ.dailyCampaign('words','l07'));
  }else{
    actions.quizSubmit();assert.equal(first.result.passed,false);assert(!data[key]);
    const n=state.stats.answered, snapshot=point&&JSON.stringify(C.evidence(point,'use'));
    assert.equal(n,first.result.total);assert.equal(first.result.unmastered.length,1);
    actions.quizRetryMissed();assert.equal(quiz.session().questions.length,1);
    answerGroup(false);actions.quizSubmit();assert(quiz.session().result.passed);assert.equal(data[key],'1');
    assert.equal(state.stats.answered,n);assert(!data['yq_unit_'+(kind==='words'?'quiz':'words')+'_'+id]);
    actions.resultRetry();answerGroup(false);actions.quizSubmit();assert(quiz.session().result.passed);
    assert.equal(state.stats.answered,n);if(point)assert.equal(JSON.stringify(C.evidence(point,'use')),snapshot);
  }
  console.log('OK word fallback / course quiz ownership and first-answer evidence:',branch);
}
{
  const {ctx, actions, state}=fresh(), quiz=ctx.YQ_QUIZ;
  const q=ctx.YQ_QUESTIONS.find(q=>q.t==='choice' && q.a.length===1 && quiz.isEligiblePracticeQuestion(q,'micro'));
  assert(quiz.startGrammar({level:'N1',mode:'micro',questions:[q]}));
  function submit(right){
    const s=quiz.session();
    for(let i=0;i<s.questions.length;i++){
      actions.quizSelect({getAttribute:()=>String(right?q.a[0]:(q.a[0]+1)%q.o.length)});
      if(i+1<s.questions.length)actions.quizNext();
    }
    actions.quizSubmit();assert.equal(s.result.passed,right);return s;
  }
  const first=submit(false);assert.equal(state.wrong[0].id,q.i);
  const saved=()=>JSON.stringify([state.stats,state.wrong,state.history]);const original=saved();
  actions.quizRetryMissed();submit(true);assert.equal(saved(),original);
  actions.resultRetry();submit(true);assert.equal(saved(),original);
  quiz.showHistory(first.result);actions.resultRetry();submit(true);
  assert.equal(state.history.length,2);assert.equal(state.wrong.length,0);
  console.log('OK manual grammar correction preserves original evidence; history starts independent practice');
}

(async()=>{
  function kana(mode){
    const f=fresh(),{ctx,C,YQ,vm,src}=f;
    const el=()=>({innerHTML:'',classList:{add(){},remove(){},toggle(){}},querySelector(){return null;},querySelectorAll(){return [];}});
    const box=el(),stage=el();
    ctx.document.getElementById=id=>id==='kdr-root'?box:id==='kdr-stage'?stage:null;
    C.configure('S0','daily',5,false);
    const code=src('js/kana_drills').replace('  YQ.KanaDrills = {', `
      global.kanaProbe={start:startMode,read:()=>S,play:speakCurrent,answer:answerQuiz,next:nextQuiz,
        retry:retryMissedKana,sprint:answerSprint,finish:finishSprint,pair:answerPair,exit:teardown};
      YQ.KanaDrills = {`);
    vm.runInContext(code,ctx,{timeout:2000});
    YQ.launchStudyNode('kana','s0-01');const p=ctx.kanaProbe;p.start(mode);
    return {f,p,stage,box};
  }
  const settle=()=>new Promise(setImmediate);
  const flag='yq_unit_kana_s0-01';
  {
    const {p,stage,f}=kana('sync'),s=p.read(),q=s.current;
    assert(s.daily);assert.equal(q.type,'listen-hira');if(q.teach)p.next();
    const options=JSON.stringify(q.choices),target=q.answerChar;
    p.answer(q.answerIndex);assert(!s.answered);assert(!f.state.stats.answered);
    f.YQ.speak=()=>Promise.reject(Error('no audio'));p.play(false);await settle();
    assert.match(stage.innerHTML,/改看字形/);assert.equal(q.promptChar,q.pair.kata);
    assert.equal(q.answerChar,target);assert.equal(JSON.stringify(q.choices),options);
    assert(!f.C.evidence('k:'+target,'listen'));assert(!f.state.stats.answered);
    p.answer((q.answerIndex+1)%q.choices.length);assert(s.answered);
    const first=JSON.stringify(f.YQ.KanaDrills.getStats().items[target]);
    const size=s.queue.length;p.next();
    for(let i=1;i<size;i++){
      const cur=s.current;if(cur.teach&&!cur.taught)p.next();
      let late;f.YQ.speak=()=>new Promise(resolve=>{late=resolve;});p.play(false);
      f.YQ.speak=()=>Promise.resolve(true);p.play(false);await settle();
      p.answer(cur.answerIndex);assert(s.answered);p.next();
      const active=s.current,html=stage.innerHTML;late(false);await settle();
      assert.equal(s.current,active);assert.equal(stage.innerHTML,html);
    }
    for(let i=1;i<=2;i++){
      assert.equal(s.retryPass,i);const cur=s.current;assert(cur.audioFallback);
      p.answer((cur.answerIndex+1)%cur.choices.length);p.next();
    }
    assert.equal(s.phase,'result');assert(!f.data[flag]);
    p.retry();const cur=p.read().current;p.answer(cur.answerIndex);p.next();
    assert.equal(f.data[flag],'1');assert.equal(f.state.stats.answered,size);
    assert.equal(JSON.stringify(f.YQ.KanaDrills.getStats().items[target]),first);
    assert.equal(f.C.evidence('k:'+target,'kana').n,1);
  }
  for(const mode of ['pairs','sprint']){
    const {f,p,stage,box}=kana(mode),s=p.read(),old=s.current;
    const choose=()=>mode==='pairs'?p.pair(old.target):p.sprint(old.answerIndex);
    assert.equal(s.mode,mode);assert(!f.YQ.dailyCampaign('kana'));choose();assert(!f.state.stats.answered);
    f.YQ.speak=()=>Promise.resolve(false);p.play(false);await settle();
    assert.match(stage.innerHTML,/kdVisual/);choose();assert(!f.state.stats.answered);
    if(mode==='sprint')assert(!s.timer);
    f.YQ.speak=()=>Promise.resolve(true);p.play(false);await settle();
    assert(!stage.innerHTML.includes('kdVisual'));choose();assert.equal(f.state.stats.answered,1);
    if(mode==='sprint'){
      assert(s.timer);p.finish();assert.match(box.innerHTML,/kdSprintAgain/);assert.doesNotMatch(box.innerHTML,/kdRetryMissed/);
    }
    assert(!f.data[flag]);p.exit();
    const alt=kana(mode);alt.f.YQ.speak=()=>Promise.resolve(false);alt.p.play(false);await settle();
    alt.f.actions.kdVisual();assert.equal(alt.p.read().mode,'sync');assert(!alt.p.read().daily);
    assert(alt.p.read().queue.every(q=>q.type.includes('-to-') && q.promptChar));
    assert.equal(alt.p.read().autoTimer,null);assert(!alt.f.C.quiet());
    const visible=alt.p.read().current;if(visible.teach)alt.p.next();
    alt.p.answer(visible.answerIndex);assert(alt.p.read().answered);assert(!alt.f.data[flag]);
    alt.f.YQ.speak=()=>Promise.reject(Error('replay unavailable'));alt.p.play(false);await settle();
    alt.p.next();
    const group=alt.p.read();
    for(let j=1;j<group.queue.length;j++){
      const q=group.current;if(q.teach&&!q.taught)alt.p.next();
      assert.equal(group.autoTimer,null);alt.p.answer(q.answerIndex);assert(group.answered);alt.p.next();
    }
    assert.equal(group.phase,'result');assert(!alt.f.data[flag]);
    alt.f.actions.kdRestartMode({getAttribute:()=>'sync'});
    assert(alt.p.read().visualOnly);assert(alt.p.read().queue.every(q=>q.promptChar));
    assert(!alt.f.C.quiet());assert.equal(alt.p.read().autoTimer,null);alt.p.exit();
  }
  console.log('OK kana playback gates, delayed callbacks, sprint, minimal pairs and manual retry');
})().catch(err=>{console.error(err);process.exitCode=1;});

{
  const {ctx,run,actions,data,YQ}=fresh();
  const classes=new Set(),card={innerHTML:'',classList:{add(){},remove(){}}};
  const layer={classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v)}};
  ctx.document.getElementById=id=>({'spot-card':card,'spot-layer':layer,'yq-guide-extra-styles':{}})[id];
  run('js/guide');
  const g=ctx.YQ_GUIDE;
  YQ.go('/quiz');assert(!g.maybeAutoShowDrill('quiz-micro'));assert(!g.isOpen());
  assert(!g.maybeAutoShowDrill('words-first'),'a hub tip must not follow a route change');
  YQ.go('/learn/words');assert(g.maybeAutoShowDrill('words-first'));actions.guideDone();
  assert(!g.maybeAutoShowDrill('words-first'));assert(!g.isOpen());
  for(const id of ['word-drill','kana-drill','kana-teach']){
    YQ.go(id==='word-drill'?'/word-drill':'/kana-drill');
    assert(!g.maybeAutoShowDrill(id),'fresh drills must stay unobstructed');
    g.open(id,true);assert(g.isOpen());assert.match(card.innerHTML,/data-act="guideNext"/);
    actions.guideNext();assert.match(card.innerHTML,/知道了/);
    const final=card.innerHTML.match(/guide-next" data-act="(\w+)"/)[1];
    assert.equal(final,'guideDone');actions[final]();assert(!g.isOpen());
    assert.equal(data['yq_guide_done_'+id],'1');assert(!g.maybeAutoShowDrill(id));
    g.open(id,true);actions.guideSkip();assert(!g.isOpen());
  }
  const originalTimeout=ctx.setTimeout;
  let replay;
  ctx.setTimeout=(fn,ms)=>{if(ms===360)replay=fn;return originalTimeout(fn,ms);};
  const replayKanji=()=>actions.replayGuide({getAttribute:k=>k==='data-id'?'kanji':'/kanji'});
  YQ.go('/guides');replayKanji();
  assert(!g.maybeAutoShowDrill('kanji-first'),'explicit help takes priority over automatic tips');
  replay();assert(g.isOpen());assert.match(card.innerHTML,/已学词/);actions.guideSkip();
  YQ.go('/guides');replayKanji();YQ.go('/word-drill');replay();
  assert(!g.isOpen(),'a delayed replay never opens on a different screen');
  YQ.updateChrome=()=>{throw Error('chrome unavailable');};
  g.open('kana-drill',true);actions.guideNext();assert.doesNotThrow(actions.guideDone);
  assert(!g.isOpen(),'optional chrome refresh cannot strand a modal');
  console.log('OK manual drill guide: final action closes, manual replay and skip work');
}
