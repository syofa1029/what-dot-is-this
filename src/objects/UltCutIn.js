import { FONT } from '../config/planets.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { snapshot, makeShards } from './BossIntro.js';
import { W, FLOOR_Y } from './BossAttacks.js';

// 最終奥義の 3〜5（DESIGN.md「最終奥義（ピンチ）」）。BossScene の ultIntro から呼ぶ。
//   3. カットイン（約3秒）：上下から黒い帯が閉じて横長の画面 → 背景が止まって白黒（ボスの目だけ赤い）→
//      斜めの帯にボスの巨大な目のアップが横からスライドして入り、瞳がギュッと細くなる → 集中線 →
//      「最」「終」「奥」「義」が1文字ずつドン、ドン → 一拍おいて白い閃光が斜めに走り、そこから「紅炎天墜」が切り出される →
//      0.3秒止まる → 文字と目のアップがガラスのように割れて飛び散る
//   4. 地鳴り（約2秒）：画面が揺れ続け、床にひび、天井から岩のかけら（見た目だけ）。左右の端の下から溶岩の赤い光
//   5. 一息（約1.5秒）：揺れも音も止まり、心臓の鼓動だけ。左右の赤い光が脈打つ
// どの段階も、scene.ultSkip（Enter 長押し）で止まる。戻り値が false なら、そこで止める（スキップかミス）。
// 白黒は、メインのカメラに色を抜くエフェクトをかけ、カットインの絵だけを2つ目のカメラで描いて実現する。
const DEPTH = 75;
const BAR_H = 92; // 黒い帯（映画のような横長の画面）
const CX = W / 2;
const CY = 270;
const SLASH_ANGLE = -0.2; // 斜めの帯の傾き（ラジアン）

export class UltCutIn {
  constructor(scene, gen) {
    this.scene = scene;
    this.gen = gen;
    this.objs = [];
    this.layer = scene.add.container(0, 0).setDepth(DEPTH);
    this.objs.push(this.layer);
    this.cutCam = null;
    this.gray = null;
    this.glows = null;
  }

  // 待つ。スキップやミスで止まったら false
  async go(ms) {
    const s = this.scene;
    const ok = await s.sw(this.gen, ms);
    return ok && !s.ultSkip;
  }

  tween(cfg) {
    return new Promise((r) => this.scene.tweens.add({ ...cfg, onComplete: r }));
  }

  add(o) {
    this.layer.add(o);
    return o;
  }

