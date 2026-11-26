// BGM（DESIGN.md「音」の「BGM」）。コードで鳴らすチップチューン風の曲。外部の音声ファイルは使わない。
//
//   Music.play(name)   その曲にする（今の曲はふっと消えて、次がふっと始まる）。同じ曲なら何もしない
//   Music.stop(秒)     曲を止める（静寂にする）
//
// 曲は下の TRACKS にデータで持つ簡単なシーケンサー。
//   bpm、stepsPerBeat（1拍を何ステップに分けるか）、voices（音の並び）、drones（鳴り続ける低い音）
//   voices の notes は空白区切りで1ステップずつ：音名（A2, C#5, Bb3 …）＝その音を鳴らす、- ＝前の音を伸ばす、. ＝休み。
//   打楽器の voice は K（バスドラム）、k（弱いバスドラム）、s（スネア）、h（ハイハット）、t（機械のカチッ）。
//   voice ごとに長さが違ってよい（それぞれの長さでくり返す）
// 出力は Sound.musicBus（効果音より小さい）。M キーで効果音と一緒に消える。
import { Sound } from './Sound.js';

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function freqOf(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) return null;
  const n = NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((n - 69) / 12);
}

// 「A2 - - . E3」→ [{ step, freq|drum, len }]
function parse(notes) {
  const toks = notes.trim().split(/\s+/);
  const events = [];
  toks.forEach((tk, i) => {
    if (tk === '-') {
      if (events.length && events[events.length - 1].end === i) events[events.length - 1].end = i + 1;
      return;
    }
    if (tk === '.') return;
    const drum = 'Kksht'.includes(tk) && tk.length === 1 ? tk : null;
    events.push({ step: i, end: i + 1, freq: drum ? null : freqOf(tk), drum });
  });
  return { len: toks.length, events };
}

const P = (s) => s; // 読みやすさのため

