import Phaser from 'phaser';

// ボス戦の攻撃（boss-phases.md / DESIGN.md「ボス戦」）。
// どの攻撃も「危険物（hazard）」で、BossScene が毎フレーム update(dt) を呼び、プレイヤーの当たり判定を hit(rect) で聞く。
//   update(dt) が false を返したら消える。ミスしたときはシーンが destroy() してまとめて消す。
// 時間はすべて update の dt で進める（タイマーやトゥイーンを使わないので、ミスで消したあとに続きが動くことがない）。
// どの攻撃にも予告をつける（最低0.3秒。速い攻撃ほど予告を目立たせる）。
// 深さ FX_DEPTH 以上に描くので、フェーズ3の暗闇（深さ20）の中でも予告・炎・光線は見える。

export const W = 960;
export const FLOOR_Y = 440;
export const FX_DEPTH = 25;
export const TILE = 16;
export const STAND_BEAM_Y = FLOOR_Y - 13; // 立っている高さの光線（ジャンプでよける）
export const JUMP_BEAM_Y = FLOOR_Y - 64; // ジャンプの高さの光線（地面にいればよけられる）
const BEAM_HALF = 8; // 光線の当たり判定の太さ（半分）

// ---------- 弾幕（フェーズ3）の数字。あとで調整しやすいよう、ここにまとめる ----------
// 時間は秒、速さは px/秒、角度はラジアン。火の玉はゆっくり（見てから動いてよけられる速さ）
export const BARRAGE = {
  telegraph: 0.4, // 撃つ前に、撃つ目が光る時間（予告）
  visualR: 8, // 火の玉の見た目の半径
  hitR: 4, // 当たり判定の半径（見た目の半分。かすっても当たらない）
  pause: 0.4, // 模様と模様のあいだ
  // 1. 輪：真ん中の目から、火の玉が輪になって広がる。プレイヤーの方向に1か所すき間
  ring: { eye: 2, rings: 2, interval: 0.8, count: 56, gap: 4, speed: 140 },
  // 2. らせん：真ん中の目から、回転しながら撒く。半分のところで1回だけ回転の向きが逆になる
  spiral: { eye: 2, duration: 1.6, interval: 0.08, arms: 3, turn: 2.8, speed: 150 },
  // 3. 狙い撃ち：左右の目から、プレイヤーを狙って3連射（左の目のあと、stagger 秒おいて右の目）
  aimed: { eyes: [0, 4], shots: 3, interval: 0.18, stagger: 0.55, speed: 180 },
  // 4. 波：画面の左右の端から、上下に揺れながら横に進む火の玉の列。低いところを通るときはジャンプでくぐる
  //    高さ：baseY ± amp（立っている高さにかかる）。reach：列が消えるまでに進む距離（画面の幅に対する割合）。
  //    左からの列は 0〜reach、右からの列は (1-reach)〜1 を通るので、どこに立っていても少なくとも1列は通る
  wave: { perSide: 3, spacing: 52, speed: 180, baseY: FLOOR_Y - 30, amp: 24, freq: 3.2, phaseStep: 0.9, reach: 0.6 },
};

function add(scene, h) {
  scene.addHazard(h);
  return h;
}

