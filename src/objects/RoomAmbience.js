import Phaser from 'phaser';
import { TILE } from '../config/planets.js';
import { ROOM_TEMPERATURE, AMBIENCE } from '../config/atmosphere.js';
import { Sound } from '../systems/Sound.js';

// 深海の部屋以外の、玉集め（探索）の部屋の「部屋の空気」（quality3.md、DESIGN.md の各部屋の「部屋の空気」）。
// 深海の部屋の Atmosphere は「画面を暗くして光で抜く」作りなので、明るい部屋には重すぎる。こちらは暗さを足さず、
// 部屋ごとに小さな物を足すだけの、軽い作り。どれも見た目と音だけ（当たり判定・仕掛け・数字は変えない）。
//
// 部屋ごとに、だいたい4つ（quality3.md 1）：
//   A. 明暗（温度の色・明るい所と暗い所の差）  B. 自分に反応する小さなもの  C. さりげない一瞬  D. 小さな環境音
//
// 共通の決まり
//   - 光・もや・暗い所は、部屋の円の中だけ（roomMask）。エレベーターにはみ出さない
//   - 絵はドットのまま（2px の格子。なめらかなぼかしは使わない）
//   - 遊ぶのに大事なもの（足場・敵・トゲ・レバー・玉・メモ・観測者・予兆）より下に描くか、ごく薄くして、必ず見えるようにする
//   - 粒の数は config/atmosphere.js の AMBIENCE（部屋ごとに合わせて PARTICLE_CAP まで。npm run check で確かめる）
const DOT = 2;
const snap = (v) => Math.round(v / DOT) * DOT;

export class RoomAmbience {
  static enabledFor(planetId) {
    return !!AMBIENCE[planetId] && !!ROOMS[planetId];
  }

  constructor(scene, { planet, cm, mapX, mapY, features, player }) {
    this.scene = scene;
    this.id = planet.id;
    this.cfg = AMBIENCE[planet.id];
    this.cm = cm;
    this.mapX = mapX;
    this.mapY = mapY;
    this.features = features;
    this.layer = features.layer;
    this.player = player;
    this.rcx = mapX + cm.cx * TILE;
    this.rcy = mapY + cm.cy * TILE;
    this.R = cm.R * TILE;
    this.objects = [];
    this.loops = [];
    this.timers = {};
    // 部屋の円の形のマスク（光・もやを円の中だけに）
    const maskG = scene.make.graphics({}, false);
    maskG.fillStyle(0xffffff).fillCircle(this.rcx, this.rcy, this.R - TILE);
    this.maskG = maskG;
    this.roomMask = maskG.createGeometryMask();
    // A. 温度の色（部屋の円の中だけ。ごく薄く）。プレイヤーや玉より上、字幕・メッセージ（900〜）より下
    const T = ROOM_TEMPERATURE[planet.id];
    if (T) {
      const g = this.graphics(11.5);
      g.fillStyle(T.color, T.alpha).fillCircle(this.rcx, this.rcy, this.R);
      g.setMask(this.roomMask);
    }
    this.room = ROOMS[planet.id];
    this.room.build(this);
  }

  // ---------- 手伝い ----------
  graphics(depth, { screen = false, mask = false } = {}) {
    const g = this.scene.add.graphics().setDepth(depth);
    if (screen) g.setScrollFactor(0);
    if (mask) g.setMask(this.roomMask);
    this.objects.push(g);
    return g;
  }

  loop(name, opts) {
    const h = Sound.start(name, opts);
    this.loops.push(h);
    return h;
  }

  // 決まった間で鳴らす（every：[最小, 最大] ミリ秒）。一度目は first ミリ秒後
  every(key, time, range, fn, first = null) {
    if (this.timers[key] === undefined) this.timers[key] = time + (first ?? range[0] + Math.random() * (range[1] - range[0]));
    if (time < this.timers[key]) return;
    this.timers[key] = time + range[0] + Math.random() * (range[1] - range[0]);
    fn();
  }

