// 海王星（深海の部屋）：部屋の中はすべて水。ジャンプボタンで泳ぐ（押すたびに上へ水をかく。放すとゆっくり沈む）。
//   - 呼吸ゲージ：60秒。空気だまり（泡のドーム）と、扉の通路（水の外）で回復。0になるとミス
//   - 黒い渦（大暗斑）：3種類（DESIGN.md「海王星」）。どれも死なない（息が減るだけ）
//       小：触れると少し引っぱられる（数で嫌がらせ）
//       中：真ん中に吸い込まれると、数秒抜け出せない。そのあいだ息が速く減る
//       大：近づくだけで引っぱられる。避けて通る道が細い。真ん中に吸い込まれると中と同じ
//     いくつかは動く（line：ゆっくり往復、circle：円を描く）
//   - 海流：約8秒ごとに横へ押し流される。直前に泡が流れて予告する。向きは毎回入れ替わる
//   - 海流の帯：いつも横へ流れている帯。流される。逆らって泳ぐと息が速く減る
//   - 息が残り少なくなると、画面のふちが暗くなる
// 座標は「円の左上 = (0,0)」のタイル座標。直径247、中心(123.5,123.5)、扉の床は row 125。
// 岩の壁2枚にそれぞれ1か所だけすき間があり、その間の渦をよけて泳ぐ。
// すき間は、ひびの入った岩でふさがれている。レバーを引くと砕ける（src/objects/CrackedWalls.js）。
//   レバー1（壁1）：壁1のすぐ手前、空気だまり1のそば。仕掛けを教える
//   レバー2（壁2）：下の、渦の下の岩のそば。上の海流の帯からは届かない（大きい渦の下を回って降りるしかない）
//   レバー3（玉座の足元）：部屋のいちばん奥の、海竜の玉座の背の上。玉は玉座の足元の下のくぼみにある
// フィナーレでは、ひびの岩は全部もとに戻り、レバーの場所はボタン（触れるだけ）になる。玉座の胸の紋章は石の格子の奥で、
// 格子はボスの叩きつけでしか砕けない
// 海王星は逃走パートの通り道ではない（逃走の最後はフィナーレ）ので、上ルートの伏線は置かない。
export default {
  ledgeLength: 6,
  swim: true, // 部屋の中はすべて水（RoomFeatures が泳ぎ・呼吸・渦・海流を扱う）

  platforms: [
    // 岩の壁1（列50〜52）。すき間は row 100〜106（扉より上）
    { col: 50, row: 107, w: 3, toFloor: true, tile: 'stone' },
    { col: 50, row: 99, w: 3, toCeiling: true, tile: 'stone' },
    // 岩の壁2（列135〜137）。すき間は row 128〜134
    { col: 135, row: 135, w: 3, toFloor: true, tile: 'stone' },
    { col: 135, row: 127, w: 3, toCeiling: true, tile: 'stone' },
    // すき間をふさぐ、ひびの入った岩（breakable：レバーで砕ける。CircleMap が cm.crackCells に集める）
    { col: 50, row: 100, w: 3, h: 7, tile: 'cracked', breakable: 'wall1' },
    { col: 135, row: 128, w: 3, h: 7, tile: 'cracked', breakable: 'wall2' },
    // レバー1の岩棚（空気だまり1のそば）
    { col: 42, row: 105, w: 6, h: 1, tile: 'stone' },
    // 渦の下の岩（メモが刻まれている）。左のでっぱりにレバー2（メモと調べる範囲が重ならないように、岩の反対側）
    { col: 84, row: 150, w: 7, toFloor: true, tile: 'stone' },
    { col: 80, row: 150, w: 4, toFloor: true, tile: 'stone' },
    // チェックポイントの岩
    { col: 116, row: 133, w: 6, h: 1, tile: 'stone' },
    // 玉座の間の入り口の岩（列180〜181）。すき間は row 125〜133 だけ（床に立った高さも含む）（ボスの体は入れない。触手と光線は通る。stage.bossStop）
    { col: 180, row: 124, w: 2, toCeiling: true, tile: 'stone' },
    { col: 180, row: 134, w: 2, toFloor: true, tile: 'stone' },
    // 玉座の間（列182〜238）の床：左右対称の3段の階段で玉座へ上がる（段差は2行）。いちばん上の段（row 134、列199〜213）の手前、
    // 玉座の足元（列200〜203）だけ1段低いくぼみ（玉）。くぼみの口を、ひびの岩がふさぐ（くぼみの左右の壁、列199と204は段の高さのまま）
    { col: 182, row: 140, w: 7, toFloor: true, tile: 'stone' },
    { col: 189, row: 138, w: 5, toFloor: true, tile: 'stone' },
    { col: 194, row: 136, w: 5, toFloor: true, tile: 'stone' },
    { col: 199, row: 134, w: 1, toFloor: true, tile: 'stone' },
    { col: 200, row: 137, w: 4, toFloor: true, tile: 'stone' },
    { col: 204, row: 134, w: 10, toFloor: true, tile: 'stone' },
    { col: 214, row: 136, w: 5, toFloor: true, tile: 'stone' },
    { col: 219, row: 138, w: 5, toFloor: true, tile: 'stone' },
    { col: 224, row: 140, w: 15, toFloor: true, tile: 'stone' },
    { col: 200, row: 134, w: 4, h: 1, tile: 'cracked', breakable: 'throne' },
    // 海竜の玉座（壊せない黒い石）：座った体（列205〜213）と、高い背もたれ（列207〜213、上は row 102）
    { col: 205, row: 112, w: 9, h: 22, tile: 'throne' },
    { col: 207, row: 102, w: 7, h: 10, tile: 'throne' },
    // 玉座の胸の紋章の前の、石の格子（床から胸の高さまで。探索では壊せない）
    { col: 204, row: 124, w: 1, h: 10, tile: 'lattice', breakable: 'lattice' },
  ],

  // フィナーレ：ボスの体（先端）は、玉座の間の入り口の岩より先へ入れない。すき間（gapFrom〜gapTo 行）は、紋章の前でプレイヤーがいる高さを
  // すべて含む（格子の前では、プレイヤーの高さへの叩きつけが、すき間を通って必ず格子に当たる。npm run check）
  bossStop: { col: 180, gapFrom: 125, gapTo: 133 },
  // 玉：玉座の足元の下のくぼみ（ひびの岩の下）
  pedestal: { col: 201, row: 136 },
  // ひびの岩を砕くレバー（row は取っ手の付け根、post は足元までの行）。far：砕ける岩が画面の外（「遠くで、岩の砕ける音がした」）
  crackLevers: [
    { id: 'lever1', opens: 'wall1', col: 43.5, row: 103.4, post: 1.6 },
    { id: 'lever2', opens: 'wall2', col: 81.5, row: 148.4, post: 1.6, far: true, notFromBand: true }, // notFromBand：上の海流の帯の中からは引けない（npm run check）
    { id: 'lever3', opens: 'throne', col: 208.5, row: 100.4, post: 1.6 },
  ],
  // 玉座の間の見た目（src/objects/ThroneHall.js）。center：参道（柱・階段）の真ん中の列。throneX：奥の巨大な玉座の真ん中の列（祭壇の真ん中）。
  // seatRow：奥の玉座の座面の行（祭壇の肩の高さにそろえる）。altar：祭壇（＝玉座のタイル。当たり判定はそのまま）の形と、紋章のくぼみ
  throneHall: {
    col0: 182,
    col1: 238,
    center: 205.9,
    floor: 134,
    throneX: 209,
    seatRow: 112,
    altar: { col0: 207, col1: 213, top: 102, shoulderCol: 205, shoulder: 112, nicheCol0: 204.2, nicheCol1: 207.6, nicheTop: 123.6, nicheBottom: 133.8 },
    steps: [[182, 188, 140], [189, 193, 138], [194, 198, 136], [199, 213, 134], [214, 218, 136], [219, 223, 138], [224, 238, 140]],
    // 赤い布：入り口から玉座の足元まで（くぼみの手前で止まる）と、玉座の右も対称に
    carpet: [[182, 188, 140], [189, 193, 138], [194, 198, 136], [199, 199, 134], [214, 218, 136], [219, 223, 138], [224, 238, 140]],
    carpetDrops: [[189, 138, 140], [194, 136, 138], [199, 134, 136], [214, 134, 136], [219, 136, 138], [224, 138, 140]],
    entrance: { col: 180, gapFrom: 125, gapTo: 133 },
  },
  checkpoint: { col: 118.5, row: 133 },

  breath: 60, // 秒
  airPockets: [
    { col: 40, row: 103, r: 3 }, // 壁1の手前
    { col: 146, row: 131, r: 3 }, // 壁2の向こう
    { col: 190, row: 117, r: 3 }, // 台座の手前
  ],
  // 黒い渦。radius：引っぱる範囲（行）、core：吸い込まれる真ん中（行。小にはない）、pull：いちばん外側での引く強さ（px/秒。中心に近いほど強い）。
  //   trap：吸い込まれて抜け出せない時間（ミリ秒）。move：{ kind: 'line', dx, dy, period }（行・秒）か { kind: 'circle', r, period }。
  //   finale: true の渦だけ、フィナーレ（逃走の最後）にも出す（追ってくるボスと重ねると、よける場所がなくなるので）
  //   壁のすき間（壁1 row 100〜106、壁2 row 128〜134）と空気だまりの上には、真ん中を置かない（進む道を必ず残す）
  vortices: [
    // 大：壁の間のまんなか。上（row 92〜103）か下（row 137〜148）の細い道を通ってよける
    { size: 'large', col: 95, row: 120, radius: 17, core: 2, pull: 95, trap: 3000, finale: true },
    // 中：壁1を抜けたすぐ先で、ゆっくり上下に往復する
    { size: 'medium', col: 66, row: 116, radius: 6, core: 1.5, pull: 80, trap: 2200, move: { kind: 'line', dx: 0, dy: 9, period: 7 } },
    // 中：壁2の先、台座の手前で円を描く
    { size: 'medium', col: 165, row: 124, radius: 6, core: 1.5, pull: 80, trap: 2200, move: { kind: 'circle', r: 5, period: 9 } },
    // 小：あちこちに
    { size: 'small', col: 26, row: 112, radius: 4, pull: 55 },
    { size: 'small', col: 64, row: 95, radius: 4, pull: 55 },
    { size: 'small', col: 118, row: 97, radius: 4, pull: 55, move: { kind: 'line', dx: 10, dy: 0, period: 8 } },
    { size: 'small', col: 112, row: 146, radius: 4, pull: 55 },
    { size: 'small', col: 146, row: 144, radius: 4, pull: 55, move: { kind: 'circle', r: 3, period: 6 } },
    { size: 'small', col: 182, row: 132, radius: 4, pull: 55 },
    { size: 'small', col: 152, row: 106, radius: 4, pull: 55 },
  ],
  // 海流の帯（いつも流れている）：from〜to 行、colFrom〜colTo 列。dir の向きへ speed px/秒で流される。逆らって泳ぐと息が drain 倍で減る
  currents: [
    { from: 84, to: 91, colFrom: 55, colTo: 130, dir: 1, speed: 100, drain: 2.2 }, // 壁の間の上：右へ（行きは助けになる）
    { from: 150, to: 157, colFrom: 55, colTo: 130, dir: -1, speed: 100, drain: 2.2 }, // 壁の間の下：左へ（行きは逆らう）
    { from: 112, to: 119, colFrom: 140, colTo: 179, dir: -1, speed: 85, drain: 2.2 }, // 壁2の先：左へ（玉座の間へ向かうとき逆らう。入り口の岩の手前まで）
  ],
  current: { calm: 8000, warn: 1300, flow: 2600, speed: 150 },

  notes: [
    { kind: 'memo', clue: 'neptuneMemo', col: 87.5, row: 149.6 },
    { kind: 'memo', clue: 'neptuneCrackMemo', col: 46.5, row: 104.4 }, // レバー1のそばの札「揺らせば、ひびは割れる」
    // ひびの岩を調べる（ふさがっているあいだだけ）。壁1はレバー1が目の前なので置かない
    { kind: 'crack', clue: 'neptuneCrack', col: 134, row: 131, rangeX: 24, rangeY: 60, whileClosed: 'wall2' },
    { kind: 'crack', clue: 'neptuneCrack', col: 201.5, row: 133.4, rangeX: 34, rangeY: 26, whileClosed: 'throne' },
    // 玉座の胸の海竜の紋章（石の格子の奥。探索では調べられるだけ）。フィナーレでは格子が砕けてから↑ではめる
    { kind: 'emblem', clue: 'neptuneEmblem', col: 205.9, row: 128.5, rangeX: 48, rangeY: 40 }, // 高さの範囲は、入り口のすき間の中（bossStop）
  ],
};