// ---------- 曲 ----------
// voice：{ type, vol, notes, attack, release, gate（音を鳴らす長さの割合）, vib: { rate, depth }, detune（セント） }
// drone：{ type, freq, vol, lfo: { rate, depth }（音量の揺れ）, filter（lowpass の周波数）, vib }
const TRACKS = {
  // タイトル：静かで不穏。ゆっくりした低い音と、ときどき高い音
  title: {
    bpm: 56,
    stepsPerBeat: 2,
    voices: [
      { type: 'triangle', vol: 0.32, attack: 0.3, release: 1.2, notes: P('A1 - - - - - - - . . . . . . . . F1 - - - - - - - . . . . . . . . D1 - - - - - - - . . . . . . . . E1 - - - - - - - . . . . E1 - - -') },
      { type: 'square', vol: 0.035, release: 0.8, gate: 0.3, notes: P('. . . . . . . . . . . . . E6 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . F6 . . . . . . . . . . . . . . . . B5 . . . . . .') },
    ],
    drones: [{ type: 'sine', freq: 55, vol: 0.05, lfo: { rate: 0.1, depth: 0.04 } }],
  },
  // 赤い部屋：ほぼ音楽にしない。低くうなる持続音と、心臓の鼓動
  hub: {
    bpm: 70,
    stepsPerBeat: 4,
    voices: [{ type: 'drum', vol: 0.5, notes: P('K k . . . . . . . . . . . . . .') }],
    drones: [
      { type: 'triangle', freq: 41.2, vol: 0.22, lfo: { rate: 0.13, depth: 0.12 } },
      { type: 'sine', freq: 61.7, vol: 0.06, lfo: { rate: 0.07, depth: 0.05 } },
    ],
  },
  // エレベーター：機械の低い動作音（回すときの地鳴りは効果音）
  elevator: {
    bpm: 100,
    stepsPerBeat: 2,
    voices: [{ type: 'drum', vol: 0.12, notes: P('t . . . t . . .') }],
    drones: [
      { type: 'sawtooth', freq: 55, vol: 0.06, filter: 220 },
      { type: 'triangle', freq: 36.7, vol: 0.14, vib: { rate: 3, depth: 0.6 } },
    ],
  },
  // 居間：少し懐かしい
  earth: {
    bpm: 92,
    stepsPerBeat: 2,
    voices: [
      { type: 'triangle', vol: 0.16, gate: 0.85, notes: P('C5 - E5 - G5 - - - A5 - G5 - E5 - - - F5 - E5 - D5 - C5 - D5 - - - - - - - E5 - G5 - C6 - - - B5 - A5 - G5 - - - A5 - G5 - E5 - D5 - C5 - - - - - - -') },
      { type: 'triangle', vol: 0.2, gate: 0.7, notes: P('C3 . G2 . C3 . G2 . A2 . E2 . A2 . E2 . F2 . C3 . F2 . C3 . G2 . D3 . G2 . D3 .') },
    ],
  },
  // 灰色の部屋：冷たく静か
  mercury: {
    bpm: 64,
    stepsPerBeat: 2,
    voices: [{ type: 'sine', vol: 0.07, release: 1.2, gate: 0.4, notes: P('B5 - - - . . . . . . . . F#5 - - - . . . . . . . . . . . . . . . . D6 - - - . . . . . . . . . . . . . . . .') }],
    drones: [{ type: 'sine', freq: 110, vol: 0.035, lfo: { rate: 0.05, depth: 0.03 } }],
  },
  // 霧の部屋：ふわふわ不安定（全音音階、大きく揺れる）
  venus: {
    bpm: 72,
    stepsPerBeat: 2,
    voices: [{ type: 'triangle', vol: 0.12, attack: 0.2, vib: { rate: 4.5, depth: 14 }, notes: P('C5 - - - D5 - - - E5 - - - F#5 - - - G#5 - - - A#5 - - - G#5 - - - E5 - - -') }],
    drones: [{ type: 'triangle', freq: 130.8, vol: 0.05, vib: { rate: 0.3, depth: 3 }, lfo: { rate: 0.2, depth: 0.04 } }],
  },
  // 赤錆の部屋：乾いた緊張
  mars: {
    bpm: 108,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.09, gate: 0.35, notes: P('E2 . E2 F2 . E2 . . E2 . E2 F2 . E2 Bb2 .') },
      { type: 'drum', vol: 0.12, notes: P('h . h . h . h h') },
      { type: 'square', vol: 0.04, gate: 0.2, notes: P('. . . . . . . . . . . . . . . . . . . . . . . . B5 . . . . . . .') },
    ],
  },
  // 嵐の部屋：速くて勢いのある曲
  jupiter: {
    bpm: 152,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.08, gate: 0.6, notes: P('A2 A3 A2 A3 G2 G3 G2 G3 F2 F3 F2 F3 E2 E3 E2 E3') },
      { type: 'square', vol: 0.06, gate: 0.85, notes: P('A4 - C5 - E5 - D5 - C5 - B4 - G4 - B4 - A4 - C5 - E5 - G5 - F5 - E5 - D5 - E5 -') },
      { type: 'drum', vol: 0.3, notes: P('K . h . s . h . K . h . s . h h') },
    ],
  },
  // 輪の部屋：ゆったり回る（3拍子）
  saturn: {
    bpm: 84,
    stepsPerBeat: 1,
    voices: [
      { type: 'triangle', vol: 0.15, gate: 0.9, notes: P('D3 A3 F4 D3 A3 F4 C3 G3 E4 C3 G3 E4 Bb2 F3 D4 Bb2 F3 D4 A2 E3 C#4 A2 E3 C#4') },
      { type: 'sine', vol: 0.06, attack: 0.3, notes: P('A5 - - - - - G5 - - - - - F5 - - - - - E5 - - - - -') },
    ],
  },
  // 傾いた部屋：調子が外れた感じ（ずれた2つの声）
  uranus: {
    bpm: 88,
    stepsPerBeat: 2,
    voices: [
      { type: 'triangle', vol: 0.12, gate: 0.8, notes: P('C5 - F#5 - B4 - F5 - C5 - - - Bb4 - E5 - A4 - D#5 - . . G#4 - - -') },
      { type: 'square', vol: 0.035, gate: 0.8, detune: -38, notes: P('C5 - F#5 - B4 - F5 - C5 - - - Bb4 - E5 - A4 - D#5 - . . G#4 - - -') },
      { type: 'triangle', vol: 0.15, gate: 0.5, notes: P('C3 . . Gb2 . . C3 . F2 . . B2 . . E2 .') },
    ],
  },
  // 深海の部屋：遠くて重い
  neptune: {
    bpm: 48,
    stepsPerBeat: 2,
    voices: [
      { type: 'sine', vol: 0.3, attack: 0.4, release: 1.5, notes: P('D2 - - - - - - - A1 - - - - - - - Bb1 - - - - - - - A1 - - - - - - -') },
      { type: 'triangle', vol: 0.03, release: 2, gate: 0.3, notes: P('A5 . . . . . . . . . . . F5 . . . . . . . . . . . . . . . E5 . . .') },
    ],
    drones: [{ type: 'sine', freq: 36.7, vol: 0.08, lfo: { rate: 0.08, depth: 0.06 } }],
  },
  // ボス戦 フェーズ1：重いテンポ
  boss1: {
    bpm: 76,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.12, gate: 0.8, notes: P('D2 - - - D2 - Eb2 - D2 - - - C2 - Eb2 -') },
      { type: 'drum', vol: 0.45, notes: P('K . . . s . . . K . . K s . . .') },
      { type: 'triangle', vol: 0.06, attack: 0.1, notes: P('D4 - - - - - - - - - - - - - - - Eb4 - - - - - - - D4 - - - C4 - - -') },
    ],
    drones: [{ type: 'sawtooth', freq: 36.7, vol: 0.05, filter: 160 }],
  },
  // フェーズ2：速く熱く
  boss2: {
    bpm: 148,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.09, gate: 0.6, notes: P('D2 D3 D2 D3 F2 F3 F2 F3 G2 G3 G2 G3 A2 A3 Bb2 C3') },
      { type: 'square', vol: 0.06, gate: 0.85, notes: P('D5 - F5 - A5 - G5 F5 E5 - C5 - D5 - - - D5 - F5 - Bb5 - A5 G5 A5 - - - - - - -') },
      { type: 'drum', vol: 0.35, notes: P('K h s h K h s h') },
    ],
  },
  // フェーズ3：暗く速く激しく
  boss3: {
    bpm: 172,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.09, gate: 0.55, notes: P('C2 C3 C2 Db2 C2 C3 C2 G1') },
      { type: 'sawtooth', vol: 0.035, gate: 0.8, notes: P('C5 Eb5 G5 Ab5 G5 Eb5 C5 B4 C5 Eb5 G5 B5 Ab5 G5 Eb5 D5') },
      { type: 'drum', vol: 0.35, notes: P('K h K s K h K s') },
    ],
    drones: [{ type: 'sawtooth', freq: 32.7, vol: 0.05, filter: 140 }],
  },
  // 最終奥義：最高潮
  ultimate: {
    bpm: 184,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.1, gate: 0.55, notes: P('A1 A2 A1 A2 F1 F2 F1 F2 G1 G2 G1 G2 E1 E2 E1 E2') },
      { type: 'square', vol: 0.07, gate: 0.9, notes: P('A5 - E5 - A5 - C6 - B5 - G5 - E5 - G#5 - A5 - C6 - E6 - D6 - C6 - B5 - C6 - B5 -') },
      { type: 'triangle', vol: 0.1, gate: 0.9, notes: P('E4 - - - C4 - - - D4 - - - B3 - - -') },
      { type: 'drum', vol: 0.4, notes: P('K h s h K K s h') },
    ],
  },
  // エンドロール：静かで温かい曲。居間の懐かしい旋律、輪の部屋の回る分散和音、深海の遠い高い音、タイトルの低い音をつなげた印象
  ending: {
    bpm: 78,
    stepsPerBeat: 2,
    voices: [
      { type: 'triangle', vol: 0.15, gate: 0.9, attack: 0.04, release: 0.6, notes: P('E5 - G5 - C6 - - - B5 - A5 - G5 - - - F5 - E5 - D5 - E5 - C5 - - - - - - - A4 - C5 - E5 - - - D5 - C5 - A4 - - - G4 - A4 - C5 - D5 - C5 - - - - - - -') },
      { type: 'triangle', vol: 0.12, gate: 0.85, notes: P('C3 G3 E4 G3 A2 E3 C4 E3 F2 C3 A3 C3 G2 D3 B3 D3') },
      { type: 'sine', vol: 0.035, release: 1.5, gate: 0.3, notes: P('. . . . . . . . . . . . . . G6 . . . . . . . . . . . . . . . E6 . . . . . . . . . . . . . . . C7 . . . . . . . . . . . . . . . D6 .') },
    ],
    drones: [{ type: 'sine', freq: 65.4, vol: 0.05, lfo: { rate: 0.1, depth: 0.04 } }],
  },
  // 逃走パートの回し車：追われる速い曲（低音が駆け足で刻み、上で短い警報のような音）
  escape: {
    bpm: 168,
    stepsPerBeat: 2,
    voices: [
      { type: 'square', vol: 0.09, gate: 0.5, notes: P('D2 D3 D2 D3 D2 D3 C3 D3 Bb1 Bb2 Bb1 Bb2 C2 C3 C2 E3') },
      { type: 'square', vol: 0.05, gate: 0.8, notes: P('D5 - . A4 D5 - E5 - F5 - E5 - D5 - C5 - Bb4 - . F4 Bb4 - C5 - D5 - C5 - A4 - . .') },
      { type: 'triangle', vol: 0.08, gate: 0.4, notes: P('. . . . . . . . . . . . . . A5 . . . . . . . . . . . . . E5 . F5 .') },
      { type: 'drum', vol: 0.32, notes: P('K h s h K K s h') },
    ],
  },
  // 逃走パートの部屋（扉から棚まで）：低く鳴り続ける不安な音と速い鼓動
  escapeRoom: {
    bpm: 132,
    stepsPerBeat: 2,
    voices: [
      { type: 'drum', vol: 0.36, notes: P('K . K . . . . . K . K . . . . .') },
      { type: 'square', vol: 0.04, gate: 0.3, notes: P('. . . . . . . . . . . . . . A5 . . . . . . . . . . . . . . G#5 . .') },
    ],
    drones: [{ type: 'sawtooth', freq: 36.7, vol: 0.07, filter: 180, lfo: { rate: 0.5, depth: 0.3 } }],
  },
  // 正解したあとのムービー：太陽の全景で大きく広がる音（静寂は Music.stop で作る）
  vast: {
    bpm: 50,
    stepsPerBeat: 2,
    voices: [
      { type: 'triangle', vol: 0.22, attack: 1.2, release: 2, notes: P('A2 - - - - - - - F2 - - - - - - - C3 - - - - - - - G2 - - - - - - -') },
      { type: 'triangle', vol: 0.12, attack: 1.2, release: 2, notes: P('E3 - - - - - - - C4 - - - - - - - G3 - - - - - - - D4 - - - - - - -') },
      { type: 'triangle', vol: 0.09, attack: 1.2, release: 2, notes: P('C4 - - - - - - - A4 - - - - - - - E4 - - - - - - - B4 - - - - - - -') },
      { type: 'sine', vol: 0.05, attack: 1.5, release: 2, notes: P('E5 - - - - - - - - - - - - - - - G5 - - - - - - - - - - - - - - -') },
    ],
  },
};

