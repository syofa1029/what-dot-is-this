import Phaser from 'phaser';
import { TILE } from '../config/planets.js';
import { ROOM_TEMPERATURE, AMBIENCE } from '../config/atmosphere.js';
import { Sound } from '../systems/Sound.js';
import { T } from '../systems/CircleMap.js';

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
    // A. 温度の色（部屋の円の中だけ。ごく薄く）。プレイヤーや玉より上、字幕・メッセージ（900〜）より下。
    // tintDepth：霧の部屋は霧（9.6）より下（霧の上に重ねると、霧の中に部屋の円の形が浮いてしまう）
    const T = ROOM_TEMPERATURE[planet.id];
    if (T) {
      const g = this.graphics(this.cfg.tintDepth ?? 11.5);
      g.fillStyle(T.color, T.alpha).fillCircle(this.rcx, this.rcy, this.R);
      g.setMask(this.roomMask);
    }
    this.room = ROOMS[planet.id];
    this.room.build(this);
    // 部屋をやり直す（場面ごと作り直す）ときは destroy が呼ばれないので、鳴り続ける音だけはここで止める
    this.onShutdown = () => this.stopLoops();
    scene.events.once('shutdown', this.onShutdown);
  }

  stopLoops() {
    for (const h of this.loops) h.stop(0.3);
    this.loops = [];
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
    this.scene.events.off('shutdown', this.onShutdown);
    this.stopLoops();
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


// ======================================================================
// 1-2. 灰色の部屋（水星）。明暗の切り替えはこの部屋の仕掛けなので、暗さは足さない（暗いときの見え方も変えない）
//   A：明るいとき：片側（右）から強い白い光（大きな光の段々。光源は見せない）と、床の上のかげろう（ゆらぐ線）。
//      暗いとき：冷たい青をうっすら重ね、空に星（岩のマスと、暗いと消える足場のまわり1マスには置かない。足場の形が星で浮かないように）
//   B：歩くと灰色の砂が舞うが、ふわっと漂わずに、まっすぐ落ちる（空気がない星なので）
//   C：明るさが切り替わる瞬間に、床や岩が「ぱきっ」と小さく鳴る（熱くなる・冷える）
//   D：ほぼ無音。切り替わるときだけ、低いうなり
// ======================================================================
const MERCURY = {
  build(a) {
    a.sunG = a.graphics(0.5, { mask: true }); // 地形の上・プレイヤーより下
    a.heatG = a.graphics(0.52, { mask: true });
    a.coldG = a.graphics(9.55, { mask: true }); // 暗さの幕（9.5）の上
    a.starG = a.graphics(9.56, { mask: true });
    a.sandG = a.graphics(10.4);
    a.coldG.fillStyle(0x2a4aa0, 0.1).fillCircle(a.rcx, a.rcy, a.R);
    a.coldG.setAlpha(0);
    // 右から差す光：右へ行くほど強い、縦の段（光源は見せない）
    for (let k = 0; k < 6; k++) {
      const x0 = a.rcx + a.R * (0.05 + k * 0.17);
      a.sunG.fillStyle(0xffffff, 0.025 + k * 0.022).fillRect(snap(x0), a.rcy - a.R, a.R, a.R * 2);
    }
    // 星：空いているマスだけ。暗いと消える足場（darkCells）のまわり1マスには置かない
    const near = new Set();
    for (const [c, r] of a.cm.darkCells ?? []) for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) near.add(`${c + dc},${r + dr}`);
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    a.stars = [];
    for (let i = 0; i < 400 && a.stars.length < a.cfg.particles.stars; i++) {
      const x = a.rcx + (rnd() * 2 - 1) * a.R;
      const y = a.rcy + (rnd() * 2 - 1) * a.R;
      const c = a.layer.worldToTileX(x);
      const r = a.layer.worldToTileY(y);
      if (!a.inCircle(x, y, TILE * 2) || a.solidAt(x, y) || near.has(`${c},${r}`)) continue;
      a.stars.push({ x: snap(x), y: snap(y), ph: rnd() * 6.28, big: rnd() < 0.2 });
    }
    a.sand = [];
    a.lastPhase = null;
    a.sun = 1;
  },

  update(a, time, dt, p, view) {
    const ph = a.features.darkPhase ?? 'light';
    const inRoom = a.inCircle(p.x, p.y, 0);
    // A. 明るいときは右からの光とかげろう、暗いときは冷たい青と星
    const wantSun = ph === 'light' ? 1 : ph === 'warn' ? 0.5 : 0;
    a.sun += (wantSun - a.sun) * Math.min(1, dt * 8);
    a.sunG.setAlpha(a.sun);
    a.coldG.setAlpha(1 - a.sun);
    const hg = a.heatG;
    hg.clear();
    if (a.sun > 0.05) {
      for (const [x, y] of a.floorTops(view, 2)) {
        for (let k = 0; k < 2; k++) {
          const yy = y - 5 - k * 5;
          const off = Math.round(Math.sin(time / 180 + x * 0.09 + k * 2) * 2);
          hg.fillStyle(0xffffff, 0.16 * a.sun * (1 - k * 0.4)).fillRect(x + 2 + off, yy, 6, 1).fillRect(x + 9 - off, yy + 1, 5, 1);
        }
      }
    }
    const sg = a.starG;
    sg.clear();
    if (a.sun < 0.95) {
      for (const st of a.stars) {
        const tw = 0.45 + 0.45 * (0.5 + 0.5 * Math.sin(time / 600 + st.ph));
        sg.fillStyle(0xe8f0ff, tw * (1 - a.sun)).fillRect(st.x, st.y, st.big ? 2 : 1, st.big ? 2 : 1);
      }
    }
    // C・D. 切り替わる瞬間：ぱきっ（2〜3回、少しずらして）と、低いうなり
    if (a.lastPhase && ph !== a.lastPhase && ph !== 'warn' && inRoom) {
      Sound.play('lowHum');
      const n = 2 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) a.scene.time.delayedCall(120 + i * (180 + Math.random() * 260), () => Sound.play('ping'));
    }
    a.lastPhase = ph;
    // B. 歩くと砂が舞って、まっすぐ落ちる（漂わない）
    const moving = p.body.blocked.down && Math.abs(p.body.velocity.x) > 30;
    if (moving && !a.paused()) {
      a.every('sand', time, [70, 110], () => {
        if (a.sand.length >= a.cfg.particles.sand) return;
        const side = -Math.sign(p.body.velocity.x);
        a.sand.push({ x: p.x + side * 3, y: p.body.bottom - 2, vx: side * (8 + Math.random() * 16), vy: -(40 + Math.random() * 50), life: 0.9 });
      });
    }
    const g = a.sandG;
    g.clear();
    a.sand = a.sand.filter((d) => {
      d.life -= dt;
      d.vy += 420 * dt; // 重さだけで落ちる（空気の抵抗がないので、横の速さは変わらない）
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life <= 0 || (d.vy > 0 && a.solidAt(d.x, d.y + 1))) return false;
      g.fillStyle(0x9a968e, 0.9).fillRect(snap(d.x), snap(d.y), 2, 2);
      return true;
    });
  },
};