  // ---------- 3. カットイン ----------
  async cutIn() {
    const s = this.scene;
    const cam = s.cameras.main;
    // 2つ目のカメラ：カットインの絵だけを描く（色を抜かない）。メインのカメラはカットインの絵を描かない
    this.cutCam = s.cameras.add(0, 0, W, 540);
    this.cutCam.ignore(s.children.list.filter((o) => o !== this.layer));
    cam.ignore(this.layer);

    // 上下から黒い帯がガッと閉じる
    const top = this.add(s.add.rectangle(0, -BAR_H, W, BAR_H, 0x000000).setOrigin(0));
    const bot = this.add(s.add.rectangle(0, 540, W, BAR_H, 0x000000).setOrigin(0));
    Sound.play('slam');
    await Promise.all([
      this.tween({ targets: top, y: 0, duration: 140, ease: 'Quad.easeIn' }),
      this.tween({ targets: bot, y: 540 - BAR_H, duration: 140, ease: 'Quad.easeIn' }),
    ]);
    s.cameras.main.shake(120, 0.008);

    // 背景が止まり、色が抜けて白黒になる（ボスの目だけ赤いまま：本体の目の上に赤い目を重ねる）
    s.bossBob?.pause();
    this.paused = s.tweens.getTweens().filter((t) => !t.isPaused() && t.targets?.some?.((o) => o === s.boss.c));
    this.paused.forEach((t) => t.pause());
    if (cam.postFX) {
      this.gray = cam.postFX.addColorMatrix();
      this.gray.grayscale(1);
    }
    const eyes = this.add(s.add.graphics());
    s.bodyEyes.forEach((e, i) => {
      const p = s.eyePos(i);
      eyes.fillStyle(0xff2010, 0.35).fillCircle(p.x, p.y, 20);
      eyes.fillStyle(0xff3018, 1).fillCircle(p.x, p.y, 9);
      eyes.fillStyle(0x200000, 1).fillEllipse(p.x, p.y, 3, 12);
    });
    this.layer.sendToBack(eyes); // 黒い帯の下（帯にかかる目は隠れる）
    if (!(await this.go(180))) return false;

    // 集中線（中心から外へ走る）
    const lines = this.add(s.add.graphics());
    this.speedLines = s.time.addEvent({ delay: 50, loop: true, callback: () => drawSpeedLines(lines) });
    drawSpeedLines(lines);

    // 画面の中央を斜めに切り裂く帯と、横からスライドして入るボスの巨大な目のアップ
    const slash = this.add(s.add.container(CX, CY).setRotation(SLASH_ANGLE));
    const band = s.add.rectangle(0, 0, W * 1.6, 150, 0x120202).setStrokeStyle(4, 0xff3010);
    band.scaleY = 0;
    slash.add(band);
    const eye = s.add.container(W, 0);
    const eg = s.add.graphics();
    eg.fillStyle(0x000000, 1).fillEllipse(0, 0, 420, 150);
    eg.fillStyle(0xf4ece6, 1).fillEllipse(0, 0, 380, 120);
    eg.fillStyle(0xc81a10, 1).fillCircle(0, 0, 56);
    eg.fillStyle(0xff5030, 1).fillCircle(-10, -8, 30);
    eye.add(eg);
    const pupil = s.add.ellipse(0, 0, 34, 104, 0x050000);
    const shine = s.add.circle(-22, -26, 8, 0xffffff, 0.9);
    eye.add([pupil, shine]);
    slash.add(eye);
    Sound.play('stalk');
    await Promise.all([
      this.tween({ targets: band, scaleY: 1, duration: 140, ease: 'Quad.easeOut' }),
      this.tween({ targets: eye, x: 60, duration: 280, ease: 'Cubic.easeOut' }),
    ]);
    // 瞳がギュッと細くなる
    Sound.play('eyeOpen');
    await this.tween({ targets: pupil, scaleX: 0.28, duration: 180, ease: 'Back.easeOut' });
    if (!(await this.go(200))) return false;

    // 「最」「終」「奥」「義」を1文字ずつ、ドン、ドン
    const chars = ['最', '終', '奥', '義'];
    for (let i = 0; i < chars.length; i++) {
      const x = 210 + i * 180;
      const y = BAR_H + 56 + (i % 2) * 6;
      const t = this.add(
        s.add
          .text(x, y, chars[i], { fontFamily: FONT, fontSize: '78px', color: '#ffffff', stroke: '#000000', strokeThickness: 8 })
          .setOrigin(0.5)
          .setScale(2.6)
          .setAlpha(0),
      );
      this.tween({ targets: t, scale: 1, alpha: 1, duration: 110, ease: 'Quad.easeIn' });
      if (!(await this.go(110))) return false;
      s.cameras.main.shake(140, 0.012);
      this.cutCam.shake(140, 0.012);
      Sound.play('titleDon');
      if (!(await this.go(210))) return false;
    }
    if (!(await this.go(300))) return false; // 一拍おく

    // 白い閃光が斜めに走り、その閃光から「紅炎天墜」が切り出される
    const flash = this.add(s.add.rectangle(CX, 400, W * 1.5, 10, 0xffffff).setRotation(-SLASH_ANGLE * 0.8).setScale(0, 1));
    Sound.play('kiin');
    await this.tween({ targets: flash, scaleX: 1, duration: 120, ease: 'Quad.easeOut' });
    Music.play('ultimate'); // 技名で最高潮の曲が始まる
    const name = this.add(
      s.add
        .text(CX, 400, '紅炎天墜', { fontFamily: FONT, fontSize: '96px', color: '#ff6a30', stroke: '#ffffff', strokeThickness: 6 })
        .setOrigin(0.5)
        .setRotation(-SLASH_ANGLE * 0.8)
        .setScale(1.15, 0),
    );
    this.tween({ targets: flash, scaleY: 9, alpha: 0, duration: 260 });
    await this.tween({ targets: name, scaleY: 1, scaleX: 1, duration: 200, ease: 'Back.easeOut' });
    s.cameras.main.flash(200, 255, 255, 255);
    s.cameras.main.shake(240, 0.014);
    Sound.play('rageHit');
    if (!(await this.go(450))) return false;

    // 0.3秒、すべてが止まる
    this.speedLines.paused = true;
    if (!(await this.go(300))) return false;

    // 文字と目のアップが、ガラスのように割れて飛び散る（今の画面を三角形の破片にする）
    Sound.play('shatter');
    s.registry.set('hudHidden', true);
    const snap = await snapshot(s.game);
    s.registry.set('hudHidden', false);
    if (this.gen !== s.gen) return false;
    this.endCutIn();
    s.onCutInShattered?.(); // 色が戻った、溶岩の前の見た目へ
    const shards = makeShards(s, snap, CX, CY);
    shards.forEach((sh) => this.objs.push(sh));
    shards.forEach((sh) => {
      const dx = sh.x - CX;
      const dy = sh.y - CY;
      const d = Math.hypot(dx, dy) || 1;
      s.tweens.add({
        targets: sh,
        x: sh.x + (dx / d) * (200 + Math.random() * 300),
        y: sh.y + (dy / d) * (150 + Math.random() * 250) + 420,
        rotation: (Math.random() - 0.5) * 7,
        alpha: { from: 1, to: 0 },
        duration: 800 + Math.random() * 300,
        ease: 'Quad.easeIn',
      });
    });
    if (!(await this.go(700))) return false;
    return true;
  }

