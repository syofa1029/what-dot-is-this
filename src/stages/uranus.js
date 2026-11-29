// 天王星（傾いた部屋）：重力0.89（ジャンプの高さ約106px ＝ 6.6行。同じ高さへの横の距離は約11.6マス、
// 跳ぶ直前に足場を離れても跳べる時間（0.09秒）を足すと約13マス）。DESIGN.md「天王星」。
//
// 90度横倒しの、いちばん寒い星。吹雪の雪山を、下から登り直す。芯の一言は「吹雪は敵であり、動力でもある」
//   - 吹雪にさらされると凍って動けなくなる（敵）。凍った体は風で右へ運ばれる（動力）
//   - 部屋は回さない。重力はふつう（エレベーターの扉をくぐるときに画面が90°傾く演出だけは残す。
//     部屋そのものは傾いていない）
//
// エレベーターの扉は円のてっぺんの穴（doorSide: 'top'）。穴の下の着地点（row 8）から跳ぶと、穴に入って戻れる。
// 座標は「円の左上 = (0,0)」のタイル座標。直径255、中心(127.5,127.5)。てっぺんの穴は列125〜128。
//
//            ┌穴┐                                         （空の左の低い所に、止まったままの小さな光。縦に立った輪）
//  ［棚］ひびの岩          ▲着地点
//  玉● 岩▪  ┓  ‖つらら‖  ▲▲▲  横たわる者 望遠鏡  ［雪庇］サングラス｜雪の壁
//  ━━━━━━━━┫崖（8行）
//          ┃┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛ ┃
//   ↑ 区間4：左の崖を登る（くぼみ・雪庇の棚・右への横ばい）       ┃ 雪庇が崩れて落ちる
//   ━━━━（区間4の入り口の床）┓                                  ┃ （まっすぐな雪の谷。一方通行）
//   区間3 ← 出口の段 ■B2 □穴A   ［上の段 ■B1 ■B2］  ▲岩R ロープ ■B3 ━━━┓すき間┏ 入口
//   区間2 → 雪の岸 … ロープ ■ 氷の帯 ～～～ 薄氷の湖 ～～～ ■[岩] 向こう岸 ┃高い段
//   区間1 ← 段 段 氷の床 ▲ … ▲ … ▲（雪の床・岩が点々）                    底（着地）
//
// 「名前は画面に出さない」：ハーシェル（天王星を見つけた人）の名前は出さず、「古い大きな望遠鏡」とだけ書く。

// ---- 大事な高さ（行） ----
const PLATEAU = 22; // 上の平地（横たわる者の側）
const CLIFF = 14; // 玉の側の崖の上（平地から8行 ＝ 128px：跳んでも届かない。崖の上からは飛び降りて戻る一方通行）
const CLIFF_EDGE = 99; // 崖の右のはしの列（その右がクレバス）
const LEDGE = 10; // 崖の上の、ひびの岩でふさがれた棚
const S4_BASE = 58; // 区間4の入り口の床（区間3の出口の段の上）
const S3_FLOOR = 66; // 区間3の下の段
const S3_TIER = 58; // 区間3の上の段（下の段から8行 ＝ 128px：跳んでも届かない。氷塊1つ（2行）の上からなら届く）
const S2_FLOOR = 74; // 区間2
const S1_FLOOR = 86; // 区間1（底）

const platforms = [];
// 長方形（列 c0〜c1、行 r0〜r1）を1つの足場にする。CircleMap は空いているマスにだけ置くので、先に置いた物が勝つ
const rect = (c0, c1, r0, r1, tile, extra = {}) => platforms.push({ col: c0, row: r0, w: c1 - c0 + 1, h: r1 - r0 + 1, tile, ...extra });

