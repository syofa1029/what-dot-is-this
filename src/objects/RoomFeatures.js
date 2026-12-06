import { PAD, T } from '../systems/CircleMap.js';
import { TILE, PLANET_ORDER } from '../config/planets.js';
import { CLUES, ITEMS, measureText, clueKind } from '../config/clues.js';
import { GameState } from '../systems/GameState.js';
import { Moon } from './Moon.js';
import { Shadow } from './Shadow.js';
import { SnowMountain, drawLyingTelescope } from './SnowMountain.js';
import { DeepIce } from './DeepIce.js';
import { SaturnPuzzle } from './SaturnPuzzle.js';
import { drawAuthorRoom } from './AuthorRoom.js';
import { CrackedWalls } from './CrackedWalls.js';
import { ThroneHall } from './ThroneHall.js';
import { Tornado } from './Tornado.js';
import { CurrentBands } from './CurrentBands.js';
import { ATMOSPHERE } from '../config/atmosphere.js';
import { Sound } from '../systems/Sound.js';
import { sparkle } from '../systems/Feel.js';
import { isRequestDone, markRequestDone } from './Observer.js';
import { OBSERVERS, OBSERVER_TEXT } from '../config/story.js';

// 惑星の部屋の中身のうち、タイル以外のもの。stages/*.js の次の項目を読んで置く。
//   moon      月の足場（地球）
//   items     拾えるアイテム
//   notes     ↑で調べられる物（カレンダー・テレビ・封筒・メモ）
//   enemies   触れるとミスになる敵（火星の影）
//   darkCycle 明と暗の切り替え（水星）
//   sandstorm 砂嵐と横風（火星）
// 座標は「円の左上 = (0,0)」のタイル座標。
// 割れ目の空気の泡：every 秒おき、息が breath 秒ぶん戻る、rise px/秒で上がり、life 秒で消える、半径 r
const VENT = { every: 6, breath: 8, rise: 42, life: 5.5, r: 9 };

