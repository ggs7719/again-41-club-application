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
const WEEKDAYS = ['週一', '週二', '週三', '週四', '週五'];

export class GameEngine {
  constructor({ storage, audio } = {}) {
    this.saveManager = new SaveManager(storage);
    this.audio = audio || null;
    this.meta = this.saveManager.loadMeta();
    this.state = createInitialState({
      fullName: this.meta.lastProtagonist?.fullName,
      nickname: this.meta.lastProtagonist?.nickname,
      playthrough: 1,
      readNodes: this.meta.readNodes,
    });
    this.lastFeedback = [];
    this.lineIndex = 0;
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
   * 將當前節點對話依換行分段，一次僅顯示一行
   */
  getCurrentLines() {
    const node = this.getCurrentNode();
    if (!node) return [''];
    const formatted = this.getFormattedText(node.text || '');
    const lines = formatted
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return lines.length ? lines : [''];
  }

  getCurrentLineInfo() {
    const lines = this.getCurrentLines();
    const index = Math.max(0, Math.min(this.lineIndex || 0, lines.length - 1));
    return {
      text: lines[index] ?? '',
      index,
      total: lines.length,
      isLastLine: index >= lines.length - 1,
    };
  }

  /**
   * 取得第一章週一至週五／週六／週日進度指示
   */
  getChapterDayLabel() {
    const node = this.getCurrentNode();
    if (!node || node.chapter !== 'chapter1') return null;
    if (node.timeline === 'adult') return '41 歲現實';
    if (node.id.startsWith('c1_2_')) return '週六';
    if (node.id.startsWith('c1_3_')) return '週日';
    if (node.id === 'c1_1_hub') {
      const done = this.state.experienceOrder.length;
      return done < 5 ? `${WEEKDAYS[done]}（已體驗 ${done}/5）` : '體驗完成（前往日常）';
    }
    const idx = Math.max(0, Math.min(4, this.state.experienceOrder.length - 1));
    return WEEKDAYS[idx];
  }

  /**
   * 取得當前節點可用選項（嚴格依目前存檔/狀態的 state.playthrough 決定是否預覽）
   */
  getChoicesForCurrentNode() {
    const node = this.getCurrentNode();
    if (!node?.choices) return [];
    const pt = this.state.playthrough || 1;
    return node.choices.map((ch) => ({
      ...ch,
      displayText: this.getFormattedText(ch.text),
      previewTags: getChoicePreviewTags(ch, pt),
    }));
  }

  /**
   * 取得自由排序 Hub 可選項目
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
   * 取得對話框常駐數值欄資訊（僅當目前節點指定 focusChar 時顯示，不殘留上一位角色）
   */
  getDialogBarStatus() {
    const node = this.getCurrentNode();
    const charId = node?.focusChar || null;
    const charMeta = charId ? CHARACTER_MAP[charId] : null;
    const charState = charId ? this.state.characters[charId] : null;
    const addr = charState ? ADDRESS_STAGES[charState.address] : null;

    return {
      courage: this.state.courage,
      playthrough: this.state.playthrough || 1,
      dayLabel: this.getChapterDayLabel(),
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

  unlockMetCharacter(charId) {
    if (!charId || !CHARACTER_MAP[charId]) return;
    if (!this.state.metCharacters.includes(charId)) {
      this.state.metCharacters.push(charId);
    }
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

    // 紀錄已登場角色（用於狀態頁防劇透）
    if (node.focusChar) this.unlockMetCharacter(node.focusChar);
    if (Array.isArray(node.sprites)) {
      for (const sp of node.sprites) {
        this.unlockMetCharacter(sp.char);
      }
    }

    // 紀錄已解鎖 CG
    if (node.cg && !this.meta.unlockedCgs.includes(node.cg)) {
      this.meta.unlockedCgs.push(node.cg);
      this.saveManager.saveMeta(this.meta);
    }

    const speaker = this.getFormattedText(node.speaker || '');
    const text = this.getFormattedText(node.text || '');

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

    let shouldAutoSave = false;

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
      shouldAutoSave = true;
    }

    if (node.chapterEnd) {
      if (!this.meta.completedChapters.includes(node.chapterEnd.chapter)) {
        this.meta.completedChapters.push(node.chapterEnd.chapter);
      }
      if (node.chapterEnd.chapter === 'chapter1') {
        if (this.meta.maxPlaythrough < 2) {
          this.meta.maxPlaythrough = 2;
        }
        const endingName = this.state.selectedClub ? `${this.state.selectedClub}路線結尾` : '試玩版結尾';
        this.state.completedEnding = endingName;
        if (this.state.selectedClub && !this.meta.unlockedEndings.includes(this.state.selectedClub)) {
          this.meta.unlockedEndings.push(this.state.selectedClub);
        }
      }
      this.saveManager.saveMeta(this.meta);
      shouldAutoSave = true;
    }

    if (shouldAutoSave) {
      this.saveAuto();
    }

    if (this.audio) {
      if (node.bgm) this.audio.playBgm(node.bgm);
      if (node.sfx && !silent) this.audio.playSfx(node.sfx);
    }
  }

  advance({ silent = false } = {}) {
    const node = this.getCurrentNode();
    if (!node) return { moved: false, reason: 'missing_node' };
    const lineInfo = this.getCurrentLineInfo();
    if (!lineInfo.isLastLine) {
      this.lineIndex = lineInfo.index + 1;
      if (!silent) this.emit();
      return { moved: true, reason: 'next_line' };
    }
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
    this.lineIndex = 0;
    this.recordNodeEntry(nextNode, { silent });
    this.emit();
    return { moved: true, node: nextNode };
  }

  submitProtagonistName(fullName, nickname) {
    const rawFull = (fullName || '').trim();
    const rawNick = (nickname || '').trim();
    const usedDefault = !rawFull && !rawNick;
    const cleanFull = rawFull || '周子恆';
    const cleanNick = rawNick || (rawFull ? rawFull.slice(-2) : '子恆');
    const node = this.getCurrentNode();

    this.state.protagonist.fullName = cleanFull;
    this.state.protagonist.nickname = cleanNick;
    this.meta.lastProtagonist = { fullName: cleanFull, nickname: cleanNick };
    this.saveManager.saveMeta(this.meta);

    if (node) {
      this.state.flags[`named_${node.id}`] = true;
    }
    this.state.logs.push({
      type: 'system',
      text: usedDefault
        ? `使用預設姓名「${cleanFull}」、暱稱「${cleanNick}」`
        : `已設定姓名「${cleanFull}」、暱稱「${cleanNick}」`,
    });
    this.saveAuto();
    return this.advance();
  }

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

    this.goToNode(choice.next, { clearFeedback: false });
    this.saveAuto();
    return { moved: true, feedback: [...this.lastFeedback] };
  }

  skipUntilStop(maxSteps = 600) {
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
        this.lineIndex = Math.max(0, this.getCurrentLines().length - 1);
        stopReason = 'input_name';
        break;
      }
      if (node.hub) {
        const completed = this.state[node.hub.recordKey] || [];
        if (completed.length < node.hub.options.length) {
          this.lineIndex = Math.max(0, this.getCurrentLines().length - 1);
          stopReason = 'hub';
          break;
        }
      }
      if (node.choices?.length) {
        this.lineIndex = Math.max(0, this.getCurrentLines().length - 1);
        stopReason = 'choices';
        break;
      }
      if (node.chapterEnd) {
        this.lineIndex = Math.max(0, this.getCurrentLines().length - 1);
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
    const carryName = this.meta.lastProtagonist?.fullName || this.state.protagonist.fullName;
    const carryNick = this.meta.lastProtagonist?.nickname || this.state.protagonist.nickname;
    this.state = createInitialState({
      fullName: carryName,
      nickname: carryNick,
      playthrough: nextPt,
      readNodes: this.meta.readNodes,
      settings: this.state.settings,
    });
    this.lastFeedback = [];
    this.lineIndex = 0;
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
    this.lineIndex = 0;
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
    res.state.settings = { ...this.state.settings };
    res.state.readNodes = [...new Set([...this.meta.readNodes, ...res.state.readNodes])];
    this.state = res.state;
    this.lastFeedback = [];
    this.lineIndex = 0;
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
