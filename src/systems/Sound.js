// 音（DESIGN.md「音」）。外部の音声ファイルは使わず、Web Audio API で8bit風の音をコードで作る（矩形波・三角波・正弦波・ノイズ）。
//
//   Sound.unlock()        最初のキー操作で呼ぶ（ブラウザは、操作があるまで音を鳴らせない）
//   Sound.play(name, o)   効果音を1回鳴らす（名前は下の SFX の表）
//   Sound.start(name, o)  鳴り続ける音（溶岩のうなり など）。戻り値の stop(秒) でフェードして止める
//   Sound.stopAll(秒)     鳴り続けている音をすべて止める
//   Sound.beginScope()    まとまりを開く。このあと Sound.start で鳴らした音はまとまりに入り、まとまりの stop(秒) で全部止まる
//                         （玉集めの部屋：PlanetStageScene が部屋ごとに開き、部屋を壊すときと場面が閉じるときに閉じる）
//   Sound.toggle()        M キー：音のオン／オフ（セーブに保存。BGM も一緒に消える）
//   Sound.musicBus        BGM（Music.js）の出力先。効果音より小さい
//   Sound.setMuffle(hz)   効果音をこもらせる（高い音を削る。hz より上を削る。null で元に戻す）。深海の部屋（Atmosphere）が使う
//
// 全体の音量は控えめ（VOLUME）。音が出せない環境では、何もしないで黙って続ける。
import { GameState } from './GameState.js';

const VOLUME = { master: 0.22, sfx: 1, music: 0.4 };

let ctx = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let noiseBuf = null;
let muffle = null; // 効果音のこもり（lowpass）。sfxBus → muffle → master
let muffleHz = null;
const loops = new Set();
// 今の「まとまり」（beginScope）。Sound.start で鳴らした音は、そのとき開いているまとまりにも入る。
// まとまりを閉じる（scope.stop）と、その中でまだ鳴っている音をすべて止める（部屋を作り直すとき・場面が閉じるときの止め忘れを防ぐ）
let scope = null;

function now() {
  return ctx.currentTime;
}

function isOn() {
  return GameState.meta.soundOn !== false;
}

