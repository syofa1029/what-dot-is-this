// 逃走パートの回し車（DESIGN.md「逃走パート」）。星の殻の中のトンネルを1周走る。
//
// 物理は平らな横長のコース（長さ L）として計算し、画面に描くときだけ半径 R = L / 2π の円に曲げる。
// コースの位置 s は「前へ何px進んだか」（0 = トンネルの入り口 ＝ エレベーターの真上、L = 1周して戻った所）。
// 高さ h は床からの高さ（px、上が正）。逆回りの星（金星・天王星）は、描くときに左右を反転する（コースは前向きのまま）。
//
// | 星     | 目安 | 見積もり | 回る向き | L（1周）| drag | magmaSpeed | 天井 | 走る速さ（地面）                 | 星ごとの障害物                         |
// | ------ | ---- | -------- | -------- | ------- | ---- | ---------- | ---- | -------------------------------- | -------------------------------------- |
// | 水星   | 20秒 | 19.9秒   | ふつう   | 3328    | 45   | 148        | 300  | 180                              | 溶岩の穴、明と暗                       |
// | 金星   | 24秒 | 24.3秒   | 逆       | 3568    | 50   | 135        | 150  | 180                              | 霧、鏡の柱、鏡ゾーン                   |
// | 地球   | 24秒 | 23.8秒   | ふつう   | 3712    | 50   | 140        | 150  | 180                              | 燃える家具、床の炎、月                 |
// | 火星   | 22秒 | 21.3秒   | ふつう   | 3408    | 55   | 139        | 300  | 180（砂嵐の横風 ±95）            | 砂嵐、フォボス、ダイモス、岩           |
// | 木星   | 30秒 | 29.9秒   | ふつう   | 9504    | 60   | 292        | 320  | 330（追い風）                    | 雷、溶岩の谷と上昇気流、近道の扉（24.7秒）|
// | 土星   | 28秒 | 28.2秒   | ふつう   | 4160    | 55   | 136        | 150  | 180（輪の歩道 +85、水の中 ×0.65）| 輪の動く歩道、水たまりと浮いた鉄球     |
// | 天王星 | 26秒 | 25.8秒   | 逆       | 3792    | 60   | 133        | 170  | 180                              | 溶岩の穴、岩（画面ごと90°傾いたまま）  |
//
// - 見積もりは scripts/escape-times.mjs（ゲームと同じ数字で、止まらずにふつうに走るシミュレーション）。node scripts/escape-times.mjs で出る
// - L は「走る速さ − drag」と、障害物で遅れる分（ジャンプの間は床に運ばれないので少し速くなる分も）から逆算し、
//   見積もりが目安に合うように決めた。障害物の位置は base の長さで書いてあり、L / base 倍に広げて置く
// - magmaSpeed = L ÷（目安の時間 + 2.5秒）（下の WHEELS で計算する）。マグマはスタートの位置の3.5秒ぶん後ろから、
//   着地した瞬間に動き出すので、止まらずにふつうに走れば、ゴールでマグマとの間に約4〜5秒の余裕が残る
// - 天井の高さは、その星のジャンプ（水星・火星は約258px、木星は上昇気流で約290px）が天井にぶつからない高さ
// - drag は地面に立っている間だけかかる（床が後ろへ流れる。空中・水の中・輪の歩道・鉄球の上では運ばれない）

export const EXIT_HOLE = { fromEnd: 160, w: 64 }; // 出口の穴：コースの最後から 160px 手前に幅 64px
export const ORB_HEIGHT = 34; // 星珠の高さ（床から）

// base：下の buildCourse で障害物の位置を書いたときのコースの長さ。L に合わせて、位置（s）を L / base 倍に広げる（幅はそのまま）
const RAW_WHEELS = {
  mercury: { time: 20, reverse: false, L: 3328, base: 3200, drag: 45, ceiling: 300 },
  venus: { time: 24, reverse: true, L: 3568, base: 3200, drag: 50, ceiling: 150 },
  earth: { time: 24, reverse: false, L: 3712, base: 3200, drag: 50, ceiling: 150 },
  mars: { time: 22, reverse: false, L: 3408, base: 2976, drag: 55, ceiling: 300 },
  jupiter: { time: 30, reverse: false, L: 9504, base: 8400, drag: 60, ceiling: 320, tailwind: { ground: 150, air: 190, against: 0.6 } },
  saturn: { time: 28, reverse: false, L: 4160, base: 4160, drag: 55, ceiling: 150 },
  uranus: { time: 26, reverse: true, L: 3792, base: 3376, drag: 60, ceiling: 170, tilt: true },
};
// マグマの速さ = L ÷（目安の時間 + 2.5秒）
export const WHEELS = Object.fromEntries(
  Object.entries(RAW_WHEELS).map(([id, w]) => [id, { ...w, magmaSpeed: Math.round(w.L / (w.time + 2.5)) }]),
);

