// 輪の部屋（土星）の鉄球のパズル（DESIGN.md「土星」）。stage.puzzle を読む。座標は「円の左上 = (0,0)」のタイル座標。
//
// 鉄球の決まり
//   - 水の上に浮く（中心は水面の2px下）。横から押すと滑っていき、水の抵抗でゆっくり止まる
//   - 上からだけ乗れる。横からはぶつからないので、プレイヤーはすり抜けて裏側へ回れる
//   - 壁際で止まるのは壁から14px。プレイヤーは壁から6pxまで泳げる → 壁際や隅に押し込んでも、かならず裏側から押し戻せる
//     （この 14 を 6 以下にしないこと）
//   - 桟橋の下（puzzle.pier）は、鉄球だけが通れる低いすき間（桟橋の下面は水面の16px上。浮いたプレイヤーの頭は水面の22px上なので
//     通れない。鉄球の上の端は水面の12px上なので通れる）。通れるのは東 → 西（西の水たまりへ）だけ。
//     西の水たまりの鉄球は、桟橋より東へ押し出せない（西の水たまりの鉄球は減らない → 水たまりからは必ず出られる）
//   - 桟橋の下で止まった鉄球は、プレイヤーがどちらからも届かないので、水の流れでゆっくり西へ抜ける（西の水たまりへ）
//
// 鉄球のようす（mode）
//   water  水に浮いている
//   belt   坂の動く歩道（puzzle.belt）に運ばれている。東の水たまりの東の端（歩道の下の端）へ押すと乗る。落ちてくる輪の破片を受け止める
//   land   歩道の上の端の平らな所（puzzle.flat）に置かれている。押せる。西へ押すと歩道に戻る（また上へ運ばれる）
//   pipe   平らな所の格子（puzzle.grate）に押すと、下の管に落ちる。少しして、東の水たまりの上の管の口（puzzle.pipeMouth）から出てくる
//   fall   落ちている（管の口から、歩道の下の端から）。水面に着いたら water
import { Sound } from '../systems/Sound.js';
import { sparkle } from '../systems/Feel.js';

const FLOAT_DY = 2; // 鉄球の中心は水面の何px下か
const R = 14; // 鉄球の半径（絵）
const PUSH_V = 90; // 押したときの速さ（px/秒）
const WALL_GAP = 14; // 鉄球が壁際で止まる位置（壁から）
const BALL_GAP = 28; // 鉄球どうしの間（中心から中心）
const DRIFT_V = 24; // 桟橋の下から西へ抜ける流れの速さ（px/秒）
const GRAVITY = 963; // 土星の重力（落ちる鉄球）

// 輪の破片の大きさ。small：歩道の上を転がる（跳び越える）、big：宙に浮いた大きな塊（下をくぐる。下の隙間は体より高い）
const DEBRIS = {
  small: { w: 14, h: 10, lift: 0 },
  big: { w: 30, h: 30, lift: 38 },
};

export class SaturnPuzzle {
  constructor(scene, { stage, toWorld, waters, layer, player, onHit, isPaused, objects, colliders }) {
    this.scene = scene;
    this.cfg = stage.puzzle;
    this.ringSpeed = stage.ringSpeed ?? 85;
    this.toWorld = toWorld;
    this.layer = layer;
    this.player = player;
    this.onHit = onHit;
    this.isPaused = isPaused;
    this.objects = objects;
    this.colliders = colliders;
    const P = this.cfg;
    this.water = waters[P.water ?? 0];
    const xAt = (col) => toWorld(col, 0)[0];
    const yAt = (row) => toWorld(0, row)[1];
    // 鉄球が動ける範囲（水の範囲から壁際の14pxを除く）
    this.lo = xAt(P.basin.from) + WALL_GAP;
    this.hi = xAt(P.basin.to + 1) - WALL_GAP;
    // 桟橋の下のすき間（西の端・東の端の x）
    this.pier = P.pier ? { west: xAt(P.pier.from), east: xAt(P.pier.to + 1) } : null;
    // 坂の歩道：下の端 (x0, y0) から上の端 (x1, y1) へのまっすぐな線で近似する（3列ごとに1行の段）
    if (P.belt) this.belt = { x0: xAt(P.belt.from), y0: yAt(P.belt.fromRow), x1: xAt(P.belt.to + 1), y1: yAt(P.belt.toRow) };
    if (P.flat) this.flat = { x0: xAt(P.flat.from), x1: xAt(P.flat.to + 1), y: yAt(P.flat.row) };
    if (P.grate) this.grate = { x0: xAt(P.grate.from), x1: xAt(P.grate.to + 1) };
    if (P.pipeMouth) this.mouth = { x: xAt(P.pipeMouth.col), y: yAt(P.pipeMouth.row) };
    this.balls = P.balls.map((b, i) => this.makeBall(xAt(b.col), i));
    this.debrisCfg = P.debris ?? null;
    this.debris = [];
    this.warns = [];
    this.nextDebris = scene.time.now + 2000;
    if (this.belt) this.drawBeltParts();
  }

