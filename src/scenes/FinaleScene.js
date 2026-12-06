import Phaser from 'phaser';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { SeaDragon } from '../objects/SeaDragon.js';
import { subtitle, holdSkip } from '../systems/Cutscene.js';

// 海王星のフィナーレの後半（DESIGN.md「海王星の海竜とエンディング」の 9〜11）。
//   9. 太陽の部屋を引いた構図。黒い宇宙の真ん中に赤い巨大な球、その中央に巨大なボス（黒い染みと目）
//   10. 海竜が大洪水を起こし、波が赤い部屋を満たして、ボスを飲み込む。「……見られて、しまった、か……」
//   11. 赤が青に変わり、黒点が消えて、画面が白く光る → エンドロール
// 一度最後まで見たら（seenFinale）、Enter 長押しで飛ばせる。
const CX = 480;
const CY = 290;
const SUN_R = 200;

function lerpColor(a, b, t) {
  const ch = (c, s) => (c >> s) & 255;
  const m = (s) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t) << s;
  return m(16) | m(8) | m(0);
}

export class FinaleScene extends Phaser.Scene {
  constructor() {
    super('Finale');
  }

  create(data) {
    this.cameras.main.setBackgroundColor('#000000');
    this.blue = 0; // 赤 → 青
    this.water = SUN_R + 40; // 水面（球の中心からの高さ。下から上がってくる）
    this.bossK = 1; // ボスの大きさ
    this.bossShake = 0;
    this.done = false;
    if (data?.skipToEnd) {
      this.finish(true);
      return;
    }
    // 星
    const stars = this.add.graphics();
    for (let i = 0; i < 140; i++) stars.fillStyle(0xffffff, 0.2 + Math.random() * 0.6).fillRect(Math.random() * 960, Math.random() * 540, 1, 1);
    this.sun = this.add.graphics();
    this.boss = this.add.graphics();
    this.waves = this.add.graphics();
    this.dragon = new SeaDragon(this, { x: 150, y: 120, scale: 0.42, depth: 20, facing: 1 });
    this.dragon.g.setAlpha(0);
    this.skip = GameState.data.seenFinale ? holdSkip(this, () => this.finish(true)) : null;
    Music.play('vast');
    this.cameras.main.fadeIn(900, 255, 255, 255);
    this.run();
  }