export class RoomFeatures {
  /**
   * @param opts.onMiss    ミス（息切れ・黒い渦）のときに呼ぶ
   * @param opts.onHit     攻撃（敵・雷）を受けたときに呼ぶ（引数は攻撃の x。弾かれる向きを決める）。死なない（systems/Run.js）
   * @param opts.isPaused  true の間は敵が止まる（メッセージ表示中など）
   */
  constructor(scene, { planet, stage, cm, mapX, mapY, layer, player, onMiss, onHit, isPaused, finale = false, mode = 'explore' }) {
    this.finale = finale; // 海王星のフィナーレ（渦は finale: true のものだけ）
    this.player0 = player;
    this.scene = scene;
    this.planet = planet;
    this.stage = stage;
    this.layer = layer;
    this.isPaused = isPaused ?? (() => false);
    this.onMiss = onMiss;
    this.onHit = onHit ?? (() => onMiss?.());
    this.toWorld = (col, row) => [mapX + (PAD + col) * TILE, mapY + (PAD + row) * TILE];
    this.roomStartX = mapX + PAD * TILE; // ここより右にいれば「部屋の中」
    this.objects = [];
    this.colliders = [];
    this.startTime = scene.time.now;
    const [rcx, rcy] = this.toWorld(cm.R, cm.R);

    // 月
    this.moon = null;
    if (stage?.moon) {
      this.moon = new Moon(scene, { cx: rcx, cy: rcy, radius: stage.moon.radius * TILE, period: stage.moon.period });
      this.colliders.push(this.moon.addRider(player));
    }

    // 4つの衛星（木星）：同じ軌道に等間隔で並び、観覧車のように回る足場
    this.moons = [];
    if (stage?.moons) {
      const m = stage.moons;
      const [mcx, mcy] = this.toWorld(m.center.col, m.center.row);
      this.moons = m.list.map((mm, i) => {
        const moon = new Moon(scene, {
          cx: mcx,
          cy: mcy,
          radius: m.radius * TILE,
          period: m.period,
          clockwise: m.clockwise,
          tint: mm.tint,
          scale: m.scale ?? 1,
          startAngle: (i / m.list.length) * Math.PI * 2,
        });
        this.colliders.push(moon.addRider(player));
        return moon;
      });
    }

    // 地面より下（届かない空洞）を雲の色で塗る。巨大な部屋で、地面が宙に浮いて見えないように
    if (stage?.terrain) this.objects.push(drawTerrainUnderside(scene, cm, mapX, mapY, stage.terrain.thickness ?? 4));

    // 上半分の嵐（木星）：ゆっくり流れる帯。稲光は落雷（stage.lightning）があれば、その予告として光る
    if (stage?.storm) {
      this.objects.push(...drawStormBands(scene, rcx, rcy, cm.R * TILE));
      this.nextLightning = stage.lightning ? null : scene.time.now + 4000;
    }

    // 追い風・上昇気流・落雷（木星）
    this.mapX = mapX;
    this.mapY = mapY;
    this.cm = cm;
    if (stage?.tailwind) this.setupTailwind(stage, player);

    // 横風ゾーン（木星）
    this.windZones = (stage?.windZones ?? []).map((w) => ({ ...w, x0: this.toWorld(w.from, 0)[0], x1: this.toWorld(w.to + 1, 0)[0] }));
    if (this.windZones.length && !this.sandStreaks) {
      this.windStreaks = Array.from({ length: 30 }, () =>
        scene.add
          .rectangle(Math.random() * 960, Math.random() * 540, 12 + Math.random() * 30, 2, 0xf4d8a8)
          .setScrollFactor(0)
          .setDepth(51)
          .setAlpha(0),
      );
      this.objects.push(...this.windStreaks);
    }

    // 水（土星）：水面より下は水。プレイヤーより手前に半透明で描く（沈んで見えるように）
    this.waters = (stage?.water ?? []).map((w) => {
      const [x0, top] = this.toWorld(w.from, w.top);
      const [x1] = this.toWorld(w.to + 1, 0);
      const bottom = Math.max(...Array.from({ length: w.to - w.from + 1 }, (_, i) => cm.terrainSurface[PAD + w.from + i])) * TILE + mapY;
      const body = scene.add.rectangle(x0, top, x1 - x0, bottom - top, 0x3a78c8, 0.45).setOrigin(0).setDepth(10.5);
      const surface = scene.add.rectangle(x0, top, x1 - x0, 2, 0xc8e4ff, 0.8).setOrigin(0).setDepth(10.6);
      this.objects.push(body, surface);
      // body / surface / bottom：水位が上がるとき（土星の水門）に描き直す
      return { x0, x1, top, body, surface, bottom };
    });

    // 土星の輪（動く歩道）：輪のタイルの上に立つと運ばれる。上に流れる縞を重ねて、動いて見せる
    this.ringSpeed = stage?.ringSpeed ?? 0;
    this.belts = (stage?.platforms ?? [])
      .filter((p) => p.tile === 'ring')
      .map((p) => {
        const [x, y] = this.toWorld(p.col, p.row);
        const belt = scene.add.tileSprite(x, y + 1, p.w * TILE, 4, 'ring-belt').setOrigin(0).setDepth(1);
        if (p.reverse) belt.setTint(0xffc8a8); // 逆向きの歩道は少し赤く
        this.objects.push(belt);
        // dir：流れる向き（reverse の歩道だけ左向き）
        return { sprite: belt, x0: x, x1: x + p.w * TILE, y, dir: p.reverse ? -1 : 1 };
      });
    // 地面の坂そのものが歩道（土星の右の腕の登り。stage.ringSurface。CircleMap がその列の地面の上面を輪のタイルにする）
    if (stage?.ringSurface) {
      const [x0] = this.toWorld(stage.ringSurface.from, 0);
      const [x1] = this.toWorld(stage.ringSurface.to + 1, 0);
      this.belts.push({ sprite: null, x0, x1, y: 0, dir: 1 });
    }

    // 輪の部屋（土星）の鉄球のパズル（水路・鉄球・歩道の破片・水門・水車）
    if (stage?.puzzle) {
      this.puzzle = new SaturnPuzzle(scene, { stage, toWorld: this.toWorld, waters: this.waters, layer, player, onHit: this.onHit, isPaused: this.isPaused, objects: this.objects, colliders: this.colliders });
    }

    // 傾いた部屋（天王星）の雪山：吹雪・凍る・氷塊・薄氷・雪庇・雪崩の場面（逃走パートは、つららの橋と熱風）
    if (stage?.snow) {
      this.snow = new SnowMountain(scene, { cfg: stage.snow, cm, toWorld: this.toWorld, layer, player, objects: this.objects, colliders: this.colliders, mode });
      // 下半分の深い氷の底（uranus2.md。逃走パートでは通らない）
      if (stage.deep && mode !== 'escape') {
        // pedestal：台座の上の面のまん中（玉はこの上の、氷の柱の先に浮かぶ）
        const pedestal = { x: mapX + (cm.pedestal.col + 1) * TILE, y: mapY + cm.pedestal.row * TILE };
        this.deep = new DeepIce(scene, { cfg: stage.deep, toWorld: this.toWorld, layer, player, snow: this.snow, objects: this.objects, colliders: this.colliders, pedestal });
        this.snow.onCrevasse = () => this.deep.onCrevasse();
      }
    }

    // 上の空洞に見える巨大な輪（土星）
    if (stage?.skyRings) this.objects.push(...drawSkyRings(scene, rcx, rcy));

    // 水の中の部屋（海王星）：泳ぎ・呼吸・空気だまり・黒い渦・海流
    if (stage?.swim) this.setupSwim(stage, cm, rcx, rcy);

    // ひびの入った岩とレバー・ボタン、海竜の玉座の間（海王星）
    if (stage?.throneHall) this.hall = new ThroneHall(scene, { hall: stage.throneHall, toWorld: this.toWorld, cm, mapX, mapY, finale, objects: this.objects });
    if (stage?.crackLevers) this.walls = new CrackedWalls(scene, { stage, cm, layer, toWorld: this.toWorld, mapX, mapY, finale, objects: this.objects });

    // 大赤斑（木星）
    this.redSpot = stage?.redSpot
      ? { ...stage.redSpot, centerX: (this.toWorld(stage.redSpot.from, 0)[0] + this.toWorld(stage.redSpot.to + 1, 0)[0]) / 2 }
      : null;

    // 拾えるアイテム（まだ持っていないものだけ）
    this.items = (stage?.items ?? [])
      .filter((it) => !GameState.data.items.includes(it.id))
      .map((it) => {
        const [x, y] = this.toWorld(it.col, it.row);
        const gfx = drawItem(scene, it.id, x, y);
        scene.tweens.add({ targets: gfx, y: gfx.y - 3, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.objects.push(gfx);
        return { ...it, x, y, gfx };
      });

    // 調べられる物
    // メモの種類（DESIGN.md「メモの種類」）：謎のヒントは琥珀色の古い紙、仕掛けのヒントは青緑色の刻まれた札。
    // 紙や札でない物（カレンダー・テレビ・砂時計など）は、うしろにその色の淡い光を置いて見分ける
    this.notes = (stage?.notes ?? []).map((n) => {
      const [x, y] = this.toWorld(n.col, n.row);
      const kind = noteKind(n);
      if (n.kind !== 'memo' && n.kind !== 'crack' && n.kind !== 'portrait') this.objects.push(drawKindGlow(scene, x, y, kind));
      if (n.kind === 'calendar') this.objects.push(drawCalendar(scene, x, y));
      if (n.kind === 'envelope') this.objects.push(drawEnvelope(scene, x, y));
      if (n.kind === 'memo') this.objects.push(kind === 'mechanism' ? drawPlaque(scene, x, y) : drawParchment(scene, x, y, n.onWall));
      if (n.kind === 'mirrorNote') this.objects.push(drawMirrorWriting(scene, x, y));
      if (n.kind === 'sealedDoor') this.objects.push(drawSealedDoor(scene, x, y));
      if (n.kind === 'hourglass') this.objects.push(drawHourglass(scene, x, y));
      if (n.kind === 'telescope') this.objects.push(n.lying ? drawLyingTelescope(scene, x, y) : drawTelescope(scene, x, y));
      if (n.kind === 'emblem') this.objects.push(drawEmblem(scene, x, y));
      if (n.kind === 'lever') this.objects.push(drawLever(scene, x, y));
      if (n.kind === 'portrait') {
        const A = stage.authorRoom;
        const [x0, top] = this.toWorld(A.from, A.top);
        const [x1, floor] = this.toWorld(A.to + 1, A.floor);
        this.objects.push(...drawAuthorRoom(scene, { x0, x1, top, floor, px: x, py: y }));
      }
      return { ...n, x, y };
    });

    // 敵（玉を取った後の部屋には出ない）
    this.enemies = [];
    if (stage?.enemies && !GameState.data.orbs[planet.id]) {
      this.enemies = stage.enemies.map((e) => {
        const [x, y] = this.toWorld(e.col, e.row);
        const sh = new Shadow(scene, { ...e, x, y, layer, room: { cx: rcx, cy: rcy, r: (cm.R - 2.5) * TILE } });
        this.colliders.push(scene.physics.add.overlap(player, sh.sprite, () => !sh.gone && this.onHit(sh.sprite.x)));
        return sh;
      });
    }

    // 明と暗（水星）：暗いときは hideInDark の足場が見えなくなる。当たり判定は残る
    if (stage?.darkCycle) {
      this.darkTiles = cm.darkCells.map(([c, r]) => layer.getTileAt(c, r)).filter(Boolean);
      this.darkOverlay = this.screenRect(0x000000, 9.5); // プレイヤー（10）より下、足場（0）より上
    }

    // 砂嵐（火星）：赤いもやと、砂の筋と、横風
    if (stage?.sandstorm) {
      this.sandOverlay = this.screenRect(0xb83a14, 50);
      this.sandStreaks = Array.from({ length: 36 }, () =>
        scene.add
          .rectangle(Math.random() * 960, Math.random() * 540, 10 + Math.random() * 26, 2, 0xf0a070)
          .setScrollFactor(0)
          .setDepth(51)
          .setAlpha(0),
      );
      this.objects.push(...this.sandStreaks);
    }

    // 霧（金星）：プレイヤーのまわりだけ円形に見える
    if (stage?.fog) {
      const key = ensureFogTexture(scene, stage.fog.radius * TILE);
      this.fog = scene.add.image(0, 0, key).setScrollFactor(0).setDepth(9.6).setAlpha(0);
      this.objects.push(this.fog);
    }

    // 鏡ゾーン（金星）
    if (stage?.mirrorZone) this.setupMirrorZone(stage.mirrorZone, cm, rcx, rcy);

    // 背景の時計（金星：逆回り）
    if (stage?.clock) {
      const [x, y] = this.toWorld(stage.clock.col, stage.clock.row);
      this.clock = drawClock(scene, x, y);
      this.objects.push(this.clock.face, this.clock.hands);
    }

    // チェックポイント（触れると灯り、ミスしたらそこから）
    this.checkpoint = null;
    if (stage?.checkpoint) {
      const [x, y] = this.toWorld(stage.checkpoint.col, stage.checkpoint.row);
      const lamp = drawCheckpoint(scene, x, y);
      this.objects.push(lamp.post, lamp.light);
      this.checkpoint = { x, y, lamp, lit: false };
    }
  }

  // ---------- 追い風（木星） ----------
  setupTailwind(stage, player) {
    const scene = this.scene;
    this.tail = stage.tailwind;
    this.windDir = GameState.data.orbs[this.planet.id] ? -1 : 1; // 玉を取った後は帰り向き（左）
    // 風の筋（画面に固定。追い風の向きに流れる）
    this.tailStreaks = Array.from({ length: 64 }, () =>
      scene.add
        .rectangle(Math.random() * 960, Math.random() * 540, 14 + Math.random() * 46, 2, 0xf8e8c8)
        .setScrollFactor(0)
        .setDepth(51)
        .setAlpha(0),
    );
    this.objects.push(...this.tailStreaks);

    // 上昇気流：地面から top の高さまで。中に入ると持ち上げられる。
    // 見た目は竜巻の漏斗（mars-tornado.md。Tornado.js）。効く範囲（x0〜x1・top）は前の光る柱と同じ
    this.updrafts = (stage.updrafts ?? []).map((u) => {
      const [x0, top] = this.toWorld(u.from, u.top);
      const [x1] = this.toWorld(u.to + 1, 0);
      const ground = this.mapY + Math.min(...Array.from({ length: u.to - u.from + 1 }, (_, i) => this.cm.terrainSurface[PAD + u.from + i])) * TILE;
      const foot = this.mapY + Math.max(...Array.from({ length: u.to - u.from + 1 }, (_, i) => this.cm.terrainSurface[PAD + u.from + i])) * TILE;
      const d = { x0, x1, top, ground, foot };
      d.tornado = new Tornado(scene, d);
      this.objects.push(d.tornado.g);
      return d;
    });
    // そばに近いほど大きくなる、低い「ごおお」（深海の渦と同じ音を小さく）
    this.tornadoRoar = this.updrafts.length ? Sound.start('vortexRoar') : null;

    // 落雷：設定と、いま落ちている（予告中・落ちた直後の）雷
    this.lightning = stage.lightning ?? null;
    this.strikes = [];
    this.nextStrike = scene.time.now + 2500;
    this.flashRect = scene.add.rectangle(0, 0, 960, 540, 0xfff6e0, 0).setOrigin(0).setScrollFactor(0).setDepth(52);
    this.objects.push(this.flashRect);
    player.tailwind = { dir: this.windDir, ...this.tail };
  }

  updateTailwind(time, delta, player, inRoom, paused) {
    const scene = this.scene;
    const dt = delta / 1000;
    player.tailwind = inRoom ? { dir: this.windDir, ...this.tail } : null;

    // カメラは進む方向の先を少し多めに見せる（部屋の外ではまっすぐ）
    const cam = scene.cameras.main;
    const want = inRoom ? -this.windDir * 180 : 0;
    cam.followOffset.x += (want - cam.followOffset.x) * 0.04;

    // 風の筋
    const speed = (700 + 300 * Math.random()) * dt;
    for (const s of this.tailStreaks) {
      s.x += this.windDir * speed * (0.6 + s.width / 60);
      if (this.windDir > 0 && s.x > 1000) s.x = -60;
      if (this.windDir < 0 && s.x < -60) s.x = 1000;
      s.setAlpha(inRoom ? 0.55 : 0);
    }

    // 上昇気流：中にいる間は持ち上げられ、そのあと着地するまで滑空できる
    const cx = player.body.center.x;
    const up = inRoom ? this.updrafts.find((u) => cx >= u.x0 && cx < u.x1 && player.body.bottom > u.top) : null;
    player.inUpdraft = !!up;
    if (up && !paused) {
      player.body.setVelocityY(Math.max(player.body.velocity.y - 4200 * dt, -560));
      player.canGlide = true;
    }
    // 竜巻の絵と、いちばん近い竜巻の音（漏斗の中心から 360px で消える。中にいると いちばん大きい）
    const view = scene.cameras.main.worldView;
    let near = Infinity;
    for (const u of this.updrafts) {
      u.tornado.update(time, dt, view, true);
      const dx = Math.max(0, Math.abs(cx - (u.x0 + u.x1) / 2) - (u.x1 - u.x0) / 2);
      const dy = Math.max(0, u.top - player.body.bottom, player.body.bottom - u.ground - 40);
      near = Math.min(near, Math.hypot(dx, dy));
    }
    this.tornadoRoar?.setLevel(inRoom && !paused ? Math.max(0, 1 - near / 360) * 0.55 : 0);

    if (this.lightning) this.updateLightning(time, player, inRoom, paused);
  }

  // 落雷：進む方向の少し先の地面が約1秒光り（画面も小さく光る）、そのあと雷が落ちる。落ちた瞬間の地面の近くにいたらミス
  updateLightning(time, player, inRoom, paused) {
    const L = this.lightning;
    const scene = this.scene;
    if (inRoom && !paused && time >= this.nextStrike && time >= (this.graceUntil ?? 0)) {
      this.nextStrike = time + L.interval[0] + Math.random() * (L.interval[1] - L.interval[0]);
      const x = player.x + this.windDir * (L.ahead[0] + Math.random() * (L.ahead[1] - L.ahead[0]));
      const col = Math.floor((x - this.mapX) / TILE);
      const relCol = col - PAD;
      const surf = this.cm.terrainSurface[col];
      const rs = this.stage.redSpot;
      const cp = this.stage.checkpoint;
      // 平らな地面の上だけ（前後6マスが同じ高さ）。谷の坂や跳び越えた先の着地点、上昇気流のそばには落とさない
      // （坂を上り下りしている最中や、着地の瞬間に落ちると、走りながらではよけにくい）。
      // 窪地（大赤斑）・チェックポイントのそば・扉の近くにも落とさない
      const flat = Array.from({ length: 13 }, (_, i) => this.cm.terrainSurface[col - 6 + i]).every((v) => v === surf);
      const nearUpdraft = this.updrafts.some((u) => x > u.x0 - 4 * TILE && x < u.x1 + 4 * TILE);
      const ok =
        surf > 0 &&
        flat &&
        !nearUpdraft &&
        relCol >= (L.startCol ?? 0) &&
        !(rs && relCol >= rs.from - 1 && relCol <= rs.to + 1) &&
        !(cp && Math.abs(relCol - cp.col) < 4) &&
        !this.strikes.some((s) => Math.abs(s.x - x) < 60);
      if (ok) this.spawnStrike(x, this.mapY + surf * TILE, time);
    }
    for (const s of this.strikes) {
      if (s.state === 'warn' && time >= s.at) this.fireStrike(s);
      if (s.state === 'strike') {
        const b = player.body;
        const hit = b.right > s.x - L.width / 2 && b.left < s.x + L.width / 2 && b.bottom > s.ground - L.height && b.top < s.ground;
        if (hit && !paused) this.onHit(s.x);
        if (time >= s.until) this.endStrike(s);
      }
    }
    this.strikes = this.strikes.filter((s) => s.state !== 'done');
  }

  spawnStrike(x, ground, time) {
    const scene = this.scene;
    const L = this.lightning;
    // 予告：地面の光と、空から細い光。画面も小さく光る（稲光）
    const glow = scene.add.ellipse(x, ground, L.width * 1.6, 10, 0xfff2a0, 0.9).setDepth(9);
    const beam = scene.add.rectangle(x, ground, 3, 520, 0xfff6d0, 0.25).setOrigin(0.5, 1).setDepth(8.5);
    scene.tweens.add({ targets: glow, alpha: { from: 0.3, to: 1 }, scaleX: { from: 0.6, to: 1.2 }, duration: 160, yoyo: true, repeat: -1 });
    this.flashRect.setAlpha(0.18);
    scene.tweens.add({ targets: this.flashRect, alpha: 0, duration: 260 });
    this.strikes.push({ x, ground, at: time + L.warn, until: 0, state: 'warn', glow, beam });
  }

  fireStrike(s) {
    const scene = this.scene;
    const L = this.lightning;
    s.state = 'strike';
    s.until = scene.time.now + L.strike;
    scene.tweens.killTweensOf(s.glow);
    s.glow.destroy();
    s.beam.destroy();
    // 稲妻（空から地面までのギザギザ）と、地面の閃光
    const g = scene.add.graphics().setDepth(9.5);
    g.lineStyle(5, 0xfffbe8, 1);
    g.beginPath();
    let y = s.ground - 560;
    let x = s.x + (Math.random() - 0.5) * 40;
    g.moveTo(x, y);
    while (y < s.ground) {
      y = Math.min(s.ground, y + 30 + Math.random() * 40);
      x = s.x + (y >= s.ground ? 0 : (Math.random() - 0.5) * 36);
      g.lineTo(x, y);
    }
    g.strokePath();
    g.fillStyle(0xfff6c0, 0.9).fillEllipse(s.x, s.ground - 6, L.width * 2, L.height * 0.9);
    s.bolt = g;
    this.flashRect.setAlpha(0.42);
    scene.tweens.add({ targets: this.flashRect, alpha: 0, duration: 380 });
    scene.cameras.main.shake(160, 0.006);
    Sound.play('thunder');
  }

  endStrike(s) {
    s.state = 'done';
    const g = s.bolt;
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 200, onComplete: () => g.destroy() });
  }

