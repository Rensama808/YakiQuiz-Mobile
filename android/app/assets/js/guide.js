/* YakiQuiz Android — Hypergryph Spotlight Visual Guide (crisp frame, brackets, pulsing beacon, action micro-guides) */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  if (!YQ) return;

  var SEEN_KEY = 'yq_guides_seen_v5';
  var DONE_PREFIX = 'yq_guide_done_';
  var seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { seen = {}; }
  function saveSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {} }

  // Per-guide one-shot flag. "seen" is the legacy aggregate map; this exact
  // key shape is also what the native bridge / QA scripts look for, so the
  // two are kept in sync by markGuideDone().
  function doneKey(id) { return DONE_PREFIX + id; }
  function isGuideDone(id) {
    if (!id) return true;
    if (seen[id]) return true;
    try { return localStorage.getItem(doneKey(id)) === '1'; } catch (e) { return false; }
  }
  function markGuideDone(id) {
    if (!id) return;
    if (!seen[id]) { seen[id] = true; saveSeen(); }
    try { localStorage.setItem(doneKey(id), '1'); } catch (e) {}
  }
  function clearDoneFlags() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(DONE_PREFIX) === 0) keys.push(k);
      }
      for (var j = 0; j < keys.length; j++) localStorage.removeItem(keys[j]);
    } catch (e) {}
  }

  // "target" lists a primary [data-guide] hook followed by graceful
  // fallbacks. findTarget() tries each selector in order.
  var GUIDES = [
    {
      id: 'home', code: '01', name: '今日任务', steps: [
        {target:'.op-hero, .op-form', title:'当前任务',body:'点主按钮就能开始。起点、目标和时长都可以稍后再选。',link:'点阶段名称可以换级。'},
        {target:'.op-rail, .op-main',title:'学习路线',body:'高亮步骤是当前任务。复习会穿插在学习中，不补练也能继续。',link:'点完整路线查看各单元。'},
        {target:'#thumb-nav',title:'四个入口',body:'学习接主线，探索找工具，成长看表现，我的调整计划和存档。',link:'探索中点星标，可以固定常用工具。'}
      ]
    },
    {
      id: 'daily', code: '02', name: '每日学习',
      steps: [
        {
          target: '[data-guide="daily-plan"], .daily-stage-banner, .stage-plan-card, .card',
          title: '今天学多少',
          body: '按当天的有效学习时间累计。达到目标后，做完当前练习就可以休息，也可以继续。'
        },
        {
          target: '[data-guide="daily-next"], .quest-launch-box .btn, .quest-card.active',
          title: '跟着当前任务走',
          body: 'S0 先认假名，再练九键输入，最后拼写这一行的词。学够时间不会自动过关。'
        }
      ]
    },
    {
      id: 'learn', code: '03', name: '五十音',
      steps: [
        {
          target: '[data-guide="kana-hero"], .hg-hero-drill, .kana-hero',
          title: '从一小组假名开始',
          body: '点主按钮练习平假名和片假名。想查某个字，可以直接打开五十音总表。'
        },
        {
          target: '[data-guide="kana-modes"], .hg-drill-grid, .drill-modes',
          title: '选一种练法',
          body: '平片同步练习两种写法；听音辨形练反应，混淆专练帮你分清相近的音。'
        },
        {
          target: '[data-guide="kana-grid"], .hg-kana-link, .kana-grid',
          title: '对照两种写法',
          body: '点开一格，可以查口诀、看笔顺或跟着描红。'
        }
      ]
    },
    {
      id: 'kana-teach', code: '04A', name: '假名认写引导',
      steps: [
        {
          target: '.kdr-pair-strip, .kana-dual-pair',
          title: '先看这一对假名',
          body: '左右两个假名读音相同、写法不同。需要时可以点喇叭重听。'
        },
        {
          target: '#kdr-trace-mount, #kdr-teach-skip, #kdr-dock',
          title: '描红或直接答题',
          body: '跟着笔顺写一遍。不方便手写时，也可以直接答题。'
        }
      ]
    },
    {
      id: 'kana-drill', code: '04', name: '假名实战',
      steps: [
        {
          target: '.kdr-showbox, .kdr-audio-btn, [data-act="kdReplay"]',
          title: '先看题目',
          body: '听音题播完再选。听不清可以慢放；没有声音时，可以改练字形。'
        },
        {
          target: '.kdr-choice-grid, .mp-grid, #kdr-dock',
          title: '选出对应的假名',
          body: '字形题要在平假名和片假名之间配对，例如「あ」和「ア」。'
        }
      ]
    },
    {
      id: 'words', code: '05', name: '词库词典',
      steps: [
        {
          target: '[data-guide="words-micro-hero"], .hg-hero-drill, .hg-micro-hero',
          title: '先练几个词',
          body: '点「开始今日微背词」翻卡练习，想查词时切到「词库查词」。'
        },
        {
          target: '[data-guide="word-modes"], .hg-drill-grid, .drill-modes',
          title: '看义默写和辨义拼写',
          body: '看义默写直接拼读音。辨义拼写先选词义，再拼读音；没有声音时可以看词作答。'
        },
        {
          target: '[data-guide="words-tab-switch"], .hg-tabs, [data-guide="word-tabs"], .seg',
          title: '查词和收藏',
          body: '星标只收藏。想安排复习，请点「加入记忆计划」。'
        }
      ]
    },
    {
      id: 'word-drill', code: '06', name: '单词拼练',
      steps: [
        {
          target: '.wd-scopes, .wd-topbar',
          title: '确认这组词',
          body: '自由练习可以切换词库。课程练习只练本课的词。'
        },
        {
          target: '.wd-listen-choices, .tile-tray, .wd-play, #view .card',
          title: '先回想，再看提示',
          body: '辨义拼写先选词义，再拼读音。看义默写直接拼读音。用提示后仍然可以继续。'
        }
      ]
    },
    {
      id: 'kanji', code: '07', name: '汉字',
      steps: [
        {
          target: '.kj-tabs',
          title: '置顶「已学词中出现」',
          body: '默认置顶「已学词中出现」：从你真正见过的单词里提取汉字，拒绝死背生字。',
          link: '联动：优先提取你学过的单词里的汉字，拒绝死背生字'
        },
        {
          target: '.kj-grid',
          title: '音训读、例词与田字格手写',
          body: '点字看音读、训读与可朗读例词；田字格描红手写，写完即计入积累。',
          link: '联动：手写描红或 +复习 后自动计入汉字积累账本'
        }
      ]
    },
    {
      id: 'lessons', code: '08', name: '系统课',
      steps: [
        {
          target: '.tabs-scroll, .seg',
          title: '按阶段找课',
          body: '选一个阶段，打开一课看看例句和讲解。'
        },
        {
          target: '.lesson-card',
          title: '跟着课文练习',
          body: '阅读课文后试试随堂题。只查看课文不会自动通过整关。'
        }
      ]
    },
    {
      id: 'lesson-detail', code: '09', name: '课文精讲',
      steps: [
        {
          target: '.card',
          title: '听例句',
          body: '点喇叭听读音。没有声音时也可以看文字和讲解。'
        },
        {
          target: '[data-act="lessonDone"], .handoff-card',
          title: '接着练本课内容',
          body: '读完课文后，可以练本课的词和句型。'
        }
      ]
    },
    {
      id: 'review', code: '10', name: '遗忘复习',
      steps: [
        {
          target: '.seg',
          title: '三轮主动强化 vs 闪卡',
          body: '「三轮强化」逐词过三关，「快速闪卡」适合通勤碎片时间；所有到期项统一汇总。',
          link: '联动：汇集词库、汉字、自写朗读加入的全部到期项'
        },
        {
          target: '.srs-card, .card',
          title: '听音→假名→拼写三关',
          body: '听音选义 → 认假名 / 罗马音 → 拼写，三关全过才升入熟悉与巩固。',
          link: '联动：三关全过才升入「熟悉 / 巩固」高阶漏斗'
        }
      ]
    },
    {
      id: 'practice', code: '11', name: '语法刷题',
      steps: [
        {
          target: '[data-guide="practice-hero"], .hg-micro-hero',
          title: '练一小组语法题',
          body: '选好答案，再看解析。错题可以再练，改对不会重复加分。'
        },
        {
          target: '[data-guide="practice-inherit"], .hg-fold-panel, .card',
          title: '承接当前阶段语法',
          body: '按当前等级与已完课语法推荐题目，也可输入今天学过的语法点定向出题。',
          link: '联动：优先推荐你当前等级与已完课解锁的语法题'
        },
        {
          target: '.seg',
          title: '选择练习范围',
          body: '可以指定考点、随机抽题，或重练错题。'
        }
      ]
    },
    {
      id: 'quiz', code: '12', name: '语法答题',
      steps: [
        {
          target: '.stem',
          title: '题干分段点读与星号槽位',
          body: '题干按句段可点读，星号槽位清晰标出待填成分，点哪里读哪里。',
          link: '联动：点击任意日语句段即时朗读'
        },
        {
          target: '.options, .opt-row, .opt',
          title: '先答题，再看解析',
          body: '同组回炉只用来改错，不会改写首答成绩。'
        }
      ]
    },
    {
      id: 'result', code: '13', name: '交卷结果',
      steps: [
        {
          target: '.result-filter, .answer-sheet',
          title: '回看作答',
          body: '点题号查看对应的答案和讲解。'
        },
        {
          target: '.review-card',
          title: '再试一次',
          body: '在本组结果页重练不会重复计分。'
        }
      ]
    },
    {
      id: 'lab', code: '14', name: '自写朗读',
      steps: [
        {
          target: '#lab-input, .lab-textarea, .lab-tools, .card',
          title: '任意日语离线朗读与查词',
          body: '输入或手写任意日语，离线朗读并自动识别你已学过的词与汉字。',
          link: '联动：自动识别并标出「你已学过的词与汉字」！'
        },
        {
          target: '.lab-tools, .seg, .card',
          title: '慢速、循环与影子跟读',
          body: '0.72× 慢速、循环与影子跟读；陌生词一键收入词库，直接进入复习。',
          link: '联动：陌生词可一键「+ 收入词库积累」进入复习'
        }
      ]
    },
    {
      id: 'me', code: '15', name: '我的',
      steps: [
        {
          target: '[data-guide="me-trophy"], .accum-dash, .stat-grid, .card',
          title: '学习积累总账本',
          body: '五维总账汇总假名、单词、汉字、系统课与语法积累，连续天数与正确率一目了然。',
          link: '联动：五维展示假名/词/字/课/语法全部沉淀成果'
        }
      ]
    },
    {
      id: 'wrong', code: '16', name: '错题本',
      steps: [
        {
          target: '.card, .wrong-row',
          title: '再练一次',
          body: '从错题本重新练习时，先自己作答，再对照讲解。'
        }
      ]
    },
    {
      id: 'write', code: '17', name: '手写练习',
      steps: [
        {
          target: 'canvas, #pad, .card',
          title: '田字格描红手写',
          body: '米字格 / 田字格描红手写，支持临摹与默写；写完点「写对了」即点亮该字积累。',
          link: '联动：写完点「写对了」立即点亮该字积累进度'
        }
      ]
    },
    // -----------------------------------------------------------------------
    // 动作型微引导 (action-first micro guides)
    // These are deliberately 1–2 steps long: open → do the thing → get out of
    // the way. All remain replayable from /guides.
    // -----------------------------------------------------------------------
    {
      id: 'quiz-micro', code: '18', name: '3分钟微刷', micro: true,
      steps: [
        {
          target: '.q-segbar, .quiz-top',
          title: '做一小组语法题',
          body: '先读题再选答案。练习时可以查看解析。'
        },
        {
          target: '.qcard .options, .hg-quiz-foot',
          title: '回头改错',
          body: '练习中的错题会再出现。改对就可以继续，不会重复加分。'
        }
      ]
    },
    {
      id: 'lesson-card', code: '19', name: '微卡片课', micro: true,
      steps: [
        {
          target: '.ls-segbar, .lesson-micro-card, #view',
          title: '微卡片闯关课',
          body: '把长讲义拆成了 4–5 张单屏卡片，坐两站地铁就能刷完一课并完成随堂秒测。'
        },
        {
          target: '[data-guide="lesson-mode-toggle"], .lesson-mode-btn',
          title: '随时切换全文讲义',
          body: '想当参考书通读整课？点右上角即可一键切回完整图文版。'
        }
      ]
    },
    {
      id: 'review-batch', code: '20', name: '10项复习', micro: true,
      steps: [
        {
          target: '[data-guide="review-batch-cta"], .rv-segbar, #view',
          title: '每次只清 10 项，告别积压焦虑',
          body: '不管待复习攒了多少，我们都帮你切成 2 分钟一小包，清完一包随时可停。'
        }
      ]
    },
    {
      id: 'words-first', code: '21', name: '先刷后查', micro: true,
      steps: [
        {
          target: '[data-guide="words-tab-switch"], #view',
          title: '先刷后查，打开即背',
          body: '点「词库查词」查看释义。星标只收藏；点「加入记忆计划」，再到首页切换「专注背词」，从左上角选择「我的记忆计划」。'
        }
      ]
    },
    {
      id: 'kanji-first', code: '22', name: '汉字微识', micro: true,
      steps: [
        {
          target: '[data-guide="kanji-tab-switch"], #view',
          title: '结合真词微识字',
          body: '默认每次刷 5 个高频常用汉字配真实词例；需要查 2,383 汉字总表可随时切换。'
        }
      ]
    }
  ];

  // Short guides include manual replays as well as the optional hub hints.
  var MICRO_GUIDES = ['quiz-micro', 'lesson-card', 'review-batch', 'words-first', 'kanji-first'];

  var GUIDE_MAP = {};
  GUIDES.forEach(function (g) { GUIDE_MAP[g.id] = g; });

  var GUIDE_ROUTES = {
    home: '/home',
    daily: '/daily',
    learn: '/learn',
    'kana-teach': '/kana-drill',
    'kana-drill': '/kana-drill',
    words: '/learn/words',
    'word-drill': '/word-drill',
    kanji: '/kanji',
    lessons: '/learn/lessons',
    'lesson-detail': '/learn/lessons',
    review: '/review',
    practice: '/practice',
    quiz: '/quiz',
    result: '/result',
    lab: '/lab',
    me: '/me',
    wrong: '/me/wrong',
    write: '/write',
    'quiz-micro': '/quiz',
    'lesson-card': '/learn/lessons',
    'review-batch': '/review',
    'words-first': '/learn/words',
    'kanji-first': '/kanji'
  };

  // Auto-spotlight only on calm hub screens. Mid-drill screens stay quiet
  // until the user explicitly taps the top-bar 引导 button.
  var AUTO_HUB = { learn: 1, lab: 1 };

  function guideIdForRoute(routeName) {
    var path = String(routeName || '').replace(/^#/, '').split('?')[0].split('#')[0].replace(/\/+$/, '');
    if (!path || path === '/' || path === '/home') return 'home';
    if (path === '/daily') return 'daily';
    if (path === '/learn' || path === '/learn/kana') return 'learn';
    if (path === '/kana-drill') return 'kana-drill';
    if (path === '/learn/words') return 'words';
    if (path === '/word-drill') return 'word-drill';
    if (path === '/kanji' || path === '/learn/kanji') return 'kanji';
    if (path === '/learn/lessons') return 'lessons';
    if (path.indexOf('/lesson/') === 0) return 'lesson-detail';
    if (path === '/review') return 'review';
    if (path === '/practice') return 'practice';
    if (path === '/quiz') return 'quiz';
    if (path === '/result') return 'result';
    if (path === '/lab') return 'lab';
    if (path === '/me/wrong') return 'wrong';
    if (path === '/me') return 'me';
    if (path === '/write') return 'write';
    return null;
  }

  var activeGuide = null;
  var activeStep = 0;
  var autoTimer = null;
  var replayTimer = null;
  function cancelReplay() {
    if (replayTimer !== null) clearTimeout(replayTimer);
    replayTimer = null;
  }
  var posRaf = 0;
  var settleToken = 0;

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  var raf = global.requestAnimationFrame
    ? function (fn) { return global.requestAnimationFrame(fn); }
    : function (fn) { return setTimeout(function () { fn(Date.now()); }, 16); };
  var caf = global.cancelAnimationFrame
    ? function (id) { global.cancelAnimationFrame(id); }
    : function (id) { clearTimeout(id); };

  function ensureStyles() {
    if (document.getElementById('yq-guide-extra-styles')) return;
    var css = [
      '.guide-link-tag{margin-top:9px;padding:6px 9px;background:var(--signal-tint,#F4F6DC);border-left:2px solid var(--hg-volt, #D4E100);font-size:11px;line-height:1.55;color:var(--ink2,#555);letter-spacing:.01em;}',
      '.guide-map{margin:0 0 16px;padding:13px;background:var(--card,#fff);border:1px solid var(--line,#ddd);border-top:3px solid var(--hg-volt, #D4E100);box-shadow:var(--shadow,0 6px 18px rgba(0,0,0,.08));}',
      '.guide-map-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:11px;}',
      '.guide-map-head b{font-size:14.5px;letter-spacing:.02em;color:var(--ink,#222);}',
      '.guide-map-head span{font-size:10px;color:var(--ink3,#888);letter-spacing:.06em;white-space:nowrap;}',
      '.guide-map-flow{display:flex;flex-wrap:wrap;align-items:center;gap:7px;}',
      '.guide-map-stage{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;}',
      '.guide-map-code{flex:none;font-family:var(--font-display,sans-serif);font-size:10px;font-weight:700;letter-spacing:.1em;color:var(--pink-d,#9aa300);}',
      '.guide-map-node{display:inline-flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:1px;min-height:44px;padding:5px 8px;border:1px solid var(--line,#ddd);background:var(--surface-soft,#f5f5f2);color:var(--ink,#222);font-size:11.5px;font-weight:700;line-height:1.3;text-align:left;}',
      '.guide-map-node b{font-size:11.5px;font-weight:700;}',
      '.guide-map-node em{font-style:normal;font-size:9.5px;font-weight:500;color:var(--ink3,#888);letter-spacing:.02em;}',
      '.guide-map-node:active{border-color:var(--hg-volt, #D4E100);background:var(--signal-tint,#F4F6DC);}',
      '.guide-map-arrow{flex:none;font-size:11px;color:var(--pink-d,#9aa300);}',
      '.guide-map-amp{font-size:10px;color:var(--ink3,#888);}',
      '.guide-map-side{flex-direction:row;align-items:center;gap:6px;margin-top:7px;}',
      '.guide-list .guide-row{flex-wrap:wrap;}',
      '.guide-list .guide-row .gr-main{flex:1 1 120px;}',
      '.guides-screen .btn{min-width:44px;min-height:44px;}',
      '.guide-open-btn{flex:none;font-size:calc(13px * var(--fz,1));padding:6px 8px;white-space:nowrap;}',
      '.guides-screen .page-head{align-items:flex-start;}',
      '@media (max-width:420px){.guide-map{padding:11px;}.guide-map-flow{gap:6px;}.guide-map-node{padding:4px 7px;}.guide-map-head span{display:none;}}',
      /* ---- v6: action micro-guide visual affordances ----
         0px radius is preserved everywhere: the only round things are the
         ● ○ ○ step glyphs themselves. */
      '#spot-box{position:absolute;top:-6px;left:-6px;right:-6px;bottom:-6px;border:2px solid var(--hg-volt, #D4E100);box-shadow:0 0 0 1px rgba(212, 225, 0, 0.20),0 0 16px rgba(212, 225, 0, 0.28);pointer-events:none;animation:yqSpotPulse 1.9s cubic-bezier(.4,0,.2,1) infinite;}',
      ':root[data-theme="dark"] #spot-box{border-color:var(--hg-volt, #D4E100);}',
      '@keyframes yqSpotPulse{0%,100%{opacity:.52;}50%{opacity:1;}}',
      '#spot-frame .guide-beacon{background:var(--hg-volt, #D4E100);box-shadow:0 0 0 3px rgba(212, 225, 0, 0.18),0 0 12px rgba(212, 225, 0, 0.45);animation:yqSpotPulse 1.9s ease-in-out infinite;}',
      '#spot-frame .guide-corner{border-color:var(--hg-volt, #D4E100);}',
      '#spot-card .guide-card-head{gap:8px;align-items:center;}',
      '#spot-card .guide-dots{display:inline-flex;align-items:center;gap:3px;flex:none;margin-left:4px;font-size:10px;line-height:1;}',
      '#spot-card .guide-dots i{display:inline-block;font-style:normal;color:rgba(244,244,246,.42);}',
      '#spot-card .guide-dots i.on{color:var(--hg-volt, #D4E100);text-shadow:0 0 6px rgba(212, 225, 0, 0.45);}',
      ':root[data-theme="dark"] #spot-card .guide-dots i.on{color:var(--hg-volt, #D4E100);}',
      '#spot-card.guide-card{max-height:calc(100vh - 36px);overflow-y:auto;transition:none;}',
      '#spot-card .guide-card-foot{display:flex;align-items:stretch;gap:6px;}',
      '#spot-card .guide-card-foot .guide-skip{flex:0 0 auto;min-width:44px;min-height:44px;padding:0 10px;border:0 !important;background:transparent !important;color:rgba(244,244,246,.62) !important;font-size:12px;font-weight:600;letter-spacing:.06em;text-decoration:underline;}',
      '#spot-card .guide-card-foot .guide-skip:active{color:var(--hg-volt, #D4E100) !important;background:transparent !important;}',
      '#spot-card .guide-card-foot .guide-prev{flex:0 0 auto;min-width:66px;min-height:44px !important;padding:0 10px !important;font-size:13px !important;}',
      '#spot-card .guide-card-foot .guide-next{flex:1 1 auto;min-height:44px !important;padding:8px 12px !important;font-size:13.5px !important;}',
      '#spot-card .guide-card-foot .guide-next b{font-size:13px;}',
      '@media(max-width:360px){#spot-card .guide-card-foot .btn.primary{padding-inline:7px!important;}#spot-card .guide-card-foot .guide-next b{display:none;}}',
      '#spot-card.guide-card.guide-fallback{max-height:calc(100vh - 40px);overflow-y:auto;-webkit-overflow-scrolling:touch;box-shadow:0 18px 44px rgba(0,0,0,.55) !important;}',
      '@media (prefers-reduced-motion: reduce){#spot-box,#spot-frame .guide-beacon{animation:none !important;}}'
    ].join('');
    var style = document.createElement('style');
    style.id = 'yq-guide-extra-styles';
    style.type = 'text/css';
    style.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureLayer() {
    var layer = document.getElementById('spot-layer');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.id = 'spot-layer';
    layer.className = 'spot-layer guide-layer';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', '功能引导');
    layer.innerHTML =
      '<div id="guide-dim" class="spot-scrim guide-dim"></div>' +
      '<div id="spot-frame" class="spot-ring guide-spot-frame" aria-hidden="true">' +
        '<span id="spot-box" class="guide-pulse-box" aria-hidden="true"></span>' +
        '<i class="guide-corner guide-corner-tl"></i>' +
        '<i class="guide-corner guide-corner-tr"></i>' +
        '<i class="guide-corner guide-corner-bl"></i>' +
        '<i class="guide-corner guide-corner-br"></i>' +
        '<span class="guide-beacon"></span>' +
        '<span class="guide-scan"></span>' +
      '</div>' +
      '<button type="button" id="spot-hole" class="spot-click-hole" aria-label="下一步"></button>' +
      '<div id="spot-card" class="spot-card guide-card" aria-live="polite"></div>';
    document.body.appendChild(layer);

    var dim = document.getElementById('guide-dim');
    if (dim) dim.addEventListener('click', function () { close(true); });
    var hole = document.getElementById('spot-hole');
    if (hole) hole.addEventListener('click', function () { nextStep(); });

    layer.addEventListener('click', function (event) {
      if (event.target === layer) close(true);
    });

    function resizeGuide() {
      if (!activeGuide) return;
      scheduleReposition();
      // Rotation can resize the webview before fonts and safe insets settle.
      settle(400);
    }
    window.addEventListener('resize', resizeGuide);
    window.addEventListener('orientationchange', resizeGuide);
    window.addEventListener('scroll', scheduleReposition, true);
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', scheduleReposition);
      global.visualViewport.addEventListener('scroll', scheduleReposition);
    }
    return layer;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      var r = el.getBoundingClientRect();
      return r.width > 6 && r.height > 6;
    } catch (e) {
      return false;
    }
  }

  function findTarget(selector) {
    if (!selector) return null;
    // Try the primary [data-guide] hook first, then each fallback. Every probe
    // is individually guarded: an unsupported selector, a detached node or a
    // mid-animation layout can never take the whole guide down.
    var raw = '';
    try { raw = String(selector); } catch (e) { return null; }
    var parts = raw.split(',');
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p].replace(/^\s+|\s+$/g, '');
      if (!part) continue;
      try {
        var list = document.querySelectorAll(part);
        for (var i = 0; i < list.length; i++) {
          try {
            if (isVisible(list[i])) return list[i];
          } catch (eVisible) {}
        }
      } catch (e) { /* invalid selector: try the next fallback */ }
    }
    return null;
  }

  function scheduleReposition() {
    if (!activeGuide || posRaf) return;
    posRaf = raf(function () {
      posRaf = 0;
      reposition();
    });
  }

  // Follow layout / smooth-scroll movement for a short window after each step
  // so the frame never parks on the target's old coordinates.
  function settle(ms) {
    var token = ++settleToken;
    var end = Date.now() + (ms || 900);
    var last = 0;
    function tick() {
      if (token !== settleToken || !activeGuide) return;
      var now = Date.now();
      // 30fps is plenty for following a smooth scroll and avoids layout
      // thrash on low-end Android WebViews.
      if (now - last >= 32) {
        last = now;
        reposition();
      }
      if (now < end) raf(tick);
    }
    raf(tick);
  }

  function scrollTargetIntoView(el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    var vh = window.innerHeight || 800;
    var r = null;
    try { r = el.getBoundingClientRect(); } catch (e) { return; }
    if (r.top < 62 || r.bottom > vh - 84) {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e2) {
        try { el.scrollIntoView(); } catch (e3) {}
      }
      settle(1000);
    }
  }

  function centerCard(card, vw) {
    card.classList.add('centered', 'guide-centered');
    card.style.left = '';
    card.style.top = '';
    card.style.width = Math.min(vw - 32, 336) + 'px';
  }

  // Safe landing when the step target is gone (tab switched, list re-rendered,
  // selector unsupported). Hide the frame + click hole entirely so no empty
  // ring or ghost hit-area is left behind, then center the callout on screen.
  function showCenteredCard(card, dim, frame, hole, arrow, vw) {
    if (dim) dim.style.display = 'block';
    if (frame) frame.style.display = 'none';
    if (hole) hole.style.display = 'none';
    if (arrow) arrow.style.display = 'none';
    if (!card) return;
    card.classList.add('guide-fallback');
    centerCard(card, Math.max(240, vw || 360));
  }

  function reposition() {
    if (!activeGuide) return;
    var step = activeGuide.steps[activeStep];
    if (!step) return;
    var dim = document.getElementById('guide-dim');
    var frame = document.getElementById('spot-frame');
    var hole = document.getElementById('spot-hole');
    var card = document.getElementById('spot-card');
    var arrow = document.getElementById('spot-arrow');
    if (!frame || !hole || !card || !dim) return;

    var vw = document.documentElement.clientWidth || window.innerWidth || 412;
    var vh = window.innerHeight || document.documentElement.clientHeight || 800;
    if (global.visualViewport && global.visualViewport.height) {
      vh = Math.min(vh, Math.round(global.visualViewport.height));
    }
    var el = null;
    try { el = findTarget(step.target); } catch (eTarget) { el = null; }

    if (!el) {
      showCenteredCard(card, dim, frame, hole, arrow, vw);
      return;
    }

    try {
      var r = el.getBoundingClientRect();
      var pad = 6;
      var left = Math.max(6, r.left - pad);
      var right = Math.min(vw - 6, r.right + pad);
      var top = Math.max(6, r.top - pad);
      var bottom = Math.min(vh - 6, r.bottom + pad);
      var width = right - left;
      var height = bottom - top;

      // While a long smooth scroll is in flight the target can be fully
      // off-screen; show a clean dim + centred card until it arrives.
      if (width < 16 || height < 16) {
        showCenteredCard(card, dim, frame, hole, arrow, vw);
        return;
      }

      dim.style.display = 'none';
      frame.style.display = 'block';
      hole.style.display = 'block';
      frame.style.top = top + 'px';
      frame.style.left = left + 'px';
      frame.style.width = width + 'px';
      frame.style.height = height + 'px';
      hole.style.top = top + 'px';
      hole.style.left = left + 'px';
      hole.style.width = width + 'px';
      hole.style.height = height + 'px';

      card.classList.remove('centered', 'guide-centered', 'guide-fallback');
      var cardW = Math.min(vw - 32, 336);
      card.style.width = cardW + 'px';
      var targetCenterX = left + width / 2;
      // Keep 16px of breathing room on both sides so the callout never touches
      // the viewport edge (comfortable one-handed tapping).
      var cardLeft = Math.max(16, Math.min(vw - cardW - 16, targetCenterX - cardW / 2));
      card.style.left = cardLeft + 'px';

      // Hard viewport clamp: top stays inside [16, vh - cardHeight - 20] so
      // the 知道了 ✓ button can never clip below window.innerHeight - 20.
      var cardH = Math.min(card.offsetHeight || 150, Math.max(120, vh - 36));
      var spaceBelow = vh - bottom - 14;
      var spaceAbove = top - 14;
      var placeBelow = spaceBelow >= cardH + 8 || spaceBelow >= spaceAbove;
      var cardTop = placeBelow ? bottom + 10 : top - cardH - 10;
      var minTop = 16;
      var maxTop = Math.max(minTop, vh - cardH - 20);
      cardTop = Math.max(minTop, Math.min(maxTop, cardTop));
      card.style.top = cardTop + 'px';

      if (arrow) {
        var arrowX = Math.round(Math.max(16, Math.min(cardW - 16, targetCenterX - cardLeft)));
        arrow.style.display = 'block';
        arrow.style.left = (arrowX - 7) + 'px';
        arrow.className = 'guide-arrow ' + (placeBelow ? 'up' : 'down');
      }
    } catch (eLayout) {
      // Never leave a half-positioned frame behind.
      showCenteredCard(card, dim, frame, hole, arrow, vw);
    }
  }

  function renderStep() {
    if (!activeGuide) return;
    ensureStyles();
    var layer = ensureLayer();
    var card = document.getElementById('spot-card');
    if (!card) return;

    var steps = activeGuide.steps || [];
    if (!steps.length) { close(false); return; }
    var step = steps[activeStep] || steps[0];
    if (!step) { close(false); return; }
    var isFirst = activeStep === 0;
    var isLast = activeStep >= steps.length - 1;

    // Progress is shown twice on purpose: a slim bar for long tours and crisp
    // ● ○ ○ dots in the header for quick scanning on the 1–2 step micro-guides.
    var progress = '';
    var dots = '';
    for (var i = 0; i < steps.length; i++) {
      var cls = (i === activeStep) ? ' class="on"' : '';
      progress += '<i' + cls + '></i>';
      dots += '<i' + cls + '>' + (i === activeStep ? '●' : '○') + '</i>';
    }

    card.innerHTML =
      '<span id="spot-arrow" class="guide-arrow up" aria-hidden="true"></span>' +
      '<div class="guide-card-head">' +
        '<span class="guide-step-pill"><b>' + (activeStep + 1) + ' / ' + steps.length + '</b>' +
          '<em>STEP ' + pad2(activeStep + 1) + '</em></span>' +
        '<span class="guide-dots" aria-hidden="true">' + dots + '</span>' +
      '</div>' +
      '<div class="guide-progress" aria-hidden="true">' + progress + '</div>' +
      '<div class="spot-title guide-title">' + YQ.esc(step.title || '') + '</div>' +
      '<div class="spot-desc guide-desc">' + YQ.esc(step.body || '') + '</div>' +
      (step.link ? '<div class="guide-link-tag">⇄ ' + YQ.esc(step.link) + '</div>' : '') +
      '<div class="guide-card-foot">' +
        '<button type="button" class="guide-skip" data-act="guideSkip" aria-label="跳过引导">跳过</button>' +
        '<button type="button" class="btn ghost xs guide-prev" data-act="guidePrev"' + (isFirst ? ' disabled' : '') + '>上一步</button>' +
        '<button type="button" class="btn primary xs guide-next" data-act="' + (isLast ? 'guideDone' : 'guideNext') + '">' +
          (isLast ? '知道了' : '下一步') + ' <b aria-hidden="true">' + (isLast ? '✓' : '→') + '</b>' +
        '</button>' +
      '</div>';

    layer.classList.add('open');
    card.classList.remove('step-in');
    // Restart the brief fade for each step without moving the measured box.
    void card.offsetWidth;
    card.classList.add('step-in');

    var target = null;
    try { target = findTarget(step.target); } catch (eTarget) { target = null; }
    scrollTargetIntoView(target);
    reposition();
    raf(reposition);
    settle(target ? 1000 : 220);
  }

  function nextStep() {
    if (!activeGuide) return;
    if (activeStep < activeGuide.steps.length - 1) {
      activeStep++;
      YQ.haptic(8);
      renderStep();
    } else {
      close(true);
    }
  }

  function prevStep() {
    if (activeGuide && activeStep > 0) {
      activeStep--;
      YQ.haptic(6);
      renderStep();
    }
  }

  function open(id, force) {
    if (!id && force) {
      id = guideIdForRoute(YQ.current ? YQ.current().name : '/home');
    }
    var g = GUIDE_MAP[id];
    if (!g) { YQ.go('/guides'); return false; }
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    cancelReplay();
    activeGuide = g;
    activeStep = 0;
    renderStep();
    return true;
  }

  function close(markDone) {
    cancelReplay();
    var finished = activeGuide;
    activeGuide = null;
    settleToken++;
    if (posRaf) {
      caf(posRaf);
      posRaf = 0;
    }
    var layer = document.getElementById('spot-layer');
    if (layer) layer.classList.remove('open');
    var card = document.getElementById('spot-card');
    if (card) card.textContent = '';
    if (markDone && finished) {
      markGuideDone(finished.id);
      // The tour is already closed. A badge refresh can wait for the next render.
      try { if (YQ.updateChrome) YQ.updateChrome(); } catch (e) {}
    }
  }

  function maybeAutoShow(routeName) {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    var id = guideIdForRoute(routeName);
    if (replayTimer !== null || activeGuide || !id || !AUTO_HUB[id] || isGuideDone(id)) return;
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (activeGuide) return;
      if (YQ.isSheetOpen && YQ.isSheetOpen()) return;
      if (YQ.isDrawerOpen && YQ.isDrawerOpen()) return;
      var cur = YQ.current ? YQ.current().name : '';
      if (guideIdForRoute(cur) !== id) return;
      open(id);
    }, 320);
  }

  // Only short hub hints may appear without a tap. Active exercises and
  // the remaining tours stay available through manual help and replay.
  // One-shot contract: yq_guide_done_<id> is written the moment the auto-guide
  // opens, so repeated drill mounts / re-renders are idempotent. Manual launches
  // (top-bar 引导, /guides replay) call open() directly and still work forever.
  function maybeAutoShowDrill(guideId) {
    if (guideId !== 'words-first' && guideId !== 'review-batch' && guideId !== 'kanji-first') return false;
    if (!YQ.current || guideIdForRoute(YQ.current().name) !== guideIdForRoute(GUIDE_ROUTES[guideId])) return false;
    if (isGuideDone(guideId)) return false;
    if (replayTimer !== null || activeGuide || isOpen()) return false;
    // Never fire underneath a sheet / drawer: the guide would be invisible
    // yet still consume its one-shot flag.
    if (YQ.isSheetOpen && YQ.isSheetOpen()) return false;
    if (YQ.isDrawerOpen && YQ.isDrawerOpen()) return false;
    var shown = open(guideId, false);
    if (shown) markGuideDone(guideId);
    return shown;
  }

  function isOpen() {
    var layer = document.getElementById('spot-layer');
    return !!(layer && layer.classList.contains('open'));
  }

  function hasUnseen(routeName) {
    var id = guideIdForRoute(routeName);
    return !!(id && !isGuideDone(id));
  }

  function resetAll() {
    seen = {};
    saveSeen();
    clearDoneFlags();
    if (YQ.updateChrome) YQ.updateChrome();
  }

  function guideRoute(id) {
    if (id === 'lesson-detail') {
      var lessons = global.YQ_LESSONS;
      if (lessons && lessons.length && lessons[0] && lessons[0].i != null) {
        return '/lesson/' + encodeURIComponent(String(lessons[0].i));
      }
      return '/learn/lessons';
    }
    return GUIDE_ROUTES[id] || '/guides';
  }

  function mapNode(title, sub, to) {
    return '<button type="button" class="guide-map-node" data-act="guideMapJump" data-to="' + to + '">' +
      '<b>' + title + '</b><em>' + sub + '</em>' +
    '</button>';
  }

  function guideMapHtml() {
    var groups = [
      { code: '01', nodes: [mapNode('五十音', '(平片同步)', '/learn')] },
      { code: '02', nodes: [mapNode('单词', '(默写/辨义)', '/learn/words')] },
      {
        code: '03',
        nodes: [
          mapNode('汉字', '(出自已学词)', '/kanji'),
          mapNode('系统课', '(30课)', '/learn/lessons')
        ]
      },
      {
        code: '04',
        nodes: [
          mapNode('语法刷题', '(指定/随机)', '/practice'),
          mapNode('错题本', '(回看与重练)', '/me/wrong')
        ]
      },
      {
        code: '05',
        nodes: [
          mapNode('复习', '(到期内容)', '/review'),
          mapNode('积累总账本', '(五维总账)', '/me')
        ]
      }
    ];

    var flow = groups.map(function (grp) {
      var nodes = grp.nodes.map(function (node, index) {
        return (index ? '<span class="guide-map-amp" aria-hidden="true">&amp;</span>' : '') + node;
      }).join('');
      return '<div class="guide-map-stage">' +
        '<span class="guide-map-code">' + grp.code + '</span>' + nodes +
      '</div>';
    }).join('<span class="guide-map-arrow" aria-hidden="true">➔</span>');

    return '<section class="guide-map" aria-label="全站积累与联动地图">' +
      '<div class="guide-map-head"><b>全站积累与联动地图</b><span>点击节点直达</span></div>' +
      '<div class="guide-map-flow">' + flow + '</div>' +
      '<button type="button" class="guide-map-node guide-map-side" data-act="guideMapJump" data-to="/lab">' +
        '<b>+ 自写朗读</b><em>随时查词补录</em>' +
      '</button>' +
    '</section>';
  }

  function guidesScreen() {
    ensureStyles();
    var rows = GUIDES.map(function (g) {
      var done = isGuideDone(g.id);
      var firstTitle = g.steps[0] ? g.steps[0].title : '';
      return '<div class="guide-row" data-guide-id="' + YQ.esc(g.id) + '">' +
        '<div class="gr-code">' + YQ.esc(g.code) + '</div>' +
        '<div class="gr-main">' +
          '<div class="gr-top"><b>' + YQ.esc(g.name) + '</b>' +
            '<span class="badge' + (done ? ' src-jlpt' : '') + '">' + (done ? '已读' : '未读') + '</span></div>' +
          '<div class="gr-desc">' + g.steps.length + ' 步 · ' + YQ.esc(firstTitle) +
            (g.micro ? ' · 动作型微引导' : '') + '</div>' +
        '</div>' +
        '<button type="button" class="btn ghost xs guide-open-btn" data-act="replayGuide" data-id="' +
          YQ.esc(g.id) + '" data-to="' + YQ.esc(guideRoute(g.id)) + '">查看引导</button>' +
      '</div>';
    }).join('');

    return '<div class="pad guides-screen">' +
      '<header class="page-head">' +
        '<div><h1>功能引导</h1><p>' + GUIDES.length + ' 个功能 · 逐站点亮你的学习地图</p></div>' +
        '<button type="button" class="btn ghost xs" data-act="resetGuides">重置全部引导</button>' +
      '</header>' +
      guideMapHtml() +
      '<div class="guide-list">' + rows + '</div>' +
    '</div>';
  }

  YQ.route('/guides', guidesScreen);
  YQ.action('openPageGuide', function () {
    var cur = YQ.current ? YQ.current().name : '/home';
    var id = guideIdForRoute(cur);
    if (id) open(id, true); else YQ.go('/guides');
  });
  YQ.action('guideMapJump', function (el) {
    var to = el.getAttribute('data-to');
    if (!to) return;
    close(false);
    YQ.haptic(6);
    YQ.go(to);
  });
  YQ.action('replayGuide', function (el) {
    var id = el.getAttribute('data-id');
    var to = el.getAttribute('data-to');
    if (!id) return;
    var curId = YQ.current ? guideIdForRoute(YQ.current().name) : null;
    if (to && curId !== id) {
      close(false);
      // Give a requested tour priority over a hub's first-visit hint, but
      // never reopen a dismissed tour or follow the learner onto another page.
      replayTimer = setTimeout(function () {
        replayTimer = null;
        if (!activeGuide && YQ.current && guideIdForRoute(YQ.current().name) === guideIdForRoute(to)) open(id, true);
      }, 360);
      YQ.go(to);
    } else {
      open(id, true);
    }
  });
  YQ.action('guideNext', nextStep);
  YQ.action('guidePrev', prevStep);
  function dismissGuide() { close(true); }
  YQ.action('guideSkip', dismissGuide);
  YQ.action('guideDone', dismissGuide);
  YQ.action('resetGuides', function () {
    close(false);
    resetAll();
    YQ.toast('已重置全部引导');
    YQ.render();
  });

  document.addEventListener('keydown', function (event) {
    if (!activeGuide) return;
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); nextStep(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); prevStep(); }
  });

  if (typeof YQ.reset === 'function') {
    var origReset = YQ.reset;
    YQ.reset = function () {
      if (!global.YQ_MIGRATION) resetAll();
      return origReset.apply(this, arguments);
    };
  }

  global.YQ_GUIDE = {
    GUIDES: GUIDES,
    MICRO_GUIDES: MICRO_GUIDES,
    open: open,
    start: open,
    close: close,
    isOpen: isOpen,
    maybeAutoShow: maybeAutoShow,
    maybeAutoShowDrill: maybeAutoShowDrill,
    hasUnseen: hasUnseen,
    isGuideDone: isGuideDone,
    markGuideDone: markGuideDone,
    guideIdForRoute: guideIdForRoute,
    resetAll: resetAll
  };
})(window);