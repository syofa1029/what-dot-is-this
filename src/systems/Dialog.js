import { FONT } from '../config/planets.js';
import { Sound } from './Sound.js';

const CHAR_MS = 32; // 1文字ずつ表示する間隔
const TEXT_COLOR = '#f4ece6';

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
    // 話し手の名前の欄（ウィンドウの左上に重ねる小さな札）と、顔の小さな絵（ウィンドウの左）
    this.nameBg = scene.add.rectangle(14, -16, 10, 28, 0x000000, 0.92).setOrigin(0).setStrokeStyle(2, 0xd8c8c0).setVisible(false);
    this.nameText = scene.add.text(28, -12, '', { fontFamily: FONT, fontSize: '17px', color: '#e8dcc8' }).setVisible(false);
    this.portraitFrame = scene.add.rectangle(18, 18, 96, 96, 0x0a0a10).setOrigin(0).setStrokeStyle(1, 0x6a6058).setVisible(false);
    this.portrait = scene.add.image(66, 66, '__DEFAULT').setVisible(false);
    this.box.add([bg, this.portraitFrame, this.portrait, this.text, this.cursor, this.nameBg, this.nameText]);
    this.wrapW = w - 48;
    this.optionTexts = [];
  }

  // 名前の欄と顔の絵。name / portrait（テクスチャの名前）がなければ隠す
  _speaker({ name = null, portrait = null } = {}) {
    this.nameBg.setVisible(!!name);
    this.nameText.setVisible(!!name).setText(name ?? '');
    if (name) this.nameBg.setSize(this.nameText.width + 28, 28);
    const pic = !!portrait && this.scene.textures.exists(portrait);
    this.portraitFrame.setVisible(pic);
    this.portrait.setVisible(pic);
    if (pic) this.portrait.setTexture(portrait).setDisplaySize(92, 92);
    this.text.setX(pic ? 132 : 24);
    this.text.setWordWrapWidth(pic ? this.wrapW - 108 : this.wrapW, true);
  }

  _listen(handler) {
    const kb = this.scene.input.keyboard;
    kb.on('keydown', handler);
    return () => kb.off('keydown', handler);
  }

  // opts.mirror: 鏡文字（左右反転して表示）
  // opts.name: 話し手の名前（名前の欄に出す）、opts.portrait: 顔の絵のテクスチャ（ウィンドウの左に出す）
  // 1文字ずつ表示する（小さな「ピッ」）。決定キーで一気に表示、もう一度押すと次へ
  message(text, opts = {}) {
    this.open = true;
    this._clearOptions();
    this._speaker(opts);
    this.text.setColor(opts.color ?? TEXT_COLOR); // opts.color：文字の色（謎のヒントは琥珀色。config/clues.js の NOTE_TEXT_COLOR）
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
    this._speaker();
    this.text.setColor(TEXT_COLOR);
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