  wait(ms) {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  async run() {
    await this.wait(1400);
    if (this.done) return;
    // 海竜が現れて、吠える
    this.tweens.add({ targets: this.dragon.g, alpha: 1, x: 190, duration: 900, ease: 'Sine.easeOut' });
    await this.wait(900);
    this.dragon.mouth = 1;
    this.dragon.glow = 1;
    Sound.play('dragonRoar');
    this.cameras.main.shake(600, 0.008);
    await this.wait(900);
    if (this.done) return;
    this.dragon.mouth = 0.2;
    // 大洪水：波が赤い部屋を満たしていく
    Sound.play('flood', { dur: 4.5 });
    this.tweens.add({ targets: this, water: -SUN_R - 30, duration: 4600, ease: 'Sine.easeInOut' });
    await this.wait(2600);
    if (this.done) return;
    this.bossShake = 1;
    Sound.play('agony');
    await subtitle(this, '……見られて、しまった、か……', { voice: 'boss', hold: 1500, y: 500 });
    if (this.done) return;
    // 赤が青に変わり、黒点が消える
    this.tweens.add({ targets: this, blue: 1, duration: 2200, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: this, bossK: 0, duration: 2000, ease: 'Cubic.easeIn' });
    await this.wait(2300);
    if (this.done) return;
    this.finish(false);
  }

  // 画面が白く光って、エンドロールへ
  async finish(skipped) {
    if (this.done) return;
    this.done = true;
    this.skip?.stop();
    GameState.set({ seenFinale: true });
    Sound.play('kiin');
    Music.stop(1.5);
    const cam = this.cameras.main;
    cam.fadeOut(skipped ? 500 : 1600, 255, 255, 255);
    await this.wait(skipped ? 550 : 1700);
    this.scene.start(this.scene.get('Ending') ? 'Ending' : 'Title');
  }

  update(time) {
    if (!this.sun) return;
    const g = this.sun;
    const red = 0xc81a10;
    const blue = 0x2a7ad8;
    const base = lerpColor(red, blue, this.blue);
    g.clear();
    // 外側の炎（ふち）
    for (let k = 3; k >= 1; k--) g.fillStyle(lerpColor(0xff5a20, 0x7ad0ff, this.blue), 0.08 * k).fillCircle(CX, CY, SUN_R + 8 * k + Math.sin(time / 300 + k) * 3);
    g.fillStyle(base, 1).fillCircle(CX, CY, SUN_R);
    // 粒状の模様（揺らめく）
    for (let i = 0; i < 40; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i / 40) * SUN_R * 0.92;
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r;
      g.fillStyle(lerpColor(0xff6a30, 0x9ad8ff, this.blue), 0.18 + 0.1 * Math.sin(time / 260 + i)).fillCircle(x, y, 14 + 4 * Math.sin(time / 400 + i * 1.3));
    }
    // ふちが暗い
    g.lineStyle(18, lerpColor(0x6a0a06, 0x0a2a5a, this.blue), 0.6).strokeCircle(CX, CY, SUN_R - 9);

    // ボス：黒い染み（ふちは炎）と、たくさんの目
    const b = this.boss;
    b.clear();
    if (this.bossK > 0.01) {
      const k = this.bossK;
      const sx = CX + (this.bossShake ? (Math.random() - 0.5) * 6 : 0);
      const sy = CY + (this.bossShake ? (Math.random() - 0.5) * 4 : 0);
      const pts = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r = (92 + 14 * Math.sin(a * 3 + time / 300) + 8 * Math.sin(a * 7 - time / 200)) * k;
        pts.push({ x: sx + Math.cos(a) * r, y: sy + Math.sin(a) * r * 0.85 });
      }
      b.fillStyle(0xff4010, 0.55).fillPoints(pts.map((p) => ({ x: sx + (p.x - sx) * 1.12, y: sy + (p.y - sy) * 1.12 })), true);
      b.fillStyle(0x050203, 1).fillPoints(pts, true);
      const eyes = [
        [0, -8, 22],
        [-46, -22, 10],
        [44, -26, 11],
        [-34, 30, 9],
        [36, 28, 10],
      ];
      for (const [ex, ey, er] of eyes) {
        const blink = Math.sin(time / 700 + ex) > 0.96 ? 0.15 : 1;
        b.fillStyle(0xf4ece6, 1).fillEllipse(sx + ex * k, sy + ey * k, er * 2 * k, er * 1.3 * k * blink);
        b.fillStyle(0xc81a10, 1).fillCircle(sx + ex * k, sy + ey * k, er * 0.45 * k * blink);
      }
    }

    // 波：球の中を下から満たしていく（波打つ水面と白い泡）。左右からも打ち寄せる
    const w = this.waves;
    w.clear();
    const level = CY + this.water;
    if (level < CY + SUN_R) {
      const pts = [];
      const half = Math.sqrt(Math.max(0, SUN_R * SUN_R - (level - CY) ** 2));
      for (let i = 0; i <= 40; i++) {
        const x = CX - half + (2 * half * i) / 40;
        pts.push({ x, y: level + 8 * Math.sin(time / 180 + i * 0.7) });
      }
      const k0 = Math.asin(Math.max(-1, Math.min(1, (level - CY) / SUN_R)));
      for (let i = 0; i <= 40; i++) {
        const a = k0 + ((Math.PI - 2 * k0) * (40 - i)) / 40;
        pts.push({ x: CX + SUN_R * Math.cos(Math.PI - a), y: CY + SUN_R * Math.sin(a) });
      }
      w.fillStyle(0x1f6fb8, 0.88).fillPoints(pts, true);
      for (let i = 0; i <= 40; i += 2) {
        const p = pts[i];
        w.fillStyle(0xe8f8ff, 0.85).fillCircle(p.x, p.y, 4 + 2 * Math.sin(time / 90 + i));
      }
    }
    if (this.water < SUN_R) {
      // 左右から打ち寄せる大波
      const t = Math.min(1, (SUN_R - this.water) / (SUN_R * 2));
      for (const side of [-1, 1]) {
        const x0 = CX + side * (SUN_R + 60 - t * 80);
        w.fillStyle(0x2a8ad8, 0.75).fillTriangle(x0, CY + SUN_R, x0 - side * 120, CY - 60 * t, x0 + side * 40, CY - 120 * t);
        w.fillStyle(0xe8f8ff, 0.7).fillCircle(x0 - side * 110, CY - 60 * t, 8);
      }
    }
    this.dragon?.draw(time);
  }
}
