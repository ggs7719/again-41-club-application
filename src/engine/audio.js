import { BGM_ASSETS, SFX_ASSETS } from '../story/assets.js';

export class AudioController {
  constructor() {
    this.bgmAudio = null;
    this.currentBgmKey = null;
    this.settings = {
      bgmVolume: 0.65,
      sfxVolume: 0.8,
      ambientVolume: 0.6,
      muted: false,
    };
    this.unlocked = false;
  }

  unlock() {
    this.unlocked = true;
    if (this.bgmAudio && this.bgmAudio.paused && !this.settings.muted) {
      this.bgmAudio.play().catch(() => {});
    }
  }

  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.settings.muted ? 0 : this.settings.bgmVolume;
    }
  }

  playBgm(key) {
    if (typeof Audio === 'undefined') return;
    const url = BGM_ASSETS[key];
    if (!url || this.currentBgmKey === key) return;

    this.currentBgmKey = key;
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio = null;
    }
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = this.settings.muted ? 0 : this.settings.bgmVolume;
    this.bgmAudio = audio;
    if (this.unlocked && !this.settings.muted) {
      audio.play().catch(() => {});
    }
  }

  playSfx(key) {
    if (typeof Audio === 'undefined' || this.settings.muted) return;
    const url = SFX_ASSETS[key];
    if (!url) return;
    const sfx = new Audio(url);
    sfx.volume = this.settings.sfxVolume;
    sfx.play().catch(() => {});
  }
}
