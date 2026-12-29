const f = require('./learning-fixture.cjs');
const { assert } = f;
const STATE_KEY = 'yakiquiz.state.v1';
const KEEP_KEY = 'local-only-keep';
const KEEP_VALUE = 'keep-me';
const clone = x => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

(async () => {
  const ls = f.ctx.localStorage;
  const realFlush = f.S.flush;

  f.state.lessons.oldLesson = { done: 1 };
  const oldLessons = clone(f.state.lessons);

  // flush 失败时不得导出
  f.S.flush = () => false;
  const noFile = f.file;
  await f.actions.backupSave();
  assert.equal(f.file, noFile, 'flush 失败时不得导出');

  // A previously failed course flag must not be omitted from an apparently
  // successful file. Exercise the actual home → starter → kana handoff.
  f.S.flush = realFlush;
  const flag='yq_unit_kana_s0-01', initialWrite=ls.setItem;
  f.YQ.go=f.navigate;f.home();f.enterCourse();
  assert(f.YQ.dailyCampaign('kana'));
  ls.setItem=function(key,value){
    if(key===flag)throw new Error('quota on grade');
    return initialWrite.call(this,key,value);
  };
  assert.equal(f.YQ.completeCampaignNode(flag),false);assert.equal(ls.getItem(flag),null);
  await f.actions.backupSave();assert.equal(f.file,noFile,'待写入的关卡失败时不得导出');
  ls.setItem=initialWrite;

  // 还原 flush 后导出合法旧档
  await f.actions.backupSave();
  assert.equal(typeof f.file, 'string', 'flush 恢复后应导出旧档');
  const oldFile = f.file;
  const oldDoc = JSON.parse(oldFile);
  assert.equal(oldDoc.app, 'YakiQuiz');
  assert.equal(oldDoc.version, 1);
  assert.equal(typeof oldDoc.data, 'object');
  assert.equal(oldDoc.data[flag],'1','重新导出应先补存上次已完成的关卡');
  const oldStateText = oldDoc.data[STATE_KEY];
  assert.equal(typeof oldStateText, 'string');
  assert.deepEqual(JSON.parse(oldStateText).lessons, oldLessons);

  // 修改课程记录并保留一个非白名单本机值
  f.state.lessons.oldLesson = { done: 2 };
  f.state.lessons.newLesson = { done: 3 };
  ls.setItem(KEEP_KEY, KEEP_VALUE);
  f.YQ.save(true);
  const updatedStateText = ls.getItem(STATE_KEY);
  const updatedState = JSON.parse(updatedStateText);
  assert.deepEqual(updatedState.lessons, f.state.lessons);
  assert.notStrictEqual(oldStateText, updatedStateText);

  // 仅写入导出的旧 state 时抛一次异常
  const realSetItem = ls.setItem;
  let injected = 0;
  ls.setItem = function (key, value) {
    if (injected === 0 && key === STATE_KEY && value === oldStateText) {
      injected++;
      throw new Error('injected restore write failure');
    }
    return realSetItem.call(this, key, value);
  };

  const reloadBefore = f.reload;
  f.YQ.Backup.receive('loaded', f.file);
  await settle();

  assert.equal(injected, 1, '应注入一次旧 state key 写入异常');
  assert.equal(f.reload, reloadBefore, '恢复失败不得 reload');
  assert.deepEqual(JSON.parse(ls.getItem(STATE_KEY)), updatedState, '恢复失败应保留更新档');
  assert.equal(ls.getItem(KEEP_KEY), KEEP_VALUE, '恢复失败后非白名单值应保留');

  // 移除异常后可再次恢复
  ls.setItem = realSetItem;
  f.YQ.Backup.receive('loaded', f.file);
  await settle();

  assert.equal(f.reload, reloadBefore + 1, '移除异常后应成功 reload 一次');
  const restoredState = JSON.parse(ls.getItem(STATE_KEY));
  assert.deepEqual(restoredState.lessons, oldLessons, '应恢复旧课记录并移除新课记录');
  assert.equal(restoredState.lessons.oldLesson.done, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(restoredState.lessons, 'newLesson'), false);
  assert.equal(ls.getItem(KEEP_KEY), KEEP_VALUE, '恢复后非白名单值应保留');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
