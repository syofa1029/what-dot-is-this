import Phaser from 'phaser';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { holdSkip } from '../systems/Cutscene.js';

// 目覚め（DESIGN.md「目覚め（WakeUpScene）」）。文字は一切出さない。絵と動きと音だけ。
// 芯は「見比べさせない」：絵は1枚だけ描き、切り替え・点滅・重ね合わせ・フェードでの往復はしない。気づくのはプレイヤーの頭の中。
// カットを割らず、ひとつながりのカメラの動き（視線の動き）で見せる。寝室は1枚の大きな絵で、カメラがその上を動く：
//
//   ┌ 天井（寝たまま見上げた所）──┬ 壁と窓（カーテンの隙間から朝の光）┐   y 0〜540
//   ├ 自分の体（濡れたズボン）────┼ シーツの染み（布団の下）───────┤   y 540〜1080
//   x 0〜960                         x 960〜1920
//
//   1. 真っ暗。洪水の低い轟きが、同じ低い音のまま細かく刻まれて、スマホの振動になる（3秒）
//   2. 冷たい感じ（画面が一瞬青白い）。目が開く。天井（1.5秒）
//   3. カメラが下へ。自分のズボンが濡れている（2秒）
//   4. 止まる。動かない（1.5秒）
//   5. 布団をめくる。カメラが横へ。シーツの染み（1秒）
//   6. 染みを、長く見せる。カメラは止めたまま（4秒）。染みのふちの1か所だけ、玉座の竜の頭の三叉の冠の形。
//      補強は音と光だけ、1回ずつ：映った瞬間に海竜の低い声をかすかに。カーテンの揺れで光が染みの上をゆっくり横切り、濡れたふちが一度だけ光る
//   7. カメラが上へ。カーテンの隙間から朝の光（2秒）
//   8. 目をそらす。視界に黒い点が浮かび、ゆっくり流れて、薄れて、消える。ボス戦の耳鳴りをごく小さく（3秒）
//   9. スマホが鳴る。手に取る。画面の時計は遅い時刻と、鳴りっぱなしだった目覚ましの印（文字はない）。鳥と朝の音が戻る（2秒）
//   → 黒い点がもう一度だけちらっと見えて、暗転してタイトルへ（タイトルの吹き出し「これ何点？」へつながる）
// 2〜6はほぼ無音（衣擦れと、遠くの車だけ）。カメラは寄らない（ズームしない）。
// 始まった時点で「クリア済み」。チャレンジモードは、このあとクリアタイム（ResultScene）。前に見たことがあれば Enter 長押しで飛ばせる。
const SKIN = 0xf1c9a5;
const SHEET = 0xe8e4dc;
const WET = 0xb8b2a6; // 濡れたシーツ（輪郭線は描かない。光らせない。色も変えない）
const PAJAMA = 0xc8d4e4;
const PANTS = 0x9ab0c8;
const PANTS_WET = 0x6e86a2;
const FUTON = 0x3a5aa8;
const FUTON_D = 0x2a4688;
const WALL = 0x8a7e72;

export class WakeUpScene extends Phaser.Scene {
  constructor() {
    super('WakeUp');
  }

  // data.cut：その番号から始める（デバッグの &go=wakeup:6 など）
  create(data) {
    const cam = this.cameras.main;
    cam.setBackgroundColor('#000000');
    cam.setRotation(0);
    cam.setZoom(1);
    const seenBefore = !!GameState.meta.storyCleared; // 前に見たことがある（クリア済み）なら飛ばせる
    GameState.set({ phase: 'end', cleared: true });
    if (GameState.mode === 'story') GameState.setMeta({ storyCleared: true }); // チャレンジモードが選べるようになる
    this.done = false;
    this.loops = [];
    this.drawRoom();
    // 画面に貼りつく物：真っ暗・まぶた・冷たさ・黒い点・スマホ
    this.black = this.add.rectangle(0, 0, 960, 540, 0x000000, 1).setOrigin(0).setScrollFactor(0).setDepth(100);
    this.skip = seenBefore ? holdSkip(this, () => this.finish(true)) : null;
    cam.centerOn(480, 270);
    this.run(data?.cut ?? 1);
  }

