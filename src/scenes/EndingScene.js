import Phaser from 'phaser';
import { FONT, PLANET_ORDER } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Music } from '../systems/Music.js';
import { drawOrb } from '../systems/Orbs.js';
import { holdSkip } from '../systems/Cutscene.js';

// エンドロール（DESIGN.md「エンドロール」）。黒い画面に白い文字が、下から上へゆっくり流れる。
// 背景を水星から海王星までの玉が順番に横切っていき、最後に太陽が白く輝いて終わる。そのあと目覚め（WakeUpScene）へ。
// クレジットの名前は仮（「（名前）」は後で差し替える）。
const CREDITS = [
  ['title', '黒点の部屋'],
  ['gap'],
  ['head', '企画・制作'],
  ['name', '（名前）'],
  ['gap'],
  ['head', 'プログラム'],
  ['name', '（名前）'],
  ['gap'],
  ['head', '絵'],
  ['name', '（名前）'],
  ['gap'],
  ['head', '音楽・効果音'],
  ['name', '（名前）'],
  ['gap'],
  ['head', 'テストプレイ'],
  ['name', '（名前）'],
  ['gap'],
  ['head', 'Special Thanks'],
  ['name', 'ここまで遊んでくれた、あなた'],
  ['gap'],
  ['gap'],
  ['end', 'Thank you for playing'],
];
const SCROLL = 34; // 文字が流れる速さ（px/秒）

export class EndingScene extends Phaser.Scene {
  constructor() {
    super('Ending');
  }

  create() {
    GameState.set({ phase: 'end' });
    this.cameras.main.setBackgroundColor('#000000');
    Music.play('ending');
    this.done = false;

    // 背景の星
    const stars = this.add.graphics().setDepth(0);
    for (let i = 0; i < 120; i++) stars.fillStyle(0xffffff, 0.15 + Math.random() * 0.5).fillRect(Math.random() * 960, Math.random() * 540, 1, 1);

    // 文字（下から上へ）
    this.credits = this.add.container(480, 580).setDepth(10);
    let y = 0;
    for (const [kind, text] of CREDITS) {
      if (kind === 'gap') {
        y += 46;
        continue;
      }
      const size = kind === 'title' ? 44 : kind === 'head' ? 16 : kind === 'end' ? 30 : 24;
      const color = kind === 'head' ? '#a8a0a0' : '#ffffff';
      this.credits.add(this.add.text(0, y, text, { fontFamily: FONT, fontSize: `${size}px`, color }).setOrigin(0.5, 0));
      y += size + 14;
    }
    this.creditsH = y;

    // 水星から海王星までの玉が、順番に背景を横切る
    PLANET_ORDER.forEach((id, i) => {
      const g = this.add.graphics().setDepth(2).setAlpha(0.85);
      const r = id === 'jupiter' || id === 'saturn' ? 34 : 22;
      drawOrb(g, id, 0, 0, r);
      const fromLeft = i % 2 === 0;
      g.setPosition(fromLeft ? -60 : 1020, 90 + ((i * 137) % 360));
      this.tweens.add({ targets: g, x: fromLeft ? 1020 : -60, y: g.y + (i % 3 - 1) * 40, duration: 9000, delay: 1500 + i * 3200, ease: 'Linear' });
    });
    // 最後に太陽が白く輝く
    this.sun = this.add.circle(480, 270, 60, 0xffffff, 0).setDepth(3);
    this.sunGlow = this.add.circle(480, 270, 120, 0xfff6d8, 0).setDepth(3);

    if (GameState.data.cleared) this.skip = holdSkip(this, () => this.finish());
    this.cameras.main.fadeIn(1500, 255, 255, 255);
  }

  update(time, delta) {
    if (this.done) return;
    this.credits.y -= SCROLL * (delta / 1000);
    // 文字が流れきる少し前から、太陽が白く輝き始める
    const left = this.credits.y + this.creditsH;
    if (left < 420 && !this.shining) {
      this.shining = true;
      this.tweens.add({ targets: this.sun, fillAlpha: 1, scale: 1.4, duration: 4000, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: this.sunGlow, fillAlpha: 0.35, scale: 2.4, duration: 4500, ease: 'Sine.easeInOut' });
      this.time.delayedCall(6500, () => this.finish());
    }
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.skip?.stop();
    Music.stop(2);
    this.cameras.main.fadeOut(1800, 255, 255, 255);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('WakeUp'));
  }
}
