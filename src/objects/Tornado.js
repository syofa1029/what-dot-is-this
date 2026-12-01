// 上昇気流の見た目：竜巻（つむじ風）の漏斗（mars-tornado.md）。
// 効く範囲（x0〜x1、ground から top まで）・強さ・動きは RoomFeatures のまま。ここは絵と音の大きさだけ。
//   形：上が広く、下が細い漏斗。いちばん細い足もとでも、効く範囲の幅の約2/3は残す（細すぎると「ここは効かない」と見まちがえる）
//   しま：太さちがいの曲がった横のしま（9本）が左から右へ流れ続ける。上ほど速い
//   ゆらぎ：下の先が左右に小さくくねる（2.5秒で1往復）。全体も少しだけ揺れる
//   風の線：漏斗の左右に「（ （」のような曲がった線が3本ずつ、回るように出ては消える
//   足もと：砂と小石（2〜3px）が回りながら舞い上がり、漏斗に吸いこまれて消える
//   上の端：段々に薄くして、空のもや（嵐の帯）に溶けこませる
// ドット絵のまま（2px の格子にそろえて段々で描く。なめらかなぼかしは使わない）
// 描き方は2通り：
//   探索の部屋（RoomFeatures）：update(time, dt, view, on)。自分の graphics に、ワールド座標の四角で描く
//   逃走パート（WheelFeatures）：draw(time, dt, rect)。rect(x, y, w, h, color, alpha) を、輪の曲がった座標へ置きかえて描いてもらう
//     （x＝前への距離 s、y＝−高さ。足もとが y＝0）。opts.dir：画面で前が左なら −1（しまはいつも画面の左から右へ流れる）
import { TORNADO } from '../config/atmosphere.js';

const snap = (v) => Math.round(v / 2) * 2;
const ROW = 4; // 漏斗を描く横の帯の高さ（px）
const BOTTOM_K = 0.68; // 足もとの幅＝効く範囲の幅 × 0.68
const TOP_K = 1.4; // 上の幅＝効く範囲の幅 × 1.4
const FADE = 0.3; // 上の 3 割で段々に薄くなる
const OVER = 40; // 効く範囲の上（top）より少しだけ上まで描いて、もやに溶かす

// 色：赤みのある薄い砂色（部屋になじむ色）。半透明。しまはそれより少し濃い
const BODY = 0xe0a47c;
const BODY_EDGE = 0xc98a62;
const STRIPE = 0xb06a46;
const STRIPE_LIGHT = 0xf4cfac;
const GRAIN = [0xe09a6a, 0xc0764c, 0xf0c49c];

export class Tornado {
  constructor(scene, u, opts = {}) {
    this.u = u; // { x0, x1, top, ground, foot }（foot：足もとを描く高さ。坂の下のほうの床まで。地形が手前に描かれる）
    this.g = opts.graphics === false ? null : scene.add.graphics().setDepth(opts.depth ?? -0.5);
    this.dir = opts.dir ?? 1;
    this.lastT = null;
    this.w = u.x1 - u.x0;
    this.cx = (u.x0 + u.x1) / 2;
    this.foot = u.foot ?? u.ground;
    this.h = this.foot - (u.top - OVER);
    this.seed = Math.random() * 1000;
    // しま：高さ（0＝足もと、1＝上）・太さ・長さ・位相
    this.stripes = Array.from({ length: TORNADO.stripes }, (_, i) => ({
      t: (i + 0.5) / TORNADO.stripes + (Math.random() - 0.5) * 0.04,
      thick: [4, 2, 6, 2, 4][i % 5],
      len: 0.55 + Math.random() * 0.3,
      ph: Math.random(),
    }));
    this.grains = Array.from({ length: TORNADO.grains }, () => this.newGrain(Math.random()));
    this.lines = Array.from({ length: TORNADO.lines }, (_, i) => ({ side: i % 2 ? 1 : -1, t0: -Math.random() * 1600, life: 1100 + Math.random() * 500, at: 0.15 + Math.random() * 0.7 }));
  }

  newGrain(age = 0) {
    return { ang: Math.random() * 6.28, rise: age, v: 0.25 + Math.random() * 0.2, size: Math.random() < 0.3 ? 3 : 2, col: GRAIN[Math.floor(Math.random() * GRAIN.length)] };
  }

  // 高さ t（0＝足もと、1＝上）での、漏斗の中心と半分の幅
  shape(t, time) {
    const wb = this.w * BOTTOM_K;
    const wt = this.w * TOP_K;
    const half = (wb + (wt - wb) * Math.pow(t, 1.4)) / 2;
    // 下の先が左右にくねる（2.5秒で1往復。下ほど大きく）＋全体の小さな揺れ
    const tip = Math.sin(time / (2500 / (Math.PI * 2)) + this.seed) * 7 * Math.pow(1 - t, 2);
    const sway = Math.sin(time / 1700 + this.seed * 2 + t * 2.4) * 1.5;
    return { cx: this.cx + tip + sway, half };
  }

  alphaAt(t) {
    // 上の 3 割を 4 段で薄く（段々）
    if (t < 1 - FADE) return 1;
    const k = (t - (1 - FADE)) / FADE;
    return 1 - Math.ceil(k * 4) / 5;
  }

