import Phaser from 'phaser';
import { FONT, PLANETS, PLANET_ORDER, displayOrbName, offsetOf } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Dialog } from '../systems/Dialog.js';
import { Player } from '../objects/Player.js';
import { redrawNoise } from '../systems/Textures.js';
import { drawOrb } from '../systems/Orbs.js';
import { MEASURE_SUN } from '../config/clues.js';
import { SteleRiddle } from '../objects/SteleRiddle.js';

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
    const cam = this.cameras.main;
    cam.setBackgroundColor('#b3140c');
    this.physics.world.setBounds(0, 0, WORLD_W, 540);
    cam.setBounds(0, 0, WORLD_W, 540);

    this.makeBackground();
    this.makeFloor();
    this.makeStele();
    this.makeElevator();

    const startX = data?.from === 'elevator' ? ELEV_X : STELE_X - 200;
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
    cam.fadeIn(500, 0, 0, 0);

    if (data?.from === 'elevator') {
      // エレベーターから降りてきた：扉を閉める
      this.doorL.x = this.doorClosedL - 40;
      this.doorR.x = this.doorClosedR + 40;
      this.closeDoors(500);
    }
  }

  // ---------- 見た目 ----------
  makeBackground() {
    // 赤の濃淡がゆっくり揺らめく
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
      this.tweens.add({
        targets: blob,
        alpha: { from: 0.05, to: 0.3 },
        x: blob.x + Phaser.Math.Between(-120, 120),
        duration: Phaser.Math.Between(3000, 6000),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
    // 解像度の低いノイズ（画面に固定）
    this.noise = this.add.image(0, 0, 'noise').setOrigin(0).setScale(8).setScrollFactor(0).setAlpha(0.06).setDepth(30);
    this.time.addEvent({ delay: 120, loop: true, callback: () => redrawNoise(this.textures.get('noise')) });
  }

  makeFloor() {
    // 枠がない部屋なので、床は少し暗い赤の帯だけ
    this.add.rectangle(0, FLOOR_Y, WORLD_W, 540 - FLOOR_Y, 0x8f0e08).setOrigin(0).setDepth(-5);
    this.add.rectangle(0, FLOOR_Y, WORLD_W, 2, 0xc42a18, 0.5).setOrigin(0).setDepth(-5);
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
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x000000, 0.35).fillEllipse(STELE_X, FLOOR_Y + 2, w + 30, 14); // 影
    g.fillStyle(0x060405).fillRect(left, top, w, h);
    g.fillStyle(0x1a0d0c).fillRect(left, top, w, 3).fillRect(left, top, 3, h);
    let x = left + margin;
    const holeY = top + 58;
    this.holes = {};
    PLANET_ORDER.forEach((id, i) => {
      const r = radii[i];
      g.fillStyle(0x2a0805).fillCircle(x + r, holeY, r + 1.5);
      g.fillStyle(0x000000).fillCircle(x + r, holeY + 1, r);
      this.holes[id] = { x: x + r, y: holeY, r };
      x += r * 2 + gap;
    });
    // はめ込み済みの玉
    this.orbGfx = this.add.graphics().setDepth(1);
    // 謎解き（8個そろったときの公転・「ここは何点？」・遮光フィルター）
    this.riddle = new SteleRiddle(this, { x: STELE_X, top, w, h, holes: this.holes });
    this.drawPlacedOrbs();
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
    await this.dialog.message(MEASURE_SUN);
    this.busy = false;
    this.player.unlock();
  }

  async say(text) {
    await this.dialog.message(text);
  }

  steleDescription() {
    if (SteleRiddle.allPlaced()) return '8つの穴に、玉がすべてはまっている。石碑はかすかに光っている。\n表面に、文字が浮かんでいる。「ここは何点？」';
    const placed = PLANET_ORDER.filter((id) => GameState.data.orbs[id] === 'placed').length;
    return placed === 0 ? '黒い石板に、大きさの違う8つの穴が横一列に並んでいる。' : `大きさの違う8つの穴。玉がはまっているのは ${placed} つ。`;
  }

  // 「ここは何点？」に答える。正解したら止める（ボス戦はまだない）。3回間違えたらバッドエンドのあと、もう一度入力
  async answerRiddle() {
    for (;;) {
      const text = await this.riddle.prompt();
      if (text === null) return 'cancel';
      const result = await this.riddle.answer(text, (m) => this.say(m));
      if (result === 'correct') {
        // 正解：はまっていた玉が浮かび上がって石碑のまわりを公転し始め、そのあとボス戦へ（まだないので止める）
        await this.riddle.alignAnimation(() => this.orbGfx.clear());
        await this.say('穴にはまっていた玉が浮かび上がり、石碑のまわりを回りはじめた。');
        this.riddle.stopForBoss();
        return 'correct';
      }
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
      if (SteleRiddle.allPlaced()) options.push({ label: '答える', run: () => this.answerRiddle() });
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
      }
      const placed = PLANET_ORDER.filter((id) => GameState.data.orbs[id] === 'placed').length;
      const names = carried.map((id) => displayOrbName(id, GameState.data.phase)).join('・');
      await this.dialog.message(`${names}が、穴に吸い込まれた。（${placed} / 8）`);
      if (placed === 8) {
        // 8個そろった：玉は穴にはまったまま。石碑がかすかに光り、「ここは何点？」が浮かぶ
        await this.dialog.message('8つの穴がすべて埋まった。');
        await this.riddle.awaken();
        await this.dialog.message('石碑が、かすかに光った。\n表面に、文字が浮かび上がる。「ここは何点？」');
        if ((await this.answerRiddle()) === 'correct') return;
      }
    }
    this.busy = false;
    this.player.unlock();
  }

  // ---------- デバッグ（src/debug/Debug.js から。npm run dev で ?debug のときだけ使われる） ----------
  // 'pedestal'：石碑の前へ。'elevator'：エレベーターの前へ
  debugWarp(target) {
    this.player.body.reset(target === 'pedestal' ? STELE_X - 60 : ELEV_X, FLOOR_Y);
    this.player.setVelocity(0, 0);
  }

  // F1・F2 のあと：石碑の見た目をセーブに合わせる
  debugRefresh() {
    this.drawPlacedOrbs();
    this.riddle.refresh();
  }

  // ---------- 毎フレーム ----------
  update(time, delta) {
    const p = this.player;
    p.update(time);
    this.riddle.update(time, delta);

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

    if (!this.busy && p.interactPressed() && p.onGround) {
      if (atElevator) this.useElevator();
      else if (atStele) this.readStele();
      else if (atEdge) this.measureSun();
    }
  }
}