// 逃走パートの回し車：星が進むほど、速く激しくする（escape0 = 水星 … escape6 = 天王星）。ボスの感情が高まっていくのに合わせる
//   2つ目の星から裏のハイハット、4つ目から低いうなりの刻み、6つ目から高い警報のような音を重ねる
for (let i = 0; i < 7; i++) {
  const voices = [...TRACKS.escape.voices];
  if (i >= 1) voices.push({ type: 'drum', vol: 0.2, notes: P('. h . h . h . h') });
  if (i >= 3) voices.push({ type: 'sawtooth', vol: 0.03, gate: 0.45, notes: P('D2 . D2 . D2 . C2 . Bb1 . Bb1 . C2 . C2 .') });
  if (i >= 5) voices.push({ type: 'square', vol: 0.025, gate: 0.3, notes: P('D6 A5 D6 A5 F6 E6 D6 C6 D6 A5 D6 A5 G6 F6 E6 C#6') });
  if (i >= 6) voices.push({ type: 'drum', vol: 0.24, notes: P('K K s K K K s s') });
  TRACKS[`escape${i}`] = { ...TRACKS.escape, bpm: 158 + i * 10, voices };
}
// 木星の豪雨のあと、追い風の区間：明るく盛り上がる（長調、軽い刻み）
TRACKS.escapeBright = {
  bpm: 184,
  stepsPerBeat: 2,
  voices: [
    { type: 'square', vol: 0.08, gate: 0.5, notes: P('D2 D3 A2 D3 G2 G3 D3 G3 B1 B2 F#2 B2 A1 A2 E2 C#3') },
    { type: 'square', vol: 0.05, gate: 0.85, notes: P('F#5 - A5 - D6 - . C#6 B5 - A5 - G5 - F#5 - E5 - . A4 C#5 - E5 - A5 - G5 - F#5 - E5 -') },
    { type: 'triangle', vol: 0.07, gate: 0.4, notes: P('D6 . A5 . F#5 . A5 . G5 . D6 . B5 . G5 .') },
    { type: 'drum', vol: 0.3, notes: P('K h s h K h s h K h s h K K s s') },
  ],
};

