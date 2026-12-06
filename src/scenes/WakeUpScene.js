import Phaser from 'phaser';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { holdSkip } from '../systems/Cutscene.js';

// 目覚め（DESIGN.md「目覚め（WakeUpScene）」、ending3.md）。約45秒。**文字は一切出さない**。吹き出しの中も絵だけ（時計・…・？・！）。
// ゆっくり、落ち着いて見せる。始まりは主観（目を開ける・まばたきで黒い点が消える）、そこから三人称に引いて、部屋と子どもを見せ、最後に母親が入ってくる。
// 夢のものは全部、この部屋に種がある：寝相（自転・公転・横倒し）、布団にぐるぐる巻きの汗（赤い部屋の熱）、スーパーボール8個（8つの玉）、
// おねしょ（海竜と洪水）、スマホの振動（夢の中の轟き）、まぶしい光の残像（黒い点）、床の図鑑（黒い点のある光の玉の絵）。
//
// 絵はワールド座標の上に「セット」として並べ、カメラを動かして見せる（カットを切るときは、カメラをそのセットへ飛ばす）：
//   部屋（横から見た寝室）  x 0〜1280, y 0〜540
//   天井（寝たまま見上げた所）x 0〜960,  y 1200〜1740
//   染みの寄り              x 0〜960,  y 2400〜2940
//   子どもの顔の寄り        x 0〜960,  y 3600〜4140
//
// 第1部 目覚め（主観）   1 まぶたの裏の赤と黒い点 → 2 まぶたが開く・天井に黒い点 → 3 まばたき3回で点が消える → 4 朝の光の筋・二度寝
// 第2部 部屋（三人称）   5 ぐるぐる巻きで眠る → 6 回りながら動く寝返り、枕が落ちる → 7 床の図鑑とスーパーボール7個 → 8 台の上で震えるスマホ
// 第3部 起きる           9 スマホが落ちて、がばっと起きる → 10 スーパーボールが1つこぼれて、8個そろう → 11 ズボンが濡れている → 12 布団の端をめくる
// 第4部 染み             13 シーツの染みの寄り（カメラは止めたまま） → 14 子どもの顔、汗が1滴
// 第5部 母               15 足音、布団で隠す → 16 ドアが開いて廊下の光 → 17 吹き出し（時計／…／？） → 18 カーテンを開ける、玉がきらっ → 19 光の中の黒い点
// → ゆっくり暗転してタイトルへ（タイトルの吹き出し「これ何点？」へつながる）
//
// 染みは「2枚の絵を見比べさせない」：1枚だけ描き、切り替え・点滅・重ね合わせをしない。冠の形は、ふちの凸凹のひとつがたまたま三叉に見えるくらいに埋める。
// 始まった時点で「クリア済み」。チャレンジモードは、このあとクリアタイム（ResultScene）。前に見たことがあれば Enter 長押しで飛ばせる。

const SKIN = 0xf1c9a5;
const HAIR = 0x3a2a20;
const SHEET = 0xe8e4dc;
const PAJAMA = 0xc8d4e4;
const PAJAMA_D = 0xa8b4c8;
const PANTS = 0x9ab0c8;
const STAIN = 0xc8a850; // 濡れたしみ（半透明で重ねる。シーツのしみとズボンで同じ色）
const FUTON = 0x3a5aa8;
const FUTON_D = 0x2a4688;
const FUTON_L = 0x5a7ac0;
const WALL = 0x8e8274;
const WOOD = 0x8a6a4a;
const WOOD_D = 0x5e4632;
const FLOOR_Y = 450; // 部屋の床
const BED_TOP = 372; // マットレスの上の面
const CEIL_Y = 1200; // 天井のセット
const STAIN_Y = 2400; // 染みの寄りのセット
const FACE_Y = 3600; // 顔の寄りのセット
// スーパーボールの色（夢の中の8つの玉と同じ並び：灰・クリーム・青・赤茶・茶の縞・淡い金・水色・紺）
const BALLS = [0x9a9a9a, 0xf2e2b0, 0x2f6fd8, 0xb5532c, 0xc89a6a, 0xe0c878, 0x7ad8e0, 0x2a48c0];
const BALL_X0 = 1072; // 床の7個の左はし（8個目はいちばん右に止まる）
const BALL_DX = 21;
const BALL_Y = 482;

export class WakeUpScene extends Phaser.Scene {
  constructor() {
    super('WakeUp');
  }

  // data.cut：その番号から始める（デバッグの &go=wakeup:13 など。それより前は早送りで済ませる）
  create(data) {
    const cam = this.cameras.main;
    cam.setBackgroundColor('#000000');
    cam.setRotation(0);
    cam.setZoom(1);
    const seenBefore = !!GameState.meta.storyCleared; // 前に見たことがある（クリア済み）なら飛ばせる
    GameState.set({ phase: 'end', cleared: true });
    if (GameState.mode === 'story') GameState.setMeta({ storyCleared: true }); // チャレンジモードが選べるようになる
    this.done = false;
    this.ff = false; // 早送り中（デバッグで途中から始めるとき）は音を鳴らさない
    this.loops = [];
    this.kidState = { pose: 'burrito', s: -1, look: 'front', eyes: 'closed', flap: 0, mound: 0, lean: 0, sweat: 1 };
    this.drawRoom();
    this.drawCeiling();
    this.drawStainCloseUp();
    this.drawFaceCloseUp();
    this.makeEyelids();
    this.black = this.add.rectangle(0, 0, 960, 540, 0x000000, 1).setOrigin(0).setScrollFactor(0).setDepth(200);
    this.skip = seenBefore ? holdSkip(this, () => this.finish(true)) : null;
    cam.setScroll(0, CEIL_Y);
    this.run(data?.cut ?? 1);
  }

