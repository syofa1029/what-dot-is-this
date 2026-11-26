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
  // エレベーターのカウンター（画面では明かされるまで「回転数」）。「出発してから何回回したか」：
  // 「最初の部屋に入る」で0、「回す」で+1。ミスでは変わらず、「途中の部屋に戻る」では最後の数のまま
  revolutions: 0,
  hasRotated: false, // 一度でも「回す」を使ったか（2回目以降は揺れの演出をスキップできる）
  // ボス戦前のムービーを最後まで見たか（見たら Enter 長押しでスキップできる）
  //   A：正解 → 静寂 → 引きの暗転 → 太陽の全景 → 圧縮（闇の部屋まで）、B：手を伸ばす → 目が開く → 画面が割れる
  seenIntroA: false,
  seenIntroB: false,
  // ボス戦：今いるフェーズ（1 / 2 / 3 / 'pinch'）。「つづきから」はそのフェーズの最初から
  bossPhase: 1,
  bossTalkSeen: [],
  // 逃走パート：エレベーターがつながっている星（ESCAPE_ORDER の番号。-1 はまだどこにもつながっていない）
  escapeAt: -1,
  seenFinale: false, // 海竜の登場から決着までを最後まで見たか（見たら Enter 長押しで飛ばせる）
  cleared: false, // エンディングまで見たか（タイトルの黒い点が小さな太陽になる）
  soundOn: true, // 音のオン／オフ（M キー）。BGM も一緒に消える // 一度見たフェーズのあいだのセリフ（2回目からは自動で飛ばす）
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

  // セーブそのものを消す（デバッグ用。タイトルの「つづきから」も出なくなる）
  clear() {
    try {
      storage()?.removeItem(KEY);
    } catch {
      // 消せない環境では何もしない
    }
    this.data = defaults();
    syncDocumentTitle(this.data.phase);
  },

  set(patch) {
    Object.assign(this.data, patch);
    this.save();
  },
};
