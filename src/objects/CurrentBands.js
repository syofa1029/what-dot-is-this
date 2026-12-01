// 深海の部屋の海流の帯の見た目（neptune-current.md）。帯の位置・幅・流れの強さ・息の減り方は RoomFeatures のまま。ここは絵だけ。
//   前：ふちのはっきりした明るい長方形＋上下のふちの「＞」の矢印＋白い短い線（画面に貼った表示に見えた）
//   今：水そのものが流れているように見せる
//   - 塗り：ごく薄く、ふちへ向かって3段で薄くなる（まわりの水とほとんど同じ明るさ）。左右の端も段々に消える
//   - ふち：まっすぐな線にしない。ゆっくり波打つ（上下に ±3px）。ふちに沿って、流れる細かい線（点線）が集まって、流れの境目だと分かる
//   - 流れの筋：長さのちがう細い筋（8〜40px）が流れの向きへすっと流れる。先が明るく、後ろへ段々に消える（彗星の尾）。速さもばらばら。
//     筋の半分近くはふちの近くに出る（帯の端がどこか分かるように）
//   - 小さな泡が、ときどき帯の中を転がるように流されていく
//   - プレイヤーが帯の中にいるとき、体のまわりに流れの向きの短い筋が出る
//   粒（筋・転がる泡・体のまわりの筋）の数は config/atmosphere.js の ATMOSPHERE.neptune.current（npm run check で数える）
// ドット絵のまま（2px の格子。段々。なめらかなぼかしは使わない）
const snap = (v) => Math.round(v / 2) * 2;
const hash = (n) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};
const WATER = 0x8ad8ff;
const STREAK = 0xd8f4ff;
const HEAD = 0xf4fcff;

export class CurrentBands {
  constructor(scene, bands, cfg, objects) {
    this.scene = scene;
    this.bands = bands; // [{ x0, x1, top, bottom, dir, speed }]
    this.cfg = cfg ?? { streaks: 20, rolling: 3, body: 4 };
    this.bands.forEach((b, i) => (b.seed = i * 2.3 + 0.7));
    this.g = scene.add.graphics().setDepth(10.52);
    objects.push(this.g);
    this.streaks = Array.from({ length: this.cfg.streaks }, () => ({ b: null }));
    this.rolling = [];
    this.nextRoll = 0;
    this.body = [];
    this.nextBody = 0;
  }

  // ふちの波：side 0＝上、1＝下。上下に ±3px（2px の段）
  wave(b, x, side, time) {
    return snap(Math.sin(x / 90 + time / 1400 + side * 2.1 + b.seed) * 2 + Math.sin(x / 37 - time / 900 + b.seed * 3) * 1.2);
  }

  // 画面に見えている帯と、見えている横の範囲
  visible(view) {
    const out = [];
    for (const b of this.bands) {
      if (b.bottom < view.y - 8 || b.top > view.bottom + 8) continue;
      const l = Math.max(b.x0, view.x - 40);
      const r = Math.min(b.x1, view.right + 40);
      if (r > l) out.push({ b, l, r });
    }
    return out;
  }

  // 左右の端：48px で段々に消える（0〜1。4段）
  endFade(b, x) {
    const d = Math.min(x - b.x0, b.x1 - x);
    return Math.max(0, Math.min(1, Math.ceil((d / 48) * 4) / 4));
  }

  spawnStreak(s, vis, time, anywhere) {
    const total = vis.reduce((n, v) => n + (v.r - v.l), 0);
    let pick = Math.random() * total;
    const v = vis.find((o) => (pick -= o.r - o.l) <= 0) ?? vis[0];
    const b = v.b;
    s.b = b;
    s.len = 8 + Math.floor(Math.random() * 17) * 2; // 8〜40px
    s.v = b.speed * (1.2 + Math.random() * 1.9); // 速い筋・遅い筋
    // 半分近くは、ふちの近く（帯の端がどこか分かるように）
    s.edge = Math.random() < 0.45 ? (Math.random() < 0.5 ? 0 : 1) : -1;
    s.dy = s.edge < 0 ? 14 + Math.random() * (b.bottom - b.top - 28) : 4 + Math.random() * 8;
    // 出てくる所：画面のどこか（はじめ）か、上流の画面の端（そのあと）
    s.x = anywhere || Math.random() < 0.5 ? v.l + Math.random() * (v.r - v.l) : b.dir > 0 ? v.l : v.r;
    s.t0 = time;
  }

  // 彗星の尾の筋：先（head）がいちばん明るく、後ろへ4段で消える
  comet(g, x, y, len, dir, a) {
    const seg = Math.max(2, snap(len / 4));
    const steps = [1, 0.6, 0.32, 0.14];
    for (let i = 0; i < 4; i++) {
      const x0 = dir > 0 ? x - (i + 1) * seg : x + i * seg;
      g.fillStyle(i === 0 ? HEAD : STREAK, a * steps[i]).fillRect(snap(x0), y, seg, 2);
    }
  }

