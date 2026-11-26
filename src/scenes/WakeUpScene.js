import Phaser from 'phaser';
import { PLANET_ORDER } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { drawOrb } from '../systems/Orbs.js';
import { holdSkip } from '../systems/Cutscene.js';

// 目覚め（DESIGN.md「目覚め（WakeUpScene）」）。文字なしで自動で進むムービー。絵（図形）と動きと音だけで、夢が現実で回収される。
//   1. 真っ赤（真ん中に黒い点）→ 2. まぶたが開く（天井と朝日の筋）→ 3. 黒い点の残像が、まばたきのたびに薄くなって消える
//   → 4. 枕元のスマホが震えながら少しずつ動く（目覚ましのアイコンと、何度も鳴ったベルの印）→ 5. 布団にくるまって汗と湯気
//   → 6. もぞもぞしてゴロンと布団の外へ、床に横向きに倒れる → 7. 床に転がった8個のスーパーボールを、カメラがゆっくりなめる
//   → 8. 起き上がって布団を見る。布団の大きな濡れたしみが、一瞬だけ海竜の形に見える → 9. 固まる。静かになって、ゆっくり暗転
// 始まった時点で「クリア済み」。チャレンジモードは、このあとクリアタイム（ResultScene）。前に見たことがあれば Enter 長押しで飛ばせる。
const SKIN = 0xf1c9a5;
const HAIR = 0x2b1d18;
const FUTON = 0x3a5aa8;
const FUTON_D = 0x2a4688;
const WALL = 0x2a2430;
const FLOOR = 0x5a3e2a;

export class WakeUpScene extends Phaser.Scene {
  constructor() {
    super('WakeUp');
  }

  // data.cut：そのカットから始める（デバッグの &go=wakeup:8 など）
  create(data) {
    this.cameras.main.setBackgroundColor('#000000');
    this.cameras.main.setRotation(0);
    const seenBefore = !!GameState.meta.storyCleared; // 前に見たことがある（クリア済み）なら飛ばせる
    GameState.set({ phase: 'end', cleared: true });
    if (GameState.mode === 'story') GameState.setMeta({ storyCleared: true }); // チャレンジモードが選べるようになる
    this.done = false;
    this.cut = null; // 今のカットの絵（container）
    this.loops = []; // カットごとの毎フレームの動き
    this.skip = seenBefore ? holdSkip(this, () => this.finish(true)) : null;
    this.run(data?.cut ?? 1);
  }

