import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/engine/runner.js';
import { createMemoryStorage, decodeProgressCode } from '../src/engine/save.js';
import { CHARACTERS, ADDRESS_STAGES } from '../src/story/characters.js';

test('角色數量為 7 位，沈宸夏初始好感 5、理解 0、稱呼「學長」', () => {
  assert.equal(CHARACTERS.length, 7);
  const engine = new GameEngine({ storage: createMemoryStorage() });
  const shen = engine.state.characters.shen_chenxia;
  assert.equal(shen.affection, 5);
  assert.equal(shen.understanding, 0);
  assert.equal(shen.address, 'senior');
  assert.equal(ADDRESS_STAGES.full.color, '#5B7A99');
  assert.equal(ADDRESS_STAGES.first.color, '#D97736');
  assert.equal(ADDRESS_STAGES.nickname.color, '#D96B8A');
});

test('未讀快轉跳過會停在命名、選擇、自由排序、L1改寫與章節結尾', () => {
  const engine = new GameEngine({ storage: createMemoryStorage() });

  // 1. 停在序章 0-1 主管叫人命名
  let skipRes = engine.skipUntilStop();
  assert.equal(skipRes.stopReason, 'input_name');
  assert.equal(engine.getCurrentNode().id, 'p_0_1_07');

  engine.submitProtagonistName('林大明', '大明');
  assert.equal(engine.state.protagonist.fullName, '林大明');
  assert.equal(engine.state.protagonist.nickname, '大明');

  // 2. 停在買飲料選擇（第一輪不預覽）
  skipRes = engine.skipUntilStop();
  assert.equal(skipRes.stopReason, 'choices');
  const firstChoices = engine.getChoicesForCurrentNode();
  assert.equal(firstChoices.length, 3);
  assert.deepEqual(firstChoices[0].previewTags, []);

  engine.selectChoice('c_p_0_1_b');
  assert.ok(engine.lastFeedback.some((f) => f.label.includes('理解 +1')));

  // 3. 停在社團博覽會自由參觀樞紐
  skipRes = engine.skipUntilStop();
  assert.equal(skipRes.stopReason, 'hub');
  assert.equal(engine.getCurrentNode().id, 'p_0_3_hub');

  // 自訂參觀順序：康輔 → 手語 → 文藝 → 輕音 → 熱舞
  const visitPlan = ['kangfu', 'sign', 'literature', 'light_music', 'dance'];
  for (let i = 0; i < visitPlan.length; i++) {
    const key = visitPlan[i];
    engine.selectHubOption(key);
    const r = engine.skipUntilStop();
    assert.equal(r.stopReason, 'choices');
    const ch = engine.getChoicesForCurrentNode()[0];
    engine.selectChoice(ch.id);
    const back = engine.skipUntilStop();
    if (i < visitPlan.length - 1) {
      assert.equal(back.stopReason, 'hub');
    } else {
      // 第五攤完成後，自動通過 hub 並停在 L1 改寫提示
      assert.equal(back.stopReason, 'rewrite');
    }
  }
  assert.deepEqual(engine.state.visitOrder, visitPlan);
  assert.equal(engine.getCurrentNode().rewrite.level, 'L1');

  // 再推進應停在序章結尾
  skipRes = engine.skipUntilStop();
  assert.equal(skipRes.stopReason, 'chapter_end');
  assert.equal(engine.getCurrentNode().chapterEnd.chapter, 'prologue');
});

