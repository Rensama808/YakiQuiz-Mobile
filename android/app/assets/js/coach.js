/* Local learning policy. Evidence describes observed tasks, not proficiency estimates. */
(function(g){
  'use strict';
  var Y=g.YQ, KEY='yq_coach_v1', DAY=86400000;
  var goals={reading:'阅读理解',listening:'听力训练',daily:'日常交流',exam:'JLPT 备考',media:'动漫游戏',work:'留学工作',fun:'兴趣学习'};
  var skills={kana:'假名辨认',listen:'听音辨义',spell:'单词拼写',meaning:'看词辨义',use:'句型理解',recall:'主动回想'};
  var emphasis={reading:['meaning','use'],listening:['listen'],daily:['listen','use'],exam:['meaning','use'],media:['listen','meaning'],work:['spell','use'],fun:['recall','kana']};
  var data, warned=false, revision=0;
  function date(at){var d=new Date(at);return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');}
  var valid=g.YQ_ARCHIVE.validators.coach;
  function load(){
    var raw;
    try{raw=JSON.parse(g.YQ_ARCHIVE.current(KEY));}catch(ignore){}
    return valid(raw)?raw:{v:1,items:{},goal:'daily',minutes:10,pins:[]};
  }
  data=load();
  function day(){
    var key=date(Date.now());
    if(!data.day || data.day.key!==key || !data.day.seen)data.day={key:key,answers:0,returns:0,seen:{},skipped:{}};
    // Legacy seen entries may be skips. Snapshot only those already present.
    if(!data.day.skipped){
      data.day.skipped={};
      Object.keys(data.day.seen).forEach(function(id){
        if(/^(s|v|k):/.test(id))data.day.skipped[id]=true;
      });
    }
    return data.day;
  }
  function persist(){
    if(g.YQ_MIGRATION&&g.YQ_MIGRATION.leaving)return false;
    revision++;
    try{g.YQ_ARCHIVE.put(KEY,JSON.stringify(data));warned=false;return true;}
    catch(e){if(Y.Daily)Y.Daily.defer();else if(!warned)Y.toast('学习档案尚未保存');warned=true;return false;}
  }
  function configure(stage,goal,minutes,quiet){
    if(!Object.prototype.hasOwnProperty.call(goals,goal)||[5,10,20,30].indexOf(minutes)<0)return false;
    if(g.YQ_MIGRATION&&g.YQ_MIGRATION.leaving)return false;
    // On a quota failure both intended settings stay live, marked for retry.
    var stageSaved=stage?Y.Progress.setStartStage(stage):!g.YQ_ARCHIVE.hasPending('yq_progress_v1');
    if(stage&&!stageSaved&&Y.Progress.getProfile().startStage!==stage)return false;
    data.goal=goal;data.minutes=minutes;data.ready=true;data.quiet=!!quiet;
    if(data.quiet && Y.stopSpeak)Y.stopSpeak();
    return persist()&&stageSaved;
  }
  function record(id,skill,ok,meta){
    if(meta&&meta.assisted||g.YQ_MIGRATION&&g.YQ_MIGRATION.leaving)return;
    if(skill==='listen'&&(data.quiet||!meta||meta.verified!==true))return;
    if(!id || !Object.prototype.hasOwnProperty.call(skills,skill) || !/^(?:s:|v:|k:)/.test(id))return;
    var group=data.items[id]||(data.items[id]={});
    var v=group[skill]||(group[skill]={n:0,right:0,run:0,trend:0});
    var now=Date.now();
    var objective=skill!=='recall';
    // Old streaks have only last. Anchor once, before subsequent attempts move it.
    if(objective && v.run && v.promotedAt===undefined)v.promotedAt=v.last;
    // A failure on a new study day starts its own retention window. Repeated
    // misses in the original successful session keep that session's anchor.
    var anchor=v.promotedAt, miss=objective&&v.n&&!v.run ? v.due-600000 : null;
    if(miss!==null && (anchor===undefined || date(anchor)!==date(miss)))anchor=miss;
    var advance=!objective || !v.n || (
      (miss===null || (v.due<=now && date(miss)!==date(now))) &&
      (anchor===undefined || (date(anchor)!==date(now) && now-anchor>=6*3600000))
    );
    // A clock rollback must not make the saved profile invalid.
    if(objective && v.promotedAt>now)v.promotedAt=now;
    // Foundation hints respond immediately. Seed older records before changing run.
    if(objective && id.indexOf('s:foundation:')===0){
      v.hintRun=ok?Math.min(2,(v.hintRun===undefined?v.run:v.hintRun)+1):0;
    }
    v.n++;v.right+=ok?1:0;v.last=now;
    if(!ok || advance){
      v.run=ok?v.run+1:0;
      v.trend=0.65*v.trend+(ok?0:0.35);
      if(objective)delete v.corrected;
      if(objective && ok)v.promotedAt=now;
    }else if(objective && v.run===0){
      v.corrected=true;
    }
    if(Y.Daily&&Y.Daily.attempt)Y.Daily.attempt(objective?!!ok:undefined);
    if(Y.Personal)Y.Personal.observe(id,skill,ok,meta);
    if(!ok)v.due=now+600000;
    else if(advance){
      var factor=Y.Personal&&objective?Y.Personal.tune(skill).factor:1;
      v.due=now+Math.round([1,3,7,14,30][Math.min(4,v.run-1)]*DAY*factor);
    }
    if(skill==='recall')day().returns++;else day().answers++;
    day().seen[id]=now;
    persist();
  }
  function word(w,skill,ok,meta){if(w && w.w)record(g.YQ_SRS.vocabKey(w.w,w.r||''),skill,ok,meta);}
  function evidence(id,skill){var group=data.items[id];return group && group[skill];}
  function focus(id,at){
    var group=data.items[id]||{}, chosen=null;
    Object.keys(skills).forEach(function(skill){
      var v=group[skill];
      if(!v || !v.n || (skill==='listen' && data.quiet))return;
      if(skill==='recall' && chosen)return;
      var late=Math.max(0,at-v.due)/DAY;
      var need=Math.min(1,v.trend+Math.min(0.35,late/14)+(v.run===0?0.2:0));
      var boost=emphasis[data.goal].indexOf(skill)>=0?0.1:0;
      if(!chosen || need+boost>chosen.need+chosen.boost)chosen={skill:skill,need:need,boost:boost,v:v};
    });
    return chosen;
  }
  function score(id,due,related,prereq,at){
    var f=focus(id,at),age=Math.max(0,at-due)/DAY;
    var risk=Math.min(1,0.3+age/7);
    return risk*30+(f?f.need*25:0)+(related?20:0)+(prereq?15:0)+(f?100*f.boost:0);
  }
  function cap(){return {5:2,10:4,20:6,30:8}[data.minutes];}
  function ready(){
    var p=Y.Progress.getProfile();
    return !!(data.ready||p.stageConfirmed||Object.keys(Y.state.lessons||{}).length||Y.state.stats.answered||Object.keys(data.items).length||Object.keys(Y.state.words.known||{}).length||Object.keys(Y.state.kana.mastered||{}).length||g.YQ_SRS.getAllCards().some(function(c){return c.reps>0;}));
  }
  function summary(){
    var out={};Object.keys(skills).forEach(function(s){out[s]={n:0,right:0,weak:0};});
    Object.keys(data.items).forEach(function(id){Object.keys(skills).forEach(function(skill){
      var v=evidence(id,skill);if(!v||!v.n)return;
      out[skill].n+=v.n;out[skill].right+=v.right;if(!v.run)out[skill].weak++;
    });});return out;
  }
  // An existing, actually attempted item can return for a short targeted exercise.
  // Restrict to the active syllabus, and never infer a tested skill from a card view.
  function plan(stage,unit){
    var rank=['S0','N5','N4','N3','N2','N1'].indexOf(stage),at=Date.now();
    var unitWords=(unit && unit.words||[]).map(function(w){return g.YQ_SRS.vocabKey(w.w,w.r);});
    var cardMap={}, allowed={}, candidates=[], starter={}, today=day(), mixed=[];
    try{starter=(JSON.parse(g.YQ_ARCHIVE.current('yq_interleave_v1'))||{}).starter||{};}catch(ignore){}
    Object.keys(Y.Knowledge.lessons).forEach(function(uid){
      var l=Y.Knowledge.lessons[uid], r=['S0','N5','N4','N3','N2','N1'].indexOf(l.lesson.lv);
      if(r<0||r>rank||!Y.Progress.isLessonDone(uid))return;
      l.words.forEach(function(w){allowed[w.key]=1;});
      if(r && mixed.length===0){
        var question=Y.Knowledge.practice(l.lesson).find(function(q){
          var v=evidence(q.point,'use');return !today.seen[q.point] && (!v || v.due<=at);
        });
        var word=l.words.find(function(w){
          var v=evidence(w.key,'meaning'), card=g.YQ_SRS.getCard(w.key);
          return w.m && !today.seen[w.key] && (!v||v.due<=at) && !(card&&(card.due>at||card.last&&date(card.last)===date(at)));
        });
        if(question&&word && l.words.some(function(w){return w.m&&w.m!==word.m;})){
          mixed=[{id:word.key,skill:'meaning',word:Object.assign({lv:l.lesson.lv},word),pool:l.words,lesson:uid},{id:question.point,skill:'use',question:question,lesson:uid}];
        }
      }
      l.points.forEach(function(p){
        if(!r||!p.examples.length)return;
        var v=evidence(p.id,'use'), weak=Y.Knowledge.weak(p.id);
        if(v ? v.due>at : !weak)return;
        candidates.push({id:p.id,skill:'use',title:p.title,lesson:uid,due:v?v.due:at,weak:weak,related:unit && uid===unit.id});
      });
    });
    g.YQ_SRS.getAllCards().forEach(function(c){
      if(c.type!=='v'||!c.w||!c.r||!c.m)return;
      var r=['S0','N5','N4','N3','N2','N1'].indexOf(c.lv);
      if(!allowed[c.key] && !(starter[c.key] && c.reps && r<=1) && !(c.reps && r>0 && r<=rank))return;
      cardMap[c.key]=c;
      var f=focus(c.key,at),due=f?Math.min(c.due,f.v.due):c.due;
      if(due>at || date(c.last||c.created)===date(at))return;
      var skill=f&&f.v.run===0?f.skill:(emphasis[data.goal].indexOf('listen')>=0&&!data.quiet?'listen':'meaning');
      if(skill==='recall'||skill==='kana'||skill==='use'||(skill==='listen'&&data.quiet))skill='meaning';
      candidates.push({id:c.key,skill:skill,title:c.w,due:due,weak:f&&f.v.run===0,related:unitWords.indexOf(c.key)>=0});
    });
    var kana=Y.KanaDrills&&Y.KanaDrills.getStats().items||{};
    var pairs=g.YQ_KANA_FLAT||{};
    var kanaByChar=Object.create(null),syllables=(pairs.hira||[]).concat(pairs.kata||[]);
    syllables.forEach(function(c){kanaByChar[c.k]=c;});
    Object.keys(kana).forEach(function(ch){
      var k=kana[ch], v=evidence('k:'+ch,'kana');
      if(!k.lastTs||date(k.lastTs)===date(at)||k.dueTs>at)return;
      if(v && v.last>=k.lastTs && v.due>at)return;
      var hit=kanaByChar[ch];
      if(!hit)return;
      candidates.push({id:'k:'+ch,skill:'kana',title:ch,reading:hit.r,due:k.dueTs,weak:v?!v.run:k.wrong>k.ok,related:(unit&&unit.words||[]).some(function(w){return w.r&&w.r.indexOf(ch)>=0;})});
    });
    if(Y.Atlas)Y.Atlas.due(stage,at).forEach(function(c){candidates.push(c);});
    var pool=Object.keys(cardMap).map(function(id){return cardMap[id];});
    var ranked=candidates.filter(function(c){return !today.seen[c.id] && Number.isFinite(c.due);});
    ranked.forEach(function(c){
      var value=score(c.id,c.due,c.related,c.related&&c.skill==='kana',at)+(c.weak?10:0);
      c.score=value;c.word=cardMap[c.id];c.pool=pool;c.kana=kana;
      c.reason=c.weak?'这里有过失误，再练一次确认。':c.atlas?'已学课的图解练习到期了。':c.related?'本单元会用到，正好到复习时间。':'上次学过的内容已到复习时间。';
    });
    ranked.sort(function(a,b){return b.score-a.score||a.due-b.due;});
    if(!mixed.length){
      var practiced=syllables.filter(function(x){return kana[x.k]&&kana[x.k].lastTs;});
      var first=ranked.find(function(c){return c.skill==='kana'&&practiced.some(function(x){return x.r&&x.r!==c.reading;});});
      var second=ranked.find(function(c){return c.word&&pool.some(function(w){return w.m&&w.m!==c.word.m;});});
      if(first&&second)mixed=[first,Object.assign({},second,{skill:'meaning'})];
    }
    return {best:ranked[0]||null,weak:ranked.filter(function(c){return c.weak;}),due:ranked.filter(function(c){return !c.weak;}),mixed:mixed};
  }
  // A round owns only its ungraded queue. The ordinary quiz owns navigation and feedback.
  function round(stage,unit,node,single){
    var seen=Object.create(null),retries=[],last='',missed=false,done=0,start=Date.now();
    var limit=single?1:cap(), deadline=single?Infinity:start+data.minutes*60000;
    function make(c){
      var q,skill=c.skill,options,answer;
      if(c.atlas){
        var a=g.YQ_ATLAS.quiz[+c.atlas.split(':')[1]];
        if(!a||!Array.isArray(a.options)||a.options.length<2||!Number.isInteger(a.answer)||
          a.answer<0||a.answer>=a.options.length||a.kind==='pitch'||a.blindSound||!(a.passage||a.prompt))return null;
        q={head:a.passage||a.prompt,hint:a.passage?a.prompt:'选择正确答案',speak:a.passage||'',options:a.options.slice(),answer:a.answer,explain:a.explain,chineseOptions:a.optionLang==='zh'};
      } else if(c.question || skill==='use'){
        var source=c.question||Y.Knowledge.practice(Y.Knowledge.lessons[c.lesson].lesson).find(function(x){return x.point===c.id;});
        if(!source)return null;
        q={head:source.q,speak:source.ja||'',reading:source.rd||'',options:source.o.slice(),answer:source.a,explain:source.e,hint:source.hint,chineseOptions:source.cn,promptZh:source.promptZh,answerZh:source.answerZh};

      } else {
        var kana=skill==='kana',w=c.word;
        if(!kana&&!w)return null;
        // Recognition is not spelling. Never award a spelling or listening grade for a visual choice.
        if(!kana&&c.weak&&(skill==='spell'||skill==='listen'))return null;
        if(!kana)skill='meaning';
        var pool=kana?(g.YQ_KANA_FLAT.hira||[]).concat(g.YQ_KANA_FLAT.kata||[]).filter(function(x){return c.kana[x.k]&&c.kana[x.k].lastTs;}).map(function(x){return x.r;}):c.pool.map(function(x){return x.m;});
        answer=kana?c.reading:w.m;options=[answer];
        Y.shuffle(pool).some(function(x){if(x&&options.indexOf(x)<0)options.push(x);return options.length===4;});
        if(options.length<2)return null;
        options=Y.shuffle(options);
        q={head:kana?c.title:w.w,speak:kana?c.title:w.w,reading:kana?'':w.r,isKana:kana,options:options,answer:options.indexOf(answer),chineseOptions:true,hint:kana?'选择读音':'选择词义',explain:kana?c.title+' · '+answer:w.r+' · '+answer};
      }
      q.drill=true;q.small=true;
      q.adapt={id:c.id,weak:!!c.weak,due:c.due,skill:skill,word:c.word,atlas:!!c.atlas,kana:skill==='kana'?c.title:null,label:c.weak?'巩固易错点':c.due?'到期复习':'综合练习'};
      return q;
    }
    function next(){
      if(done>=limit || Date.now()>=deadline)return null;
      if(retries.length && retries[0].after<=done)return retries.shift().q;
      var p=plan(stage,unit),all=p.weak.concat(p.due,p.mixed);
      if(!all.length && !done)return null;

      function rank(c){
        var same=last && (c.word?'meaning':c.skill)===last;
        var priority=single&&!Y.state.settings.fixedPractice && ((data.goal==='exam'&&c.skill==='use')||(data.goal==='reading'&&c.word))?18:0;
        return priority+(c.score||12)+(c.weak?12:0)+(same?(missed?18:-65):0);
      }
      // Goal weights only break ties inside a priority class.
      function tier(c){return c.weak?2:c.due!=null?1:0;}
      // Tiers order single drills only; independent rounds keep rank()'s same-type penalty for the mixed rhythm.
      all.sort(function(a,b){return (single?tier(b)-tier(a):0)||rank(b)-rank(a);});
      for(var i=0;i<all.length;i++){
        var c=all[i];if(seen[c.id])continue;
        var q=make(c);if(q){seen[c.id]=true;return q;}
      }
      return null;
    }
    function answer(q,ok){
      var t=q.adapt;if(t.answered)return;
      t.answered=true;done++;last=t.skill;missed=!ok;
      if(!t.retry){
        if(t.skill==='use'&&!t.atlas)Y.Knowledge.evidence(t.id,ok);
        else record(t.id,t.skill,ok);
        if(t.word){g.YQ_SRS.rate(t.id,ok?3:1,t.word);g.YQ_SRS.flush();}
        if(t.kana && Y.KanaDrills)Y.KanaDrills.recordResult(t.kana,ok);
        if(!ok && done+1<limit){
          var retry=Object.assign({},q,{adapt:Object.assign({},t,{answered:false,retry:true,label:'再试一次'})});
          var right=q.options[q.answer];retry.options=Y.shuffle(q.options.slice());retry.answer=retry.options.indexOf(right);
          retries.push({q:retry,after:done+1});
        }
      }
    }
    return {next:next,answer:answer,limit:limit};
  }
  function pick(stage,unit){
    return plan(stage,unit).best;
  }
  function skip(id){
    var today=day();
    today.seen[id]=Date.now();
    if(/^(s|v|k):/.test(id))today.skipped[id]=true;
    persist();
  }
  function pin(id){var i=data.pins.indexOf(id);if(i>=0)data.pins.splice(i,1);else data.pins.unshift(id);persist();}
  Y.Coach={revision:function(){return revision;},flush:function(){return !warned||persist();},valid:valid,goals:goals,skills:skills,prefs:function(){return data;},day:day,configure:configure,ready:ready,record:record,word:word,
    score:score,cap:cap,focus:focus,summary:summary,pick:pick,plan:plan,round:round,evidence:evidence,skip:skip,pin:pin,quiet:function(){return !!data.quiet;},
    reset:function(){revision++;warned=false;try{g.YQ_ARCHIVE.discard(KEY);}catch(ignore){}data=load();}};
})(window);