  makeBall(x, i) {
    const scene = this.scene;
    const p = this.player;
    const s = scene.physics.add.sprite(x, this.water.top + FLOAT_DY, 'ironball').setDepth(10.2).setImmovable(true);
    s.body.setAllowGravity(false);
    s.body.setSize(22, 8).setOffset(3, 1);
    // 上からだけ乗れる（月と同じ一方通行）
    this.colliders.push(scene.physics.add.collider(p, s, null, () => p.body.velocity.y >= s.body.velocity.y - 1 && p.body.prev.y + p.body.height <= s.body.prev.y + 6));
    this.objects.push(s);
    return { sprite: s, mode: 'water', vx: 0, vy: 0, phase: i * 1.7, pushedAt: -9999 };
  }

  // 歩道の上面の y（x の所。線で近似）
  beltY(x) {
    const B = this.belt;
    const k = Math.max(0, Math.min(1, (x - B.x0) / (B.x1 - B.x0)));
    return B.y0 + (B.y1 - B.y0) * k;
  }

  // 西の水たまり（桟橋より西）にいるか
  inWestBasin(x) {
    return !!this.pier && x < this.pier.west;
  }

  // 横から押されたか：プレイヤーが鉄球の横から、鉄球のほうへ動いていたら、押した向き（-1 / 1）。押していなければ 0
  pushDir(b, player) {
    const s = b.sprite;
    const pb = player.body;
    const dx = s.x - player.x;
    const side = Math.abs(dx) < 19 && Math.abs(pb.center.y - s.y) < 18 && pb.bottom > s.body.top + 3; // 上に乗っているときは押さない
    const dir = Math.sign(pb.velocity.x - (player.conveyX ?? 0));
    return side && dir && Math.sign(dx) === dir ? dir : 0;
  }

  // ---------- 水の上の鉄球 ----------
  updateWaterBall(b, time, delta, player, paused) {
    const s = b.sprite;
    const dt = delta / 1000;
    // 上下に揺れる（速度で動かして、乗っている人も一緒に動くように）
    const ty = this.water.top + FLOAT_DY + Math.sin(time / 600 + b.phase) * 3;
    s.body.setVelocityY((ty - s.y) * 10);
    if (paused) {
      s.body.setVelocityX(0);
      return;
    }
    const dir = this.pushDir(b, player);
    if (dir) {
      b.vx = dir * PUSH_V;
      s.x = player.x + dir * 19; // 体の前に押し出す（すり抜けない）
      b.pushedAt = time;
    }
    b.vx *= Math.pow(0.15, dt);
    if (Math.abs(b.vx) < 3) b.vx = 0;

    // 桟橋の下で止まりかけた鉄球は、水の流れでゆっくり西へ抜ける（どちらからも届かない所に残さない）
    const pr = this.pier;
    if (pr && s.x > pr.west - WALL_GAP && s.x < pr.east - 13 && Math.abs(b.vx) < DRIFT_V) b.vx = -DRIFT_V;

    // 止まる所：水の端、ほかの鉄球。西の水たまりの鉄球は、桟橋より東へは出られない
    let lo = this.lo;
    let hi = this.hi;
    if (this.inWestBasin(s.x)) hi = Math.min(hi, pr.west - WALL_GAP);
    for (const o of this.balls) {
      if (o === b || o.mode !== 'water') continue;
      if (o.sprite.x < s.x) lo = Math.max(lo, o.sprite.x + BALL_GAP);
      else hi = Math.min(hi, o.sprite.x - BALL_GAP);
    }
    // 東の端（歩道の下の端）まで押された：歩道に乗る
    if (this.belt && b.vx > 0 && s.x >= this.hi - 1 && hi === this.hi) {
      this.toBelt(b, this.belt.x0 + 2);
      return;
    }
    if (s.x <= lo && b.vx < 0) b.vx = 0;
    if (s.x >= hi && b.vx > 0) b.vx = 0;
    s.x = Math.max(lo, Math.min(hi, s.x));
    s.body.setVelocityX(b.vx);
  }

