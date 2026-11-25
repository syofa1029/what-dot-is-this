// 海王星（深海の部屋）：部屋の中はすべて水。ジャンプボタンで泳ぐ（押すたびに上へ水をかく。放すとゆっくり沈む）。
//   - 呼吸ゲージ：60秒。空気だまり（泡のドーム）と、扉の通路（水の外）で回復。0になるとミス
//   - 黒い渦（大暗斑）：近づくと引き寄せられ、真ん中に巻き込まれたら即ミス
//   - 海流：約8秒ごとに横へ押し流される。直前に泡が流れて予告する。向きは毎回入れ替わる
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
  vortex: { col: 95, row: 120, radius: 11, core: 1.6, pull: 75 }, // pull：いちばん外側での引く強さ（px/秒）。中心に近いほど強い
  current: { calm: 8000, warn: 1300, flow: 2600, speed: 150 },

  notes: [
    { kind: 'memo', clue: 'neptuneMemo', col: 87.5, row: 149.6 },
    { kind: 'emblem', clue: 'neptuneEmblem', col: 205, row: 123.4, rangeX: 40, rangeY: 48 }, // 台座の奥の海竜の紋章（岩棚の上、台座のすぐ後ろ）
  ],
};