const FADE_OUT = 0.8;
const FADE_IN = 1.0;
let current = null; // 今鳴っている曲 { name, out, timer, ... }
let wanted = null; // 鳴らしたい曲（音が有効になる前に頼まれたときも覚えておく）

function playDrum(ctx, out, kind, t, vol) {
  const g = ctx.createGain();
  g.connect(out);
  if (kind === 'K' || kind === 'k') {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(kind === 'K' ? 95 : 80, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    const v = vol * (kind === 'K' ? 1 : 0.55);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.2);
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = Sound.noiseBuffer;
  const f = ctx.createBiquadFilter();
  const len = kind === 's' ? 0.14 : kind === 'h' ? 0.04 : 0.025;
  f.type = kind === 's' ? 'bandpass' : 'highpass';
  f.frequency.value = kind === 's' ? 1800 : kind === 'h' ? 7000 : 3500;
  const v = vol * (kind === 's' ? 0.6 : kind === 'h' ? 0.25 : 0.4);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g);
  src.start(t, Math.random());
  src.stop(t + len + 0.02);
}

function playNote(ctx, out, v, freq, t, dur) {
  const o = ctx.createOscillator();
  o.type = v.type;
  o.frequency.value = freq;
  if (v.detune) o.detune.value = v.detune;
  if (v.vib) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = v.vib.rate;
    lg.gain.value = v.vib.depth;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + (v.release ?? 0.1) + 0.05);
  }
  const g = ctx.createGain();
  const a = Math.min(v.attack ?? 0.01, dur * 0.8);
  const hold = Math.max(a, dur * (v.gate ?? 0.9));
  const rel = v.release ?? 0.08;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v.vol, t + a);
  g.gain.setValueAtTime(v.vol, t + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + hold + rel);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + hold + rel + 0.05);
}

