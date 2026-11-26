import Phaser from 'phaser';
import { Sound } from '../systems/Sound.js';

// ボス戦の攻撃（DESIGN.md「ボス戦」）。
// どの攻撃も「危険物（hazard）」で、BossScene が毎フレーム update(dt) を呼び、プレイヤーの当たり判定を hit(rect) で聞く。
//   update(dt) が false を返したら消える。ミスしたときはシーンが destroy() してまとめて消す。
//   predict(rect, d)：d 秒後に rect に当たるか（まだ出ていない攻撃は考えない）。人が予告を見てよけるのと同じ情報で、
//   テスト用のプレイヤー役（自動でよけるボット）が「よけられるか」を確かめるのに使う。ゲームの流れには使わない。
// 時間はすべて update の dt で進める（タイマーやトゥイーンを使わないので、ミスで消したあとに続きが動くことがない）。
// 位置は「出てからの時間」の式で決める（予測と実際がずれないように）。
// どの攻撃にも予告をつける（最低0.3秒。速い攻撃ほど予告を目立たせる）。
// 深さ FX_DEPTH 以上に描くので、フェーズ3の暗闇（深さ20）の中でも予告・炎・光線は見える。

export const W = 960;
export const FLOOR_Y = 440;
export const FX_DEPTH = 25;
export const TILE = 16;
export const STAND_BEAM_Y = FLOOR_Y - 13; // 立っている高さの光線（ジャンプでよける）
export const JUMP_BEAM_Y = FLOOR_Y - 64; // ジャンプの高さの光線（地面にいればよけられる）
const BEAM_HALF = 8; // 光線の当たり判定の太さ（半分）

// ---------- フェーズ3の火の玉（弾幕・狙い撃ち）の数字。セットごと（1〜3セット目）に調整できる ----------
// 時間は秒、速さは px/秒（最大 MAX_BULLET_SPEED）、角度はラジアン。火の玉はゆっくり（見てから動いてよけられる速さ）
export const MAX_BULLET_SPEED = 220;
export const BULLET = {
  telegraph: 0.4, // 撃つ前に、撃つ目が光る時間（予告）
  visualR: 8, // 火の玉の見た目の半径
  hitR: 4, // 当たり判定の半径（見た目の半分。かすっても当たらない）
};
// 弾幕（フレアの雨のあと）。輪 → らせん → 狙い撃ち → 波（→ 3セット目は最後に一斉射撃）
//   speedMul：このセットの火の玉の速さの倍率、pause：模様と模様のあいだ
//   ring：eyes の目から同時に輪を撃つ（rings 回、interval 秒おき）。count 個の輪に gap 個ぶんのすき間。
//         すき間は1つめの目がプレイヤーの方向、2つめ以降の目は gapShift px ずつ横にずらした方向（それぞれ別の方向）
//   spiral：sources の目から回転しながら撒く（dir：回転の向き、arms：何方向）。半分のところで1回だけ向きが逆になる
//   aimed：eyes の目から、プレイヤーを狙って shots 連射（左の目のあと stagger 秒おいて右の目）。fan 方向の扇形（真ん中が狙い）
//   wave：画面の左右の端から、上下に揺れながら横に進む火の玉の列。rows の段（baseY ± amp）。
//         左からの列は画面の左 reach、右からの列は右 reach を通って消える（どこに立っていても少なくとも1列は通る）
//   finale：最後に eyes の目すべてから輪を同時に撃つ。すき間はどの輪も、撃った瞬間はプレイヤーの方向（必ず1か所残す）。
//         火の玉は進む向きに対して横に揺れながら（蛇行しながら）飛び、輪全体もゆっくり回る。
//         sway：揺れ（amp：左右の幅 px、freq：速さ rad/秒。目ごとに phaseStep ずつタイミングをずらす）、
//         spin：輪の回転の速さ（rad/秒。目から spinRadius px までの速さで、その先は横向きの速さが一定になるよう、ゆるやかになる）。spinDirs：目ごとの回転の向き（1 / -1）。揺れと回転で、すき間の位置も少しずつ動く
//         （揺れ・回転を足した実際の速さも MAX_BULLET_SPEED を超えないように、数字を決めている）
const LOW_ROW = { baseY: FLOOR_Y - 30, amp: 24, phase: 0 }; // 立っている高さにかかる段（低いところはジャンプでくぐる）
const HIGH_ROW = { baseY: FLOOR_Y - 92, amp: 24, phase: Math.PI }; // 上の段（下の段と逆に揺れる。小さく跳べばあいだを通れる）
const SET2_BARRAGE = {
  speedMul: 1.1,
  pause: 0.4,
  ring: { eyes: [1, 3], rings: 2, interval: 1.0, count: 48, gap: 3, speed: 140, gapShift: 150 },
  spiral: { sources: [{ eye: 2, dir: 1, arms: 3 }, { eye: 0, dir: -1, arms: 2 }, { eye: 4, dir: -1, arms: 2 }], duration: 1.6, interval: 0.11, turn: 2.6, speed: 145 },
  aimed: { eyes: [0, 4], shots: 4, interval: 0.24, stagger: 0.6, speed: 160, fan: 3, fanAngle: 0.3 },
  wave: { rows: [LOW_ROW, HIGH_ROW], perSide: 3, spacing: 60, speed: 165, freq: 3.0, phaseStep: 0.9, reach: 0.6 },
  finale: null,
};
export const BARRAGE_SETS = [
  // 1セット目
  {
    speedMul: 1,
    pause: 0.4,
    ring: { eyes: [2], rings: 3, interval: 0.8, count: 56, gap: 3, speed: 140, gapShift: 0 },
    spiral: { sources: [{ eye: 2, dir: 1, arms: 4 }], duration: 1.6, interval: 0.08, turn: 2.8, speed: 150 },
    aimed: { eyes: [0, 4], shots: 5, interval: 0.18, stagger: 0.55, speed: 180, fan: 1, fanAngle: 0 },
    wave: { rows: [LOW_ROW], perSide: 3, spacing: 52, speed: 180, freq: 3.2, phaseStep: 0.9, reach: 0.6 },
    finale: null,
  },
  // 2セット目（1回踏まれた後）
  SET2_BARRAGE,
  // 3セット目（2回踏まれた後）：2セット目を速さ1.2倍・模様のあいだを半分にして休みなく。最後に5つの目から一斉射撃
  {
    ...SET2_BARRAGE,
    speedMul: 1.2,
    pause: 0.2,
    finale: {
      eyes: [0, 1, 2, 3, 4],
      count: 32,
      gap: 4,
      speed: 140,
      sway: { amp: 14, freq: 3.4, phaseStep: (Math.PI * 2) / 5 },
      spin: 0.18,
      spinRadius: 300, // 目からこれより遠くでは、回転による横向きの速さを増やさない（速さが MAX_BULLET_SPEED を超えないように）
      spinDirs: [1, -1, 1, -1, 1],
    },
  },
];
// フレアの雨のあとの後半で、床をなぞる光線・燃える叩きつけに重ねる、左右の目からの狙い撃ち（3連射）
export const P3_VOLLEY = { eyes: [0, 4], shots: 3, interval: 0.18, stagger: 0.35, speed: 170 };

