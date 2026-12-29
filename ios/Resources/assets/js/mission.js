/* Tactical learning hub. Existing campaign nodes own progression, not this view.
   Daily loop (YQ.Daily) owns timing/assignment; this view only renders the route,
   the one primary CTA and the optional preferences. No modal task wall, no countdown. */
(function(g){
  'use strict';
  var Y=g.YQ,C=Y.Coach,e=Y.esc, draft, launch;
  var stages={S0:'零基础',N5:'入门',N4:'初级',N3:'中级',N2:'进阶',N1:'高阶'};
  var tools=[['/roadmap','主线路线','按单元续学'],['/learn','五十音','认读 · 描红'],['/learn/words','单词','拼写 · 听辨'],['/kanji','汉字','字形 · 读音'],['/learn/lessons','系统课','语法 · 例句'],['/practice','自由练习','分级题库'],['/review','间隔复习','到期记忆卡'],['/lookup','查表','查词与假名'],['/lab','朗读实验室','输入日语点读'],['/me/wrong','错题本','重练错题'],['/atlas','言の庭','图解 · 词典']];
  function btn(label,act,val,cls){return '<button type="button" class="'+(cls||'op-line')+'" data-act="'+act+'" data-v="'+e(val||'')+'">'+label+'</button>';}
  function link(to,label,cls){return '<button type="button" class="'+(cls||'op-line')+'" data-act="goto" data-to="'+to+'">'+label+'<b aria-hidden="true">↗</b></button>';}
  function title(code,text){return '<div class="op-label"><i></i>'+code+'</div><h2>'+text+'</h2>';}
  function field(label,key,values){return '<fieldset><legend>'+label+'</legend><div class="op-options">'+Object.keys(values).map(function(id){return '<button type="button" data-act="opChoose" data-k="'+key+'" data-v="'+id+'" aria-pressed="'+(String(draft[key])===id)+'">'+values[id]+'</button>';}).join('')+'</div></fieldset>';}
  function init(){var p=C.prefs();draft={stage:Y.Progress.getProfile().startStage||'S0',minutes:p.minutes,goal:p.goal,quiet:C.quiet()?'yes':'no'};}
  // Primary goals are reading/listening/daily/exam/fun; a legacy media/work choice
  // stays visible so existing learners never lose their saved preference.
  function goalValues(){
    var p=C.prefs(),out={};
    ['reading','listening','daily','exam','fun'].forEach(function(k){if(C.goals[k])out[k]=C.goals[k];});
    if((p.goal==='media'||p.goal==='work')&&C.goals[p.goal])out[p.goal]=C.goals[p.goal];
    return out;
  }
  function setup(first){
    return '<section class="op op-form" data-first="'+first+'"><div class="op-fields">'+title('YAKIQUIZ',first?'从哪里开始？':'调整学习计划')+
      '<p>'+(first?'选好后随时能改，也可以跳过。':'起点可改，已学进度会保留。')+'</p>'+
      field('01　学习起点','stage',{S0:'五十音',N5:'N5',N4:'N4',N3:'N3',N2:'N2',N1:'N1'})+
      field('02　最想做什么','goal',goalValues())+field('03　每天计划','minutes',{5:'5 分钟',10:'10 分钟',20:'20 分钟',30:'30 分钟'})+
      (first?'':field('04　声音','quiet',{no:'正常朗读',yes:'安静学习'}))+
      '</div><div class="op-form-actions">'+(first?btn('跳过，直接开始','opSkipSetup','','op-small'):btn('取消','closeSheet','','op-small'))+
      btn('保存计划','opSave','','op-main')+'</div></section>';
  }
  // Mute marks Coach ready; Daily's notice still decides first-run.
  function firstRun(){
    var D=Y.Daily;
    if(D&&typeof D.info==='function'){try{if(D.info().notice==='new')return true;}catch(err){}}
    return !C.ready();
  }
  Y.action('opEdit',function(){
    init();Y.sheet(setup(firstRun()),{after:function(box){
      box.scrollTop=0;
      var fields=box.querySelector('.op-fields');if(fields)fields.scrollTop=0;
    }});
  });
  Y.action('opChoose',function(el){var k=el.getAttribute('data-k');draft[k]=el.getAttribute('data-v');var b=el.parentNode.querySelectorAll('button');for(var i=0;i<b.length;i++)b[i].setAttribute('aria-pressed',String(b[i]===el));});
  Y.action('opSave',function(){
    // Only rewrite the start stage when the learner explicitly picked a different one.
    var current=Y.Progress.getProfile().startStage||'S0';
    var stage=draft.stage!==current?draft.stage:null;
    var saved=C.configure(stage,draft.goal,+draft.minutes,draft.quiet==='yes');
    if(!saved)Y.toast('计划仅在本次生效，请点顶部重试保存');
    else if(Y.Daily&&Y.Daily.dismiss)Y.Daily.dismiss();
    Y.closeSheet();Y.render();
  });
  // Skip starts learning immediately from home; elsewhere it never fires a stale launch.
  Y.action('opSkipSetup',function(){
    if(Y.Daily&&Y.Daily.dismiss)Y.Daily.dismiss();
    Y.closeSheet();
    var start=launch;
    if(start&&Y.current&&Y.current().name==='/home'){launch=null;start();}
    else Y.render();
  });
  Y.action('opQuiet',function(){var p=C.prefs();C.configure(null,p.goal,p.minutes,!p.quiet);Y.render();});
  Y.action('opDismissNotice',function(){if(Y.Daily&&Y.Daily.dismiss)Y.Daily.dismiss();Y.render();});
  function planButton(p){
    var icon='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7h4m6 0h8M3 17h9m6 0h3"/><circle cx="10" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>';
    return btn('<span class="op-goal"><small>我的学习计划</small><strong>'+(C.goals[p.goal]||p.goal)+' · '+p.minutes+' 分钟</strong></span><span class="op-adjust">'+icon+'调整计划</span>','opEdit','','op-edit');
  }
  function landscape(){
    return '<svg aria-hidden="true" class="op-mountain" viewBox="0 0 200 168" fill="none">'+
      '<circle cx="130" cy="69" r="49" fill="#e5fa1a"/><circle cx="130" cy="69" r="60" stroke="#e5fa1a" stroke-dasharray="1 5"/>'+
      '<path d="M55 38h49m-24 6h43m21 29h56m-39 6h31" stroke="#18191b" stroke-width="3"/>'+
      '<path d="M0 155L60 115 93 81 113 81 145 111 200 136V168H0Z" fill="#22242a"/>'+
      '<path d="M58 118L93 81H113L153 117 126 105 131 114 109 99 103 110 97 96 80 115 84 104Z" fill="#fafafa"/>'+
      '<path d="M0 155L60 115 93 81H113L145 111 200 136M25 158L89 107M172 141L120 106" stroke="#f2f2f2" stroke-opacity=".45"/>'+
      '<path d="M0 168L65 147 109 144 163 121 200 125V168Z" fill="#101114"/><path d="M71 153L134 143 177 127 200 128" stroke="#777b84"/></svg>';
  }
  // One-time closable notice below the CTA so the first screen keeps one primary action.
  function noticeBar(dinfo){
    if(!dinfo||!dinfo.notice)return '';
    var text=dinfo.notice==='new'
      ?'第一次来？可直接开始'
      :'学习计划已升级为每日目标，进度、静音和奖励都还在。';
    return '<div class="daily-notice" role="status"><p>'+text+'</p>'+
      '<span class="daily-notice-actions">'+btn('设置','opEdit','','op-small')+
      btn('关闭提示','opDismissNotice','','op-small daily-notice-close')+'</span></div>';
  }
  function home(stage,unit,node,counts,idx,streak){
    // Stop the day clock and read its state before rendering anything else.
    var dinfo=null,D=Y.Daily;
    if(D){try{D.stop();dinfo=D.info();}catch(err){dinfo=null;}}
    Y.Guided.clear();Y.Foundation.clear();
    var gate=!node&&Y.Foundation.needsCheck(stage)&&Y.Progress.stageComplete(stage);
    var p=C.prefs(),ratio=counts.total?Math.round(counts.done*100/counts.total):0;
    var label=node?unit.title:'当前阶段已完成', display=node?node.title:'下一段旅程';
    var W=Y.WordPlan,solo=W.focused(),book=W.selected(stage),info=solo?W.summary(book):null;
    var top=btn('<strong>'+stage+'</strong>'+stages[stage]+' ▾','openStagePicker','','op-switch');
    var mark='YQ / '+stage+'　UNIT '+('0'+(idx+1)).slice(-2),counter=counts.done+' / '+counts.total+' 关';
    var note=streak?'连续学习 '+streak+' 天':'今日旅程',cta=counts.done?'继续学习':'开始学习';
    if(solo){
      top=btn('<strong>'+W.books[book]+'</strong> ▾','wpBooks',stage,'op-switch');
      mark='WORD BOOK';counter='练过 '+info.practiced+' / '+info.total+' 词';
      ratio=info.total?Math.round(100*info.practiced/info.total):0;
      note=info.due?'到期复习 '+info.due+' 词':'专注背词';
      display=info.total?W.books[book]:'还没有单词';
      label=info.total?'待学 '+info.pending+' 词'+(info.marked?' · 待验证 '+info.marked+' 词':''):(book==='saved'?'查词时点星标收藏':'查词时点「加入记忆计划」');
      cta=!info.total?'去查词':info.practiced===info.total&&!info.due?'换一本词书':info.practiced?'继续背词':'开始背词';
      if(info.total&&info.practiced===info.total&&!info.due)label='这本词书都练过了，暂无到期词';
    }else if(gate){
      var last=Y.Foundation.result(stage);
      mark='YQ / '+stage+'　CHECK';note='主线关卡已完成';
      display=last.rounds?'再巩固一下':'阶段小测';
      label=last.rounds?'上次答对 '+last.score+' / 5，可先补练 '+last.miss.length+' 个主题':'共 5 题，答对 4 题就达标';
      cta=last.rounds?'查看错项与补练':'去小测';
    }else{
      label=node?'按当前进度继续':'下一站，看看学习路线';
    }
    // Daily state only softens the caption; it never adds a countdown or stats wall.
    if(dinfo){
      if(dinfo.done)note='今日目标已完成';
      else if(dinfo.returning)note='欢迎回来，先练个熟悉的小任务';
    }
    launch=function(){
      // Gate check and empty/finished word books stay independent of Daily assignment.
      if(!solo&&gate){Y.Foundation.open(stage,'/home');return;}
      if(solo&&!info.total){Y.openWordDictionary();return;}
      if(solo&&info.total===info.practiced&&!info.due){W.openBooks(stage);return;}
      if(!C.ready())C.configure(null,p.goal,p.minutes,p.quiet);
      // resume only opens the real node or the roadmap; Daily decides any pre-task.
      function resume(){
        if(node)Y.launchStudyNode(node.kind,unit.id,unit.lesson&&unit.lesson.i);
        else Y.go('/roadmap');
      }
      var Daily=Y.Daily;
      if(Daily&&typeof Daily.start==='function'){Daily.start(stage,unit,node,solo,resume);return;}
      // Daily absent (loader retry pending): one Guided group, then the real node.
      Y.Guided.start(stage,unit,solo,solo?null:resume);
    };
    return '<div class="op op-home one-home"><div class="op-strip op-controls">'+
      top+
      '<div>'+btn(C.quiet()?'静音':'声音开','opQuiet','','op-sound')+btn(p.minutes+' 分钟 ▾','opEdit','','op-small')+'</div></div>'+
      '<section class="op-hero" data-guide="campaign-map"><div class="op-coordinate"><b>'+mark+'</b><span>'+counter+'</span></div>'+
      '<div class="op-track" role="progressbar" aria-label="'+(solo?'词书练习进度':'阶段进度')+'" aria-valuenow="'+ratio+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+ratio+'%"></i></div>'+
      '<div class="op-scene">'+landscape()+'<div class="op-now">'+note+'</div><h1>'+e(display)+'</h1><p>'+e(label)+'</p></div></section>'+
      W.switcher(solo)+'<button type="button" class="op-main" data-act="opStudy" data-kind="'+(node?node.kind:gate&&!solo?'check':'clear')+'" data-unit="'+e(unit?unit.id:'')+'"><span>'+cta+'</span><b aria-hidden="true">→</b></button>'+noticeBar(dinfo)+'</div>';
  }
  Y.action('opStudy',function(){if(launch){var start=launch;launch=null;start();}});
  // Pinned tools leave the grid for the pin row with an unstar; /review and
  // /me/wrong share one 复习 group when unpinned. opPin keeps original indices.
  function star(t,i,on){return '<button type="button" class="op-star" aria-label="'+(on?'取消固定':'固定')+t[1]+'" aria-pressed="'+on+'" data-act="opPin" data-v="'+i+'">'+(on?'★':'☆')+'</button>';}
  function toolCell(t,i){return '<div class="op-tool">'+link(t[0],'<span>'+t[1]+'<small>'+t[2]+'</small></span>','op-tool-link')+star(t,i,false)+'</div>';}
  function explore(){
    var pins=C.prefs().pins,top=[],rest=[];
    tools.forEach(function(t,i){(pins.indexOf(t[0])>=0?top:rest).push([t,i]);});
    var review=rest.filter(function(p){return p[0][0]==='/review'||p[0][0]==='/me/wrong';});
    var grid=rest.filter(function(p){return p[0][0]!=='/review'&&p[0][0]!=='/me/wrong';});
    return '<div class="op">'+
      (top.length?'<div class="op-pins">'+top.map(function(p){return '<div class="op-pin">'+link(p[0][0],p[0][1])+star(p[0],p[1],true)+'</div>';}).join('')+'</div>':'')+
      Y.Journey.map()+
      (review.length?'<h3 class="jp-heading">复习</h3><div class="op-grid">'+review.map(function(p){return toolCell(p[0],p[1]);}).join('')+'</div>':'')+
      '<h3 class="jp-heading">自由练习</h3><p>点星标，把常用工具置顶。</p><div class="op-grid">'+grid.map(function(p){return toolCell(p[0],p[1]);}).join('')+'</div></div>';
  }
  Y.route('/explore',explore);
  Y.action('opPin',function(el){var scroll=document.getElementById('view'),y=scroll?scroll.scrollTop:0;C.pin(tools[+el.getAttribute('data-v')][0]);Y.render();if(scroll)scroll.scrollTop=y;});
  Y.route('/growth',function(){
    var scores=C.summary(),keys=Object.keys(scores).filter(function(k){return scores[k].n>0;});
    var stats=keys.map(function(k){
      var v=scores[k],pct=Math.round(v.right/v.n*100);
      return '<section class="op-stat"><div class="op-strip"><strong>'+C.skills[k]+'</strong><span>'+(k==='recall'?'自评记得 ':'答对 ')+v.right+' / '+v.n+'</span></div><div class="op-track"><i style="width:'+pct+'%"></i></div><small>'+(k==='recall'?(v.weak?v.weak+' 个词上次没想起':'上次回想时都选了记得'):v.weak?v.weak+' 项上次没答对或不确定':'已练过的项目最近一次均答对')+'</small></section>';
    }).join('');
    return '<div class="op">'+Y.Journey.book()+Y.Personal.panel()+Y.Foundation.growth()+'<h3 class="jp-heading">练习足迹</h3>'+
      (stats||'<p>第一次练习后，来这里看看哪些音、词和句子还需要巩固。</p>'+link('/home','去练第一关'))+
      link('/stats','全部学习进度')+link('/me/wrong','错题本')+link('/me/history','作答记录')+'</div>';
  });
  function profile(){
    var p=C.prefs();
    return '<div class="op jp-me">'+title('YAKIQUIZ　/　TRAVEL PASS','我的学习通行证')+planButton(p)+
      '<div class="jp-preferences">'+Y.Pitch.control()+'</div><section class="jp-shelf">'+link('/me/words','单词本')+link('/me/wrong','错题本')+link('/me/history','练习记录')+link('/growth','纪念册')+'</section>'+
      link('/settings','设置 · 存档与更新')+link('/guides','使用引导')+link('/about','关于 YakiQuiz')+
      '<details class="fd-hint"><summary>意见反馈（可选）</summary>'+
      '<p>长按复制地址，在浏览器中打开。反馈内容公开，请勿贴出存档或个人信息。应用不会自动发送。</p>'+
      '<input type="text" readonly aria-label="GitHub 项目问题区地址" value="https://github.com/Rensama808/YakiQuiz-Mobile/issues" '+
      'style="width:100%;min-width:0;box-sizing:border-box;min-height:48px;user-select:text;-webkit-user-select:text"></details></div>';
  }
  Y.Mission={home:home,profile:profile};
})(window);
