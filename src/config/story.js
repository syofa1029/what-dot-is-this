// 物語の文面（DESIGN.md「物語」）。
// 探索パートで画面に出すので、「太陽」「日」「光」「眩しい」「熱い」「朝」と惑星の名前は書かない。
// 「点」「染み」もなるべく使わない。赤い部屋の主は「あれ」と呼ぶ。

// 赤い部屋のささやき：石碑にはめた玉の数 → 封印の中のあれの声（8個のときは声なし）
export const WHISPERS = {
  2: '……',
  4: '……なにを、集めている',
  6: 'やめろ。……見るな',
  7: '見れば、焼かれるぞ',
};

// はめた数から、赤い部屋のざわつきの強さ（0〜4）。8個そろうと静かになる
export function unrestLevel(placed) {
  if (placed >= 8) return 0;
  if (placed >= 7) return 4;
  if (placed >= 6) return 3;
  if (placed >= 4) return 2;
  if (placed >= 2) return 1;
  return 0;
}
