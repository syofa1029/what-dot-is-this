import Phaser from 'phaser';
import { FONT, PLANETS, PLANET_ORDER, displayOrbName, offsetOf } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Dialog } from '../systems/Dialog.js';
import { Player } from '../objects/Player.js';
import { redrawNoise } from '../systems/Textures.js';
import { drawOrb } from '../systems/Orbs.js';
import { MEASURE_SUN, NOTE_TEXT_COLOR } from '../config/clues.js';
import { SteleRiddle } from '../objects/SteleRiddle.js';
import { BossMovie } from '../objects/BossIntro.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { holdSkip } from '../systems/Cutscene.js';
import { WHISPERS, unrestLevel } from '../config/story.js';
import { openJournal } from './JournalScene.js';
import { rememberClue } from '../objects/Observer.js';
import { autoSocket, riddleReady } from '../systems/Progress.js';
import { drawSunHalo, SUN_CORE } from '../systems/SunGlow.js';

// 闇の部屋の明かり：中心が透明で、ふちへ向かって黒が残る（RenderTexture の erase に使う）
function ensureLightTextures(scene) {
  if (scene.textures.exists('light-big')) return;
  const mk = (key, r, strength) => {
    const t = scene.textures.createCanvas(key, r * 2, r * 2);
    const c = t.getContext();
    const g = c.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.45, `rgba(0,0,0,${strength * 0.7})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, r * 2, r * 2);
    t.refresh();
  };
  mk('light-big', 330, 1); // 白く輝く玉の光
  mk('light-small', 110, 0.45); // プレイヤーのまわり（うっすら）
}

// 導入の赤：画面の2倍の大きさの赤に、真ん中だけ円い穴（ふちはぼかす）。縮めると、赤が画面の端からにじんでくる
function ensurePrologueTexture(scene) {
  if (scene.textures.exists('prologue-red')) return;
  const w = 1920;
  const h = 1080;
  const t = scene.textures.createCanvas('prologue-red', w, h);
  const c = t.getContext();
  const g = c.createRadialGradient(w / 2, h / 2, 190, w / 2, h / 2, 430);
  g.addColorStop(0, 'rgba(179,20,12,0)');
  g.addColorStop(0.6, 'rgba(179,20,12,0.75)');
  g.addColorStop(1, 'rgba(179,20,12,1)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  t.refresh();
}

// 太陽の部屋（ハブ）。枠のない真っ赤な空間。左右に見えない壁があり、約1.5画面分しか動けない。
const WORLD_W = 1440;
const FLOOR_Y = 440;
const EDGE = 48; // この幅に入ると押し戻される
const STELE_X = 570; // 中央のやや左
const ELEV_X = 840; // 中央のやや右

export class SunHubScene extends Phaser.Scene {
  constructor() {
    super('SunHub');
  }

  create(data) {
    // ストーリーモードの「はじめから」：赤い部屋に入る前に、短い導入（プロローグ）。チャレンジでは出さない
    const prologue = !!data?.prologue && GameState.mode === 'story';
    if (prologue) Music.stop(0.3);
    else Music.play('hub'); // 赤い部屋：低くうなる持続音と、心臓の鼓動
    // シーンを開き直しても同じインスタンスが使われるので、前回のムービー・闇の部屋の状態を消しておく
    this.movie = null;
    this.darkRoom = null;
    this.darkRT = null;
    this.inMovie = false;
    const cam = this.cameras.main;
    cam.setBackgroundColor('#b3140c');
    this.physics.world.setBounds(0, 0, WORLD_W, 540);
    cam.setBounds(0, 0, WORLD_W, 540);

    this.makeBackground();
    this.makeFloor();
    this.makeStele();
    this.makeElevator();

    const startX = data?.from === 'elevator' ? ELEV_X : data?.from === 'challenge' ? STELE_X - 60 : STELE_X - 200;
    this.player = new Player(this, startX, FLOOR_Y, 1);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.floor);
    cam.startFollow(this.player, true, 0.12, 0.12);

    this.makeFog();
    this.dialog = new Dialog(this);
    this.hint = this.add
      .text(0, 0, '↑', { fontFamily: FONT, fontSize: '16px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false);

    this.busy = false;
    // 記録帳（C か Tab）
    this.wantJournal = false;
    this.input.keyboard.addCapture('TAB');
    for (const k of ['keydown-C', 'keydown-TAB']) this.input.keyboard.on(k, () => (this.wantJournal = true));
    if (prologue) this.playPrologue();
    else cam.fadeIn(500, 0, 0, 0);
    if (data?.from === 'elevator') this.redBloom();

    if (data?.from === 'elevator') {
      // エレベーターから降りてきた：扉を閉める
      this.doorL.x = this.doorClosedL - 40;
      this.doorR.x = this.doorClosedR + 40;
      this.closeDoors(500);
    }

    // チャレンジモード：玉が8個はまって「これ何点？」が出たところから。すぐ入力欄が出る（タイムはそこから）
    if (data?.from === 'challenge') {
      this.busy = true;
      this.player.lock();
      this.time.delayedCall(700, async () => {
        if ((await this.answerRiddle()) === 'correct') return;
        this.busy = false;
        this.player.unlock();
      });
    }

    // デバッグ（F6）：正解した直後からムービーを流す
    if (data?.debugIntro) this.time.delayedCall(400, () => this.debugPlayIntro());
  }

  // ---------- 導入（プロローグ） ----------
  // 文字は使わない。1. 真っ暗。遠くでくぐもった振動音が3回と、心臓の鼓動 → 2. 画面の端から赤がにじむ →
  // 3. 床に横たわっていた主人公がゆっくり起き上がる → 4. 石碑の8つの穴が一瞬だけかすかに光る → 5. 操作できるようになる。
  // 一度最後まで見たら（meta.seenPrologue）、Enter 長押しで飛ばせる
  async playPrologue() {
    const p = this.player;
    const cam = this.cameras.main;
    this.busy = true;
    p.lock();
    p.body.enable = false;
    const restX = p.x;
    this.registry.set('hudHidden', true); // 導入のあいだは、被弾数も出さない
    // 横たわる：足元を軸に左へ倒す（頭が左）
    p.setAngle(-90).setY(FLOOR_Y - 7);
    cam.centerOn(p.x, p.y);
    ensurePrologueTexture(this);
    const black = this.add.rectangle(0, 0, 960, 540, 0x000000, 1).setOrigin(0).setScrollFactor(0).setDepth(950);
    const red = this.add.image(480, 270, 'prologue-red').setScrollFactor(0).setDepth(951).setAlpha(0).setScale(3);
    const glints = [];
    let done = false;
    let beat = null;
    const finish = () => {
      if (done) return;
      done = true;
      skip?.stop();
      beat?.remove();
      this.tweens.killTweensOf([black, red, p, ...glints]);
      black.destroy();
      red.destroy();
      glints.forEach((g) => g.destroy());
      Music.play('hub');
      p.setAngle(0).setAlpha(1);
      p.body.enable = true;
      p.body.reset(restX, FLOOR_Y);
      GameState.setMeta({ seenPrologue: true });
      this.registry.set('hudHidden', false);
      this.busy = false;
      p.unlock();
    };
    const skip = GameState.meta.seenPrologue ? holdSkip(this, finish) : null;
    const wait = (ms) => new Promise((r) => this.time.delayedCall(ms, r));

    // 1. 真っ暗。遠くで、くぐもった振動音が3回。心臓の鼓動
    await wait(900);
    if (done) return;
    beat = this.time.addEvent({ delay: 1150, loop: true, callback: () => Sound.play('heartbeat') });
    for (let i = 0; i < 3; i++) {
      if (done) return;
      Sound.play('buzz');
      await wait(1000);
    }
    await wait(500);
    if (done) return;

    // 2. 画面の端から、赤がにじむように広がっていく
    this.tweens.add({ targets: red, alpha: 1, duration: 600 });
    await new Promise((r) => this.tweens.add({ targets: red, scale: 0.5, duration: 3400, ease: 'Sine.easeIn', onComplete: r }));
    if (done) return;

    // 3. 赤い部屋の床に、主人公が横たわっている（黒と赤が晴れる）
    Music.play('hub');
    this.tweens.add({ targets: [black, red], alpha: 0, duration: 1400, ease: 'Sine.easeOut' });
    await wait(1900);
    if (done) return;
    beat.remove();
    beat = null;
    // ゆっくり起き上がる（一度少し起きかけて、止まって、それから）
    await new Promise((r) => this.tweens.add({ targets: p, angle: -55, y: FLOOR_Y - 5, duration: 700, ease: 'Sine.easeOut', onComplete: r }));
    await wait(450);
    if (done) return;
    await new Promise((r) => this.tweens.add({ targets: p, angle: 0, y: FLOOR_Y, duration: 1100, ease: 'Sine.easeInOut', onComplete: r }));
    await wait(500);
    if (done) return;

    // 4. 石碑の8つの穴が、一瞬だけかすかに光って消える
    Sound.play('glint');
    PLANET_ORDER.forEach((id, i) => {
      const h = this.holes[id];
      const g = this.add.circle(h.x, h.y, h.r + 2, 0xffd8c0, 0).setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
      glints.push(g);
      this.tweens.add({ targets: g, fillAlpha: { from: 0, to: 0.45 }, duration: 260, delay: i * 40, yoyo: true, hold: 120, ease: 'Sine.easeInOut' });
    });
    await wait(1100);

    // 5. 操作できるようになる
    finish();
  }

  // エレベーターから戻ったとき：エレベーターのあたりから、赤がふわっと広がるように明るくなる（見た目だけ）
  redBloom() {
    const glow = this.add.circle(ELEV_X, FLOOR_Y - 70, 60, 0xff4a2a, 0.28).setDepth(26).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: glow, scale: 14, alpha: 0, duration: 1600, ease: 'Sine.easeOut', onComplete: () => glow.destroy() });
    const wash = this.add.rectangle(0, 0, 960, 540, 0xff3a20, 0).setOrigin(0).setScrollFactor(0).setDepth(26).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: wash, fillAlpha: { from: 0, to: 0.1 }, duration: 600, yoyo: true, hold: 200, ease: 'Sine.easeInOut', onComplete: () => wash.destroy() });
  }

  // ---------- 見た目 ----------
  makeBackground() {
    // 赤の濃淡がゆっくり揺らめく（ボス戦前のムービーで止めて消すので、覚えておく）
    this.blobs = [];
    for (let i = 0; i < 7; i++) {
      const blob = this.add
        .ellipse(
          Phaser.Math.Between(0, WORLD_W),
          Phaser.Math.Between(40, 420),
          Phaser.Math.Between(300, 620),
          Phaser.Math.Between(160, 320),
          i % 2 ? 0x7a0905 : 0xe0301c,
          0.18,
        )
        .setScrollFactor(0.4)
        .setDepth(-10);
      blob.homeX = blob.x;
      this.blobs.push(blob);
    }
    // 解像度の低いノイズ（画面に固定）
    this.noise = this.add.image(0, 0, 'noise').setOrigin(0).setScale(8).setScrollFactor(0).setAlpha(0.06).setDepth(30);
    this.noiseEvent = this.time.addEvent({ delay: 120, loop: true, callback: () => redrawNoise(this.textures.get('noise')) });
    // 石碑にはめた玉が増えるほど、赤の揺らめきが強くなる（8個そろうと静かになる）
    const placed = PLANET_ORDER.filter((id) => GameState.data.orbs[id] === 'placed').length;
    this.applyUnrest(GameState.data.phase === 'explore' ? unrestLevel(placed) : 0);
  }

  // 赤の揺らめきの強さ（0〜4）。強いほど濃く、速く、大きく揺れる
  applyUnrest(level) {
    this.unrest = level;
    for (const blob of this.blobs) {
      this.tweens.killTweensOf(blob);
      blob.x = blob.homeX;
      this.tweens.add({
        targets: blob,
        alpha: { from: 0.05 + 0.02 * level, to: 0.3 + 0.07 * level },
        x: blob.homeX + Phaser.Math.Between(-120, 120) * (1 + 0.25 * level),
        duration: Phaser.Math.Between(3000, 6000) * (1 - 0.13 * level),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
    this.noise?.setAlpha(0.06 + 0.012 * level);
  }

  // 封印の中のあれの声：画面の端に小さく、震える字幕（1文字ずつ。ノイズの音）。消えたら Promise が終わる
  whisper(text) {
    Sound.play('whisper');
    this.cameras.main.shake(500, 0.002);
    const t = this.add
      .text(32, 150, '', { fontFamily: FONT, fontSize: '19px', color: '#ffd8cc', stroke: '#3a0402', strokeThickness: 5 })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(960)
      .setAlpha(0.9);
    const chars = Array.from(text);
    let shown = 0;
    const jitter = this.time.addEvent({ delay: 45, loop: true, callback: () => t.setPosition(32 + (Math.random() - 0.5) * 3, 150 + (Math.random() - 0.5) * 3) });
    return new Promise((resolve) => {
      this.time.addEvent({
        delay: 90,
        repeat: chars.length - 1,
        callback: () => {
          shown += 1;
          t.setText(chars.slice(0, shown).join(''));
          if (shown % 2 === 1 && !/[\s　、。…！？]/.test(chars[shown - 1])) Sound.play('text', { low: true });
          if (shown < chars.length) return;
          this.tweens.add({
            targets: t,
            alpha: 0,
            delay: 1900,
            duration: 700,
            onComplete: () => {
              jitter.remove();
              t.destroy();
              resolve();
            },
          });
        },
      });
    });
  }

  makeFloor() {
    // 枠がない部屋なので、床は少し暗い赤の帯だけ（闇の部屋では色を消すので覚えておく）
    this.floorRects = [
      this.add.rectangle(0, FLOOR_Y, WORLD_W, 540 - FLOOR_Y, 0x8f0e08).setOrigin(0).setDepth(-5),
      this.add.rectangle(0, FLOOR_Y, WORLD_W, 2, 0xc42a18, 0.5).setOrigin(0).setDepth(-5),
    ];
    this.floor = this.add.zone(WORLD_W / 2, FLOOR_Y + 50, WORLD_W, 100);
    this.physics.add.existing(this.floor, true);
  }

  makeStele() {
    // 黒い石碑：大きさの違う8つの穴（惑星の直径比。木星と水星の差が大きいので平方根で縮める）
    const radii = PLANET_ORDER.map((id) => 4 + 13 * Math.sqrt(PLANETS[id].diameterTiles / 702));
    const gap = 8;
    const margin = 18;
    const w = radii.reduce((s, r) => s + r * 2, 0) + gap * 7 + margin * 2;
    const h = 170;
    const left = STELE_X - w / 2;
    const top = FLOOR_Y - h;
    let x = left + margin;
    const holeY = top + 58;
    this.holes = {};
    PLANET_ORDER.forEach((id, i) => {
      const r = radii[i];
      this.holes[id] = { x: x + r, y: holeY, r };
      x += r * 2 + gap;
    });
    this.steleGfx = this.add.graphics().setDepth(0);
    this.steleRect = { left, top, w, h };
    this.drawSteleBody(false);
    // はめ込み済みの玉
    this.orbGfx = this.add.graphics().setDepth(1);
    // 謎解き（8個そろったときの公転・「これ何点？」・遮光フィルター）
    this.riddle = new SteleRiddle(this, { x: STELE_X, top, w, h, holes: this.holes });
    this.drawPlacedOrbs();
  }

  // 石碑の本体と穴。dark：闇の部屋（赤みのない色で描き直す）
  drawSteleBody(dark) {
    const g = this.steleGfx;
    const { left, top, w, h } = this.steleRect;
    g.clear();
    g.fillStyle(0x000000, 0.35).fillEllipse(STELE_X, FLOOR_Y + 2, w + 30, 14); // 影
    g.fillStyle(dark ? 0x050505 : 0x060405).fillRect(left, top, w, h);
    g.fillStyle(dark ? 0x161618 : 0x1a0d0c).fillRect(left, top, w, 3).fillRect(left, top, 3, h);
    for (const { x, y, r } of Object.values(this.holes)) {
      g.fillStyle(dark ? 0x1c1c20 : 0x2a0805).fillCircle(x, y, r + 1.5);
      g.fillStyle(0x000000).fillCircle(x, y + 1, r);
    }
  }

  drawPlacedOrbs() {
    this.orbGfx.clear();
    if (this.riddle.orbiting) return; // 8個そろって浮かび上がった後は、玉は穴を出て石碑のまわりを回っている
    const orbs = GameState.data.orbs;
    for (const id of PLANET_ORDER) {
      if (orbs[id] !== 'placed') continue;
      const h = this.holes[id];
      drawOrb(this.orbGfx, id, h.x, h.y, h.r - 1);
    }
  }

  makeElevator() {
    // 正面向きのエレベーター（奥の壁に扉）
    const w = 92;
    const h = 136;
    const left = ELEV_X - w / 2;
    const top = FLOOR_Y - h;
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x000000, 0.3).fillEllipse(ELEV_X, FLOOR_Y + 2, w + 120, 12);
    g.fillStyle(0x1b1418).fillRect(left - 50, top - 26, w + 100, h + 26); // 枠
    g.fillStyle(0x050304).fillRect(left, top, w, h); // 中の暗がり
    g.fillStyle(0xe0b040).fillTriangle(ELEV_X, top - 21, ELEV_X - 7, top - 9, ELEV_X + 7, top - 9); // ▲ランプ
    this.lamp = this.add.circle(ELEV_X + 30, top - 14, 4, 0x5a1a10).setDepth(1);

    const doorW = w / 2;
    this.doorClosedL = left;
    this.doorClosedR = left + doorW;
    this.doorL = this.add.rectangle(left, top, doorW, h, 0xb8b2a0).setOrigin(0).setDepth(1).setStrokeStyle(1, 0x6b6658);
    this.doorR = this.add
      .rectangle(left + doorW, top, doorW, h, 0xb8b2a0)
      .setOrigin(0)
      .setDepth(1)
      .setStrokeStyle(1, 0x6b6658);
    // 扉の外側に枠の柱をもう一度描いて、開いた扉が隠れるようにする
    const front = this.add.graphics().setDepth(2);
    front.fillStyle(0x1b1418).fillRect(left - 50, top, 50, h).fillRect(left + w, top, 50, h);
  }

  makeFog() {
    // 端に近づくと赤い霧が濃くなる（この先にも空間が続いている気配）
    this.fogL = this.add.image(0, 0, 'fog').setOrigin(0).setDisplaySize(320, 540).setScrollFactor(0).setDepth(25);
    this.fogR = this.add
      .image(960, 0, 'fog')
      .setOrigin(1, 0)
      .setFlipX(true)
      .setDisplaySize(320, 540)
      .setScrollFactor(0)
      .setDepth(25);
  }

  // ---------- 扉 ----------
  tweenDoors(open, ms) {
    Sound.play(open ? 'doorOpen' : 'doorClose');
    return new Promise((resolve) => {
      const d = open ? 40 : 0;
      this.tweens.add({ targets: this.doorL, x: this.doorClosedL - d, duration: ms, ease: 'Sine.easeInOut' });
      this.tweens.add({
        targets: this.doorR,
        x: this.doorClosedR + d,
        duration: ms,
        ease: 'Sine.easeInOut',
        onComplete: resolve,
      });
    });
  }

  closeDoors(ms = 400) {
    return this.tweenDoors(false, ms);
  }

  // ---------- 調べる ----------
  async useElevator() {
    this.busy = true;
    this.player.lock();
    const last = GameState.data.lastRoom;
    const choice = await this.dialog.choose('エレベーターに乗る', [
      { label: '最初の部屋に入る' },
      { label: '途中の部屋に戻る', disabled: !last },
      { label: 'やめる' },
    ]);
    if (choice === 0) {
      // 出発し直すので、外周もカウンターも最初から（カウンターは「出発してから何回回したか」）
      GameState.set({ ringOffset: 0, revolutions: 0 });
      await this.board('first');
    } else if (choice === 1) {
      GameState.set({ ringOffset: offsetOf(last) });
      await this.board('resume');
    } else {
      this.busy = false;
      this.player.unlock();
    }
  }

  async board(entry) {
    this.lamp.setFillStyle(0xffd060);
    await this.tweenDoors(true, 500);
    // 奥へ歩いていく（小さくなって消える）
    this.player.setFlipX(false);
    this.player.body.enable = false;
    this.tweens.add({ targets: this.player, x: ELEV_X, y: FLOOR_Y - 6, scale: 0.8, alpha: 0, duration: 500 });
    await new Promise((r) => this.time.delayedCall(450, r));
    await this.closeDoors(400);
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('PlanetStage', { entry }));
  }

  async measureSun() {
    this.busy = true;
    this.player.lock();
    if (!GameState.data.clues.includes('measure-sun')) GameState.set({ clues: [...GameState.data.clues, 'measure-sun'] });
    await this.dialog.message(MEASURE_SUN, { color: NOTE_TEXT_COLOR.riddle }); // 巻尺で測った記録は謎のヒント
    this.busy = false;
    this.player.unlock();
  }

  async say(text) {
    await this.dialog.message(text);
  }

  steleDescription() {
    if (SteleRiddle.allPlaced()) return '8つの穴に、玉がすべてはまっている。石碑はかすかに光っている。\n表面に、文字が浮かんでいる。「これ何点？」';
    const placed = PLANET_ORDER.filter((id) => GameState.data.orbs[id] === 'placed').length;
    return placed === 0 ? '黒い石板に、大きさの違う8つの穴が横一列に並んでいる。' : `大きさの違う8つの穴。玉がはまっているのは ${placed} つ。`;
  }

  // 「これ何点？」に答える。正解したらボス戦前のムービーへ。惜しい・大喜利はもう一度入力。3回間違えたらバッドエンドのあと、もう一度入力
  async answerRiddle() {
    for (;;) {
      const text = await this.riddle.prompt();
      if (text === null) return 'cancel';
      const result = await this.riddle.answer(text, (m) => this.say(m));
      if (result === 'correct') {
        // 正解：はまっていた玉が浮かび上がって石碑のまわりを公転し始め、ボス戦の前のムービーへ
        await this.riddle.alignAnimation(() => this.orbGfx.clear());
        await this.playIntroA();
        return 'correct';
      }
      // 惜しい・大喜利（不正解に数えない）：返事のあと、すぐもう一度入力できる（いろいろ試して遊べるように）
      if (result === 'close' || result === 'oogiri' || result === 'empty') continue;
      if (result !== 'badEnd') return result;
      await this.riddle.badEnd(this.player, (m) => this.say(m));
    }
  }

  async readStele() {
    this.busy = true;
    this.player.lock();
    const orbs = GameState.data.orbs;
    const carried = PLANET_ORDER.filter((id) => orbs[id] === 'carried');
    if (carried.length === 0) {
      // 調べる・答える（8個そろってから）・遮光フィルター越しに見る（持っていたら）
      const options = [{ label: '調べる', run: () => this.say(this.steleDescription()) }];
      if (riddleReady(GameState.data)) options.push({ label: '答える', run: () => this.answerRiddle() });
      if (GameState.data.items.includes('solarFilter')) options.push({ label: '遮光フィルター越しに見る', run: () => this.riddle.filterView((m) => this.say(m)) });
      if (options.length === 1) {
        await options[0].run();
      } else {
        options.push({ label: 'やめる', run: () => null });
        const i = await this.dialog.choose('石碑', options);
        if (i >= 0 && (await options[i].run()) === 'correct') return; // 正解：ここで止める（busy のまま）
      }
    } else {
      // 持っている玉が、対応する穴に吸い込まれる
      for (const id of carried) {
        const h = this.holes[id];
        const g = this.add.graphics({ x: this.player.x, y: this.player.y - 20 }).setDepth(15);
        drawOrb(g, id, 0, 0, h.r - 1);
        await new Promise((resolve) =>
          this.tweens.add({ targets: g, x: h.x, y: h.y, duration: 600, ease: 'Cubic.easeIn', onComplete: resolve }),
        );
        g.destroy();
        GameState.set({ orbs: { ...GameState.data.orbs, [id]: 'placed' } });
        this.drawPlacedOrbs();
        this.cameras.main.shake(120, 0.003);
        Sound.play('socket');
      }
      const placed = PLANET_ORDER.filter((id) => GameState.data.orbs[id] === 'placed').length;
      const before = placed - carried.length;
      const names = carried.map((id) => displayOrbName(id, GameState.data.phase)).join('・');
      await this.dialog.message(`${names}が、穴に吸い込まれた。（${placed} / 8）`);
      // 赤い部屋のどこかから、封印の中のあれの声がする（いちばん大きい数の1つだけ）。8個そろったときは声なし
      const heard = Object.keys(WHISPERS)
        .map(Number)
        .filter((n) => n > before && n <= placed && placed < 8)
        .pop();
      if (heard) {
        rememberClue(`whisper-${heard}`); // 記録帳に残る
        await this.whisper(WHISPERS[heard]);
        this.applyUnrest(unrestLevel(placed)); // 声がしたあとは、赤の揺らめきが少し強くなる
      }
      if (placed === 8) {
        // 静かになる（揺らめきが収まる）
        this.applyUnrest(0);
        // 8個そろった：玉は穴にはまったまま。石碑がかすかに光り、「これ何点？」が浮かぶ
        await this.dialog.message('8つの穴がすべて埋まった。');
        await this.riddle.awaken();
        await this.dialog.message('石碑が、かすかに光った。\n表面に、文字が浮かび上がる。「これ何点？」');
        if ((await this.answerRiddle()) === 'correct') return;
      }
    }
    this.busy = false;
    this.player.unlock();
  }

  // ---------- ボス戦の前のムービー（objects/BossIntro.js） ----------
  // A：静寂 → 引きの暗転 → 太陽の全景 → 圧縮 →（白）→ 5. 闇の部屋。闇の部屋では操作が戻る
  async playIntroA() {
    this.busy = true;
    this.player.lock();
    this.inMovie = true;
    this.hint.setVisible(false);
    this.movie = new BossMovie(this);
    await this.movie.partA({
      stele: this.riddle.center,
      player: this.player,
      freeze: () => (this.riddle.frozen = true),
      overlays: [this.fogL, this.fogR, this.noise, this.riddle.redLight, this.hint, ...this.blobs],
    });
    this.enterDarkRoom();
    await this.movie.fadeFromWhite();
    this.inMovie = false;
    this.busy = false;
    this.player.unlock();
  }

  // 5. 闇の部屋：もとの部屋の視点。赤はすべて消えて真っ暗（太陽が玉になったので）。
  // 石碑の上に白く輝く小さな玉が浮かび、表面に小さな黒い点。まわりを8つの玉が小さな軌道で回る。
  // 明かりはこの玉の光だけで、プレイヤーのまわりがうっすら照らされる
  enterDarkRoom() {
    const cam = this.cameras.main;
    cam.setZoom(1);
    cam.setBackgroundColor('#000000');
    cam.setBounds(0, 0, WORLD_W, 540);
    cam.startFollow(this.player, true, 0.12, 0.12);
    cam.centerOn(this.player.x, this.player.y);
    for (const r of this.floorRects) r.setFillStyle(0x141216, r.fillAlpha);
    for (const o of [this.fogL, this.fogR, this.noise, this.riddle.redLight, ...this.blobs]) o.setAlpha(0);
    this.riddle.hideForDarkRoom();
    this.drawSteleBody(true);

    const ox = STELE_X;
    const oy = this.riddle.stele.top - 64;
    const orb = this.add.container(ox, oy).setDepth(30);
    const glow = this.add.graphics();
    drawSunHalo(glow, 0, 0); // 天王星の玉の場面と同じ光の輪（SunGlow.js）
    const core = this.add.circle(0, 0, 14, SUN_CORE);
    const eye = this.add.graphics(); // 表面の小さな黒い点（目が開くとここが目になる）
    const lines = this.add.graphics();
    lines.lineStyle(1, 0x8a8478, 0.6);
    const minis = PLANET_ORDER.map((id, i) => {
      const rx = 26 + i * 6;
      const ry = rx * 0.35;
      lines.strokeEllipse(0, 0, rx * 2, ry * 2);
      const g = this.add.graphics();
      drawOrb(g, id, 0, 0, i === 4 || i === 5 ? 2.6 : 1.8);
      return { g, rx, ry, a: i * 0.8, speed: 1.6 / (1 + i * 0.4) };
    });
    orb.add([lines, glow, core, eye, ...minis.map((m) => m.g)]);
    this.darkRoom = { x: ox, y: oy, orb, glow, eye, minis, frozen: false };
    this.drawEye(0, 1);
    this.tweens.add({ targets: glow, alpha: { from: 0.75, to: 1 }, scale: { from: 0.96, to: 1.04 }, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // 暗さ：画面全体を黒く塗り、玉の光（大きく）とプレイヤーのまわり（うっすら）だけ消して明るくする
    this.darkRT = this.add.renderTexture(0, 0, 960, 540).setOrigin(0).setScrollFactor(0).setDepth(40);
    ensureLightTextures(this);
    this.updateDarkRoom(0);
  }

  // 目：t = 0 は小さな黒い点、1 で開ききった目。dir の向き（-1 左 / 1 右）にいるプレイヤーを見る
  drawEye(t, dir) {
    const g = this.darkRoom.eye;
    const ex = -4;
    const ey = -3;
    g.clear();
    if (t <= 0.02) {
      g.fillStyle(0x000000).fillCircle(ex, ey, 2.4);
      return;
    }
    const w = 5 + 15 * t;
    const h = 2 + 9 * t;
    g.fillStyle(0x000000).fillEllipse(ex, ey, w, h); // まぶたの開き
    g.fillStyle(0x9a1a0c).fillCircle(ex + dir * 2.5 * t, ey, 3.8 * t); // 赤い虹彩（プレイヤーのほうへ寄る）
    g.fillStyle(0x000000).fillEllipse(ex + dir * 3 * t, ey, 1.6 * t, 5 * t); // 縦長の瞳
  }

  updateDarkRoom(delta) {
    const d = this.darkRoom;
    if (!d.frozen) {
      for (const m of d.minis) {
        m.a += m.speed * (delta / 1000);
        m.g.setPosition(Math.cos(m.a) * m.rx, Math.sin(m.a) * m.ry).setDepth(0);
      }
    }
    const cam = this.cameras.main;
    const sx = d.x - cam.scrollX;
    const sy = d.y - cam.scrollY;
    const px = this.player.x - cam.scrollX;
    const py = this.player.y - 14 - cam.scrollY;
    const rt = this.darkRT;
    rt.clear();
    rt.fill(0x000000, 0.97);
    rt.erase('light-big', sx - 330, sy - 330);
    rt.erase('light-small', px - 110, py - 110);
  }

  // 白く輝く玉に手を伸ばす → B：目が開く → 画面が割れる →「（ここからボス戦）」で止める
  async reachForOrb() {
    this.busy = true;
    this.player.lock();
    this.hint.setVisible(false);
    const i = await this.dialog.choose('白く輝く玉', [{ label: '手を伸ばす' }, { label: 'やめる' }]);
    if (i !== 0) {
      this.busy = false;
      this.player.unlock();
      return;
    }
    const d = this.darkRoom;
    await this.movie.partB({
      orb: { x: d.x, y: d.y },
      player: this.player,
      freeze: () => {
        d.frozen = true;
        this.tweens.killTweensOf(d.glow);
      },
      openEye: (t, dir) => this.drawEye(t, dir),
      hideWorld: () => this.darkRT.setVisible(false),
    });
    // 8. 破片が落ちきったら、そのまま炎の空間でボス戦（第1段階）へ。ここからはタイトルの「つづきから」もボス戦から
    GameState.set({ phase: 'boss', bossPhase: 1 });
    const cam = this.cameras.main;
    // short：2回目以降の短い版、skipped：Enter 長押しで飛ばした（降臨も短く／飛ばす。BossScene の entrance）
    this.scene.start('Boss', { from: 'intro', px: this.player.x - cam.scrollX, short: this.movie.short, skipped: this.movie.skipping });
  }

  // ---------- デバッグ（src/debug/Debug.js から。npm run dev で ?debug のときだけ使われる） ----------
  // 'pedestal'：石碑の前へ。'elevator'：エレベーターの前へ
  debugWarp(target) {
    this.player.body.reset(target === 'pedestal' ? STELE_X - 60 : ELEV_X, FLOOR_Y);
    this.player.setVelocity(0, 0);
  }

  // F6：正解した直後からムービーを流す（玉は8個はまった状態にしてある）
  async debugPlayIntro() {
    if (this.busy || this.movie) return;
    this.busy = true;
    this.player.lock();
    this.player.body.reset(STELE_X - 60, FLOOR_Y);
    this.drawPlacedOrbs();
    this.riddle.refresh();
    await this.riddle.alignAnimation(() => this.orbGfx.clear());
    await this.playIntroA();
  }

  // F1・F2 のあと：石碑の見た目をセーブに合わせる
  debugRefresh() {
    this.drawPlacedOrbs();
    this.riddle.refresh();
  }

  // ---------- 毎フレーム ----------
  update(time, delta) {
    const p = this.player;
    // 記録帳：C か Tab が押されたか（ムービー中などに押したぶんは捨てる）
    const wantJournal = this.wantJournal;
    this.wantJournal = false;
    p.update(time);
    this.riddle.update(time, delta);
    if (this.darkRoom) {
      // 闇の部屋：玉の光と暗さ。調べられるのは白く輝く玉だけ（石碑・エレベーター・端の測定はできない）
      if (p.x < EDGE) p.x += (EDGE - p.x) * 0.15;
      if (p.x > WORLD_W - EDGE) p.x -= (p.x - (WORLD_W - EDGE)) * 0.15;
      this.updateDarkRoom(delta);
      const atOrb = Math.abs(p.x - this.darkRoom.x) < 60;
      this.hint.setVisible(!this.busy && p.onGround && atOrb).setPosition(p.x, p.y - 40).setDepth(45);
      if (!this.busy && p.interactPressed() && p.onGround && atOrb) this.reachForOrb();
      return;
    }
    if (this.inMovie) return; // ボス戦前のムービー中は、霧や↑の表示をいじらない（ムービーが消していく）
    if (wantJournal && !this.busy && !this.dialog.open && document.activeElement?.tagName !== 'INPUT') {
      openJournal(this, 'hub');
      return;
    }

    // 見えない壁：端では押し戻される
    if (p.x < EDGE) p.x += (EDGE - p.x) * 0.15;
    if (p.x > WORLD_W - EDGE) p.x -= (p.x - (WORLD_W - EDGE)) * 0.15;
    const nearL = Phaser.Math.Clamp(1 - (p.x - EDGE) / 260, 0, 1);
    const nearR = Phaser.Math.Clamp(1 - (WORLD_W - EDGE - p.x) / 260, 0, 1);
    this.fogL.setAlpha(0.08 + nearL * 0.7);
    this.fogR.setAlpha(0.08 + nearR * 0.7);

    const atElevator = Math.abs(p.x - ELEV_X) < 40;
    const atStele = Math.abs(p.x - STELE_X) < 120;
    // 巻尺を持って見えない壁の近くで ↑：端が見えない
    const atEdge = GameState.data.items.includes('tape') && (p.x < EDGE + 50 || p.x > WORLD_W - EDGE - 50);
    const canAct = !this.busy && p.onGround && (atElevator || atStele || atEdge);
    this.hint.setVisible(canAct).setPosition(p.x, p.y - 40);

    // 玉が8個そろったら、石碑に近づくだけで持っている玉が穴に吸い込まれ、「これ何点？」へ進む
    // （↑を押し忘れても、枠を何回回したあとでも、必ずボス戦への入り口が開く）
    if (!this.busy && p.onGround && atStele && autoSocket(GameState.data)) {
      this.readStele();
      return;
    }

    if (!this.busy && p.interactPressed() && p.onGround) {
      if (atElevator) this.useElevator();
      else if (atStele) this.readStele();
      else if (atEdge) this.measureSun();
    }
  }
}