  // カットインの絵と、白黒と、2つ目のカメラを片づける（色が戻る）
  endCutIn() {
    const s = this.scene;
    this.speedLines?.remove();
    this.speedLines = null;
    this.layer.removeAll(true);
    if (this.gray) {
      s.cameras.main.postFX.remove(this.gray);
      this.gray = null;
    }
    if (this.cutCam) {
      s.cameras.remove(this.cutCam);
      this.cutCam = null;
    }
    (this.paused ?? []).forEach((t) => t.isPaused() && t.resume());
    this.paused = [];
  }

  // 左右の端の下の、溶岩の赤い光（地鳴り・一息）
  makeGlows() {
    const s = this.scene;
    const g = s.add.graphics().setDepth(DEPTH - 5);
    this.objs.push(g);
    this.glows = { g, k: 0 };
    return this.glows;
  }

  drawGlows(k) {
    const g = this.glows.g;
    g.clear();
    if (k <= 0) return;
    for (const side of [0, 1]) {
      const x = side ? W : 0;
      for (let i = 6; i >= 1; i--) g.fillStyle(0xff3a10, 0.13 * k).fillEllipse(x, 540, 160 + i * 80, 130 + i * 60);
      g.fillStyle(0xffa040, 0.25 * k).fillEllipse(x, 540, 120, 70);
    }
  }

