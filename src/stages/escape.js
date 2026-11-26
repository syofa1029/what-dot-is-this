// 逃走パートの回し車（DESIGN.md「逃走パート」）。星の殻の中のトンネルを1周走る。
//
// 物理は平らな横長のコース（長さ L）として計算し、画面に描くときだけ半径 R = L / 2π の円に曲げる。
// コースの位置 s は「前へ何px進んだか」（0 = トンネルの入り口 ＝ エレベーターの真上、L = 1周して戻った所）。
// 高さ h は床からの高さ（px、上が正）。逆回りの星（金星・天王星）は、描くときに左右を反転する（コースは前向きのまま）。
//
// | 星     | 目安 | 回る向き | L（1周）| drag（床の流れ）| magmaSpeed | 天井の高さ | 走る速さ（地面）|
// | ------ | ---- | -------- | ------- | --------------- | ---------- | ---------- | --------------- |
// | 水星   | 20秒 | ふつう   | 2880    | 45              | 132        | 300        | 180             |
// | 金星   | 24秒 | 逆       | 3168    | 50              | 124        | 150        | 180             |
// | 地球   | 24秒 | ふつう   | 3104    | 50              | 122        | 150        | 180             |
// | 火星   | 22秒 | ふつう   | 2880    | 55              | 122        | 300        | 180（砂嵐で±95）|
// | 木星   | 30秒 | ふつう   | 8800    | 60              | 278        | 320        | 330（追い風）   |
// | 土星   | 28秒 | ふつう   | 3584    | 55              | 120        | 150        | 180（輪の歩道で+85、水で×0.65）|
// | 天王星 | 26秒 | 逆       | 3328    | 60              | 120        | 170        | 180             |
//
// - L は「走る速さ − drag」と、障害物で遅れる分（ジャンプの間は床に運ばれないので、少し速くなる分も）から逆算して決めた
// - magmaSpeed ≒ L ÷（目安の時間 + 1.5秒）。走り出してから2秒はマグマが出ないので、
//   止まらずにふつうに走れば、ゴールでマグマとの間に約3.5秒の余裕が残る
// - 天井の高さは、その星のジャンプ（水星・火星は約258px、木星は上昇気流で約300px）が天井にぶつからない高さ
// - drag は地面に立っている間だけかかる（床が後ろへ流れる。空中では運ばれない）
//
// 障害物（段階C）は各星の features にまとめる。座標はすべて s（前への距離）と h（床からの高さ）。

export const EXIT_HOLE = { fromEnd: 160, w: 64 }; // 出口の穴：コースの最後から 160px 手前に幅 64px
export const ORB_HEIGHT = 34; // 星珠の高さ（床から）

export const WHEELS = {
  mercury: { time: 20, reverse: false, L: 2880, drag: 45, magmaSpeed: 132, ceiling: 300 },
  venus: { time: 24, reverse: true, L: 3168, drag: 50, magmaSpeed: 124, ceiling: 150 },
  earth: { time: 24, reverse: false, L: 3104, drag: 50, magmaSpeed: 122, ceiling: 150 },
  mars: { time: 22, reverse: false, L: 2880, drag: 55, magmaSpeed: 122, ceiling: 300 },
  jupiter: { time: 30, reverse: false, L: 8800, drag: 60, magmaSpeed: 278, ceiling: 320, tailwind: { ground: 150, air: 190, against: 0.6 } },
  saturn: { time: 28, reverse: false, L: 3584, drag: 55, magmaSpeed: 120, ceiling: 150 },
  uranus: { time: 26, reverse: true, L: 3328, drag: 60, magmaSpeed: 120, ceiling: 170, tilt: true },
};

// 逃走パートで回る順（エレベーターの外周は惑星の順に並び直る）
export const ESCAPE_ORDER = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

// 星珠の中に光る天文記号
export const STAR_SYMBOLS = { mercury: '☿', venus: '♀', earth: '⊕', mars: '♂', jupiter: '♃', saturn: '♄', uranus: '⛢' };
