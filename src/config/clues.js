// 手がかりメモ・アイテム・調べたときの文面。
// 惑星の本当の名前と「太陽」はここに書かない（探索パートのネタバレ防止。DESIGN.md「表示名」）。
// 例外は、わざと置いている手がかりだけ（tvNews など。一覧は DESIGN.md）。

export const CLUES = {
  // 地球（居間）
  calendar: '壁のカレンダー。\n月　火　水　木　金　土　■\n日曜日の欄だけが、黒く塗りつぶされている。',
  tvStatic: 'テレビは砂嵐を映している。音はしない。',
  tvNews: 'ザ……ザザ……『……太陽……黒点が……増加……』\n……すぐに砂嵐に戻った。',

  // 水星（灰色の部屋）：配列は1ページずつ表示する。「太陽」はわざと置いている手がかり（DESIGN.md「表示名」）。
  // 床に落ちていた封筒は、観測者の「伝令」が持っている形にした（3回つかまえると渡してくれる。封筒の言葉は前のまま）
  mercuryEnvelope: [
    '伝令が、封筒を差し出した。\n表に「太陽に一番近い者へ」と書いてある。',
    '中には、紙が一枚。\n「君たちは一番近いものを一番見ていない」',
  ],

  // 金星（霧の部屋）：鏡ゾーンの奥の壁の鏡文字。{ text, mirror: true } のページは左右反転して表示する
  venusMirror: [
    '鏡の奥の壁に、裏返しの文字が書いてある。',
    { text: 'わたしは朝と夕にしか見えない。\nあの方のそばにいるから', mirror: true },
    '鏡の縁に映すと、読めた。\n「わたしは朝と夕にしか見えない。あの方のそばにいるから」',
  ],

  // 木星（嵐の部屋）。「太陽」はわざと置いている手がかり（DESIGN.md「表示名」）。
  // 衛星の名前や「木星」は書かない。床に落ちていた切れ端は、観測者の「最初の観測者」の飛ばされたページの1枚にした
  jupiterGalileo: [
    '古い手記の切れ端。署名は「ガリレオ」。',
    '「私は太陽にも染みを見た」',
  ],
  jupiterSpot: '風に飛ばされてきた紙。\n「この星の斑点は、嵐だという」',
  jupiterDoor: '固く閉ざされた扉。押しても引いても動かない。\n隙間から、向こう側の風の音がする。',

  // 土星（輪の部屋）：中央の砂時計の台座。開いた中の図（{ diagram: 'orbit' }）は PlanetStageScene が描く
  saturnHourglass: ['大きな砂時計が、台座の上に据えられている。\n砂時計の縁に文字が刻まれている。', '「回るたびに、時は進む」'],
  saturnLocked: '台座の正面に、錆びついた鍵穴がある。\n開けるには、鍵がいりそうだ。',
  saturnUnlock: '錆びた鍵を鍵穴に差し込んだ。\n……ぎしり、と台座の扉が開いた。中に古い図が描かれている。',
  saturnOpened: '開いた台座の中に、古い図が描かれている。',
  // 水車のそばの浜のメモ（帰りのパズルのヒント）
  saturnWheelMemo: '水車の柱に、文字が刻まれている。\n「水が満ちれば、輪はまわる」',
  // 浜のレバーの札（帰りのパズルのヒント：水位が上がると管の口が沈む）
  saturnLeverMemo: 'レバーの札に、文字が刻まれている。\n「満ちれば、沈むものもある」',
  saturnLatchMemo: '深い池のそばの浜に、札が立っている。\n「沈めた玉は、跳ね上がる」',
  saturnPlateMemo: '棚のくぼみの前に、札が立っている。\n「重みのあるあいだだけ、門はひらく」',
  // 右上の台地の、玉の台座の後ろの壁の古い紙（配置のルートをそっと後押しする）
  saturnWheelTop: '台座の後ろの壁に、古い紙が貼られている。\n「どの輪にも、まんなかがある」',

  // 天王星（傾いた部屋）。「太陽」はわざと置いている手がかり（DESIGN.md「表示名」）。望遠鏡の持ち主の名前は書かない
  uranusMemo: '望遠鏡のそばに、板が立ててある。\n「太陽を決して直接見るな」',
  uranusTelescope: '古い大きな望遠鏡が、横倒しのまま置かれている。\n筒の先は、空の左の、低い所を向いている。',
  uranusCrack: '見上げると、棚の口が、ひびの入った岩でふさがれている。',
  uranusThinIce: '岸に、札が立っている。\n「歩けば割れる。滑れば渡れる」',
  uranusUpdraft: '氷に、札が刺さっている。\n「下の風は、空へ還る」',

  // 海王星（深海の部屋）
  neptuneMemo: '岩に刻まれた文字。\n「見えないものは、計算で見つけた」',
  neptuneCrackMemo: 'レバーのそばの岩に、札が打ちつけてある。\n「揺らせば、ひびは割れる」',
  neptuneCrack: 'ひびが入っている。……どこかで揺らせば',
  neptuneLeverDone: 'レバーは、もう動かない。',
  neptuneFar: '……遠くで、岩の砕ける音がした。',
  neptuneLattice: '玉座の囲いが固い。……あの一撃なら',
  neptuneEmblem: [
    '台座の奥の岩に、海竜の紋章が刻まれている。\n三叉の角と、珊瑚の冠。まわりに小さな穴が七つ。',
    '「七つの星がそろうとき、海は応える」',
  ],

  // 火星（赤錆の部屋）
  marsMemo: '壁際に、錆の色がにじんだ紙切れ。\n「この部屋も赤い。だが、あの部屋ほどではない」',
};

