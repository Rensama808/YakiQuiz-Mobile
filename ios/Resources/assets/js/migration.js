/* Blocking preflight: no app module may write before the original archive is verified. */
(function(g){
  'use strict';
  g.__YQ_BOOT_BLOCKED__=true;
  var A=g.YQ_ARCHIVE, M=g.YQ_MIGRATION={ok:false,legacy:false,hasOriginal:false,leaving:false};
  var live, recovered=false, invalidMeta=null, initial=Object.create(null);
  // Hand off verified bytes once. A second read error must not make a loader
  // replace a real save with defaults. The completed enumeration also verifies
  // absence: pass that null on once; any successful intervening write discards it.
  M.discard=function(k){delete initial[k];};
  M.take=function(k){
    if(!(k in initial))return g.localStorage.getItem(k);
    var raw=initial[k];delete initial[k];return raw;
  };
  function check(ok){if(!ok)throw Error('本机存档校验失败');}
  function meta(legacy,saved,rebuilt){return JSON.stringify({v:1,legacy:legacy,saved:saved,rebuilt:!!rebuilt});}
  function split(data){
    var good={},bad={};
    Object.keys(data).forEach(function(k){
      var one={};one[k]=data[k];
      try{A.validate(one,false);good[k]=data[k];}catch(e){
        bad[k]=data[k];
        try{var kept=A.salvage(k,data[k]);if(kept!==null)good[k]=kept;}catch(unreadable){}
      }
    });
    return {good:good,bad:bad};
  }
  function unpackOriginal(text){
    var data=A.unpack(text);
    check(Object.keys(data).length);
    try{A.validate(data,false);}catch(err){
      // Earlier builds accepted some invalid nested fields. Never rewrite the
      // protected bytes or lose an entire key to make this newer check pass.
      var view=split(data);
      check(Object.keys(data).length===Object.keys(view.good).length);
      M.partial=true;return view.good;
    }
    M.partial=false;return data;
  }
  function original(){return unpackOriginal(g.localStorage.getItem(A.original));}
  function readMarker(text,saved){
    var record=JSON.parse(text);
    check(record&&record.v===1&&typeof record.legacy==='boolean'&&record.saved===saved&&(!record.legacy||saved));
    check(!('rebuilt' in record)||typeof record.rebuilt==='boolean'&&(!record.rebuilt||saved));
    return record;
  }
  function start(){
    // A missing syllabus is a boot error, not evidence of a damaged grade.
    check(Array.isArray(g.YQ_FOUNDATION)&&g.YQ_FOUNDATION.length);
    A.recover();recovered=true;
    var storage=g.localStorage, marker=storage.getItem(A.marker), raw=storage.getItem(A.original);
    var saved=raw!==null,keep=false,record;
    live=A.read();var current=A.validate(live,false);
    try{
      if(saved){unpackOriginal(raw);keep=true;}
      if(marker!==null)record=readMarker(marker,saved);
    }catch(err){
      // A read error, a failed new write or a pending journal is not permission
      // to rebuild. Only a decoded current save and malformed metadata qualify.
      if(current)invalidMeta={marker:marker,snapshot:raw,keep:keep};
      throw err;
    }
    if(marker===null){
      if(!saved&&Object.keys(live).length){
        // Only this boot can own a newly created key. Never replace a previous snapshot.
        try{A.put(A.original,A.pack(live));original();saved=true;}
        catch(err){A.put(A.original,null);throw err;}
      }
      // An interruption here leaves a verified snapshot, reusable on the next attempt.
      marker=meta(saved,saved);
      try{A.put(A.marker,marker);}catch(err){A.put(A.marker,null);throw err;}
      record=readMarker(marker,saved);
    }
    M.legacy=record.legacy;M.hasOriginal=saved;M.rebuilt=!!record.rebuilt;M.ok=true;g.__YQ_BOOT_BLOCKED__=false;
    ['yakiquiz.state.v1','yq_srs_v1','yq_coach_v1','yq_progress_v1','yq_points_v1','yq_interleave_v1',
      'yq_kana_stats_v1','yq_accum_v1','yq_s0_sent_v1'].forEach(function(k){initial[k]=k in live?live[k]:null;});
    live=null;
  }
  function commit(data,metadata){
    check(!M.leaving);M.leaving=true;
    try{A.replace(data,metadata);}
    catch(err){
      if(err.pending){recovered=false;block();}else M.leaving=false;
      throw err;
    }
    initial=Object.create(null);
    // Keep this flag set through reload, including pagehide and delayed saves.
  }
  function install(data,local){
    var state=A.validate(data,!local), legacy=!!local||!state.dailyLoop;
    var saved=g.localStorage.getItem(A.original);
    if(saved!==null)original();else if(legacy)saved=A.pack(data);
    commit(data,{marker:meta(legacy,saved!==null,M.rebuilt),original:saved});
  }
  function repair(){
    var s=g.localStorage,problem=invalidMeta,now=A.read(),state=A.validate(now,false);
    check(recovered&&problem&&state&&s.getItem(A.broken)===null);
    check(s.getItem(A.marker)===problem.marker&&s.getItem(A.original)===problem.snapshot);
    var snapshot=problem.keep?problem.snapshot:A.pack(now);
    unpackOriginal(snapshot);
    // Keep exactly the replaced raw metadata once, outside exports and snapshots.
    var raw=JSON.stringify({marker:problem.marker,snapshot:problem.keep?null:problem.snapshot});
    commit(now,{broken:raw,original:snapshot,marker:meta(!state.dailyLoop,true,!problem.keep)});
  }
  M.original=original;
  M.install=install;
  M.reset=function(){check(M.ok);commit({},{marker:null,original:null,quarantine:null,broken:null});};

  // Recovery has no dependencies on core, Android dialogs, clipboard permissions or app CSS.
  function block(){
    M.ok=false;g.__YQ_BOOT_BLOCKED__=true;
    if(!g.document||!document.body)return;
    var box=document.createElement('section');
    box.style.cssText='position:fixed;inset:0;z-index:2147483647;overflow:auto;padding:64px 24px;background:var(--bg,#fff);color:var(--ink,#181818);text-align:left;font-size:16px;line-height:1.6';
    box.setAttribute('role','alert');
    function add(tag,label){var el=document.createElement(tag);el.textContent=label;box.appendChild(el);return el;}
    function button(label,fn){
      var el=add('button',label);el.type='button';el.className='btn ghost wide';
      el.style.cssText='display:block;min-height:48px;margin-top:12px;white-space:normal';el.onclick=fn;return el;
    }
    add('h2','本机存档保护已暂停启动');
    var status=add('p','请检查存储权限和可用空间后重试。请勿清除应用数据或卸载。');
    button('重新加载',function(){g.location.reload();}).className='btn primary wide';
    var selected=null;
    function offer(label,message,action){
      button(label,function(){
        if(selected===this){
          try{action();g.location.reload();}
          catch(err){status.textContent='未完成，请释放空间后重新加载。';}
          return;
        }
        if(selected)selected.textContent=selected.title;
        status.textContent=message;selected=this;this.title=label;this.textContent='确认'+label;
      });
    }
    function copy(label,text){
      button(label,function(){
        this.disabled=true;add('p','请复制并妥善保存。内容未加密，请勿公开分享。');
        var area=add('textarea','');area.readOnly=true;area.value=text;area.rows=5;area.style.width='100%';
        area.focus();area.select();
      });
    }
    document.body.appendChild(box);M.shown=true;
    if(!recovered||!live)return;
    if(Object.keys(live).length)copy('查看并复制本机原始记录',A.pack(live));
    if(invalidMeta&&g.localStorage.getItem(A.broken)===null){
      offer('重建存档保护',invalidMeta.keep?'将隔离损坏的标记，保留原保护存档和当前进度。':
        '将保留损坏的保护信息原文，以当前进度重新备份。新备份不能恢复到升级前。',repair);
    }
    try{
      var old=original();
      offer(M.partial?'恢复升级前存档（跳过损坏部分）':'恢复升级前存档','将覆盖当前进度和设置，建议先复制本机记录。',function(){install(old,true);});
    }catch(ignore){}
    // A single corrupt record must not force a full reset. Only after confirmation,
    // isolate its exact bytes locally, in the same verified transaction as removal.
    var parts=split(live),good=parts.good,bad=parts.bad;
    if(Object.keys(bad).length&&g.localStorage.getItem(A.quarantine)===null){
      offer('隔离损坏记录','将保留 '+Object.keys(bad).length+' 项异常记录的原文。能读的部分会保留，无法读取的项目将暂时不可用。',function(){
        commit(good,{quarantine:A.pack(bad)});
      });
    }
  }
  try{start();}catch(err){block();}
})(window);