  // ---------- 小さな道具 ----------
  wait(ms) {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  tween(cfg) {
    return new Promise((r) => this.tweens.add({ ...cfg, onComplete: r }));
  }

  counter(ms, fn, ease = 'Linear') {
    return new Promise((r) => this.tweens.addCounter({ from: 0, to: 1, duration: ms, ease, onUpdate: (t) => fn(t.getValue()), onComplete: () => (fn(1), r()) }));
  }

  snd(name, o) {
    if (!this.ff) Sound.play(name, o);
  }

  // 部屋のカメラを、真ん中が cx になるよう、ゆっくり横へ
  pan(cx, ms) {
    const cam = this.cameras.main;
    this.tweens.killTweensOf(cam);
    return this.tween({ targets: cam, scrollX: cx - 480, duration: ms, ease: 'Sine.easeInOut' });
  }

  // カットを切る：カメラをそのセットへ飛ばす
  cutTo(x, y) {
    const cam = this.cameras.main;
    this.tweens.killTweensOf(cam);
    cam.setScroll(x, y);
  }

  update(time, delta) {
    for (const f of this.loops) f(time, delta);
  }

  // ---------- 部屋（横から見た寝室） ----------
  drawRoom() {
    const g = this.add.graphics().setDepth(0);
    // 壁と、うすい縦縞の壁紙
    g.fillStyle(WALL).fillRect(0, 0, 1280, FLOOR_Y);
    g.fillStyle(0x82766a, 0.5);
    for (let x = 0; x < 1280; x += 48) g.fillRect(x, 0, 2, FLOOR_Y);
    g.fillStyle(0x6a5a4a).fillRect(0, FLOOR_Y - 10, 1280, 10); // 幅木
    // 床（板張り）
    g.fillStyle(0x7a5a3c).fillRect(0, FLOOR_Y, 1280, 90);
    g.fillStyle(0x6a4c32);
    for (let y = FLOOR_Y + 22; y < 540; y += 24) g.fillRect(0, y, 1280, 2);
    for (let i = 0; i < 30; i++) g.fillRect((i * 173) % 1280, FLOOR_Y + 2 + (i % 4) * 24, 2, 20);

    // ドア（左。開くと廊下の光）
    g.fillStyle(WOOD_D).fillRect(58, 188, 144, FLOOR_Y - 188);
    g.fillStyle(0x1a1612).fillRect(70, 200, 120, FLOOR_Y - 200); // 廊下（暗い）
    this.hallLight = this.add.rectangle(70, 200, 120, FLOOR_Y - 200, 0xfff0c8, 0).setOrigin(0).setDepth(0.5);
    this.door = this.add.graphics().setPosition(70, 200).setDepth(1); // 蝶番（左）を軸に、横に縮めて開く
    this.door.fillStyle(0xb89a78).fillRect(0, 0, 120, FLOOR_Y - 200);
    this.door.lineStyle(2, 0x8a6e52).strokeRect(14, 16, 92, 90).strokeRect(14, 126, 92, 100);
    this.door.fillStyle(0xd8c090).fillCircle(104, 130, 5);
    this.floorLight = this.add.graphics().setDepth(0.6).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD); // 床に落ちる四角い光
    this.floorLight.fillStyle(0xfff0c0, 0.45).fillPoints([{ x: 70, y: FLOOR_Y }, { x: 190, y: FLOOR_Y }, { x: 360, y: 540 }, { x: 150, y: 540 }], true);

    // 壁の時計（秒針が動く）
    g.fillStyle(0xf4eee2).fillCircle(270, 120, 22);
    g.lineStyle(2, 0x4a3a2a).strokeCircle(270, 120, 22);
    g.fillStyle(0x4a3a2a);
    for (let i = 0; i < 12; i++) g.fillCircle(270 + Math.cos((i / 12) * Math.PI * 2) * 17, 120 + Math.sin((i / 12) * Math.PI * 2) * 17, 1.2);
    g.lineStyle(2.5, 0x2a2a2a).lineBetween(270, 120, 270 + 9, 120 - 5).lineBetween(270, 120, 270 - 2, 120 - 15);
    const hand = this.add.graphics().setDepth(0.2);
    let sec = 0;
    this.loops.push((time) => {
      const s = Math.floor(time / 1000);
      if (s === sec) return;
      sec = s;
      const a = (s % 60) / 60 * Math.PI * 2 - Math.PI / 2;
      hand.clear().lineStyle(1, 0xc03020).lineBetween(270, 120, 270 + Math.cos(a) * 18, 120 + Math.sin(a) * 18);
      if (this.ticking) this.snd('tick');
    });

    // 窓（ベッドの奥の壁）。カーテンの隙間から朝の光
    g.fillStyle(0xf0e6d0).fillRect(596, 66, 228, 218);
    this.windowGlass = this.add.rectangle(602, 72, 216, 206, 0xfff6d8, 1).setOrigin(0).setDepth(0.3);
    this.add.rectangle(602 + 106, 72, 4, 206, 0xd8ccb4).setOrigin(0).setDepth(0.31);
    this.windowGlow = this.add.rectangle(602, 72, 216, 206, 0xffffff, 0).setOrigin(0).setDepth(0.32).setBlendMode(Phaser.BlendModes.ADD);
    const curtain = (w) => {
      const c = this.add.graphics().setDepth(1.2);
      c.fillStyle(0x7a3a48).fillRect(0, 0, w, 240);
      c.fillStyle(0x6a2e3c);
      for (let x = 10; x < w; x += 22) c.fillRect(x, 0, 6, 240);
      return c;
    };
    this.curtainL = curtain(115).setPosition(590, 58); // 左の端を軸に縮む
    this.curtainR = curtain(115).setPosition(830, 58).setScale(-1, 1); // 右の端を軸に縮む（裏返して描く）
    g.fillStyle(0x5a2a36).fillRect(578, 50, 264, 10); // カーテンレール
    // 隙間からの光の筋（ベッドの上へ）
    this.beam = this.add.graphics().setDepth(1.1).setBlendMode(Phaser.BlendModes.ADD);
    this.beam.fillStyle(0xfff0b8, 0.22).fillPoints([{ x: 703, y: 70 }, { x: 717, y: 70 }, { x: 800, y: BED_TOP + 6 }, { x: 760, y: BED_TOP + 6 }], true);
    this.tweens.add({ targets: this.beam, alpha: { from: 0.7, to: 1 }, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // 枕元の台と、スマホ
    g.fillStyle(WOOD).fillRect(226, 330, 98, 12);
    g.fillStyle(WOOD_D).fillRect(232, 342, 8, FLOOR_Y - 342).fillRect(310, 342, 8, FLOOR_Y - 342).fillRect(232, 392, 86, 6);
    this.phone = this.add.container(296, 330).setDepth(3);
    const ph = this.add.graphics();
    ph.fillStyle(0x151515).fillRoundedRect(-17, -6, 34, 6, 2);
    this.phoneScreen = this.add.rectangle(-14, -5, 28, 2, 0x6a9aff, 0).setOrigin(0);
    this.phone.add([ph, this.phoneScreen]);

    // ベッド（左が頭のほう）
    const b = this.add.graphics().setDepth(4);
    b.fillStyle(WOOD_D).fillRoundedRect(338, 262, 22, FLOOR_Y - 262, 6); // ヘッドボード
    b.fillStyle(WOOD_D).fillRoundedRect(892, 336, 16, FLOOR_Y - 336, 5); // フットボード
    b.fillStyle(WOOD).fillRect(356, 410, 540, 26); // 枠
    b.fillStyle(WOOD_D).fillRect(362, 436, 12, 14).fillRect(878, 436, 12, 14); // 脚
    b.fillStyle(SHEET).fillRoundedRect(356, BED_TOP, 538, 40, 8); // マットレスとシーツ
    b.fillStyle(0xd4cec4).fillRect(356, BED_TOP + 30, 538, 10);
    this.pillow = this.add.graphics().setPosition(402, BED_TOP - 9).setDepth(5);
    this.pillow.fillStyle(0xf8f6f0).fillEllipse(0, 0, 76, 22);
    this.pillow.fillStyle(0xe4e0d8).fillEllipse(6, 4, 60, 10);

    // 床：開いたままの図鑑（絵だけ。文字は描かない）。右のページに、黒い点のある大きな光の玉
    const bk = this.add.graphics().setDepth(4);
    bk.fillStyle(0x3a4a7a).fillPoints([{ x: 916, y: 500 }, { x: 1040, y: 500 }, { x: 1032, y: 470 }, { x: 924, y: 470 }], true); // 表紙
    bk.fillStyle(0xf6f0e0).fillPoints([{ x: 922, y: 496 }, { x: 977, y: 498 }, { x: 977, y: 462 }, { x: 928, y: 466 }], true); // 左のページ
    bk.fillStyle(0xfaf4e6).fillPoints([{ x: 979, y: 498 }, { x: 1034, y: 496 }, { x: 1028, y: 466 }, { x: 979, y: 462 }], true); // 右のページ
    bk.lineStyle(1, 0xb8a888, 0.8).strokeEllipse(950, 481, 40, 14); // 左：軌道の輪と小さな玉
    bk.fillStyle(0x6a8ac8).fillCircle(931, 479, 2.2);
    bk.fillStyle(0xc87048).fillCircle(962, 487, 2);
    bk.fillStyle(0xf0a038).fillCircle(950, 481, 4.5);
    bk.fillStyle(0xffc860).fillCircle(1005, 480, 13); // 右：光の玉
    bk.fillStyle(0xf08a28, 0.8).fillCircle(1005, 480, 10);
    bk.fillStyle(0x1a0a04).fillCircle(1000, 477, 2.6); // 黒い点
    bk.lineStyle(1, 0xffc860, 0.7);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      bk.lineBetween(1005 + Math.cos(a) * 15, 480 + Math.sin(a) * 15, 1005 + Math.cos(a) * 19, 480 + Math.sin(a) * 19);
    }
    // ひっくり返った小瓶と、スーパーボール7個
    const jar = this.add.graphics().setDepth(4);
    jar.fillStyle(0xbfe0f0, 0.55).fillRoundedRect(1036, 470, 30, 20, 6);
    jar.lineStyle(1.5, 0x8ab0c8, 0.9).strokeRoundedRect(1036, 470, 30, 20, 6);
    jar.fillStyle(0xd85a3a).fillRoundedRect(1030, 466, 6, 26, 2); // 外れかけのふた
    this.balls = BALLS.slice(0, 7).map((c, i) => this.makeBall(BALL_X0 + i * BALL_DX, BALL_Y + [0, 2, -1, 3, 0, -2, 1][i], c));
    this.brighten = this.add.rectangle(0, 0, 1280, 540, 0xfff0c0, 0).setOrigin(0).setDepth(15).setBlendMode(Phaser.BlendModes.ADD); // カーテンを開けたあとの朝の光

    // 子ども（マットレスの上。最初はぐるぐる巻きで、頭は左）
    this.kid = this.add.container(560, BED_TOP).setDepth(6);
    this.kidG = this.add.graphics();
    this.kid.add(this.kidG);
    this.drawKid();
    // 汗の湯気（ぐるぐる巻きの間だけ）
    this.steamOn = false;
    let nextSteam = 0;
    this.loops.push((time) => {
      if (!this.steamOn || time < nextSteam) return;
      nextSteam = time + 260;
      const x = this.kid.x + Phaser.Math.Between(-90, 90);
      const w = this.add.circle(x, BED_TOP - 40, Phaser.Math.Between(4, 8), 0xffffff, 0.22).setDepth(7);
      this.tweens.add({ targets: w, y: w.y - 50 - Math.random() * 30, x: x + (Math.random() - 0.5) * 20, alpha: 0, scale: 1.8, duration: 1600, onComplete: () => w.destroy() });
    });

    // 母親（廊下から。影だけ。顔ははっきり描かない）
    this.mom = this.add.container(130, FLOOR_Y).setDepth(9).setAlpha(0);
    this.momG = this.add.graphics();
    this.mom.add(this.momG);
    this.drawMom(0);
    this.bubbles = this.add.graphics().setDepth(20);
  }

  makeBall(x, y, color) {
    const g = this.add.graphics().setPosition(x, y).setDepth(4.5);
    g.fillStyle(0x000000, 0.25).fillEllipse(0, 8, 16, 4);
    g.fillStyle(color).fillCircle(0, 0, 8);
    g.fillStyle(0x000000, 0.15).fillCircle(2, 2, 6);
    g.fillStyle(color).fillCircle(-1, -1, 6);
    g.fillStyle(0xffffff, 0.7).fillCircle(-3, -3, 2);
    return g;
  }

  // ---------- 子ども ----------
  // 原点はマットレスの上の面。s：頭のある側（-1 左 / 1 右）。pose：'burrito'（ぐるぐる巻きで寝ている）／'sit'（起き上がっている）
  drawKid() {
    const g = this.kidG;
    const k = this.kidState;
    const s = k.s;
    g.clear();
    const rr = (x0, x1, y0, y1, r, color) => g.fillStyle(color).fillRoundedRect(Math.min(x0, x1), y0, Math.abs(x1 - x0), y1 - y0, r);
    if (k.pose === 'burrito') {
      // 布団にぐるぐる巻き（巻いた筋が斜めに走る）
      rr(-112, 112, -46, 0, 22, FUTON);
      g.lineStyle(4, FUTON_D);
      for (let x = -90; x <= 90; x += 30) g.lineBetween(x - 8, -44, x + 8, -2);
      g.fillStyle(FUTON_L, 0.6).fillRoundedRect(-104, -42, 208, 8, 4);
      g.fillStyle(PAJAMA).fillEllipse(s * 110, -18, 16, 30); // 襟
      // 頭（上を向いて眠っている。顔は少しこちらへ）
      const hx = s * 128;
      g.fillStyle(SKIN).fillCircle(hx, -20, 18);
      g.fillStyle(HAIR).fillEllipse(hx + s * 8, -30, 30, 20);
      g.fillStyle(0xf08070, 0.55).fillCircle(hx - s * 3, -12, 5); // ほてった頬
      g.lineStyle(1.6, 0x3a2a20).beginPath();
      g.arc(hx - s * 6, -20, 4, 0.2, Math.PI - 0.2);
      g.strokePath();
      g.fillStyle(0xc06050).fillCircle(hx - s * 12, -10, 1.6); // 口
      if (k.sweat) {
        g.fillStyle(0xd8f0ff, 0.9).fillEllipse(hx + s * 2, -40, 4, 6).fillEllipse(hx - s * 14, -32, 3, 5);
      }
      return;
    }
    // 起き上がっている：腰から下は布団の中（脚は頭と反対の側へのびる）
    const lean = k.lean;
    if (k.mound > 0) {
      // 布団をかぶせて、盛り上がった山にしてある（染みを隠す）
      const h = 30 + 46 * k.mound;
      g.fillStyle(FUTON).fillEllipse(-s * 120, -h / 2 + 4, 200, h);
      g.lineStyle(4, FUTON_D, 0.8);
      for (let i = -2; i <= 2; i++) g.lineBetween(-s * (120 + i * 34), -h + 10 + Math.abs(i) * 6, -s * (120 + i * 30 + 10), 0);
      g.fillStyle(FUTON_L, 0.5).fillEllipse(-s * 110, -h + 12, 120, 12);
    } else {
      rr(-s * 18, -s * 172, -30, 0, 14, FUTON); // 脚にかかった布団
      g.fillStyle(FUTON_D).fillRect(Math.min(-s * 60, -s * 64), -30, 4, 30).fillRect(Math.min(-s * 110, -s * 114), -30, 4, 30);
      // 布団の端をめくる（腰のあたりの端が持ち上がる）
      if (k.flap > 0) {
        const f = k.flap;
        g.fillStyle(FUTON_L).fillPoints([{ x: -s * 18, y: -30 }, { x: -s * 70, y: -30 }, { x: -s * 70 + s * 18 * f, y: -30 - 34 * f }, { x: -s * 24, y: -30 - 30 * f }], true);
        g.fillStyle(SHEET).fillRect(Math.min(-s * 22, -s * 66), -6, 44, 6);
        g.fillStyle(STAIN, 0.5).fillEllipse(-s * 44, -3, 40 * f, 5 * f); // めくった奥に、うっすら染み
      }
    }
    // ひざの上のズボン（濡れている）
    rr(-s * 2, -s * 34, -18, 0, 6, PANTS);
    g.fillStyle(STAIN, 0.55).fillEllipse(-s * 14, -6, 26, 11); // しみと同じ高さに、同じ色
    // 胴（パジャマ）
    const tx = s * 2 + lean * -s * 6;
    g.fillStyle(PAJAMA).fillRoundedRect(tx - 17, -66, 34, 54, 10);
    g.fillStyle(PAJAMA_D).fillRect(tx - 1, -62, 2, 46);
    // 腕（ひざの上へ）
    g.lineStyle(9, PAJAMA).lineBetween(tx - s * 6, -56, -s * 22, -20);
    g.fillStyle(SKIN).fillCircle(-s * 24, -18, 5);
    // 頭
    const down = k.look === 'down';
    const toWindow = k.look === 'window';
    const hx = tx + (down ? -s * 6 : 0);
    const hy = down ? -80 : -86;
    g.fillStyle(SKIN).fillCircle(hx, hy, 18);
    g.fillStyle(HAIR).fillEllipse(hx + s * 9, hy - 9, 30, 22);
    g.fillStyle(HAIR).fillEllipse(hx + s * 2, hy - 15, 26, 10);
    // 目（顔は頭と反対の側＝脚のほうを向く。窓を見るときは上を見上げる）
    const ex = hx - s * 9;
    const ey = hy + (down ? 3 : toWindow ? -3 : 0);
    if (k.eyes === 'wide') {
      g.fillStyle(0xffffff).fillCircle(ex, ey, 4);
      g.fillStyle(0x2a1a10).fillCircle(ex - s * 1, ey + (down ? 1.5 : 0), 2);
    } else if (k.eyes === 'squint') {
      g.lineStyle(2, 0x2a1a10).lineBetween(ex - 4, ey, ex + 4, ey - 1);
      g.lineStyle(1.2, 0x2a1a10).lineBetween(ex - 3, ey - 4, ex + 3, ey - 5);
    } else {
      g.fillStyle(0x2a1a10).fillCircle(ex, ey, 2);
    }
    g.fillStyle(0xf08070, 0.5).fillCircle(hx - s * 4, hy + 7, 4);
    if (k.sweat) g.fillStyle(0xd8f0ff, 0.95).fillEllipse(hx + s * 6, hy - 4, 4, 7);
  }

  // ---------- 母親（廊下の光を背にした影。エプロン。顔は描かない） ----------
  drawMom(turn) {
    const g = this.momG;
    g.clear();
    const D = 0x2a2230;
    g.fillStyle(D).fillPoints([{ x: -26, y: -2 }, { x: 26, y: -2 }, { x: 16, y: -78 }, { x: -16, y: -78 }], true); // スカート
    g.fillStyle(D).fillRoundedRect(-18, -132, 36, 60, 10); // 胴
    g.fillStyle(D).fillRect(-14, -4, 10, 4).fillRect(4, -4, 10, 4); // 足もと
    g.fillStyle(D).fillCircle(turn * 3, -148, 16); // 頭
    g.fillStyle(D).fillCircle(-12 + turn * 4, -158, 9); // まとめた髪
    g.lineStyle(9, D).lineBetween(-16, -124, -24, -78).lineBetween(16, -124, 24, -78); // 腕
    // エプロン（ふちだけ、うっすら明るい）
    g.lineStyle(2, 0x8a7e8c, 0.9);
    g.strokeRoundedRect(-14, -110, 28, 92, 6);
    g.lineBetween(-10, -110, -6, -134).lineBetween(10, -110, 6, -134);
    g.fillStyle(0x8a7e8c, 0.9).fillTriangle(-20, -98, -14, -102, -14, -94).fillTriangle(20, -98, 14, -102, 14, -94); // 腰のひも
  }

  // 吹き出し（白・黒い枠）。中身は絵だけ：'clock' 時計 / 'dots' … / 'q' ？ / 'ex' ！
  bubble(x, y, kind, tailX, tailY) {
    const g = this.bubbles;
    const w = kind === 'ex' ? 34 : 54;
    const h = 40;
    g.fillStyle(0xffffff).fillRoundedRect(x - w / 2, y - h / 2, w, h, 12);
    g.fillTriangle(x - 7, y + h / 2 - 2, x + 7, y + h / 2 - 2, tailX, tailY);
    g.lineStyle(2, 0x000000);
    g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 12);
    g.lineBetween(x - 7, y + h / 2, tailX, tailY).lineBetween(x + 7, y + h / 2, tailX, tailY);
    g.fillStyle(0xffffff).fillRect(x - 6, y + h / 2 - 3, 12, 4);
    g.fillStyle(0x000000);
    if (kind === 'clock') {
      g.lineStyle(2, 0x000000).strokeCircle(x, y, 12);
      g.lineStyle(2.5, 0x000000).lineBetween(x, y, x, y - 8).lineBetween(x, y, x + 6, y + 3);
      g.fillCircle(x, y, 1.8);
    } else if (kind === 'dots') {
      for (const dx of [-12, 0, 12]) g.fillCircle(x + dx, y + 4, 2.6);
    } else if (kind === 'q') {
      g.lineStyle(3.5, 0x000000).beginPath();
      g.arc(x, y - 6, 7, Math.PI * 1.05, Math.PI * 2.35);
      g.strokePath();
      g.lineBetween(x + 2, y + 1, x, y + 5);
      g.fillCircle(x, y + 11, 2.4);
    } else if (kind === 'ex') {
      g.fillRoundedRect(x - 2.5, y - 13, 5, 17, 2);
      g.fillCircle(x, y + 11, 2.6);
    }
  }

