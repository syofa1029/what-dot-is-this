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
// 雪山（uranus3.md で作り直した）。下から：区間1（底）→ 区間2 → 区間A（霧氷の枝）→ 区間3 → 区間B（凍ったふた）→ 区間C（雪玉）→ 区間4（崖を登る）
const S1_FLOOR = 86; // 区間1（底）
const S2_FLOOR = 74; // 区間2
const S2_EXIT = 66; // 区間2の出口の段（区間Aの入口。氷塊 s2 の上から跳ぶ）
const A_TOP = 58; // 区間Aの、穴の手前の岸（氷）
const A_FAR = 56; // 区間Aの、穴の向こう岸
const S3_FLOOR = 66; // 区間3の下の段
const S3_TIER = 58; // 区間3の上の段（下の段から8行 ＝ 128px：跳んでも届かない。氷塊1つ（2行）の上からなら届く）
const S3_DX = -57; // 区間3は、前の場所（列85〜148）から左へ57列ずらした（間取りはそのまま）
const B_FLOOR = 52; // 区間B
const C_FLOOR = 44; // 区間Bの出口の段 ＝ 区間Cの下の床
const C_SHELF = 40; // 区間Cの、雪玉を転がす雪の棚
const S4_FLOOR = 36; // 区間Cの出口の段 ＝ 区間4の床
const S4_LD = 28; // 区間4：吹きだまりの階段で上がる棚（氷）
const S4_L = 27; // 区間4：崖の手前の、長い氷の棚
const S4_BRANCH = 22; // 区間4：崖の壁から張り出す霧氷の枝
const S4_NOTCH = 17; // 区間4：崖の壁のくぼみ（そこから崖の上へ）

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
// 崖の左の壁（列78）には、区間4の霧氷の枝とくぼみがある（区間4を登りきると、ここから崖の上へ）
rect(75, 77, S4_NOTCH, S4_NOTCH, 'stone'); // 崖の壁のくぼみ（霧氷の枝から跳び移る）
rect(78, CLIFF_EDGE, CLIFF, CLIFF, 'snow');
rect(78, CLIFF_EDGE, CLIFF + 1, PLATEAU + 3, 'stone');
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

// ---------- 雪の谷（雪崩で落ちる、まっすぐな縦穴。列150〜155）と、使わない右半分 ----------
rect(149, 149, PLATEAU + 4, S2_FLOOR + 2, 'stone'); // 雪の谷の左の壁（その下は区間1の通り道）
rect(156, 255, PLATEAU + 1, S1_FLOOR + 2, 'stone'); // 雪の谷の右の壁と、その向こう（岩）

// ---------- 区間4：崖を登る（右から左へ。区間Cの出口の段から）----------
//   D 吹きだまりの階段：薄氷の上を氷塊を押して滑らせ、左の壁（L_D の下）で止める。吹雪のあと、氷塊の右（薄氷の上）に
//     吹きだまりができる → 右の岸から吹きだまりへ跳び、氷塊、L_D へ（吹きだまり（1マス）→ 氷塊（2マス）→ 上の段）
//   A の縦版：L_D から長い氷の棚 L を右へ。L の右のはしの先は、崖の左の壁にぶつかって風が巻き上がる所。
//     予兆のうちに跳んで、空中で凍って浮く → 霧氷の枝（崖の壁から）が育つ → 吹雪が終わったら枝へ → くぼみ → 崖の上
rect(52, 55, S4_LD, S4_LD, 'ice'); // L_D（氷。凍ると右へ滑り落ちる）
rect(52, 55, S4_LD + 1, 39, 'stone'); // L_D の下の壁（氷塊はここで止まる）
rect(58, 71, S4_L, S4_L, 'ice'); // L（氷。凍ると右へ滑って、巻き上がる所へ出てしまう）
rect(56, 68, S4_FLOOR, S4_FLOOR, 'thinice'); // 薄氷の原（歩けば割れる。氷塊は割れずに滑って渡れる）
rect(56, 68, 39, 39, 'stone'); // 薄氷の下の冷たい水の底（row 37〜38 が水）
rect(69, 125, S4_FLOOR, S4_FLOOR, 'snow'); // 区間4の床（雪）。列126〜131 は、下の区間Cから雪玉に乗って上がってくるすき間
rect(132, 148, S4_FLOOR, S4_FLOOR, 'snow');
rect(40, 51, S4_L, 39, 'stone'); // 左のすみ（円のふちとのあいだ。L_D の左に、出られないすき間が残らないように）

// ---------- 区間C：転がすと大きくなる雪玉（左から右へ）----------
//   雪の棚（row 40）の雪玉（1マス）を右へ転がす（雪の上を5マス転がるたびに1段大きくなる）。棚の穴（3マス）から下の氷の床へ落とし、
//   右へ押して滑らせると、トンネル（高さ2マス）をくぐって右の壁で止まる。2マスの雪玉なら、その上から区間4の床へ跳べる。
//   3マスはトンネルにつかえて、1マスは低すぎる
rect(86, 102, C_SHELF, C_SHELF, 'snow'); // 雪の棚（左）
rect(106, 112, C_SHELF, C_SHELF, 'snow'); // 雪の棚（右）。列103〜105 が棚の穴
rect(113, 113, C_SHELF - 3, C_SHELF - 1, 'stone'); // 棚の右の壁
rect(118, 124, S4_FLOOR + 1, C_SHELF + 1, 'stone'); // トンネルの天井（下の2行だけあいている）
rect(132, 148, S4_FLOOR + 1, C_FLOOR - 1, 'stone'); // 右の壁（雪玉はここで止まる）と、その右のすみ
rect(86, 99, C_FLOOR, C_FLOOR, 'snow'); // 下の床（はじめは雪）
rect(100, 131, C_FLOOR, C_FLOOR, 'ice'); // 下の床（氷）
rect(132, 148, C_FLOOR, C_FLOOR, 'stone');

// ---------- 区間B：凍った自分が、くぼみのふたになる（左から右へ）----------
//   霜の床（氷塊がゆっくり滑る）の途中に、氷塊と同じ大きさのくぼみ（2×2マス）。氷塊を押すと、滑ってくぼみに落ちて止まってしまう。
//   予兆のうちに氷塊を押し、跳び越して先回り → くぼみの手前で凍る → 風でくぼみへ運ばれて、ふたになる → 氷塊はその上を滑って
//   向こう岸の壁で止まる → 吹雪が終わったら、くぼみから出て、氷塊を踏み台に上の段へ
rect(79, 85, C_FLOOR, C_FLOOR, 'snow'); // 上の段（区間Cの入口）
rect(79, 85, C_FLOOR + 1, B_FLOOR, 'stone'); // 向こう岸の壁
rect(30, 74, C_FLOOR - 4, C_FLOOR, 'stone'); // 区間Bの天井（列75〜78 は、氷塊の上から上の段へ跳ぶすき間）
rect(30, 55, S4_FLOOR + 1, C_FLOOR - 5, 'stone');
rect(69, 74, S4_FLOOR + 1, C_FLOOR - 5, 'stone');
rect(30, 45, B_FLOOR, B_FLOOR, 'snow');
rect(46, 63, B_FLOOR, B_FLOOR, 'ice'); // 霜の床（snow.frost）
rect(64, 65, B_FLOOR + 2, B_FLOOR + 2, 'ice'); // くぼみの底（くぼみは列64〜65、row 52〜53）
rect(66, 78, B_FLOOR, B_FLOOR, 'ice');