function add(scene, h) {
  let t = 0;
  const hz = {
    ...h,
    get t() {
      return t;
    },
    update(dt) {
      t += dt;
      return h.step(t, dt);
    },
    hit: (r) => h.hitAt(r, t),
    predict: (r, d) => h.hitAt(r, t + d),
  };
  if (h.extra) Object.defineProperties(hz, Object.getOwnPropertyDescriptors(h.extra()));
  scene.addHazard(hz);
  return hz;
}

// ---------- 各フェーズの最初の攻撃（DESIGN.md「ボス戦」共通ルール） ----------
// フェーズの最初（やり直しも）の攻撃だけ、予告を FIRST_WARN 倍にする。同じ瞬間（30ミリ秒以内）に出た攻撃はすべて。
// BossScene が scene.firstWarn = { at: null, extra: 0 } を置く。のびた予告のぶん（秒）は extra に残し、
// BossScene の次の待ち（w）にたして、そのあとの攻撃の間隔がつまらないようにする
export const FIRST_WARN = 2;
function firstWarnMul(scene, previewSec) {
  const f = scene.firstWarn;
  if (!f) return 1;
  if (f.at === null) f.at = scene.time.now;
  if (scene.time.now - f.at > 30) {
    scene.firstWarn = null;
    return 1;
  }
  f.extra = Math.max(f.extra, previewSec * (FIRST_WARN - 1));
  return FIRST_WARN;
}

