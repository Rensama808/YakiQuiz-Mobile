// No browser, network or native storage. Run the shipped HTML bootstrap, real
// core, SRS and backup modules in a new JS realm for every simulated launch.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../android/app/assets');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const STATE = 'yakiquiz.state.v1', SNAP = 'yq_migration_snapshot_v1', MARK = 'yq_migration_v1';
const LOG = 'yq_restore_pending_v1', ISOLATED = 'yq_migration_quarantine_v1', BROKEN = 'yq_migration_broken_v1';
const original = {
  [STATE]: JSON.stringify({settings:{level:'N3',autoSpeak:false},stats:{days:{},answered:87},lessons:{l01:1},
    wrong:[{id:8}],history:[],words:{saved:['猫']},kana:{mastered:{あ:1}}},null,2),
  'yakiquiz.voice':'8','yakiquiz.fz':'large',yq_unit_lesson_l01:'1',yq_sfx_enabled:'0',
  yq_coach_v1:JSON.stringify({v:1,goal:'media',quiet:true,pins:[],items:{},minutes:30}),
  yq_progress_v1:JSON.stringify({activeStage:'N3',enrolledLessons:{l01:1},enrolledWords:[]}),
  yq_srs_v1:JSON.stringify({v:1,cards:{'v:猫|ねこ':{type:'v',reps:9}}}),
  yq_guides_seen_v5:'{}',yq_guide_done_a:'1',yq_lab_hist:'[]'
};
const platform = {'native.only':'leave me alone'};
const clone = obj => JSON.parse(JSON.stringify(obj));
function boot(data, {fault, missing, readFault}={}) {
  const writes=[], scripts=[], timers=new Map(), events={}, actions={}, messages=[];
  let reloads=0, id=0, file;
  function element(tag){
    return {tag,children:[],style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},
      setAttribute(k,v){this[k]=v;},getAttribute(k){return this[k];},focus(){},select(){},
      appendChild(e){this.children.push(e);}};
  }
  const splash=element('div'), body=element('body'), meta=element('meta');
  const storage={get length(){return Object.keys(data).length;},key:i=>Object.keys(data)[i],
    getItem(k){readFault?.(k);return data[k]??null;},
    setItem(k,v){writes.push(k);if(!fault?.(k,v,data))data[k]=String(v);},
    removeItem(k){writes.push(k);if(!fault?.(k,null,data))delete data[k];}};
  const listen=(k,fn)=>(events[k]??=[]).push(fn);
  const g={console,localStorage:storage,matchMedia:()=>({matches:false,addEventListener(){}}),
    setTimeout(fn){timers.set(++id,fn);return id;},clearTimeout(n){timers.delete(n);},
    location:{hash:'',reload(){reloads++;}},addEventListener:listen,
    document:{body,documentElement:element('html'),createElement:element,addEventListener:listen,
      querySelector:s=>s.startsWith('meta')?meta:null,querySelectorAll:()=>[],getElementById:k=>k==='splash-text'?splash:null,
      head:{appendChild(s){
        scripts.push(s.src);
        if(s.src===missing)return s.onerror();
        if(s.src==='js/core.js')run(s.src);
        s.onload();
      }}}};
  g.window=g;vm.createContext(g);
  function run(name,code=source(name)){vm.runInContext(code,g,{filename:name,timeout:1500});}
  for(const [,url,text] of source('index.html').matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)){
    if(url&&url!==missing)run(url);else if(!url)run('inline',text);
  }
  if(g.YQ){
    const Y=g.YQ;
    run('js/srs.js');
    Y.action=(k,fn)=>actions[k]=fn;Y.toast=msg=>messages.push(msg);Y.confirm=async()=>true;
    run('js/backup.js'); // app.js registers settings actions after core.
  }
  return {g,actions,messages,writes,scripts,run, get reloads(){return reloads;},get file(){return file;},
    android(){g.Android={exportProgress:text=>file=text,importProgress(){}};},
    fire(name){for(const fn of events[name]||[])fn();},
    button(label){return [...body.children.flatMap(e=>e.children),...splash.children].find(e=>e.textContent===label);},
    hide(){g.document.visibilityState='hidden';for(const k of ['visibilitychange','pagehide','beforeunload'])for(const fn of events[k]||[])fn();
      for(const fn of [...timers.values()])fn();}};
}
async function settle(){for(let i=0;i<4;i++)await Promise.resolve();}
(async()=>{
  // If the profile alone is read-only, the main save may already contain a
  // new Daily / Foundation record. Inherit only the stage calculated at upgrade.
  function learning(x){
    const {g}=x;
    x.run('data/lessons.js');
    for(const name of ['progress','coach','foundation','daily'])x.run('js/'+name+'.js');
    g.document.createTextNode=textContent=>({textContent});g.document.head.appendChild=()=>{};
    x.run('js/kana_drills.js');return g.YQ;
  }
  {
    let block=true;
    const key='yq_kana_stats_v1',d={},x=boot(d,{readFault(k){if(block&&k===key)throw Error('temporary read fault');}});
    const Y=learning(x);
    Y.KanaDrills.recordResult('あ',true);
    assert.equal(Y.KanaDrills.getStats().totalAnswered,1);
    block=false;assert(Y.Daily.commit());assert.equal(JSON.parse(d[key]).totalAnswered,1);
    const established=learning(boot({...original}));
    assert.equal(established.Progress.getProfile().startStage,'N3');
    const explicit=learning(boot({...original,yq_progress_v1:JSON.stringify({activeStage:'N3',startStage:'N5'})}));
    assert.equal(explicit.Progress.getProfile().startStage,'N5');
    const lessons=x.g.YQ_LESSONS.filter(l=>l.lv==='N5').map(l=>l.i);assert(lessons.length>=10);
    const basic='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんアイウエオカキクケコサシスセソタチツテトナニヌネノ';
    for(const expected of ['S0','N5','N4']){
      const count=expected==='S0'?64:65;
      const data=expected==='N4'?{
        [STATE]:JSON.stringify({lessons:Object.fromEntries(lessons.map(i=>[i,1]))}),
        yq_progress_v1:JSON.stringify({startStage:'N5',stageConfirmed:true,enrolledLessons:{},enrolledWords:[]})
      }:{[key]:JSON.stringify({items:Object.fromEntries([...basic.slice(0,count)].map(ch=>[ch,{ok:1}]))})};
      const first=boot(data,{fault:k=>k==='yq_progress_v1'}),before=learning(first);
      assert.equal(before.Progress.getCurrentStage().stage,expected);
      if(expected==='S0')before.KanaDrills.recordResult(basic[64],true);
      before.Daily.dismiss();assert.equal(before.Daily.commit(),false);first.hide();
      assert(JSON.parse(data[STATE]).dailyLoop);const originalFile=data[SNAP];
      const after=learning(boot(data));assert.equal(after.Progress.getCurrentStage().stage,expected);
      assert(after.Daily.commit());assert.equal(data[SNAP],originalFile);
      assert.equal(JSON.parse(data.yq_progress_v1).routeVersion,1);
      assert(!('pendingLegacyStage' in JSON.parse(data[STATE])));
      assert.equal(learning(boot(data)).Progress.getCurrentStage().stage,expected);
    }
    console.log('OK absent stats, legacy alias, first upgrade with a blocked profile and two cold restarts');
  }
  // A corrupt marker is not a grade. Test actual v1 cold starts for both
  // the course map and the older enrollment map; never silently discard peers.
  {
    const seed=boot({});learning(seed);
    const ids=seed.g.YQ_LESSONS.filter(l=>l.lv==='N5').map(l=>l.i);
    assert.equal(ids.length,10);
    const oldState=JSON.parse(original[STATE]);
    function v1(key,grades) {
      const lessons=key===STATE?grades:{};
      const enrolledLessons=key===STATE?{}:grades;
      return {[STATE]:JSON.stringify({...oldState,lessons}),
        yq_progress_v1:JSON.stringify({startStage:'N5',stageConfirmed:true,enrolledLessons,enrolledWords:[]})};
    }
    for (const key of [STATE,'yq_progress_v1']) {
      const grades=Object.fromEntries(ids.map((id,i)=>[id,[1,true,'1',1720000000000,'1720000000000',{done:1},{done:'1'},{done:true},2,3][i]]));
      assert.equal(learning(boot(v1(key,grades))).Progress.getCurrentStage().stage,'N4');
      const off=Object.fromEntries(ids.map((id,i)=>[id,[0,false,'0','false',null,'',{done:0},{done:false},{done:'0'},'00'][i]]));
      const y=learning(boot(v1(key,off)));assert.equal(y.Progress.getCurrentStage().stage,'N5');
      for(const id of ids)assert(!y.Progress.isLessonDone(id));
      for(const bad of [{},-1,[],{done:-1},'no',1.5,{done:{}},'9007199254740992']){
        const raw=v1(key,{...grades,[ids[9]]:bad}), saved=clone(raw);
        const blocked=boot(raw);assert(!blocked.g.YQ);assert.deepEqual(blocked.writes,[]);
        assert.throws(()=>seed.g.YQ_ARCHIVE.validate(raw,true));
        blocked.button('隔离损坏记录').onclick();assert.deepEqual(raw,saved);
        blocked.button('确认隔离损坏记录').onclick();assert.equal(blocked.reloads,1);
        assert.equal(JSON.parse(raw[ISOLATED]).data[key],saved[key]);
        const recovered=learning(boot(raw));
        assert.equal(recovered.Progress.getCurrentStage().stage,'N5');
        assert.deepEqual(ids.filter(id=>recovered.Progress.isLessonDone(id)),ids.slice(0,9));
        assert.equal(recovered.state.stats.answered,87);
      }
    }
    const raw=v1(STATE,{l06:1});raw[STATE]=JSON.stringify({...JSON.parse(raw[STATE]),pendingLegacyStage:['N1']});
    const guard=boot(raw);assert(!guard.g.YQ);assert.deepEqual(guard.writes,[]);
    guard.button('隔离损坏记录').onclick();guard.button('确认隔离损坏记录').onclick();
    assert.equal(learning(boot(raw)).Progress.getCurrentStage().stage,'N5');
    console.log('OK old lesson and enrollment markers: explicit positives only; 16 corrupt v1 cases safely isolated, 9 valid peers retained');
  }
  const fresh={...platform}, first=boot(fresh);
  assert.equal(first.g.YQ_MIGRATION.legacy,false);assert.ok(!fresh[SNAP]);
  assert.deepEqual(first.scripts,['data/furigana.js','js/core.js','js/update.js','js/streak_badge.js','js/app.js']);
  assert.equal(boot(fresh).g.YQ_MIGRATION.legacy,false);assert.ok(!fresh[SNAP]);
  for(const missing of ['js/backup.js','js/foundation_data.js','js/migration.js']){
    const x=boot({...original},{missing});
    assert.ok(x.g.__YQ_BOOT_BLOCKED__);assert.equal(x.scripts.length,0);assert.equal(x.writes.length,0);
    x.run('js/core.js');assert.equal(x.g.YQ,undefined);x.button('重新加载').onclick();assert.equal(x.reloads,1);
  }
  const partial={[STATE]:'{"stats":{"answered":2}}'};
  assert.equal(boot(partial).g.YQ.state.stats.answered,2);assert.equal(JSON.parse(partial[SNAP]).data[STATE],'{"stats":{"answered":2}}');
  // Partial local profiles stay byte-for-byte intact; their exported copy must
  // be a full v1 record accepted by the next install. Explicit OFF survives.
  {
    const profile=JSON.stringify({startStage:'N3',stageConfirmed:true,routeVersion:1});
    const d={[STATE]:JSON.stringify({settings:{showFurigana:false},stats:{answered:87}}),yq_progress_v1:profile};
    const x=boot(d);x.android();x.actions.backupSave();const copy=JSON.parse(x.file).data;
    assert.equal(d.yq_progress_v1,profile);assert.equal(JSON.parse(d[SNAP]).data.yq_progress_v1,profile);
    assert.equal(x.g.YQ.getShowFurigana(),false);assert.equal(copy.yq_show_furigana,'0');
    assert.deepEqual(JSON.parse(copy.yq_progress_v1),{...JSON.parse(profile),enrolledLessons:{},enrolledWords:[]});
    assert.throws(()=>x.g.YQ_ARCHIVE.validate({...copy,yq_progress_v1:profile},true));
    const imported=boot({});imported.g.YQ.Backup.receive('loaded',x.file);await settle();assert.equal(imported.reloads,1);
  }
  // A failed read after an acknowledged set must not leave disk one grade ahead
  // of the UI. Retry only the read; restore old bytes on persistent uncertainty.
  for(const persistent of [false,true]){
    let armed=false,reads=0,sets=0;const d={...original};
    const x=boot(d,{fault(k){if(armed&&k===STATE)sets++;},
      readFault(k){if(armed&&sets&&k===STATE&&(persistent||!reads++))throw Error('readback unavailable');}});
    const old=d[STATE];x.g.YQ.state.lessons.l06=1;armed=true;
    assert.equal(x.g.YQ.save(true,true),!persistent);
    if(persistent)assert.equal(d[STATE],old);else {assert.equal(sets,1);assert.equal(JSON.parse(d[STATE]).lessons.l06,1);}
  }
  const data={...original,...platform}, b=boot(data), y=b.g.YQ, migration=b.g.YQ_MIGRATION;
  assert.deepEqual(b.writes.slice(0,2),[SNAP,MARK]);assert.deepEqual(JSON.parse(data[SNAP]).data,original);
  assert.equal(migration.legacy,true);assert.equal(y.state.settings.level,'N3');assert.equal(y.state.settings.autoSpeak,false);
  assert.equal(y.state.settings.voiceStyle,8);assert.deepEqual(clone(y.state.wrong),[{id:8}]);
  const saved=data[SNAP];y.state.stats.answered++;y.save(true);
  assert.equal(boot(data).g.YQ_MIGRATION.legacy,true);assert.equal(data[SNAP],saved);
  for(const key of [SNAP,MARK])for(const mode of ['quota','damaged']){
    const d={...original};
    const x=boot(d,{fault(k,v,obj){if(k!==key||v===null)return;
      if(mode==='quota')throw Error('quota');obj[k]=v.slice(1);return true;}});
    assert.ok(!x.g.YQ);assert.equal(x.scripts.length,0);assert.ok(!d[MARK]);assert.ok(x.button('重新加载'));
    for(const k in original)assert.equal(d[k],original[k]);
    const orphan=d[SNAP];assert.equal(boot(d).g.YQ_MIGRATION.legacy,true);if(orphan)assert.equal(d[SNAP],orphan);
  }
  // Nested records that runtime would otherwise silently replace. Fail closed before
  // core, preserve good sibling fields and exact originals on confirmed quarantine.
  {
    const attempt={id:'k:あ',s:'kana',lv:'S0',at:1700000000000,ok:true,later:false};
    const passed={rounds:2,score:5,miss:[],status:'passed'};
    const score={rounds:1,score:3,miss:['l06','l05'],status:'continued'};
    const loop={v:1,day:20700,last:20699,ms:16000,seen:true,reported:0,pre:'',groups:6,misses:0,feedback:'ok'};
    const clean={...JSON.parse(original[STATE]),practiceLog:[attempt],foundation:{S0:passed,N5:score},dailyLoop:loop};
    const skill={n:7,right:6,run:5,trend:0.1,last:1,due:5};
    const coach={...JSON.parse(original.yq_coach_v1),items:{'k:あ':{kana:skill}}};
    const valid={...original,[STATE]:JSON.stringify(clean),yq_coach_v1:JSON.stringify(coach)};
    for(const change of [{practiceLog:[attempt,{}]},{dailyLoop:{...loop,ms:-1}},
        {foundation:{S0:passed,N5:{...score,miss:['l06','l06']}}}]){
      const damaged={...valid,[STATE]:JSON.stringify({...clean,...change})};
      const blocked=boot(damaged);
      assert(!blocked.g.YQ);assert.equal(blocked.writes.length,0);assert(blocked.button('隔离损坏记录'));
    }
    const live={...valid};assert(boot(live).g.YQ);const snap=live[SNAP];
    live[STATE]=JSON.stringify({...clean,wrong:[{id:8},null],history:[null,{lesson:'l06'},{qids:'bad'}],words:{saved:['猫',null]},
      practiceLog:[attempt,{}],foundation:{S0:passed,N5:{...score,miss:['l06','l06']}}});
    live.yq_coach_v1=JSON.stringify({...coach,items:{'k:あ':{kana:skill,listen:{n:-1}}}});
    live.yq_srs_v1=JSON.stringify({cards:{...JSON.parse(original.yq_srs_v1).cards,'v:子|こ':null,'k:上':[]}});
    live.yq_kana_stats_v1=JSON.stringify({items:{あ:{ok:7},い:null}});
    live.yq_points_v1=JSON.stringify({'s:l06:0':'bad','s:l05:0':{right:2,wrong:1}});
    live.yq_interleave_v1=JSON.stringify({starter:'bad',memory:{'k:あ':{due:9},'k:い':[]}});
    const raw=clone(live);
    const refused=boot(live,{fault(k){if(k===ISOLATED)throw Error('quota');}});
    assert(!refused.g.YQ);refused.button('隔离损坏记录').onclick();refused.button('确认隔离损坏记录').onclick();
    assert.equal(refused.reloads,0);assert.deepEqual(live,raw);
    const blocked=boot(live);assert(!blocked.g.YQ);blocked.button('隔离损坏记录').onclick();assert.equal(blocked.writes.length,0);
    blocked.button('确认隔离损坏记录').onclick();assert.equal(blocked.reloads,1);assert.equal(live[SNAP],snap);
    const isolated=JSON.parse(live[ISOLATED]).data;
    for(const k of [STATE,'yq_coach_v1','yq_srs_v1','yq_kana_stats_v1','yq_points_v1','yq_interleave_v1'])assert.equal(isolated[k],raw[k]);
    const cleanBoot=boot(live);cleanBoot.run('js/coach.js');const Y=cleanBoot.g.YQ;
    assert.equal(Y.state.stats.answered,87);assert.equal(Y.state.lessons.l01,1);
    assert.deepEqual(clone(Y.state.practiceLog),[attempt]);assert.deepEqual(clone(Y.state.dailyLoop),loop);
    assert.deepEqual(clone(Y.state.foundation.S0),passed);assert.equal(Y.state.foundation.N5.status,'open');
    assert.equal(Y.Coach.prefs().minutes,30);assert.equal(Y.Coach.prefs().goal,'media');assert(Y.Coach.quiet());
    assert.deepEqual(clone(Y.Coach.evidence('k:あ','kana')),skill);assert.equal(Y.Coach.evidence('k:あ','listen'),undefined);
    assert.equal(cleanBoot.g.YQ_SRS.getCard('v:猫|ねこ').reps,9);assert.equal(JSON.parse(live.yq_kana_stats_v1).items.あ.ok,7);
    assert.deepEqual(clone(Y.state.wrong),[{id:8}]);assert.deepEqual(clone(Y.state.history),[{lesson:'l06'}]);
    assert.deepEqual(clone(Y.state.words.saved),['猫']);assert.deepEqual(JSON.parse(live.yq_points_v1),{'s:l05:0':{right:2,wrong:1}});
    assert.deepEqual(JSON.parse(live.yq_interleave_v1),{memory:{'k:あ':{due:9}}});
    // An old snapshot may have the same nested defect as the current save. One
    // confirmed quarantine suffices, and even a subsequent restore keeps the raw snapshot.
    const damagedFile=cleanBoot.g.YQ_ARCHIVE.pack({[STATE]:raw[STATE],yq_coach_v1:raw.yq_coach_v1});
    const old={...raw,[SNAP]:damagedFile}, both=boot(old);
    assert(!both.g.YQ);assert.equal(both.writes.length,0);
    both.button('隔离损坏记录').onclick();both.button('确认隔离损坏记录').onclick();
    const usable=boot(old);assert(usable.g.YQ_MIGRATION.ok);assert.equal(old[SNAP],damagedFile);
    assert.match(usable.g.YQ.Backup.panel(),/跳过损坏部分/);
    let title;usable.g.YQ.confirm=async t=>{title=t;return true;};
    usable.g.YQ.state.stats.answered=105;usable.g.YQ.save(true);usable.actions.backupRestore();await settle();
    assert.match(title,/跳过损坏部分/);assert.equal(usable.reloads,1);assert.equal(old[SNAP],damagedFile);
    const resumed=boot(old);assert.equal(resumed.g.YQ.state.stats.answered,87);assert.equal(resumed.g.YQ.state.foundation.S0.status,'passed');
    const lostKey={...live,[SNAP]:cleanBoot.g.YQ_ARCHIVE.pack({[STATE]:'{',yq_srs_v1:original.yq_srs_v1})};
    const protectedBoot=boot(lostKey);assert(!protectedBoot.g.YQ);assert(protectedBoot.button('重建存档保护'));assert.equal(protectedBoot.writes.length,0);
  }
  // A loader must not issue a second startup read, fail, and replace a verified save
  // with an empty one. Verified writes invalidate any yet-unconsumed startup value.
  {
    const d={...original,yq_nemo_default_v42:'1'}, counts={};let loading=true;
    const x=boot(d,{readFault(k){
      if(loading&&[STATE,'yq_srs_v1','yq_coach_v1'].includes(k)){
        counts[k]=(counts[k]||0)+1;if(counts[k]===2)throw Error('temporary read fault');
      }
    }});
    x.run('js/coach.js');loading=false;
    const Y=x.g.YQ,A=x.g.YQ_ARCHIVE,M=x.g.YQ_MIGRATION;
    assert.equal(Y.state.stats.answered,87);assert.equal(x.g.YQ_SRS.getCard('v:猫|ねこ').reps,9);assert(Y.Coach.quiet());
    assert.equal(M.take('yq_points_v1'),null);A.put('yq_progress_v1','{}');assert.equal(M.take('yq_progress_v1'),'{}');
    Y.recordStudy(1,1);x.fire('pagehide');assert.equal(JSON.parse(d[STATE]).stats.answered,88);
    Y.recordStudy(1,1);x.g.document.visibilityState='hidden';x.fire('visibilitychange');assert.equal(JSON.parse(d[STATE]).stats.answered,89);
  }
  // Do not report success on a silent no-op. Retry writes the latest values once,
  // including an old decimal count that must not turn '87' + 1 into '871'.
  {
    const legacy=JSON.parse(original[STATE]);legacy.stats.answered='87';legacy.lessons={l01:1,l02:'0',l03:false,l04:{done:0},l05:{done:1}};
    const d={...original,[STATE]:JSON.stringify(legacy),yq_unit_lesson_l06:'1'};
    let deny=false;const x=boot(d,{fault(k){return deny&&(k===STATE||k==='yq_srs_v1');}});
    x.run('js/coach.js');x.run('js/daily.js');x.android();
    const Y=x.g.YQ,S=x.g.YQ_SRS;let message;
    Y.confirm=async(_,s)=>{message=s;return false;};x.actions.backupRestore();await settle();
    assert.match(message,/已完成 3 课 · 作答 87 次/);assert.deepEqual(clone(Y.state.lessons),{l01:1,l05:{done:1}});
    const today=Y.todayKey();Y.state.stats.days[today]='8';
    let notified=0;const defer=Y.Daily.defer;Y.Daily.defer=function(...args){notified++;return defer(...args);};
    deny=true;assert.equal(Y.save(true,true),false);assert.equal(notified,0);
    Y.recordStudy(1,1);S.rate('v:月|つき',3);assert.equal(Y.save(true),false);assert.equal(S.flush(),false);
    assert.equal(Y.state.stats.days[today],9);assert(notified>0);
    x.actions.backupSave();assert.equal(x.file,undefined);assert(!JSON.parse(d.yq_srs_v1).cards['v:月|つき']);
    deny=false;x.actions.dailyRetry();x.actions.dailyRetry();
    assert.equal(JSON.parse(d[STATE]).stats.answered,88);assert.equal(JSON.parse(d.yq_srs_v1).cards['v:月|つき'].reps,1);
    x.actions.backupSave();assert(x.file);Y.Backup.receive('saved');Y.recordStudy(1,1);x.fire('pagehide');
    assert.equal(JSON.parse(d[STATE]).stats.answered,89,'export must not freeze normal saves');
  }
  const damaged={...original,yq_srs_v1:'{'};
  const stopped=boot(damaged);assert.ok(!stopped.g.YQ);assert.equal(stopped.writes.length,0);
  stopped.button('隔离损坏记录').onclick();assert.equal(damaged.yq_srs_v1,'{');
  stopped.button('确认隔离损坏记录').onclick();assert.ok(!(damaged.yq_srs_v1));
  assert.equal(JSON.parse(damaged[ISOLATED]).data.yq_srs_v1,'{');assert.equal(boot(damaged).g.YQ.state.stats.answered,87);
  const damagedSnapshot={...data,[SNAP]:saved+'!'};
  const paused=boot(damagedSnapshot);assert.ok(!paused.g.YQ);assert.equal(damagedSnapshot[SNAP],saved+'!');
  paused.button('重建存档保护').onclick();assert.equal(paused.writes.length,0);
  paused.button('确认重建存档保护').onclick();assert.equal(paused.reloads,1);
  assert.equal(JSON.parse(damagedSnapshot[BROKEN]).snapshot,saved+'!');
  assert.equal(JSON.parse(damagedSnapshot[SNAP]).data[STATE],data[STATE]);
  assert.equal(JSON.parse(damagedSnapshot[SNAP]).data[BROKEN],undefined);
  const rebuilt=boot(damagedSnapshot);assert.match(rebuilt.g.YQ.Backup.panel(),/恢复修复时的本机存档/);
  rebuilt.g.YQ.reset();assert.deepEqual(damagedSnapshot,platform);
  const markerOnly={...data,[MARK]:'{'}, marked=boot(markerOnly);
  marked.button('重建存档保护').onclick();marked.button('确认重建存档保护').onclick();
  assert.equal(markerOnly[SNAP],saved);assert.equal(JSON.parse(markerOnly[BROKEN]).marker,'{');
  assert.equal(boot(markerOnly).g.YQ_MIGRATION.ok,true);
  for(const extra of [{[LOG]:'{'},{[STATE]:'{'},{[BROKEN]:'reserved'}]){
    const incomplete={...data,[SNAP]:'broken',...extra};const paused=boot(incomplete);
    assert.ok(!paused.g.YQ);assert.ok(!paused.button('重建存档保护'));assert.equal(paused.writes.length,0);
  }
  const repairDenied={...data,[SNAP]:'broken'};
  const aborted=boot(repairDenied,{fault(k,v){if(k===BROKEN)throw Error('quota');}});
  aborted.button('重建存档保护').onclick();aborted.button('确认重建存档保护').onclick();
  assert.equal(aborted.reloads,0);assert.deepEqual(repairDenied,{...data,[SNAP]:'broken'});
  const corrupt={...data,[STATE]:'{'}, recover=boot(corrupt);
  recover.button('恢复升级前存档').onclick();assert.equal(corrupt[STATE],'{');
  recover.button('确认恢复升级前存档').onclick();assert.equal(corrupt[STATE],original[STATE]);assert.equal(recover.reloads,1);
  // iOS: no Android file bridge. Local restore must still be exposed and cancellable.
  assert.match(y.Backup.panel(),/backupRestore/);assert.doesNotMatch(y.Backup.panel(),/backupLoad/);
  y.confirm=async()=>false;b.actions.backupRestore();await settle();assert.equal(b.reloads,0);assert.equal(y.state.stats.answered,88);
  y.confirm=async()=>true;y.state.dailyLoop={v:1,ms:555};y.save();b.actions.backupRestore();await settle();
  assert.equal(b.reloads,1);assert.equal(migration.leaving,true);assert.equal(data[SNAP],saved);
  b.g.YQ_SRS.save();b.hide();assert.equal(y.save(true),false);
  assert.throws(()=>b.g.YQ_ARCHIVE.put(STATE,'{}'));b.android();b.actions.backupSave();assert.equal(b.file,undefined);
  for(const k in original)assert.equal(data[k],original[k]);assert.equal(data['native.only'],platform['native.only']);
  // Bridge imports: refuse daily data when unavailable/invalid; legacy archives
  // with no daily field replace (not merge with) the previous user's progress.
  const t={...platform}, android=boot(t), Y=android.g.YQ, A=android.g.YQ_ARCHIVE;
  android.android();assert.match(Y.Backup.panel(),/backupLoad/);
  const flush=android.g.YQ_SRS.flush;android.g.YQ_SRS.flush=()=>false;
  android.actions.backupSave();assert.equal(android.file,undefined);android.g.YQ_SRS.flush=flush;
  const state=clone(Y.state);Y.state.dailyLoop={v:1,ms:555};Y.save(true);
  Y.Backup.receive('loaded',A.pack({[STATE]:JSON.stringify(Y.state)}));await settle();assert.equal(android.reloads,0);
  let checked=0;Y.Daily={valid(d){checked++;return d.v===1&&d.ms>=0;}};
  Y.Backup.receive('loaded',A.pack({[STATE]:JSON.stringify({...state,dailyLoop:{v:1,ms:-1}})}));await settle();
  assert.ok(checked>0);assert.equal(android.reloads,0);
  android.actions.backupSave();assert.ok(android.file);assert.ok(!JSON.parse(android.file).data[MARK]);
  Y.Backup.receive('saved');const oldFile=A.pack({[STATE]:JSON.stringify(state)});
  Y.Backup.receive('loaded',oldFile);await settle();assert.equal(android.reloads,1);assert.ok(!JSON.parse(t[STATE]).dailyLoop);
  assert.equal(boot(t).g.YQ_MIGRATION.legacy,true);assert.equal(JSON.parse(t[SNAP]).data[STATE],JSON.stringify(state));
  // Interrupted multi-key restore: one key changed, a second fails, then rollback
  // also fails. A cold boot must replay the original bytes before loading core.
  const interrupted={...data}, pre=clone(interrupted);let fail=false;
  const x=boot(interrupted,{fault(k,v){if(fail&&k===STATE&&v!==null)throw Error('quota');
    if(fail&&k==='yq_srs_v1'&&v!==null)throw Error('rollback unavailable');}});
  const before=clone(interrupted);fail=true;
  const large=JSON.stringify({...state,history:Array(50).fill({lesson:'l19',count:2})});
  assert.throws(()=>x.g.YQ_MIGRATION.install({[STATE]:large},false),err=>err.pending===true);
  assert.ok(interrupted[LOG]);assert.ok(x.g.YQ_MIGRATION.leaving);assert.ok(x.g.__YQ_BOOT_BLOCKED__);
  assert.equal(boot(interrupted).g.YQ_MIGRATION.ok,true);assert.deepEqual(interrupted,before);assert.equal(interrupted[SNAP],pre[SNAP]);
  let deny=false;const d={...data}, reset=boot(d,{fault(k,v){if(deny&&k===SNAP&&v===null){deny=false;throw Error('refused');}}});
  const baseline=clone(d);deny=true;
  assert.equal(reset.g.YQ.reset(),false);assert.deepEqual(d,baseline);assert.equal(reset.reloads,0);
  assert.equal(reset.g.YQ_MIGRATION.leaving,false);assert.equal(reset.g.YQ.reset(),false);assert.equal(reset.reloads,1);
  reset.hide();assert.deepEqual(d,platform);assert.equal(boot(d).g.YQ_MIGRATION.legacy,false);
  console.log('OK migration: ordered HTML boot, v1 snapshot, quota, retry, quarantine, restore, reload fences, journal recovery, reset');
})().catch(err=>{console.error(err);process.exitCode=1;});
