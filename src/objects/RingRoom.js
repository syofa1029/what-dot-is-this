// 輪の部屋（土星）の仕掛け（DESIGN.md「土星」）。
//   ringWheels  縦に立った輪：観覧車のように時計回りに回る大きな輪。ふちの板に乗ると、左側を上へ運ばれる（月と同じ一方通行の足場）
//   ringDebris  輪の破片：動く歩道のリングの上を、破片（氷と岩のかけら）が奥から流れてくる。小さいものは跳び越え、
//               大きいものは宙に浮いているので下の隙間をくぐる。流れてくる奥に、先にきらめく光が見える（予告）。当たると攻撃
// 座標は「円の左上 = (0,0)」のタイル座標（toWorld）。
import { TILE } from '../config/planets.js';
import { Moon } from './Moon.js';
import { sparkle } from '../systems/Feel.js';

function ensureTextures(scene) {
  if (scene.textures.exists('wheel-pad')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xc8b574).fillRect(0, 2, 40, 8);
  g.fillStyle(0xf4ecc8).fillRect(0, 2, 40, 2);
  g.fillStyle(0x8a7a48).fillRect(0, 9, 40, 1);
  g.generateTexture('wheel-pad', 40, 12);
  g.destroy();
}

// 破片の大きさ。small：歩道の上を転がる（跳び越える）、big：宙に浮いた大きな塊（下をくぐる。下の隙間は体より高い）
const DEBRIS = {
  small: { w: 14, h: 10, lift: 0 },
  big: { w: 30, h: 30, lift: 38 },
};

export class RingRoom {
  constructor(scene, { stage, toWorld, belts, player, onHit, objects, colliders }) {
    this.scene = scene;
    this.onHit = onHit;
    this.objects = objects;
    ensureTextures(scene);
    this.wheels = (stage.ringWheels ?? []).map((w) => this.makeWheel(w, toWorld, player, colliders));
    this.debrisCfg = stage.ringDebris ?? null;
    // 破片が流れる歩道（右端から左へ。どの歩道でも、進む向き（右）から向かってくる）
    this.lanes = this.debrisCfg ? belts.map((b) => ({ ...b, next: scene.time.now + 1500 + Math.random() * 1500, warns: [] })) : [];
    this.debris = [];
  }

  makeWheel(w, toWorld, player, colliders) {
    const scene = this.scene;
    const [cx, cy] = toWorld(w.col, w.row);
    const R = w.radius * TILE;
    const g = scene.add.graphics({ x: cx, y: cy }).setDepth(-0.8);
    g.lineStyle(4, 0xc8b574, 0.55).strokeCircle(0, 0, R);
    g.lineStyle(2, 0xe8d9a0, 0.35).strokeCircle(0, 0, R - 8);
    for (let i = 0; i < w.pads; i++) {
      const a = (i / w.pads) * Math.PI * 2;
      g.lineStyle(2, 0xa89858, 0.5).lineBetween(0, 0, Math.cos(a) * R, Math.sin(a) * R);
    }
    g.fillStyle(0xe8d9a0, 0.8).fillCircle(0, 0, 6);
    this.objects.push(g);
    const pads = Array.from({ length: w.pads }, (_, i) => {
      const m = new Moon(scene, { cx, cy, radius: R, period: w.period, clockwise: true, startAngle: (i / w.pads) * Math.PI * 2, texture: 'wheel-pad', body: { w: 40, h: 8, ox: 0, oy: 2 } });
      colliders.push(m.addRider(player));
      return m;
    });
    return { g, pads };
  }

  update(time, delta, player, paused) {
    for (const w of this.wheels) {
      for (const m of w.pads) m.update(time, delta, player);
      w.g.rotation = w.pads[0].angle;
    }
    if (this.debrisCfg) this.updateDebris(time, delta, player, paused);
  }