  toBelt(b, x) {
    b.mode = 'belt';
    b.vx = 0;
    b.sprite.x = x;
    b.sprite.y = this.beltY(x) - R;
    Sound.play('land');
  }

  // ---------- 歩道の上の鉄球：上へ運ばれる ----------
  updateBeltBall(b, delta, paused) {
    const s = b.sprite;
    const B = this.belt;
    const dt = delta / 1000;
    if (paused) {
      s.body.setVelocity(0, 0);
      return;
    }
    // 破片に押し戻された分（back）は少しずつ戻る
    const vx = this.ringSpeed + b.vx;
    b.vx *= Math.pow(0.05, dt);
    const slope = (B.y1 - B.y0) / (B.x1 - B.x0);
    const ty = this.beltY(s.x) - R;
    s.body.setVelocity(vx, vx * slope + (ty - s.y) * 12);
    s.rotation += (vx / R) * dt;
    if (s.x >= B.x1) {
      // 上の端に着いた：平らな所に置かれる
      b.mode = 'land';
      b.vx = 0;
      s.x = this.flat ? Math.max(s.x, this.flat.x0 + R) : s.x;
    } else if (s.x < B.x0 - 2) {
      // 破片に押し戻されて、下の端から落ちた：水へ
      this.toFall(b, -40, 0);
    }
  }

  // ---------- 平らな所の鉄球：押せる。格子に押すと管へ ----------
  updateLandBall(b, time, delta, player, paused) {
    const s = b.sprite;
    const F = this.flat;
    const dt = delta / 1000;
    const ty = F.y - R;
    if (paused) {
      s.body.setVelocity(0, (ty - s.y) * 12);
      return;
    }
    const dir = this.pushDir(b, player);
    if (dir) {
      b.vx = dir * PUSH_V;
      s.x = player.x + dir * 19;
    }
    b.vx *= Math.pow(0.02, dt); // 地面の上はすぐ止まる
    if (Math.abs(b.vx) < 3) b.vx = 0;
    s.rotation += (b.vx / R) * dt;
    // 西へ押すと歩道に戻る（また上へ運ばれる）
    if (s.x < F.x0) {
      this.toBelt(b, F.x0 - 4);
      return;
    }
    // 格子の上：管に落ちる
    const G = this.grate;
    if (G && s.x > G.x0 + 4 && s.x < G.x1 - 4) {
      this.toPipe(b, time);
      return;
    }
    const hi = F.x1 - WALL_GAP;
    if (s.x >= hi && b.vx > 0) b.vx = 0;
    s.x = Math.min(hi, s.x);
    s.body.setVelocity(b.vx, (ty - s.y) * 12);
  }

  toPipe(b, time) {
    const s = b.sprite;
    b.mode = 'pipe';
    b.until = time + 1400;
    s.body.setVelocity(0, 0);
    s.body.enable = false;
    Sound.play('fall');
    this.scene.tweens.add({ targets: s, y: s.y + 20, alpha: 0, duration: 250 });
  }

  updatePipeBall(b, time) {
    if (time < b.until) return;
    const s = b.sprite;
    this.scene.tweens.killTweensOf(s);
    s.setAlpha(1).setPosition(this.mouth.x, this.mouth.y);
    s.body.enable = true;
    s.body.reset(this.mouth.x, this.mouth.y);
    Sound.play('pop');
    this.toFall(b, -70, -40);
  }

