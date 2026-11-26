import Phaser from 'phaser';
import { Sound } from '../systems/Sound.js';

// 海王星のフィナーレ：ボスそのものが、エレベーター側（後ろ・左）から追ってくる（DESIGN.md「海王星（逃走の最終ステージ・フィナーレ）」）。
//
//   ボス本体   画面の後ろ側に見切れるほど大きく映り、目が光る。先端（右のふち）がコース上を一定の速さで進む。触れたらミス。
//              最初とやり直しのときは、プレイヤーの LEAD 秒ぶん後ろから（止まらずに泳げば追いつかれない）
//   攻撃       水の中なので炎は使わない。どちらも後ろから横向きに来る。1度に1つだけ、予告つき
//     叩きつけ（横向き）  突き出す高さに、後ろから泡の筋が0.6秒走る（予告）→ 触手が横一直線に突き出す。
//                         通り道の泡・空気だまりは、はじけて消える（空気だまりは元に戻らない）。岩で止まる
//     光線（横向き）      目がプレイヤーの高さへ動き、照準線 → 赤い点滅 → 発射。泡・空気だまりに当たると、
//                         中心からのずれに応じて上か下へ20〜40°曲がる（照準線も曲がって見える）。岩で止まる
//   最初の炎   部屋に入って最初の1回だけ、ボスが炎を吐く。水の中なのでジュッと消えて湯気になる（当たらない）。
//              「……炎が……届かぬ……！」（onFireOut）。そのあと叩きつけと光線を撃ちまくる
//   泡         水の中に大小の泡が浮かび、ゆっくり上へのぼる。下から新しく湧く。プレイヤーが触れても何も起きない
export const CHASE_SPEED = 55; // ボスの先端の速さ（px/秒。泳ぐ速さ（約130）の半分より少し速いくらい）
export const CHASE_LEAD = 3.5; // スタートとやり直しのとき、プレイヤーの何秒ぶん後ろにいるか
const RESTART_MS = 800; // やり直したあと、ボスが動き出すまで
const FIRST_ATTACK_MS = 2600; // 部屋に入ってから、最初の攻撃まで
const GAP_MS = 1700; // 攻撃が終わってから、次の攻撃まで
const PATTERN = ['slam', 'beam', 'slam', 'slam', 'beam'];
const FIRE_CHARGE = 0.55; // 口が赤く光る
const FIRE_OUT = 0.5; // 炎が前へ伸びる
const FIRE_FIZZLE = 0.9; // ジュッと消えて湯気になる
const FIRE_FIRST_MS = 2600; // 部屋に入ってから、炎を吐くまで（「逃げ場などない」が消えてから）

const SLAM_WARN = 0.6; // 泡の筋が走る（予告）
const SLAM_OUT = 0.16; // 触手が突き出す
const SLAM_HOLD = 0.45; // 突き出したまま
const SLAM_BACK = 0.4; // 戻る
const SLAM_HALF = 14; // 触手の太さ（半分）
const SLAM_REACH = 1100; // 触手の長さ（ボスの先端から）

const BEAM_MOVE = 0.35; // 目が撃つ高さへ動く
const BEAM_AIM = 0.7; // 細い照準線
const BEAM_BLINK = 0.4; // 照準線が赤く点滅
const BEAM_FIRE = 0.4; // 太い光線
const BEAM_HALF = 7; // 光線の当たり判定の太さ（半分）
const BEAM_LEN = 1500; // 光線の長さ（曲がった分も含めて）

const BUBBLES = 26; // 画面のまわりに浮かべておく泡の数

export class FinaleChase {
  // water：水の円 { cx, cy, r }。layer：岩のタイル。pockets：空気だまり（RoomFeatures の airPockets。はじけたら popped）
  constructor(scene, { water, layer, pockets, onFireOut }) {
    this.onFireOut = onFireOut;
    this.fireDone = false;
    this.scene = scene;
    this.water = water;
    this.layer = layer;
    this.pockets = pockets ?? [];
    this.front = -Infinity;
    this.on = false; // 部屋に入ってから、紋章で止まるまで
    this.moveAt = Infinity;
    this.alpha = 0;
    this.bodyY = null; // ボスの体の高さ（プレイヤーの高さをゆっくり追う）
    this.attack = null;
    this.nextAttack = Infinity;
    this.patternI = 0;
    this.bubbles = [];
    this.bubbleG = scene.add.graphics().setDepth(10.62);
    this.bossG = scene.add.graphics().setDepth(10.7);
    this.fxG = scene.add.graphics().setDepth(10.75);
  }

