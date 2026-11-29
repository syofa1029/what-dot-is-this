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
    // 渦の下の岩（メモが刻まれている）、チェックポイントの岩、台座の岩棚
    { col: 84, row: 150, w: 7, toFloor: true, tile: 'stone' },
    { col: 116, row: 133, w: 6, h: 1, tile: 'stone' },
    { col: 196, row: 126, w: 14, toFloor: true, tile: 'stone' },
  ],

  pedestal: { col: 200, row: 125 },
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
    { from: 112, to: 119, colFrom: 140, colTo: 192, dir: -1, speed: 85, drain: 2.2 }, // 壁2の先：左へ（台座へ向かうとき逆らう）
  ],
  current: { calm: 8000, warn: 1300, flow: 2600, speed: 150 },

  notes: [
    { kind: 'memo', clue: 'neptuneMemo', col: 87.5, row: 149.6 },
    { kind: 'emblem', clue: 'neptuneEmblem', col: 205, row: 123.4, rangeX: 40, rangeY: 48 }, // 台座の奥の海竜の紋章（岩棚の上、台座のすぐ後ろ）
  ],
};
