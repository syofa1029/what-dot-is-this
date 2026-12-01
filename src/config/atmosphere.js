// 部屋の空気（見た目の土台。quality1.md・quality2.md）。src/objects/Atmosphere.js が読む。
//
// 部屋の温度の色：画面全体に、部屋の色をうっすら重ねる。熱い部屋はオレンジ、ふつうは白っぽく、冷たい部屋は青（外の星ほど濃く）。
// Atmosphere（暗さと光の作り）を使うのは深海の部屋と天王星の深い層だけ（enabled: true）。
// ほかの部屋は、この表の色を RoomAmbience（下の AMBIENCE。quality3.md）が、部屋の円の中にごく薄く重ねる。
// 'hub' は赤い部屋、'boss' はボス戦、'escape' は逃走パート（どれも場面のキー）
export const ROOM_TEMPERATURE = {
  hub: { temp: 'hot', color: 0xff7a24, alpha: 0.1 },
  venus: { temp: 'hot', color: 0xff9a3a, alpha: 0.1 },
  boss: { temp: 'hot', color: 0xff6a1a, alpha: 0.12 },
  escape: { temp: 'hot', color: 0xff6a1a, alpha: 0.12 },
  earth: { temp: 'normal', color: 0xfff6ec, alpha: 0.05 }, // 居間
  mercury: { temp: 'normal', color: 0xf4f0ea, alpha: 0.05 },
  mars: { temp: 'normal', color: 0xfff0e4, alpha: 0.05 },
  jupiter: { temp: 'cold', color: 0x7aa8e0, alpha: 0.06 },
  saturn: { temp: 'cold', color: 0x6a9ad8, alpha: 0.08 },
  uranus: { temp: 'cold', color: 0x1a4a8a, alpha: 0.14, enabled: true }, // 深い層だけ（ATMOSPHERE.uranus.region）。深い青
  // いちばん外なので、いちばん濃い青緑〜紺
  neptune: { temp: 'cold', color: 0x03384e, alpha: 0.2, enabled: true },
};

// 部屋ごとの粒・光・暗さ・背景のシルエット（今は深海の部屋だけ）
//   depth：深さのグラデーション（quality2 1-1）。top〜bottom 行のあいだを、colors の段（上＝明るい紺 → 下＝黒に近い）で塗る。
//          darks は同じ段ごとの暗さ（画面を塗る黒の濃さ。深いほど濃い）。top より上は最初の段、bottom より下は最後の段
//   darkHall：玉座の間の中の暗さ（玉座の間の光の柱は今のまま見せたいので、薄くする）
//   lights：光源の数の上限（画面に出すもの）。glowers：壁ぎわに置く発光するクラゲ・海藻の数
//   shafts：上から差す光の筋（quality2 1-2）。本数は min〜max（玉座の間に近いほど増える）。strength：暗さを抜く強さ
//   particles：画面に出す粒の数の上限（奥・手前）
//   quality2 2（自分に反応させる）：weeds：床の海藻（光らない。そばを通るとしなる）の数。fish：小魚の群れ（schools は群れの場所＝円の座標の列,行。
//   perSchool は1群れの数。scare：この距離まで近づくと散る）。mouthBubbles：口から出る泡の上限。sand：着地の砂煙の粒の上限。suck：渦に吸いこまれる粒の上限
export const ATMOSPHERE = {
  neptune: {
    depth: {
      top: 84,
      bottom: 160,
      colors: [0x1c4482, 0x173a72, 0x123062, 0x0e2652, 0x0a1d42, 0x071532, 0x040d22, 0x020714],
      darks: [0.46, 0.55, 0.64, 0.72, 0.78, 0.83, 0.87, 0.9],
    },
    darkHall: 0.22,
    lights: 12,
    glowers: { jelly: 6, weed: 8 },
    shafts: { min: 3, max: 6, strength: [0.3, 0.5] },
    vignette: true,
    // 奥の雪 40→24・手前の雪 10→8：海流の帯の筋（current）を粒に数えるぶん減らした（neptune-current.md。合わせて120まで）
    particles: { snowFar: 24, snowNear: 8, bubbleFar: 8, bubbleNear: 4 },
    weeds: 14,
    fish: { schools: [[24, 93], [58, 138], [128, 125]], perSchool: 10, scare: 80 },
    mouthBubbles: 5,
    sand: 6, // 8→6（neptune-current.md）
    suck: 8, // 12→8（neptune-current.md）
    // 海流の帯の見た目（neptune-current.md。CurrentBands.js）：流れの筋・転がるように流される泡・帯の中のプレイヤーのまわりの筋の数
    current: { streaks: 20, rolling: 3, body: 4 },
    // quality2 3（1回だけの出来事）。
    // shadow：大きな影が横切る。atCol：渦の庭のまんなかあたり（この列を越えたとき。1つのセーブで1回だけ）、duration：横切る時間（ミリ秒）
    shadow: { atCol: 70, duration: 10000 },
    // quality2 4（音）。muffle：部屋の効果音をこもらせる（この Hz より高い音を削る）。whale：遠くの鳴き声の間（ミリ秒）
    sound: { muffle: 1800, whale: [20000, 40000] },
    silhouettes: true,
  },
};