// ---------- 触手の叩きつけ ----------
// style 'shadow'（フェーズ1）：落ちる場所に影が広がる。'fire'（フェーズ2・3）：炎をまとい、落ちる場所の地面が赤く光る。
// burnLife：落ちた場所のまわりが燃え続ける秒数
export function slam(scene, x, { preview = 0.8, stay = 0.45, style = 'shadow', burnLife = 0 } = {}) {
  x = Phaser.Math.Clamp(x, 30, W - 30);
  preview *= firstWarnMul(scene, preview); // フェーズの最初の攻撃は、予告が長い（0.8秒 → 1.6秒）
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  const warn = scene.add.graphics().setDepth(FX_DEPTH - 1);
  const top = -10;
  const DROP = 0.15;
  const BACK = 0.38;
  const END = preview + DROP + stay + BACK;
  const fire = style === 'fire';
  let impacted = false;
  const tip = (tt) => {
    const t1 = tt - preview;
    if (t1 < 0) return top;
    if (t1 < DROP) return top + (FLOOR_Y + 4 - top) * (t1 / DROP) ** 2;
    if (t1 < DROP + stay) return FLOOR_Y + 4;
    if (t1 < DROP + stay + BACK) return FLOOR_Y + 4 - (FLOOR_Y + 4 - top) * Phaser.Math.Easing.Sine.In((t1 - DROP - stay) / BACK);
    return top;
  };
  return add(scene, {
    kind: 'slam',
    step(t) {
      const k = Math.min(1, t / preview);
      warn.clear();
      if (t < preview + DROP) {
        if (fire) {
          const fl = 0.7 + 0.3 * Math.sin(t * 45);
          warn.fillStyle(0xff3010, 0.12 + 0.18 * k).fillRect(x - 26, 0, 52, FLOOR_Y);
          warn.fillStyle(0xff6030, (0.3 + 0.5 * k) * fl).fillEllipse(x, FLOOR_Y, 100, 26);
          warn.fillStyle(0xffd080, (0.5 + 0.5 * k) * fl).fillRect(x - 32, FLOOR_Y - 2, 64, 4);
        } else {
          warn.fillStyle(0x000000, 0.35 + 0.6 * k).fillEllipse(x, FLOOR_Y + 1, 32 + 52 * k, 9 + 9 * k);
          warn.lineStyle(2, 0xff3a14, 0.3 + 0.6 * k).strokeEllipse(x, FLOOR_Y + 1, 32 + 52 * k, 9 + 9 * k);
        }
      }
      if (t >= preview + DROP && !impacted) {
        impacted = true;
        // 効果音：床に叩きつける「ドン」
        Sound.play('slam');
        scene.cameras.main.shake(140, 0.006);
        if (burnLife) burn(scene, x, 56, burnLife);
      }
      if (t >= END) return false;
      const tipY = tip(t);
      g.clear();
      if (tipY <= top) return true;
      const wob = Math.sin(scene.time.now / 60) * 2;
      const rim = fire ? 0xffb040 : 0xff6a20;
      g.fillStyle(rim, 0.85).fillRect(x - 22 + wob, top, 44, tipY - top - 10);
      g.fillStyle(0x0a0304).fillRect(x - 14 + wob, top, 28, tipY - top - 10);
      g.fillStyle(rim, 0.85).fillCircle(x, tipY - 14, 22);
      g.fillStyle(0x0a0304).fillCircle(x, tipY - 14, 14);
      if (fire) {
        for (let yy = top + 10; yy < tipY - 20; yy += 18) {
          const s = 6 + Math.random() * 8;
          g.fillStyle(0xffd060, 0.8).fillTriangle(x - 22, yy, x - 22, yy + 12, x - 22 - s, yy + 4);
          g.fillStyle(0xffd060, 0.8).fillTriangle(x + 22, yy, x + 22, yy + 12, x + 22 + s, yy + 4);
        }
      }
      return true;
    },
    hitAt(r, tt) {
      if (tt >= preview && tt < END && r.right > x - 18 && r.left < x + 18 && r.top < tip(tt)) return true;
      // 予測用：落ちたあとに燃える床（実際の燃える床は、落ちた瞬間に別の危険物として出る）
      const b0 = preview + DROP;
      return burnLife > 0 && tt >= b0 && tt < b0 + burnLife - 0.2 && burnHit(r, x, 56);
    },
    destroy() {
      g.destroy();
      warn.destroy();
    },
  });
}

// ---------- 燃える床 ----------
// 幅 w の床が life 秒燃え続ける。最後の0.4秒で炎が小さくなり、消える0.2秒前から触れても大丈夫
const burnHit = (r, x, w) => r.bottom > FLOOR_Y - 12 && r.right > x - w / 2 + 3 && r.left < x + w / 2 - 3;
export function burn(scene, x, w, life) {
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  return add(scene, {
    kind: 'burn',
    step(t) {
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
    hitAt: (r, tt) => tt < life - 0.2 && burnHit(r, x, w),
    destroy: () => g.destroy(),
  });
}

// ---------- 放物線のフレア弾（フェーズ1） ----------
// 落ちる場所（軌道の先端）の床が光って予告する
export function flare(scene, from, tx) {
  tx = Phaser.Math.Clamp(tx, 20, W - 20);
  const T = 1.35;
  const grav = 520;
  const x0 = from.x;
  const y0 = from.y;
  const vx = (tx - x0) / T;
  const vy0 = (FLOOR_Y - 6 - y0 - 0.5 * grav * T * T) / T;
  const pos = (tt) => ({ x: x0 + vx * tt, y: y0 + vy0 * tt + 0.5 * grav * tt * tt });
  // 効果音：ぼっ、と火の玉を吐く音
  Sound.play('flareShoot');
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  return add(scene, {
    kind: 'flare',
    step(t) {
      const { x, y } = pos(t);
      if (y >= FLOOR_Y - 6) {
        // 効果音：床で弾ける「じゅっ」
        Sound.play('sizzle');
        sparks(scene, x, FLOOR_Y - 4);
        return false;
      }
      const k = Math.min(1, t / T);
      g.clear();
      g.fillStyle(0xff8030, 0.15 + 0.35 * k).fillEllipse(tx, FLOOR_Y, 24 + 30 * k, 8 + 6 * k);
      g.lineStyle(2, 0xffe0a0, 0.3 + 0.6 * k).strokeEllipse(tx, FLOOR_Y, 24 + 30 * k, 8 + 6 * k);
      g.fillStyle(0xffa040, 0.35).fillCircle(x, y, 14);
      g.fillStyle(0xff7020).fillCircle(x, y, 8);
      g.fillStyle(0xfff4d0).fillCircle(x, y, 5);
      return true;
    },
    hitAt(r, tt) {
      const { x, y } = pos(tt);
      return y < FLOOR_Y - 6 && Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(x, y, 6), r);
    },
    destroy: () => g.destroy(),
  });
}

