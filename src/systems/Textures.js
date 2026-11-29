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

  // 火星の影の敵。フォボス（恐怖）はとがった速い影、ダイモス（敗走）はぼんやりした遅い影
  const ph = scene.make.graphics({ x: 0, y: 0 }, false);
  ph.fillStyle(0x1a0a14).fillTriangle(0, 8, 10, 0, 10, 16).fillTriangle(22, 8, 12, 0, 12, 16);
  ph.fillStyle(0x2a1020).fillRect(5, 3, 12, 10);
  ph.fillStyle(0xff3020).fillRect(7, 6, 2, 2).fillRect(13, 6, 2, 2);
  ph.generateTexture('phobos', 22, 16);
  ph.destroy();
  const dm = scene.make.graphics({ x: 0, y: 0 }, false);
  dm.fillStyle(0x1a0a14, 0.55).fillCircle(13, 13, 13);
  dm.fillStyle(0x1a0a14, 0.85).fillCircle(13, 12, 9);
  dm.fillStyle(0xd8d0c8).fillRect(9, 10, 2, 3).fillRect(15, 10, 2, 3);
  dm.generateTexture('deimos', 26, 26);
  dm.destroy();

  // 浮く鉄球（土星）28×28
  const ib = scene.make.graphics({ x: 0, y: 0 }, false);
  ib.fillStyle(0x4a4e58).fillCircle(14, 14, 14);
  ib.fillStyle(0x6a707c).fillCircle(11, 10, 8);
  ib.fillStyle(0xa8b0bc).fillCircle(9, 8, 3);
  ib.generateTexture('ironball', 28, 28);
  ib.destroy();

  // 土星の輪の上を流れる縞（動く歩道に見せる）32×4
  const rb = scene.make.graphics({ x: 0, y: 0 }, false);
  rb.fillStyle(0xfff8e0, 0.9).fillRect(0, 0, 10, 2);
  rb.fillStyle(0xe8d8a0, 0.6).fillRect(16, 2, 8, 2);
  rb.generateTexture('ring-belt', 32, 4);
  rb.destroy();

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
export const TILESET = { size: 16, margin: 1, spacing: 2, count: 22 };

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
  // ひびの入った岩（上ルートをふさいでいる）
  const crack = shade(fa, 0.42);
  draw(T.CRACKED, crack, (x, y, p) => {
    bevel(crack)(x, y, p);
    const dark = shade(crack, 0.45);
    p(dark, 7, 1, 1, 4);
    p(dark, 6, 5, 1, 3);
    p(dark, 8, 7, 1, 4);
    p(dark, 9, 11, 1, 4);
    p(dark, 3, 9, 3, 1);
  });
  // 鏡の床（銀色に薄紫の映り込み。金色の縁取り）
  draw(T.MIRROR, 0xb8bccc, (x, y, p) => {
    p(0xe8c860, 0, 0, 16, 2); // 金の縁
    p(0xdcdff0, 2, 3, 12, 1);
    p(0xa8a0d0, 2, 6, 12, 5); // 映り込み
    p(0xf4f4ff, 3, 7, 3, 1);
    p(0x8a8eaa, 0, 14, 16, 2);
  });
  // 大赤斑（赤い渦の床）
  draw(T.REDSPOT, 0xb8402a, (x, y, p) => {
    p(0xd86040, 0, 0, 16, 2);
    p(0x8a2a1c, 2, 4, 9, 2);
    p(0xe07a50, 5, 7, 9, 2);
    p(0x8a2a1c, 1, 10, 8, 2);
    p(0x6a1a12, 0, 14, 16, 2);
  });
  // 土星の輪（横から見た帯）。動いて見える縞は RoomFeatures が上に重ねる
  draw(T.RING, 0xd8c890, (x, y, p) => {
    p(0xf4ecc8, 0, 0, 16, 2);
    p(0xb8a870, 0, 6, 16, 2);
    p(0x9a8a58, 0, 12, 16, 4);
  });
  // メタンの氷の床（天王星）：青緑に白い光沢。つるつるに見えるよう、斜めの照り返し
  draw(T.ICE, 0x7fd8d0, (x, y, p) => {
    p(0xe8fffc, 0, 0, 16, 2);
    p(0xbff4ee, 2, 3, 5, 1);
    p(0xbff4ee, 9, 6, 4, 1);
    p(0xffffff, 3, 4, 2, 1);
    p(0x5ab0aa, 0, 13, 16, 3);
  });
  // 海竜の玉座の足元の祭壇（海王星）
  // 祭壇の石（遊ぶ面。巨大な玉座は ThroneHall.js がいちばん奥の層に描く）：触れるものなので、奥の玉座よりはっきり明るく、少し暖かい切り石。ひびは入れない
  draw(T.THRONE, 0x8a8478, (x, y, p) => {
    p(0xc8c0ac, 0, 0, 16, 2);
    p(0xa8a090, 0, 0, 2, 16);
    p(0x5a564c, 0, 14, 16, 2);
    p(0x6a665a, 14, 0, 2, 16);
    p(0x9a9484, 4, 6, 8, 3); // 彫りの帯
  });
  // 参道の石像と崩れた柱（海王星）：触れるもの。遺跡の石と同じ明るさで、縦の彫りと、小さなひび（砕ける物だと分かるように）
  draw(T.STATUE, 0x7a7466, (x, y, p) => {
    p(0xb8ae94, 0, 0, 16, 2);
    p(0x948c78, 0, 0, 2, 16);
    p(0x4a463e, 0, 14, 16, 2);
    p(0x56524a, 14, 0, 2, 16);
    p(0x5e5a50, 5, 3, 2, 10);
    p(0x5e5a50, 10, 6, 1, 4);
  });
  // 沈んだ遺跡の石（海王星の参道と玉座の間の床・門・梁）：触れるもの。明るく少し暖かい、輪郭のくっきりした石
  draw(T.RUIN, 0x6e6a60, (x, y, p) => {
    p(0xb0a890, 0, 0, 16, 2);
    p(0x8a8474, 0, 0, 2, 16);
    p(0x44403a, 0, 14, 16, 2);
    p(0x4e4a42, 14, 0, 2, 16);
    p(0x7c7668, 3, 6, 5, 1);
  });
  // 石の格子（玉座の胸の紋章の前）：太い石の縦の棒と、横の帯
  draw(T.LATTICE, 0x08101c, (x, y, p) => {
    p(0x6a7888, 2, 0, 4, 16);
    p(0x6a7888, 10, 0, 4, 16);
    p(0x8a98a8, 2, 0, 1, 16);
    p(0x8a98a8, 10, 0, 1, 16);
    p(0x4a5868, 0, 6, 16, 3);
    p(0x7a8898, 0, 6, 16, 1);
  });
  // 雪の床（天王星）：白に近い青。上のふちが明るく、下へ行くほど青い影
  draw(T.SNOW, 0xd8eef2, (x, y, p) => {
    p(0xffffff, 0, 0, 16, 3);
    p(0xf0fbfc, 2, 3, 5, 1);
    p(0xb8d8e0, 0, 11, 16, 2);
    p(0x9cc4d0, 0, 13, 16, 3);
    p(0xffffff, 10, 6, 2, 1);
  });
  // 薄氷（天王星）：透けて下の水が暗く見える、ひびの入った薄い氷
  draw(T.THIN_ICE, 0x8acfd8, (x, y, p) => {
    p(0xe8fcff, 0, 0, 16, 1);
    p(0x5a98a8, 0, 6, 16, 10);
    p(0x3a7488, 0, 11, 16, 5);
    p(0xf4ffff, 2, 1, 1, 3);
    p(0xf4ffff, 3, 3, 4, 1);
    p(0xf4ffff, 7, 4, 1, 3);
    p(0xf4ffff, 11, 1, 3, 1);
    p(0xf4ffff, 12, 2, 1, 2);
  });
  // 雪庇（天王星）：張り出した雪。下側がえぐれて、ふちが垂れている（乗ると崩れる）
  draw(T.CORNICE, 0xe4f4f6, (x, y, p) => {
    p(0xffffff, 0, 0, 16, 3);
    p(0xc4dee6, 0, 9, 16, 2);
    p(0x9ab8c4, 0, 11, 3, 5);
    p(0x9ab8c4, 6, 11, 4, 4);
    p(0x9ab8c4, 13, 11, 3, 5);
    p(0x7a98a4, 4, 13, 1, 1);
    p(0x7a98a4, 11, 13, 1, 1);
  });

  tex.refresh();
  return key;
}