  toFall(b, vx, vy) {
    b.mode = 'fall';
    b.vx = vx;
    b.vy = vy;
  }

  updateFallBall(b, delta) {
    const s = b.sprite;
    const dt = delta / 1000;
    b.vy += GRAVITY * dt;
    s.body.setVelocity(b.vx, b.vy);
    const top = this.water.top + FLOAT_DY;
    if (s.y >= top && b.vy > 0) {
      s.y = top;
      s.x = Math.max(this.lo, Math.min(this.hi - 2, s.x));
      b.mode = 'water';
      b.vx = 0;
      b.vy = 0;
      s.rotation = 0;
      this.splash(s.x, this.water.top);
      Sound.play('splash');
    }
  }

  // ---------- 輪の破片（歩道の上の端から、下の端へ流れ落ちてくる） ----------
  updateDebris(time, delta, player, paused) {
    const C = this.debrisCfg;
    const B = this.belt;
    const scene = this.scene;
    const dt = delta / 1000;
    const near = player.x > B.x0 - 320 && player.x < B.x1 + 200;
    if (!paused && near && time > this.nextDebris) {
      this.nextDebris = time + C.interval[0] + Math.random() * (C.interval[1] - C.interval[0]);
      const kind = Math.random() < C.bigChance ? 'big' : 'small';
      // 予告：流れてくる奥（歩道の上の端）に、先にきらめく光
      const gx = B.x1 - 8;
      const glint = scene.add.star(gx, this.beltY(gx) - 14 - DEBRIS[kind].lift, 4, 3, 9, 0xfff8d8, 0.95).setDepth(9);
      scene.tweens.add({ targets: glint, scale: { from: 0.4, to: 1.4 }, angle: 90, alpha: { from: 1, to: 0.3 }, duration: 220, yoyo: true, repeat: Math.ceil(C.warn / 440) });
      this.objects.push(glint);
      this.warns.push({ at: time + C.warn, kind, glint });
    }
    for (const wn of this.warns) {
      if (time < wn.at) continue;
      wn.done = true;
      scene.tweens.killTweensOf(wn.glint);
      wn.glint.destroy();
      this.spawnDebris(wn.kind);
    }
    this.warns = this.warns.filter((wn) => !wn.done);

    for (const d of this.debris) {
      if (paused) continue;
      d.x -= C.speed * dt;
      const sz = DEBRIS[d.kind];
      const y = this.beltY(d.x) - sz.lift - sz.h / 2 + (d.kind === 'big' ? Math.sin(time / 300 + d.ph) * 3 : 0);
      d.g.setPosition(d.x, y);
      d.g.rotation -= (d.kind === 'small' ? 6 : 1.2) * dt;
      // 歩道の上の鉄球に当たった：小さい破片は砕ける。大きい破片は鉄球を少し押し戻して砕ける
      const shield = this.balls.find((b) => b.mode === 'belt' && Math.abs(b.sprite.x - d.x) < R + sz.w / 2 && y + sz.h / 2 > b.sprite.y - R && y - sz.h / 2 < b.sprite.y + R);
      if (shield) {
        if (d.kind === 'big') {
          shield.vx = -C.bigPush;
          scene.cameras.main.shake(120, 0.003);
        }
        Sound.play('rockHit');
        this.breakDebris(d);
        continue;
      }
      // プレイヤーに当たった：攻撃（弾かれて点滅）
      const b = player.body;
      if (!d.hit && b.right > d.x - sz.w / 2 + 2 && b.left < d.x + sz.w / 2 - 2 && b.bottom > y - sz.h / 2 + 2 && b.top < y + sz.h / 2 - 2) {
        d.hit = true;
        this.onHit(d.x + 20);
      }
      // 歩道の下の端まで落ちた：水に落ちて消える
      if (d.x < B.x0 - 6) {
        this.splash(d.x, this.water.top);
        d.done = true;
        d.g.destroy();
      }
    }
    this.debris = this.debris.filter((d) => !d.done);
  }