// ---------- 上の平地 ----------
// 着地点：穴（列125〜128）の真下の雪の高まり（row 8）。そこから跳ぶと穴に入ってエレベーターに戻れる。
// まわりは雪の段（4〜5行ずつ）で平地へ降りる
rect(124, 130, 8, 21, 'snow');
rect(119, 123, 13, 21, 'snow');
rect(131, 135, 13, 21, 'snow');
rect(114, 118, 18, 21, 'snow');
rect(136, 140, 18, 21, 'snow');
// 平地の右の端の雪庇（雪の谷の上に張り出した雪）。サングラスが刺さっている。雪崩の場面で崩れて、二度と戻らない
rect(150, 155, PLATEAU, PLATEAU, 'cornice');
// 玉の側は崖の上（列78〜99、row 14）。横たわる者の側の平地（列102〜149、row 22）から8行高く、跳んでも届かない。
// 崖の上からは、右へ飛び降りると平地へ戻れる（一方通行）。崖のふもとにクレバス（列100〜101）。逃走パートでは溶岩が見える所。
// 崖の左には、区間4から上がってくる1段低い段（列72〜77、row 18）
rect(78, CLIFF_EDGE, CLIFF, CLIFF, 'snow');
rect(78, CLIFF_EDGE, CLIFF + 1, PLATEAU + 3, 'stone');
rect(72, 77, CLIFF + 4, CLIFF + 4, 'snow');
rect(72, 77, CLIFF + 5, PLATEAU + 3, 'stone');
rect(102, 149, PLATEAU, PLATEAU, 'snow');
rect(102, 149, PLATEAU + 1, PLATEAU + 3, 'stone');
rect(100, 101, PLATEAU + 2, PLATEAU + 3, 'stone'); // クレバスの底（2行の割れ目）
// 雪の壁（雪庇の向こう）：天井まで。跳び越えられない
platforms.push({ col: 156, row: PLATEAU, w: 5, toCeiling: true, tile: 'snow' });
// 上ルートの伏線：崖の上の、ひびの入った岩でふさがれた棚（逃走パートで崩れて、棚の奥の穴へ入れるようになる）。
// 棚は左の内壁まで伸ばして、棚の上の空間を左からも下からも入れないようにする（探索では届かない）
platforms.push({ col: 81, row: LEDGE, w: 9, h: 1, tile: 'stone' });
platforms.push({ col: 90, row: LEDGE, w: 1, toCeiling: true, tile: 'cracked' });
rect(93, 94, CLIFF - 2, CLIFF - 1, 'stone'); // 崖の上の岩（逃走パートでは、熱風の風よけと、棚へ上がる踏み台）

// ---------- 平地の下の山 ----------
rect(85, 149, PLATEAU + 4, 52, 'stone'); // 山の胴（区間3の屋根）
rect(85, 86, 53, 55, 'stone'); // 区間4の入り口の床の右のふちの出っ張り（落ちてきた体が区間3へ入りこまないように）
rect(149, 149, 53, 75, 'stone'); // 雪の谷の左の壁
rect(156, 158, PLATEAU + 1, S1_FLOOR + 1, 'stone'); // 雪の谷の右の壁（区間1の右の壁）

// ---------- 区間3：氷塊で道を作る（左へ・向かい風・床はぜんぶ氷） ----------
rect(100, 118, S3_TIER, S3_TIER, 'ice'); // 上の段（左のはしは穴Aのすぐ右の上で切れている）
rect(118, 118, S3_FLOOR - 1, S3_FLOOR - 1, 'stone'); // 岩R（低い。人は跳び越えられる。氷塊は止まる）。上の段の右はしの真下
rect(98, 99, S3_FLOOR + 2, S3_FLOOR + 2, 'stone'); // 穴A（列98〜99、深さ2行）の底
rect(85, 97, S3_FLOOR, S3_FLOOR + 1, 'ice');
rect(100, 136, S3_FLOOR, S3_FLOOR + 1, 'ice'); // 下の段（列137〜145 はすき間。区間2から上がってくる所）
rect(146, 148, S3_FLOOR, S3_FLOOR, 'snow'); // 高い段（区間3の入り口）
rect(146, 148, S3_FLOOR + 1, S2_FLOOR + 1, 'stone');
// 出口の段（区間4の入り口の床）。下の段から8行（跳んでも届かない。氷塊1つの上からなら届く）
rect(10, 84, S4_BASE, S4_BASE, 'snow');
rect(10, 84, S4_BASE + 1, S3_FLOOR + 1, 'stone');