  clearStrikes() {
    for (const s of this.strikes ?? []) {
      s.glow?.destroy();
      s.beam?.destroy();
      s.bolt?.destroy();
    }
    this.strikes = [];
  }

  setupSwim(stage, cm, rcx, rcy) {
    const scene = this.scene;
    const innerR = (cm.R - 1.5) * TILE;
    this.swim = { cx: rcx, cy: rcy, r: innerR };
    // 水（部屋の内側の円）。プレイヤーより手前に半透明で
    this.waterOverlay = scene.add.circle(rcx, rcy, innerR, 0x0a3070, 0.42).setDepth(10.5);
    this.objects.push(this.waterOverlay);

    // 空気だまり（泡のドーム）
    // 空気の泡が出る床の割れ目（feedback1.md 3-2）
    this.airBubbles = [];
    this.vents = (stage.airVents ?? []).map((v, i) => {
      const [x, y] = this.toWorld(v.col, v.row);
      const g = scene.add.graphics({ x, y }).setDepth(1.2);
      g.fillStyle(0x081420, 1).fillRect(-11, 0, 7, 2).fillRect(-5, 1, 9, 3).fillRect(3, 0, 8, 2).fillRect(-2, 4, 3, 4);
      g.fillStyle(0xa8e8ff, 0.7).fillRect(-3, 1, 5, 1);
      this.objects.push(g);
      return { x, y, wait: VENT.every * (0.2 + 0.17 * i) };
    });
    this.bubbleG = scene.add.graphics().setDepth(10.6);
    this.objects.push(this.bubbleG);
    this.airPockets = stage.airPockets.map((a) => {
      const [x, y] = this.toWorld(a.col, a.row);
      const r = a.r * TILE;
      const g = scene.add.graphics().setDepth(10.6);
      g.fillStyle(0xc8ecff, 0.22).fillCircle(x, y, r);
      g.lineStyle(2, 0xe8f8ff, 0.7).strokeCircle(x, y, r);
      g.fillStyle(0xffffff, 0.6).fillCircle(x - r * 0.4, y - r * 0.4, r * 0.15);
      this.objects.push(g);
      return { x, y, r, gfx: g, popped: false }; // popped：フィナーレでボスの叩きつけに当たってはじけた（元に戻らない）
    });

    // 黒い渦（大暗斑）：小・中・大の3種類。ゆっくり回る渦巻き。真ん中は真っ黒。いくつかは動く（stages/neptune.js の vortices）
    const list = (stage.vortices ?? [stage.vortex]).filter((v) => v && (!this.finale || v.finale));
    this.vortices = list.map((v) => {
      const [hx, hy] = this.toWorld(v.col, v.row);
      const R = v.radius * TILE;
      const core = (v.core ?? 0) * TILE;
      const vg = scene.add.graphics({ x: hx, y: hy }).setDepth(10.55);
      const arms = v.size === 'small' ? 3 : 4;
      const turns = v.size === 'large' ? 3.4 : v.size === 'medium' ? 2.6 : 1.8;
      for (let k = 0; k < arms; k++) {
        vg.lineStyle(v.size === 'small' ? 2 : 3, 0x02040c, 0.55 - k * 0.1);
        vg.beginPath();
        for (let t = 0; t < 1; t += 0.02) {
          const a = k * ((Math.PI * 2) / arms) + t * Math.PI * turns;
          const rr = Math.max(4, core) + t * (R - Math.max(4, core));
          if (t === 0) vg.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else vg.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        vg.strokePath();
      }
      vg.fillStyle(0x000000, 0.95).fillCircle(0, 0, Math.max(5, core));
      // 大きい渦は、引っぱる範囲のふちがうっすら暗い（近づく前に分かる）
      if (v.size === 'large') vg.fillStyle(0x000010, 0.12).fillCircle(0, 0, R);
      this.objects.push(vg);
      const move = v.move ? { ...v.move, dx: (v.move.dx ?? 0) * TILE, dy: (v.move.dy ?? 0) * TILE, r: (v.move.r ?? 0) * TILE } : null;
      return { ...v, hx, hy, x: hx, y: hy, R, core, gfx: vg, move, freeUntil: 0 };
    });
    this.trap = null; // 吸い込まれている渦 { v, until }

    // 海流の帯（いつも流れている）。見た目は水そのものが流れているように（CurrentBands.js。neptune-current.md）。
    // 帯の位置・幅・流れの強さ・息の減り方はここで決めて、前と変えない
    this.currentBands = (stage.currents ?? []).map((c) => {
      const [x0, top] = this.toWorld(c.colFrom, c.from);
      const [x1, bottom] = this.toWorld(c.colTo + 1, c.to + 1);
      return { ...c, x0, x1, top, bottom };
    });
    this.bandFx = this.currentBands.length ? new CurrentBands(scene, this.currentBands, ATMOSPHERE[this.planet.id]?.current, this.objects) : null;

    // 息が残り少ないとき、画面のふちを暗くする（カメラのビネット。WebGL のときだけ）
    const cam = scene.cameras.main;
    this.breathVignette = cam.postFX ? cam.postFX.addVignette(0.5, 0.5, 0.9, 0) : null;

    // 海流
    this.current = stage.current;
    this.bubbles = Array.from({ length: 34 }, () =>
      scene.add.circle(Math.random() * 960, Math.random() * 540, 1.5 + Math.random() * 2.5, 0xd8f0ff, 1).setScrollFactor(0).setDepth(51).setAlpha(0),
    );
    this.objects.push(...this.bubbles);

    // 呼吸ゲージ（画面の左上）
    this.breathMax = stage.breath;
    this.breath = this.breathMax;
    this.breathHud = scene.add.container(24, 24).setScrollFactor(0).setDepth(900).setVisible(false);
    const label = scene.add.text(0, 0, '息', { fontFamily: 'sans-serif', fontSize: '16px', color: '#e8f8ff' });
    const frame = scene.add.rectangle(26, 4, 204, 14, 0x000000, 0.6).setOrigin(0).setStrokeStyle(1, 0xe8f8ff);
    this.breathBar = scene.add.rectangle(28, 6, 200, 10, 0x8ad8ff).setOrigin(0);
    this.breathHud.add([label, frame, this.breathBar]);
    this.objects.push(this.breathHud);
  }

  // 割れ目の空気の泡：約6秒おきに1つ、ゆれながら上がる。触れると息が少し戻って、ぱちんと割れる
  updateVents(time, dt, pcx, pcy) {
    for (const v of this.vents) {
      v.wait -= dt;
      if (v.wait > 0) continue;
      v.wait = VENT.every;
      this.airBubbles.push({ x: v.x, y: v.y - 6, x0: v.x, age: 0 });
    }
    const g = this.bubbleG.clear();
    this.airBubbles = this.airBubbles.filter((b) => {
      b.age += dt;
      b.y -= VENT.rise * dt;
      b.x = b.x0 + Math.sin(b.age * 2.2) * 5;
      if (b.age > VENT.life) return false;
      const r = VENT.r * Math.min(1, 0.4 + b.age * 1.5);
      if (Math.abs(pcx - b.x) < r + 8 && Math.abs(pcy - b.y) < r + 14) {
        this.breath = Math.min(this.breathMax, this.breath + VENT.breath);
        Sound.play('pop');
        sparkle(this.scene, b.x, b.y);
        return false;
      }
      const a = Math.min(1, (VENT.life - b.age) / 0.6);
      g.fillStyle(0xc8ecff, 0.35 * a).fillCircle(b.x, b.y, r);
      g.lineStyle(2, 0xf0fcff, 0.9 * a).strokeCircle(b.x, b.y, r);
      g.fillStyle(0xffffff, 0.95 * a).fillRect(Math.round(b.x - r * 0.5), Math.round(b.y - r * 0.5), 3, 3);
      // ときどき、きらっと十字に光る
      if (Math.sin(b.age * 5) > 0.8) g.fillRect(Math.round(b.x + r * 0.4) - 4, Math.round(b.y - r * 0.6), 9, 1).fillRect(Math.round(b.x + r * 0.4), Math.round(b.y - r * 0.6) - 4, 1, 9);
      return true;
    });
  }

  updateSwim(time, delta, player, paused) {
    const s = this.swim;
    const dt = delta / 1000;
    const pcx = player.body.center.x;
    const pcy = player.body.center.y;
    const inWater = Math.hypot(pcx - s.cx, pcy - s.cy) < s.r - 4;
    player.water = inWater ? { mode: 'swim' } : null;

    // 呼吸：水の中で減り、空気だまりと水の外で戻る。0になったらミス
    const inAir = !inWater || this.airPockets.some((a) => !a.popped && Math.hypot(pcx - a.x, pcy - a.y) < a.r);
    // フィナーレで格子の前にいるあいだ（ボスの一撃を待っている）は、息が減らない（neptune-fix.md 3-2）
    const hold = !!this.walls?.holdBreath;
    if (!paused) {
      if (inAir) this.breath = Math.min(this.breathMax, this.breath + dt * 25);
      else if (!hold) this.breath -= dt;
      if (this.breath <= 0) {
        this.breath = 0;
        this.onMiss?.();
      }
    }
    if (!paused) this.updateVents(time, dt, pcx, pcy);
    const ratio = this.breath / this.breathMax;
    this.breathHud.setVisible(inWater || ratio < 1);
    this.breathBar.width = 200 * ratio;
    this.breathBar.setFillStyle(ratio < 0.25 ? (Math.floor(time / 200) % 2 ? 0xff5040 : 0xffa080) : 0x8ad8ff);

    // 黒い渦：近いほど強く引き寄せる。中・大の真ん中に入ると、trap ミリ秒抜け出せない（息が速く減る）。死なない
    let drain = 1; // 息の減る速さ（倍）
    for (const v of this.vortices) {
      if (v.move && !paused) {
        const ph = ((time - this.startTime) / 1000 / v.move.period) * Math.PI * 2;
        if (v.move.kind === 'circle') {
          v.x = v.hx + Math.cos(ph) * v.move.r;
          v.y = v.hy + Math.sin(ph) * v.move.r;
        } else {
          v.x = v.hx + Math.sin(ph) * v.move.dx;
          v.y = v.hy + Math.sin(ph) * v.move.dy;
        }
        v.gfx.setPosition(v.x, v.y);
      }
      v.gfx.rotation = -time / (v.size === 'small' ? 600 : 900);
    }
    if (this.trap) {
      const { v } = this.trap;
      drain = 3.5;
      player.setVelocity(0, 0);
      player.x += (v.x - pcx) * Math.min(1, dt * 8);
      player.y += (v.y - pcy) * Math.min(1, dt * 8);
      player.angle = (player.angle + dt * 540) % 360; // 渦の中で回される
      if (!paused && time > this.trap.until) {
        // 抜け出した：入ってきた向きへ押し出され、少しのあいだはその渦に引っぱられない
        v.freeUntil = time + 1600;
        player.angle = 0;
        player.knock(this.trap.outX * 260, this.trap.outY * 260, 260);
        this.trap = null;
      }
    } else if (inWater && !paused) {
      for (const v of this.vortices) {
        if (time < v.freeUntil) continue;
        const dx = v.x - pcx;
        const dy = v.y - pcy;
        const d = Math.hypot(dx, dy) || 1;
        if (v.core && d < v.core) {
          // 吸い込まれた：抜け出せない（息が減るだけ）
          this.trap = { v, until: time + (v.trap ?? 2500), outX: -dx / d, outY: -dy / d };
          Sound.play('bubbleRush');
          this.scene.cameras.main.shake(200, 0.004);
          break;
        }
        if (d < v.R) {
          const speed = v.pull * (0.4 + 1.6 * (1 - d / v.R));
          player.x += (dx / d) * speed * dt;
          player.y += (dy / d) * speed * dt;
        }
      }
    }

    // 海流の帯：流される。逆らって泳ぐと息が速く減る
    let bandFlow = 0;
    let inBand = null;
    for (const c of this.currentBands) {
      if (inWater && pcy > c.top && pcy < c.bottom && pcx > c.x0 && pcx < c.x1) {
        bandFlow = c.dir * c.speed;
        inBand = c;
        const k = player.keys;
        const input = (k?.right?.isDown ? 1 : 0) - (k?.left?.isDown ? 1 : 0);
        if (input === -c.dir) drain = Math.max(drain, c.drain ?? 2);
      }
    }

    this.bandFx?.update(time, paused ? 0 : dt, player, inBand);

    // 息：減る速さは drain 倍（渦に吸い込まれているとき・海流の帯に逆らっているとき）
    if (!paused && !inAir && !hold && drain > 1 && this.breath > 0) {
      this.breath -= dt * (drain - 1);
      if (this.breath <= 0) {
        this.breath = 0;
        this.onMiss?.();
      }
    }
    // 息が残り少ない（3割より下）と、画面のふちが暗くなる
    if (this.breathVignette) {
      const low = Math.max(0, 1 - this.breath / (this.breathMax * 0.3));
      this.breathVignette.strength = low * 0.85 * (0.85 + 0.15 * Math.sin(time / 180));
      this.breathVignette.radius = 0.9 - low * 0.35;
    }

    // 海流：凪 → 予告（泡が流れる）→ 横へ押し流す。向きは毎回入れ替わる
    const { calm, warn, flow, speed } = this.current;
    const period = calm + warn + flow;
    const elapsed = time - this.startTime;
    const t = elapsed % period;
    const dir = Math.floor(elapsed / period) % 2 === 0 ? 1 : -1;
    const flowing = t >= calm + warn;
    const warning = t >= calm && !flowing;
    this.currentPhase = flowing ? 'flow' : warning ? 'warn' : 'calm';
    this.currentDir = dir;
    player.windX = (inWater && flowing ? dir * speed : 0) + (inWater ? bandFlow : 0);
    const k = flowing ? 1 : warning ? 0.6 : 0;
    const bspeed = (300 + 500 * k) * dt;
    for (const b of this.bubbles) {
      b.x += dir * bspeed * (0.7 + b.radius / 6);
      b.y -= 20 * dt;
      if (dir > 0 && b.x > 980) b.x = -20;
      if (dir < 0 && b.x < -20) b.x = 980;
      if (b.y < -10) b.y = 550;
      b.setAlpha(inWater ? k * 0.8 : 0);
    }
  }

  // 鏡ゾーン：境目を入る前に見て分かるようにする（鏡の床・金色の縁・薄紫の色）。中では、鏡に映る自分が一拍遅れて動く。
  // 操作はふつうのまま、出入りも自由（feedback1.md 1-2）
  setupMirrorZone(mz, cm, rcx, rcy) {
    const scene = this.scene;
    const [L] = this.toWorld(mz.from, 0);
    const [R] = this.toWorld(mz.to + 1, 0);
    const roomR = cm.R * TILE;
    const innerR = (cm.R - 1.5) * TILE;
    this.mz = { L, R, mid: (L + R) / 2, inside: false };

    // 中はうっすら薄紫
    this.objects.push(scene.add.rectangle(L, rcy - roomR, R - L, roomR * 2, 0xb8a8ff, 0.1).setOrigin(0).setDepth(-4));

    // 両端の金色の鏡の縁。霧（9.6）より手前に描くので遠くからでも見える
    const frames = scene.add.graphics().setDepth(9.8);
    for (const x of [L, R]) {
      const dx = x - rcx;
      const half = Math.sqrt(Math.max(0, innerR * innerR - dx * dx));
      const top = rcy - half;
      const bottom = rcy + half;
      frames.fillStyle(0xe8c860, 0.95).fillRect(x - 3, top, 6, bottom - top);
      frames.fillStyle(0xfff0b0, 0.9).fillRect(x - 1, top, 1, bottom - top);
      frames.fillStyle(0xc8ccff, 0.18).fillRect(x - 12, top, 24, bottom - top); // 鏡面のきらめき
      frames.fillStyle(0xe8c860).fillCircle(x, bottom - 52, 9);
    }
    this.objects.push(frames);
    this.mzFrames = frames;

    // 鏡に映る自分（一拍遅れて動く）。霧より手前
    this.ghost = scene.add.sprite(0, 0, 'player').setOrigin(0.5, 1).setTint(0xc8b8ff).setAlpha(0).setDepth(9.9);
    this.objects.push(this.ghost);
    this.history = [];

    // 入ったときに画面がにじむぼかし。にじむ間だけカメラに付ける（onEnterMirror）。
    // 付けっぱなしにすると、霧の下の足場や枠が透けて見えてしまうため
    this.blur = null;
  }

  updateMirrorZone(time, player) {
    const m = this.mz;
    const was = m.inside;
    m.inside = player.x > m.L && player.x < m.R;
    if (m.inside && !was && time > (m.nextFlash ?? 0)) {
      m.nextFlash = time + 20000; // ふちを行ったり来たりしても、光とにじみは続けて出さない
      this.onEnterMirror();
    }

    // 鏡に映る自分：0.3秒前の自分を、ゾーンの真ん中で左右反転した位置に
    this.history.push({ t: time, x: player.x, y: player.y, flip: player.flipX });
    while (this.history.length > 2 && this.history[1].t < time - 300) this.history.shift();
    const past = this.history[0];
    this.ghost.setPosition(2 * m.mid - past.x, past.y).setFlipX(!past.flip);
    this.ghost.setAlpha(m.inside ? 0.45 : Math.max(0, this.ghost.alpha - 0.05));
  }

  onEnterMirror() {
    const scene = this.scene;
    const cam = scene.cameras.main;
    cam.flash(120, 200, 190, 255);
    // 画面が一瞬だけにじむ（約0.2秒。WebGL のときだけ）。終わったらぼかしを外す
    if (this.blur || !cam.postFX) return;
    try {
      this.blur = cam.postFX.addBlur(1, 2, 2, 0);
    } catch {
      this.blur = null;
      return;
    }
    scene.tweens.add({
      targets: this.blur,
      strength: { from: 0, to: 1 },
      duration: 90,
      yoyo: true,
      onComplete: () => {
        cam.postFX.remove(this.blur);
        this.blur = null;
      },
    });
  }

  respawnPoint() {
    return this.checkpoint?.lit ? [this.checkpoint.x, this.checkpoint.y] : null;
  }

  screenRect(color, depth) {
    const r = this.scene.add.rectangle(0, 0, 960, 540, color).setOrigin(0).setScrollFactor(0).setDepth(depth).setAlpha(0);
    this.objects.push(r);
    return r;
  }

  inRoom(player) {
    return player.x > this.roomStartX;
  }

  update(time, delta, player) {
    this.moon?.update(time, delta, player);
    for (const m of this.moons) m.update(time, delta, player);
    const inRoom = this.inRoom(player);
    if (this.windZones.length) this.updateWindZones(time, delta, player, inRoom);
    if (this.tail) this.updateTailwind(time, delta, player, inRoom, this.isPaused());
    if (this.swim) this.updateSwim(time, delta, player, this.isPaused());
    if (this.waters.length) {
      const w = this.waters.find((ww) => player.x >= ww.x0 && player.x < ww.x1);
      player.water = w ? { top: w.top } : null;
    }
    if (this.ringSpeed) {
      const t = this.layer.getTileAtWorldXY(player.body.center.x, player.body.bottom + 4);
      const on = t && t.index === T.RING && player.body.blocked.down ? this.belts.find((b) => player.x >= b.x0 - 8 && player.x < b.x1 + 8) : null;
      player.conveyX = on ? this.ringSpeed * on.dir : 0;
      for (const belt of this.belts) if (belt.sprite) belt.sprite.tilePositionX -= this.ringSpeed * belt.dir * (delta / 1000);
    }
    if (this.redSpot) this.updateRedSpot(player);
    this.snow?.update(time, delta, player, this.isPaused());
    this.deep?.update(time, delta, player, this.isPaused());
    this.puzzle?.update(time, delta, player, this.isPaused());
    this.walls?.update(time, delta, player, this.isPaused());
    this.hall?.update(time, delta, player);
    if (this.nextLightning && inRoom && time > this.nextLightning) {
      this.scene.cameras.main.flash(140, 255, 236, 200);
      this.nextLightning = time + 6000 + Math.random() * 6000;
    }
    const paused = this.isPaused();
    for (const e of this.enemies) if (!e.gone) e.update(player, inRoom && !paused);
    if (this.darkTiles) this.updateDark(time, inRoom);
    if (this.sandOverlay) this.updateSandstorm(time, delta, player, inRoom);
    if (this.mz) this.updateMirrorZone(time, player);
    if (this.clock) this.clock.hands.rotation = -(time / 1000) * 0.9; // 逆回り
    if (this.fog) {
      const cam = this.scene.cameras.main;
      this.fog.setPosition(player.x - cam.scrollX, player.y - 14 - cam.scrollY);
      const target = inRoom ? 1 : 0;
      const a = this.fog.alpha + (target - this.fog.alpha) * 0.15;
      this.fog.setAlpha(Math.abs(target - a) < 0.02 ? target : a); // 近づいたら合わせる（0.97 などで止まると足場が透ける）
    }
    const cp = this.checkpoint;
    if (cp && !cp.lit && Math.abs(player.x - cp.x) < 14 && Math.abs(player.y - cp.y) < 24) {
      cp.lit = true;
      cp.lamp.light.setFillStyle(0xffe080, 1);
      this.scene.tweens.add({ targets: cp.lamp.light, scale: { from: 1.8, to: 1 }, duration: 400 });
    }
  }

  // 明 → ちらつき（予告） → 暗 → 明 …
  updateDark(time, inRoom) {
    const { light, warn, dark } = this.stage.darkCycle;
    const t = (time - this.startTime) % (light + warn + dark);
    let overlay = 0;
    let tiles = 1;
    if (t >= light + warn) {
      overlay = 0.62;
      tiles = 0;
    } else if (t >= light) {
      const on = Math.floor((t - light) / 90) % 2 === 0; // ちらちら
      overlay = on ? 0.4 : 0.05;
      tiles = on ? 0.35 : 1;
    }
    this.darkPhase = tiles === 0 ? 'dark' : t >= light ? 'warn' : 'light';
    for (const tile of this.darkTiles) tile.setAlpha(tiles);
    this.darkOverlay.setAlpha(inRoom ? overlay : 0);
  }

  // 凪 → 赤くなり始める（予告） → 砂嵐（横風） → 凪 …  風向きは毎回入れ替わる
  updateSandstorm(time, delta, player, inRoom) {
    const { calm, warn, storm, wind } = this.stage.sandstorm;
    const period = calm + warn + storm;
    const elapsed = time - this.startTime;
    const t = elapsed % period;
    const dir = Math.floor(elapsed / period) % 2 === 0 ? 1 : -1;
    let k = 0; // 嵐の強さ 0〜1
    if (t >= calm + warn) k = 1;
    else if (t >= calm) k = (t - calm) / warn;
    this.stormStrength = k;
    this.windDir = dir;
    const shown = inRoom ? k : 0;
    this.sandOverlay.setAlpha(shown * 0.42);
    player.windX = inRoom && k === 1 ? dir * wind : 0;
    const speed = (500 + 700 * k) * (delta / 1000);
    for (const s of this.sandStreaks) {
      s.x += dir * speed * (0.6 + (s.width / 36) * 0.8);
      if (dir > 0 && s.x > 980) s.x = -30;
      if (dir < 0 && s.x < -30) s.x = 980;
      s.setAlpha(shown * 0.7);
    }
  }

  // ミスした後：敵を最初の位置に戻す
  reset() {
    this.enemies.forEach((e) => e.reset());
    if (this.swim) {
      this.breath = this.breathMax; // 海王星：息は満タンから
      this.trap = null;
      this.player0?.setAngle?.(0);
    }
    this.snow?.reset();
    this.deep?.reset();
    this.puzzle?.reset();
    if (this.tail) {
      // 木星：落ちている雷を消し、やり直した直後の2秒は雷を落とさない
      this.clearStrikes();
      this.graceUntil = this.scene.time.now + 2000;
    }
  }

  // 横風ゾーン：中にいる間だけ横風（強弱がゆっくり変わる突風）。画面に風の筋を流す
  updateWindZones(time, delta, player, inRoom) {
    const zone = inRoom ? this.windZones.find((w) => player.x >= w.x0 && player.x < w.x1) : null;
    const gust = 0.65 + 0.35 * Math.sin(time / 700) * Math.sin(time / 1900);
    player.windX = zone ? zone.wind * gust : 0;
    this.windStrength = zone ? gust : 0;
    const dir = zone ? Math.sign(zone.wind) : -1;
    const speed = (500 + 600 * this.windStrength) * (delta / 1000);
    for (const s of this.windStreaks ?? []) {
      s.x += dir * speed * (0.6 + (s.width / 42) * 0.8);
      if (dir > 0 && s.x > 980) s.x = -40;
      if (dir < 0 && s.x < -40) s.x = 980;
      s.setAlpha(this.windStrength * 0.6);
    }
  }

  // 大赤斑：赤い渦の床に触れたら、来た側（渦の中心より左なら左）へ回転しながら弾き飛ばす
  updateRedSpot(player) {
    if (this.isPaused() || player.locked || this.scene.time.now < player.launchedUntil) return;
    const b = player.body;
    const t = this.layer.getTileAtWorldXY(b.center.x, b.bottom + 4);
    if (!t || t.index !== T.REDSPOT || !b.blocked.down) return;
    const { vx, vy } = this.redSpot.launch;
    // forward：追い風の向き（前）へ。そうでなければ来た側（渦の中心より左なら左）へ
    const dir = this.redSpot.forward && this.windDir ? this.windDir : player.x < this.redSpot.centerX ? -1 : 1;
    player.launch(dir * vx, vy);
    Sound.play('launch');
    this.scene.cameras.main.shake(250, 0.006);
    this.scene.cameras.main.flash(150, 200, 60, 40);
  }

  // 玉を取った：影は消えて、帰り道には出ない。追い風は向きが反転して、帰りも追い風になる
  onOrbTaken() {
    this.enemies.forEach((e) => e.vanish());
    if (this.tail && this.windDir !== -1) {
      this.windDir = -1;
      this.clearStrikes();
      this.nextStrike = this.scene.time.now + 2500;
      this.scene.cameras.main.shake(700, 0.012);
      this.flashRect.setAlpha(0.35);
      this.scene.tweens.add({ targets: this.flashRect, alpha: 0, duration: 600 });
    }
  }

  // 触れているアイテム（なければ null）
  touchingItem(player) {
    return this.items.find((it) => Math.abs(player.x - it.x) < 14 && Math.abs(player.y - 14 - it.y) < 20) ?? null;
  }

  takeItem(item) {
    this.items = this.items.filter((it) => it !== item);
    GameState.set({ items: [...GameState.data.items, item.id] });
    const g = item.gfx;
    this.scene.tweens.killTweensOf(g);
    this.scene.tweens.add({ targets: g, y: g.y - 20, alpha: 0, duration: 400, onComplete: () => g.destroy() });
    return ITEMS[item.id].message;
  }

  // ↑で調べられる物が近くにあれば、その文面（文字列か、ページの配列）を返す関数を返す
  nearbyAction(player) {
    // ひびの岩を砕くレバー（探索）。引くと揺れて岩が砕ける（CrackedWalls.pull が動けなくして演出する。文面は返さない）
    const lever = this.walls?.leverNear(player);
    if (lever) return () => (this.walls.pull(lever), null);
    // 砕けたひびの岩（whileClosed）は、もう調べられない。フィナーレの紋章は↑ではめる（PlanetStageScene）ので、ここでは読まない
    const note = this.notes.find(
      (n) =>
        !(n.whileClosed && this.walls?.isOpen(n.whileClosed)) &&
        !(this.finale && n.kind === 'emblem') &&
        Math.abs(player.x - n.x) < (n.rangeX ?? 26) &&
        Math.abs(player.y - 14 - n.y) < (n.rangeY ?? 34),
    );
    if (note) return () => this.readNote(note);
    // 天王星：崖の上の玉（真下で↑。uranus-orb3.md）
    const orbAct = this.deep?.orbAction(player);
    if (orbAct) return orbAct;
    // 天王星のロープ・雪庇のサングラス
    const snowAct = this.snow?.actionNear(player);
    if (snowAct) return snowAct;
    if (GameState.data.items.includes('tape') && this.touchingFrame(player)) return () => this.measure();
    return null;
  }

  readNote(note) {
    let id = note.clue;
    if (note.kind === 'tv') {
      const orbs = Object.keys(GameState.data.orbs).filter((k) => PLANET_ORDER.includes(k)).length;
      id = orbs >= 5 ? 'tvNews' : 'tvStatic'; // 玉を5個集めた後だけ、砂嵐の向こうから声がする
    }
    if (note.kind === 'portrait') return { pages: [{ diagram: 'portrait' }] }; // 作者の自画像（記録帳には残らない）
    if (note.kind === 'hourglass') return { kind: 'riddle', pages: this.readHourglass() };
    // 土星の浜のレバー：札を読んで、レバーを引く（栓を外す）
    if (note.kind === 'lever') {
      remember(note.clue);
      return { kind: 'mechanism', pages: [CLUES[note.clue], ...(this.puzzle?.pullLever() ?? [])] };
    }
    remember(id);
    return { kind: clueKind(id), pages: CLUES[id] };
  }

  // 土星の砂時計の台座：文字はいつでも読める。台座は火星の錆びた鍵で開き、中の図が見られる（鍵がなくても先へ進める）
  readHourglass() {
    remember('saturnHourglass');
    const pages = [...CLUES.saturnHourglass];
    const opened = GameState.data.clues.includes('saturnDiagram');
    if (opened) {
      pages.push(CLUES.saturnOpened, { diagram: 'orbit' });
    } else if (GameState.data.items.includes('rustyKey')) {
      remember('saturnDiagram');
      // 鍵で開ける文は仕掛けのヒント（白い文字）。中の図は謎のヒント
      pages.push({ text: CLUES.saturnUnlock, kind: 'mechanism' }, { diagram: 'orbit' });
      // 時の番人の頼み（砂時計の台座を開けてくれ）が済む：玉の台座を覆っていた膜が消える
      if (!isRequestDone('saturn')) {
        markRequestDone('saturn');
        pages.push({ text: OBSERVERS.saturn.lines.nod, kind: 'mechanism' });
        if (this.scene.dissolveMembrane?.()) pages.push({ text: OBSERVER_TEXT.unveiled, kind: 'mechanism' });
      }
    } else {
      pages.push({ text: CLUES.saturnLocked, kind: 'mechanism' });
    }
    return pages;
  }

  measure() {
    remember(`measure-${this.planet.id}`);
    return { kind: 'riddle', pages: measureText(this.planet.meters) }; // 巻尺で測った記録は謎のヒント
  }

  // 円の枠（いちばん外側の壁・床）に触れているか
  touchingFrame(player) {
    const b = player.body;
    const isFrame = (x, y) => {
      const t = this.layer.getTileAtWorldXY(x, y);
      return !!t && (t.index === T.FRAME_A || t.index === T.FRAME_B);
    };
    return isFrame(b.left - 3, b.bottom - 8) || isFrame(b.right + 3, b.bottom - 8) || isFrame(b.center.x, b.bottom + 4);
  }

  destroy(player) {
    if (player) {
      player.windX = 0;
      player.conveyX = 0;
      player.water = null;
      player.tailwind = null;
      player.inUpdraft = false;
      player.canGlide = false;
      player.body.setAllowGravity(true);
    }
    this.tornadoRoar?.stop(0.3);
    this.tornadoRoar = null;
    if (this.breathVignette) {
      this.scene.cameras.main.postFX?.remove(this.breathVignette);
      this.breathVignette = null;
    }
    if (this.trap) {
      this.trap = null;
      this.player0?.setAngle?.(0);
    }
    if (this.blur) {
      this.scene.tweens.killTweensOf(this.blur);
      this.scene.cameras.main.postFX.remove(this.blur);
      this.blur = null;
    }
    this.colliders.forEach((c) => c.destroy());
    this.moon?.destroy();
    if (this.tail) {
      this.clearStrikes();
      this.scene.cameras.main.setFollowOffset(0, 0); // 木星：先読みしていたカメラを戻す
    }
    this.moons.forEach((m) => m.destroy());
    this.snow?.destroy();
    this.deep?.destroy();
    this.puzzle?.destroy();
    this.hall?.destroy();
    this.enemies.forEach((e) => e.destroy());
    this.objects.forEach((o) => o.destroy());
  }
}

function remember(clueId) {
  if (!GameState.data.clues.includes(clueId)) GameState.set({ clues: [...GameState.data.clues, clueId] });
}

function drawItem(scene, id, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(9);
  if (id === 'tape') {
    // 巻尺：黄色いケースと、少し出たテープ
    g.fillStyle(0xe8c030).fillCircle(0, 0, 6);
    g.fillStyle(0x6a5010).fillCircle(0, 0, 2);
    g.fillStyle(0xf4f0e0).fillRect(5, 2, 7, 2);
  } else if (id === 'solarFilter') {
    // 遮光フィルター：黒いガラスの円板と金の縁
    g.fillStyle(0xc8a050).fillCircle(0, 0, 7);
    g.fillStyle(0x0a0a10).fillCircle(0, 0, 5.5);
    g.fillStyle(0x6a6a90, 0.8).fillRect(-3, -3, 2, 2);
  } else if (id === 'rustyKey') {
    // 錆びた鍵
    g.lineStyle(2, 0x9a5a2a).strokeCircle(-5, 0, 3.5);
    g.fillStyle(0x9a5a2a).fillRect(-2, -1, 10, 2).fillRect(5, 1, 2, 3).fillRect(8, 1, 1, 2);
    g.fillStyle(0x6a3416).fillRect(1, -1, 2, 2);
  } else {
    g.fillStyle(0xffffff).fillCircle(0, 0, 5);
  }
  return g;
}

// 壁のカレンダー（背景）。月〜土の6マスと、黒く塗られた日曜の1マス
function drawCalendar(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.fillStyle(0xf0ece0).fillRect(-17, -13, 34, 26);
  g.fillStyle(0xc84a3a).fillRect(-17, -13, 34, 6);
  g.fillStyle(0x333333).fillRect(-1, -16, 2, 4); // 吊るす釘
  for (let i = 0; i < 7; i++) {
    const cx = -15 + i * 4.4;
    g.fillStyle(i === 6 ? 0x000000 : 0x8a8a8a).fillRect(cx, -4, 3.4, i === 6 ? 15 : 3);
    if (i < 6) g.fillRect(cx, 2, 3.4, 3).fillRect(cx, 7, 3.4, 3);
  }
  return g;
}

// 床に落ちている封筒（水星）
function drawEnvelope(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(1);
  g.fillStyle(0xf2eee2).fillRect(-8, -1, 16, 7);
  g.lineStyle(1, 0xb8b2a0).lineBetween(-8, -1, 0, 3).lineBetween(8, -1, 0, 3);
  g.fillStyle(0xc84a3a).fillRect(-1, 2, 2, 2); // 封蝋
  return g;
}

// 霧のテクスチャ：画面の2倍の大きさの黄色い霧に、真ん中だけ円い穴（ふちはぼかす）
function ensureFogTexture(scene, radius) {
  const key = `fog-hole-${radius}`;
  if (scene.textures.exists(key)) return key;
  const w = 1920;
  const h = 1080;
  const tex = scene.textures.createCanvas(key, w, h);
  const ctx = tex.getContext();
  ctx.fillStyle = 'rgba(214,188,92,1)'; // 不透明（足場や枠の影が透けないように）
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-out';
  const g = ctx.createRadialGradient(w / 2, h / 2, radius * 0.7, w / 2, h / 2, radius * 1.35);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();
  tex.refresh();
  return key;
}

// 背景の時計（針は update で逆回りに回す）
function drawClock(scene, x, y) {
  const face = scene.add.graphics({ x, y }).setDepth(-1);
  face.fillStyle(0x3a3020).fillCircle(0, 0, 17);
  face.fillStyle(0xefe6c8).fillCircle(0, 0, 14);
  face.fillStyle(0x3a3020);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    face.fillRect(Math.cos(a) * 11 - 1, Math.sin(a) * 11 - 1, 2, 2);
  }
  const hands = scene.add.graphics({ x, y }).setDepth(-1);
  hands.fillStyle(0x2a2010).fillRect(-1, -11, 2, 11).fillRect(-1, -1, 8, 2);
  hands.fillStyle(0xc84a3a).fillCircle(0, 0, 2);
  return { face, hands };
}

