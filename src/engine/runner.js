import { NODE_MAP } from '../story/index.js';
import { CHARACTER_MAP, ADDRESS_STAGES, CLUB_LIST } from '../story/characters.js';
import {
  createInitialState,
  interpolateText,
  getChoicePreviewTags,
  applyStatDelta,
  applyAddressChange,
} from './state.js';
import { SaveManager, encodeProgressCode, decodeProgressCode } from './save.js';

const EXPLAIN_CANDIDATES = ['guo_ruoqing', 'liu_yian', 'li_kexin', 'gu_qingyi', 'han_ziyao'];

export class GameEngine {
  constructor({ storage, audio } = {}) {
    this.saveManager = new SaveManager(storage);
    this.audio = audio || null;
    this.meta = this.saveManager.loadMeta();
    this.state = createInitialState({
      playthrough: this.meta.maxPlaythrough || 1,
      readNodes: this.meta.readNodes,
    });
    this.lastFeedback = [];
    this.listeners = new Set();
    this.recordNodeEntry(this.getCurrentNode());
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  getCurrentNode() {
    return NODE_MAP[this.state.currentNodeId];
  }

  getFormattedText(raw) {
    return interpolateText(raw, this.state.protagonist);
  }

  /**
   * 取得當前節點可用選項（含第二輪起的預覽標籤）
   */
  getChoicesForCurrentNode() {
    const node = this.getCurrentNode();
    if (!node?.choices) return [];
    const effectivePlaythrough = Math.max(this.state.playthrough, this.meta.maxPlaythrough || 1);
    return node.choices.map((ch) => ({
      ...ch,
      displayText: this.getFormattedText(ch.text),
      previewTags: getChoicePreviewTags(ch, effectivePlaythrough),
    }));
  }

  /**
   * 取得自由排序 Hub 可選項目（過濾已完成的）
   */
  getHubOptionsForCurrentNode() {
    const node = this.getCurrentNode();
    if (!node?.hub) return [];
    const completed = this.state[node.hub.recordKey] || [];
    return node.hub.options.map((opt) => ({
      ...opt,
      completed: completed.includes(opt.key),
    }));
  }

  /**
   * 取得對話框常駐數值欄資訊
   */
  getDialogBarStatus() {
    const node = this.getCurrentNode();
    const charId = node?.focusChar || null;
    const charMeta = charId ? CHARACTER_MAP[charId] : null;
    const charState = charId ? this.state.characters[charId] : null;
    const addr = charState ? ADDRESS_STAGES[charState.address] : null;

    return {
      courage: this.state.courage,
      playthrough: Math.max(this.state.playthrough, this.meta.maxPlaythrough || 1),
      character: charMeta && charState
        ? {
            id: charId,
            name: charMeta.name,
            affection: charState.affection,
            understanding: charState.understanding,
            address: addr,
          }
        : null,
    };
  }

  recordNodeEntry(node, { silent = false } = {}) {
    if (!node) return;

    if (!this.state.readNodes.includes(node.id)) {
      this.state.readNodes.push(node.id);
    }
    if (!this.meta.readNodes.includes(node.id)) {
      this.meta.readNodes.push(node.id);
      this.saveManager.saveMeta(this.meta);
    }

    const speaker = this.getFormattedText(node.speaker || '');
    const text = this.getFormattedText(node.text || '');

    // 避免連續重複寫入同一節點回顧
    const lastLog = this.state.logs[this.state.logs.length - 1];
    if (!lastLog || lastLog.nodeId !== node.id || lastLog.type !== 'line') {
      this.state.logs.push({
        type: 'line',
        nodeId: node.id,
        scene: node.scene,
        speaker,
        text,
      });
    }

    if (node.rewrite) {
      const exists = this.state.rewrites.some(
        (r) => r.level === node.rewrite.level && r.title === node.rewrite.title
      );
      if (!exists) {
        this.state.rewrites.push({ ...node.rewrite, atNode: node.id });
        this.state.logs.push({
          type: 'rewrite',
          nodeId: node.id,
          level: node.rewrite.level,
          title: node.rewrite.title,
          detail: node.rewrite.detail,
        });
      }
      this.lastFeedback.push({
        kind: 'rewrite',
        label: `${node.rewrite.title}：${node.rewrite.detail}`,
      });
    }

    if (node.chapterEnd) {
      if (!this.meta.completedChapters.includes(node.chapterEnd.chapter)) {
        this.meta.completedChapters.push(node.chapterEnd.chapter);
      }
      if (node.chapterEnd.chapter === 'chapter1' && this.meta.maxPlaythrough < 2) {
        this.meta.maxPlaythrough = 2;
      }
      this.saveManager.saveMeta(this.meta);
    }

    if (this.audio) {
      if (node.bgm) this.audio.playBgm(node.bgm);
      if (node.sfx && !silent) this.audio.playSfx(node.sfx);
    }
  }

  /**
   * 推進至下一節點（若當前需要選擇、Hub、命名輸入或已達章節結尾則不自動推進）
   */
  advance({ silent = false } = {}) {
    const node = this.getCurrentNode();
    if (!node) return { moved: false, reason: 'missing_node' };
    if (node.inputName && !this.state.flags[`named_${node.id}`]) {
      return { moved: false, reason: 'input_name' };
    }
    if (node.hub) {
      const completed = this.state[node.hub.recordKey] || [];
      if (completed.length >= node.hub.options.length) {
        return this.goToNode(node.hub.doneNext, { silent });
      }
      return { moved: false, reason: 'hub' };
    }
    if (node.choices?.length) {
      return { moved: false, reason: 'choices' };
    }
    if (node.chapterEnd) {
      return { moved: false, reason: 'chapter_end' };
    }
    if (!node.next) {
      return { moved: false, reason: 'end' };
    }
    return this.goToNode(node.next, { silent });
  }

  goToNode(nextId, { silent = false, clearFeedback = true } = {}) {
    const nextNode = NODE_MAP[nextId];
    if (!nextNode) throw new Error(`目標節點不存在: ${nextId}`);
    if (clearFeedback) this.lastFeedback = [];
    this.state.currentNodeId = nextId;
    this.recordNodeEntry(nextNode, { silent });
    this.emit();
    return { moved: true, node: nextNode };
  }

  /**
   * 序章主管叫人時設定姓名與暱稱
   */
  submitProtagonistName(fullName, nickname) {
    const cleanFull = (fullName || '').trim() || '周子恆';
    const cleanNick = (nickname || '').trim() || cleanFull.slice(-2) || '子恆';
    const node = this.getCurrentNode();
    this.state.protagonist.fullName = cleanFull;
    this.state.protagonist.nickname = cleanNick;
    if (node) {
      this.state.flags[`named_${node.id}`] = true;
    }
    this.state.logs.push({
      type: 'system',
      text: `已設定姓名「${cleanFull}」、暱稱「${cleanNick}」`,
    });
    this.saveAuto();
    return this.advance();
  }

  /**
   * 自由排序 Hub 選擇一個分支
   */
  selectHubOption(optionKey) {
    const node = this.getCurrentNode();
    if (!node?.hub) throw new Error('當前節點並非自由排序樞紐');
    const opt = node.hub.options.find((o) => o.key === optionKey);
    if (!opt) throw new Error(`無效的樞紐選項: ${optionKey}`);

    const arr = this.state[node.hub.recordKey];
    if (!arr.includes(optionKey)) {
      arr.push(optionKey);
    }
    this.state.logs.push({
      type: 'choice',
      nodeId: node.id,
      text: `安排順序：${opt.label}`,
      changes: [],
    });
    this.saveAuto();
    if (this.audio) this.audio.playSfx('choice_confirm');
    return this.goToNode(opt.next);
  }

  /**
   * 執行一般劇情選項
   */
  selectChoice(choiceId) {
    const node = this.getCurrentNode();
    const choice = node?.choices?.find((c) => c.id === choiceId);
    if (!choice) throw new Error(`無效的選項: ${choiceId}`);

    this.lastFeedback = [];
    const changes = choice.effects ? applyStatDelta(this.state, choice.effects) : [];

    for (const ch of changes) {
      this.lastFeedback.push({ kind: 'stat', label: ch.label, delta: ch.delta });
      if (this.audio && ch.delta !== 0) {
        if (ch.type === 'affection') this.audio.playSfx(ch.delta > 0 ? 'affection_up' : 'affection_down');
        if (ch.type === 'understanding') this.audio.playSfx('understanding_up');
        if (ch.type === 'courage') this.audio.playSfx('courage_up');
      }
    }

    if (changes.length === 0 && (choice.noChange || choice.noChangeLabel)) {
      this.lastFeedback.push({
        kind: 'stat',
        label: choice.noChangeLabel || '數值不變',
        delta: 0,
      });
    }

    // 稱呼進階 / 變化
    if (choice.addressChange) {
      const addrResult = applyAddressChange(
        this.state,
        choice.addressChange.char,
        choice.addressChange.to,
        choice.addressChange.reason
      );
      if (addrResult) {
        this.lastFeedback.push({
          kind: addrResult.isRegression ? 'address_down' : 'address_up',
          label: addrResult.message,
          stage: addrResult.to,
        });
        this.state.logs.push({
          type: 'address',
          ...addrResult,
        });
        if (this.audio) {
          this.audio.playSfx(addrResult.isRegression ? 'address_down' : 'address_up');
        }
      }
    }

    // 週六誤會：未優先解釋且已進階稱呼之角色，稱呼退回全名並明確提示
    if (choice.regressOthersExcept) {
      for (const cid of EXPLAIN_CANDIDATES) {
        if (cid === choice.regressOthersExcept) continue;
        const currAddr = this.state.characters[cid]?.address;
        if (currAddr && ADDRESS_STAGES[currAddr].order > ADDRESS_STAGES.full.order) {
          const reg = applyAddressChange(this.state, cid, 'full', '週六誤會尚未優先解釋，關係暫時退回');
          if (reg) {
            this.lastFeedback.push({
              kind: 'address_down',
              label: reg.message,
              stage: reg.to,
            });
            this.state.logs.push({
              type: 'address',
              ...reg,
            });
            if (this.audio) this.audio.playSfx('address_down');
          }
        }
      }
    }

    // 特殊旗標：選社與週六解釋對象
    if (choice.flag) {
      this.state.flags[choice.flag] = true;
      if (choice.flag.startsWith('club:')) {
        const clubId = choice.flag.split(':')[1];
        const clubMeta = CLUB_LIST.find((c) => c.id === clubId);
        this.state.selectedClub = clubMeta?.name || clubId;
      }
      if (choice.flag.startsWith('saturday_explain:')) {
        const target = choice.flag.split(':')[1];
        this.state.saturdayExplainedTo = CHARACTER_MAP[target]?.name || target;
      }
    }

    // 現實種子
    if (choice.realitySeed) {
      const exists = this.state.realitySeeds.some((s) => s.id === choice.realitySeed.id);
      if (!exists) {
        this.state.realitySeeds.push({ ...choice.realitySeed, atNode: node.id });
      }
    }

    const choiceRecord = {
      chapter: node.chapter,
      scene: node.scene,
      nodeId: node.id,
      choiceText: this.getFormattedText(choice.text),
      changes: changes.map((c) => c.label),
      seed: choice.realitySeed?.label || null,
    };
    this.state.choiceHistory.push(choiceRecord);
    this.meta.globalChoices.push(choiceRecord);
    this.saveManager.saveMeta(this.meta);

    this.state.logs.push({
      type: 'choice',
      nodeId: node.id,
      text: choiceRecord.choiceText,
      changes: choiceRecord.changes,
    });

    if (this.audio) this.audio.playSfx('choice_confirm');

    // 跳轉但不清空剛產生的 feedback，讓下一個節點對話框看得到選後變化
    this.goToNode(choice.next, { clearFeedback: false });
    this.saveAuto();
    return { moved: true, feedback: [...this.lastFeedback] };
  }

  /**
   * 快轉／跳過（支援未讀與已讀）：
   * 停在下一個：選擇、自由排序樞紐、命名輸入、現實改寫提示（L1/L2）或章節結尾。
   */
  skipUntilStop(maxSteps = 200) {
    let steps = 0;
    let stopReason = 'max_steps';

    while (steps < maxSteps) {
      const node = this.getCurrentNode();
      if (!node) {
        stopReason = 'missing_node';
        break;
      }
      if (steps > 0 && node.rewrite) {
        stopReason = 'rewrite';
        break;
      }
      if (node.inputName && !this.state.flags[`named_${node.id}`]) {
        stopReason = 'input_name';
        break;
      }
      if (node.hub) {
        const completed = this.state[node.hub.recordKey] || [];
        if (completed.length < node.hub.options.length) {
          stopReason = 'hub';
          break;
        }
      }
      if (node.choices?.length) {
        stopReason = 'choices';
        break;
      }
      if (node.chapterEnd) {
        stopReason = 'chapter_end';
        break;
      }
      const res = this.advance({ silent: true });
      if (!res.moved) {
        stopReason = res.reason;
        break;
      }
      steps++;
    }

    this.emit();
    return { steps, stopReason, nodeId: this.state.currentNodeId };
  }

  enterNextChapter() {
    const node = this.getCurrentNode();
    if (node?.chapterEnd?.nextChapterStart) {
      this.goToNode(node.chapterEnd.nextChapterStart);
      this.saveAuto();
      return true;
    }
    return false;
  }

  startNewPlaythrough({ playthrough } = {}) {
    const nextPt = playthrough || Math.max(2, (this.meta.maxPlaythrough || 1) + 1);
    if (nextPt > this.meta.maxPlaythrough) {
      this.meta.maxPlaythrough = nextPt;
      this.saveManager.saveMeta(this.meta);
    }
    this.state = createInitialState({
      fullName: this.state.protagonist.fullName,
      nickname: this.state.protagonist.nickname,
      playthrough: nextPt,
      readNodes: this.meta.readNodes,
      settings: this.state.settings,
    });
    this.lastFeedback = [];
    this.recordNodeEntry(this.getCurrentNode());
    this.emit();
  }

  saveAuto() {
    return this.saveManager.saveSlot('auto', this.state);
  }

  saveManual(slotId) {
    if (this.audio) this.audio.playSfx('save_done');
    return this.saveManager.saveSlot(slotId, this.state);
  }

  loadFromSlot(slotId) {
    const record = this.saveManager.loadSlot(slotId);
    if (!record) return { ok: false, error: '該存檔欄位為空。' };
    this.state = structuredClone(record.state);
    this.lastFeedback = [];
    if (this.audio) this.audio.playSfx('load_done');
    this.emit();
    return { ok: true, record };
  }

  exportCode() {
    return encodeProgressCode(this.state);
  }

  importCode(code) {
    const res = decodeProgressCode(code);
    if (!res.ok) {
      if (this.audio) this.audio.playSfx('error_beep');
      return res;
    }
    // 保留目前的設定與已讀節點
    res.state.settings = { ...this.state.settings };
    res.state.readNodes = [...new Set([...this.meta.readNodes, ...res.state.readNodes])];
    this.state = res.state;
    this.lastFeedback = [];
    this.recordNodeEntry(this.getCurrentNode(), { silent: true });
    if (this.audio) this.audio.playSfx('load_done');
    this.emit();
    return { ok: true, state: this.state };
  }

  updateSettings(partial) {
    this.state.settings = { ...this.state.settings, ...partial };
    if (this.audio) {
      this.audio.applySettings(this.state.settings);
    }
    this.emit();
  }
}