// ======================================================================
// 1-3. 赤錆の部屋（火星）。砂嵐・横風・敵は変えない（砂嵐の赤いもやと砂の筋も今のまま）
//   A：低い所に、赤い細かい砂がいつも薄く漂う（砂嵐のときは風の向きへ流れる）
//   B：床に足あとが残って、ゆっくり消える。小さなつむじ風（砂を巻き上げる渦。当たり判定なし）が、ときどき床を横切る（凪のときだけ）
//   C：いちばん奥の背景の地平線が、ほんのり青い（火星の夕焼けは青い。言葉では言わない）
//   D：細い風の音。砂嵐の予告が始まると、砂がさらさら鳴る
// ======================================================================
const MARS = {
  build(a) {
    // C. 奥の地平線（地形より下、背景の円の上）：遠い丘の影と、そのすぐ上の淡い青
    const g = a.graphics(-4.6, { mask: true });
    const hy = a.rcy + a.R * 0.38;
    // 地平線のすぐ上だけ、淡い青（下から上へ薄く。2pxの段）
    for (let k = 0; k < 4; k++) g.fillStyle(0xa8c8f4, 0.03 + k * 0.025).fillRect(a.rcx - a.R, hy - 16 + k * 4, a.R * 2, 4);
    // 遠い丘（背景より少し暗いだけ。ふちがぎざぎざ）
    let h = 0;
    for (let x = a.rcx - a.R; x < a.rcx + a.R; x += 8) {
      h = Phaser.Math.Clamp(h + (Math.sin(x * 0.037) + Math.sin(x * 0.011)) * 2, -8, 10);
      g.fillStyle(0x4a1608, 0.22).fillRect(x, snap(hy + h), 8, a.rcy + a.R - hy);
    }
    a.hazeG = a.graphics(0.4, { mask: true });
    a.haze = Array.from({ length: a.cfg.particles.haze }, () => ({ x: a.rcx + (Math.random() * 2 - 1) * a.R, y: a.rcy + Math.random() * a.R * 0.9, ph: Math.random() * 6.28 }));
    a.stepG = a.graphics(0.3);
    a.steps = [];
    a.lastStepX = null;
    a.devilG = a.graphics(9);
    a.devil = null;
    a.lastStorm = 0;
    a.loop('roomAir', { f: 1900, q: 2.2, max: 0.022, lfo: 0.13 });
  },

  update(a, time, dt, p, view) {
    const storm = a.features.stormStrength ?? 0;
    const dir = a.features.windDir ?? 1;
    // A. 低い所の赤い砂
    const hg = a.hazeG;
    hg.clear();
    for (const d of a.haze) {
      d.x += (Math.sin(time / 2600 + d.ph) * 6 + dir * storm * 260) * dt;
      d.y += Math.sin(time / 1900 + d.ph * 2) * 3 * dt;
      if (d.x > a.rcx + a.R) d.x -= a.R * 2;
      if (d.x < a.rcx - a.R) d.x += a.R * 2;
      if (d.x < view.x - 8 || d.x > view.right + 8 || d.y < view.y || d.y > view.bottom) continue;
      if (!a.inCircle(d.x, d.y, TILE) || a.solidAt(d.x, d.y)) continue;
      hg.fillStyle(0xd86a3a, 0.28 + 0.2 * Math.sin(time / 700 + d.ph)).fillRect(snap(d.x), snap(d.y), 2, 1);
    }
    // B. 足あと：床を歩くと、12pxごとに残る（6秒でゆっくり消える）
    if (p.body.blocked.down && Math.abs(p.body.velocity.x) > 20) {
      if (a.lastStepX === null || Math.abs(p.x - a.lastStepX) >= 12) {
        a.lastStepX = p.x;
        if (a.steps.length >= a.cfg.particles.steps) a.steps.shift();
        a.steps.push({ x: snap(p.x + (a.steps.length % 2 ? 2 : -2)), y: Math.round(p.body.bottom), t: time });
      }
    } else if (!p.body.blocked.down) a.lastStepX = null;
    const sg = a.stepG;
    sg.clear();
    a.steps = a.steps.filter((st) => {
      const k = 1 - (time - st.t) / 6000 - storm * 0.5; // 砂嵐のあいだは早く消える
      if (k <= 0) return false;
      sg.fillStyle(0x7a2a12, 0.7 * k).fillRect(st.x - 2, st.y, 4, 2); // 床の上の面に、くぼんだ跡
      return true;
    });
    // B. つむじ風（凪のときだけ。10〜18秒おき。画面の中の床の上を、ゆっくり横切る）
    if (storm === 0 && !a.devil && a.inCircle(p.x, p.y, 0)) {
      a.every('devil', time, [10000, 18000], () => {
        const tops = a.floorTops(view, 1).filter(([x]) => Math.abs(x - p.x) > 90);
        // 平らな床が少し続く所（左右のマスも床）
        const flat = tops.filter(([x, y]) => tops.some(([x2, y2]) => x2 === x + TILE && y2 === y) && tops.some(([x2, y2]) => x2 === x - TILE && y2 === y));
        if (!flat.length) return;
        const [x, y] = flat[Math.floor(Math.random() * flat.length)];
        a.devil = { x: x + TILE / 2, y, t0: time, vx: (Math.random() < 0.5 ? -1 : 1) * 26 };
      }, 5000);
    }
    const dg = a.devilG;
    dg.clear();
    if (a.devil) {
      const D = a.devil;
      const u = (time - D.t0) / 4000;
      if (u >= 1 || storm > 0) a.devil = null;
      else {
        const nx = D.x + D.vx * dt;
        // 床が続くあいだだけ進む（端で止まる）
        if (a.solidAt(nx, D.y + 4) && !a.solidAt(nx, D.y - 4)) D.x = nx;
        const fade = Math.min(1, u * 5, (1 - u) * 4);
        const n = a.cfg.particles.devil;
        for (let i = 0; i < n; i++) {
          const k = i / n;
          const hgt = k * 38;
          const ang = time / 120 + i * 1.7;
          const rr = 3 + k * 9;
          const x = D.x + Math.cos(ang) * rr;
          const y = D.y - hgt;
          if (a.solidAt(x, y)) continue;
          dg.fillStyle(0xe08a5a, (0.75 - k * 0.4) * fade).fillRect(snap(x), snap(y), 2, 2);
        }
      }
    }
    // D. 砂嵐の予告が始まったら、砂がさらさら鳴る
    if (a.lastStorm === 0 && storm > 0 && storm < 1 && a.inCircle(p.x, p.y, 0)) Sound.play('sandHiss');
    a.lastStorm = storm;
  },
};