// ---------- 触手の叩きつけ ----------
// style 'shadow'（フェーズ1）：落ちる場所に影が広がる。'fire'（フェーズ2・3）：炎をまとい、落ちる場所の地面が赤く光る。
// burn：落ちた場所のまわりが燃え続ける
export function slam(scene, x, { preview = 0.8, stay = 0.45, style = 'shadow', burnLife = 0 } = {}) {
  x = Phaser.Math.Clamp(x, 30, W - 30);
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  const warn = scene.add.graphics().setDepth(FX_DEPTH - 1);
  const top = -10;
  const DROP = 0.15;
  const BACK = 0.38;
  let t = 0;
  let tipY = top;
  let impacted = false;
  const fire = style === 'fire';
  return add(scene, {
    kind: 'slam',
    update(dt) {
      t += dt;
      const k = Math.min(1, t / preview);
      warn.clear();
      if (t < preview + DROP) {
        if (fire) {
          // 落ちる場所の地面が赤く光る（点滅しながら強くなる）
          const fl = 0.7 + 0.3 * Math.sin(t * 45);
          warn.fillStyle(0xff3010, 0.12 + 0.18 * k).fillRect(x - 26, 0, 52, FLOOR_Y);
          warn.fillStyle(0xff6030, (0.3 + 0.5 * k) * fl).fillEllipse(x, FLOOR_Y, 100, 26);
          warn.fillStyle(0xffd080, (0.5 + 0.5 * k) * fl).fillRect(x - 32, FLOOR_Y - 2, 64, 4);
        } else {
          // 影（濃く、ふちを赤く）
          warn.fillStyle(0x000000, 0.35 + 0.6 * k).fillEllipse(x, FLOOR_Y + 1, 32 + 52 * k, 9 + 9 * k);
          warn.lineStyle(2, 0xff3a14, 0.3 + 0.6 * k).strokeEllipse(x, FLOOR_Y + 1, 32 + 52 * k, 9 + 9 * k);
        }
      }
      const t1 = t - preview;
      if (t1 < 0) tipY = top;
      else if (t1 < DROP) tipY = top + (FLOOR_Y + 4 - top) * (t1 / DROP) ** 2;
      else if (t1 < DROP + stay) {
        tipY = FLOOR_Y + 4;
        if (!impacted) {
          impacted = true;
          // 効果音：床に叩きつける「ドン」
          scene.cameras.main.shake(140, 0.006);
          if (burnLife) burn(scene, x, 56, burnLife);
        }
      } else if (t1 < DROP + stay + BACK) tipY = FLOOR_Y + 4 - (FLOOR_Y + 4 - top) * Phaser.Math.Easing.Sine.In((t1 - DROP - stay) / BACK);
      else return false;

      g.clear();
      if (tipY <= top) return true;
      const wob = Math.sin(scene.time.now / 60) * 2;
      const rim = fire ? 0xffb040 : 0xff6a20;
      g.fillStyle(rim, 0.85).fillRect(x - 22 + wob, top, 44, tipY - top - 10);
      g.fillStyle(0x0a0304).fillRect(x - 14 + wob, top, 28, tipY - top - 10);
      g.fillStyle(rim, 0.85).fillCircle(x, tipY - 14, 22);
      g.fillStyle(0x0a0304).fillCircle(x, tipY - 14, 14);
      if (fire) {
        // まとった炎
        for (let yy = top + 10; yy < tipY - 20; yy += 18) {
          const s = 6 + Math.random() * 8;
          g.fillStyle(0xffd060, 0.8).fillTriangle(x - 22, yy, x - 22, yy + 12, x - 22 - s, yy + 4);
          g.fillStyle(0xffd060, 0.8).fillTriangle(x + 22, yy, x + 22, yy + 12, x + 22 + s, yy + 4);
        }
      }
      return true;
    },
    hit: (r) => t >= preview && r.right > x - 18 && r.left < x + 18 && r.top < tipY,
    destroy() {
      g.destroy();
      warn.destroy();
    },
  });
}

// ---------- 燃える床 ----------
// 幅 w の床が life 秒燃え続ける。最後の0.4秒で炎が小さくなり、消える0.2秒前から触れても大丈夫
export function burn(scene, x, w, life) {
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  let t = 0;
  return add(scene, {
    kind: 'burn',
    update(dt) {
      t += dt;
      if (t >= life) return false;
      const fade = Math.min(1, (life - t) / 0.4, t / 0.08);
      g.clear();
      g.fillStyle(0xff3010, 0.8 * fade).fillRect(x - w / 2, FLOOR_Y - 3, w, 5);
      for (let fx = x - w / 2 + 4; fx < x + w / 2 - 2; fx += 7) {
        const hgt = (10 + 6 * Math.sin(t * 17 + fx * 0.7) + Math.random() * 5) * fade;
        g.fillStyle(0xff6a20, 0.9).fillTriangle(fx - 4, FLOOR_Y, fx + 4, FLOOR_Y, fx, FLOOR_Y - hgt);
        g.fillStyle(0xffd070, 0.9).fillTriangle(fx - 2, FLOOR_Y, fx + 2, FLOOR_Y, fx, FLOOR_Y - hgt * 0.55);
      }
      return true;
    },
    hit: (r) => t < life - 0.2 && r.bottom > FLOOR_Y - 12 && r.right > x - w / 2 + 3 && r.left < x + w / 2 - 3,
    destroy: () => g.destroy(),
  });
}

