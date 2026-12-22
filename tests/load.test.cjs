// Run beside learning-fixture.cjs with the candidate assets installed in the test tree.
const assert=require('node:assert/strict');
function fresh(){
  delete require.cache[require.resolve('./learning-fixture.cjs')];
  const f=require('./learning-fixture.cjs'),W=f.YQ.WordPlan;
  return {...f,W,clock:()=>f.now,book:W.members('N5'),
    pick:(solo=true)=>W.pick('N5',null,solo).items,
    minutes:n=>{f.C.prefs().minutes=n;}};
}
function seed(f,n){
  const cards=new Map();
  for(const w of f.book.slice(0,n)){
    cards.set(f.W.id(w),{reps:3,state:'review',s:4,last:f.now-4*f.day,due:f.now});
  }
  f.S.getCard=k=>cards.get(k);
  return Array.from(cards.values());
}
const newCount=items=>items.filter(it=>!it.review).length;
{
  const f=fresh(),{book,state,day,now,pick,W,C}=f;
  const [a,b,c]=seed(f,3),first=()=>pick()[0].word;
  const original=Array.from(book);
  delete state.practiceLog;
  c.due=now+1;c.s=0.1;
  a.s=40;b.s=1;
  assert.equal(first(),book[1]);
  assert.equal(pick(false)[0].word,book[1]);
  assert(!pick().some(it=>it.word===book[2]));
  a.s=b.s=4;b.last=now-8*day;
  assert.equal(first(),book[1]);
  b.last=a.last;
  assert.equal(first(),book[0]);
  C.word(book[1],'recall',false);
  C.word(book[1],'meaning',false,{assisted:true});
  C.word(book[1],'listen',false);
  assert.equal(first(),book[0]);
  C.word(book[1],'meaning',false);
  C.word(book[1],'meaning',true);
  assert.equal(first(),book[1]);
  const log=state.practiceLog;
  assert.equal(log.length,1);
  const event=log[0];
  assert.equal(event.id,W.id(book[1]));
  state.practiceLog=[{...event,at:now-30*day},{...event,at:now+1},
    {...event,s:'recall'},{...event,at:NaN}];
  assert.equal(first(),book[0]);
  state.practiceLog=[{...event,ok:true},{...event,at:now-day}];
  assert.equal(first(),book[0]);
  state.practiceLog=[event];
  a.s=2.5; // One error outweighs a small gap, but not a large one.
  assert.equal(first(),book[1]);
  a.s=2;
  assert.equal(first(),book[0]);
  state.practiceLog.push({...event,s:'spell'});
  assert.equal(first(),book[1]);
  Object.freeze(state.practiceLog);
  a.s=100;b.s=0.1;a.due=now-day;
  state.settings.fixedPractice=true;
  assert.equal(first(),book[0]);
  state.settings.fixedPractice=false;
  assert.equal(first(),book[1]);
  a.due=now-120*day;a.last=now-121*day;
  assert.equal(first(),book[0]);
  assert.equal(a.due,now-120*day);
  a.s=NaN;a.last=Infinity;b.due=-Infinity;c.due=NaN;
  assert.equal(first(),book[0]);
  assert.equal(pick().filter(it=>it.review).length,1);
  assert.deepEqual(Array.from(book),original);
}
{
  const f=fresh(),{state,pick,minutes}=f;
  const cards=seed(f,54);
  function due(n){cards.forEach((c,i)=>c.due=f.now+(i<n?0:1));}
  function ratio(solo,n){
    due(n);
    return [5,10,20,30].map(m=>{
      minutes(m);
      let total=0;
      for(let i=0;i<6;i++){
        state.words[solo?'focusGroups':'mixedGroups']=i;
        const items=pick(solo);
        assert.equal(items.length,solo?{5:3,10:5,20:7,30:9}[m]:2);
        if(!i)assert.equal(newCount(items),1);
        total+=newCount(items);
      }
      return total;
    });
  }
  assert.deepEqual(ratio(false,9),[1,2,6,6]);
  assert.deepEqual(ratio(false,18),[1,1,2,2]);
  assert.deepEqual(ratio(false,6),[2,2,6,6]);
  assert.deepEqual(ratio(true,24),[1,2,6,6]);
  assert.deepEqual(ratio(true,54),[1,1,2,6]);
  state.settings.fixedPractice=true;
  assert.deepEqual(ratio(false,9),[2,2,2,2]);
  assert.deepEqual(ratio(false,18),[1,1,1,1]);
  assert.deepEqual(ratio(true,54),[6,6,6,6]);
  state.settings.fixedPractice=false;minutes(5);
  for(const bad of [undefined,NaN,Infinity,-1,1.5,'1',{},Number.MAX_SAFE_INTEGER]){
    state.words.focusGroups=bad;
    assert.equal(newCount(pick()),1);
    assert.equal(state.words.focusGroups,bad);
  }
  state.settings.wordBook='N4';
  assert(pick().every(it=>it.word.lv==='N4'&&!it.review));
  state.words.saved=f.book.slice(0,3);
  state.words.plan=state.words.saved.map(f.W.id);
  for(const book of ['saved','plan']){
    state.settings.wordBook=book;
    const items=pick();
    assert.equal(items.length,3);
    assert(items.every(it=>it.review&&state.words.saved.includes(it.word)));
  }
}
{
  const {YQ,state,book,actions,routes,data,pick}=fresh();
  const words=state.words,view=()=>routes['/guided']();
  function press(cmd){
    const token=view().match(new RegExp('data-v="(\\d+:'+cmd+')"'));
    assert(token,cmd);
    const el={getAttribute:()=>token[1]};
    actions.gwStep(el);actions.gwStep(el); // Replay the stale button too.
  }
  const start=()=>YQ.Guided.start('N5',null,true,null);
  state.settings.wordBook='saved';
  words.saved=book.slice(0,3);
  pick();pick();start();view();view();
  assert.equal(words.focusGroups,undefined);
  press('next');press('next');press('show');press('ok');
  YQ.Guided.clear();
  assert.equal(words.focusGroups,undefined);
  words.focusGroups=NaN;
  start();press('next');press('next');press('show');press('miss');
  assert(Number.isNaN(words.focusGroups));
  press('show');press('ok');
  assert.equal(words.focusGroups,1);
  press('show');press('ok');view();view();press('exit');
  assert.equal(words.focusGroups,1);
  assert.equal(JSON.parse(data['yakiquiz.state.v1']).words.focusGroups,1);
  assert.equal(words.mixedGroups,undefined);
  words.saved=book.slice(3,4);words.focusGroups=5999999;
  start();press('next');press('show');press('ok');
  assert.equal(words.focusGroups,0);
}

