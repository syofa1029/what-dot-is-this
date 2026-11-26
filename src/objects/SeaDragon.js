// 海竜（DESIGN.md「海王星の海竜とエンディング」）。オリジナルの見た目：三叉の角、珊瑚の冠、青い鱗の巨大な竜。
// 図形で描き、draw(time) で体をうねらせる。x, y は頭の位置。scale で大きさを変える。
export class SeaDragon {
  constructor(scene, { x = 480, y = 200, scale = 1, depth = 50, facing = -1 } = {}) {
    this.scene = scene;
    this.g = scene.add.graphics({ x, y }).setDepth(depth);
    this.g.setScale(scale);
    this.facing = facing; // -1：左を向く（体は右下へ伸びる）
    this.glow = 0; // 目と角の光（0〜1）
    this.mouth = 0; // 口の開き（0〜1）
  }

  setPosition(x, y) {
    this.g.setPosition(x, y);
    return this;
  }

  destroy() {
    this.g.destroy();
  }

  draw(time) {
    const g = this.g;
    const f = this.facing;
    g.clear();
    // 体：頭から尾へ、だんだん細くなる輪をつなぐ。うねりながら右下へ
    const segs = 18;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const t = i / (segs - 1);
      const x = -f * (40 + t * 520);
      const y = 70 + t * 260 + Math.sin(time / 520 - t * 6) * (24 + t * 30);
      pts.push({ x, y, r: 58 - t * 44 });
    }
    // 背びれ（半透明の水色）
    for (let i = 1; i < segs - 2; i += 2) {
      const p = pts[i];
      g.fillStyle(0x7fe0ff, 0.45).fillTriangle(p.x - 14, p.y - p.r * 0.7, p.x + 14, p.y - p.r * 0.7, p.x + f * 4, p.y - p.r - 26 + Math.sin(time / 200 + i) * 4);
    }
    for (let i = segs - 1; i >= 0; i--) {
      const p = pts[i];
      g.fillStyle(0x15508a, 1).fillCircle(p.x, p.y, p.r + 3);
      g.fillStyle(0x1f6fb8, 1).fillCircle(p.x, p.y, p.r);
      g.fillStyle(0x7fd0f0, 0.85).fillEllipse(p.x, p.y + p.r * 0.45, p.r * 1.4, p.r * 0.7); // 腹
      // 鱗
      g.lineStyle(2, 0x2c8ad0, 0.9);
      for (let k = -1; k <= 1; k++) g.beginPath().arc(p.x + k * p.r * 0.4, p.y - p.r * 0.2, p.r * 0.28, Math.PI * 0.1, Math.PI * 0.9).strokePath();
    }
    // 頭
    const hx = 0;
    const hy = 0;
    g.fillStyle(0x15508a, 1).fillEllipse(hx, hy + 6, 150, 108);
    g.fillStyle(0x1f6fb8, 1).fillEllipse(hx, hy, 144, 100);
    // 鼻先（向いている側に長い）
    g.fillStyle(0x1f6fb8, 1).fillEllipse(hx + f * 70, hy + 14, 110, 56);
    g.fillStyle(0x7fd0f0, 1).fillEllipse(hx + f * 74, hy + 30 + this.mouth * 14, 96, 22 + this.mouth * 10); // 下あご
    if (this.mouth > 0.05) g.fillStyle(0x08203a, 1).fillEllipse(hx + f * 80, hy + 24, 70, this.mouth * 20);
    g.fillStyle(0x0a2a4a, 1).fillCircle(hx + f * 112, hy + 4, 4); // 鼻の穴
    // ひげ
    g.lineStyle(3, 0x9ae8ff, 0.9);
    g.beginPath().moveTo(hx + f * 100, hy + 14).lineTo(hx + f * 150, hy + 30 + Math.sin(time / 300) * 10).lineTo(hx + f * 190, hy + 20).strokePath();
    // 目（光る）
    const eg = 0.6 + 0.4 * this.glow;
    g.fillStyle(0xfff6c0, eg).fillEllipse(hx + f * 30, hy - 14, 26, 16);
    g.fillStyle(0x0a1a2a, 1).fillEllipse(hx + f * 33, hy - 14, 6, 12);
    if (this.glow > 0) g.fillStyle(0xfff6c0, 0.25 * this.glow).fillCircle(hx + f * 30, hy - 14, 30);
    // 三叉の角（金色）：真ん中が長く、両側は外へ反る
    g.lineStyle(7, 0xe8d8a0, 1);
    g.beginPath().moveTo(hx - f * 10, hy - 40).lineTo(hx - f * 20, hy - 120).strokePath();
    g.beginPath().moveTo(hx - f * 30, hy - 36).lineTo(hx - f * 64, hy - 86).lineTo(hx - f * 74, hy - 104).strokePath();
    g.beginPath().moveTo(hx + f * 10, hy - 40).lineTo(hx + f * 24, hy - 92).lineTo(hx + f * 22, hy - 110).strokePath();
    g.fillStyle(0xfff0c0, 1);
    g.fillTriangle(hx - f * 20 - 10, hy - 118, hx - f * 20 + 10, hy - 118, hx - f * 20, hy - 146);
    g.fillTriangle(hx - f * 74 - 8, hy - 100, hx - f * 74 + 8, hy - 104, hx - f * 80, hy - 128);
    g.fillTriangle(hx + f * 22 - 8, hy - 106, hx + f * 22 + 8, hy - 106, hx + f * 26, hy - 132);
    if (this.glow > 0) {
      g.lineStyle(14, 0xfff6c0, 0.18 * this.glow);
      g.beginPath().moveTo(hx - f * 10, hy - 40).lineTo(hx - f * 20, hy - 140).strokePath();
    }
    // 珊瑚の冠：角の根もとを囲む、枝分かれした赤い珊瑚
    const coral = [0xe87a6a, 0xff9a8a, 0xd0584a];
    for (let k = 0; k < 7; k++) {
      const bx = hx + (k - 3) * 16;
      const by = hy - 38 + Math.abs(k - 3) * 4;
      const top = by - 22 - (k % 3) * 8 + Math.sin(time / 400 + k) * 2;
      g.lineStyle(5, coral[k % 3], 1);
      g.beginPath().moveTo(bx, by).lineTo(bx + (k % 2 ? 4 : -4), top).strokePath();
      g.lineStyle(3, coral[(k + 1) % 3], 1);
      g.beginPath().moveTo(bx + (k % 2 ? 2 : -2), (by + top) / 2).lineTo(bx + (k % 2 ? 12 : -12), (by + top) / 2 - 10).strokePath();
      g.fillStyle(coral[(k + 2) % 3], 1).fillCircle(bx + (k % 2 ? 4 : -4), top, 4);
    }
    // 胸びれ
    const fp = pts[2];
    g.fillStyle(0x7fe0ff, 0.55).fillTriangle(fp.x, fp.y + 20, fp.x + f * 60, fp.y + 70 + Math.sin(time / 260) * 8, fp.x - f * 30, fp.y + 60);
  }
}

// 星珠（逃走パートで集めた珠）の見た目：透明な水色の珠の中に天文記号。Graphics とテキストの入ったコンテナを返す
export function makeStarOrb(scene, symbol, { r = 12, depth = 19 } = {}) {
  const c = scene.add.container(0, 0).setDepth(depth);
  const g = scene.add.graphics();
  g.fillStyle(0x9ae8ff, 0.18).fillCircle(0, 0, r * 1.4);
  g.fillStyle(0xbff4ff, 0.32).fillCircle(0, 0, r);
  g.lineStyle(2, 0xe8fcff, 0.85).strokeCircle(0, 0, r);
  g.fillStyle(0xffffff, 0.85).fillCircle(-r * 0.33, -r * 0.42, r * 0.2);
  const sym = scene.add
    .text(0, 1, symbol, { fontFamily: 'serif', fontSize: `${Math.round(r * 1.15)}px`, color: '#fffbe0', stroke: '#2a8ab8', strokeThickness: 2 })
    .setOrigin(0.5);
  c.add([g, sym]);
  c.sym = sym;
  return c;
}
