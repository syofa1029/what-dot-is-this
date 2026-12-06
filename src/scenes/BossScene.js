import Phaser from 'phaser';
import { Sound } from '../systems/Sound.js';
import { FONT } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Player } from '../objects/Player.js';
import { ensureIntroTextures } from '../objects/BossIntro.js';
import * as A from '../objects/BossAttacks.js';
import { Music } from '../systems/Music.js';
import { hitStop, shockRing } from '../systems/Feel.js';
import { Run } from '../systems/Run.js';
import { UltCutIn } from '../objects/UltCutIn.js';

// ボス戦（DESIGN.md「ボス戦」、boss-phases.md）。赤い部屋で、3つのフェーズのあとピンチ（大技）。
// 登場ムービーで割れた画面の奥の「赤い炎の空間」がそのまま戦いの場になる。画面1枚ぶんで、カメラは動かない（登場の降臨で見上げるときだけ）。
//
//   フェーズ1「黒点」：触手の叩きつけ・放物線のフレア弾・床を這う影
//   フェーズ2「灼熱」：燃える叩きつけ（床が燃え続ける）・目の光線（横一直線／床をなぞる）
//   フェーズ3「黒点群」：部屋が暗くなる。目が5つ（攻撃のあと、本物だけがまばたきする）、攻撃が2つ同時、フレアの雨、最後の意地悪
//   ピンチ：「おのれ……」→ 左右から溶岩の波 → 光って開いた中央のエレベーターへ逃げ込む → 逃走パート（PlanetStage）へ
//
// 共通ルール
//   - 攻撃を受けても、フェーズは続く（systems/Run.js）。少し弾かれて1秒点滅（無敵）し、あおりを言われる。
//     チャレンジモードではライフの数（config/rules.js）だけ受けると死亡して「これ何点？」から
//   - 目を踏めるのは、攻撃を1セットしのいで目が降りてきたときだけ。各フェーズ3回踏むと次へ
//   - フェーズのあいだのセリフは、一度見たら自動で飛ばす（セーブの bossTalkSeen）
//   - 今いるフェーズはセーブする（bossPhase）。タイトルの「つづきから」はそのフェーズの最初から
// フェーズ名は画面に出さない。

const { W, FLOOR_Y, FX_DEPTH, STAND_BEAM_Y, JUMP_BEAM_Y } = A;
const FIRST_ATTACK_DELAY = 500; // フェーズが始まってから最初の攻撃までに足す間（ミリ秒）
const ELEV_X = W / 2;
const BOSS_Y = 34; // 本体の中心（上半分は画面の外）
const EYE_R = 18;
const EYE_LOW_Y = FLOOR_Y - 46; // 降りてきた目の中心（立ったまま跳べば上に乗れる高さ）
const STOMPS = 3; // 各フェーズで踏む回数
const DARK_DEPTH = 20;
const EYES_DEPTH = FX_DEPTH + 2; // 本体の目は暗闇の中でも見える
const LOW_EYE_DEPTH = FX_DEPTH + 1;
const START_X = 300;
const EDGE_PAD = 40; // 画面が揺れても端が見えないよう、背景・暗闇・床は画面より少し大きく作る

// 本体の大きな目の並び（フェーズ1・2は3つ、フェーズ3は5つ）
const LAYOUT = {
  3: [[-180, 46], [0, 60], [180, 46]],
  5: [[-240, 40], [-120, 56], [0, 64], [120, 56], [240, 40]],
};
const P3_LANES = [110, 290, 480, 670, 850]; // フェーズ3で5つの目が降りる場所

// テストプレイで調整する前提の初期値
// フェーズ1：踏んだ回数ごとの強さ
//   slams：叩きつけの回数、gap：攻撃の間隔（ms）、flares：フレア弾の数、crawlers：床を這う影の数、
//   eyeTime：目が降りている時間、eyeFlare：目が降りている間のフレア弾の間隔（0 なら撃たない）、double：叩きつけを2本ずつ
const P1_ROUNDS = [
  { slams: 3, gap: 1400, flares: 2, crawlers: 0, eyeTime: 4500, eyeFlare: 0, double: false },
  { slams: 3, gap: 1200, flares: 3, crawlers: 1, eyeTime: 4000, eyeFlare: 2200, double: false },
  { slams: 4, gap: 1050, flares: 3, crawlers: 2, eyeTime: 3600, eyeFlare: 1700, double: true },
];
// フェーズ2：踏むたびに攻撃の間隔を縮める倍率
const P2_SPEED = [1, 0.88, 0.76];
const P2_EYE_TIME = 4500;
const P3_EYE_TIME = 6000;
// フェーズ3で5つの目が降りているあいだ、本体から撃つフレア弾の間隔（ミリ秒）。
// 攻撃のあとに本物の目がまばたきするので、降りてからも本物を見分ける機会を作る（next.md 5）
const P3_EYE_FLARE = 2400;

// まばたき（next.md 5）：ボスの目は、攻撃が終わった直後に一度まばたきする（閉じて開くまで BLINK_MS）。
// フェーズ3では、まばたきするのは本物の目だけ（偽物は焼きついた残像なので、まばたきしない）。目が降りてくる・戻るあいだはしない。
// フェーズ1・2も同じ見た目・長さ・音（伏線）
const BLINK_MS = 250;
const BLINK_GAP_MS = 450; // 攻撃がいくつか続けて終わっても、まばたきはこの間隔より詰めない
const ATTACK_KINDS = new Set(['slam', 'flare', 'crawler', 'hbeam', 'sweep', 'eyeShot', 'rain', 'barrage', 'volley']); // 燃え跡・破片・溶岩は数えない
// フェーズ3：セットごとの強さ（踏まれた回数 0 / 1 / 2 → 1〜3セット目）。弾幕の中身は BossAttacks.js の BARRAGE_SETS
//   pairs：前半の「横の光線（立っている高さ）→ 横の光線（ジャンプの高さ）」の組の数（1組ごとに燃える叩きつけ2回）
//   sweeps：後半の「床をなぞる光線＋左右の目からの狙い撃ち＋燃える叩きつけ」の回数
//   gap：攻撃と攻撃の間隔の倍率（小さいほど速い）、rainSpeed：フレアの雨の速さ（px/秒）、volleySpeed：後半の狙い撃ちの速さの倍率
const P3_SETS = [
  { pairs: 1, sweeps: 1, gap: 1, rainSpeed: 420, volleySpeed: 1 },
  { pairs: 2, sweeps: 2, gap: 0.85, rainSpeed: 460, volleySpeed: 1.1 },
  { pairs: 2, sweeps: 2, gap: 0.75, rainSpeed: 500, volleySpeed: 1.2 },
];
const P3_TRAIL_LIFE = 2.0; // フェーズ3の床をなぞる光線の燃え跡（秒）
const PINCH_LAVA_SECONDS = 10;

// フェーズごとの見た目（段階が上がったと分かるように）
//   rim：本体のふちの炎の色、aura：まわりにまとわりつく炎、dark：部屋を暗くする、shake：ときどき揺れる、heat：画面の明るさ
const LOOK = {
  1: { rim: 0xff6a20, aura: null, dark: false, shake: false, heat: 0 },
  2: { rim: 0xffc850, aura: 0xffb040, dark: false, shake: true, heat: 0.14 },
  3: { rim: 0x8a1838, aura: 0xd02848, dark: true, shake: false, heat: 0 },
  // 最終奥義：フェーズ3の暗さのまま始まり、技名のあと（溶岩）は明るくなる（LIT）
  pinch: { rim: 0xff3010, aura: 0xff5020, dark: true, shake: false, heat: 0 },
  pinchLit: { rim: 0xff3010, aura: 0xff5020, dark: false, shake: true, heat: 0.2 },
};

// ---------- セリフ（boss-lines.md。すべてボスの声） ----------
// 流れを止めないセリフ：字幕だけ1.5秒ほど出す（戦いは止めない）
const START_LINES = {
  1: '見抜いたところで、何が変わる',
  2: '焦げ跡ひとつ残さず、消してやろう',
  3: '闇の中で、本物の目を探してみろ',
};
// 踏まれたとき（踏んだ回数ごと。3回目はフェーズのあいだへ進むのでない）
const STOMP_LINES = {
  1: { 1: '……ほう', 2: '小さき者が、よく跳ねる' },
  2: { 1: 'ぐ……熱いだろう？　もっと燃えろ', 2: 'なぜだ……なぜ見える' },
  3: { 1: 'この姿を見せたのは、お前が初めてだ' },
};
const FAKE_LINE = 'はずれだ'; // 偽の目を踏んだ（そのフェーズの挑戦で最初の1回だけ）
const TRICK_DODGED_LINE = '……よけた、だと？';
// ミスしてやり直すときのあおり（同じフェーズで続けてミスした回数で変わる）
const TAUNTS = [
  { upTo: 2, lines: ['点は点のまま、消えるがいい', '遅い', '見えていないではないか'] },
  { upTo: 5, lines: ['何度来ても同じだ', 'まだやるのか'] },
  { upTo: Infinity, lines: ['……しぶといな', 'その執念だけは、認めてやろう'] },
];
// 流れを止めるセリフ（一度見たら飛ばす／短くする）
const LINE_T12 = '……まだ、見えているのか';
const LINE_T23 = 'ならば、すべての点を見よ';
const ULT_RAGE = 'おのれ……おのれ、おのれおのれ……！';
const ULT_CHARGE = 'よかろう。ならば、この部屋ごと灼き尽くしてくれる';
const ULT_ESCAPE = '逃がすものか……どこまでも追ってやる';
const SKIP_HOLD_MS = 700;
const SUBTITLE_CHAR_MS = 40; // ボスのセリフを1文字ずつ表示する間隔

export class BossScene extends Phaser.Scene {
  constructor() {
    super('Boss');
  }

