import Phaser from 'phaser';
import { FONT, PLANETS, TILE, displayHubName, displayOrbName, displayRoomName, roomAt } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Dialog } from '../systems/Dialog.js';
import { buildCircleMap, escapeClimb, PAD, T } from '../systems/CircleMap.js';
import { ESCAPE_ORDER, STAR_SYMBOLS } from '../stages/escape.js';
import { SeaDragon, makeStarOrb } from '../objects/SeaDragon.js';
import { FinaleChase, DEATH_EASE } from '../objects/FinaleChase.js';
import { subtitle, holdSkip } from '../systems/Cutscene.js';
import { Run } from '../systems/Run.js';
import { ensureTileset, TILESET } from '../systems/Textures.js';
import { Player } from '../objects/Player.js';
import { Elevator, ELEV } from '../objects/Elevator.js';
import { STAGES } from '../stages/index.js';
import { drawOrb } from '../systems/Orbs.js';
import { RoomFeatures } from '../objects/RoomFeatures.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { dust, hitStop, sparkle } from '../systems/Feel.js';
import { Observer, isRequestDone } from '../objects/Observer.js';
import { OBSERVERS, OBSERVER_TEXT } from '../config/story.js';
import { openJournal } from './JournalScene.js';
import { drawPortraitCloseUp } from '../objects/AuthorRoom.js';
import { drawOrbitDiagram } from '../objects/OrbitDiagram.js';
import { NOTE_TEXT_COLOR } from '../config/clues.js';
import { Atmosphere } from '../objects/Atmosphere.js';
import { RoomAmbience } from '../objects/RoomAmbience.js';
import { FINALE_ZOOM } from '../config/atmosphere.js';

const BANNER_Y = 60; // 部屋の名前の表示の高さ（画面に固定）

const SHAKE_MS = 2000;

// 部屋のやり直しで、この部屋につないだときに戻すもの（被弾数・タイム・読んだメモ・入った部屋の記録は戻さない）
const RETRY_KEYS = ['orbs', 'items', 'requests', 'obs', 'neptuneOpen'];

const LAVA = 0xff6a10;
const LAVA_HI = 0xffc040;
const LAVA_RISE = 12; // 逃走パートの部屋の溶岩が湧き上がる速さ（px/秒）

// 逃走パート（以降）か
function escapePhase() {
  const ph = GameState.data.phase;
  return ph === 'escape' || ph === 'finale';
}

// 逃走パートで、エレベーターがつながっている星（まだどこにもつながっていなければ null）
function escapeRoomId() {
  const i = GameState.data.escapeAt ?? -1;
  return i >= 0 ? ESCAPE_ORDER[i] : null;
}

