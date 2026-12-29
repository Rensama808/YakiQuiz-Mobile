// Mission UI regression: home / preferences / explore / growth states against the
// documented YQ.Daily boundary. Runs offline on the shared learning fixture; the
// host mirrors the candidate mission.js/.css into android/app/assets before running.
const f=require('./learning-fixture.cjs');
const {assert,actions,YQ,ctx,home,state,routes,C,fs,path}=f;
const W=YQ.WordPlan;
const css=fs.readFileSync(path.resolve(__dirname,'../android/app/assets/css/mission.css'),'utf8');
const el=v=>({getAttribute:()=>v,setAttribute(){}});
const choose=(k,v)=>({getAttribute:a=>a==='data-k'?k:v,parentNode:{querySelectorAll:()=>[]}});

// Re-register the candidate mission over the fixture context so routes/actions
// reflect the file under test even if the fixture load order changes.
f.run('js/mission');

// ---- static CSS contract (subtractive industrial theme) ----------------------
assert(!/border-left:\s*[45]px solid var\(--op-y\)/.test(css),'no yellow left frame');
assert.match(css,/\.gw \.gw-example\{[^}]*border-top:2px solid var\(--op-y\)/);
assert.match(css,/\.wp-books \.op-line\[aria-pressed=true\]\{[^}]*border-top:2px solid var\(--op-y\)/);
assert.match(css,/\.atlas \.at-group,\.atlas \.at-summary\{[^}]*border-top:2px solid var\(--op-y\)/);
assert.match(css,/font-variant-numeric:tabular-nums/);
assert.match(css,/\.one-home \.op-main\{min-height:72px/);
assert.match(css,/\.op button\{[^}]*min-height:44px/);
assert.match(css,/min-height:48px/);
assert.match(css,/:focus-visible\{outline:3px solid var\(--ink\)/);
for(const sel of ['.daily-notice','.daily-summary','.daily-feedback','.daily-goal','[data-act=dailyFeedback]'])
  assert(css.includes(sel),'missing stable daily selector '+sel);
assert.match(css,/\.daily-notice p\{[^}]*color:var\(--ink\)/);
// Pressed states must outrank the generic/form button rules that set backgrounds.
assert.match(css,/\.op \.op-options button\[aria-pressed=true\]/,'pressed options outrank form button rules');
assert.match(css,/\.op \.wp-plan\[aria-pressed=true\]\{[^}]*background:var\(--op-y\)/,'pressed plan button outranks .btn.ghost');
assert.match(css,/\[data-act=dailyFeedback\]\[aria-pressed=true\][^{]*\{[^}]*background:var\(--op-y,#e5fa1a\)/,'pressed feedback stays visible outside .op');
// --op-y is scoped to .op; daily checkpoint HTML also lands in drill pages without it.
assert.match(css,/\.daily-summary\{[^}]*border-top:3px solid var\(--op-y,#e5fa1a\)/,'daily summary works outside .op');
assert.match(css,/\.daily-summary\+\.op-line\{[^}]*min-height:48px/,'rest button next to a summary stays visible outside .op');
// Pin row: link + unstar share one row; notice sits below the CTA, compact on small screens.
assert.match(css,/\.op-pin\{[^}]*display:flex/);
assert.match(css,/\.op-pin \.op-line\{[^}]*flex:1/);
assert.match(css,/\.daily-notice\{[^}]*margin:12px 0 0/,'notice follows the primary action');
assert.match(css,/@media\(max-height:740px\)\{\.op\.one-home\{padding-top:10px\}\.one-home \.op-scene\{min-height:155px\}/,'short screens keep the CTA in the first viewport');
console.log('PASS css: no colored left frame, tabular numerals, 44/48/72 targets, focus ring, daily selectors, pressed specificity, --op-y fallbacks');

// ---- controlled Daily stub at the documented interface -----------------------
function withDaily(opts,fn){
  const saved=YQ.Daily,calls=[];
  const info=Object.assign({activeMs:0,done:false,returning:false,notice:'',easy:false},opts);
  const D={
    info(){calls.push('info');return Object.assign({},info);},
    stop(){calls.push('stop');},
    dismiss(){calls.push('dismiss');info.notice='';},
    start(stage,unit,node,solo,resume){calls.push('start');D.args={stage,unit,node,solo,resume};},
    begin(){calls.push('begin');},
    checkpoint(){calls.push('checkpoint');return '<div class="daily-summary"><h2>今日目标已完成</h2></div>';},
    valid(v){return !!v&&v.v===1;},
    calls
  };
  YQ.Daily=D;
  try{fn(D,calls);}finally{YQ.Daily=saved;}
}
const unit={id:'uX',title:'单元',lesson:{i:2}},node={kind:'kana',title:'第一课'};
const counts={done:1,total:18};

// ---- safe degradation when Daily is absent: one Guided group, no old chain ---
(function(){
  const saved=YQ.Daily;YQ.Daily=undefined;
  const drill=ctx.YQ_QUIZ.startDrill,before=YQ.Personal.before;
  let drills=0,befores=0;
  ctx.YQ_QUIZ.startDrill=()=>{drills++;return true;};
  YQ.Personal.before=(s,u,cb)=>{befores++;cb();};
  state.settings.studyMode='mixed';
  const html=home();
  assert.match(html,/综合学习/);
  assert(!/先练一小组词/.test(html),'caption must not promise a word warm-up');
  actions.opStudy();
  assert.match(routes['/guided'](),/猫/);
  assert.equal(drills,0,'no adaptive warm-up drill in degradation');
  assert.equal(befores,0,'no Personal.before gate in degradation');
  ctx.YQ_QUIZ.startDrill=drill;YQ.Personal.before=before;
  YQ.Daily=saved;
  console.log('PASS Daily absent: one Guided group reaches the words, no three-step warm-up chain');
})();
(function(){
  const saved=YQ.Daily;YQ.Daily=undefined;
  const gs=YQ.Guided.start,ol=YQ.launchStudyNode;
  let args=null,launched=0;
  YQ.Guided.start=(stage,u,solo,resume)=>{args={stage,unit:u,solo,resume};};
  YQ.launchStudyNode=(kind,u,lesson)=>{launched++;args.launched=[kind,u,lesson];};
  YQ.Mission.home('N5',unit,node,counts,0,0);
  actions.opStudy();
  assert(args,'degradation starts Guided');
  assert.equal(args.solo,false);assert.equal(typeof args.resume,'function');
  assert.equal(launched,0);
  args.resume();
  assert.equal(launched,1);assert.deepEqual(args.launched,['kana','uX',2]);
  YQ.Guided.start=gs;YQ.launchStudyNode=ol;YQ.Daily=saved;
  console.log('PASS degradation resume goes straight to the real node');
})();

// ---- home stops the clock before reading state; notice is non-blocking -------
withDaily({notice:'upgrade'},(D,calls)=>{
  const html=YQ.Mission.home('N5',unit,node,counts,0,0);
  assert.equal(calls[0],'stop');assert.equal(calls[1],'info');
  assert.match(html,/daily-notice/);assert.match(html,/学习计划已升级为每日目标/);
  assert.match(html,/data-act="opDismissNotice"/);assert.match(html,/data-act="opEdit"/);
  assert.match(html,/data-act="opStudy"/);
  assert(!/data-act="opStudy"[^>]*disabled/.test(html));
  assert(!/先练一小组词/.test(html),'caption must not hard-code a word pre-task');
  assert(html.indexOf('data-act="opStudy"')<html.indexOf('daily-notice'),'notice sits after the primary CTA');
});
withDaily({notice:'new'},(D)=>{
  const html=YQ.Mission.home('S0',null,null,{done:0,total:18},0,0);
  assert.match(html,/第一次来/);
  assert(html.indexOf('data-act="opStudy"')<html.indexOf('daily-notice'));
});
withDaily({notice:''},(D)=>{
  assert(!/daily-notice/.test(YQ.Mission.home('N5',unit,node,counts,0,0)));
});
withDaily({done:true},(D)=>{
  assert.match(YQ.Mission.home('N5',unit,node,{done:3,total:18},0,5),/今日目标已完成/);
});
withDaily({done:false},(D)=>{
  assert(!/今日目标已完成/.test(YQ.Mission.home('N5',unit,node,{done:18,total:18},0,9)),'done comes from D.info(), not local counts');
});
withDaily({returning:true},(D)=>{
  assert.match(YQ.Mission.home('N5',unit,node,counts,0,0),/欢迎回来/);
});
withDaily({notice:'upgrade'},(D,calls)=>{
  YQ.Mission.home('N5',unit,node,counts,0,0);
  actions.opDismissNotice();
  assert(calls.includes('dismiss'));
});
console.log('PASS home: stop->info order, notice below CTA, done/returning captions, no warm-up promise');

// ---- opStudy: single fire, Daily assignment, resume hits the real node -------
withDaily({},(D,calls)=>{
  let launched=0,args=null;const ol=YQ.launchStudyNode;
  YQ.launchStudyNode=(kind,u,lesson)=>{launched++;args=[kind,u,lesson];};
  YQ.Mission.home('N5',unit,node,counts,0,0);
  actions.opStudy();
  assert.equal(calls.filter(c=>c==='start').length,1);
  assert.equal(D.args.stage,'N5');assert.equal(D.args.unit,unit);assert.equal(D.args.node,node);
  assert.equal(D.args.solo,false);assert.equal(typeof D.args.resume,'function');
  assert.equal(launched,0);
  assert.match(routes['/guided'](),/返回首页/); // no extra warm-up ran
  D.args.resume();
  assert.equal(launched,1);assert.deepEqual(args,['kana','uX',2]);
  actions.opStudy(); // second tap is inert
  assert.equal(calls.filter(c=>c==='start').length,1);
  YQ.launchStudyNode=ol;
});
withDaily({},(D)=>{
  let to=null;const og=YQ.go;YQ.go=r=>{to=r;};
  YQ.Mission.home('N5',null,null,{done:18,total:18},0,0);
  actions.opStudy();
  D.args.resume();
  assert.equal(to,'/roadmap');
  YQ.go=og;
});
withDaily({},(D,calls)=>{
  state.settings.studyMode='words';state.settings.wordBook='N5';
  YQ.Mission.home('N5',null,null,{done:0,total:18},0,0);
  actions.opStudy();
  assert.equal(calls.filter(c=>c==='start').length,1);assert.equal(D.args.solo,true);
  state.settings.studyMode='mixed';
});
console.log('PASS opStudy: one trigger, D.start(stage,unit,node,solo,resume), resume->real node/roadmap');

// ---- gate and word-book branches stay independent of Daily -------------------
withDaily({},(D,calls)=>{
  const F=YQ.Foundation,P=YQ.Progress;
  const on=F.needsCheck,or=F.result,oc=P.stageComplete,oo=F.open;
  F.needsCheck=()=>true;P.stageComplete=()=>true;F.result=()=>({rounds:0,score:0,miss:[],status:'open'});
  let opened=0;F.open=()=>{opened++;};
  const html=YQ.Mission.home('N5',null,null,{done:18,total:18},0,0);
  assert.match(html,/data-kind="check"/);assert.match(html,/去小测/);
  actions.opStudy();
  assert.equal(opened,1);assert.equal(calls.filter(c=>c==='start').length,0);
  F.needsCheck=on;F.result=or;P.stageComplete=oc;F.open=oo;
});
withDaily({},(D,calls)=>{
  state.settings.studyMode='words';state.settings.wordBook='plan';
  let dict=0;const od=YQ.openWordDictionary;YQ.openWordDictionary=()=>{dict++;};
  assert.match(YQ.Mission.home('N5',null,null,{done:0,total:18},0,0),/去查词/);
  actions.opStudy();
  assert.equal(dict,1);assert.equal(calls.filter(c=>c==='start').length,0);
  YQ.openWordDictionary=od;state.settings.studyMode='mixed';
});
withDaily({},(D,calls)=>{
  state.settings.studyMode='words';
  const os=W.summary,of=W.focused,ose=W.selected,ob=W.openBooks;
  W.focused=()=>true;W.selected=()=>'N5';W.summary=()=>({total:2,practiced:2,due:0,pending:0,marked:0,mastered:2});
  let books=0;W.openBooks=()=>{books++;};
  assert.match(YQ.Mission.home('N5',null,null,{done:0,total:18},0,0),/换一本词书/);
  actions.opStudy();
  assert.equal(books,1);assert.equal(calls.filter(c=>c==='start').length,0);
  W.summary=os;W.focused=of;W.selected=ose;W.openBooks=ob;state.settings.studyMode='mixed';
});
console.log('PASS gate / empty book / finished book bypass Daily assignment');

// ---- preferences sheet: first run shows three options, existing keeps sound --
withDaily({notice:''},(D)=>{
  const or=C.ready;
  C.ready=()=>false;actions.opEdit();
  assert.match(f.html,/data-first="true"/);
  for(const k of ['stage','goal','minutes'])assert(f.html.includes('data-k="'+k+'"'));
  assert(!f.html.includes('data-k="quiet"'),'first run must not ask sound');
  assert.match(f.html,/opSkipSetup/);
  C.ready=()=>true;actions.opEdit();
  assert.match(f.html,/data-first="false"/);assert(f.html.includes('data-k="quiet"'));
  // legacy media/work stays visible; primary goals render when coach provides them
  C.configure(null,'media',10,false);actions.opEdit();
  assert(f.html.includes('data-v="media"'));
  for(const k of ['daily','exam','fun'])assert(f.html.includes('data-v="'+k+'"'));
  for(const k of ['reading','listening'])if(C.goals[k])assert(f.html.includes('data-v="'+k+'"'));
  C.ready=or;C.configure(null,'daily',10,false);
  console.log('PASS setup: 3 options + skip on first run, sound kept for existing, legacy goal visible');
});
// Mute makes Coach.ready true, but a Daily 'new' notice must keep the 3-option form.
withDaily({notice:'new'},(D)=>{
  const q0=C.quiet(),stage=YQ.Progress.getProfile().startStage;
  actions.opQuiet();
  assert(C.ready(),'mute tap marks the profile ready');
  actions.opEdit();
  assert.match(f.html,/data-first="true"/,'mute must not turn a newcomer into an existing user');
  assert(!f.html.includes('data-k="quiet"'));
  assert.match(f.html,/opSkipSetup/);
  assert.equal(YQ.Progress.getProfile().startStage,stage,'mute never rewrites the start stage');
  actions.opQuiet();assert.equal(C.quiet(),q0);
  console.log('PASS mute key keeps first-run form and old start stage');
});

// ---- opSave only rewrites the start stage on an explicit change --------------
(function(){
  const oc=C.configure;let configured=null;
  const stage0=YQ.Progress.getProfile().startStage;
  actions.opEdit();
  actions.opChoose(choose('goal','exam'));actions.opChoose(choose('minutes','20'));
  C.configure=(s,g,m,q)=>{configured=[s,g,m,q];return oc(s,g,m,q);};
  actions.opSave();
  assert.equal(configured[0],null);assert.equal(configured[1],'exam');assert.equal(configured[2],20);
  const target=stage0==='S0'?'N5':'S0';
  actions.opEdit();actions.opChoose(choose('stage',target));
  configured=null;actions.opSave();
  assert.equal(configured[0],target);
  C.configure=oc;
  console.log('PASS opSave: null stage unless explicitly changed');
})();

// ---- skip never resets prefs / start stage / mute ----------------------------
(function(){
  C.configure(null,'daily',10,false);
  const prefs=JSON.stringify(C.prefs()),stage=YQ.Progress.getProfile().startStage;
  const oc=C.configure;let called=0;C.configure=(...a)=>{called++;return oc(...a);};
  actions.opSkipSetup();
  C.configure=oc;
  assert.equal(called,0);assert.equal(JSON.stringify(C.prefs()),prefs);
  assert.equal(YQ.Progress.getProfile().startStage,stage);
  console.log('PASS skip does not reset');
})();
// Skip on home really starts learning right away (no form save required).
withDaily({},(D,calls)=>{
  const prefs=JSON.stringify(C.prefs()),stage=YQ.Progress.getProfile().startStage;
  YQ.Mission.home('N5',unit,node,counts,0,0);
  actions.opEdit();
  actions.opSkipSetup();
  assert(calls.includes('dismiss'));
  assert.equal(calls.filter(c=>c==='start').length,1,'skip enters learning immediately');
  assert.equal(D.args.node,node);assert.equal(D.args.solo,false);
  assert.equal(JSON.stringify(C.prefs()),prefs);
  assert.equal(YQ.Progress.getProfile().startStage,stage);
  actions.opStudy(); // the skip consumed the launch; a second tap is inert
  assert.equal(calls.filter(c=>c==='start').length,1);
  console.log('PASS skip on home starts learning once without resetting');
});
// A stale launch from an earlier home visit must not fire when the sheet is on /me.
withDaily({notice:'new'},(D,calls)=>{
  YQ.Mission.home('N5',unit,node,counts,0,0);
  f.navigate('/me');
  actions.opEdit();
  assert.match(f.html,/opSkipSetup/);
  actions.opSkipSetup();
  assert(calls.includes('dismiss'));
  assert.equal(calls.filter(c=>c==='start').length,0,'no stale launch away from home');
  f.navigate('/home');
  console.log('PASS skip away from home never fires a stale launch');
});

// ---- opQuiet toggles mute independently --------------------------------------
(function(){
  const q0=C.quiet();actions.opQuiet();assert.equal(C.quiet(),!q0);
  actions.opQuiet();assert.equal(C.quiet(),q0);
  console.log('PASS opQuiet preserved');
})();

// ---- explore: one actionable entry per tool, pins move out of the grid -------
(function(){
  const og=ctx.document.getElementById;
  ctx.document.getElementById=id=>id==='view'?{scrollTop:0}:og(id);
  const all=['/roadmap','/learn','/learn/words','/kanji','/learn/lessons','/practice','/review','/lookup','/lab','/me/wrong','/atlas'];
  const count=(html,to)=>html.split('data-to="'+to+'"').length-1;
  const reviewRegion=html=>{
    const key='<h3 class="jp-heading">复习</h3>';
    return html.includes(key)?html.split(key)[1].split('<h3 class="jp-heading">自由练习</h3>')[0]:'';
  };
  // Default: every tool exactly once; counting actionable data-to entries, not
  // raw text (aria-labels like 固定言の庭 must not inflate the count).
  let html=routes['/explore']();
  assert.equal(count(html,'/atlas'),1,'exactly one actionable 言の庭 entry');
  assert.match(html,/data-to="\/atlas"><span>言の庭/,'atlas keeps its accessible name');
  for(const to of all)assert.equal(count(html,to),1,'one entry per tool '+to);
  assert(!html.includes('op-pins'));
  const rev=reviewRegion(html);
  assert(rev.includes('data-to="/review"')&&rev.includes('data-to="/me/wrong"'),'unpinned review tools share one 复习 heading');
  assert.match(html,/aria-label="固定言の庭" aria-pressed="false" data-act="opPin" data-v="10"/);
  assert.match(html,/aria-label="固定间隔复习" aria-pressed="false" data-act="opPin" data-v="6"/);
  assert.match(html,/aria-label="固定主线路线" aria-pressed="false" data-act="opPin" data-v="0"/);
  // Pin atlas: it moves to the pin row with an unstar, leaving the grid.
  actions.opPin(el('10'));assert(C.prefs().pins.includes('/atlas'));
  html=routes['/explore']();
  assert.match(html,/op-pins/);
  assert.equal(count(html,'/atlas'),1,'pinned atlas must not duplicate');
  assert.match(html,/data-to="\/atlas">言の庭<b aria-hidden="true">/,'pin row keeps the accessible name');
  assert.match(html,/aria-label="取消固定言の庭" aria-pressed="true" data-act="opPin" data-v="10"/,'pin row has an unstar with the original index');
  assert(!html.split('<h3 class="jp-heading">自由练习</h3>')[1].includes('data-to="/atlas"'),'pinned atlas leaves the grid');
  for(const to of all)assert.equal(count(html,to),1);
  // Unpin atlas: back to a single grid entry with a star.
  actions.opPin(el('10'));assert(!C.prefs().pins.includes('/atlas'));
  html=routes['/explore']();
  assert.equal(count(html,'/atlas'),1);
  assert(!html.includes('op-pins'));
  assert.match(html,/aria-label="固定言の庭" aria-pressed="false" data-act="opPin" data-v="10"/);
  assert.match(html,/data-to="\/atlas"><span>言の庭/);
  // Other tools: pinning /review moves it out of the 复习 group, /me/wrong stays.
  actions.opPin(el('6'));
  html=routes['/explore']();
  assert.equal(count(html,'/review'),1);
  assert.match(html,/aria-label="取消固定间隔复习" aria-pressed="true" data-act="opPin" data-v="6"/);
  let region=reviewRegion(html);
  assert(!region.includes('data-to="/review"'));
  assert(region.includes('data-to="/me/wrong"'));
  // Pin /me/wrong too: the empty 复习 heading disappears, entries stay unique.
  actions.opPin(el('9'));
  html=routes['/explore']();
  assert.equal(count(html,'/me/wrong'),1);
  assert(!html.includes('<h3 class="jp-heading">复习</h3>'),'empty review group hides its heading');
  assert.match(html,/aria-label="取消固定错题本" aria-pressed="true" data-act="opPin" data-v="9"/);
  // Unpin both: the shared 复习 group returns with one entry each.
  actions.opPin(el('6'));actions.opPin(el('9'));
  html=routes['/explore']();
  region=reviewRegion(html);
  assert(region.includes('data-to="/review"')&&region.includes('data-to="/me/wrong"'));
  // A non-review tool also moves out and back without duplication.
  actions.opPin(el('7'));
  html=routes['/explore']();
  assert.equal(count(html,'/lookup'),1);
  assert.match(html,/aria-label="取消固定查表" aria-pressed="true" data-act="opPin" data-v="7"/);
  assert(!html.split('<h3 class="jp-heading">自由练习</h3>')[1].includes('data-to="/lookup"'));
  actions.opPin(el('7'));
  html=routes['/explore']();
  assert.equal(C.prefs().pins.length,0);
  for(const to of all)assert.equal(count(html,to),1,'all legacy deep links preserved');
  ctx.document.getElementById=og;
  console.log('PASS explore: single actionable atlas, unified 复习 group, pin/unpin moves entries, all legacy routes');
})();

// ---- growth + profile still render -------------------------------------------
assert.match(routes['/growth'](),/练习足迹|第一次练习/);
assert.match(YQ.Mission.profile(),/我的学习通行证/);
console.log('PASS growth and profile render');

// ---- real Daily integration smoke (when the fixture loads Codex daily.js) ----
if(YQ.Daily){
  const info=YQ.Daily.info();
  assert.equal(typeof info.activeMs,'number');assert.equal(typeof info.done,'boolean');
  assert(['new','upgrade',''].includes(info.notice));
  assert.match(home(),/data-act="opStudy"/);
  console.log('PASS real Daily info shape + home integration');
}
console.log('PASS mission-ui regression complete');