// ---------- 区間3：氷塊で道を作る（右から左へ・向かい風・床はぜんぶ氷。前の間取りを左へ57列ずらした）----------
const c3 = (c) => c + S3_DX;
rect(c3(100), c3(118), S3_TIER, S3_TIER, 'ice'); // 上の段
rect(c3(118), c3(118), S3_FLOOR - 1, S3_FLOOR - 1, 'stone'); // 岩R（低い。人は跳び越えられる。氷塊は止まる）
rect(c3(98), c3(99), S3_FLOOR + 2, S3_FLOOR + 2, 'stone'); // 穴A（深さ2行）の底
rect(c3(85), c3(97), S3_FLOOR, S3_FLOOR + 1, 'ice');
rect(c3(100), 88, S3_FLOOR, S3_FLOOR + 1, 'ice'); // 下の段
rect(89, 93, S3_FLOOR, S3_FLOOR, 'snow'); // 入口（区間Aから縦穴を落ちてくる所）
rect(89, 93, S3_FLOOR + 1, S3_FLOOR + 1, 'stone');
rect(10, c3(84), S3_TIER, S3_TIER, 'snow'); // 出口の段（下の段から8行。氷塊1つの上からなら届く）
rect(10, c3(84), S3_TIER + 1, S3_FLOOR + 1, 'stone');

// ---------- 区間A：霧氷の枝の足場 × 巻き上がる所で浮く（右から左へ）----------
//   教える1本：区間2の出口の段（row 66）の上の壁に、枝が1本。吹雪のあと3秒だけ乗れて、上の岸（row 58）へ跳べる（落ちても出口の段）。
//   本番：岸（氷）の左は穴（落ちると区間2の出口の段へ戻される）。穴の上の枯れ木に枝が2本。岸の左の壁にぶつかった風が巻き上がる所で、
//   予兆のうちに跳んで凍って浮き、吹雪が終わったら枝へ降りて、3秒のうちに向こう岸へ渡る
rect(86, 90, C_FLOOR + 1, A_TOP - 1, 'stone'); // 区間Bとのあいだの壁（その下は区間3の右はし）
rect(94, 100, A_FAR, A_FAR, 'snow'); // 向こう岸（左はしの列91〜93 は、区間3へ落ちる縦穴）
rect(94, 100, A_FAR + 1, S3_FLOOR + 1, 'stone');
rect(101, 117, A_TOP + 4, S3_FLOOR + 1, 'stone'); // 穴の底（row 59〜61 が穴）
rect(118, 137, A_TOP, A_TOP, 'ice'); // 岸（氷。凍ると右へ滑って、雪の所で止まる）
rect(138, 140, A_TOP, A_TOP, 'snow');
rect(118, 137, A_TOP + 1, S3_FLOOR + 1, 'stone'); // 岸の下の壁（列138〜140 の下はあけておく：区間2の氷塊の上から出口の段へ跳ぶ）
rect(141, 148, S2_EXIT, S2_EXIT, 'snow'); // 区間2の出口の段
rect(141, 148, S2_EXIT + 1, S2_EXIT + 1, 'stone');

// ---------- 区間2：薄氷を、凍って渡る（左から右へ・追い風）----------
rect(119, 122, S2_FLOOR, S2_FLOOR + 1, 'ice'); // 岸のはしの氷の帯（ここで凍ると、湖を滑って渡る）
rect(122, 122, S2_FLOOR + 2, S2_FLOOR + 2, 'stone');
rect(123, 140, S2_FLOOR, S2_FLOOR, 'thinice'); // 薄氷の湖（歩くと割れる。凍った体と氷塊は割れずに滑って渡れる）
rect(123, 140, S2_FLOOR + 3, S2_FLOOR + 3, 'stone'); // 湖の底（その上の2行が冷たい水）
rect(141, 141, S2_FLOOR - 1, S2_FLOOR - 1, 'stone'); // 向こう岸の岩（低い。氷塊と凍った体はここで止まる）
rect(141, 148, S2_FLOOR, S2_FLOOR, 'snow'); // 向こう岸
rect(141, 148, S2_FLOOR + 1, S2_FLOOR + 2, 'stone');
rect(100, 101, S2_FLOOR - 2, S2_FLOOR - 1, 'stone'); // 岸の岩（風よけ）
rect(96, 118, S2_FLOOR, S2_FLOOR, 'snow'); // 雪の岸
rect(96, 118, S2_FLOOR + 1, S2_FLOOR + 1, 'stone');

// ---------- 区間1：隠れる（右から左へ・向かい風。雪の床に岩が点々。前より短い）----------
for (const c of [112, 126, 140]) rect(c, c + 1, S1_FLOOR - 2, S1_FLOOR - 1, 'stone'); // 岩（風よけ）
rect(102, 111, S1_FLOOR, S1_FLOOR, 'ice'); // 最後の少しだけ氷の床（ここで凍ると、右へ滑って手前の岩まで戻される）
rect(96, 99, S1_FLOOR - 4, S1_FLOOR, 'snow'); // 区間2への登り（4行ずつ2段）
rect(92, 95, S1_FLOOR - 8, S1_FLOOR, 'snow');
rect(100, 155, S1_FLOOR, S1_FLOOR, 'snow');
rect(10, 155, S1_FLOOR + 1, S1_FLOOR + 2, 'stone');
rect(10, 91, S3_FLOOR + 2, S1_FLOOR + 2, 'stone'); // 左下（区間3の下）は岩

