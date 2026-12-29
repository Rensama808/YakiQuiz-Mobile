/* Loaded before core for its storage-only helpers, and by app.js for the settings actions. */
(function(g){
  'use strict';
  var Y=g.YQ, stateKey='yakiquiz.state.v1';
  function archive(){
    var accepted=/^(?:yakiquiz\.(?:state\.v1|fz|rate|skin|voice|theme)|yq_(?:coach_v1|points_v1|accum_v1|daily_done_v1|daily_goal_min|flick_(?:lesson|done_[\w-]+)|guides_seen_v5|guide_done_[\w-]+|interleave_v1|kana_(?:group|lesson|sprint_script_v1|stats_v1)|lab_hist|nemo_default_v42|progress_v1|s0_sent_v1|sfx_enabled|sfx_on|show_furigana|srs_v1|streak_freeze_week|unit_(?:kana|lesson|flick|quiz|words)_[\w-]+|wd_ime))$/;
    var marker='yq_migration_v1', original='yq_migration_snapshot_v1', journal='yq_restore_pending_v1';
    var quarantine='yq_migration_quarantine_v1', broken='yq_migration_broken_v1';
    function requireValid(ok){if(!ok)throw Error('存档校验失败');}
    function object(x){return !!x&&typeof x==='object'&&!Array.isArray(x);}
    function read(){
      var data={},s=g.localStorage,n=s.length;
      requireValid(Number.isSafeInteger(n)&&n>=0);
      for(var i=0;i<n;i++){
        var k=s.key(i);requireValid(typeof k==='string');
        if(accepted.test(k)){data[k]=s.getItem(k);requireValid(typeof data[k]==='string');}
      }
      return data;
    }
    // Accidental corruption check, compatible with the original v1 export format.
    function checksum(data){var str=JSON.stringify(data),sum=2166136261;for(var i=0;i<str.length;i++)sum=Math.imul(sum^str.charCodeAt(i),16777619);return (sum>>>0).toString(16);}
    function pack(data){return JSON.stringify({app:'YakiQuiz',version:1,created:new Date().toISOString(),hash:checksum(data),data:data});}
    function unpack(text){
      var doc=JSON.parse(text);
      requireValid(object(doc)&&doc.app==='YakiQuiz'&&doc.version===1&&object(doc.data)&&doc.hash===checksum(doc.data));
      Object.keys(doc.data).forEach(function(k){requireValid(accepted.test(k)&&typeof doc.data[k]==='string');});
      return doc.data;
    }
    // The boot guard and the four feature modules use the same validators.
    // They must work before core starts, without constructing a runtime or writing defaults.
    function count(n){return Number.isSafeInteger(n)&&n>=0;}
    function validDaily(x){
      function int(n,max){return count(n)&&n<=max;}
      return object(x)&&x.v===1&&int(x.day,100000000)&&int(x.last,100000000)&&
        (!('softDay' in x)||int(x.softDay,100000000))&&int(x.ms,172800000)&&
        (!('previousMs' in x)||int(x.previousMs,172800000))&&typeof x.seen==='boolean'&&
        [0,5,10,20,30].indexOf(x.reported)>=0&&typeof x.pre==='string'&&/^[a-zA-Z0-9_:\-]{0,120}$/.test(x.pre)&&
        int(x.groups,100000000)&&int(x.misses,2)&&['','hard','ok','easy'].indexOf(x.feedback)>=0;
    }
    function validAttempt(x){
      return object(x)&&typeof x.id==='string'&&x.id.length<256&&['kana','meaning','listen','spell','use'].indexOf(x.s)>=0&&
        ['S0','N5','N4','N3','N2','N1'].indexOf(x.lv)>=0&&count(x.at)&&x.at>0&&typeof x.ok==='boolean'&&typeof x.later==='boolean';
    }
    function validStage(s,r){
      if(!object(r)||['legacy','open','passed','continued'].indexOf(r.status)<0||!count(r.rounds)||!Array.isArray(r.miss))return false;
      if(!r.rounds)return r.score===null&&!r.miss.length&&(r.status==='open'||r.status==='legacy');
      return count(r.score)&&r.score<=5&&(r.score<4||r.status==='passed')&&r.miss.length===5-r.score&&r.miss.every(function(id,i){
        return typeof id==='string'&&r.miss.indexOf(id)===i&&g.YQ_FOUNDATION.some(function(u){return u.id===id&&u.stage===s;});
      });
    }
    function validId(id){return /^(s|v|k):/.test(id);}
    function validPin(p){return typeof p==='string'&&p.charAt(0)==='/';}
    function validDay(day){
      if(!day)return true;
      return object(day)&&object(day.seen)&&typeof day.key==='string'&&count(day.answers)&&count(day.returns)&&
        (!('skipped' in day)||object(day.skipped)&&Object.keys(day.skipped).every(function(id){return validId(id)&&day.skipped[id]===true;}));
    }
    function validSkill(id,k,v){
      return ['kana','listen','spell','meaning','use','recall'].indexOf(k)>=0&&object(v)&&count(v.n)&&count(v.right)&&v.right<=v.n&&
        count(v.run)&&v.run<=v.right&&Number.isFinite(v.trend)&&v.trend>=0&&v.trend<=1&&count(v.last)&&count(v.due)&&
        (!('hintRun' in v)||(id.indexOf('s:foundation:')===0&&count(v.hintRun)&&v.hintRun<=2))&&
        (!('corrected' in v)||typeof v.corrected==='boolean')&&
        (!('promotedAt' in v)||(count(v.promotedAt)&&v.promotedAt<=v.last&&v.promotedAt<=8640000000000000));
    }
    function validCoach(raw){
      if(!object(raw)||raw.v!==1||!object(raw.items)||!Array.isArray(raw.pins)||!raw.pins.every(validPin)||
        ['reading','listening','daily','exam','media','work','fun'].indexOf(raw.goal)<0||[5,10,20,30].indexOf(raw.minutes)<0||!validDay(raw.day))return false;
      return Object.keys(raw.items).every(function(id){
        var group=raw.items[id];
        return validId(id)&&object(group)&&Object.keys(group).every(function(k){return validSkill(id,k,group[k]);});
      });
    }
    var validators={coach:validCoach,daily:validDaily,
      personal:function(a){return Array.isArray(a)&&a.length<=1600&&a.every(validAttempt);},
      foundation:function(x){return object(x)&&validStage('S0',x.S0)&&validStage('N5',x.N5);}};
    function validCount(n){return count(n)||typeof n==='string'&&/^\d+$/.test(n)&&count(+n);}
    // Public v1 saves use flags in lessons, timestamps in enrolledLessons and
    // sometimes a {done: ...} wrapper. Unknown is not the same as unfinished:
    // retain those bytes for explicit local recovery, reject them on import.
    function completion(value){
      if(object(value))value=value.done;
      if(value===true||value==='true')return 1;
      if(value===false||value==='false'||value===null||value==='')return 0;
      return validCount(value)?Number(value):null;
    }
    function isCompleted(value){return completion(value)>0;}
    function validLessons(map){
      return object(map)&&Object.keys(map).every(function(id){return completion(map[id])!==null;});
    }
    function keepLessons(map){
      if(object(map))Object.keys(map).forEach(function(id){if(completion(map[id])===null)delete map[id];});
    }
    function pendingStage(value){return typeof value==='string'&&/^(?:S0|N[1-5])$/.test(value);}
    function records(map){return object(map)&&Object.keys(map).every(function(k){return object(map[k]);});}
    function present(value){return value!==null;}
    function historyEntry(h){return h!==null&&(h.qids===undefined||Array.isArray(h.qids))&&(h.answers===undefined||Array.isArray(h.answers));}
    // Old on-device installs can have partial state. Imported files must be full v1 exports.
    function validate(data,external){
      var runtime=g.YQ, state;
      Object.keys(data).forEach(function(k){
        requireValid(accepted.test(k)&&typeof data[k]==='string');
        if(/^yq_unit_/.test(k))requireValid(data[k]==='1');
        if(!/^(?:yakiquiz\.state\.v1|yq_(?:coach|progress|points|srs|interleave|kana_stats|accum|daily_done|s0_sent)_v1|yq_guides_seen_v5|yq_streak_freeze_week)$/.test(k))return;
        var v=JSON.parse(data[k],function(key,val){
          requireValid(key!=='__proto__'&&key!=='prototype'&&key!=='constructor');
          if(external&&typeof val==='string')requireValid(!/<\s*\/?[a-z][^>]*>/i.test(val));
          return val;
        });
        requireValid(object(v));
        if(k===stateKey){
          state=v;
          ['settings','stats','kana','words'].forEach(function(field){if(external||field in v)requireValid(object(v[field]));});
          if(external||'lessons' in v)requireValid(validLessons(v.lessons));
          if('pendingLegacyStage' in v)requireValid(pendingStage(v.pendingLegacyStage));
          if(external||'wrong' in v)requireValid(Array.isArray(v.wrong)&&v.wrong.every(present));
          if(external||'history' in v)requireValid(Array.isArray(v.history)&&v.history.every(historyEntry));
          if(external||v.stats&&'days' in v.stats)requireValid(object(v.stats.days));
          if(external||v.words&&'saved' in v.words)requireValid(Array.isArray(v.words.saved)&&v.words.saved.every(present));
          if(v.words&&'known' in v.words)requireValid(object(v.words.known));
          if(v.kana&&'mastered' in v.kana)requireValid(object(v.kana.mastered));
          if(v.stats)['answered','correct','streak'].forEach(function(field){if(field in v.stats)requireValid(validCount(v.stats[field]));});
          if('dailyLoop' in v)requireValid(external?runtime&&runtime.Daily&&runtime.Daily.valid(v.dailyLoop):validators.daily(v.dailyLoop));
          if('practiceLog' in v)requireValid(external?runtime&&runtime.Personal&&runtime.Personal.valid(v.practiceLog):validators.personal(v.practiceLog));
          if('foundation' in v)requireValid(external?runtime&&runtime.Foundation&&runtime.Foundation.valid(v.foundation):validators.foundation(v.foundation));
        }
        if(k==='yq_coach_v1')requireValid(external?runtime&&runtime.Coach&&runtime.Coach.valid(v):validators.coach(v));
        if(k==='yq_srs_v1')requireValid(records(v.cards));
        if(k==='yq_kana_stats_v1')requireValid(records(v.items));
        if(k==='yq_progress_v1'){
          if(external||'enrolledLessons' in v)requireValid(validLessons(v.enrolledLessons));
          if(external||'enrolledWords' in v)requireValid(Array.isArray(v.enrolledWords));
        }
        if(k==='yq_points_v1')requireValid(records(v));
        if(k==='yq_interleave_v1')requireValid(records(v.memory)&&(!v.starter||object(v.starter)));
      });
      if(external)requireValid(state);
      return state;
    }
    // Only the confirmed local quarantine may retain a valid subset. The original
    // byte string is archived separately, and imports always reject the whole file.
    function salvage(k,text){
      var v=JSON.parse(text),one={};requireValid(object(v));
      if(k===stateKey){
        keepLessons(v.lessons);
        if(!pendingStage(v.pendingLegacyStage))delete v.pendingLegacyStage;
        if(Array.isArray(v.wrong))v.wrong=v.wrong.filter(present);
        if(Array.isArray(v.history))v.history=v.history.filter(historyEntry);
        if(v.words&&Array.isArray(v.words.saved))v.words.saved=v.words.saved.filter(present);
        if('dailyLoop' in v&&!validators.daily(v.dailyLoop))delete v.dailyLoop;
        if('practiceLog' in v)v.practiceLog=Array.isArray(v.practiceLog)?v.practiceLog.filter(validAttempt).slice(-1600):[];
        if('foundation' in v){
          if(!object(v.foundation))v.foundation={};
          ['S0','N5'].forEach(function(s){
            // A damaged grade is not a pre-feature save and must not grant legacy access.
            if(!validStage(s,v.foundation[s]))v.foundation[s]={status:'open',rounds:0,score:null,miss:[]};
          });
        }
        if(object(v.stats))['answered','correct','streak'].forEach(function(field){if(!validCount(v.stats[field]))delete v.stats[field];});
      }else if(k==='yq_progress_v1'){
        keepLessons(v.enrolledLessons);
      }else if(k==='yq_coach_v1'){
        if(!validDay(v.day))delete v.day;
        if(Array.isArray(v.pins))v.pins=v.pins.filter(validPin);
        Object.keys(v.items).forEach(function(id){
          var group=v.items[id];
          if(!validId(id)||!object(group)){delete v.items[id];return;}
          Object.keys(group).forEach(function(skill){if(!validSkill(id,skill,group[skill]))delete group[skill];});
        });
      }else if(k==='yq_srs_v1'||k==='yq_kana_stats_v1'||k==='yq_points_v1'||k==='yq_interleave_v1'){
        var map=k==='yq_srs_v1'?v.cards:k==='yq_kana_stats_v1'?v.items:k==='yq_interleave_v1'?v.memory:v;
        if(k==='yq_interleave_v1'&&!object(v.starter))delete v.starter;
        requireValid(object(map));
        Object.keys(map).forEach(function(id){if(!object(map[id]))delete map[id];});
      }else return null;
      one[k]=JSON.stringify(v);validate(one,false);return one[k];
    }
    function put(k,text,rollbackOnFailure){
      var s=g.localStorage,before=rollbackOnFailure?s.getItem(k):null;
      if(text===null)s.removeItem(k);else s.setItem(k,text);
      try{requireValid(s.getItem(k)===text);}
      catch(err){
        // A transient read failure does not undo a successful setItem. Only
        // callers that also roll back their in-memory grade need the old bytes.
        try{if(s.getItem(k)===text)return;}catch(ignore){}
        if(rollbackOnFailure){if(before===null)s.removeItem(k);else s.setItem(k,before);}
        throw err;
      }
    }
    function apply(changes){
      var s=g.localStorage, keys=Object.keys(changes);
      // Free space before adding or enlarging keys, during rollback as well.
      keys.forEach(function(k){
        var cur=s.getItem(k),next=changes[k];
        if(cur!==null&&(next===null||next.length<cur.length))put(k,next);
      });
      keys.forEach(function(k){if(changes[k]!==null&&s.getItem(k)!==changes[k])put(k,changes[k]);});
      keys.forEach(function(k){requireValid(s.getItem(k)===changes[k]);});
    }
    function recover(){
      var raw=g.localStorage.getItem(journal);
      if(raw===null)return;
      var entry=JSON.parse(raw),old=entry&&entry.old;
      requireValid(object(old)&&entry.v===1&&checksum(old)===entry.hash);
      Object.keys(old).forEach(function(k){
        requireValid((accepted.test(k)||k===marker||k===original||k===quarantine||k===broken)&&(old[k]===null||typeof old[k]==='string'));
      });
      apply(old);put(journal,null);
    }
    function replace(data,meta){
      var s=g.localStorage,before=read(),next={},old={};
      requireValid(s.getItem(journal)===null);
      Object.keys(before).forEach(function(k){next[k]=null;});
      Object.keys(data).forEach(function(k){requireValid(accepted.test(k)&&typeof data[k]==='string');next[k]=data[k];});
      if(meta){
        if('broken' in meta)next[broken]=meta.broken;
        if('original' in meta)next[original]=meta.original;
        if('marker' in meta)next[marker]=meta.marker;
        if('quarantine' in meta)next[quarantine]=meta.quarantine;
      }
      Object.keys(next).forEach(function(k){
        var value=s.getItem(k);
        if(next[k]===value)delete next[k];else old[k]=value;
      });
      if(!Object.keys(old).length)return;
      // Stage an undo log *before* replacing a single learning key. On process death
      // migration.js replays exactly these raw values before core starts.
      try{put(journal,JSON.stringify({v:1,old:old,hash:checksum(old)}));}
      catch(err){if(s.getItem(journal)!==null)put(journal,null);throw err;}
      try{apply(next);put(journal,null);}
      catch(err){
        try{apply(old);put(journal,null);}
        catch(rollback){rollback.pending=true;throw rollback;}
        throw err;
      }
    }
    // Transaction writes above are private: ordinary writers must stop at a cutover.
    function write(k,text,rollbackOnFailure){
      var m=g.YQ_MIGRATION;
      requireValid(!m||!m.leaving);put(k,text,rollbackOnFailure);
      if(m&&m.discard)m.discard(k);
    }
    return {read:read,pack:pack,unpack:unpack,validate:validate,put:write,checksum:checksum,
      validators:validators,isCompleted:isCompleted,salvage:salvage,
      replace:replace,recover:recover,marker:marker,original:original,quarantine:quarantine,broken:broken};
  }
  var A=g.YQ_ARCHIVE||(g.YQ_ARCHIVE=archive());
  // Only these small read/modify/write domains lack a live owner with flush().
  // A failed write replaces the earlier pending value *for this key*. Never
  // replay stale closures over a later successful answer or a restored save.
  function trackWrites(a){
    var pending=Object.create(null),last=Object.create(null);
    function leaving(){return g.YQ_MIGRATION&&g.YQ_MIGRATION.leaving;}
    function has(key){return key===undefined?Object.keys(pending).length>0:key in pending;}
    function current(key){
      if(has(key))return pending[key];
      var m=g.YQ_MIGRATION;
      try{
        var raw=m&&m.take?m.take(key):g.localStorage.getItem(key);
        if(key==='yq_kana_stats_v1'||key==='yq_accum_v1'||key==='yq_s0_sent_v1')last[key]=raw;
        return raw;
      }catch(err){if(key in last)return last[key];throw err;}
    }
    function write(key,raw){
      if(leaving())return false;
      try{a.put(key,raw);}
      catch(err){pending[key]=raw;return false;}
      delete pending[key];
      if(key in last)last[key]=raw;
      return true;
    }
    a.current=current;
    a.hasPending=has;
    a.saveJSON=function(key,value){
      if(leaving())return false;
      if(write(key,JSON.stringify(value)))return true;
      if(g.YQ&&g.YQ.Daily)g.YQ.Daily.defer();
      else if(g.YQ&&g.YQ.toast)g.YQ.toast('学习记录暂未保存');
      return false;
    };
    a.flushPending=function(){
      if(leaving())return false;
      Object.keys(pending).forEach(function(k){write(k,pending[k]);});
      return !has();
    };
    a.discard=function(key){a.put(key,null);delete pending[key];delete last[key];};
  }
  if(!A.current)trackWrites(A);
  if(!Y||!Y.action)return;
  var M=g.YQ_MIGRATION, busy='';
  function restoreLabel(){
    var label=M&&M.rebuilt?'恢复修复时的本机存档':'恢复升级前的本机存档';
    return M&&M.partial?label+'（跳过损坏部分）':label;
  }
  function flush(){
    if(g.YQ_SRS&&g.YQ_SRS.flush()===false)throw Error('复习进度未保存');
    if(Y.Coach&&Y.Coach.flush&&Y.Coach.flush()===false)throw Error('学习档案未保存');
  }
  function exportFile(){
    if(busy||M&&M.leaving)return;
    try{
      // Pending course flags and deferred evidence are part of a complete backup.
      if(Y.Daily&&Y.Daily.commit){if(!Y.Daily.commit())throw Error('进度未保存');}
      else {flush();if(!Y.save(true))throw Error('进度未保存');}
      var data=A.read();
      // Complete missing optional collections on the copy only. Never relax
      // external validation or silently replace a malformed collection.
      if('yq_progress_v1' in data){
        var profile=JSON.parse(data.yq_progress_v1);
        if(!('enrolledLessons' in profile)||!('enrolledWords' in profile)){
          if(!('enrolledLessons' in profile))profile.enrolledLessons={};
          if(!('enrolledWords' in profile))profile.enrolledWords=[];
          data.yq_progress_v1=JSON.stringify(profile);
        }
      }
      A.validate(data,true);
      busy='export';g.Android.exportProgress(A.pack(data));
    }catch(e){busy='';Y.toast('导出失败，请检查本地记录及可用空间');}
  }
  function confirm(data,local){
    var state=A.validate(data,!local)||{};
    var completed=Object.create(null);
    [state.lessons,(JSON.parse(data.yq_progress_v1||'{}')).enrolledLessons].forEach(function(map){
      Object.keys(map||{}).forEach(function(id){if(A.isCompleted(map[id]))completed[id]=true;});
    });
    Object.keys(data).forEach(function(k){if(k.indexOf('yq_unit_lesson_')===0)completed[k.slice('yq_unit_lesson_'.length)]=true;});
    var summary='已完成 '+Object.keys(completed).length+' 课 · 作答 '+(Number((state.stats||{}).answered)||0)+' 次。';
    busy='confirm';
    Y.confirm(local?restoreLabel()+'？':'恢复本地存档？',summary+'将覆盖当前进度和设置，建议先导出备份。','覆盖并恢复').then(function(ok){
      busy='';if(!ok||M&&M.leaving)return;
      try{
        flush();
        if(M)M.install(data,local);else A.replace(data);
      }catch(e){if(!e.pending)Y.toast('恢复失败，未覆盖进度，请检查可用空间后重试');return;}
      g.location.reload();
    });
  }
  function receive(status,text){
    if(busy==='confirm'||M&&M.leaving)return;
    busy='';
    if(status==='cancel')return;
    if(status==='saved'){Y.toast('存档已导出');return;}
    if(status!=='loaded'){Y.toast('读写失败，请检查文件权限和大小（上限 12 MB）');return;}
    try{confirm(A.unpack(text),false);}catch(e){busy='';Y.toast('存档损坏或版本不兼容，未更改进度');}
  }
  Y.action('backupSave',exportFile);
  Y.action('backupLoad',function(){if(busy||M&&M.leaving)return;try{busy='import';g.Android.importProgress();}catch(e){busy='';Y.toast('无法打开文件选择器');}});
  Y.action('backupRestore',function(){
    if(busy||!M||M.leaving)return;
    try{confirm(M.original(),true);}catch(e){busy='';Y.toast('本机保护存档不可读，未更改进度');}
  });
  Y.Backup={receive:receive,panel:function(){
    var buttons='';
    if(g.Android&&g.Android.exportProgress)buttons+='<button class="btn ghost wide" data-act="backupSave">导出存档</button><button class="btn ghost wide" data-act="backupLoad">导入存档</button>';
    if(M&&M.hasOriginal)buttons+='<button class="btn ghost wide" data-act="backupRestore">'+restoreLabel()+'</button>';
    if(!buttons)return '';
    return '<section class="card"><div class="card-title">本地存档</div><p class="muted tiny">包含学习记录、错题、复习及设置。文件未加密，请妥善保管，仅导入自己的备份。</p>'+buttons+'</section>';
  }};
})(window);