  solidAt(x, y) {
    const t = this.layer.getTileAtWorldXY(x, y);
    return !!t?.collides;
  }

  inCircle(x, y, margin = TILE * 1.5) {
    return Math.hypot(x - this.rcx, y - this.rcy) < this.R - margin;
  }

  // 画面に見えている、上の面が空いている床のマス（[x, y] の上面のまん中）。step マスおき
  floorTops(view, step = 1, filter = null) {
    const out = [];
    const L = this.layer;
    const c0 = Math.max(0, L.worldToTileX(view.x) - 1);
    const c1 = Math.min(L.layer.width - 1, L.worldToTileX(view.right) + 1);
    const r0 = Math.max(1, L.worldToTileY(view.y));
    const r1 = Math.min(L.layer.height - 1, L.worldToTileY(view.bottom) + 1);
    for (let c = c0; c <= c1; c += step)
      for (let r = r0; r <= r1; r++) {
        const t = L.getTileAt(c, r);
        if (!t?.collides || L.getTileAt(c, r - 1)?.collides) continue;
        if (filter && !filter(t)) continue;
        const x = L.tileToWorldX(c);
        const y = L.tileToWorldY(r);
        if (!this.inCircle(x + TILE / 2, y - 4, TILE)) continue;
        out.push([x, y, t]);
      }
    return out;
  }

  paused() {
    return this.features.isPaused?.() || this.scene.busy;
  }

  update(time, delta, player) {
    const dt = Math.min(delta, 50) / 1000;
    const view = this.scene.cameras.main.worldView;
    this.room.update(this, time, dt, player, view);
  }

  destroy() {
    for (const h of this.loops) h.stop(0.5);
    for (const o of this.objects) o.destroy();
    this.room.destroy?.(this);
    this.maskG.destroy();
  }
}