  spawnDebris(kind) {
    const scene = this.scene;
    const B = this.belt;
    const x = B.x1 - 8;
    const g = scene.add.graphics({ x, y: this.beltY(x) }).setDepth(9);
    if (kind === 'small') {
      g.fillStyle(0xd8e8f4).fillPoints([{ x: -7, y: 2 }, { x: -3, y: -5 }, { x: 5, y: -4 }, { x: 7, y: 3 }, { x: 0, y: 5 }], true);
      g.fillStyle(0xffffff, 0.8).fillRect(-3, -3, 3, 2);
    } else {
      g.fillStyle(0x8a8070).fillPoints([{ x: -15, y: 4 }, { x: -9, y: -14 }, { x: 6, y: -15 }, { x: 15, y: -2 }, { x: 10, y: 14 }, { x: -8, y: 13 }], true);
      g.fillStyle(0xcfe4f0, 0.9).fillPoints([{ x: -6, y: -10 }, { x: 4, y: -11 }, { x: 8, y: -3 }, { x: -2, y: 0 }], true);
    }
    this.objects.push(g);
    this.debris.push({ kind, g, x, ph: Math.random() * 6 });
  }

  breakDebris(d) {
    sparkle(this.scene, d.x, d.g.y, { count: 6, color: 0xe8e4d8, depth: 9 });
    d.done = true;
    d.g.destroy();
  }

  // 歩道の流れ（上へ動く印）、平らな所の格子、管の口
  drawBeltParts() {
    const scene = this.scene;
    this.beltMarks = scene.add.graphics().setDepth(1.2);
    this.objects.push(this.beltMarks);
    const g = scene.add.graphics().setDepth(1.1);
    if (this.grate) {
      const { x0, x1 } = this.grate;
      const y = this.flat.y;
      g.fillStyle(0x1a1610, 1).fillRect(x0, y, x1 - x0, 6);
      g.fillStyle(0xa89868, 1);
      for (let x = x0 + 2; x < x1; x += 6) g.fillRect(x, y, 2, 6);
      g.fillStyle(0xc8b574, 1).fillRect(x0, y, x1 - x0, 2);
    }
    if (this.mouth) {
      const { x, y } = this.mouth;
      g.fillStyle(0x6a5a40, 1).fillRect(x - 6, y - 14, 22, 28);
      g.fillStyle(0x1a1610, 1).fillCircle(x - 6, y, 11);
      g.lineStyle(2, 0xa89868, 1).strokeCircle(x - 6, y, 12);
    }
    this.objects.push(g);
  }

  drawBeltMarks(time) {
    const B = this.belt;
    const g = this.beltMarks;
    g.clear();
    const off = ((time / 1000) * this.ringSpeed) % 32;
    g.fillStyle(0xf4ecc8, 0.55);
    for (let x = B.x0 + off; x < B.x1; x += 32) {
      const y = this.beltY(x);
      g.fillTriangle(x - 3, y - 5, x - 3, y - 1, x + 3, y - 3);
    }
  }

  update(time, delta, player, paused) {
    for (const b of this.balls) {
      if (b.mode === 'water') this.updateWaterBall(b, time, delta, player, paused);
      else if (b.mode === 'belt') this.updateBeltBall(b, delta, paused);
      else if (b.mode === 'land') this.updateLandBall(b, time, delta, player, paused);
      else if (b.mode === 'pipe') this.updatePipeBall(b, time);
      else if (b.mode === 'fall') this.updateFallBall(b, delta);
    }
    if (this.belt) this.drawBeltMarks(time);
    if (this.belt && this.debrisCfg) this.updateDebris(time, delta, player, paused);
  }

  splash(x, y) {
    sparkle(this.scene, x, y, { count: 8, color: 0xc8e4ff, depth: 10.7 });
  }

  // ミスのあと：流れている破片を消す
  reset() {
    for (const d of this.debris) d.g.destroy();
    this.debris = [];
    for (const wn of this.warns) wn.glint.destroy();
    this.warns = [];
    this.nextDebris = this.scene.time.now + 1500;
  }

  destroy() {
    this.reset();
  }
}
