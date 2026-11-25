// 木星（嵐の部屋）：追い風で駆け抜けるステージ。重力1.8で低くしか跳べない（ジャンプ約3.4行）が、
// 部屋じゅうに追い風が吹いていて、走る速さとジャンプの横の飛距離が大きく伸びる。
//   - 行きは右向き、玉を取ると風向きが反転して、帰りも追い風（左向き）
//   - 雷が地面に落ちる（落ちる場所は約1秒前に光る）。走りながら跳び越えてよけられる
//   - 上昇気流に乗ると高く舞い上がり、ジャンプを押したままにすると遠くまで滑空できる
//   - 大赤斑の窪地に落ちても、追い風の向き（前）へ大きく弾き飛ばされる
// 円が巨大（直径702）なので、扉の高さに「雲の地面」を作って、その上を右端まで駆ける。
// 座標は「円の左上 = (0,0)」のタイル座標。中心(351,351)、扉の床は row 353。
//
// 谷はどれも「V字」で、両側とも登れる傾き（帰りに風向きが変わっても閉じ込められない）。
// 上の幅は約10マスで、追い風に乗ったジャンプ（横に約11〜12マス）で跳び越えられる。
// 名前は画面に出さない：衛星の名前（イオ・エウロパ・ガニメデ・カリスト）はコードの中だけ。

const points = [[0, 353], [30, 353], [60, 360]];
// V字の谷：c から幅 w、深さ d
const valley = (c, w, d, base) => {
  points.push([c, base], [c + Math.floor(w / 2) - 1, base + d], [c + Math.ceil(w / 2), base + d], [c + w, base]);
};
valley(84, 10, 5, 360); // 谷1
points.push([120, 360], [160, 350]); // 上昇気流1のあと、上る
valley(180, 9, 4, 350); // 谷2
valley(210, 9, 4, 350); // 谷3
points.push([240, 350], [260, 356], [325, 356]); // 閉ざされた扉の坂 → チェックポイント
points.push([326, 364], [333, 364], [334, 356]); // 大赤斑の窪地（幅8、深さ8。追い風ジャンプ（約12マス）で大きく越えられる。落ちても前へ弾き飛ばされる）
points.push([420, 356], [440, 362], [500, 362], [520, 356]); // 長くて浅い谷（上昇気流2から滑空で越えられる）
points.push([600, 345], [700, 345]); // 上り → 右端の台地（台座）

export default {
  ledgeLength: 6,

  terrain: { thickness: 4, tile: 'stone', points },

  // 追い風：部屋じゅう。玉を取ると向きが反転する。
  //   ground：追い風の向きに走るときに足す速さ、air：空中で風に運ばれる速さ、against：向かい風の向きに走るときの速さの割合
  tailwind: { ground: 150, air: 190, against: 0.6 },

  // 雷：進む方向の少し先の地面に落ちる。warn の間その場所が光り（画面も小さく光る）、strike の間だけ当たるとミス
  //   ahead：プレイヤーから何px先に落とすか（全速で走っても、予告の1秒の間には着かない距離から）
  lightning: { interval: [1500, 2600], warn: 1000, strike: 200, width: 30, height: 18, ahead: [300, 520], startCol: 95 }, // height：地面からの高さ（ジャンプ約54pxで余裕を持って越えられる）

  // 上昇気流：列の範囲と、どの高さまで持ち上げるか（top）。中では風に流されにくく（真上へ舞い上がる）、
  // 抜けた後はジャンプを押している間、滑空できる
  updrafts: [
    { from: 122, to: 127, top: 336 },
    { from: 402, to: 407, top: 334 },
    { from: 604, to: 609, top: 326 },
  ],

  // 大赤斑（窪地の床すべて）。触れると回転しながら、追い風の向き（前）へ大きく弾き飛ばされる
  redSpot: { from: 326, to: 333, launch: { vx: 330, vy: -800 }, forward: true },

  // 4つの衛星：窪地の先の台地の上を時計回りに回る、空の観覧車（乗らなくても進める。上から滑空する遊び場）
  moons: {
    center: { col: 352, row: 348 },
    radius: 6,
    period: 10,
    clockwise: true,
    scale: 1.3,
    list: [
      { id: 'io', tint: 0xf0d060 },
      { id: 'europa', tint: 0xf4ecdc },
      { id: 'ganymede', tint: 0xb8a890 },
      { id: 'callisto', tint: 0x7a7468 },
    ],
  },

  checkpoint: { col: 300.5, row: 356 },
  pedestal: { col: 668, row: 344 },
  storm: true, // 上の空洞の嵐の帯

  platforms: [
    // 上ルートの伏線：扉の上の、ひびの入った岩でふさがれた棚（逃走パートで崩す）
    { col: 2, row: 345, w: 3, h: 1, tile: 'stone' },
    { col: 5, row: 345, w: 1, toCeiling: true, tile: 'cracked' },
  ],

  notes: [
    { kind: 'memo', clue: 'jupiterGalileo', col: 70.5, row: 359.6 }, // 平地の手記の切れ端
    { kind: 'sealedDoor', clue: 'jupiterDoor', col: 250, row: 351.5, rangeX: 30, rangeY: 40 }, // 近道の扉（逃走時だけ開く）
    { kind: 'memo', clue: 'jupiterSpot', col: 316.5, row: 355.6 }, // 窪地の手前のメモ
  ],

  // npm run check 用：大赤斑で弾き飛ばされる先（行きは右、帰りは左。windDir は風の向き）
  checkLinks: [
    { windDir: 1, from: { col0: 326, col1: 333, row: 364 }, to: { col: 345, row: 356 } },
    { windDir: -1, from: { col0: 326, col1: 333, row: 364 }, to: { col: 316, row: 356 } },
  ],
};