  // 探索の部屋：画面の外では描かない
  update(time, dt, view, on) {
    const g = this.g;
    g.clear();
    const u = this.u;
    if (!on || u.x1 + this.w < view.x || u.x0 - this.w > view.right || this.foot < view.y || u.top - OVER > view.bottom) return;
    this.draw(time, dt, (x, y, w, h, color, alpha) => g.fillStyle(color, alpha).fillRect(x, y, w, h), view);
  }

  // rect に四角を描いてもらう。view があれば、その外の帯は飛ばす。dt がなければ前の呼び出しからの時間
  draw(time, dt, rect, view = null) {
    if (dt == null) dt = this.lastT === null ? 0 : Math.min(0.05, (time - this.lastT) / 1000);
    this.lastT = time;
    const u = this.u;
    const yTop = u.top - OVER;

    // 漏斗の体：横の帯ごとに、まん中は濃く・ふちの 4px は薄く（段々）
    for (let y = this.foot - ROW; y >= yTop; y -= ROW) {
      if (view && (y > view.bottom || y + ROW < view.y)) continue;
      const t = (this.foot - y) / this.h;
      const { cx, half } = this.shape(t, time);
      const a = this.alphaAt(t);
      const l = snap(cx - half);
      const r = snap(cx + half);
      rect(l, y, r - l, ROW, BODY_EDGE, 0.12 * a);
      rect(l + 4, y, r - l - 8, ROW, BODY, 0.18 * a);
    }

    // しま：左から右へ流れる、曲がった横のしま（上ほど速い）。漏斗の幅の中で、はしまで行くと左から出直す
    for (const s of this.stripes) {
      const baseY = this.foot - s.t * this.h;
      if (view && (baseY < view.y - 8 || baseY > view.bottom + 8)) continue;
      const { cx, half } = this.shape(s.t, time);
      const a = this.alphaAt(s.t);
      const speed = 0.25 + 0.75 * s.t; // 1秒に漏斗の幅の何倍ぶん流れるか
      const head = (((time / 1000) * speed + s.ph) % 1 + 1) % 1;
      for (let q = 0; q < 1; q += 4 / (half * 2)) {
        // q：漏斗の左のはしからの割合。head から len だけ後ろまでが見えている（まわりこむ所は細く・薄く）
        let d = head - q;
        if (d < 0) d += 1;
        if (d > s.len) continue;
        const x = cx + this.dir * (q * half * 2 - half);
        const bow = Math.sin(q * Math.PI) * 3; // まん中ほど少し下がる（手前を回っている弧）
        const y = snap(baseY + bow);
        const fadeEdge = Math.min(1, q * 6, (1 - q) * 6);
        const thick = d < s.len * 0.6 ? s.thick : 2; // 先のほうが太く、しっぽは細い
        rect(snap(x), y, 4, thick, STRIPE, 0.7 * a * fadeEdge);
        if (s.thick >= 4 && d < s.len * 0.5) rect(snap(x), y - 2, 4, 2, STRIPE_LIGHT, 0.32 * a * fadeEdge);
      }
    }

    // 風の線：漏斗の左右に「（」「）」の弧。少し上へ流れながら、出ては消える
    for (const L of this.lines) {
      let k = (time - L.t0) / L.life;
      if (k >= 1) {
        L.t0 = time + Math.random() * 400;
        L.at = 0.15 + Math.random() * 0.7;
        L.life = 1100 + Math.random() * 500;
        k = 0;
      }
      if (k < 0) continue;
      const t = Math.min(0.95, L.at + k * 0.08);
      const { cx, half } = this.shape(t, time);
      const a = Math.min(1, k * 4, (1 - k) * 3) * this.alphaAt(t);
      const by = this.foot - t * this.h;
      for (let j = -3; j <= 3; j++) {
        // 弧：まん中がいちばん外へふくらむ。回るように、外へ少しずつ開いていく
        const out = half + 6 + k * 6 + (9 - j * j) * 0.9;
        rect(snap(cx + L.side * out), snap(by + j * 4), 2, 4, 0xf4dcc4, 0.5 * a);
      }
    }

    // 足もとの砂と小石：まわりを回りながら舞い上がり、上で漏斗に吸いこまれて消える
    for (let i = 0; i < this.grains.length; i++) {
      const p = this.grains[i];
      p.rise += p.v * dt;
      p.ang += (4 - p.rise * 2) * dt;
      if (p.rise >= 1) {
        this.grains[i] = this.newGrain(0);
        continue;
      }
      // 高いほうの床（ground）から、効く範囲の高さの 3 割まで上がる
      const yy = u.ground - 2 - p.rise * 0.3 * (u.ground - u.top);
      const { cx, half } = this.shape((this.foot - yy) / this.h, time);
      // 回る半径：足もとでは漏斗より外を回り、上へ行くほど漏斗の中へ吸いこまれる
      const rr = (half + 18) * (1 - p.rise) + half * 0.3 * p.rise;
      const x = cx + Math.cos(p.ang) * rr;
      const y = yy + Math.sin(p.ang) * 3;
      const a = Math.min(1, p.rise * 8, (1 - p.rise) * 3);
      rect(snap(x), snap(y), p.size, p.size, p.col, a);
    }
  }

  destroy() {
    this.g?.destroy();
  }
}
