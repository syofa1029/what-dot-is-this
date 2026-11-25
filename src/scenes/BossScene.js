import Phaser from 'phaser';
import { FONT } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Player } from '../objects/Player.js';
import { ensureIntroTextures } from '../objects/BossIntro.js';

// ボス戦の第1段階（DESIGN.md「ボス戦」の「第1段階」）。
// 登場ムービーで割れた画面の奥の「赤い炎の巨大な空間」がそのまま戦いの場になる。画面1枚ぶんで、カメラは動かない。
//
//   攻撃：触手の叩きつけ（落ちる場所が影で予告）、放物線を描くフレア弾、床を這う黒い影。どれも触れたらミス
//   弱点：床近くまで降りてくる「目」を上から踏む。踏むと目が閉じて上へ戻り、次の目が開く
//   3回踏むとピンチ（まだないので「（ここからピンチ）」で止める）
//   ミスしたら第1段階の最初から（踏んだ回数も0に戻る）
//
// 画面に文字は出さない（名前はまだ明かさない）。

const W = 960;
const FLOOR_Y = 440;
const ELEV_X = W / 2; // 中央のエレベーター（ピンチで光って扉が開く）
const BOSS_Y = 34; // 本体の中心（上半分は画面の外）
const EYE_SLOTS = [-180, 0, 180]; // 本体の3つの大きな目（弱点）の位置
const EYE_R = 18;
const EYE_LOW_Y = FLOOR_Y - 46; // 降りてきた目の中心（立ったまま跳べば上に乗れる高さ）
const STOMPS_TO_PINCH = 3;

// 踏んだ回数ごとの攻撃の強さ（テストプレイで調整する前提の初期値）
//   slams：叩きつけの回数、gap：攻撃の間隔、flares：フレア弾の数、crawlers：床を這う影の数、
//   eyeTime：目が降りている時間、eyeFlare：目が降りている間のフレア弾の間隔（0 なら撃たない）、double：叩きつけを2本ずつ
const ROUNDS = [
  { slams: 3, gap: 1400, flares: 2, crawlers: 0, eyeTime: 4500, eyeFlare: 0, double: false },
  { slams: 3, gap: 1200, flares: 3, crawlers: 1, eyeTime: 4000, eyeFlare: 2200, double: false },
  { slams: 4, gap: 1050, flares: 3, crawlers: 2, eyeTime: 3600, eyeFlare: 1700, double: true },
];

export class BossScene extends Phaser.Scene {
  constructor() {
    super('Boss');
  }

  create(data) {
    ensureIntroTextures(this);
    this.gen = 0; // ミスするたびに増やす。古い攻撃の続き（await の後）を止めるため
    this.busy = false;
    this.ended = false;
    this.stomps = 0;
    this.hazards = [];
    this.eye = null; // 降りてきている目 { slot, x, y, low, gfx, stalk }

    const cam = this.cameras.main;
    cam.setBackgroundColor('#2a0302');
    this.physics.world.setBounds(0, 0, W, 540);

    this.makeBackground();
    this.makeFloor();
    this.makeElevator();
    this.makeBoss();

    const startX = Phaser.Math.Clamp(data?.px ?? 300, 60, W - 60);
    this.startX = startX;
    this.player = new Player(this, startX, FLOOR_Y, 1);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.floor);

