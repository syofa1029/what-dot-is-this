// 地球（1-1）：普通のリビングの家具が足場。
// 座標は「円の左上 = (0,0)」のタイル座標。地球は直径64、中心(32,32)、扉の床は row 34。
// toFloor: true の家具は、その行から下の床まで埋める。
//
// 配置のルール（帰り道で詰まないように）
// - 段差は4行（64px）。地球のジャンプは最大約98px
// - 薄い板（棚・天板）へ下から跳び上がる所は、横に2マス以上あける（1マスだと頭をぶつける）
// - 床まで届く家具どうしの間に1マスのすき間を作らない（抜け出せない穴になる）
export default {
  ledgeLength: 6, // 扉の前の床（col 0〜5）
  pedestal: { col: 50 }, // 玉の台座（テレビの右、少し離して）
  platforms: [
    { col: 8, row: 38, w: 4, h: 1, tile: 'wood' }, // 壁の棚
    { col: 14, row: 42, w: 3, toFloor: true, tile: 'shelf' }, // 本棚
    { col: 17, row: 46, w: 3, h: 1, tile: 'wood' }, // 壁の棚
    { col: 17, row: 54, w: 5, toFloor: true, tile: 'wood' }, // 低いチェスト（本棚とテーブルの間をふさぐ）
    { col: 22, row: 50, w: 6, h: 1, tile: 'wood' }, // テーブルの天板
    { col: 22, row: 51, w: 1, toFloor: true, tile: 'wood' }, // テーブルの脚
    { col: 27, row: 51, w: 1, toFloor: true, tile: 'wood' },
    { col: 28, row: 54, w: 2, toFloor: true, tile: 'fabric' }, // ソファの背もたれ
    { col: 30, row: 58, w: 7, toFloor: true, tile: 'fabric' }, // ソファの座面
    { col: 41, row: 56, w: 4, h: 3, tile: 'tv' }, // テレビ
    { col: 41, row: 59, w: 4, toFloor: true, tile: 'wood' }, // テレビ台
    { col: 31, row: 50, w: 4, h: 1, tile: 'wood' }, // 月の乗り場の棚（テーブルと同じ高さ。月のいちばん低い所の真下）
    { col: 44, row: 16, w: 4, h: 1, tile: 'wood' }, // 高い棚（月に乗らないと届かない）

    // 上ルートの伏線：扉の上の、ひびの入った岩でふさがれた棚（逃走パートで崩れる。探索中は入れない）
    { col: 2, row: 26, w: 3, h: 1, tile: 'stone' },
    { col: 5, row: 26, w: 1, toCeiling: true, tile: 'cracked' },
  ],

  // 月：部屋の中心のまわりを反時計回りに回る。半径15タイルなら家具に当たらない（いちばん近い乗り場の棚でも1.75タイルあく）。
  // いちばん低い所で乗り場の棚の真上（68px上）を通るので、そこから跳び乗る。右側を上がる途中で高い棚へ跳び移れる。
  moon: { radius: 15, period: 16 },

  // 拾えるアイテム（中心の位置）
  items: [
    { id: 'tape', col: 46, row: 15.6 }, // 巻尺（取得必須）。高い棚の上
  ],

  // ↑で調べられる物（中心の位置）。clue は config/clues.js の文面
  notes: [
    { kind: 'calendar', clue: 'calendar', col: 34, row: 55.5 }, // ソファの上の壁
    { kind: 'tv', col: 43, row: 57.5, rangeX: 40, rangeY: 48 }, // テレビ（玉5個以降は声が聞こえる）。上に乗っても横に立っても調べられる
  ],
};
