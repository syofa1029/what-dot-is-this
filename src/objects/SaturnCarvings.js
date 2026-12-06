// 輪の部屋（土星）の壁の絵（feedback1.md 2-1、DESIGN.md「土星」の「壁の絵」）。
// 仕掛けのそばの石に彫った、文字のない3コマの絵。左から右へ「こうすると、こうなる」。
// 置く場所は stages/saturn.js の puzzle.carvings（x・y は石の板の真ん中の上）。見た目だけ（当たり判定はない）。
const W = 40; // 1コマの大きさ
const H = 38;
const GAP = 8; // コマのあいだ（小さな矢印が入る）
const PAD = 5;
const FLOOR = 32; // コマの中の床の高さ

const STONE = 0x8c8064;
const EDGE_L = 0xb4a67e;
const EDGE_D = 0x4a4230;
const BED = 0x2c261a; // 彫ったくぼみ
const ROCK = 0x9c8e6a;
const WATER = 0x3e78b0;
const FOAM = 0xa8d4f4;
const BALL = 0xd4d8e4;
const MAN = 0xffd890;
const MOVE = 0xff9a4a; // 動く向きの矢印
const IRON = 0xc8b574;

// ---- コマの中の部品（ドットの四角だけで描く。x・y はコマの左上から） ----
const rect = (g, c, x, y, w, h) => g.fillStyle(c, 1).fillRect(x, y, w, h);
const floor = (g, x0 = 0, x1 = W, y = FLOOR) => rect(g, ROCK, x0, y, x1 - x0, H - y);
const water = (g, top, x0 = 0, x1 = W, bottom = FLOOR) => {
  rect(g, WATER, x0, top, x1 - x0, bottom - top);
  rect(g, FOAM, x0, top, x1 - x0, 1);
};
const ball = (g, x, y) => {
  rect(g, BALL, x - 3, y - 4, 6, 8);
  rect(g, BALL, x - 4, y - 3, 8, 6);
  rect(g, 0xffffff, x - 2, y - 3, 2, 2);
};
// 人。y は足元
const man = (g, x, y) => {
  rect(g, MAN, x - 2, y - 12, 4, 4);
  rect(g, MAN, x - 1, y - 8, 2, 5);
  rect(g, MAN, x - 3, y - 7, 6, 1);
  rect(g, MAN, x - 2, y - 3, 1, 3);
  rect(g, MAN, x + 1, y - 3, 1, 3);
};
// 矢印（x・y は先）
const arrow = (g, x, y, dir, len = 7) => {
  for (let i = 0; i < 4; i++) {
    if (dir === 'right') rect(g, MOVE, x - 1 - i, y - i, 1, i * 2 + 1);
    if (dir === 'up') rect(g, MOVE, x - i, y + i, i * 2 + 1, 1);
    if (dir === 'down') rect(g, MOVE, x - i, y - i, i * 2 + 1, 1);
  }
  if (dir === 'right') rect(g, MOVE, x - len, y - 1, len - 4, 3);
  if (dir === 'up') rect(g, MOVE, x - 1, y + 4, 3, len - 4);
  if (dir === 'down') rect(g, MOVE, x - 1, y - len, 3, len - 4);
};
const gate = (g, x, y) => {
  for (let i = 0; i < 3; i++) rect(g, IRON, x + i * 3, y, 1, 16);
  rect(g, IRON, x, y + 4, 7, 1);
  rect(g, IRON, x, y + 11, 7, 1);
};
const spring = (g, x, top) => {
  const n = 4;
  for (let i = 0; i < n; i++) rect(g, IRON, x - 5 + (i % 2) * 2, Math.round(top + 2 + (i * (FLOOR - top - 2)) / n), 8, 1);
  rect(g, IRON, x - 6, top, 12, 2);
};
// 谷底の穴（床の切れ目）
const holeFloor = (g) => {
  floor(g, 0, 21);
  floor(g, 31, W);
};
// 格子から管を通って口へ（右上の格子 → 下 → 左の口）
const pipe = (g) => {
  rect(g, ROCK, 12, 14, W - 12, H - 14);
  rect(g, BED, 26, 14, 9, 17);
  rect(g, BED, 12, 22, 20, 9);
  for (let x = 26; x < 35; x += 3) rect(g, IRON, x, 14, 1, 3);
  rect(g, IRON, 26, 13, 9, 1);
};

