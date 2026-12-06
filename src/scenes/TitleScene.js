import Phaser from 'phaser';
import { HEARTS } from '../config/rules.js';
import { FONT, displayGameTitle } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { redrawNoise } from '../systems/Textures.js';
import { Run } from '../systems/Run.js';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    this.newStory = false;
    this.cameras.main.setBackgroundColor('#000000');
    this.leaving = false;
    Music.play('title');
    const cx = 480;

    // 背景：赤い部屋と同じ、ゆっくり漂う赤い光と、解像度の低いノイズ
    for (let i = 0; i < 6; i++) {
      const blob = this.add
        .ellipse(Phaser.Math.Between(0, 960), Phaser.Math.Between(60, 480), Phaser.Math.Between(260, 520), Phaser.Math.Between(140, 280), i % 2 ? 0x5a0805 : 0xb01a10, 0.1)
        .setDepth(-10);
      this.tweens.add({
        targets: blob,
        alpha: { from: 0.03, to: 0.16 },
        x: blob.x + Phaser.Math.Between(-140, 140),
        y: blob.y + Phaser.Math.Between(-40, 40),
        duration: Phaser.Math.Between(4000, 7000),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
    this.add.image(0, 0, 'noise').setOrigin(0).setScale(8).setAlpha(0.05).setDepth(30);
    this.time.addEvent({ delay: 120, loop: true, callback: () => redrawNoise(this.textures.get('noise')) });

    // タイトルではストーリーのセーブを読む（チャレンジは毎回「これ何点？」から始めるので、つづきはない）
    GameState.use('story');
    this.registry.set('hudBig', false);
    // 赤い太陽と、黒い点（クリア後は、黒い点は消えている）
    const cleared = !!(GameState.meta.storyCleared || GameState.data.cleared);
    this.cleared = cleared;
    const sun = this.add.circle(cx, 200, 90, 0xc81a10);
    if (!cleared) this.add.circle(cx + 26, 184, 9, 0x000000);
    this.tweens.add({ targets: sun, scale: 1.04, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (cleared) this.addBubble(cx, 200);

    // タイトル：赤い光がゆっくり脈打つ（後ろに赤い文字を重ねて、明るさと広がりを揺らす）。
    // 題名は「What dot is this?」（displayGameTitle）
    const name = displayGameTitle(cleared ? 'end' : GameState.data.phase);
    const style = { fontFamily: FONT, fontSize: '48px', color: '#f2e6e0' };
    const glow = this.add.text(cx, 340, name, { ...style, color: '#ff2a14', stroke: '#ff2a14', strokeThickness: 10 }).setOrigin(0.5).setAlpha(0.15);
    const title = this.add.text(cx, 340, name, style).setOrigin(0.5);
    this.tweens.add({ targets: glow, alpha: { from: 0.08, to: 0.55 }, scaleX: { from: 1, to: 1.03 }, scaleY: { from: 1, to: 1.08 }, duration: 2200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (title.preFX) {
      const fx = title.preFX.addGlow(0xff3018, 0, 0, false, 0.1, 12);
      this.tweens.add({ targets: fx, outerStrength: { from: 0, to: 2.2 }, duration: 2200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    // 「dot」の「o」の穴の中に、小さな黒い点をそっと置く（気づく人だけ気づく小ネタ）
    // （まわりにかすかな暗い赤の縁。黒い背景の上でも、よく見ればわかる）
    // クリア後は、この黒い点が小さな太陽に変わる（「クリア済み」の印）
    const [dx, dy] = this.dotSpot(title, name, style);
    if (cleared) {
      const halo = this.add.circle(dx, dy, 6, 0xffd060, 0.35);
      this.add.circle(dx, dy, 3, 0xfff4c0);
      this.tweens.add({ targets: halo, scale: { from: 0.8, to: 1.5 }, alpha: { from: 0.45, to: 0.1 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      this.add.circle(dx, dy, 3.6, 0x6a1008, 0.9);
      this.add.circle(dx, dy, 2.2, 0x000000);
    }

    // クリアした後（phase が 'end'）は、つづきから はない。はじめからにしても「クリア済み」は残す
    const hasSave = GameState.hasSave('story') && GameState.data.phase !== 'end';
    this.mainOptions = [
      { label: 'はじめから', action: () => this.showModes() },
      { label: 'つづきから', action: () => this.go(() => GameState.use('story')), disabled: !hasSave },
    ];
    // 「はじめから」のあと：モードを選ぶ。チャレンジはストーリーをクリアした後だけ（それまでは鍵のマーク）
    const best = this.bestText();
    this.modeOptions = [
      {
        label: 'ストーリーモード',
        desc: '伏線や謎解きの物語を楽しむ。攻撃を受けても死なない',
        action: () =>
          this.go(() => {
            GameState.use('story');
            GameState.reset();
            if (cleared) GameState.set({ cleared: true });
            this.newStory = true; // 赤い部屋に入る前に、短い導入（プロローグ）を入れる
          }),
      },
      {
        label: cleared ? 'チャレンジモード' : '🔒 チャレンジモード',
        desc: cleared ? `ボス戦と逃走の戦いを楽しむ。${HEARTS}回受けたら最初から${best}` : 'ストーリーモードをクリアすると選べる',
        action: () => this.go(null, true),
        disabled: !cleared,
      },
      { label: 'もどる', desc: '', action: () => this.showMain() },
    ];
    this.menu = this.add.container(0, 0);
    this.desc = this.add.text(cx, 488, '', { fontFamily: FONT, fontSize: '14px', color: '#c8b8b0' }).setOrigin(0.5);
    this.pointer = this.add.text(0, 0, '▶', { fontFamily: FONT, fontSize: '20px', color: '#ff6a4a' }).setOrigin(0.5);
    this.showMain(hasSave ? 1 : 0);

    this.add
      .text(cx, 515, '←→ 移動　Z / Space ジャンプ　↑ 乗る・調べる　Enter 決定　C 記録帳　M 音のオン／オフ', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#8a7f7a',
      })
      .setOrigin(0.5);

    this.input.keyboard.on('keydown', (e) => {
      if (this.leaving) return;
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        const n = this.options.length;
        const step = e.code === 'ArrowUp' ? n - 1 : 1;
        let next = this.index;
        for (let i = 0; i < n; i++) {
          next = (next + step) % n;
          if (!this.options[next].disabled) break;
        }
        this.index = next;
        this.updatePointer();
        Sound.play('cursor');
      } else if (e.code === 'Escape' && this.options === this.modeOptions) {
        Sound.play('cancel');
        this.showMain();
      } else if (['Enter', 'KeyZ', 'Space'].includes(e.code)) {
        Sound.play('select');
        this.options[this.index].action();
      }
    });
  }

  bestText() {
    GameState.use('challenge');
    const t = GameState.data.bestTime;
    const h = GameState.data.bestHits;
    GameState.use('story');
    return t === null || t === undefined ? '' : `（ベスト ${Run.format(t)}・被弾 ${h ?? 0}）`;
  }

  // メニューを作り直す
  setMenu(options, index, y0, gap) {
    this.options = options;
    this.menu.removeAll(true);
    this.texts = options.map((o, i) =>
      this.add
        .text(480, y0 + i * gap, o.label, { fontFamily: FONT, fontSize: '24px', color: o.disabled ? '#5a5250' : '#f2e6e0' })
        .setOrigin(0.5),
    );
    this.menu.add(this.texts);
    this.index = index;
    this.updatePointer();
  }

  showMain(index = 0) {
    this.setMenu(this.mainOptions, index, 410, 34);
  }

  showModes() {
    this.setMenu(this.modeOptions, 0, 398, 30);
  }

  // 決めた：暗転して始める。challenge は「これ何点？」から（systems/Run.js）
  go(prepare, challenge = false) {
    this.leaving = true;
    this.input.keyboard.removeAllListeners('keydown');
    prepare?.();
    this.cameras.main.fadeOut(500, 0, 0, 0);
    // ボス戦の途中でやめた場合は、第1段階の最初から。逃走パートの途中なら、最後にいた星のエレベーターから
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (challenge) return Run.startChallenge(this);
      const ph = GameState.data.phase;
      if (ph === 'boss') this.scene.start('Boss', { from: 'title' });
      else if (ph === 'escape' || ph === 'finale') this.scene.start('PlanetStage', { entry: 'resume' });
      else this.scene.start('SunHub', { from: 'title', prologue: !!this.newStory });
    });
  }

  // クリア後だけ：赤い円の右上から、漫画のような白い吹き出しで「これ何点？」（このゲームは何点？）。
  // 少し間をおいてふわっと出て、ときどき小さく揺れる
  addBubble(sx, sy) {
    const bx = sx + 140;
    const by = sy - 110;
    const c = this.add.container(bx, by).setDepth(20).setAlpha(0).setScale(0.6);
    const g = this.add.graphics();
    const w = 150;
    const h = 54;
    // しっぽ（円のふち、右上へ向かう）
    const tail = [
      { x: -46, y: 22 },
      { x: -20, y: 25 },
      { x: -78, y: 52 },
    ];
    g.lineStyle(3, 0x000000, 1);
    g.fillStyle(0xffffff, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 24);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 24);
    g.fillTriangle(tail[0].x, tail[0].y, tail[1].x, tail[1].y, tail[2].x, tail[2].y);
    g.lineBetween(tail[0].x, tail[0].y, tail[2].x, tail[2].y);
    g.lineBetween(tail[1].x, tail[1].y, tail[2].x, tail[2].y);
    // しっぽの付け根の線を白で消す
    g.lineStyle(4, 0xffffff, 1).lineBetween(tail[0].x + 2, tail[0].y - 2, tail[1].x - 2, tail[1].y - 1);
    c.add(g);
    c.add(this.add.text(0, -1, 'これ何点？', { fontFamily: FONT, fontSize: '22px', color: '#000000' }).setOrigin(0.5));
    this.tweens.add({ targets: c, alpha: 1, scale: 1, y: by - 6, delay: 1400, duration: 600, ease: 'Back.easeOut' });
    // ときどき小さく揺れる
    this.time.addEvent({
      delay: 3600,
      loop: true,
      callback: () => {
        if (c.alpha < 1) return;
        this.tweens.add({ targets: c, angle: { from: -4, to: 4 }, duration: 90, yoyo: true, repeat: 2, onComplete: () => c.setAngle(0) });
      },
    });
  }

  updatePointer() {
    const t = this.texts[this.index];
    this.pointer.setPosition(t.x - t.width / 2 - 24, t.y);
    this.desc?.setText(this.options[this.index].desc ?? '');
  }

  // 題名の「dot」の「o」のまんなか（見つからなければ、文字の真ん中）。文字の幅を測って求める
  dotSpot(title, name, style) {
    const i = name.indexOf('dot');
    if (i < 0) return [title.x, title.y - 4];
    const measure = (str) => {
      const t = this.add.text(0, 0, str, style);
      const w = t.width;
      t.destroy();
      return w;
    };
    const before = measure(name.slice(0, i + 1)); // 「What d」まで
    const o = measure(name.slice(0, i + 2)) - before; // 「o」の幅
    return [title.x - title.width / 2 + before + o / 2, title.y + 5];
  }
}
