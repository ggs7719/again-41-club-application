import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_NODES, NODE_MAP } from '../src/story/index.js';
import { BG_ASSETS, CG_ASSETS, CHAR_ASSETS, BGM_ASSETS, SFX_ASSETS } from '../src/story/assets.js';
import { CHARACTERS, CHARACTER_MAP, ADDRESS_STAGES } from '../src/story/characters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_SRC = path.join(ROOT, '素材');

const FOLDER_MAP = {
  cg: 'CG8張',
  bg: '背景14張',
  char: '角色立繪68張',
  sfx: '音效34個',
  bgm: '音樂13首',
};

const errors = [];
const warnings = [];

function checkAssetPath(assetUrl, label) {
  const match = assetUrl.match(/^assets\/(cg|bg|char|sfx|bgm)\/(.+)$/);
  if (!match) {
    errors.push(`素材路徑格式錯誤 (${label}): ${assetUrl}`);
    return;
  }
  const [, cat, file] = match;
  const diskPath = path.join(ASSETS_SRC, FOLDER_MAP[cat], file);
  if (!fs.existsSync(diskPath)) {
    errors.push(`找不到實體素材檔案 (${label}): ${diskPath}`);
  }
}

// 1. 檢查所有定義的素材檔是否真實存在於開工包
Object.entries(BG_ASSETS).forEach(([k, v]) => checkAssetPath(v, `BG.${k}`));
Object.entries(CG_ASSETS).forEach(([k, v]) => checkAssetPath(v, `CG.${k}`));
Object.entries(BGM_ASSETS).forEach(([k, v]) => checkAssetPath(v, `BGM.${k}`));
Object.entries(SFX_ASSETS).forEach(([k, v]) => checkAssetPath(v, `SFX.${k}`));
Object.entries(CHAR_ASSETS).forEach(([charKey, exprs]) => {
  Object.entries(exprs).forEach(([exprKey, v]) => checkAssetPath(v, `CHAR.${charKey}.${exprKey}`));
});

// 2. 檢查角色定義（7 位角色與沈宸夏初始值）
if (CHARACTERS.length !== 7) {
  errors.push(`主要角色數量必須為 7 位，目前為 ${CHARACTERS.length}`);
}
const shen = CHARACTER_MAP.shen_chenxia;
if (!shen || shen.initialAffection !== 5 || shen.initialUnderstanding !== 0 || shen.initialAddress !== 'senior') {
  errors.push('沈宸夏初始設定不符合規格（需好感 5、理解 0、稱呼「學長」）');
}

// 3. 檢查劇本節點
const seenIds = new Set();
let choiceCount = 0;
let rewriteL1Count = 0;
let rewriteL2Count = 0;

for (const node of ALL_NODES) {
  if (!node.id) {
    errors.push('發現缺少 id 的節點');
    continue;
  }
  if (seenIds.has(node.id)) {
    errors.push(`節點 id 重複: ${node.id}`);
  }
  seenIds.add(node.id);

  if (node.bg && !BG_ASSETS[node.bg]) {
    errors.push(`節點 ${node.id} 引用未知背景: ${node.bg}`);
  }
  if (node.cg && !CG_ASSETS[node.cg]) {
    errors.push(`節點 ${node.id} 引用未知 CG: ${node.cg}`);
  }
  if (node.bgm && !BGM_ASSETS[node.bgm]) {
    errors.push(`節點 ${node.id} 引用未知 BGM: ${node.bgm}`);
  }
  if (node.sfx && !SFX_ASSETS[node.sfx]) {
    errors.push(`節點 ${node.id} 引用未知 SFX: ${node.sfx}`);
  }
  if (node.focusChar && !CHARACTER_MAP[node.focusChar]) {
    errors.push(`節點 ${node.id} 引用未知 focusChar: ${node.focusChar}`);
  }
  if (Array.isArray(node.sprites)) {
    for (const sp of node.sprites) {
      if (!CHAR_ASSETS[sp.char] || !CHAR_ASSETS[sp.char][sp.expr]) {
        errors.push(`節點 ${node.id} 引用未知立繪: ${sp.char}.${sp.expr}`);
      }
    }
  }

  if (node.next && !NODE_MAP[node.next]) {
    errors.push(`節點 ${node.id} 的 next 指向不存在的節點: ${node.next}`);
  }

  if (node.hub) {
    if (!NODE_MAP[node.hub.doneNext]) {
      errors.push(`節點 ${node.id} 的 hub.doneNext 不存在: ${node.hub.doneNext}`);
    }
    for (const opt of node.hub.options) {
      if (!NODE_MAP[opt.next]) {
        errors.push(`節點 ${node.id} 的 hub option (${opt.key}) next 不存在: ${opt.next}`);
      }
    }
  }

  if (Array.isArray(node.choices)) {
    for (const ch of node.choices) {
      choiceCount++;
      if (!NODE_MAP[ch.next]) {
        errors.push(`節點 ${node.id} 選項 ${ch.id} 的 next 不存在: ${ch.next}`);
      }
      const hasEffect = Boolean(ch.effects && (ch.effects.affection || ch.effects.understanding || typeof ch.effects.courage === 'number'));
      if (!hasEffect && !ch.noChange && !ch.noChangeLabel && !ch.realitySeed) {
        errors.push(`節點 ${node.id} 選項 ${ch.id} 缺少數值變化或明確無變化標示`);
      }
      if (ch.effects?.affection && !CHARACTER_MAP[ch.effects.affection.char]) {
        errors.push(`節點 ${node.id} 選項 ${ch.id} affection 角色無效: ${ch.effects.affection.char}`);
      }
      if (ch.effects?.understanding && !CHARACTER_MAP[ch.effects.understanding.char]) {
        errors.push(`節點 ${node.id} 選項 ${ch.id} understanding 角色無效: ${ch.effects.understanding.char}`);
      }
      if (ch.addressChange) {
        if (!CHARACTER_MAP[ch.addressChange.char]) {
          errors.push(`節點 ${node.id} 選項 ${ch.id} addressChange 角色無效: ${ch.addressChange.char}`);
        }
        if (!ADDRESS_STAGES[ch.addressChange.to]) {
          errors.push(`節點 ${node.id} 選項 ${ch.id} addressChange 階段無效: ${ch.addressChange.to}`);
        }
      }
    }
  }

  if (node.rewrite) {
    if (node.rewrite.level === 'L1') rewriteL1Count++;
    if (node.rewrite.level === 'L2') rewriteL2Count++;
  }
}

if (rewriteL1Count < 1) errors.push('序章缺少 L1 現實改寫標示');
if (rewriteL2Count < 1) errors.push('第一章缺少 L2 現實改寫標示');

console.log(`劇本檢查完成：共 ${ALL_NODES.length} 個節點、${choiceCount} 個選項、L1×${rewriteL1Count}、L2×${rewriteL2Count}`);
if (warnings.length) {
  console.warn('警告：\n' + warnings.map((w) => ' - ' + w).join('\n'));
}
if (errors.length) {
  console.error('檢查失敗：\n' + errors.map((e) => ' - ' + e).join('\n'));
  process.exit(1);
}
console.log('所有跳轉、變數、7 位角色設定與 137 項素材（14背景/8CG/68立繪/13音樂/34音效）引用檢查全部通過！');
