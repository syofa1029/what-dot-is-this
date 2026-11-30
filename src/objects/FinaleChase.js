import Phaser from 'phaser';
import { Sound } from '../systems/Sound.js';

// 海王星のフィナーレ：ボスそのものが、エレベーター側（後ろ・左）から追ってくる（DESIGN.md「海王星（逃走の最終ステージ・フィナーレ）」）。
// ラストにふさわしく、進むほど激しくなる3段階（部屋に入った所から紋章までの、どこまで進んだかで決まる）。
//
//   玉座の間の中   天井から瓦礫が落ちてくる（ボスは門で止まって、すき間から撃ち続ける。待っている間を安全にしすぎない）
//   第1段           叩きつけ（横向き）と、光線1本（泡に当たると屈折）と、噴出（地形を無視する）。1度に1つ
//   第2段           叩きつけが2連発。光線が3本に枝分かれ。小竜が2匹、前（右）から突っ込んでくる。噴出。1度に1つ
//   第3段（65%〜）  1. 画面が揺れて、竜が咆哮する（一息置く。攻撃は止まる）
//                   2. 竜が追い越して、振り返って正面から立ちふさがる（一度だけ）。正面の目から光線。近づくと下がる（道はふさがない）
//                   3. 後ろから大波が迫る。ボスの進む速さが上がる
//                   4. 叩きつけ・光線（3本）・小竜・渦が、ばらばらの間隔で同時に来る
//   当たっても死なない（右へ弾かれ、息が減る。PlanetStageScene）。どの攻撃も予告があり、狙うのは撃つ瞬間のプレイヤーの高さだけ
//   （横一直線の高さ1つか、そこから広がる光線）なので、高さを変えれば必ずよけられる。進む道を完全にふさぐ瞬間は作らない
//   （同時に来る攻撃は始まる時刻を少なくとも0.7秒ずらす。正面のボスは近づくと下がる）
//   最初の攻撃と、はじめて出てくる種類の攻撃は、予告を長めにする（ほかのボスと同じ方針）
//
//   ボス本体   画面の後ろ側に見切れるほど大きく映り、目が光る。先端（右のふち）がコース上を一定の速さで進む。触れたら弾かれる
//   最初の炎   部屋に入って最初の1回だけ、ボスが炎を吐く。水の中なのでジュッと消えて湯気になる（当たらない）
//   泡         水の中に大小の泡が浮かび、ゆっくり上へのぼる。叩きつけではじけ、光線を曲げる
//   ひびの岩   叩きつけ（伸びきったときの先端）と光線（撃った瞬間の先端）が当たった所を onImpact で知らせる（CrackedWalls がえぐる・格子を砕く）。
//              通り道は onSweep で知らせる（ボタンは攻撃が当たっても押される）。frontLimit：ボスの先端（体）がこれより先へ進まない（玉座の間の入り口の岩。触手と光線はすき間を通る）。
//              slamNext()：次の攻撃を必ず叩きつけにする（玉座の格子の前に着いたとき。高さは撃つ瞬間のプレイヤーの高さ）
export const CHASE_SPEED = 55; // ボスの先端の速さ（px/秒。泳ぐ速さ（約130）の半分より少し速いくらい）
export const WAVE_SPEED = 82; // 第3段（大波）のボスの速さ（泳ぐ速さより、まだ十分遅い）
export const CHASE_LEAD = 3.5;
export const LATTICE_SLAM_WARN = 0.84; // 格子の前に着いたときの叩きつけの予告（秒）。伸びきるまで約1秒（neptune-fix.md 3-2：2秒以内に開く）
export const DEATH_EASE = { step: 0.05, max: 0.15 }; // 息切れ1回ごとに、ボスの速さと攻撃の間隔を5%ゆるめる（最大15%。ストーリーだけ） // スタートとやり直しのとき、プレイヤーの何秒ぶん後ろにいるか
const RESTART_MS = 800; // やり直したあと、ボスが動き出すまで
const FIRST_ATTACK_MS = 2600; // 部屋に入ってから、最初の攻撃まで
const GAP_MS = { 1: 1360, 2: 1040 }; // 攻撃が終わってから、次の攻撃まで（第1段・第2段）。間取りを詰めて逃げる距離が短くなったので、前（1700・1300）から2割詰めた
const STAGE_AT = [0.25, 0.55]; // 第2段・第3段に入る、進んだ割合（前は 0.35・0.65。逃げる距離が短くなったので早めた）
const PATTERN = {
  1: ['slam', 'beam', 'erupt', 'slam', 'slam', 'beam', 'erupt'],
  2: ['slam2', 'erupt', 'beam3', 'dragons', 'slam2', 'erupt', 'dragons', 'beam3'],
};
// 第3段：種類ごとに、ばらばらの間隔で来る（ミリ秒）。始まる時刻は、ほかの攻撃と少なくとも MIN_SEP ずらす
// （前の間隔から2割詰めた）
const RAGE = { slam: [1920, 2560], beam3: [2400, 3120], dragons: [2880, 3840], whirl: [2080, 2880], erupt: [2240, 3040] };
const MIN_SEP = 700;
const FIRST_WARN = 1.7; // 最初の攻撃と、はじめての種類の攻撃の予告の長さ（倍）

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
const SLAM2_DELAY = 0.75; // 2連発の2発目（1発目の予告が始まってから、秒）

const BEAM_MOVE = 0.35; // 目が撃つ高さへ動く
const BEAM_AIM = 0.7; // 細い照準線
const BEAM_BLINK = 0.4; // 照準線が赤く点滅
const BEAM_FIRE = 0.4; // 太い光線
const BEAM_HALF = 7; // 光線の当たり判定の太さ（半分）
const BEAM_LEN = 1500; // 光線の長さ（曲がった分も含めて）
const BEAM_SPREAD = 13; // 3本に枝分かれするときの、外の2本の角度（度）

