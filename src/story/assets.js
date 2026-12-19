/**
 * 開工包素材路徑映射表
 * 背景 14 張、CG 8 張、角色立繪 68 張、音樂 13 首、音效 34 個
 * 所有素材皆直接使用開工包原檔，不重新生成、不修改沈宸夏不對稱袖子。
 */

export const BG_ASSETS = {
  office_adult: 'assets/bg/bg_office_adult.webp',
  drink_shop_street: 'assets/bg/bg_drink_shop_street.webp',
  school_gate_fair: 'assets/bg/bg_school_gate_fair.webp',
  club_fair_plaza: 'assets/bg/bg_club_fair_plaza.webp',
  corridor_sunset: 'assets/bg/bg_corridor_sunset.webp',
  sign_language_room: 'assets/bg/bg_sign_language_room.webp',
  literature_room: 'assets/bg/bg_literature_room.webp',
  light_music_room: 'assets/bg/bg_light_music_room.webp',
  dance_room: 'assets/bg/bg_dance_room.webp',
  girls_school_activity: 'assets/bg/bg_girls_school_activity.webp',
  rain_campus: 'assets/bg/bg_rain_campus.webp',
  school_gate_adult_ripple: 'assets/bg/bg_school_gate_adult_ripple.webp',
  cafeteria_noodle: 'assets/bg/bg_cafeteria_noodle.webp',
  classroom_geography: 'assets/bg/bg_classroom_geography.webp',
};

export const CG_ASSETS = {
  prologue_club_fair: 'assets/cg/cg_prologue_club_fair.webp',
  reality_ripple: 'assets/cg/cg_reality_ripple.webp',
  saturday_misunderstanding: 'assets/cg/cg_saturday_misunderstanding.webp',
  ending_guo_ruoqing: 'assets/cg/cg_ending_guo_ruoqing.webp',
  ending_liu_yian: 'assets/cg/cg_ending_liu_yian.webp',
  ending_li_kexin: 'assets/cg/cg_ending_li_kexin.webp',
  ending_gu_qingyi: 'assets/cg/cg_ending_gu_qingyi.webp',
  ending_han_ziyao: 'assets/cg/cg_ending_han_ziyao.webp',
};

function char8(prefix) {
  return {
    normal: `assets/char/char_${prefix}_normal.webp`,
    smile: `assets/char/char_${prefix}_smile.webp`,
    blush: `assets/char/char_${prefix}_blush.webp`,
    surprise: `assets/char/char_${prefix}_surprise.webp`,
    angry: `assets/char/char_${prefix}_angry.webp`,
    sad: `assets/char/char_${prefix}_sad.webp`,
    serious: `assets/char/char_${prefix}_serious.webp`,
    heart: `assets/char/char_${prefix}_heart.webp`,
  };
}

export const CHAR_ASSETS = {
  guo_ruoqing: char8('guo_ruoqing'),
  liu_yian: char8('liu_yian'),
  li_kexin: char8('li_kexin'),
  gu_qingyi: char8('gu_qingyi'),
  han_ziyao: char8('han_ziyao'),
  zhuang_yongzhe: char8('zhuang_yongzhe'),
  shen_chenxia: char8('shen_chenxia'),
  protagonist: {
    adult_back: 'assets/char/char_protagonist_adult_back.webp',
    adult_back_drinks: 'assets/char/char_protagonist_adult_back_drinks.webp',
    young_back: 'assets/char/char_protagonist_young_back.webp',
    young_shoulder: 'assets/char/char_protagonist_young_shoulder.webp',
    drinks: 'assets/char/char_protagonist_drinks.webp',
    application: 'assets/char/char_protagonist_application.webp',
    phone: 'assets/char/char_protagonist_phone.webp',
  },
  manager: {
    back: 'assets/char/char_manager_back.webp',
    finger: 'assets/char/char_manager_finger.webp',
  },
  geography_teacher: {
    serious: 'assets/char/char_geography_teacher_serious.webp',
    shout: 'assets/char/char_geography_teacher_shout.webp',
    laugh: 'assets/char/char_geography_teacher_laugh.webp',
    moved: 'assets/char/char_geography_teacher_moved.webp',
  },
};