  create(data) {
    ensureIntroTextures(this);
    ensureLightTexture(this);
    this.gen = 0; // フェーズを始め直すたび・ミスするたびに増やす。古い流れの続き（await の後）を止めるため
    this.busy = false;
    this.ended = false;
    this.phase = 1;
    this.stomps = 0;
    this.hazards = [];
    this.lowEyes = []; // 降りてきている目
    this.eyeResolve = null;
    this.eyeHold = false;
    this.realSlot = null;
    this.blinkStart = -1e9; // 最後のまばたきが始まった時刻
    this.eyesMoving = false; // 目が降りてくる・戻るあいだ（まばたきしない）
    this.darkAlpha = 0;
    this.doorsOpen = false;
    this.subtitle = null;
    this.missCount = 0;
    this.skipWaiters = new Set();
    this.ultSkip = false;
    this.ultObjs = [];
    this.dripEvent = null;
    this.events.once('shutdown', () => {
      this.stopUltSkip();
      Sound.stopAll(0.2);
    });

    const cam = this.cameras.main;
    cam.setBackgroundColor('#2a0302');
    this.physics.world.setBounds(0, 0, W, 540);

    this.makeBackground();
    this.makeFloor();
    this.makeElevator();
    this.makeBoss();
    this.bossGlow = this.add.graphics().setDepth(FX_DEPTH - 1); // 最終奥義で本体が内側から光る（暗闇の上に描く）
    this.darkRT = this.add.renderTexture(-EDGE_PAD, -EDGE_PAD, W + EDGE_PAD * 2, 540 + EDGE_PAD * 2).setOrigin(0).setDepth(DARK_DEPTH).setVisible(false);

    const fromIntro = data?.from === 'intro';
    this.introOpts = { short: !!data?.short, skipped: !!data?.skipped }; // 登場ムービーの短い版／飛ばしてきた
    const startX = fromIntro ? Phaser.Math.Clamp(data?.px ?? START_X, 60, W - 60) : START_X;
    this.player = new Player(this, startX, FLOOR_Y, 1);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.floor);
    this.hint = this.add.text(0, 0, '↑', { fontFamily: FONT, fontSize: '16px', color: '#ffffff' }).setOrigin(0.5).setDepth(60).setVisible(false);

