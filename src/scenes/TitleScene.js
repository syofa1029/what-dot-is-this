import Phaser from 'phaser';
import { FONT, displayGameTitle } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    this.cameras.main.setBackgroundColor('#000000');
    Music.play('title');
    const cx = 480;

    // 赤い太陽と、黒い点
    const sun = this.add.circle(cx, 200, 90, 0xc81a10);
    this.add.circle(cx + 26, 184, 9, 0x000000);
    this.tweens.add({ targets: sun, scale: 1.04, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add
      .text(cx, 340, displayGameTitle(GameState.data.phase), { fontFamily: FONT, fontSize: '48px', color: '#f2e6e0' })
      .setOrigin(0.5);

    const hasSave = GameState.hasSave();
    this.options = [
      { label: 'はじめから', action: () => GameState.reset() },
      { label: 'つづきから', action: () => GameState.load(), disabled: !hasSave },
    ];
    this.index = hasSave ? 1 : 0;
    this.texts = this.options.map((o, i) =>
      this.add
        .text(cx, 410 + i * 34, o.label, {
          fontFamily: FONT,
          fontSize: '24px',
          color: o.disabled ? '#5a5250' : '#f2e6e0',
        })
        .setOrigin(0.5),
    );
    this.pointer = this.add.text(0, 0, '▶', { fontFamily: FONT, fontSize: '20px', color: '#ff6a4a' }).setOrigin(0.5);
    this.updatePointer();

    this.add
      .text(cx, 515, '←→ 移動　Z / Space ジャンプ　↑ 乗る・調べる　Enter 決定　M 音のオン／オフ', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#8a7f7a',
      })
      .setOrigin(0.5);

    this.input.keyboard.on('keydown', (e) => {
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        const next = (this.index + 1) % this.options.length;
        if (!this.options[next].disabled) this.index = next;
        this.updatePointer();
        Sound.play('cursor');
      } else if (['Enter', 'KeyZ', 'Space'].includes(e.code)) {
        this.input.keyboard.removeAllListeners('keydown');
        Sound.play('select');
        this.options[this.index].action();
        this.cameras.main.fadeOut(500, 0, 0, 0);
        // ボス戦の途中でやめた場合は、第1段階の最初から
        this.cameras.main.once('camerafadeoutcomplete', () =>
          GameState.data.phase === 'boss' ? this.scene.start('Boss', { from: 'title' }) : this.scene.start('SunHub', { from: 'title' }),
        );
      }
    });
  }

  updatePointer() {
    const t = this.texts[this.index];
    this.pointer.setPosition(t.x - t.width / 2 - 24, t.y);
  }
}
