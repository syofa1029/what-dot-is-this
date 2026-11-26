import Phaser from 'phaser';
import { FONT } from '../config/planets.js';
import { Run, HEARTS } from '../systems/Run.js';

// 今の数字（ストーリー：被弾数、チャレンジ：タイムとハート）を、ほかのすべての場面の上に重ねて出す。
// 別のシーンなので、ほかの場面のカメラ（ズーム・揺れ・天王星の傾き）に影響されない。
//   ふだん：画面の右上に小さく（左上は海王星の息のゲージ）
//   エレベーターの中（registry の hudBig が true）：画面の上の真ん中に大きく
// 遊ぶ場面（赤い部屋・惑星の部屋・ボス戦・回し車）でだけ出す。
const PLAY_SCENES = ['SunHub', 'PlanetStage', 'Boss', 'EscapeWheel'];

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  create() {
    this.c = this.add.container(0, 0);
    this.bg = this.add.rectangle(0, 0, 10, 10, 0x000000, 0.45).setOrigin(0);
    this.text = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '14px', color: '#f4ece6' });
    this.hearts = this.add.graphics();
    this.c.add([this.bg, this.text, this.hearts]);
    this.big = null;
    this.lastHits = Run.hits();
    this.pulse = 0;
    // 死亡：「力尽きた」
    this.dead = this.add
      .text(480, 250, '力尽きた……', { fontFamily: FONT, fontSize: '40px', color: '#ff8a70', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setAlpha(0);
    this.game.events.on('run-dead', () => {
      this.dead.setAlpha(0).setScale(1.3);
      this.tweens.add({ targets: this.dead, alpha: 1, scale: 1, duration: 400, ease: 'Back.easeOut' });
      this.tweens.add({ targets: this.dead, alpha: 0, delay: 2200, duration: 500 });
    });
  }

  update(time, delta) {
    const active = this.game.scene.getScenes(true).map((s) => s.scene.key);
    const show = PLAY_SCENES.some((k) => active.includes(k)) && !this.registry.get('hudHidden'); // hudHidden：画面を写して割る演出の間は隠す
    this.c.setVisible(show);
    if (!show) return;
    const big = active.includes('PlanetStage') && !!this.registry.get('hudBig');
    const hits = Run.hits();
    if (hits !== this.lastHits) {
      this.pulse = 1;
      this.lastHits = hits;
    }
    this.pulse = Math.max(0, this.pulse - delta / 500);
    const challenge = Run.isChallenge();
    const size = big ? 26 : 14;
    this.text.setFontSize(size);
    this.text.setColor(this.pulse > 0 ? '#ff8a70' : '#f4ece6');
    this.text.setText(challenge ? Run.format(Run.elapsed()) : `被弾 ${hits}`);
    // ハート（チャレンジだけ）：残りは赤、失ったぶんは暗い枠だけ
    const g = this.hearts;
    g.clear();
    let w = this.text.width;
    const h = this.text.height;
    if (challenge) {
      const r = big ? 9 : 5;
      const gap = r * 2.6;
      const x0 = this.text.width + r * 2;
      const left = Run.hearts();
      for (let i = 0; i < HEARTS; i++) {
        const x = x0 + i * gap;
        const y = h / 2;
        drawHeart(g, x, y, r, i < left ? 0xff4a3a : 0x3a2020, i < left ? 1 : 0.9);
      }
      w = x0 + (HEARTS - 1) * gap + r * 1.2;
    }
    const pad = big ? 10 : 5;
    this.bg.setPosition(-pad, -pad).setSize(w + pad * 2, h + pad * 2);
    this.bg.setFillStyle(0x000000, big ? 0.6 : 0.45);
    const scale = 1 + this.pulse * 0.15;
    this.c.setScale(scale);
    if (big) this.c.setPosition(480 - (w * scale) / 2, 18);
    else this.c.setPosition(948 - pad - w * scale, 10); // 左上は海王星の息のゲージがあるので、右上
  }
}

function drawHeart(g, x, y, r, color, alpha) {
  g.fillStyle(color, alpha);
  g.fillCircle(x - r * 0.5, y - r * 0.2, r * 0.6);
  g.fillCircle(x + r * 0.5, y - r * 0.2, r * 0.6);
  g.fillTriangle(x - r * 1.08, y + r * 0.05, x + r * 1.08, y + r * 0.05, x, y + r * 1.1);
}
