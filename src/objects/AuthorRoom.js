// 輪の部屋の右の奥の、作者の隠し部屋（feedback1.md 2-3、DESIGN.md「作者の隠し部屋」）。
// 壁・床・足場は stages/saturn.js の platforms（authorRoom の中の数字と合わせる）。ここは見た目だけ。
// 自画像は public/portrait/ の2枚（BootScene で読む）。絵の中身はそのまま使い、額縁はコードで描く。
import { FONT } from '../config/planets.js';

export const PORTRAIT_SMALL = 'portrait32';
export const PORTRAIT_BIG = 'portrait64';
const PORTRAIT_TEXT = '額の裏に、小さく書いてある。\n『ここまで来るなんて、ものずきだね。――syofa』';

// 金の額縁：外から、暗い金 → 明るい金 → 暗い金の段々。half：絵の半分の大きさ、u：段の太さ
const BANDS = [0x4a2e0c, 0x8a5a18, 0xc8902c, 0xf4d068, 0xc8902c, 0x7a4c14, 0x2e1c08];
function drawGoldFrame(g, half, u) {
  BANDS.forEach((color, i) => {
    const h = half + (BANDS.length - i) * u;
    g.fillStyle(color, 1).fillRect(-h, -h, h * 2, h * 2);
  });
  // 四すみの飾り
  const c = half + 3.5 * u;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const at = (color, r) => g.fillStyle(color, 1).fillRect(sx * c - r, sy * c - r, r * 2, r * 2);
    at(0x8a5a18, u * 2.5);
    at(0xf4d068, u * 1.5);
    at(0xfff2b8, u * 0.5);
  }
}

