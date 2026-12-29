// Exercise the actual course, preference, recommendation, route and storage modules offline.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const root=path.resolve(__dirname,'../android/app/assets');
const day=86400000;
const src=f=>fs.readFileSync(path.join(root,f+'.js'),'utf8');
let elapsed=0,timerId=0;
const timers=new Map(),listeners={window:{},document:{}};
function events(scope){
  return (type,fn)=>{(listeners[scope][type]??=[]).push(fn);};
}
function emit(type,scope='document'){
  for(const fn of listeners[scope][type]||[])fn({type,target:ctx.document});
}
function advance(ms){
  assert(ms>=0);
  const end=elapsed+ms;
  // Only the idle alarm is enabled. Never autoplay unrelated speech, animation or UI jobs.
  for(;;){
    const hit=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
    if(!hit)break;
    const [id,t]=hit;timers.delete(id);now+=t.at-elapsed;elapsed=t.at;t.fn();
  }
  now+=end-elapsed;elapsed=end;
}
function visibility(hidden){
  ctx.document.hidden=hidden;ctx.document.visibilityState=hidden?'hidden':'visible';emit('visibilitychange');
}
function navigate(path){
  const name=path.startsWith('/lesson/')?'/lesson/:id':path.split('?')[0];
  const params=name==='/lesson/:id'?{id:decodeURIComponent(path.split('/')[2])}:{};
  ctx.location.hash='#'+path;YQ.current=()=>({name,params});emit('hashchange','window');
}
let now=new Date(2026,11,10,9).getTime();
class Clock extends Date {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
const data={},localStorage={get length(){return Object.keys(data).length;},key:i=>Object.keys(data)[i],getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=String(v),removeItem:k=>delete data[k]};
const actions={},routes={},state={lessons:{},stats:{days:{}},kana:{mastered:{}},words:{saved:[],known:{}},settings:{},wrong:[],history:[]};
let file,request,download,reload=0,html='',onDismiss;
const YQ={state,stopSpeak(){},recordStudy(n,c){state.stats.answered=(state.stats.answered||0)+n;state.stats.correct=(state.stats.correct||0)+c;},esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'),speakerIcon:()=>'',speechButton:()=>'',formatInlineQuotes:String,canSpeak:()=>false,ruby:String,rubyWord:String,go(){},back(path){this.go(path);},save(){data['yakiquiz.state.v1']=JSON.stringify(state);return true;},confirm:async()=>true,toast:console.log,route:(n,f)=>routes[n]=f,action:(n,f)=>actions[n]=f,current:()=>({name:'/home'}),haptic(){},render(){},shuffle:a=>a.slice(),sample:(a,n)=>a.slice(0,n),streak:()=>0,sheet(s,o){html=s;onDismiss=o&&o.onDismiss;},closeSheet(){const cb=onDismiss;onDismiss=null;if(cb)cb();}};
const ctx={Date:Clock,performance:{now:()=>elapsed},addEventListener:events('window'),document:{hidden:false,visibilityState:'visible',addEventListener:events('document'),querySelector(){return null;},getElementById(){return null;}},location:{reload(){reload++;}},console,YQ,Android:{exportProgress:s=>file=s,checkRelease:id=>request=id,downloadRelease:v=>{download=v;return true;}},setTimeout(fn,ms){const id=++timerId;if(ms===45000)timers.set(id,{fn,at:elapsed+ms});return id;},clearTimeout(id){timers.delete(id);},localStorage};ctx.window=ctx;vm.createContext(ctx);
function run(f){let text=src(f);if(f==='js/screens')text=text.replace('  function buildLessonChecks(', '  global.startLesson=ensureLessonMicro; global.checks=buildLessonChecks; global.examples=lessonExamples; function buildLessonChecks(');vm.runInContext(text,ctx,{filename:f,timeout:5000});}
for(const f of ['data/furigana','data/kana','data/lessons','data/vocab','data/grammars','data/kanji','data/questions','js/data','js/backup','js/foundation_data','js/srs','js/progress','js/knowledge','js/coach','js/recall','js/quiz','js/pitch','js/journey','atlas/library','atlas/sound','js/atlas','js/word_plan','js/foundation','js/guided','js/personal','js/daily','js/mission','js/screens','js/update'])run(f);
const core=src('js/core');
vm.runInContext('var global=window;'+core.slice(core.lastIndexOf('  var KANJI_RE ='),core.indexOf('  // Integer accent >= 0'))+'YQ.'+core.slice(core.indexOf('exactPitch: function'),core.indexOf('    },',core.indexOf('exactPitch: function'))+5).replace('exactPitch:','exactPitch='),ctx,{timeout:3000});
const C=YQ.Coach,K=YQ.Knowledge,S=ctx.YQ_SRS,home=()=>routes['/home']().html;
function enterCourse(){
  actions.opStudy();
  const html=routes['/guided']();
  const token=html.match(/data-v="(\d+:course)"/);
  if(token)actions.gwStep({getAttribute:()=>token[1]});
}
module.exports={enterCourse,ctx,fs,path,vm,assert,root,day,src,data,state,YQ,actions,routes,run,core,C,K,S,home,get now(){return now;},get request(){return request;},get download(){return download;},get reload(){return reload;},advance,emit,visibility,navigate,shiftWall(ms){now+=ms;},get html(){return html;},get file(){return file;}};
