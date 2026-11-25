// フラグとセーブ。localStorage に JSON で保存する。

const KEY = 'kokuten-save-v1';

const defaults = () => ({
  phase: 'explore', // 'explore' | 'boss' | 'escape' | 'finale' | 'end'
  ringOffset: 0, // 外周リングの回転数（0〜7）
  lastRoom: null, // 最後にいた惑星（「途中の部屋に戻る」用）
  orbs: {}, // { mercury: 'carried' | 'placed' }
  starOrbs: [],
  clues: [],
  items: [],
  wrongAnswers: 0,
  revolutions: 0, // エレベーターの「公転数」表示用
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
    return this.data;
  },

  save() {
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
