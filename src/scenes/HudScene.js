import Phaser from 'phaser';
import { FONT } from '../config/planets.js';
import { HEARTS, HEARTS_PER_ROW } from '../config/rules.js';
import { Run } from '../systems/Run.js';
import { Sound } from '../systems/Sound.js';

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
    // ボスの声（逃走パート）：流れを止めない字幕。場面が切り替わっても（出口に飛び込んで暗転しても）残る。
    // 傾いた画面（天王星）でもまっすぐ読める。o.shake：文字が震える、o.glitch：文字が乱れる、o.weak：少し弱い声
    this.voice = this.add
      .text(480, 478, '', { fontFamily: FONT, fontSize: '27px', color: '#ff9c84', stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5)
      .setAlpha(0);
    this.voiceO = {};
    this.game.events.on('boss-say', (text, o = {}) => this.say(text, o));
        this.game.events.on('run-dead', () => {
      this.dead.setAlpha(0).setScale(1.3);
      this.tweens.add({ targets: this.dead, alpha: 1, scale: 1, duration: 400, ease: 'Back.easeOut' });
      this.tweens.add({ targets: this.dead, alpha: 0, delay: 2200, duration: 500 });
    });
  }

  say(text, o = {}) {
    const v = this.voice;
    this.voiceTimer?.remove();
    this.tweens.killTweensOf(v);
    this.voiceO = o;
    this.voiceFull = text;
    v.setFontSize(o.weak ? 22 : o.big ? 34 : 27).setColor(o.weak ? '#e0a090' : '#ff9c84').setAlpha(o.weak ? 0.85 : 1).setText('');
    const chars = Array.from(text);
    let shown = 0;
    this.voiceTimer = this.time.addEvent({
      delay: o.fast ? 25 : 40,
      repeat: chars.length - 1,
      callback: () => {
        shown += 1;
        this.voiceShown = chars.slice(0, shown).join('');
        if (shown % 2 === 1 && !/[\s　、。…！？「」]/.test(chars[shown - 1])) Sound.play('text', { low: true });
        if (shown >= chars.length) this.tweens.add({ targets: v, alpha: 0, delay: o.hold ?? 1500, duration: 300 });
      },
    });
    this.voiceShown = '';
  }

  // 字幕の文字（乱れ・震え）
  updateVoice() {
    const v = this.voice;
    if (v.alpha <= 0) return;
    const o = this.voiceO;
    let t = this.voiceShown ?? '';
    if (o.glitch && Math.random() < 0.35) {
      const noise = 'ア゛ぁ#%ァ■□！？';
      t = Array.from(t).map((ch) => (Math.random() < 0.25 ? noise[Math.floor(Math.random() * noise.length)] : ch)).join('');
    }
    v.setText(t);
    const j = o.glitch ? 5 : o.shake ? 2.5 : 0;
    v.setPosition(480 + (Math.random() - 0.5) * j, 478 + (Math.random() - 0.5) * j);
  }

  update(time, delta) {
    this.updateVoice();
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
    let h = this.text.height;
    this.text.setY(0);
    if (challenge) {
      const r = big ? 9 : 5;
      const gap = r * 2.6;
      const x0 = this.text.width + r * 2;
      const left = Run.hearts();
      // 5個ずつの段（左上から並び、右下から暗くなる）。タイムは段の真ん中の高さ
      const rows = Math.ceil(HEARTS / HEARTS_PER_ROW);
      const rowH = r * 2.6;
      h = Math.max(h, rows * rowH);
      this.text.setY((h - this.text.height) / 2);
      for (let i = 0; i < HEARTS; i++) {
        const x = x0 + (i % HEARTS_PER_ROW) * gap;
        const y = h / 2 + (Math.floor(i / HEARTS_PER_ROW) - (rows - 1) / 2) * rowH;
        drawHeart(g, x, y, r, i < left ? 0xff4a3a : 0x3a2020, i < left ? 1 : 0.9);
      }
      w = x0 + (Math.min(HEARTS, HEARTS_PER_ROW) - 1) * gap + r * 1.2;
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
