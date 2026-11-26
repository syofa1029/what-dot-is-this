// 輪の部屋（土星）の鉄球のパズル（DESIGN.md「土星」）。stage.puzzle を読む。座標は「円の左上 = (0,0)」のタイル座標。
//
// 鉄球の決まり
//   - 水の上に浮く（中心は水面の2px下）。横から押すと滑っていき、水の抵抗でゆっくり止まる
//   - 上からだけ乗れる。横からはぶつからないので、プレイヤーはすり抜けて裏側へ回れる
//   - 壁際で止まるのは壁から14px。プレイヤーは壁から6pxまで泳げる → 壁際や隅に押し込んでも、かならず裏側から押し戻せる
//     （この 14 を 6 以下にしないこと）
//   - 桟橋の下（puzzle.pier）は、鉄球だけが通れる低いすき間（桟橋の下面は水面の16px上。浮いたプレイヤーの頭は水面の22px上なので
//     通れない。鉄球の上の端は水面の12px上なので通れる）。通れるのは東 → 西（左の水たまりへ）だけ。
//     左の水たまりの鉄球は、桟橋より東へ押し出せない（左の水たまりの鉄球は減らない → 水たまりからは必ず出られる）
//   - 桟橋の下で止まった鉄球は、プレイヤーがどちらからも届かないので、水の流れでゆっくり西へ抜ける（左の水たまりへ）
import { sparkle } from '../systems/Feel.js';

const FLOAT_DY = 2; // 鉄球の中心は水面の何px下か
const PUSH_V = 90; // 押したときの速さ（px/秒）
const WALL_GAP = 14; // 鉄球が壁際で止まる位置（壁から）
const BALL_GAP = 28; // 鉄球どうしの間（中心から中心）
const DRIFT_V = 24; // 桟橋の下から西へ抜ける流れの速さ（px/秒）

export class SaturnPuzzle {
  constructor(scene, { stage, toWorld, waters, layer, player, onHit, isPaused, objects, colliders }) {
    this.scene = scene;
    this.cfg = stage.puzzle;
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
    // 鉄球が動ける範囲（水の範囲から壁際の14pxを除く）
    this.lo = xAt(P.basin.from) + WALL_GAP;
    this.hi = xAt(P.basin.to + 1) - WALL_GAP;
    // 桟橋の下のすき間（西の端・東の端の x）
    this.pier = P.pier ? { west: xAt(P.pier.from), east: xAt(P.pier.to + 1) } : null;
    this.balls = P.balls.map((b, i) => this.makeBall(xAt(b.col), i));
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
    return { sprite: s, mode: 'water', vx: 0, phase: i * 1.7, pushedAt: -9999 };
  }

  // 西の水たまり（桟橋より西）にいるか
  inWestBasin(x) {
    return !!this.pier && x < this.pier.west;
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
    // 横から押す：プレイヤーが鉄球の横から、鉄球のほうへ動いていたら、押した向きへ滑らせる
    const pb = player.body;
    const dx = s.x - player.x;
    const side = Math.abs(dx) < 19 && Math.abs(pb.center.y - s.y) < 18 && pb.bottom > s.body.top + 3; // 上に乗っているときは押さない
    const dir = Math.sign(pb.velocity.x - (player.conveyX ?? 0));
    if (side && dir && Math.sign(dx) === dir) {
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
    if (s.x <= lo && b.vx < 0) b.vx = 0;
    if (s.x >= hi && b.vx > 0) b.vx = 0;
    s.x = Math.max(lo, Math.min(hi, s.x));
    s.body.setVelocityX(b.vx);
  }

  update(time, delta, player, paused) {
    for (const b of this.balls) if (b.mode === 'water') this.updateWaterBall(b, time, delta, player, paused);
  }

  splash(x, y) {
    sparkle(this.scene, x, y, { count: 8, color: 0xc8e4ff, depth: 10.7 });
  }

  reset() {}

  destroy() {}
}