// ボスの感情（DESIGN.md「逃走パートのボス」）。水星から離れていくほど、エスカレートする。
//   mood：感情、enter：回し車に入ったとき、orb：星珠を取ったとき、exit：出口に飛び込んだとき（null なら声なし）
//   字幕は流れを止めない（HudScene の boss-say）。o は字幕の見せ方（glitch：文字が乱れて震える、weak：少し弱い声）
export const BOSS_VOICE = {
  mercury: { mood: '苛立ち', enter: '……待て', orb: 'どこへ行く', exit: '逃げられると思うな' },
  venus: { mood: '嘲り', enter: '霧に隠れたつもりか。私には見えている', orb: 'はは……震えているぞ', exit: '次の部屋でも、同じことだ' },
  earth: { mood: '怒り', enter: '……いい加減にしろ', orb: 'それを返せ', exit: '……許さん' },
  mars: { mood: '執着', enter: 'お前の目を、必ず焼く', orb: '見たな。見たな、見たな', exit: 'どこまでも、どこまでも' },
  jupiter: { mood: '激昂', enter: '焼け。焼けろ。焼け落ちろ！', orb: 'なぜだ……なぜ止まらない', exit: null, rain: '……雨、だと……！？' },
  saturn: { mood: '焦り', enter: '……もう手下はいらん。私が、直接やる', orb: '戻れ……戻ってこい……！', exit: '待て、待ってくれ……', exitO: { weak: true } },
  uranus: { mood: '狂乱', enter: 'あああああああ！', enterO: { glitch: true, big: true, fast: true }, orb: '見るな、見るな、見るなぁ！', orbO: { shake: true }, exit: '……海、だと……？　そこへ行くな……' },
};

// 逃走パートで回る順（エレベーターの外周は惑星の順に並び直る）
export const ESCAPE_ORDER = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

// 星珠の中に光る天文記号
export const STAR_SYMBOLS = { mercury: '☿', venus: '♀', earth: '⊕', mars: '♂', jupiter: '♃', saturn: '♄', uranus: '⛢' };