test('第一章全流程、稱呼退回提示與第二輪全選項預覽解鎖', () => {
  const storage = createMemoryStorage();
  const engine = new GameEngine({ storage });
  engine.goToNode('c1_0_01');

  // 快轉到五社團體驗樞紐
  let res = engine.skipUntilStop();
  assert.equal(res.stopReason, 'hub');

  // 體驗順序：手語(讓劉以安稱呼進階到名字) → 康輔(幫沈宸夏整理名牌理解+1) → 文藝 → 輕音 → 熱舞
  const expPlan = ['sign', 'kangfu', 'literature', 'light_music', 'dance'];
  for (let i = 0; i < expPlan.length; i++) {
    const key = expPlan[i];
    engine.selectHubOption(key);
    let r = engine.skipUntilStop();
    assert.equal(r.stopReason, 'choices');
    if (key === 'sign') {
      // 選「站在她旁邊，等她自己說」讓劉以安稱呼進階為 first
      engine.selectChoice('c_c1_a_2');
      assert.equal(engine.state.characters.liu_yian.address, 'first');
    } else if (key === 'kangfu') {
      // 康輔有沈宸夏整理名牌選擇 + 郭若晴雨傘選擇
      engine.selectChoice('c_c1_e_shen_1');
      assert.equal(engine.state.characters.shen_chenxia.understanding, 1);
      r = engine.skipUntilStop();
      assert.equal(r.stopReason, 'choices');
      engine.selectChoice('c_c1_e_1');
      assert.equal(engine.state.characters.guo_ruoqing.address, 'first');
    } else {
      engine.selectChoice(engine.getChoicesForCurrentNode()[0].id);
    }
    const back = engine.skipUntilStop();
    if (i < expPlan.length - 1) {
      assert.equal(back.stopReason, 'hub');
    } else {
      // 五社團體驗完成 → 自動通過 hub 停在地理課不下課選擇
      assert.equal(back.stopReason, 'choices');
    }
  }

  assert.equal(engine.getCurrentNode().id, 'c1_daily_05');
  engine.selectChoice('c_c1_daily_a');

  // 週六誤會：選擇向郭若晴解釋，劉以安（已進階至名字）應觸發稱呼退回全名提示
  res = engine.skipUntilStop();
  assert.equal(res.stopReason, 'choices');
  assert.equal(engine.getCurrentNode().id, 'c1_2_04');
  engine.selectChoice('c_c1_2_guo');
  assert.equal(engine.state.characters.liu_yian.address, 'full');
  assert.ok(engine.lastFeedback.some((f) => f.kind === 'address_down' && f.label.includes('劉以安的稱呼退回全名')));

  // 週日選社：選熱舞社，韓子曜第一次用暱稱
  res = engine.skipUntilStop();
  assert.equal(res.stopReason, 'choices');
  engine.selectChoice('c_c1_3_dance');
  assert.equal(engine.state.selectedClub, '熱舞社');
  assert.equal(engine.state.characters.han_ziyao.address, 'nickname');

  // 停在 L2 改寫與第一章結尾
  res = engine.skipUntilStop();
  assert.equal(res.stopReason, 'rewrite');
  assert.equal(engine.getCurrentNode().rewrite.level, 'L2');

  res = engine.skipUntilStop();
  assert.equal(res.stopReason, 'chapter_end');
  assert.equal(engine.meta.maxPlaythrough, 2);

  // 開啟第二輪，所有選項皆可預覽
  engine.startNewPlaythrough();
  engine.goToNode('p_0_1_16');
  const secondRoundChoices = engine.getChoicesForCurrentNode();
  assert.ok(secondRoundChoices.every((c) => c.previewTags.length > 0));
});

test('3 手動存檔＋自動存檔＋進度編碼匯出匯入，錯誤編碼不覆蓋現有狀態', () => {
  const storage = createMemoryStorage();
  const engine = new GameEngine({ storage });
  engine.submitProtagonistName('陳測試', '阿測');
  engine.goToNode('p_0_1_16');
  engine.selectChoice('c_p_0_1_b');

  // 3 手動存檔
  engine.saveManual('slot1');
  engine.saveManual('slot2');
  engine.saveManual('slot3');
  const slots = engine.saveManager.listSlots();
  assert.equal(slots.length, 4); // auto + 3 manual
  assert.ok(slots.every((s) => s.record !== null));

  const code = engine.exportCode();
  assert.ok(code.startsWith('AGN41.2.'));
  assert.ok(!code.includes('\n'));
  assert.ok(code.length < 300);

  // 錯誤編碼測試：檢查碼竄改，不應覆蓋現有狀態
  const corrupted = code.slice(0, -3) + 'xxx';
  const badRes = engine.importCode(corrupted);
  assert.equal(badRes.ok, false);
  assert.equal(engine.state.protagonist.fullName, '陳測試');

  // 另一台引擎匯入正確編碼
  const engine2 = new GameEngine({ storage: createMemoryStorage() });
  const okRes = engine2.importCode(code);
  assert.equal(okRes.ok, true);
  assert.equal(engine2.state.protagonist.fullName, '陳測試');
  assert.equal(engine2.state.characters.zhuang_yongzhe.understanding, 1);

  // 直接測 decodeProgressCode 錯誤訊息
  assert.equal(decodeProgressCode('INVALID').ok, false);
});
