// 火星（赤錆の部屋）：重力0.38。周期的に赤い砂嵐が吹いて視界が赤くなり、横風で押される。
// 敵：フォボス（速いが直線的に往復）とダイモス（遅いが壁をすり抜けて近づく）。触れたらミスで最初から。
// 座標は「円の左上 = (0,0)」のタイル座標。直径34、中心(17,17)、扉の床は row 19、床の底は row 32。
// チェックポイントはなし。玉を取ると影は消え、帰り道には出ない。
export default {
  ledgeLength: 4,

  platforms: [
    { col: 7, row: 24, w: 4, h: 1, tile: 'stone' },
    { col: 15, row: 21, w: 4, h: 1, tile: 'stone' },
    { col: 19, row: 25, w: 4, h: 1, tile: 'stone' }, // 台座の列（23〜）にかからない位置
    { col: 14, row: 10, w: 4, h: 1, tile: 'stone' }, // 高い岩（錆びた鍵）

    // 上ルートの伏線：扉の上の、ひびの入った岩でふさがれた棚（逃走パートで崩れる）
    { col: 2, row: 12, w: 4, h: 1, tile: 'stone' },
    { col: 6, row: 12, w: 1, toCeiling: true, tile: 'cracked' },
  ],

  items: [
    { id: 'rustyKey', col: 16, row: 9.6 }, // 錆びた鍵（土星の砂時計の台座を開ける。取らなくても進める）
  ],

  notes: [
    { kind: 'memo', clue: 'marsMemo', col: 9.5, row: 30.6 }, // 左下の床の紙切れ
  ],

  // フォボス：row 28 の高さを左右に往復（床の両端の坂と台座の上は危ない。床のいちばん底はくぐれる）
  // ダイモス：右上から、壁をすり抜けてゆっくり近づく
  enemies: [
    { type: 'phobos', col: 20, row: 28, speed: 160 },
    { type: 'deimos', col: 27, row: 8, speed: 34 },
  ],

  // 砂嵐の周期（ミリ秒）。warn の間に赤くなり始め、storm の間は横風（向きは毎回入れ替わる）
  sandstorm: { calm: 6000, warn: 1200, storm: 2600, wind: 95 },
};