// ---------- 深い氷の底（uranus2.md。星の下半分。DESIGN.md「天王星」の「深い氷の底」） ----------
// 崖の上で玉が裂け目（クレバス）へ落ちたあと、クレバスへ自分で飛び込むと、ここ（区間5の上）へ落ちてくる（DeepIce。リンク 'dive'）。
// 雪山（上半分）とは、厚い氷の天井（row 89〜96）でへだてた、閉じた洞。区間7の上の端の氷の壁を割ると、崖の上へ出る（リンク 'exit'。一方通行）。
// 下では、吹雪のかわりに「吹き上げ」（下から上へ。周期は吹雪と同じ）。風よけは頭の上をおおう物（頭の上6行以内の岩・張り出し・刺さった結晶）
//
//   ［区間7：縦穴を登る］ ┃ ［S 段］  ［区間5-3：縦穴］ ［E］ ［5-2：薄氷の穴］ ［5-1：段々の氷の棚］ ← 落ちてきた所（L0）
//    X 出口（氷の壁）     ┃                                 結晶P2 結晶P1
//    …                    ┃ ↓（すべり台）                                                  （右の壁）
//    床 ━━━━━━━━━━ ［区間6：いちばん底。玉］
export const DEEP = {
  ceiling: 89, // 厚い氷の天井（雪山の底の下）。ここから下が深い層
  top: 97, // 洞の天井の下の面（row 97 から下が空間）
  L0: 108, // 落ちてきた所の棚（列168〜190）
  L1: 113,
  L2: 118,
  L3: 123, // 区間5-1のいちばん下（列118〜139）
  THIN: 130, // 区間5-2の薄氷（列96〜117）。下の2行は冷たい水
  CRYSTAL_TOP: 126, // 区間5-2の結晶が刺さったときの、上のはし（薄氷に刺さって、上に4行出る）
  E: 121, // 結晶を渡った先の段（列72〜95）と、区間5-3の縦穴の床（列72〜81）
  OVERHANG: 101, // 区間5-3の張り出し（列72〜74）。凍った体はこの下（足 row 103.75）で止まる
  S: 106, // 張り出しの横の段（列56〜71）。張り出しの下で止まった足より 36px 下（落ちながら左へ動けば乗れる）
  FLOOR: 175, // 区間6・7の床（いちばん底）
};
{
  const D = DEEP;
  // 天井と、洞を閉じる外の岩（左・右・下）
  rect(0, 255, D.ceiling, D.top - 1, 'stone');
  rect(0, 17, D.top, 200, 'stone'); // 左（区間7の縦穴の左の壁）
  rect(191, 255, D.top, 200, 'stone'); // 右
  rect(0, 255, D.FLOOR, 255, 'stone'); // 底
  // 区間5-1：段々の氷の棚（下へ。5行ずつ。戻るときは跳べば上がれる）
  rect(168, 190, D.L0, 140, 'ice');
  rect(154, 167, D.L1, 140, 'ice');
  rect(140, 153, D.L2, 140, 'ice');
  rect(118, 139, D.L3, 140, 'snow'); // 薄氷の穴の手前（滑って穴へ落ちないように、雪）
  // 風よけの張り出し（頭の上をおおう。下を歩いてくぐれる高さ）
  rect(179, 185, D.L0 - 5, D.L0 - 5, 'ice');
  rect(158, 163, D.L1 - 4, D.L1 - 4, 'ice');
  rect(124, 129, D.L3 - 5, D.L3 - 5, 'ice');
  // 区間5-2：薄氷の穴（列96〜117）。薄氷は歩くと割れ、下の冷たい水に落ちると、この場面の入口（L3の左はし）へ戻される
  rect(96, 117, D.THIN, D.THIN, 'thinice');
  rect(96, 117, D.THIN + 3, 140, 'stone');
  // 結晶を渡った先の段 E と、区間5-3の縦穴の床（ひとつながり）。E の上に風よけ
  rect(72, 95, D.E, 140, 'stone');
  rect(86, 91, D.E - 5, D.E - 5, 'ice');
  // 区間5-3：張り出し（左の段 S にくっついた、横向きの氷の棚）と、張り出しの横の段 S（縦穴の左の壁を兼ねる）
  rect(72, 74, D.OVERHANG, D.OVERHANG, 'ice');
  rect(56, 71, D.S, 160, 'stone');
  // 区間5の下と、区間6の右を埋める岩
  rect(72, 190, 141, D.FLOOR - 1, 'stone');
  // 区間7の縦穴（列18〜36）の右の壁。下（row 161〜）は区間6の部屋へ抜けている
  rect(37, 40, D.top, 160, 'stone');
  // 区間7：縦穴の足場（下から）。5〜6行ずつ。左右に互いちがい
  rect(18, 24, 170, 170, 'stone'); // A
  rect(27, 33, 165, 165, 'cornice'); // B：崩れる雪庇（乗ると1秒で崩れる）
  rect(18, 24, 160, 160, 'ice'); // C
  rect(28, 36, 155, 155, 'stone'); // D（右はしの列30に、結晶Qが刺さる）
  rect(18, 27, 145, 145, 'stone'); // E7：結晶Q（上のはし row 151）からでないと届かない（D から10行）
  rect(18, 19, 124, 124, 'ice'); // G：張り出し（左の壁にくっつく）。E7 の左はしで凍ると、この下（足 row 126.75）まで運ばれる
  rect(21, 30, 129, 129, 'stone'); // F：張り出しの横の段（E7 から16行。吹き上げでしか届かない）
  rect(31, 36, 123, 123, 'stone'); // H
  rect(18, 25, 117, 117, 'stone'); // I
  rect(28, 34, 111, 111, 'thinice'); // J：薄氷の棚（歩けば割れる。跳んですぐ跳べば渡れる）
  rect(18, 24, 105, 105, 'stone'); // K
  rect(26, 36, 100, 100, 'stone'); // X：出口の段。上の氷の壁（天井）を割って、崖の上へ
}

