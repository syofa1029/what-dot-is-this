import { FONT } from '../config/planets.js';
import { Sound } from './Sound.js';

const CHAR_MS = 32; // 1文字ずつ表示する間隔

// メッセージウィンドウと選択肢。カメラに固定して表示する。
// message() / choose() は Promise を返す。
export class Dialog {
  constructor(scene) {
    this.scene = scene;
    this.open = false;
    const w = 900;
    const h = 132;
    this.box = scene.add
      .container(30, 540 - h - 20)
      .setScrollFactor(0)
      .setDepth(1000)
      .setVisible(false);
    const bg = scene.add.rectangle(0, 0, w, h, 0x000000, 0.86).setOrigin(0).setStrokeStyle(2, 0xd8c8c0);
    this.text = scene.add.text(24, 18, '', {
      fontFamily: FONT,
      fontSize: '22px',
      color: '#f4ece6',
      lineSpacing: 8,
      wordWrap: { width: w - 48, useAdvancedWrap: true },
    });
    this.cursor = scene.add.text(w - 34, h - 32, '▼', { fontFamily: FONT, fontSize: '16px', color: '#f4ece6' });
    this.box.add([bg, this.text, this.cursor]);
    this.optionTexts = [];
  }

  _listen(handler) {
    const kb = this.scene.input.keyboard;
    kb.on('keydown', handler);
    return () => kb.off('keydown', handler);
  }

  // opts.mirror: 鏡文字（左右反転して表示）
  // 1文字ずつ表示する（小さな「ピッ」）。決定キーで一気に表示、もう一度押すと次へ
  message(text, opts = {}) {
    this.open = true;
    this._clearOptions();
    this.box.setVisible(true);
    this.text.setFlipX(!!opts.mirror);
    const chars = Array.from(text);
    let shown = 0;
    let typing = chars.length > 0;
    this.text.setText('');
    this.cursor.setVisible(false);
    const finish = () => {
      typing = false;
      timer.remove();
      this.text.setText(text);
      this.cursor.setVisible(true);
    };
    const timer = this.scene.time.addEvent({
      delay: CHAR_MS,
      loop: true,
      callback: () => {
        shown += 1;
        this.text.setText(chars.slice(0, shown).join(''));
        // 文字送りの音（小さく。空白や句読点では鳴らさず、2文字に1回）
        if (shown % 2 === 1 && !/[\s　、。，．・…！？「」（）]/.test(chars[shown - 1])) Sound.play('text');
        if (shown >= chars.length) finish();
      },
    });
    if (!typing) finish();
    return new Promise((resolve) => {
      const off = this._listen((e) => {
        if (!['KeyZ', 'Space', 'Enter', 'KeyX', 'Escape'].includes(e.code)) return;
        if (typing) {
          finish();
          return;
        }
        off();
        this.close();
        resolve();
      });
    });
  }

  // options: [{ label, disabled }]  戻り値: 選んだ番号。キャンセルは -1
  choose(prompt, options) {
    this.open = true;
    this.box.setVisible(true);
    this.cursor.setVisible(false);
    this.text.setText(prompt);
    this.text.setFlipX(false);
    this._clearOptions();
    const startY = prompt ? 52 : 18;
    this.optionTexts = options.map((o, i) =>
      this.scene.add.text(48, startY + i * 28, o.label, {
        fontFamily: FONT,
        fontSize: '22px',
        color: o.disabled ? '#6d6461' : '#f4ece6',
      }),
    );
    this.pointer = this.scene.add.text(22, startY, '▶', { fontFamily: FONT, fontSize: '20px', color: '#ff6a4a' });
    this.box.add([...this.optionTexts, this.pointer]);
    let index = options.findIndex((o) => !o.disabled);
    const move = (dir) => {
      for (let k = 1; k <= options.length; k++) {
        const j = (index + dir * k + options.length * k) % options.length;
        if (!options[j].disabled) {
          index = j;
          break;
        }
      }
      this.pointer.setY(startY + index * 28);
    };
    move(0);
    return new Promise((resolve) => {
      const off = this._listen((e) => {
        if (e.code === 'ArrowUp') {
          move(-1);
          Sound.play('cursor');
        } else if (e.code === 'ArrowDown') {
          move(1);
          Sound.play('cursor');
        }
        else if (['KeyZ', 'Space', 'Enter'].includes(e.code)) {
          off();
          this.close();
          Sound.play('select');
          resolve(index);
        } else if (['KeyX', 'Escape'].includes(e.code)) {
          off();
          this.close();
          Sound.play('cancel');
          resolve(-1);
        }
      });
    });
  }

  _clearOptions() {
    this.optionTexts.forEach((t) => t.destroy());
    this.optionTexts = [];
    this.pointer?.destroy();
    this.pointer = null;
  }

  close() {
    this._clearOptions();
    this.box.setVisible(false);
    this.open = false;
  }
}
