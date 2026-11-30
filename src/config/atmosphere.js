// 部屋の空気（見た目の土台。quality1.md）。src/objects/Atmosphere.js が読む。
//
// 部屋の温度の色：画面全体に、部屋の色をうっすら重ねる。熱い部屋はオレンジ、ふつうは白っぽく、冷たい部屋は青（外の星ほど濃く）。
// 今回有効にするのは深海の部屋だけ（enabled: true）。ほかの部屋は表だけ決めておいて、よければあとで広げる。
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
  uranus: { temp: 'cold', color: 0x3a8ab8, alpha: 0.11 },
  // いちばん外なので、いちばん濃い青緑〜紺
  neptune: { temp: 'cold', color: 0x03384e, alpha: 0.2, enabled: true },
};

// 部屋ごとの粒・光・暗さ・背景のシルエット（今は深海の部屋だけ）
//   dark：暗さ（画面を塗る黒の濃さ）。darkHall：玉座の間の中の暗さ（玉座の間の光の柱は今のまま見せたいので、薄くする）
//   lights：光源の数の上限（画面に出すもの）。glowers：壁ぎわに置く発光するクラゲ・海藻の数
//   particles：画面に出す粒の数の上限（奥・手前）。合わせて80まで
export const ATMOSPHERE = {
  neptune: {
    dark: 0.8,
    darkHall: 0.22,
    lights: 12,
    glowers: { jelly: 6, weed: 8 },
    particles: { snowFar: 46, snowNear: 12, bubbleFar: 10, bubbleNear: 5 },
    silhouettes: true,
  },
};

// フィナーレ（ボスに追われる場面）だけ、少し寄る（目安1.15倍）
export const FINALE_ZOOM = 1.15;