// ---------- 区間2：薄氷を、凍って渡る（右へ・追い風） ----------
rect(123, 140, S2_FLOOR, S2_FLOOR, 'thinice'); // 薄氷の湖（歩くと割れる。凍った体と氷塊は割れずに滑って渡れる）
rect(123, 140, S2_FLOOR + 3, S2_FLOOR + 3, 'stone'); // 湖の底（その上の2行が冷たい水）
rect(119, 122, S2_FLOOR, S2_FLOOR + 1, 'ice'); // 岸のはしの氷の帯（ここで凍ると、湖を滑って渡る）
rect(122, 122, S2_FLOOR + 2, S2_FLOOR + 2, 'stone');
rect(141, 141, S2_FLOOR - 1, S2_FLOOR - 1, 'stone'); // 向こう岸の岩（低い。氷塊と凍った体はここで止まる）
rect(141, 145, S2_FLOOR, S2_FLOOR, 'snow'); // 向こう岸
rect(141, 145, S2_FLOOR + 1, S2_FLOOR + 2, 'stone');
for (const c of [36, 54, 72, 90]) rect(c, c + 1, S2_FLOOR - 2, S2_FLOOR - 1, 'stone'); // 岸の岩（風よけ）
rect(16, 118, S2_FLOOR, S2_FLOOR, 'snow'); // 雪の岸
rect(16, 118, S2_FLOOR + 1, S2_FLOOR + 1, 'stone');

// ---------- 区間1：隠れる（左へ・向かい風。雪の床に岩が点々） ----------
for (const c of [38, 53, 68, 83, 98, 113, 128, 143]) rect(c, c + 1, S1_FLOOR - 2, S1_FLOOR - 1, 'stone'); // 岩（風よけ）
rect(20, 37, S1_FLOOR, S1_FLOOR, 'ice'); // 最後の少しだけ氷の床（ここで凍ると、右へ滑って手前の岩まで戻される）
rect(16, 19, S1_FLOOR - 4, S1_FLOOR - 1, 'snow'); // 区間2への登り（4行ずつ2段）
rect(12, 15, S1_FLOOR - 8, S1_FLOOR - 1, 'snow');
rect(10, 155, S1_FLOOR, S1_FLOOR, 'snow');
rect(10, 155, S1_FLOOR + 1, S1_FLOOR + 2, 'stone');

// ---------- 区間4：左の崖を登る（風は崖から引きはがす向き） ----------
rect(74, 75, S4_BASE - 2, S4_BASE - 1, 'stone'); // 入り口の床の岩（風よけ）
rect(64, 69, 53, 53, 'ice'); // 足場1（吹きさらし）
rect(54, 54, 46, 47, 'stone'); // くぼみ1の縁（風よけ）
rect(54, 59, 48, 48, 'ice'); // 足場2（くぼみ1）
rect(61, 65, 43, 43, 'cornice'); // 雪庇の棚（乗ると1秒で崩れる。しばらくすると積もり直す）
rect(50, 50, 36, 37, 'stone'); // くぼみ2の縁
rect(50, 55, 38, 38, 'ice'); // 足場4（くぼみ2）
rect(69, 69, 31, 32, 'stone'); // 横ばいの先の岩（凍って滑ってきた体が止まる）
rect(56, 69, 33, 33, 'ice'); // 右への横ばい（細い氷の棚。追い風なので、わざと凍ると速く運ばれる）
rect(62, 67, 28, 28, 'snow'); // 足場5
rect(66, 69, 23, 23, 'snow'); // 足場6。ここから崖の左の段（row 18）へ跳び、崖の上へ

