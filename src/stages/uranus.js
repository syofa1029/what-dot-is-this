// 天王星（傾いた部屋）：重力0.89（ジャンプ約6.9行）。
// エレベーターの右の扉をくぐった瞬間、画面ごと時計回りに90°傾き、縦向きに組んだこの部屋に「上から」落ちて入る。
// 扉は円のてっぺんの穴（doorSide: 'top'）。下へ降りていく縦ステージで、帰りは登って穴に入るとエレベーターに戻る。
// 座標は「円の左上 = (0,0)」のタイル座標。直径255、中心(127.5,127.5)。てっぺんの穴は列125〜128、内側は row 2 から。
//
// 名前は画面に出さない：「ハーシェル」（天王星の発見者）は出さず、「古い大きな望遠鏡」とだけ書く。

const LANE_A = 119; // 左のレーン（列119〜123）
const LANE_B = 128; // 右のレーン（列128〜132）。2本のレーンの間は4マスあける（薄い足場へ跳び上がる所で頭をぶつけない）
const STEP = 5; // 足場の段差（行）
const LEDGE_ROW = 128; // 中ほどの広い棚（望遠鏡）

const platforms = [
  // 穴の真下の着地場所（穴は列125〜128）。ここから跳ぶと穴に入って戻れる。
  // すぐ下の左のレーン（列119〜123、row 13）とは横に2マスあける（重なると、下から跳んだとき頭をぶつける）
  { col: 126, row: 8, w: 6, h: 1, tile: 'stone' },
];
// 穴の下から床の近くまで、左右のレーンに交互に置く（同じレーンの足場は10行ごと）
for (let k = 1, row = 8 + STEP; row <= 248; k++, row += STEP) {
  if (row === LEDGE_ROW) {
    platforms.push({ col: LANE_B, row, w: 23, h: 1, tile: 'stone' }); // 中ほどの広い棚（右へ伸びる）
  } else if (k % 6 === 0) {
    // 6段ごとに、右のレーンの足場を2本のレーンの間（列124〜127）まで伸ばす。
    // レーンの間はてっぺんから底まで続く縦の抜け道なので、跳びそこねたときに底まで落ちないよう受け止める（落ちても約30行で済む）
    platforms.push({ col: LANE_B - 4, row, w: 9, h: 1, tile: 'stone' });
  } else {
    platforms.push({ col: k % 2 ? LANE_A : LANE_B, row, w: 5, h: 1, tile: 'stone' });
  }
}
// 上ルートの伏線：穴の左の、ひびの入った岩でふさがれた棚（逃走パートで崩す）。
// 棚は左の内壁まで伸ばして、棚の上の空間を左からも入れないようにする
platforms.push({ col: 89, row: 7, w: 20, h: 1, tile: 'stone' });
platforms.push({ col: 109, row: 7, w: 1, toCeiling: true, tile: 'cracked' });

export default {
  doorSide: 'top',
  // 逃走パート：てっぺんの穴の下の着地場所（row 8）から、左の棚まで崩れた岩の橋がかかる
  // 橋（row 8、列109〜125）は左のレーン（列119〜123）の真上をふさぐ天井になるので、
  // 着地場所の右に足場を1つ足して、下へ降りてしまっても右のレーン（row 18）→ この足場 → 着地場所と登り直せるようにする
  escapeClimb: { floorRow: 8, bridgeTo: 125, extra: [{ col: 134, row: 13, w: 4 }] },
  // 逃走パートの溶岩：縦穴の底から秒速 rise px でせり上がり、maxRow の行で止まる（触れたら入り口へ戻される）
  escapeLava: { rise: 25, maxRow: 40 },
  ledgeLength: 0,
  platforms,

  // 玉の台座：いちばん下の床の真ん中
  pedestal: { col: 126, row: 252 }, // 床（row 253）の上

  checkpoint: { col: 132.5, row: LEDGE_ROW },

  items: [
    // 遮光フィルター（最終盤のキーアイテム）。観測者の「横たわる者」が落とした黒いガラス：
    // 中ほどの棚より下の、右のレーンの足場（row 178）。拾ったら棚まで登って見せる
    { id: 'solarFilter', col: 130, row: 177.6 },
  ],

  notes: [
    { kind: 'memo', clue: 'uranusMemo', col: 136.5, row: LEDGE_ROW - 0.4 }, // 「太陽を決して直接見るな」
    { kind: 'telescope', clue: 'uranusTelescope', col: 146, row: LEDGE_ROW - 1, rangeX: 30, rangeY: 40 },
  ],
};
