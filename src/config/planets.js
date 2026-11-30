// 惑星データ（DESIGN.md「惑星ステージ共通仕様」「プレイヤーと操作」の表）

export const TILE = 16;
export const BASE_GRAVITY = 900; // 地球の gravityY
export const BASE_DIAMETER_TILES = 64; // 地球の直径（タイル）。他は実直径の比で決まる
const EARTH_KM = 12742;

// name は本当の名前（ネタバレ）。探索パートでは hiddenName（部屋）と orbName（玉）を表示する。
// frame: [主色, 副色]  style: 'solid' | 'patches'（まだら） | 'stripes'（縞）
const RAW = {
  mercury: { name: '水星', hiddenName: '灰色の部屋', orbName: '灰色の玉', km: 4879, gravity: 0.38, frame: [0x9a9a9a, 0x6f6f6f], style: 'solid', interior: 0x17171b },
  venus: { name: '金星', hiddenName: '霧の部屋', orbName: '雲の玉', km: 12104, gravity: 0.9, frame: [0xf2e7bf, 0xd8c78e], style: 'solid', interior: 0x4a3e22 }, // 霧の中の見える円が黒い穴に見えないよう、少し明るい黄土色
  earth: { name: '地球', hiddenName: '居間', orbName: '青い玉', km: 12742, gravity: 1.0, frame: [0x2f6fd8, 0x3fa858], style: 'patches', interior: 0x0c1830 },
  mars: { name: '火星', hiddenName: '赤錆の部屋', orbName: '赤い玉', km: 6779, gravity: 0.38, frame: [0xa5502c, 0x7e3a1e], style: 'solid', interior: 0x230f09 },
  jupiter: { name: '木星', hiddenName: '嵐の部屋', orbName: '縞模様の玉', km: 139820, gravity: 1.8, frame: [0xd9893b, 0x8a5a2b], style: 'stripes', stripe: 6, interior: 0x20140a },
  saturn: { name: '土星', hiddenName: '輪の部屋', orbName: '輪のある玉', km: 116460, gravity: 1.07, frame: [0xe8d9a0, 0xc8b574], style: 'solid', interior: 0x201d0e },
  uranus: { name: '天王星', hiddenName: '傾いた部屋', orbName: '青緑の玉', km: 50724, gravity: 0.89, frame: [0x6fd6d0, 0x4cb0aa], style: 'solid', interior: 0x0b2123 },
  neptune: { name: '海王星', hiddenName: '深海の部屋', orbName: '紺色の玉', km: 49244, gravity: 1.14, frame: [0x2a4cbd, 0x1a3187], style: 'solid', interior: 0x060e28 },
};

export const PLANETS = Object.fromEntries(
  Object.entries(RAW).map(([id, p]) => [
    id,
    {
      id,
      ...p,
      diameterTiles: Math.round((p.km / EARTH_KM) * BASE_DIAMETER_TILES),
      meters: (p.km / 1000).toFixed(1), // 巻尺の表示（本物の100万分の1）
    },
  ]),
);

// 画面に出す名前。逃走パート以降（'escape' 'finale' 'end'）だけ本当の名前を出し、
// それより前（'explore' と、逃走の手前の 'boss'）は見た目の呼び名にする。
const NAME_REVEALED_PHASES = ['escape', 'finale', 'end'];
export function isNameRevealed(phase) {
  return NAME_REVEALED_PHASES.includes(phase);
}

export function displayRoomName(id, phase) {
  return isNameRevealed(phase) ? `${PLANETS[id].name}の部屋` : PLANETS[id].hiddenName;
}

export function displayOrbName(id, phase) {
  return isNameRevealed(phase) ? `${PLANETS[id].name}の玉` : PLANETS[id].orbName;
}

// 最初の部屋（SunHub）の名前。「太陽」も謎の答えなので、明かされるまでは「赤い部屋」。
export function displayHubName(phase) {
  return isNameRevealed(phase) ? '太陽の部屋' : '赤い部屋';
}

// ゲームの題名（タイトル画面・ブラウザのタブ・エンドロール）。英語の題名は石碑の謎「これ何点？」の問いそのもので、
// 答え（黒点）は含まないので、明かされる前も後も同じ（phase は前の形の名残。呼ぶ側を変えずにすむよう残してある）
export const GAME_TITLE = 'What dot is this?';
export function displayGameTitle(_phase) {
  return GAME_TITLE;
}

// エレベーターのカウンターの名前。「公転」も答えにつながるので、明かされるまでは「回転数」。
export function displayCounterLabel(phase) {
  return isNameRevealed(phase) ? '公転数' : '回転数';
}

// 太陽からの順（石碑の穴の並び）
export const PLANET_ORDER = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

// 探索パートの外周の並び。つながる部屋 = RING[(RING_START + ringOffset) % 8]
// 地 → 水 → 火 → 金 → 土 → 木 → 天 → 海（next.md 4。前は 地 → 水 → 金 → 火 → 木 → 土 → 天 → 海）。
// 逃走パートの順（ESCAPE_ORDER。太陽から近い順）は別で、変えない
export const RING = ['earth', 'mercury', 'mars', 'venus', 'saturn', 'jupiter', 'uranus', 'neptune'];
// 「最初の部屋に入る」（ringOffset = 0、扉は閉じたまま）で出発し、1回「回す」（ringOffset = 1）と
// RING[(7 + 1) % 8] = RING[0] = 地球（1-1）につながる。以後 水星 → 火星 → … → 天王星、8回目で海王星。
export const RING_START = 7;

export function roomAt(offset) {
  return RING[(((RING_START + offset) % 8) + 8) % 8];
}

export function offsetOf(planetId) {
  const i = RING.indexOf(planetId);
  return i < 0 ? 0 : (((i - RING_START) % 8) + 8) % 8;
}

export const WALK_SPEED = 180;
export const JUMP_VELOCITY = -420;

// この重力倍率でのジャンプの最大の高さ（px）
export function jumpHeight(gravityMultiplier) {
  return (JUMP_VELOCITY * JUMP_VELOCITY) / (2 * BASE_GRAVITY * gravityMultiplier);
}

export const FONT = '"Hiragino Kaku Gothic ProN","Yu Gothic UI","Yu Gothic","Meiryo",sans-serif';