  // ---------- 4. 地鳴り ----------
  async rumble() {
    const s = this.scene;
    const cam = s.cameras.main;
    this.makeGlows();
    Sound.play('quake', { dur: 2 });
    cam.shake(2100, 0.01);
    // 床にひびが走る
    const cracks = s.add.graphics().setDepth(DEPTH - 6);
    this.objs.push(cracks);
    const paths = makeFloorCracks();
    // 天井から岩のかけら（見た目だけ。当たってもミスにしない）
    this.rocks = s.time.addEvent({
      delay: 70,
      loop: true,
      callback: () => {
        const x = Math.random() * W;
        const r = s.add.rectangle(x, -10, 4 + Math.random() * 7, 4 + Math.random() * 7, Math.random() < 0.5 ? 0x3a2a26 : 0x5a3a30).setDepth(DEPTH - 4);
        this.objs.push(r);
        s.tweens.add({
          targets: r,
          y: FLOOR_Y - 3,
          angle: (Math.random() - 0.5) * 400,
          duration: 500 + Math.random() * 400,
          ease: 'Quad.easeIn',
          onComplete: () => {
            s.tweens.add({ targets: r, alpha: 0, duration: 300, onComplete: () => r.destroy() });
          },
        });
      },
    });
    const t0 = s.time.now;
    const step = s.time.addEvent({
      delay: 30,
      loop: true,
      callback: () => {
        const k = Math.min(1, (s.time.now - t0) / 2000);
        this.drawGlows(0.2 + 0.6 * k);
        cracks.clear();
        for (const p of paths) {
          const n = Math.max(1, Math.floor((p.length - 1) * Math.min(1, k * 1.6)));
          cracks.lineStyle(2, 0xff6020, 0.9).beginPath();
          cracks.moveTo(p[0][0], p[0][1]);
          for (let i = 1; i <= n; i++) cracks.lineTo(p[i][0], p[i][1]);
          cracks.strokePath();
        }
      },
    });
    this.objs.push({ destroy: () => step.remove() });
    const ok = await this.go(2000);
    this.rocks.remove();
    step.remove();
    return ok;
  }

  // ---------- 5. 一息 ----------
  async breath() {
    const s = this.scene;
    const cam = s.cameras.main;
    cam.shakeEffect?.reset?.();
    Music.stop(0.05);
    Sound.stopAll(0.05);
    // 心臓の鼓動だけ。左右の赤い光が脈打つ
    const beats = [0, 750];
    for (const at of beats) {
      s.time.delayedCall(at, () => {
        if (s.ultSkip || this.gen !== s.gen) return;
        Sound.play('heartbeat');
        const o = { k: 1.2 };
        s.tweens.add({ targets: o, k: 0.5, duration: 600, ease: 'Quad.easeOut', onUpdate: () => this.glows && this.drawGlows(o.k) });
      });
    }
    return this.go(1500);
  }

  destroy() {
    this.rocks?.remove();
    this.endCutIn();
    for (const o of this.objs) o.destroy();
    this.objs = [];
  }
}

// 集中線：画面の中心から外へ、細い三角形をたくさん
function drawSpeedLines(g) {
  g.clear();
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const r0 = 170 + Math.random() * 160;
    const r1 = 700;
    const w = 0.006 + Math.random() * 0.012;
    g.fillStyle(0xffffff, 0.35 + Math.random() * 0.4);
    g.fillTriangle(
      CX + Math.cos(a) * r0,
      CY + Math.sin(a) * r0,
      CX + Math.cos(a - w) * r1,
      CY + Math.sin(a - w) * r1,
      CX + Math.cos(a + w) * r1,
      CY + Math.sin(a + w) * r1,
    );
  }
}

// 床のひび：床の上をギザギザに走る線
function makeFloorCracks() {
  const paths = [];
  for (let i = 0; i < 7; i++) {
    let x = 60 + Math.random() * (W - 120);
    let y = FLOOR_Y + 2;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const p = [[x, y]];
    for (let j = 0; j < 8; j++) {
      x += dir * (14 + Math.random() * 26);
      y = FLOOR_Y + 2 + Math.random() * 20;
      p.push([x, y]);
    }
    paths.push(p);
  }
  return paths;
}