// ---------- 到達チェック（scripts/check-maps.mjs の checkStates） ----------
// 吹雪・凍る・滑る・氷塊の動きはシミュレーションしないので、状態ごとに「行ける所」をリンク（links）と、
// 動かした後の氷塊（solids）で書く。薄氷は乗れない（clears）。クレバスと湖の水は、落ちたら来た側の岸へ戻される所（voids）
const BLOCK_S2 = { id: 's2', col0: 139, col1: 140, row0: S2_FLOOR - 2, row1: S2_FLOOR - 1 }; // 区間2の氷塊：湖を滑って、向こう岸の岩で止まった所
const B3_AT_R = { id: 'b3', col0: 119, col1: 120, row0: S3_FLOOR - 2, row1: S3_FLOOR - 1 }; // B3：岩Rで止まった所（上の段へ上がる踏み台）
const B1_IN_A = { id: 'hole', col0: 98, col1: 99, row0: S3_FLOOR, row1: S3_FLOOR + 1 }; // B1：穴Aを埋めた所
const B2_AT_EXIT = { id: 'exit', col0: 85, col1: 86, row0: S3_FLOOR - 2, row1: S3_FLOOR - 1 }; // B2：出口の段の壁で止まった所（出口への踏み台）
const B1_ON_TIER = { col0: 104, col1: 105, row0: S3_TIER - 2, row1: S3_TIER - 1 }; // 上の段の氷塊（はじめの場所）
const B2_ON_TIER = { col0: 111, col1: 112, row0: S3_TIER - 2, row1: S3_TIER - 1 };
const B3_START = { col0: 131, col1: 132, row0: S3_FLOOR - 2, row1: S3_FLOOR - 1 }; // B3（はじめの場所。下の段の入口の近く）
const SOLVED = [BLOCK_S2, B3_AT_R, B1_IN_A, B2_AT_EXIT];
// 玉の側（崖の上と、そこへ登る足場6・崖の左の段のくぼみ）。横たわる者の側からは、どうやっても入れないこと
const ORB_SIDE = { label: '玉の側（崖の上）', col0: 56, col1: CLIFF_EDGE, row0: 0, row1: PLATEAU + 1 };
const THIN = []; // 薄氷のマス（乗れない）
for (let c = 123; c <= 140; c++) THIN.push([c, S2_FLOOR]);
const CORNICE = []; // 雪庇（雪崩のあとはない）
for (let c = 150; c <= 155; c++) CORNICE.push([c, PLATEAU]);
const VOIDS = [
  { col0: 100, col1: 101, row: PLATEAU, rowEnd: PLATEAU + 1 }, // クレバス
  { col0: 123, col1: 140, row: S2_FLOOR, rowEnd: S2_FLOOR + 2 }, // 薄氷の下の冷たい水
];
// 区間2の凍って渡る：岸のはしの氷の帯の上で凍ると、湖を滑って、氷塊（岩で止まっている）に当たって止まる。氷塊の上に乗れる
const FREEZE_SLIDE = { id: 'slide', from: { row: S2_FLOOR, col0: 119, col1: 122 }, to: { col: 139, row: S2_FLOOR - 2 } };

// 逃走パートの坂のマス [col, row]
const SLOPE = [];
for (let k = 0; k < 6; k++) SLOPE.push([100 + 2 * k, CLIFF + k], [101 + 2 * k, CLIFF + k]);
SLOPE.push([112, CLIFF + 6], [113, CLIFF + 7]);