// ---------- 放物線のフレア弾（フェーズ1） ----------
// 落ちる場所（軌道の先端）の床が光って予告する
export function flare(scene, from, tx) {
  tx = Phaser.Math.Clamp(tx, 20, W - 20);
  const T = 1.35;
  const grav = 520;
  let x = from.x;
  let y = from.y;
  const vx = (tx - x) / T;
  let vy = (FLOOR_Y - 6 - y - 0.5 * grav * T * T) / T;
  let t = 0;
  // 効果音：ぼっ、と火の玉を吐く音
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  return add(scene, {
    kind: 'flare',
    update(dt) {
      t += dt;
      vy += grav * dt;
      x += vx * dt;
      y += vy * dt;
      if (y >= FLOOR_Y - 6) {
        // 効果音：床で弾ける「じゅっ」
        sparks(scene, x, FLOOR_Y - 4);
        return false;
      }
      const k = Math.min(1, t / T);
      g.clear();
      // 落ちる場所
      g.fillStyle(0xff8030, 0.15 + 0.35 * k).fillEllipse(tx, FLOOR_Y, 24 + 30 * k, 8 + 6 * k);
      g.lineStyle(2, 0xffe0a0, 0.3 + 0.6 * k).strokeEllipse(tx, FLOOR_Y, 24 + 30 * k, 8 + 6 * k);
      // 弾（先端を明るく）
      g.fillStyle(0xffa040, 0.35).fillCircle(x, y, 14);
      g.fillStyle(0xff7020).fillCircle(x, y, 8);
      g.fillStyle(0xfff4d0).fillCircle(x, y, 5);
      return true;
    },
    hit: (r) => Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(x, y, 6), r),
    destroy: () => g.destroy(),
  });
}

// ---------- 床を這う黒い影（フェーズ1） ----------
export function crawler(scene, dir, speed) {
  const WARN = 0.6;
  let x = dir > 0 ? -40 : W + 40;
  let t = 0;
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  // 効果音：ずずず、と床を這う音
  return add(scene, {
    kind: 'crawler',
    update(dt) {
      t += dt;
      g.clear();
      if (t < WARN) {
        // 予告：出てくる側の床のふちが黒くにじむ
        const a = Math.sin((t / WARN) * Math.PI);
        g.fillStyle(0x000000, 0.8 * a).fillEllipse(dir > 0 ? 0 : W, FLOOR_Y, 70, 18);
        g.lineStyle(2, 0xff3a14, 0.7 * a).strokeEllipse(dir > 0 ? 0 : W, FLOOR_Y, 70, 18);
        return true;
      }
      x += dir * speed * dt;
      g.fillStyle(0x000000, 0.9).fillEllipse(x, FLOOR_Y - 6, 48, 14);
      for (let k = 0; k < 4; k++) {
        const tx = x - dir * (10 + k * 7);
        g.fillStyle(0x000000, 0.8).fillTriangle(tx - 4, FLOOR_Y - 8, tx + 4, FLOOR_Y - 8, tx, FLOOR_Y - 18 - Math.abs(Math.sin(t * 10 + k)) * 8);
      }
      return !((dir > 0 && x > W + 50) || (dir < 0 && x < -50));
    },
    hit: (r) => t >= WARN && r.right > x - 20 && r.left < x + 20 && r.bottom > FLOOR_Y - 14,
    destroy: () => g.destroy(),
  });
}

