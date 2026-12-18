import { BGM_ASSETS, SFX_ASSETS } from '../story/assets.js';

const AMBIENT_SFX_KEYS = new Set(['rain_loop', 'cafeteria_ambience', 'school_bell', 'corridor_steps']);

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
    this.lastPlayedSfx = null;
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

  getChannelVolume(key) {
    if (this.settings.muted) return 0;
    return AMBIENT_SFX_KEYS.has(key) ? this.settings.ambientVolume : this.settings.sfxVolume;
  }

  playBgm(key) {
    const url = BGM_ASSETS[key];
    if (!url || this.currentBgmKey === key) return;

    this.currentBgmKey = key;
    if (typeof Audio === 'undefined') return;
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
    const url = SFX_ASSETS[key];
    if (!url) return;
    const volume = this.getChannelVolume(key);
    this.lastPlayedSfx = { key, volume, unlocked: this.unlocked };
    if (typeof Audio === 'undefined' || !this.unlocked || volume <= 0) return;
    const sfx = new Audio(url);
    sfx.volume = volume;
    sfx.play().catch(() => {});
  }
}
