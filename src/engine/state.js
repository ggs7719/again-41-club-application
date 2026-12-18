import { CHARACTERS, CHARACTER_MAP, ADDRESS_STAGES, STAT_LIMITS } from '../story/characters.js';
import { DEFAULT_PROTAGONIST } from '../config.js';

export const AUTO_SPEED_PRESETS = {
  slow: 3200,
  medium: 2200,
  fast: 1200,
};

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function createInitialCharactersState() {
  const map = {};
  for (const ch of CHARACTERS) {
    map[ch.id] = {
      affection: ch.initialAffection,
      understanding: ch.initialUnderstanding,
      address: ch.initialAddress,
    };
  }
  return map;
}

export function createDefaultSettings() {
  return {
    textSpeed: 28,
    autoSpeed: AUTO_SPEED_PRESETS.medium,
    bgmVolume: 0.65,
    sfxVolume: 0.8,
    ambientVolume: 0.6,
    muted: false,
    reducedMotion: false,
  };
}

export function createInitialState(options = {}) {
  return {
    protagonist: {
      fullName: options.fullName || DEFAULT_PROTAGONIST.fullName,
      nickname: options.nickname || DEFAULT_PROTAGONIST.nickname,
    },
    playthrough: options.playthrough || 1,
    currentNodeId: options.startNodeId || 'p_0_1_01',
    courage: 0,
    selectedClub: null,
    saturdayExplainedTo: null,
    completedEnding: null,
    visitOrder: [],
    experienceOrder: [],
    metCharacters: [],
    flags: {},
    characters: createInitialCharactersState(),
    realitySeeds: [],
    rewrites: [],
    choiceHistory: [],
    logs: [],
    readNodes: options.readNodes ? [...options.readNodes] : [],
    settings: { ...createDefaultSettings(), ...(options.settings || {}) },
  };
}

/**
 * 格式化對話與系統文字中的 {姓名}、{暱稱}
 */
export function interpolateText(text, protagonist) {
  if (!text) return '';
  return text
    .replaceAll('{姓名}', protagonist.fullName || DEFAULT_PROTAGONIST.fullName)
    .replaceAll('{暱稱}', protagonist.nickname || DEFAULT_PROTAGONIST.nickname);
}

/**
 * 取得選項預覽文字列表（第二輪起顯示，第一輪回傳空陣列）
 */
export function getChoicePreviewTags(choice, playthrough) {
  if (playthrough < 2) return [];
  const tags = [];
  if (choice.effects?.affection) {
    const c = CHARACTER_MAP[choice.effects.affection.char];
    const d = choice.effects.affection.delta;
    tags.push(`${c?.name || choice.effects.affection.char} 好感 ${d >= 0 ? '+' + d : d}`);
  }
  if (choice.effects?.understanding) {
    const c = CHARACTER_MAP[choice.effects.understanding.char];
    const d = choice.effects.understanding.delta;
    tags.push(`${c?.name || choice.effects.understanding.char} 理解 ${d >= 0 ? '+' + d : d}`);
  }
  if (typeof choice.effects?.courage === 'number' && choice.effects.courage !== 0) {
    const d = choice.effects.courage;
    tags.push(`勇氣 ${d >= 0 ? '+' + d : d}`);
  }
  if (choice.addressChange) {
    const c = CHARACTER_MAP[choice.addressChange.char];
    const stage = ADDRESS_STAGES[choice.addressChange.to];
    tags.push(`${c?.name} 稱呼→${stage?.label || choice.addressChange.to}`);
  }
  if (choice.realitySeed) {
    tags.push(`種子：${choice.realitySeed.label}`);
  }
  if (tags.length === 0 && (choice.noChange || choice.noChangeLabel)) {
    tags.push(choice.noChangeLabel || '數值不變');
  }
  return tags;
}

/**
 * 套用稱呼變更，並回傳提示訊息（含前進與退回）
 */
export function applyAddressChange(state, charId, targetStageKey, reason = '') {
  const charState = state.characters[charId];
  const charMeta = CHARACTER_MAP[charId];
  if (!charState || !charMeta) return null;

  const prevKey = charState.address;
  const prevStage = ADDRESS_STAGES[prevKey];
  const nextStage = ADDRESS_STAGES[targetStageKey];
  if (!prevStage || !nextStage || prevKey === targetStageKey) return null;

  charState.address = targetStageKey;
  const isRegression = nextStage.order < prevStage.order;
  const directionLabel = isRegression ? '退回' : '進階';
  const message = isRegression
    ? `${charMeta.name}的稱呼退回${nextStage.label}`
    : `${charMeta.name}的稱呼進階為${nextStage.label}`;

  return {
    charId,
    charName: charMeta.name,
    from: prevKey,
    to: targetStageKey,
    isRegression,
    directionLabel,
    message,
    reason,
  };
}

/**
 * 夾限數值輔助
 */
export function applyStatDelta(state, { affection, understanding, courage }) {
  const changes = [];
  if (affection) {
    const charState = state.characters[affection.char];
    const charMeta = CHARACTER_MAP[affection.char];
    if (charState && charMeta) {
      const before = charState.affection;
      charState.affection = clamp(before + affection.delta, STAT_LIMITS.affection.min, STAT_LIMITS.affection.max);
      const actual = charState.affection - before;
      changes.push({
        type: 'affection',
        charId: affection.char,
        label: `${charMeta.name} 好感 ${actual >= 0 ? '+' + actual : actual}`,
        delta: actual,
      });
    }
  }
  if (understanding) {
    const charState = state.characters[understanding.char];
    const charMeta = CHARACTER_MAP[understanding.char];
    if (charState && charMeta) {
      const before = charState.understanding;
      charState.understanding = clamp(
        before + understanding.delta,
        STAT_LIMITS.understanding.min,
        STAT_LIMITS.understanding.max
      );
      const actual = charState.understanding - before;
      changes.push({
        type: 'understanding',
        charId: understanding.char,
        label: `${charMeta.name} 理解 ${actual >= 0 ? '+' + actual : actual}`,
        delta: actual,
      });
    }
  }
  if (typeof courage === 'number' && courage !== 0) {
    const before = state.courage;
    state.courage = clamp(before + courage, STAT_LIMITS.courage.min, STAT_LIMITS.courage.max);
    const actual = state.courage - before;
    changes.push({
      type: 'courage',
      charId: null,
      label: `勇氣 ${actual >= 0 ? '+' + actual : actual}`,
      delta: actual,
    });
  }
  return changes;
}