  // 考えごとの吹き出し（雲の形と、頭へつながる小さな丸3つ）。中に海竜の小さな絵（玉座の竜と同じ三叉の冠、水しぶきと一緒に）。
  // headX, headY：子どもの頭のてっぺんのあたり。絵は1つの graphics（フェードできるように）で返す
  thoughtBubble(headX, headY) {
    const g = this.add.graphics().setDepth(20);
    const cx = headX + 92;
    const cy = headY - 92;
    // 雲：丸を重ねて、黒い枠（大きめの黒い丸を先に描いて、白い丸を重ねる）
    const puffs = [
      [-46, 6, 26], [-22, -18, 28], [12, -24, 30], [42, -8, 26], [50, 18, 22], [22, 30, 26], [-14, 30, 26], [-44, 26, 20], [0, 4, 34],
    ];
    for (const [dx, dy, r] of puffs) g.fillStyle(0x000000).fillCircle(cx + dx, cy + dy, r + 2);
    for (const [dx, dy, r] of puffs) g.fillStyle(0xffffff).fillCircle(cx + dx, cy + dy, r);
    // 頭へつながる小さな丸（雲のほうが大きい）
    for (const [x, y, r] of [[headX + 30, headY - 14, 4], [headX + 42, headY - 32, 6], [headX + 56, headY - 52, 8]]) {
      g.fillStyle(0x000000).fillCircle(x, y, r + 2);
      g.fillStyle(0xffffff).fillCircle(x, y, r);
    }
    // 中の絵：海竜（右を向いて、水から首を出している）
    const wy = cy + 28; // 水面
    g.fillStyle(0x7ab8e8).fillRect(cx - 50, wy, 100, 4);
    g.fillStyle(0x4a88c8).fillRect(cx - 44, wy + 4, 88, 4);
    // 首（S字。太い線を重ねて）
    g.lineStyle(9, 0x2a5a8a);
    g.beginPath().moveTo(cx - 20, wy + 2).lineTo(cx - 26, wy - 12).lineTo(cx - 16, wy - 26).lineTo(cx - 4, wy - 32).strokePath();
    g.lineStyle(3, 0x5a9ac8);
    g.beginPath().moveTo(cx - 17, wy).lineTo(cx - 22, wy - 12).lineTo(cx - 13, wy - 24).strokePath();
    // 頭
    g.fillStyle(0x2a5a8a).fillEllipse(cx + 6, cy - 6, 30, 16);
    g.fillStyle(0x2a5a8a).fillTriangle(cx + 14, cy - 10, cx + 30, cy - 4, cx + 14, cy + 2); // 鼻先
    g.fillStyle(0xfff0a0).fillRect(cx + 8, cy - 10, 4, 3); // 目
    // 三叉の冠（金色）：真ん中が長く、両側は外へ反る
    g.lineStyle(3, 0xd8b850);
    g.lineBetween(cx + 4, cy - 13, cx + 4, cy - 34);
    g.beginPath().moveTo(cx - 2, cy - 12).lineTo(cx - 10, cy - 22).lineTo(cx - 12, cy - 30).strokePath();
    g.beginPath().moveTo(cx + 10, cy - 13).lineTo(cx + 16, cy - 22).lineTo(cx + 18, cy - 29).strokePath();
    g.fillStyle(0xf0d870);
    g.fillTriangle(cx + 1, cy - 33, cx + 7, cy - 33, cx + 4, cy - 41);
    g.fillTriangle(cx - 15, cy - 29, cx - 9, cy - 31, cx - 14, cy - 37);
    g.fillTriangle(cx + 15, cy - 29, cx + 21, cy - 28, cx + 20, cy - 36);
    // 水しぶき（首の根もとから左右へ）
    g.fillStyle(0x9ad0f4);
    for (const [dx, dy, r] of [[-36, -6, 3], [-30, -14, 2.5], [-40, -16, 2], [-6, -4, 3], [2, -12, 2.5], [-2, -18, 2], [30, 14, 2.5], [38, 6, 2]]) g.fillCircle(cx + dx, wy + dy, r);
    return g;
  }