  // 部屋に入った：プレイヤーの LEAD 秒ぶん後ろに現れて、すぐ追い始める
  start(px, time) {
    this.on = true;
    this.front = px - CHASE_SPEED * CHASE_LEAD;
    this.moveAt = time;
    this.nextAttack = time + (this.fireDone ? FIRST_ATTACK_MS : FIRE_FIRST_MS);
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 900 });
  }

  // ミスしてやり直す：やり直す位置の LEAD 秒ぶん後ろへ戻す。攻撃は消す
  reset(px, time) {
    this.clearAttack();
    if (!this.on) return;
    this.front = px - CHASE_SPEED * CHASE_LEAD;
    this.moveAt = time + RESTART_MS;
    this.nextAttack = time + RESTART_MS + FIRST_ATTACK_MS * 0.6;
  }

  // 紋章で↑：ボスも攻撃も止まる（はめる演出の邪魔をしない）
  stop() {
    this.on = false;
    this.clearAttack();
  }

  clearAttack() {
    this.attack = null;
    this.fxG.clear();
  }

  // ---------- 毎フレーム ----------
  // 戻り値 true：プレイヤーがボス・触手・光線に当たった
  update(time, delta, player, paused) {
    const dt = Math.min(delta, 50) / 1000;
    const view = this.scene.cameras.main.worldView;
    const pc = player.body.center;
    this.updateBubbles(dt, view, paused);
    if (this.bodyY === null) this.bodyY = pc.y;
    this.bodyY += (pc.y - this.bodyY) * Math.min(1, dt * 1.2);
    let hit = false;
    if (this.on && !paused) {
      if (time >= this.moveAt) this.front += CHASE_SPEED * dt;
      if (player.body.left < this.front - 4) hit = 'body';
      if (!this.attack && time >= this.nextAttack) this.beginAttack(pc);
      if (this.attack && this.stepAttack(dt, player)) hit = hit || 'attack';
    }
    this.drawBubbles();
    this.drawBoss(time, view);
    if (this.attack) this.drawAttack(time);
    else this.fxG.clear();
    return hit;
  }

  // ---------- 泡 ----------
  inWater(x, y, margin = 0) {
    const w = this.water;
    return Math.hypot(x - w.cx, y - w.cy) < w.r - margin;
  }

  newBubble(view, anywhere) {
    for (let k = 0; k < 6; k++) {
      const big = Math.random() < 0.3;
      const r = big ? 14 + Math.random() * 12 : 5 + Math.random() * 6;
      const x = view.x - 80 + Math.random() * (view.width + 160);
      const y = anywhere ? view.y + Math.random() * view.height : view.bottom + 20 + Math.random() * 60;
      if (!this.inWater(x, y, r + 4)) continue;
      return { x, y, r, vy: -(18 + Math.random() * 26) * (big ? 0.8 : 1), ph: Math.random() * 6, pop: 0 };
    }
    return null;
  }

  updateBubbles(dt, view, paused) {
    const first = this.bubbles.length === 0;
    this.bubbles = this.bubbles.filter((b) => {
      if (b.pop > 0) {
        b.pop -= dt;
        return b.pop > 0;
      }
      if (!paused) {
        b.y += b.vy * dt;
        b.ph += dt * 2;
        b.x += Math.sin(b.ph) * 8 * dt;
      }
      // 画面の上へ抜けた・水の外に出た・画面から遠く離れた泡は消える（下から新しく湧く）
      return b.y > view.y - 60 && this.inWater(b.x, b.y, b.r) && b.x > view.x - 200 && b.x < view.right + 200 && b.y < view.bottom + 200;
    });
    let live = this.bubbles.filter((b) => b.pop <= 0).length;
    for (let k = 0; live < BUBBLES && k < 8; k++) {
      const b = this.newBubble(view, first);
      if (b) {
        this.bubbles.push(b);
        live += 1;
      }
    }
  }

  liveBubbles() {
    return this.bubbles.filter((b) => b.pop <= 0);
  }

  popBubble(b) {
    b.pop = 0.25;
  }

  drawBubbles() {
    const g = this.bubbleG;
    g.clear();
    for (const b of this.bubbles) {
      if (b.pop > 0) {
        // はじけた：小さな粒が散る
        const k = 1 - b.pop / 0.25;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + b.ph;
          g.fillStyle(0xe8f8ff, 0.8 * (1 - k)).fillCircle(b.x + Math.cos(a) * b.r * (1 + k), b.y + Math.sin(a) * b.r * (1 + k), 2);
        }
        continue;
      }
      g.fillStyle(0xc8ecff, 0.14).fillCircle(b.x, b.y, b.r);
      g.lineStyle(1.5, 0xe8f8ff, 0.6).strokeCircle(b.x, b.y, b.r);
      g.fillStyle(0xffffff, 0.7).fillCircle(b.x - b.r * 0.4, b.y - b.r * 0.4, Math.max(1.2, b.r * 0.18));
    }
  }

  // 空気だまり（息を回復する泡のドーム）がはじける：消えたら元に戻らない
  popPocket(a) {
    if (a.popped) return;
    a.popped = true;
    Sound.play('pocketPop');
    const s = this.scene;
    s.tweens.add({ targets: a.gfx, alpha: 0, duration: 260, onComplete: () => a.gfx.setVisible(false) });
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const d = s.add.circle(a.x + Math.cos(ang) * a.r * 0.6, a.y + Math.sin(ang) * a.r * 0.6, 2 + Math.random() * 3, 0xe8f8ff, 0.9).setDepth(10.8);
      s.tweens.add({
        targets: d,
        x: d.x + Math.cos(ang) * (30 + Math.random() * 30),
        y: d.y + Math.sin(ang) * (30 + Math.random() * 30) - 30,
        alpha: 0,
        duration: 600 + Math.random() * 300,
        onComplete: () => d.destroy(),
      });
    }
  }

  // 岩のタイルか、水の外か
  blocked(x, y) {
    if (!this.inWater(x, y)) return true;
    return !!this.layer.getTileAtWorldXY(x, y)?.collides;
  }

  // ---------- 攻撃 ----------
  beginAttack(pc) {
    // 最初の1回だけ：炎を吐く（水で消える）
    if (!this.fireDone) {
      this.fireDone = true;
      this.attack = { kind: 'fire', t: 0, y: Phaser.Math.Clamp(pc.y, this.bodyY - 60, this.bodyY + 60) };
      Sound.play('inhale', { dur: 0.6 });
      return;
    }
    const kind = PATTERN[this.patternI % PATTERN.length];
    this.patternI += 1;
    // 撃つ高さ：今のプレイヤーの高さ（水の中に収める）
    const y = pc.y;
    if (kind === 'slam') {
      this.attack = { kind, t: 0, y, popped: false };
      Sound.play('bubbleRush');
    } else {
      this.attack = { kind, t: 0, y, eyeFrom: this.bodyY, path: null };
    }
  }

  // 触手の先端の位置（岩・水の外で止まる）
  slamTip(y, k) {
    const x0 = this.front;
    const want = x0 + SLAM_REACH * k;
    for (let x = x0 + 8; x < want; x += 8) if (this.inWater(x, y) && this.blocked(x, y)) return x;
    return want;
  }

  // 光線の通り道：まっすぐ進み、泡・空気だまりに当たると曲がる。岩・水の外で止まる
  beamPath(x0, y0) {
    const segs = [];
    let x = x0;
    let y = y0;
    let dx = 1;
    let dy = 0;
    let sx = x;
    let sy = y;
    const used = new Set();
    const circles = [...this.liveBubbles(), ...this.pockets.filter((a) => !a.popped)];
    let started = false;
    for (let len = 0; len < BEAM_LEN; len += 6) {
      x += dx * 6;
      y += dy * 6;
      // 水に入るまでは（ボスの体の中から撃つので）岩も水の外も気にしない
      if (!started) {
        if (this.inWater(x, y, 2)) started = true;
        else continue;
      }
      if (this.blocked(x, y)) break;
      const c = circles.find((b) => !used.has(b) && Math.hypot(x - b.x, y - b.y) < b.r);
      if (c) {
        used.add(c);
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, at: c });
        sx = x;
        sy = y;
        // 中心からのずれ（光線の向きに直角な方向）。中心より上を通れば上へ、下を通れば下へ曲がる
        const nx = -dy;
        const ny = dx;
        const d = ((c.x - x) * nx + (c.y - y) * ny) / c.r; // 正：中心が光線の下側
        const side = d === 0 ? -1 : -Math.sign(d);
        const ang = side * Phaser.Math.DegToRad(20 + 20 * Math.min(1, Math.abs(d)));
        const ndx = dx * Math.cos(ang) - dy * Math.sin(ang);
        const ndy = dx * Math.sin(ang) + dy * Math.cos(ang);
        dx = ndx;
        dy = ndy;
      }
    }
    segs.push({ x0: sx, y0: sy, x1: x, y1: y });
    return segs;
  }

  eyePos(a) {
    const k = Math.min(1, a.t / BEAM_MOVE);
    const e = Phaser.Math.Easing.Sine.InOut(k);
    return { x: this.front - 70, y: a.eyeFrom + (a.y - a.eyeFrom) * e };
  }

  // 戻り値 true：当たった
  stepAttack(dt, player) {
    const a = this.attack;
    a.t += dt;
    const r = player.body;
    if (a.kind === 'fire') {
      const t1 = FIRE_CHARGE;
      const t2 = t1 + FIRE_OUT;
      if (a.t >= t1 && a.t - dt < t1) Sound.play('flameUp');
      if (a.t >= t2 && a.t - dt < t2) {
        Sound.play('sizzle');
        Sound.play('sizzle');
        this.onFireOut?.();
      }
      if (a.t >= t2 + FIRE_FIZZLE) return this.done(false);
      return false; // 水の中なので、炎は届かない
    }
    if (a.kind === 'slam') {
      const tOut = a.t - SLAM_WARN;
      if (tOut >= 0 && tOut - dt < 0) {
        Sound.play('tentacle');
        this.scene.cameras.main.shake(160, 0.004);
      }
      const k = this.slamK(tOut);
      a.tip = this.slamTip(a.y, k);
      if (k > 0) {
        const x0 = this.front;
        // 通り道の泡・空気だまりは、はじけて消える
        for (const b of this.liveBubbles()) if (Math.abs(b.y - a.y) < b.r + SLAM_HALF && b.x > x0 && b.x - b.r < a.tip) this.popBubble(b);
        for (const p of this.pockets) if (!p.popped && Math.abs(p.y - a.y) < p.r + SLAM_HALF && p.x + p.r > x0 && p.x - p.r < a.tip) this.popPocket(p);
        if (r.top < a.y + SLAM_HALF && r.bottom > a.y - SLAM_HALF && r.right > x0 && r.left < a.tip) return this.done(true);
      }
      if (tOut >= SLAM_OUT + SLAM_HOLD + SLAM_BACK) return this.done(false);
      return false;
    }
    // 光線
    const tA = a.t - BEAM_MOVE;
    const eye = this.eyePos(a);
    a.path = tA >= 0 ? this.beamPath(eye.x + 20, eye.y) : null;
    if (tA >= 0 && tA - dt < 0) Sound.play('charge');
    const tF = tA - BEAM_AIM - BEAM_BLINK;
    if (tF >= 0 && tF - dt < 0) Sound.play('beam');
    if (tF >= 0 && tF < BEAM_FIRE) {
      const pts = [
        [r.center.x, r.top + 5],
        [r.center.x, r.center.y],
        [r.center.x, r.bottom - 5],
      ];
      for (const s of a.path) for (const [px, py] of pts) if (distToSeg(px, py, s) < BEAM_HALF + 6) return this.done(true);
    }
    if (tF >= BEAM_FIRE) return this.done(false);
    return false;
  }

  slamK(tOut) {
    if (tOut < 0) return 0;
    if (tOut < SLAM_OUT) return Phaser.Math.Easing.Cubic.Out(tOut / SLAM_OUT);
    if (tOut < SLAM_OUT + SLAM_HOLD) return 1;
    return Math.max(0, 1 - (tOut - SLAM_OUT - SLAM_HOLD) / SLAM_BACK);
  }

  done(hit) {
    this.attack = null;
    this.nextAttack = this.scene.time.now + GAP_MS;
    return hit;
  }

  // ---------- 絵 ----------
  // ボス：画面の後ろ側にのしかかる巨大な黒い体と、光る目。右のふちが先端（ここに触れたらミス）
  drawBoss(time, view) {
    const g = this.bossG;
    g.clear();
    if (this.alpha <= 0.01 || this.front === -Infinity) return;
    const fx = this.front;
    if (fx < view.x - 40) return;
    const cy = this.bodyY;
    const rx = 420;
    const ry = 520;
    const cx = fx - rx;
    g.setAlpha(this.alpha);
    // 体のまわりの暗い赤い光（水の中なので炎ではなく、にじんだ光）
    const edge = (scale, wob) => {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const a = -Math.PI / 2 + (i / 48) * Math.PI;
        const w = 1 + wob * (Math.sin(a * 5 + time / 380) * 0.6 + Math.sin(a * 11 - time / 260) * 0.4);
        pts.push({ x: cx + Math.cos(a) * rx * scale * w, y: cy + Math.sin(a) * ry * scale });
      }
      pts.push({ x: cx - 900, y: cy + ry * scale }, { x: cx - 900, y: cy - ry * scale });
      return pts;
    };
    g.fillStyle(0x6a0a10, 0.25).fillPoints(edge(1.06, 0.02), true);
    g.fillStyle(0x3a0610, 0.5).fillPoints(edge(1.02, 0.015), true);
    g.fillStyle(0x07030a, 1).fillPoints(edge(1, 0.012), true);
    // 体の表面のうねり（ゆっくり動く筋）
    for (let k = 0; k < 5; k++) {
      const yy = cy - 300 + k * 150 + 20 * Math.sin(time / 700 + k);
      g.lineStyle(3, 0x2a0a18, 0.7);
      g.beginPath();
      for (let i = 0; i <= 12; i++) {
        const x = fx - 380 + i * 28;
        const y = yy + 14 * Math.sin(i * 0.8 + time / 500 + k);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    }
    // 光る目（大きな目が1つと、まわりに小さな目）
    const eyes = [
      [-110, -10, 30],
      [-60, -120, 14],
      [-70, 110, 15],
      [-170, -210, 18],
      [-160, 220, 17],
      [-240, 40, 13],
    ];
    const beamEye = this.attack?.kind === 'beam' ? this.eyePos(this.attack) : null;
    for (const [ex, ey, er] of eyes) {
      let x = fx + ex;
      let y = cy + ey;
      // 光線を撃つときは、大きな目が撃つ高さへ動く
      if (beamEye && er === 30) {
        x = beamEye.x;
        y = beamEye.y;
      }
      const blink = Math.sin(time / 900 + ex * 0.1) > 0.97 ? 0.15 : 1;
      const charge = beamEye && er === 30 ? 1 : 0;
      g.fillStyle(0xff2010, 0.07 + 0.05 * Math.sin(time / 200 + ey) + 0.25 * charge).fillCircle(x, y, er * 1.7);
      g.fillStyle(0xf4ece6, 1).fillEllipse(x, y, er * 2, er * 1.3 * blink);
      g.fillStyle(0xc81a10, 1).fillCircle(x + er * 0.15, y, er * 0.48 * blink);
      g.fillStyle(0xffe0a0, 0.9).fillCircle(x + er * 0.15, y, er * 0.16 * blink);
    }
  }

  drawAttack(time) {
    const g = this.fxG;
    g.clear();
    const a = this.attack;
    if (a.kind === 'fire') {
      const x0 = this.front - 40;
      const t1 = FIRE_CHARGE;
      const t2 = t1 + FIRE_OUT;
      if (a.t < t1) {
        // 口が赤く光る
        const k = a.t / t1;
        g.fillStyle(0xff5010, 0.3 + 0.4 * k).fillCircle(x0 + 30, a.y, 14 + 14 * k);
        g.fillStyle(0xffd060, 0.6 * k).fillCircle(x0 + 30, a.y, 8 + 6 * k);
        return;
      }
      if (a.t < t2) {
        // 炎が前へ伸びる（水の中で、だんだん細く弱くなる）
        const k = (a.t - t1) / FIRE_OUT;
        const len = 40 + 110 * k; // 水の中なので、遠くまでは届かない
        for (let i = 0; i < 14; i++) {
          const u = i / 13;
          const x = x0 + 30 + u * len;
          const r = (22 - 14 * u) * (1 - 0.4 * k) + 3 * Math.sin(time / 40 + i);
          g.fillStyle(i % 2 ? 0xff9a20 : 0xff4a10, 0.85 * (1 - u * 0.5)).fillCircle(x, a.y + Math.sin(time / 60 + i) * 4, r);
        }
        return;
      }
      // ジュッと消えて、湯気（白い泡）が上へ
      const k = (a.t - t2) / FIRE_FIZZLE;
      for (let i = 0; i < 18; i++) {
        const x = x0 + 40 + ((i * 53) % 240);
        const y = a.y - k * (40 + (i % 5) * 14) + Math.sin(time / 90 + i) * 4;
        g.fillStyle(0xe8f4ff, 0.6 * (1 - k)).fillCircle(x, y, 6 + k * 10 + (i % 3) * 2);
      }
      return;
    }
    if (a.kind === 'slam') {
      const x0 = this.front;
      if (a.t < SLAM_WARN) {
        // 予告：突き出す高さに、後ろから泡の筋が走る（触手が止まる岩のところで止まる。予告＝実際に届く範囲）
        const k = a.t / SLAM_WARN;
        const len = Math.min(SLAM_REACH * Math.min(1, k * 1.4), this.slamTip(a.y, 1) - x0);
        if (len <= 2) return;
        g.fillStyle(0x9ad8ff, 0.12).fillRect(x0, a.y - SLAM_HALF, len, SLAM_HALF * 2);
        for (let i = 0; i < 40; i++) {
          const u = (i * 37) % 100 / 100;
          const x = x0 + ((u * len + time * 0.9) % Math.max(1, len));
          const y = a.y + Math.sin(i * 2.3 + time / 90) * (SLAM_HALF - 3);
          g.fillStyle(0xe8f8ff, 0.75).fillCircle(x, y, 1.5 + (i % 3));
        }
        return;
      }
      const tip = a.tip ?? x0;
      if (tip <= x0 + 2) return;
      // 触手：根元が太く、先が細い。表面に吸盤
      const n = Math.max(2, Math.ceil((tip - x0) / 24));
      const top = [];
      const bot = [];
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((tip - x0) * i) / n;
        const u = i / n;
        const half = SLAM_HALF * (1.15 - 0.55 * u);
        const wob = 3 * Math.sin(u * 9 - time / 60);
        top.push({ x, y: a.y - half + wob });
        bot.push({ x, y: a.y + half + wob });
      }
      g.fillStyle(0x150810, 1).fillPoints([...top, ...bot.reverse()], true);
      g.lineStyle(2, 0x6a1020, 0.9).strokePoints(top, false);
      for (let i = 1; i < n; i += 2) {
        const x = x0 + ((tip - x0) * i) / n;
        g.fillStyle(0x8a3040, 0.8).fillCircle(x, a.y + SLAM_HALF * 0.35, 3);
      }
      return;
    }
    // 光線
    if (!a.path) return;
    const tA = a.t - BEAM_MOVE;
    const tB = tA - BEAM_AIM;
    const tF = tB - BEAM_BLINK;
    for (const s of a.path) {
      if (tB < 0) g.lineStyle(1, 0xff8080, 0.6).lineBetween(s.x0, s.y0, s.x1, s.y1);
      else if (tF < 0) {
        if (Math.floor(tB / 0.07) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(s.x0, s.y0, s.x1, s.y1);
      } else {
        g.lineStyle(BEAM_HALF * 3.4, 0xff5020, 0.45).lineBetween(s.x0, s.y0, s.x1, s.y1);
        g.lineStyle(BEAM_HALF * 1.4, 0xfff0e0, 1).lineBetween(s.x0, s.y0, s.x1, s.y1);
      }
      // 曲がる所が光る
      if (s.at && tF >= 0) g.fillStyle(0xffffff, 0.8).fillCircle(s.x1, s.y1, 6);
    }
  }

  destroy() {
    this.scene.tweens.killTweensOf(this);
    this.bubbleG.destroy();
    this.bossG.destroy();
    this.fxG.destroy();
  }
}

function distToSeg(px, py, s) {
  const vx = s.x1 - s.x0;
  const vy = s.y1 - s.y0;
  const l2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - s.x0) * vx + (py - s.y0) * vy) / l2));
  return Math.hypot(px - (s.x0 + vx * t), py - (s.y0 + vy * t));
}