const PANELS = {
  // 水門の穴：玉を押す → 穴にはまる → 水が上がる
  drain: [
    (g) => (holeFloor(g), water(g, 22), man(g, 5, 24), ball(g, 12, 23), arrow(g, 27, 16, 'right', 10)),
    (g) => (holeFloor(g), water(g, 22), ball(g, 26, 33), arrow(g, 26, 27, 'down', 12)),
    (g) => (holeFloor(g), water(g, 10), ball(g, 26, 33), arrow(g, 8, 14, 'up', 12), arrow(g, 18, 14, 'up', 12)),
  ],
  // 谷：水が低いと届かない → 水が上がると玉も浮く → 玉に乗って梁へ
  ride: [
    (g) => (floor(g), water(g, 26, 0, 30), rect(g, ROCK, 30, 12, 10, 26), ball(g, 20, 26), arrow(g, 7, 14, 'up', 10)),
    (g) => (floor(g), water(g, 18, 0, 30), rect(g, ROCK, 30, 12, 10, 26), ball(g, 20, 18), arrow(g, 20, 3, 'up', 9)),
    (g) => (floor(g), water(g, 18, 0, 30), rect(g, ROCK, 30, 12, 10, 26), ball(g, 20, 18), man(g, 20, 14), arrow(g, 35, 5, 'right', 9)),
  ],
  // 棚の板：門は閉じている → 板に玉を乗せる → 乗っているあいだ門が上がる
  plate: [
    (g) => (floor(g), rect(g, IRON, 5, FLOOR - 2, 13, 2), gate(g, 29, 16)),
    (g) => (floor(g), rect(g, IRON, 5, FLOOR - 2, 13, 2), ball(g, 11, 10), arrow(g, 11, 26, 'down', 10), gate(g, 29, 16)),
    (g) => (floor(g), rect(g, IRON, 5, FLOOR - 1, 13, 1), ball(g, 11, 27), gate(g, 29, 1), man(g, 23, FLOOR), arrow(g, 38, 26, 'right', 9)),
  ],
  // 格子：玉を格子へ → 管の中を通る → 低い水の上へ出てくる
  grate: [
    (g) => (pipe(g), water(g, 32, 0, 12, H), ball(g, 19, 10), arrow(g, 32, 8, 'right', 8)),
    (g) => (pipe(g), water(g, 32, 0, 12, H), ball(g, 30, 25), arrow(g, 30, 12, 'down', 10)),
    (g) => (pipe(g), water(g, 32, 0, 12, H), ball(g, 6, 28), rect(g, MOVE, 13, 25, 14, 3), rect(g, MOVE, 14, 24, 1, 5), rect(g, MOVE, 15, 23, 1, 7)),
  ],
  // 留め金：玉をばねの上へ → 沈んで縮む。上に乗る → 跳ね上がる
  latch: [
    (g) => (floor(g), water(g, 12), spring(g, 20, 24), ball(g, 20, 12), arrow(g, 20, 22, 'down', 6)),
    (g) => (floor(g), water(g, 12), spring(g, 20, 28), ball(g, 20, 23), man(g, 20, 19)),
    (g) => (floor(g), water(g, 22), spring(g, 20, 24), ball(g, 20, 20), man(g, 20, 15), arrow(g, 8, 3, 'up', 13), arrow(g, 32, 3, 'up', 13)),
  ],
};

// 石の板に3コマの絵を彫る。x は板の真ん中、y は板の上。post：板の下の柱を、その高さまで伸ばす（背景の石の柱）
export function drawCarving(scene, kind, x, y, { post = null, depth = -0.9 } = {}) {
  const w = W * 3 + GAP * 2 + PAD * 2;
  const h = H + PAD * 2;
  const left = Math.round(x - w / 2);
  const out = [];
  if (post !== null) {
    const p = scene.add.graphics().setDepth(depth - 0.01);
    rect(p, 0x4a4432, left + w / 2 - 14, y + h, 28, post - y - h);
    rect(p, 0x5c5540, left + w / 2 - 14, y + h, 4, post - y - h);
    for (let yy = y + h + 16; yy < post; yy += 16) rect(p, 0x383324, left + w / 2 - 14, yy, 28, 1);
    out.push(p);
  }
  const b = scene.add.graphics({ x: left, y }).setDepth(depth);
  rect(b, EDGE_D, -2, -2, w + 4, h + 4);
  rect(b, STONE, 0, 0, w, h);
  rect(b, EDGE_L, 0, 0, w, 2);
  rect(b, EDGE_L, 0, 0, 2, h);
  out.push(b);
  PANELS[kind].forEach((draw, i) => {
    const px = PAD + i * (W + GAP);
    rect(b, EDGE_D, px - 1, PAD - 1, W + 2, H + 2);
    rect(b, BED, px, PAD, W, H);
    // コマからコマへの小さな三角
    if (i < 2) for (let k = 0; k < 3; k++) rect(b, EDGE_D, px + W + 3 + k, PAD + H / 2 - 2 + k, 1, 5 - k * 2);
    const g = scene.add.graphics({ x: left + px, y: y + PAD }).setDepth(depth + 0.01);
    draw(g);
    out.push(g);
  });
  return out;
}