const checkStates = [
  {
    label: 'はじめ（雪崩の前）',
    voids: VOIDS,
    goal: { col0: 152, col1: 155, row: PLATEAU }, // 雪庇のサングラス（引くと雪崩の場面）
    noOrb: true, // 玉は崖の上（跳んでも届かない）。山を登り直さないと届かない
    unreachable: [ORB_SIDE],
  },
  {
    // 雪崩で底に落ちたあと。区間1・2を抜けて、区間3の入り口（高い段）まで
    label: '区間1・2',
    start: { col: 152.5, row: S1_FLOOR },
    clears: [...THIN, ...CORNICE],
    solids: [BLOCK_S2],
    links: [FREEZE_SLIDE],
    voids: VOIDS,
    goal: { col0: 146, col1: 148, row: S3_FLOOR },
    noOrb: true,
    // これを1つ外すと、次へ進めなくなること
    needs: [
      { label: '区間2の凍って渡る', link: 'slide', expect: 'goal' },
      { label: '区間2の踏み台（岩で止まった氷塊）', solid: 's2', expect: 'goal' },
    ],
  },
  {
    label: '区間3のはじめ（氷塊が元の場所）',
    start: { col: 147, row: S3_FLOOR },
    clears: [...THIN, ...CORNICE],
    solids: [BLOCK_S2, B1_ON_TIER, B2_ON_TIER, B3_START],
    links: [FREEZE_SLIDE],
    voids: VOIDS,
    goal: { col0: 133, col1: 136, row: S3_FLOOR }, // B3 の右（左へ押せる）
    noOrb: true,
  },
  {
    label: '区間3：B3を岩Rまで押した',
    start: { col: 147, row: S3_FLOOR },
    clears: [...THIN, ...CORNICE],
    solids: [BLOCK_S2, B1_ON_TIER, B2_ON_TIER, B3_AT_R],
    links: [FREEZE_SLIDE],
    voids: VOIDS,
    goal: { col0: 113, col1: 118, row: S3_TIER }, // 上の段の、B2 の右（B1・B2 を左へ押せる）
    noOrb: true,
    needs: [{ label: '区間3の上の段へ上がる踏み台（B3）', solid: 'b3', expect: 'goal' }],
  },
  {
    label: '区間3：B1で穴Aを埋め、B2が出口で止まった',
    start: { col: 147, row: S3_FLOOR },
    clears: [...THIN, ...CORNICE],
    solids: [...SOLVED],
    links: [FREEZE_SLIDE],
    voids: VOIDS,
    goal: { col0: 78, col1: CLIFF_EDGE, row: CLIFF }, // 崖の上（玉の側）
    orb: true,
    needs: [{ label: '区間3の出口の踏み台（B2）', solid: 'exit' }],
  },
  {
    // 玉を取ったら、崖から飛び降りて横たわる者の所へ戻る（goal がないので、出発点から扉へ戻れること）
    label: '玉を取ったあと',
    start: { col: 84.5, row: CLIFF },
    clears: [...THIN, ...CORNICE],
    solids: [...SOLVED],
    links: [FREEZE_SLIDE],
    voids: VOIDS,
    orb: true,
  },
];

