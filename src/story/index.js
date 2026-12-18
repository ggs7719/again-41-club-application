import { PROLOGUE_NODES } from './prologue.js';
import { CHAPTER1_NODES } from './chapter1.js';

export const ALL_NODES = [...PROLOGUE_NODES, ...CHAPTER1_NODES];
export const NODE_MAP = Object.fromEntries(ALL_NODES.map((n) => [n.id, n]));

export const CHAPTERS = {
  prologue: {
    id: 'prologue',
    title: '序章：四十一歲的飲料，與十七歲的夏天',
    startNodeId: 'p_0_1_01',
  },
  chapter1: {
    id: 'chapter1',
    title: '第一章：選社期限，倒數一週',
    startNodeId: 'c1_0_01',
  },
};