// ---------- 到達チェック（scripts/check-maps.mjs の checkStates） ----------
// 吹雪・凍る・滑る・氷塊の動きはシミュレーションしないので、状態ごとに「行ける所」をリンク（links）と、
// 動かした後の氷塊・雪玉・吹きだまり・霧氷の枝（solids）で書く。薄氷は乗れない（clears）。
// クレバス・湖の水・区間Aの穴・区間4の薄氷の下の水は、落ちたら戻される所（voids）。
// 霧氷の枝は吹雪のあと3秒だけ乗れるので、「浮いて待つ」が要ることは時間つき（timed）で確かめる
const BLOCK_S2 = { id: 's2', col0: 139, col1: 140, row0: S2_FLOOR - 2, row1: S2_FLOOR - 1 }; // 区間2の氷塊：湖を滑って、向こう岸の岩で止まった所
// 区間3（前の間取りを左へ57列ずらした）
const B3_AT_R = { id: 'b3', col0: c3(119), col1: c3(120), row0: S3_FLOOR - 2, row1: S3_FLOOR - 1 }; // B3：岩Rで止まった所（上の段へ上がる踏み台）
const B1_IN_A = { id: 'hole', col0: c3(98), col1: c3(99), row0: S3_FLOOR, row1: S3_FLOOR + 1 }; // B1：穴Aを埋めた所
const B2_AT_EXIT = { id: 'exit', col0: c3(85), col1: c3(86), row0: S3_FLOOR - 2, row1: S3_FLOOR - 1 }; // B2：出口の段の壁で止まった所（出口への踏み台）
const B1_ON_TIER = { col0: c3(104), col1: c3(105), row0: S3_TIER - 2, row1: S3_TIER - 1 }; // 上の段の氷塊（はじめの場所）
const B2_ON_TIER = { col0: c3(111), col1: c3(112), row0: S3_TIER - 2, row1: S3_TIER - 1 };
const B3_START = { col0: c3(131), col1: c3(132), row0: S3_FLOOR - 2, row1: S3_FLOOR - 1 }; // B3（はじめの場所）
const SOLVED3 = [B3_AT_R, B1_IN_A, B2_AT_EXIT];
// 区間A：霧氷の枝（吹雪のあと3秒だけ乗れる）
const RIME_T0 = { id: 't0', col0: 138, col1: 142, row0: S2_EXIT - 4, row1: S2_EXIT - 4 }; // 教える1本（区間2の出口の段の上）
const RIME_A1 = { id: 'a1', col0: 109, col1: 113, row0: A_TOP - 1, row1: A_TOP - 1 }; // 本番の1本目（穴の上の枯れ木の右）
const RIME_A2 = { id: 'a2', col0: 103, col1: 107, row0: A_TOP - 3, row1: A_TOP - 3 }; // 2本目（枯れ木の左）
const A_ZONE = { col0: 113, col1: 117, row0: A_TOP - 8, row1: A_TOP + 3 }; // 区間Aの巻き上がる所（岸の左の壁の前）
// 区間B
const BB_AT_WALL = { id: 'bb', col0: 77, col1: 78, row0: B_FLOOR - 2, row1: B_FLOOR - 1 }; // 凍ったふたの上を滑って、向こう岸の壁で止まった所
const BB_IN_DIP = { col0: 64, col1: 65, row0: B_FLOOR, row1: B_FLOOR + 1 }; // くぼみに落ちて止まった所（床と同じ高さ）
// 区間C
const BALL2 = { id: 'ball', col0: 130, col1: 131, row0: C_FLOOR - 2, row1: C_FLOOR - 1 }; // 2マスの雪玉が右の壁で止まった所
const BALL3 = { col0: 115, col1: 117, row0: C_FLOOR - 3, row1: C_FLOOR - 1 }; // 3マスの雪玉がトンネルにつかえた所
const BALL1 = { col0: 131, col1: 131, row0: C_FLOOR - 1, row1: C_FLOOR - 1 }; // 1マスの雪玉が右の壁で止まった所
// 区間4
const S4B = { id: 's4b', col0: 56, col1: 57, row0: S4_FLOOR - 2, row1: S4_FLOOR - 1 }; // 氷塊が薄氷を滑って、左の壁で止まった所
const DRIFT4 = { id: 'drift', col0: 58, col1: 59, row0: S4_FLOOR - 1, row1: S4_FLOOR - 1 }; // その右（薄氷の上）にできた吹きだまり
const RIME_V = { id: 'v1', col0: 73, col1: 77, row0: S4_BRANCH, row1: S4_BRANCH }; // 崖の壁の霧氷の枝
const V_ZONE = { col0: 72, col1: 77, row0: S4_NOTCH - 1, row1: S4_L - 1 }; // 崖の左の壁の前の、巻き上がる所
// 深い氷の底（uranus2.md）：結晶の足場（刺さっているあいだ。周期でかならずまた同じ場所に刺さるので、いつもある物として調べる）
const CRYSTAL_P1 = { id: 'p1', col0: 111, col1: 111, row0: DEEP.CRYSTAL_TOP, row1: DEEP.THIN - 1 }; // 区間5-2：薄氷に刺さる1本目
const CRYSTAL_P2 = { id: 'p2', col0: 102, col1: 102, row0: DEEP.CRYSTAL_TOP, row1: DEEP.THIN - 1 }; // 2本目
const CRYSTAL_Q = { id: 'q', col0: 30, col1: 30, row0: 151, row1: 154 }; // 区間7：D に刺さる結晶（E7 への踏み台）
const CREVASSE_ICE = { id: 'seal', col0: 100, col1: 101, row0: PLATEAU, row1: PLATEAU + 1 }; // 区間7を抜けたあと、裂け目の口が凍ってふさがる
const DEEP_THIN = [];
for (let c = 96; c <= 117; c++) DEEP_THIN.push([c, DEEP.THIN]);
const PIT = { col0: 96, col1: 117, row: DEEP.THIN, rowEnd: DEEP.THIN + 2 }; // 区間5-2の薄氷の下の冷たい水（落ちたら、この場面の入口へ）
// リンク：飛び込む（崖のふち → 区間5の上）・凍って上がる（区間5-3・区間7）・出口（区間7の上 → 崖の上。一方通行）
const DIVE = { id: 'dive', from: { row: CLIFF, col0: 95, col1: CLIFF_EDGE }, to: { col: 180, row: DEEP.L0 } };
const UP53 = { id: 'up53', from: { row: DEEP.E, col0: 72, col1: 74 }, to: { col: 68, row: DEEP.S } };
const UP7 = { id: 'up7', from: { row: 145, col0: 18, col1: 19 }, to: { col: 23, row: 129 } };
const EXIT = { id: 'exit7', from: { row: 100, col0: 26, col1: 36 }, to: { col: 97, row: CLIFF } };
const MOUNTAIN_CUT = { col0: 0, col1: 255, row: CLIFF, rowEnd: DEEP.ceiling - 1 }; // 崖の上より下の雪山（深い層の確かめを速くするため、ここに落ちたら打ち切る）
const DEEP_AREA = { label: '深い氷の底', col0: 0, col1: 255, row0: DEEP.top, row1: 255 };
// 玉の側（崖の上と、崖の壁の霧氷の枝・くぼみ）。横たわる者の側からは、どうやっても入れないこと
const ORB_SIDE = { label: '玉の側（崖の上）', col0: 56, col1: CLIFF_EDGE, row0: 0, row1: PLATEAU + 1 };
const THIN = []; // 薄氷のマス（乗れない）：区間2の湖と、区間4の薄氷の原
for (let c = 123; c <= 140; c++) THIN.push([c, S2_FLOOR]);
for (let c = 56; c <= 68; c++) THIN.push([c, S4_FLOOR]);
const CORNICE = []; // 雪庇（雪崩のあとはない）
for (let c = 150; c <= 155; c++) CORNICE.push([c, PLATEAU]);
const VOIDS = [
  { col0: 100, col1: 101, row: PLATEAU, rowEnd: PLATEAU + 1 }, // クレバス
  { col0: 123, col1: 140, row: S2_FLOOR, rowEnd: S2_FLOOR + 2 }, // 薄氷の下の冷たい水
  { col0: 101, col1: 117, row: A_TOP + 1, rowEnd: A_TOP + 3 }, // 区間Aの穴
  { col0: 56, col1: 68, row: S4_FLOOR, rowEnd: S4_FLOOR + 2 }, // 区間4の薄氷の下の冷たい水
];
// 区間2の凍って渡る：岸のはしの氷の帯の上で凍ると、湖を滑って、氷塊（岩で止まっている）に当たって止まる。氷塊の上に乗れる
const FREEZE_SLIDE = { id: 'slide', from: { row: S2_FLOOR, col0: 119, col1: 122 }, to: { col: 139, row: S2_FLOOR - 2 } };
const MTN = { clears: [...THIN, ...CORNICE], links: [FREEZE_SLIDE], voids: VOIDS, unreachable: [DEEP_AREA] }; // 雪山の状態の共通部分
// 区間ごとの、解いたあとの物（あとの区間の確かめで、前の区間は解いたままにしておく）。
// 霧氷の枝は吹雪のたびにまた育つので、あとの区間では「ある」として調べる（下の区間から、いつでも登ってこられる）
const RIME_A = [RIME_T0, RIME_A1, RIME_A2];
const DONE_A = [BLOCK_S2, ...RIME_A];
const DONE_3 = [...DONE_A, ...SOLVED3];
const DONE_B = [...DONE_3, BB_AT_WALL];
const DONE_C = [...DONE_B, BALL2];
const DONE_4 = [...DONE_C, S4B, DRIFT4];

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
    unreachable: [ORB_SIDE, DEEP_AREA],
  },
  {
    // 雪崩で底に落ちたあと。区間1・2を抜けて、区間2の出口の段まで
    label: '区間1・2',
    ...MTN,
    start: { col: 152.5, row: S1_FLOOR },
    solids: [BLOCK_S2],
    goal: { col0: 141, col1: 148, row: S2_EXIT },
    noOrb: true,
    // これを1つ外すと、次へ進めなくなること
    needs: [
      { label: '区間2の凍って渡る', link: 'slide', expect: 'goal' },
      { label: '区間2の踏み台（岩で止まった氷塊）', solid: 's2', expect: 'goal' },
    ],
  },
  {
    // 吹雪のあと（霧氷の枝が乗れる3秒）：教える1本で岸へ上がり、穴の上の2本を渡って向こう岸へ
    label: '区間A：吹雪のあと（霧氷の枝がある）',
    ...MTN,
    start: { col: 144.5, row: S2_EXIT },
    solids: [...DONE_A],
    goal: { col0: 94, col1: 100, row: A_FAR },
    noOrb: true,
    beyond: [{ col0: 28, col1: 93, row0: B_FLOOR + 1, row1: S3_FLOOR }], // 向こう岸から縦穴を落ちた先（区間3）は、もう次の区間
    needs: [{ label: '区間Aの教える1本（霧氷の枝）', solid: 't0', expect: 'goal' }],
    timed: [
      {
        label: '区間Aの本番：巻き上がる所で凍って浮き、吹雪が終わったら霧氷の枝を渡って3秒で向こう岸へ',
        from: [{ float: { takeoff: { row: A_TOP, col0: 118, col1: 119 }, zone: A_ZONE } }],
        goal: { col0: 94, col1: 100, row: A_FAR },
        limit: 3,
        expect: true,
      },
      {
        label: '区間Aの本番：浮かずに吹雪をやり過ごすと（岸の雪の所・出口の段から）、3秒では向こう岸へ渡れない',
        from: [
          { col: 138.5, row: A_TOP },
          { col: 144.5, row: S2_EXIT },
        ],
        goal: { col0: 94, col1: 100, row: A_FAR },
        limit: 3,
        expect: false,
      },
    ],
  },
  {
    label: '区間A：霧氷の枝がない（静かなとき）',
    ...MTN,
    start: { col: 130.5, row: A_TOP },
    solids: [BLOCK_S2],
    goal: { col0: 94, col1: 100, row: A_FAR },
    goalLabel: '穴の向こう岸',
    expectNoGoal: true,
  },
  {
    label: '区間3のはじめ（氷塊が元の場所）',
    ...MTN,
    start: { col: 91.5, row: S3_FLOOR },
    solids: [...DONE_A, B1_ON_TIER, B2_ON_TIER, B3_START],
    goal: { col0: c3(133), col1: c3(136), row: S3_FLOOR }, // B3 の右（左へ押せる）
    noOrb: true,
  },
  {
    label: '区間3：B3を岩Rまで押した',
    ...MTN,
    start: { col: 91.5, row: S3_FLOOR },
    solids: [...DONE_A, B1_ON_TIER, B2_ON_TIER, B3_AT_R],
    goal: { col0: c3(113), col1: c3(118), row: S3_TIER }, // 上の段の、B2 の右（B1・B2 を左へ押せる）
    noOrb: true,
    needs: [{ label: '区間3の上の段へ上がる踏み台（B3）', solid: 'b3', expect: 'goal' }],
  },
  {
    label: '区間3：B1で穴Aを埋め、B2が出口で止まった',
    ...MTN,
    start: { col: 91.5, row: S3_FLOOR },
    solids: [...DONE_3],
    goal: { col0: 30, col1: 45, row: B_FLOOR }, // 区間Bの入口
    noOrb: true,
    needs: [{ label: '区間3の出口の踏み台（B2）', solid: 'exit', expect: 'goal' }],
  },
  {
    label: '区間B：氷塊が凍ったふたの上を滑って、向こう岸の壁で止まった',
    ...MTN,
    start: { col: 31.5, row: B_FLOOR },
    solids: [...DONE_B],
    goal: { col0: 79, col1: 85, row: C_FLOOR },
    noOrb: true,
    needs: [{ label: '区間Bの踏み台（向こう岸の壁で止まった氷塊）', solid: 'bb', expect: 'goal' }],
  },
  {
    label: '区間B：氷塊がくぼみに落ちた',
    ...MTN,
    start: { col: 31.5, row: B_FLOOR },
    solids: [...DONE_3, BB_IN_DIP],
    goal: { col0: 79, col1: 85, row: C_FLOOR },
    goalLabel: '区間Bの上の段',
    expectNoGoal: true,
  },
  {
    label: '区間C：2マスの雪玉が右の壁で止まった',
    ...MTN,
    start: { col: 82.5, row: C_FLOOR },
    solids: [...DONE_C],
    goal: { col0: 132, col1: 148, row: S4_FLOOR },
    noOrb: true,
    needs: [{ label: '区間Cの踏み台（2マスの雪玉）', solid: 'ball', expect: 'goal' }],
  },
  {
    label: '区間C：大きすぎる雪玉（3マス）はトンネルにつかえる',
    ...MTN,
    start: { col: 82.5, row: C_FLOOR },
    solids: [...DONE_B, BALL3],
    goal: { col0: 132, col1: 148, row: S4_FLOOR },
    goalLabel: '区間4の床',
    expectNoGoal: true,
  },
  {
    label: '区間C：小さすぎる雪玉（1マス）では届かない',
    ...MTN,
    start: { col: 82.5, row: C_FLOOR },
    solids: [...DONE_B, BALL1],
    goal: { col0: 132, col1: 148, row: S4_FLOOR },
    goalLabel: '区間4の床',
    expectNoGoal: true,
  },
  {
    // 静かなとき：薄氷を滑らせて左の壁で止めた氷塊の右に、吹きだまりができている
    label: '区間4：吹きだまりの階段',
    ...MTN,
    start: { col: 140.5, row: S4_FLOOR },
    solids: [...DONE_4],
    goal: { col0: 58, col1: 71, row: S4_L },
    noOrb: true,
    needs: [
      { label: '区間4の吹きだまり', solid: 'drift', expect: 'goal' },
      { label: '区間4の氷塊（薄氷を滑らせて左の壁で止めた）', solid: 's4b', expect: 'goal' },
    ],
  },
  {
    // 吹雪のあと：崖の壁の霧氷の枝（3秒）から、くぼみへ
    label: '区間4：崖の壁の霧氷の枝',
    ...MTN,
    start: { col: 140.5, row: S4_FLOOR },
    solids: [...DONE_4, RIME_V],
    goal: { col0: 75, col1: 77, row: S4_NOTCH },
    needs: [{ label: '区間4の霧氷の枝', solid: 'v1', expect: 'goal' }],
    timed: [
      {
        label: '区間4の縦の A：棚の右はしから巻き上がる所へ跳んで凍って浮き、吹雪が終わったら霧氷の枝からくぼみへ（3秒）',
        from: [{ float: { takeoff: { row: S4_L, col0: 69, col1: 71 }, zone: V_ZONE } }],
        goal: { col0: 75, col1: 77, row: S4_NOTCH },
        limit: 3,
        expect: true,
      },
      {
        label: '区間4の縦の A：浮かずに吹雪をやり過ごすと（下の床から）、3秒では枝に届かない',
        from: [
          { col: 70.5, row: S4_FLOOR },
          { col: 76.5, row: S4_FLOOR },
          { col: 84.5, row: S4_FLOOR },
        ],
        goal: { col0: 75, col1: 77, row: S4_NOTCH },
        limit: 3,
        expect: false,
      },
    ],
  },
  {
    label: '区間4から崖の上（玉）へ',
    ...MTN,
    start: { col: 140.5, row: S4_FLOOR },
    solids: [...DONE_4, RIME_V],
    goal: { col0: 78, col1: CLIFF_EDGE, row: CLIFF }, // 崖の上（玉の側）
    orb: true,
    unreachable: [DEEP_AREA], // 裂け目に飛び込む前は、深い層には入れない
    // uranus-clip.md：雪山の立てる所を全部調べて、すり抜けて落ちても、ふつうに行ける所へ戻れること（閉じこめられる所がないこと）
    //   ignore：崖の上の、ひびの岩でふさがれた棚の上（逃走パートの通り道。探索ではわざと入れないようにしている）
    enclosedScan: { col0: 8, col1: 160, row0: PLATEAU - 14, row1: S1_FLOOR, ignore: [{ col0: 79, col1: 90, row0: 0, row1: LEDGE }] },
  },
  {
    // 玉が裂け目へ落ちたあと：崖のふちから自分で飛び込むと、区間5の上（L0）へ落ちる
    label: '深い層：崖のふちから飛び込む',
    noDoor: true,
    start: { col: 97.5, row: CLIFF },
    links: [DIVE],
    // 崖から下の雪山と、落ちてきた所（L0）より下は、ほかの状態で調べる（ここでは崖の上から L0 に着けばよい。速くするため）
    voids: [MOUNTAIN_CUT, { col0: 0, col1: 255, row: DEEP.L0, rowEnd: 255 }],
    goal: { col0: 168, col1: 190, row: DEEP.L0 },
    needs: [{ label: '裂け目へ飛び込む', link: 'dive', expect: 'goal' }],
  },
  {
    // 区間5（結晶の踏み台・凍って上がる）→ 区間6のいちばん底の玉。深い層は閉じているので、扉からは調べない（noDoor）。
    // 落ちてきた所のどこからでも、玉へ行けること（行けない所があれば NG）
    label: '深い層：区間5から、いちばん底の玉まで',
    noDoor: true,
    start: { col: 180.5, row: DEEP.L0 },
    clears: [...DEEP_THIN],
    solids: [CRYSTAL_P1, CRYSTAL_P2],
    links: [UP53],
    voids: [PIT],
    goal: { col0: 60, col1: 70, row: DEEP.FLOOR }, // 区間6の玉
    needs: [
      { label: '区間5-2の結晶の踏み台（1本目）', solid: 'p1', expect: 'goal' },
      { label: '区間5-2の結晶の踏み台（2本目）', solid: 'p2', expect: 'goal' },
      { label: '区間5-3の凍って上がる', link: 'up53', expect: 'goal' },
    ],
  },
  {
    // 区間7：いちばん底で玉を取ったら、縦穴を登って、上の端の出口の段（X）まで
    label: '区間7：底から出口の段まで',
    noDoor: true,
    start: { col: 66.5, row: DEEP.FLOOR },
    clears: [],
    solids: [CRYSTAL_Q],
    links: [UP7],
    goal: { col0: 26, col1: 36, row: 100 },
    needs: [
      { label: '区間7の結晶の踏み台', solid: 'q', expect: 'goal' },
      { label: '区間7の凍って上がる', link: 'up7', expect: 'goal' },
    ],
  },
  {
    // 出口の段の氷の壁を割ると、崖の上へ出る（一方通行）。そこから扉へ戻れること（goal がないので、出発点から扉へ）
    label: '区間7の出口から崖の上へ',
    noDoor: true,
    start: { col: 30.5, row: 100 },
    solids: [CRYSTAL_Q],
    links: [EXIT, UP7], // 出口の段から縦穴へ落ちても、また登れる
    // 崖から下の雪山は「玉を取ったあと」で調べる（崖の上から扉へ戻れる）。ここでは崖の上に出られればよい
    voids: [MOUNTAIN_CUT],
    goal: { col0: 78, col1: CLIFF_EDGE, row: CLIFF },
    needs: [{ label: '区間7の出口（氷の壁）', link: 'exit7', expect: 'goal' }],
  },
  {
    // 裂け目に飛び込んだあと：深い層のどこにいても、いちばん底の玉へも、区間7の出口から崖の上へも、たどり着けること
    // （深い層の立てる所を全部出発点にして調べる。閉じこめられる所がないこと）
    label: '深い層：どこからでも玉と出口（崖の上）へ',
    noDoor: true,
    start: { col: 180.5, row: DEEP.L0 },
    clears: [...DEEP_THIN],
    solids: [CRYSTAL_P1, CRYSTAL_P2, CRYSTAL_Q],
    links: [UP53, UP7, EXIT],
    voids: [PIT, MOUNTAIN_CUT],
    goal: { col0: 78, col1: CLIFF_EDGE, row: CLIFF },
    enclosedScan: { col0: 0, col1: 255, row0: DEEP.top, row1: DEEP.FLOOR, toGoal: true, alsoTo: [{ col0: 60, col1: 70, row: DEEP.FLOOR }] },
  },
  {
    // 玉を取ったら、崖から飛び降りて横たわる者の所へ戻る（goal がないので、出発点から扉へ戻れること）。
    // 崖の左へ落ちても、区間4（吹きだまりの階段と霧氷の枝は、吹雪のたびにまたできる）から登り直せる
    label: '玉を取ったあと（裂け目の口は凍ってふさがっている）',
    ...MTN,
    start: { col: 84.5, row: CLIFF },
    solids: [...DONE_4, RIME_V, CREVASSE_ICE],
    voids: VOIDS.slice(1),
    unreachable: [DEEP_AREA], // 出口は一方通行。もう下へは戻れない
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

  // 玉の台座：崖の上の右寄り（手を伸ばすと、玉は風で裂け目へ落ちる。src/objects/DeepIce.js）
  pedestal: { col: 96, row: CLIFF - 1 }, // uranus3.md：崖の上の右寄り（頭の上に8マスの空がある、ひらけた所）

  // ---- 深い氷の底（uranus2.md。src/objects/DeepIce.js。行・列は円の座標） ----
  deep: {
    ceiling: DEEP.ceiling, // これより下（足）が深い層
    top: DEEP.top, // 洞の天井の下の面（結晶はここから降る）
    crevasse: { col0: 100, col1: 101, row: PLATEAU, rowEnd: PLATEAU + 1 }, // 玉が落ちていく裂け目（クレバス）。飛び込む所
    arrive: [180.5, DEEP.L0], // 飛び込んだら、ここ（区間5の上）へ落ちる
    orbRest: [66.5, DEEP.FLOOR], // 落ちた玉が転がっている所（区間6のいちばん底）
    warm: { col: 72, row: DEEP.FLOOR }, // いちばん底の、ほのかに暖かい光（奥＝右の壁の、床ぎわの縦のすき間から）
    // 区間（カメラの倍率と、静かな所を決める）。s6 は吹き上げも結晶も止まる
    s5: { col0: 41, col1: 190, row0: DEEP.top, row1: 160 },
    s6: { col0: 18, col1: 75, row0: 161, row1: DEEP.FLOOR },
    s7: { col0: 18, col1: 36, row0: DEEP.top, row1: 160 },
    // 降ってくる結晶：落ちて刺さる床の行 row と列 col。period ごとに、phase だけずらして降る（ミリ秒）。ceil：降りはじめる行（なければ天井）。
    // thin：薄氷に刺さる（薄氷が割れる）。区間5-2の2本は、刺さっているあいだが2.5秒重なる（1本目から2本目へ渡れる）
    crystals: [
      { col: 156, row: DEEP.L1, period: 7000, phase: 0 },
      { col: 146, row: DEEP.L2, period: 7000, phase: 2300 },
      { col: 133, row: DEEP.L3, period: 7000, phase: 4600 }, // 刺さった結晶に乗れることを見せる（安全な、いちばん下の段）
      { col: 111, row: DEEP.THIN, period: 7000, phase: 0, thin: true }, // 区間5-2の1本目（P1）
      { col: 102, row: DEEP.THIN, period: 7000, phase: 2500, thin: true }, // 2本目（P2）
      { col: 30, row: 155, period: 6000, phase: 0, ceil: 130 }, // 区間7の Q（F の下から。区間5より間隔が短い）
    ],
    // 氷のトゲ（触れると弾かれる。face：トゲの向き）
    spikes: [
      { col0: 36, col1: 36, row0: 132, row1: 141, face: 'left' },
      { col0: 190, col1: 190, row0: 99, row1: 106, face: 'left' },
    ],
    // 区間7の凍りの前線：startRow からせり上がる（玉を取ってから delay ミリ秒後）。entry：触れたら戻される所。
    // speed：前線とプレイヤーの足の距離（px）→ 速さ（px/秒）の表。あいだはなめらかにつなぐ（uranus-front.md）。
    //   遠い（540px＝画面の高さくらいより下）は 120：すぐ画面の中に戻ってくる。そのあいだ（200〜540px）はなめらかに。
    //   近い（100〜200px）は 30 のまま、足のすぐ下（64px＝4マス）からは 8。吹き上げを待つ所に迷わず着く（距離 約300px）と、
    //   約8秒で足のすぐ下（4マス）まで来て、そこから約7秒で触れる。吹き上げ（17秒ごと）を1回逃すと捕まる
    // firstCalm：玉を取ってから最初の吹き上げの予兆まで（迷わず登れば、凍って上がる所でちょうど吹き上げが来る）
    front: {
      startRow: 178,
      speed: [
        [0, 8],
        [64, 10],
        [100, 30],
        [200, 30],
        [540, 120],
      ],
      delay: 4000,
      entry: [27.5, DEEP.FLOOR],
      firstCalm: 11000,
    },
    exit: { col0: 26, col1: 36, row: 100, to: [83.5, CLIFF] }, // 出口の段 → 崖の上（玉があった所のそば）
  },

  notes: [
    { kind: 'telescope', clue: 'uranusTelescope', col: 146, row: PLATEAU - 1, rangeX: 30, rangeY: 40, lying: true }, // ハーシェルの望遠鏡：横倒しで、太陽のほう（左）を向いている
    { kind: 'memo', clue: 'uranusMemo', col: 148.5, row: PLATEAU - 1.4 }, // 「太陽を決して直接見るな」（望遠鏡のそばに立てた板）。雪庇の手前
    { kind: 'crack', clue: 'uranusCrack', col: 90, row: CLIFF - 1, rangeX: 30 }, // 見上げると、棚の口が、ひびの入った岩でふさがれている
    { kind: 'memo', clue: 'uranusThinIce', col: 110, row: S2_FLOOR - 1.4 }, // 区間2の入り口の札「歩けば割れる。滑れば渡れる」
    { kind: 'memo', clue: 'uranusUpdraft', col: 172.5, row: DEEP.L0 - 1.4 }, // 区間5の入口の札「下の風は、空へ還る」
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
    deepRow: DEEP.ceiling, // これより下（足）は深い層：吹雪は届かない（かわりに吹き上げ。DeepIce）
    // 深い層の、落ちたら戻される所（区間5-2の薄氷の下の冷たい水 → その場面の入口）
    deepVoids: [{ col0: 96, col1: 117, row: DEEP.THIN, rowEnd: DEEP.THIN + 2, back: [119.5, DEEP.L3] }],
    // 氷塊（2×2マス）。col, row は左上。section：その区間の範囲（外へ落ちたら、次の吹雪のあとで元の場所に戻る）
    // 落ちたら戻される所（uranus3.md）：区間Aの穴 → 区間2の出口の段。区間4の薄氷の下の水 → 薄氷の原の右の岸
    voids: [
      { col0: 101, col1: 117, row: A_TOP + 1, rowEnd: A_TOP + 3, back: [144.5, S2_EXIT], kind: 'pit' },
      { col0: 56, col1: 68, row: S4_FLOOR, rowEnd: S4_FLOOR + 2, back: [70.5, S4_FLOOR], kind: 'lake' },
    ],
    // 氷塊（2×2マス）。col, row は左上。area：その区間の範囲（外へ落ちたら、次の吹雪のあとで元の場所に戻る）
    blocks: [
      { id: 's2', col: 112, row: S2_FLOOR - 2, area: { col0: 92, col1: 148, row0: S2_EXIT + 2, row1: S2_FLOOR + 2 } },
      { id: 'b1', col: c3(104), row: S3_TIER - 2, area: { col0: 28, col1: 93, row0: B_FLOOR + 1, row1: S3_FLOOR + 1 } },
      { id: 'b2', col: c3(111), row: S3_TIER - 2, area: { col0: 28, col1: 93, row0: B_FLOOR + 1, row1: S3_FLOOR + 1 } },
      { id: 'b3', col: c3(131), row: S3_FLOOR - 2, area: { col0: 28, col1: 93, row0: B_FLOOR + 1, row1: S3_FLOOR + 1 } },
      { id: 'bb', col: 46, row: B_FLOOR - 2, area: { col0: 30, col1: 78, row0: C_FLOOR + 1, row1: B_FLOOR + 1 } }, // 区間B
      { id: 's4b', col: 74, row: S4_FLOOR - 2, area: { col0: 56, col1: 148, row0: S4_LD + 1, row1: S4_FLOOR } }, // 区間4
    ],
    // 雪玉（uranus3.md C）：size は大きさ（マス）。雪の上を転がると大きくなる
    snowballs: [{ id: 'ball', col: 96, row: C_SHELF - 1, size: 1, area: { col0: 86, col1: 131, row0: S4_FLOOR + 1, row1: C_FLOOR } }],
    // ロープ（鐘のついた柱）：引くと、その区間の氷塊・雪玉がすべて元の場所に戻る。困ったときに目に入る所に立てる
    ropes: [
      { col: 106, row: S2_FLOOR, blocks: ['s2'] },
      { col: c3(123), row: S3_FLOOR, blocks: ['b1', 'b2', 'b3'] },
      { col: 37, row: B_FLOOR, blocks: ['bb'] },
      { col: 89, row: C_SHELF, blocks: ['ball'] },
      { col: 82, row: S4_FLOOR, blocks: ['s4b'] },
    ],
    // 区間（uranus-clip.md）：体が床や氷塊をすり抜けたら、いた区間の入口（entry）へ戻し、その区間の氷塊・雪玉（blocks）も元に戻す。
    // 範囲は足の位置（列・行）。先に書いた物が勝つ
    sections: [
      { id: 's1', col0: 92, col1: 155, row0: S2_FLOOR + 2, row1: S1_FLOOR, entry: [150.5, S1_FLOOR], blocks: [] },
      { id: 's2', col0: 92, col1: 148, row0: S2_EXIT + 2, row1: S2_FLOOR + 1, entry: [106.5, S2_FLOOR], blocks: ['s2'] },
      { id: 'a', col0: 91, col1: 148, row0: C_FLOOR + 1, row1: S2_EXIT, entry: [144.5, S2_EXIT], blocks: [] },
      { id: 's3', col0: 10, col1: 93, row0: B_FLOOR + 1, row1: S3_FLOOR + 1, entry: [91.5, S3_FLOOR], blocks: ['b1', 'b2', 'b3'] },
      { id: 'b', col0: 28, col1: 85, row0: C_FLOOR + 1, row1: B_FLOOR + 2, entry: [31.5, B_FLOOR], blocks: ['bb'] },
      { id: 'c', col0: 75, col1: 131, row0: S4_FLOOR + 1, row1: C_FLOOR, entry: [82.5, C_FLOOR], blocks: ['ball'] },
      { id: 's4', col0: 40, col1: 148, row0: S4_NOTCH - 2, row1: S4_FLOOR + 2, entry: [140.5, S4_FLOOR], blocks: ['s4b'] },
    ],
    // 霜の床（uranus3.md B）：氷塊がゆっくり滑る（人には氷と同じ）
    frost: [{ col0: 46, col1: 63, row: B_FLOOR }],
    // 巻き上がる所（uranus3.md）：壁にぶつかった風が弱く上へ巻き上がる。凍った体は、ここではその場に浮いて止まる
    updrafts: [
      { col0: 113, col1: 117, row0: A_TOP - 8, row1: A_TOP + 3 }, // 区間A：岸の左の壁の前
      { col0: 72, col1: 77, row0: S4_NOTCH - 1, row1: S4_L - 1 }, // 区間4：崖の左の壁の前
    ],
    // 霧氷の枝（uranus3.md A）：ふだんは細い枯れ枝。吹雪のあいだに霧氷が育ち、吹雪が終わってから3秒だけ乗れる。root：根もと（壁・幹）の側
    branches: [
      { col0: 138, col1: 142, row: S2_EXIT - 4, root: 'left' }, // 区間A：教える1本（落ちても区間2の出口の段）
      { col0: 109, col1: 113, row: A_TOP - 1, root: 'left' }, // 区間A：穴の上の枯れ木の右
      { col0: 103, col1: 107, row: A_TOP - 3, root: 'right' }, // 区間A：枯れ木の左
      { col0: 73, col1: 77, row: S4_BRANCH, root: 'right' }, // 区間4：崖の左の壁から
    ],
    // 枯れ木の幹（見た目だけ）
    trunks: [{ col: 108, row0: A_TOP - 5, row1: A_TOP + 3 }],
    // 吹きだまりのできる雪原（uranus3.md D）。区間Cの雪の棚（教える）と、区間4の薄氷の原
    driftAreas: [
      { col0: 86, col1: 112, row0: S4_FLOOR + 1, row1: C_SHELF - 1 },
      { col0: 58, col1: 75, row0: S4_FLOOR - 2, row1: S4_FLOOR - 1 },
    ],
    // 霧氷のついた旗竿（各区間に1本）。静かなときは旗が垂れていて、予兆で揺れはじめる
    flags: [
      { col: 147, row: S1_FLOOR },
      { col: 98, row: S2_FLOOR },
      { col: 139, row: A_TOP },
      { col: c3(129), row: S3_FLOOR },
      { col: 33, row: B_FLOOR },
      { col: 84, row: C_FLOOR },
      { col: 110, row: S4_FLOOR },
    ],
    // 枯れ木（霧氷のエビのしっぽが、風上（左）へ横に伸びている）
    trees: [
      { col: 108, row: PLATEAU },
      { col: 132, row: S1_FLOOR },
      { col: 103, row: S2_FLOOR },
      { col: 120, row: S4_FLOOR },
    ],
    // 逃走パート：倒れて坂になるつらら、玉の側の熱風、倒れている望遠鏡
    telescope: { col: 146, row: PLATEAU - 1 },
    // 坂（倒れたつらら）：平地（列113、row 21）から崖の上の右のはし（列100、row 14）まで、2列ごとに1行ずつ上がる（1行の段差は歩いて登れる）。
    // 厚さ1マスで、下はくぐれる（クレバスの溶岩が見える）
    slope: SLOPE,
    hotWind: { calm: 4000, warn: 1500, gust: 1500, firstCalm: 2000, push: 300, pushMs: 350, area: { col0: 72, col1: CLIFF_EDGE, row0: LEDGE - 4, row1: CLIFF } },
  },
};