  wait(ms) {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  tween(cfg) {
    return new Promise((r) => this.tweens.add({ ...cfg, onComplete: r }));
  }

  pan(x, y, ms) {
    this.cameras.main.pan(x, y, ms, 'Sine.easeInOut');
    return this.wait(ms);
  }

  update(time) {
    for (const f of this.loops) f(time);
  }

  // ---------- 寝室（1枚の大きな絵） ----------
  drawRoom() {
    const g = this.add.graphics();
    // 天井（左上）：板目と照明
    g.fillStyle(0xd8d0c4).fillRect(0, 0, 960, 560);
    g.fillStyle(0xc8beb0);
    for (let x = 60; x < 960; x += 150) g.fillRect(x, 0, 6, 560);
    g.fillStyle(0xf4f0e8).fillCircle(480, 200, 46);
    g.fillStyle(0xc8c0b0).fillCircle(480, 200, 30);
    // 天井から体へのつなぎ（視界の手前の、ぼやけたパジャマの胸）
    g.fillStyle(0xb8c4d4, 0.6).fillRect(0, 500, 960, 60);
    // 壁と窓（右上）：カーテンの隙間から朝の光
    g.fillStyle(WALL).fillRect(960, 0, 960, 560);
    g.fillStyle(0xfff6d8).fillRect(1300, 70, 280, 300); // 窓（外は明るい）
    g.fillStyle(0x7a3a48).fillRect(1270, 50, 150, 360).fillRect(1460, 50, 150, 360); // カーテン（隙間は 1420〜1460）
    g.fillStyle(0x5a2a36).fillRect(1250, 40, 380, 14); // カーテンレール
    this.sunbeam = this.add.graphics();
    this.sunbeam.fillStyle(0xfff0b8, 0.35).fillPoints([{ x: 1420, y: 60 }, { x: 1460, y: 60 }, { x: 1560, y: 560 }, { x: 1470, y: 560 }], true);
    this.tweens.add({ targets: this.sunbeam, alpha: { from: 0.7, to: 1 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // 体（左下）：寝たまま見下ろした胸・おなか・ズボン。ズボンが濡れている
    const b = this.add.graphics();
    b.fillStyle(SHEET).fillRect(0, 540, 1920, 540);
    b.fillStyle(PAJAMA).fillRoundedRect(250, 520, 420, 300, 60); // パジャマの上
    b.fillStyle(0xb0bccc).fillRect(455, 540, 10, 260); // 前合わせ
    b.fillStyle(SKIN).fillEllipse(200, 760, 90, 60).fillEllipse(720, 760, 90, 60); // 両手
    b.fillStyle(PANTS).fillRoundedRect(280, 790, 360, 300, 40); // ズボン
    b.fillStyle(PANTS_WET).fillEllipse(460, 880, 230, 150).fillEllipse(400, 960, 120, 160).fillEllipse(530, 950, 110, 150); // 濡れて色が濃い
    // シーツの染み（右下）：ふつうの水たまりの形。ふちの1か所（左上）だけ、玉座の竜の頭の三叉の冠の形
    const st = this.add.graphics();
    st.fillStyle(WET, 1);
    for (const [x, y, r] of [[1440, 830, 130], [1350, 800, 90], [1550, 850, 100], [1460, 930, 80], [1300, 880, 60], [1590, 770, 60], [1400, 720, 70]]) st.fillCircle(x, y, r);
    // 冠：ふちから伸びる3本のとがり（真ん中がいちばん長い）。三角形でなく、根元の太い、なめらかなとがり
    const prong = (bx, by, len, ang, w) => {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        const hw = w * (1 - u) ** 1.4;
        const cx = bx + Math.cos(ang) * len * u;
        const cy = by + Math.sin(ang) * len * u;
        pts.push({ x: cx + Math.cos(ang + Math.PI / 2) * hw, y: cy + Math.sin(ang + Math.PI / 2) * hw });
      }
      for (let i = 10; i >= 0; i--) {
        const u = i / 10;
        const hw = w * (1 - u) ** 1.4;
        const cx = bx + Math.cos(ang) * len * u;
        const cy = by + Math.sin(ang) * len * u;
        pts.push({ x: cx - Math.cos(ang + Math.PI / 2) * hw, y: cy - Math.sin(ang + Math.PI / 2) * hw });
      }
      st.fillPoints(pts, true);
    };
    const up = -Math.PI / 2;
    prong(1385, 665, 70, up - 0.35, 18);
    prong(1412, 655, 110, up - 0.05, 20);
    prong(1442, 662, 72, up + 0.3, 18);
    // 布団（右下の染みと、足のほうを覆っている）。めくると右へ滑ってなくなる
    this.futon = this.add.graphics();
    this.futon.fillStyle(FUTON).fillRoundedRect(660, 560, 1300, 520, 60);
    this.futon.fillStyle(FUTON_D);
    for (let y = 620; y < 1080; y += 110) this.futon.fillRect(700, y, 1240, 10);
    // 光：カーテンの揺れで、染みの上をゆっくり一度だけ横切る帯（6）と、濡れたふちのきらめき（一度だけ）
    this.lightBand = this.add.graphics().setAlpha(0);
    this.lightBand.fillStyle(0xfff4d0, 0.22).fillRect(-90, 560, 180, 520);
    this.lightBand.fillStyle(0xfff4d0, 0.12).fillRect(-140, 560, 280, 520);
    this.glint = this.add.graphics().setAlpha(0);
    this.glint.fillStyle(0xffffff, 0.9).fillEllipse(1405, 600, 5, 14).fillEllipse(1414, 640, 4, 10).fillEllipse(1378, 640, 4, 9);
  }

  async run(from = 1) {
    const steps = [this.s1, this.s2, this.s3, this.s4, this.s5, this.s6, this.s7, this.s8, this.s9, this.s10];
    // 途中から始める（デバッグ）：それより前のカメラと布団の位置にそろえる
    if (from > 1) {
      this.black.setAlpha(0);
      const at = { 3: [480, 270], 4: [480, 810], 5: [480, 810], 6: [1440, 810], 7: [1440, 810], 8: [1440, 270], 9: [1300, 300], 10: [1300, 300] }[from];
      if (at) this.cameras.main.centerOn(...at);
      if (from >= 6) this.futon.setVisible(false);
    }
    for (const s of steps.slice(Math.max(0, from - 1))) {
      if (this.done) return;
      await s.call(this);
    }
    this.finish(false);
  }

  // 1. 真っ暗。洪水の轟きが、だんだん細かく刻まれて、スマホの振動になる
  async s1() {
    Sound.play('rumbleToBuzz', { dur: 3 });
    await this.wait(3000);
  }

  // 2. 冷たい感じ。目が開く。天井
  async s2() {
    const cold = this.add.rectangle(0, 0, 960, 540, 0xc8e8ff, 0.45).setOrigin(0).setScrollFactor(0).setDepth(99);
    const top = this.add.rectangle(0, 0, 960, 270, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(101);
    const bot = this.add.rectangle(0, 270, 960, 270, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(101);
    this.black.setAlpha(0);
    this.tweens.add({ targets: cold, fillAlpha: 0, duration: 1500, ease: 'Sine.easeOut' });
    await Promise.all([
      this.tween({ targets: top, y: -270, duration: 900, ease: 'Sine.easeInOut' }),
      this.tween({ targets: bot, y: 540, duration: 900, ease: 'Sine.easeInOut' }),
    ]);
    await this.wait(600);
  }

  // 3. カメラが下へ。ズボンが濡れている
  async s3() {
    Sound.play('rustle', { dur: 0.6 });
    await this.pan(480, 810, 2000);
  }

  // 4. 止まる。動かない
  async s4() {
    Sound.play('distantCar');
    await this.wait(1500);
  }

  // 5. 布団をめくる。カメラが横へ。シーツの染み
  async s5() {
    Sound.play('rustle', { dur: 0.9 });
    this.tweens.add({ targets: this.futon, x: 1300, duration: 1000, ease: 'Sine.easeIn' });
    await this.pan(1440, 810, 1000);
    this.futon.setVisible(false);
  }

  // 6. 染みを、長く見せる。カメラは止めたまま。音と光の補強は1回ずつ
  async s6() {
    this.time.delayedCall(250, () => Sound.play('dragonWhisper'));
    const band = this.lightBand;
    band.setPosition(1020, 0);
    this.time.delayedCall(500, () => {
      this.tweens.add({ targets: band, alpha: 1, duration: 500 });
      this.tweens.add({ targets: band, x: 1880, duration: 3200, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: band, alpha: 0, duration: 500, delay: 2700 });
    });
    // 光が冠のふちを通るときに、一度だけきらっと光る
    this.time.delayedCall(500 + 3200 * 0.38, () => this.tweens.add({ targets: this.glint, alpha: { from: 0, to: 1 }, duration: 260, yoyo: true, hold: 120 }));
    this.time.delayedCall(2200, () => Sound.play('distantCar'));
    await this.wait(4000);
  }

  // 7. カメラが上へ。カーテンの隙間から朝の光
  async s7() {
    Sound.play('rustle', { dur: 0.4 });
    await this.pan(1440, 270, 2000);
  }

  // 8. 目をそらす。黒い点が浮かんで、ゆっくり流れて、薄れて、消える
  async s8() {
    this.cameras.main.pan(1300, 300, 3000, 'Sine.easeInOut');
    const dot = this.add.circle(540, 250, 9, 0x000000, 1).setScrollFactor(0).setDepth(98).setAlpha(0);
    this.tweens.add({ targets: dot, alpha: 0.85, duration: 400 });
    this.tweens.add({ targets: dot, x: 600, y: 285, duration: 3000, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: dot, alpha: 0, duration: 1500, delay: 1400, ease: 'Sine.easeIn' });
    Sound.play('kiinSoft');
    await this.wait(3000);
    dot.destroy();
  }

  // 9. スマホが鳴る。手に取る。寝坊している（文字はない：時計の針と、鳴りっぱなしだった目覚ましの印）
  async s9() {
    Sound.play('phoneRing');
    Sound.play('buzz');
    Sound.play('birds');
    this.time.delayedCall(900, () => Sound.play('birds'));
    const ph = this.add.container(480, 700).setScrollFactor(0).setDepth(97);
    const g = this.add.graphics();
    g.fillStyle(SKIN).fillEllipse(-70, 90, 90, 120).fillEllipse(70, 100, 80, 110); // 手
    g.fillStyle(0x111111).fillRoundedRect(-80, -150, 160, 280, 18);
    g.fillStyle(0x3a6ad8).fillRoundedRect(-70, -136, 140, 250, 10);
    // 時計（遅い時刻：短い針がほぼ9、長い針が10）。針は赤い
    g.fillStyle(0xffffff).fillCircle(0, -50, 48);
    g.fillStyle(0x3a6ad8).fillCircle(0, -50, 42);
    g.lineStyle(6, 0xff5040).lineBetween(0, -50, -24, -54).lineBetween(0, -50, -26, -82);
    g.fillStyle(0xffffff).fillCircle(0, -50, 5);
    // 鳴りっぱなしだった目覚ましの印：ベルが6つ
    for (let i = 0; i < 6; i++) {
      const x = -50 + i * 20;
      const y = 40;
      g.fillStyle(0xffd060).fillTriangle(x - 7, y + 6, x + 7, y + 6, x, y - 8).fillCircle(x, y - 2, 6).fillCircle(x, y + 8, 2);
    }
    ph.add(g);
    await this.tween({ targets: ph, y: 330, duration: 450, ease: 'Back.easeOut' });
    this.tweens.add({ targets: ph, angle: { from: -2, to: 2 }, duration: 60, yoyo: true, repeat: 6 }); // 震えている
    this.cameras.main.shake(220, 0.006);
    await this.wait(1550);
  }

  // → 黒い点が、もう一度だけちらっと見える。暗転してタイトルへ
  async s10() {
    const dot = this.add.circle(760, 140, 6, 0x000000, 1).setScrollFactor(0).setDepth(102).setAlpha(0);
    await this.tween({ targets: dot, alpha: 0.7, duration: 180, yoyo: true, hold: 260 });
    Sound.stopAll(0.4);
    this.cameras.main.fadeOut(1300, 0, 0, 0);
    await this.wait(1400);
  }

  finish(skipped) {
    if (this.done) return;
    this.done = true;
    this.skip?.stop();
    Music.stop(1);
    const go = () => this.scene.start(GameState.mode === 'challenge' ? 'Result' : 'Title'); // チャレンジは、このあとクリアタイム
    if (skipped) {
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.time.delayedCall(450, go);
    } else go();
  }
}