// ======================================================================
// 1-4. 霧の部屋（金星）。霧の円（見える範囲）はこの部屋の仕掛けなので、見える範囲は変えない。鏡ゾーンにも手を入れない
//   どれも霧の上（画面に貼りついた霧の絵 9.6 の上）に、ごく薄く描く。見えている円の中には、薄いかげろうしか描かない
//   A：見えている円の中に、ゆらぐ熱のかげろう（薄い横の線が、ゆらぎながら上へ）
//   B：動くと、まわりの霧がうずを巻いて流れる（霧の円のふちより外側に、少し明るい霧の筋。動いた向きと反対へ流れる）
//   C：霧の上のほうから細い雨の筋が降ってくるが、下まで届く前に消える（金星の雨は、地面に届く前に蒸発する）。
//      ときどき、霧の奥が遠い雷でかすかに光る（ごく弱く。霧の上に薄い光を重ねるだけで、霧の奥は見えない）
//   D：低い熱のうなり。遠い雷（小さく）
// ======================================================================
const VENUS = {
  build(a) {
    a.fogR = (a.features.stage?.fog?.radius ?? 7.5) * TILE; // 霧の円の半径（RoomFeatures の ensureFogTexture と同じ）
    a.heatG = a.graphics(9.62, { screen: true });
    a.flashG = a.graphics(9.63, { screen: true });
    a.wispG = a.graphics(9.64, { screen: true });
    a.rainG = a.graphics(9.65, { screen: true });
    a.wisps = Array.from({ length: a.cfg.particles.wisps }, (_, i) => ({ ang: (i / a.cfg.particles.wisps) * 6.28, r: 1.05 + Math.random() * 0.35, len: 0.25 + Math.random() * 0.3, ph: Math.random() * 6.28 }));
    a.rain = Array.from({ length: a.cfg.particles.rain }, () => ({ x: Math.random() * 960, y: Math.random() * 200 - 60, v: 220 + Math.random() * 120, die: 110 + Math.random() * 110 }));
    a.heat = Array.from({ length: a.cfg.particles.heat }, () => ({ dx: (Math.random() * 2 - 1) * 0.6, dy: Math.random() * 1.2 - 0.6, ph: Math.random() * 6.28 }));
    a.swirl = 0;
    a.flash = null;
    a.loop('roomAir', { f: 170, q: 0.7, hum: 46, max: 0.03, lfo: 0.06 });
  },

  update(a, time, dt, p, view) {
    const fog = a.features.fog;
    const on = fog ? fog.alpha : 0; // 部屋の中（霧が出ている）ほど 1
    const cam = a.scene.cameras.main;
    const px = p.x - cam.scrollX;
    const py = p.y - 14 - cam.scrollY;
    const R = a.fogR;
    // A. 見えている円の中の、熱のかげろう
    const hg = a.heatG;
    hg.clear();
    for (const h of a.heat) {
      const rise = ((time / 4200 + h.ph) % 1) * 1.2;
      const x = px + h.dx * R;
      const y = py + (h.dy + 0.6 - rise) * R * 0.9;
      if (Math.hypot(x - px, y - py) > R * 0.62) continue;
      const w = Math.round(Math.sin(time / 260 + h.ph * 3) * 3);
      hg.fillStyle(0xfff0c8, 0.09 * on).fillRect(snap(x - 10 + w), snap(y), 12, 1).fillRect(snap(x + 2 - w), snap(y) + 1, 10, 1);
    }
    // B. 動くと霧がうずを巻く：ふちの外の筋が、回りながら、動いた向きと反対へ流れる
    const vx = p.body.velocity.x;
    a.swirl += ((Math.abs(vx) > 20 ? -Math.sign(vx) : 0) - a.swirl) * Math.min(1, dt * 2.5);
    const wg = a.wispG;
    wg.clear();
    for (const w of a.wisps) {
      w.ang += (0.12 + a.swirl * 0.9) * dt;
      const r = R * (w.r + 0.05 * Math.sin(time / 900 + w.ph));
      for (let k = 0; k < 6; k++) {
        const an = w.ang + (k / 6) * w.len * (a.swirl >= 0 ? -1 : 1);
        const x = px + Math.cos(an) * r + a.swirl * k * 3;
        const y = py + Math.sin(an) * r * 0.9;
        wg.fillStyle(0xf4e4a0, (0.22 + 0.18 * Math.abs(a.swirl)) * on * (1 - k / 7)).fillRect(snap(x), snap(y), 6, 2);
      }
    }
    // C. 上から細い雨の筋。下まで届く前に消える
    const rg = a.rainG;
    rg.clear();
    for (const d of a.rain) {
      d.y += d.v * dt;
      if (d.y > d.die) {
        d.y = -20 - Math.random() * 60;
        d.x = Math.random() * 960;
      }
      if (d.y < 0) continue;
      const fade = Math.max(0, 1 - d.y / d.die);
      // 円の中には描かない（見える範囲を変えない）
      if (Math.hypot(d.x - px, d.y - py) < R * 1.2) continue;
      rg.fillStyle(0xfff4d0, 0.32 * fade * on).fillRect(snap(d.x), snap(d.y), 1, 8);
    }
    // C. 遠い雷：霧の奥がかすかに光る（15〜30秒おき。2回ちらっと）。音は少し遅れて小さく
    if (on > 0.9) {
      a.every('flash', time, [15000, 30000], () => {
        a.flash = { t0: time, x: 120 + Math.random() * 720, y: 60 + Math.random() * 200 };
        a.scene.time.delayedCall(1400 + Math.random() * 900, () => Sound.play('farThunder'));
      }, 8000);
    }
    const fg = a.flashG;
    fg.clear();
    if (a.flash) {
      const t = time - a.flash.t0;
      const k = t < 90 ? 1 : t < 180 ? 0 : t < 260 ? 0.6 : 0;
      if (t > 300) a.flash = null;
      else if (k > 0) for (let i = 0; i < 3; i++) fg.fillStyle(0xffffff, 0.05 * k).fillRect(snap(a.flash.x - 160 + i * 40), snap(a.flash.y - 70 + i * 20), 320 - i * 80, 140 - i * 40);
    }
  },
};