export default {
  doorSide: 'top',
  ledgeLength: 0,
  platforms,
  checkStates,
  noMembrane: true, // 玉は、頼みごとを聞く前に取れる（山を登り直した先、崖の上で先に玉を取り、飛び降りて戻ってから返す）
  escapeObserver: false, // 逃走パートでは、横たわる者はいない（望遠鏡だけが倒れている）

  // 逃走パート（DESIGN.md「天王星」の逃走）：大きなつららが倒れて、クレバスをまたいで崖へ登る斜めの坂になる。
  // 崖の上で、ひびの岩が崩れて棚の口が開く。崖の上の岩から棚へ上がり、棚の奥の穴から殻の中のトンネルへ
  escapeClimb: {
    floorRow: CLIFF,
    // 崩れた岩が残る所（ひびの岩のかわり）：棚の右はし（列90）
    fill: [{ col0: 90, col1: 90, row0: LEDGE, row1: LEDGE }],
  },
  // 逃走パートの溶岩：クレバスの下（row 34）から秒速 rise px でせり上がり、平地のすぐ下（maxRow）で止まる
  escapeLava: { rise: 20, startRow: 34, maxRow: PLATEAU + 1.4 },

  // 玉の台座：崖の上の左
  pedestal: { col: 80, row: CLIFF - 1 },

  notes: [
    { kind: 'telescope', clue: 'uranusTelescope', col: 146, row: PLATEAU - 1, rangeX: 30, rangeY: 40, lying: true }, // ハーシェルの望遠鏡：横倒しで、太陽のほう（左）を向いている
    { kind: 'memo', clue: 'uranusMemo', col: 148.5, row: PLATEAU - 1.4 }, // 「太陽を決して直接見るな」（望遠鏡のそばに立てた板）。雪庇の手前
    { kind: 'crack', clue: 'uranusCrack', col: 90, row: CLIFF - 1, rangeX: 30 }, // 見上げると、棚の口が、ひびの入った岩でふさがれている
    { kind: 'memo', clue: 'uranusThinIce', col: 110, row: S2_FLOOR - 1.4 }, // 区間2の入り口の札「歩けば割れる。滑れば渡れる」
  ],

  // ---- 雪山の仕掛け（src/objects/SnowMountain.js） ----
  snow: {
    plateauRow: PLATEAU, // これより下（足が row 23 より下）が吹雪の届く山道。平地は山の陰で、吹雪が届かない
    // 吹雪の周期（いつも同じ。重いパズルなので予測できることが大事）。雪崩のあとの最初の「静か」だけ少し長め
    cycle: { calm: 10000, warn: 3000, storm: 4000, firstCalm: 15000 },
    // 雪庇とサングラス（雪崩の場面）。サングラスは雪庇の右寄りに刺さっている
    cornice: { col0: 150, col1: 155, row: PLATEAU },
    sunglasses: { col: 153.5, row: PLATEAU },
    landing: { col: 152.5, row: S1_FLOOR }, // 雪崩で落ちた先（区間1の右のはし）
    // 崖のそばに垂れ下がる大きなつらら（列104〜106、row 4〜12。跳んでも頭が届かない高さ。見た目だけ）。逃走パートでは倒れて坂になる
    curtain: { col0: 104, col1: 106, row0: 4, row1: 12 },
    // クレバス（崖のふもと）：落ちたら、どちらから来ても横たわる者の側の岸へ戻される（崖の上へは戻さない）
    crevasse: { col0: 100, col1: 101, row: PLATEAU, rowEnd: PLATEAU + 1, left: [104.5, PLATEAU], right: [104.5, PLATEAU] },
    cliff: { col1: CLIFF_EDGE, row: CLIFF }, // 逃走パート：ここに着いたら、ひびの岩の棚が崩れて、熱風が吹きはじめる
    // 落ちたら戻される所。薄氷の下の水は、区間2の入り口の岸へ
    lake: { col0: 123, col1: 140, row: S2_FLOOR, rowEnd: S2_FLOOR + 2, back: [106.5, S2_FLOOR] },
    // 氷塊（2×2マス）。col, row は左上。section：その区間の範囲（外へ落ちたら、次の吹雪のあとで元の場所に戻る）
    blocks: [
      { id: 's2', col: 112, row: S2_FLOOR - 2, area: { col0: 16, col1: 148, row0: S3_FLOOR + 2, row1: S2_FLOOR + 2 } },
      { id: 'b1', col: 104, row: S3_TIER - 2, area: { col0: 85, col1: 148, row0: 53, row1: S3_FLOOR + 1 } },
      { id: 'b2', col: 111, row: S3_TIER - 2, area: { col0: 85, col1: 148, row0: 53, row1: S3_FLOOR + 1 } },
      { id: 'b3', col: 131, row: S3_FLOOR - 2, area: { col0: 85, col1: 148, row0: 53, row1: S3_FLOOR + 1 } },
    ],
    // ロープ（鐘のついた柱）：引くと、その区間の氷塊がすべて元の場所に戻る。困ったときに目に入る所に立てる
    //   区間2：入り口の岸、氷塊のすぐ手前。区間3：下の段のまん中（上の段の右はしのそば。上の段からも下の段からも見える）
    ropes: [
      { col: 106, row: S2_FLOOR, blocks: ['s2'] },
      { col: 123, row: S3_FLOOR, blocks: ['b1', 'b2', 'b3'] },
    ],
    // 霧氷のついた旗竿（各区間に1本）。静かなときは旗が垂れていて、予兆で揺れはじめる
    flags: [
      { col: 147, row: S1_FLOOR },
      { col: 26, row: S2_FLOOR },
      { col: 129, row: S3_FLOOR },
      { col: 80, row: S4_BASE },
    ],
    // 枯れ木（霧氷のエビのしっぽが、風上（左）へ横に伸びている）
    trees: [
      { col: 108, row: PLATEAU },
      { col: 132, row: S1_FLOOR },
      { col: 64, row: S2_FLOOR },
      { col: 40, row: S4_BASE },
    ],
    // 逃走パート：倒れて坂になるつらら、玉の側の熱風、倒れている望遠鏡
    telescope: { col: 146, row: PLATEAU - 1 },
    // 坂（倒れたつらら）：平地（列113、row 21）から崖の上の右のはし（列100、row 14）まで、2列ごとに1行ずつ上がる（1行の段差は歩いて登れる）。
    // 厚さ1マスで、下はくぐれる（クレバスの溶岩が見える）
    slope: SLOPE,
    hotWind: { calm: 4000, warn: 1500, gust: 1500, firstCalm: 2000, push: 300, pushMs: 350, area: { col0: 72, col1: CLIFF_EDGE, row0: LEDGE - 4, row1: CLIFF } },
  },
};