// チェックポイントの灯り（触れると点く）。y は足元
function drawCheckpoint(scene, x, y) {
  const post = scene.add.graphics({ x, y }).setDepth(1);
  post.fillStyle(0x4a4038).fillRect(-1, -26, 3, 26).fillRect(-5, -2, 11, 2);
  post.fillStyle(0x6a5a48).fillRect(-4, -32, 9, 7);
  const light = scene.add.circle(x + 0.5, y - 28.5, 3, 0x5a5048).setDepth(1);
  return { post, light };
}

// 壁の鏡文字（金星）：裏返しの文字らしい落書き
function drawMirrorWriting(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.lineStyle(1, 0x6a5a9a, 0.9);
  for (let i = 0; i < 4; i++) {
    const cx = 12 - i * 8;
    g.strokeRect(cx - 3, -8, 6, 6);
    g.lineBetween(cx + 3, -2, cx - 3, 3);
    g.lineBetween(cx, -10, cx, 4);
  }
  return g;
}

// 床に落ちている紙切れ（火星）
// 地面より下の空洞を、雲の色で地面の形に沿って塗る（4列ずつの縦長の四角）
function drawTerrainUnderside(scene, cm, mapX, mapY, thick) {
  const g = scene.add.graphics().setDepth(-4.5);
  const s = cm.terrainSurface;
  const innerR = (cm.R - 1.5) * TILE;
  const cx = mapX + cm.cx * TILE;
  const cy = mapY + cm.cy * TILE;
  // 1列ずつ塗る（まとめて塗ると、段差や窪地の壁のそばに暗いすき間ができる）
  for (let c = 0; c < s.length; c++) {
    if (s[c] < 0) continue;
    const x = mapX + c * TILE;
    const dx = x + TILE / 2 - cx;
    if (Math.abs(dx) >= innerR) continue;
    const bottom = cy + Math.sqrt(innerR * innerR - dx * dx);
    const top = mapY + (s[c] + thick) * TILE - TILE; // タイルの下に少し重ねる
    if (bottom <= top) continue;
    g.fillStyle(0x5a3418, 1).fillRect(x, top, TILE, Math.min(80, bottom - top));
    g.fillStyle(0x3a2010, 1).fillRect(x, top + 80, TILE, Math.max(0, bottom - top - 80));
  }
  return g;
}

