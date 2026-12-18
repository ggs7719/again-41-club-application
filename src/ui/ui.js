import { GAME_VERSION, DEFAULT_PROTAGONIST } from '../config.js';
import { BG_ASSETS, CG_ASSETS, CHAR_ASSETS } from '../story/assets.js';
import { CHARACTERS, ADDRESS_STAGES } from '../story/characters.js';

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
    this.activeModal = null; // 'status' | 'save' | 'log' | 'settings' | null
    this.autoPlaying = false;
    this.autoTimer = null;
    this.saveMessage = null;

    this.engine.subscribe(() => this.render());
    this.bindGlobalKeys();
    this.render();
  }

  bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      if (this.activeModal) {
        if (e.key === 'Escape') {
          this.activeModal = null;
          this.render();
        }
        return;
      }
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
    const res = this.engine.advance();
    if (!res.moved && res.reason === 'chapter_end') {
      return;
    }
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
    const node = this.engine.getCurrentNode();
    const state = this.engine.state;
    const bar = this.engine.getDialogBarStatus();
    const bgUrl = node?.bg ? BG_ASSETS[node.bg] : '';
    const cgUrl = node?.cg ? CG_ASSETS[node.cg] : '';

    const needsNameInput = Boolean(node?.inputName && !state.flags[`named_${node.id}`]);
    const choices = this.engine.getChoicesForCurrentNode();
    const hubOptions = this.engine.getHubOptionsForCurrentNode();
    const speaker = this.engine.getFormattedText(node?.speaker || '');
    const text = this.engine.getFormattedText(node?.text || '');

    this.root.innerHTML = `
      <div class="game-stage timeline-${node?.timeline || 'adult'}">
        <div class="bg-layer" style="background-image: url('${bgUrl}')"></div>
        <div class="cg-layer ${cgUrl ? 'active' : ''}" style="${cgUrl ? `background-image: url('${cgUrl}')` : ''}"></div>

        <div class="sprites-layer">
          ${(node?.sprites || [])
            .map((sp) => {
              const url = CHAR_ASSETS[sp.char]?.[sp.expr];
              if (!url) return '';
              return `<img class="sprite-item sprite-pos-${sp.pos || 'center'}" src="${url}" alt="${escapeHtml(sp.char)}" />`;
            })
            .join('')}
        </div>

        <header class="top-toolbar">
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
          </div>
        </header>

        ${this.renderCenterOverlay({ node, needsNameInput, choices, hubOptions })}

        <section class="dialog-wrapper">
          ${
            this.engine.lastFeedback.length
              ? `<div class="feedback-strip">
                  ${this.engine.lastFeedback
                    .map(
                      (fb) =>
                        `<span class="feedback-chip kind-${fb.kind || 'stat'}">${escapeHtml(fb.label)}</span>`
                    )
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
        </section>

        ${this.renderModal()}
      </div>
    `;

    this.bindStageEvents();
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
      return `
        <div class="overlay-choices">
          <div class="choices-prompt">${escapeHtml(node.hub.prompt)}</div>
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

  renderModal() {
    if (!this.activeModal) return '';
    let title = '';
    let body = '';

    if (this.activeModal === 'status') {
      title = '角色狀態與現實改寫紀錄（7 位主要角色）';
      const st = this.engine.state;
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
            return `
              <div class="char-card">
                <div class="char-card-head">
                  <strong>${escapeHtml(c.name)}</strong>
                  <span class="addr-badge ${addr.cssClass}">稱呼：${escapeHtml(addr.label)}</span>
                </div>
                <div class="char-meta">${escapeHtml(c.grade)} · ${escapeHtml(c.classNo)} · ${escapeHtml(c.club)}</div>
                <div>好感：<strong>${cs.affection}/10</strong>　理解：<strong>${cs.understanding}/10</strong></div>
                <div class="char-meta">${escapeHtml(c.trait)}</div>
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
          序章五攤參觀順序：${st.visitOrder.length ? escapeHtml(st.visitOrder.join(' → ')) : '尚未參觀'}<br/>
          第一章體驗順序：${st.experienceOrder.length ? escapeHtml(st.experienceOrder.join(' → ')) : '尚未體驗'}
        </div>
      `;
    } else if (this.activeModal === 'save') {
      title = '存檔、讀檔與進度編碼';
      const slots = this.engine.saveManager.listSlots();
      const exported = this.engine.exportCode();
      body = `
        <div class="char-meta">提醒：存檔保存在您的瀏覽器本機空間，清除瀏覽器資料可能遺失；建議複製下方進度編碼跨裝置備份（編碼含您的自訂姓名與暱稱，請勿公開分享）。</div>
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
                    ${sl.slotId !== 'auto' ? `<button class="btn-primary" data-save-slot="${sl.slotId}">存入</button>` : ''}
                    <button class="btn-secondary" data-load-slot="${sl.slotId}" ${!s ? 'disabled' : ''}>讀取</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="input-group">
          <strong>匯出目前進度編碼</strong>
          <textarea class="code-textarea" id="export-code-box" readonly>${escapeHtml(exported)}</textarea>
          <div class="slot-actions">
            <button class="btn-primary" data-action="copy-code">複製進度編碼</button>
          </div>
        </div>
        <div class="input-group">
          <strong>輸入進度編碼讀取（檢查碼錯誤時不覆蓋現有存檔）</strong>
          <textarea class="code-textarea" id="import-code-box" placeholder="請貼上 AGN41.1... 進度編碼"></textarea>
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

    return `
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
  }

  bindStageEvents() {
    this.root.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.getAttribute('data-action');
        if (action === 'close-modal-backdrop' && e.target !== el) return;
        e.stopPropagation();

        if (action === 'advance') this.handleAdvance();
        if (action === 'toggle-auto') this.toggleAutoPlay();
        if (action === 'skip') this.handleSkip();
        if (action === 'modal-status') {
          this.activeModal = 'status';
          this.render();
        }
        if (action === 'modal-save') {
          this.saveMessage = null;
          this.activeModal = 'save';
          this.render();
        }
        if (action === 'modal-log') {
          this.activeModal = 'log';
          this.render();
        }
        if (action === 'modal-settings') {
          this.activeModal = 'settings';
          this.render();
        }
        if (action === 'close-modal' || action === 'close-modal-backdrop') {
          this.activeModal = null;
          this.render();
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
        if (action === 'copy-code') {
          const box = this.root.querySelector('#export-code-box');
          if (box && navigator.clipboard) {
            navigator.clipboard.writeText(box.value).catch(() => {});
          }
          this.saveMessage = { ok: true, text: '已複製進度編碼至剪貼簿！' };
          this.render();
        }
        if (action === 'import-code') {
          const val = this.root.querySelector('#import-code-box')?.value || '';
          const res = this.engine.importCode(val);
          this.saveMessage = res.ok
            ? { ok: true, text: '進度編碼讀取成功！' }
            : { ok: false, text: res.error };
          this.render();
        }
        if (action === 'toggle-mute') {
          this.engine.updateSettings({ muted: !this.engine.state.settings.muted });
        }
        if (action === 'toggle-motion') {
          this.engine.updateSettings({ reducedMotion: !this.engine.state.settings.reducedMotion });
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

    this.root.querySelectorAll('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.getAttribute('data-save-slot');
        this.engine.saveManual(slotId);
        this.saveMessage = { ok: true, text: `已儲存至 ${slotId}！` };
        this.render();
      });
    });

    this.root.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.getAttribute('data-load-slot');
        const res = this.engine.loadFromSlot(slotId);
        this.saveMessage = res.ok ? { ok: true, text: `已讀取 ${slotId}！` } : { ok: false, text: res.error };
        this.render();
      });
    });

    this.root.querySelectorAll('[data-setting]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.getAttribute('data-setting');
        this.engine.updateSettings({ [key]: Number(inp.value) });
      });
    });
  }
}
