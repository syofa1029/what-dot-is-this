import Phaser from 'phaser';
import { FONT, PLANETS, TILE, displayHubName, displayOrbName, displayRoomName, roomAt } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Dialog } from '../systems/Dialog.js';
import { buildCircleMap, PAD } from '../systems/CircleMap.js';
import { ensureTileset, TILESET } from '../systems/Textures.js';
import { Player } from '../objects/Player.js';
import { Elevator, ELEV } from '../objects/Elevator.js';
import { STAGES } from '../stages/index.js';
import { drawOrb } from '../systems/Orbs.js';
import { RoomFeatures } from '../objects/RoomFeatures.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { hitStop, sparkle } from '../systems/Feel.js';

const BANNER_Y = 60; // 部屋の名前の表示の高さ（画面に固定）

const SHAKE_MS = 2000;

// 全惑星共通のステージ。左端にエレベーター内部を含む。
// エレベーターは固定で、右側の「惑星の部屋」だけを組み替える。
export class PlanetStageScene extends Phaser.Scene {
  constructor() {
    super('PlanetStage');
  }

  create(data) {
    this.entry = data?.entry ?? 'first';
    this.room = null;
    this.busy = false;
    const cam = this.cameras.main;
    cam.setBackgroundColor('#000000');
    cam.setRoundPixels(true);

    this.elevator = new Elevator(this);
    this.elevator.setCount(GameState.data.revolutions);

    // 扉が閉じている間は、扉の右側を黒で隠す
    this.curtain = this.add.rectangle(ELEV.MAP_X, -20000, 40000, 40000, 0x000000).setOrigin(0).setDepth(5);

    this.player = new Player(this, ELEV.SPAWN_X, 0, 1);
    this.physics.add.collider(this.player, this.elevator.solids);
    cam.startFollow(this.player, true, 0.15, 0.15);

    this.dialog = new Dialog(this);
    this.banner = this.add
      .text(480, BANNER_Y, '', { fontFamily: FONT, fontSize: '28px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(900)
      .setAlpha(0);
    this.rumble = this.add
      .text(480, 120, 'ゴゴゴゴ……', { fontFamily: FONT, fontSize: '30px', color: '#d8c8c0' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(900)
      .setVisible(false);

    this.hint = this.add
      .text(0, 0, '↑', { fontFamily: FONT, fontSize: '16px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false);

    if (this.entry === 'wheelReturn') {
      // 回し車の出口の穴に落ちた：エレベーターの真上から落ちてきて、扉の前に着地する
      this.buildRoom(data.planet);
      this.room.entered = true;
      this.curtain.setAlpha(0);
      this.elevator.open(0);
      this.player.body.reset(ELEV.MAP_X + 2 * TILE, -60);
    } else if (this.entry === 'resume') {
      // 途中の部屋に戻る：最後にいた部屋につないで扉を開ける
      this.buildRoom(roomAt(GameState.data.ringOffset));
      this.time.delayedCall(600, () => this.openDoor());
    } else {
      // 最初の部屋に入る：扉は閉じたまま。「回す」と最初の部屋につながる
      this.updateBounds();
    }
    cam.fadeIn(400, 0, 0, 0);
  }

  // ---------- 惑星の部屋の組み立て ----------
  destroyRoom() {
    if (!this.room) return;
    this.room.collider.destroy();
    this.room.map.destroy();
    this.room.bg.destroy();
    this.room.orb?.destroy();
    this.room.features.destroy(this.player);
    this.room.stub?.forEach((o) => o.destroy());
    this.player.stepProbe = null;
    this.room = null;
    this.inVertical = false;
  }

  buildRoom(planetId) {
    this.destroyRoom();
    const planet = PLANETS[planetId];
    const cm = buildCircleMap(planet, STAGES[planetId] ?? null);
    // 天王星のように扉がてっぺんにある縦の部屋（cm.topDoor）は、エレベーターとは離れた所に組む。
    // 扉をくぐると画面が90°傾く演出のあと、この部屋の穴へ移る（tiltIntoRoom）
    const vertical = !!cm.topDoor;
    const mapX = vertical ? ELEV.MAP_X + 3000 : ELEV.MAP_X;
    const mapY = vertical ? 600 : -cm.floorRow * TILE; // ふつうは扉の床（floorRow の上面）をエレベーターの床 y=0 にそろえる

    const bg = this.add
      .circle(mapX + cm.cx * TILE, mapY + cm.cy * TILE, cm.R * TILE, planet.interior)
      .setDepth(-5);

    const key = ensureTileset(this, planet);
    const map = this.make.tilemap({ data: cm.data, tileWidth: TILE, tileHeight: TILE, insertNull: true });
    const tileset = map.addTilesetImage(key, key, TILE, TILE, TILESET.margin, TILESET.spacing);
    const layer = map.createLayer(0, tileset, mapX, mapY).setDepth(0);
    layer.setCollisionByExclusion([-1]);
    const collider = this.physics.add.collider(this.player, layer);
    this.player.stepProbe = (x, y) => !!layer.getTileAtWorldXY(x, y)?.collides;

    // 台座の上の玉（まだ取っていなければ）
    let orb = null;
    if (!GameState.data.orbs[planetId]) {
      const ox = mapX + (cm.pedestal.col + 1) * TILE;
      const oy = mapY + cm.pedestal.row * TILE - 14;
      orb = this.add.graphics({ x: ox, y: oy }).setDepth(11); // 暗くなっても玉は見える（目印）
      drawOrb(orb, planetId, 0, 0, 9);
      this.tweens.add({ targets: orb, y: oy - 4, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    // 月・アイテム・調べられる物
    const features = new RoomFeatures(this, {
      planet,
      stage: STAGES[planetId] ?? null,
      cm,
      mapX,
      mapY,
      layer,
      player: this.player,
      onMiss: () => this.miss(),
      isPaused: () => this.busy,
    });

    this.player.setGravityMultiplier(planet.gravity);
    this.room = {
      features,
      planet,
      map,
      layer,
      bg,
      collider,
      entered: false,
      bounds: { x: 0, y: mapY, right: mapX + cm.cols * TILE, bottom: mapY + cm.rows * TILE },
      enterX: mapX + (PAD + 2) * TILE,
      orb,
      pedestalWorld: { x: mapX + cm.pedestal.col * TILE, y: mapY + cm.pedestal.row * TILE }, // 台座の左上（デバッグのワープ用）
    };
    if (vertical) {
      const holeX = mapX + ((cm.topDoor.col0 + cm.topDoor.col1 + 1) / 2) * TILE;
      this.room.vertical = true;
      this.room.mapBounds = { x: mapX, y: mapY, w: cm.cols * TILE, h: cm.rows * TILE };
      this.room.exitY = mapY + cm.topDoor.interiorTop * TILE; // 足がこれより上（穴の中）に入ったらエレベーターへ戻る
      this.room.dropPoint = [holeX, mapY + cm.topDoor.interiorTop * TILE + 4]; // 穴のすぐ下から落ちて入る
      this.room.enterX = Infinity; // 部屋に入ったのは傾いたとき（tiltIntoRoom）
      // 扉の外の小さな床と壁（傾く前に、扉の外の何もない所へ落ちないように）
      const floor = this.add.zone(ELEV.MAP_X + 40, 8, 80, 16);
      const wall = this.add.zone(ELEV.MAP_X + 88, -48, 16, 112);
      for (const z of [floor, wall]) this.physics.add.existing(z, true);
      const stubCollider = this.physics.add.collider(this.player, [floor, wall]);
      this.room.stub = [stubCollider, floor, wall];
    }
    this.updateBounds();
  }

  updateBounds() {
    const cam = this.cameras.main;
    if (this.room?.vertical) {
      // 縦の部屋：部屋の中ではその部屋だけ、エレベーターの中ではエレベーターのまわりだけ
      const b = this.room.mapBounds;
      if (this.inVertical) cam.setBounds(b.x, b.y, b.w, b.h);
      else cam.setBounds(0, -330, 960, 540);
    } else if (this.room) {
      const b = this.room.bounds;
      const top = Math.min(b.y, -300);
      const bottom = Math.max(b.bottom, 240);
      cam.setBounds(0, top, b.right, bottom - top);
    } else {
      cam.setBounds(0, -330, 960, 540);
    }
  }

  // ---------- 扉 ----------
  async openDoor() {
    this.tweens.add({ targets: this.curtain, alpha: 0, duration: 500 });
    await this.elevator.open();
  }

  async closeDoor() {
    this.tweens.add({ targets: this.curtain, alpha: 1, duration: 300 });
    await this.elevator.close();
  }

  // ---------- 操作盤 ----------
  async usePanel() {
    this.busy = true;
    this.player.lock();
    const hub = displayHubName(GameState.data.phase);
    const choice = await this.dialog.choose('操作盤', [{ label: '回す' }, { label: `${hub}へ戻る` }, { label: 'やめる' }]);
    if (choice === 0) await this.rotate();
    else if (choice === 1) return this.returnToSun();
    this.busy = false;
    this.player.unlock();
  }

  // 外周の8部屋が1マス回る
  async rotate() {
    const st = GameState.data;
    const prev = st.revolutions;
    // 揺れの演出は、ゲーム全体で2回目以降ならスキップ可（カウンターは出発のたびに0に戻るので別のフラグで覚える）
    const skippable = st.hasRotated;
    await this.closeDoor();

    const offset = (st.ringOffset + 1) % 8;
    GameState.set({ ringOffset: offset, revolutions: prev + 1, hasRotated: true });

    const cam = this.cameras.main;
    cam.shake(SHAKE_MS, 0.006);
    Sound.play('quake', { dur: (skippable ? 0.8 : 1) * SHAKE_MS / 1000 });
    this.rumble.setVisible(true);
    const dustEvent = this.time.addEvent({ delay: 45, loop: true, callback: () => this.ceilingDust() });
    this.tweens.add({ targets: this.rumble, alpha: { from: 0.3, to: 1 }, duration: 160, yoyo: true, repeat: -1 });
    this.tweens.addCounter({
      from: prev,
      to: prev + 1,
      duration: SHAKE_MS * 0.8,
      onUpdate: (tw) => this.elevator.setCount(Math.round(tw.getValue())),
    });

    // 揺れている間に、扉の右側を次の惑星に組み替える
    await this.wait(80);
    this.buildRoom(roomAt(offset));
    await this.wait(SHAKE_MS - 80, skippable);

    cam.shakeEffect.reset();
    this.tweens.killTweensOf(this.rumble);
    this.rumble.setVisible(false).setAlpha(1);
    dustEvent.remove();
    this.elevator.setCount(GameState.data.revolutions);
    await this.openDoor();
  }

  wait(ms, skippable = false) {
    return new Promise((resolve) => {
      const kb = this.input.keyboard;
      const done = () => {
        timer.remove();
        kb.off('keydown', onKey);
        resolve();
      };
      const onKey = (e) => {
        if (['KeyZ', 'Space', 'Enter'].includes(e.code)) done();
      };
      const timer = this.time.delayedCall(ms, done);
      if (skippable) kb.on('keydown', onKey);
    });
  }

  returnToSun() {
    this.cameras.main.fadeOut(500, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('SunHub', { from: 'elevator' }));
  }

  async pickUpOrb(room) {
    const id = room.planet.id;
    const orb = room.orb;
    room.orb = null;
    this.busy = true;
    this.player.lock();
    GameState.set({ orbs: { ...GameState.data.orbs, [id]: 'carried' } });
    this.tweens.killTweensOf(orb);
    room.features.onOrbTaken();
    Sound.play('pickup');
    sparkle(this, orb.x, orb.y);
    this.tweens.add({ targets: orb, y: orb.y - 24, alpha: 0, scale: 1.6, duration: 500, onComplete: () => orb.destroy() });
    await this.dialog.message(`${displayOrbName(id, GameState.data.phase)}を手に入れた。\n${displayHubName(GameState.data.phase)}の石碑に、これがはまりそうな穴があった。`);
    this.busy = false;
    this.player.unlock();
  }

  // メッセージを1つ出して、閉じたら操作に戻る
  // text が配列なら1ページずつ
  async say(text) {
    this.busy = true;
    this.player.lock();
    // ページは文字列か { text, mirror }（鏡文字）か { diagram }（図）
    for (const page of Array.isArray(text) ? text : [text]) {
      if (typeof page === 'string') await this.dialog.message(page);
      else if (page.diagram) await this.showDiagram(page.diagram);
      else await this.dialog.message(page.text, { mirror: page.mirror });
    }
    this.busy = false;
    this.player.unlock();
  }

  // ---------- デバッグ（src/debug/Debug.js から。npm run dev で ?debug のときだけ使われる） ----------
  // 'pedestal'：玉の台座の前（左）へ。'elevator'：エレベーターの中の操作盤の前へ
  debugWarp(target) {
    const p = this.player;
    const room = this.room;
    if (target === 'pedestal' && room) {
      if (room.vertical && !this.inVertical) {
        this.inVertical = true; // 天王星：傾く演出を飛ばして、縦の部屋へ
        this.cameras.main.setRotation(0);
      }
      if (!room.entered) {
        room.entered = true;
        GameState.set({ lastRoom: room.planet.id });
      }
      // 台座の左（台座の上面から6行下まで）に地面があればそこへ（坂の途中の台座は、左の地面が少し低い）。
      // 浮いた台座（水星など）で下に地面がなければ、台座の左端の上へ（玉にすぐ届く）
      const { x, y } = room.pedestalWorld;
      let groundY = null;
      for (let r = 0; r <= 6 && groundY === null; r++) {
        const t = room.layer.getTileAtWorldXY(x - 24, y + 4 + r * TILE);
        if (t?.collides) groundY = room.layer.y + t.pixelY;
      }
      if (groundY !== null) p.body.reset(x - 24, groundY);
      else p.body.reset(x + 1, y);
    } else {
      if (room?.vertical) this.inVertical = false;
      p.body.reset(ELEV.PANEL_X, 0);
    }
    p.setVelocity(0, 0);
    this.updateBounds();
  }

  // F1 で玉を持った：台座の上の玉を消す
  debugRefresh() {
    const room = this.room;
    if (room?.orb && GameState.data.orbs[room.planet.id]) {
      room.orb.destroy();
      room.orb = null;
      room.features.onOrbTaken();
    }
  }

  // 天王星：右の扉をくぐった瞬間「ガン」と画面ごと時計回りに90°傾き、縦向きに組んだ部屋の穴から落ちて入る
  async tiltIntoRoom() {
    const room = this.room;
    const p = this.player;
    const cam = this.cameras.main;
    this.busy = true;
    p.lock();
    this.flashText('ガン！');
    cam.shake(380, 0.012);
    await new Promise((r) => this.tweens.add({ targets: cam, rotation: Math.PI / 2, duration: 520, ease: 'Back.easeOut', onComplete: r }));
    await this.wait(300);
    cam.fadeOut(220, 0, 0, 0);
    await this.wait(240);
    p.body.reset(...room.dropPoint);
    p.setVelocity(0, 0);
    this.inVertical = true;
    this.updateBounds();
    cam.setRotation(0);
    cam.fadeIn(260, 0, 0, 0);
    if (!room.entered) {
      room.entered = true;
      GameState.set({ lastRoom: room.planet.id });
      this.showBanner(displayRoomName(room.planet.id, GameState.data.phase));
    }
    this.busy = false;
    p.unlock();
  }

  // 天王星：てっぺんの穴まで登ったら、傾いた画面が戻りながらエレベーターの中へ
  async tiltBackToElevator() {
    const p = this.player;
    const cam = this.cameras.main;
    this.busy = true;
    p.lock();
    cam.fadeOut(200, 0, 0, 0);
    await this.wait(220);
    p.body.reset(ELEV.WIDTH - 40, 0);
    p.setVelocity(0, 0);
    p.setFlipX(true);
    this.inVertical = false;
    this.updateBounds();
    cam.setRotation(Math.PI / 2);
    cam.fadeIn(200, 0, 0, 0);
    cam.shake(300, 0.01);
    await new Promise((r) => this.tweens.add({ targets: cam, rotation: 0, duration: 520, ease: 'Back.easeOut', onComplete: r }));
    this.busy = false;
    p.unlock();
  }

  flashText(text) {
    const t = this.add
      .text(480, 200, text, { fontFamily: FONT, fontSize: '56px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(950);
    this.tweens.add({ targets: t, scale: { from: 1.4, to: 1 }, alpha: { from: 1, to: 0 }, duration: 900, onComplete: () => t.destroy() });
  }

  // 図を画面の真ん中に出して、キーを押すまで待つ。
  // 'orbit'：土星の砂時計の台座の中の図。真ん中の空白の円を「水 金 地 火 木 土 天 海」が囲む
  // （DESIGN.md「謎解き」の配置のルートの手がかり。惑星の名前そのものではなく1文字ずつ）
  showDiagram(kind) {
    const c = this.add.container(480, 260).setScrollFactor(0).setDepth(1001);
    const g = this.add.graphics();
    g.fillStyle(0x1a140c, 0.94).fillRect(-200, -200, 400, 400);
    g.lineStyle(2, 0xc8b574).strokeRect(-200, -200, 400, 400);
    c.add(g);
    if (kind === 'orbit') {
      const labels = ['水', '金', '地', '火', '木', '土', '天', '海'];
      g.lineStyle(1, 0x8a7a58, 0.8);
      labels.forEach((_, i) => g.strokeCircle(0, 0, 40 + i * 19)); // 円い道
      g.lineStyle(2, 0xe8d9a0).strokeCircle(0, 0, 26); // 真ん中の空白の円
      labels.forEach((t, i) => {
        const a = -Math.PI / 2 + i * 0.78;
        const r = 40 + i * 19;
        c.add(this.add.text(Math.cos(a) * r, Math.sin(a) * r, t, { fontFamily: FONT, fontSize: '16px', color: '#f4ecc8' }).setOrigin(0.5));
      });
    }
    c.add(this.add.text(0, 182, '▼', { fontFamily: FONT, fontSize: '14px', color: '#c8b574' }).setOrigin(0.5));
    return new Promise((resolve) => {
      const kb = this.input.keyboard;
      const onKey = (e) => {
        if (['KeyZ', 'Space', 'Enter', 'KeyX', 'Escape'].includes(e.code)) {
          kb.off('keydown', onKey);
          c.destroy();
          resolve();
        }
      };
      kb.on('keydown', onKey);
    });
  }

  // ミス：1ヒットでステージの最初（エレベーターの前）から。残機はなし
  async miss() {
    if (this.busy || !this.room) return;
    this.busy = true;
    const p = this.player;
    p.lock();
    p.body.setVelocity(0, 0);
    p.body.setAllowGravity(false);
    p.setTint(0x5a1010);
    hitStop(this, 110); // ミス：短く画面が止まってから暗転
    this.cameras.main.flash(220, 170, 30, 20);
    this.cameras.main.shake(260, 0.008);
    Sound.play('miss');
    await this.wait(550);
    const cam = this.cameras.main;
    cam.fadeOut(260, 0, 0, 0);
    await this.wait(300);
    p.clearTint();
    p.body.setAllowGravity(true);
    // 触れたチェックポイントがあればそこから、なければ扉の前の床から
    const start = this.room.vertical ? this.room.dropPoint : [ELEV.MAP_X + 2 * TILE, 0];
    const [sx, sy] = this.room.features.respawnPoint() ?? start;
    p.body.reset(sx, sy);
    p.setFlipX(false);
    this.room.features.reset();
    cam.fadeIn(300, 0, 0, 0);
    await this.wait(300);
    this.busy = false;
    p.unlock();
  }

  // 部屋の名前：ゆっくり浮かび上がって、しばらくして上へ薄れて消える
  showBanner(text) {
    const b = this.banner;
    b.setText(text);
    this.tweens.killTweensOf(b);
    b.setAlpha(0).setY(BANNER_Y + 14);
    this.tweens.chain({
      targets: b,
      tweens: [
        { alpha: 1, y: BANNER_Y, duration: 1000, ease: 'Sine.easeOut' },
        { alpha: 0, y: BANNER_Y - 10, duration: 1100, delay: 1600, ease: 'Sine.easeIn' },
      ],
    });
  }

  // エレベーターが回っているあいだ、天井から落ちる細かいほこり（見た目だけ）
  ceilingDust() {
    const x = Phaser.Math.Between(ELEV.WALL + 8, ELEV.WIDTH - ELEV.WALL - 8);
    const d = this.add.rectangle(x, -ELEV.HEIGHT + 2, Math.random() < 0.3 ? 2 : 1, Math.random() < 0.3 ? 2 : 1, 0xcfc6bc, 0.85).setDepth(8);
    this.tweens.add({
      targets: d,
      y: -2,
      x: x + Phaser.Math.Between(-8, 8),
      alpha: { from: 0.85, to: 0.2 },
      duration: Phaser.Math.Between(700, 1200),
      ease: 'Quad.easeIn',
      onComplete: () => d.destroy(),
    });
  }

  // ---------- 毎フレーム ----------
  update(time, delta) {
    if (this.__hitStop) return; // ヒットストップ中は、すべて止める
    const p = this.player;
    p.update(time);
    const room = this.room;
    room?.features.update(time, delta, p);
    // BGM：エレベーターの中で扉が閉まっているときは機械の音、それ以外はその部屋の曲
    if (room) Music.play(this.elevator.isInside(p) && !this.elevator.isOpen ? 'elevator' : room.planet.id);

    // ↑：操作盤 → 部屋の中の調べられる物・巻尺の順
    const atPanel = this.elevator.isAtPanel(p) && p.onGround;
    const action = !atPanel && room && !this.busy ? room.features.nearbyAction(p) : null;
    this.elevator.hint.setVisible(atPanel && !this.busy);
    this.hint.setVisible(!!action && !this.busy).setPosition(p.x, p.y - 40);
    if (!this.busy && p.interactPressed()) {
      if (atPanel) this.usePanel();
      else if (action) this.say(action());
    }

    // アイテムに触れたら拾う
    const item = room && !this.busy ? room.features.touchingItem(p) : null;
    if (item) this.say(room.features.takeItem(item));

    if (room && !room.entered && p.x > room.enterX) {
      // 惑星の部屋に入った
      room.entered = true;
      GameState.set({ lastRoom: room.planet.id });
      this.showBanner(displayRoomName(room.planet.id, GameState.data.phase));
    }

    // 玉に触れたら取る
    if (room?.orb && !this.busy && Phaser.Math.Distance.Between(p.x, p.y - 14, room.orb.x, room.orb.y) < 20) {
      this.pickUpOrb(room);
    }

    // 縦の部屋（天王星）：扉をくぐったら画面が傾いて部屋へ。部屋のてっぺんの穴まで登ったらエレベーターへ
    if (room?.vertical && !this.busy) {
      if (!this.inVertical && this.elevator.isOpen && p.x > ELEV.WIDTH - 12) this.tiltIntoRoom();
      else if (this.inVertical && p.body.bottom < room.exitY) this.tiltBackToElevator();
    }

    // 念のため：ワールドの外に落ちたらエレベーターに戻す
    const bottom = room ? room.bounds.bottom : 400;
    if (p.y > bottom + 200) {
      p.setPosition(ELEV.SPAWN_X, 0).setVelocity(0, 0);
    }
  }
}