  // ---------- 天井（第1部。寝たまま見上げた所） ----------
  drawCeiling() {
    const g = this.add.graphics().setDepth(0);
    const Y = CEIL_Y;
    g.fillStyle(0xd8d0c4).fillRect(0, Y, 960, 540);
    // 天井板（奥へすぼまる線）
    g.lineStyle(2, 0xc4baac);
    for (let i = -6; i <= 6; i++) g.lineBetween(480 + i * 70, Y, 480 + i * 160, Y + 540);
    // 照明
    g.fillStyle(0xf4f0e8).fillCircle(400, Y + 210, 58);
    g.fillStyle(0xc8c0b0).fillCircle(400, Y + 210, 38);
    g.lineStyle(2, 0xb8b0a0).strokeCircle(400, Y + 210, 58);
    // 下のふち：壁の上とカーテンレール
    g.fillStyle(WALL).fillRect(0, Y + 470, 960, 70);
    g.fillStyle(0x5a2a36).fillRect(560, Y + 470, 400, 12);
    g.fillStyle(0x7a3a48).fillRect(560, Y + 482, 175, 58).fillRect(755, Y + 482, 205, 58);
    // カーテンの隙間からの朝の光の筋（4で浮かぶ）
    this.ceilBeam = this.add.graphics().setDepth(1).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    this.ceilBeam.fillStyle(0xfff0b8, 0.3).fillPoints([{ x: 735, y: Y + 482 }, { x: 755, y: Y + 482 }, { x: 420, y: Y + 40 }, { x: 330, y: Y + 70 }], true);
  }