// Identical initial debt and alternating outcomes. Spend only whole groups within
// each nominal daily budget. The clock advances overnight, not between answers.
function simulate(minutes){
  const f=fresh(),{book,W,S,state,day,pick}=f;
  f.minutes(minutes);
  for(const w of book.slice(0,240))S.rate(W.id(w),3,w);
  const cap={5:3,10:5,30:9}[minutes];
  let added=0,reviews=0,peak=0;
  for(let d=1;d<=90;d++){
    f.advance(day);
    peak=Math.max(peak,W.summary('N5').due);
    for(let left=minutes*2;left>=cap;left-=cap){
      const items=pick();
      assert.equal(items.length,cap);
      assert.equal(new Set(items.map(it=>W.id(it.word))).size,cap);
      for(const {word,review} of items){
        const key=W.id(word),card=S.getCard(key);
        if(review){assert(card.reps&&card.due<=f.clock());reviews++;}
        else {assert(!card?.reps);added++;}
        S.rate(key,(added+reviews)%2?1:3,word);
      }
      state.words.focusGroups=W.focusGroups(true);
    }
  }
  const end=W.summary('N5');
  assert.equal(end.practiced,240+added);
  assert.equal(added+reviews,90*cap*Math.floor(minutes*2/cap));
  assert(added>0&&reviews>0);
  return {minutes,days:90,initialDue:240,newWords:added,reviews,peakDue:peak,endDue:end.due};
}
const results=[5,10,30].map(simulate);
console.table(results);
assert(results[0].reviews<results[2].reviews);
console.log('PASS due ranking, load budgets, focused completion and 90-day pressure');