// ---------- 目の光線（横一直線） ----------
// 目が茎の先について画面の端（side：-1 左 / 1 右）まで伸び、高さ y で横一直線に撃つ。
//   0.45秒 伸びる → 0.6秒 細い照準線 → 0.4秒 照準線が赤く点滅 → 0.35秒 太い光線 → 0.4秒 戻る
// root()：茎の根元（本体の上の位置）を返す関数
export function hbeam(scene, { y, side, root }) {
  const ex = side < 0 ? 22 : W - 22;
  const T_GO = 0.45;
  const T_AIM = 0.6;
  const T_BLINK = 0.4;
  const T_FIRE = 0.35;
  const T_BACK = 0.4;
  let t = 0;
  const stalk = scene.add.graphics().setDepth(FX_DEPTH);
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const dir = -side; // 撃つ向き
  const firing = () => t >= T_GO + T_AIM + T_BLINK && t < T_GO + T_AIM + T_BLINK + T_FIRE;
  return add(scene, {
    kind: 'hbeam',
    update(dt) {
      t += dt;
      const end = T_GO + T_AIM + T_BLINK + T_FIRE + T_BACK;
      if (t >= end) return false;
      const r0 = root();
      let k;
      if (t < T_GO) k = Phaser.Math.Easing.Sine.Out(t / T_GO);
      else if (t < end - T_BACK) k = 1;
      else k = 1 - Phaser.Math.Easing.Sine.In((t - (end - T_BACK)) / T_BACK);
      const eyeX = r0.x + (ex - r0.x) * k;
      const eyeY = r0.y + (y - r0.y) * k;
      drawStalk(stalk, r0.x, r0.y, eyeX, eyeY, scene.time.now);
      g.clear();
      g.setPosition(0, 0);
      const x0 = eyeX + dir * 16;
      const x1 = dir > 0 ? W : 0;
      const ta = t - T_GO;
      if (ta >= 0 && ta < T_AIM) {
        // 効果音：光をためる「キィィ…」
        g.lineStyle(1, 0xff8080, 0.55).lineBetween(x0, y, x1, y);
      } else if (ta >= T_AIM && ta < T_AIM + T_BLINK) {
        if (Math.floor(ta / 0.07) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(x0, y, x1, y);
        g.fillStyle(0xff3020, 0.5).fillCircle(eyeX, eyeY, 26);
      } else if (firing()) {
        // 効果音：光線「ビーッ」
        g.fillStyle(0xff5020, 0.45).fillRect(Math.min(x0, x1), y - 12, Math.abs(x1 - x0), 24);
        g.fillStyle(0xfff0e0, 1).fillRect(Math.min(x0, x1), y - 5, Math.abs(x1 - x0), 10);
      }
      drawEyeAt(g, eyeX, eyeY, 0.9, dir, true);
      return true;
    },
    hit: (r) => firing() && r.top < y + BEAM_HALF && r.bottom > y - BEAM_HALF,
    destroy() {
      stalk.destroy();
      g.destroy();
    },
  });
}

// ---------- 目の光線（斜めに撃って、床をなぞるように横へ走る） ----------
// 細い照準線がプレイヤーを追いかけ（0.9秒）、止まって赤く点滅（0.4秒）。プレイヤーの少し後ろの床に撃ち込み、
// 床をなぞるように、広い側へ横に走る（走って逃げる）。光線が通った床は燃える。
// source()：撃つ目の位置を返す関数
export function sweep(scene, { source, speed = 165, length = 360, trailLife = 3.0 }) {
  const T_AIM = 0.9;
  const T_BLINK = 0.4;
  const p = scene.player;
  let t = 0;
  let ax = p.x;
  let fx = 0;
  let dir = 1;
  let endX = 0;
  let lastTrail = 0;
  let state = 'aim';
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const lines = () => {
    const s = source();
    return [-5, 0, 5].map((o) => new Phaser.Geom.Line(s.x + o, s.y, fx + o, FLOOR_Y));
  };
  return add(scene, {
    kind: 'sweep',
    update(dt) {
      t += dt;
      const s = source();
      g.clear();
      if (state === 'aim') {
        ax += (p.x - ax) * Math.min(1, dt * 5);
        g.lineStyle(1, 0xff8080, 0.6).lineBetween(s.x, s.y, ax, FLOOR_Y);
        g.fillStyle(0xff3020, 0.35).fillCircle(s.x, s.y, 20);
        if (t >= T_AIM) {
          state = 'blink';
          dir = p.x < W / 2 ? 1 : -1; // 広い側へ走る
          fx = Phaser.Math.Clamp(p.x - dir * 70, 20, W - 20);
          endX = Phaser.Math.Clamp(fx + dir * length, 20, W - 20);
          lastTrail = fx;
        }
      } else if (state === 'blink') {
        if (Math.floor((t - T_AIM) / 0.07) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(s.x, s.y, fx, FLOOR_Y);
        g.fillStyle(0xff3020, 0.55).fillCircle(s.x, s.y, 24);
        g.fillStyle(0xffd080, 0.8).fillEllipse(fx, FLOOR_Y, 40, 10);
        if (t >= T_AIM + T_BLINK) {
          state = 'fire';
          burn(scene, fx, 44, trailLife);
        }
      } else if (state === 'fire') {
        // 効果音：光線が床を焼きながら走る「ジジジジ」
        fx += dir * speed * dt;
        if ((dir > 0 && fx >= endX) || (dir < 0 && fx <= endX)) {
          fx = endX;
          state = 'done';
        }
        if (Math.abs(fx - lastTrail) >= 40) {
          lastTrail = fx;
          burn(scene, fx, 44, trailLife);
        }
        g.lineStyle(16, 0xff5020, 0.45).lineBetween(s.x, s.y, fx, FLOOR_Y);
        g.lineStyle(6, 0xfff0e0, 1).lineBetween(s.x, s.y, fx, FLOOR_Y);
        g.fillStyle(0xfff0c0, 0.9).fillCircle(fx, FLOOR_Y - 2, 10);
      } else {
        return false;
      }
      return true;
    },
    hit: (r) => state === 'fire' && lines().some((l) => Phaser.Geom.Intersects.LineToRectangle(l, r)),
    destroy: () => g.destroy(),
  });
}

// ---------- 目から直接撃つ横の光線（フェーズ3の最後の意地悪） ----------
// (x, y) から dir の向きへ、画面の端まで。0.45秒 赤く点滅（予告）→ 0.3秒 光線
export function eyeShot(scene, { x, y, dir, blink = 0.45, fire = 0.3 }) {
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const x1 = dir > 0 ? W : 0;
  let t = 0;
  const firing = () => t >= blink && t < blink + fire;
  return add(scene, {
    kind: 'eyeShot',
    update(dt) {
      t += dt;
      if (t >= blink + fire) return false;
      g.clear();
      if (t < blink) {
        if (Math.floor(t / 0.06) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(x, y, x1, y);
        g.fillStyle(0xff3020, 0.55).fillCircle(x - dir * 16, y - 9, 26);
      } else {
        // 効果音：光線「ビッ」
        g.fillStyle(0xff5020, 0.45).fillRect(Math.min(x, x1), y - 12, Math.abs(x1 - x), 24);
        g.fillStyle(0xfff0e0, 1).fillRect(Math.min(x, x1), y - 5, Math.abs(x1 - x), 10);
      }
      return true;
    },
    hit: (r) => firing() && r.top < y + BEAM_HALF && r.bottom > y - BEAM_HALF && (dir > 0 ? r.right > x : r.left < x),
    destroy: () => g.destroy(),
  });
}

// ---------- 弾幕（フェーズ3） ----------
// 本体の5つの目から火の玉を撃つ。輪 → らせん → 狙い撃ち → 波 の順（数字は上の BARRAGE）。
// どの模様も、撃つ前に撃つ目が telegraph 秒光る（波は、画面の左右の端も光る）。
//   eyePos(slot)：目の位置、chargeEye(slot, 秒)：目を光らせる、aimAt()：狙う場所（プレイヤーの体の中心）
// 火の玉がすべて消えたら終わる（シーンは、それを待ってから次の攻撃へ進む）。duration は撃ち終わるまでの目安（秒）
export function barrage(scene, { eyePos, chargeEye, aimAt }) {
  const C = BARRAGE;
  const T = C.telegraph;
  const bullets = [];
  const events = [];
  const on = (at, fn) => events.push({ at, fn });
  const shoot = (x, y, angle, speed) => bullets.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  let edgeWarnUntil = -1;
  let t = 0;
  let at = 0;

  // 1. 輪
  for (let k = 0; k < C.ring.rings; k++) {
    const t0 = at + k * C.ring.interval;
    on(t0, () => chargeEye(C.ring.eye, T));
    on(t0 + T, () => {
      // 効果音：ぼわっと広がる
      const o = eyePos(C.ring.eye);
      const p = aimAt();
      const step = (Math.PI * 2) / C.ring.count;
      const offset = (k * step) / 2; // 2つめの輪は半分ずらす
      const gapIdx = Math.round((Math.atan2(p.y - o.y, p.x - o.x) - offset) / step);
      const half = Math.floor(C.ring.gap / 2);
      for (let i = 0; i < C.ring.count; i++) {
        const d = (((i - gapIdx + half) % C.ring.count) + C.ring.count) % C.ring.count;
        if (d < C.ring.gap) continue; // すき間（プレイヤーの方向）
        shoot(o.x, o.y, offset + i * step, C.ring.speed);
      }
    });
  }
  at += (C.ring.rings - 1) * C.ring.interval + T + C.pause;

  // 2. らせん
  on(at, () => chargeEye(C.spiral.eye, T));
  const s0 = at + T;
  const dur = C.spiral.duration;
  const spiralAngle = (tt) => (tt < dur / 2 ? C.spiral.turn * tt : C.spiral.turn * (dur - tt)); // 半分で逆回転
  for (let tt = 0; tt < dur; tt += C.spiral.interval) {
    on(s0 + tt, () => {
      // 効果音：しゅるしゅると撒く
      const o = eyePos(C.spiral.eye);
      for (let a = 0; a < C.spiral.arms; a++) shoot(o.x, o.y, spiralAngle(tt) + (a * Math.PI * 2) / C.spiral.arms, C.spiral.speed);
    });
  }
  at = s0 + dur + C.pause;

  // 3. 狙い撃ち
  C.aimed.eyes.forEach((eye, j) => {
    const t0 = at + j * C.aimed.stagger;
    on(t0, () => chargeEye(eye, T));
    for (let s = 0; s < C.aimed.shots; s++) {
      on(t0 + T + s * C.aimed.interval, () => {
        // 効果音：ぴゅっ
        const o = eyePos(eye);
        const p = aimAt();
        shoot(o.x, o.y, Math.atan2(p.y - o.y, p.x - o.x), C.aimed.speed);
      });
    }
  });
  at += (C.aimed.eyes.length - 1) * C.aimed.stagger + T + (C.aimed.shots - 1) * C.aimed.interval + C.pause;

  // 4. 波
  on(at, () => {
    chargeEye(0, T);
    chargeEye(4, T);
    edgeWarnUntil = at + T;
  });
  on(at + T, () => {
    // 効果音：うねる火の列
    const Wv = C.wave;
    for (const from of [-1, 1]) {
      for (let i = 0; i < Wv.perSide; i++) {
        bullets.push({
          x: from < 0 ? -10 - i * Wv.spacing : W + 10 + i * Wv.spacing,
          y: Wv.baseY,
          vx: -from * Wv.speed,
          vy: 0,
          wave: { t0: at + T, phase: i * Wv.phaseStep + (from > 0 ? Math.PI : 0), limit: from < 0 ? W * Wv.reach : W * (1 - Wv.reach) },
        });
      }
    }
  });
  const duration = at + T;
  events.sort((a, b) => a.at - b.at);

  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const h = add(scene, {
    kind: 'barrage',
    duration,
    get bullets() {
      return bullets;
    },
    update(dt) {
      t += dt;
      while (events.length && events[0].at <= t) events.shift().fn();
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx * dt;
        if (b.wave) b.y = C.wave.baseY + C.wave.amp * Math.sin(C.wave.freq * (t - b.wave.t0) + b.wave.phase);
        else b.y += b.vy * dt;
        const waveEnd = b.wave && (b.vx > 0 ? b.x > b.wave.limit : b.x < b.wave.limit); // 波の列は reach まで進んだら消える
        const gone = waveEnd || (b.vx <= 0 && b.x < -80) || (b.vx >= 0 && b.x > W + 80) || (b.vy <= 0 && b.y < -40) || b.y > FLOOR_Y - 2;
        if (gone) {
          if (b.y > FLOOR_Y - 2 && Math.random() < 0.3) sparks(scene, b.x, FLOOR_Y - 4);
          bullets.splice(i, 1);
        }
      }
      g.clear();
      // 波の予告：画面の左右の端が、列の通る高さで光る
      if (t < edgeWarnUntil) {
        const a = 0.5 + 0.4 * Math.sin(t * 40);
        const y0 = C.wave.baseY - C.wave.amp - 12;
        const hgt = C.wave.amp * 2 + 24;
        g.fillStyle(0xffc060, a).fillRect(0, y0, 10, hgt).fillRect(W - 10, y0, 10, hgt);
      }
      for (const b of bullets) {
        // 波の列は、消える手前で薄くなる（ここで消えると分かるように）
        const fade = b.wave ? Phaser.Math.Clamp(Math.abs(b.wave.limit - b.x) / 60, 0.25, 1) : 1;
        g.fillStyle(0xff6a20, 0.4 * fade).fillCircle(b.x, b.y, C.visualR);
        g.fillStyle(0xffa040, 0.95 * fade).fillCircle(b.x, b.y, C.visualR * 0.7);
        g.fillStyle(0xfff0c0, fade).fillCircle(b.x, b.y, C.visualR * 0.4);
      }
      return events.length > 0 || bullets.length > 0;
    },
    hit: (r) => bullets.some((b) => Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(b.x, b.y, C.hitR), r)),
    destroy: () => g.destroy(),
  });
  return h;
}

// ---------- フレアの雨（フェーズ3） ----------
// 上から小さなフレア弾が横一列に降る。すき間は1マス分だけ。予告：降る直前に、天井側に点が並ぶ（すき間のところだけ点がない）
export function flareRain(scene, gapC, { preview = 0.8, speed = 420 } = {}) {
  // すき間：プレイヤーの中心がすき間の中心から左右 SAFE_HALF 以内なら当たらない。
  // 当たり判定の四角は幅8（中心から左右4）なので、当たらない幅の半分は SAFE_HALF + 4。
  // いちばん内側の玉（半径6）はそのすぐ外に置くので、見た目のすき間（玉のふちの間・予告の点のない部分）と、よけられる範囲が一致する
  const SAFE_HALF = 24;
  const GAP_HALF = SAFE_HALF + 4; // 当たらない幅の半分（= いちばん内側の玉のふちまで）
  const R = 6;
  gapC = Phaser.Math.Clamp(gapC, 40, W - 40);
  const xs = [];
  for (let x = gapC + GAP_HALF + R; x < W + R; x += TILE) xs.push(x);
  for (let x = gapC - GAP_HALF - R; x > -R; x -= TILE) xs.push(x);
  let t = 0;
  let y = -8;
  const g = scene.add.graphics().setDepth(FX_DEPTH + 3);
  return add(scene, {
    kind: 'rain',
    update(dt) {
      t += dt;
      g.clear();
      if (t < preview) {
        const k = t / preview;
        const a = (0.4 + 0.6 * k) * (0.75 + 0.25 * Math.sin(t * 40));
        // 降ってくる玉と同じ大きさの点（点のない部分が、そのまま当たらない幅）
        for (const x of xs) {
          g.fillStyle(0xffc060, a * 0.35).fillCircle(x, 6, R);
          g.fillStyle(0xffc060, a).fillCircle(x, 6, 2.5);
        }
        // すき間の両側に目印（いちばん内側の玉のふち）
        g.fillStyle(0xffffff, a).fillRect(gapC - GAP_HALF - 1, 0, 2, 12).fillRect(gapC + GAP_HALF - 1, 0, 2, 12);
        return true;
      }
      // 効果音：ざあっと降る火の雨
      y += speed * dt;
      if (y > FLOOR_Y - 4) return false;
      for (const x of xs) {
        g.fillStyle(0xff7020, 0.9).fillCircle(x, y, R);
        g.fillStyle(0xfff0c0).fillCircle(x, y, 3);
      }
      return true;
    },
    hit: (r) => t >= preview && r.top < y + R && r.bottom > y - R && !(r.left >= gapC - GAP_HALF && r.right <= gapC + GAP_HALF),
    destroy: () => g.destroy(),
  });
}

// ---------- 偽の目の破裂（フェーズ3） ----------
// 踏まれた偽の目が0.3秒ふくらんで（予告）、破裂する。真下の床が燃え、炎のかけらが左右へ低く飛び散る
export function eyeBurst(scene, x, y) {
  burn(scene, x, 96, 2.0);
  for (const side of [-1, 1]) {
    for (const deg of [25, 45, 65]) {
      const a = Phaser.Math.DegToRad(deg);
      shard(scene, x, y, side * Math.cos(a) * 260, -Math.sin(a) * 260);
    }
  }
}

function shard(scene, x, y, vx, vy) {
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  return add(scene, {
    kind: 'shard',
    update(dt) {
      vy += 700 * dt;
      x += vx * dt;
      y += vy * dt;
      if (y > FLOOR_Y - 3) {
        sparks(scene, x, FLOOR_Y - 3);
        return false;
      }
      g.clear();
      g.fillStyle(0xff7020, 0.5).fillCircle(x, y, 9);
      g.fillStyle(0xffe0a0).fillCircle(x, y, 4.5);
      return true;
    },
    hit: (r) => Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(x, y, 5), r),
    destroy: () => g.destroy(),
  });
}