function makeDrone(ctx, out, d) {
  const o = ctx.createOscillator();
  o.type = d.type;
  o.frequency.value = d.freq;
  const g = ctx.createGain();
  g.gain.value = d.vol;
  const nodes = [o];
  let last = o;
  if (d.filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = d.filter;
    last.connect(f);
    last = f;
  }
  if (d.vib) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = d.vib.rate;
    lg.gain.value = d.vib.depth;
    lfo.connect(lg).connect(o.frequency);
    lfo.start();
    nodes.push(lfo);
  }
  if (d.lfo) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = d.lfo.rate;
    lg.gain.value = d.lfo.depth;
    lfo.connect(lg).connect(g.gain);
    lfo.start();
    nodes.push(lfo);
  }
  last.connect(g).connect(out);
  o.start();
  return nodes;
}

function startTrack(name) {
  const ctx = Sound.ctx;
  const def = TRACKS[name];
  if (!ctx || !def || !Sound.musicBus) return null;
  const t0 = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(1, t0 + FADE_IN);
  out.connect(Sound.musicBus);
  const stepDur = 60 / def.bpm / (def.stepsPerBeat ?? 2);
  const voices = def.voices.map((v) => ({ ...v, seq: parse(v.notes) }));
  const drones = (def.drones ?? []).flatMap((d) => makeDrone(ctx, out, d));
  const tr = { name, out, drones, step: 0, nextTime: t0 + 0.05 };
  const schedule = () => {
    while (tr.nextTime < ctx.currentTime + 0.25) {
      for (const v of voices) {
        const i = tr.step % v.seq.len;
        for (const e of v.seq.events) {
          if (e.step !== i) continue;
          if (v.type === 'drum') playDrum(ctx, out, e.drum, tr.nextTime, v.vol);
          else if (e.freq) playNote(ctx, out, v, e.freq, tr.nextTime, (e.end - e.step) * stepDur);
        }
      }
      tr.nextTime += stepDur;
      tr.step += 1;
    }
  };
  schedule();
  tr.timer = setInterval(schedule, 60);
  return tr;
}

