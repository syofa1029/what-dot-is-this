// フラグとセーブ。localStorage に JSON で保存する。
// セーブはモードごとに別（ストーリーの続きと、チャレンジの記録が混ざらないように）。
//   ストーリー：kokuten-save-v1（前からのセーブのまま）、チャレンジ：kokuten-challenge-v1
//   モードをまたぐもの（ストーリーをクリアしたか・音のオン／オフ）は kokuten-meta-v1
import { displayGameTitle } from '../config/planets.js';

const KEYS = { story: 'kokuten-save-v1', challenge: 'kokuten-challenge-v1' };
const META_KEY = 'kokuten-meta-v1';
// チャレンジで始め直しても消さないもの（ベスト記録）
const KEEP_ON_RESET = ['bestTime', 'bestHits'];

// ブラウザのタブの題名（displayGameTitle。今はいつも「What dot is this?」）
function syncDocumentTitle(phase) {
  if (typeof document !== 'undefined') document.title = displayGameTitle(phase);
}

const defaults = () => ({
  mode: 'story', // 'story' | 'challenge'
  hits: 0, // 受けた攻撃の回数（ストーリーは数えるだけ。チャレンジはライフの数で死亡）
  phase: 'explore', // 'explore' | 'boss' | 'escape' | 'finale' | 'end'
  ringOffset: 0, // 外周リングの回転数（0〜7）
  lastRoom: null, // 最後にいた惑星（「途中の部屋に戻る」用）
  orbs: {}, // { mercury: 'carried' | 'placed' }
  starOrbs: [],
  clues: [], // 読んだメモと、観測者の言葉（'obs-earth-a' など）のid。手に入れた順（記録帳の並び）
  items: [],
  visited: [], // 入ったことのある部屋（記録帳で部屋の名前を出す）
  requests: [], // 観測者の頼みごとが済んだ部屋（玉の台座の膜が消える）
  metOrder: [], // 観測者にはじめて話しかけた順（部屋の id）。エンドロールの観測者の並びと、包帯のほどけ方はこの順で決める
  obs: {}, // 観測者ごとの進み具合（{ earth: { met: true }, mercury: { catches: 2 }, jupiter: { pages: [0, 2] }, … }）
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
  // 海王星のひびの岩（CrackedWalls）：探索で砕いた岩（'wall1' など。戻らない）と、
  // フィナーレで砕いた岩・押したボタン・格子（'lattice'）と、攻撃でえぐれたマス（'c,r'）。フィナーレに入るときに空にする
  neptuneOpen: [],
  finaleOpen: [],
  finaleGouged: [],
  finaleDeaths: 0, // フィナーレで息切れした回数（ストーリーモードだけ、1回ごとにボスの速さと攻撃の間隔を5%ゆるめる。最大15%。neptune-fix.md 3-2）
  neptuneShadowSeen: false, // 深海の部屋の渦の庭で、大きな影が横切るのを見たか（1つのセーブで1回だけ。quality2.md 3-2）
  seenFinale: false, // 海竜の登場から決着までを最後まで見たか（見たら Enter 長押しで飛ばせる）
  cleared: false, // エンディングまで見たか（タイトルの黒い点が小さな太陽になる）
  // チャレンジのベスト（クリアタイム ms と、そのときの被弾数）
  bestTime: null,
  bestHits: null,
});

const metaDefaults = () => ({
  storyCleared: false, // ストーリーモードをクリアしたか（チャレンジモードを選べる）
  soundOn: true, // 音のオン／オフ（M キー）。BGM も一緒に消える
  seenPrologue: false, // ストーリーの導入（プロローグ）を最後まで見たか（見たら Enter 長押しで飛ばせる）
});

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const GameState = {
  mode: 'story',
  data: defaults(),
  meta: metaDefaults(),

  key() {
    return KEYS[this.mode] ?? KEYS.story;
  },

  hasSave(mode = this.mode) {
    try {
      return !!storage()?.getItem(KEYS[mode]);
    } catch {
      return false;
    }
  },

  loadMeta() {
    try {
      const raw = storage()?.getItem(META_KEY);
      this.meta = raw ? { ...metaDefaults(), ...JSON.parse(raw) } : metaDefaults();
      if (!raw) {
        // 前のセーブ（モードがなかったころ）から引き継ぐ：クリア済みと音の設定
        const old = JSON.parse(storage()?.getItem(KEYS.story) ?? 'null');
        if (old?.cleared) this.meta.storyCleared = true;
        if (old?.soundOn === false) this.meta.soundOn = false;
        this.saveMeta();
      }
    } catch {
      this.meta = metaDefaults();
    }
    return this.meta;
  },

  saveMeta() {
    try {
      storage()?.setItem(META_KEY, JSON.stringify(this.meta));
    } catch {
      // 保存できない環境では黙って続ける
    }
  },

  setMeta(patch) {
    Object.assign(this.meta, patch);
    this.saveMeta();
  },

  // モードを切り替えて、そのモードのセーブを読む
  use(mode) {
    this.mode = mode === 'challenge' ? 'challenge' : 'story';
    return this.load();
  },

  load() {
    try {
      const raw = storage()?.getItem(this.key());
      this.data = raw ? { ...defaults(), ...JSON.parse(raw) } : defaults();
    } catch {
      this.data = defaults();
    }
    this.data.mode = this.mode;
    syncDocumentTitle(this.data.phase);
    return this.data;
  },

  save() {
    syncDocumentTitle(this.data.phase);
    try {
      storage()?.setItem(this.key(), JSON.stringify(this.data));
    } catch {
      // 保存できない環境（プライベートモード等）では黙って続ける
    }
  },

  // 今のモードのセーブを最初から（チャレンジのベスト記録は残す）
  reset() {
    const keep = Object.fromEntries(KEEP_ON_RESET.map((k) => [k, this.data[k] ?? null]));
    this.data = { ...defaults(), ...(this.mode === 'challenge' ? keep : {}), mode: this.mode };
    this.save();
  },

  // セーブそのものを消す（デバッグ用。両方のモードと、モードをまたぐ記録も消す）
  clear() {
    try {
      for (const k of [...Object.values(KEYS), META_KEY]) storage()?.removeItem(k);
    } catch {
      // 消せない環境では何もしない
    }
    this.mode = 'story';
    this.data = defaults();
    this.meta = metaDefaults();
    syncDocumentTitle(this.data.phase);
  },

  set(patch) {
    Object.assign(this.data, patch);
    this.save();
  },
};