// ---------- 床を這う黒い影（フェーズ1） ----------
export function crawler(scene, dir, speed) {
  const WARN = 0.6 * firstWarnMul(scene, 0.6);
  const startX = dir > 0 ? -40 : W + 40;
  const xAt = (tt) => startX + dir * speed * Math.max(0, tt - WARN);
  const g = scene.add.graphics().setDepth(FX_DEPTH);
  // 効果音：ずずず、と床を這う音
  Sound.play('crawl');
  return add(scene, {
    kind: 'crawler',
    step(t) {
      g.clear();
      if (t < WARN) {
        const a = Math.sin((t / WARN) * Math.PI);
        g.fillStyle(0x000000, 0.8 * a).fillEllipse(dir > 0 ? 0 : W, FLOOR_Y, 70, 18);
        g.lineStyle(2, 0xff3a14, 0.7 * a).strokeEllipse(dir > 0 ? 0 : W, FLOOR_Y, 70, 18);
        return true;
      }
      const x = xAt(t);
      g.fillStyle(0x000000, 0.9).fillEllipse(x, FLOOR_Y - 6, 48, 14);
      for (let k = 0; k < 4; k++) {
        const tx = x - dir * (10 + k * 7);
        g.fillStyle(0x000000, 0.8).fillTriangle(tx - 4, FLOOR_Y - 8, tx + 4, FLOOR_Y - 8, tx, FLOOR_Y - 18 - Math.abs(Math.sin(t * 10 + k)) * 8);
      }
      return !((dir > 0 && x > W + 50) || (dir < 0 && x < -50));
    },
    hitAt(r, tt) {
      const x = xAt(tt);
      return tt >= WARN && r.right > x - 20 && r.left < x + 20 && r.bottom > FLOOR_Y - 14;
    },
    destroy: () => g.destroy(),
  });
}

