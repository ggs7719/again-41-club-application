import { SAVE_FORMAT_VERSION, GAME_VERSION } from '../config.js';
import { ALL_NODES, NODE_MAP } from '../story/index.js';
import { CHARACTERS, CLUB_LIST, ADDRESS_STAGE_KEYS } from '../story/characters.js';
import { createInitialState } from './state.js';

const STORAGE_PREFIX = 'again41_save_';
const META_KEY = 'again41_meta_v1';

export const SAVE_SLOTS = ['auto', 'slot1', 'slot2', 'slot3'];

const CLUB_IDS = CLUB_LIST.map((c) => c.id);
const CHAR_IDS = CHARACTERS.map((c) => c.id);

const SEED_LOOKUP = {};
const REWRITE_LOOKUP = {};
for (const node of ALL_NODES) {
  if (node.rewrite) {
    REWRITE_LOOKUP[node.rewrite.level] = { ...node.rewrite, atNode: node.id };
  }
  if (Array.isArray(node.choices)) {
    for (const ch of node.choices) {
      if (ch.realitySeed) {
        SEED_LOOKUP[ch.realitySeed.id] = { ...ch.realitySeed, atNode: node.id };
      }
    }
  }
}

export function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
  };
}

export function getDefaultStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return createMemoryStorage();
}

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).padStart(7, '0');
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * 精簡單行進度編碼：AGN41.<v>.<payload>.<checksum>
 */
export function encodeProgressCode(state) {
  const compact = [
    state.protagonist.fullName,
    state.protagonist.nickname,
    state.playthrough,
    state.currentNodeId,
    state.courage,
    state.selectedClub || '',
    state.saturdayExplainedTo || '',
    (state.visitOrder || []).map((id) => CLUB_IDS.indexOf(id)).filter((i) => i >= 0),
    (state.experienceOrder || []).map((id) => CLUB_IDS.indexOf(id)).filter((i) => i >= 0),
    CHARACTERS.map((c) => {
      const cs = state.characters[c.id];
      const addrIdx = Math.max(0, ADDRESS_STAGE_KEYS.indexOf(cs?.address || c.initialAddress));
      return [cs?.affection ?? c.initialAffection, cs?.understanding ?? c.initialUnderstanding, addrIdx];
    }),
    Object.keys(state.flags || {}).filter((k) => state.flags[k]),
    (state.realitySeeds || []).map((s) => s.id),
    (state.rewrites || []).map((r) => r.level),
    (state.metCharacters || []).map((id) => CHAR_IDS.indexOf(id)).filter((i) => i >= 0),
    state.completedEnding || '',
  ];
  const json = JSON.stringify(compact);
  const payload = utf8ToBase64Url(json);
  const sig = fnv1a32(`${SAVE_FORMAT_VERSION}.${payload}`);
  return `AGN41.${SAVE_FORMAT_VERSION}.${payload}.${sig}`;
}

/**
 * 解碼與嚴格驗證進度編碼，錯誤時回傳 { ok: false, error }，絕不覆蓋現有狀態
 */