// 上半分の嵐の帯（木星）：大きな楕円がゆっくり横に流れる。いちばん下の帯は地面のすぐ上の空に見える
function drawStormBands(scene, cx, cy, R) {
  const colors = [0xd9893b, 0x8a5a2b, 0xe8b070, 0xb86a30];
  const out = [];
  for (let i = 0; i < 9; i++) {
    // 細めの帯を間をあけて重ねる（太すぎると低い天井に見える）
    const y = cy - 230 - i * 200;
    const w = R * (1.1 + Math.random() * 0.5);
    const h = 40 + (i % 3) * 22;
    const e = scene.add.ellipse(cx + (Math.random() - 0.5) * R * 0.6, y, w, h, colors[i % colors.length], 0.16).setDepth(-4.8);
    scene.tweens.add({ targets: e, x: e.x + (i % 2 ? 1 : -1) * R * 0.15, duration: 9000 + i * 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    out.push(e);
  }
  return out;
}

// 上の空洞に見える巨大な輪（土星）：横に長い楕円の輪を何重にも
function drawSkyRings(scene, cx, cy) {
  const g = scene.add.graphics().setDepth(-4.8);
  const ringColors = [0xe8d9a0, 0xc8b574, 0xf4ecc8, 0xb8a060];
  for (let i = 0; i < 6; i++) {
    g.lineStyle(10 + (i % 3) * 6, ringColors[i % ringColors.length], 0.18);
    g.strokeEllipse(cx, cy - 560, 4200 + i * 420, 520 + i * 60); // 下の弧が地面の上の空に見える高さ
  }
  return [g];
}

// 海竜の紋章（海王星の台座の奥）：オリジナルの意匠。三叉の角と珊瑚の冠を持つ竜の頭と、まわりの7つの小さな穴
// 玉座の胸に彫ってあるので、タイル（玉座）より手前に描く。石の格子（CrackedWalls）はさらに手前
function drawEmblem(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(0.5);
  g.fillStyle(0x123a5a).fillCircle(0, 0, 26);
  g.lineStyle(2, 0x6ab8d8).strokeCircle(0, 0, 26);
  // 竜の頭と体（S字）
  g.lineStyle(4, 0x8ad0e8);
  g.beginPath().arc(-4, 6, 10, -0.3, 2.6).strokePath();
  g.beginPath().arc(4, -4, 8, 3.0, 5.6).strokePath();
  g.fillStyle(0x8ad0e8).fillCircle(9, -9, 5);
  g.fillStyle(0x123a5a).fillCircle(11, -10, 1.2); // 目
  // 三叉の角
  g.lineStyle(2, 0xe8d8a0).lineBetween(9, -14, 9, -22).lineBetween(5, -13, 3, -20).lineBetween(13, -13, 15, -20);
  // 珊瑚の冠
  g.fillStyle(0xe87a6a).fillCircle(4, -16, 1.8).fillCircle(14, -16, 1.8);
  // 7つの小さな穴（星珠をはめる所）
  g.fillStyle(0x02060c);
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.42 + Math.PI;
    g.fillCircle(Math.cos(a) * 32, Math.sin(a) * 32, 3);
  }
  return g;
}

// 古い大きな望遠鏡（天王星）。三脚の上の、斜め上を向いた真鍮の筒。y は足元の少し上
function drawTelescope(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.lineStyle(2, 0x5a4a30).lineBetween(0, -6, -8, 16).lineBetween(0, -6, 8, 16).lineBetween(0, -6, 0, 16); // 三脚
  g.fillStyle(0xb88a40);
  g.fillPoints([{ x: -14, y: 2 }, { x: 16, y: -26 }, { x: 20, y: -21 }, { x: -10, y: 7 }], true); // 筒
  g.fillStyle(0x8a6a30).fillCircle(18, -24, 4); // 筒の先（覆いが外れている）
  g.fillStyle(0x1a1a22).fillCircle(18, -24, 2.5);
  return g;
}

// 中央の砂時計の台座（土星）。y は台座の中ほど
function drawHourglass(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.fillStyle(0x6a5a40).fillRect(-16, -6, 32, 32); // 台座
  g.fillStyle(0x8a7a58).fillRect(-16, -6, 32, 3);
  g.fillStyle(0x2a2018).fillCircle(0, 10, 3).fillRect(-1, 10, 2, 6); // 鍵穴
  g.fillStyle(0x8a6a3a).fillRect(-11, -36, 22, 3).fillRect(-11, -9, 22, 3); // 砂時計の枠
  g.fillStyle(0xc8e0f0, 0.7).fillTriangle(-9, -33, 9, -33, 0, -22).fillTriangle(-9, -9, 9, -9, 0, -20);
  g.fillStyle(0xe8d090).fillTriangle(-5, -29, 5, -29, 0, -23).fillTriangle(-8, -9, 8, -9, 0, -15); // 砂
  return g;
}

// 閉ざされた扉（木星：逃走時だけ開く近道の伏線）。y は扉の中ほど
function drawSealedDoor(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.fillStyle(0x3a2a1a).fillRect(-14, -24, 28, 40);
  g.fillStyle(0x7a6a58).fillRect(-11, -21, 22, 37);
  g.fillStyle(0x5a4a3a).fillRect(-1, -21, 2, 37);
  g.fillStyle(0x2a1a10).fillRect(-8, -2, 16, 3); // 閂
  g.fillStyle(0xc8a050).fillCircle(5, 1, 1.5);
  return g;
}

// 土星の浜のレバー（栓を外す）：水に沈まない高さまで伸びた柱と、取っ手、青緑色の札（仕掛けのヒント）。y はレバーの取っ手
function drawLever(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(1);
  g.fillStyle(0x4a4038).fillRect(-2, -4, 4, 60); // 柱（浜まで）
  g.fillStyle(0x6a5a48).fillRect(-6, -6, 12, 6); // 軸
  g.lineStyle(3, 0x8a7458).lineBetween(0, -3, 9, -16); // 取っ手
  g.fillStyle(0xd84a3a).fillCircle(9, -16, 3);
  g.fillStyle(0x1e4a48).fillRoundedRect(-8, 8, 16, 10, 2); // 札
  g.fillStyle(0x3aa89c).fillRoundedRect(-7, 9, 14, 8, 2);
  g.lineStyle(1, 0x1e4a48, 1).lineBetween(-4, 12, 4, 12).lineBetween(-4, 14, 2, 14);
  return g;
}

// 調べる物の種類：テレビは手がかり（謎）。ほかは clue の種類（config/clues.js の CLUE_KIND）。clue のない物は謎
function noteKind(n) {
  if (n.kind === 'sealedDoor' || n.kind === 'lever') return 'mechanism';
  return n.clue ? clueKind(n.clue) : 'riddle';
}

// 謎のヒントの古い紙（羊皮紙）：琥珀色〜金色で、ふちが焼けている。onWall：壁に貼られた紙（少し大きく、まっすぐ）
function drawParchment(scene, x, y, onWall = false) {
  const g = scene.add.graphics({ x, y }).setDepth(onWall ? -1 : 1);
  if (onWall) {
    g.fillStyle(0x5a2e10, 0.9).fillRect(-9, -11, 18, 22); // 焼けたふち
    g.fillStyle(0xd8a850).fillRect(-8, -10, 16, 20);
    g.fillStyle(0xf0cc7a).fillRect(-6, -8, 12, 16);
    g.fillStyle(0x7a4a1a).fillRect(-8, -10, 3, 2).fillRect(6, 7, 2, 3).fillRect(-8, 8, 2, 2); // 焦げ
    g.lineStyle(1, 0x8a5a22, 0.9).lineBetween(-4, -5, 4, -5).lineBetween(-4, -2, 3, -2).lineBetween(-4, 1, 4, 1).lineBetween(-4, 4, 2, 4);
    return g;
  }
  g.fillStyle(0x5a2e10, 0.9).fillTriangle(-8, 7, 8, 5, 6, -2).fillTriangle(-8, 7, 6, -2, -7, -1); // 焼けたふち
  g.fillStyle(0xe0b060).fillTriangle(-7, 6, 7, 4, 5, -1).fillTriangle(-7, 6, 5, -1, -6, 0);
  g.fillStyle(0xf4d48a).fillTriangle(-4, 4, 4, 3, 3, 0);
  g.lineStyle(1, 0x8a5a22).lineBetween(-4, 2, 3, 1).lineBetween(-4, 4, 4, 3);
  return g;
}

// 仕掛けのヒントの札：石や金属に刻まれた、青緑色の札（鋲どめ）
function drawPlaque(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(1);
  g.fillStyle(0x1e4a48).fillRoundedRect(-9, -7, 18, 13, 2);
  g.fillStyle(0x3aa89c).fillRoundedRect(-8, -6, 16, 11, 2);
  g.lineStyle(1, 0x1e4a48, 1).lineBetween(-5, -2, 5, -2).lineBetween(-5, 1, 3, 1); // 刻まれた線
  g.fillStyle(0xbff0e8).fillCircle(-6, -4, 1).fillCircle(6, -4, 1).fillCircle(-6, 3, 1).fillCircle(6, 3, 1); // 鋲
  return g;
}

// 紙や札でない物のうしろの淡い光（謎：琥珀色、仕掛け：青緑色）
function drawKindGlow(scene, x, y, kind) {
  const color = kind === 'mechanism' ? 0x4ad8c8 : 0xf0b850;
  const g = scene.add.circle(x, y, 22, color, 0.12).setDepth(-1.2);
  scene.tweens.add({ targets: g, fillAlpha: { from: 0.06, to: 0.18 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return g;
}
