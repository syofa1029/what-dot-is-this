// 惑星の玉の見た目（仮置きの図形）。g の (x, y) を中心に半径 r で描く。
export function drawOrb(g, id, x, y, r) {
  const band = (dy, h, color, alpha = 1) => {
    const w = 2 * Math.sqrt(Math.max(0, r * r - dy * dy)) * 0.96;
    g.fillStyle(color, alpha).fillEllipse(x, y + dy, w, h);
  };
  switch (id) {
    case 'mercury': // 灰色でクレーターだらけ
      g.fillStyle(0x9a9a9a).fillCircle(x, y, r);
      g.fillStyle(0x6a6a6a);
      g.fillCircle(x + r * 0.3, y - r * 0.2, r * 0.25);
      g.fillCircle(x - r * 0.35, y + r * 0.3, r * 0.2);
      g.fillCircle(x + r * 0.1, y + r * 0.5, r * 0.14);
      g.fillCircle(x - r * 0.3, y - r * 0.45, r * 0.12);
      break;
    case 'venus': // クリーム色の雲が渦巻く
      g.fillStyle(0xf2e2b0).fillCircle(x, y, r);
      g.lineStyle(Math.max(1, r * 0.14), 0xd2bc80);
      g.beginPath().arc(x, y, r * 0.6, 0.3, 2.6).strokePath();
      g.beginPath().arc(x, y, r * 0.3, 3.4, 5.8).strokePath();
      break;
    case 'earth': // 青と緑に白い雲
      g.fillStyle(0x2f6fd8).fillCircle(x, y, r);
      g.fillStyle(0x3fa858);
      g.fillEllipse(x - r * 0.3, y - r * 0.1, r * 0.55, r * 0.8);
      g.fillEllipse(x + r * 0.35, y + r * 0.3, r * 0.45, r * 0.35);
      band(-r * 0.55, r * 0.14, 0xffffff, 0.85);
      band(r * 0.15, r * 0.1, 0xffffff, 0.7);
      break;
    case 'mars': // 赤茶色に白い極冠
      g.fillStyle(0xb5532c).fillCircle(x, y, r);
      g.fillStyle(0x8a3a1c).fillEllipse(x + r * 0.2, y + r * 0.2, r * 0.6, r * 0.3);
      band(-r * 0.78, r * 0.3, 0xf4f0ea);
      break;
    case 'jupiter': // 橙と茶の縞に赤い斑点
      g.fillStyle(0xe0b070).fillCircle(x, y, r);
      for (const [dy, h] of [[-0.6, 0.18], [-0.25, 0.2], [0.15, 0.16], [0.5, 0.2]]) band(dy * r, h * r, 0x9a6434);
      g.fillStyle(0xc0402a).fillEllipse(x + r * 0.3, y + r * 0.33, r * 0.4, r * 0.22);
      break;
    case 'saturn': // 輪っかの付いた薄黄色
      g.fillStyle(0xe8d9a0).fillCircle(x, y, r * 0.68);
      g.lineStyle(Math.max(1, r * 0.12), 0xc8b574).strokeEllipse(x, y, r * 2, r * 0.55);
      break;
    case 'uranus': // 薄い青緑に縦向きの輪
      g.fillStyle(0x7fdcd6).fillCircle(x, y, r * 0.72);
      g.lineStyle(Math.max(1, r * 0.1), 0xbff0ec).strokeEllipse(x, y, r * 0.5, r * 2);
      break;
    case 'neptune': // 深い青に黒い渦
      g.fillStyle(0x2a4cbd).fillCircle(x, y, r);
      g.fillStyle(0x0b1550).fillEllipse(x - r * 0.2, y + r * 0.2, r * 0.6, r * 0.35);
      g.lineStyle(Math.max(1, r * 0.1), 0x0b1550);
      g.beginPath().arc(x - r * 0.2, y + r * 0.2, r * 0.45, 3.6, 5.6).strokePath();
      break;
  }
  if (id !== 'saturn' && id !== 'uranus') g.fillStyle(0xffffff, 0.35).fillCircle(x - r * 0.38, y - r * 0.38, r * 0.2);
}
