/* Local civil days, monotonic elapsed time. A checkpoint never grants course credit. */
(function(g){
  'use strict';
  var Y=g.YQ,C=Y.Coach,D={},doc=g.document,DAY=86400000;
  var active=false,blurred=false,hidden=!!doc.hidden,away=false,stamp=null,wall,until,timer;
  var current,dirty=false,failed=false,summary='',serial=0,visit=0,busy=false,choice='',pause=null;
  var pending=Object.create(null),light=false;
  function mono(){return Math.floor(g.performance&&g.performance.now?g.performance.now():Date.now());}
  function ordinal(ms){
    var d=new Date(ms);
    return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY;
  }
  var valid=g.YQ_ARCHIVE.validators.daily;
  function state(){
    var x=Y.state.dailyLoop;
    if(!x||x!==current){
      if(!valid(x)){
        var last=Date.parse((Y.state.stats.last||'')+'T12:00:00');
        x=Y.state.dailyLoop={v:1,day:ordinal(Date.now()),last:last>0?ordinal(last):0,ms:0,
          seen:false,reported:0,pre:'',groups:0,misses:0,feedback:''};
      }
      current=x;stamp=null;active=busy=dirty=failed=false;visit++;summary='';pause=null;
      pending=Object.create(null);light=false;
    }
    return x;
  }
  function roll(x,day){
    if(x.day===day)return;
    x.previousMs=day===x.day+1?x.ms:0;
    x.day=day;x.pre='';x.ms=x.reported=0;dirty=true;
  }
  function tick(){
    var x=state(),now=Date.now(),m=mono(),day=ordinal(now);
    if(stamp!==null){
      var dt=Math.max(0,Math.min(m,until)-stamp);
      // Assign only the active prefix of a long idle interval, never its tail.
      if(dt){
        var midnight=new Date(now);midnight.setHours(0,0,0,0);
        var before=ordinal(wall)===day?0:Math.max(0,Math.min(dt,midnight.getTime()-wall));
        if(before)x.ms=Math.min(2*DAY,x.ms+before);
        roll(x,day);
        if(dt>before)x.ms=Math.min(2*DAY,x.ms+dt-before);
        dirty=true;
      }
      stamp=m;wall=now;
    }
    roll(x,day);return x;
  }
  function status(){
    var el=doc.getElementById('daily-retry');
    if(!failed){if(el&&el.parentNode)el.parentNode.removeChild(el);return;}
    if(el||!doc.body||!doc.createElement)return;
    el=doc.createElement('button');el.id='daily-retry';el.setAttribute('data-act','dailyRetry');
    el.className='op-line';el.style.cssText='position:fixed;top:env(safe-area-inset-top,0px);left:5%;width:90%;min-height:48px;z-index:99999;background:#fff;color:#111';
    el.textContent='进度未保存，点此重试';doc.body.appendChild(el);
  }
  function save(){
    if(g.YQ_MIGRATION&&g.YQ_MIGRATION.leaving)return false;
    var ok=true;
    try{
      if(!g.YQ_ARCHIVE.flushPending())ok=false;
      if(!C.flush())ok=false;
      if(g.YQ_SRS&&g.YQ_SRS.flush()===false)ok=false;
      Object.keys(pending).forEach(function(k){if(pending[k]()!==false)delete pending[k];else ok=false;});
      if(Y.save(true)===false)ok=false;
    }catch(err){ok=false;}
    if(!ok&&!failed)Y.toast('进度未保存，请释放空间后重试');
    failed=dirty=!ok;status();return ok;
  }
  function suspend(){
    if(g.YQ_MIGRATION&&g.YQ_MIGRATION.leaving){stamp=null;g.clearTimeout(timer);return;}
    tick();stamp=null;g.clearTimeout(timer);
    if(dirty)save();
  }
  function touch(){
    if(!active||hidden||blurred||away)return;
    tick();stamp=mono();wall=Date.now();until=stamp+45000;
    g.clearTimeout(timer);timer=g.setTimeout(suspend,45000);
  }
  function begin(extension){
    var x=state();if(active||pause)return;
    // Optional dialogue resumes this receipt, including any prior rating.
    if(extension===true&&summary){active=true;touch();return;}
    light=info().easy;
    active=true;summary='';choice='';serial++;touch();
  }
  function stop(){suspend();active=busy=light=false;}
  function leave(){stop();visit++;pause=null;light=false;}
  function info(){
    var x=tick(),back=!!x.last&&x.day-x.last>=3;
    return {activeMs:x.ms,done:x.reported>=C.prefs().minutes,returning:back,
      notice:x.seen?'':g.YQ_MIGRATION&&g.YQ_MIGRATION.legacy?'upgrade':'new',
      easy:!Y.state.settings.fixedPractice&&(back||light||x.feedback==='hard'||x.misses>=2)};
  }
  function dismiss(){var x=tick();if(!x.seen){x.seen=true;save();}}
  function checkpoint(outcome,extension){
    var x=tick(),extra=extension===true&&active&&!!summary;
    if(summary&&!extra)return receipt();
    if(extra)serial++;
    else {choice='';x.feedback='';}
    stamp=null;g.clearTimeout(timer);active=busy=false;x.last=x.day;x.groups=Math.min(100000000,x.groups+1);
    var target=C.prefs().minutes,goal=x.ms>=target*60000&&x.reported<target;
    if(goal)x.reported=target;
    light=false;
    summary='<section class="daily-summary">'+(goal?'<h3 class="daily-goal">今日目标已完成</h3>':'')+
      '<p>'+Y.esc(String(outcome||''))+'</p><div class="daily-feedback" role="group" aria-label="这组难度如何？">'+
      ['hard','ok','easy'].map(function(v,i){return '<button type="button" data-act="dailyFeedback" data-group="'+serial+'" data-v="'+v+'" aria-pressed="false">'+['太难','刚好','太简单'][i]+'</button>';}).join('')+'</div></section>';
    save();return receipt();
  }
  function receipt(){
    if(!choice)return summary;
    return summary.replace('data-v="'+choice+'" aria-pressed="false"','data-v="'+choice+'" aria-pressed="true"');
  }
  function feedback(el){
    var v=typeof el==='string'?el:el.getAttribute('data-v'),id=el.dataset&&el.dataset.group;
    if(active||!summary||id&&+id!==serial||['hard','ok','easy'].indexOf(v)<0||choice===v)return;
    choice=state().feedback=v;save();
    if(el.parentNode)Array.prototype.forEach.call(el.parentNode.querySelectorAll('button'),function(b){b.setAttribute('aria-pressed',String(b===el));});
  }
  // Dismiss stays on the current exercise unless the caller explicitly opts in.
  function boundary(text,next,force,onDismiss){
    var x=tick();
    if(pause)return true;
    if(!active)return false;
    var target=C.prefs().minutes;
    if(!force&&(x.ms<target*60000||x.reported>=target))return false;
    if(Y.isSheetOpen&&Y.isSheetOpen())return false;
    var html=checkpoint(text),p=pause={id:serial,next:next};
    Y.sheet('<div class="op">'+html+'<button class="op-main" data-act="dailyContinue" data-v="'+p.id+'">继续学习</button>'+
      '<button class="op-line" data-act="dailyRest" data-v="'+p.id+'">先休息</button></div>',
      {onDismiss:function(){
        if(pause!==p)return;
        pause=null;
        if(next!==stop)begin();
        if(onDismiss)onDismiss();
      }});
    return true;
  }
  function decide(el,rest){
    var p=pause;if(!p||+el.getAttribute('data-v')!==p.id)return;
    pause=null;Y.closeSheet();
    if(rest){leave();Y.stopSpeak();Y.cancelCampaignNode();Y.go('/home',true);return;}
    if(p.next!==stop)begin();
    if(p.next)p.next();
  }
  Y.action('dailyContinue',function(el){decide(el,false);});
  Y.action('dailyRest',function(el){decide(el,true);});
  Y.action('dailyRetry',function(){if(failed&&save())Y.toast('已保存');});
  Y.action('dailyFeedback',feedback);
  function listen(target,name,fn){if(target.addEventListener)target.addEventListener(name,fn,true);}
  ['pointerdown','touchstart','keydown','input','click','wheel','touchmove'].forEach(function(k){listen(doc,k,touch);});
  listen(doc,'visibilitychange',function(){hidden=!!doc.hidden||doc.visibilityState==='hidden';if(hidden)suspend();else touch();});
  listen(g,'blur',function(){blurred=true;suspend();});
  listen(g,'focus',function(){blurred=false;touch();});
  listen(g,'pagehide',function(){away=true;suspend();});
  listen(g,'pageshow',function(){away=false;touch();});
  listen(g,'hashchange',function(){
    if(!/^#\/(?:guided|foundation|lesson\/[^/?]+|quiz|kana-drill|word-drill|flick-drill(?:\/[^/?]+)?)(?:\?|$)/.test(g.location.hash||''))leave();
  });

  function start(stage,unit,node,solo,resume){
    var x=tick();if(busy||active||pause)return;
    var key=node&&unit?stage+':'+unit.id+':'+node.kind:'',prior=x.pre;
    var flags=info(),goal=C.prefs().goal,fixed=!!Y.state.settings.fixedPractice;
    // Reserve one gentle start per absence (or difficult day), not a permanent
    // override of objective errors. Merely opening it never changes last.
    var gentle=!fixed&&flags.easy&&(flags.returning?(!x.softDay||x.softDay<=x.last):x.softDay!==x.day);
    var token=++visit,used=false,first=!prior&&!x.groups&&!x.last,fast=x.feedback==='easy'&&!fixed;
    function course(){
      if(used||token!==visit)return;
      used=true;busy=true;
      if(!node){stop();if(resume)resume();else Y.go('/roadmap');return;}
      begin();resume();
    }
    busy=true;x.seen=true;
    // Reserve this visit before navigation. Even abandoning a primer cannot trap a learner.
    if(key&&!solo)x.pre=key;
    if(gentle&&!solo&&node&&key!==prior)x.softDay=x.day;
    save();
    if(!solo&&(!node||prior===key))return course();
    begin();
    if(solo)return Y.Guided.start(stage,unit,true,null);
    if(first&&stage==='S0'&&goal==='daily')return Y.Guided.start(stage,unit,false,course);
    if(gentle){
      var familiar=Y.Personal.target(stage,'reading',true);
      if(familiar)return Y.Personal.single(stage,familiar,course);
      return Y.Guided.start(stage,unit,false,course);
    }
    var q=Y.Personal.weak(stage,unit,true);
    if(q&&!q.review)return Y.Personal.single(stage,q,course);
    // A single live plan per launch. Do not re-scan Atlas or build a second queue after the primer.
    var round=C.round(stage,unit,node,true),question=round.next();
    function warm(){
      return question&&g.YQ_QUIZ.startDrill({title:'今日学习',level:stage,questions:[question],adaptive:round,resume:course,daily:true});
    }
    if(question&&(question.adapt.weak||question.adapt.atlas)&&warm())return;
    if(q)return Y.Personal.single(stage,q,course);
    var part=Y.Foundation.suggest(stage,unit);
    if(!fixed&&(goal==='listening'||goal==='reading'||goal==='exam'||goal==='work')){
      var task=Y.Personal.target(stage,goal,false);
      if(task)return Y.Personal.single(stage,task,course);
    }
    if(part&&(!first&&node.no===2||!fixed&&goal==='exam'))return Y.Foundation.lesson(part,course);
    if(!fixed&&(goal==='daily'||goal==='fun'||goal==='media')&&node.no===1&&!fast)
      return Y.Guided.start(stage,unit,false,course);
    if(warm())return;
    if(part&&node.no!==3&&!fast)return Y.Foundation.lesson(part,course);
    if(node.no===3||fast)return course();
    Y.Guided.start(stage,unit,false,course);
  }
  D.valid=valid;D.start=start;D.begin=begin;D.stop=stop;D.dismiss=dismiss;
  D.receipt=receipt;D.info=info;D.checkpoint=checkpoint;D.feedback=feedback;
  // Internal campaign hooks. Save retries re-serialize current records, never replay an answer.
  D.leave=leave;D.boundary=boundary;D.paused=function(){return !!pause;};
  D.commit=function(){tick();return save();};
  D.defer=function(name,flush){state();if(flush)pending[name]=flush;failed=dirty=true;status();};
  D.attempt=function(ok){
    if(!active)return;
    var x=tick();x.last=x.day;x.feedback='';dirty=true;
    if(typeof ok==='boolean')x.misses=ok?0:Math.min(2,x.misses+1);
  };
  Y.Daily=D;
  if(g.YQ_ARCHIVE.hasPending())D.defer();
})(window);