// ---------- 星ごとのコース（段階C） ----------
// どの障害物にも予告がある（見えている・光る・音がする）。位置は s（前への距離 px。16の倍数）。
// 星珠のまわり（L/2 ± 96）と、出口の手前（L − 400 から先）と、入り口（0〜400）には置かない。
//
//   holes     溶岩の穴 { s, w }（落ちたらミス）
//   blocks    床の上の固い物 { s, w, h, kind }（上に乗れる）
//   flames    燃える炎 { s, w, h0, h1 }（触れたらミス。地球の家具の上と床）
//   pools     水たまり { s, w, depth, top }（土星：床が depth だけ低く、水面は床から top。水の中は浮いてゆっくり）
//   balls     水面に浮いた鉄球 { s }（土星：上に乗れる）
//   belts     輪の動く歩道 { s, w, h, speed }（土星：上に立つと前へ運ばれる。床の流れはかからない）
//   updrafts  上昇気流 { s, w, top }（木星：中にいると top の高さまで舞い上がり、抜けた後は滑空できる）
//   door      閉ざされていた扉 { s, to }（木星：↑でくぐると to へ。近道）
//   mirror    鏡ゾーン { s, w }（金星：中では左右の操作が反転。入りきると入ってきた側が閉じる）
//   phobos    前からまっすぐ向かってくる影 { s }（火星：プレイヤーが近づくと動き出す）
//   deimos    天井をすり抜けて上からゆっくり降りてくる影 { s }（火星）
//   dark      明と暗の切り替え（水星）、fog 霧（金星）、storm 砂嵐の横風（火星）、lightning 雷（木星）、moon 月が見える（地球）
export function buildCourse(id) {
  const c = { holes: [], blocks: [], flames: [], pools: [], balls: [], belts: [], updrafts: [], door: null, mirror: null, phobos: [], deimos: [] };
  switch (id) {
    case 'mercury':
      // 重力0.38の大きなジャンプ（高さ約258px、横に約440px）。穴は、全力で跳んでも次の穴に落ちない間隔（560px以上）
      c.holes = [
        { s: 432, w: 128 },
        { s: 1008, w: 160 },
        { s: 1760, w: 176 },
        { s: 2352, w: 144 },
      ];
      c.dark = { light: 3500, warn: 700, dark: 2200 };
      break;
    case 'venus':
      // 霧でまわりしか見えない。鏡の柱を跳び越える。鏡ゾーンでは左右の操作が反転
      c.blocks = [
        { s: 512, w: 32, h: 40, kind: 'mirror' },
        { s: 880, w: 48, h: 32, kind: 'mirror' },
        { s: 1264, w: 32, h: 40, kind: 'mirror' },
        { s: 1392, w: 32, h: 48, kind: 'mirror' },
        { s: 1904, w: 32, h: 40, kind: 'mirror' },
        { s: 2240, w: 64, h: 24, kind: 'mirror' },
        { s: 2576, w: 32, h: 48, kind: 'mirror' },
      ];
      c.mirror = { s: 1120, w: 400 };
      c.fog = { radius: 130 };
      break;
    case 'earth':
      // 燃える家具（ソファ・本棚・テーブル）。炎は低いもの（16px）と高いもの（36px）。床の上の炎もある
      // fire：家具の上の炎の高さ（家具と一緒に置く）
      c.blocks = [
        { s: 480, w: 64, h: 24, kind: 'sofa', fire: 16 },
        { s: 880, w: 32, h: 40, kind: 'shelf', fire: 16 },
        { s: 1232, w: 64, h: 32, kind: 'table', fire: 20 },
        { s: 1840, w: 64, h: 24, kind: 'sofa', fire: 16 },
        { s: 2208, w: 32, h: 40, kind: 'shelf', fire: 36 }, // 高い炎
        { s: 2576, w: 48, h: 32, kind: 'table', fire: 16 },
      ];
      c.flames = [
        { s: 672, w: 48, h0: 0, h1: 20 }, // 床の炎
        { s: 1440, w: 32, h0: 0, h1: 36 }, // 床の高い炎
        { s: 2400, w: 48, h0: 0, h1: 20 },
      ];
      c.moon = { s: 1100 }; // 天井の割れ目から月が一瞬見える（このあたりの割れ目を通るとき）
      break;
    case 'mars':
      // 砂嵐の横風（向かい風と追い風が交互）。影の2体が戻ってくる
      c.phobos = [{ s: 760 }, { s: 1240 }, { s: 2160 }];
      c.deimos = [{ s: 1040 }, { s: 2480 }];
      c.blocks = [
        { s: 560, w: 48, h: 32, kind: 'rock' },
        { s: 1856, w: 48, h: 40, kind: 'rock' },
      ];
      c.storm = { calm: 6000, warn: 1200, storm: 2600, wind: 95 };
      break;
    case 'jupiter':
      // 追い風で駆け抜ける。雷（1秒前に光る）。溶岩の谷は上昇気流から滑空して越える。閉ざされていた扉は近道
      c.holes = [
        { s: 960, w: 112 },
        { s: 2640, w: 640 }, // 溶岩の谷1（上昇気流から滑空）
        { s: 3696, w: 128 },
        { s: 4896, w: 112 },
        { s: 5696, w: 640 }, // 溶岩の谷2
        { s: 6800, w: 128 },
        { s: 7440, w: 112 },
      ];
      c.updrafts = [
        { s: 2496, w: 112, top: 290 },
        { s: 5552, w: 112, top: 290 },
      ];
      c.door = { s: 1600, to: 3440 }; // くぐると谷1の先へ（星珠より手前なので、星珠は飛ばさない）
      c.lightning = { interval: [1500, 2600], warn: 1000, strike: 200, width: 30, height: 18, ahead: [300, 520] };
      break;
    case 'saturn':
      // 輪の動く歩道（前へ運ばれる）と、水たまり（浮いてゆっくり。浮いた鉄球を跳び移れば水をよけられる）
      c.belts = [
        { s: 480, w: 640, h: 40, speed: 85 },
        { s: 2400, w: 640, h: 40, speed: 85 },
      ];
      c.pools = [
        { s: 1328, w: 416, depth: 64, top: -14 },
        { s: 3200, w: 480, depth: 64, top: -14 },
      ];
      c.balls = [{ s: 1408 }, { s: 1520 }, { s: 1632 }, { s: 3280 }, { s: 3392 }, { s: 3504 }, { s: 3616 }];
      break;
    case 'uranus':
      // 横倒しの星。溶岩の穴と岩を交互に
      c.holes = [
        { s: 480, w: 112 },
        { s: 1120, w: 128 },
        { s: 2032, w: 112 },
        { s: 2672, w: 128 },
      ];
      c.blocks = [
        { s: 816, w: 32, h: 40, kind: 'rock' },
        { s: 1376, w: 48, h: 32, kind: 'rock' },
        { s: 2336, w: 32, h: 48, kind: 'rock' },
        { s: 2912, w: 32, h: 40, kind: 'rock' },
      ];
      break;
    default:
  }
  // 位置を L に合わせて広げる（16の倍数にそろえる）
  const w = WHEELS[id];
  const k = w ? w.L / w.base : 1;
  const at = (v) => Math.round((v * k) / 16) * 16;
  for (const key of ['holes', 'blocks', 'flames', 'pools', 'balls', 'belts', 'updrafts', 'phobos', 'deimos']) {
    const list = c[key];
    const moved = list.map((o) => ({ ...o, s: at(o.s) }));
    c[key] = moved;
  }
  // 家具の上の炎（家具と一緒に）
  for (const b of c.blocks) if (b.fire) c.flames.push({ s: b.s + 4, w: b.w - 8, h0: b.h, h1: b.h + b.fire });
  if (c.door) c.door = { s: at(c.door.s), to: at(c.door.to) };
  if (c.mirror) c.mirror = { ...c.mirror, s: at(c.mirror.s) };
  if (c.moon) c.moon = { s: at(c.moon.s) };
  return c;
}