    const phase = fromIntro ? 1 : data?.phase ?? GameState.data.bossPhase ?? 1;
    this.beginPhase(phase, fromIntro ? 'intro' : 'resume');
  }

  // ---------- 見た目 ----------
  makeBackground() {
    // 赤い炎の色がよみがえった巨大な空間（ムービーの最後の画面と同じ絵から始める）
    this.add.image(W / 2, 270, 'intro-fire').setDisplaySize(W + EDGE_PAD * 2, 540 + EDGE_PAD * 2).setDepth(-20);
    const pulse = this.add.rectangle(-EDGE_PAD, -EDGE_PAD, W + EDGE_PAD * 2, 540 + EDGE_PAD * 2, 0xff8030, 0).setOrigin(0).setDepth(-19);
    this.tweens.add({ targets: pulse, fillAlpha: { from: 0, to: 0.12 }, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    for (let i = 0; i < 60; i++) {
      const e = this.add.circle(Math.random() * W, 540 + Math.random() * 200, 1 + Math.random() * 2.5, Math.random() < 0.5 ? 0xffd080 : 0xff7030, 0.85).setDepth(-18);
      this.tweens.add({ targets: e, y: -20, x: e.x + (Math.random() - 0.5) * 120, duration: 2800 + Math.random() * 3200, repeat: -1, delay: Math.random() * 3000 });
    }
    // 画面の熱さ（フェーズ2・ピンチで背景を明るくする。本体の黒さは変えない）
    this.heat = this.add.rectangle(-EDGE_PAD, -EDGE_PAD, W + EDGE_PAD * 2, 540 + EDGE_PAD * 2, 0xffa040, 0).setOrigin(0).setDepth(-17).setBlendMode(Phaser.BlendModes.ADD);
  }

  makeFloor() {
    // 黒い岩の床（ふちが炎の色に光る）
    this.floorGfx = this.add.graphics().setDepth(5);
    this.floorGfx.fillStyle(0x120605).fillRect(-EDGE_PAD, FLOOR_Y, W + EDGE_PAD * 2, 540 + EDGE_PAD - FLOOR_Y);
    this.floorGfx.fillStyle(0xff7a2a, 0.75).fillRect(-EDGE_PAD, FLOOR_Y, W + EDGE_PAD * 2, 2);
    this.floorGfx.fillStyle(0xff5a1a, 0.18).fillRect(-EDGE_PAD, FLOOR_Y + 2, W + EDGE_PAD * 2, 6);
    this.floor = this.add.zone(W / 2, FLOOR_Y + 50, W, 100);
    this.physics.add.existing(this.floor, true);
  }

  // 正面向きのエレベーター（赤い部屋にあったもの）。ピンチで光って扉が開く
  makeElevator() {
    const w = 92;
    const h = 136;
    const left = ELEV_X - w / 2;
    const top = FLOOR_Y - h;
    this.elevTop = top;
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x000000, 0.3).fillEllipse(ELEV_X, FLOOR_Y + 2, w + 120, 12);
    g.fillStyle(0x1b1418).fillRect(left - 50, top - 26, w + 100, h + 26);
    g.fillStyle(0x050304).fillRect(left, top, w, h);
    this.elevInside = this.add.rectangle(left, top, w, h, 0xfff0c0, 0).setOrigin(0).setDepth(0.2); // 開いた扉の奥の光
    const doorW = w / 2;
    this.doorClosedL = left;
    this.doorClosedR = left + doorW;
    this.doorL = this.add.rectangle(left, top, doorW, h, 0xb8b2a0).setOrigin(0).setDepth(1).setStrokeStyle(1, 0x6b6658);
    this.doorR = this.add.rectangle(left + doorW, top, doorW, h, 0xb8b2a0).setOrigin(0).setDepth(1).setStrokeStyle(1, 0x6b6658);
    const front = this.add.graphics().setDepth(2);
    front.fillStyle(0x1b1418).fillRect(left - 50, top, 50, h).fillRect(left + w, top, 50, h);
    this.lamp = this.add.triangle(ELEV_X, top - 15, 0, 12, 14, 12, 7, 0, 0x5a1a10).setDepth(2);
    this.elevGlow = this.add.rectangle(ELEV_X, top + h / 2 - 13, w + 110, h + 36, 0xffe0a0, 0).setDepth(-1).setBlendMode(Phaser.BlendModes.ADD);
    this.elevParts = [g, this.doorL, this.doorR, front, this.lamp];
  }

  // 本体：黒い染みのような巨体。ふちが炎で揺らめき、たくさんの小さな目と、弱点の大きな目
  makeBoss() {
    const c = this.add.container(W / 2, BOSS_Y).setDepth(3);
    let seed = 7;
    const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const blobs = [];
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand());
      blobs.push([Math.cos(a) * d * 300, -30 + Math.sin(a) * d * 95, 40 + rand() * 50]);
    }
    const tongues = [];
    for (let i = 0; i < 22; i++) {
      const x = -300 + i * 28 + rand() * 10;
      tongues.push([x, 40 + Math.cos((x / 300) * 1.4) * 50, 30 + rand() * 50, rand() * 8 - 4]);
    }
    const rim = this.add.graphics();
    const body = this.add.graphics();
    for (const [x, y, r] of blobs) body.fillStyle(0x0a0304).fillCircle(x, y, r);
    this.tweens.add({ targets: rim, alpha: { from: 0.65, to: 1 }, scaleX: { from: 0.99, to: 1.02 }, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    c.add([rim, body]);

    // 目は暗闇（フェーズ3）の中でも見えるよう、別の入れ物で本体の上に重ねる（位置は毎フレーム本体に合わせる）
    const eyesC = this.add.container(W / 2, BOSS_Y).setDepth(EYES_DEPTH);
    const small = [];
    for (let i = 0; i < 9; i++) {
      const g = this.add.graphics().setPosition(-250 + i * 62 + rand() * 20, -30 + rand() * 50);
      small.push(g);
      eyesC.add(g);
    }
    this.boss = { c, eyesC, rim, blobs, tongues, small, smallOpen: small.map(() => 0), squint: false };
    this.bodyEyes = [];
    this.drawRim(LOOK[1].rim);
    this.bossBob = this.tweens.add({ targets: c, y: BOSS_Y + 6, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // 小さな目の瞬き
    this.time.addEvent({
      delay: 400,
      loop: true,
      callback: () => {
        if (this.boss.holdEyes) return; // 登場で降りてくる間は、1つずつ開けていく
        const i = Math.floor(Math.random() * small.length);
        this.boss.smallOpen[i] = this.boss.smallOpen[i] ? 0 : 1;
      },
    });
  }

  drawRim(color) {
    const { rim, blobs, tongues } = this.boss;
    rim.clear();
    for (const [x, y, r] of blobs) rim.fillStyle(color, 0.45).fillCircle(x, y, r + 12);
    for (const [x, top, len, dx] of tongues) rim.fillStyle(color, 0.55).fillTriangle(x - 10, top, x + 10, top, x + dx, top + len);
  }

  // 大きな目の並びを作り直す（3つ／5つ）
  setEyeLayout(n) {
    if (this.bodyEyes.length === n) return;
    for (const e of this.bodyEyes) e.g.destroy();
    this.bodyEyes = LAYOUT[n].map(([x, y]) => {
      const g = this.add.graphics().setPosition(x, y);
      this.boss.eyesC.add(g);
      return { g, x, y, state: 'closed' };
    });
  }

  // 'closed' 閉じている / 'opening' 開いていく（登場） / 'open' 開いてこちらを見る / 'squint' 細めている / 'out' 降りている（穴だけ） / 'hurt' 踏まれて閉じた / 'hidden'
  drawBodyEyes() {
    const p = this.player;
    const c = this.boss.c;
    const now = this.time.now;
    const s = this.bodyEyes.length === 5 ? 0.9 : 1.1;
    this.bodyEyes.forEach((e, i) => {
      const g = e.g;
      g.clear();
      const dir = Math.sign(p.x - (c.x + e.x));
      const blinkT = this.isRealSlot(i) ? this.blinkOpen(now) : 1; // 偽物（フェーズ3の本物以外）は、まばたきしない
      if (e.state === 'hidden') return;
      // 弾幕を撃つ前の予告：撃つ目が光る
      if ((this.eyeCharge?.[i] ?? 0) > now) g.fillStyle(0xfff0a0, 0.45 + 0.35 * Math.sin(now / 30)).fillCircle(0, 0, 32 * s);
      if (e.state === 'out') {
        g.fillStyle(0x000000).fillEllipse(0, 0, 44 * s, 22 * s);
        g.lineStyle(2, 0xff6a20, 0.6).strokeEllipse(0, 0, 44 * s, 22 * s);
      } else if (e.state === 'rage') {
        // 真っ赤に見開いた目（最終奥義）
        g.fillStyle(0x000000).fillEllipse(0, 0, 50 * s, 34 * s);
        g.fillStyle(0xff2a10).fillEllipse(0, 0, 44 * s, 30 * s);
        g.fillStyle(0x5a0000).fillCircle(dir * 5 * s, 0, 9 * s);
        g.fillStyle(0xfff0c0).fillEllipse(dir * 5 * s, 0, 2.5 * s, 14 * s);
      } else if (e.state === 'open') A.drawEyeAt(g, 0, 0, s, dir, false, blinkT);
      else if (e.state === 'opening') A.drawEyeAt(g, 0, 0, s, dir, false, this.eyeOpenK ?? 0); // 登場の 8e：ゆっくり開く
      else if (e.state === 'squint') A.drawEyeAt(g, 0, 0, s, dir, false, 0.28);
      else {
        g.lineStyle(3, e.state === 'hurt' ? 0xc82a14 : 0xff7a30, 0.9);
        g.beginPath();
        g.arc(0, -10 * s, 22 * s, Phaser.Math.DegToRad(30), Phaser.Math.DegToRad(150));
        g.strokePath();
      }
    });
    this.boss.small.forEach((g, i) => {
      g.clear();
      if (!this.boss.smallOpen[i]) {
        g.lineStyle(1.5, 0xff7a30, 0.8).lineBetween(-6, 0, 6, 0);
        return;
      }
      const dir = Math.sign(p.x - (c.x + g.x));
      const h = this.boss.squint ? 2.5 : 7;
      g.fillStyle(0xf4e6d0).fillEllipse(0, 0, 14, h);
      g.fillStyle(0x9a1a0c).fillCircle(dir * 2, 0, Math.min(3, h / 2));
      g.fillStyle(0x000000).fillRect(dir * 2 - 0.5, -h / 3, 1, (h * 2) / 3);
    });
  }

  // まばたきの開き具合（1 開いている → 0 閉じる → 1）
  blinkOpen(now) {
    const k = (now - this.blinkStart) / BLINK_MS;
    if (k < 0 || k >= 1) return 1;
    return Math.abs(1 - 2 * k);
  }

  // その目が本物か（フェーズ1・2は全部本物。フェーズ3は realSlot だけ）
  isRealSlot(i) {
    return this.phase !== 3 || i === this.realSlot;
  }

  // 攻撃が終わった：本物の目が一度まばたきする（「ぱち」）。目が降りてくる・戻るあいだはしない。見える本物の目がなければしない
  blinkAfterAttack() {
    const now = this.time.now;
    if (this.eyesMoving || this.ended || now - this.blinkStart < BLINK_GAP_MS) return;
    const bodyOpen = this.bodyEyes.some((e, i) => e.state === 'open' && this.isRealSlot(i));
    const lowOpen = this.lowEyes.some((e) => e.real && e.low && e.open > 0.5 && !e.resigned);
    if (!bodyOpen && !lowOpen) return;
    this.blinkStart = now;
    Sound.play('eyeBlink');
  }

  eyePos(slot) {
    const c = this.boss.c;
    const e = this.bodyEyes[slot];
    return { x: c.x + e.x, y: c.y + e.y };
  }

  bodyPoint(dx, dy) {
    return { x: this.boss.c.x + dx, y: this.boss.c.y + dy };
  }

  // フェーズごとの見た目にする
  applyLook(phase) {
    const look = LOOK[phase];
    this.drawRim(look.rim);
    this.auraEvent?.remove();
    this.auraEvent = null;
    if (look.aura) this.auraEvent = this.time.addEvent({ delay: 60, loop: true, callback: () => this.spawnAura(look.aura, phase === 3) });
    this.atmoEvent?.remove();
    this.atmoEvent = null;
    if (look.shake) this.atmoEvent = this.time.addEvent({ delay: 1700, loop: true, callback: () => this.cameras.main.shake(250, 0.0015) });
    this.heat.fillAlpha = look.heat;
    this.darkAlpha = look.dark ? 1 : 0;
    this.darkRT.setVisible(look.dark);
  }

  // 本体のまわりにまとわりつく炎（暗闇の中では、これで本体の形がうっすら分かる）
  spawnAura(color, aboveDark) {
    const c = this.boss.c;
    const a = Math.random() * Math.PI;
    const x = c.x + Math.cos(a) * (300 + Math.random() * 30);
    const y = c.y - 20 + Math.sin(a) * (120 + Math.random() * 20);
    const f = this.add.ellipse(x, y, 7, 14, color, 0.85).setDepth(aboveDark ? FX_DEPTH - 2 : 2.5);
    this.tweens.add({ targets: f, y: y - 26 - Math.random() * 20, alpha: 0, scaleX: 0.3, duration: 600 + Math.random() * 300, onComplete: () => f.destroy() });
  }

  // ---------- 流れ ----------
  // mode：'intro' 登場ムービーから / 'resume' つづきから・デバッグ / 'retry' ミスから / 'transition' 前のフェーズから
  async beginPhase(phase, mode) {
    const gen = ++this.gen;
    const p = this.player;
    if (mode !== 'retry') this.missCount = 0; // 同じフェーズで続けてミスした回数（あおりが変わる）
    this.phase = phase;
    this.stomps = 0;
    this.trickDone = false;
    this.saidFake = false;
    this.stopDrips();
    this.realSlot = null;
    this.eyesMoving = false;
    this.eyeCharge = {}; // 弾幕の予告で光っている目（slot → 光り終わる時刻）
    this.ended = false;
    this.busy = true;
    this.clearHazards();
    this.clearLowEyes();
    p.lock();
    GameState.set({ bossPhase: phase });
    this.applyLook(phase);
    this.boss.squint = false;
    this.bossBob.resume();

    // BGM：フェーズ1は重いテンポ、2は速く熱く、3は暗く速く激しく（最終奥義は runPinch で）
    // 登場ムービーからのときは、降臨のあと（セリフのところ）で鳴らす
    if (phase !== 'pinch' && mode !== 'intro') Music.play(`boss${phase}`);
    if (phase === 'pinch') return this.runPinch(gen, mode);

    this.setBossGlow(0);
    this.setEyeLayout(phase === 3 ? 5 : 3);
    for (const e of this.bodyEyes) e.state = phase === 3 ? 'open' : 'closed';
    if (mode === 'intro') {
      if (!(await this.entrance(gen))) return; // 降臨から始まりのセリフまで
    } else if (mode === 'retry') {
      this.cameras.main.fadeIn(200, 0, 0, 0);
    } else if (mode === 'resume') {
      this.cameras.main.fadeIn(400, 0, 0, 0);
      if (!(await this.w(gen, 400))) return;
    }
    if (mode !== 'intro') {
      if (phase !== 3) this.bodyEyes[0].state = 'open';
      if (mode === 'retry') this.say(this.taunt()); // やり直し：あおり（戦いは止めない）
      if (!(await this.w(gen, mode === 'retry' ? 250 : 450))) return;
    }
    this.busy = false;
    p.unlock();
    if (mode !== 'retry' && mode !== 'intro') this.say(START_LINES[phase]); // 始まりのセリフ（戦いは止めない。登場からのときは entrance で出した）
    // 最初の攻撃までの間を少し長く（心の準備）。最初の攻撃だけ予告も長い（BossAttacks.js の firstWarnMul）
    if (!(await this.w(gen, FIRST_ATTACK_DELAY))) return;
    this.firstWarn = { at: null, extra: 0 };
    this.fight(gen);
  }

  // 登場（降臨）：ムービーで割れた画面の奥の、炎の空間から（boss-intro2.md）
  //   8a. 炎の空間。エレベーターと、小さなプレイヤーだけ。上のほうは暗い（1.5秒。炎のごうごうだけ）
  //       プレイヤーを小さく残すのが大事（大きさを比べる相手がいると、ボスの大きさが伝わる）
  //   8b. 上から影が落ちてくる。床とエレベーターが暗くなる。ボスはまだ見えない（1.5秒。低い地鳴り）。影が先、体があと
  //   8c. 画面の上のふちから、黒いしずくが垂れてくる。ふちが黒く染まっていく（1秒。しずくの落ちる音）
  //   8d. ボスがゆっくり降りてくる。カメラも少し上へ振る（見上げる）。体が画面に入るにつれて、小さな目が1つずつ開く
  //       （3秒。地鳴りが大きくなる。目が開くたびに小さな音）
  //   8e. 止まる。最後に大きな目が開いて、プレイヤーを見る（1秒。無音）
  //   8f. セリフ「見抜いたところで、何が変わる」。ボスが止まりきってから出す（2.5秒）。カメラは戦いの前に元の位置へ戻す
  // 2回目以降の短い版は 8d〜8f だけを短く（約3秒）。いつでも Enter 長押しで飛ばせる（ムービーを飛ばしてきたときは、ここも飛ばす）
  // セリフまで出したら true（そのあと beginPhase が操作を戻して、最初の攻撃へ）
  async entrance(gen) {
    const p = this.player;
    const c = this.boss.c;
    const cam = this.cameras.main;
    const { short, skipped } = this.introOpts ?? {};
    ensureTopDarkTexture(this);
    this.ultSkip = !!skipped;
    if (!skipped) this.allowUltSkip();
    const snd = (name, o) => {
      if (!this.ultSkip) Sound.play(name, o);
    };
    this.bossBob.pause();
    this.boss.holdEyes = true; // 小さな目の瞬きを止める（降りてくる間に1つずつ開ける）
    this.boss.smallOpen = this.boss.small.map(() => 0);
    c.y = -260;
    c.setDepth(7); // 降りてくる間は、影（shade）より手前
    const parts = [this.floorGfx, ...this.elevParts, p];
    const top = this.add.image(W / 2, -EDGE_PAD, 'boss-top-dark').setOrigin(0.5, 0).setDisplaySize(W + EDGE_PAD * 2, 260).setDepth(2.9); // 上のほうの暗さ
    const shade = this.add.rectangle(-EDGE_PAD, -EDGE_PAD, W + EDGE_PAD * 2, 540 + EDGE_PAD * 2, 0x000000, 0).setOrigin(0).setDepth(6); // 落ちてくる影
    const drips = this.add.graphics().setDepth(8); // 上のふちの黒い染みと、しずく
    const drops = Array.from({ length: 11 }, (_, i) => ({ x: 30 + i * 84 + Math.random() * 50, at: Math.random() * 0.55, len: 16 + Math.random() * 30, sounded: false }));
    let roar = null;
    const LOOK_UP = -34; // 見上げるときのカメラ（背景は上下に EDGE_PAD ぶん大きいので、その中に収める）
    const ease = Phaser.Math.Easing.Sine.InOut;
    const order = Phaser.Utils.Array.Shuffle(this.boss.small.map((_, i) => i)); // 小さな目が開く順
    const finish = () => {
      top.destroy();
      shade.destroy();
      drips.destroy();
      roar?.stop(0.15);
      c.setDepth(3);
      c.y = BOSS_Y;
      cam.setScroll(0, 0);
      cam.shakeEffect.reset();
      this.boss.holdEyes = false;
      this.boss.smallOpen = this.boss.small.map(() => 1);
      this.bodyEyes[0].state = 'open';
      this.stopUltSkip();
      this.ultSkip = false;
      this.bossBob.resume();
    };
    // 降りてくる（k：0〜1）。体が画面に入ってきた小さな目から、順に開く
    const descend = (k, { pan = true, eyesFrom = 0.3 } = {}) => {
      c.y = -260 + (BOSS_Y + 260) * ease(k);
      if (pan) cam.setScroll(0, LOOK_UP * ease(Math.min(1, k / 0.6)));
      this.boss.small.forEach((g, i) => {
        if (this.boss.smallOpen[i]) return;
        const rank = order.indexOf(i);
        const inView = c.y + g.y > cam.scrollY + 14;
        if ((inView && k >= eyesFrom + rank * 0.065) || k >= 1) {
          this.boss.smallOpen[i] = 1;
          snd('smallEye');
        }
      });
    };
    // 大きな目が開く（k：0〜1）。音は鳴らさない（無音）
    const openEye = (k) => {
      this.bodyEyes[0].state = k >= 1 ? 'open' : 'opening';
      this.eyeOpenK = Phaser.Math.Clamp((k - 0.25) / 0.55, 0, 1);
    };

    if (short) {
      for (const o of parts) o.setAlpha(1);
      snd('bossRise');
      if (!(await this.ecut(gen, 1300, (k) => descend(k, { pan: false, eyesFrom: 0.2 })))) return finish(), false;
      if (!(await this.ecut(gen, 500, openEye))) return finish(), false;
      finish();
      Music.play('boss1');
      this.say(START_LINES[1]);
      return this.w(gen, 1200);
    }

    // 8a. 炎の空間。エレベーターと、小さなプレイヤーだけ。上のほうは暗い（炎のごうごうだけ）
    for (const o of parts) o.setAlpha(0);
    if (!this.ultSkip) roar = Sound.start('fireRoar');
    if (!(await this.ecut(gen, 1500, (k) => parts.forEach((o) => o.setAlpha(Math.min(1, k * 2)))))) return finish(), false;

    // 8b. 上から影が落ちてくる。床とエレベーターが暗くなる（低い地鳴り）
    snd('rumble', { dur: 1.7, vol: 0.55 });
    const shadeTo = 0.5;
    if (
      !(await this.ecut(
        gen,
        1500,
        (k) => {
          shade.fillAlpha = shadeTo * k;
          top.setDisplaySize(W + EDGE_PAD * 2, 260 + 280 * k);
        },
        'Sine.easeIn',
      ))
    )
      return finish(), false;

    // 8c. 上のふちから、黒いしずくが垂れてくる。ふちが黒く染まっていく（しずくの落ちる音）
    const dripsAt = (t, alpha) =>
      drawDrips(drips, drops, t, alpha, (d) => {
        if (d.sounded) return;
        d.sounded = true;
        snd('drip');
      });
    if (!(await this.ecut(gen, 1000, (k) => dripsAt(k, 1)))) return finish(), false;

    // 8d. ボスがゆっくり降りてくる。カメラも少し上へ（見上げる）。地鳴りが大きくなる
    snd('rumble', { dur: 3.1, vol: 1.3 });
    if (!this.ultSkip) cam.shake(3000, 0.0022);
    if (
      !(await this.ecut(gen, 3000, (k) => {
        descend(k);
        shade.fillAlpha = shadeTo * (1 - 0.5 * k);
        dripsAt(1 + 2.2 * k, 1 - 0.5 * k);
      }))
    )
      return finish(), false;

    // 8e. 止まる。最後に大きな目が開いて、プレイヤーを見る（無音）
    cam.shakeEffect.reset();
    roar?.stop(0.12);
    roar = null;
    if (!(await this.ecut(gen, 1000, openEye))) return finish(), false;

    // 8f. 止まりきってから、セリフ。カメラは元の位置へ戻す（戦いが始まる前に）
    Music.play('boss1');
    this.say(START_LINES[1]);
    if (
      !(await this.ecut(gen, 2500, (k) => {
        const u = ease(Math.min(1, k / 0.7));
        cam.setScroll(0, LOOK_UP * (1 - u));
        shade.fillAlpha = shadeTo * 0.5 * (1 - u);
        top.setAlpha(1 - u);
        dripsAt(3.2 + k, 0.5 * (1 - u));
      }))
    )
      return finish(), false;
    finish();
    return true;
  }

  // 登場の1カット：ms かけて fn(k)（k：0〜1）を呼ぶ。Enter 長押しで飛ばすと、すぐ fn(1) にして終わる。終わったあと、まだ同じ流れなら true
  ecut(gen, ms, fn, ease = 'Linear') {
    if (this.ultSkip) {
      fn(1);
      return Promise.resolve(gen === this.gen);
    }
    return new Promise((resolve) => {
      let ended = false;
      const done = () => {
        if (ended) return;
        ended = true;
        this.skipWaiters.delete(done);
        tw.remove();
        fn(1);
        resolve(gen === this.gen);
      };
      const tw = this.tweens.addCounter({ from: 0, to: 1, duration: ms, ease, onUpdate: (t) => fn(t.getValue()), onComplete: done });
      this.skipWaiters.add(done);
    });
  }

  async fight(gen) {
    while (this.stomps < STOMPS) {
      const stomped = await this.runSet(gen);
      if (gen !== this.gen) return;
      if (!stomped) continue;
      this.stomps += 1;
      if (this.stomps < STOMPS && this.phase !== 3) {
        if (!(await this.w(gen, 700))) return;
        this.bodyEyes[this.stomps].state = 'open'; // 効果音：まぶたが開く湿った音
        Sound.play('eyeOpen');
        if (!(await this.w(gen, 500))) return;
      } else if (this.stomps < STOMPS) {
        if (!(await this.w(gen, 900))) return;
      }
    }
    // このフェーズを越えた
    this.busy = true;
    this.player.lock();
    this.clearHazards();
    let next;
    if (this.phase === 1) {
      if (!(await this.transition12(gen))) return;
      next = 2;
    } else if (this.phase === 2) {
      if (!(await this.transition23(gen))) return;
      next = 3;
    } else next = 'pinch';
    this.beginPhase(next, 'transition');
  }

  runSet(gen) {
    if (this.phase === 1) return this.set1(gen);
    if (this.phase === 2) return this.set2(gen);
    return this.set3(gen);
  }

  // フェーズ1：叩きつけ・フレア弾・床を這う影 → 目が降りてくる
  async set1(gen) {
    const R = P1_ROUNDS[this.stomps];
    const p = this.player;
    const w = (ms) => this.w(gen, ms);
    for (let i = 0; i < R.slams; i++) {
      const tx = Phaser.Math.Clamp(p.x + Phaser.Math.Between(-30, 30), 40, W - 40);
      A.slam(this, tx);
      if (R.double) A.slam(this, tx < W / 2 ? tx + Phaser.Math.Between(260, 380) : tx - Phaser.Math.Between(260, 380));
      if (i < R.crawlers) {
        const away = p.x < W / 2 ? 1 : -1;
        A.crawler(this, i % 2 === 0 ? away : -away, 190 + this.stomps * 20);
      }
      if (!(await w(R.gap * 0.55))) return false;
      if (i < R.flares) this.flare1();
      if (!(await w(R.gap * 0.45))) return false;
    }
    if (!(await w(700))) return false;
    return this.eyesDown(gen, { eyeTime: R.eyeTime, eyeFlare: R.eyeFlare });
  }

  flare1() {
    A.flare(this, this.bodyPoint(Phaser.Math.Between(-220, 220), 80), this.player.x + Phaser.Math.Between(-50, 50));
  }

  // フェーズ2：燃える叩きつけ ×3 → 光線（横） → 燃える叩きつけ ×2 → 光線（なぞり） → 床が燃えている最中に目が降りてくる
  async set2(gen) {
    const f = P2_SPEED[this.stomps];
    const p = this.player;
    const w = (ms) => this.w(gen, ms);
    const fireSlam = () => A.slam(this, p.x + Phaser.Math.Between(-20, 20), { preview: 0.5, stay: 0.3, style: 'fire', burnLife: 3 });
    for (let i = 0; i < 3; i++) {
      fireSlam();
      if (!(await w(650 * f))) return false;
    }
    if (!(await w(300 * f))) return false;
    const side = p.x < W / 2 ? 1 : -1; // 遠い側の端から撃つ
    A.hbeam(this, { y: Math.random() < 0.5 ? STAND_BEAM_Y : JUMP_BEAM_Y, side, root: () => this.bodyPoint(side * 200, 70) });
    if (!(await w(1900 * f))) return false;
    for (let i = 0; i < 2; i++) {
      fireSlam();
      if (!(await w(650 * f))) return false;
    }
    if (!(await w(200))) return false;
    const slot = this.stomps;
    A.sweep(this, { source: () => this.eyePos(slot) });
    if (!(await w(3600))) return false;
    if (!(await w(300))) return false;
    return this.eyesDown(gen, { eyeTime: P2_EYE_TIME });
  }

  // フェーズ3（暗闇）：前半（横の光線2種＋燃える叩きつけ）→ フレアの雨 → 弾幕 → 後半（床をなぞる光線＋燃える叩きつけ＋左右の目からの狙い撃ち）
  // → 5つの目が降りてくる。強さはセットごと（P3_SETS、弾幕は BossAttacks.js の BARRAGE_SETS）
  async set3(gen) {
    const p = this.player;
    const w = (ms) => this.w(gen, ms);
    const set = Math.min(this.stomps, P3_SETS.length - 1);
    const S = P3_SETS[set];
    const f = S.gap;
    this.realSlot = Phaser.Math.Between(0, 4); // 本物の目（攻撃のあとに、これだけがまばたきする）
    const fireSlam = () => A.slam(this, p.x + Phaser.Math.Between(-20, 20), { preview: 0.5, stay: 0.3, style: 'fire', burnLife: 3 });
    const eyes = {
      eyePos: (slot) => this.eyePos(slot),
      chargeEye: (slot, sec) => (this.eyeCharge[slot] = this.time.now + sec * 1000),
      aimAt: () => ({ x: p.x, y: p.y - 13 }),
    };

    // 前半：横の光線（立っている高さ）→ すぐに横の光線（ジャンプの高さ）。その間に燃える叩きつけを2回
    for (let i = 0; i < S.pairs; i++) {
      const side = p.x < W / 2 ? 1 : -1;
      A.hbeam(this, { y: STAND_BEAM_Y, side, root: () => this.bodyPoint(side * 220, 70) });
      if (!(await w(300 * f))) return false;
      fireSlam();
      if (!(await w(750 * f))) return false;
      A.hbeam(this, { y: JUMP_BEAM_Y, side: -side, root: () => this.bodyPoint(-side * 220, 70) });
      if (!(await w(750 * f))) return false;
      fireSlam();
      if (!(await w(1400 * f))) return false;
    }

    // フレアの雨（3回。すき間の位置が少しずつずれる。数はそのままで、セットごとに少し速く）
    let gap = this.pickRainGap(p.x, 200, S.rainSpeed);
    for (let i = 0; i < 3; i++) {
      A.flareRain(this, gap, { speed: S.rainSpeed });
      if (!(await w(1100))) return false;
      gap = this.pickRainGap(gap, 160, S.rainSpeed, 64);
    }
    if (!(await w(1300))) return false;

    // 弾幕：本体の5つの目から、輪 → らせん → 狙い撃ち → 波（3セット目は最後に一斉射撃）。火の玉がすべて消えるまで
    const bar = A.barrage(this, { set, ...eyes });
    while (this.hazards.includes(bar)) if (!(await w(100))) return false;
    if (!(await w(300))) return false;

    // 後半：床をなぞる光線に、左右の目からの狙い撃ち（3連射）と燃える叩きつけを重ねる。
    // 2回目は、1回目の燃え跡が消えてから（燃え跡の上を走って逃げることになるため）
    for (let i = 0; i < S.sweeps; i++) {
      const sw = A.sweep(this, { source: () => this.eyePos(2), trailLife: P3_TRAIL_LIFE });
      if (!(await w(900 * f))) return false;
      A.volley(this, { speedMul: S.volleySpeed, ...eyes });
      if (!(await w(800 * f))) return false;
      fireSlam();
      while (this.hazards.includes(sw)) if (!(await w(100))) return false;
      if (i < S.sweeps - 1 && !(await w(1000))) return false;
    }
    if (!(await w(400))) return false;
    return this.eyesDown(gen, { eyeTime: P3_EYE_TIME, eyeFlare: P3_EYE_FLARE });
  }

  // フレアの雨のすき間：near から range 以内（前のすき間から minShift 以上ずらす）で、
  // 火の玉が頭の高さに着く頃にほかの攻撃（燃えている床など）がない場所を選ぶ（すき間に立てないと、よける道がなくなる）
  pickRainGap(near, range, speed, minShift = 0) {
    const arrive = 0.8 + (FLOOR_Y - 24 + 8) / speed; // 予告 + 頭の高さまで落ちる時間
    const free = (x) => {
      const r = new Phaser.Geom.Rectangle(x - 4, FLOOR_Y - 24, 8, 24);
      return !this.hazards.some((h) => h.predict && [arrive - 0.2, arrive, arrive + 0.15].some((d) => h.predict(r, d)));
    };
    for (let k = 0; k < 40; k++) {
      const shift = (Math.random() < 0.5 ? -1 : 1) * Phaser.Math.Between(minShift, range);
      const x = Phaser.Math.Clamp(near + shift, 40, W - 40);
      if (Math.abs(x - near) >= minShift && free(x)) return x;
    }
    return Phaser.Math.Clamp(near, 40, W - 40);
  }

  // 目が茎（触手）の先についたまま床近くまで降りてくる。本物を踏めたら true
  async eyesDown(gen, { eyeTime, eyeFlare = 0 }) {
    const p = this.player;
    const slots = this.phase === 3 ? [0, 1, 2, 3, 4] : [this.stomps];
    this.eyesMoving = true; // 降りてくるあいだは、まばたきしない（降りてきた瞬間に分かってしまわないように）
    for (const slot of slots) {
      let tx;
      if (this.phase === 3) tx = P3_LANES[slot];
      else {
        // プレイヤーから少し離れたところ（真上に落ちてこないように）。燃えている床の上は避ける
        const sideDir = p.x < W / 2 ? 1 : -1;
        tx = Phaser.Math.Clamp(p.x + sideDir * Phaser.Math.Between(150, 260), 80, W - 80);
      }
      const o = this.eyePos(slot);
      this.bodyEyes[slot].state = 'out';
      const e = {
        slot,
        real: this.phase !== 3 || slot === this.realSlot,
        x: o.x,
        y: o.y,
        low: false,
        stompable: false,
        open: 1,
        swell: 0,
        resigned: false,
        stalk: this.add.graphics().setDepth(LOW_EYE_DEPTH),
        gfx: this.add.graphics().setDepth(LOW_EYE_DEPTH + 0.5),
      };
      this.lowEyes.push(e);
      this.tweens.add({ targets: e, x: tx, y: EYE_LOW_Y, duration: 900, ease: 'Sine.easeInOut' });
    }
    // 効果音：ずるずると伸びる音（目が何個降りてきても1回だけ）
    Sound.play('stalk');
    if (!(await this.w(gen, 950))) return (this.eyesMoving = false), false;
    this.eyesMoving = false;
    for (const e of this.lowEyes) {
      e.low = true;
      e.stompable = true;
    }

    const flareEvent = eyeFlare ? this.time.addEvent({ delay: eyeFlare, loop: true, callback: () => gen === this.gen && this.flare1() }) : null;
    this.eyeHold = false;
    const stomped = await new Promise((resolve) => {
      this.eyeResolve = resolve;
      const arm = () =>
        this.time.delayedCall(eyeTime, () => {
          if (gen !== this.gen) return;
          if (this.eyeHold) arm(); // 最後の意地悪のあと、観念した目は待ち続ける
          else resolve(false);
        });
      arm();
    });
    this.eyeResolve = null;
    flareEvent?.remove();
    if (gen !== this.gen) return false;
    for (const e of this.lowEyes) {
      e.low = false;
      e.stompable = false;
    }
    if (stomped) {
      // 踏まれた：目が閉じ、巨体がもだえる（セリフは戦いを止めない）
      // 効果音：低い悲鳴、ぶよっとした踏みごたえ
      Sound.play('stomp');
      const line = STOMP_LINES[this.phase]?.[this.stomps + 1];
      if (line) this.say(line);
      this.cameras.main.shake(400, 0.01);
      this.cameras.main.flash(180, 255, 80, 40);
      const c = this.boss.c;
      this.tweens.add({ targets: c, x: { from: W / 2 - 10, to: W / 2 }, duration: 80, repeat: 5, yoyo: true, onComplete: () => (c.x = W / 2) });
    }
    // 上へ戻る（戻るあいだも、まばたきしない）
    this.eyesMoving = true;
    const back = this.lowEyes.map((e) => {
      const o = this.eyePos(e.slot);
      return this.tweenP({ targets: e, x: o.x, y: o.y, duration: 650, ease: 'Sine.easeIn' });
    });
    await Promise.all(back);
    this.eyesMoving = false;
    if (gen !== this.gen) return false;
    for (const e of this.lowEyes) {
      const be = this.bodyEyes[e.slot];
      be.state = stomped && e.real && this.phase !== 3 ? 'hurt' : 'open';
    }
    // 破裂した偽の目も、本体の上で開き直す
    if (this.phase === 3) for (const be of this.bodyEyes) be.state = 'open';
    this.clearLowEyes();
    return stomped;
  }

  // 偽の目を踏んだ：0.3秒ふくらんで（予告）、破裂して炎が飛び散る
  burstFake(e) {
    const gen = this.gen;
    e.stompable = false;
    e.low = false;
    if (!this.saidFake) {
      this.saidFake = true;
      this.say(FAKE_LINE);
    }
    // 効果音：ぶくっとふくらむ → 破裂「パン」
    Sound.play('pop');
    this.tweens.add({
      targets: e,
      swell: 1,
      duration: 300,
      onComplete: () => {
        if (gen !== this.gen) return;
        A.eyeBurst(this, e.x, e.y);
        this.bodyEyes[e.slot].state = 'out';
        e.gfx.destroy();
        e.stalk.destroy();
        this.lowEyes = this.lowEyes.filter((x) => x !== e);
      },
    });
  }

  // 最後の意地悪（フェーズ3の3回目、1回だけ）：踏みに来たところで本物の目がサッとよけ、着地するところへ光線を撃つ。
  // よけたら目が観念して止まり、踏めるようになる
  async trick(e) {
    const gen = this.gen;
    const p = this.player;
    this.trickDone = true;
    this.eyeHold = true;
    e.stompable = false;
    let d = p.x < e.x ? 1 : -1;
    let nx = e.x + d * 140;
    if (nx < 60 || nx > W - 60) {
      d = -d;
      nx = e.x + d * 140;
    }
    // 効果音：ひゅっとよける音
    Sound.play('dodge');
    await this.tweenP({ targets: e, x: nx, y: FLOOR_Y - 22, duration: 150, ease: 'Quad.easeOut' });
    if (gen !== this.gen) return;
    const dir = Math.sign(p.x - nx) || -d;
    A.eyeShot(this, { x: nx + dir * 16, y: A.STAND_BEAM_Y, dir });
    if (!(await this.w(gen, 900))) return;
    // よけられた：観念して止まる（半分閉じた目のまま、踏まれるのを待つ）
    this.say(TRICK_DODGED_LINE);
    e.resigned = true;
    await this.tweenP({ targets: e, y: EYE_LOW_Y, duration: 250 });
    if (gen !== this.gen) return;
    e.low = true;
    e.stompable = true;
  }

  // ---------- フェーズのあいだ ----------
  // 1→2：動きを止め、目を細める。「……まだ、見えているのか」。白く光り、炎がまとわりつく
  async transition12(gen) {
    this.bossBob.pause();
    for (const e of this.bodyEyes) e.state = 'squint';
    this.boss.squint = true;
    if (!(await this.w(gen, 600))) return false;
    if (!(await this.talk(gen, 't12', LINE_T12))) return false;
    // 効果音：ボッと炎が燃え上がる
    Sound.play('flameUp');
    this.cameras.main.flash(400, 255, 255, 255);
    this.applyLook(2);
    this.boss.squint = false;
    this.bossBob.resume();
    return this.w(gen, 900);
  }

  // 2→3：苦しむように揺れ、表面の黒い点が分裂して増える。「ならば、すべての点を見よ」。部屋の明かりが落ちる
  async transition23(gen) {
    const c = this.boss.c;
    // 効果音：苦しむうなり
    Sound.play('agony');
    this.cameras.main.shake(1200, 0.006);
    this.tweens.add({ targets: c, x: { from: W / 2 - 12, to: W / 2 + 12 }, duration: 90, repeat: 6, yoyo: true, onComplete: () => (c.x = W / 2) });
    for (const e of this.bodyEyes) e.state = 'hidden';
    // 黒い点がまず2つ、それから5つに分かれる
    const spots = LAYOUT[5].map(() => this.add.circle(0, 60, 14, 0x000000).setStrokeStyle(2, 0xff4020, 0.8));
    spots.forEach((s) => this.boss.eyesC.add(s));
    await this.tweenP({ targets: spots, x: (t, k, v, i) => (i < 2 ? -60 : 60), duration: 400, ease: 'Sine.easeOut' });
    if (gen !== this.gen) return false;
    await Promise.all(spots.map((s, i) => this.tweenP({ targets: s, x: LAYOUT[5][i][0], y: LAYOUT[5][i][1], duration: 600, ease: 'Back.easeOut' })));
    if (gen !== this.gen) return false;
    if (!(await this.talk(gen, 't23', LINE_T23))) return false;
    // 部屋の明かりが落ちる
    this.darkRT.setVisible(true);
    await this.tweenP({ targets: this, darkAlpha: { from: 0, to: 1 }, duration: 1000 });
    spots.forEach((s) => s.destroy());
    return gen === this.gen;
  }

  // ---------- 最終奥義（ピンチ） ----------
  // 1. 怒り（約2秒）→ 2. 力をためる（約3秒。揺れが少しずつ強くなる）→ 3. カットイン（約3秒）→ 4. 地鳴り（約2秒）→ 5. 一息（約1.5秒）
  //   → 6. 溶岩：ドンと左右から巨大な波、天井からしずく。中央のエレベーターが光って扉が開く
  //   → 逃げ込むと「逃がすものか……」で扉が閉まり、逃走パートへ（3〜5 は objects/UltCutIn.js）
  // 1〜5 のあいだは動けない。一度見たら Enter 長押しで飛ばせる。やり直し（retry）では 1〜5 を地鳴りだけ（約2秒）にしてから溶岩へ
  async runPinch(gen, mode) {
    const p = this.player;
    this.setEyeLayout(5);
    for (const e of this.bodyEyes) e.state = 'open';
    this.doorsOpen = false;
    this.doorL.x = this.doorClosedL;
    this.doorR.x = this.doorClosedR;
    this.elevInside.fillAlpha = 0;
    this.lamp.setFillStyle(0x5a1a10);
    this.tweens.killTweensOf(this.elevGlow);
    this.elevGlow.fillAlpha = 0;
    this.setBossGlow(0);
    if (mode === 'retry') {
      // やり直し：1〜5 を短く（地鳴りだけ、約2秒）してから溶岩へ
      this.cameras.main.fadeIn(200, 0, 0, 0);
      this.ultFinalState();
      this.say(this.taunt()); // あおり（流れは止めない）
      const cut = new UltCutIn(this, gen);
      this.ultObjs.push(cut);
      const ok = await cut.rumble();
      this.ultCleanup();
      if (!ok) return;
    } else {
      if (mode === 'resume') this.cameras.main.fadeIn(400, 0, 0, 0);
      const seen = (GameState.data.bossTalkSeen ?? []).includes('ultimate');
      this.ultSkip = false;
      if (seen) this.allowUltSkip();
      const ok = await this.ultIntro(gen);
      this.stopUltSkip();
      if (!ok) return;
      if (!seen) GameState.set({ bossTalkSeen: [...(GameState.data.bossTalkSeen ?? []), 'ultimate'] });
      this.ultFinalState();
    }
    // 6. 溶岩：ドンと大きな音とともに、左右から溶岩の波
    // 効果音：ドン、地鳴り、溶岩が押し寄せる音（溶岩のうなりは、溶岩の危険物が消えるまで鳴り続ける）
    Sound.play('lavaSlam');
    this.cameras.main.shake(400, 0.014);
    Sound.play('quake', { dur: 1.5 });
    A.lavaWaves(this, PINCH_LAVA_SECONDS);
    this.startDrips(gen);
    this.busy = false;
    p.unlock();
    // 中央のエレベーターが光って、扉が開く
    // 効果音：「チン」
    Sound.play('ding');
    this.lamp.setFillStyle(0xffe070);
    this.tweens.add({ targets: this.elevGlow, fillAlpha: { from: 0.1, to: 0.35 }, duration: 500, yoyo: true, repeat: -1 });
    if (!(await this.w(gen, 700))) return;
    Sound.play('doorOpen');
    this.tweens.add({ targets: this.doorL, x: this.doorClosedL - 40, duration: 700, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: this.doorR, x: this.doorClosedR + 40, duration: 700, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: this.elevInside, fillAlpha: 0.35, duration: 700 });
    if (!(await this.w(gen, 700))) return;
    this.doorsOpen = true;
  }

  // 最終奥義の 1〜3。最後まで（またはスキップして）進んだら true、ミスなどで流れが変わったら false
  async ultIntro(gen) {
    const c = this.boss.c;
    const cam = this.cameras.main;
    const sw = (ms) => this.sw(gen, ms);
    this.ultObjs = [];

    // 1. 怒り：激しく震え、5つの目がすべて真っ赤に見開く。セリフは1文字ずつ速く出し、画面が揺れる
    // 効果音：怒りのうなり（1文字ごとに「ゴッ」）
    this.bossBob.pause();
    Music.stop(0.6); // 怒り：音楽が消え、うなりだけになる
    for (const e of this.bodyEyes) e.state = 'rage';
    this.boss.smallOpen = this.boss.small.map(() => 1);
    const quake = this.tweens.add({ targets: c, x: { from: W / 2 - 10, to: W / 2 + 10 }, duration: 50, repeat: -1, yoyo: true });
    this.ultObjs.push({ destroy: () => quake.stop() });
    for (let i = 1; i <= ULT_RAGE.length; i++) {
      this.showSubtitle(ULT_RAGE.slice(0, i), { hold: true, big: true, type: false, shake: true });
      cam.shake(70, 0.006);
      if (ULT_RAGE[i - 1] !== '…') Sound.play('rageHit');
      if (!(await sw(55))) return false;
      if (this.ultSkip) return this.ultSkipped(gen);
    }
    if (!(await sw(800))) return false;
    if (this.ultSkip) return this.ultSkipped(gen);
    quake.stop();
    c.x = W / 2;

    // 2. 力をためる：部屋がさらに暗くなり、画面じゅうの火の粉が本体の中心へ吸い込まれる。体が内側から 黒→赤→白 と光る
    // 効果音：ごうごうと吸い込む音が、だんだん高くなる
    Sound.play('inhale', { dur: 2.8 });
    this.hideSubtitle();
    this.darkRT.setVisible(true);
    this.tweens.add({ targets: this, darkAlpha: 1.05, duration: 800 });
    for (let i = 0; i < 90; i++) {
      const e = this.add.circle(Math.random() * W, 60 + Math.random() * 470, 1.5 + Math.random() * 2, Math.random() < 0.5 ? 0xffd080 : 0xff7030).setDepth(FX_DEPTH + 2);
      this.ultObjs.push(e);
      this.tweens.add({
        targets: e,
        x: c.x + (Math.random() - 0.5) * 40,
        y: c.y + 20 + (Math.random() - 0.5) * 20,
        alpha: { from: 1, to: 0.3 },
        delay: Math.random() * 1800,
        duration: 700 + Math.random() * 600,
        ease: 'Cubic.easeIn',
        onComplete: () => e.setVisible(false),
      });
    }
    const glow = { k: 0 };
    this.tweens.add({ targets: glow, k: 1, duration: 3000, ease: 'Sine.easeIn', onUpdate: () => this.setBossGlow(glow.k) });
    this.ultObjs.push({ destroy: () => this.tweens.killTweensOf(glow) });
    // 吸い込みに合わせて、画面の揺れが少しずつ強くなる
    const t0 = this.time.now;
    const rumble = this.time.addEvent({
      delay: 120,
      loop: true,
      callback: () => cam.shake(130, 0.0006 + 0.007 * Math.min(1, (this.time.now - t0) / 3000) ** 1.5),
    });
    this.ultObjs.push({ destroy: () => rumble.remove() });
    if (!(await sw(500))) return false;
    if (this.ultSkip) return this.ultSkipped(gen);
    this.showSubtitle(ULT_CHARGE, { hold: true });
    if (!(await sw(2500))) return false;
    if (this.ultSkip) return this.ultSkipped(gen);

    rumble.remove();

    // 3〜5. カットイン → 地鳴り → 一息（objects/UltCutIn.js）
    this.hideSubtitle();
    if (!(await sw(250))) return false; // 一瞬止まる（無音）
    if (this.ultSkip) return this.ultSkipped(gen);
    // 暗闇はここで晴れる
    cam.flash(300, 255, 255, 255);
    this.darkAlpha = 0;
    this.darkRT.setVisible(false);
    this.setBossGlow(1);
    const cut = new UltCutIn(this, gen);
    this.ultObjs.push(cut);
    // 割れて色が戻ったら、溶岩の前の見た目へ（明るく、本体は内側から赤く灼けたまま）
    this.onCutInShattered = () => {
      this.applyLook('pinchLit');
      for (const e of this.bodyEyes) e.state = 'rage';
      this.setBossGlow(0.62);
    };
    for (const step of [() => cut.cutIn(), () => cut.rumble(), () => cut.breath()]) {
      const ok = await step();
      if (this.ultSkip) return this.ultSkipped(gen);
      if (!ok || gen !== this.gen) return false;
    }
    this.ultCleanup();
    return gen === this.gen;
  }

  // スキップされた：途中の演出を片づけて、溶岩の直前の状態へ
  ultSkipped(gen) {
    this.ultCleanup();
    this.hideSubtitle(true);
    this.cameras.main.flash(250, 255, 255, 255);
    return gen === this.gen;
  }

  ultCleanup() {
    for (const o of this.ultObjs ?? []) o.destroy();
    this.ultObjs = [];
    this.boss.c.x = W / 2;
  }

  // 溶岩が始まるときの見た目（と、最高潮の曲）：明るくなり、本体は内側から赤く灼けたまま、目は真っ赤に見開いたまま
  ultFinalState() {
    Music.play('ultimate');
    this.applyLook('pinchLit');
    this.darkAlpha = 0;
    this.darkRT.setVisible(false);
    for (const e of this.bodyEyes) e.state = 'rage';
    this.setBossGlow(0.62);
    this.bossBob.resume();
    this.hideSubtitle(true);
  }

  // 本体が内側から光る：k = 0 黒（光らない）→ 0.5 赤 → 1 白
  setBossGlow(k) {
    const g = this.bossGlow;
    g.clear();
    if (k <= 0) return;
    const lerp = (a, b, t) => {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(a), Phaser.Display.Color.ValueToColor(b), 100, Math.round(Phaser.Math.Clamp(t, 0, 1) * 100));
      return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
    };
    const at = (t) => (t < 0.5 ? lerp(0x0a0304, 0xd01808, t / 0.5) : lerp(0xd01808, 0xfff4e0, (t - 0.5) / 0.5));
    const outer = at(k);
    const inner = at(Math.min(1, k + 0.25)); // 内側ほど先に明るくなる
    for (const [x, y, r] of this.boss.blobs) g.fillStyle(outer, 1).fillCircle(x, y, r);
    for (const [x, y, r] of this.boss.blobs) g.fillStyle(inner, 1).fillCircle(x * 0.55, -10 + (y + 10) * 0.55, r * 0.55);
  }

  // 天井から落ちる溶岩のしずく（半分はプレイヤーのあたりを狙う）
  startDrips(gen) {
    this.stopDrips();
    this.dripEvent = this.time.addEvent({
      delay: 850,
      loop: true,
      callback: () => {
        if (gen !== this.gen || this.ended) return;
        const x = Math.random() < 0.5 ? this.player.x + Phaser.Math.Between(-40, 40) : Phaser.Math.Between(20, W - 20);
        A.lavaDrip(this, x);
      },
    });
  }

  stopDrips() {
    this.dripEvent?.remove();
    this.dripEvent = null;
  }

  // 5. 逃げ込んだ：扉が閉まる直前に「逃がすものか……どこまでも追ってやる」
  async enterElevator() {
    Music.stop(2.5);
    const p = this.player;
    this.ended = true;
    this.busy = true;
    this.stopDrips();
    p.lock();
    this.hint.setVisible(false);
    p.setDepth(0.5); // 扉の奥へ
    await this.tweenP({ targets: p, x: ELEV_X, duration: 250 });
    this.showSubtitle(ULT_ESCAPE, { hold: true, shake: true });
    await this.wait(1600);
    // 効果音：扉が閉まる
    Sound.play('doorClose');
    this.tweens.add({ targets: this.doorL, x: this.doorClosedL, duration: 500, ease: 'Sine.easeInOut' });
    await this.tweenP({ targets: this.doorR, x: this.doorClosedR, duration: 500, ease: 'Sine.easeInOut' });
    this.hideSubtitle();
    this.cameras.main.shake(600, 0.01);
    await this.wait(700);
    // 逃走パートへ：ここから本当の名前を出してよい。エレベーターの外周は惑星の順に並び直り、最初の「回す」で水星へ
    Sound.stopAll(0.6);
    GameState.set({ phase: 'escape', escapeAt: -1, revolutions: 0, starOrbs: [], bossPhase: 'pinch' });
    this.cameras.main.fadeOut(700, 0, 0, 0);
    await this.wait(750);
    this.scene.start('PlanetStage', { entry: 'escape' });
  }

  // ---------- スキップ（最終奥義の 1〜3。一度見たら Enter 長押し） ----------
  allowUltSkip() {
    this.stopUltSkip();
    let downSince = null;
    const onDown = (e) => {
      if (e.code === 'Enter' && downSince === null) downSince = performance.now(); // 押しっぱなしで始まっても、キーリピートで拾う
    };
    const onUp = (e) => {
      if (e.code === 'Enter') downSince = null;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    this.skipHint = this.add
      .text(W - 12, 528, 'Enter 長押しでスキップ', { fontFamily: FONT, fontSize: '12px', color: '#ffffff' })
      .setOrigin(1, 1)
      .setAlpha(0.7)
      .setDepth(80);
    const watch = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (downSince === null || performance.now() - downSince < SKIP_HOLD_MS) return;
        this.ultSkip = true;
        for (const done of [...this.skipWaiters]) done();
        this.stopUltSkip();
      },
    });
    this.skipOff = () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      watch.remove();
      this.skipHint?.destroy();
      this.skipHint = null;
    };
  }

  stopUltSkip() {
    this.skipOff?.();
    this.skipOff = null;
  }

  // スキップで途中でも終わる待ち時間。待ったあと、まだ同じ流れなら true
  sw(gen, ms) {
    if (this.ultSkip) return Promise.resolve(gen === this.gen);
    return new Promise((resolve) => {
      const done = () => {
        this.skipWaiters.delete(done);
        ev.remove();
        resolve(gen === this.gen);
      };
      const ev = this.time.delayedCall(ms, done);
      this.skipWaiters.add(done);
    });
  }

  // ---------- セリフ（字幕。すべてボスの声：少し大きく、赤みのある色） ----------
  // type：1文字ずつ表示する（ボスの声なので、文字送りの音は低い）。shake：怒ったセリフは文字を小刻みに震わせる
  // ms（消えるまで）は、全部表示し終わってから数える
  showSubtitle(text, { hold = false, ms = 1500, big = false, type = true, shake = false } = {}) {
    if (!this.subtitle) {
      this.subtitle = this.add
        .text(480, 492, '', { fontFamily: FONT, fontSize: '27px', color: '#ff9c84', stroke: '#1a0000', strokeThickness: 5 })
        .setOrigin(0.5)
        .setDepth(60);
    }
    const s = this.subtitle;
    this.tweens.killTweensOf(s);
    this.subtitleTimer?.remove();
    this.subtitleTyping?.remove();
    this.subtitleShake = shake;
    s.setPosition(480, 492).setAlpha(1).setFontSize(big ? 32 : 27);
    const chars = Array.from(text);
    const done = () => {
      s.setText(text);
      if (!hold) this.subtitleTimer = this.time.delayedCall(ms, () => this.hideSubtitle());
    };
    if (!type || chars.length <= 1) {
      done();
      return;
    }
    let shown = 0;
    s.setText('');
    this.subtitleTyping = this.time.addEvent({
      delay: SUBTITLE_CHAR_MS,
      repeat: chars.length - 1,
      callback: () => {
        shown += 1;
        s.setText(chars.slice(0, shown).join(''));
        if (shown % 2 === 1 && !/[\s　、。…！？「」]/.test(chars[shown - 1])) Sound.play('text', { low: true });
        if (shown >= chars.length) done();
      },
    });
  }

  hideSubtitle(now = false) {
    this.subtitleTimer?.remove();
    this.subtitleTyping?.remove();
    this.subtitleShake = false;
    const s = this.subtitle;
    if (!s) return;
    this.tweens.killTweensOf(s);
    if (now) s.setAlpha(0);
    else this.tweens.add({ targets: s, alpha: 0, duration: 200 });
  }

  // 流れを止めないセリフ：字幕だけ1.5秒ほど
  say(text) {
    if (text) this.showSubtitle(text, { ms: 1500 });
  }

  // やり直すときのあおり（同じフェーズで続けてミスするほど変わる）
  taunt() {
    const n = this.missCount ?? 1;
    const tier = TAUNTS.find((t) => n <= t.upTo);
    return Phaser.Utils.Array.GetRandom(tier.lines);
  }

  // 流れを止めるセリフ（フェーズのあいだ）。一度見たら自動で飛ばす
  async talk(gen, key, text) {
    const seen = GameState.data.bossTalkSeen ?? [];
    if (seen.includes(key)) return gen === this.gen;
    GameState.set({ bossTalkSeen: [...seen, key] });
    // 効果音：低くひびく声
    Sound.play('voice');
    this.showSubtitle(text, { hold: true });
    const ok = await this.w(gen, 2300);
    this.hideSubtitle();
    if (!ok) return false;
    return this.w(gen, 250);
  }

  // ---------- 危険物 ----------
  addHazard(h) {
    this.hazards.push(h);
  }

  removeHazard(h) {
    const i = this.hazards.indexOf(h);
    if (i < 0) return;
    this.hazards.splice(i, 1);
    h.destroy();
  }

  clearHazards() {
    for (const h of [...this.hazards]) this.removeHazard(h);
  }

  clearLowEyes() {
    for (const e of this.lowEyes) {
      this.tweens.killTweensOf(e);
      e.gfx.destroy();
      e.stalk.destroy();
    }
    this.lowEyes = [];
  }

  // ---------- 攻撃を受けた ----------
  // 少し後ろ（向いている向きの反対）に弾かれる。溶岩の波は、画面の真ん中（エレベーター）のほうへ押し出す。
  // あおりは、受けた回数が増えるほど変わる（流れは止めない）
  hurt(h) {
    const p = this.player;
    const dir = h.kind === 'lava' ? Math.sign(ELEV_X - p.x) || 1 : p.flipX ? 1 : -1;
    const r = Run.hit(this, p, { knock: { vx: dir * 230, vy: -240 } });
    if (r !== 'hit') return;
    this.missCount = (this.missCount ?? 0) + 1;
    this.say(this.taunt());
  }

  // ---------- ミス（今は使っていない：攻撃を受けてもフェーズの最初からにはならない） ----------
  // 1ヒットでミス。0.5秒の暗転のあと、そのフェーズの最初から
  async miss() {
    if (this.busy || this.ended) return;
    this.busy = true;
    const gen = ++this.gen;
    const p = this.player;
    p.lock();
    p.body.setVelocity(0, 0);
    p.body.setAllowGravity(false);
    p.setTint(0x5a1010);
    hitStop(this, 110); // ミス：短く画面が止まってから暗転
    // 効果音：やられた音
    Sound.play('miss');
    this.cameras.main.flash(160, 170, 30, 20);
    this.cameras.main.shake(200, 0.008);
    await this.wait(260);
    this.cameras.main.fadeOut(120, 0, 0, 0);
    await this.wait(140);
    this.missCount = (this.missCount ?? 0) + 1;
    this.eyeResolve = null;
    this.eyeHold = false;
    this.stopDrips();
    this.clearHazards();
    this.clearLowEyes();
    p.clearTint();
    p.body.setAllowGravity(true);
    p.body.reset(START_X, FLOOR_Y);
    p.setFlipX(false);
    p.setDepth(10);
    await this.wait(360);
    if (gen !== this.gen) return;
    this.beginPhase(this.phase, 'retry');
  }

  // ---------- 毎フレーム ----------
  update(time, delta) {
    if (this.subtitle) {
      if (this.subtitleShake) this.subtitle.setPosition(480 + Phaser.Math.Between(-2, 2), 492 + Phaser.Math.Between(-1, 1));
      else this.subtitle.setPosition(480, 492);
    }
    if (this.__hitStop) return; // ヒットストップ中は、すべて止める
    const p = this.player;
    p.update(time);
    const dt = Math.min(delta, 50) / 1000;
    for (const h of [...this.hazards]) {
      if (h.update(dt) !== false) continue;
      this.removeHazard(h);
      if (ATTACK_KINDS.has(h.kind)) this.blinkAfterAttack(); // 攻撃が終わった直後に、まばたき
    }
    this.boss.eyesC.setPosition(this.boss.c.x, this.boss.c.y);
    this.bossGlow.setPosition(this.boss.c.x, this.boss.c.y);
    this.drawBodyEyes();
    this.drawLowEyes();
    this.updateDark();
    this.updatePinch();
    if (this.busy || this.ended) return;

    const r = p.body;
    const rect = new Phaser.Geom.Rectangle(r.x + 2, r.y + 2, r.width - 4, r.height - 2);
    const hz = !this.registry.get('bossInvincible') && !Run.invulnerable(this, p) ? this.hazards.find((h) => h.hit(rect)) : null;
    if (hz) {
      this.hurt(hz);
      if (this.busy) return;
    }
    this.checkStomp();
  }

  // 目を踏む：落ちている最中に、足が目の上半分に入ったら
  checkStomp() {
    const p = this.player;
    const vy = p.body.velocity.y;
    if (vy <= 0) return;
    for (const e of this.lowEyes) {
      if (!e.stompable) continue;
      const dx = Math.abs(p.x - e.x);
      const top = e.y - EYE_R;
      // 最後の意地悪：フェーズ3の3回目、本物の目に踏みに来たところで（1回だけ）
      if (this.phase === 3 && e.real && this.stomps === STOMPS - 1 && !this.trickDone && dx < 48 && p.body.bottom > top - 90 && p.body.bottom < top - 4) {
        this.trick(e);
        return;
      }
      if (dx < EYE_R + 8 && p.body.bottom >= top - 6 && p.body.bottom <= e.y + 2) {
        p.body.setVelocityY(-380);
        // 踏んだ瞬間：ほんの一瞬だけ時間を止め、踏んだ場所から輪の衝撃波
        hitStop(this, 65);
        shockRing(this, e.x, top, { radius: e.real ? 80 : 50 });
        if (e.real) {
          e.stompable = false;
          e.open = 0;
          this.eyeResolve?.(true);
        } else this.burstFake(e);
        return;
      }
    }
  }

  // 降りてきた目と、本体からつながる茎
  drawLowEyes() {
    const now = this.time.now;
    for (const e of this.lowEyes) {
      const o = this.eyePos(e.slot);
      A.drawStalk(e.stalk, o.x, o.y, e.x, e.y - EYE_R, now);
      const g = e.gfx;
      g.clear();
      // 踏めるあいだは、まわりがゆっくり明滅する（偽の目も同じ）
      if (e.low && e.stompable) g.fillStyle(0xfff0c0, 0.25 + 0.2 * Math.sin(now / 140)).fillCircle(e.x, e.y, EYE_R + 9);
      if (e.swell > 0) g.fillStyle(0xff3010, 0.6 * e.swell).fillCircle(e.x, e.y, (EYE_R + 6) * (1 + e.swell * 0.5));
      // 本物だけ、攻撃のあとにまばたきする（偽物は開いたまま。揺れはそのまま）
      const open = e.resigned ? 0.4 : e.real ? e.open * this.blinkOpen(now) : e.open;
      A.drawEyeAt(g, e.x, e.y, 0.95 * (1 + e.swell * 0.4), Math.sign(this.player.x - e.x), true, open);
    }
  }

  // フェーズ3の暗闇：画面をほぼ真っ黒に塗り、プレイヤーのまわりだけうっすら見えるようにする
  updateDark() {
    if (!this.darkRT.visible) return;
    const rt = this.darkRT;
    const p = this.player;
    rt.clear();
    rt.fill(0x000000, Math.min(1, 0.94 * this.darkAlpha));
    rt.erase('boss-light', p.x - 90 + EDGE_PAD, p.y - 14 - 90 + EDGE_PAD);
  }

  // ピンチ：エレベーターの前で↑
  updatePinch() {
    if (this.phase !== 'pinch') return;
    const p = this.player;
    const at = this.doorsOpen && !this.busy && !this.ended && p.onGround && Math.abs(p.x - ELEV_X) < 30;
    this.hint.setVisible(at).setPosition(p.x, p.y - 40);
    if (at && p.interactPressed()) this.enterElevator();
  }

  // ---------- 小物 ----------
  wait(ms) {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  // 待ったあと、まだ同じ流れ（ミスしていない）なら true
  async w(gen, ms) {
    // フェーズの最初の攻撃で予告がのびたぶんを、そのあとの最初の待ちにたす（攻撃の間隔がつまらないように）
    const f = this.firstWarn;
    if (f?.extra && !f.used) {
      f.used = true;
      ms += f.extra * 1000;
    }
    await this.wait(ms);
    return gen === this.gen;
  }

  tweenP(cfg) {
    return new Promise((resolve) => this.tweens.add({ ...cfg, onComplete: resolve }));
  }
}