export const BGM_ASSETS = {
  adult_reality: 'assets/bgm/bgm01_adult_reality.mp3',
  memory_trigger: 'assets/bgm/bgm02_memory_trigger.mp3',
  club_fair: 'assets/bgm/bgm03_club_fair.mp3',
  daily_watercolor: 'assets/bgm/bgm04_daily_watercolor.mp3',
  heart_flutter: 'assets/bgm/bgm05_heart_flutter.mp3',
  regret: 'assets/bgm/bgm06_regret.mp3',
  sunset_choice: 'assets/bgm/bgm07_sunset_choice.mp3',
  reality_ripple: 'assets/bgm/bgm08_reality_ripple.mp3',
  theme_liu_yian: 'assets/bgm/主題_劉以安_輕柔弦樂.mp3',
  theme_li_kexin: 'assets/bgm/主題_李可芯_木琴撥弦.mp3',
  theme_shen_chenxia: 'assets/bgm/主題_沈宸夏_音樂盒.mp3',
  theme_guo_ruoqing: 'assets/bgm/主題_郭若晴_木吉他手搖鈴.mp3',
  theme_gu_qingyi: 'assets/bgm/主題_顧清漪_鋼琴主旋律.mp3',
};

export const SFX_ASSETS = {
  ui_click: 'assets/sfx/01_UI點擊.mp3',
  choice_confirm: 'assets/sfx/02_選擇確認.mp3',
  affection_up: 'assets/sfx/03_好感上升.mp3',
  affection_down: 'assets/sfx/04_好感下降.mp3',
  understanding_up: 'assets/sfx/05_理解上升.mp3',
  courage_up: 'assets/sfx/06_勇氣上升.mp3',
  address_up: 'assets/sfx/07_稱呼進階.mp3',
  address_down: 'assets/sfx/08_稱呼退回.mp3',
  rewrite_l1: 'assets/sfx/09_現實改寫L1.mp3',
  rewrite_l2: 'assets/sfx/09_現實改寫L2.mp3',
  rewrite_l3: 'assets/sfx/09_現實改寫L3.mp3',
  rewrite_l4: 'assets/sfx/09_現實改寫L4.mp3',
  rewrite_l5: 'assets/sfx/09_現實改寫L5.mp3',
  phone_vibrate: 'assets/sfx/10_手機震動.mp3',
  phone_notify: 'assets/sfx/11_手機通知.mp3',
  school_bell: 'assets/sfx/12_下課鐘.mp3',
  page_turn: 'assets/sfx/13_翻頁.mp3',
  application_paper: 'assets/sfx/14_申請表紙張.mp3',
  rain_loop: 'assets/sfx/15_雨聲循環.mp3',
  cafeteria_ambience: 'assets/sfx/16_麵食部環境.mp3',
  corridor_steps: 'assets/sfx/17_腳步走廊.mp3',
  classroom_door: 'assets/sfx/18_教室門.mp3',
  umbrella_open: 'assets/sfx/19_撐傘.mp3',
  piano_note: 'assets/sfx/20_鋼琴單音.mp3',
  dance_beat: 'assets/sfx/21_熱舞節拍.mp3',
  chalk_write: 'assets/sfx/22_粉筆寫字.mp3',
  drink_bag: 'assets/sfx/23_飲料袋塑膠聲.mp3',
  heartbeat: 'assets/sfx/24_心跳.mp3',
  blush_sparkle: 'assets/sfx/25_臉紅閃光.mp3',
  save_done: 'assets/sfx/26_存檔完成.mp3',
  load_done: 'assets/sfx/27_讀檔完成.mp3',
  error_beep: 'assets/sfx/28_錯誤提示.mp3',
  chapter_end: 'assets/sfx/29_章節結束.mp3',
  watercolor_transition: 'assets/sfx/30_水彩暈染轉場.mp3',
};