// ---------- 目の光線（横一直線） ----------
// 目が茎の先について画面の端（side：-1 左 / 1 右）まで伸び、高さ y で横一直線に撃つ。
//   0.45秒 伸びる → 0.6秒 細い照準線 → 0.4秒 照準線が赤く点滅 → 0.35秒 太い光線 → 0.4秒 戻る
//   （フェーズの最初の攻撃のときは、細い照準線が2倍の1.2秒）
// root()：茎の根元（本体の上の位置）を返す関数
export const HBEAM_FIRE_AT = 0.45 + 0.6 + 0.4; // 出てから撃つまで（秒）
export function hbeam(scene, { y, side, root }) {
  const ex = side < 0 ? 22 : W - 22;
  const T_GO = 0.45;
  const T_AIM = 0.6 * firstWarnMul(scene, 0.6);
  const T_BLINK = 0.4;
  const T_FIRE = 0.35;
  const T_BACK = 0.4;
  const END = T_GO + T_AIM + T_BLINK + T_FIRE + T_BACK;
  const FIRE_AT = T_GO + T_AIM + T_BLINK;
  const stalk = scene.add.graphics().setDepth(FX_DEPTH);
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const dir = -side;
  const firing = (tt) => tt >= FIRE_AT && tt < FIRE_AT + T_FIRE;
  return add(scene, {
    kind: 'hbeam',
    step(t, dt) {
      if (t >= END) return false;
      const r0 = root();
      let k;
      if (t < T_GO) k = Phaser.Math.Easing.Sine.Out(t / T_GO);
      else if (t < END - T_BACK) k = 1;
      else k = 1 - Phaser.Math.Easing.Sine.In((t - (END - T_BACK)) / T_BACK);
      const eyeX = r0.x + (ex - r0.x) * k;
      const eyeY = r0.y + (y - r0.y) * k;
      drawStalk(stalk, r0.x, r0.y, eyeX, eyeY, scene.time.now);
      g.clear();
      const x0 = eyeX + dir * 16;
      const x1 = dir > 0 ? W : 0;
      const ta = t - T_GO;
      if (ta >= 0 && ta < T_AIM) {
        // 効果音：光をためる「キィィ…」
        if (ta - dt < 0) Sound.play('charge');
        g.lineStyle(1, 0xff8080, 0.55).lineBetween(x0, y, x1, y);
      } else if (ta >= T_AIM && ta < T_AIM + T_BLINK) {
        if (Math.floor(ta / 0.07) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(x0, y, x1, y);
        g.fillStyle(0xff3020, 0.5).fillCircle(eyeX, eyeY, 26);
      } else if (firing(t)) {
        // 効果音：光線「ビーッ」
        if (t - dt < FIRE_AT) Sound.play('beam');
        g.fillStyle(0xff5020, 0.45).fillRect(Math.min(x0, x1), y - 12, Math.abs(x1 - x0), 24);
        g.fillStyle(0xfff0e0, 1).fillRect(Math.min(x0, x1), y - 5, Math.abs(x1 - x0), 10);
      }
      drawEyeAt(g, eyeX, eyeY, 0.9, dir, true);
      return true;
    },
    hitAt: (r, tt) => firing(tt) && r.top < y + BEAM_HALF && r.bottom > y - BEAM_HALF,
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
  const T_FIRE = T_AIM + T_BLINK;
  const p = scene.player;
  let ax = p.x;
  let locked = false;
  let fx0 = 0;
  let dir = 1;
  let endX = 0;
  let lastTrail = 0;
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const span = () => Math.abs(endX - fx0) / speed; // 走る時間
  const fxAt = (tt) => fx0 + dir * speed * Phaser.Math.Clamp(tt - T_FIRE, 0, span());
  const lines = (fx) => {
    const s = source();
    return [-5, 0, 5].map((o) => new Phaser.Geom.Line(s.x + o, s.y, fx + o, FLOOR_Y));
  };
  return add(scene, {
    kind: 'sweep',
    step(t, dt) {
      const s = source();
      g.clear();
      if (t < T_AIM) {
        if (t - dt <= 0) Sound.play('charge');
        ax += (p.x - ax) * Math.min(1, dt * 5);
        g.lineStyle(1, 0xff8080, 0.6).lineBetween(s.x, s.y, ax, FLOOR_Y);
        g.fillStyle(0xff3020, 0.35).fillCircle(s.x, s.y, 20);
        return true;
      }
      if (!locked) {
        locked = true;
        dir = p.x < W / 2 ? 1 : -1; // 広い側へ走る
        fx0 = Phaser.Math.Clamp(p.x - dir * 70, 20, W - 20);
        endX = Phaser.Math.Clamp(fx0 + dir * length, 20, W - 20);
        lastTrail = fx0;
      }
      if (t < T_FIRE) {
        if (Math.floor((t - T_AIM) / 0.07) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(s.x, s.y, fx0, FLOOR_Y);
        g.fillStyle(0xff3020, 0.55).fillCircle(s.x, s.y, 24);
        g.fillStyle(0xffd080, 0.8).fillEllipse(fx0, FLOOR_Y, 40, 10);
        return true;
      }
      if (t - dt < T_FIRE) {
        burn(scene, fx0, 44, trailLife);
        Sound.play('sweepBurn', { dur: span() });
      }
      if (t >= T_FIRE + span() + 0.05) return false;
      // 効果音：光線が床を焼きながら走る「ジジジジ」
      const fx = fxAt(t);
      if (Math.abs(fx - lastTrail) >= 40) {
        lastTrail = fx;
        burn(scene, fx, 44, trailLife);
      }
      g.lineStyle(16, 0xff5020, 0.45).lineBetween(s.x, s.y, fx, FLOOR_Y);
      g.lineStyle(6, 0xfff0e0, 1).lineBetween(s.x, s.y, fx, FLOOR_Y);
      g.fillStyle(0xfff0c0, 0.9).fillCircle(fx, FLOOR_Y - 2, 10);
      return true;
    },
    hitAt(r, tt) {
      if (!locked) return false; // 照準中は、どこを撃つかまだ決まっていない
      if (tt >= T_FIRE && tt < T_FIRE + span() + 0.05 && lines(fxAt(tt)).some((l) => Phaser.Geom.Intersects.LineToRectangle(l, r))) return true;
      // 予測用：光線が通ったあとの燃える床（場所 u は、光線が着いた時刻から trailLife 秒燃える）
      if (tt < T_FIRE || r.bottom <= FLOOR_Y - 12) return false;
      const lo = Math.max(Math.min(fx0, fxAt(tt)), r.left - 22 + 3);
      const hi = Math.min(Math.max(fx0, fxAt(tt)), r.right + 22 - 3);
      if (lo > hi) return false;
      const tc = (u) => T_FIRE + Math.abs(u - fx0) / speed; // u が燃え始めた時刻
      return tt >= Math.min(tc(lo), tc(hi)) && tt < Math.max(tc(lo), tc(hi)) + trailLife - 0.2;
    },
    destroy: () => g.destroy(),
  });
}

// ---------- 目から直接撃つ横の光線（フェーズ3の最後の意地悪） ----------
// (x, y) から dir の向きへ、画面の端まで。0.45秒 赤く点滅（予告）→ 0.3秒 光線
export function eyeShot(scene, { x, y, dir, blink = 0.45, fire = 0.3 }) {
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  const x1 = dir > 0 ? W : 0;
  const firing = (tt) => tt >= blink && tt < blink + fire;
  return add(scene, {
    kind: 'eyeShot',
    step(t, dt) {
      if (t >= blink + fire) return false;
      g.clear();
      if (t < blink) {
        if (Math.floor(t / 0.06) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(x, y, x1, y);
        g.fillStyle(0xff3020, 0.55).fillCircle(x - dir * 16, y - 9, 26);
      } else {
        // 効果音：光線「ビッ」
        if (t - dt < blink) Sound.play('zap');
        g.fillStyle(0xff5020, 0.45).fillRect(Math.min(x, x1), y - 12, Math.abs(x1 - x), 24);
        g.fillStyle(0xfff0e0, 1).fillRect(Math.min(x, x1), y - 5, Math.abs(x1 - x), 10);
      }
      return true;
    },
    hitAt: (r, tt) => firing(tt) && r.top < y + BEAM_HALF && r.bottom > y - BEAM_HALF && (dir > 0 ? r.right > x : r.left < x),
    destroy: () => g.destroy(),
  });
}

// ---------- 火の玉の群れ（弾幕・狙い撃ち） ----------
// 予定（at 秒に fn）を順に実行して火の玉を出す。火の玉がすべて消え、予定も残っていなければ終わる。
//   火の玉：{ ts（出た時刻）, x0, y0, vx, vy } はまっすぐ進む。wave があれば、横に進みながら baseY ± amp で上下に揺れる
function bulletField(scene, kind, build) {
  const C = BULLET;
  const bullets = [];
  const events = [];
  let edgeWarn = null; // 波の予告 { until, y0, h }
  let now = 0;
  const api = {
    on: (at, fn) => events.push({ at, fn }),
    shoot: (x, y, angle, speed) => {
      const v = Math.min(speed, MAX_BULLET_SPEED);
      bullets.push({ ts: now, x0: x, y0: y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v });
    },
    shootWave: (b) => bullets.push({ ...b, ts: now, vx: Math.sign(b.vx) * Math.min(Math.abs(b.vx), MAX_BULLET_SPEED) }),
    // 回る輪の火の玉：o から angle の向きへ speed で進みながら、輪ごと spin で回り、進む向きに対して横に揺れる
    shootOrbit: (o, angle, speed, { spin, spinRadius, amp, freq, phase }) =>
      bullets.push({ ts: now, x0: o.x, y0: o.y, orbit: { a0: angle, v: Math.min(speed, MAX_BULLET_SPEED), spin, spinRadius, amp, freq, phase } }),
    edgeWarn: (until, y0, h) => (edgeWarn = { until, y0, h }),
  };
  const duration = build(api);
  events.sort((a, b) => a.at - b.at);
  const pos = (b, tt) => {
    const d = tt - b.ts;
    if (b.wave) return { x: b.x0 + b.vx * d, y: b.wave.baseY + b.wave.amp * Math.sin(b.wave.freq * d + b.wave.phase) };
    if (b.orbit) {
      const O = b.orbit;
      const r = O.v * d;
      // 回転：目の近くは spin で回り、spinRadius より外では横向きの速さ（spin × spinRadius）が一定のまま、ゆるやかに回り続ける
      const d0 = O.spinRadius / O.v;
      const th = O.a0 + (d < d0 ? O.spin * d : O.spin * d0 * (1 + Math.log(d / d0)));
      // 横の揺れ（撃った直後は目の近くで暴れないよう、0.3秒かけて大きくする）
      const side = O.amp * Math.min(1, d / 0.3) * Math.sin(O.freq * d + O.phase);
      return { x: b.x0 + Math.cos(th) * r - Math.sin(th) * side, y: b.y0 + Math.sin(th) * r + Math.cos(th) * side };
    }
    return { x: b.x0 + b.vx * d, y: b.y0 + b.vy * d };
  };
  const gone = (b, q) => {
    if (b.wave) return b.vx > 0 ? q.x > b.wave.limit : q.x < b.wave.limit; // 波の列は reach まで進んだら消える
    if (b.orbit) return q.x < -80 || q.x > W + 80 || q.y < -60 || q.y > FLOOR_Y - 2; // 外へ広がるだけなので、画面の外に出たら消える
    return (b.vx <= 0 && q.x < -80) || (b.vx >= 0 && q.x > W + 80) || (b.vy <= 0 && q.y < -40) || q.y > FLOOR_Y - 2;
  };
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  return add(scene, {
    kind,
    extra: () => ({
      duration,
      get bullets() {
        return bullets;
      },
    }),
    step(t) {
      now = t;
      while (events.length && events[0].at <= t) events.shift().fn();
      g.clear();
      if (edgeWarn && t < edgeWarn.until) {
        const a = 0.5 + 0.4 * Math.sin(t * 40);
        g.fillStyle(0xffc060, a).fillRect(0, edgeWarn.y0, 10, edgeWarn.h).fillRect(W - 10, edgeWarn.y0, 10, edgeWarn.h);
      }
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        const q = pos(b, t);
        if (gone(b, q)) {
          if (q.y > FLOOR_Y - 2 && Math.random() < 0.3) sparks(scene, q.x, FLOOR_Y - 4);
          bullets.splice(i, 1);
          continue;
        }
        // 波の列は、消える手前で薄くなる（ここで消えると分かるように）
        const fade = b.wave ? Phaser.Math.Clamp(Math.abs(b.wave.limit - q.x) / 60, 0.25, 1) : 1;
        g.fillStyle(0xff6a20, 0.4 * fade).fillCircle(q.x, q.y, C.visualR);
        g.fillStyle(0xffa040, 0.95 * fade).fillCircle(q.x, q.y, C.visualR * 0.7);
        g.fillStyle(0xfff0c0, fade).fillCircle(q.x, q.y, C.visualR * 0.4);
      }
      return events.length > 0 || bullets.length > 0;
    },
    hitAt(r, tt) {
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      for (const b of bullets) {
        const q = pos(b, tt);
        if (Math.abs(q.x - cx) > 30 || Math.abs(q.y - cy) > 30) continue;
        if (!gone(b, q) && Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(q.x, q.y, C.hitR), r)) return true;
      }
      return false;
    },
    destroy: () => g.destroy(),
  });
}

// 輪：o から count 個の輪。すき間（gap 個ぶん）の中心を gapAngle の方向にする
function ringShots(api, o, { count, gap, speed }, gapAngle, offset = 0, orbit = null) {
  const step = (Math.PI * 2) / count;
  const gapIdx = Math.round((gapAngle - offset) / step);
  const half = Math.floor(gap / 2);
  for (let i = 0; i < count; i++) {
    const d = (((i - gapIdx + half) % count) + count) % count;
    if (d < gap) continue;
    if (orbit) api.shootOrbit(o, offset + i * step, speed, orbit);
    else api.shoot(o.x, o.y, offset + i * step, speed);
  }
}

// 狙い撃ち：eyes の目から順に（stagger 秒おき）shots 連射。fan > 1 なら扇形（真ん中がプレイヤー狙い）。最後に撃つ時刻を返す
function aimedShots(api, A, at, { chargeEye, eyePos, aimAngle }) {
  const T = BULLET.telegraph;
  let last = at;
  A.eyes.forEach((eye, j) => {
    const t0 = at + j * A.stagger;
    api.on(t0, () => chargeEye(eye, T));
    for (let s = 0; s < A.shots; s++) {
      const ts = t0 + T + s * A.interval;
      last = Math.max(last, ts);
      api.on(ts, () => {
        // 効果音：ぴゅっ
        Sound.play('shot');
        const o = eyePos(eye);
        const a0 = aimAngle(o);
        const fan = A.fan ?? 1;
        for (let f = 0; f < fan; f++) api.shoot(o.x, o.y, a0 + (f - (fan - 1) / 2) * (A.fanAngle ?? 0), A.speed);
      });
    }
  });
  return last;
}

// ---------- 弾幕（フェーズ3） ----------
// 本体の5つの目から火の玉を撃つ。輪 → らせん → 狙い撃ち → 波（→ 一斉射撃）の順（数字は上の BARRAGE_SETS）。
// どの模様も、撃つ前に撃つ目が telegraph 秒光る（波は、画面の左右の端も光る）。
//   set：0〜2（何セット目か）、eyePos(slot)：目の位置、chargeEye(slot, 秒)：目を光らせる、aimAt()：狙う場所（プレイヤーの体の中心）
// 火の玉がすべて消えたら終わる（シーンは、それを待ってから次の攻撃へ進む）
export function barrage(scene, { set, eyePos, chargeEye, aimAt }) {
  const S = BARRAGE_SETS[Math.min(set, BARRAGE_SETS.length - 1)];
  const T = BULLET.telegraph;
  const sp = (v) => v * S.speedMul;
  const aimAngle = (o, dx = 0) => {
    const p = aimAt();
    return Math.atan2(p.y - o.y, p.x + dx - o.x);
  };
  return bulletField(scene, 'barrage', (api) => {
    let at = 0;

    // 1. 輪（2つ以上の目なら同時に。すき間はそれぞれ別の方向）
    const R = S.ring;
    for (let k = 0; k < R.rings; k++) {
      const t0 = at + k * R.interval;
      api.on(t0, () => R.eyes.forEach((e) => chargeEye(e, T)));
      api.on(t0 + T, () => {
        // 効果音：ぼわっと広がる
        Sound.play('ringBurst');
        const toCenter = aimAt().x < W / 2 ? 1 : -1;
        R.eyes.forEach((e, j) => {
          const o = eyePos(e);
          const offset = ((k + j) * ((Math.PI * 2) / R.count)) / 2;
          ringShots(api, o, { ...R, speed: sp(R.speed) }, aimAngle(o, j * R.gapShift * toCenter), offset);
        });
      });
    }
    at += (R.rings - 1) * R.interval + T + S.pause;

    // 2. らせん（目ごとに回転の向きを決める。半分のところで1回だけ逆になる）
    const P = S.spiral;
    api.on(at, () => P.sources.forEach((s) => chargeEye(s.eye, T)));
    const s0 = at + T;
    const turnAt = (tt) => (tt < P.duration / 2 ? P.turn * tt : P.turn * (P.duration - tt));
    for (let tt = 0; tt < P.duration; tt += P.interval) {
      api.on(s0 + tt, () => {
        // 効果音：しゅるしゅると撒く
        if (tt === 0) Sound.play('spiral', { dur: P.duration });
        for (const s of P.sources) {
          const o = eyePos(s.eye);
          for (let a = 0; a < s.arms; a++) api.shoot(o.x, o.y, s.dir * turnAt(tt) + (a * Math.PI * 2) / s.arms, sp(P.speed));
        }
      });
    }
    at = s0 + P.duration + S.pause;

    // 3. 狙い撃ち（扇形のときは、真ん中がプレイヤー狙い）
    at = aimedShots(api, { ...S.aimed, speed: sp(S.aimed.speed) }, at, { chargeEye, eyePos, aimAngle }) + S.pause;

    // 4. 波（段ごとに、上下に揺れながら横に進む火の玉の列）
    const Wv = S.wave;
    const yTop = Math.min(...Wv.rows.map((r) => r.baseY - r.amp)) - 12;
    const yBot = Math.max(...Wv.rows.map((r) => r.baseY + r.amp)) + 12;
    const wAt = at;
    api.on(wAt, () => {
      chargeEye(0, T);
      chargeEye(4, T);
      api.edgeWarn(wAt + T, yTop, yBot - yTop);
    });
    api.on(wAt + T, () => {
      // 効果音：うねる火の列
      Sound.play('waveRow');
      for (const from of [-1, 1]) {
        for (const row of Wv.rows) {
          for (let i = 0; i < Wv.perSide; i++) {
            api.shootWave({
              x0: from < 0 ? -10 - i * Wv.spacing : W + 10 + i * Wv.spacing,
              y0: row.baseY,
              vx: -from * sp(Wv.speed),
              wave: {
                baseY: row.baseY,
                amp: row.amp,
                freq: Wv.freq * S.speedMul,
                phase: row.phase + i * Wv.phaseStep + (from > 0 ? Math.PI : 0),
                limit: from < 0 ? W * Wv.reach : W * (1 - Wv.reach),
              },
            });
          }
        }
      }
    });
    at = wAt + T;

    // 5. とどめの一斉射撃（3セット目）：5つの目すべてから輪を同時に。すき間はどの輪もプレイヤーの方向
    if (S.finale) {
      const F = S.finale;
      const t0 = at + (Wv.reach * W + (Wv.perSide - 1) * Wv.spacing) / sp(Wv.speed) + S.pause; // 波の列が通り過ぎてから
      api.on(t0, () => F.eyes.forEach((e) => chargeEye(e, T)));
      api.on(t0 + T, () => {
        // 効果音：轟音の一斉射撃
        Sound.play('finaleBoom');
        // 火の玉は蛇行しながら飛び、輪全体もゆっくり回る（目ごとに揺れのタイミングと回転の向きを変える）
        F.eyes.forEach((e, j) => {
          const o = eyePos(e);
          const orbit = { spin: F.spin * F.spinDirs[j % F.spinDirs.length], spinRadius: F.spinRadius, amp: F.sway.amp, freq: F.sway.freq * S.speedMul, phase: j * F.sway.phaseStep };
          ringShots(api, o, { ...F, speed: sp(F.speed) }, aimAngle(o), 0, orbit);
        });
      });
      at = t0 + T;
    }
    return at;
  });
}

// 左右の目からの狙い撃ち（フェーズ3の後半で、床をなぞる光線・燃える叩きつけに重ねる）
export function volley(scene, { speedMul = 1, eyePos, chargeEye, aimAt }) {
  const aimAngle = (o) => {
    const p = aimAt();
    return Math.atan2(p.y - o.y, p.x - o.x);
  };
  return bulletField(scene, 'volley', (api) => aimedShots(api, { ...P3_VOLLEY, speed: P3_VOLLEY.speed * speedMul }, 0, { chargeEye, eyePos, aimAngle }));
}

// ---------- フレアの雨（フェーズ3） ----------
// 上から小さなフレア弾が横一列に降る。すき間は1つだけ。予告：降る直前に、天井側に点が並ぶ（すき間のところだけ点がない）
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
  const yAt = (tt) => -8 + speed * (tt - preview);
  const g = scene.add.graphics().setDepth(FX_DEPTH + 3);
  return add(scene, {
    kind: 'rain',
    step(t, dt) {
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
      if (t - dt < preview) Sound.play('rain');
      const y = yAt(t);
      if (y > FLOOR_Y - 4) return false;
      for (const x of xs) {
        g.fillStyle(0xff7020, 0.9).fillCircle(x, y, R);
        g.fillStyle(0xfff0c0).fillCircle(x, y, 3);
      }
      return true;
    },
    hitAt(r, tt) {
      const y = yAt(tt);
      return tt >= preview && y <= FLOOR_Y - 4 && r.top < y + R && r.bottom > y - R && !(r.left >= gapC - GAP_HALF && r.right <= gapC + GAP_HALF);
    },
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

function shard(scene, x0, y0, vx, vy0) {
  const G = 700;
  const pos = (tt) => ({ x: x0 + vx * tt, y: y0 + vy0 * tt + 0.5 * G * tt * tt });
  const g = scene.add.graphics().setDepth(FX_DEPTH + 1);
  return add(scene, {
    kind: 'shard',
    step(t) {
      const { x, y } = pos(t);
      if (y > FLOOR_Y - 3) {
        sparks(scene, x, FLOOR_Y - 3);
        return false;
      }
      g.clear();
      g.fillStyle(0xff7020, 0.5).fillCircle(x, y, 9);
      g.fillStyle(0xffe0a0).fillCircle(x, y, 4.5);
      return true;
    },
    hitAt(r, tt) {
      const { x, y } = pos(tt);
      return y <= FLOOR_Y - 3 && Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(x, y, 5), r);
    },
    destroy: () => g.destroy(),
  });
}

// ---------- 溶岩の波（最終奥義） ----------
// 画面の左右の端から巨大な溶岩の波が迫り、duration 秒で中央に届く
export function lavaWaves(scene, duration = 10) {
  const g = scene.add.graphics().setDepth(FX_DEPTH + 2);
  const frontAt = (tt) => Math.min(W / 2 + 10, (W / 2 + 10) * (tt / duration));
  const roar = Sound.start('lava'); // 効果音：ごうごうと迫る溶岩（消えるまで鳴り続ける）
  const drawSide = (side, front, t) => {
    const pts = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const d = (front * i) / steps;
      const near = Math.max(0, 1 - (front - d) / 120);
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
    step(t) {
      const front = frontAt(t);
      g.clear();
      if (front > 1) {
        drawSide(-1, front, t);
        drawSide(1, front, t);
      }
      return true;
    },
    hitAt(r, tt) {
      const front = frontAt(tt);
      return front > 6 && (r.left < front - 6 || r.right > W - front + 6);
    },
    destroy: () => {
      g.destroy();
      roar.stop(0.5);
    },
  });
}

// ---------- 天井から落ちる溶岩のしずく（最終奥義） ----------
// 予告：天井にしずくがふくらみ、落ちる場所の床が光る（0.6秒）。そのあと真下へ落ちる。当たるとミス
export function lavaDrip(scene, x, { preview = 0.6, speed = 520 } = {}) {
  x = Phaser.Math.Clamp(x, 16, W - 16);
  const g = scene.add.graphics().setDepth(FX_DEPTH + 3);
  const yAt = (tt) => 6 + speed * Math.max(0, tt - preview);
  return add(scene, {
    kind: 'drip',
    step(t, dt) {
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
      if (t - dt < preview) Sound.play('drip');
      const y = yAt(t);
      if (y >= FLOOR_Y - 6) {
        Sound.play('sizzle');
        sparks(scene, x, FLOOR_Y - 4);
        return false;
      }
      g.fillStyle(0xff5a10, 0.5).fillCircle(x, y, 11);
      g.fillStyle(0xff7a20).fillEllipse(x, y, 12, 16);
      g.fillStyle(0xffe090).fillCircle(x, y + 2, 4);
      return true;
    },
    hitAt(r, tt) {
      const y = yAt(tt);
      return tt >= preview && y < FLOOR_Y - 6 && Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(x, y, 6), r);
    },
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
