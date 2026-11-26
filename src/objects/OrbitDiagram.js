import { FONT } from '../config/planets.js';

// 土星の砂時計の台座の中の図（DESIGN.md「謎解き」の配置のルートの手がかり）。
// 真ん中の空白の円を「水 金 地 火 木 土 天 海」の1文字ずつが囲む（惑星の名前そのものではなく1文字ずつ）。
// container の (0,0) を中心に描く。s：大きさの倍率（1 で一辺400px）、labelSize：文字の大きさ（px）
export function drawOrbitDiagram(scene, container, { s = 1, labelSize = 16 } = {}) {
  const half = 200 * s;
  const g = scene.add.graphics();
  g.fillStyle(0x1a140c, 0.94).fillRect(-half, -half, half * 2, half * 2);
  g.lineStyle(Math.max(1, 2 * s), 0xc8b574).strokeRect(-half, -half, half * 2, half * 2);
  const labels = ['水', '金', '地', '火', '木', '土', '天', '海'];
  g.lineStyle(1, 0x8a7a58, 0.8);
  labels.forEach((_, i) => g.strokeCircle(0, 0, (40 + i * 19) * s)); // 円い道
  g.lineStyle(Math.max(1, 2 * s), 0xe8d9a0).strokeCircle(0, 0, 26 * s); // 真ん中の空白の円
  container.add(g);
  labels.forEach((t, i) => {
    const a = -Math.PI / 2 + i * 0.78;
    const r = (40 + i * 19) * s;
    container.add(scene.add.text(Math.cos(a) * r, Math.sin(a) * r, t, { fontFamily: FONT, fontSize: `${labelSize}px`, color: '#f4ecc8' }).setOrigin(0.5));
  });
  return container;
}
