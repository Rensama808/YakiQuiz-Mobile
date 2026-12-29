/* Short, local word lessons. New items are shown before recall, due ones start at recall. */
(function(g){
  'use strict';
  var Y=g.YQ,W=Y.WordPlan,S=g.YQ_SRS,e=Y.esc,run=null,serial=0;
  var scenes=Object.create(null);
  // Each pair is authored together; a verb frame is never applied to arbitrary dictionary entries.
  function pair(place,note,suffix,zh,rows,prompt){
    var variants=rows.map(function(a){return {w:a[0],r:a[1],m:a[2],jp:(suffix==='はどこですか。'?'すみません。':'')+a[0]+suffix,cn:zh.replace('〇',a[2]),romaji:a[3]};});
    variants.forEach(function(v,i){scenes[W.id(v)]={place:place,prompt:prompt,note:note,v:v,variants:variants,index:i};});
  }
  pair('聊聊喜欢的动物',"「が」前放喜欢的对象，不必每次都说「私は」。",'が好きです。','我喜欢〇。',[['猫','ねこ','猫','neko'],['犬','いぬ','狗','inu']],["どんな動物が好きですか。","你喜欢什么动物？","ほかに、どんな動物が好きですか。","说你喜欢猫","说你喜欢狗"]);
  pair('在咖啡店点单',"「をください」用来点单。这里的「を」读作 o。",'をください。','请给我〇。',[['水','みず','水','mizu'],['お茶','おちゃ','茶','ocha']],["お飲み物は何になさいますか。","您要喝点什么？","お飲み物は何にしますか。","想要一杯水","想要茶"]);
  pair('向路人问路',"先说「すみません」，再用「はどこですか」问地点。「は」读 wa。",'はどこですか。','〇在哪里？',[['駅','えき','车站','eki'],['学校','がっこう','学校','gakkō']],["道に迷いましたか。","你迷路了吗？请问路。","何かお困りですか。","问车站在哪里","问学校在哪里"]);
  pair('计划怎么出发',"表示交通方式时，用「交通工具＋で」。这里的「何で」读「なんで」。",'で行きます。','我坐〇去。',[['電車','でんしゃ','电车','densha'],['バス','バス','公交车','basu']],["明日は何で行きますか。","明天怎么去？","空港まではどうやって行きますか。","说坐电车去","说坐公交车去"]);
  pair('聊聊三餐',"「を」前放吃的东西，「食べます」是礼貌的说法。",'を食べます。','我吃〇。',[['パン','パン','面包','pan'],['魚','さかな','鱼','sakana']],["朝ご飯に何を食べますか。","早餐吃什么？","じゃあ、お昼は何を食べますか。","打算吃面包","打算吃鱼"]);
  pair('周末看什么',"「見る」变成礼貌的「見ます」。电影和照片都能搭配。",'を見ます。','我看〇。',[['映画','えいが','电影','eiga'],['写真','しゃしん','照片','shashin']],["休みの日は何を見ますか。","休息时看什么？","今から何を見ますか。","说看电影","说看照片"]);
  pair('聊聊天气',"「雨」「雪」是名词，用「です」结句就能说明天气。",'です。','是〇天。',[['雨','あめ','雨','ame'],['雪','ゆき','雪','yuki']],["そちらの天気はどうですか。","你那边天气怎么样？","今、外の天気はどうですか。","外面下雨","外面下雪"]);
  pair('第一次见面',"介绍身份用「名词＋です」。这里是角色扮演，不需要填写个人资料。",'です。','我是〇。',[['学生','がくせい','学生','gakusei'],['会社員','かいしゃいん','公司职员','kaishain']],["今は何をしていらっしゃいますか。","您现在是做什么的？","学生ですか、それとも社会人ですか。","扮演学生","扮演公司职员"]);
  pair('选一个颜色',"选东西时，「がいいです」表达自己的偏好。",'がいいです。','我想要〇。',[['赤','あか','红色','aka'],['青','あお','蓝色','ao']],["何色がいいですか。","你想要什么颜色？","もう一つは何色にしますか。","选红色","选蓝色"]);
  pair('谈谈兴趣',"把兴趣放在「が好きです」前面，直接说喜欢什么。",'が好きです。','我喜欢〇。',[['音楽','おんがく','音乐','ongaku'],['旅行','りょこう','旅行','ryokō']],["どんなことが好きですか。","你喜欢做什么？","ほかに、好きなことはありますか。","你喜欢音乐","你喜欢旅行"]);
  function context(w,stage){
    var s=scenes[W.id(w)];
    if(s)return s;
    var ref=Y.Personal&&Y.Personal.link&&Y.Personal.link(W.id(w),stage==='S0'?'N5':stage);
    var entry=W.example(w),ex=ref&&ref.uid&&ref.ex;
    // A saved word may belong to another level. Only use its own dictionary entry.
    if(entry&&(entry.term!==w.w||entry.reading!==w.r))entry=null;
    if(!ex&&entry&&entry.example)ex={ja:entry.example,zh:entry.exampleZh};
    if(!ex&&w.ex)ex={ja:w.ex,zh:w.exZh};
    if(!ex&&ref)ex=ref.ex;
    return {place:w.p||'词语用法',note:entry&&entry.warning||'',v:{m:w.m,jp:ex&&ex.ja,cn:ex&&ex.zh}};
  }
  function clear(){
    if(!run)return;
    run=null;Y.stopSpeak();
    if(Y.Daily)Y.Daily.stop();
  }
  function begin(){if(Y.Daily)Y.Daily.begin();}
  function start(stage,unit,solo,resume){
    clear();
    var group=W.pick(stage,unit,solo),info=Y.Daily&&Y.Daily.info();
    if(!group.items.length){
      if(resume){begin();resume();}
      else {if(Y.Daily)Y.Daily.stop();Y.toast('暂无可练的单词，试试其他词书');Y.go('/home');}
      return;
    }
    if(info&&!Y.state.settings.fixedPractice&&(info.easy||info.returning))group.items=group.items.slice(0,solo?2:1);
    begin();
    var steps=[],scene=null;
    // Keep new material in pairs to avoid holding a long list in working memory.
    for(var i=0;i<group.items.length;i+=2){
      var chunk=group.items.slice(i,i+2);
      chunk.forEach(function(it){
        it.ctx=context(it.word,stage);
        if(!it.review)steps.push({kind:'teach',it:it});
        if(!scene&&it.ctx.variants)scene=it.ctx;
      });
      chunk.forEach(function(it){steps.push({kind:'recall',it:it});});
    }
    run={steps:steps,at:0,stage:stage,unit:unit,solo:solo,resume:resume,items:group.items,book:group.book,
      scene:scene,dialogue:null,correct:0,misses:[],graded:0,token:++serial};
    if(Y.current().name==='/guided')Y.render();else Y.go('/guided');
  }
  function action(text,cmd,cls){
    return '<button type="button" class="'+(cls||'op-main')+'" data-act="gwStep" data-v="'+run.token+':'+cmd+'">'+text+'</button>';
  }
  function voice(jp,reading){
    if(Y.Coach.quiet())return reading?'<small>已静音</small>':'';
    return '<button type="button" class="gw-play" data-act="speak" data-ja="1" data-text="'+e(jp)+'" data-reading="'+e(reading||'')+'" aria-label="朗读'+e(jp)+'">▶ 听</button>';
  }
  function example(v){
    if(!v.jp)return '';
    return '<section class="gw-example"><div class="op-strip"><strong lang="ja">'+(v.romaji?Y.ruby(v.jp):Y.Knowledge.ruby(v.jp))+'</strong>'+voice(v.jp)+'</div>'+(v.cn?'<p>'+e(v.cn)+'</p>':'')+'</section>';
  }
  function ink(w){
    if(w.w!=='猫'&&w.w!=='犬')return '';
    var cat=w.w==='猫';
    return '<svg class="gw-ink" aria-hidden="true" viewBox="0 0 128 112" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="64" cy="57" r="47" fill="currentColor" opacity=".08" stroke="none"/>'+
      (cat?'<path d="M21 53L24 13L49 32Q64 28 79 32L104 13L107 53C127 119 1 119 21 53ZM6 60L32 64M8 74L32 71M122 60L96 64M120 74L96 71"/>':'<path d="M27 55Q37 18 64 23Q91 18 101 55L104 77C99 111 29 111 24 77ZM43 28Q17 7 6 56Q2 91 27 55M85 28Q111 7 122 56Q126 91 101 55M56 83Q64 109 72 83"/>')+
      '<path d="M45 55V60M83 55V60M60 69H68L64 73ZM64 74Q59 87 50 79M64 74Q69 87 78 79"/></svg>';
  }
  function card(it,show){
    var w=it.word,v=it.ctx.v,record=Y.Coach.evidence(W.id(w),'recall');
    var fade=!show&&it.review&&record&&record.run>=2&&w.w!==w.r;
    var reading='<div class="gw-reading">'+e(w.r)+' '+Y.Pitch.badge(w.w,w.r)+(v.romaji&&run.stage==='S0'&&(show||!record||!record.run)?'　'+e(v.romaji):'')+'</div>'; 
    return '<div class="gw-word"><div class="op-strip"><small>'+e(w.lv||w.l)+'　/　'+e(show?it.ctx.place:'回想词义')+'</small>'+voice(w.w,w.r)+'</div>'+
      (show?ink(w):'')+'<h2 lang="ja">'+e(w.w)+'</h2>'+(fade?'<details class="fd-hint"><summary>查看读音</summary>'+reading+'</details>':reading)+
      (show?'<strong class="gw-meaning">'+e(v.m)+'</strong>':'')+'</div>';
  }
  function meaning(it){
    var v=it.ctx.v;
    return example(v)+(it.ctx.note?'<p class="gw-note">'+e(it.ctx.note)+'</p>':'');
  }
  function exits(r,primary){
    return (!r.solo?action('继续主线　→','course',primary?'op-main':'op-line'):'')+
      action('先到这里','exit','op-line');
  }
  function sceneView(){
    var r=run,d=r.dialogue,s=r.scene,p=s.prompt,i=d.second?1-s.index:s.index,v=s.variants[i];
    var quiet=Y.Coach.quiet(),read=quiet||d.text;
    var html='<div class="op-label">'+e(s.place)+' · '+(d.second?'2 / 2':'1 / 2')+'</div><h2>'+(d.second?'换个说法':'试着接一句')+'</h2>';
    if(!quiet)html+=action('▶ 听问题','listen','op-line');
    else html+='<small>已静音</small>';
    if(read)html+='<section class="gw-example" lang="ja">'+Y.ruby(p[d.second?2:0])+'</section>';
    else html+=action('听不到？看原文','read','op-line');
    if(!d.second&&!d.answer)html+='<details class="fd-hint"><summary>看中文提示</summary>'+e(p[1])+'</details>';
    html+='<p>'+e(p[3+i])+'</p>';
    if(!d.answer){
      var card=S.getCard(W.id(v));
      if(d.second&&(!card||!card.reps))html+='<p lang="ja">'+e(v.w)+'（'+e(v.r)+'）</p>';
      html+='<p class="gw-note">先在心里答，再看例句。不录音，不计分。</p>'+action('看一种说法','reveal');
    }else{
      html+=example(v)+'<p class="gw-note">'+e(s.note)+'</p>';
      if(!d.reflection)html+='<div class="gw-picks">'+action('说出来了','said','gw-pick')+action('再想想','think','gw-pick')+'</div>';
      else html+='<p role="status">'+(d.reflection==='said'?'也可以用自己的话回答。':'先想关键词，再把句子连起来。')+'</p>';
      if(!d.second)html+=action('换个说法','swap');
    }
    if(d.second&&d.answer)html+=receipt(r);
    return html+exits(r,d.second&&d.answer)+action('回到本组回顾','finish','gw-skip');
  }
  function checkpoint(r){
    var outcome='练过 '+r.items.map(function(it){return it.word.w;}).join('、');
    r.receipt=Y.Daily?Y.Daily.checkpoint(outcome):'<p>'+e(outcome)+'</p>';
    r.part=!r.solo&&Y.Foundation&&Y.Foundation.suggest(r.stage,r.unit);
  }
  function receipt(r){
    return Y.Daily&&Y.Daily.receipt&&r.receipt.indexOf('dailyFeedback')>=0?Y.Daily.receipt()||r.receipt:r.receipt;
  }
  function summary(){
    var r=run,html='<div class="op-label">'+(r.solo?W.books[r.book]:'本组回顾')+'</div><h2>练习了 '+r.graded+' 个词</h2>'+
      '<p>首次回想记得 '+r.correct+' 个'+(r.misses.length?'，另外 '+r.misses.length+' 个会提前复习。':'。下次到期时再试试。')+'</p>'+receipt(r);
    if(r.solo)html+=W.pick(r.stage,r.unit,true).items.length?action('再背一组　→','again'):'<p>本词书暂无到期或待学词。</p>';
    html+=exits(r,true);
    if(r.scene){
      if(Y.Coach.prefs().goal==='daily')html+='<p>想练日常对话？听一句，试着用刚练的词回答。</p>';
      html+=action('试着接一句 · '+e(r.scene.place),'talk','op-line');
    }
    if(r.part)html+=action('跟课练习 · '+e(r.part.title),'lesson','op-line');
    return html+'<div class="gw-list">'+r.items.map(function(it){return '<div><b>'+Y.rubyWord(it.word.w,it.word.r)+'</b><span>'+e(it.ctx.v.m)+'</span><small>'+(it.ok?'记得':'再巩固')+'</small></div>';}).join('')+'</div>';
  }
  function render(){
    if(!run)return '<div class="op"><button class="op-line" data-act="goto" data-to="/home">返回首页，继续学习 →</button></div>';
    var r=run,t=r.steps[r.at],it=t&&t.it;
    var direct=!r.solo&&!!t;
    var label=direct?'已回想':r.solo?W.books[r.book]:'综合学习';
    var html='<div class="op gw'+(t?' gw-session':'')+'"><div class="op-strip'+(direct?' gw-nav':'')+'">'+
      action('← 学习','exit','gw-skip')+'<small>'+label+(direct?' ':'　')+r.graded+' / '+r.items.length+' 词</small>'+
      (direct?action('直达主线','course','gw-skip gw-direct'):'')+'</div>'+
      '<div class="op-track"><i style="width:'+Math.round(100*r.graded/r.items.length)+'%"></i></div>';
    if(r.unsaved)html+='<p role="alert">进度还没保存，请清理空间后重试。</p>'+action('重试保存','save','op-line');
    if(!t)html+=r.dialogue?sceneView():summary();
    else if(t.kind==='teach')html+='<div class="op-label">先认识　/　'+(r.items.indexOf(it)+1)+' · '+r.items.length+'</div>'+card(it,true)+meaning(it)+action(r.steps[r.at+1].kind==='teach'?'看看下一个词　→':'试着回想　→','next');
    else {
      html+='<div class="op-label">'+(t.retry?'再试一次':it.review?'到期复习':'遮住答案，想一想')+'</div>'+card(it,!!t.revealed);
      if(!t.revealed)html+='<p class="gw-note">这个词是什么意思？先在心里说一遍。</p>'+action('看看答案','show');
      else html+=meaning(it)+'<p class="gw-note">揭晓之前，想起词义了吗？</p><div class="gw-picks">'+action('没想起','miss','gw-pick')+action('想起来了','ok','gw-pick chosen')+'</div>';
    }
    return html+'</div>';
  }
  function persist(r){
    var stored=S.flush();
    r.unsaved=!Y.save(true)||stored===false;
  }
  Y.action('gwStep',function(el){
    var parts=el.getAttribute('data-v').split(':'),r=run;
    if(!r||+parts[0]!==r.token||document.visibilityState==='hidden')return;
    if(document.body&&document.body.getAttribute&&document.body.getAttribute('data-route')&&Y.current().name!=='/guided')return;
    var cmd=parts[1],t=r.steps[r.at];
    if(cmd==='save'&&r.unsaved){
      persist(r);r.token=++serial;Y.render();return;
    }
    if(cmd==='exit'){clear();Y.go('/home');return;}
    if(cmd==='course'&&!r.solo){
      clear();
      if(r.resume){begin();r.resume();}else Y.go('/home');
      return;
    }
    if(!t){
      var d=r.dialogue;
      if(!d){
        if(cmd==='again'&&r.solo){start(r.stage,r.unit,true,null);return;}
        if(cmd==='lesson'&&r.part){clear();Y.Foundation.lesson(r.part,r.resume);return;}
        if(cmd!=='talk'||!r.scene)return;
        if(Y.Daily)Y.Daily.begin(true);
        r.dialogue={second:false};
      }else if(cmd==='listen'){
        if(!Y.Coach.quiet()&&Y.speak)Y.speak(r.scene.prompt[d.second?2:0],{el:el,user:true,isJa:true});
        return;
      }else if(cmd==='finish'){
        r.dialogue=null;if(Y.Daily)Y.Daily.stop();
      }else if(cmd==='read'&&!d.text)d.text=true;
      else if(cmd==='reveal'&&!d.answer){
        d.answer=true;
        if(d.second){
          var pair=r.scene.variants,i=r.scene.index;
          var text='练过的参考句 · '+pair[i].jp+' '+pair[1-i].jp;
          r.receipt=Y.Daily?Y.Daily.checkpoint(text,true):'<p>'+e(text)+'</p>';
        }
      }
      else if(cmd==='swap'&&d.answer&&!d.second)r.dialogue={second:true};
      else if(d.answer&&!d.reflection&&(cmd==='said'||cmd==='think'))d.reflection=cmd;
      else return;
    }else if(t.kind==='teach'&&cmd==='next')r.at++;
    else if(t.kind==='recall'&&cmd==='show'&&!t.revealed)t.revealed=true;
    else if(t.revealed&&(cmd==='miss'||cmd==='ok')){
      var it=t.it,ok=cmd==='ok',w=it.word;
      if(!t.retry){
        it.ok=ok;r.graded++;
        if(r.graded===r.items.length){
          var words=Y.state.words;
          if(r.solo)words.focusGroups=W.focusGroups(true);
          else words.mixedGroups=(Number.isSafeInteger(words.mixedGroups)?words.mixedGroups:0)+1;
        }
        if(ok)r.correct++;else {
          r.misses.push(w);
          r.steps.push({kind:'recall',it:it,retry:true});
        }
        S.rate(W.id(w),ok?3:1,w);Y.Coach.word(w,'recall',ok);
        // Count the day and streak, not an objectively scored answer.
        Y.recordStudy(0,0);
        persist(r);
      }
      r.at++;if(r.at===r.steps.length)checkpoint(r);
    }else return;
    r.token=++serial;Y.render();
  });
  document.addEventListener('visibilitychange',function(){
    if(run&&document.visibilityState==='hidden')Y.stopSpeak();
  });
  Y.route('/guided',render);
  Y.Guided={start:start,featured:function(){return Object.keys(scenes);},clear:clear};
})(window);
