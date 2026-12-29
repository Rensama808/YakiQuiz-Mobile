/* One vocabulary identity and one due date, regardless of the study entrance. */
(function(g){
  'use strict';
  var Y=g.YQ,S=g.YQ_SRS,C=Y.Coach,e=Y.esc;
  var books={N5:'N5 入门',N4:'N4 初级',N3:'N3 中级',N2:'N2 进阶',N1:'N1 高阶',plan:'我的记忆计划',saved:'我的收藏'};
  var index=Object.create(null), levels=Object.create(null), examples=Object.create(null);
  function id(w){return S.vocabKey(w.w,w.r);}
  function validBook(k){return Object.prototype.hasOwnProperty.call(books,k);}
  function selected(stage){var b=Y.state.settings.wordBook;return validBook(b)?b:level(stage);}
  function level(stage){return /^N[1-5]$/.test(stage)?stage:'N5';}
  function focused(){return Y.state.settings.studyMode==='words';}
  function save(){if(!Y.save(true))Y.toast('空间不足，本次更改暂时只在当前会话生效');}
  (g.YQ_VOCAB||[]).forEach(function(w){
    if(!w.w||!w.r||!w.m||index[id(w)])return;
    index[id(w)]=w;(levels[w.lv]||(levels[w.lv]=[])).push(w);
  });
  // Only match exact spellings AND readings. Never overwrite the dictionary with a homograph.
  (g.YQ_ATLAS&&g.YQ_ATLAS.words||[]).forEach(function(a){
    if(!a.term||!a.reading||!a.zh)return;
    var w={w:a.term,r:a.reading,m:a.zh,lv:a.level,ex:a.example||''},k=id(w);
    if(!index[k])index[k]=w;
    if(index[k].lv===a.level&&a.example&&a.exampleZh){
      examples[k]=Object.prototype.hasOwnProperty.call(examples,k)?null:a;
    }
  });
  function planIds(){return Array.isArray(Y.state.words.plan)?Y.state.words.plan:[];}
  function members(book){
    if(levels[book])return levels[book];
    var seen=Object.create(null),list=[];
    var keys=book==='plan'?planIds():book==='saved'?Y.state.words.saved.filter(Boolean).map(id):[];
    keys.forEach(function(k){if(index[k]&&!seen[k]){seen[k]=true;list.push(index[k]);}});
    return list;
  }
  function status(w,now){
    var c=S.getCard(id(w));
    if(c&&c.reps)return Number.isFinite(c.due)&&c.due<=now?'due':'learning';
    if(c)return 'pending';
    var known=Y.state.words.known||{};
    return known[w.w+'|'+w.r]||known[w.w]?'marked':'fresh';
  }
  function collect(book,now){
    var group={due:[],pending:[],fresh:[],marked:[],learning:[],total:0};
    members(book).forEach(function(w){group[status(w,now)].push(w);group.total++;});
    return group;
  }
  function summary(book){
    var t=collect(book,Date.now());
    var mastered=t.learning.filter(function(w){var c=S.getCard(id(w));return c.state==='review'&&c.s>=21;}).length;
    return {total:t.total,practiced:t.due.length+t.learning.length,mastered:mastered,due:t.due.length,pending:t.pending.length+t.fresh.length,marked:t.marked.length};
  }
  var DAY=86400000;
  // Personal.observe already filters assistance, unverified listening and same-day retries.
  function latestAnswers(now){
    var log=Y.state.practiceLog,latest=Object.create(null);
    if(!Array.isArray(log))return latest;
    log.forEach(function(x){
      if(!x||typeof x.id!=='string'||typeof x.ok!=='boolean'||
         ['meaning','spell','listen'].indexOf(x.s)<0||!Number.isSafeInteger(x.at)||
         x.at<=0||x.at>now||now-x.at>=30*DAY)return;
      var skills=latest[x.id]||(latest[x.id]=Object.create(null));
      if(!skills[x.s]||skills[x.s].at<x.at)skills[x.s]=x;
    });
    return latest;
  }
  function risk(card,skills,now){
    var elapsed=Number.isFinite(card.last)&&card.last>0?Math.max(0,now-card.last)/DAY:0;
    var s=Number.isFinite(card.s)&&card.s>0?Math.max(0.05,card.s):1;
    var recall=1/(1+elapsed/(9*s));
    var samples=0,misses=0;
    if(skills)Object.keys(skills).forEach(function(k){samples++;if(!skills[k].ok)misses++;});
    // Shrink sparse evidence. Only the age term grows without bound.
    return 1-recall+0.3*misses/(samples+3)+(now-card.due)/DAY/30;
  }
  function rankDue(list,now,fixed){
    if(list.length<2)return list;
    var latest=fixed?null:latestAnswers(now);
    return list.map(function(w){
      var k=id(w),card=S.getCard(k);
      return {word:w,due:card.due,score:fixed?0:risk(card,latest[k],now)};
    }).sort(function(a,b){return b.score-a.score||a.due-b.due;})
      .map(function(row){return row.word;});
  }
  // Wrap on a multiple of six so neither schedule loses its phase.
  function focusGroups(increment){
    var n=Y.state.words.focusGroups,limit=6000000;
    if(!Number.isSafeInteger(n)||n<0||n>=limit)n=0;
    return increment?(n+1)%limit:n;
  }
  function newInterval(due,minutes,solo,fixed){
    if(fixed&&solo)return 1;
    // Roughly 30 seconds per word in focus mode. Mixed study shares time with lessons.
    var budget=solo?2*minutes:fixed?6:minutes*0.6;
    return due>=budget*(solo?2:3)?6:due>=budget?3:1;
  }
  function pick(stage,unit,solo){
    var book=solo?selected(stage):level(stage), now=Date.now(), pool=collect(book,now);
    var minutes=C.prefs().minutes,fixed=!!Y.state.settings.fixedPractice;
    if([5,10,20,30].indexOf(minutes)<0)minutes=10;
    var count=solo?{5:3,10:5,20:7,30:9}[minutes]:2;
    if(!solo&&!fixed&&Y.Daily&&Y.Daily.info().easy)count=1;
    // An atlas-only entry with the same level label is not part of the graded book.
    function inBook(w){return w&&w.lv===book&&levels[book]&&levels[book].indexOf(w)>=0;}
    var topic=solo||stage==='S0'?[]:(unit&&unit.words||[]).map(function(w){return index[id(w)];}).filter(inBook);
    var priority=members('plan').filter(inBook);
    var featured=Y.Guided.featured().map(function(k){return index[k];}).filter(inBook);
    var items=[],seen=Object.create(null), overdue=pool.due;
    // Keep earlier books in circulation without injecting them into a chosen word book.
    if(!solo&&book!=='N5'){
      overdue=Object.keys(levels).filter(function(k){return k>=book;}).reduce(function(list,k){
        return list.concat(k===book?pool.due:levels[k].filter(function(w){return status(w,now)==='due';}));
      },[]);
    }
    overdue=rankDue(overdue,now,fixed);
    function take(list,n,accept){
      for(var i=0;i<list.length&&items.length<count&&n>0;i++){
        var w=list[i],k=id(w),s=status(w,now);
        if(seen[k]||!accept(s))continue;
        seen[k]=true;items.push({word:w,review:s==='due'});n--;
      }
    }
    function fresh(s){return s==='pending'||s==='fresh';}
    function due(s){return s==='due';}
    // Under pressure reserve a new word every few groups instead of every time.
    // Advance the cycle only when a group is actually graded, never on preview.
    var cycle=solo?focusGroups():Y.state.words.mixedGroups;
    if(!Number.isSafeInteger(cycle)||cycle<0)cycle=0;
    var interval=newInterval(overdue.length,minutes,solo,fixed);
    var newSlot=cycle%interval===0;
    take(overdue,newSlot?count-1:count,due);
    var carry=!solo&&book!=='N5'&&Y.Foundation&&!Y.Foundation.needsCheck('N5');
    if(carry&&Math.floor(cycle/interval)%3===0)take(levels.N5,1,fresh);
    take(priority,count,fresh);
    take(pool.pending,count,fresh);
    if(!solo&&!fixed){
      var goal=C.prefs().goal;
      if(goal==='daily')take(featured,1,fresh);
      if(goal==='fun'||goal==='media'){
        var theme=goal==='fun'?/^(音楽|旅行|映画|写真)$/:/^(映画|写真|音楽)$/;
        take(featured.filter(function(w){return theme.test(w.w);}),count,fresh);
      }
      if(goal==='reading')take(topic,count,fresh);
    }
    take(topic,1,fresh);
    if(levels[book])take(featured,count,fresh);
    take(pool.fresh,count,fresh);
    // A manual 'known' flag is not a successful recall. Verify it after unseen entries.
    take(pool.marked,count,function(s){return s==='marked';});
    if(carry)take(levels.N5,count,fresh);
    take(overdue,count,due);
    return {book:book,items:items};
  }
  function switcher(solo){
    return '<div class="wp-switch" role="group" aria-label="学习模式">'+['综合学习','专注背词'].map(function(t,i){
      return '<button type="button" data-act="wpMode" data-v="'+(i?'words':'mixed')+'" aria-pressed="'+(!!i===solo)+'">'+t+'</button>';
    }).join('')+'</div>';
  }
  function planButton(word,reading){
    var k=S.vocabKey(word,reading);if(!index[k])return '';
    var on=planIds().indexOf(k)>=0;
    return '<button type="button" class="btn ghost wide mt8 wp-plan" data-act="wpPlan" data-v="'+e(k)+'" aria-pressed="'+on+'">'+(on?'已加入记忆计划 · 移出':'＋ 加入记忆计划')+'</button>';
  }
  function refreshButton(el){
    var now=planIds().indexOf(el.getAttribute('data-v'))>=0;
    el.setAttribute('aria-pressed',String(now));el.textContent=now?'已加入记忆计划 · 移出':'＋ 加入记忆计划';
  }
  Y.action('wpPlan',function(el){
    var k=el.getAttribute('data-v'),w=index[k];if(!w)return;
    var ids=planIds().slice(),i=ids.indexOf(k);
    var created=Y.state.words.planCreated;
    if(!created||typeof created!=='object'||Array.isArray(created))created=Y.state.words.planCreated={};
    if(i<0){
      ids.push(k);if(!S.getCard(k))created[k]=true;
      S.ensureEnrolled(k,w);
    }
    else {
      ids.splice(i,1);var c=S.getCard(k);
      if(c&&!c.reps&&created[k]===true)S.removeCard(k);
      delete created[k];
    }
    Y.state.words.plan=ids;
    var now=i<0;refreshButton(el);
    var stored=S.flush();
    if(!Y.save(true)||stored===false)Y.toast('空间不足，计划可能无法保留');
    else Y.toast(now?'已加入「专注背词 → 我的记忆计划」':'已移出计划，已练记录保留');
  });
  Y.action('wpMode',function(el){
    Y.state.settings.studyMode=el.getAttribute('data-v')==='words'?'words':'mixed';save();Y.render();
  });
  Y.action('wpBooks',function(el){openBooks(el.getAttribute('data-v'));});
  function openBooks(stage){
    var chosen=selected(stage);
    var html=Object.keys(books).map(function(b){
      var info=summary(b);
      return '<button type="button" class="op-line" data-act="wpBook" data-v="'+b+'" aria-pressed="'+(b===chosen)+'"><strong>'+(b===chosen?'✓ ':'')+books[b]+'</strong><small>练过 '+info.practiced+' / '+info.total+' · 掌握 '+info.mastered+'</small></button>';
    }).join('');
    Y.sheet('<div class="op wp-books"><div class="op-strip"><h2>选择词书</h2><button type="button" data-act="closeSheet" aria-label="关闭词书选择">关闭 ×</button></div><p>只改变背词范围，不影响主线等级。不同词书里的同一个词共用复习进度。</p>'+html+'<p>查词时点「加入记忆计划」，就能在这里集中练习。</p></div>');
  }
  Y.action('wpBook',function(el){
    var b=el.getAttribute('data-v');if(!validBook(b))return;
    Y.state.settings.wordBook=b;save();Y.closeSheet();Y.render();
  });
  Y.WordPlan={focusGroups:focusGroups,refreshButton:refreshButton,openBooks:openBooks,id:id,selected:selected,focused:focused,books:books,members:members,summary:summary,pick:pick,switcher:switcher,planButton:planButton,
    example:function(w){return examples[id(w)];}};
})(window);