  update(time, dt, player, inBand) {
    const g = this.g;
    g.clear();
    const view = this.scene.cameras.main.worldView;
    const vis = this.visible(view);

    for (const { b, l, r } of vis) {
      // 塗り：ごく薄く、ふちへ向かって3段で薄くなる。左右の端も段々に消える
      const x0 = Math.floor(l / 8) * 8;
      for (let x = x0; x < r; x += 8) {
        const k = this.endFade(b, x + 4);
        if (k <= 0) continue;
        const yT = b.top + this.wave(b, x, 0, time);
        const yB = b.bottom + this.wave(b, x, 1, time);
        g.fillStyle(WATER, 0.014 * k).fillRect(x, yT, 8, 8).fillRect(x, yB - 8, 8, 8);
        g.fillStyle(WATER, 0.026 * k).fillRect(x, yT + 8, 8, 8).fillRect(x, yB - 16, 8, 8);
        g.fillStyle(WATER, 0.036 * k).fillRect(x, yT + 16, 8, Math.max(0, yB - yT - 32));
      }
      // ふちの、流れる細かい線（2列）。波に沿って、流れの向きへ動く。長さ・すき間・高さは場所ごとにばらばら（点線の表示に見えないように）
      for (const side of [0, 1]) {
        for (const [row, inset, gap, a, sp] of [
          [0, 3, 16, 0.32, 1.3],
          [1, 9, 26, 0.2, 0.9],
        ]) {
          const off = (((time / 1000) * b.speed * sp * b.dir) % gap + gap) % gap;
          const i0 = Math.floor((l - gap * 2) / gap);
          for (let i = i0; i * gap < r; i++) {
            const h = hash(i * 3.1 + side * 17 + row * 41 + b.seed * 7);
            if (h < 0.35) continue; // ところどころ抜ける
            const len = 4 + Math.floor(h * 8) * 2; // 4〜18px
            const x = i * gap + off + Math.floor(hash(i + row * 5 + b.seed) * gap * 0.6);
            const k = this.endFade(b, x);
            if (k <= 0) continue;
            const jit = Math.floor(hash(i * 1.7 + side + row * 3) * 3) * 2; // 内側へ 0〜4px
            const y = (side === 0 ? b.top + inset + jit : b.bottom - inset - 2 - jit) + this.wave(b, x, side, time);
            this.comet(g, x + (b.dir > 0 ? len : 0), y, len, b.dir, a * k * (0.6 + 0.4 * h));
          }
        }
      }
    }

    // 流れの筋
    for (const s of this.streaks) {
      if (!vis.length) {
        s.b = null;
        continue;
      }
      if (!s.b || !vis.some((v) => v.b === s.b)) this.spawnStreak(s, vis, time, true);
      const b = s.b;
      s.x += b.dir * s.v * dt;
      if (s.x < b.x0 || s.x > b.x1 || s.x < view.x - 60 || s.x > view.right + 60) {
        this.spawnStreak(s, vis, time, false);
        continue;
      }
      const y = s.edge === 0 ? b.top + s.dy + this.wave(b, s.x, 0, time) : s.edge === 1 ? b.bottom - s.dy + this.wave(b, s.x, 1, time) : snap(b.top + s.dy + Math.sin(time / 700 + s.dy) * 2);
      const a = 0.62 * Math.min(1, (time - s.t0) / 300) * this.endFade(b, s.x);
      this.comet(g, s.x, y, s.len, b.dir, a);
    }

    // 転がるように流される小さな泡（ときどき）
    if (vis.length && time >= this.nextRoll && this.rolling.length < this.cfg.rolling) {
      this.nextRoll = time + 1500 + Math.random() * 2000;
      const { b, l, r } = vis[Math.floor(Math.random() * vis.length)];
      this.rolling.push({ b, x: b.dir > 0 ? l : r, y: b.top + 16 + Math.random() * (b.bottom - b.top - 32), v: b.speed * (1.5 + Math.random() * 0.6), ph: Math.random() * 6.28, size: Math.random() < 0.5 ? 3 : 2 });
    }
    this.rolling = this.rolling.filter((p) => {
      const b = p.b;
      p.x += b.dir * p.v * dt;
      if (p.x < b.x0 || p.x > b.x1 || p.x < view.x - 40 || p.x > view.right + 40) return false;
      // 転がる：上下に小さくはずみながら、光る点が輪の上を回る
      const x = snap(p.x);
      const y = snap(p.y + Math.abs(Math.sin(time / 180 + p.ph)) * -4);
      const a = 0.7 * this.endFade(b, p.x);
      const n = p.size;
      g.fillStyle(0xd8f0ff, a).fillRect(x - 1, y - n, 2, 1).fillRect(x - 1, y + n - 1, 2, 1).fillRect(x - n, y - 1, 1, 2).fillRect(x + n - 1, y - 1, 1, 2);
      const q = Math.floor(((time / 120) * b.dir + p.ph) % 4 + 4) % 4; // 光る点：上→右→下→左（流れの向きに回る）
      const [hx, hy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][q];
      g.fillStyle(0xffffff, a).fillRect(x + hx * (n - 2) - (hx < 0 ? 1 : 0), y + hy * (n - 2) - (hy < 0 ? 1 : 0), 1, 1);
      return true;
    });

    // プレイヤーが帯の中にいるとき：体のまわりに、流れの向きの短い筋（流されている感じ）
    if (inBand && time >= this.nextBody && this.body.length < this.cfg.body) {
      this.nextBody = time + 110 + Math.random() * 90;
      this.body.push({ b: inBand, x: player.x + (Math.random() * 2 - 1) * 12 - inBand.dir * 10, y: player.y - 4 - Math.random() * 24, len: 6 + Math.floor(Math.random() * 5) * 2, life: 0.35 });
    }
    this.body = this.body.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.x += p.b.dir * p.b.speed * 2.4 * dt;
      this.comet(g, p.x, snap(p.y), p.len, p.b.dir, 0.6 * Math.min(1, p.life / 0.2));
      return true;
    });
  }

  // 帯の中か（Atmosphere が、粒・魚・海藻を流すのに使う）
  bandAt(x, y) {
    for (const b of this.bands) if (x > b.x0 && x < b.x1 && y > b.top && y < b.bottom) return b;
    return null;
  }
}