  // まぶた（画面に固定）。閉じているときは、内側から見たまぶたの赤
  makeEyelids() {
    const lid = (top) => {
      const g = this.add.graphics().setScrollFactor(0).setDepth(190);
      const c = 0x8e140c;
      if (top) {
        g.fillStyle(c).fillRect(-20, -320, 1000, 590);
        g.fillStyle(c).fillEllipse(480, 270, 1300, 120);
        g.fillStyle(0x5a0806, 0.5).fillRect(-20, -320, 1000, 200);
        g.lineStyle(6, 0x4a0604, 0.6).strokeEllipse(480, 270, 1300, 120);
      } else {
        g.fillStyle(c).fillRect(-20, 270, 1000, 600);
        g.fillStyle(c).fillEllipse(480, 270, 1300, 120);
        g.fillStyle(0x5a0806, 0.5).fillRect(-20, 400, 1000, 200);
      }
      return g;
    };
    this.lidBot = lid(false);
    this.lidTop = lid(true);
    this.afterDot = this.add.circle(480, 270, 10, 0x000000, 1).setScrollFactor(0).setDepth(195).setAlpha(0); // 残像の黒い点
  }

  // まぶたを開け閉めする（open：0 閉じている → 1 開いている）
  lids(open, ms, ease = 'Sine.easeInOut') {
    return Promise.all([
      this.tween({ targets: this.lidTop, y: -340 * open, duration: ms, ease }),
      this.tween({ targets: this.lidBot, y: 340 * open, duration: ms, ease }),
    ]);
  }