// ---------- 音の部品 ----------
// 音程のある音：type（square / triangle / sine / sawtooth）、f0 → f1 へ dur 秒で変わる。vib：ビブラート { rate, depth }
function tone({ type = 'square', f0, f1 = f0, dur, vol = 0.2, at = 0, attack = 0.005, vib = null, bus = sfxBus, slide = 'exp' }) {
  const t = now() + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) {
    if (slide === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    else osc.frequency.linearRampToValueAtTime(f1, t + dur);
  }
  if (vib) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = vib.rate;
    lg.gain.value = vib.depth;
    lfo.connect(lg).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(bus);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// ノイズ：フィルター（lowpass / highpass / bandpass）の周波数を f0 → f1 へ。swell：だんだん大きくなる
function noise({ dur, vol = 0.2, at = 0, filter = 'lowpass', f0 = 2000, f1 = f0, q = 1, attack = 0.005, swell = false, bus = sfxBus }) {
  const t = now() + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  if (swell) {
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  } else {
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.05);
}

// ---------- 効果音の表 ----------
const SFX = {
  // 操作・UI
  jump: () => tone({ f0: 280, f1: 560, dur: 0.11, vol: 0.12 }),
  land: () => {
    noise({ dur: 0.07, vol: 0.18, f0: 700 });
    tone({ type: 'triangle', f0: 120, f1: 60, dur: 0.06, vol: 0.2 });
  },
  text: (o = {}) => (o.low ? tone({ type: 'triangle', f0: 170, dur: 0.045, vol: 0.12 }) : tone({ f0: 1250, dur: 0.02, vol: 0.035 })),
  cursor: () => tone({ f0: 880, dur: 0.04, vol: 0.08 }),
  select: () => {
    tone({ f0: 660, dur: 0.05, vol: 0.09 });
    tone({ f0: 990, dur: 0.08, vol: 0.09, at: 0.05 });
  },
  cancel: () => tone({ f0: 440, f1: 300, dur: 0.09, vol: 0.08 }),
  pickup: () => [660, 880, 1320, 1760].forEach((f, i) => tone({ f0: f, dur: 0.09, vol: 0.09, at: i * 0.06 })),
  socket: () => {
    tone({ type: 'triangle', f0: 240, f1: 110, dur: 0.25, vol: 0.3 });
    noise({ dur: 0.12, vol: 0.18, f0: 500 });
    tone({ type: 'sine', f0: 1320, dur: 0.5, vol: 0.06, at: 0.08 });
  },
  doorOpen: () => {
    noise({ dur: 0.45, vol: 0.08, filter: 'bandpass', f0: 400, f1: 900, q: 2 });
    tone({ f0: 110, dur: 0.05, vol: 0.08, at: 0.42 });
  },
  doorClose: () => {
    noise({ dur: 0.35, vol: 0.08, filter: 'bandpass', f0: 900, f1: 400, q: 2 });
    tone({ type: 'triangle', f0: 100, f1: 60, dur: 0.1, vol: 0.25, at: 0.33 });
  },
  // 攻撃を受けた（死なない被弾）：短く「ドッ」と低い音
  // 心臓の鼓動（最終奥義の一息）：ドクン、ドクン
  // vol：大きさの倍率（ボスが現れるムービーの3カット目で大きくする）
  heartbeat: (o = {}) => {
    const v = o.vol ?? 1;
    tone({ type: 'sine', f0: 70, f1: 40, dur: 0.18, vol: 0.4 * v });
    tone({ type: 'sine', f0: 62, f1: 36, dur: 0.22, vol: 0.32 * v, at: 0.2 });
  },
  // 導入：遠くで、くぐもった振動音（ブーッ）。布団ごしの低い唸り
  buzz: () => {
    tone({ type: 'square', f0: 92, dur: 0.55, vol: 0.06, attack: 0.03, vib: { rate: 34, depth: 6 } });
    noise({ dur: 0.55, vol: 0.05, f0: 260, attack: 0.03 });
  },
  // 導入：石碑の穴が一瞬かすかに光る
  glint: () => [1320, 1980].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.5, vol: 0.025, at: i * 0.05 })),
  // 赤い部屋のささやき：ざらついたノイズ
  whisper: () => {
    noise({ dur: 1.1, vol: 0.07, filter: 'bandpass', f0: 700, f1: 1500, q: 3, swell: true });
    tone({ type: 'sine', f0: 55, f1: 48, dur: 1.2, vol: 0.12 });
  },
  // 観測者：玉を覆う膜がほどける
  membrane: () => [880, 1100, 1320, 1760].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.35, vol: 0.05, at: i * 0.07 })),
  // 嵐の部屋：舞っているページを拾った
  page: () => {
    noise({ dur: 0.16, vol: 0.1, filter: 'highpass', f0: 2600 });
    tone({ type: 'triangle', f0: 990, f1: 1320, dur: 0.1, vol: 0.06, at: 0.05 });
  },
  hurt: () => {
    tone({ f0: 320, f1: 110, dur: 0.16, vol: 0.13 });
    noise({ dur: 0.1, vol: 0.12, f0: 900, f1: 300 });
  },
  miss: () => {
    tone({ f0: 520, f1: 70, dur: 0.5, vol: 0.14 });
    noise({ dur: 0.25, vol: 0.15, f0: 1200, f1: 200 });
  },
  quake: (o = {}) => {
    // エレベーターが回る地鳴り「ゴゴゴ」
    const d = o.dur ?? 1.2;
    noise({ dur: d, vol: 0.28, f0: 160, f1: 90 });
    tone({ type: 'triangle', f0: 48, f1: 38, dur: d, vol: 0.22, vib: { rate: 9, depth: 4 } });
  },
  // 雷：嵐の部屋では1.5〜2.6秒おきに鳴るので、高い「バリッ」を抑えて、低く鈍い「ドン」に寄せる
  thunder: () => {
    noise({ dur: 0.9, vol: 0.2, f0: 1400, f1: 100 });
    tone({ type: 'triangle', f0: 70, f1: 35, dur: 0.8, vol: 0.22 });
  },
  launch: () => noise({ dur: 0.4, vol: 0.18, filter: 'bandpass', f0: 300, f1: 2400, q: 1.5 }),

  // ボス戦の攻撃
  slam: () => {
    tone({ type: 'triangle', f0: 130, f1: 40, dur: 0.28, vol: 0.45 });
    noise({ dur: 0.22, vol: 0.3, f0: 500, f1: 120 });
  },
  flareShoot: () => {
    noise({ dur: 0.18, vol: 0.18, f0: 1400, f1: 300 });
    tone({ type: 'triangle', f0: 220, f1: 120, dur: 0.12, vol: 0.15 });
  },
  // ジュッ（何度も続けて鳴るので、高い成分を抑えて小さめに）
  sizzle: () => noise({ dur: 0.16, vol: 0.05, filter: 'bandpass', f0: 1800, q: 0.9 }),
  crawl: () => [0, 0.2, 0.4].forEach((at) => noise({ dur: 0.18, vol: 0.12, f0: 320, at })),
  charge: () => tone({ type: 'triangle', f0: 700, f1: 1700, dur: 0.95, vol: 0.06, attack: 0.3 }),
  beam: () => {
    tone({ f0: 1400, dur: 0.36, vol: 0.07, vib: { rate: 40, depth: 60 } });
    noise({ dur: 0.36, vol: 0.05, filter: 'bandpass', f0: 1600, q: 1 });
  },
  sweepBurn: (o = {}) => {
    const d = o.dur ?? 2.2;
    noise({ dur: d, vol: 0.045, filter: 'bandpass', f0: 1300, q: 1.5 });
    tone({ type: 'sawtooth', f0: 90, dur: d, vol: 0.04, vib: { rate: 30, depth: 20 } });
  },
  zap: () => tone({ f0: 1700, f1: 1500, dur: 0.22, vol: 0.08 }),
  shot: () => tone({ f0: 1300, f1: 600, dur: 0.07, vol: 0.045 }),
  ringBurst: () => {
    noise({ dur: 0.35, vol: 0.15, f0: 900, f1: 200 });
    tone({ type: 'triangle', f0: 170, f1: 80, dur: 0.3, vol: 0.15 });
  },
  spiral: (o = {}) => noise({ dur: o.dur ?? 1.6, vol: 0.045, filter: 'bandpass', f0: 1500, f1: 3200, q: 4 }),
  waveRow: () => tone({ type: 'triangle', f0: 210, dur: 1.2, vol: 0.12, vib: { rate: 5, depth: 25 } }),
  finaleBoom: () => {
    noise({ dur: 1.1, vol: 0.32, f0: 400, f1: 80 });
    tone({ type: 'triangle', f0: 90, f1: 30, dur: 0.9, vol: 0.35 });
  },
  // フレアの雨の予告：こもった雨音
  rain: () => noise({ dur: 1.2, vol: 0.05, filter: 'lowpass', f0: 1000, attack: 0.3 }),
  // 土星：鉄球が穴にはまって栓になる「ゴトン」と、水の流れが止まる音
  plug: () => {
    tone({ type: 'triangle', f0: 140, f1: 60, dur: 0.35, vol: 0.22 });
    noise({ dur: 0.6, vol: 0.1, filter: 'lowpass', f0: 600, f1: 150 });
  },
  // 土星：水車が回り始める「ギギギ…」
  wheelStart: () => {
    tone({ type: 'sawtooth', f0: 70, f1: 110, dur: 1.2, vol: 0.05, vib: { rate: 14, depth: 8 } });
    noise({ dur: 1.0, vol: 0.06, filter: 'bandpass', f0: 500, q: 2 });
  },
  // 土星：鉄球が水に落ちた「ちゃぷん」
  splash: () => {
    noise({ dur: 0.3, vol: 0.09, filter: 'bandpass', f0: 700, f1: 300, q: 1 });
    tone({ type: 'sine', f0: 420, f1: 180, dur: 0.12, vol: 0.06 });
  },
  // 土星：輪の破片が鉄球に当たって砕ける「コツン」
  rockHit: () => {
    tone({ type: 'triangle', f0: 520, f1: 260, dur: 0.08, vol: 0.1 });
    noise({ dur: 0.12, vol: 0.08, filter: 'bandpass', f0: 1200, q: 1.5 });
  },
  // 天王星：落ちてくる氷塊（ひゅう、と低く）
  iceFall: () => noise({ dur: 0.45, vol: 0.06, filter: 'bandpass', f0: 900, f1: 380, q: 1.2 }),
  drip: () => tone({ type: 'triangle', f0: 950, f1: 600, dur: 0.07, vol: 0.1 }),

  // ボス戦前のムービー
  wind: (o = {}) => noise({ dur: o.dur ?? 2.5, vol: 0.2 * (o.vol ?? 1), filter: 'bandpass', f0: 250, f1: 1300, q: 1.2, swell: true }),
  deepHum: (o = {}) => tone({ type: 'triangle', f0: 55, dur: o.dur ?? 3, vol: 0.09, attack: 0.8 }),
  compress: (o = {}) => {
    const d = o.dur ?? 2;
    tone({ f0: 110, f1: 1760, dur: d, vol: 0.06, attack: 0.4 });
    tone({ type: 'sine', f0: 1760, dur: 0.9, vol: 0.09, at: d });
  },
  squelch: () => {
    noise({ dur: 0.32, vol: 0.14, f0: 600, f1: 180 });
    tone({ type: 'triangle', f0: 95, f1: 60, dur: 0.3, vol: 0.18, vib: { rate: 12, depth: 10 } });
  },
  crack: () =>
    [0, 0.13, 0.21, 0.27].forEach((at) => {
      noise({ dur: 0.06, vol: 0.18, filter: 'highpass', f0: 3500, at });
      tone({ f0: 2600 + Math.random() * 1200, dur: 0.03, vol: 0.05, at });
    }),
  shatter: () => {
    noise({ dur: 1.1, vol: 0.3, filter: 'highpass', f0: 1800, f1: 900 });
    for (let i = 0; i < 9; i++) tone({ type: 'triangle', f0: 1800 + Math.random() * 2600, dur: 0.25 + Math.random() * 0.4, vol: 0.05, at: Math.random() * 0.5 });
  },

  // ボス（声・体）
  bossRise: () => {
    noise({ dur: 1.9, vol: 0.28, f0: 160, swell: true });
    tone({ type: 'triangle', f0: 42, dur: 1.9, vol: 0.2, attack: 0.6, vib: { rate: 6, depth: 3 } });
  },
  eyesOpen: () => {
    for (let i = 0; i < 9; i++) tone({ f0: 700 + Math.random() * 600, dur: 0.03, vol: 0.05, at: Math.random() * 0.3 });
  },
  // 地鳴り（ボスが現れるムービー）。dur 秒かけてだんだん大きくなる。vol：大きさの倍率
  rumble: (o = {}) => {
    const d = o.dur ?? 2.5;
    const v = o.vol ?? 1;
    noise({ dur: d, vol: 0.24 * v, filter: 'lowpass', f0: 140, f1: 200, swell: true });
    tone({ type: 'triangle', f0: 40, f1: 36, dur: d, vol: 0.16 * v, attack: d * 0.6, vib: { rate: 7, depth: 3 } });
  },
  // 降りてくる巨体の小さな目が1つ開く「ぱちっ」
  smallEye: () => tone({ type: 'triangle', f0: 520 + Math.random() * 260, f1: 300, dur: 0.06, vol: 0.06 }),
  eyeOpen: () => {
    noise({ dur: 0.2, vol: 0.1, f0: 500, f1: 200 });
    tone({ type: 'triangle', f0: 120, f1: 80, dur: 0.18, vol: 0.12 });
  },
  stalk: () => noise({ dur: 0.9, vol: 0.09, f0: 420, f1: 260, q: 2 }),
  stomp: () => {
    tone({ type: 'triangle', f0: 320, f1: 90, dur: 0.35, vol: 0.3, vib: { rate: 18, depth: 20 } });
    noise({ dur: 0.15, vol: 0.25, f0: 260 });
  },
  // 海王星のフィナーレ：叩きつけの予告の泡の筋「ごぼごぼっ」、触手が突き出す「ぶおん」、空気だまりがはじける「ぱちん」
  bubbleRush: () => {
    noise({ dur: 0.6, vol: 0.14, filter: 'bandpass', f0: 500, f1: 1800, q: 3 });
    [0, 0.12, 0.24, 0.36].forEach((at) => tone({ type: 'sine', f0: 380, f1: 760, dur: 0.06, vol: 0.06, at }));
  },
  tentacle: () => {
    noise({ dur: 0.35, vol: 0.26, filter: 'lowpass', f0: 900, f1: 200 });
    tone({ type: 'triangle', f0: 140, f1: 60, dur: 0.3, vol: 0.2 });
  },
  pocketPop: () => {
    tone({ type: 'sine', f0: 900, f1: 300, dur: 0.12, vol: 0.14 });
    noise({ dur: 0.35, vol: 0.12, filter: 'highpass', f0: 2500, at: 0.04 });
  },
  // 深海のクラゲ：ぽよん
  boing: () => {
    tone({ type: 'sine', f0: 210, f1: 480, dur: 0.13, vol: 0.13 });
    tone({ type: 'sine', f0: 420, f1: 300, dur: 0.2, vol: 0.08, at: 0.12, vib: { rate: 14, depth: 30 } });
  },
  pop: () => {
    tone({ type: 'triangle', f0: 260, f1: 520, dur: 0.3, vol: 0.12 });
    noise({ dur: 0.2, vol: 0.3, f0: 2200, f1: 300, at: 0.3 });
  },
  dodge: () => noise({ dur: 0.16, vol: 0.14, filter: 'bandpass', f0: 700, f1: 3200, q: 1.5 }),
  flameUp: () => noise({ dur: 0.55, vol: 0.28, f0: 350, f1: 2200 }),
  agony: () => tone({ f0: 170, f1: 85, dur: 1.2, vol: 0.1, vib: { rate: 7, depth: 12 } }),
  ding: () => {
    tone({ type: 'sine', f0: 1760, dur: 0.9, vol: 0.14 });
    tone({ type: 'sine', f0: 2640, dur: 0.5, vol: 0.05 });
  },
  rageHit: () => {
    tone({ type: 'triangle', f0: 95, f1: 48, dur: 0.09, vol: 0.28 });
    noise({ dur: 0.05, vol: 0.12, f0: 400 });
  },
  inhale: (o = {}) => noise({ dur: o.dur ?? 2.8, vol: 0.22, filter: 'bandpass', f0: 180, f1: 2400, q: 1.5, swell: true }),
  kiin: () => tone({ type: 'sine', f0: 2900, dur: 1.2, vol: 0.18 }),
  titleDon: () => {
    tone({ type: 'triangle', f0: 75, f1: 32, dur: 0.6, vol: 0.55 });
    noise({ dur: 0.35, vol: 0.35, f0: 700, f1: 100 });
  },
  voice: () => tone({ type: 'triangle', f0: 68, dur: 1.4, vol: 0.12, attack: 0.15, vib: { rate: 5, depth: 4 } }),
  // ---------- 逃走パート ----------
  // ひびの岩が崩れ落ちる「ガラガラ」
  rockfall: () => {
    noise({ dur: 1.1, vol: 0.3, f0: 900, f1: 180, q: 0.8 });
    [0, 0.12, 0.26, 0.41, 0.6].forEach((at, i) => tone({ type: 'triangle', f0: 160 - i * 14, f1: 60, dur: 0.16, vol: 0.2, at }));
  },
  // 溶岩が扉の外に押し寄せる「ドン」
  lavaSlam: () => {
    tone({ type: 'triangle', f0: 90, f1: 30, dur: 0.6, vol: 0.5 });
    noise({ dur: 0.8, vol: 0.32, f0: 700, f1: 90 });
  },
  // 星珠を取った「チン」（出口が開いた）
  starOrb: () => {
    tone({ type: 'sine', f0: 1568, dur: 1.0, vol: 0.15 });
    tone({ type: 'sine', f0: 2349, dur: 0.7, vol: 0.07, at: 0.08 });
    tone({ type: 'triangle', f0: 784, dur: 0.5, vol: 0.06, at: 0.02 });
  },
  // 床の穴へ落ちる
  fall: () => tone({ type: 'triangle', f0: 600, f1: 120, dur: 0.5, vol: 0.12 }),
  // 星珠が紋章の穴にはまる（1つごとに少しずつ高く。o.i：何個目か）
  emblemSocket: (o = {}) => {
    const f = 523 * 2 ** ((o.i ?? 0) / 12 * 2);
    tone({ type: 'sine', f0: f, dur: 0.8, vol: 0.13 });
    tone({ type: 'triangle', f0: f / 2, dur: 0.3, vol: 0.12 });
  },
  // 海が割れる・大洪水
  flood: (o = {}) => {
    const d = o.dur ?? 3;
    noise({ dur: d, vol: 0.34, filter: 'lowpass', f0: 300, f1: 1800, swell: true });
    tone({ type: 'triangle', f0: 40, f1: 60, dur: d, vol: 0.2 });
  },
  // 海竜の咆哮
  roar: () => {
    tone({ type: 'sawtooth', f0: 110, f1: 70, dur: 1.4, vol: 0.12, vib: { rate: 8, depth: 10 } });
    noise({ dur: 1.4, vol: 0.18, filter: 'bandpass', f0: 500, f1: 260, q: 1.2 });
  },
  // 海竜の咆哮（録音 dragon-roar があれば、それ。ボスの咆哮は roar のまま）
  dragonRoar: () => dragonVoice(VOICE_VOL.roar) || SFX.roar(),
  // スマホのアラームの振動「ブーッ」
  buzz: (o = {}) => {
    const v = o.vol ?? 1; // 大きさの倍率（目覚めで、振動が遠くなる）
    tone({ type: 'square', f0: 62, dur: 0.42, vol: 0.12 * v, attack: 0.02, vib: { rate: 30, depth: 6 } });
    noise({ dur: 0.42, vol: 0.05 * v, filter: 'lowpass', f0: 180 });
  },
  // 朝の鳥のさえずり（ちゅんちゅん）。vol：大きさの倍率（遠くの鳥は小さく）
  birds: (o = {}) => {
    const base = 2600 + Math.random() * 500;
    const v = o.vol ?? 1;
    [0, 0.11, 0.42, 0.52].forEach((at, i) => tone({ type: 'sine', f0: base + (i % 2) * 300, f1: base + 700, dur: 0.07, vol: 0.05 * v, at }));
  },
  // 目覚め：時計の秒針「チッ」
  tick: () => tone({ type: 'square', f0: 2400, dur: 0.012, vol: 0.018 }),
  // ---- 部屋の空気（quality3.md。RoomAmbience）：どれも小さく ----
  // 水星：熱くなる・冷えるで、床や岩が「ぱきっ」と小さくきしむ
  ping: () => {
    noise({ dur: 0.04, vol: 0.05, filter: 'highpass', f0: 3200 });
    tone({ type: 'triangle', f0: 1700 + Math.random() * 500, f1: 1200, dur: 0.05, vol: 0.025 });
  },
  // 水星：明るさが切り替わるときの低いうなり
  lowHum: () => tone({ type: 'sine', f0: 58, f1: 52, dur: 1.4, vol: 0.05, attack: 0.3 }),
  // 遠い雷（ごく小さく。金星・木星）
  farThunder: () => {
    noise({ dur: 1.6, vol: 0.035, filter: 'lowpass', f0: 260, f1: 90, attack: 0.15 });
    tone({ type: 'triangle', f0: 48, f1: 36, dur: 1.2, vol: 0.04, attack: 0.2 });
  },
  // 火星：砂がさらさら鳴る（砂嵐の前）
  sandHiss: () => noise({ dur: 1.1, vol: 0.035, filter: 'highpass', f0: 3800, f1: 2600, swell: true }),
  // 土星：水の小さなしぶき・波紋
  ripple: () => tone({ type: 'sine', f0: 620 + Math.random() * 200, f1: 380, dur: 0.09, vol: 0.03 }),
  // 土星：回し車（水車）のきしみ
  wheelCreak: () => tone({ type: 'triangle', f0: 180, f1: 150, dur: 0.35, vol: 0.025, vib: { rate: 20, depth: 10 } }),
  // 天王星：雪がさらさら流れ落ちる
  snowSift: () => noise({ dur: 1.4, vol: 0.025, filter: 'highpass', f0: 4200, f1: 3000, swell: true }),
  // 目覚め：寝息（すう……）
  breath: () => noise({ dur: 1.3, vol: 0.035, filter: 'lowpass', f0: 500, f1: 900, swell: true }),
  // ボスの目のまばたき（攻撃のあと。第1〜3段階で同じ音）：小さく、はっきりした「ぱち」
  eyeBlink: () => {
    noise({ dur: 0.035, vol: 0.09, filter: 'bandpass', f0: 1500, q: 3 });
    tone({ type: 'triangle', f0: 700, f1: 420, dur: 0.05, vol: 0.06, at: 0.11 });
  },
  // 目覚め：まばたき（小さく「ぱち」）
  blink: () => {
    noise({ dur: 0.04, vol: 0.04, filter: 'bandpass', f0: 1800, q: 2 });
    tone({ type: 'sine', f0: 900, f1: 600, dur: 0.04, vol: 0.02, at: 0.12 });
  },
  // 目覚め：枕が床に落ちる「ぽふっ」
  softThud: () => noise({ dur: 0.22, vol: 0.09, filter: 'lowpass', f0: 420, f1: 160 }),
  // 目覚め：スーパーボールが跳ねる「ぽん」。vol：大きさの倍率
  ballBounce: (o = {}) => {
    const v = o.vol ?? 1;
    tone({ type: 'triangle', f0: 620, f1: 340, dur: 0.09, vol: 0.13 * v });
    noise({ dur: 0.03, vol: 0.05 * v, filter: 'highpass', f0: 2000 });
  },
  // 目覚め：スーパーボールが床を転がる（だんだん小さく）
  ballRoll: () => noise({ dur: 1.0, vol: 0.035, filter: 'bandpass', f0: 1400, f1: 700, q: 2 }),
  // 目覚め：廊下のスリッパの足音（ぱた）。vol：近づくほど大きく
  slipper: (o = {}) => {
    const v = o.vol ?? 1;
    noise({ dur: 0.07, vol: 0.1 * v, filter: 'bandpass', f0: 700, q: 1.2 });
    noise({ dur: 0.05, vol: 0.06 * v, filter: 'bandpass', f0: 1200, q: 1.5, at: 0.09 });
  },
  // 目覚め：カーテンを一気に開ける「シャッ」
  curtain: () => {
    noise({ dur: 0.32, vol: 0.16, filter: 'bandpass', f0: 2200, f1: 900, q: 1.1 });
    for (let i = 0; i < 4; i++) tone({ f0: 1900 + i * 150, dur: 0.02, vol: 0.02, at: i * 0.05 });
  },
  // 目覚め：洪水の低い轟きが、同じ低い音のまま、だんだん細かく刻まれて、スマホの振動になる（切り替えない）
  rumbleToBuzz: (o = {}) => {
    const dur = o.dur ?? 3;
    const t = now();
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(48, t);
    osc.frequency.linearRampToValueAtTime(62, t + dur);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.linearRampToValueAtTime(180, t + dur);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.7, t);
    ng.gain.linearRampToValueAtTime(0.25, t + dur);
    // 刻み：音量をゆらす速さを、ゆっくり（1.5回/秒）→ 細かく（28回/秒）へ
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(1.5, t);
    lfo.frequency.exponentialRampToValueAtTime(28, t + dur);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0.15, t);
    depth.gain.linearRampToValueAtTime(0.5, t + dur);
    const chop = ctx.createGain();
    chop.gain.value = 0.5;
    lfo.connect(depth).connect(chop.gain);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.6);
    g.gain.setValueAtTime(0.16, t + dur - 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(chop);
    src.connect(lp).connect(ng).connect(chop);
    chop.connect(g).connect(sfxBus);
    for (const n of [osc, src, lfo]) {
      n.start(t);
      n.stop(t + dur + 0.05);
    }
  },
  // 目覚め：遠くの車（ほぼ無音の部屋の、かすかな外の音）
  distantCar: () => noise({ dur: 2.6, vol: 0.025, filter: 'lowpass', f0: 260, f1: 520, q: 0.7, swell: true }),
  // 目覚め：染みが映った瞬間の、海竜の低い声（ほんの一瞬、かすかに。1回だけ）
  dragonWhisper: () => dragonVoice(VOICE_VOL.whisper, 0.8) || tone({ type: 'triangle', f0: 54, f1: 46, dur: 0.9, vol: 0.035, attack: 0.3, vib: { rate: 5, depth: 3 } }),
  // 目覚め：黒い点のところの、ボス戦の高い耳鳴り（ごく小さく）
  kiinSoft: () => tone({ type: 'sine', f0: 2900, dur: 1.8, vol: 0.018, attack: 0.5 }),
  // 目覚め：スマホの着信音（短い2音のくり返し）
  phoneRing: () => [0, 0.14, 0.42, 0.56, 0.84, 0.98].forEach((at, i) => tone({ type: 'sine', f0: i % 2 ? 1760 : 1320, dur: 0.12, vol: 0.05, at })),
  // 布団のこすれる音（ごそごそ）
  rustle: (o = {}) => noise({ dur: o.dur ?? 0.5, vol: 0.09, filter: 'bandpass', f0: 1800, f1: 900, q: 0.8, swell: true }),
  // ---- 天王星（雪山。src/objects/SnowMountain.js） ----
  // 吹雪の予兆：霧氷がきしむ（低くこすれる音が2回）
  rimeCreak: () => {
    tone({ type: 'triangle', f0: 260, f1: 190, dur: 0.5, vol: 0.05, vib: { rate: 18, depth: 14 } });
    tone({ type: 'triangle', f0: 230, f1: 170, dur: 0.45, vol: 0.04, at: 0.6, vib: { rate: 22, depth: 12 } });
    noise({ dur: 0.08, vol: 0.05, filter: 'bandpass', f0: 2600, q: 3, at: 0.5 });
  },
  // 体が氷に包まれる（ぴしぴしと育つ、澄んだ音）
  freeze: () => {
    [1800, 2300, 2900].forEach((f, i) => tone({ type: 'sine', f0: f, f1: f * 1.2, dur: 0.18, vol: 0.05, at: i * 0.12 }));
    noise({ dur: 0.45, vol: 0.06, filter: 'highpass', f0: 3000, attack: 0.2 });
  },
  // 氷が割れて、体が動けるようになる
  thaw: () => {
    noise({ dur: 0.16, vol: 0.16, filter: 'bandpass', f0: 2600, f1: 1400, q: 1.4 });
    tone({ type: 'square', f0: 1400, f1: 500, dur: 0.12, vol: 0.05 });
    noise({ dur: 0.3, vol: 0.06, filter: 'highpass', f0: 4000, at: 0.08 });
  },
  // 雪庇が崩れる（ばきっ → どさどさ）
  cornice: () => {
    noise({ dur: 0.1, vol: 0.2, filter: 'bandpass', f0: 1800, q: 1.2 });
    noise({ dur: 0.7, vol: 0.18, filter: 'lowpass', f0: 900, f1: 180, at: 0.08 });
    tone({ type: 'triangle', f0: 110, f1: 50, dur: 0.35, vol: 0.2, at: 0.1 });
  },
  // 雪崩（低く長いごうごう）
  avalanche: () => {
    noise({ dur: 2.8, vol: 0.28, filter: 'lowpass', f0: 520, f1: 140, attack: 0.15 });
    tone({ type: 'triangle', f0: 52, f1: 38, dur: 2.6, vol: 0.12, attack: 0.3 });
  },
  // 薄氷にひびが入る（ぴしっ）
  thinCrack: () => [0, 0.05, 0.11].forEach((at) => noise({ dur: 0.05, vol: 0.07, filter: 'bandpass', f0: 3400, q: 4, at })),
  // 氷塊が氷の上を滑る（しゃーっ）／止まる（ごとっ）
  blockSlide: () => noise({ dur: 0.35, vol: 0.05, filter: 'bandpass', f0: 1500, f1: 900, q: 1.5 }),
  blockStop: () => {
    tone({ type: 'triangle', f0: 150, f1: 70, dur: 0.14, vol: 0.2 });
    noise({ dur: 0.08, vol: 0.1, f0: 600 });
  },
  // ロープを引く（ぎゅっ）。氷塊が元の場所に戻る
  rope: () => {
    noise({ dur: 0.3, vol: 0.09, filter: 'bandpass', f0: 900, f1: 400, q: 2 });
    tone({ type: 'triangle', f0: 220, f1: 330, dur: 0.18, vol: 0.06, at: 0.2 });
  },
  // 逃走パートの熱風の予兆（ゴーッ）
  hotWind: () => noise({ dur: 1.6, vol: 0.22, filter: 'bandpass', f0: 260, f1: 900, q: 1.1, swell: true }),

  // ---- 深海の部屋（Atmosphere。quality2.md） ----
  // 大きな影が横切るときの、遠くの低いうなり声（1回。何の声かは分からないまま）
  leviathan: () => {
    if (dragonVoice(VOICE_VOL.shadow, 0.6)) return; // 録音を低くゆっくり
    tone({ type: 'triangle', f0: 44, f1: 31, dur: 3.2, vol: 0.13, attack: 0.9, vib: { rate: 3.5, depth: 3 } });
    tone({ type: 'sine', f0: 88, f1: 64, dur: 2.6, vol: 0.04, attack: 1.0, at: 0.3, vib: { rate: 4.5, depth: 5 } });
    noise({ dur: 3.0, vol: 0.06, filter: 'lowpass', f0: 180, f1: 90, swell: true });
  },
  // 遠くの鳴き声（くじらのような、長く低い声。小さく）
  whale: () => {
    tone({ type: 'sine', f0: 210, f1: 138, dur: 2.4, vol: 0.03, attack: 0.6, vib: { rate: 2.2, depth: 6 }, slide: 'linear' });
    tone({ type: 'sine', f0: 138, f1: 176, dur: 1.7, vol: 0.022, attack: 0.4, at: 2.0, vib: { rate: 2, depth: 4 }, slide: 'linear' });
  },
  // 空気だまりで息を吸う「ぷはっ」
  puha: () => {
    noise({ dur: 0.09, vol: 0.12, filter: 'bandpass', f0: 1400, f1: 700, q: 1.2 });
    noise({ dur: 0.45, vol: 0.06, filter: 'lowpass', f0: 600, f1: 1400, at: 0.08, swell: true });
  },

  // ---- 天王星の深い氷の底（DeepIce。uranus2.md） ----
  // 吹き上げの予兆：下から低い音がのぼってくる
  updraftWarn: () => {
    tone({ type: 'triangle', f0: 48, f1: 110, dur: 2.6, vol: 0.07, attack: 0.8, slide: 'linear' });
    noise({ dur: 2.6, vol: 0.05, filter: 'bandpass', f0: 200, f1: 900, q: 1.2, swell: true });
    tone({ type: 'triangle', f0: 230, f1: 170, dur: 0.4, vol: 0.03, at: 1.2, vib: { rate: 20, depth: 12 } });
  },
  // 結晶が落ちる前の、天井のきらめき（澄んだ小さな音）
  crystalWarn: () => [2600, 3300].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.25, vol: 0.025, at: i * 0.08 })),
  // 結晶が床に刺さる
  crystalLand: () => {
    tone({ type: 'sine', f0: 1900, f1: 1500, dur: 0.35, vol: 0.05 });
    noise({ dur: 0.08, vol: 0.08, filter: 'bandpass', f0: 2400, q: 2 });
  },
  // 刺さった結晶が砕ける
  crystalShatter: () => [0, 0.04, 0.09].forEach((at, i) => tone({ type: 'sine', f0: 2200 + i * 500, f1: 1400, dur: 0.18, vol: 0.03, at })),
  // 遠くで氷がきしむ（下の層の環境音。小さく）
  deepCreak: () => tone({ type: 'triangle', f0: 140 + Math.random() * 60, f1: 95, dur: 0.9, vol: 0.03, attack: 0.2, vib: { rate: 14 + Math.random() * 10, depth: 8 } }),
  // 凍りの前線がせり上がりはじめる（低いきしみ）
  iceGroan: () => {
    tone({ type: 'triangle', f0: 90, f1: 55, dur: 1.6, vol: 0.1, attack: 0.2, vib: { rate: 9, depth: 10 } });
    noise({ dur: 1.2, vol: 0.06, filter: 'bandpass', f0: 1800, f1: 600, q: 2 });
  },

  // 床に転がり落ちる「ドサッ」
  thud: () => {
    tone({ type: 'triangle', f0: 120, f1: 50, dur: 0.25, vol: 0.2 });
    noise({ dur: 0.2, vol: 0.14, f0: 500, f1: 150 });
  },
};