// ======================================================================
// 1-1. 居間（地球）
//   A：壁の窓から、午後の光が斜めに差しこむ（光の筋。部屋の円の中だけ）。光の中だけ、ほこりがきらきら舞う。部屋のすみは少し暗い
//   B：ほこりは、プレイヤーが通るとふわっと渦をまく。窓のカーテンは、そばを通るとゆれる
//   C：天井を回る白い玉（月）が窓の前を通ると、光がほんの少し暗くなり、床に丸い影が横切る（1〜2秒。日食のさりげない予告）
//   D：時計のこち、こち。遠くの外の音（鳥・車。ごく小さく）
// 窓は月の軌道の上（左側）に置く。月が窓の前を通るのは、ひと回り（16秒）に1回
// ======================================================================
const EARTH = {
  build(a) {
    const s = a.scene;
    const moon = a.features.moon;
    const orbR = moon ? moon.radius : 15 * TILE;
    const ang = Math.PI + 0.32; // 月の軌道の、左の少し上
    a.win = { x: snap(a.rcx + Math.cos(ang) * orbR), y: snap(a.rcy + Math.sin(ang) * orbR), w: 64, h: 80, ang };
    const W = a.win;
    // 窓（壁の奥。地形より下）
    const g = a.graphics(-4.2);
    const x0 = W.x - W.w / 2;
    const y0 = W.y - W.h / 2;
    g.fillStyle(0xfff0c8, 1).fillRect(x0, y0, W.w, W.h); // 午後の空
    g.fillStyle(0xffe6a8, 1).fillRect(x0, y0 + W.h * 0.55, W.w, W.h * 0.45);
    g.fillStyle(0xd8c08a, 1).fillRect(x0, y0 + W.h - 12, W.w, 4).fillRect(x0 + 10, y0 + W.h - 18, 18, 6); // 遠くの家なみ
    g.fillStyle(0x6a4a2a, 1).fillRect(x0 - 4, y0 - 4, W.w + 8, 4).fillRect(x0 - 4, y0 + W.h, W.w + 8, 6); // 枠
    g.fillRect(x0 - 4, y0, 4, W.h).fillRect(x0 + W.w, y0, 4, W.h);
    g.fillRect(x0 + W.w / 2 - 2, y0, 4, W.h).fillRect(x0, y0 + W.h / 2 - 2, W.w, 4); // 桟
    // 光の筋：窓から右下へ。床に当たるまで（4pxの横の帯で、段々に）
    const dir = { x: 0.62, y: 1 };
    let end = W.y + W.h / 2;
    for (let y = end; y < a.rcy + a.R; y += 4) {
      const cx = W.x + (y - (W.y + W.h / 2)) * dir.x;
      if (a.solidAt(cx, y + 2) || !a.inCircle(cx, y, TILE)) {
        end = y;
        break;
      }
      end = y;
    }
    W.floorY = end;
    W.floorX = W.x + (end - (W.y + W.h / 2)) * dir.x;
    W.dir = dir;
    a.beam = a.graphics(0.5, { mask: true }); // 地形の上（家具が照らされる）、プレイヤー・物より下
    const bg = a.beam;
    const top = W.y - W.h / 2;
    for (let y = top; y < end; y += 4) {
      const sh = (y - (W.y + W.h / 2)) * dir.x;
      const k = y < W.y + W.h / 2 ? 0 : (y - W.y) / (end - W.y);
      bg.fillStyle(0xffd890, 0.12 - 0.04 * k).fillRect(snap(W.x - W.w / 2 + Math.max(0, sh)), y, W.w, 4);
      bg.fillStyle(0xfff0c0, 0.07 - 0.02 * k).fillRect(snap(W.x - W.w / 4 + Math.max(0, sh)), y, W.w / 2, 4);
    }
    // 部屋のすみ（円のふちの近く）を、段々に少し暗く。地形の上・プレイヤーより下
    const corner = a.graphics(0.6, { mask: true });
    for (let k = 0; k < 3; k++) {
      corner.lineStyle(TILE * 1.5, 0x000008, 0.06 + k * 0.035);
      corner.strokeCircle(a.rcx, a.rcy, a.R - TILE * (4.5 - k * 1.5));
    }
    // ほこり（光の中だけ）：u は光の幅の中の位置（0〜1）、v は光の長さの中の位置（0〜1）
    a.dust = Array.from({ length: a.cfg.particles.dust }, () => ({ u: Math.random(), v: Math.random(), vx: 0, vy: 0, ph: Math.random() * 6.28 }));
    a.dustG = a.graphics(10.4, { mask: true });
    a.curtainG = a.graphics(-4.1);
    a.curtain = { bend: 0, bendV: 0 };
    a.shadowG = a.graphics(0.55, { mask: true });
    a.dim = 0;
    a.tickLoop = 0;
  },

  beamPoint(a, u, v) {
    const W = a.win;
    const yTop = W.y - W.h / 2;
    const y = yTop + v * (W.floorY - yTop);
    const sh = Math.max(0, (y - (W.y + W.h / 2)) * W.dir.x);
    return [W.x - W.w / 2 + sh + u * W.w, y];
  },

  update(a, time, dt, p, view) {
    const W = a.win;
    // C. 月が窓の前を通る：光が少し暗く、床に丸い影
    const m = a.features.moon?.sprite;
    let pass = 0;
    if (m) {
      const dx = m.x - W.x;
      const dy = m.y - W.y;
      if (Math.abs(dy) < W.h * 0.7 && Math.abs(dx) < W.w * 1.2) pass = 1 - Math.abs(dx) / (W.w * 1.2);
    }
    // 床に当たった所（明るい帯）。月が窓の前にいると、その上を丸い影が横切る
    const sg = a.shadowG;
    sg.clear();
    const px0 = snap(W.floorX - W.w / 2 - 8);
    sg.fillStyle(0xffe0a0, 0.2 * (1 - a.dim * 0.6)).fillRect(px0, W.floorY - 2, W.w + 24, 4);
    sg.fillStyle(0xffe0a0, 0.1 * (1 - a.dim * 0.6)).fillRect(px0 + 4, W.floorY - 6, W.w + 16, 4);
    if (pass > 0 && m) {
      // 窓の前の月の位置を、光の向きに床まで落とす（月が窓を横切ると、影も床の帯を横切る）
      const sx = W.floorX + (m.x - W.x) * 1.2;
      const k = Math.min(1, pass * 2);
      sg.fillStyle(0x140a04, 0.45 * k).fillRect(snap(sx - 12), W.floorY - 6, 24, 8);
      sg.fillStyle(0x140a04, 0.25 * k).fillRect(snap(sx - 18), W.floorY - 4, 36, 4);
    }
    a.dim += (pass * 0.35 - a.dim) * Math.min(1, dt * 6);
    a.beam.setAlpha(1 - a.dim);
    // ほこり：ゆっくり漂って、光の中で光る。プレイヤーが通ると、ふわっと渦をまく
    const g = a.dustG;
    g.clear();
    const len = W.floorY - (W.y - W.h / 2);
    const pv = Math.hypot(p.body.velocity.x, p.body.velocity.y);
    for (const d of a.dust) {
      d.v += (0.008 + Math.sin(time / 2300 + d.ph) * 0.006) * dt;
      d.u += Math.sin(time / 1700 + d.ph) * 0.02 * dt;
      const [x, y] = EARTH.beamPoint(a, d.u, d.v);
      const dx = x - p.x;
      const dy = y - (p.y - 14);
      const dd = Math.hypot(dx, dy);
      if (dd < 40 && pv > 20) {
        // 渦：離れる向きと、回る向き
        d.vx += ((dx / dd) * 30 - (dy / dd) * 40) * dt * 3;
        d.vy += ((dy / dd) * 30 + (dx / dd) * 40) * dt * 3;
      }
      d.u += (d.vx * dt) / W.w;
      d.v += (d.vy * dt) / len;
      d.vx *= 1 - dt * 1.5;
      d.vy *= 1 - dt * 1.5;
      if (d.v > 1 || d.v < 0 || d.u < -0.1 || d.u > 1.1) {
        d.u = Math.random();
        d.v = Math.random() * 0.2;
        d.vx = d.vy = 0;
      }
      const tw = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(time / 380 + d.ph * 3));
      g.fillStyle(0xfff4d8, tw * (1 - a.dim)).fillRect(snap(x), snap(y), Math.sin(d.ph * 7) > 0.6 ? 2 : 1, Math.sin(d.ph * 7) > 0.6 ? 2 : 1);
    }
    // B. カーテン：そばを通るとゆれる
    const c = a.curtain;
    const near = Math.abs(p.x - W.x) < W.w && Math.abs(p.y - 14 - W.y) < W.h;
    if (near && Math.abs(p.body.velocity.x) > 20) {
      c.bendV += Math.sign(p.body.velocity.x) * 6 * dt * 10;
    }
    c.bendV += (-c.bend * 12 - c.bendV * 2.2) * dt;
    c.bend += c.bendV * dt;
    const cg = a.curtainG;
    cg.clear();
    for (const side of [-1, 1]) {
      const bx = W.x + side * (W.w / 2 + 2);
      for (let k = 0; k < 10; k++) {
        const yy = W.y - W.h / 2 - 6 + k * 9;
        const sway = Math.round(c.bend * (k / 10) ** 1.5 * 8 + Math.sin(time / 1500 + k * 0.4 + side) * (k / 10));
        cg.fillStyle(k % 2 ? 0xb85a4a : 0xc86a58, 1).fillRect(bx - 5 + sway, yy, 10, 9);
      }
    }
    // D. 時計のこち、こち（1秒ごと。部屋の中にいるあいだ）。遠くの鳥・車
    if (a.inCircle(p.x, p.y, 0)) {
      a.every('tick', time, [1000, 1000], () => Sound.play('tick'));
      a.every('birds', time, [14000, 26000], () => Sound.play('birds', { vol: 0.35 }));
      a.every('car', time, [24000, 42000], () => Sound.play('distantCar'));
    }
  },
};

const ROOMS = { earth: EARTH };
