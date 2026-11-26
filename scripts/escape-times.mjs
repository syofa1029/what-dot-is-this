// 逃走パートの回し車：止まらずに「ふつうに」走ったときのクリア時間の見積もり（ブラウザは使わない）。
// 使い方: node scripts/escape-times.mjs
//
// ゲームと同じ数字（歩く速さ・ジャンプ・重力・床の流れ・追い風・輪の歩道・横風）で、1/60秒ずつ動かす。
// 走り方：いつも前へ。障害物（穴・岩・炎・影）は、ジャンプの頂点がその真ん中に来るあたりで全力で跳ぶ。
// 木星の谷は上昇気流で舞い上がって滑空する。土星の水たまりは浮いた鉄球を跳び移る。
// 人の迷い（金星の鏡ゾーンで反転に慣れるまで、など）は、下の HESITATE で秒を足す。
// マグマとの余裕（ゴールに着いたとき、マグマがあと何秒で追いつくか）も出す。
import { WHEELS, buildCourse, EXIT_HOLE } from '../src/stages/escape.js';
import { PLANETS, BASE_GRAVITY, WALK_SPEED, JUMP_VELOCITY } from '../src/config/planets.js';

const DT = 1 / 60;
const HESITATE = { venus: 1.2 }; // 鏡ゾーンで反転に慣れるまで

function run(id, { useDoor = false } = {}) {
  const w = WHEELS[id];
  const c = buildCourse(id);
  const g = BASE_GRAVITY * PLANETS[id].gravity;
  const v0 = -JUMP_VELOCITY;
  const tw = w.tailwind;
  const groundSpeed = tw ? WALK_SPEED + tw.ground : WALK_SPEED;
  const airSpeed = tw ? WALK_SPEED + tw.air : WALK_SPEED;
  // 跳ぶもの（真ん中の位置と幅）
  const obstacles = [
    ...c.holes.map((o) => ({ mid: o.s + o.w / 2, w: o.w, big: o.w > 300 })),
    ...c.blocks.map((o) => ({ mid: o.s + o.w / 2, w: o.w })),
    ...c.flames.filter((f) => f.h0 === 0).map((o) => ({ mid: o.s + o.w / 2, w: o.w })),
    ...c.phobos.map((o) => ({ mid: o.s - 120, w: 24 })), // 向かってくる影は、だいたいこのあたりで跳び越える
  ].sort((a, b) => a.mid - b.mid);
  const exit = w.L - EXIT_HOLE.fromEnd + EXIT_HOLE.w / 2;
  let x = 80;
  let h = 0;
  let vy = 0;
  let t = 0;
  let gliding = false;
  let canGlide = false;
  const halfRange = (v) => (v * v0) / g; // 頂点までの横の距離
  while (x < exit && t < 120) {
    const onGround = h <= 0 && vy <= 0;
    // 横風（火星の砂嵐）：凪 → 予告 → 嵐（向きは毎回入れ替わる）
    let wind = 0;
    if (c.storm) {
      const { calm, warn, storm, wind: ws } = c.storm;
      const ms = t * 1000;
      const period = calm + warn + storm;
      if (ms % period >= calm + warn) wind = (Math.floor(ms / period) % 2 === 0 ? 1 : -1) * ws;
    }
    const belt = c.belts.find((b) => x >= b.s && x < b.s + b.w);
    const pool = c.pools.find((p) => x >= p.s && x < p.s + p.w);
    let vx;
    if (pool && onGround) vx = 125; // 鉄球を跳び移る（水に落ちても浮いてゆっくり進む）
    else if (onGround) vx = belt && h >= belt.h - 1 ? WALK_SPEED + belt.speed : groundSpeed - w.drag;
    else vx = airSpeed;
    vx += wind;
    // 跳ぶ？
    if (onGround) {
      const next = obstacles.find((o) => o.mid + o.w / 2 > x);
      if (next && !next.big && next.mid - x <= halfRange(airSpeed + wind)) {
        vy = v0;
      }
      if (belt && h < belt.h) vy = v0; // 輪の歩道に跳び乗る
      // 上昇気流：中にいるあいだ舞い上がる
    }
    const up = c.updrafts.find((u) => x >= u.s && x < u.s + u.w);
    if (up && h < up.top) {
      vy = Math.min(vy + 4200 * DT, 560);
      canGlide = true;
      vx = WALK_SPEED * 0.4 + (tw ? tw.air * 0.15 : 0);
    }
    if (useDoor && c.door && x >= c.door.s && x < c.door.s + 40) {
      x = c.door.to;
      t += 0.6; // くぐる間
    }
    x += vx * DT;
    vy -= g * DT;
    if (canGlide && vy < -60) {
      vy = -60;
      gliding = true;
    }
    vy = Math.max(vy, -620);
    h += vy * DT;
    // 着地：床（穴の上は落ちる）・輪の歩道
    const floorH = belt && h >= belt.h - 8 && vy <= 0 ? belt.h : 0;
    const overHole = c.holes.some((o) => x > o.s + 6 && x < o.s + o.w - 6);
    if (h <= floorH && !overHole) {
      h = floorH;
      vy = 0;
      canGlide = false;
      gliding = false;
    }
    if (overHole && h < -30) return { id, t: null, note: `穴に落ちた（x=${Math.round(x)}）` };
    // 岩・家具・炎にぶつからずに越えられたか（体の幅は12px）
    const hitBox = [...c.blocks.map((b) => ({ s: b.s, w: b.w, top: b.h })), ...c.flames.map((f) => ({ s: f.s, w: f.w, top: f.h1, bottom: f.h0 }))].find(
      (o) => x + 6 > o.s && x - 6 < o.s + o.w && h < o.top && h + 26 > (o.bottom ?? -1),
    );
    if (hitBox) return { id, t: null, note: `ぶつかる（x=${Math.round(x)}、高さ ${Math.round(h)}、障害物の上 ${hitBox.top}）` };
    t += DT;
  }
  t += HESITATE[id] ?? 0;
  // マグマ：スタートの位置（80）の 3.5 秒ぶん後ろから、着地した瞬間に magmaSpeed で動き出す。ゴールの位置に着くまで
  //（見積もりの t は着地してから数えるので、そのまま比べられる）
  const magmaAt = 3.5 + (exit - 80) / w.magmaSpeed;
  return { id, t, margin: magmaAt - t };
}

