import Phaser from 'phaser';
import { FONT } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Run } from '../systems/Run.js';
import { Sound } from '../systems/Sound.js';

// チャレンジモードのクリア：目覚めのムービーのあと、クリアタイムと被弾数を大きく出す。ベストならセーブする。
// 決定キーでタイトルへ。
export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create() {
    this.cameras.main.setBackgroundColor('#000000');
    const r = Run.recordClear();
    const best = GameState.data.bestTime;
    const items = [];
    const add = (y, text, size, color, delay) => {
      const t = this.add.text(480, y, text, { fontFamily: FONT, fontSize: `${size}px`, color }).setOrigin(0.5).setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, y: { from: y + 12, to: y }, delay, duration: 500, ease: 'Sine.easeOut' });
      this.time.delayedCall(delay, () => Sound.play('select'));
      items.push(t);
      return t;
    };
    add(110, 'CLEAR', 30, '#a8a0a0', 300);
    add(200, Run.format(r.time), 72, '#ffffff', 900);
    add(290, `被弾 ${r.hits}`, 40, '#ff9c84', 1600);
    if (r.isBest) {
      const t = add(360, 'ベスト更新！', 30, '#ffd060', 2300);
      this.time.delayedCall(2800, () => this.tweens.add({ targets: t, scale: { from: 1, to: 1.08 }, duration: 500, yoyo: true, repeat: -1 }));
    } else add(360, `ベスト ${Run.format(best)}（被弾 ${GameState.data.bestHits ?? 0}）`, 24, '#c8b8b0', 2300);
    const hint = add(470, 'Enter でタイトルへ', 16, '#8a7f7a', 3000);
    this.tweens.add({ targets: hint, alpha: { from: 1, to: 0.4 }, delay: 3600, duration: 800, yoyo: true, repeat: -1 });
    this.cameras.main.fadeIn(600, 0, 0, 0);
    this.ready = false;
    this.time.delayedCall(3000, () => (this.ready = true));
    this.input.keyboard.on('keydown', (e) => {
      if (!this.ready || !['Enter', 'KeyZ', 'Space'].includes(e.code)) return;
      this.ready = false;
      Sound.play('select');
      this.cameras.main.fadeOut(600, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Title'));
    });
  }
}