// 登場の「上のほうの暗さ」（上が黒く、下へ透明になる帯）
function ensureTopDarkTexture(scene) {
  if (scene.textures.exists('boss-top-dark')) return;
  const t = scene.textures.createCanvas('boss-top-dark', 8, 256);
  const c = t.getContext();
  const g = c.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(0,0,0,0.96)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 8, 256);
  t.refresh();
}

// 登場の 8c：画面の上のふちの黒い染みと、そこから垂れて落ちるしずく。
// t：8c が始まってからの時間（秒）。染みは1秒かけて広がる。onFall(d)：しずくがちぎれて落ち始めたとき
function drawDrips(g, drops, t, alpha, onFall) {
  g.clear();
  if (alpha <= 0) return;
  const h = 4 + 30 * Math.min(1, t); // 染みの下のふち（画面の上から）
  const pts = [{ x: -EDGE_PAD, y: -EDGE_PAD }];
  for (let x = -EDGE_PAD; x <= W + EDGE_PAD; x += 20) pts.push({ x, y: h + Math.sin(x * 0.045) * 4 + Math.sin(x * 0.13 + 1.3) * 2.5 });
  pts.push({ x: W + EDGE_PAD, y: -EDGE_PAD });
  g.fillStyle(0x000000, alpha).fillPoints(pts, true);
  const GROW = 0.4; // 垂れ下がるのにかかる時間（秒）
  for (const d of drops) {
    const lt = t - d.at;
    if (lt <= 0) continue;
    const grow = Math.min(1, lt / GROW);
    const len = d.len * grow;
    // 染みから垂れ下がる、細長いしずく
    g.fillStyle(0x000000, alpha).fillTriangle(d.x - 5, h - 2, d.x + 5, h - 2, d.x, h + len);
    g.fillCircle(d.x, h + len, 3 + 2 * grow);
    if (lt <= GROW) continue;
    // ちぎれて落ちる
    onFall?.(d);
    const ft = lt - GROW;
    const y = h + d.len + 20 + 0.5 * 1100 * ft * ft;
    if (y < 600) g.fillEllipse(d.x, y, 6, 10);
  }
}

function ensureLightTexture(scene) {
  if (scene.textures.exists('boss-light')) return;
  const r = 90;
  const t = scene.textures.createCanvas('boss-light', r * 2, r * 2);
  const c = t.getContext();
  const g = c.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, r * 2, r * 2);
  t.refresh();
}