  // ---------- 染みの寄り（第4部） ----------
  // 濡れたしみ：黄色みがかった半透明（下の布目が透ける）。ふちは少し濃い輪じみ、真ん中は薄め。輪郭はゆるくにじんだ段々（ドット）。
  // 冠の形は、ふちの凸凹のひとつがたまたま三叉に見えるくらい（ほかにも同じくらいの凸凹がある）
  drawStainCloseUp() {
    const Y = STAIN_Y;
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(SHEET).fillRect(0, Y, 960, 540);
    // 布目
    const weave = (gg, alpha) => {
      for (let x = 0; x < 960; x += 4) gg.fillStyle(x % 8 ? 0xffffff : 0x9a9488, alpha).fillRect(x, Y, 1, 540);
      for (let y = 0; y < 540; y += 4) gg.fillStyle(y % 8 ? 0xffffff : 0x9a9488, alpha).fillRect(0, Y + y, 960, 1);
    };
    weave(g, 0.09);
    // ゆるいしわ
    g.lineStyle(10, 0xd8d2c6, 0.5);
    g.beginPath().moveTo(0, Y + 120).lineTo(300, Y + 150).lineTo(960, Y + 100).strokePath();
    g.beginPath().moveTo(80, Y + 540).lineTo(260, Y + 380).lineTo(380, Y + 300).strokePath();

    // 染みの輪郭（極座標で、なめらかな揺れ＋冠になる凸凹）
    const bumps = [
      // [角度, 高さ, 幅]。いくつか同じくらいの凸凹を散らし、そのひとつ（左上）が3つ並んで三叉に見える
      [-2.36 - 0.18, 0.11, 0.06],
      [-2.36, 0.17, 0.06],
      [-2.36 + 0.18, 0.11, 0.06],
      [-0.9, 0.1, 0.16],
      [0.45, 0.08, 0.14],
      [1.3, 0.11, 0.18],
      [2.5, 0.09, 0.14],
    ];
    const cx = 500;
    const cy = Y + 290;
    const radius = (a) => {
      let r = 1 + 0.09 * Math.sin(a * 2 + 0.7) + 0.06 * Math.sin(a * 3 - 1.1);
      for (const [b, h, w] of bumps) {
        let d = a - b;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        r += h * Math.exp(-(d * d) / (2 * w * w));
      }
      return r;
    };
    // DOT の升ごとに、中心からの割合（ふちが 1）で濃さの段を選ぶ。同じ段の升は横につなげて描く
    const DOT = 4;
    const STEPS = [
      // [ここまで, 濃さ]
      [0.5, 0.2],
      [0.72, 0.25],
      [0.87, 0.31],
      [0.94, 0.42],
      [1.0, 0.54], // 輪じみ（いちばん濃い）
      [1.03, 0.28], // 外へにじむ
      [1.06, 0.12],
    ];
    const st = this.add.graphics().setDepth(1);
    const alphaAt = (x, y) => {
      const dx = (x - cx) / 190;
      const dy = (y - cy) / 130;
      const k = Math.hypot(dx, dy) / radius(Math.atan2(dy, dx));
      return STEPS.find(([to]) => k <= to)?.[1] ?? 0;
    };
    for (let y = cy - 200; y < cy + 200; y += DOT) {
      let from = cx - 300;
      let cur = 0;
      for (let x = from; x <= cx + 300; x += DOT) {
        const a = x === cx + 300 ? 0 : alphaAt(x + DOT / 2, y + DOT / 2);
        if (a === cur) continue;
        if (cur) st.fillStyle(STAIN, cur).fillRect(from, y, x - from, DOT);
        from = x;
        cur = a;
      }
    }
    // 濡れた所の小さな照り返し（2か所）
    st.fillStyle(0xffffff, 0.9).fillRect(cx - 92, cy - 52, 16, 4).fillRect(cx - 96, cy - 48, 8, 4).fillRect(cx + 84, cy + 36, 8, 4);
    st.fillStyle(0xffffff, 0.4).fillRect(cx - 76, cy - 52, 8, 4).fillRect(cx - 96, cy - 44, 4, 4).fillRect(cx + 92, cy + 36, 4, 4);
    // 濡れて寄った、短いしわ（しみのまわりから外へ。暗い線の横に明るい線）
    for (const [a, len] of [[-2.95, 44], [-1.85, 34], [-1.2, 46], [-0.45, 36], [0.1, 50], [0.8, 38], [1.75, 42], [2.2, 34], [2.85, 48]]) {
      for (let d = 0; d < len; d += DOT) {
        const r = radius(a) * 1.04;
        const x = Math.round((cx + Math.cos(a) * (190 * r + d)) / DOT) * DOT;
        const y = Math.round((cy + Math.sin(a) * (130 * r + d) + Math.sin(d / 14) * 3) / DOT) * DOT;
        const fade = 1 - d / len;
        st.fillStyle(0xb4aa96, 0.6 * fade).fillRect(x, y, DOT, DOT);
        st.fillStyle(0xffffff, 0.35 * fade).fillRect(x, y + DOT, DOT, DOT);
      }
    }
    // カーテンの揺れで、光が一度だけ染みの上を横切る帯
    this.stainLight = this.add.graphics().setDepth(3).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    this.stainLight.fillStyle(0xfff4d0, 0.14).fillPoints([{ x: -60, y: Y }, { x: 60, y: Y }, { x: 140, y: Y + 540 }, { x: 20, y: Y + 540 }], true);
    this.stainLight.fillStyle(0xfff4d0, 0.07).fillPoints([{ x: -120, y: Y }, { x: 110, y: Y }, { x: 190, y: Y + 540 }, { x: -40, y: Y + 540 }], true);
  }

