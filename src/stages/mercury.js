// 水星（灰色の部屋）：ほぼ1画面の狭さ。重力0.38で高く跳べる（最大約16行）。
// 数秒ごとに明と暗が切り替わり、暗いときは hideInDark の足場が見えなくなる（当たり判定は残る）。
// 座標は「円の左上 = (0,0)」のタイル座標。直径25、中心(12.5,12.5)、扉の床は row 14、床の底は row 23。
// チェックポイントはなし。
export default {
  ledgeLength: 4,

  platforms: [
    // 浮いた岩の足場（暗いと見えない）。床 → A → B → 台座 と、5〜6行ずつ上がる。
    // 床から台座までは17行あり、1回のジャンプ（16行）では届かない。
    { col: 6, row: 18, w: 3, h: 1, tile: 'stone', hideInDark: true }, // A
    { col: 14, row: 12, w: 3, h: 1, tile: 'stone', hideInDark: true }, // B

    // 上ルートの伏線：扉の上の、ひびの入った岩でふさがれた棚（逃走パートで崩れる）
    { col: 2, row: 8, w: 3, h: 1, tile: 'stone' },
    { col: 5, row: 8, w: 1, toCeiling: true, tile: 'cracked' },
  ],

  // 玉の台座：天井近くの真ん中に浮いている
  pedestal: { col: 10, row: 6 },

  // 明暗の周期（ミリ秒）。暗くなる前に warn の間ちらつく
  darkCycle: { light: 3500, warn: 700, dark: 2200 },

  notes: [
    { kind: 'envelope', clue: 'mercuryEnvelope', col: 10.5, row: 22.6 }, // 床の封筒
  ],
};
