// 仮置きの図形テクスチャ。後でドット絵に差し替える。
import { T } from './CircleMap.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function shade(n, k) {
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * k)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * k)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * k)));
  return (r << 16) | (g << 8) | b;
}

export function makeBaseTextures(scene) {
  // プレイヤー（パジャマ姿の探索者）14×28
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x2b1d18).fillRect(3, 0, 8, 4); // 髪
  g.fillStyle(0xf1c9a5).fillRect(3, 3, 8, 7); // 顔
  g.fillStyle(0x1a1010).fillRect(9, 5, 1, 2); // 目（右向き）
  g.fillStyle(0x8fb4e8).fillRect(2, 10, 10, 11); // パジャマ
  g.fillStyle(0x6f93c8).fillRect(2, 13, 10, 1).fillRect(2, 17, 10, 1);
  g.fillStyle(0x7a9fd6).fillRect(3, 21, 3, 6).fillRect(8, 21, 3, 6); // 足
  g.fillStyle(0xf1c9a5).fillRect(3, 27, 3, 1).fillRect(8, 27, 3, 1);
  g.generateTexture('player', 14, 28);
  g.destroy();

  // 月（白い球）40×40
  const m = scene.make.graphics({ x: 0, y: 0 }, false);
  m.fillStyle(0xe8e6dc).fillCircle(20, 20, 20);
  m.fillStyle(0xf8f6ee).fillCircle(16, 15, 13);
  m.fillStyle(0xcfccc0).fillCircle(26, 24, 5).fillCircle(13, 27, 3).fillCircle(24, 11, 3);
  m.generateTexture('moon', 40, 40);
  m.destroy();

  // 低解像度ノイズ（太陽の部屋の夢っぽさ）
  const noise = scene.textures.createCanvas('noise', 120, 68);
  redrawNoise(noise);

  // 端の赤い霧（横グラデーション）
  const fog = scene.textures.createCanvas('fog', 256, 4);
  const ctx = fog.getContext();
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(255,70,40,1)');
  grad.addColorStop(1, 'rgba(255,70,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 4);
  fog.refresh();
}

export function redrawNoise(tex) {
  const ctx = tex.getContext();
  const img = ctx.createImageData(tex.width, tex.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    img.data[i] = v;
    img.data[i + 1] = v * 0.3;
    img.data[i + 2] = v * 0.2;
    img.data[i + 3] = Math.random() * 255;
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
}

// 惑星ごとのタイルセット。margin 1 / spacing 2 で、にじみ防止に1px外側まで塗る。
export const TILESET = { size: 16, margin: 1, spacing: 2, count: 10 };

export function ensureTileset(scene, planet) {
  const key = 'tiles-' + planet.id;
  if (scene.textures.exists(key)) return key;
  const { size, margin, spacing, count } = TILESET;
  const tex = scene.textures.createCanvas(key, margin * 2 + count * (size + spacing) - spacing, size + margin * 2);
  const ctx = tex.getContext();
  const [fa, fb] = planet.frame;

  const draw = (i, base, detail) => {
    const x = margin + i * (size + spacing);
    const y = margin;
    ctx.fillStyle = hex(base);
    ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
    detail?.(x, y, (c, px, py, w = 1, h = 1) => {
      ctx.fillStyle = hex(c);
      ctx.fillRect(x + px, y + py, w, h);
    });
  };
  const bevel = (c) => (x, y, p) => {
    p(shade(c, 1.25), 0, 0, 16, 1);
    p(shade(c, 1.15), 0, 0, 1, 16);
    p(shade(c, 0.7), 0, 15, 16, 1);
    p(shade(c, 0.8), 15, 0, 1, 16);
  };

  draw(T.DARK, 0x07060a, (x, y, p) => {
    p(0x110d18, 3, 4);
    p(0x110d18, 11, 9);
    p(0x0d0a12, 7, 13);
  });
  draw(T.FRAME_A, fa, bevel(fa));
  draw(T.FRAME_B, fb, bevel(fb));
  draw(T.METAL, 0x5b5e6a, (x, y, p) => {
    p(0x8a8e9c, 0, 0, 16, 2);
    p(0x3c3e47, 0, 14, 16, 2);
    p(0x2a2b31, 3, 6, 2, 2);
    p(0x2a2b31, 11, 6, 2, 2);
  });
  draw(T.WOOD, 0x8a5a33, (x, y, p) => {
    p(0xa87244, 0, 0, 16, 2);
    p(0x6e4626, 0, 7, 16, 1);
    p(0x6e4626, 5, 11, 7, 1);
    p(0x5a381e, 0, 15, 16, 1);
  });
  draw(T.FABRIC, 0x8c3b4a, (x, y, p) => {
    p(0xa84d5d, 0, 0, 16, 3);
    p(0x763040, 4, 6, 1, 6);
    p(0x763040, 11, 6, 1, 6);
  });
  draw(T.SHELF, 0x6e4626, (x, y, p) => {
    p(0x8a5a33, 0, 0, 16, 2);
    const books = [0xc84a3a, 0x3a7ac8, 0xe0c050, 0x3aa05a, 0xd8d8d8, 0x9050b0];
    for (let b = 0; b < 6; b++) p(books[b], 1 + b * 2 + (b > 2 ? 1 : 0), 4, 2, 10);
  });
  draw(T.TV, 0x1c1c22, (x, y, p) => {
    p(0x3a4a5a, 2, 2, 12, 11);
    p(0x8090a0, 3, 3, 3, 1);
  });
  const stone = shade(fa, 0.55);
  draw(T.STONE, stone, bevel(stone));
  draw(T.PEDESTAL, 0xcfc8b8, (x, y, p) => {
    p(0xe8c860, 0, 0, 16, 2); // 金の縁
    p(0xa8a090, 0, 14, 16, 2);
    p(0xb8b0a0, 7, 4, 2, 9);
  });

  tex.refresh();
  return key;
}