// ======================================================================
// 1-5. 輪の部屋（土星）。水位・鉄球・板・門・格子・縄ばしご・留め金の仕掛けには手を入れない（見え方も変えない）
//   A：空の大きな輪が、細かい氷の粒できらきら光る（輪の弧の上を、ゆっくり回る。地形より奥）
//   B：水に入る・出る、鉄球が水の中を動くと、水面に波紋と小さなしぶき。水位が高いとき、水面の光のゆらぎが水ぎわの壁に映る
//   C：空の上のほうに、うっすら六角形の模様（土星の北極の六角形の雲。見えるか見えないかくらい）
//   D：遠くの水の音（水に近いほど少し大きい）。水車が回っているあいだの、きしむ音
// ======================================================================
const SATURN = {
  build(a) {
    a.ringC = { x: a.rcx, y: a.rcy - 560 }; // RoomFeatures の drawSkyRings と同じ輪
    a.sparkG = a.graphics(-4.75, { mask: true });
    // C. 六角形（輪のあいだの空。線はごく薄く）
    const hx = a.graphics(-4.78, { mask: true });
    const HR = 300;
    const cy = a.rcy - 520;
    // 細い線だと図形に見えるので、太い薄い帯（雲の帯）にする
    for (let k = 0; k < 1; k++) {
      hx.lineStyle(20, 0xe8dcb0, 0.022);
      const pts = Array.from({ length: 7 }, (_, i) => ({ x: snap(a.rcx + Math.cos((i / 6) * Math.PI * 2) * HR), y: snap(cy + Math.sin((i / 6) * Math.PI * 2) * HR * 0.42) }));
      hx.strokePoints(pts, false);
    }
    a.waterG = a.graphics(10.65);
    a.causticG = a.graphics(0.5);
    a.ripples = [];
    a.drops = [];
    a.wasWater = false;
    a.waterTop0 = a.features.waters.map((w) => w.top);
    a.ballAt = new Map();
    a.waterLoop = a.loop('roomAir', { f: 520, q: 0.5, max: 0.03, lfo: 0.2 });
  },

  splashAt(a, x, y, big) {
    if (a.ripples.length < a.cfg.particles.ripples) a.ripples.push({ x, y, t: 0 });
    if (big) for (let i = 0; i < 4 && a.drops.length < a.cfg.particles.drops; i++) a.drops.push({ x, y, vx: (Math.random() - 0.5) * 60, vy: -(60 + Math.random() * 60), life: 0.6 });
    Sound.play('ripple');
  },

  waterAt(a, x) {
    return a.features.waters.find((w) => x >= w.x0 && x < w.x1) ?? null;
  },

  update(a, time, dt, p, view) {
    // A. 輪のきらめき：画面に見えている輪の弧の上に、決まった間（約48px）で氷の粒を並べ、ゆっくり回しながら、
    // ときどききらっと光らせる（同時に光るのは sparks 個まで）
    const sg = a.sparkG;
    sg.clear();
    let shown = 0;
    for (let i = 0; i < 6 && shown < a.cfg.particles.sparks; i++) {
      const rx = (4200 + i * 420) / 2;
      const ry = (520 + i * 60) / 2;
      const step = 48 / rx;
      const rot = (time / 1000) * 0.0025 * (i % 2 ? 1 : 0.8); // ゆっくり回る
      for (let k = 0; k * step < Math.PI && shown < a.cfg.particles.sparks; k++) {
        const t = k * step + (rot % step);
        const x = a.ringC.x + Math.cos(t) * rx;
        if (x < view.x - 4 || x > view.right + 4) continue;
        const y = a.ringC.y + Math.sin(t) * ry + ((k * 7 + i * 3) % 5) * 2 - 4;
        if (y < view.y - 4 || y > view.bottom + 4) continue;
        const h = Math.sin(k * 12.9898 + i * 78.233) * 43758.5453;
        const tw = Math.sin(time / 420 + (h - Math.floor(h)) * 40);
        if (tw < 0.55) continue;
        const al = (tw - 0.55) / 0.45;
        shown++;
        sg.fillStyle(0xfff8e0, 0.85 * al).fillRect(snap(x), snap(y) - 2, 1, 5).fillRect(snap(x) - 2, snap(y), 5, 1);
      }
    }
    // B. 水に入る・出る：波紋としぶき
    const inW = !!p.water;
    if (inW !== a.wasWater) {
      const w = SATURN.waterAt(a, p.x);
      if (w) SATURN.splashAt(a, p.x, w.top, true);
    }
    a.wasWater = inW;
    // 鉄球が水面のそばを動く：波紋（0.4秒おき）
    for (const b of a.features.puzzle?.balls ?? []) {
      const sp = b.sprite;
      if (!sp?.active) continue;
      const w = SATURN.waterAt(a, sp.x);
      const last = a.ballAt.get(b) ?? { x: sp.x, t: 0 };
      const moved = Math.abs(sp.x - last.x) > 6;
      if (w && moved && Math.abs(sp.y - w.top) < 24 && time - last.t > 400) {
        SATURN.splashAt(a, sp.x, w.top, false);
        a.ballAt.set(b, { x: sp.x, t: time });
      } else if (!a.ballAt.has(b) || moved) a.ballAt.set(b, { x: sp.x, t: last.t });
    }
    const g = a.waterG;
    g.clear();
    a.ripples = a.ripples.filter((r) => {
      r.t += dt;
      if (r.t > 0.9) return false;
      const rr = 4 + r.t * 30;
      const al = 0.7 * (1 - r.t / 0.9);
      g.fillStyle(0xe0f0ff, al).fillRect(snap(r.x - rr), r.y - 1, 6, 1).fillRect(snap(r.x + rr - 6), r.y - 1, 6, 1);
      if (r.t > 0.15) g.fillStyle(0xe0f0ff, al * 0.6).fillRect(snap(r.x - rr * 0.6), r.y + 1, 4, 1).fillRect(snap(r.x + rr * 0.6 - 4), r.y + 1, 4, 1);
      return true;
    });
    a.drops = a.drops.filter((d) => {
      d.life -= dt;
      d.vy += 300 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life <= 0) return false;
      g.fillStyle(0xd8ecff, 0.85).fillRect(snap(d.x), snap(d.y), 2, 2);
      return true;
    });
    // B. 水位が高いとき：水ぎわの壁に、水面の光のゆらぎ
    const cg = a.causticG;
    cg.clear();
    a.features.waters.forEach((w, i) => {
      if (w.top >= a.waterTop0[i] - 8) return; // 上がっていない
      if (w.x1 < view.x || w.x0 > view.right || w.top < view.y - 60 || w.top > view.bottom + 60) return;
      const L = a.layer;
      const c0 = L.worldToTileX(Math.max(view.x, w.x0 - 48));
      const c1 = L.worldToTileX(Math.min(view.right, w.x1 + 48));
      const r0 = L.worldToTileY(w.top - 56);
      const r1 = L.worldToTileY(w.top - 1);
      for (let c = c0; c <= c1; c++)
        for (let r = r0; r <= r1; r++) {
          const t = L.getTileAt(c, r);
          if (!t?.collides) continue;
          const x = L.tileToWorldX(c);
          const y = L.tileToWorldY(r);
          for (let k = 0; k < 2; k++) {
            const off = Math.round(Math.sin(time / 420 + x * 0.05 + y * 0.03 + k * 2.3) * 4);
            cg.fillStyle(0xd8f0ff, 0.16 + 0.08 * Math.sin(time / 300 + c + k)).fillRect(x + 3 + off, y + 4 + k * 7, 8, 1);
          }
        }
    });
    // D. 水の音（いちばん近い水に近いほど大きい）。水車が回っているあいだのきしみ
    let dmin = Infinity;
    for (const w of a.features.waters) {
      const dx = p.x < w.x0 ? w.x0 - p.x : p.x > w.x1 ? p.x - w.x1 : 0;
      dmin = Math.min(dmin, Math.hypot(dx, p.y - w.top));
    }
    a.waterLoop.setLevel(Phaser.Math.Clamp(1 - dmin / 900, 0.15, 1));
    const wh = a.features.puzzle?.wheel;
    if (wh?.turning && Math.abs(wh.cx - p.x) < 600) a.every('creak', time, [1100, 1700], () => Sound.play('wheelCreak'));
  },
};

