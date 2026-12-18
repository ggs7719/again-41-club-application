import { GAME_VERSION, GAME_TITLE, DEFAULT_PROTAGONIST } from '../config.js';
import { BG_ASSETS, CG_ASSETS, CHAR_ASSETS } from '../story/assets.js';
import { CHARACTERS, ADDRESS_STAGES, CLUB_NAME_MAP } from '../story/characters.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export class GameUI {
  constructor(rootEl, engine) {
    this.root = rootEl;
    this.engine = engine;
    this.screen = 'title'; // 'title' | 'game'
    this.activeModal = null; // 'status' | 'save' | 'log' | 'settings' | null
    this.autoPlaying = false;
    this.autoTimer = null;
    this.saveMessage = null;

    // 雙層背景與立繪追蹤狀態，避免每次重繪閃爍
    this.stageMounted = false;
    this.activeBgSlot = 'a';
    this.currentBgUrl = '';
    this.spriteNodes = new Map(); // charKey -> HTMLImageElement

    this.engine.subscribe(() => this.render());
    this.bindGlobalKeys();
    this.render();
  }

  enterGame() {
    this.screen = 'game';
    this.stageMounted = false;
    this.currentBgUrl = '';
    this.spriteNodes.clear();
    this.render();
  }

  returnToTitle() {
    this.autoPlaying = false;
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.activeModal = null;
    this.screen = 'title';
    this.stageMounted = false;
    this.currentBgUrl = '';
    this.spriteNodes.clear();
    this.render();
  }

  bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      if (this.activeModal) {
        if (e.key === 'Escape') {
          this.activeModal = null;
          this.renderModalOnly();
        }
        return;
      }
      if (this.screen !== 'game') return;
      const node = this.engine.getCurrentNode();
      if (node?.inputName && !this.engine.state.flags[`named_${node.id}`]) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.handleAdvance();
      }
    });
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
    const delay = this.engine.state.settings.autoSpeed || 2200;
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
    const bar = this.engine.getDialogBarStatus();
    const bgUrl = BG_ASSETS.school_gate_fair;

    this.root.innerHTML = `
      <div class="title-screen" style="background-image: url('${bgUrl}')">
        <div class="title-card">
          <div class="title-kicker">水彩繪本風倒敘視覺小說試玩版</div>
          <h1 class="title-main">${escapeHtml(GAME_TITLE)}</h1>
          <p class="title-sub">
            四十一歲一事無成的男人，經過高中校門口「迎新社團博覽會」。<br/>
            十七歲的每一次選擇，都會悄悄改寫二十四年後的現實。
          </p>
          <div class="title-actions">
            <button class="title-btn primary" data-title-action="start-new">
              開始新遊戲（第 ${bar.playthrough} 輪${bar.playthrough >= 2 ? ' · 全選項預覽已解鎖' : ''}）
            </button>
            <button class="title-btn" data-title-action="continue" ${!latestSave ? 'disabled' : ''}>
              ${
                latestSave
                  ? `繼續遊戲（${escapeHtml(latestSave.record.summary.chapter)} · ${escapeHtml(latestSave.record.summary.scene)}）`
                  : '繼續遊戲（尚無存檔）'
              }
            </button>
            <button class="title-btn" data-title-action="open-save">讀取存檔 / 輸入進度編碼</button>
            <button class="title-btn" data-title-action="open-settings">遊戲設定</button>
          </div>
          <div class="version-tag">${escapeHtml(GAME_VERSION)}</div>
        </div>
        <div id="modal-slot"></div>
      </div>
    `;

    this.root.querySelectorAll('[data-title-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.engine.audio) this.engine.audio.unlock();
        const act = btn.getAttribute('data-title-action');
        if (act === 'start-new') {
          this.engine.startNewPlaythrough({ playthrough: bar.playthrough });
          this.enterGame();
        }
        if (act === 'continue' && latestSave) {
          this.engine.loadFromSlot(latestSave.slotId);
          this.enterGame();
        }
        if (act === 'open-save') {
          this.saveMessage = null;
          this.activeModal = 'save';
          this.renderModalOnly();
        }
        if (act === 'open-settings') {
          this.activeModal = 'settings';
          this.renderModalOnly();
        }
      });
    });

    this.renderModalOnly();
  }

  mountGameStage() {
    this.root.innerHTML = `
      <div class="game-stage" id="game-stage">
        <div class="bg-layer active" id="bg-layer-a"></div>
        <div class="bg-layer" id="bg-layer-b"></div>
        <div class="cg-layer" id="cg-layer"></div>
        <div class="sprites-layer" id="sprites-layer"></div>

        <header class="top-toolbar" id="top-toolbar"></header>
        <div class="overlay-slot" id="overlay-slot"></div>
        <section class="dialog-wrapper" id="dialog-wrapper"></section>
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

    stage.className = `game-stage timeline-${node?.timeline || 'adult'} ${state.settings.reducedMotion ? 'reduced-motion' : ''}`;

    // 1. 雙層背景平滑交叉淡入淡出
    const bgUrl = node?.bg ? BG_ASSETS[node.bg] : '';
    if (bgUrl && bgUrl !== this.currentBgUrl) {
      this.currentBgUrl = bgUrl;
      const layerA = stage.querySelector('#bg-layer-a');
      const layerB = stage.querySelector('#bg-layer-b');
      const nextSlot = this.activeBgSlot === 'a' ? 'b' : 'a';
      const incoming = nextSlot === 'a' ? layerA : layerB;
      const outgoing = nextSlot === 'a' ? layerB : layerA;
      incoming.style.backgroundImage = `url('${bgUrl}')`;
      incoming.classList.add('active');
      outgoing.classList.remove('active');
      this.activeBgSlot = nextSlot;
    }

    // 2. CG 層
    const cgLayer = stage.querySelector('#cg-layer');
    const cgUrl = node?.cg ? CG_ASSETS[node.cg] : '';
    if (cgUrl) {
      cgLayer.style.backgroundImage = `url('${cgUrl}')`;
      cgLayer.classList.add('active');
    } else {
      cgLayer.classList.remove('active');
    }

    // 3. 立繪層（保留同角色 DOM，平滑滑移與單雙人轉換動態）
    this.updateSprites(stage.querySelector('#sprites-layer'), node?.sprites || []);

    // 4. 頂部工具列
    const toolbar = stage.querySelector('#top-toolbar');
    toolbar.innerHTML = `
      <div class="scene-badge">
        <span>${escapeHtml(node?.scene || '')}</span>
        <span class="round-pill">第 ${bar.playthrough} 輪${bar.playthrough >= 2 ? ' · 預覽開啟' : ''}</span>
      </div>
      <div class="toolbar-actions">
        <button class="tool-btn" data-action="modal-status">狀態(7人)</button>
        <button class="tool-btn" data-action="modal-save">存檔/編碼</button>
        <button class="tool-btn" data-action="modal-log">回顧</button>
        <button class="tool-btn ${this.autoPlaying ? 'active' : ''}" data-action="toggle-auto">自動</button>
        <button class="tool-btn" data-action="skip">快轉跳過</button>
        <button class="tool-btn" data-action="modal-settings">設定</button>
        <button class="tool-btn" data-action="go-title">標題</button>
      </div>
    `;

    // 5. 中央選擇／命名／Hub
    const needsNameInput = Boolean(node?.inputName && !state.flags[`named_${node.id}`]);
    const choices = this.engine.getChoicesForCurrentNode();
    const hubOptions = this.engine.getHubOptionsForCurrentNode();
    const overlaySlot = stage.querySelector('#overlay-slot');
    overlaySlot.innerHTML = this.renderCenterOverlay({ node, needsNameInput, choices, hubOptions });

    // 6. 對話框
    const speaker = this.engine.getFormattedText(node?.speaker || '');
    const text = this.engine.getFormattedText(node?.text || '');
    const dialogWrapper = stage.querySelector('#dialog-wrapper');
    dialogWrapper.innerHTML = `
      ${
        this.engine.lastFeedback.length
          ? `<div class="feedback-strip">
              ${this.engine.lastFeedback
                .map((fb) => `<span class="feedback-chip kind-${fb.kind || 'stat'}">${escapeHtml(fb.label)}</span>`)
                .join('')}
            </div>`
          : ''
      }
      <div class="dialog-box" data-action="advance">
        <div class="dialog-header">
          <div class="speaker-name">${escapeHtml(speaker)}</div>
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
        <div class="dialog-text">${escapeHtml(text)}</div>
        <div class="dialog-footer">
          <span class="version-tag">${escapeHtml(GAME_VERSION)}</span>
          ${
            !choices.length && !hubOptions.length && !needsNameInput && !node?.chapterEnd
              ? `<button class="next-btn" data-action="advance">繼續 ▶</button>`
              : `<span>${node?.chapterEnd ? '章節已結束' : '請完成上方選擇'}</span>`
          }
        </div>
      </div>
    `;

    this.bindStageEvents();
    this.renderModalOnly();
  }

  updateSprites(container, targetSprites) {
    if (!container) return;
    const nextKeys = new Set(targetSprites.map((s) => s.char));

    // 退場：不在新清單內的角色平滑淡出移除
    for (const [charKey, imgEl] of this.spriteNodes.entries()) {
      if (!nextKeys.has(charKey)) {
        this.spriteNodes.delete(charKey);
        imgEl.classList.add('leaving');
        setTimeout(() => {
          if (imgEl.parentNode === container) container.removeChild(imgEl);
        }, 380);
      }
    }

    // 新增或更新在場角色
    for (const sp of targetSprites) {
      const url = CHAR_ASSETS[sp.char]?.[sp.expr];
      if (!url) continue;
      const posClass = `sprite-pos-${sp.pos || 'center'}`;
      let imgEl = this.spriteNodes.get(sp.char);

      if (!imgEl) {
        imgEl = document.createElement('img');
        imgEl.className = `sprite-item ${posClass} entering`;
        imgEl.alt = sp.char;
        imgEl.src = url;
        container.appendChild(imgEl);
        this.spriteNodes.set(sp.char, imgEl);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            imgEl.classList.remove('entering');
          });
        });
      } else {
        if (!imgEl.src.endsWith(url)) {
          imgEl.src = url;
        }
        imgEl.classList.remove('sprite-pos-left', 'sprite-pos-center', 'sprite-pos-right', 'leaving');
        imgEl.classList.add(posClass);
      }
    }
  }

  renderCenterOverlay({ node, needsNameInput, choices, hubOptions }) {
    if (needsNameInput) {
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">主管正在叫你的名字，請輸入姓名與暱稱（預設：${DEFAULT_PROTAGONIST.fullName}／${DEFAULT_PROTAGONIST.nickname}）</div>
          <div class="input-group">
            <label>姓名</label>
            <input id="input-fullname" type="text" maxlength="10" value="${escapeHtml(this.engine.state.protagonist.fullName)}" />
          </div>
          <div class="input-group">
            <label>暱稱</label>
            <input id="input-nickname" type="text" maxlength="8" value="${escapeHtml(this.engine.state.protagonist.nickname)}" />
          </div>
          <button class="btn-primary" data-action="submit-name">確認名字並繼續</button>
        </div>
      `;
    }

    if (hubOptions.length) {
      const allDone = hubOptions.every((opt) => opt.completed);
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">${escapeHtml(allDone ? '五個社團皆已體驗完畢，請點擊下方按鈕繼續劇情' : node.hub.prompt)}</div>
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
          ${
            allDone
              ? `<button class="btn-primary" style="margin-top:6px; padding:11px 16px; font-size:15px;" data-action="advance">全部完成，進入後續劇情 ▶</button>`
              : ''
          }
        </div>
      `;
    }

    if (choices.length) {
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">請選擇（${this.engine.getDialogBarStatus().playthrough >= 2 ? '第二輪起：已顯示數值影響預覽' : '第一輪：選後顯示數值變化'}）</div>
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
      `;
    }

    if (node?.chapterEnd) {
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">${escapeHtml(node.chapterEnd.title)}</div>
          <p style="font-size:14px; line-height:1.6;">${escapeHtml(node.chapterEnd.summary)}</p>
          <div class="slot-actions">
            ${
              node.chapterEnd.nextChapterStart
                ? `<button class="btn-primary" data-action="next-chapter">進入第一章</button>`
                : `<button class="btn-primary" data-action="new-playthrough">開啟第二輪（全選項數值預覽）</button>`
            }
            <button class="btn-secondary" data-action="modal-status">查看狀態頁</button>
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
          第 ${Math.max(st.playthrough, this.engine.meta.maxPlaythrough || 1)} 輪｜
          選社：<strong>${escapeHtml(st.selectedClub || '尚未決定')}</strong>｜
          週六優先解釋：<strong>${escapeHtml(st.saturdayExplainedTo || '尚未發生')}</strong>
        </div>
        <div class="char-grid">
          ${CHARACTERS.map((c) => {
            const cs = st.characters[c.id];
            const addr = ADDRESS_STAGES[cs.address];
            const portrait = CHAR_ASSETS[c.id]?.normal || '';
            return `
              <div class="char-card">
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
      const exported = this.engine.exportCode();
      body = `
        <div class="char-meta">提醒：存檔保存在瀏覽器本機，清除瀏覽器資料可能遺失；建議複製下方單行進度編碼備份（含姓名與暱稱，請勿公開分享）。</div>
        ${this.saveMessage ? `<div class="${this.saveMessage.ok ? 'ok-msg' : 'error-msg'}">${escapeHtml(this.saveMessage.text)}</div>` : ''}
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
                      sl.slotId !== 'auto' && this.screen === 'game'
                        ? `<button class="btn-primary" data-save-slot="${sl.slotId}">存入</button>`
                        : ''
                    }
                    <button class="btn-secondary" data-load-slot="${sl.slotId}" ${!s ? 'disabled' : ''}>讀取</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="input-group">
          <strong>匯出目前進度編碼（單行精簡版，${exported.length} 字元）</strong>
          <input type="text" class="code-singleline" id="export-code-box" readonly value="${escapeHtml(exported)}" />
          <div class="slot-actions">
            <button class="btn-primary" data-action="copy-code">複製進度編碼</button>
          </div>
        </div>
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
      const logs = [...this.engine.state.logs].reverse();
      body = logs.length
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
              return `<div class="log-item"><strong>${escapeHtml(item.speaker)}：</strong>${escapeHtml(item.text)}</div>`;
            })
            .join('')
        : '<div class="char-meta">尚無對話紀錄。</div>';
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
          <label>自動播放速度（${set.autoSpeed} ms）</label>
          <input type="range" min="800" max="4000" step="200" value="${set.autoSpeed}" data-setting="autoSpeed" />
        </div>
        <div class="slot-actions">
          <button class="btn-secondary" data-action="toggle-mute">${set.muted ? '取消靜音' : '全部靜音'}</button>
          <button class="btn-secondary" data-action="toggle-motion">${set.reducedMotion ? '減少動態：開啟' : '減少動態：關閉'}</button>
        </div>
        <hr style="border:none; border-top:1px dashed rgba(140,118,96,0.3)" />
        <div class="slot-actions">
          <button class="btn-primary" data-action="new-playthrough">開啟第二輪體驗（測試全選項預覽）</button>
        </div>
        <div class="char-meta">版本編號：${escapeHtml(GAME_VERSION)}</div>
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
    `;

    this.bindModalEvents(slot);
  }

  bindModalEvents(slot) {
    slot.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.getAttribute('data-action');
        if (action === 'close-modal-backdrop' && e.target !== el) return;
        e.stopPropagation();

        if (action === 'close-modal' || action === 'close-modal-backdrop') {
          this.activeModal = null;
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

    slot.querySelectorAll('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.getAttribute('data-save-slot');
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
    this.root.querySelectorAll('#top-toolbar [data-action], #overlay-slot [data-action], #dialog-wrapper [data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = el.getAttribute('data-action');
        if (action === 'advance') this.handleAdvance();
        if (action === 'toggle-auto') this.toggleAutoPlay();
        if (action === 'skip') this.handleSkip();
        if (action === 'go-title') this.returnToTitle();
        if (action === 'modal-status') {
          this.activeModal = 'status';
          this.renderModalOnly();
        }
        if (action === 'modal-save') {
          this.saveMessage = null;
          this.activeModal = 'save';
          this.renderModalOnly();
        }
        if (action === 'modal-log') {
          this.activeModal = 'log';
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
          this.engine.startNewPlaythrough({ playthrough: 2 });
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
