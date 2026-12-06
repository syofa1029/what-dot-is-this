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
//
// 間取り（左から。DESIGN.md「海王星」の「間取り」）
//   扉 → 壁1（列38〜40）        導入。短い
//   壁1 → 壁2（列112〜114）     渦の庭（いちばんの難所）。大きい渦を上か下でよける
//   壁2 → 門（列160〜161）      沈んだ参道。崩れた柱と頭の落ちた石像（5つは本物の足場・盾。フィナーレで砕ける）、ちぎれた絨毯。
//                               小さい渦と海流の帯、石像の陰の空気だまり
//   門 → 奥（列162〜244）       海竜の玉座の間。門をくぐってすぐ、階段のいちばん下に玉のくぼみ（ひびの岩）。
//                               階段を上がり、祭壇（格子と紋章）を通りすぎ、いちばん奥の玉座の背の梁の上でレバー3。戻って玉を取る（ホールを往復）
// 壁1・壁2のすき間と、玉のくぼみの口は、ひびの入った岩でふさがれている。レバーを引くと砕ける（src/objects/CrackedWalls.js）。
//   レバー1（壁1）：壁1のすぐ手前、空気だまり1のそば。仕掛けを教える
//   レバー2（壁2）：下の、渦の下の岩のそば。上の海流の帯からは届かない（大きい渦の下を回って降りるしかない）
//   レバー3（玉のくぼみ）：玉座の間のいちばん奥、玉座の背の崩れた梁の上
// フィナーレでは、ひびの岩は全部もとに戻り、レバーの場所はボタン（触れるだけ）になる。祭壇の紋章は石の格子の奥で、
// 格子はボスの叩きつけでしか砕けない
// 海王星は逃走パートの通り道ではない（逃走の最後はフィナーレ）ので、上ルートの伏線は置かない。
// タイル：触れるもの（参道と玉座の間の床・門・梁・祭壇）は、明るく少し暖かい石（'ruin'・'throne'）。壁1・壁2はふつうの岩
export default {
  ledgeLength: 6,
  swim: true, // 部屋の中はすべて水（RoomFeatures が泳ぎ・呼吸・渦・海流を扱う）

  platforms: [
    // 岩の壁1（列38〜40）。すき間は row 100〜106（扉より上）
    { col: 38, row: 107, w: 3, toFloor: true, tile: 'stone' },
    { col: 38, row: 99, w: 3, toCeiling: true, tile: 'stone' },
    // 岩の壁2（列112〜114）。すき間は row 128〜134
    { col: 112, row: 135, w: 3, toFloor: true, tile: 'stone' },
    { col: 112, row: 127, w: 3, toCeiling: true, tile: 'stone' },
    // すき間をふさぐ、ひびの入った岩（breakable：レバーで砕ける。CircleMap が cm.crackCells に集める）
    { col: 38, row: 100, w: 3, h: 7, tile: 'cracked', breakable: 'wall1' },
    { col: 112, row: 128, w: 3, h: 7, tile: 'cracked', breakable: 'wall2' },
    // レバー1の岩棚（空気だまり1のそば）
    { col: 30, row: 105, w: 6, h: 1, tile: 'stone' },
    // 渦の下の岩（メモが刻まれている）。左のでっぱりにレバー2（メモと調べる範囲が重ならないように、岩の反対側）
    { col: 66, row: 150, w: 7, toFloor: true, tile: 'stone' },
    { col: 62, row: 150, w: 4, toFloor: true, tile: 'stone' },
    // チェックポイントの岩（壁2の手前）
    { col: 100, row: 133, w: 6, h: 1, tile: 'stone' },
    // 沈んだ参道の床（壁2の後ろから門まで）
    { col: 115, row: 140, w: 45, toFloor: true, tile: 'ruin' },
    // 参道の石像と崩れた柱（門に近いほど背が高い）：上に立てる足場で、フィナーレでは盾（攻撃とボスの体で砕けていく）。
    // 上は門のすき間（row 125〜）より低くして、上を泳いで越えられる。小さい渦と空気だまりの上には置かない
    { col: 117, row: 136, w: 2, h: 4, tile: 'statue' },
    { col: 130, row: 134, w: 2, h: 6, tile: 'statue' },
    { col: 139, row: 132, w: 2, h: 8, tile: 'statue' },
    { col: 145, row: 131, w: 3, h: 9, tile: 'statue' },
    { col: 153, row: 129, w: 2, h: 11, tile: 'statue' },
    // 玉座の間の門（崩れた大アーチ。列160〜161）。すき間は row 125〜133 だけ（床に立った高さも含む）（ボスの体は入れない。触手と光線は通る。stage.bossStop）
    { col: 160, row: 124, w: 2, toCeiling: true, tile: 'ruin' },
    { col: 160, row: 134, w: 2, toFloor: true, tile: 'ruin' },
    // 玉座の間の床：門をくぐってすぐの踊り場（row 140）→ 3段の階段（段差は2行）→ いちばん上の段（row 134、列179〜、右の内壁まで）。
    // 踊り場の玉のくぼみ（列164〜167）は1段低い。くぼみの口を、ひびの岩がふさぐ（くぼみの左右の壁、列163と168は踊り場の高さのまま）
    { col: 162, row: 140, w: 2, toFloor: true, tile: 'ruin' },
    { col: 164, row: 143, w: 4, toFloor: true, tile: 'ruin' },
    { col: 168, row: 140, w: 1, toFloor: true, tile: 'ruin' },
    { col: 169, row: 138, w: 5, toFloor: true, tile: 'ruin' },
    { col: 174, row: 136, w: 5, toFloor: true, tile: 'ruin' },
    { col: 179, row: 134, w: 56, toFloor: true, tile: 'ruin' },
    // 右も左と対称に、2段下りる（玉座・祭壇・柱の列の真ん中の列207をはさんで対称。右の内壁で切れる）
    { col: 235, row: 136, w: 5, toFloor: true, tile: 'ruin' },
    { col: 240, row: 138, w: 6, toFloor: true, tile: 'ruin' },
    { col: 164, row: 140, w: 4, h: 1, tile: 'cracked', breakable: 'throne' },
    // 祭壇（玉座の足元の、低く広い石の台）：上面（row 123、列199〜214）は平らで乗れる。正面のくぼみに石の格子（列199、row 124〜133）
    { col: 199, row: 123, w: 16, h: 1, tile: 'throne' },
    { col: 200, row: 124, w: 15, h: 10, tile: 'throne' },
    { col: 199, row: 124, w: 1, h: 10, tile: 'lattice', breakable: 'lattice' },
    // 玉座の背の、崩れた梁（いちばん奥の高い所。レバー3）
    { col: 203, row: 101, w: 9, h: 1, tile: 'ruin' },
  ],

  // フィナーレ：ボスの体（先端）は、門の岩より先へ入れない。すき間（gapFrom〜gapTo 行）は、紋章の前でプレイヤーがいる高さを
  // すべて含む（格子の前では、プレイヤーの高さへの叩きつけが、すき間を通って必ず格子に当たる。npm run check）
  bossStop: { col: 160, gapFrom: 125, gapTo: 133 },
  // 玉：門をくぐってすぐ、階段のいちばん下のくぼみ（ひびの岩の下）
  pedestal: { col: 165, row: 142 },
  // ひびの岩を砕くレバー（row は取っ手の付け根、post は足元までの行）。far：砕ける岩が画面の外（「遠くで、岩の砕ける音がした」）
  crackLevers: [
    { id: 'lever1', opens: 'wall1', col: 31.5, row: 103.4, post: 1.6 },
    { id: 'lever2', opens: 'wall2', col: 63.5, row: 148.4, post: 1.6, far: true, notFromBand: true }, // notFromBand：上の海流の帯の中からは引けない（npm run check）
    { id: 'lever3', opens: 'throne', col: 207.5, row: 99.4, post: 1.6, far: true }, // 玉のくぼみは門のそばで、ここからは見えない
  ],
  // 玉座の間と参道の見た目（src/objects/ThroneHall.js）。center：柱の列の真ん中。throneX：奥の巨大な玉座の真ん中（祭壇の真ん中）。
  // seatRow：奥の玉座の座面の行（祭壇の上面にそろえる）。altar：祭壇の形と、紋章のくぼみ
  throneHall: {
    col0: 162,
    col1: 244,
    center: 207,
    floor: 134,
    throneX: 207,
    seatRow: 123,
    altar: { col0: 199, col1: 214, top: 123, nicheCol0: 199, nicheCol1: 202.6, nicheTop: 124, nicheBottom: 134 },
    beam: { col0: 203, col1: 211, row: 101 },
    // 床の高さ。いちばん上の段（列179〜234）の真ん中は、玉座・祭壇・柱の列と同じ列207（npm run check で確かめる）
    steps: [[115, 159, 140], [162, 168, 140], [169, 173, 138], [174, 178, 136], [179, 234, 134], [235, 239, 136], [240, 245, 138]],
    // 赤い布：門から階段を上がって祭壇の前まで（玉のくぼみは避ける）と、祭壇の右から右の段まで（対称に）
    carpet: [[162, 163, 140], [168, 168, 140], [169, 173, 138], [174, 178, 136], [179, 197, 134], [216, 234, 134], [235, 239, 136], [240, 245, 138]],
    carpetDrops: [[169, 138, 140], [174, 136, 138], [179, 134, 136], [235, 134, 136], [240, 136, 138]],
    entrance: { col: 160, gapFrom: 125, gapTo: 133 },
    // 沈んだ参道：崩れた柱と頭の落ちた石像（だんだん背が高くなる）、ちぎれた絨毯の切れ端。奥ほど水が少し明るい
    approach: { col0: 115, col1: 159, floor: 140 },
  },
  checkpoint: { col: 102.5, row: 133 },

  breath: 60, // 秒
  airPockets: [
    { col: 28, row: 103, r: 3 }, // 壁1の手前
    { col: 124, row: 131, r: 3 }, // 参道の、石像の陰
    { col: 186, row: 120, r: 3 }, // 玉座の間（階段の上）
  ],
  // 空気の泡の割れ目（床。row は床の上面の行）：約6秒おきに泡が1つ上がり、触れると息が約8秒ぶん戻る（RoomFeatures の updateVents）。
  // フィナーレにも出る。npm run check の息の計算には入れない（airPockets だけを数える。泡がなくても足りること）
  airVents: [
    { col: 70.5, row: 150 }, // 渦の下の岩
    { col: 136, row: 140 }, // 参道
    { col: 150.5, row: 140 },
    { col: 189, row: 134 }, // 玉座の間
    { col: 225, row: 134 },
  ],
  // 黒い渦。radius：引っぱる範囲（行）、core：吸い込まれる真ん中（行。小にはない）、pull：いちばん外側での引く強さ（px/秒。中心に近いほど強い）。
  //   trap：吸い込まれて抜け出せない時間（ミリ秒）。move：{ kind: 'line', dx, dy, period }（行・秒）か { kind: 'circle', r, period }。
  //   finale: true の渦だけ、フィナーレ（逃走の最後）にも出す（追ってくるボスと重ねると、よける場所がなくなるので）
  //   壁のすき間（壁1 row 100〜106、壁2 row 128〜134）・門のすき間（row 125〜133）と空気だまりの上には、真ん中を置かない（進む道を必ず残す）
  vortices: [
    // 大：渦の庭のまんなか。上（row 92〜103）か下（row 137〜148）の細い道を通ってよける
    { size: 'large', col: 76, row: 120, radius: 17, core: 2, pull: 95, trap: 3000, finale: true },
    // 中：壁1を抜けたすぐ先で、ゆっくり上下に往復する
    { size: 'medium', col: 52, row: 116, radius: 6, core: 1.5, pull: 80, trap: 2200, move: { kind: 'line', dx: 0, dy: 9, period: 7 } },
    // 小：導入と、渦の庭
    { size: 'small', col: 18, row: 112, radius: 4, pull: 55 },
    { size: 'small', col: 51, row: 95, radius: 4, pull: 55 },
    { size: 'small', col: 97, row: 97, radius: 4, pull: 55, move: { kind: 'line', dx: 9, dy: 0, period: 8 } },
    { size: 'small', col: 92, row: 146, radius: 4, pull: 55 },
    // 小：参道の上下に散らす（まっすぐ進めないように）
    { size: 'small', col: 120, row: 136, radius: 4, pull: 55 },
    { size: 'small', col: 128, row: 116, radius: 4, pull: 55 },
    { size: 'small', col: 135, row: 137, radius: 4, pull: 55, move: { kind: 'circle', r: 1.5, period: 6 } },
    { size: 'small', col: 142, row: 115, radius: 4, pull: 55 },
    { size: 'small', col: 149, row: 136, radius: 4, pull: 55 },
    { size: 'small', col: 155, row: 118, radius: 4, pull: 55, move: { kind: 'line', dx: 0, dy: 3, period: 5 } },
  ],
  // 海流の帯（いつも流れている）：from〜to 行、colFrom〜colTo 列。dir の向きへ speed px/秒で流される。逆らって泳ぐと息が drain 倍で減る
  currents: [
    { from: 84, to: 91, colFrom: 43, colTo: 109, dir: 1, speed: 100, drain: 2.2 }, // 渦の庭の上：右へ（行きは助けになる）
    { from: 150, to: 157, colFrom: 43, colTo: 109, dir: -1, speed: 100, drain: 2.2 }, // 渦の庭の下：左へ（行きは逆らう）
    { from: 119, to: 126, colFrom: 117, colTo: 158, dir: -1, speed: 85, drain: 2.2 }, // 参道を横切る帯：左へ（門へ向かうとき逆らう。下をくぐればよけられる）
  ],
  current: { calm: 8000, warn: 1300, flow: 2600, speed: 150 },

  notes: [
    { kind: 'memo', clue: 'neptuneMemo', col: 69.5, row: 149.6 },
    { kind: 'memo', clue: 'neptuneCrackMemo', col: 34.5, row: 104.4 }, // レバー1のそばの札「揺らせば、ひびは割れる」
    // ひびの岩を調べる（ふさがっているあいだだけ）。壁1はレバー1が目の前なので置かない
    { kind: 'crack', clue: 'neptuneCrack', col: 111, row: 131, rangeX: 24, rangeY: 60, whileClosed: 'wall2' },
    { kind: 'crack', clue: 'neptuneCrack', col: 165.5, row: 139.4, rangeX: 34, rangeY: 26, whileClosed: 'throne' },
    // 祭壇の正面の海竜の紋章（石の格子の奥。探索では調べられるだけ）。フィナーレでは格子が砕けてから↑ではめる
    { kind: 'emblem', clue: 'neptuneEmblem', col: 200.9, row: 128.5, rangeX: 48, rangeY: 40 }, // 高さの範囲は、門のすき間の中（bossStop）
  ],
};