// 天王星（傾いた部屋）：下半分の「深い氷の底」だけ（uranus2.md 4-3）。上の雪山は白くてまぶしいまま。
// 暗さ・光の輪・漂う粒（雪が下から上へ舞う）・温度の色（深い青）・岩のふちの線・すみのビネット。光るもの：プレイヤー・結晶・トゲ・底の暖かい光・玉（DeepIce.lights）
ATMOSPHERE.uranus = {
  region: { rowFrom: 89 }, // これより下（深い層）だけ
  depth: {
    top: 97,
    bottom: 175,
    colors: [0x163a6a, 0x12325e, 0x0e2a52, 0x0b2246, 0x081a3a, 0x06142e, 0x040e22, 0x020814],
    darks: [0.62, 0.66, 0.7, 0.74, 0.78, 0.82, 0.85, 0.88],
  },
  darkHall: 0,
  lights: 12,
  glowers: { jelly: 0, weed: 0 },
  vignette: true,
  rise: true,
  particles: { snowFar: 34, snowNear: 8, bubbleFar: 0, bubbleNear: 0 },
  silhouettes: false,
};

// 深海の部屋以外の、玉集めの部屋の「部屋の空気」（quality3.md。src/objects/RoomAmbience.js）。
// 暗さを足さない軽い作り。particles：部屋ごとの粒・生き物の数（合わせて PARTICLE_CAP まで。npm run check で確かめる）
export const AMBIENCE = {
  earth: { particles: { dust: 26 } }, // 窓の光の中のほこり
  mercury: { particles: { stars: 28, sand: 10 } }, // 暗いときの星・歩いて舞う砂
  mars: { particles: { haze: 34, steps: 24, devil: 14 } }, // 低い所の赤い砂・足あと・つむじ風
  venus: { tintDepth: 9.5, particles: { heat: 8, wisps: 12, rain: 22 } }, // 熱のかげろう・霧の筋・届かない雨（温度の色は霧より下）
  saturn: { particles: { sparks: 30, ripples: 8, drops: 12 } }, // 輪のきらめき・波紋・しぶき
  jupiter: { particles: { gusts: 10, transit: 1 } }, // プレイヤーのまわりの風の筋・影の通過
  // 天王星は上の雪山だけ（深い層は ATMOSPHERE.uranus）。breath は粒の数（息1つが4粒なので、息は3つまで）
  uranus: { particles: { glints: 8, breath: 12, steps: 20, sift: 14 } }, // 雪のきらめき・吐く息・足あと・流れ落ちる雪
};
// 上昇気流の竜巻の絵（mars-tornado.md。嵐の部屋）：1本ぶんの しま・足もとの砂と小石・まわりの風の線。
// 粒（砂と小石・風の線）は、上昇気流の本数ぶんを部屋の空気と合わせて PARTICLE_CAP まで（npm run check）
export const TORNADO = { stripes: 9, grains: 18, lines: 6 };
export function tornadoCount(n) {
  return n * (TORNADO.grains + TORNADO.lines);
}

export function ambienceCount(cfg) {
  return Object.values(cfg.particles ?? {}).reduce((n, v) => n + v, 0);
}

// 粒・魚・泡の数の上限（合わせて。quality2.md「120まで」）。npm run check で確かめる
export const PARTICLE_CAP = 120;
export function particleCount(cfg) {
  const p = cfg.particles ?? {};
  const fish = (cfg.fish?.schools?.length ?? 0) * (cfg.fish?.perSchool ?? 0);
  const cur = cfg.current ? cfg.current.streaks + cfg.current.rolling + cfg.current.body : 0;
  return (p.snowFar ?? 0) + (p.snowNear ?? 0) + (p.bubbleFar ?? 0) + (p.bubbleNear ?? 0) + fish + (cfg.mouthBubbles ?? 0) + (cfg.sand ?? 0) + (cfg.suck ?? 0) + cur;
}

// フィナーレ（ボスに追われる場面）だけ、少し寄る（目安1.15倍）
export const FINALE_ZOOM = 1.15;