// 霧の部屋の歌（feedback1.md 1-1）：ふしごとの [高さ, はじまる秒, 長さ]。8ふし、約19秒。
// 前半の4ふしは前からある短いふし、後半はそれが高くなり、うしろに低い声が重なって、最後はゆっくり下りて終わる
const SONG = [
  { at: 0, notes: [523, 587, 659] },
  { at: 2.1, notes: [659, 587, 494] },
  { at: 4.2, notes: [440, 494, 523] },
  { at: 6.3, notes: [587, 523, 440] },
  { at: 8.4, notes: [523, 659, 784], low: 262 },
  { at: 10.5, notes: [880, 784, 659], low: 220 },
  { at: 12.6, notes: [698, 659, 587, 494], low: 196 },
  { at: 14.9, notes: [523, 494, 440], slow: 1.9, low: 110 },
];
export const SONG_PHRASES = SONG.map((p) => p.at * 1000); // ふしのはじまり（ミリ秒）
const SONG_MS = 19000;

// ---------- 録音した声（feedback1.md 4-3） ----------
// public/audio/ に置くと、作った音のかわりに鳴る（mp3 か ogg。なければ作った音のまま）。
//   venus-song：霧の部屋の歌　dragon-roar：海竜の鳴き声（登場の咆哮・深海の大きな影のうなり・目覚めのかすかな声）
// 録音の大きさはまちまちなので、いちばん大きい所（peak）をそろえてから、下の VOICE_VOL を掛ける
const VOICE_VOL = { song: 0.5, roar: 0.9, shadow: 0.35, whisper: 0.1 };
const voices = {};
async function loadVoice(name) {
  for (const ext of ['mp3', 'ogg']) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}audio/${name}.${ext}`);
      // 開発用のサーバーは、ないファイルにも index.html を返す
      if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) continue;
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      let peak = 0.01;
      for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) if (Math.abs(v) > peak) peak = Math.abs(v);
      voices[name] = { buf, norm: 1 / peak };
      return;
    } catch {
      // 読めないファイルは、ないのと同じ
    }
  }
}
// 録音を1回鳴らす（gain につなぐ。rate：速さと高さ）
function voiceNode(name, gain, rate = 1) {
  const src = ctx.createBufferSource();
  src.buffer = voices[name].buf;
  src.playbackRate.value = rate;
  src.connect(gain);
  src.start();
  return src;
}
// 海竜の声：録音があれば鳴らして true
function dragonVoice(vol, rate = 1) {
  const v = voices['dragon-roar'];
  if (!v) return false;
  const g = ctx.createGain();
  g.gain.value = vol * v.norm;
  g.connect(sfxBus);
  voiceNode('dragon-roar', g, rate);
  return true;
}

// ---------- 鳴り続ける音 ----------
const LOOPS = {
  // 霧の部屋の歌：はじめから終わりまで1回。大きさは setLevel(0〜1)（離れるほど小さく）。長さは handle.ms
  venusSong: () => {
    const g = ctx.createGain();
    g.connect(sfxBus);
    const v = voices['venus-song'];
    if (v) {
      const max = VOICE_VOL.song * v.norm;
      g.gain.value = max;
      return { gain: g, nodes: [voiceNode('venus-song', g)], max, ms: v.buf.duration * 1000 };
    }
    for (const p of SONG) {
      const k = p.slow ?? 1;
      p.notes.forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.6 * k, vol: 0.05, at: p.at + i * 0.46 * k, attack: 0.12 * k, vib: { rate: 5, depth: 4 }, bus: g }));
      if (p.low) tone({ type: 'sine', f0: p.low, dur: 2.2 * k, vol: 0.03, at: p.at, attack: 0.5, vib: { rate: 4, depth: 2 }, bus: g });
    }
    return { gain: g, nodes: [], max: 1, ms: SONG_MS };
  },
  // 部屋の空気（quality3.md。RoomAmbience）：部屋ごとの小さな環境音。o.f：ノイズの帯の高さ（Hz）、o.q：帯の狭さ、
  // o.hum：低い音の高さ（Hz。なければ鳴らさない）、o.max：いちばん大きいときの音量（小さく）、o.lfo：ゆっくりふくらむ速さ（Hz）
  roomAir: (o = {}) => {
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const sw = ctx.createGain();
    sw.gain.value = 0.8;
    const nodes = [];
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = o.f ?? 400;
    f.Q.value = o.q ?? 0.8;
    src.connect(f).connect(sw);
    nodes.push(src);
    if (o.hum) {
      const h = ctx.createOscillator();
      h.type = 'sine';
      h.frequency.value = o.hum;
      const hg = ctx.createGain();
      hg.gain.value = o.humVol ?? 0.6;
      h.connect(hg).connect(sw);
      nodes.push(h);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = o.lfo ?? 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 0.3;
    lfo.connect(lg).connect(sw.gain);
    nodes.push(lfo);
    sw.connect(g).connect(sfxBus);
    for (const n of nodes) n.start();
    return { gain: g, nodes, max: o.max ?? 0.05 };
  },
  // ボスが現れるムービーの円環：玉が1つ現れるたびに1つ重ねる低い音（o.f：高さ）。少しずらした2つの音でうなる
  orbTone: (o = {}) => {
    const f = o.f ?? 55;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const nodes = [f, f * 1.007].map((fr) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = fr;
      osc.connect(g);
      osc.start();
      return osc;
    });
    g.connect(sfxBus);
    g.gain.exponentialRampToValueAtTime(0.03, now() + 0.35);
    return { gain: g, nodes, max: 0.045 };
  },
  // 炎の空間のごうごう（ボスが降りてくる前）
  fireRoar: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 380;
    f.Q.value = 0.7;
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 0.6;
    lg.gain.value = 120;
    lfo.connect(lg).connect(f.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    lfo.start();
    g.gain.exponentialRampToValueAtTime(0.16, now() + 0.8);
    return { gain: g, nodes: [src, lfo], max: 0.22 };
  },
  // 最終奥義の溶岩のうなり
  lava: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 46;
    const og = ctx.createGain();
    og.gain.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g);
    o.connect(og).connect(g);
    g.connect(sfxBus);
    src.start();
    o.start();
    g.gain.exponentialRampToValueAtTime(0.25, now() + 1.5);
    return { gain: g, nodes: [src, o] };
  },
  // 木星の豪雨（ざあざあ鳴り続ける）。高い「シャー」を削って（低い方だけ通す）、低めのこもった雨音にする。
  // 音量は控えめ（前の半分）で、1秒かけて大きくなる
  rainLoop: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const lo = ctx.createBiquadFilter();
    lo.type = 'lowpass';
    lo.frequency.value = 850;
    lo.Q.value = 0.5;
    const hi = ctx.createBiquadFilter();
    hi.type = 'highpass';
    hi.frequency.value = 120; // 低すぎるうなりも少し削る
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now());
    src.connect(lo).connect(hi).connect(g).connect(sfxBus);
    src.start();
    g.gain.linearRampToValueAtTime(0.07, now() + 1.0);
    return { gain: g, nodes: [src] };
  },
  // 土星：水が穴へ吸い込まれていく、ごぼごぼという低い音（鳴り続ける）。音量は setLevel(0〜1)（穴に近いほど大きい）
  drainLoop: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 320;
    f.Q.value = 1.4;
    // ごぼごぼ：ゆっくり揺れる音量
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 3.2;
    const lg = ctx.createGain();
    lg.gain.value = 0.5;
    const wob = ctx.createGain();
    wob.gain.value = 0.6;
    lfo.connect(lg).connect(wob.gain);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(wob).connect(g).connect(sfxBus);
    src.start();
    lfo.start();
    return { gain: g, nodes: [src, lfo], max: 0.16 };
  },
  // 海竜の玉座の間の、低い持続音（入っているあいだ。ThroneHall）
  throneHum: () => {
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = 49;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 73.5;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.15;
    const lg = ctx.createGain();
    lg.gain.value = 0.25;
    const sw = ctx.createGain();
    sw.gain.value = 0.75;
    lfo.connect(lg).connect(sw.gain);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    o1.connect(sw);
    o2.connect(o2g).connect(sw);
    sw.connect(g).connect(sfxBus);
    o1.start();
    o2.start();
    lfo.start();
    return { gain: g, nodes: [o1, o2, lfo], max: 0.12 };
  },
  // 深海の部屋の環境音：海の底の、低く続く「ぼーっ」という音（小さく。ゆっくりふくらんだり、しぼんだり）。setLevel(0〜1)
  deepAmbient: () => {
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 41;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 61.7;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.45;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 160;
    const ng = ctx.createGain();
    ng.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 0.25;
    const sw = ctx.createGain();
    sw.gain.value = 0.75;
    lfo.connect(lg).connect(sw.gain);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    o1.connect(sw);
    o2.connect(o2g).connect(sw);
    src.connect(f).connect(ng).connect(sw);
    sw.connect(g).connect(sfxBus);
    for (const n of [o1, o2, src, lfo]) n.start();
    return { gain: g, nodes: [o1, o2, src, lfo], max: 0.07 };
  },
  // 深海の部屋の渦の「ごーっ」（低いうなり。渦に近いほど大きく。setLevel(0〜1)）
  vortexRoar: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    f.Q.value = 0.8;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.45;
    const lg = ctx.createGain();
    lg.gain.value = 70;
    lfo.connect(lg).connect(f.frequency);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 36;
    const og = ctx.createGain();
    og.gain.value = 0.35;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g);
    o.connect(og).connect(g);
    g.connect(sfxBus);
    for (const n of [src, lfo, o]) n.start();
    return { gain: g, nodes: [src, lfo, o], max: 0.12 };
  },
  // 天王星の深い層の吹き上げ（下から上へ吹く風。setLevel(0〜1)）。吹雪より低く、音が上がっていく
  updraft: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 420;
    f.Q.value = 0.8;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.5;
    const lg = ctx.createGain();
    lg.gain.value = 160;
    lfo.connect(lg).connect(f.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    lfo.start();
    return { gain: g, nodes: [src, lfo], max: 0.16 };
  },
  // 区間7の凍りの前線（氷のきしみが鳴り続ける）
  frostFront: () => {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 62;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 11;
    const lg = ctx.createGain();
    lg.gain.value = 9;
    lfo.connect(lg).connect(o.frequency);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1600;
    f.Q.value = 3;
    const ng = ctx.createGain();
    ng.gain.value = 0.25;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    o.connect(g);
    src.connect(f).connect(ng).connect(g);
    g.connect(sfxBus);
    for (const n of [o, lfo, src]) n.start();
    return { gain: g, nodes: [o, lfo, src], max: 0.08 };
  },
  // 天王星の吹雪の風（鳴り続ける）。音量は setLevel(0〜1)：静かなときは0、予兆でだんだん大きく、吹雪でいちばん大きい
  blizzard: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 700;
    f.Q.value = 0.7;
    // 風の強弱（ゆっくり揺れる高さ）
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const lg = ctx.createGain();
    lg.gain.value = 320;
    lfo.connect(lg).connect(f.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    lfo.start();
    return { gain: g, nodes: [src, lfo], max: 0.2 };
  },
  // 逃走パートのマグマの低いうなり。音量は setLevel(0〜1) で変える（マグマが近いほど大きい）
  magmaHum: () => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 200;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 41;
    const og = ctx.createGain();
    og.gain.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g);
    o.connect(og).connect(g);
    g.connect(sfxBus);
    src.start();
    o.start();
    return { gain: g, nodes: [src, o], max: 0.34 };
  },
};

export const Sound = {
  get ready() {
    return !!ctx;
  },
  get on() {
    return isOn();
  },
  get musicBus() {
    return musicBus;
  },
  get ctx() {
    return ctx;
  },
  get noiseBuffer() {
    return noiseBuf;
  },

  unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = isOn() ? VOLUME.master : 0;
      master.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = VOLUME.sfx;
      muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.Q.value = 0.5;
      muffle.frequency.value = muffleHz ?? 22000;
      sfxBus.connect(muffle);
      muffle.connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = VOLUME.music;
      musicBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      loadVoice('venus-song');
      loadVoice('dragon-roar');
      this.onUnlock?.();
    } catch {
      ctx = null;
    }
  },

  play(name, opts) {
    if (!ctx || !isOn()) return;
    try {
      SFX[name]?.(opts);
    } catch (e) {
      // 鳴らせなくても続ける（開発中だけ知らせる）
      if (import.meta.env.DEV) console.error('Sound', name, e);
    }
  },

  start(name, opts) {
    const dummy = { stop() {}, setLevel() {}, ms: name === 'venusSong' ? SONG_MS : undefined };
    if (!ctx || !LOOPS[name]) return dummy;
    try {
      const h = LOOPS[name](opts);
      const handle = {
        ms: h.ms, // 終わりのある音（歌）の長さ（ミリ秒）
        // 音量を変える（0〜1。h.max が最大。max のない音では何もしない）
        setLevel(k) {
          if (!h.max || !loops.has(handle)) return;
          h.gain.gain.setTargetAtTime(Math.max(0.0001, h.max * Math.min(1, Math.max(0, k))), now(), 0.12);
        },
        stop(fade = 0.4) {
          if (!loops.has(handle)) return;
          loops.delete(handle);
          const t = now();
          h.gain.gain.cancelScheduledValues(t);
          h.gain.gain.setValueAtTime(Math.max(0.0001, h.gain.gain.value), t);
          h.gain.gain.exponentialRampToValueAtTime(0.0001, t + fade);
          h.nodes.forEach((n) => n.stop(t + fade + 0.05));
        },
      };
      loops.add(handle);
      scope?.add(handle);
      return handle;
    } catch {
      return dummy;
    }
  },

  // 効果音をこもらせる（水の中）。hz より高い音を削る。null で元に戻す
  setMuffle(hz) {
    muffleHz = hz ?? null;
    if (muffle) muffle.frequency.setTargetAtTime(Math.min(22000, muffleHz ?? 22000), now(), 0.12);
  },

  // 効果音の名前の一覧（確かめる用）
  names() {
    return Object.keys(SFX);
  },

  // まとまりを開く（前のまとまりは閉じない。閉じるのは、開いた側の責任）
  beginScope() {
    const set = new Set();
    const sc = {
      add: (h) => set.add(h),
      stop(fade = 0.3) {
        for (const h of set) h.stop(fade); // もう止まっている音は、何もしない
        set.clear();
        if (scope === sc) scope = null;
      },
      get size() {
        return [...set].filter((h) => loops.has(h)).length;
      },
    };
    scope = sc;
    return sc;
  },

  // 鳴り続けている音の数（確かめる用）
  get loopCount() {
    return loops.size;
  },

  stopAll(fade = 0.3) {
    for (const h of [...loops]) h.stop(fade);
  },

  toggle() {
    GameState.setMeta({ soundOn: !isOn() });
    if (master) master.gain.setTargetAtTime(isOn() ? VOLUME.master : 0, now(), 0.05);
    return isOn();
  },
};