  wait(ms) {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  tween(cfg) {
    return new Promise((r) => this.tweens.add({ ...cfg, onComplete: r }));
  }

  // 新しいカット：前の絵を消して、新しい container を返す
  newCut() {
    this.loops = [];
    if (this.cut) {
      this.tweens.killTweensOf(this.cut);
      this.cut.destroy();
    }
    this.cut = this.add.container(0, 0);
    return this.cut;
  }

  gfx(c = this.cut) {
    const g = this.add.graphics();
    c.add(g);
    return g;
  }

  update(time) {
    for (const f of this.loops) f(time);
  }

  async run(from = 1) {
    const steps = [this.c1, this.c2, this.c3, this.c4, this.c5, this.c6, this.c7, this.c8, this.c9].slice(Math.max(0, from - 1));
    for (const s of steps) {
      if (this.done) return;
      await s.call(this);
    }
    this.finish(false);
  }

  // ---------- 1. 真っ赤（真ん中に黒い点） ----------
  async c1() {
    const c = this.newCut();
    c.add(this.add.rectangle(0, 0, 960, 540, 0xc81a10).setOrigin(0));
    const dot = this.add.circle(480, 270, 10, 0x000000);
    c.add(dot);
    this.tweens.add({ targets: dot, scale: { from: 0.9, to: 1.15 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.cameras.main.fadeIn(1200, 255, 255, 255);
    await this.wait(2600);
  }

  // 天井（寝たまま見上げた景色）。朝日の筋が斜めに入る
  ceiling(c) {
    const g = this.gfx(c);
    g.fillStyle(0xd8d0c4).fillRect(0, 0, 960, 540);
    g.lineStyle(2, 0xb8ae9e, 0.8);
    for (let x = -200; x < 1100; x += 120) g.lineBetween(x, 0, x + 60, 540); // 天井の板目
    g.fillStyle(0xf4f0e8).fillCircle(480, 150, 46); // 照明
    g.lineStyle(4, 0xc8c0b0).strokeCircle(480, 150, 46);
    g.fillStyle(0x7a3a48).fillRect(0, 380, 960, 160); // 足もとのほうに見えるカーテン
    const beam = this.add.graphics();
    beam.fillStyle(0xfff0b0, 0.45).fillPoints([{ x: 600, y: 540 }, { x: 690, y: 540 }, { x: 320, y: 0 }, { x: 250, y: 0 }], true);
    c.add(beam);
    this.tweens.add({ targets: beam, alpha: { from: 0.7, to: 1 }, duration: 1300, yoyo: true, repeat: -1 });
    return g;
  }

  // ---------- 2. まぶたが開く ----------
  async c2() {
    const c = this.newCut();
    this.ceiling(c);
    // 赤（まぶたの裏）が上下に割れる
    const top = this.add.rectangle(0, 0, 960, 270, 0xc81a10).setOrigin(0);
    const bot = this.add.rectangle(0, 270, 960, 270, 0xc81a10).setOrigin(0);
    const dot = this.add.circle(480, 270, 10, 0x000000);
    c.add([top, bot, dot]);
    Sound.play('birds');
    this.time.delayedCall(1300, () => Sound.play('birds'));
    await this.wait(500);
    // 一度少しだけ開いて閉じ、それからゆっくり開く
    await Promise.all([
      this.tween({ targets: top, y: -60, duration: 400, yoyo: true, ease: 'Sine.easeInOut' }),
      this.tween({ targets: bot, y: 330, duration: 400, yoyo: true, ease: 'Sine.easeInOut' }),
    ]);
    await Promise.all([
      this.tween({ targets: top, y: -270, duration: 1300, ease: 'Sine.easeInOut' }),
      this.tween({ targets: bot, y: 540, duration: 1300, ease: 'Sine.easeInOut' }),
    ]);
    this.dot = dot; // 黒い点は、天井の上に残像として残る
    await this.wait(400);
  }

  // ---------- 3. 残像が消える ----------
  async c3() {
    const dot = this.dot;
    const c = this.cut;
    this.loops.push((t) => dot.setPosition(480 + Math.sin(t / 700) * 30, 250 + Math.sin(t / 530) * 16));
    const lidT = this.add.rectangle(0, -270, 960, 270, 0x000000).setOrigin(0);
    const lidB = this.add.rectangle(0, 540, 960, 270, 0x000000).setOrigin(0);
    c.add([lidT, lidB]);
    const blink = () =>
      Promise.all([
        this.tween({ targets: lidT, y: 0, duration: 110, yoyo: true, hold: 60 }),
        this.tween({ targets: lidB, y: 270, duration: 110, yoyo: true, hold: 60 }),
      ]);
    Sound.play('birds');
    await this.wait(700);
    for (const a of [0.55, 0.25, 0]) {
      await blink();
      dot.setAlpha(a);
      await this.wait(650);
    }
    this.dot = null;
    await this.wait(300);
  }

  // ---------- 4. アラーム ----------
  async c4() {
    const c = this.newCut();
    const g = this.gfx(c);
    g.fillStyle(WALL).fillRect(0, 0, 960, 540);
    g.fillStyle(0x6a4a30).fillRect(0, 380, 960, 160); // 枕元の台
    g.fillStyle(0xf4f2ec).fillRoundedRect(-80, 300, 300, 100, 30); // 枕のはし
    const ph = this.add.container(560, 330);
    const pg = this.add.graphics();
    pg.fillStyle(0x111111).fillRoundedRect(-62, -110, 124, 220, 16);
    pg.fillStyle(0x3a6ad8).fillRoundedRect(-54, -98, 108, 190, 8);
    // 目覚ましのアイコン（2つのベルがついた時計）
    pg.fillStyle(0xffffff).fillCircle(-20, -60, 9).fillCircle(20, -60, 9);
    pg.fillStyle(0xffffff).fillCircle(0, -30, 30);
    pg.fillStyle(0x3a6ad8).fillCircle(0, -30, 24);
    pg.lineStyle(4, 0xffffff).lineBetween(0, -30, 0, -46).lineBetween(0, -30, 12, -24);
    pg.lineStyle(4, 0xffffff).lineBetween(-18, 2, -24, 10).lineBetween(18, 2, 24, 10);
    // 何度も鳴った印：ベルのマークが5つ
    for (let i = 0; i < 5; i++) {
      const x = -40 + i * 20;
      const y = 50;
      pg.fillStyle(0xffd060).fillTriangle(x - 7, y + 6, x + 7, y + 6, x, y - 8).fillCircle(x, y - 2, 6).fillCircle(x, y + 8, 2);
    }
    ph.add(pg);
    c.add(ph);
    // 震えの線
    const fx = this.gfx(c);
    const buzzOnce = () => {
      Sound.play('buzz');
      ph.x += 10; // 震えながら、少しずつずれていく
      ph.angle += Phaser.Math.Between(-3, 3);
      this.tweens.add({ targets: ph, y: { from: 326, to: 334 }, duration: 40, yoyo: true, repeat: 4 });
      fx.clear().lineStyle(4, 0xffffff, 0.8);
      for (const s of [-1, 1]) {
        const x = ph.x + s * 90;
        fx.lineBetween(x, ph.y - 50, x + s * 14, ph.y - 70).lineBetween(x + s * 6, ph.y, x + s * 24, ph.y).lineBetween(x, ph.y + 50, x + s * 14, ph.y + 70);
      }
      this.tweens.add({ targets: fx, alpha: { from: 1, to: 0 }, duration: 420 });
    };
    await this.wait(300);
    for (let i = 0; i < 4; i++) {
      buzzOnce();
      await this.wait(850);
    }
  }

  // 布団にくるまった主人公の顔のアップ（o.wide：目を見開く）
  face(c, o = {}) {
    const g = this.gfx(c);
    if (o.noFuton) {
      g.fillStyle(WALL).fillRect(0, 0, 960, 540); // 起き上がっている：後ろは部屋の壁
    } else {
      g.fillStyle(0xe8e4dc).fillRect(0, 0, 960, 540); // シーツ
      g.fillStyle(0xf4f2ec).fillRoundedRect(220, 40, 520, 230, 60); // 枕
    }
    g.fillStyle(HAIR).fillCircle(480, 250, 150);
    g.fillStyle(SKIN).fillEllipse(480, 300, 230, 220);
    g.fillStyle(0xff9a8a, 0.5).fillCircle(400, 330, 26).fillCircle(560, 330, 26); // 赤い頬
    if (o.wide) {
      g.fillStyle(0xffffff).fillCircle(430, 290, 22).fillCircle(530, 290, 22);
      g.fillStyle(0x1a1010).fillCircle(430, 292, 7).fillCircle(530, 292, 7);
    } else {
      g.lineStyle(5, 0x1a1010).lineBetween(408, 292, 448, 296).lineBetween(512, 296, 552, 292); // 閉じた目
    }
    if (!o.noFuton) {
      g.fillStyle(FUTON).fillRoundedRect(120, 360, 720, 260, 80); // 布団（あごまで）
      g.fillStyle(FUTON_D).fillRect(140, 380, 680, 10);
    }
    return g;
  }

  // ---------- 5. 暑い ----------
  async c5() {
    const c = this.newCut();
    this.face(c);
    // 湯気（ゆらゆら上がる）
    const steam = this.gfx(c);
    this.loops.push((t) => {
      steam.clear();
      for (let k = 0; k < 4; k++) {
        const x0 = 330 + k * 100;
        steam.lineStyle(6, 0xffffff, 0.5);
        steam.beginPath();
        for (let i = 0; i <= 12; i++) {
          const y = 200 - i * 14 - ((t / 12 + k * 40) % 60);
          const x = x0 + Math.sin(t / 300 + i * 0.6 + k) * 14;
          if (i === 0) steam.moveTo(x, y);
          else steam.lineTo(x, y);
        }
        steam.strokePath();
      }
    });
    // 汗のしずくが飛ぶ
    const drop = () => {
      const left = Math.random() < 0.5;
      const d = this.add.ellipse(left ? 370 : 590, 250 + Math.random() * 40, 12, 18, 0x8ad0ff);
      c.add(d);
      this.tweens.add({
        targets: d,
        x: d.x + (left ? -1 : 1) * (80 + Math.random() * 80),
        y: d.y - 60 + Math.random() * 40,
        alpha: 0,
        duration: 600,
        ease: 'Quad.easeOut',
        onComplete: () => d.destroy(),
      });
    };
    const ev = this.time.addEvent({ delay: 220, loop: true, callback: drop });
    this.tweens.add({ targets: c, y: { from: 0, to: 4 }, duration: 160, yoyo: true, repeat: -1 }); // 暑くて小さく震える
    await this.wait(3000);
    ev.remove();
  }

  // 横から見た寝室（ベッドと床）
  bedroom(c) {
    const g = this.gfx(c);
    g.fillStyle(WALL).fillRect(0, 0, 960, 540);
    g.fillStyle(0xfff4c8).fillRect(90, 60, 200, 160); // 窓
    g.fillStyle(0x7a3a48).fillRect(80, 50, 96, 180).fillRect(204, 50, 96, 180); // カーテン
    g.fillStyle(FLOOR).fillRect(0, 430, 960, 110);
    g.lineStyle(2, 0x4a3020).lineBetween(0, 470, 960, 470).lineBetween(0, 505, 960, 505);
    g.fillStyle(0x6a4a30).fillRect(300, 330, 460, 70); // ベッドの枠
    g.fillRect(300, 400, 20, 30).fillRect(740, 400, 20, 30); // 脚
    g.fillStyle(0xe8e4dc).fillRect(310, 312, 440, 24); // マットレス
    g.fillStyle(0xf4f2ec).fillRoundedRect(320, 286, 110, 34, 12); // 枕
    return g;
  }

  // ---------- 6. 転がり出る ----------
  async c6() {
    const c = this.newCut();
    this.bedroom(c);
    // 布団の中の主人公（布団ごと動く）
    const lump = this.add.container(560, 300);
    const lg = this.add.graphics();
    lg.fillStyle(HAIR).fillCircle(-150, -6, 22);
    lg.fillStyle(FUTON).fillRoundedRect(-140, -36, 330, 60, 28);
    lg.fillStyle(FUTON_D).fillRoundedRect(-120, -10, 290, 8, 4);
    lump.add(lg);
    c.add(lump);
    // もぞもぞ
    Sound.play('rustle', { dur: 1.2 });
    await this.tween({ targets: lump, scaleY: { from: 1, to: 1.12 }, x: { from: 560, to: 568 }, duration: 160, yoyo: true, repeat: 3 });
    Sound.play('rustle', { dur: 0.6 });
    // ゴロンと転がって、布団の外へ。床に横向きに倒れる（主人公だけが出てくる。頭が先）
    lg.clear();
    lg.fillStyle(FUTON).fillRoundedRect(-170, -30, 330, 54, 26); // 抜けがらの布団
    lg.fillStyle(FUTON_D).fillRoundedRect(-150, -6, 290, 8, 4);
    const body = this.add.container(660, 290);
    const bg = this.add.graphics();
    bg.fillStyle(0xe0e8f0).fillRoundedRect(-20, -14, 70, 28, 10); // パジャマ
    bg.fillStyle(0x9ab0c8).fillRect(46, -12, 34, 10).fillRect(46, 2, 34, 10); // 足
    bg.fillStyle(HAIR).fillCircle(-36, 0, 20);
    bg.fillStyle(SKIN).fillCircle(-32, 4, 15);
    body.add(bg);
    c.add(body);
    await this.tween({ targets: body, x: 820, y: 300, angle: 180, duration: 450, ease: 'Sine.easeIn' });
    await this.tween({ targets: body, y: 410, angle: 360, duration: 300, ease: 'Quad.easeIn' });
    Sound.play('thud');
    this.cameras.main.shake(260, 0.012);
    // 床に横向き（画面が少し傾く。天王星の横倒しと重なる）
    this.tweens.add({ targets: this.cameras.main, rotation: 0.1, duration: 500, ease: 'Back.easeOut' });
    await this.wait(1600);
    this.tweens.add({ targets: this.cameras.main, rotation: 0, duration: 300 });
    await this.wait(300);
  }

  // ---------- 7. 惑星のボール ----------
  async c7() {
    const c = this.newCut();
    const g = this.gfx(c);
    g.fillStyle(WALL).fillRect(0, 0, 1500, 300);
    g.fillStyle(FLOOR).fillRect(0, 300, 1500, 240);
    g.lineStyle(3, 0x4a3020);
    for (let y = 340; y < 540; y += 46) g.lineBetween(0, y, 1500, y);
    PLANET_ORDER.forEach((id, i) => {
      const bg = this.add.graphics({ x: 200 + i * 150 + (i % 2) * 20, y: 420 + ((i * 37) % 70) });
      drawOrb(bg, id, 0, 0, id === 'jupiter' || id === 'saturn' ? 30 : 24);
      c.add(bg);
      this.tweens.add({ targets: bg, angle: (i % 2 ? -1 : 1) * 30, duration: 2600, ease: 'Sine.easeOut' }); // ころころ
    });
    await this.tween({ targets: c, x: -540, duration: 3600, ease: 'Sine.easeInOut' });
  }

  // ---------- 8. おねしょ ----------
  async c8() {
    // 起き上がって、布団を見る（後ろ姿）
    let c = this.newCut();
    this.bedroom(c);
    const g = this.gfx(c);
    g.fillStyle(FUTON).fillRoundedRect(420, 290, 330, 44, 20);
    const kid = this.add.container(860, 430);
    const kg = this.add.graphics();
    kg.fillStyle(0xe0e8f0).fillRoundedRect(-22, -70, 44, 60, 12);
    kg.fillStyle(0x9ab0c8).fillRoundedRect(-30, -14, 60, 18, 8);
    kg.fillStyle(HAIR).fillCircle(0, -88, 22);
    kid.add(kg);
    c.add(kid);
    kid.setScale(1, 0.4);
    Sound.play('rustle', { dur: 0.4 });
    await this.tween({ targets: kid, scaleY: 1, duration: 400, ease: 'Back.easeOut' });
    await this.tween({ targets: kid, angle: -8, duration: 300 }); // 布団のほうを向く
    await this.wait(600);
    // カメラが布団に寄る
    await this.tween({ targets: c, scale: 2.2, x: -900, y: -440, duration: 900, ease: 'Sine.easeInOut' });
    // 布団の真ん中に、大きな濡れたしみ（アップ）
    c = this.newCut();
    const f = this.gfx(c);
    f.fillStyle(FUTON).fillRect(0, 0, 960, 540);
    f.lineStyle(6, FUTON_D);
    for (let y = 60; y < 540; y += 120) f.lineBetween(0, y, 960, y + 20);
    const stain = this.gfx(c);
    stain.fillStyle(0x1e3466, 1);
    for (const [x, y, r] of [[480, 280, 120], [380, 250, 70], [590, 300, 80], [450, 370, 60], [540, 200, 60], [330, 320, 40], [640, 230, 40]]) stain.fillCircle(x, y, r);
    const dragon = this.gfx(c);
    drawDragonStain(dragon);
    dragon.setVisible(false);
    await this.wait(1100);
    // ほんの一瞬だけ、しみの形が海竜に見える（パッと入れ替わって、パッと戻る。重ねると円の重なりが透けるので、入れ替える）
    stain.setVisible(false);
    dragon.setVisible(true);
    await this.wait(380);
    dragon.setVisible(false);
    stain.setVisible(true);
    await this.wait(1100);
  }

  // ---------- 9. 固まる ----------
  async c9() {
    const c = this.newCut();
    this.face(c, { wide: true, noFuton: true });
    const g = this.gfx(c);
    g.fillStyle(0xe0e8f0).fillRoundedRect(220, 420, 520, 200, 60); // パジャマの襟
    // 汗が1滴だけ、ゆっくり流れる
    const d = this.add.ellipse(600, 240, 12, 18, 0x8ad0ff);
    c.add(d);
    this.tweens.add({ targets: d, y: 300, duration: 1800, ease: 'Sine.easeIn' });
    Sound.stopAll(0.3);
    await this.wait(2200); // 静かになる
    this.cameras.main.fadeOut(2200, 0, 0, 0);
    await this.wait(2400);
  }

  finish(skipped) {
    if (this.done) return;
    this.done = true;
    this.skip?.stop();
    Music.stop(1);
    const go = () => this.scene.start(GameState.mode === 'challenge' ? 'Result' : 'Title'); // チャレンジは、このあとクリアタイム
    if (skipped) {
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.time.delayedCall(450, go);
    } else go();
  }
}

// 濡れたしみが一瞬だけ見せる、海竜の形（長い体がうねり、三叉の角と、ひれ）
function drawDragonStain(g) {
  g.fillStyle(0x16294f, 1);
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    g.fillCircle(260 + t * 420, 320 + Math.sin(t * Math.PI * 2.2) * 60 - t * 60, 44 - t * 28);
  }
  // 頭（左）と口
  g.fillEllipse(190, 300, 110, 70);
  g.fillTriangle(140, 300, 170, 280, 100, 318);
  // 三叉の角
  g.fillTriangle(200, 270, 214, 270, 206, 190);
  g.fillTriangle(180, 272, 192, 270, 160, 206);
  g.fillTriangle(222, 272, 232, 276, 256, 206);
  // ひれ
  g.fillTriangle(348, 336, 386, 336, 356, 272);
  g.fillTriangle(474, 232, 508, 232, 500, 176);
  g.fillTriangle(604, 232, 630, 232, 634, 186);
  // 目
  g.fillStyle(0x5a8ad8, 1).fillCircle(200, 292, 7);
}