    this.entrance(data?.from === 'intro');
  }

  // ---------- 見た目 ----------
  makeBackground() {
    // 赤い炎の色がよみがえった巨大な空間（ムービーの最後の画面と同じ絵から始める）
    this.add.image(W / 2, 270, 'intro-fire').setDisplaySize(W, 540).setDepth(-20);
    const pulse = this.add.rectangle(0, 0, W, 540, 0xff8030, 0).setOrigin(0).setDepth(-19);
    this.tweens.add({ targets: pulse, fillAlpha: { from: 0, to: 0.12 }, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    for (let i = 0; i < 60; i++) {
      const e = this.add.circle(Math.random() * W, 540 + Math.random() * 200, 1 + Math.random() * 2.5, Math.random() < 0.5 ? 0xffd080 : 0xff7030, 0.85).setDepth(-18);
      this.tweens.add({ targets: e, y: -20, x: e.x + (Math.random() - 0.5) * 120, duration: 2800 + Math.random() * 3200, repeat: -1, delay: Math.random() * 3000 });
    }
  }

  makeFloor() {
    // 黒い岩の床（ふちが炎の色に光る）
    this.floorGfx = this.add.graphics().setDepth(5);
    this.floorGfx.fillStyle(0x120605).fillRect(0, FLOOR_Y, W, 540 - FLOOR_Y);
    this.floorGfx.fillStyle(0xff7a2a, 0.75).fillRect(0, FLOOR_Y, W, 2);
    this.floorGfx.fillStyle(0xff5a1a, 0.18).fillRect(0, FLOOR_Y + 2, W, 6);
    this.floor = this.add.zone(W / 2, FLOOR_Y + 50, W, 100);
    this.physics.add.existing(this.floor, true);
  }

  makeElevator() {
    // 正面向きのエレベーター（赤い部屋にあったもの）。第1段階では扉は閉じたまま
    const w = 92;
    const h = 136;
    const left = ELEV_X - w / 2;
    const top = FLOOR_Y - h;
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x000000, 0.3).fillEllipse(ELEV_X, FLOOR_Y + 2, w + 120, 12);
    g.fillStyle(0x1b1418).fillRect(left - 50, top - 26, w + 100, h + 26);
    g.fillStyle(0x6b6658).fillRect(left, top, w, h);
    g.fillStyle(0x8f897a).fillRect(left + 1, top + 1, w / 2 - 2, h - 2).fillRect(left + w / 2 + 1, top + 1, w / 2 - 2, h - 2);
    g.fillStyle(0x5a1a10).fillTriangle(ELEV_X, top - 21, ELEV_X - 7, top - 9, ELEV_X + 7, top - 9); // ランプは消えている
    this.elevatorGfx = g;
  }

  // 本体：黒い染みのような巨体。ふちが炎で揺らめき、たくさんの小さな目と、弱点の大きな目が3つ
  makeBoss() {
    const c = this.add.container(W / 2, BOSS_Y).setDepth(3);
    let seed = 7;
    const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const blobs = [];
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand());
      blobs.push([Math.cos(a) * d * 300, -30 + Math.sin(a) * d * 95, 40 + rand() * 50]);
    }
    const rim = this.add.graphics();
    for (const [x, y, r] of blobs) rim.fillStyle(0xff6a20, 0.45).fillCircle(x, y, r + 12);
    // 下へ垂れる炎の舌
    for (let i = 0; i < 22; i++) {
      const x = -300 + i * 28 + rand() * 10;
      const top = 40 + Math.cos((x / 300) * 1.4) * 50;
      const len = 30 + rand() * 50;
      rim.fillStyle(0xff8a30, 0.55).fillTriangle(x - 10, top, x + 10, top, x + rand() * 8 - 4, top + len);
    }
    const body = this.add.graphics();
    for (const [x, y, r] of blobs) body.fillStyle(0x0a0304).fillCircle(x, y, r);
    this.tweens.add({ targets: rim, alpha: { from: 0.65, to: 1 }, scaleX: { from: 0.99, to: 1.02 }, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // 小さな目（飾り）：ときどき瞬きする
    const small = [];
    for (let i = 0; i < 9; i++) {
      const g = this.add.graphics();
      const x = -250 + i * 62 + rand() * 20;
      const y = -30 + rand() * 50;
      g.setPosition(x, y);
      small.push(g);
    }
    // 弱点の大きな目
    const big = EYE_SLOTS.map((x) => {
      const g = this.add.graphics().setPosition(x, 46 + (x === 0 ? 14 : 0));
      return { g, state: 'closed' }; // 'closed' 閉じている / 'open' 開いてこちらを見る / 'out' 降りている（穴だけ） / 'hurt' 踏まれて閉じた
    });
    c.add([rim, body, ...small, ...big.map((b) => b.g)]);
    this.boss = { c, small, big, smallOpen: small.map(() => 0) };
    this.drawSmallEyes();
    this.drawBigEyes();
    // ゆっくり上下に揺れる
    this.bossBob = this.tweens.add({ targets: c, y: BOSS_Y + 6, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // 小さな目の瞬き
    this.time.addEvent({
      delay: 400,
      loop: true,
      callback: () => {
        const i = Math.floor(Math.random() * small.length);
        this.boss.smallOpen[i] = this.boss.smallOpen[i] ? 0 : 1;
        this.drawSmallEyes();
      },
    });
  }

  drawSmallEyes() {
    const p = this.player;
    this.boss.small.forEach((g, i) => {
      g.clear();
      if (!this.boss.smallOpen[i]) {
        g.lineStyle(1.5, 0xff7a30, 0.8).lineBetween(-6, 0, 6, 0);
        return;
      }
      const dir = p ? Math.sign(p.x - (this.boss.c.x + g.x)) : 0;
      g.fillStyle(0xf4e6d0).fillEllipse(0, 0, 14, 7);
      g.fillStyle(0x9a1a0c).fillCircle(dir * 2, 0, 3);
      g.fillStyle(0x000000).fillRect(dir * 2 - 0.5, -2.5, 1, 5);
    });
  }

  drawBigEyes() {
    for (const b of this.boss.big) {
      const g = b.g;
      g.clear();
      if (b.state === 'out') {
        g.fillStyle(0x000000).fillEllipse(0, 0, 44, 22); // 目が降りていった後の穴
        g.lineStyle(2, 0xff6a20, 0.6).strokeEllipse(0, 0, 44, 22);
      } else if (b.state === 'open') {
        drawEye(g, 1, Math.sign((this.player?.x ?? W / 2) - (W / 2 + g.x)), 1.1);
      } else {
        // 閉じた目（踏まれた目は、まぶたが赤く腫れている）
        g.lineStyle(3, b.state === 'hurt' ? 0xc82a14 : 0xff7a30, 0.9);
        g.beginPath();
        g.arc(0, -10, 22, Phaser.Math.DegToRad(30), Phaser.Math.DegToRad(150));
        g.strokePath();
      }
    }
  }

  // ---------- 流れ ----------
  // 登場：ムービーの続き（炎の空間）から、床とプレイヤーが現れ、上から巨体が降りてきて目が開く
  async entrance(fromIntro) {
    const gen = this.gen;
    const p = this.player;
    p.lock();
    this.busy = true;
    const c = this.boss.c;
    this.bossBob.pause();
    if (fromIntro) {
      for (const o of [this.floorGfx, this.elevatorGfx, p]) o.setAlpha(0);
      this.tweens.add({ targets: [this.floorGfx, this.elevatorGfx, p], alpha: 1, duration: 700 });
      c.y = -260;
      await this.wait(700);
      // 効果音：地の底からの低いうなり。巨体が降りてくる
      this.cameras.main.shake(1800, 0.004);
      await this.tweenP({ targets: c, y: BOSS_Y, duration: 1800, ease: 'Cubic.easeOut' });
      // 効果音：たくさんの目が一斉に開く「ぱちっ」
      this.boss.smallOpen = this.boss.small.map(() => 1);
      this.drawSmallEyes();
      await this.wait(700);
    } else {
      this.cameras.main.fadeIn(400, 0, 0, 0);
      await this.wait(500);
    }
    if (gen !== this.gen) return;
    this.bossBob.resume();
    this.openEye(0);
    await this.wait(500);
    this.busy = false;
    p.unlock();
    this.fight(gen);
  }

  openEye(i) {
    // 効果音：まぶたが開く湿った音
    this.boss.big.forEach((b, k) => {
      if (k === i) b.state = 'open';
    });
    this.drawBigEyes();
  }

  async fight(gen) {
    while (this.stomps < STOMPS_TO_PINCH) {
      const stomped = await this.round(gen, ROUNDS[this.stomps]);
      if (gen !== this.gen) return;
      if (stomped) {
        this.stomps += 1;
        if (this.stomps < STOMPS_TO_PINCH) {
          await this.wait(900);
          if (gen !== this.gen) return;
          this.openEye(this.stomps);
          await this.wait(600);
          if (gen !== this.gen) return;
        }
      }
    }
    this.toPinch();
  }

  // 1巡：叩きつけ・フレア弾・床を這う影のあと、目が降りてくる。踏めたら true
  async round(gen, R) {
    const live = () => gen === this.gen;
    for (let i = 0; i < R.slams; i++) {
      const tx = Phaser.Math.Clamp(this.player.x + Phaser.Math.Between(-30, 30), 40, W - 40);
      this.slam(tx);
      if (R.double) this.slam(tx < W / 2 ? tx + Phaser.Math.Between(260, 380) : tx - Phaser.Math.Between(260, 380));
      if (i < R.crawlers) this.crawler(i % 2 === 0 ? (this.player.x < W / 2 ? 1 : -1) : this.player.x < W / 2 ? -1 : 1);
      await this.wait(R.gap * 0.55);
      if (!live()) return false;
      if (i < R.flares) this.flare();
      await this.wait(R.gap * 0.45);
      if (!live()) return false;
    }
    await this.wait(700);
    if (!live()) return false;
    return this.eyeDown(gen, R);
  }

  // 開いている大きな目が、茎（触手）の先についたまま床近くまで降りてくる
  async eyeDown(gen, R) {
    const slot = this.stomps;
    const b = this.boss.big[slot];
    const c = this.boss.c;
    const ox = c.x + b.g.x;
    const oy = c.y + b.g.y;
    // 降りる場所：プレイヤーから少し離れたところ（真上に落ちてこないように）
    const side = this.player.x < W / 2 ? 1 : -1;
    const tx = Phaser.Math.Clamp(this.player.x + side * Phaser.Math.Between(150, 260), 80, W - 80);
    b.state = 'out';
    this.drawBigEyes();
    const gfx = this.add.graphics().setDepth(7);
    const stalk = this.add.graphics().setDepth(6);
    const eye = { slot, x: ox, y: oy, ox, oy, low: false, gfx, stalk, open: 1 };
    this.eye = eye;
    // 効果音：ずるずると伸びる音
    await this.tweenP({ targets: eye, x: tx, y: EYE_LOW_Y, duration: 900, ease: 'Sine.easeInOut' });
    if (gen !== this.gen) return false;
    eye.low = true;

    let flareEvent = null;
    if (R.eyeFlare) flareEvent = this.time.addEvent({ delay: R.eyeFlare, loop: true, callback: () => gen === this.gen && this.flare() });
    const stomped = await new Promise((resolve) => {
      eye.resolve = resolve;
      this.time.delayedCall(R.eyeTime, () => resolve(false));
    });
    flareEvent?.remove();
    eye.low = false;
    if (gen !== this.gen) return false;
    if (stomped) {
      // 踏まれた：目が閉じ、巨体がもだえる
      // 効果音：低い悲鳴、ぶよっとした踏みごたえ
      b.state = 'hurt';
      eye.open = 0;
      this.cameras.main.shake(400, 0.01);
      this.cameras.main.flash(180, 255, 80, 40);
      this.tweens.add({ targets: c, x: { from: W / 2 - 10, to: W / 2 }, duration: 80, repeat: 5, yoyo: true, onComplete: () => (c.x = W / 2) });
    } else {
      b.state = 'open';
    }
    // 上へ戻る
    await this.tweenP({ targets: eye, x: eye.ox, y: eye.oy, duration: stomped ? 700 : 600, ease: 'Sine.easeIn' });
    eye.gfx.destroy();
    eye.stalk.destroy();
    if (this.eye === eye) this.eye = null;
    this.drawBigEyes();
    return stomped && gen === this.gen;
  }

  // 3回踏んだ：攻撃が止まり、巨体がもだえる。ピンチ（大技）はまだないのでここで止める
  async toPinch() {
    this.ended = true;
    this.clearHazards();
    // 効果音：怒りのうなり
    this.cameras.main.shake(1500, 0.008);
    this.tweens.add({ targets: this.boss.c, x: { from: W / 2 - 14, to: W / 2 + 14 }, duration: 90, repeat: 12, yoyo: true, onComplete: () => (this.boss.c.x = W / 2) });
    await this.wait(1800);
    this.player.lock();
    this.add
      .text(480, 240, '（ここからピンチ）', { fontFamily: FONT, fontSize: '34px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(100);
  }

  // ---------- 攻撃 ----------
  // 触手の叩きつけ：落ちる場所の床に影が広がって予告し、上から炎の触手が叩きつけられる
  slam(x) {
    const shadow = this.add.ellipse(x, FLOOR_Y + 1, 30, 8, 0x000000, 0).setDepth(6);
    const g = this.add.graphics().setDepth(4);
    const h = { kind: 'slam', x, tipY: BOSS_Y + 40, danger: false, g, shadow };
    h.draw = () => {
      g.clear();
      if (h.tipY <= BOSS_Y + 40) return;
      const top = BOSS_Y + 20;
      const wob = Math.sin(this.time.now / 60) * 2;
      g.fillStyle(0xff6a20, 0.85).fillRect(x - 22 + wob, top, 44, h.tipY - top - 10);
      g.fillStyle(0x0a0304).fillRect(x - 14 + wob, top, 28, h.tipY - top - 10);
      g.fillStyle(0xff6a20, 0.85).fillCircle(x, h.tipY - 14, 22);
      g.fillStyle(0x0a0304).fillCircle(x, h.tipY - 14, 14);
    };
    h.hit = (r) => h.danger && r.right > x - 18 && r.left < x + 18 && r.top < h.tipY;
    h.destroy = () => {
      g.destroy();
      shadow.destroy();
    };
    this.hazards.push(h);
    // 予告（約0.8秒）
    this.tweens.add({ targets: shadow, fillAlpha: 0.6, width: 76, height: 14, duration: 800, ease: 'Sine.easeIn' });
    this.tweens.chain({
      targets: h,
      tweens: [
        // 効果音：ひゅっと風を切る音 → 床に当たって「ドン」
        { tipY: FLOOR_Y + 4, duration: 150, delay: 800, ease: 'Quad.easeIn', onStart: () => (h.danger = true), onComplete: () => this.cameras.main.shake(140, 0.006) },
        { tipY: FLOOR_Y + 4, duration: 450 },
        { tipY: BOSS_Y + 40, duration: 380, ease: 'Sine.easeIn', onStart: () => this.tweens.add({ targets: shadow, fillAlpha: 0, duration: 300 }) },
      ],
      onComplete: () => this.removeHazard(h),
    });
  }

  // フレア弾：巨体から放物線を描いてプレイヤーのあたりへ落ちる
  flare() {
    if (this.ended) return;
    const c = this.boss.c;
    const x0 = c.x + Phaser.Math.Between(-220, 220);
    const y0 = c.y + 80;
    const tx = Phaser.Math.Clamp(this.player.x + Phaser.Math.Between(-50, 50), 20, W - 20);
    const T = 1.35;
    const grav = 520;
    const vx = (tx - x0) / T;
    const vy = (FLOOR_Y - 6 - y0 - 0.5 * grav * T * T) / T;
    // 効果音：ぼっ、と火の玉を吐く音
    const glow = this.add.circle(x0, y0, 13, 0xffa040, 0.35).setDepth(8);
    const ball = this.add.circle(x0, y0, 7, 0xffe0a0).setDepth(8).setStrokeStyle(2, 0xff7020);
    const h = { kind: 'flare', x: x0, y: y0, vx, vy };
    h.update = (dt) => {
      h.vy += grav * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      ball.setPosition(h.x, h.y);
      glow.setPosition(h.x, h.y);
      if (h.y >= FLOOR_Y - 6) {
        // 効果音：床で弾ける「じゅっ」
        burst(this, h.x, FLOOR_Y - 4);
        this.removeHazard(h);
      }
    };
    h.hit = (r) => Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(h.x, h.y, 6), r);
    h.destroy = () => {
      ball.destroy();
      glow.destroy();
    };
    this.hazards.push(h);
  }

  // 床を這う黒い影：画面の端から床をつたって反対側まで進む。跳んでよける
  crawler(dir) {
    const speed = 190 + this.stomps * 20;
    const startX = dir > 0 ? -40 : W + 40;
    // 予告：出てくる側の床のふちが黒くにじむ
    const warn = this.add.ellipse(dir > 0 ? 0 : W, FLOOR_Y, 60, 16, 0x000000, 0).setDepth(6);
    this.tweens.add({ targets: warn, fillAlpha: 0.7, duration: 600, yoyo: true });
    const g = this.add.graphics().setDepth(6);
    const h = { kind: 'crawler', x: startX, t: 0, active: false };
    this.time.delayedCall(600, () => (h.active = true));
    // 効果音：ずずず、と床を這う音
    h.update = (dt) => {
      if (!h.active) return;
      h.x += dir * speed * dt;
      h.t += dt;
      g.clear();
      g.fillStyle(0x000000, 0.9).fillEllipse(h.x, FLOOR_Y - 6, 48, 14);
      for (let k = 0; k < 4; k++) {
        const tx = h.x - dir * (10 + k * 7);
        g.fillStyle(0x000000, 0.8).fillTriangle(tx - 4, FLOOR_Y - 8, tx + 4, FLOOR_Y - 8, tx, FLOOR_Y - 18 - Math.abs(Math.sin(h.t * 10 + k)) * 8);
      }
      if ((dir > 0 && h.x > W + 50) || (dir < 0 && h.x < -50)) this.removeHazard(h);
    };
    h.hit = (r) => h.active && r.right > h.x - 20 && r.left < h.x + 20 && r.bottom > FLOOR_Y - 14;
    h.destroy = () => {
      g.destroy();
      warn.destroy();
    };
    this.hazards.push(h);
  }

  removeHazard(h) {
    const i = this.hazards.indexOf(h);
    if (i < 0) return;
    this.hazards.splice(i, 1);
    this.tweens.killTweensOf(h);
    h.destroy();
  }

  clearHazards() {
    for (const h of [...this.hazards]) this.removeHazard(h);
  }

  // ---------- ミス ----------
  // 1ヒットでミス。第1段階の最初から（踏んだ回数も0に戻る）
  async miss() {
    if (this.busy || this.ended) return;
    this.busy = true;
    this.gen += 1;
    const gen = this.gen;
    const p = this.player;
    p.lock();
    p.body.setVelocity(0, 0);
    p.body.setAllowGravity(false);
    p.setTint(0x5a1010);
    // 効果音：やられた音
    this.cameras.main.flash(220, 170, 30, 20);
    this.cameras.main.shake(260, 0.008);
    await this.wait(550);
    const cam = this.cameras.main;
    cam.fadeOut(260, 0, 0, 0);
    await this.wait(300);
    this.clearHazards();
    if (this.eye) {
      this.tweens.killTweensOf(this.eye);
      this.eye.resolve?.(false);
      this.eye.gfx.destroy();
      this.eye.stalk.destroy();
      this.eye = null;
    }
    this.stomps = 0;
    for (const b of this.boss.big) b.state = 'closed';
    this.drawBigEyes();
    p.clearTint();
    p.body.setAllowGravity(true);
    p.body.reset(this.startX, FLOOR_Y);
    p.setFlipX(false);
    if (gen !== this.gen) return;
    this.busy = false;
    this.entrance(false);
  }

  // ---------- 毎フレーム ----------
  update(time, delta) {
    const p = this.player;
    p.update(time);
    const dt = Math.min(delta, 50) / 1000;
    for (const h of [...this.hazards]) h.update?.(dt);
    for (const h of this.hazards) h.draw?.();
    this.drawEyeOnStalk();
    this.drawBigEyes(); // 開いた目がプレイヤーを追う
    if (this.busy || this.ended) return;

    const r = p.body.getBounds({});
    const rect = new Phaser.Geom.Rectangle(r.x + 2, r.y + 2, r.right - r.x - 4, r.bottom - r.y - 2);
    if (this.hazards.some((h) => h.hit(rect))) {
      this.miss();
      return;
    }
    // 目を踏む：落ちている最中に、足が目の上半分に入ったら
    const e = this.eye;
    if (e?.low && p.body.velocity.y > 0 && Math.abs(p.x - e.x) < EYE_R + 8 && p.body.bottom >= e.y - EYE_R - 6 && p.body.bottom <= e.y + 2) {
      p.body.setVelocityY(-380);
      e.low = false;
      e.resolve?.(true);
    }
  }

  // 降りてきた目と、本体からつながる茎
  drawEyeOnStalk() {
    const e = this.eye;
    if (!e) return;
    const s = e.stalk;
    s.clear();
    const c = this.boss.c;
    const sx = c.x + this.boss.big[e.slot].g.x;
    const sy = c.y + this.boss.big[e.slot].g.y;
    const wob = Math.sin(this.time.now / 120) * 10;
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(sx, sy), new Phaser.Math.Vector2((sx + e.x) / 2 + wob, (sy + e.y) / 2), new Phaser.Math.Vector2(e.x, e.y - EYE_R));
    s.lineStyle(14, 0xff6a20, 0.7);
    curve.draw(s, 24);
    s.lineStyle(9, 0x0a0304, 1);
    curve.draw(s, 24);
    const g = e.gfx;
    g.clear();
    g.setPosition(e.x, e.y);
    // 降りきって踏めるあいだは、まわりがゆっくり明滅する（ここが弱点だと分かるように）
    if (e.low) {
      const a = 0.25 + 0.2 * Math.sin(this.time.now / 140);
      g.fillStyle(0xfff0c0, a).fillCircle(0, 0, EYE_R + 9);
    }
    g.fillStyle(0x0a0304).fillCircle(0, 0, EYE_R + 3);
    if (e.open > 0) drawEye(g, e.open, Math.sign(this.player.x - e.x), 0.95);
    else {
      g.lineStyle(3, 0xc82a14, 0.9);
      g.beginPath();
      g.arc(0, -8, 18, Phaser.Math.DegToRad(30), Phaser.Math.DegToRad(150));
      g.strokePath();
    }
  }

  // ---------- 小物 ----------
  wait(ms) {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  tweenP(cfg) {
    return new Promise((resolve) => this.tweens.add({ ...cfg, onComplete: resolve }));
  }
}

// 目（白目・赤い虹彩・縦長の瞳）。t：開き具合、dir：見る向き（-1 左 / 1 右）、s：大きさの倍率
function drawEye(g, t, dir, s) {
  const w = 40 * s;
  const h = 24 * s * t;
  g.fillStyle(0xf4e6d0).fillEllipse(0, 0, w, h);
  g.fillStyle(0x9a1a0c).fillCircle(dir * 6 * s, 0, Math.min(9 * s, h / 2));
  g.fillStyle(0x000000).fillEllipse(dir * 7 * s, 0, 3 * s, Math.min(14 * s, h * 0.8));
}

// 火の粉が弾ける
function burst(scene, x, y) {
  for (let i = 0; i < 8; i++) {
    const d = scene.add.circle(x, y, 2, i % 2 ? 0xffd080 : 0xff7030).setDepth(8);
    const a = -Math.PI * (0.1 + Math.random() * 0.8);
    scene.tweens.add({ targets: d, x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 26, alpha: 0, duration: 350, onComplete: () => d.destroy() });
  }
}