// ======================================================================
// 1-6. 嵐の部屋（木星）。風・雷・大赤斑・衛星の足場・重い重力は変えない。雷の予告（光の柱）は今のまま、いちばん奥の雲より手前
//   A：空（画面の上のほう）に、しま模様の雲の層を4本。となり合うしまは反対向きに流れる（木星の帯は本当に交互に流れている）。
//      いちばん奥（地形・雷の予告・風の筋より下）に、薄く
//   B：風の中では、プレイヤーのまわりを風の筋が回りこむように流れる
//   C：明るい雲の帯の上を、小さな黒い丸がとてもゆっくり横切っていく（衛星の影が雲に落ちる「影の通過」。説明なし。目立たせない）
//   D：低い嵐のうなり。遠い雷（ごく小さく）
// 衛星の足場に乗ると少し沈む、はやめた（足場は物理で動いているので、見た目だけ沈めることができない）
// ======================================================================
const JUPITER = {
  build(a) {
    a.bandG = a.graphics(-4.85, { screen: true, mask: true });
    // 帯：画面の y（上のほう）、高さ、色、流れる速さ（px/秒。となりと反対向き）
    a.bands = [
      { y: 40, h: 26, c: 0xe8c890, a: 0.1, v: 9 },
      { y: 78, h: 34, c: 0xf4e4c0, a: 0.13, v: -7, bright: true },
      { y: 124, h: 22, c: 0xb87a48, a: 0.11, v: 11 },
      { y: 160, h: 30, c: 0xe0b888, a: 0.08, v: -6 },
    ];
    a.transitX = 260; // 影の通過（画面の x。ゆっくり右へ）
    a.windG = a.graphics(10.45);
    a.gusts = Array.from({ length: a.cfg.particles.gusts }, () => ({ u: Math.random(), off: (Math.random() * 2 - 1) * 22, ph: Math.random() * 6.28 }));
    a.loop('roomAir', { f: 130, q: 0.6, hum: 38, max: 0.035, lfo: 0.05 });
  },

  update(a, time, dt, p, view) {
    const cam = a.scene.cameras.main;
    const g = a.bandG;
    g.clear();
    // 少しだけ奥行き（カメラの0.1倍で上下する）
    const py = -((cam.scrollY * 0.1) % 40);
    for (const B of a.bands) {
      const shift = ((time / 1000) * B.v + cam.scrollX * 0.08) % 960;
      for (let x = 0; x < 960; x += 8) {
        const wx = x - shift;
        const top = Math.round(B.y + py + Math.sin(wx * 0.012) * 3 + Math.sin(wx * 0.031) * 2);
        const bot = Math.round(B.y + py + B.h + Math.sin(wx * 0.017 + 1) * 3);
        g.fillStyle(B.c, B.a).fillRect(x, snap(top), 8, Math.max(2, snap(bot - top)));
        // 帯のなかの細い筋（流れが見えるように）
        if ((Math.floor(wx / 8) & 7) === 0) g.fillStyle(B.c, B.a * 0.8).fillRect(x, snap(top + B.h * 0.4), 16, 2);
      }
    }
    // C. 影の通過：明るい帯の上の小さな黒い丸（約3px/秒。画面を横切るのに約5分）
    const bright = a.bands.find((B) => B.bright);
    a.transitX += 3 * dt;
    if (a.transitX > 980) a.transitX = -20;
    const ty = bright.y + py + bright.h / 2;
    g.fillStyle(0x0a0604, 0.8).fillRect(snap(a.transitX) - 1, snap(ty) - 1, 3, 3);
    g.fillStyle(0x0a0604, 0.3).fillRect(snap(a.transitX) - 2, snap(ty), 5, 1);
    // B. 風の中では、プレイヤーのまわりを風の筋が回りこむ
    const wind = p.windX || (p.tailwind ? p.tailwind.dir * 200 : 0);
    const wg = a.windG;
    wg.clear();
    if (Math.abs(wind) > 10) {
      const dir = Math.sign(wind);
      for (const q of a.gusts) {
        q.u += dt * (0.9 + Math.abs(wind) / 400);
        if (q.u > 1) {
          q.u -= 1;
          q.off = (Math.random() * 2 - 1) * 22;
        }
        const x = p.x + dir * (q.u - 0.5) * 120;
        // 体のそばを通るときは、上か下へ回りこむ
        const bend = Math.exp(-(((q.u - 0.5) * 120) ** 2) / 300) * Math.sign(q.off || 1) * 10;
        const y = p.y - 14 + q.off + bend;
        const al = Math.sin(q.u * Math.PI) * 0.55;
        wg.fillStyle(0xf8f0e0, al).fillRect(snap(x - dir * 8), snap(y), 10, 1);
      }
    }
    // D. 遠い雷（20〜40秒おき）
    if (a.inCircle(p.x, p.y, 0)) a.every('thunder', time, [20000, 40000], () => Sound.play('farThunder'));
  },
};

