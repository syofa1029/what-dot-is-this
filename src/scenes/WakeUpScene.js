import Phaser from 'phaser';
import { FONT, PLANET_ORDER } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { drawOrb } from '../systems/Orbs.js';

// 目覚め（DESIGN.md「目覚め（WakeUpScene）」）。テキストと、図形で作ったシンプルな絵で進む短い場面。
// 1つずつ「夢 → 現実」が明かされる。決定キー（Enter / Z / Space）で次へ（押さなくても少しすると進む）。
// 最後に「——遅刻だ。」の一言で、タイトル画面へ。ここで「クリア済み」になる（タイトルの黒い点が小さな太陽になる）。
const AUTO_MS = 4200; // 文字を出し終えてから、自動で次へ進むまで

export class WakeUpScene extends Phaser.Scene {
  constructor() {
    super('WakeUp');
  }

  create() {
    this.cameras.main.setBackgroundColor('#000000');
    GameState.set({ phase: 'end', cleared: true });
    if (GameState.mode === 'story') GameState.setMeta({ storyCleared: true }); // チャレンジモードが選べるようになる
    this.pic = this.add.container(0, 0);
    this.text = this.add
      .text(480, 470, '', { fontFamily: FONT, fontSize: '24px', color: '#f4ece6', align: 'center', wordWrap: { width: 860, useAdvancedWrap: true } })
      .setOrigin(0.5)
      .setDepth(20);
    this.advance = null;
    this.input.keyboard.on('keydown', (e) => {
      if (['Enter', 'KeyZ', 'Space'].includes(e.code) && this.advance) this.advance();
    });
    this.run();
  }