const DRAGON_WARN = 0.9; // 小竜：画面の右のふちの、来る高さが赤く光る（予告）
const DRAGON_SPEED = 330; // 小竜の速さ（px/秒。左へ）
const DRAGON_HALF = { w: 26, h: 10 }; // 小竜の当たり判定（半分）
const DRAGON_GAP = 0.6; // 2匹目が来るまで（秒）
const DRAGON_DY = 96; // 2匹目の高さのずれ（px。上か下）

const WHIRL_WARN = 0.8; // 渦：まず輪が光る（予告）
const WHIRL_LIFE = 4; // 渦が巻いている時間（秒）
const WHIRL_R = 84; // 引っぱる範囲（px）
const WHIRL_PULL = 70; // 真ん中での引く強さ（px/秒。死なない・吸い込まれない）

// 噴出（地形を無視する。第1段から）：プレイヤーが向かっている所（少し先）の水が黒く渦を巻いて光り（予告）、真っ黒な水が噴き出す。
// 岩の陰にいても届く（壁の陰を完全な安全地帯にしない）。高さも横もずれて泳げばよけられる
const ERUPT_WARN = 0.95; // 予告（輪が縮みながら光る）
const ERUPT_BURST = 0.35; // 噴き出している（当たり判定がある）
const ERUPT_FADE = 0.35;
const ERUPT_R = 40; // 当たる範囲（px）
const ERUPT_LEAD = 0.45; // 何秒先の位置をねらうか（今の泳ぐ向きと速さから）

// 天井から落ちる瓦礫（玉座の間の中。門の外のボスが、すき間から撃ち続けるあいだの圧）：
// 落ちる所の真上から砂がこぼれて（予告）、岩のかたまりが落ちてくる。岩か床に当たると砕ける。ほかの攻撃と始まる時刻を MIN_SEP ずらす
const RUBBLE_EVERY = [1700, 2600]; // 次の瓦礫まで（ミリ秒）
const RUBBLE_WARN = 0.8;
const RUBBLE_SPEED = 460; // 落ちる速さ（px/秒）
const RUBBLE_HALF = 12; // 当たり判定（半分）

const ROAR_MS = 1800; // 第3段の咆哮（一息置く）
const FACE_IN = 0.8; // 正面に回りこむ
const FACE_HOLD = 4.6; // 正面に立ちふさがっている
const FACE_OUT = 0.8; // 沈んで消える
const FACE_DIST = 360; // 正面のボスの顔とプレイヤーの距離（近づくと下がる）

const BUBBLES = 26; // 画面のまわりに浮かべておく泡の数

export class FinaleChase {
  // water：水の円 { cx, cy, r }。layer：岩のタイル。pockets：空気だまり（RoomFeatures の airPockets。はじけたら popped）
  // startX / goalX：部屋に入った所と紋章の x（どこまで進んだかで段階が決まる）。onStage(n)：段階が変わった（字幕を出す）
  // ease：死んだ回数ぶんのやさしさ（0〜DEATH_EASE.max）。ボスの速さに (1 - ease)、攻撃の間隔に (1 + ease) を掛ける
  constructor(scene, { water, layer, pockets, onFireOut, startX = 0, goalX = 1, onStage = null, onImpact = null, onSweep = null, frontLimit = null, onBody = null, hallX = null, ease = 0 }) {
    this.ease = ease;
    this.hallX = hallX; // これより右（玉座の間の中）では、天井から瓦礫が落ちてくる
    this.nextRubble = 0;
    this.onFireOut = onFireOut;
    this.onBody = onBody; // ボスの体の先端（x）と体の高さ（上・下）。岩に届いたら砕く（CrackedWalls.crush）
    this.onImpact = onImpact;
    this.onSweep = onSweep;
    this.frontLimit = frontLimit;
    this.wantSlam = false; // 次の攻撃を叩きつけにする（slamNext）
    this.onStage = onStage;
    this.startX = startX;
    this.goalX = goalX;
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
    this.attacks = []; // 今動いている攻撃（第3段は同時にいくつも）
    this.queue = []; // あとで始める攻撃 { at, make }（2連発の2発目・2匹目の小竜）
    this.nextAttack = Infinity;
    this.patternI = 0;
    this.stage = 1;
    this.seen = new Set(); // 出てきたことのある攻撃の種類（はじめての種類は予告を長めに）
    this.firstAttack = true;
    this.rage = null; // 第3段の、種類ごとの次の時刻
    this.roarUntil = 0;
    this.face = null; // 正面に回りこんだボス { t, x, y }
    this.faceDone = false;
    this.wave = false; // 第3段：後ろから大波
    this.bubbles = [];
    this.bubbleG = scene.add.graphics().setDepth(10.62);
    this.bossG = scene.add.graphics().setDepth(10.7);
    this.fxG = scene.add.graphics().setDepth(10.75);
  }

  // 部屋に入った：プレイヤーの LEAD 秒ぶん後ろに現れて、すぐ追い始める
  // ボスの先端の速さ（第3段の大波のあいだは速い）。死んだ回数ぶん、ゆるめる
  speed() {
    return (this.wave ? WAVE_SPEED : CHASE_SPEED) * (1 - this.ease);
  }

  // 攻撃の間隔（ミリ秒）に掛ける倍率
  gapMul() {
    return 1 + this.ease;
  }

