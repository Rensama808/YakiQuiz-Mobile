const f=require('./learning-fixture.cjs');
const {YQ:Y,ctx,assert,state,S,C,actions,routes,data}=f;
const W=Y.WordPlan,view=()=>routes['/guided'](),el=v=>({getAttribute:()=>v});
function token(cmd){
  const m=view().match(new RegExp('data-v="(\\d+:'+cmd+')"'));
  assert(m,cmd+' missing in '+view().slice(-500));return m[1];
}
function tap(cmd){
  const v=token(cmd);actions.gwStep(el(v));
  if(cmd!=='listen')actions.gwStep(el(v));
}
function evidence(){
  return JSON.stringify([state.stats,state.words,state.foundation,C.prefs().items,state.practiceLog,
    data.yq_srs_v1,Y.Guided.featured().map(k=>S.getCard(k))]);
}
function hidden(...answers){
  const html=view(),plain=html.replace(/<rt>.*?<\/rt>/g,'').replace(/<[^>]+>/g,'');
  for(const a of answers){assert(!html.includes(a),a);assert(!plain.includes(a),a);}
  assert(!html.includes('data-text='));assert(!html.includes('data-act="speak"'));
}
const original=Y.Daily,pick=W.pick,spoken=[],outcomes=[];
let stopped=0,begun=0,resumed=0,silenced=0,page,light=false,away=false,background;
Y.go=p=>{page=p;};Y.speak=(s,o)=>{assert(o.isJa);spoken.push(s);return false;};
Y.stopSpeak=()=>silenced++;
const on=ctx.document.addEventListener;
ctx.document.addEventListener=(name,cb)=>{if(name==='visibilitychange')background=cb;};
f.run('js/guided');ctx.document.addEventListener=on;
Y.Daily=Object.assign(Object.create(original||null),{
  info:()=>({easy:light,returning:away}),begin(){begun++;},stop(){stopped++;},
  checkpoint(s){outcomes.push(s);return '<p>本组收获 '+s+'</p>';}
});
const unit={id:'s0-01'},start=()=>Y.Guided.start('S0',unit,false,()=>resumed++);
C.configure(null,'daily',10,false);
start();assert.match(view(),/0 \/ 2 词/);tap('course');assert.equal(resumed,1);assert.equal(outcomes.length,0);
light=true;start();assert.match(view(),/0 \/ 1 词/);tap('exit');assert.equal(page,'/home');
light=false;away=true;start();assert.match(view(),/0 \/ 1 词/);tap('exit');
state.settings.wordBook='N5';Y.Guided.start('S0',null,true,null);assert.match(view(),/0 \/ 2 词/);tap('exit');
away=false;Y.Guided.start('S0',null,true,null);assert.match(view(),/0 \/ 5 词/);tap('exit');
const pairs=[
  [[["猫","ねこ"],["犬","いぬ"]],["どんな動物が好きですか。","ほかに、どんな動物が好きですか。"],["猫が好きです。","犬が好きです。"],["说你喜欢猫","说你喜欢狗"],"「が」前放喜欢的对象，不必每次都说「私は」。"],
  [[["水","みず"],["お茶","おちゃ"]],["お飲み物は何になさいますか。","お飲み物は何にしますか。"],["水をください。","お茶をください。"],["想要一杯水","想要茶"],"「をください」用来点单。这里的「を」读作 o。"],
  [[["駅","えき"],["学校","がっこう"]],["道に迷いましたか。","何かお困りですか。"],["すみません。駅はどこですか。","すみません。学校はどこですか。"],["问车站在哪里","问学校在哪里"],"先说「すみません」，再用「はどこですか」问地点。「は」读 wa。"],
  [[["電車","でんしゃ"],["バス","バス"]],["明日は何で行きますか。","空港まではどうやって行きますか。"],["電車で行きます。","バスで行きます。"],["说坐电车去","说坐公交车去"],"表示交通方式时，用「交通工具＋で」。这里的「何で」读「なんで」。"],
  [[["パン","パン"],["魚","さかな"]],["朝ご飯に何を食べますか。","じゃあ、お昼は何を食べますか。"],["パンを食べます。","魚を食べます。"],["打算吃面包","打算吃鱼"],"「を」前放吃的东西，「食べます」是礼貌的说法。"],
  [[["映画","えいが"],["写真","しゃしん"]],["休みの日は何を見ますか。","今から何を見ますか。"],["映画を見ます。","写真を見ます。"],["说看电影","说看照片"],"「見る」变成礼貌的「見ます」。电影和照片都能搭配。"],
  [[["雨","あめ"],["雪","ゆき"]],["そちらの天気はどうですか。","今、外の天気はどうですか。"],["雨です。","雪です。"],["外面下雨","外面下雪"],"「雨」「雪」是名词，用「です」结句就能说明天气。"],
  [[["学生","がくせい"],["会社員","かいしゃいん"]],["今は何をしていらっしゃいますか。","学生ですか、それとも社会人ですか。"],["学生です。","会社員です。"],["扮演学生","扮演公司职员"],"介绍身份用「名词＋です」。这里是角色扮演，不需要填写个人资料。"],
  [[["赤","あか"],["青","あお"]],["何色がいいですか。","もう一つは何色にしますか。"],["赤がいいです。","青がいいです。"],["选红色","选蓝色"],"选东西时，「がいいです」表达自己的偏好。"],
  [[["音楽","おんがく"],["旅行","りょこう"]],["どんなことが好きですか。","ほかに、好きなことはありますか。"],["音楽が好きです。","旅行が好きです。"],["你喜欢音乐","你喜欢旅行"],"把兴趣放在「が好きです」前面，直接说喜欢什么。"]
];
for(const [words,questions,answers,hints,note] of pairs){
  for(const i of [0,1]){
    const [w,r]=words[i],other=1-i,quiet=i===1;
    C.configure(null,'daily',10,quiet);
    W.pick=()=>({book:'N5',items:[{word:{w,r,lv:'N5'},review:false}]});
    const count=outcomes.length;
    start();tap('next');tap('show');tap('ok');
    assert.match(view(),/本组收获/);assert.match(view(),/想练日常对话/);
    assert.equal(outcomes[count],'练过 '+w);assert.equal(outcomes.length,count+1);
    const before=evidence(),n=spoken.length,stale=token('course');
    tap('talk');actions.gwStep(el(stale));assert.equal(resumed,1);
    for(let j=0;j<2;j++){
      const k=j?other:i;
      hidden(...answers,note);assert(view().includes(hints[k]));
      assert.match(view(),/先到这里/);assert.match(view(),/继续主线/);
      if(!quiet){
        assert(!view().includes(questions[j]));tap('listen');
        assert.equal(spoken.at(-1),questions[j]);hidden(...answers);tap('read');
      }else{
        assert.match(view(),/已静音/);assert(!view().includes(':listen'));assert.equal(spoken.length,n);
      }
      assert(view().includes(questions[j]));hidden(...answers);
      if(j&&!quiet)assert(view().includes(words[k][0]+'（'+words[k][1]+'）'));
      tap('reveal');assert(view().includes(note));assert(view().includes(answers[k]));
      if(quiet)assert(!view().includes('data-act="speak"'));
      else assert(view().includes('data-text="'+answers[k]+'"'));
      tap(j?'think':'said');assert.match(view(),/role="status"/);
      if(!j)tap('swap');
    }
    tap('finish');assert.match(view(),/本组收获/);assert.equal(outcomes.length,count+2);
    assert.equal(outcomes[count+1],'练过的参考句 · '+answers[i]+' '+answers[other]);
    assert(view().includes(answers[i])&&view().includes(answers[other]));
    assert.equal(evidence(),before);tap('exit');assert.equal(page,'/home');
  }
}
C.configure(null,'daily',10,false);
start();tap('next');tap('show');tap('ok');tap('talk');
const old=token('reveal'),n=silenced,prior=evidence();
ctx.document.visibilityState='hidden';background();actions.gwStep(el(old));assert(view().includes(':reveal'));assert(silenced>n);assert.equal(evidence(),prior);
ctx.document.visibilityState='visible';tap('exit');actions.gwStep(el(old));assert(!view().includes(':reveal'));
assert(stopped&&begun);assert.equal(resumed,1);
start();tap('next');tap('show');
const flush=S.flush;S.flush=()=>false;tap('ok');assert.match(view(),/重试保存/);
const reps=S.getCard(W.id(W.pick().items[0].word)).reps;
S.flush=flush;tap('save');assert(!view().includes('重试保存'));assert.equal(S.getCard(W.id(W.pick().items[0].word)).reps,reps);
tap('lesson');assert.match(routes['/foundation'](),/从两个音开始/);
const skip=routes['/foundation']().match(/data-v="(\d+:leave)"/)[1];
actions.fdStep(el(skip));actions.fdStep(el(skip));assert.equal(resumed,2);
Y.Daily=undefined;start();tap('next');tap('show');tap('ok');assert.match(view(),/练过/);tap('talk');tap('course');assert.equal(resumed,3);
// A word from another book retains its own example and warning even below its level.
const example=W.example,link=Y.Personal.link;
const borrowed={w:'試す',r:'ためす',m:'尝试',lv:'N2',ex:'試してみます。'};
W.pick=()=>({book:'saved',items:[{word:borrowed,review:false}]});
Y.Personal.link=()=>null;
W.example=()=>({term:borrowed.w,reading:borrowed.r,example:'試してみよう。',exampleZh:'试一下吧。',warning:'注意词形'});
start();assert.match(view(),/试一下吧。/);assert.match(view(),/注意词形/);tap('exit');
Y.Personal.link=()=>({uid:'l06',ex:{ja:'試します。',zh:'已学例句优先'}});
start();assert.match(view(),/已学例句优先/);assert.match(view(),/注意词形/);tap('exit');
W.example=()=>null;Y.Personal.link=()=>null;
start();assert(view().replace(/<rt>.*?<\/rt>/g,'').replace(/<[^>]+>/g,'').includes(borrowed.ex));tap('exit');
W.example=example;Y.Personal.link=link;
W.pick=pick;Y.Daily=original;
if(original){
  start();
  for(let i=0;i<12&&!view().includes('dailyFeedback');i++){
    const next=['next','show','ok'].find(cmd=>view().includes(':'+cmd+'"'));
    assert(next);tap(next);
  }
  assert.match(view(),/dailyFeedback/);const snapshot=evidence();
  for(const value of ['hard','ok','easy'])assert(view().includes('data-v="'+value+'"'));
  const feedback={getAttribute:k=>k==='data-v'?'hard':null,setAttribute(){},closest:()=>null};
  actions.dailyFeedback(feedback);assert.equal(evidence(),snapshot);tap('exit');
}
console.log('PASS ten two-way dialogues, silent fallback, optional exits, isolated self-assessment and save retry');