  wait(ms) {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  // 文字を1つずつ出して、決定キーか時間で次へ
  say(text) {
    const chars = Array.from(text);
    let shown = 0;
    this.text.setText('');
    return new Promise((resolve) => {
      let typing = true;
      const timer = this.time.addEvent({
        delay: 45,
        loop: true,
        callback: () => {
          shown += 1;
          this.text.setText(chars.slice(0, shown).join(''));
          if (shown % 2 === 1 && !/[\s　、。…！？「」（）―]/.test(chars[shown - 1])) Sound.play('text');
          if (shown >= chars.length) finishTyping();
        },
      });
      let auto = null;
      const next = () => {
        this.advance = null;
        auto?.remove();
        resolve();
      };
      const finishTyping = () => {
        if (!typing) return;
        typing = false;
        timer.remove();
        this.text.setText(text);
        auto = this.time.delayedCall(AUTO_MS, next);
      };
      this.advance = () => (typing ? finishTyping() : next());
    });
  }

  // ---------- 絵 ----------
  // 寝室：窓とカーテン、ベッド、布団、枕、頭。o で少しずつ変える
  room(o = {}) {
    this.pic.removeAll(true);
    const g = this.add.graphics();
    this.pic.add(g);
    g.fillStyle(0x2a2430).fillRect(0, 0, 960, 540); // 壁
    g.fillStyle(0x1a1418).fillRect(0, 390, 960, 150); // 床
    // 窓とカーテン（隙間から朝日）
    g.fillStyle(0xfff4c8).fillRect(120, 60, 240, 200);
    g.fillStyle(0x7a3a48).fillRect(110, 50, 118, 220).fillRect(252, 50, 118, 220);
    if (o.beam !== false) {
      g.fillStyle(0xfff0b0, 0.22).fillPoints([{ x: 228, y: 60 }, { x: 252, y: 60 }, { x: 560, y: 330 }, { x: 470, y: 360 }], true);
    }
    // ベッド
    g.fillStyle(0x6a4a30).fillRect(330, 300, 520, 90); // 枠
    g.fillStyle(0xe8e4dc).fillRect(340, 284, 500, 26); // マットレス
    // 枕
    g.fillStyle(0xf4f2ec).fillRoundedRect(o.slide ? 300 : 360, o.slide ? 330 : 258, 120, 40, 14);
    // 頭（髪と顔）
    if (!o.buried) {
      const hx = o.slide ? 300 : 420;
      const hy = o.slide ? 372 : 262;
      g.fillStyle(0x2b1d18).fillCircle(hx, hy, 26);
      g.fillStyle(0xf1c9a5).fillCircle(hx + 8, hy + 6, 20);
      g.fillStyle(0x1a1010).fillRect(hx + 12, hy + 4, 6, 2); // 閉じた目
      if (o.sweat) {
        g.fillStyle(0x8ad0ff).fillCircle(hx - 10, hy - 22, 4).fillCircle(hx + 26, hy - 10, 3).fillCircle(hx + 30, hy + 14, 3.5);
      }
    }
    // 布団（青い大きな塊）
    g.fillStyle(0x3a5aa8);
    if (o.slide) {
      g.fillPoints([{ x: 340, y: 300 }, { x: 760, y: 280 }, { x: 800, y: 330 }, { x: 420, y: 400 }, { x: 300, y: 420 }], true);
    } else {
      g.fillRoundedRect(o.buried ? 370 : 440, 250, o.buried ? 420 : 360, 70, 30);
    }
    if (o.wet) {
      g.fillStyle(0x1e3466, 0.9).fillEllipse(600, 300, 160, 40);
      g.fillStyle(0x8ad0ff, 0.9).fillCircle(560, 330, 4).fillCircle(640, 336, 3);
    }
    if (o.buried) {
      g.fillStyle(0x2b1d18).fillCircle(400, 262, 16); // 布団から少しだけ出た髪
    }
    // スーパーボール（8個）
    if (o.balls) {
      PLANET_ORDER.forEach((id, i) => {
        const bg = this.add.graphics({ x: 240 + i * 26 + (i % 2) * 4, y: 386 - (i % 3) * 3 });
        drawOrb(bg, id, 0, 0, id === 'jupiter' || id === 'saturn' ? 10 : 8);
        this.pic.add(bg);
      });
    }
    return g;
  }

  phone() {
    const c = this.add.container(260, 300);
    const g = this.add.graphics();
    g.fillStyle(0x111111).fillRoundedRect(-28, -48, 56, 96, 8);
    g.fillStyle(0x3a6ad8).fillRoundedRect(-24, -42, 48, 80, 4);
    c.add(g);
    c.add(this.add.text(0, -14, '7:00', { fontFamily: FONT, fontSize: '14px', color: '#ffffff' }).setOrigin(0.5));
    c.add(this.add.text(0, 10, 'アラーム\n（5回目）', { fontFamily: FONT, fontSize: '9px', color: '#ffffff', align: 'center' }).setOrigin(0.5));
    this.pic.add(c);
    return c;
  }

  clock(h, m) {
    this.pic.removeAll(true);
    const g = this.add.graphics();
    this.pic.add(g);
    g.fillStyle(0x2a2430).fillRect(0, 0, 960, 540);
    g.fillStyle(0xe8e0d0).fillCircle(480, 220, 150);
    g.lineStyle(8, 0x3a3020).strokeCircle(480, 220, 150);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.fillStyle(0x3a3020).fillCircle(480 + Math.cos(a) * 128, 220 + Math.sin(a) * 128, i % 3 === 0 ? 7 : 4);
    }
    const ha = ((h % 12) + m / 60) / 12 * Math.PI * 2 - Math.PI / 2;
    const ma = (m / 60) * Math.PI * 2 - Math.PI / 2;
    g.lineStyle(10, 0x2a2010).lineBetween(480, 220, 480 + Math.cos(ha) * 80, 220 + Math.sin(ha) * 80);
    g.lineStyle(6, 0x2a2010).lineBetween(480, 220, 480 + Math.cos(ma) * 118, 220 + Math.sin(ma) * 118);
    g.fillStyle(0xc84a3a).fillCircle(480, 220, 8);
  }

