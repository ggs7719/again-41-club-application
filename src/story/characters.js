/**
 * 主要角色定義與稱呼系統設定
 * 依規格書 v1.0 與 2026-12-17 沈宸夏修正案：
 * - 主要角色共 7 位（5 女 2 男）
 * - 沈宸夏初始好感 5 / 理解 0，起始稱呼「學長」，兩隻袖子高低不同為標誌
 */

export const ADDRESS_STAGES = {
  senior: {
    key: 'senior',
    label: '學長',
    color: '#6E7F91',
    cssClass: 'addr-senior',
    order: 0,
  },
  full: {
    key: 'full',
    label: '全名',
    color: '#5B7A99',
    cssClass: 'addr-full',
    order: 1,
  },
  first: {
    key: 'first',
    label: '名字',
    color: '#D97736',
    cssClass: 'addr-first',
    order: 2,
  },
  nickname: {
    key: 'nickname',
    label: '暱稱',
    color: '#D96B8A',
    cssClass: 'addr-nickname',
    order: 3,
  },
};

export const STAT_LIMITS = {
  affection: { min: 0, max: 10 },
  understanding: { min: 0, max: 10 },
  courage: { min: 0, max: 20 },
};

export const CLUB_LIST = [
  { id: 'kangfu', name: '康輔社', repId: 'guo_ruoqing', label: '康輔社（郭若晴／沈宸夏）' },
  { id: 'sign', name: '手語社', repId: 'liu_yian', label: '手語社（劉以安）' },
  { id: 'literature', name: '文藝社', repId: 'li_kexin', label: '文藝社（李可芯）' },
  { id: 'light_music', name: '輕音社', repId: 'gu_qingyi', label: '輕音社（顧清漪）' },
  { id: 'dance', name: '熱舞社', repId: 'han_ziyao', label: '熱舞社（韓子曜）' },
];

export const CLUB_NAME_MAP = Object.fromEntries(CLUB_LIST.map((c) => [c.id, c.name]));
export const ADDRESS_STAGE_KEYS = ['senior', 'full', 'first', 'nickname'];

export const CHARACTERS = [
  {
    id: 'guo_ruoqing',
    name: '郭若晴',
    gender: 'F',
    grade: '高二',
    classNo: '外校（女校）',
    uniform: '外校綠色制服',
    club: '康輔社',
    trait: '小康家庭、有點公主病、需要被重視',
    initialAffection: 0,
    initialUnderstanding: 0,
    initialAddress: 'full',
  },
  {
    id: 'liu_yian',
    name: '劉以安',
    gender: 'F',
    grade: '高二',
    classNo: '1005 班（科教班）',
    uniform: '本校女生白色制服',
    club: '手語社',
    trait: '聰明安靜、不擅人際、愛做志工',
    initialAffection: 0,
    initialUnderstanding: 0,
    initialAddress: 'full',
  },
  {
    id: 'li_kexin',
    name: '李可芯',
    gender: 'F',
    grade: '高一',
    classNo: '1025 班',
    uniform: '本校女生白色制服',
    club: '文藝社',
    trait: '熱愛寫故事、家境普通、想靠寫作早點掌握自己的人生',
    initialAffection: 0,
    initialUnderstanding: 0,
    initialAddress: 'full',
  },
  {
    id: 'gu_qingyi',
    name: '顧清漪',
    gender: 'F',
    grade: '高三',
    classNo: '965 班',
    uniform: '本校女生白色制服',
    club: '輕音社',
    trait: '有氣質、天然呆、鋼琴與中英文歌',
    initialAffection: 0,
    initialUnderstanding: 0,
    initialAddress: 'full',
  },
  {
    id: 'han_ziyao',
    name: '韓子曜',
    gender: 'M',
    grade: '高三',
    classNo: '982 班',
    uniform: '本校男生淡藍色制服',
    club: '熱舞社',
    trait: '帥氣學長、崇拜對象、成長與友情',
    initialAffection: 0,
    initialUnderstanding: 0,
    initialAddress: 'full',
  },
  {
    id: 'zhuang_yongzhe',
    name: '莊詠哲',
    gender: 'M',
    grade: '高二',
    classNo: '本校高二',
    uniform: '本校男生淡藍色制服',
    club: '死黨',
    trait: '哲學幽默、情報與吐槽、關鍵時刻可能扯後腿',
    initialAffection: 0,
    initialUnderstanding: 0,
    initialAddress: 'nickname',
  },
  {
    id: 'shen_chenxia',
    name: '沈宸夏',
    gender: 'F',
    grade: '高一',
    classNo: '1025 班',
    uniform: '本校女生白色制服（兩隻袖子高低不同）',
    club: '康輔社',
    trait: '戴眼鏡、反應笨拙、總是默默在後面看著學長',
    initialAffection: 5,
    initialUnderstanding: 0,
    initialAddress: 'senior',
  },
];

export const CHARACTER_MAP = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