  // ---------- 子どもの顔の寄り（第4部の14） ----------
  drawFaceCloseUp() {
    const Y = FACE_Y;
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x6e6458).fillRect(0, Y, 960, 540); // 薄暗い部屋の壁
    g.fillStyle(PAJAMA).fillRoundedRect(300, Y + 430, 360, 160, 60);
    g.fillStyle(SKIN).fillCircle(480, Y + 270, 180);
    g.fillStyle(HAIR).fillEllipse(480, Y + 130, 380, 170);
    g.fillStyle(HAIR).fillEllipse(330, Y + 190, 90, 160).fillEllipse(640, Y + 180, 90, 150);
    // 見開いた目
    for (const ex of [410, 550]) {
      g.fillStyle(0xffffff).fillEllipse(ex, Y + 280, 46, 54);
      g.fillStyle(0x2a1a10).fillCircle(ex, Y + 290, 13);
      g.fillStyle(0xffffff).fillCircle(ex - 4, Y + 285, 4);
    }
    g.lineStyle(4, 0x3a2a20).lineBetween(385, Y + 236, 430, Y + 244).lineBetween(575, Y + 236, 530, Y + 244); // 眉（困った形）
    g.fillStyle(0xf08070, 0.4).fillCircle(370, Y + 340, 26).fillCircle(590, Y + 340, 26);
    g.lineStyle(4, 0x8a4a3a).lineBetween(462, Y + 372, 498, Y + 370); // 口（ぎゅっと結ぶ）
    this.faceSweat = this.add.graphics().setPosition(640, Y + 210).setDepth(1);
    this.faceSweat.fillStyle(0xd8f0ff, 0.95).fillEllipse(0, 0, 14, 22).fillTriangle(-6, -4, 6, -4, 0, -20);
    this.faceSweat.fillStyle(0xffffff, 0.9).fillCircle(-2, 2, 3);
  }

  // ---------- 流れ ----------
  async run(from = 1) {
    const steps = [
      this.c1, this.c2, this.c3, this.c4,
      this.c5, this.c6, this.c7, this.c8,
      this.c9, this.c10, this.c11, this.c12,
      this.c13, this.c14,
      this.c15, this.c16, this.c17, this.c18, this.c19,
      this.cEnd,
    ];
    for (const [i, s] of steps.entries()) {
      if (this.done) return;
      // デバッグで途中から：それより前は早送り（音なし）で、絵とカメラの状態だけそろえる
      const ff = i + 1 < from;
      this.ff = ff;
      this.time.timeScale = ff ? 100 : 1;
      this.tweens.timeScale = ff ? 100 : 1;
      await s.call(this);
    }
    this.finish(false);
  }

  // ===== 第1部：目覚め（主観。約8秒） =====
  // 1. 真っ赤（まぶたの裏）。真ん中に黒い点。洪水の低い轟きが、細かく刻まれてスマホの振動になる
  async c1() {
    this.black.setAlpha(0);
    this.afterDot.setAlpha(1);
    this.snd('rumbleToBuzz', { dur: 2.4 });
    await this.wait(2000);
  }

  // 2. まぶたが開く（眠たげに、半分 → 全部）。天井。黒い点が天井に残っている。振動が遠くなる
  async c2() {
    this.snd('buzz', { vol: 0.5 });
    this.time.delayedCall(800, () => this.snd('buzz', { vol: 0.25 }));
    await this.lids(0.45, 700);
    await this.wait(250);
    await this.lids(1, 650);
    await this.wait(400);
  }

  // 3. ぱち、ぱち、ぱち。まばたきのたびに黒い点が薄くなって、消える
  async c3() {
    for (const a of [0.55, 0.22, 0]) {
      this.snd('blink');
      await this.lids(0, 110, 'Sine.easeIn');
      this.afterDot.setAlpha(a);
      await this.lids(1, 170, 'Sine.easeOut');
      await this.wait(550);
    }
  }

  // 4. 静かな天井。カーテンの隙間からの朝の光の筋。……まぶたがゆっくり閉じる（二度寝）。鳥の声が遠くに1回
  async c4() {
    this.tweens.add({ targets: this.ceilBeam, alpha: 1, duration: 600 });
    this.time.delayedCall(250, () => this.snd('birds', { vol: 0.4 }));
    await this.wait(400);
    await this.lids(0, 1100, 'Sine.easeIn');
  }

  // ===== 第2部：部屋（三人称。約14秒） =====
  // 5. 部屋の全体。朝。ベッドで子どもが布団にぐるぐる巻きで眠っている。汗、うっすら湯気。寝息、時計の秒針
  async c5() {
    this.black.setAlpha(1);
    this.lidTop.setVisible(false);
    this.lidBot.setVisible(false);
    this.cutTo(0, 0);
    this.steamOn = true;
    this.ticking = true;
    this.tween({ targets: this.black, alpha: 0, duration: 900, ease: 'Sine.easeOut' });
    this.breath = this.time.addEvent({ delay: 1500, startAt: 1200, loop: true, callback: () => this.snd('breath') });
    await this.wait(3000);
  }

  // 6. 寝返り：ゆっくり回りながら、ベッドの上を少し動いていく。止まったときには横向き（頭が足のほう）。枕が床に落ちる
  //    （自転と公転と横倒し。説明しない。動きを見せるだけ）
  async c6() {
    const kid = this.kid;
    const x0 = kid.x;
    this.snd('rustle', { dur: 0.9 });
    this.time.delayedCall(1700, () => this.snd('rustle', { dur: 0.8 }));
    // 枕が押し出されて、床に落ちる
    this.time.delayedCall(900, () => {
      this.tweens.add({ targets: this.pillow, x: 380, y: FLOOR_Y + 14, angle: -28, duration: 520, ease: 'Quad.easeIn', onComplete: () => this.snd('softThud') });
    });
    await this.counter(
      3400,
      (k) => {
        const th = k * Math.PI; // 半回転（頭と足が入れかわる）
        kid.scaleX = Math.cos(th) || 0.001; // 手前へ回る
        kid.angle = Math.sin(th) * 12; // 回りながら少し傾く
        kid.x = x0 + 90 * k; // ベッドの上を動いていく
        kid.y = BED_TOP - Math.sin(th) * 8;
      },
      'Sine.easeInOut',
    );
    // 止まった：頭は右（足のほう）。描き直して向きをそろえる
    kid.setScale(1).setAngle(0).setY(BED_TOP);
    this.kidState.s = 1;
    this.drawKid();
    await this.wait(600);
  }

  // 7. カメラがゆっくり横へ。床に開いたままの図鑑、ひっくり返った小瓶と、スーパーボール7個。静か
  async c7() {
    await this.pan(800, 2600);
    await this.wait(1400);
  }

  // 8. 枕元の台の上で、スマホが震えながら、少しずつ台の端へ動いていく。振動
  async c8() {
    this.pan(480, 1400);
    await this.wait(600);
    this.phoneScreen.fillAlpha = 1;
    for (let i = 0; i < 4; i++) {
      this.snd('buzz', { vol: 0.8 });
      this.tweens.add({ targets: this.phone, angle: { from: -3, to: 3 }, duration: 40, yoyo: true, repeat: 4 });
      await this.tween({ targets: this.phone, x: this.phone.x - 13, duration: 450, ease: 'Sine.easeOut' });
      await this.wait(150);
    }
  }

  // ===== 第3部：起きる（約8秒） =====
  // 9. スマホが台から落ちる。ごとっ。子どもががばっと起き上がる
  async c9() {
    this.pan(560, 900);
    await this.tween({ targets: this.phone, x: 210, y: FLOOR_Y + 6, angle: -80, duration: 340, ease: 'Quad.easeIn' });
    this.snd('thud');
    this.ticking = false;
    this.steamOn = false;
    this.breath?.remove();
    this.cameras.main.shake(160, 0.004);
    await this.wait(120);
    // がばっ
    Object.assign(this.kidState, { pose: 'sit', eyes: 'wide', look: 'front' });
    this.kid.x += 92;
    this.drawKid();
    this.kid.scaleY = 0.6;
    this.tween({ targets: this.kid, scaleY: 1, duration: 220, ease: 'Back.easeOut' });
    this.snd('rustle', { dur: 0.3 });
    this.bubbles.clear();
    this.bubble(this.kid.x + 40, BED_TOP - 140, 'ex', this.kid.x + 14, BED_TOP - 108);
    await this.wait(800);
    this.bubbles.clear();
    await this.wait(240);
  }

  // 10. 起き上がった拍子に、布団からスーパーボールが1つこぼれる。ぽん、ぽん、と跳ねて、床を転がって、7個のそばで止まる。
  //     8個そろったところでカメラが1秒止まる
  async c10() {
    const sx = this.kid.x - 40;
    const ball = this.makeBall(sx, BED_TOP - 30, BALLS[7]).setDepth(7);
    this.balls.push(ball);
    this.time.delayedCall(250, () => this.pan(800, 1500));
    const arc = (x0, y0, x1, y1, h, ms) =>
      this.counter(ms, (k) => {
        ball.x = x0 + (x1 - x0) * k;
        ball.y = y0 + (y1 - y0) * k - h * 4 * k * (1 - k);
      });
    await arc(sx, BED_TOP - 30, sx + 70, BED_TOP - 8, 50, 420);
    this.snd('ballBounce');
    await arc(sx + 70, BED_TOP - 8, 960, BALL_Y, 130, 600); // フットボードを越えて、床へ
    this.snd('ballBounce', { vol: 0.7 });
    ball.setDepth(4.5);
    this.snd('ballRoll');
    const xEnd = BALL_X0 + 7 * BALL_DX;
    await this.counter(1020, (k) => {
      const x0 = 960;
      ball.x = x0 + (xEnd - x0) * k;
      ball.rotation = (ball.x - x0) / 8;
    }, 'Cubic.easeOut');
    await this.wait(1000); // 8個そろった。カメラは止めたまま1秒
  }

  // 11. 子どもが止まる。自分のズボンを見下ろす。濡れている（無音）
  async c11() {
    this.pan(700, 900);
    await this.wait(500);
    Object.assign(this.kidState, { look: 'down', eyes: 'open', lean: 1 });
    this.drawKid();
    await this.wait(1500);
  }

  // 12. ゆっくり布団の端をめくる。衣擦れ
  async c12() {
    this.snd('rustle', { dur: 1.2 });
    await this.counter(1300, (k) => {
      this.kidState.flap = k;
      this.drawKid();
    }, 'Sine.easeInOut');
    await this.wait(200);
  }

  // ===== 第4部：染み（約5秒） =====
  // 13. シーツの染みの寄り（寄った絵に切り替える）。カメラは止めたまま。映った瞬間に海竜の低い声をかすかに1回。
  //     カーテンの揺れで、光が一度だけ染みを横切る
  async c13() {
    this.cutTo(0, STAIN_Y);
    this.time.delayedCall(200, () => this.snd('dragonWhisper'));
    const band = this.stainLight;
    band.setX(0);
    this.time.delayedCall(500, () => {
      this.tweens.add({ targets: band, alpha: 1, duration: 500 });
      this.tweens.add({ targets: band, x: 980, duration: 3000, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: band, alpha: 0, duration: 500, delay: 2500 });
    });
    await this.wait(4000);
  }

  // 14. 子どもの顔。汗が1滴（無音）
  async c14() {
    this.cutTo(0, FACE_Y);
    this.tween({ targets: this.faceSweat, y: this.faceSweat.y + 70, duration: 1000, ease: 'Quad.easeIn' });
    await this.wait(1000);
  }

  // ===== 第5部：母（約12秒） =====
  // 15. 部屋に戻る。子どもの頭の上に考えごとの吹き出し（海竜の小さな絵）。2秒ほど見せて、
  //     廊下の足音が聞こえたところで、ふっと消す。子どもがあわてて布団をかぶせて染みを隠す
  async c15() {
    this.cutTo(220, 0);
    const th = this.thoughtBubble(this.kid.x, BED_TOP - 104);
    th.setAlpha(0);
    await this.tween({ targets: th, alpha: 1, duration: 350 });
    await this.wait(1900);
    this.tweens.add({ targets: th, alpha: 0, duration: 300, delay: 80, onComplete: () => th.destroy() });
    for (let i = 0; i < 5; i++) this.time.delayedCall(i * 380, () => this.snd('slipper', { vol: 0.35 + i * 0.16 }));
    Object.assign(this.kidState, { look: 'front', eyes: 'wide', lean: 0, flap: 0 });
    this.drawKid();
    await this.wait(350);
    this.snd('rustle', { dur: 0.35 });
    this.kidState.sweat = 1;
    await this.counter(450, (k) => {
      this.kidState.mound = Phaser.Math.Easing.Back.Out(k);
      this.drawKid();
    });
    this.pan(480, 1100);
    await this.wait(1200);
  }

  // 16. ドアが開く。廊下の光が四角く床に落ちる。母親の後ろ姿の影（エプロン。顔ははっきり描かない）
  async c16() {
    this.snd('doorOpen');
    this.tweens.add({ targets: this.hallLight, fillAlpha: 1, duration: 500 });
    this.tweens.add({ targets: this.floorLight, alpha: 1, duration: 600 });
    await this.tween({ targets: this.door, scaleX: 0.18, duration: 600, ease: 'Sine.easeOut' });
    await this.tween({ targets: this.mom, alpha: 1, duration: 400 });
    await this.wait(1000);
  }

  // 17. 母親の吹き出しに時計のマーク。子どもの吹き出しに「…」。母親が盛り上がった布団を見て「？」（声は出さない）
  async c17() {
    const mx = this.mom.x + 46;
    const kx = this.kid.x + 30;
    this.bubble(mx, FLOOR_Y - 210, 'clock', this.mom.x + 14, FLOOR_Y - 172);
    await this.wait(800);
    this.bubble(kx, BED_TOP - 140, 'dots', this.kid.x + 8, BED_TOP - 110);
    await this.wait(700);
    // 布団の山のほうを見る
    this.drawMom(1);
    this.bubbles.clear();
    this.bubble(kx, BED_TOP - 140, 'dots', this.kid.x + 8, BED_TOP - 110);
    this.bubble(mx, FLOOR_Y - 210, 'q', this.mom.x + 14, FLOOR_Y - 172);
    await this.wait(1000);
  }

  // 18. 母親がカーテンを一気に開ける。朝の光が部屋いっぱいに入る。床の8個のスーパーボールが、夢の中の玉のようにきらっと光る
  //     カーテンの音。鳥の声と朝の音が一気に戻る
  async c18() {
    this.bubbles.clear();
    this.drawMom(0);
    this.pan(760, 1100);
    const walk = this.time.addEvent({ delay: 120, loop: true, callback: () => (this.mom.y = FLOOR_Y - (this.mom.y === FLOOR_Y ? 3 : 0)) });
    await this.tween({ targets: this.mom, x: 670, duration: 900, ease: 'Sine.easeInOut' });
    walk.remove();
    this.mom.y = FLOOR_Y;
    this.snd('curtain');
    this.tweens.add({ targets: [this.curtainL], scaleX: 0.22, duration: 260, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: [this.curtainR], scaleX: -0.22, duration: 260, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: this.windowGlow, fillAlpha: 0.6, duration: 300 });
    this.tweens.add({ targets: this.brighten, fillAlpha: 0.2, duration: 380 });
    this.beam.setVisible(false);
    const flood = this.add.graphics().setDepth(14).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    flood.fillStyle(0xfff0c0, 0.22).fillPoints([{ x: 602, y: 72 }, { x: 818, y: 72 }, { x: 1280, y: 540 }, { x: 520, y: 540 }], true);
    this.tweens.add({ targets: flood, alpha: 1, duration: 380 });
    this.snd('birds');
    this.time.delayedCall(350, () => this.snd('birds'));
    this.time.delayedCall(200, () => this.snd('distantCar'));
    this.time.delayedCall(900, () => this.snd('birds'));
    // スーパーボールがきらっ（ひとつずつ）
    this.balls.forEach((b, i) => {
      this.time.delayedCall(300 + i * 70, () => {
        const sp = this.add.star(b.x - 2, b.y - 3, 4, 1.5, 7, 0xffffff, 1).setDepth(16).setScale(0);
        this.tweens.add({ targets: sp, scale: 1.2, angle: 45, duration: 220, yoyo: true, onComplete: () => sp.destroy() });
        if (i % 2 === 0) this.snd('glint');
      });
    });
    await this.wait(1100);
  }

  // 19. 子どもがまぶしい窓を見る。目を細める。……光の中に、黒い点がふっと浮かんで、薄れて消える。ボス戦の高い耳鳴りを、ごく小さく
  async c19() {
    Object.assign(this.kidState, { look: 'window', eyes: 'squint', sweat: 0 });
    this.drawKid();
    await this.wait(500);
    const cam = this.cameras.main;
    const dot = this.add.circle(712 - cam.scrollX + 16, 160, 7, 0x000000, 1).setScrollFactor(0).setDepth(30).setAlpha(0);
    this.snd('kiinSoft');
    this.tweens.add({ targets: dot, alpha: 0.85, duration: 300, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: dot, x: dot.x + 24, y: dot.y + 14, duration: 1500, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: dot, alpha: 0, duration: 900, delay: 600, ease: 'Sine.easeIn' });
    await this.wait(1500);
    dot.destroy();
  }

  // → ゆっくり暗転して、タイトルへ
  async cEnd() {
    Sound.stopAll(0.8);
    this.tweens.killTweensOf(this.black);
    await this.tween({ targets: this.black, alpha: 1, duration: 1600, ease: 'Sine.easeIn' });
    await this.wait(300);
  }

  finish(skipped) {
    if (this.done) return;
    this.done = true;
    this.skip?.stop();
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    Music.stop(1);
    const go = () => this.scene.start(GameState.mode === 'challenge' ? 'Result' : 'Title'); // チャレンジは、このあとクリアタイム
    if (skipped) {
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.time.delayedCall(450, go);
    } else go();
  }
}
