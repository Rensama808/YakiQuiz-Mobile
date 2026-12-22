/* Curriculum-owned knowledge index. Bank matches are references, never permission to test. */
(function (g) {
  'use strict';
  var Y = g.YQ, esc = Y.esc, rows = g.YQ_LESSONS || [], store = 'yq_points_v1';
  var lessons = Object.create(null), byWord = Object.create(null), byChar = Object.create(null);
  var byKana = Object.create(null), byGrammar = Object.create(null), attempts = {};
  try { attempts = JSON.parse(g.localStorage.getItem(store)) || {}; } catch (e) {}
  var forms = {わたし:'私',がくせい:'学生',かいしゃいん:'会社員',にほんじん:'日本人',せんせい:'先生',
    たなかさん:'田中さん',ともだち:'友達',だいがくせい:'大学生',だいがく:'大学',がっこう:'学校',
    としょかん:'図書館',きょうしつ:'教室',じてんしゃ:'自転車',でんしゃ:'電車',しんぶん:'新聞',
    えいご:'英語',にほんご:'日本語',ちゅうごくご:'中国語',べんきょう:'勉強',まいにち:'毎日',
    びょういん:'病院',ぎんこう:'銀行',せんしゅう:'先週',らいしゅう:'来週',きのう:'昨日',
    あした:'明日',たべます:'食べます',のみます:'飲みます',いきます:'行きます',よみます:'読みます',
    かえります:'帰ります',かきます:'書きます',おきます:'起きます',ねます:'寝ます'};
  var exact = {'きのうは あめでした。':'昨日は 雨でした。','これは わたしの かさです。':'これは 私の 傘です。','それは だれの ほんですか。':'それは 誰の 本ですか。'};
  var names = Object.keys(forms).sort(function(a,b){return b.length-a.length;});
  var lex = new RegExp('(^|[\\s「『、。！？（(])(' + names.join('|') + ')(?=$|[\\s」』、。！？）)]|は|が|も|を|に|へ|で|の|と|から|まで|じゃ|です|でした|か$)', 'g');
  function surface(text) {
    text = String(text || '');
    return exact[text] || text.replace(lex,function(_, sep, kana){return sep + forms[kana];});
  }
  function ruby(text) {
    var out = surface(text);
    return Y.ruby ? Y.ruby(out) : esc(out);
  }
  function link(table,key,value) {
    if (!key) return;
    var list = table[key] || (table[key] = []);
    if (list.indexOf(value)<0) list.push(value);
  }
  function norm(s) {return String(s||'').replace(/[〜～~\s]/g,'');}
  var dictionary = Object.create(null);
  (g.YQ_GRAMMARS||[]).forEach(function(p){link(dictionary,norm(p.p),p);link(dictionary,norm(p.r),p);});
  var bank = Object.create(null);
  (g.YQ_QUESTIONS||[]).forEach(function(q){link(bank,q.g,q.i);});
  var vocabulary = Object.create(null), previousWords=[];
  function inSentence(v,ja,rd){
    if (ja.indexOf(v.w)>=0 && (!rd || rd.replace(/\s/g,'').indexOf(v.r)>=0)) return true;
    if(v.r.length<2 || !/^[ぁ-んァ-ヶー]+$/.test(v.r))return false;
    return new RegExp('(?:^|[\\s「、])'+v.r+'(?=$|[\\s、。？！]|は|も|が|に|へ|を|の|です|で|と)').test(ja);
  }
  rows.forEach(function(l,index){
    var node = lessons[l.i] = {lesson:l, previous:index ? rows[index-1].i : '', words:[], points:[], references:[]};
    (l.words||[]).forEach(function(v){
      var w=v.w||v[0], r=v.r||v[1]||w, key=g.YQ_SRS.vocabKey(w,r);
      var word={key:key,w:w,r:r,m:v.m||v[2]||'',kana:r.match(/[ァ-ヶぁ-ん][ャュョゃゅょ]?/g)||[],kanji:w.match(/[一-龯々]/g)||[]};
      node.words.push(word);link(byWord,key,l.i);
      if(!vocabulary[key]){vocabulary[key]=word;previousWords.push(word);}
      word.kana.forEach(function(c){link(byKana,c,key);});
      word.kanji.forEach(function(c){link(byChar,c,key);});
    });
    (l.grammarPoints||[]).forEach(function(label){
      String(label).split('・').forEach(function(part){
        var key=norm(part.split(/[：:]/)[0]);
        if (key.length<2) return;
        var matches=(dictionary[key]||[]).filter(function(p){return p.l===l.lv;});
        if(matches.length===1 && !node.references.some(function(ref){return ref.id===matches[0].i;})) {
          var p=matches[0];node.references.push({id:p.i,label:p.p,meaning:p.m,questions:bank[p.i]||[]});link(byGrammar,p.i,l.i);
        }
      });
    });
    (l.sec||[]).forEach(function(s,i){
      var point={id:'s:'+l.i+':'+i, title:s.h, body:s.p, examples:[]};
      (s.ex||[]).forEach(function(ex,j){
        if(!ex || !ex[0] || !ex[2])return;
        var ja=l.lv==='S0'?ex[0]:surface(ex[0]);
        var used=previousWords.filter(function(v){return inSentence(v,ja,ex[1]);});
        point.examples.push({id:point.id+':'+j,ja:ja,rd:ex[1]||'',zh:ex[2],words:used.map(function(v){return v.key;})});
      });
      node.points.push(point);
    });
  });
  // Reviewed pairs only. Raw section index, shared construction, original JA/ZH, alternate JA/ZH.
  // Pin both translations as well as the Japanese so edited lessons require a fresh review.
  var reviewed = {
    's:l06:0': [1, /は.+です。/, 'わたしは がくせいです。', '我是学生。', 'たなかさんは かいしゃいんです。', '田中先生是公司职员。'],
    's:l05:0': [2, /れは.+です。/, 'これは わたしの ほんです。', '这是我的书。', 'あれは えきです。', '那是车站。'],
    's:l07:0': [1, /に.+があります。/, 'つくえの うえに ほんが あります。', '桌上有书。', 'れいぞうこに たまごが あります。', '冰箱里有鸡蛋。'],
    's:l07:1': [1, /に.+がいます。/, 'きょうしつに せんせいが います。', '教室里有老师。', 'こうえんに こどもが います。', '公园里有孩子。'],
    's:l10:1': [1, /を.+ます。/, 'あさ ごはんを たべます。', '早上吃饭。', 'えいがを みます。', '看电影。'],
    's:l11:0': [1, /ています。/, 'いま ごはんを たべています。', '正在吃饭。', 'あめが ふっています。', '正在下雨。'],
    's:l11:1': [1, /てください。/, 'ゆっくり はなして ください。', '请慢慢说。', 'ここに なまえを かいて ください。', '请在这里写名字。'],
    's:l14:0': [1, /が.+[せえ]ますか?。/, 'にほんごが はなせます。', '会说日语。', 'ここで カードが つかえますか。', '这里能用卡吗？'],
    's:l14:1': [1, /[ろよ]う。/, 'そろそろ かえろう。', '差不多回去吧。', 'いっしょに ひるごはんを たべよう。', '一起吃午饭吧。'],
    's:l14:2': [2, /つもりです。/, 'らいげつ にほんへ いくつもりです。', '打算下个月去日本。', 'なつやすみに アルバイトを するつもりです。', '打算暑假打工。'],
    's:l15:0': [1, /と、.+ます。/, 'はるに なると、さくらが さきます。', '一到春天樱花就开。', 'ボタンを おすと、ドアが あきます。', '按按钮门就会开。'],
    's:l15:1': [2, /たら、/, 'あめが ふったら、いきません。', '如果下雨就不去。', 'やすかったら、ふたつ かいます。', '如果便宜就买两个。'],
    's:l18:0': [1, /のに、/, 'せっかく べんきょうしたのに、てんが わるかった。', '明明努力学了，分数却很低。', 'こどもなのに、よく がまんする。', '明明是孩子却很能忍。'],
    's:l19:1': [2, /るらしい/, 'あしたは あめが ふるらしい。', '听说明天会下雨。', 'こんど あたらしい せんせいが くるらしいよ。', '听说下次要来新老师。'],
    's:l19:2': [1, /そうだ。/, 'この ケーキは おいしそうだ。', '这个蛋糕看起来很好吃。', 'あめが ふりそうだ。', '看起来要下雨。'],
    's:l20:0': [1, /について/, 'この もんだいについて かんがえよう。', '思考一下这个问题。', 'かいぎは よさんについて おこなわれた。', '会议围绕预算进行。'],
    's:l21:0': [2, /がちだ。/, 'かれは しごとを さぼりがちだ。', '他动不动就偷懒。', 'ひとは とかく わすれがちだ。', '人总是容易忘记。'],
    's:l21:1': [1, /っぽい。/, 'かれは まだ こどもっぽい。', '他还很孩子气。', 'この いろは あかっぽい。', '这个颜色偏红。'],
    's:l22:0': [2, /た.+は.+い。/, 'きのう かった ほんは とても おもしろい。', '昨天买的书非常有趣。', 'かれが つくった りょうりは おいしい。', '他做的菜很好吃。'],
    's:l23:2': [2, /だけに、/, 'たいへんな しごとだけに、やりがいも ある。', '正因为是辛苦的工作，才有价值。', 'きんじょに こうじょうが あるだけに、そうおんが きになる。', '正因为附近有工厂，才在意噪音。'],
    's:l25:0': [2, /はんめん、/, 'この くすりは よく きく はんめん、ねむく なる。', '这药很有效，但另一方面会让人犯困。', 'けいざいは かいふく しつつ ある はんめん、くらしに は まだ ふあんが のこる。', '经济虽在复苏，但生活上仍存不安。'],
    's:l26:0': [2, /ことから、/, 'あしあとが ある ことから、ひとは まだ ちかくに いると わかった。', '因为留有脚印，可知人还在附近。', 'この いけは ふかい ことから、ちゅういが ひつようだ。', '这个池塘很深，因此需要注意。'],
    's:l28:0': [2, /とはいえ、/, 'やすく なった とはいえ、まだ たかい。', '虽说变便宜了，但还是很贵。', 'プロ とはいえ、かんぺきでは ない。', '虽说是专业人士，也并非完美。'],
    's:l28:1': [1, /とおもいきや、/, 'きっと おこるかと おもいきや、かれは わらって いた。', '原以为他一定会生气，没想到他在笑。', 'もう おわったと おもいきや、まだ つづいて いた。', '原以为已经结束，没想到还在继续。'],
    's:l29:0': [1, /ならではの.+だ。/, 'これは この みせ ならではの あじだ。', '这是这家店独有的味道。', 'プロ ならではの わざだ。', '这是专业人才有的技艺。'],
    's:l29:1': [2, /にたえない。/, 'かれの たいどは みるに たえない。', '他的态度让人不忍直视。', 'この ような ひさんな じけんは きくに たえない。', '如此悲惨的事件让人听不下去。'],
    's:l29:2': [2, /[てで]やまない。/, 'われわれは へいわを ねがって やまない。', '我们由衷祈愿和平。', 'かれの せいこうを しんじて やまない。', '始终坚信他会成功。']
  };
  function transfer(id) {
    var rule=reviewed[id];if(!rule)return null;
    var parts=id.split(':'), node=lessons[parts[1]], i=+parts[2];
    if(!node || node.lesson.lv==='S0' || !Y.Progress.isLessonDone(parts[1]))return null;
    var point=node.points[i], section=node.lesson.sec[i];
    if(!point || point.id!==id || !section || point.title!==section.h)return null;
    function checked(j,ja,zh){
      var row=section.ex && section.ex[j], x=point.examples[j];
      return row && row[0]===ja && row[2]===zh && x && x.id===id+':'+j &&
        x.ja===surface(ja) && x.zh===zh && rule[1].test(norm(ja)) && x;
    }
    var first=checked(0,rule[2],rule[3]), next=checked(rule[0],rule[4],rule[5]);
    if(!first || !next)return null;
    function key(s){return norm(s).normalize('NFKC').replace(/[。！？、，,.!?「」]/g,'');}
    var ja=new Set(), zh=new Set(), pool=[];
    function add(x){
      if(!x || !x.ja || !x.zh)return false;
      var a=key(x.ja), b=key(x.zh);
      if(!a || !b || ja.has(a) || zh.has(b))return false;
      ja.add(a);zh.add(b);return true;
    }
    if(!add(first) || !add(next))return null;
    node.points.forEach(function(other,index){
      if(other.id===id)return;
      var x=other.examples[0], sec=node.lesson.sec[index], row=sec && sec.ex && sec.ex[0];
      if(row && x && x.id===other.id+':0' && x.ja===surface(row[0]) && x.zh===row[2] && add(x))pool.push(x.zh);
    });
    return pool.length>=2?{first:first,next:next,pool:pool}:null;
  }
  function evidence(id,ok,alternate) {
    if (!id) return;
    var item=attempts[id]||{right:0,wrong:0};
    if(ok)item.right++;else item.wrong++;
    item.last=Date.now();item.missed=!ok;
    if(Y.Coach)Y.Coach.record(id,'use',ok,alternate===true?{transfer:true}:undefined);
    attempts[id]=item;
    try{g.localStorage.setItem(store,JSON.stringify(attempts));}catch(ignore){Y.toast('知识点记录暂未保存');}
  }
  function weak(id){return !!(attempts[id] && attempts[id].missed);}
  // Only the first displayed example of each point is guaranteed to have been taught.
  function practice(l) {
    var n=lessons[l.i];if(!n || l.lv==='S0')return [];
    var pool=n.points.filter(function(p){return p.examples.length;});
    var result=[];
    pool.forEach(function(p,i){
      var ex=p.examples[0], choices=[ex];
      pool.forEach(function(other){
        var e=other.examples[0];
        if(choices.length<4 && !choices.some(function(x){return norm(x.ja)===norm(e.ja)||norm(x.zh)===norm(e.zh);}))choices.push(e);
      });
      if(choices.length<2)return;
      var pos=(i+Number(l.i.slice(1)))%choices.length;
      choices.unshift.apply(choices,choices.splice(choices.length-pos,pos));
      var reverse=i%2===1;
      result.push({point:p.id,q:reverse?'「'+ex.zh+'」的正确说法是？':ex.ja,
        hint:reverse?'选择本课学过的表达':'这句话是什么意思？',o:choices.map(function(e){return reverse?e.ja:e.zh;}),a:pos,
        e:p.title+' · '+p.body,ja:reverse?'':ex.ja,rd:reverse?'':ex.rd,cn:!reverse,promptZh:ex.zh,answerZh:ex.zh});
    });
    return result;
  }
  function map(id){
    var n=lessons[id];if(!n)return;
    var l=n.lesson,prev=lessons[n.previous], cards=g.YQ_SRS;
    var html='<section class="kp"><div class="card-title">'+esc(l.unitCode)+' · 本课知识链</div>';
    if(prev)html+='<p class="muted">上一课 · '+esc(prev.lesson.t)+(Y.Progress.isLessonDone(n.previous)?' ✓':' · 未完成')+'</p>';
    var revisited=[];
    n.points.forEach(function(p){p.examples.forEach(function(ex){ex.words.forEach(function(key){
      if(byWord[key].some(function(uid){return uid!==id && Y.Progress.isLessonDone(uid);}) && revisited.indexOf(key)<0)revisited.push(key);
    });});});
    if(revisited.length)html+='<p>以前学过 · '+revisited.map(function(key){var w=vocabulary[key];return Y.rubyWord(w.w,w.r);}).join('、')+'</p>';
    html+='<h3>读音 → 词义 → 例句</h3>';
    n.words.forEach(function(w){
      var card=cards.getCard(w.key), examples=[];
      n.points.forEach(function(p){p.examples.forEach(function(ex){if(ex.words.indexOf(w.key)>=0)examples.push(ex);});});
      html+='<details><summary>'+Y.rubyWord(w.w,w.r)+' · '+esc(w.m)+' <small>'+(card&&card.reps?'已练 '+card.reps+' 次':'待练')+'</small></summary>'+
        '<p>'+esc(w.kana.join(' · '))+(w.kanji.length?'　汉字：'+esc(w.kanji.join('、')):'')+'</p>'+
        examples.map(function(e){return '<p>'+ruby(e.ja)+'<br>'+esc(e.zh)+'</p>';}).join('')+
        '<button class="btn ghost sm" data-act="speak" data-ja="1" data-text="'+esc(w.w)+'" data-reading="'+esc(w.r)+'">听读音</button></details>';
    });
    html+='<h3>句型 → 应用</h3>';
    n.points.forEach(function(p){
      var a=attempts[p.id];
      html+='<details'+(weak(p.id)?' open':'')+'><summary>'+esc(p.title)+' · '+(weak(p.id)?'再巩固':a?'答对 '+a.right+' 次':'待检验')+'</summary><p>'+esc(p.body)+'</p>'+
        p.examples.map(function(e){return '<p>'+ruby(e.ja)+'<br>'+esc(e.zh)+'</p>';}).join('')+'</details>';
    });
    if(n.references.length)html+='<h3>同级语法参考</h3>'+n.references.map(function(ref){return '<p>'+esc(ref.label)+' · '+esc(ref.meaning)+'</p>';}).join('');
    Y.sheet(html+'<button class="btn primary wide" data-act="kpClose">回到当前课</button></section>');
  }
  Y.action('kpOpen',function(el){map(el.getAttribute('data-id'));});
  Y.action('kpClose',function(){Y.closeSheet();});
  Y.Knowledge={lessons:lessons,byWord:byWord,byKana:byKana,byChar:byChar,byGrammar:byGrammar,
    reset:function(){attempts={};try{g.localStorage.removeItem(store);}catch(ignore){}},
    practice:practice,transfer:transfer, surface:surface,ruby:ruby, evidence:evidence,weak:weak,
    button:function(id){return '<button class="btn ghost wide" data-act="kpOpen" data-id="'+esc(id)+'">本课知识链 · 查词、例句与薄弱点 ›</button>';}};
})(window);