// 部屋の中の絵。x0・x1：部屋の内側の左右、top：天井の下、floor：床。px・py：自画像の真ん中
export function drawAuthorRoom(scene, { x0, x1, top, floor, px, py }) {
  const out = [];
  const layer = (depth) => {
    const g = scene.add.graphics().setDepth(depth);
    out.push(g);
    return g;
  };
  const r = (g, c, x, y, w, h, a = 1) => g.fillStyle(c, a).fillRect(Math.round(x), Math.round(y), w, h);

  // 奥の壁（輪の部屋の石の色を暗くしたもの）
  const wall = layer(-1.1);
  r(wall, 0x3c3828, x0, top, x1 - x0, floor - top);
  for (let y = top + 16, i = 0; y < floor; y += 16, i++) {
    r(wall, 0x322e20, x0, y, x1 - x0, 1);
    for (let x = x0 + (i % 2) * 16 + 16; x < x1; x += 32) r(wall, 0x322e20, x, y - 16, 1, 16);
  }
  r(wall, 0x5a5238, x0, floor - 6, x1 - x0, 6);

  // 壁のランプの明かり（段々の台形）。絵をほんのり照らす
  const glow = layer(-1.05);
  for (let i = 0; i < 4; i++) glow.fillStyle(0xffd890, 0.06).fillRect(px - 48 + i * 9, py - 42, 96 - i * 18, 92 - i * 8);

  // 自画像と額縁
  const frame = scene.add.graphics({ x: px, y: py }).setDepth(-1);
  drawGoldFrame(frame, 16, 1);
  out.push(frame, scene.add.image(px, py, PORTRAIT_SMALL).setDepth(-0.99));
  // 額の上の小さな壁ランプ
  const g = layer(-0.98);
  r(g, 0x6a4a1a, px - 1, py - 39, 3, 8);
  r(g, 0xc8902c, px - 11, py - 35, 22, 4);
  r(g, 0xfff0c0, px - 9, py - 31, 18, 2);

  // 8つの丸の落書き（壁に貼った紙）
  const nx = px + 62;
  const ny = py - 12;
  r(g, 0x2a2618, nx - 33, ny - 12, 68, 28);
  r(g, 0xe4dabc, nx - 34, ny - 14, 68, 28);
  r(g, 0xb84838, nx - 1, ny - 16, 3, 3);
  [[2, 0x9a9488], [3, 0xd8b060], [3, 0x4a80b8], [2, 0xb85a38], [6, 0xc89868], [5, 0xd8c880], [4, 0x80b8b8], [4, 0x4860a8]].reduce((x, [rad, c], i) => {
    g.fillStyle(c, 1).fillCircle(x + rad, ny + (i % 2) * 2 - 1, rad);
    return x + rad * 2 + 1;
  }, nx - 32);

  // 机・いす・机のランプ・積んだ本・コーヒーカップ
  const dx = px + 58;
  const WOOD = 0x8a5c34;
  const WOOD_D = 0x5c3a1e;
  r(g, WOOD, dx, floor - 28, 84, 4);
  r(g, 0xb07c4a, dx, floor - 28, 84, 1);
  r(g, WOOD_D, dx + 3, floor - 24, 4, 24);
  r(g, WOOD_D, dx + 77, floor - 24, 4, 24);
  r(g, WOOD_D, dx + 54, floor - 24, 23, 12);
  r(g, 0xc8902c, dx + 64, floor - 19, 4, 2);
  // いす
  r(g, WOOD, dx - 26, floor - 16, 18, 3);
  r(g, WOOD, dx - 26, floor - 36, 3, 36);
  r(g, WOOD_D, dx - 11, floor - 13, 3, 13);
  r(g, WOOD_D, dx - 23, floor - 33, 2, 14);
  // 積んだ本（机の上と床）
  [[0x8a3c34, 20], [0x3c5c7a, 17], [0xb08c40, 19]].forEach(([c, w], i) => r(g, c, dx + 60 - w / 2 + (i % 2) * 2, floor - 32 - i * 4, w, 4));
  [[0x4a6a48, 24], [0x7a4a6a, 22], [0x8a3c34, 25], [0x3c5c7a, 20]].forEach(([c, w], i) => r(g, c, dx + 104 - w / 2 + (i % 2) * 3, floor - 5 - i * 5, w, 5));
  // コーヒーカップ
  r(g, 0xf0ead8, dx + 34, floor - 34, 7, 6);
  r(g, 0xf0ead8, dx + 41, floor - 33, 2, 3);
  r(g, 0x4a2c18, dx + 35, floor - 34, 5, 1);
  // 机のランプ
  r(g, 0x3a6a5a, dx + 8, floor - 30, 10, 2);
  r(g, 0x3a6a5a, dx + 12, floor - 44, 2, 14);
  r(g, 0x4a8a74, dx + 8, floor - 50, 14, 6);
  r(g, 0xfff0c0, dx + 10, floor - 44, 10, 1);
  for (let i = 0; i < 3; i++) glow.fillStyle(0xffd890, 0.08).fillRect(dx - 4 + i * 6, floor - 44, 38 - i * 8, 16);

  // 湯気
  const steam = scene.add.rectangle(dx + 37, floor - 38, 2, 5, 0xffffff, 0.3).setDepth(-0.97);
  scene.tweens.add({ targets: steam, y: floor - 50, alpha: 0, duration: 2200, repeat: -1 });
  out.push(steam);
  return out;
}

// 調べたとき：額縁ごと大きく（64の絵を4倍）。下に額の裏の文字。c：画面に固定した入れ物（真ん中が原点）
export function drawPortraitCloseUp(scene, c) {
  const g = scene.add.graphics();
  g.fillStyle(0x0c0a06, 0.86).fillRect(-480, -270, 960, 540);
  const f = scene.add.graphics({ y: -64 });
  drawGoldFrame(f, 128, 4);
  const img = scene.add.image(0, -64, PORTRAIT_BIG).setScale(4);
  const t = scene.add.text(0, 150, PORTRAIT_TEXT, { fontFamily: FONT, fontSize: '20px', color: '#f4ece0', align: 'center', lineSpacing: 8 }).setOrigin(0.5);
  c.add([g, f, img, t]);
}