  updateDebris(time, delta, player, paused) {
    const C = this.debrisCfg;
    const scene = this.scene;
    const dt = delta / 1000;
    for (const lane of this.lanes) {
      // プレイヤーが歩道の近くにいるときだけ流す
      const near = player.x > lane.x0 - 360 && player.x < lane.x1 + 120;
      if (!paused && near && time > lane.next) {
        lane.next = time + C.interval[0] + Math.random() * (C.interval[1] - C.interval[0]);
        const kind = Math.random() < C.bigChance ? 'big' : 'small';
        // 予告：流れてくる奥（歩道の右端）に、先にきらめく光
        const glint = scene.add.star(lane.x1 - 6, lane.y - 14 - DEBRIS[kind].lift, 4, 3, 9, 0xfff8d8, 0.95).setDepth(9);
        scene.tweens.add({ targets: glint, scale: { from: 0.4, to: 1.4 }, angle: 90, alpha: { from: 1, to: 0.3 }, duration: 220, yoyo: true, repeat: Math.ceil(C.warn / 440) });
        this.objects.push(glint);
        lane.warns.push({ at: time + C.warn, kind, glint });
      }
      for (const wn of lane.warns) {
        if (time < wn.at) continue;
        wn.done = true;
        scene.tweens.killTweensOf(wn.glint);
        wn.glint.destroy();
        this.spawn(lane, wn.kind);
      }
      lane.warns = lane.warns.filter((wn) => !wn.done);
    }
    for (const d of this.debris) {
      if (!paused) {
        d.x -= C.speed * dt;
        d.g.setPosition(d.x, d.y + (d.kind === 'big' ? Math.sin(time / 300 + d.ph) * 3 : 0));
        d.g.rotation -= (d.kind === 'small' ? 6 : 1.2) * dt;
      }
      const sz = DEBRIS[d.kind];
      const b = player.body;
      const top = d.g.y - sz.h / 2;
      const bottom = d.g.y + sz.h / 2;
      if (!paused && !d.hit && b.right > d.x - sz.w / 2 + 2 && b.left < d.x + sz.w / 2 - 2 && b.bottom > top + 2 && b.top < bottom - 2) {
        d.hit = true;
        this.onHit(d.x);
      }
      if (d.x < d.lane.x0 - 10) {
        sparkle(scene, d.x, d.g.y, { count: 4, color: 0xe8e4d8, depth: 9 });
        d.g.destroy();
        d.done = true;
      }
    }
    this.debris = this.debris.filter((d) => !d.done);
  }

  spawn(lane, kind) {
    const scene = this.scene;
    const sz = DEBRIS[kind];
    const y = lane.y - sz.lift - sz.h / 2;
    const g = scene.add.graphics({ x: lane.x1 - 6, y }).setDepth(9);
    if (kind === 'small') {
      g.fillStyle(0xd8e8f4).fillPoints([{ x: -7, y: 2 }, { x: -3, y: -5 }, { x: 5, y: -4 }, { x: 7, y: 3 }, { x: 0, y: 5 }], true);
      g.fillStyle(0xffffff, 0.8).fillRect(-3, -3, 3, 2);
    } else {
      g.fillStyle(0x8a8070).fillPoints([{ x: -15, y: 4 }, { x: -9, y: -14 }, { x: 6, y: -15 }, { x: 15, y: -2 }, { x: 10, y: 14 }, { x: -8, y: 13 }], true);
      g.fillStyle(0xcfe4f0, 0.9).fillPoints([{ x: -6, y: -10 }, { x: 4, y: -11 }, { x: 8, y: -3 }, { x: -2, y: 0 }], true);
    }
    this.objects.push(g);
    this.debris.push({ lane, kind, g, x: lane.x1 - 6, y, ph: Math.random() * 6 });
  }

  // ミスのあと：流れている破片を消す
  reset() {
    for (const d of this.debris) d.g.destroy();
    this.debris = [];
    for (const lane of this.lanes) {
      lane.warns.forEach((wn) => wn.glint.destroy());
      lane.warns = [];
      lane.next = this.scene.time.now + 1500;
    }
  }

  destroy() {
    for (const w of this.wheels) w.pads.forEach((m) => m.destroy());
    this.reset();
  }
}