// 逃走パートの部屋：探索の仕掛け（敵・雷・風・霧・暗闇・鏡・メモ・アイテム）は外し、見た目の地形だけ残す。
// 部屋の中の床にはもう降りない（下から溶岩で満たされていく）ので、扉の前から棚へ登るだけ
function escapeStageOf(stage) {
  if (!stage) return null;
  const { terrain, water, skyRings, storm, platforms, ringSpeed, ringSurface, snow } = stage;
  return { terrain, water, skyRings, storm, platforms, ringSpeed, ringSurface, snow };
}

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
    // カメラを引いても（海王星の玉座の間など）、画面に貼りついた物（息のゲージ・字幕・メッセージ・デバッグ表示）の大きさと位置は変えない
    if (!this.uiZoomHooked) {
      this.uiZoomHooked = true;
      this.sys.events.on('prerender', () => this.unzoomUi(true));
      this.sys.events.on('render', () => this.unzoomUi(false));
    }

    // 場面が閉じるとき（部屋のやり直し・フィナーレで死んだあとの作り直し・ほかの場面へ移るとき）は destroyRoom が呼ばれないので、
    // 部屋で鳴らし続けていた音（深海の環境音・渦・玉座のうなり・吹雪・深い層の吹き上げと前線・水門・部屋の空気など）を、ここで必ず止める
    this.events.once('shutdown', () => {
      this.roomSounds?.stop(0.3);
      this.roomSounds = null;
      Sound.setMuffle(null); // 深海の部屋のこもり
    });

    this.elevator = new Elevator(this);
    this.elevator.setCount(GameState.data.revolutions);

    // 扉が閉じている間は、扉の右側を黒で隠す
    this.curtain = this.add.rectangle(ELEV.MAP_X, -20000, 40000, 40000, 0x000000).setOrigin(0).setDepth(5);

    this.player = new Player(this, ELEV.SPAWN_X, 0, 1);
    this.physics.add.collider(this.player, this.elevator.solids);
    cam.startFollow(this.player, true, 0.15, 0.15);

    this.dialog = new Dialog(this);
    // 記録帳（C か Tab）。押されたことだけ覚えて、update で開く
    this.wantJournal = false;
    this.input.keyboard.addCapture('TAB');
    for (const k of ['keydown-C', 'keydown-TAB']) this.input.keyboard.on(k, () => (this.wantJournal = true));
    // 一時停止のメニュー（Esc）。押されたことだけ覚えて、update で開く
    this.wantMenu = false;
    this.input.keyboard.on('keydown-ESC', () => (this.wantMenu = true));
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

    if (escapePhase()) {
      this.elevator.setMelted(true);
      this.elevator.setStarOrbs(GameState.data.starOrbs?.length ?? 0);
    }
    if (this.entry === 'wheelReturn') {
      // 回し車の出口の穴に落ちた：エレベーターの真上（棚のあたり）から落ちてきて、扉の前に着地する
      this.returnFromWheel(data.planet);
    } else if (this.entry === 'resume' && escapePhase()) {
      // 逃走パートの途中から：最後にいた星のエレベーター。星珠を取った後なら、扉は溶岩で閉ざされている
      const id = escapeRoomId();
      if (!id) this.updateBounds();
      else {
        const done = GameState.data.starOrbs?.includes(id);
        this.buildRoom(id, { done });
        if (done) this.room.sealed = true;
        else this.time.delayedCall(600, () => this.openDoor());
      }
    } else if (this.entry === 'escape') {
      // ボス戦のピンチから逃げ込んだ：扉は閉じたまま。「回す」と水星につながる
      this.updateBounds();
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
    this.room.observer?.destroy();
    if (this.room.membrane) {
      this.tweens.killTweensOf(this.room.membrane);
      this.room.membrane.destroy();
    }
    this.room.atmo?.destroy();
    this.room.ambience?.destroy();
    this.room.features.destroy(this.player);
    this.room.stub?.forEach((o) => o.destroy());
    this.room.escapeObjs?.forEach((o) => {
      this.tweens.killTweensOf(o);
      o.destroy();
    });
    this.player.stepProbe = null;
    // 部屋の物の destroy で止めそこねた音も、ここで止める
    this.roomSounds?.stop(0.3);
    this.roomSounds = null;
    this.room = null;
    this.inVertical = false;
  }

  // opts.done：逃走パートで、もう星珠を取った後（岩は崩れていて、溶岩はいっぱい）
  buildRoom(planetId, opts = {}) {
    this.destroyRoom();
    // この部屋で鳴らす音のまとまり（destroyRoom と、場面が閉じるときに止める）
    this.roomSounds = Sound.beginScope();
    const planet = PLANETS[planetId];
    const cm = buildCircleMap(planet, STAGES[planetId] ?? null);
    const ph = GameState.data.phase;
    const mode = escapePhase() && planetId !== 'neptune' ? 'escape' : ph === 'finale' && planetId === 'neptune' ? 'finale' : 'explore';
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
      stage: mode === 'escape' ? escapeStageOf(STAGES[planetId]) : (STAGES[planetId] ?? null),
      cm,
      mapX,
      mapY,
      layer,
      player: this.player,
      onMiss: () => this.miss(),
      onHit: (x) => this.hurt(x),
      isPaused: () => this.busy,
      finale: mode === 'finale',
      mode,
    });

    this.player.setGravityMultiplier(planet.gravity);
    this.lastSafe = null;
    this.room = {
      mode,
      cm,
      mapX,
      mapY,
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
    // 部屋の空気（温度の色・漂う粒・暗さと光源・背景のシルエット。quality1.md。今は深海の部屋だけ）
    if (mode !== 'escape' && Atmosphere.enabledFor(planetId)) {
      const ent = STAGES[planetId]?.throneHall?.entrance;
      this.room.atmo = new Atmosphere(this, { planet, cm, mapX, mapY, features, orbAt: () => this.room?.orb ?? null, throneEntranceCol: ent ? ent.col + 2 : null });
    }
    // ほかの部屋の空気（quality3.md。暗さを足さない軽い作り。玉集めの部屋だけ）
    if (mode === 'explore' && RoomAmbience.enabledFor(planetId)) this.room.ambience = new RoomAmbience(this, { planet, cm, mapX, mapY, features, player: this.player });
    if (mode === 'escape') this.setupEscapeRoom(opts.done);
    if (mode === 'finale') this.setupFinaleRoom();
    // 観測者（探索と、逃走パートの部屋。海王星のフィナーレにはいない。天王星の逃走パートにもいない）。頼みを聞くまでは、玉の台座を薄い膜が覆う
    // （天王星は頼みごとの前に玉を取る流れなので、膜はない：stage.noMembrane）
    const st = STAGES[planetId] ?? {};
    if (OBSERVERS[planetId] && (mode === 'explore' || (mode === 'escape' && this.room.shelf && st.escapeObserver !== false))) {
      this.room.observer = new Observer(this, { id: planetId, mode, toWorld: features.toWorld, features, shelf: this.room.shelf });
    }
    if (orb && mode === 'explore' && !isRequestDone(planetId) && !st.noMembrane) this.room.membrane = this.makeMembrane(orb.x, orb.y);
    // 部屋のやり直し用：この部屋につないだときの状態（玉・アイテム・観測者の頼みと進み具合・砕いた岩）を覚えておく
    if (mode === 'explore') this.roomSnapshot = JSON.parse(JSON.stringify(Object.fromEntries(RETRY_KEYS.map((k) => [k, GameState.data[k]]))));
    this.updateBounds();
  }

  // ---------- 一時停止のメニュー（Esc） ----------
  // 玉集めの部屋（探索）のときだけ。「この部屋をやり直す」は、部屋に入ったあとだけ選べる
  async pauseMenu() {
    const room = this.room;
    this.busy = true;
    this.player.lock();
    this.physics.world.pause();
    this.hint.setVisible(false);
    const canRetry = !!room?.entered && room.mode === 'explore';
    const choice = await this.dialog.choose('一時停止', [{ label: 'つづける' }, { label: 'この部屋をやり直す', disabled: !canRetry }]);
    if (choice === 1 && canRetry) {
      const sure = await this.dialog.choose('この部屋に入ったときに戻して、やり直す？（取った玉やアイテムも戻る）', [{ label: 'やり直す' }, { label: 'やめる' }]);
      if (sure === 0) return this.retryRoom();
    }
    this.physics.world.resume();
    this.busy = false;
    this.player.unlock();
  }

  // 部屋をやり直す：この部屋につないだときの状態に戻して、エレベーターの中（扉の前）から始める。
  // 部屋の中の仕掛けは、場面ごと作り直すので全部戻る。被弾数・タイム・読んだメモは戻さない
  retryRoom() {
    if (this.roomSnapshot) GameState.set(JSON.parse(JSON.stringify(this.roomSnapshot)));
    Sound.play('select');
    const cam = this.cameras.main;
    cam.fadeOut(400, 0, 0, 0);
    cam.once('camerafadeoutcomplete', () => this.scene.restart({ entry: 'resume' }));
  }

  // 画面に貼りついた物（scrollFactor 0）を、カメラの倍率の逆に縮めて描く（描き終わったら元に戻す）。
  // カメラは中心を軸に倍率をかけるので、中心からの距離を 1/倍率 にして、大きさも 1/倍率 にすると、倍率 1 のときと同じに見える
  unzoomUi(before) {
    if (!before) {
      for (const [o, x, y, sx, sy] of this.uiUnzoomed ?? []) {
        o.x = x;
        o.y = y;
        o.setScale(sx, sy);
      }
      this.uiUnzoomed = null;
      return;
    }
    const cam = this.cameras.main;
    const z = cam.zoom;
    if (Math.abs(z - 1) < 1e-4) return;
    const cx = cam.x + cam.width / 2;
    const cy = cam.y + cam.height / 2;
    this.uiUnzoomed = [];
    for (const o of this.children.list) {
      if (o.scrollFactorX !== 0 || o.scrollFactorY !== 0 || !o.visible || typeof o.setScale !== 'function') continue;
      this.uiUnzoomed.push([o, o.x, o.y, o.scaleX, o.scaleY]);
      o.x = cx + (o.x - cx) / z;
      o.y = cy + (o.y - cy) / z;
      o.setScale(o.scaleX / z, o.scaleY / z);
    }
  }

  // 玉を覆う薄い膜（観測者の頼みを聞くまで、玉を取れない）。ゆっくり揺らめく
  makeMembrane(x, y) {
    const g = this.add.graphics({ x, y }).setDepth(12);
    g.fillStyle(0xe8f0ff, 0.16).fillCircle(0, -2, 17);
    g.lineStyle(1.5, 0xf4f8ff, 0.6).strokeCircle(0, -2, 17);
    g.fillStyle(0xffffff, 0.35).fillEllipse(-6, -10, 6, 3);
    this.tweens.add({ targets: g, alpha: { from: 0.55, to: 1 }, scale: { from: 0.97, to: 1.03 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return g;
  }

  // 観測者の頼みが済んだ：膜がほどけて消える。膜があったら true
  dissolveMembrane() {
    const m = this.room?.membrane;
    if (!m) return false;
    this.room.membrane = null;
    this.tweens.killTweensOf(m);
    Sound.play('membrane');
    sparkle(this, m.x, m.y - 2, { count: 10, color: 0xe8f0ff, depth: 13 });
    this.tweens.add({ targets: m, scale: 1.6, alpha: 0, duration: 700, ease: 'Sine.easeOut', onComplete: () => m.destroy() });
    return true;
  }

  // 観測者と話す（fn はメッセージを出す async 関数）。終わるまで操作を止める
  async talkObserver(fn) {
    if (this.busy) return;
    this.busy = true;
    this.player.lock();
    this.hint.setVisible(false);
    try {
      await fn();
    } finally {
      this.busy = false;
      this.player.unlock();
    }
  }

  // 枠の外の光（星の外側がその惑星の色で光る）と、ゆっくり回る枠の模様。逃走パートの部屋と、海王星のフィナーレ
  addOuterGlow(objs) {
    const room = this.room;
    const { cm, mapX, mapY, planet, layer } = room;
    const ccx = mapX + cm.cx * TILE;
    const ccy = mapY + cm.cy * TILE;
    const R = cm.R * TILE;
    const [fa, fb] = planet.frame;
    const glow = this.add.graphics({ x: ccx, y: ccy }).setDepth(-6);
    glow.fillStyle(fa, 0.14).fillCircle(0, 0, R + (PAD + 10) * TILE);
    glow.fillStyle(fa, 0.28).fillCircle(0, 0, R + (PAD + 4) * TILE);
    glow.fillStyle(fa, 0.9).fillCircle(0, 0, R + PAD * TILE);
    this.tweens.add({ targets: glow, alpha: { from: 0.75, to: 1 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    objs.push(glow);
    layer.forEachTile((t) => {
      if (t.index === T.DARK) t.setAlpha(0.12);
    });
    const ring = this.add.graphics({ x: ccx, y: ccy }).setDepth(0.5);
    const rr = R - 0.75 * TILE;
    const n = Math.max(24, Math.floor((2 * Math.PI * rr) / 44));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const da = 7 / rr;
      const pts = [
        { x: Math.cos(a - da) * (rr - 6), y: Math.sin(a - da) * (rr - 6) },
        { x: Math.cos(a - da) * (rr + 6), y: Math.sin(a - da) * (rr + 6) },
        { x: Math.cos(a + da) * (rr + 6), y: Math.sin(a + da) * (rr + 6) },
        { x: Math.cos(a + da) * (rr - 6), y: Math.sin(a + da) * (rr - 6) },
      ];
      ring.fillStyle(i % 2 ? fb : 0xffffff, i % 2 ? 0.55 : 0.18).fillPoints(pts, true);
    }
    const reverse = planet.id === 'venus' || planet.id === 'uranus';
    this.tweens.add({ targets: ring, angle: reverse ? 360 : -360, duration: 60000, repeat: -1 });
    objs.push(ring);
  }

  // フィナーレの画角：プレイヤーは真ん中寄り。後ろ（左）のボスのふちが画面から出そうなら、カメラを少し左へ寄せる。
  // ただし前（右）の障害物が見えるように、プレイヤーは画面の右から 300px より右へは行かせない（寄せるのは最大 117px）。
  // 紋章をはめたあと（目を覚ます場面など、操作できないとき）は寄せない
  frameFinale(chase) {
    const cam = this.cameras.main;
    const p = this.player;
    const viewW = cam.width / cam.zoom;
    let off = 0;
    if (!this.busy && Number.isFinite(chase.front)) {
      const want = chase.front + viewW / 2 - 40; // ボスのふちが画面の左から 40px に来る真ん中
      const maxOff = Math.max(0, viewW / 2 - 300); // 右に 300px は残す
      off = Phaser.Math.Clamp(p.x - want, 0, maxOff);
      if (want > p.x) off = 0;
    }
    const cur = cam.followOffset.x;
    cam.setFollowOffset(cur + (off - cur) * 0.06, 0);
  }

  // ---------- 海王星のフィナーレ ----------
  // 探索と同じ水中の部屋。枠の外が深い青に光る。部屋に入ると、ボスそのものがエレベーター側（後ろ）から追ってくる
  // （src/objects/FinaleChase.js：横向きの叩きつけと光線、泡）。台座の奥の紋章で↑を押すと、7つの星珠がはまる
  setupFinaleRoom() {
    const room = this.room;
    const objs = [];
    this.addOuterGlow(objs);
    const f = room.features;
    // 最初の1回だけ炎を吐き、水でジュッと消える →「……炎が……届かぬ……！」
    const onFireOut = () => this.game.events.emit('boss-say', '……炎が……届かぬ……！', { shake: true });
    // 進むほど激しくなる3段階（部屋に入った所から紋章まで、どこまで進んだか）。段階が変わるとボスの声
    const emblem = f.notes.find((n) => n.kind === 'emblem');
    const onStage = (n) => {
      if (n === 2) this.game.events.emit('boss-say', '……まだ、逃げるか', { shake: true });
      if (n === 3) this.game.events.emit('boss-say', 'オオオオオオ……！', { shake: true, hold: 1800 });
    };
    // ひびの岩（CrackedWalls）：攻撃が当たるとえぐれる・ボタンは攻撃でも押される・格子は叩きつけで砕ける。
    // ボスの体は、玉座の間の入り口の狭い岩（stage.bossStop）より先へ入れない。触手と光線だけが、すき間を通って届く
    const walls = f.walls;
    const stop = STAGES.neptune.bossStop;
    room.chase = new FinaleChase(this, {
      water: f.swim,
      layer: room.layer,
      pockets: f.airPockets,
      onFireOut,
      startX: room.enterX,
      goalX: emblem?.x ?? room.enterX + 3000,
      onStage,
      onImpact: walls ? (kind, x, y, dir) => walls.impact(kind, x, y, dir) : null,
      onSweep: walls ? (x0, y0, x1, y1, half) => walls.sweep(x0, y0, x1, y1, half) : null,
      frontLimit: stop ? () => f.toWorld(stop.col, 0)[0] : null,
      onBody: walls ? (x, y0, y1) => walls.crush(x, y0, y1) : null,
      hallX: stop ? f.toWorld(stop.col + 2, 0)[0] : null, // 門より右（玉座の間の中）では、天井から瓦礫
      // 息切れした回数ぶん、少しやさしく（ストーリーだけ。1回5%、最大15%。見た目では分からないくらい）
      ease: GameState.data.mode === 'challenge' ? 0 : Math.min(DEATH_EASE.max, DEATH_EASE.step * (GameState.data.finaleDeaths ?? 0)),
    });
    if (walls) {
      walls.onForce = (y) => room.chase.forceSlam(y, walls.lattice?.x ?? null);
    }
    objs.push(room.chase);
    room.escapeObjs = objs;
  }

  // 紋章で↑：7つの星珠が1つずつ穴にはまる → 紋章が光り、海が割れて海竜が現れる
  async startFinale(note) {
    const room = this.room;
    const p = this.player;
    this.busy = true;
    p.lock();
    room.chase.stop();
    Run.stopTimer(); // チャレンジのタイムはここまで（ここからはエンディングのムービー）
    Music.stop(1.5);
    // 星珠を紋章にはめ始めた：ボスの声
    this.game.events.emit('boss-say', 'やめろ……それを、はめるな……！', { shake: true, hold: 2200 });
    for (let i = 0; i < 7; i++) {
      const orb = makeStarOrb(this, STAR_SYMBOLS[ESCAPE_ORDER[i]], { r: 5, depth: 12 });
      orb.setPosition(p.x, p.y - 20);
      const a = Math.PI / 2 + (i - 3) * 0.42;
      const tx = note.x + Math.cos(a) * 32;
      const ty = note.y + Math.sin(a) * 32;
      await new Promise((r) => this.tweens.add({ targets: orb, x: tx, y: ty, duration: 420, ease: 'Sine.easeInOut', onComplete: r }));
      Sound.play('emblemSocket', { i });
      sparkle(this, tx, ty, { count: 8, color: 0xc8f4ff, depth: 13 });
      const ring = this.add.circle(tx, ty, 4, 0xc8f4ff, 0.8).setDepth(12);
      this.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: 400, onComplete: () => ring.destroy() });
      await this.wait(180);
    }
    // 紋章が光る
    const glow = this.add.circle(note.x, note.y, 30, 0xc8f4ff, 0.7).setDepth(12);
    this.tweens.add({ targets: glow, scale: 3.2, alpha: { from: 0.9, to: 0.35 }, duration: 1200, ease: 'Sine.easeOut' });
    Sound.play('kiin');
    // 竜が目を覚ます：カメラを引いて、奥の巨大な玉座の竜の頭と目が画面に入るようにする（追跡は止まっているので、カメラを動かしてよい）。
    // そのあと目が開いて光る（ThroneHall.wakeEyes）
    const hall = room.features.hall;
    if (hall) {
      const v = hall.wakeView(note.x, note.y);
      const cam = this.cameras.main;
      cam.stopFollow();
      cam.pan(v.x, v.y, 1800, 'Sine.easeInOut');
      cam.zoomTo(v.zoom, 1800, 'Sine.easeInOut');
      await this.wait(1900);
      Sound.play('deepHum', { dur: 2.5 });
      hall.wakeEyes();
      await this.wait(700);
      Sound.play('eyesOpen');
      cam.flash(500, 200, 240, 255);
      cam.shake(600, 0.004);
      await this.wait(1600);
    } else {
      this.cameras.main.flash(500, 200, 240, 255);
      await this.wait(1300);
    }

    // ここから（海が割れる〜決着）は、一度見たら Enter 長押しで飛ばせる
    const skip = GameState.data.seenFinale ? holdSkip(this, () => this.scene.start('Finale', { skipToEnd: true })) : null;
    // 海が割れる：画面を覆う深い海が左右に分かれ、奥の光から海竜が昇ってくる
    const L = this.add.rectangle(0, 0, 480, 540, 0x06204a, 0).setOrigin(0).setScrollFactor(0).setDepth(970);
    const R = this.add.rectangle(480, 0, 480, 540, 0x06204a, 0).setOrigin(0).setScrollFactor(0).setDepth(970);
    const light = this.add.rectangle(480, 270, 10, 540, 0xd8f4ff, 0).setScrollFactor(0).setDepth(969);
    this.tweens.add({ targets: [L, R], fillAlpha: 1, duration: 600 });
    await this.wait(650);
    Sound.play('flood', { dur: 2.6 });
    this.cameras.main.shake(2200, 0.012);
    light.setFillStyle(0xd8f4ff, 1);
    this.tweens.add({ targets: L, x: -420, duration: 2000, ease: 'Cubic.easeInOut' });
    this.tweens.add({ targets: R, x: 900, duration: 2000, ease: 'Cubic.easeInOut' });
    this.tweens.add({ targets: light, width: 960, x: 0, duration: 2000, ease: 'Cubic.easeInOut' });
    const back = this.add.rectangle(0, 0, 960, 540, 0x0a3a78, 1).setOrigin(0).setScrollFactor(0).setDepth(968);
    await this.wait(900);
    const dragon = new SeaDragon(this, { x: 520, y: 760, scale: 0.95, depth: 975, facing: -1 });
    dragon.g.setScrollFactor(0);
    const anim = this.time.addEvent({ delay: 16, loop: true, callback: () => dragon.draw(this.time.now) });
    this.tweens.add({ targets: light, alpha: 0.25, duration: 1500 });
    await new Promise((r) => this.tweens.add({ targets: dragon.g, y: 230, duration: 2200, ease: 'Cubic.easeOut', onComplete: r }));
    // 海竜が現れた：見られずに生まれた存在なので、ボスには見えない
    this.game.events.emit('boss-say', '……見えない……あれは、何だ……', { weak: true, hold: 1400 });
    await this.wait(2200);
    this.tweens.addCounter({ from: 0, to: 1, duration: 600, onUpdate: (tw) => (dragon.glow = tw.getValue()) });
    dragon.mouth = 1;
    Sound.play('dragonRoar');
    this.cameras.main.shake(700, 0.01);
    await this.wait(700);
    dragon.mouth = 0.3;
    await subtitle(this, 'よくここまで来た。あとは任せよ', { voice: 'dragon', hold: 1600 });
    this.cameras.main.fadeOut(700, 255, 255, 255);
    await this.wait(750);
    anim.remove();
    skip?.stop();
    this.scene.start('Finale');
  }

  // ---------- 逃走パートの部屋 ----------
  // 枠の外の暗黒がその惑星の色で光り、枠の模様がゆっくり回る。扉の上のひびの岩が崩れて棚への足場になり、
  // 部屋の中は下から溶岩で満たされていく。棚の奥の穴から、殻の中のトンネル（回し車）へ入る
  setupEscapeRoom(done) {
    const room = this.room;
    const { cm, mapX, mapY, planet, layer } = room;
    const stage = STAGES[planet.id];
    const ccx = mapX + cm.cx * TILE;
    const ccy = mapY + cm.cy * TILE;
    const R = cm.R * TILE;
    const objs = [];

    // 枠の外の光（星の外側）と、ゆっくり回る枠の模様（金星と天王星は逆向き）
    this.addOuterGlow(objs);

    // 崩れる岩と、崩れた後の足場（崩れた後なら、もう崩れている）
    const climb = escapeClimb(cm, stage, planet);
    room.climb = climb;
    if (climb) {
      room.shelf = {
        left: mapX + climb.shelfCol * TILE,
        right: mapX + (climb.shelfCol + climb.shelfW + 1) * TILE,
        top: mapY + climb.shelfRow * TILE,
      };
      // 棚の奥（左の壁）の穴：殻の中のトンネルへの入り口。崩れると奥がオレンジに光る
      const hole = this.add.graphics({ x: room.shelf.left, y: room.shelf.top }).setDepth(0.6).setAlpha(0);
      hole.fillStyle(0x000000, 1).fillRoundedRect(-14, -34, 22, 34, { tl: 10, tr: 10, bl: 0, br: 0 });
      hole.lineStyle(2, LAVA_HI, 0.8).strokeRoundedRect(-14, -34, 22, 34, { tl: 10, tr: 10, bl: 0, br: 0 });
      hole.fillStyle(LAVA, 0.35).fillRect(-10, -8, 14, 8);
      objs.push(hole);
      room.hole = hole;
    }

    // 部屋の中の溶岩（下から湧き上がる）。扉の前の床のすぐ下まで（天王星は、てっぺんから40行下まで）
    // 天王星（縦の部屋）は stage.escapeLava：縦穴の底からせり上がって、maxRow の行で止まる
    const lavaCfg = stage.escapeLava ?? {};
    const maxY = room.vertical ? mapY + (PAD + (lavaCfg.maxRow ?? 40)) * TILE : 10;
    const lava = this.add.graphics().setDepth(0.4);
    objs.push(lava);
    // 部屋のいちばん下（巨大な部屋は、扉の高さの少し下。天王星はクレバスの下の stage.escapeLava.startRow）から
    const startY =
      lavaCfg.startRow !== undefined ? mapY + (PAD + lavaCfg.startRow) * TILE : room.vertical ? ccy + R - 2.5 * TILE : Math.min(maxY + 200, ccy + R - 2.5 * TILE);
    room.lava = { g: lava, cx: ccx, cy: ccy, r: R - 1.5 * TILE, y: done ? maxY : startY, start: startY, max: maxY, rise: lavaCfg.rise ?? LAVA_RISE, rising: false };
    room.escapeObjs = objs;
    if (done) this.collapse(true);
  }

  // ひびの岩が崩れ落ち、崩れた岩が棚までの足場になる。溶岩が湧き上がり始める
  async collapse(instant = false) {
    const room = this.room;
    if (!room || room.collapsed) return;
    room.collapsed = true;
    const { climb, layer, mapX, mapY } = room;
    room.lava.rising = true;
    if (!climb) return;
    if (!instant) {
      Sound.play('quake', { dur: 1.3 });
      this.cameras.main.shake(1100, 0.009);
      await this.wait(700);
      if (this.room !== room) return;
      Sound.play('rockfall');
      this.cameras.main.shake(400, 0.012);
    }
    for (const [c, r] of climb.clear) {
      layer.removeTileAt(c, r);
      if (instant) continue;
      // 崩れ落ちる岩のかけら
      const x = mapX + c * TILE + 8;
      const y = mapY + r * TILE + 8;
      const chunk = this.add.rectangle(x, y, 10 + Math.random() * 6, 10 + Math.random() * 6, 0x4a4040).setDepth(9).setStrokeStyle(1, 0x2a2020);
      this.tweens.add({
        targets: chunk,
        y: y + 220 + Math.random() * 160,
        x: x + (Math.random() - 0.5) * 60,
        angle: (Math.random() - 0.5) * 540,
        alpha: 0,
        duration: 700 + Math.random() * 400,
        ease: 'Quad.easeIn',
        onComplete: () => chunk.destroy(),
      });
    }
    for (const [c, r] of climb.fill) {
      const t = layer.putTileAt(T.STONE, c, r);
      t.setCollision(true, true, true, true);
      if (!instant) {
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, duration: 350, delay: 150 + Math.random() * 250 });
      }
    }
    if (!instant) {
      climb.fill.filter((_, i) => i % 3 === 0).forEach(([c, r]) => dust(this, mapX + c * TILE + 8, mapY + r * TILE, { count: 4, depth: 9 }));
    }
    if (room.hole) this.tweens.add({ targets: room.hole, alpha: 1, duration: instant ? 0 : 500 });
    // 包帯を外した観測者が、棚のそばでそっと指さす
    if (!instant) this.time.delayedCall(900, () => this.room === room && room.observer?.urge());
  }

  // 溶岩を描く（円の内側の、溶岩の高さより下の部分）。表面は小さく波打つ
  drawLava(time) {
    const L = this.room.lava;
    const g = L.g;
    g.clear();
    const { cx, cy, r, y } = L;
    if (y >= cy + r) return;
    const k = Math.max(-1, Math.min(1, (y - cy) / r));
    const a0 = Math.asin(k);
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const a = a0 + ((Math.PI - 2 * a0) * i) / 64;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    const half = r * Math.cos(a0);
    for (let i = 1; i < 40; i++) {
      const x = cx - half + (2 * half * i) / 40;
      pts.push({ x, y: y + 2 * Math.sin(time / 260 + i * 0.9) });
    }
    g.fillStyle(LAVA, 1).fillPoints(pts, true);
    g.fillStyle(LAVA_HI, 0.85).fillRect(cx - half, y - 1, half * 2, 3);
    g.fillStyle(LAVA_HI, 0.12 + 0.05 * Math.sin(time / 300)).fillRect(cx - half, y - 26, half * 2, 24);
  }

  // 棚の奥の穴に入った：画面がぐっと棚の奥へ寄って暗転し、回し車へ
  async enterWheel() {
    const room = this.room;
    const p = this.player;
    this.busy = true;
    p.lock();
    p.body.setVelocity(0, 0);
    p.body.setAllowGravity(false);
    const cam = this.cameras.main;
    cam.stopFollow();
    const hx = room.shelf.left - 2;
    const hy = room.shelf.top - 14;
    Sound.play('fall');
    this.tweens.add({ targets: p, x: hx, alpha: 0, duration: 450, ease: 'Sine.easeIn' });
    cam.pan(hx, hy, 700, 'Sine.easeInOut');
    cam.zoomTo(3, 900, 'Cubic.easeIn');
    await this.wait(550);
    cam.fadeOut(400, 0, 0, 0);
    await this.wait(450);
    this.scene.start('EscapeWheel', { planet: room.planet.id });
  }

  // 回し車から戻った：部屋の中はもう溶岩でいっぱい。棚のあたりから落ちてきて、扉の前に着地する
  returnFromWheel(planetId) {
    this.buildRoom(planetId, { done: true });
    const room = this.room;
    room.entered = true;
    room.returned = true;
    const p = this.player;
    if (room.vertical) {
      // 天王星：てっぺんの穴の上から、傾いた画面が戻りながらエレベーターの中へ（扉はすぐ閉まる）
      this.returnVertical();
      return;
    }
    this.curtain.setAlpha(0);
    this.elevator.open(0);
    const sx = room.shelf ? room.shelf.left + TILE : ELEV.MAP_X + 2 * TILE;
    const sy = room.shelf ? room.shelf.top + TILE + 30 : -60;
    p.body.reset(sx, sy);
    p.setFlipX(true);
    // 一緒に小さな岩のかけらが落ちてくる
    for (let i = 0; i < 6; i++) {
      const chunk = this.add.rectangle(sx + (Math.random() - 0.5) * 30, sy - 20 - Math.random() * 20, 4, 4, 0x6a5a50).setDepth(9);
      this.tweens.add({ targets: chunk, y: 4, alpha: 0, duration: 500 + Math.random() * 300, ease: 'Quad.easeIn', onComplete: () => chunk.destroy() });
    }
    this.cameras.main.centerOn(sx, sy);
  }

  async returnVertical() {
    const p = this.player;
    const cam = this.cameras.main;
    this.busy = true;
    p.lock();
    p.body.reset(ELEV.WIDTH - 40, 0);
    p.setVelocity(0, 0);
    p.setFlipX(true);
    this.inVertical = false;
    this.updateBounds();
    cam.setRotation(Math.PI / 2);
    cam.shake(300, 0.01);
    await new Promise((r) => this.tweens.add({ targets: cam, rotation: 0, duration: 520, ease: 'Back.easeOut', onComplete: r }));
    await this.lavaSlam();
    this.busy = false;
    p.unlock();
  }

  // エレベーターに入ると扉が閉まり、溶岩が扉の外に押し寄せる（ドンという音と揺れ）
  async sealDoor() {
    const p = this.player;
    this.busy = true;
    p.lock();
    await this.closeDoor();
    await this.lavaSlam();
    this.busy = false;
    p.unlock();
  }

  async lavaSlam() {
    if (this.room) this.room.sealed = true;
    Sound.play('lavaSlam');
    this.cameras.main.shake(600, 0.014);
    // 扉が溶岩の熱で赤く光って、ゆっくり元の色へ
    const door = this.elevator.doorGfx;
    const hot = [0xff, 0x7a, 0x30];
    const cold = [0xb8, 0xb2, 0xa0];
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 1400,
      onUpdate: (tw) => {
        const v = tw.getValue();
        door.setFillStyle(Phaser.Display.Color.GetColor(...hot.map((h, i) => Math.round(h + (cold[i] - h) * v))));
      },
    });
    await this.wait(700);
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
    // 逃走パート：扉が開いて少しすると、地鳴りがして、扉の上のひびの岩が崩れ落ちる（天王星は部屋に落ちてから）
    const room = this.room;
    if (room?.mode === 'escape' && !room.collapsed && !room.vertical) {
      await this.wait(900);
      if (this.room === room) this.collapse();
    }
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
    // 逃走パートでは「太陽の部屋へ戻る」のボタンは溶けて使えない
    const melted = escapePhase();
    const choice = await this.dialog.choose('操作盤', [
      { label: '回す' },
      { label: melted ? `${hub}へ戻る（ボタンが溶けている）` : `${hub}へ戻る`, disabled: melted },
      { label: 'やめる' },
    ]);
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
    let nextRoom;
    if (escapePhase()) {
      // 逃走パート：外周は惑星の順。押すたびに1つ外側の星へ（今の星の星珠を取るまでは回らない）
      const cur = escapeRoomId();
      if (cur && cur !== 'neptune' && !st.starOrbs?.includes(cur)) {
        await this.dialog.message('まだ、この星の星珠を取っていない。');
        return;
      }
      if (cur === 'neptune') {
        await this.dialog.message('外周は、もう回らない。');
        return;
      }
      const next = (st.escapeAt ?? -1) + 1;
      nextRoom = ESCAPE_ORDER[next];
      await this.closeDoor();
      // フィナーレに入るときは、海王星のひびの岩を全部もとに戻す（壊した岩・押したボタンは、そこからミスしても戻らない）
      const fin = nextRoom === 'neptune' ? { finaleOpen: [], finaleGouged: [], finaleDeaths: 0 } : {};
      GameState.set({ escapeAt: next, revolutions: prev + 1, hasRotated: true, phase: nextRoom === 'neptune' ? 'finale' : 'escape', ...fin });
    } else {
      await this.closeDoor();
      const offset = (st.ringOffset + 1) % 8;
      nextRoom = roomAt(offset);
      GameState.set({ ringOffset: offset, revolutions: prev + 1, hasRotated: true });
    }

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
    this.buildRoom(nextRoom);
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
    // text は文字列・ページの配列・{ kind, pages }（メモの種類つき。謎のヒントは文字が琥珀色）
    // ページは文字列か { text, mirror, kind }（鏡文字・そのページだけの種類）か { diagram }（図）
    let kind = null;
    let pages = text;
    if (text && typeof text === 'object' && !Array.isArray(text) && 'pages' in text) ({ kind, pages } = text);
    for (const page of Array.isArray(pages) ? pages : [pages]) {
      const k = (typeof page === 'object' && page.kind) || kind;
      const color = k ? NOTE_TEXT_COLOR[k] : undefined;
      if (typeof page === 'string') await this.dialog.message(page, { color });
      else if (page.diagram) await this.showDiagram(page.diagram);
      else await this.dialog.message(page.text, { mirror: page.mirror, color });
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
        GameState.set({ lastRoom: room.planet.id, visited: [...new Set([...(GameState.data.visited ?? []), room.planet.id])] });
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

  // F1 で玉を持った：台座の上の玉を消す（頼みごとも済んだ扱いなので、膜も消す）
  debugRefresh() {
    const room = this.room;
    if (room?.membrane && isRequestDone(room.planet.id)) this.dissolveMembrane();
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
      GameState.set({ lastRoom: room.planet.id, visited: [...new Set([...(GameState.data.visited ?? []), room.planet.id])] });
      this.showBanner(displayRoomName(room.planet.id, GameState.data.phase));
    }
    this.busy = false;
    p.unlock();
    if (room.mode === 'escape' && !room.collapsed) {
      await this.wait(1200);
      // 天王星の雪山：先にクレバスのつららが倒れて橋になり、溶岩がせり上がりはじめる。ひびの岩の棚は、橋を渡ったあとで崩れる（SnowMountain）
      if (this.room === room) {
        if (room.features.snow) room.features.snow.dropIcicle();
        else this.collapse();
      }
    }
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
    if (kind === 'orbit') drawOrbitDiagram(this, c); // objects/OrbitDiagram.js（記録帳でも小さく出す）
    if (kind === 'portrait') drawPortraitCloseUp(this, c.setPosition(480, 270)); // objects/AuthorRoom.js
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

  // 攻撃（敵・雷）を受けた：死なずに、攻撃と反対の向きへ少し弾かれて1秒点滅（systems/Run.js）
  hurt(srcX) {
    if (this.busy || !this.room) return;
    const p = this.player;
    const dir = Math.sign(p.x - (srcX ?? p.x)) || (p.flipX ? 1 : -1);
    Run.hit(this, p, { knock: { vx: dir * 220, vy: -260 } });
  }

  // 逃走パートの部屋の溶岩に触れた：死なずに、部屋の入り口（扉の前の床。天王星はてっぺんの穴の下）へ戻されて点滅。
  // 入り口からはかならず棚まで行ける（npm run check）ので、どこで溶岩に触れても詰まない。点滅中にまた落ちても戻すだけ
  hurtLava() {
    const p = this.player;
    const vertical = this.room.vertical;
    const [tx, ty] = vertical ? this.room.dropPoint : [ELEV.MAP_X + 2 * TILE, 0];
    const push = () => {
      p.body.reset(tx, vertical ? ty + 8 : ty - 4); // 天王星：穴のすぐ下（てっぺんの穴の線より下に）
      p.body.setVelocity(0, vertical ? 0 : -200); // 天王星は上へ跳ばさない（てっぺんの穴に入ってエレベーターへ戻らないように）
      // 天王星の雪山：溶岩とつららの橋も、最初の状態に戻る
      const snow = this.room.features.snow;
      if (snow) {
        this.room.lava.y = this.room.lava.start;
        snow.onLavaReset();
      }
    };
    if (Run.hit(this, p, { push }) === 'ignored' && !this.__dying) push();
  }

  // ミス：1ヒットでステージの最初（エレベーターの前）から。残機はなし（攻撃以外：落下・息切れ・黒い渦）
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
    // フィナーレ：死んだあとの回は、1回目とまったく同じ状態から（ボス・段階・攻撃・砕けた岩・ボタン・格子・空気だまり・息）。
    // 部屋ごと作り直して、エレベーターの中から入り直す。前の回の状態は一切持ち越さない（neptune-fix.md 3-2）
    if (this.room.mode === 'finale') {
      GameState.set({ finaleOpen: [], finaleGouged: [], finaleDeaths: (GameState.data.finaleDeaths ?? 0) + 1 });
      this.scene.restart({ entry: 'resume' });
      return;
    }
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
    const wantJournal = this.wantJournal;
    this.wantJournal = false;
    const wantMenu = this.wantMenu;
    this.wantMenu = false;
    if (wantMenu && !this.busy && !this.dialog.open && GameState.data.phase === 'explore' && this.room?.mode === 'explore') {
      this.pauseMenu();
      return;
    }
    if (wantJournal && !this.busy && !this.dialog.open) {
      openJournal(this, this.room?.entered ? this.room.planet.id : null);
      return;
    }
    p.update(time);
    const room = this.room;
    room?.features.update(time, delta, p);
    room?.atmo?.update(time, delta, p);
    room?.ambience?.update(time, delta, p);
    // BGM：エレベーターの中で扉が閉まっているときは機械の音、それ以外はその部屋の曲
    this.registry.set('hudBig', this.elevator.isInside(p)); // エレベーターの中では、被弾数（タイムとハート）を大きく出す
    // 深い氷の底（天王星の下の層）では音楽を消して、環境音だけ
    if (room?.features.deep?.silent) Music.stop(1.5);
    else if (room) Music.play(this.elevator.isInside(p) && !this.elevator.isOpen ? 'elevator' : room.mode === 'escape' ? 'escapeRoom' : room.planet.id);
    else if (escapePhase()) Music.play('elevator');

    // 逃走パートの部屋：溶岩が湧き上がる（触れたらミス）。棚の奥の穴に入ると回し車へ。戻ってきてエレベーターに入ると扉が閉まる
    if (room?.mode === 'escape') {
      const L = room.lava;
      if (L.rising && !this.busy) L.y = Math.max(L.max, L.y - L.rise * (delta / 1000));
      this.drawLava(time);
      if (!this.busy && p.body.bottom > L.y + 6 && (!room.vertical || this.inVertical)) this.hurtLava();
      const sh = room.shelf;
      if (
        !this.busy &&
        room.collapsed &&
        sh &&
        !room.returned &&
        p.onGround &&
        Math.abs(p.body.bottom - sh.top) < 3 &&
        p.x < sh.right &&
        (p.x < sh.left + 30 || p.body.blocked.left)
      ) {
        this.enterWheel();
      }
      if (!this.busy && room.returned && !room.sealed && this.elevator.isOpen && this.elevator.isInside(p) && p.x < ELEV.WIDTH - 30) this.sealDoor();
    }

    // 海王星のフィナーレ：部屋に入ると「逃げ場などない」。ボスが後ろ（エレベーター側）から、プレイヤーの3.5秒ぶん後ろに現れて追ってくる
    if (room?.mode === 'finale') {
      const c = room.chase;
      if (room.entered && !c.started) {
        c.started = true;
        c.start(p.x, time);
        // フィナーレだけ、少し寄る（FINALE_ZOOM。始まるときにゆっくり。途中で変えない）
        this.tweens.add({ targets: this.cameras.main, zoom: FINALE_ZOOM, duration: 1800, ease: 'Sine.easeInOut' });
        room.finaleFrame = true;
        subtitle(this, '逃げ場などない', { voice: 'boss', hold: 1400 });
      }
      if (room.finaleFrame) this.frameFinale(c);
      const hit = c.update(time, delta, p, this.busy);
      if (hit && !this.busy && !this.registry.get('bossInvincible')) {
        // 攻撃は左（後ろ）から来るので、右へ弾かれる。ボスの体に触れたときは、少し強く
        Run.hit(this, p, { knock: { vx: hit === 'body' ? 320 : 220, vy: -120 } });
        // 当たると息も少し減る（死なない。息切れになる手前で止める）
        const rf = room.features;
        if (rf.breath !== undefined) rf.breath = Math.max(Math.min(rf.breath, 4), rf.breath - 5);
      }
    }

    // ↑：操作盤 → 部屋の中の調べられる物・巻尺の順
    const atPanel = this.elevator.isAtPanel(p) && p.onGround;
    const emblem = room?.mode === 'finale' ? room.features.notes.find((n) => n.kind === 'emblem') : null;
    // 紋章の前の石の格子が砕けるまでは、はめられない（格子はボスの叩きつけでしか砕けない。CrackedWalls）
    const atEmblem = !!emblem && room.features.walls?.latticeOpen !== false && Math.abs(p.x - emblem.x) < emblem.rangeX && Math.abs(p.y - 14 - emblem.y) < emblem.rangeY;
    const obs = room?.observer;
    obs?.update(time, delta, p, this.busy);
    const atObserver = !atPanel && !!obs && !this.busy && obs.nearby(p);
    const action = !atPanel && !atObserver && room && !this.busy ? room.features.nearbyAction(p) : null;
    this.elevator.hint.setVisible(atPanel && !this.busy);
    this.hint.setVisible((!!action || atObserver || atEmblem) && !this.busy).setPosition(p.x, p.y - 40);
    if (!this.busy && p.interactPressed()) {
      if (atPanel) this.usePanel();
      else if (atEmblem) this.startFinale(emblem);
      else if (atObserver) this.talkObserver(() => obs.talk(this.dialog));
      else if (action) {
        const r = action(); // レバー（海王星のひびの岩）は演出だけで、文面を返さない
        if (r) this.say(r);
      }
    }

    // アイテムに触れたら拾う
    const item = room && !this.busy ? room.features.touchingItem(p) : null;
    if (item) this.say(room.features.takeItem(item));

    if (room && !room.entered && p.x > room.enterX) {
      // 惑星の部屋に入った
      room.entered = true;
      GameState.set({ lastRoom: room.planet.id, visited: [...new Set([...(GameState.data.visited ?? []), room.planet.id])] });
      this.showBanner(displayRoomName(room.planet.id, GameState.data.phase));
    }

    // 玉に触れたら取る。膜に覆われているあいだは取れない（一度離れるまで、知らせは1回だけ）
    if (room?.orb && !this.busy) {
      const d = Phaser.Math.Distance.Between(p.x, p.y - 14, room.orb.x, room.orb.y);
      if (room.membrane) {
        if (d < 24 && !room.membraneWarned) {
          room.membraneWarned = true;
          this.say(OBSERVER_TEXT.membrane);
        } else if (d > 70) room.membraneWarned = false;
      } else if (d < 20 && !room.features.deep?.orbLocked) this.pickUpOrb(room); // 天王星：崖の上の玉は、手を伸ばす場面のあとまで取れない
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
