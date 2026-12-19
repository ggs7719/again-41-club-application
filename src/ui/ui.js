import { VERSION_URL, GAME_TITLE } from '../config.js';
import { BG_ASSETS, CG_ASSETS, CHAR_ASSETS } from '../story/assets.js';
import { CHARACTERS, ADDRESS_STAGES, CLUB_NAME_MAP, CLUB_LIST } from '../story/characters.js';
import { AUTO_SPEED_PRESETS } from '../engine/state.js';

const PROP_SPRITE_KEYS = new Set([
  'manager:finger',
  'protagonist:drinks',
  'protagonist:phone',
  'protagonist:application',
]);

const CG_GALLERY_LIST = [
  { key: 'prologue_club_fair', title: '序章：迎新社團博覽會' },
  { key: 'reality_ripple', title: '序章：痕跡層（L1）現實漣漪' },
  { key: 'saturday_misunderstanding', title: '第一章：週六的五種誤會' },
  { key: 'ending_guo_ruoqing', title: '康輔社結尾：郭若晴' },
  { key: 'ending_liu_yian', title: '手語社結尾：劉以安' },
  { key: 'ending_li_kexin', title: '文藝社結尾：李可芯' },
  { key: 'ending_gu_qingyi', title: '輕音社結尾：顧清漪' },
  { key: 'ending_han_ziyao', title: '熱舞社結尾：韓子曜' },
];

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function getSpriteExtraClass(sp) {
  if (PROP_SPRITE_KEYS.has(`${sp.char}:${sp.expr}`)) return 'sprite-prop';
  if (sp.char === 'protagonist' && sp.expr === 'young_back') return 'sprite-young-back';
  if (sp.char === 'geography_teacher') return 'sprite-wide-teacher';
  if (sp.char === 'shen_chenxia') return 'sprite-halfbody';
  if (sp.char === 'gu_qingyi') return 'sprite-gu-qingyi';
  return '';
}

export class GameUI {
  constructor(rootEl, engine) {
    this.root = rootEl;
    this.engine = engine;
    this.screen = 'title'; // 'title' | 'game'
    this.activeModal = null; // 'status' | 'save' | 'log' | 'settings' | 'gallery' | null
    this.autoPlaying = false;
    this.autoTimer = null;
    this.saveMessage = null;
    this.pendingOverwriteSlot = null;
    this.logOrder = 'asc'; // 'asc' (從早到晚) | 'desc'
    this.dialogHidden = false;
    this.lightbox = null; // { type: 'cg', key, title } | { type: 'char', charId } | null
    this.pseudoFullscreen = false;
    this.fullscreenNotice = null;
    this.loadedVersion = null;
    this.bgTransitionToken = 0;

    this.stageMounted = false;
    this.activeBgSlot = 'a';
    this.currentBgUrl = '';
    this.spriteNodes = new Map();
    this.leavingTimers = new Map();

    document.addEventListener('fullscreenchange', () => {
      if (this.screen === 'game') this.render();
    });

    this.preloadKeyAssets();
    this.fetchVersion();
    this.engine.subscribe(() => this.render());
    this.bindGlobalKeys();
    this.render();
  }

  async fetchVersion() {
    if (typeof fetch !== 'function') return;
    try {
      const res = await fetch(VERSION_URL, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.version) {
        this.loadedVersion = String(data.version);
        this.root.querySelectorAll('[data-version-slot]').forEach((el) => {
          const prefix = el.getAttribute('data-version-prefix') || '';
          el.textContent = `${prefix}${this.loadedVersion}`;
          el.style.display = '';
        });
      }
    } catch {
      // 讀不到 version.json 時保持隱藏，不顯示舊版本
    }
  }

  renderVersionHtml({ prefix = '', className = 'version-tag' } = {}) {
    const hiddenStyle = this.loadedVersion ? '' : 'display:none;';
    const text = this.loadedVersion ? `${prefix}${this.loadedVersion}` : '';
    return `<span class="${className}" data-version-slot="1" data-version-prefix="${escapeHtml(prefix)}" style="${hiddenStyle}">${escapeHtml(text)}</span>`;
  }

  preloadKeyAssets() {
    if (typeof Image === 'undefined') return;
    const urls = [
      ...Object.values(BG_ASSETS),
      ...Object.values(CG_ASSETS),
      ...Object.values(CHAR_ASSETS.protagonist),
      ...Object.values(CHAR_ASSETS.manager),
      ...Object.values(CHAR_ASSETS)
        .map((exprs) => exprs?.normal)
        .filter(Boolean),
    ];
    for (const url of urls) {
      const img = new Image();
      img.src = url;
    }
  }

  enterGame() {
    this.screen = 'game';
    this.dialogHidden = false;
    this.stageMounted = false;
    this.currentBgUrl = '';
    this.spriteNodes.clear();
    this.render();
  }

  returnToTitle() {
    this.autoPlaying = false;
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.activeModal = null;
    this.dialogHidden = false;
    this.screen = 'title';
    this.stageMounted = false;
    this.currentBgUrl = '';
    this.spriteNodes.clear();
    this.render();
  }

  /**
   * 依稱呼階段為說話者與內文中的人名／暱稱著色
   */
  formatRichAddressHtml(rawText, { isSpeaker = false, speakerCharId = null } = {}) {
    const formatted = this.engine.getFormattedText(rawText || '');
    let html = escapeHtml(formatted);
    const st = this.engine.state;
    const { fullName, nickname } = st.protagonist;

    // 說話者本身若對應主要角色，依其對主角的稱呼階段上色
    if (isSpeaker && speakerCharId && st.characters[speakerCharId]) {
      const stage = st.characters[speakerCharId].address;
      return `<span class="addr-text-${stage}">${html}</span>`;
    }
    if (isSpeaker && formatted === fullName) {
      return `<span class="addr-text-full">${html}</span>`;
    }

    // 內文人名著色：主角暱稱（粉金）、主角全名（灰藍）、其他已登場角色姓名（依其稱呼階段）
    if (nickname && nickname !== fullName) {
      const escNick = escapeHtml(nickname);
      html = html.replaceAll(escNick, `<span class="addr-text-nickname">${escNick}</span>`);
    }
    if (fullName) {
      const escFull = escapeHtml(fullName);
      html = html.replaceAll(escFull, `<span class="addr-text-full">${escFull}</span>`);
    }
    for (const c of CHARACTERS) {
      const escChar = escapeHtml(c.name);
      if (html.includes(escChar)) {
        const stage = st.characters[c.id]?.address || c.initialAddress;
        html = html.replaceAll(escChar, `<span class="addr-text-${stage}">${escChar}</span>`);
      }
    }
    return html;
  }

  bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      if (this.lightbox) {
        if (e.key === 'Escape') {
          this.lightbox = null;
          this.renderModalOnly();
        }
        return;
      }
      if (this.activeModal) {
        if (e.key === 'Escape') {
          this.activeModal = null;
          this.renderModalOnly();
        }
        return;
      }
      if (this.screen !== 'game') return;
      if (this.dialogHidden && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) {
        e.preventDefault();
        this.dialogHidden = false;
        this.render();
        return;
      }
      const node = this.engine.getCurrentNode();
      if (node?.inputName && !this.engine.state.flags[`named_${node.id}`]) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.handleAdvance();
      }
    });

    if (typeof window !== 'undefined' && window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          setTimeout(() => {
            active.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }, 60);
        }
      });
    }
  }

  handleAdvance() {
    if (this.engine.audio) this.engine.audio.unlock();
    this.engine.advance();
  }

  toggleAutoPlay() {
    if (this.engine.audio) this.engine.audio.unlock();
    this.autoPlaying = !this.autoPlaying;
    if (this.autoTimer) {
      clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    if (this.autoPlaying) {
      this.scheduleAutoStep();
    }
    this.render();
  }

  scheduleAutoStep() {
    if (!this.autoPlaying) return;
    const delay = this.engine.state.settings.autoSpeed || AUTO_SPEED_PRESETS.medium;
    this.autoTimer = setTimeout(() => {
      if (!this.autoPlaying) return;
      const res = this.engine.advance();
      if (!res.moved) {
        this.autoPlaying = false;
        this.render();
        return;
      }
      this.scheduleAutoStep();
    }, delay);
  }

  handleSkip() {
    if (this.engine.audio) this.engine.audio.unlock();
    this.autoPlaying = false;
    this.engine.skipUntilStop();
  }

  isFullscreenActive() {
    return Boolean(
      document.fullscreenElement ||
        document.webkitFullscreenElement ||
        this.pseudoFullscreen
    );
  }

  toggleFullscreen() {
    const doc = document;
    const el = doc.documentElement;
    const nativeActive = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

    if (nativeActive) {
      const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (exit) Promise.resolve(exit.call(doc)).catch(() => {});
      this.pseudoFullscreen = false;
      this.fullscreenNotice = null;
      this.render();
      return;
    }

    if (this.pseudoFullscreen) {
      this.pseudoFullscreen = false;
      this.fullscreenNotice = null;
      this.render();
      return;
    }

    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      Promise.resolve(req.call(el))
        .then(() => {
          this.fullscreenNotice = null;
          this.render();
        })
        .catch(() => {
          this.pseudoFullscreen = true;
          this.fullscreenNotice =
            '此瀏覽器（如 iPhone Safari）不支援網頁直接全螢幕隱藏網址列。請點選瀏覽器「分享」→「加入主畫面」，從主畫面開啟即可全螢幕遊玩。';
          this.render();
        });
    } else {
      this.pseudoFullscreen = true;
      this.fullscreenNotice =
        '此瀏覽器（如 iPhone Safari）不支援網頁直接全螢幕隱藏網址列。請點選瀏覽器「分享」→「加入主畫面」，從主畫面開啟即可全螢幕遊玩。';
      this.render();
    }
  }

  tryCollapseBrowserBar() {
    try {
      document.documentElement.style.minHeight = 'calc(100vh + 2px)';
      setTimeout(() => {
        window.scrollTo(0, 1);
        setTimeout(() => {
          document.documentElement.style.minHeight = '';
        }, 180);
      }, 40);
    } catch {
      // ignore
    }
  }

  render() {
    if (this.screen === 'title') {
      this.renderTitleScreen();
      return;
    }

    if (!this.stageMounted) {
      this.mountGameStage();
    }
    this.updateGameStage();
  }

  renderTitleScreen() {
    const slots = this.engine.saveManager.listSlots();
    const latestSave = slots.find((s) => s.record !== null);
    const maxPt = this.engine.meta.maxPlaythrough || 1;
    const unlockedCount = (this.engine.meta.unlockedEndings || []).length;
    const bgUrl = BG_ASSETS.school_gate_fair;

    const isLatestCompleted = Boolean(
      latestSave?.record?.summary?.isChapterEnd && latestSave?.record?.summary?.chapter === '第一章'
    );

    this.root.innerHTML = `
      <div class="title-screen" style="background-image: url('${bgUrl}')">
        <div class="orientation-banner">📱 請旋轉手機橫向遊玩，畫面與選項更完整</div>
        <div class="title-card">
          <div class="title-hero">
            <img class="title-hero-img" src="${CG_ASSETS.prologue_club_fair}" alt="迎新社團博覽會主視覺" />
            <span class="title-hero-badge">17歲・迎新社團博覽會</span>
          </div>
          <div class="title-content">
            <div class="title-kicker">水彩繪本風倒敘視覺小說試玩版</div>
            <h1 class="title-main">${escapeHtml(GAME_TITLE)}</h1>
            <p class="title-sub">
              四十一歲一事無成的男人，經過高中校門口「迎新社團博覽會」。<br/>
              十七歲的每一次選擇，都會悄悄改寫二十四年後的現實。
            </p>
            <div class="title-actions">
              <button class="title-btn primary" data-title-action="start-new">
                ${maxPt >= 2 ? `開始第 ${maxPt} 輪（全選項預覽已解鎖）` : '開始新遊戲（第 1 輪）'}
              </button>
              <button class="title-btn" data-title-action="continue" ${!latestSave ? 'disabled' : ''}>
                ${
                  latestSave
                    ? isLatestCompleted
                      ? `檢視上次結尾（${escapeHtml(latestSave.record.summary.completedEnding || '第一章完')}）`
                      : `繼續遊戲（${escapeHtml(latestSave.record.summary.chapter)} · ${escapeHtml(latestSave.record.summary.scene)}）`
                    : '繼續遊戲（尚無存檔）'
                }
              </button>
              <button class="title-btn" data-title-action="open-save">讀取存檔 / 輸入進度編碼</button>
              <button class="title-btn" data-title-action="open-gallery">結尾與 CG 鑑賞（已收集 ${unlockedCount}/5）</button>
              <button class="title-btn" data-title-action="open-settings">遊戲設定</button>
              <button class="title-btn" data-title-action="toggle-fullscreen">${this.isFullscreenActive() ? '退出全螢幕' : '全螢幕／加入主畫面'}</button>
            </div>
            ${this.fullscreenNotice ? `<div class="fullscreen-notice">${escapeHtml(this.fullscreenNotice)}</div>` : ''}
            ${this.renderVersionHtml()}
          </div>
        </div>
        <div id="modal-slot"></div>
      </div>
    `;

    this.root.querySelectorAll('[data-title-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.engine.audio) this.engine.audio.unlock();
        const act = btn.getAttribute('data-title-action');
        if (act === 'start-new') {
          this.engine.startNewPlaythrough({ playthrough: maxPt >= 2 ? maxPt : 1 });
          this.enterGame();
        }
        if (act === 'continue' && latestSave) {
          this.engine.loadFromSlot(latestSave.slotId);
          this.enterGame();
        }
        if (act === 'open-save') {
          this.saveMessage = null;
          this.pendingOverwriteSlot = null;
          this.activeModal = 'save';
          this.renderModalOnly();
        }
        if (act === 'open-gallery') {
          this.activeModal = 'gallery';
          this.renderModalOnly();
        }
        if (act === 'open-settings') {
          this.activeModal = 'settings';
          this.renderModalOnly();
        }
        if (act === 'toggle-fullscreen') {
          this.toggleFullscreen();
        }
      });
    });

    this.renderModalOnly();
  }

  mountGameStage() {
    this.root.innerHTML = `
      <div class="game-stage" id="game-stage">
        <div class="orientation-banner">📱 請旋轉手機橫向遊玩，畫面與選項更完整</div>
        <div class="bg-backdrop" id="bg-backdrop"></div>
        <div class="bg-layer active" id="bg-layer-a"></div>
        <div class="bg-layer" id="bg-layer-b"></div>
        <div class="cg-layer" id="cg-layer"></div>
        <div class="sprites-layer" id="sprites-layer"></div>

        <header class="top-toolbar" id="top-toolbar"></header>
        <div id="fullscreen-hint-slot"></div>
        <div class="overlay-slot" id="overlay-slot"></div>
        <section class="dialog-wrapper" id="dialog-wrapper"></section>
        <div id="restore-ui-slot"></div>
        <div id="modal-slot"></div>
      </div>
    `;
    this.stageMounted = true;
  }

  updateGameStage() {
    const stage = this.root.querySelector('#game-stage');
    if (!stage) return;

    const node = this.engine.getCurrentNode();
    const state = this.engine.state;
    const bar = this.engine.getDialogBarStatus();

    stage.className = `game-stage timeline-${node?.timeline || 'adult'} ${state.settings.reducedMotion ? 'reduced-motion' : ''} ${this.pseudoFullscreen ? 'immersive-fullscreen' : ''}`.trim();

    // 1. 雙層背景無閃爍預載淡入（先保持舊背景可見，待新背景載入完成後再疊加淡入，避免短暫全暗）
    const bgUrl = node?.bg ? BG_ASSETS[node.bg] : '';
    if (bgUrl && bgUrl !== this.currentBgUrl) {
      const firstInit = !this.currentBgUrl;
      this.currentBgUrl = bgUrl;
      const token = ++this.bgTransitionToken;
      const backdrop = stage.querySelector('#bg-backdrop');
      if (backdrop) backdrop.style.backgroundImage = `url('${bgUrl}')`;
      const layerA = stage.querySelector('#bg-layer-a');
      const layerB = stage.querySelector('#bg-layer-b');
      const nextSlot = this.activeBgSlot === 'a' ? 'b' : 'a';
      const incoming = nextSlot === 'a' ? layerA : layerB;
      const outgoing = nextSlot === 'a' ? layerB : layerA;
      this.activeBgSlot = nextSlot;

      const applyIncoming = () => {
        if (token !== this.bgTransitionToken) return;
        incoming.style.backgroundImage = `url('${bgUrl}')`;
        if (firstInit) {
          incoming.style.zIndex = '0';
          incoming.classList.add('active');
          outgoing.classList.remove('active');
          return;
        }
        incoming.style.zIndex = '1';
        outgoing.style.zIndex = '0';
        outgoing.classList.add('active');
        incoming.classList.remove('active');
        requestAnimationFrame(() => {
          if (token !== this.bgTransitionToken) return;
          incoming.classList.add('active');
          setTimeout(() => {
            if (token !== this.bgTransitionToken) return;
            outgoing.classList.remove('active');
            incoming.style.zIndex = '0';
          }, 680);
        });
      };

      if (typeof Image !== 'undefined') {
        const pre = new Image();
        pre.src = bgUrl;
        if (pre.complete) {
          applyIncoming();
        } else {
          pre.onload = applyIncoming;
          pre.onerror = applyIncoming;
        }
      } else {
        applyIncoming();
      }
    }

    // 2. CG 層與立繪層（結尾 CG 亦可搭配靠左立繪；其他無立繪 CG 節點則自然清空）
    const cgLayer = stage.querySelector('#cg-layer');
    const cgUrl = node?.cg ? CG_ASSETS[node.cg] : '';
    if (cgUrl) {
      cgLayer.style.backgroundImage = `url('${cgUrl}')`;
      cgLayer.className = `cg-layer active ${node.cg === 'reality_ripple' ? 'cg-reality-ripple' : ''}`.trim();
    } else {
      cgLayer.className = 'cg-layer';
    }
    this.updateSprites(stage.querySelector('#sprites-layer'), node?.sprites || [], false);

    // 4. 頂部工具列（含第一章星期指示）
    const toolbar = stage.querySelector('#top-toolbar');
    toolbar.innerHTML = `
      <div class="scene-badge">
        <span>${escapeHtml(node?.scene || '')}</span>
        ${bar.dayLabel ? `<span class="round-pill">${escapeHtml(bar.dayLabel)}</span>` : ''}
        <span class="round-pill">第 ${bar.playthrough} 輪${bar.playthrough >= 2 ? ' · 預覽' : ''}</span>
      </div>
      <div class="toolbar-actions">
        <button class="tool-btn" data-action="modal-status">狀態(7人)</button>
        <button class="tool-btn" data-action="modal-save">存檔/編碼</button>
        <button class="tool-btn" data-action="modal-log">回顧</button>
        <button class="tool-btn ${this.autoPlaying ? 'active' : ''}" data-action="toggle-auto">自動</button>
        <button class="tool-btn" data-action="skip">快轉跳過</button>
        <button class="tool-btn" data-action="modal-settings">設定</button>
        <button class="tool-btn ${this.isFullscreenActive() ? 'active' : ''}" data-action="toggle-fullscreen">${this.isFullscreenActive() ? '退全螢幕' : '全螢幕'}</button>
        <button class="tool-btn" data-action="go-title">標題</button>
      </div>
    `;

    // 5. 中央選擇／命名／Hub（多行對話於最後一行才顯示選擇／命名面板）
    const lineInfo = this.engine.getCurrentLineInfo();
    const needsNameInput = Boolean(lineInfo.isLastLine && node?.inputName && !state.flags[`named_${node.id}`]);
    const choices = lineInfo.isLastLine ? this.engine.getChoicesForCurrentNode() : [];
    const hubOptions = lineInfo.isLastLine ? this.engine.getHubOptionsForCurrentNode() : [];
    const hasOverlay = Boolean(needsNameInput || choices.length || hubOptions.length);
    stage.className = `game-stage timeline-${node?.timeline || 'adult'} ${state.settings.reducedMotion ? 'reduced-motion' : ''} ${this.pseudoFullscreen ? 'immersive-fullscreen' : ''} ${hasOverlay ? 'has-overlay' : ''}`.trim();

    const fsSlot = stage.querySelector('#fullscreen-hint-slot');
    if (fsSlot) {
      fsSlot.innerHTML = this.fullscreenNotice
        ? `<div class="fullscreen-hint-toast">
            <span>${escapeHtml(this.fullscreenNotice)}</span>
            <button class="btn-secondary" data-action="dismiss-fs-notice">知道了</button>
          </div>`
        : '';
    }

    const overlaySlot = stage.querySelector('#overlay-slot');
    overlaySlot.className = `overlay-slot ${needsNameInput ? 'name-input-mode' : ''}`.trim();
    overlaySlot.innerHTML = this.renderCenterOverlay({ node, needsNameInput, choices, hubOptions });

    // 6. 對話框（含稱呼內文著色與隱藏對話框按鈕；輸入姓名時隱藏對話框）
    const speakerHtml = this.formatRichAddressHtml(node?.speaker || '', {
      isSpeaker: true,
      speakerCharId: node?.focusChar || null,
    });
    const textHtml = this.formatRichAddressHtml(lineInfo.text || '');
    const dialogWrapper = stage.querySelector('#dialog-wrapper');
    dialogWrapper.className = `dialog-wrapper ${this.dialogHidden ? 'ui-hidden' : ''} ${needsNameInput ? 'hidden-for-overlay' : ''}`.trim();
    dialogWrapper.innerHTML = `
      ${
        this.engine.lastFeedback.length
          ? `<div class="feedback-strip">
              ${this.engine.lastFeedback
                .map(
                  (fb) =>
                    `<span class="feedback-chip kind-${fb.kind || 'stat'} ${fb.stage ? `stage-${fb.stage}` : ''}">${escapeHtml(fb.label)}</span>`
                )
                .join('')}
            </div>`
          : ''
      }
      <div class="dialog-box" data-action="advance">
        <div class="dialog-header">
          <div class="speaker-name">${speakerHtml}</div>
          <div class="status-bar-inline">
            ${
              bar.character
                ? `<span class="stat-pill">${escapeHtml(bar.character.name)}｜好感 ${bar.character.affection}/10　理解 ${bar.character.understanding}/10</span>
                   <span class="addr-badge ${bar.character.address.cssClass}">稱呼：${escapeHtml(bar.character.address.label)}</span>`
                : `<span class="stat-pill">主線敘事</span>`
            }
            <span class="stat-pill">勇氣 ${bar.courage}/20</span>
          </div>
        </div>
        <div class="dialog-text">${textHtml}</div>
        <div class="dialog-footer">
          ${this.renderVersionHtml()}
          <div class="slot-actions">
            <button class="btn-secondary" style="padding:4px 10px; font-size:12px;" data-action="hide-dialog">隱藏對話框</button>
            ${
              !lineInfo.isLastLine || (!choices.length && !hubOptions.length && !needsNameInput && !node?.chapterEnd)
                ? `<button class="next-btn" data-action="advance">繼續 ▶${lineInfo.total > 1 ? ` (${lineInfo.index + 1}/${lineInfo.total})` : ''}</button>`
                : `<span style="align-self:center;">${node?.chapterEnd ? '章節已結束' : '請完成選擇'}</span>`
            }
          </div>
        </div>
      </div>
    `;

    const restoreSlot = stage.querySelector('#restore-ui-slot');
    restoreSlot.innerHTML = this.dialogHidden
      ? `<button class="restore-ui-pill" data-action="show-dialog">顯示對話框</button>`
      : '';

    this.bindStageEvents();
    this.renderModalOnly();
  }

  updateSprites(container, targetSprites, immediateClear = false) {
    if (!container) return;
    if (immediateClear) {
      this.spriteNodes.clear();
      container.innerHTML = '';
      return;
    }

    const nextKeys = new Set(targetSprites.map((s) => s.char));
    for (const [charKey, imgEl] of this.spriteNodes.entries()) {
      if (!nextKeys.has(charKey)) {
        this.spriteNodes.delete(charKey);
        imgEl.classList.add('leaving');
        const tid = setTimeout(() => {
          this.leavingTimers.delete(charKey);
          if (imgEl.parentNode === container) container.removeChild(imgEl);
        }, 360);
        this.leavingTimers.set(charKey, tid);
      }
    }

    for (const sp of targetSprites) {
      const url = CHAR_ASSETS[sp.char]?.[sp.expr];
      if (!url) continue;
      if (this.leavingTimers.has(sp.char)) {
        clearTimeout(this.leavingTimers.get(sp.char));
        this.leavingTimers.delete(sp.char);
      }
      const posClass = `sprite-pos-${sp.pos || 'center'}`;
      const extraClass = getSpriteExtraClass(sp);
      let imgEl = this.spriteNodes.get(sp.char);

      if (!imgEl) {
        imgEl = document.createElement('img');
        imgEl.className = `sprite-item ${posClass} ${extraClass} entering`.trim();
        imgEl.alt = sp.char;
        imgEl.src = url;
        container.appendChild(imgEl);
        this.spriteNodes.set(sp.char, imgEl);
        const reveal = () => {
          requestAnimationFrame(() => {
            imgEl.classList.remove('entering');
          });
        };
        if (imgEl.complete && imgEl.naturalWidth > 0) {
          requestAnimationFrame(reveal);
        } else {
          imgEl.addEventListener('load', reveal, { once: true });
          imgEl.addEventListener('error', reveal, { once: true });
          setTimeout(reveal, 250);
        }
      } else {
        if (!imgEl.src.endsWith(url)) {
          imgEl.src = url;
        }
        imgEl.className = `sprite-item ${posClass} ${extraClass}`.trim();
      }
    }
  }

  renderCenterOverlay({ node, needsNameInput, choices, hubOptions }) {
    if (needsNameInput) {
      return `
        <div class="overlay-choices name-input-card">
          <div class="choices-prompt">主管正在叫你的名字，請輸入主角姓名與暱稱（若留空將自動套用預設值）</div>
          <div class="input-group">
            <label for="input-fullname">姓名</label>
            <input id="input-fullname" type="text" maxlength="10" value="" autocomplete="off" enterkeyhint="next" placeholder="留空將使用預設姓名" />
          </div>
          <div class="input-group">
            <label for="input-nickname">暱稱</label>
            <input id="input-nickname" type="text" maxlength="8" value="" autocomplete="off" enterkeyhint="done" placeholder="留空將使用預設暱稱" />
          </div>
          <button class="btn-primary" data-action="submit-name">確認並繼續</button>
        </div>
      `;
    }

    if (hubOptions.length) {
      const allDone = hubOptions.every((opt) => opt.completed);
      const useGrid = hubOptions.length >= 4;
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">${escapeHtml(allDone ? '五個社團皆已體驗完畢，請點擊下方按鈕繼續劇情' : node.hub.prompt)}</div>
          ${useGrid ? `<div class="scroll-hint-bar">可上下滑動檢視全部 ${hubOptions.length} 個社團選項</div>` : ''}
          <div class="${useGrid ? 'choices-grid-2col' : ''}" style="${useGrid ? '' : 'display:flex;flex-direction:column;gap:8px;'}">
            ${hubOptions
              .map(
                (opt) => `
                  <button class="choice-btn" data-hub-key="${escapeHtml(opt.key)}" ${opt.completed ? 'disabled' : ''}>
                    <span>${escapeHtml(opt.label)}</span>
                    <span class="preview-tag">${opt.completed ? '已完成' : '前往'}</span>
                  </button>
                `
              )
              .join('')}
          </div>
          ${
            allDone
              ? `<button class="btn-primary" style="margin-top:6px; padding:11px 16px; font-size:15px;" data-action="advance">全部完成，進入後續劇情 ▶</button>`
              : ''
          }
        </div>
      `;
    }

    if (choices.length) {
      const pt = this.engine.state.playthrough || 1;
      const useGrid = choices.length >= 4;
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">請選擇（${pt >= 2 ? '第 2 輪起：已顯示數值影響預覽' : '第 1 輪：選後顯示數值變化'}）</div>
          ${useGrid ? `<div class="scroll-hint-bar">可上下滑動檢視全部 ${choices.length} 個選項</div>` : ''}
          <div class="${useGrid ? 'choices-grid-2col' : ''}" style="${useGrid ? '' : 'display:flex;flex-direction:column;gap:8px;'}">
            ${choices
              .map(
                (ch) => `
                  <button class="choice-btn" data-choice-id="${escapeHtml(ch.id)}">
                    <span>${escapeHtml(ch.displayText)}</span>
                    ${
                      ch.previewTags.length
                        ? `<span class="preview-tags">${ch.previewTags
                            .map((t) => `<span class="preview-tag">${escapeHtml(t)}</span>`)
                            .join('')}</span>`
                        : ''
                    }
                  </button>
                `
              )
              .join('')}
          </div>
        </div>
      `;
    }

    if (node?.chapterEnd) {
      const unlockedCount = (this.engine.meta.unlockedEndings || []).length;
      const endingTitle = this.engine.state.completedEnding || node.chapterEnd.title;
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">${escapeHtml(node.chapterEnd.title)}</div>
          <p style="font-size:14px; line-height:1.6;">
            ${escapeHtml(node.chapterEnd.summary)}<br/>
            ${
              node.chapterEnd.chapter === 'chapter1'
                ? `<strong>本次達成：${escapeHtml(endingTitle)}（已收集 ${unlockedCount}/5 社團結尾）</strong>`
                : ''
            }
          </p>
          <div class="slot-actions">
            ${
              node.chapterEnd.nextChapterStart
                ? `<button class="btn-primary" data-action="next-chapter">進入第一章</button>`
                : `<button class="btn-primary" data-action="new-playthrough">開啟第 ${(this.engine.state.playthrough || 1) + 1} 輪（全選項數值預覽）</button>`
            }
            <button class="btn-secondary" data-action="modal-status">查看狀態頁</button>
            <button class="btn-secondary" data-action="modal-gallery">結尾與 CG 鑑賞</button>
            <button class="btn-secondary" data-action="modal-save">匯出進度編碼</button>
          </div>
        </div>
      `;
    }

    return '';
  }

  renderModalOnly() {
    const slot = this.root.querySelector('#modal-slot');
    if (!slot) return;
    if (!this.activeModal) {
      slot.innerHTML = '';
      return;
    }

    let title = '';
    let body = '';

    if (this.activeModal === 'status') {
      title = '角色狀態與現實改寫紀錄（7 位主要角色）';
      const st = this.engine.state;
      const bar = this.engine.getDialogBarStatus();
      const visitText = st.visitOrder.length
        ? st.visitOrder.map((k) => CLUB_NAME_MAP[k] || k).join(' → ')
        : '尚未參觀';
      const expText = st.experienceOrder.length
        ? st.experienceOrder.map((k) => CLUB_NAME_MAP[k] || k).join(' → ')
        : '尚未體驗';

      body = `
        <div class="stat-pill">
          主角：${escapeHtml(st.protagonist.fullName)}（暱稱：${escapeHtml(st.protagonist.nickname)}）｜
          勇氣：<strong>${st.courage}/20</strong>｜
          第 ${st.playthrough} 輪｜
          ${bar.dayLabel ? `進度：<strong>${escapeHtml(bar.dayLabel)}</strong>｜` : ''}
          選社：<strong>${escapeHtml(st.selectedClub || '尚未決定')}</strong>｜
          週六優先解釋：<strong>${escapeHtml(st.saturdayExplainedTo || '尚未發生')}</strong>
        </div>
        <div class="char-grid">
          ${CHARACTERS.map((c) => {
            const isMet = st.metCharacters.includes(c.id);
            if (!isMet) {
              return `
                <div class="char-card">
                  <div class="char-portrait" style="display:flex;align-items:center;justify-content:center;color:#9a928a;font-weight:700;">？</div>
                  <div class="char-card-body">
                    <div class="char-card-head">
                      <strong>？？？</strong>
                      <span class="addr-badge addr-senior">尚未登場</span>
                    </div>
                    <div class="char-meta">推進劇情遇見此角色後將解鎖資料。</div>
                  </div>
                </div>
              `;
            }
            const cs = st.characters[c.id];
            const addr = ADDRESS_STAGES[cs.address];
            const portrait = CHAR_ASSETS[c.id]?.normal || '';
            return `
              <div class="char-card clickable-card" data-zoom-char="${c.id}" title="點擊放大檢視角色資料">
                <img class="char-portrait" src="${portrait}" alt="${escapeHtml(c.name)}" />
                <div class="char-card-body">
                  <div class="char-card-head">
                    <strong>${escapeHtml(c.name)}</strong>
                    <span class="addr-badge ${addr.cssClass}">稱呼：${escapeHtml(addr.label)}</span>
                  </div>
                  <div class="char-meta">${escapeHtml(c.grade)} · ${escapeHtml(c.classNo)} · ${escapeHtml(c.club)}</div>
                  <div>好感：<strong>${cs.affection}/10</strong>　理解：<strong>${cs.understanding}/10</strong></div>
                  <div class="char-meta">${escapeHtml(c.trait)}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <div>
          <strong>現實改寫層級（L1～L5）</strong>
          <div class="char-meta">
            ${
              st.rewrites.length
                ? st.rewrites.map((r) => `【${r.level}】${escapeHtml(r.title)}：${escapeHtml(r.detail)}`).join('<br/>')
                : '尚未觸發任何現實改寫。'
            }
          </div>
        </div>
        <div>
          <strong>已收集現實種子（${st.realitySeeds.length}）</strong>
          <div class="char-meta">
            ${
              st.realitySeeds.length
                ? st.realitySeeds.map((s) => `• ${escapeHtml(s.label)}（${escapeHtml(s.desc)}）`).join('<br/>')
                : '尚未收集現實種子。'
            }
          </div>
        </div>
        <div class="char-meta">
          序章五攤參觀順序：${escapeHtml(visitText)}<br/>
          第一章體驗順序：${escapeHtml(expText)}
        </div>
      `;
    } else if (this.activeModal === 'save') {
      title = '存檔、讀檔與進度編碼';
      const slots = this.engine.saveManager.listSlots();
      const isPlaying = this.screen === 'game';
      const exported = isPlaying ? this.engine.exportCode() : '';
      body = `
        <div class="char-meta">提醒：存檔保存在瀏覽器本機，清除瀏覽器資料可能遺失；建議複製單行進度編碼備份（含姓名與暱稱，請勿公開分享）。</div>
        ${this.saveMessage ? `<div class="${this.saveMessage.ok ? 'ok-msg' : 'error-msg'}">${escapeHtml(this.saveMessage.text)}</div>` : ''}
        ${
          this.pendingOverwriteSlot
            ? `<div class="log-item log-choice" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span>確定要覆寫「${escapeHtml(this.pendingOverwriteSlot.label)}」的現有存檔嗎？</span>
                <div class="slot-actions">
                  <button class="btn-primary" data-action="confirm-overwrite">確定覆寫</button>
                  <button class="btn-secondary" data-action="cancel-overwrite">取消</button>
                </div>
              </div>`
            : ''
        }
        <div class="slot-list">
          ${slots
            .map((sl) => {
              const s = sl.record?.summary;
              return `
                <div class="slot-card">
                  <strong>${escapeHtml(sl.label)}</strong>
                  <div class="char-meta">
                    ${
                      s
                        ? `${escapeHtml(s.chapter)} · ${escapeHtml(s.scene)}<br/>第 ${s.playthrough} 輪｜勇氣 ${s.courage}｜改寫 ${escapeHtml(s.highestRewrite)}`
                        : '空白欄位'
                    }
                  </div>
                  <div class="slot-actions">
                    ${
                      sl.slotId !== 'auto' && isPlaying
                        ? `<button class="btn-primary" data-save-slot="${sl.slotId}" data-has-data="${s ? '1' : '0'}">存入</button>`
                        : ''
                    }
                    <button class="btn-secondary" data-load-slot="${sl.slotId}" ${!s ? 'disabled' : ''}>讀取</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        ${
          isPlaying
            ? `<div class="input-group">
                <strong>匯出目前進度編碼（單行精簡版，${exported.length} 字元）</strong>
                <input type="text" class="code-singleline" id="export-code-box" readonly value="${escapeHtml(exported)}" />
                <div class="slot-actions">
                  <button class="btn-primary" data-action="copy-code">複製進度編碼</button>
                </div>
              </div>`
            : `<div class="char-meta">（進入遊戲開始遊玩後，可於此匯出目前進度編碼。）</div>`
        }
        <div class="input-group">
          <strong>輸入進度編碼讀取（檢查碼錯誤時不覆蓋現有存檔）</strong>
          <input type="text" class="code-singleline" id="import-code-box" placeholder="請貼上 AGN41... 進度編碼" />
          <div class="slot-actions">
            <button class="btn-primary" data-action="import-code">驗證並讀取編碼</button>
          </div>
        </div>
      `;
    } else if (this.activeModal === 'log') {
      title = '對話與選擇回顧（唯讀）';
      const logs =
        this.logOrder === 'asc' ? [...this.engine.state.logs] : [...this.engine.state.logs].reverse();
      const orderBtn = `<div class="slot-actions"><button class="btn-secondary" data-action="toggle-log-order">目前：${this.logOrder === 'asc' ? '時間正序（點此切換倒序）' : '最新在前（點此切換正序）'}</button></div>`;
      body =
        orderBtn +
        (logs.length
          ? logs
              .map((item) => {
                if (item.type === 'choice') {
                  return `<div class="log-item log-choice"><strong>【選擇】</strong>${escapeHtml(item.text)} ${item.changes?.length ? `（${escapeHtml(item.changes.join('、'))}）` : ''}</div>`;
                }
                if (item.type === 'address') {
                  return `<div class="log-item log-address"><strong>【稱呼${escapeHtml(item.directionLabel)}】</strong>${escapeHtml(item.message)}</div>`;
                }
                if (item.type === 'rewrite') {
                  return `<div class="log-item log-rewrite"><strong>【${escapeHtml(item.title)}】</strong>${escapeHtml(item.detail)}</div>`;
                }
                if (item.type === 'system') {
                  return `<div class="log-item"><strong>【系統】</strong>${escapeHtml(item.text)}</div>`;
                }
                return `<div class="log-item"><strong>${escapeHtml(item.speaker)}：</strong>${this.formatRichAddressHtml(item.text)}</div>`;
              })
              .join('')
          : '<div class="char-meta">尚無對話紀錄。</div>');
    } else if (this.activeModal === 'gallery') {
      const unlockedEndings = this.engine.meta.unlockedEndings || [];
      const unlockedCgs = this.engine.meta.unlockedCgs || [];
      title = `結尾收集（${unlockedEndings.length}/5）與 CG 鑑賞（${unlockedCgs.length}/8）`;
      body = `
        <div>
          <strong>第一章五社團結尾收集進度</strong>
          <div class="slot-actions" style="margin-top:6px;">
            ${CLUB_LIST.map((cl) => {
              const got = unlockedEndings.includes(cl.name);
              return `<span class="stat-pill" style="${got ? 'background:#fef3c7;border-color:#d97706;' : 'opacity:0.6;'}">${got ? '★ ' : '☆ '}${escapeHtml(cl.name)}</span>`;
            }).join('')}
          </div>
        </div>
        <div class="gallery-grid">
          ${CG_GALLERY_LIST.map((cg) => {
            const got = unlockedCgs.includes(cg.key);
            return `
              <div class="gallery-card ${got ? 'clickable-card' : ''}" ${got ? `data-zoom-cg="${cg.key}" title="點擊放大檢視 CG"` : ''}>
                ${
                  got
                    ? `<img class="gallery-thumb" src="${CG_ASSETS[cg.key]}" alt="${escapeHtml(cg.title)}" />`
                    : `<div class="gallery-locked">尚未解鎖</div>`
                }
                <div class="gallery-caption">${escapeHtml(cg.title)}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (this.activeModal === 'settings') {
      title = '遊戲設定與周目控制';
      const set = this.engine.state.settings;
      body = `
        <div class="input-group">
          <label>BGM 音量（${Math.round(set.bgmVolume * 100)}%）</label>
          <input type="range" min="0" max="1" step="0.05" value="${set.bgmVolume}" data-setting="bgmVolume" />
        </div>
        <div class="input-group">
          <label>音效音量（${Math.round(set.sfxVolume * 100)}%）</label>
          <input type="range" min="0" max="1" step="0.05" value="${set.sfxVolume}" data-setting="sfxVolume" />
        </div>
        <div class="input-group">
          <label>環境聲音量（${Math.round(set.ambientVolume * 100)}%）</label>
          <input type="range" min="0" max="1" step="0.05" value="${set.ambientVolume}" data-setting="ambientVolume" />
        </div>
        <div class="input-group">
          <label>自動播放速度</label>
          <div class="slot-actions">
            <button class="${set.autoSpeed === AUTO_SPEED_PRESETS.slow ? 'btn-primary' : 'btn-secondary'}" data-auto-speed="slow">慢</button>
            <button class="${set.autoSpeed === AUTO_SPEED_PRESETS.medium ? 'btn-primary' : 'btn-secondary'}" data-auto-speed="medium">中</button>
            <button class="${set.autoSpeed === AUTO_SPEED_PRESETS.fast ? 'btn-primary' : 'btn-secondary'}" data-auto-speed="fast">快</button>
          </div>
        </div>
        <div class="slot-actions">
          <button class="btn-secondary" data-action="toggle-mute">${set.muted ? '取消靜音' : '全部靜音'}</button>
          <button class="btn-secondary" data-action="toggle-motion">${set.reducedMotion ? '減少動態：開啟' : '減少動態：關閉'}</button>
        </div>
        <hr style="border:none; border-top:1px dashed rgba(140,118,96,0.3)" />
        <div class="slot-actions">
          <button class="btn-primary" data-action="new-playthrough">開啟第 2 輪體驗（測試全選項預覽）</button>
        </div>
        ${this.renderVersionHtml({ prefix: '版本編號：', className: 'char-meta' })}
      `;
    }

    slot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-card">
          <div class="modal-head">
            <h2>${escapeHtml(title)}</h2>
            <button class="close-btn" data-action="close-modal">關閉</button>
          </div>
          <div class="modal-body">${body}</div>
        </div>
      </div>
      ${this.renderLightboxHtml()}
    `;

    this.bindModalEvents(slot);
  }

  renderLightboxHtml() {
    if (!this.lightbox) return '';
    if (this.lightbox.type === 'cg') {
      const meta = CG_GALLERY_LIST.find((g) => g.key === this.lightbox.key);
      const url = CG_ASSETS[this.lightbox.key];
      if (!url) return '';
      return `
        <div class="lightbox-backdrop" data-action="close-lightbox">
          <div class="lightbox-cg-card" data-stop-prop="1">
            <img class="lightbox-cg-img" src="${url}" alt="${escapeHtml(meta?.title || '')}" />
            <div class="lightbox-cg-foot">
              <strong>${escapeHtml(meta?.title || '')}</strong>
              <button class="close-btn" data-action="close-lightbox-btn">關閉放大</button>
            </div>
          </div>
        </div>
      `;
    }
    if (this.lightbox.type === 'char') {
      const c = CHARACTERS.find((x) => x.id === this.lightbox.charId);
      const cs = this.engine.state.characters[this.lightbox.charId];
      if (!c || !cs) return '';
      const addr = ADDRESS_STAGES[cs.address];
      const portrait = CHAR_ASSETS[c.id]?.normal || '';
      return `
        <div class="lightbox-backdrop" data-action="close-lightbox">
          <div class="lightbox-char-card" data-stop-prop="1">
            <img class="lightbox-char-img" src="${portrait}" alt="${escapeHtml(c.name)}" />
            <div class="lightbox-char-info">
              <div class="char-card-head">
                <strong style="font-size:20px;">${escapeHtml(c.name)}</strong>
                <span class="addr-badge ${addr.cssClass}">稱呼：${escapeHtml(addr.label)}</span>
              </div>
              <div class="char-meta" style="font-size:13px;">${escapeHtml(c.grade)} · ${escapeHtml(c.classNo)} · ${escapeHtml(c.club)}</div>
              <div class="char-meta" style="font-size:13px;">服裝：${escapeHtml(c.uniform)}</div>
              <div>好感：<strong>${cs.affection}/10</strong>　理解：<strong>${cs.understanding}/10</strong></div>
              <p>${escapeHtml(c.trait)}</p>
              <div>
                <button class="close-btn" data-action="close-lightbox-btn">關閉放大</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }
    return '';
  }

  bindModalEvents(slot) {
    slot.querySelectorAll('[data-stop-prop]').forEach((el) => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });

    slot.querySelectorAll('[data-zoom-cg]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.lightbox = { type: 'cg', key: el.getAttribute('data-zoom-cg') };
        this.renderModalOnly();
      });
    });

    slot.querySelectorAll('[data-zoom-char]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.lightbox = { type: 'char', charId: el.getAttribute('data-zoom-char') };
        this.renderModalOnly();
      });
    });

    slot.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.getAttribute('data-action');
        if (action === 'close-modal-backdrop' && e.target !== el) return;
        e.stopPropagation();

        if (action === 'close-lightbox' || action === 'close-lightbox-btn') {
          this.lightbox = null;
          this.renderModalOnly();
        }
        if (action === 'close-modal' || action === 'close-modal-backdrop') {
          this.activeModal = null;
          this.lightbox = null;
          this.pendingOverwriteSlot = null;
          this.renderModalOnly();
        }
        if (action === 'toggle-log-order') {
          this.logOrder = this.logOrder === 'asc' ? 'desc' : 'asc';
          this.renderModalOnly();
        }
        if (action === 'copy-code') {
          const box = slot.querySelector('#export-code-box');
          if (box && navigator.clipboard) {
            navigator.clipboard.writeText(box.value).catch(() => {});
          }
          this.saveMessage = { ok: true, text: '已複製進度編碼至剪貼簿！' };
          this.renderModalOnly();
        }
        if (action === 'import-code') {
          const val = slot.querySelector('#import-code-box')?.value || '';
          const res = this.engine.importCode(val);
          if (res.ok) {
            this.activeModal = null;
            this.enterGame();
          } else {
            this.saveMessage = { ok: false, text: res.error };
            this.renderModalOnly();
          }
        }
        if (action === 'confirm-overwrite' && this.pendingOverwriteSlot) {
          const sid = this.pendingOverwriteSlot.slotId;
          this.engine.saveManual(sid);
          this.pendingOverwriteSlot = null;
          this.saveMessage = { ok: true, text: `已覆寫並儲存至 ${sid}！` };
          this.renderModalOnly();
        }
        if (action === 'cancel-overwrite') {
          this.pendingOverwriteSlot = null;
          this.renderModalOnly();
        }
        if (action === 'toggle-mute') {
          this.engine.updateSettings({ muted: !this.engine.state.settings.muted });
        }
        if (action === 'toggle-motion') {
          this.engine.updateSettings({ reducedMotion: !this.engine.state.settings.reducedMotion });
        }
        if (action === 'new-playthrough') {
          this.activeModal = null;
          this.engine.startNewPlaythrough({ playthrough: 2 });
          this.enterGame();
        }
      });
    });

    slot.querySelectorAll('[data-auto-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-auto-speed');
        this.engine.updateSettings({ autoSpeed: AUTO_SPEED_PRESETS[preset] });
      });
    });

    slot.querySelectorAll('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.getAttribute('data-save-slot');
        const hasData = btn.getAttribute('data-has-data') === '1';
        if (hasData) {
          this.pendingOverwriteSlot = {
            slotId,
            label: `手動存檔 ${slotId.replace('slot', '')}`,
          };
          this.renderModalOnly();
          return;
        }
        this.engine.saveManual(slotId);
        this.saveMessage = { ok: true, text: `已儲存至 ${slotId}！` };
        this.renderModalOnly();
      });
    });

    slot.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.getAttribute('data-load-slot');
        const res = this.engine.loadFromSlot(slotId);
        if (res.ok) {
          this.activeModal = null;
          this.enterGame();
        } else {
          this.saveMessage = { ok: false, text: res.error };
          this.renderModalOnly();
        }
      });
    });

    slot.querySelectorAll('[data-setting]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.getAttribute('data-setting');
        this.engine.updateSettings({ [key]: Number(inp.value) });
      });
    });
  }

  bindStageEvents() {
    this.root
      .querySelectorAll('#top-toolbar [data-action], #fullscreen-hint-slot [data-action], #overlay-slot [data-action], #dialog-wrapper [data-action], #restore-ui-slot [data-action]')
      .forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const action = el.getAttribute('data-action');
          if (action === 'dismiss-fs-notice') {
            this.fullscreenNotice = null;
            this.render();
          }
          if (action === 'advance') this.handleAdvance();
          if (action === 'toggle-auto') this.toggleAutoPlay();
          if (action === 'skip') this.handleSkip();
          if (action === 'toggle-fullscreen') this.toggleFullscreen();
          if (action === 'go-title') this.returnToTitle();
          if (action === 'hide-dialog') {
            this.dialogHidden = true;
            this.render();
          }
          if (action === 'show-dialog') {
            this.dialogHidden = false;
            this.render();
          }
          if (action === 'modal-status') {
            this.activeModal = 'status';
            this.renderModalOnly();
          }
          if (action === 'modal-save') {
            this.saveMessage = null;
            this.pendingOverwriteSlot = null;
            this.activeModal = 'save';
            this.renderModalOnly();
          }
          if (action === 'modal-log') {
            this.activeModal = 'log';
            this.renderModalOnly();
          }
          if (action === 'modal-gallery') {
            this.activeModal = 'gallery';
            this.renderModalOnly();
          }
          if (action === 'modal-settings') {
            this.activeModal = 'settings';
            this.renderModalOnly();
          }
          if (action === 'submit-name') {
            const full = this.root.querySelector('#input-fullname')?.value;
            const nick = this.root.querySelector('#input-nickname')?.value;
            this.engine.submitProtagonistName(full, nick);
          }
          if (action === 'next-chapter') {
            this.engine.enterNextChapter();
          }
          if (action === 'new-playthrough') {
            this.activeModal = null;
            this.engine.startNewPlaythrough({ playthrough: (this.engine.state.playthrough || 1) + 1 });
          }
        });
      });

    this.root.querySelectorAll('[data-choice-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.engine.audio) this.engine.audio.unlock();
        this.engine.selectChoice(btn.getAttribute('data-choice-id'));
      });
    });

    this.root.querySelectorAll('[data-hub-key]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.engine.audio) this.engine.audio.unlock();
        this.engine.selectHubOption(btn.getAttribute('data-hub-key'));
      });
    });
  }
}
