// 手がかりメモ・アイテム・調べたときの文面。
// 惑星の本当の名前と「太陽」はここに書かない（探索パートのネタバレ防止。DESIGN.md「表示名」）。
// 例外は、わざと置いている手がかりだけ（tvNews など。一覧は DESIGN.md）。

export const CLUES = {
  // 地球（居間）
  calendar: '壁のカレンダー。\n月　火　水　木　金　土　■\n日曜日の欄だけが、黒く塗りつぶされている。',
  tvStatic: 'テレビは砂嵐を映している。音はしない。',
  tvNews: 'ザ……ザザ……『……太陽……黒点が……増加……』\n……すぐに砂嵐に戻った。',
};

export const ITEMS = {
  tape: {
    name: '巻尺',
    message: '巻尺を手に入れた。\n部屋の枠（いちばん外側の壁）の前で ↑ を押すと、大きさを測れる。',
  },
};

// 巻尺で測ったとき
export const measureText = (meters) => `巻尺を枠に当てて、端から端まで測った。\n……直径 ${meters}m。`;
export const MEASURE_SUN = '巻尺を伸ばしてみた。……端が見えない。\n推定 1392m？';