export function decodeProgressCode(code) {
  if (typeof code !== 'string') {
    return { ok: false, error: '進度編碼格式無效（必須為字串）。' };
  }
  const trimmed = code.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4 || parts[0] !== 'AGN41') {
    return { ok: false, error: '進度編碼標頭不符，請確認是否複製完整。' };
  }
  const version = Number(parts[1]);
  if (!Number.isInteger(version) || (version !== 1 && version !== SAVE_FORMAT_VERSION)) {
    return { ok: false, error: `進度編碼版本不相容（v${parts[1]}）。` };
  }
  const payload = parts[2];
  const sig = parts[3];
  const expectedSig = fnv1a32(`${version}.${payload}`);
  if (sig !== expectedSig) {
    return { ok: false, error: '進度編碼檢查碼驗證失敗，編碼可能已損毀或輸入錯誤。' };
  }

  try {
    const json = base64UrlToUtf8(payload);
    const data = JSON.parse(json);

    if (version === 2 && Array.isArray(data) && data.length >= 13) {
      const [
        fullName,
        nickname,
        pt,
        nid,
        cg,
        sc,
        sat,
        voIdx,
        eoIdx,
        chArr,
        flArr,
        rsIds,
        rwLevels,
        metIdx,
        compEnding,
      ] = data;
      if (typeof nid !== 'string' || !NODE_MAP[nid]) {
        return { ok: false, error: '進度編碼內的場景節點不存在。' };
      }
      const base = createInitialState({
        fullName,
        nickname,
        playthrough: Number(pt) || 1,
        startNodeId: nid,
      });
      base.courage = Number(cg) || 0;
      base.selectedClub = sc || null;
      base.saturdayExplainedTo = sat || null;
      base.completedEnding = compEnding || null;
      base.visitOrder = Array.isArray(voIdx) ? voIdx.map((i) => CLUB_IDS[i]).filter(Boolean) : [];
      base.experienceOrder = Array.isArray(eoIdx) ? eoIdx.map((i) => CLUB_IDS[i]).filter(Boolean) : [];
      if (Array.isArray(chArr)) {
        CHARACTERS.forEach((c, idx) => {
          const tuple = chArr[idx];
          if (Array.isArray(tuple)) {
            base.characters[c.id] = {
              affection: Number(tuple[0]) ?? c.initialAffection,
              understanding: Number(tuple[1]) ?? c.initialUnderstanding,
              address: ADDRESS_STAGE_KEYS[tuple[2]] || c.initialAddress,
            };
          }
        });
      }
      if (Array.isArray(flArr)) {
        flArr.forEach((k) => {
          base.flags[k] = true;
        });
      }
      base.realitySeeds = Array.isArray(rsIds)
        ? rsIds.map((id) => SEED_LOOKUP[id] || { id, label: id, desc: '' })
        : [];
      base.rewrites = Array.isArray(rwLevels)
        ? rwLevels.map((lvl) => REWRITE_LOOKUP[lvl] || { level: lvl, title: `${lvl} 改寫`, detail: '' })
        : [];
      base.metCharacters = Array.isArray(metIdx)
        ? metIdx.map((i) => CHAR_IDS[i]).filter(Boolean)
        : CHAR_IDS.slice();
      return { ok: true, state: base };
    }

    if (!data || typeof data.nid !== 'string' || !NODE_MAP[data.nid]) {
      return { ok: false, error: '進度編碼內的場景節點不存在。' };
    }
    const base = createInitialState({
      fullName: data.p?.fullName,
      nickname: data.p?.nickname,
      playthrough: Number(data.pt) || 1,
      startNodeId: data.nid,
    });
    base.courage = Number(data.cg) || 0;
    base.selectedClub = data.sc || null;
    base.saturdayExplainedTo = data.sat || null;
    base.visitOrder = Array.isArray(data.vo) ? data.vo : [];
    base.experienceOrder = Array.isArray(data.eo) ? data.eo : [];
    base.flags = data.fl && typeof data.fl === 'object' ? data.fl : {};
    if (data.ch && typeof data.ch === 'object') {
      for (const c of CHARACTERS) {
        if (data.ch[c.id]) {
          base.characters[c.id] = {
            affection: Number(data.ch[c.id].affection) ?? c.initialAffection,
            understanding: Number(data.ch[c.id].understanding) ?? c.initialUnderstanding,
            address: data.ch[c.id].address || c.initialAddress,
          };
        }
      }
    }
    base.realitySeeds = Array.isArray(data.rs) ? data.rs : [];
    base.rewrites = Array.isArray(data.rw) ? data.rw : [];
    base.choiceHistory = Array.isArray(data.hist) ? data.hist : [];
    base.metCharacters = CHAR_IDS.slice();
    return { ok: true, state: base };
  } catch {
    return { ok: false, error: '進度編碼內容解析失敗，請確認編碼完整。' };
  }
}

export class SaveManager {
  constructor(storage = getDefaultStorage()) {
    this.storage = storage;
  }

  saveSlot(slotId, state) {
    if (!SAVE_SLOTS.includes(slotId)) {
      throw new Error(`無效的存檔欄位: ${slotId}`);
    }
    const node = NODE_MAP[state.currentNodeId];
    const highestRewrite = state.rewrites.length
      ? state.rewrites[state.rewrites.length - 1].level
      : '無';
    const record = {
      slotId,
      savedAt: new Date().toISOString(),
      version: GAME_VERSION,
      summary: {
        chapter: node?.chapter === 'chapter1' ? '第一章' : '序章',
        scene: node?.scene || state.currentNodeId,
        playthrough: state.playthrough,
        selectedClub: state.selectedClub,
        courage: state.courage,
        highestRewrite,
        protagonistName: state.protagonist.fullName,
        isChapterEnd: Boolean(node?.chapterEnd),
        completedEnding: state.completedEnding || null,
      },
      state: structuredClone(state),
    };
    this.storage.setItem(`${STORAGE_PREFIX}${slotId}`, JSON.stringify(record));
    return record;
  }

  loadSlot(slotId) {
    const raw = this.storage.getItem(`${STORAGE_PREFIX}${slotId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  listSlots() {
    return SAVE_SLOTS.map((slotId) => ({
      slotId,
      label: slotId === 'auto' ? '自動存檔' : `手動存檔 ${slotId.replace('slot', '')}`,
      record: this.loadSlot(slotId),
    }));
  }

  loadMeta() {
    const raw = this.storage.getItem(META_KEY);
    if (!raw) {
      return {
        maxPlaythrough: 1,
        globalChoices: [],
        readNodes: [],
        completedChapters: [],
        unlockedEndings: [],
        unlockedCgs: [],
        lastProtagonist: null,
      };
    }
    try {
      const parsed = JSON.parse(raw);
      return {
        maxPlaythrough: parsed.maxPlaythrough || 1,
        globalChoices: Array.isArray(parsed.globalChoices) ? parsed.globalChoices : [],
        readNodes: Array.isArray(parsed.readNodes) ? parsed.readNodes : [],
        completedChapters: Array.isArray(parsed.completedChapters) ? parsed.completedChapters : [],
        unlockedEndings: Array.isArray(parsed.unlockedEndings) ? parsed.unlockedEndings : [],
        unlockedCgs: Array.isArray(parsed.unlockedCgs) ? parsed.unlockedCgs : [],
        lastProtagonist: parsed.lastProtagonist || null,
      };
    } catch {
      return {
        maxPlaythrough: 1,
        globalChoices: [],
        readNodes: [],
        completedChapters: [],
        unlockedEndings: [],
        unlockedCgs: [],
        lastProtagonist: null,
      };
    }
  }

  saveMeta(meta) {
    this.storage.setItem(META_KEY, JSON.stringify(meta));
  }
}