// ---------- 溶岩の波（ピンチ） ----------
// 画面の左右の端から巨大な溶岩の波が迫り、duration 秒で中央に届く
export function lavaWaves(scene, duration = 10) {
  const g = scene.add.graphics().setDepth(FX_DEPTH + 2);
  let t = 0;
  let front = 0;
  const drawSide = (side) => {
    // side -1：左から、1：右から
    const pts = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const d = (front * i) / steps; // 端からの距離
      const near = Math.max(0, 1 - (front - d) / 120); // 波の先ほど高い
      const hgt = 90 + 150 * near ** 2 + Math.sin(t * 4 + d * 0.05) * 8;
      pts.push({ x: side < 0 ? d : W - d, y: FLOOR_Y - hgt });
    }
    const edge = side < 0 ? 0 : W;
    const poly = [{ x: edge, y: 540 }, ...pts, { x: pts[pts.length - 1].x, y: 540 }];
    g.fillStyle(0xff4a10, 0.95).fillPoints(poly, true);
    g.lineStyle(4, 0xffd060, 1).strokePoints(pts);
  };
  return add(scene, {
    kind: 'lava',
    update(dt) {
      t += dt;
      // 効果音：ごうごうと迫る溶岩
      front = Math.min(W / 2 + 10, (W / 2 + 10) * (t / duration));
      g.clear();
      if (front > 1) {
        drawSide(-1);
        drawSide(1);
      }
      return true;
    },
    hit: (r) => front > 6 && (r.left < front - 6 || r.right > W - front + 6),
    destroy: () => g.destroy(),
    get front() {
      return front;
    },
  });
}