function stopTrack(tr, fade) {
  if (!tr) return;
  const ctx = Sound.ctx;
  clearInterval(tr.timer);
  const t = ctx.currentTime;
  tr.out.gain.cancelScheduledValues(t);
  tr.out.gain.setValueAtTime(Math.max(0.0001, tr.out.gain.value), t);
  tr.out.gain.exponentialRampToValueAtTime(0.0001, t + fade);
  setTimeout(() => {
    tr.drones.forEach((n) => {
      try {
        n.stop();
      } catch {
        // すでに止まっている
      }
    });
    tr.out.disconnect();
  }, (fade + 0.3) * 1000);
}

export const Music = {
  get current() {
    return current?.name ?? null;
  },

  play(name) {
    wanted = name;
    if (current?.name === name) return;
    if (!Sound.ready) return; // 音が有効になったら鳴らす（Sound.onUnlock）
    const prev = current;
    current = null;
    stopTrack(prev, FADE_OUT);
    // ふっと消えてから、次がふっと始まる
    setTimeout(
      () => {
        if (wanted !== name || current) return;
        current = startTrack(name);
      },
      prev ? FADE_OUT * 500 : 0,
    );
  },

  stop(fade = FADE_OUT) {
    wanted = null;
    stopTrack(current, fade);
    current = null;
  },
};

// 最初のキー操作で音が有効になったら、そのとき鳴らしたかった曲を始める
Sound.onUnlock = () => {
  if (wanted) {
    const name = wanted;
    wanted = null;
    Music.play(name);
  }
};