  start(px, time) {
    this.on = true;
    this.front = px - this.speed() * CHASE_LEAD;
    this.moveAt = time;
    this.nextAttack = time + (this.fireDone ? FIRST_ATTACK_MS : FIRE_FIRST_MS);
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 900 });
  }

  // ミスしてやり直す：やり直す位置の LEAD 秒ぶん後ろへ戻す。攻撃は消す（正面に回りこんでいる途中なら、後ろに戻す）
  reset(px, time) {
    this.clearAttack();
    if (!this.on) return;
    if (this.face) {
      this.face = null;
      this.scene.tweens.killTweensOf(this);
      this.alpha = 1;
    }
    this.front = px - this.speed() * CHASE_LEAD;
    this.moveAt = time + RESTART_MS;
    this.nextAttack = time + RESTART_MS + FIRST_ATTACK_MS * 0.6;
    this.rage = null;
    this.roarUntil = time + RESTART_MS;
  }

  // 紋章で↑：ボスも攻撃も止まる（はめる演出の邪魔をしない）
  stop() {
    this.on = false;
    this.face = null;
    this.clearAttack();
  }

  clearAttack() {
    this.attacks = [];
    this.queue = [];
    this.fxG.clear();
  }

  stageAt(px) {
    const k = (px - this.startX) / Math.max(1, this.goalX - this.startX);
    return k >= STAGE_AT[1] ? 3 : k >= STAGE_AT[0] ? 2 : 1;
  }

  // ---------- 毎フレーム ----------
  // 戻り値：'body'（ボスの体）か 'attack'（攻撃）に当たった。当たっていなければ false
  update(time, delta, player, paused) {
    const dt = Math.min(delta, 50) / 1000;
    const view = this.scene.cameras.main.worldView;
    const pc = player.body.center;
    this.updateBubbles(dt, view, paused);
    if (this.bodyY === null) this.bodyY = pc.y;
    this.bodyY += (pc.y - this.bodyY) * Math.min(1, dt * 1.2);
    let hit = false;
    if (this.on && !paused) {
      this.updateStage(time, player);
      if (time >= this.moveAt && !this.face) this.front += this.speed() * dt;
      if (this.frontLimit) this.front = Math.min(this.front, this.frontLimit());
      if (!this.face && time >= this.moveAt) this.onBody?.(this.front, this.bodyY - 230, this.bodyY + 230);
      if (!this.face && player.body.left < this.front - 4) hit = 'body';
      if (this.face && this.stepFace(dt, player)) hit = 'body';
      this.schedule(time, pc, view, player);
      this.scheduleRubble(time, pc, view);
      for (const q of this.queue) if (time >= q.at) this.attacks.push(q.make());
      this.queue = this.queue.filter((q) => time < q.at);
      for (const a of this.attacks) if (this.stepAttack(a, dt, player, view)) hit = hit || 'attack';
      this.attacks = this.attacks.filter((a) => !a.done);
    }
    this.drawBubbles();
    this.drawBoss(time, view);
    this.fxG.clear();
    if (this.wave) this.drawWave(time, view);
    for (const a of this.attacks) this.drawAttack(a, time, view);
    if (this.face) this.drawFace(time);
    return hit;
  }

  // 段階が上がる（下がらない）。第3段に入ると、咆哮 → 正面に回りこむ → 大波
  updateStage(time, player) {
    const want = this.stageAt(player.x);
    if (want <= this.stage) return;
    this.stage = want;
    this.onStage?.(want);
    if (want === 3) {
      // 1. 画面が揺れて、竜が咆哮する。一息置く（攻撃は止まる。今の攻撃は消す。格子への叩きつけ（keep）だけは残す）
      this.attacks = this.attacks.filter((x) => x.keep);
      this.queue = [];
      this.roarUntil = time + ROAR_MS;
      this.scene.cameras.main.shake(ROAR_MS, 0.012);
      Sound.play('roar');
      this.scene.time.delayedCall(240, () => Sound.play('roar'));
    } else {
      this.nextAttack = Math.min(this.nextAttack, time + 900);
    }
  }

  // 天井から落ちる瓦礫（玉座の間の中だけ。段階に関係なく。正面に回りこんでいる間・咆哮の間は落とさない）
  scheduleRubble(time, pc, view) {
    if (this.hallX === null || pc.x < this.hallX || this.face || time < this.roarUntil) return;
    if (!this.nextRubble) this.nextRubble = time + 1200;
    if (time < this.nextRubble) return;
    if (this.attacks.some((a) => a.born > time - MIN_SEP)) {
      this.nextRubble = time + 200;
      return;
    }
    const [lo, hi] = RUBBLE_EVERY;
    this.nextRubble = time + (lo + Math.random() * (hi - lo)) * this.gapMul();
    // 落ちる所：プレイヤーの少し先か、真上（どちらもありうる）。天井（画面の上のふち）から
    const x = pc.x + (Math.random() < 0.5 ? 0 : 60 + Math.random() * 120) * (Math.random() < 0.8 ? 1 : -1);
    const m = this.warnMul('rubble');
    this.attacks.push({ kind: 'rubble', t: 0, born: time, x, y: null, top: view.y - 20, warn: RUBBLE_WARN * m });
  }

  // 次の攻撃を決める
  schedule(time, pc, view, player) {
    if (time < this.roarUntil) return;
    if (this.stage === 3) {
      // 2. 一度だけ、追い越して正面から立ちふさがる
      // （プレイヤーがもう玉座の間の入り口の岩より先にいれば、体は入れないので回りこまない）
      if (!this.faceDone && !this.face && this.frontLimit && pc.x > this.frontLimit()) this.faceDone = true;
      if (!this.faceDone && !this.face) {
        this.face = { t: 0, x: view.right + 220, y: pc.y, shots: 0, nextShot: FACE_IN + 0.5 };
        Sound.play('bossRise');
        this.scene.tweens.killTweensOf(this);
        this.scene.tweens.add({ targets: this, alpha: 0, duration: 500 });
        return;
      }
      if (this.face) return; // 正面にいる間は、後ろからの攻撃はない
      // 4. 叩きつけ・光線・小竜・渦が、ばらばらの間隔で同時に来る
      if (!this.rage) {
        this.rage = {};
        let at = time + 600;
        for (const kind of Object.keys(RAGE)) {
          this.rage[kind] = at;
          at += MIN_SEP + 300;
        }
      }
      for (const kind of Object.keys(RAGE)) {
        if (time < this.rage[kind]) continue;
        // ほかの攻撃が始まったばかりなら、少し待つ（同時に始まって、よける高さがなくならないように）
        if (this.attacks.some((a) => a.born > time - MIN_SEP) || this.queue.length) {
          this.rage[kind] = time + 200;
          continue;
        }
        const [lo, hi] = RAGE[kind];
        this.rage[kind] = time + (lo + Math.random() * (hi - lo)) * this.gapMul();
        this.launch(this.takeSlam(kind), time, pc, view, player);
      }
      return;
    }
    if (this.attacks.length || this.queue.length || time < this.nextAttack) return;
    // 最初の1回だけ：炎を吐く（水で消える）
    if (!this.fireDone) {
      this.fireDone = true;
      this.attacks.push({ kind: 'fire', t: 0, born: time, y: Phaser.Math.Clamp(pc.y, this.bodyY - 60, this.bodyY + 60) });
      Sound.play('inhale', { dur: 0.6 });
      return;
    }
    const list = PATTERN[this.stage];
    const kind = list[this.patternI % list.length];
    this.patternI += 1;
    this.launch(this.takeSlam(kind), time, pc, view, player);
  }

  // 次の攻撃を必ず叩きつけにする（玉座の格子の前に着いたとき。CrackedWalls）
  slamNext() {
    this.wantSlam = true;
  }

  takeSlam(kind) {
    if (!this.wantSlam) return kind;
    this.wantSlam = false;
    return 'slam';
  }

  // 予告の長さ（倍）：最初の攻撃と、はじめての種類は長め
  warnMul(kind) {
    const first = this.firstAttack || !this.seen.has(kind);
    this.firstAttack = false;
    this.seen.add(kind);
    return first ? FIRST_WARN : 1;
  }

  launch(kind, time, pc, view, player) {
    const m = this.warnMul(kind);
    const py = () => player.body.center.y;
    if (kind === 'slam' || kind === 'slam2') {
      this.attacks.push(this.makeSlam(pc.y, SLAM_WARN * m, time));
      // 2連発：2発目は、そのときのプレイヤーの高さへ
      if (kind === 'slam2') this.queue.push({ at: time + (SLAM2_DELAY + SLAM_WARN * (m - 1)) * 1000, make: () => this.makeSlam(py(), SLAM_WARN, this.scene.time.now) });
    } else if (kind === 'beam' || kind === 'beam3') {
      this.attacks.push({ kind: 'beam', t: 0, born: time, y: pc.y, eyeFrom: this.bodyY, paths: null, branches: kind === 'beam3' ? 3 : 1, aim: BEAM_AIM * m });
    } else if (kind === 'dragons') {
      // 小竜が2匹：1匹目はプレイヤーの高さ、2匹目は少しあとに、上か下へずれた高さ
      this.attacks.push(this.makeDragon(pc.y, DRAGON_WARN * m, time));
      const dy = Math.random() < 0.5 ? -DRAGON_DY : DRAGON_DY;
      this.queue.push({ at: time + (DRAGON_GAP + DRAGON_WARN * (m - 1)) * 1000, make: () => this.makeDragon(py() + dy, DRAGON_WARN, this.scene.time.now) });
    } else if (kind === 'erupt') {
      // 噴出：プレイヤーが向かっている所（少し先）。岩の陰でも届く
      const v = player.body.velocity;
      let x = pc.x + Phaser.Math.Clamp(v.x, -160, 160) * ERUPT_LEAD;
      let y = pc.y + Phaser.Math.Clamp(v.y, -160, 160) * ERUPT_LEAD;
      if (!this.inWater(x, y, ERUPT_R * 0.5)) {
        x = pc.x;
        y = pc.y;
      }
      Sound.play('bubbleRush');
      this.attacks.push({ kind: 'erupt', t: 0, born: time, x, y, warn: ERUPT_WARN * m });
    } else if (kind === 'whirl') {
      // 渦：プレイヤーの少し前に巻く（真上・真下には出さない）
      const x = pc.x + 200 + Math.random() * 180;
      const y = Phaser.Math.Clamp(pc.y + (Math.random() - 0.5) * 220, view.y + 60, view.bottom - 60);
      if (this.inWater(x, y, WHIRL_R * 0.5)) this.attacks.push({ kind: 'whirl', t: 0, born: time, x, y, warn: WHIRL_WARN * m });
    }
  }

  // 格子の前に着いた（CrackedWalls）：玉座の格子の高さへ、すぐ叩きつける（neptune-fix.md 3-2：門の前で待たせない）。
  // ボスの体がまだ遠くても、触手が玉座の間の入り口のすき間（frontLimit）から伸びて、格子（toX）まで届く。予告は約0.8秒、伸びきるまで約1秒。
  // 前は「次の攻撃を叩きつけに」で、ボスが遠いと届かず、8秒の保険まで待たされた（その間に息が切れた）
  forceSlam(y, toX = null) {
    if (!this.on) return;
    const gate = this.frontLimit ? this.frontLimit() : this.front;
    const x0 = Math.max(this.front, gate - 8);
    const a = this.makeSlam(y, LATTICE_SLAM_WARN, this.scene.time.now);
    a.x0 = x0;
    a.keep = true; // 第3段に入った瞬間の「攻撃を消す」でも消さない
    if (toX !== null) a.reach = Math.max(SLAM_REACH, toX - x0 + 48);
    this.attacks.push(a);
  }

  makeSlam(y, warn, time) {
    Sound.play('bubbleRush');
    return { kind: 'slam', t: 0, born: time, y, warn };
  }

  makeDragon(y, warn, time) {
    return { kind: 'dragon', t: 0, born: time, y, warn, x: null };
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
  // 触手の先端の位置（岩・水の外で止まる）
  // a.x0：触手の根元（ふつうはボスの先端）。a.reach：長さ（格子への叩きつけは、格子まで届く長さ）
  slamTip(y, k, a = null) {
    const x0 = a?.x0 ?? this.front;
    const want = x0 + (a?.reach ?? SLAM_REACH) * k;
    for (let x = x0 + 8; x < want; x += 8) if (this.inWater(x, y) && this.blocked(x, y)) return x;
    return want;
  }

  // 光線の通り道：(dx, dy) の向きにまっすぐ進み、泡・空気だまりに当たると曲がる。岩・水の外で止まる
  beamPath(x0, y0, dx = 1, dy = 0) {
    const segs = [];
    let x = x0;
    let y = y0;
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
    if (a.fromFace) return this.face ? { x: this.face.x - 10, y: this.face.y } : { x: a.lastEyeX ?? 0, y: a.y };
    const k = Math.min(1, a.t / BEAM_MOVE);
    const e = Phaser.Math.Easing.Sine.InOut(k);
    return { x: this.front - 70, y: a.eyeFrom + (a.y - a.eyeFrom) * e };
  }

  // 光線の通り道（3本なら、真ん中と上下に開いた2本）。正面のボスからは左向き
  beamPaths(a) {
    const eye = this.eyePos(a);
    a.lastEyeX = eye.x;
    const dir = a.fromFace ? -1 : 1;
    const angles = a.branches === 3 ? [-BEAM_SPREAD, 0, BEAM_SPREAD] : [0];
    return angles.map((deg) => {
      const r = Phaser.Math.DegToRad(deg);
      return this.beamPath(eye.x + 20 * dir, eye.y, Math.cos(r) * dir, Math.sin(r));
    });
  }

  // 戻り値 true：当たった（a.done で終わり）
  stepAttack(a, dt, player, view) {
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
      if (a.t >= t2 + FIRE_FIZZLE) return this.done(a, false);
      return false; // 水の中なので、炎は届かない
    }
    if (a.kind === 'slam') {
      const tOut = a.t - a.warn;
      if (tOut >= 0 && tOut - dt < 0) {
        Sound.play('tentacle');
        this.scene.cameras.main.shake(160, 0.004);
      }
      const k = this.slamK(tOut);
      a.tip = this.slamTip(a.y, k, a);
      const sx0 = a.x0 ?? this.front;
      // 伸びきった瞬間：先端が当たった所（ひびの岩・格子）と、通り道（ボタン）を知らせる
      if (tOut >= SLAM_OUT && !a.struck) {
        a.struck = true;
        if (a.tip < sx0 + (a.reach ?? SLAM_REACH) - 1) this.onImpact?.('slam', a.tip + 2, a.y, 1);
        this.onSweep?.(sx0, a.y, a.tip, a.y, SLAM_HALF);
      }
      if (k > 0) {
        const x0 = sx0;
        // 通り道の泡・空気だまりは、はじけて消える
        for (const b of this.liveBubbles()) if (Math.abs(b.y - a.y) < b.r + SLAM_HALF && b.x > x0 && b.x - b.r < a.tip) this.popBubble(b);
        for (const p of this.pockets) if (!p.popped && Math.abs(p.y - a.y) < p.r + SLAM_HALF && p.x + p.r > x0 && p.x - p.r < a.tip) this.popPocket(p);
        if (!a.hit && r.top < a.y + SLAM_HALF && r.bottom > a.y - SLAM_HALF && r.right > x0 && r.left < a.tip) {
          a.hit = true;
          return true;
        }
      }
      if (tOut >= SLAM_OUT + SLAM_HOLD + SLAM_BACK) return this.done(a, false);
      return false;
    }
    if (a.kind === 'dragon') {
      // 予告：画面の右のふちが赤く光る → 右から左へ突っ込んでくる
      if (a.t < a.warn) return false;
      if (a.x === null) {
        a.x = view.right + 40;
        Sound.play('dodge');
      }
      a.x -= DRAGON_SPEED * dt;
      a.y += Math.sin(a.t * 9) * 30 * dt; // うねりながら
      if (!a.hit && r.right > a.x - DRAGON_HALF.w && r.left < a.x + DRAGON_HALF.w && r.bottom > a.y - DRAGON_HALF.h && r.top < a.y + DRAGON_HALF.h) {
        a.hit = true;
        return true;
      }
      if (a.x < view.x - 80) return this.done(a, false);
      return false;
    }
    if (a.kind === 'rubble') {
      if (a.t < a.warn) return false;
      if (a.y === null) {
        a.y = a.top;
        Sound.play('rockfall');
      }
      a.y += RUBBLE_SPEED * dt;
      if (!a.hit && r.right > a.x - RUBBLE_HALF && r.left < a.x + RUBBLE_HALF && r.bottom > a.y - RUBBLE_HALF && r.top < a.y + RUBBLE_HALF) {
        a.hit = true;
        return true;
      }
      // 岩・床に当たったら砕ける（画面の下まで落ちたら消える）
      if ((this.layer.getTileAtWorldXY(a.x, a.y + RUBBLE_HALF)?.collides && a.y > a.top + 40) || a.y > view.bottom + 40) {
        if (a.y < view.bottom) {
          Sound.play('rockHit');
          for (let i = 0; i < 5; i++) {
            const d = this.scene.add.rectangle(a.x, a.y, 4 + Math.random() * 4, 4 + Math.random() * 4, 0x6e6a60).setDepth(10.7);
            this.scene.tweens.add({ targets: d, x: d.x + (Math.random() - 0.5) * 60, y: d.y - 10 - Math.random() * 20, alpha: 0, duration: 500, onComplete: () => d.destroy() });
          }
        }
        return this.done(a, false);
      }
      return false;
    }
    if (a.kind === 'erupt') {
      const tB = a.t - a.warn;
      if (tB >= 0 && tB - dt < 0) {
        Sound.play('splash');
        Sound.play('tentacle');
        this.scene.cameras.main.shake(140, 0.004);
      }
      if (tB >= 0 && tB < ERUPT_BURST && !a.hit) {
        const cx = Phaser.Math.Clamp(a.x, r.left, r.right);
        const cy = Phaser.Math.Clamp(a.y, r.top, r.bottom);
        if (Math.hypot(cx - a.x, cy - a.y) < ERUPT_R) {
          a.hit = true;
          return true;
        }
      }
      if (tB >= ERUPT_BURST + ERUPT_FADE) return this.done(a, false);
      return false;
    }
    if (a.kind === 'whirl') {
      // 予告（輪が光る）→ 巻いている間、引っぱる（吸い込まれない・死なない）
      if (a.t >= a.warn && this.inWater(r.center.x, r.center.y)) {
        const dx = a.x - r.center.x;
        const dy = a.y - r.center.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < WHIRL_R && d > 6) {
          const sp = WHIRL_PULL * (1 - d / WHIRL_R) * dt;
          player.x += (dx / d) * sp;
          player.y += (dy / d) * sp;
        }
      }
      if (a.t >= a.warn + WHIRL_LIFE) return this.done(a, false);
      return false;
    }
    // 光線
    const tA = a.t - BEAM_MOVE;
    a.paths = tA >= 0 ? this.beamPaths(a) : null;
    if (tA >= 0 && tA - dt < 0) Sound.play('charge');
    const tF = tA - a.aim - BEAM_BLINK;
    if (tF >= 0 && tF - dt < 0) {
      Sound.play('beam');
      // 撃った瞬間：光線の先端が当たった所（ひびの岩）と、通り道（ボタン）を知らせる
      for (const path of a.paths ?? []) {
        for (const sg of path) this.onSweep?.(sg.x0, sg.y0, sg.x1, sg.y1, BEAM_HALF);
        const last = path[path.length - 1];
        this.onImpact?.('beam', last.x1, last.y1, Math.sign(last.x1 - last.x0) || 1);
      }
    }
    if (tF >= 0 && tF < BEAM_FIRE && !a.hit) {
      const pts = [
        [r.center.x, r.top + 5],
        [r.center.x, r.center.y],
        [r.center.x, r.bottom - 5],
      ];
      for (const path of a.paths) {
        for (const sg of path) {
          for (const [px, py] of pts) {
            if (distToSeg(px, py, sg) < BEAM_HALF + 6) {
              a.hit = true;
              return true;
            }
          }
        }
      }
    }
    if (tF >= BEAM_FIRE) return this.done(a, false);
    return false;
  }

  slamK(tOut) {
    if (tOut < 0) return 0;
    if (tOut < SLAM_OUT) return Phaser.Math.Easing.Cubic.Out(tOut / SLAM_OUT);
    if (tOut < SLAM_OUT + SLAM_HOLD) return 1;
    return Math.max(0, 1 - (tOut - SLAM_OUT - SLAM_HOLD) / SLAM_BACK);
  }

  done(a, hit) {
    a.done = true;
    if (this.stage < 3) this.nextAttack = this.scene.time.now + GAP_MS[this.stage] * this.gapMul();
    return hit;
  }

  // ---------- 正面に回りこんだボス（第3段・一度だけ） ----------
  // 右から回りこんで、プレイヤーの前に顔を出す。近づくと下がる（道はふさがない）。正面の目から光線を2回撃つ（2回目は3本）。
  // 終わると沈んで消え、後ろに戻って、大波と一緒に追ってくる
  // 戻り値 true：顔に触れた
  stepFace(dt, player) {
    const f = this.face;
    f.t += dt;
    const pc = player.body.center;
    const want = pc.x + FACE_DIST;
    if (f.t < FACE_IN) f.x += (want - f.x) * Math.min(1, dt * 4);
    else f.x = Math.max(f.x + (want - f.x) * Math.min(1, dt * 1.5), pc.x + FACE_DIST * 0.75); // 近づいたら下がる
    f.y += (pc.y - f.y) * Math.min(1, dt * 0.9);
    const hold = f.t >= FACE_IN && f.t < FACE_IN + FACE_HOLD;
    if (hold && f.t >= f.nextShot && f.shots < 2 && !this.attacks.some((a) => a.fromFace)) {
      f.shots += 1;
      f.nextShot = f.t + 2.0;
      const m = this.warnMul('faceBeam');
      // 目の高さはもう合っている（BEAM_MOVE ぶん進めておく）
      this.attacks.push({ kind: 'beam', t: BEAM_MOVE, born: this.scene.time.now, y: f.y, eyeFrom: f.y, paths: null, branches: f.shots === 2 ? 3 : 1, aim: BEAM_AIM * m, fromFace: true });
    }
    if (f.t >= FACE_IN + FACE_HOLD + FACE_OUT) {
      // 後ろへ戻る。3. ここから大波
      this.face = null;
      this.faceDone = true;
      this.wave = true;
      this.front = Math.min(this.front, pc.x - WAVE_SPEED * CHASE_LEAD);
      this.scene.tweens.add({ targets: this, alpha: 1, duration: 600 });
      this.scene.cameras.main.shake(500, 0.008);
      Sound.play('flood');
      this.rage = null;
      return false;
    }
    const fr = player.body;
    return f.t > FACE_IN && f.t < FACE_IN + FACE_HOLD && fr.right > f.x - 30 && fr.left < f.x + 60 && Math.abs(pc.y - f.y) < 110;
  }

  // ---------- 絵 ----------
  // ボス：画面の後ろ側にのしかかる巨大な黒い体と、光る目。右のふちが先端（ここに触れたら弾かれる）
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
    const beamA = this.attacks.find((a) => a.kind === 'beam' && !a.fromFace);
    const beamEye = beamA ? this.eyePos(beamA) : null;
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

  drawAttack(a, time, view) {
    const g = this.fxG;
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
      const x0 = a.x0 ?? this.front;
      if (a.t < a.warn) {
        // 予告：突き出す高さに、後ろから泡の筋が走る（触手が止まる岩のところで止まる。予告＝実際に届く範囲）
        const k = a.t / a.warn;
        const len = Math.min((a.reach ?? SLAM_REACH) * Math.min(1, k * 1.4), this.slamTip(a.y, 1, a) - x0);
        if (len <= 2) return;
        g.fillStyle(0x9ad8ff, 0.12).fillRect(x0, a.y - SLAM_HALF, len, SLAM_HALF * 2);
        for (let i = 0; i < 40; i++) {
          const u = ((i * 37) % 100) / 100;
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
    if (a.kind === 'dragon') {
      if (a.x === null) {
        // 予告：画面の右のふちの、来る高さが赤く光る
        const k = a.t / a.warn;
        const blink = Math.floor(a.t / 0.1) % 2 === 0 ? 1 : 0.5;
        g.fillStyle(0xff3020, (0.25 + 0.45 * k) * blink).fillRect(view.right - 26, a.y - 18, 26, 36);
        g.fillStyle(0xffd0a0, 0.8 * k * blink).fillTriangle(view.right - 30, a.y, view.right - 14, a.y - 9, view.right - 14, a.y + 9);
        return;
      }
      // 小竜：細長い黒い体がうねる。赤い目
      const x = a.x;
      const pts = [];
      for (let i = 0; i <= 10; i++) pts.push({ x: x + i * 7, y: a.y + Math.sin(i * 0.9 - time / 60) * 4 * (i / 10) });
      g.lineStyle(14, 0x10060c, 1).strokePoints(pts, false);
      g.lineStyle(4, 0x5a1020, 0.9).strokePoints(pts, false);
      g.fillStyle(0x10060c, 1).fillTriangle(x - 16, a.y, x + 4, a.y - 11, x + 4, a.y + 11); // 頭
      g.fillStyle(0xff3020, 1).fillCircle(x - 2, a.y - 3, 2.6);
      g.fillStyle(0x6a1020, 1).fillTriangle(x + 40, a.y - 4, x + 52, a.y - 16, x + 50, a.y); // ひれ
      return;
    }
    if (a.kind === 'rubble') {
      if (a.y === null) {
        // 予告：落ちる所の真上から、砂がこぼれる
        const k = a.t / a.warn;
        for (let i = 0; i < 6; i++) {
          const yy = a.top + ((time / 3 + i * 47) % (120 + 200 * k));
          g.fillStyle(0xb0a890, 0.5 + 0.4 * k).fillRect(a.x - 6 + ((i * 5) % 12), yy, 2, 4);
        }
        g.fillStyle(0xff4030, 0.25 + 0.4 * k).fillTriangle(a.x - 8, a.top + 30, a.x + 8, a.top + 30, a.x, a.top + 44);
        return;
      }
      g.fillStyle(0x6e6a60, 1).fillRect(a.x - RUBBLE_HALF, a.y - RUBBLE_HALF, RUBBLE_HALF * 2, RUBBLE_HALF * 2);
      g.fillStyle(0xb0a890, 1).fillRect(a.x - RUBBLE_HALF, a.y - RUBBLE_HALF, RUBBLE_HALF * 2, 3);
      g.fillStyle(0x44403a, 1).fillTriangle(a.x - RUBBLE_HALF, a.y + RUBBLE_HALF, a.x + 4, a.y + RUBBLE_HALF, a.x - 4, a.y + RUBBLE_HALF + 6);
      return;
    }
    if (a.kind === 'erupt') {
      const tB = a.t - a.warn;
      if (tB < 0) {
        // 予告：黒い水が渦を巻きはじめ、赤い輪が縮みながら光る
        const k = a.t / a.warn;
        g.lineStyle(3, 0xff4030, 0.3 + 0.6 * k).strokeCircle(a.x, a.y, ERUPT_R * (1.6 - 0.6 * k));
        g.fillStyle(0x02040c, 0.25 + 0.45 * k).fillCircle(a.x, a.y, ERUPT_R * 0.5 * k);
        return;
      }
      // 噴き出す：真っ黒な水が、ふくらんで散る
      const k = Math.min(1, tB / ERUPT_BURST);
      const fade = tB > ERUPT_BURST ? 1 - (tB - ERUPT_BURST) / ERUPT_FADE : 1;
      g.fillStyle(0x000000, 0.85 * fade).fillCircle(a.x, a.y, ERUPT_R * (0.6 + 0.5 * k));
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + a.born;
        const rr = ERUPT_R * (0.7 + 0.9 * k);
        g.fillStyle(0x0a0410, 0.7 * fade).fillCircle(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr, 9 * (1 - k * 0.5));
      }
      g.lineStyle(2, 0xff4030, 0.6 * fade).strokeCircle(a.x, a.y, ERUPT_R * (0.8 + 0.6 * k));
      return;
    }
    if (a.kind === 'whirl') {
      if (a.t < a.warn) {
        // 予告：渦の巻く所に、輪が縮みながら光る
        const k = a.t / a.warn;
        g.lineStyle(2, 0x9ad8ff, 0.3 + 0.5 * k).strokeCircle(a.x, a.y, WHIRL_R * (1.2 - 0.4 * k));
        return;
      }
      const life = Math.max(0, Math.min(1, (a.t - a.warn) / 0.4, (a.warn + WHIRL_LIFE - a.t) / 0.5));
      for (let k2 = 0; k2 < 3; k2++) {
        g.lineStyle(3, 0x02040c, 0.55 * life);
        g.beginPath();
        for (let u = 0; u < 1; u += 0.04) {
          const ang = k2 * 2.1 + u * Math.PI * 2.6 - time / 300;
          const rr = 4 + u * (WHIRL_R - 4);
          if (u === 0) g.moveTo(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr);
          else g.lineTo(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr);
        }
        g.strokePath();
      }
      g.fillStyle(0x000000, 0.9 * life).fillCircle(a.x, a.y, 6);
      return;
    }
    // 光線
    if (!a.paths) return;
    const tA = a.t - BEAM_MOVE;
    const tB = tA - a.aim;
    const tF = tB - BEAM_BLINK;
    for (const path of a.paths) {
      for (const sg of path) {
        if (tB < 0) g.lineStyle(1, 0xff8080, 0.6).lineBetween(sg.x0, sg.y0, sg.x1, sg.y1);
        else if (tF < 0) {
          if (Math.floor(tB / 0.07) % 2 === 0) g.lineStyle(3, 0xff1a10, 0.95).lineBetween(sg.x0, sg.y0, sg.x1, sg.y1);
        } else {
          g.lineStyle(BEAM_HALF * 3.4, 0xff5020, 0.45).lineBetween(sg.x0, sg.y0, sg.x1, sg.y1);
          g.lineStyle(BEAM_HALF * 1.4, 0xfff0e0, 1).lineBetween(sg.x0, sg.y0, sg.x1, sg.y1);
        }
        // 曲がる所が光る
        if (sg.at && tF >= 0) g.fillStyle(0xffffff, 0.8).fillCircle(sg.x1, sg.y1, 6);
      }
    }
  }

  // 第3段：後ろから迫る大波（ボスの先端の後ろに、白い波頭と泡）
  drawWave(time, view) {
    const g = this.fxG;
    const x = this.front + 18;
    if (x < view.x - 40) return;
    const top = view.y - 20;
    const bottom = view.bottom + 20;
    const pts = [];
    for (let y = top; y <= bottom; y += 16) pts.push({ x: x + 14 * Math.sin(y / 40 + time / 120) + 8 * Math.sin(y / 17 - time / 70), y });
    g.lineStyle(10, 0xd8f4ff, 0.35).strokePoints(pts, false);
    g.lineStyle(3, 0xffffff, 0.8).strokePoints(pts, false);
    for (let i = 0; i < 24; i++) {
      const y = top + ((i * 97 + time * 0.2) % (bottom - top));
      g.fillStyle(0xffffff, 0.6).fillCircle(x - 10 + Math.sin(i * 3 + time / 90) * 14, y, 2 + (i % 3));
    }
  }

  // 正面に回りこんだボスの顔（大きな目が1つと、まわりの小さな目。こちらを向いている）
  drawFace(time) {
    const f = this.face;
    const g = this.fxG;
    const k = Math.min(1, f.t / FACE_IN) * Math.min(1, Math.max(0, (FACE_IN + FACE_HOLD + FACE_OUT - f.t) / FACE_OUT));
    const x = f.x;
    const y = f.y;
    g.fillStyle(0x6a0a10, 0.25 * k).fillEllipse(x + 230, y, 520, 680);
    g.fillStyle(0x07030a, k).fillEllipse(x + 240, y, 480, 640);
    const eyes = [
      [30, -10, 30],
      [70, -130, 14],
      [74, 120, 15],
      [150, -230, 18],
      [140, 220, 17],
    ];
    const aiming = this.attacks.some((a) => a.fromFace && !a.done);
    for (const [ex, ey, er] of eyes) {
      const blink = Math.sin(time / 700 + ey) > 0.97 ? 0.15 : 1;
      g.fillStyle(0xff2010, (0.1 + (aiming && er === 30 ? 0.3 : 0)) * k).fillCircle(x + ex, y + ey, er * 1.7);
      g.fillStyle(0xf4ece6, k).fillEllipse(x + ex, y + ey, er * 2, er * 1.3 * blink);
      g.fillStyle(0xc81a10, k).fillCircle(x + ex - er * 0.15, y + ey, er * 0.48 * blink);
      g.fillStyle(0xffe0a0, 0.9 * k).fillCircle(x + ex - er * 0.15, y + ey, er * 0.16 * blink);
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