{
  delete require.cache[require.resolve('./learning-fixture.cjs')];
  const g=require('./learning-fixture.cjs'),daily=g.YQ.Daily,show=()=>g.routes['/guided']();
  g.YQ.go=g.navigate;g.C.configure(null,'daily',5,true);g.home();g.actions.opStudy();
  function go(cmd){
    const m=show().match(new RegExp('data-v="(\\d+:'+cmd+')"'));assert(m,cmd);
    g.actions.gwStep(el(m[1]));g.actions.gwStep(el(m[1]));
  }
  function rate(v){
    const id=show().match(/data-group="(\d+)"/)[1];
    g.actions.dailyFeedback({dataset:{group:id},getAttribute:()=>v});
    assert(show().includes('data-v="'+v+'" aria-pressed="true"'));
  }
  for(let i=0;i<10;i++){g.advance(29500);g.emit('pointerdown');}
  for(const cmd of ['next','next','show','ok','show','ok'])go(cmd);
  const objective=()=>JSON.stringify([g.state.stats,g.state.practiceLog,g.C.prefs().items,g.data.yq_srs_v1]);
  const saved=objective();assert(!daily.info().done);rate('hard');
  go('talk');g.advance(6000);go('finish');
  assert(!daily.info().done);assert.equal(g.state.dailyLoop.groups,1);rate('ok');
  go('talk');g.advance(6000);go('reveal');go('swap');
  assert(!show().includes('犬が好きです。'));assert(!daily.info().done);
  go('reveal');assert(daily.info().done);go('finish');
  assert.match(show(),/今日目标已完成/);assert.match(show(),/猫が好きです。 犬が好きです。/);
  assert.match(show(),/继续主线/);assert.match(show(),/先到这里/);
  assert(show().includes('data-v="ok" aria-pressed="true"'));rate('easy');
  g.advance(60000);g.emit('pointerdown');assert.equal(daily.info().activeMs,307000);
  go('talk');go('reveal');go('swap');go('reveal');go('finish');
  assert.doesNotMatch(show(),/今日目标已完成/);rate('hard');
  assert.equal(objective(),saved);assert.equal(g.state.dailyLoop.groups,3);
}
