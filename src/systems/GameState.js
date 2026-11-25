// フラグとセーブ。localStorage に JSON で保存する。
import { displayGameTitle } from '../config/planets.js';

const KEY = 'kokuten-save-v1';

// ブラウザのタブの題名も phase に合わせる（明かされるまでは「赤い部屋」）
function syncDocumentTitle(phase) {
  if (typeof document !== 'undefined') document.title = displayGameTitle(phase);
}

const defaults = () => ({
  phase: 'explore', // 'explore' | 'boss' | 'escape' | 'finale' | 'end'
  ringOffset: 0, // 外周リングの回転数（0〜7）
  lastRoom: null, // 最後にいた惑星（「途中の部屋に戻る」用）
  orbs: {}, // { mercury: 'carried' | 'placed' }
  starOrbs: [],
  clues: [],
  items: [],
  wrongAnswers: 0,
  revolutions: 0, // エレベーターのカウンター表示用（画面では明かされるまで「回転数」）
});

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const GameState = {
  data: defaults(),

  hasSave() {
    try {
      return !!storage()?.getItem(KEY);
    } catch {
      return false;
    }
  },

  load() {
    try {
      const raw = storage()?.getItem(KEY);
      this.data = raw ? { ...defaults(), ...JSON.parse(raw) } : defaults();
    } catch {
      this.data = defaults();
    }
    syncDocumentTitle(this.data.phase);
    return this.data;
  },

  save() {
    syncDocumentTitle(this.data.phase);
    try {
      storage()?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // 保存できない環境（プライベートモード等）では黙って続ける
    }
  },

  reset() {
    this.data = defaults();
    this.save();
  },

  set(patch) {
    Object.assign(this.data, patch);
    this.save();
  },
};