// メモの2つの種類（DESIGN.md「メモの種類」）。CLUES に足すメモは、かならずここでどちらかに決める（npm run check で確かめる）
//   riddle    謎のヒント：黒点の答えにつながるもの。古びた紙・羊皮紙（琥珀色〜金色、ふちが焼けている）。メッセージの文字も琥珀色
//   mechanism 仕掛けのヒント：その場のパズルや進み方。石や金属に刻まれた札（青緑色）。メッセージの文字は白のまま
// 観測者の言葉（obs-…）・赤い部屋のささやき（whisper-…）・巻尺で測った記録（measure-…）は、いつも riddle
export const CLUE_KIND = {
  calendar: 'riddle',
  tvStatic: 'riddle',
  tvNews: 'riddle',
  mercuryEnvelope: 'riddle',
  venusMirror: 'riddle',
  jupiterGalileo: 'riddle',
  jupiterSpot: 'riddle',
  jupiterDoor: 'mechanism', // 閉ざされた扉（逃走時だけ開く近道）
  saturnHourglass: 'riddle',
  saturnLocked: 'mechanism', // 鍵穴がある（鍵で開く仕掛け）
  saturnUnlock: 'mechanism',
  saturnOpened: 'riddle', // 中の図
  saturnWheelMemo: 'mechanism', // 水が満ちれば、輪はまわる
  saturnLeverMemo: 'mechanism', // 満ちれば、沈むものもある
  saturnLatchMemo: 'mechanism', // 沈めた玉は、跳ね上がる（深い池の留め金）
  saturnPlateMemo: 'mechanism', // 重みのあるあいだだけ、門はひらく（棚の板と門）
  saturnWheelTop: 'riddle', // どの輪にも、まんなかがある
  uranusMemo: 'riddle',
  uranusTelescope: 'riddle', // 横倒しの望遠鏡が、空の左の低い所（止まったままの光）を向いている
  uranusCrack: 'mechanism', // 棚の口をふさぐ、ひびの入った岩（逃走パートで崩れる）
  uranusThinIce: 'mechanism', // 歩けば割れる。滑れば渡れる（区間2の薄氷）
  uranusUpdraft: 'mechanism', // 下の風は、空へ還る（深い層の吹き上げ。わざと凍ると上へ運ばれる）
  neptuneMemo: 'riddle',
  neptuneEmblem: 'riddle',
  neptuneCrackMemo: 'mechanism', // 揺らせば、ひびは割れる（レバーとひびの岩）
  neptuneCrack: 'mechanism', // ひびが入っている
  neptuneLeverDone: 'mechanism',
  neptuneFar: 'mechanism',
  neptuneLattice: 'mechanism', // フィナーレ：紋章の前の格子（ボスの一撃なら砕ける）
  marsMemo: 'riddle',
};

// その記録の種類（'riddle' | 'mechanism'）。saturnDiagram（砂時計の台座の中の図）も riddle
export function clueKind(id) {
  if (/^(obs|whisper|measure)-/.test(id) || id === 'saturnDiagram') return 'riddle';
  return CLUE_KIND[id] ?? 'riddle';
}

// メッセージの文字の色（謎のヒントは少し琥珀色）
export const NOTE_TEXT_COLOR = { riddle: '#f2d49a', mechanism: '#f4ece6' };

export const ITEMS = {
  tape: {
    name: '巻尺',
    message: '巻尺を手に入れた。\n部屋の枠（いちばん外側の壁）の前で ↑ を押すと、大きさを測れる。',
  },
  solarFilter: {
    name: '遮光フィルター',
    message: '遮光フィルターを手に入れた。\nまぶしすぎるものを見るための、黒いガラスだ。',
  },
  rustyKey: {
    name: '錆びた鍵',
    message: '錆びた鍵を手に入れた。\nどこかの鍵穴に合いそうだ。',
  },
};

// 巻尺で測ったとき
export const measureText = (meters) => `巻尺を枠に当てて、端から端まで測った。\n……直径 ${meters}m。`;
export const MEASURE_SUN = '巻尺を伸ばしてみた。……端が見えない。\n推定 1392m？';