// ---------- 天井から落ちる溶岩のしずく（最終奥義） ----------
// 予告：天井にしずくがふくらみ、落ちる場所の床が光る（0.6秒）。そのあと真下へ落ちる。当たるとミス
export function lavaDrip(scene, x, { preview = 0.6, speed = 520 } = {}) {
  x = Phaser.Math.Clamp(x, 16, W - 16);
  const g = scene.add.graphics().setDepth(FX_DEPTH + 3);
  let t = 0;
  let y = 6;
  return add(scene, {
    kind: 'drip',
    update(dt) {
      t += dt;
      g.clear();
      if (t < preview) {
        const k = t / preview;
        const fl = 0.75 + 0.25 * Math.sin(t * 40);
        g.fillStyle(0xff5a10, 0.9).fillEllipse(x, 2, 10 + 6 * k, 6 + 10 * k);
        g.fillStyle(0xffe090, fl).fillCircle(x, 4 + 5 * k, 2 + 3 * k);
        g.fillStyle(0xff7a30, (0.25 + 0.5 * k) * fl).fillEllipse(x, FLOOR_Y, 20 + 20 * k, 8);
        return true;
      }
      // 効果音：ぽたっ…じゅっ
      y += speed * dt;
      if (y >= FLOOR_Y - 6) {
        sparks(scene, x, FLOOR_Y - 4);
        return false;
      }
      g.fillStyle(0xff5a10, 0.5).fillCircle(x, y, 11);
      g.fillStyle(0xff7a20).fillEllipse(x, y, 12, 16);
      g.fillStyle(0xffe090).fillCircle(x, y + 2, 4);
      return true;
    },
    hit: (r) => t >= preview && Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(x, y, 6), r),
    destroy: () => g.destroy(),
  });
}