console.log('星     目安   見積もり  マグマとの余裕');
for (const id of Object.keys(WHEELS)) {
  const r = run(id);
  const line = r.t === null ? r.note : `${r.t.toFixed(1)}秒   ${r.margin.toFixed(1)}秒`;
  console.log(`${PLANETS[id].name.padEnd(4, '　')} ${String(WHEELS[id].time).padStart(3)}秒   ${line}`);
  if (buildCourse(id).door) {
    const d = run(id, { useDoor: true });
    console.log(`       （近道の扉を使うと ${d.t.toFixed(1)}秒、余裕 ${d.margin.toFixed(1)}秒）`);
  }
}

// 置き方の確認：星珠のまわり（L/2 ± 96）・出口の手前（L − 400 から先）・入り口（400 まで）に障害物がないか
let bad = false;
for (const id of Object.keys(WHEELS)) {
  const { L } = WHEELS[id];
  const c = buildCourse(id);
  const all = [...c.holes, ...c.blocks, ...c.flames, ...c.pools, ...c.belts, ...c.updrafts].map((o) => [o.s, o.s + (o.w ?? 0)]);
  for (const [a, b] of all) {
    if ((b > L / 2 - 96 && a < L / 2 + 96) || b > L - 400 || a < 400) {
      bad = true;
      console.log(`置き方の注意：${PLANETS[id].name} の ${a}〜${b}（星珠 ${L / 2}・出口の手前 ${L - 400}〜・入り口 〜400）`);
    }
  }
}
if (!bad) console.log('\n障害物は、星珠のまわり・出口の手前・入り口には置いていない。');
