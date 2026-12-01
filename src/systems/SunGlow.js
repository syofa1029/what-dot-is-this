// 光る玉の光の輪と、まぶしい光のあとに残る黒い跡（残像）の描き方。闇の部屋の白く輝く玉と、答えの場面（BossIntro の partB）で使う。
// 天王星の玉の場面（DeepIce.orbFalls）は、この黒い跡と同じ色（黒・0x3a0a10 の輪）を、小さく薄く短く使う（さりげない伏線。DESIGN.md「天王星」）。

export const SUN_CORE = 0xfffdf4; // 玉の芯の色
const HALO = 0xfff8e8; // 光の輪の色

// 光の輪（5重の円。外ほど薄い）。s：大きさの倍率（1 で闇の部屋と同じ。いちばん外の半径は 59）
export function drawSunHalo(g, x, y, s = 1) {
  for (let k = 5; k >= 1; k--) g.fillStyle(HALO, 0.05 * (6 - k)).fillCircle(x, y, (14 + k * 9) * s);
}

// 黒い跡：黒い円と、そのまわりの薄い輪（半径の1.8倍）。glow：輪の濃さ（0〜1）
export function drawAfterimage(g, x, y, r, glow = 0) {
  if (r <= 0) return;
  if (glow > 0) g.fillStyle(0x3a0a10, 0.35 * glow).fillCircle(x, y, r * 1.8);
  g.fillStyle(0x000000, 1).fillCircle(x, y, r);
}