  async run() {
    const cam = this.cameras.main;
    // 1. 真っ赤な画面 → まぶたを開くと、カーテンの隙間から朝日が顔に当たっていた
    this.room();
    const red = this.add.rectangle(0, 0, 960, 540, 0xc81a10, 1).setOrigin(0).setDepth(10);
    const lidT = this.add.rectangle(0, 0, 960, 270, 0x000000, 0).setOrigin(0).setDepth(11);
    const lidB = this.add.rectangle(0, 270, 960, 270, 0x000000, 0).setOrigin(0).setDepth(11);
    cam.fadeIn(1200, 255, 255, 255);
    await this.wait(1800);
    this.tweens.add({ targets: [lidT, lidB], fillAlpha: 1, duration: 500 });
    await this.wait(600);
    red.setAlpha(0);
    this.tweens.add({ targets: lidT, y: -270, duration: 1400, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: lidB, y: 540, duration: 1400, ease: 'Sine.easeInOut' });
    await this.wait(1300);
    await this.say('まぶたを開くと、カーテンの隙間から、朝日が顔に当たっていた。');

    // 2. ブーッ、ブーッ → 枕元でスマホのアラームが何度も震えている
    const ph = this.phone();
    const buzz = this.time.addEvent({
      delay: 900,
      loop: true,
      callback: () => {
        Sound.play('buzz');
        this.tweens.add({ targets: ph, x: { from: 254, to: 266 }, duration: 50, yoyo: true, repeat: 4 });
      },
    });
    buzz.callback();
    await this.say('ブーッ、ブーッ。\n枕元で、スマホのアラームが何度も震えている。');
    buzz.remove();

    // 3. 汗だくで、布団にくるまっていた
    this.room({ sweat: true });
    await this.say('汗だくで、布団にくるまっていた。');
    // 4. 顔が布団に埋まっていて、息苦しかった
    this.room({ buried: true, sweat: true });
    await this.say('顔が布団に埋まっていて、息苦しかった。');
    // 5. 体がベッドから半分ずり落ちて、横向きになっていた（画面が少し傾く）
    this.room({ slide: true });
    this.tweens.add({ targets: cam, rotation: 0.12, duration: 600, ease: 'Back.easeOut' });
    await this.say('体がベッドから半分ずり落ちて、横向きになっていた。');
    this.tweens.add({ targets: cam, rotation: 0, duration: 400 });
    // 6. 布団が濡れている……
    this.room({ wet: true });
    await this.say('布団が濡れている……');
    // 7. 枕元に、惑星のガチャガチャのスーパーボールが8個転がっている
    this.room({ balls: true });
    await this.say('枕元に、惑星のガチャガチャのスーパーボールが8個転がっている。');
    // 8. 時計を見る。完全に寝坊している
    this.clock(9, 47);
    await this.say('時計を見る。\n……完全に、寝坊している。');

    // 9. 「——遅刻だ。」（大きく）→ 少し間をおいてタイトル画面へ
    this.pic.removeAll(true);
    this.text.setText('');
    const big = this.add.text(480, 260, '', { fontFamily: FONT, fontSize: '56px', color: '#ffffff' }).setOrigin(0.5).setDepth(20);
    await this.wait(700);
    big.setText('——遅刻だ。');
    big.setScale(1.3).setAlpha(0);
    this.tweens.add({ targets: big, scale: 1, alpha: 1, duration: 300, ease: 'Back.easeOut' });
    cam.shake(220, 0.006);
    Sound.play('slam');
    await this.wait(3200);
    Music.stop(1);
    cam.fadeOut(1200, 0, 0, 0);
    await this.wait(1300);
    // チャレンジモードは、このあとクリアタイムと被弾数を出す
    this.scene.start(GameState.mode === 'challenge' ? 'Result' : 'Title');
  }
}