// ---------- 小物 ----------
export function drawStalk(s, x0, y0, x1, y1, now) {
  s.clear();
  const wob = Math.sin(now / 120) * 10;
  const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(x0, y0), new Phaser.Math.Vector2((x0 + x1) / 2 + wob, (y0 + y1) / 2), new Phaser.Math.Vector2(x1, y1));
  s.lineStyle(14, 0xff6a20, 0.7);
  curve.draw(s, 24);
  s.lineStyle(9, 0x0a0304, 1);
  curve.draw(s, 24);
}

// 目（白目・赤い虹彩・縦長の瞳）を g の (x, y) に描く。t：開き具合、dir：見る向き、s：大きさ、ring：まわりの黒い縁
export function drawEyeAt(g, x, y, s, dir, ring = false, t = 1) {
  if (ring) g.fillStyle(0x0a0304).fillCircle(x, y, 21 * s);
  if (t <= 0.05) {
    g.lineStyle(3, 0xff7a30, 0.9);
    g.beginPath();
    g.arc(x, y - 10 * s, 22 * s, Phaser.Math.DegToRad(30), Phaser.Math.DegToRad(150));
    g.strokePath();
    return;
  }
  const w = 40 * s;
  const h = 24 * s * t;
  g.fillStyle(0xf4e6d0).fillEllipse(x, y, w, h);
  g.fillStyle(0x9a1a0c).fillCircle(x + dir * 6 * s, y, Math.min(9 * s, h / 2));
  g.fillStyle(0x000000).fillEllipse(x + dir * 7 * s, y, 3 * s, Math.min(14 * s, h * 0.8));
}

export function sparks(scene, x, y) {
  for (let i = 0; i < 8; i++) {
    const d = scene.add.circle(x, y, 2, i % 2 ? 0xffd080 : 0xff7030).setDepth(FX_DEPTH);
    const a = -Math.PI * (0.1 + Math.random() * 0.8);
    scene.tweens.add({ targets: d, x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 26, alpha: 0, duration: 350, onComplete: () => d.destroy() });
  }
}