// ======================================================================
// 1-7. 傾いた部屋（天王星）の雪山（上半分だけ。深い氷の底は Atmosphere と DeepIce のまま触らない）
//   吹雪の周期・予兆・凍る・氷塊・薄氷は変えない。予兆（旗竿の旗・雪の流れ・画面のふちの霜）より目立たせない
//   A：雪と氷の面に、ときどき小さなきらめき
//   B：吐く息が白く見える（2〜3秒おき）。雪の床に足あとが残る
//   C：静かなときに、岩棚のふちから雪がさらさらと流れ落ちる（小さな雪崩のかけら。当たり判定なし）
//   D：静かなときの、かすかな風の音（吹雪の音は今のまま）
// ======================================================================
const URANUS = {
  build(a) {
    a.glintG = a.graphics(0.5);
    a.stepG = a.graphics(0.3);
    a.fxG = a.graphics(10.45);
    a.breath = [];
    a.steps = [];
    a.lastStepX = null;
    a.sift = [];
    a.calmLoop = a.loop('roomAir', { f: 900, q: 1.4, max: 0.018, lfo: 0.11 });
  },

  update(a, time, dt, p, view) {
    const deep = a.features.deep;
    const below = deep ? view.y > deep.topY : false; // 画面ぜんぶが深い層
    const inDeep = deep ? deep.inDeep(p) : false;
    const w = a.features.snow?.weatherAt(time) ?? { phase: 'calm' };
    const calm = w.phase === 'calm';
    a.calmLoop.setLevel(calm && !inDeep ? a.scene.room?.hush ?? 1 : 0);
    const gg = a.glintG;
    gg.clear();
    const fx = a.fxG;
    fx.clear();
    if (below) return;
    // A. 雪と氷の面のきらめき（同時に glints 個まで）
    let n = 0;
    for (const [x, y, t] of a.floorTops(view, 1, (t) => t.index === T.SNOW || t.index === T.ICE)) {
      if (deep && y > deep.topY) continue;
      const h = Math.sin(x * 0.173 + y * 0.311) * 43758.5453;
      const tw = Math.sin(time / 650 + (h - Math.floor(h)) * 60);
      if (tw < 0.93 || n >= a.cfg.particles.glints) continue;
      n++;
      const gx = x + 3 + Math.floor((h - Math.floor(h)) * 10);
      const k = (tw - 0.93) / 0.07;
      gg.fillStyle(0xffffff, 0.9 * k).fillRect(gx, y - 3, 1, 5).fillRect(gx - 2, y - 1, 5, 1);
    }
    // B. 吐く息（2〜3秒おき。凍っているあいだは出ない）
    if (!p.frozen && !inDeep && !a.paused()) {
      a.every('breath', time, [2000, 3000], () => {
        if (a.breath.length >= a.cfg.particles.breath / 4) a.breath.shift(); // 息1つは4粒
        const f = p.flipX ? -1 : 1;
        a.breath.push({ x: p.x + f * 6, y: p.y - 22, f, t: 0 });
      });
    }
    a.breath = a.breath.filter((b) => {
      b.t += dt;
      if (b.t > 1.3) return false;
      const k = b.t / 1.3;
      for (let i = 0; i < 4; i++) {
        const x = b.x + b.f * (k * 14 + i * 2) + Math.sin(i * 2 + b.t * 3) * 2;
        const y = b.y - k * 8 + (i - 1.5) * (1 + k * 3);
        fx.fillStyle(0xf4fbff, 0.55 * (1 - k)).fillRect(snap(x), snap(y), 2, 2);
      }
      return true;
    });
    // B. 雪の床の足あと（8秒でゆっくり消える）
    const under = a.layer.getTileAtWorldXY(p.x, p.body.bottom + 4);
    if (p.body.blocked.down && under?.index === T.SNOW && Math.abs(p.body.velocity.x) > 20) {
      if (a.lastStepX === null || Math.abs(p.x - a.lastStepX) >= 12) {
        a.lastStepX = p.x;
        if (a.steps.length >= a.cfg.particles.steps) a.steps.shift();
        a.steps.push({ x: snap(p.x + (a.steps.length % 2 ? 2 : -2)), y: Math.round(p.body.bottom), t: time });
      }
    } else if (!p.body.blocked.down) a.lastStepX = null;
    const sg = a.stepG;
    sg.clear();
    a.steps = a.steps.filter((st) => {
      const k = 1 - (time - st.t) / 8000 - (w.phase === 'storm' ? 0.4 : 0); // 吹雪のあいだは早く埋まる
      if (k <= 0) return false;
      sg.fillStyle(0x9ab8cc, 0.7 * k).fillRect(st.x - 2, st.y, 4, 2);
      return true;
    });
    // C. 静かなときに、岩棚のふちから雪がさらさら流れ落ちる（9〜16秒おき。画面の中の、ふちが空いている所）
    if (calm && !inDeep) {
      a.every('sift', time, [9000, 16000], () => {
        const tops = a.floorTops(view, 1).filter(([x, y]) => {
          if (deep && y > deep.topY) return false;
          for (const side of [-1, 1]) if (!a.solidAt(x + TILE / 2 + side * TILE, y + 2) && !a.solidAt(x + TILE / 2 + side * TILE, y + TILE + 2)) return true;
          return false;
        });
        if (!tops.length) return;
        const [x, y] = tops[Math.floor(Math.random() * tops.length)];
        const side = !a.solidAt(x + TILE * 1.5, y + 2) ? 1 : -1;
        const ex = side > 0 ? x + TILE : x;
        for (let i = 0; i < a.cfg.particles.sift; i++) a.sift.push({ x: ex + side * Math.random() * 3, y: y + 1, vx: side * (6 + Math.random() * 10), vy: 10 + Math.random() * 20, delay: i * 0.09, life: 1.6 });
        Sound.play('snowSift');
      }, 6000);
    }
    a.sift = a.sift.filter((d) => {
      if (d.delay > 0) {
        d.delay -= dt;
        return true;
      }
      d.life -= dt;
      d.vy += 120 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life <= 0 || a.solidAt(d.x, d.y)) return false;
      fx.fillStyle(0xf4fbff, 0.8 * Math.min(1, d.life)).fillRect(snap(d.x), snap(d.y), 2, 2);
      return true;
    });
  },
};

const ROOMS = { earth: EARTH, mercury: MERCURY, mars: MARS, venus: VENUS, saturn: SATURN, jupiter: JUPITER, uranus: URANUS };
