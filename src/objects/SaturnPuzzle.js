// 輪の部屋（土星）の鉄球のパズル（DESIGN.md「土星」）。stage.puzzle を読む。座標は「円の左上 = (0,0)」のタイル座標。
//
// 鉄球の決まり
//   - 水の上に浮く（中心は水面の2px下）。横から押すと滑っていき、水の抵抗でゆっくり止まる
//   - 上からだけ乗れる。横からはぶつからないので、プレイヤーはすり抜けて裏側へ回れる
//   - 壁際で止まるのは壁から14px。プレイヤーは壁から6pxまで泳げる → 壁際や隅に押し込んでも、かならず裏側から押し戻せる
//     （この 14 を 6 以下にしないこと）
//   - 桟橋の下（puzzle.pier）は、鉄球だけが通れる低いすき間（桟橋の下面は水面の16px上。浮いたプレイヤーの頭は水面の22px上なので
//     通れない。鉄球の上の端は水面の12px上なので通れる）。
//   - はじめは桟橋の下に網が張ってあり、鉄球は通れない。プレイヤーがはじめて桟橋の上に立つと、網を引き上げて縄ばしごにし、
//     桟橋の西の面に下ろす。それからは：鉄球は桟橋の下を両方向に通れる／プレイヤーは西の水たまりからはしごで桟橋に登れる
//     （西の水たまりに鉄球がなくても閉じ込められない。網があるうちは、西の水たまりの鉄球ははじめの2つのまま減らない）
//   - 桟橋の下で止まった鉄球は、プレイヤーがどちらからも届かないので、最後に押された向きへ水の流れでゆっくり抜ける
//   - 水位が上がると、桟橋の上面が水面と同じ高さになる。鉄球は桟橋の上を転がって両方向に運べる
//   - 鉄球は3つとも、この部屋から出ていかない（水路 ⇄ 歩道 ⇄ 平らな所 ⇄ 管 の輪でまわる）
//
// 鉄球のようす（mode）
//   water  水に浮いている
//   belt   坂の動く歩道（puzzle.belt）に運ばれている。東の水たまりの東の端（歩道の下の端）へ押すと乗る。落ちてくる輪の破片を受け止める。
//          歩道は、鉄球が乗っているあいだだけ動く（鉄球の重さで回る仕掛け）。後ろから押すと速く、離すとゆっくり。
//          上の端に着くと、そこで止まって待つ（歩道は動いたまま）。後ろから押すと平らな所へ出る
//   roll   押している最中に大きい破片がぶつかると、はじき飛ばされて坂を転げ落ち、水に戻る（歩道が止まる。やり直し）
//   land   歩道の上の端の平らな所（puzzle.flat）に置かれている。押せる。西へ押すと歩道に戻る（また上へ運ばれる）。
//          平らな所に置けるのは1つだけ：2つ目が出てくると、先にあった鉄球は押されて格子へ転がる
//   pipe   平らな所の格子（puzzle.grate）に押すと、下の管に落ちる。少しして、東の水たまりの上の管の口（puzzle.pipeMouth）から出てくる
//   fall   落ちている（管の口から、歩道の下の端から）。水面に着いたら water
//   plug   水門の穴（puzzle.drain）の上へ押した鉄球は、穴に沈んで栓になる（1つだけ。そのあとの鉄球は穴の上に浮くだけ）
//
// 帰りのパズル（水門と、輪の水車）
//   - 高い壁の足元の水の底に、水が吸い込まれていく穴（渦と、ごぼごぼという音）。鉄球を1つ穴の上へ押すと栓になり、
//     水面が rise.rows 行（64px）ゆっくり上がる（rise.ms）。水位は戻らない（上がると道が増えるだけ）
//   - 壁に沿って、止まった水車（wheel）。水が満ちると、羽根の先が水に浸かって回り始め、ふちの板（4枚）が開く。
//     止まっている間は板が畳まれていて乗れない（壁の上から板を伝って桟橋へ降りる近道を作らないため）
//   - 大事な数字（W2 = 上がった後の水面）：いちばん下の板の上面は W2−76。
//       水に浮いたまま跳ぶと足は W2−47.5 まで → 届かない（28.5px 足りない）
//       鉄球の上から跳ぶと足は W2−99.6〜W2−105.6 まで → 届く（23.6px 余る）
//       上がる前の水面（W1 = W2+64）では、鉄球の上からでも W2−35.6〜W2−41.6 まで → 届かない
//     だから鉄球は2つ必要（1つは栓、1つは足場）。この数字を変えるときは、この3つの関係を確かめること
//   - いちばん上の板の上面は、壁の上の面の12px上。板の位置は壁の面から128px離れている（ジャンプで横に約160px飛べる）
//   - 順番の謎：水位が上がると、管の口が水に沈む。格子に鉄球を押しても管に入らない（「管の口が、水に沈んでいるようだ」）。
//     また、水位が高いあいだは、鉄球は歩道に乗れない（歩道の下の端が水に沈んで、歯にかからない）。
//     だから、鉄球を2つとも先に水路へ下ろしてから栓をしないといけない。間違えても、浜のレバーで栓を外せる
//     （栓の鉄球が穴から押し出されて浮き上がり、水位が元に戻り、水車が止まる）
import { Sound } from '../systems/Sound.js';
import { Moon } from './Moon.js';
import { T } from '../systems/CircleMap.js';
import { sparkle } from '../systems/Feel.js';

const FLOAT_DY = 2; // 鉄球の中心は水面の何px下か
const R = 14; // 鉄球の半径（絵）
const PUSH_V = 90; // 押したときの速さ（px/秒）
const WALL_GAP = 14; // 鉄球が壁際で止まる位置（壁から）
const BALL_GAP = 28; // 鉄球どうしの間（中心から中心）
const DRIFT_V = 24; // 桟橋の下から西へ抜ける流れの速さ（px/秒）
const GRAVITY = 963; // 土星の重力（落ちる鉄球）

// 輪の破片の大きさ（どちらも歩道の上を転がってくる）。small：鉄球に当たると砕ける。big：鉄球を押し戻す
const DEBRIS = {
  small: { w: 14, h: 10 },
  big: { w: 26, h: 24 },
};
const REST_HOP = 64; // 休み場の上を、破片が跳び越えていく高さ（px）

export class SaturnPuzzle {
  constructor(scene, { stage, toWorld, waters, layer, player, onHit, isPaused, objects, colliders }) {
    this.scene = scene;
    this.cfg = stage.puzzle;
    this.ringSpeed = stage.ringSpeed ?? 85;
    this.toWorld = toWorld;
    this.layer = layer;
    this.player = player;
    this.onHit = onHit;
    this.isPaused = isPaused;
    this.objects = objects;
    this.colliders = colliders;
    const P = this.cfg;
    this.water = waters[P.water ?? 0];
    const xAt = (col) => toWorld(col, 0)[0];
    const yAt = (row) => toWorld(0, row)[1];
    // 鉄球が動ける範囲（水の範囲から壁際の14pxを除く）
    this.lo = xAt(P.basin.from) + WALL_GAP;
    this.hi = xAt(P.basin.to + 1) - WALL_GAP;
    // 桟橋の下のすき間（西の端・東の端の x）
    this.pier = P.pier ? { west: xAt(P.pier.from), east: xAt(P.pier.to + 1), top: yAt(P.pier.topRow), topEast: xAt(P.pier.topTo + 1) } : null;
    this.netUp = false;
    if (this.pier) this.makeNet();
    // 坂の歩道：折れ線（下の端 → 休み場の下の端 → 休み場の上の端 → 上の端）。3列ごとに1行の段を、線で近似する
    if (P.belt) {
      const pts = P.belt.points.map(([c, r]) => [xAt(c), yAt(r)]);
      this.belt = { pts, x0: pts[0][0], y0: pts[0][1], x1: pts[pts.length - 1][0], y1: pts[pts.length - 1][1], rest: { x0: xAt(P.belt.rest.from), x1: xAt(P.belt.rest.to + 1) }, ...P.belt };
    }
    this.beltSpeed = 0; // 今の歩道の速さ（鉄球が乗っていなければ 0）
    if (P.flat) this.flat = { x0: xAt(P.flat.from), x1: xAt(P.flat.to + 1), y: yAt(P.flat.row) };
    if (P.grate) this.grate = { x0: xAt(P.grate.from), x1: xAt(P.grate.to + 1) };
    if (P.pipeMouth) this.mouth = { x: xAt(P.pipeMouth.col), y: yAt(P.pipeMouth.row) };
    this.balls = P.balls.map((b, i) => this.makeBall(xAt(b.col), i));
    this.debrisCfg = P.debris ?? null;
    this.debris = [];
    this.warns = [];
    this.nextDebris = scene.time.now + 2000;
    if (this.belt) this.drawBeltParts();
    // 水門の穴と、水位
    if (P.drain) {
      this.drain = { x0: xAt(P.drain.from), x1: xAt(P.drain.to + 1), floor: yAt(P.drain.floorRow) };
      this.drawDrain();
      this.drainSound = Sound.start('drainLoop');
    }
    this.plugged = false;
    this.riseTo = P.rise ? this.water.top - P.rise.rows * 16 : null;
    if (P.wheel) this.makeWheel(P.wheel);
  }

  // ---------- 桟橋の下の網と、縄ばしご ----------
  makeNet() {
    const scene = this.scene;
    const pr = this.pier;
    const W = this.water.top;
    // 網：桟橋の下（下面 W−16 から水の中まで）の西の口にかかっている
    this.net = scene.add.graphics().setDepth(10.3);
    this.net.lineStyle(1, 0xd8c8a0, 0.85);
    const x0 = pr.west - 2;
    for (let y = W - 16; y <= W + 18; y += 6) this.net.lineBetween(x0 - 3, y, x0 + 3, y + 3);
    for (let y = W - 16; y <= W + 18; y += 6) this.net.lineBetween(x0 + 3, y, x0 - 3, y + 3);
    this.net.lineStyle(2, 0xa89068, 1).lineBetween(x0, W - 16, x0, W + 20);
    this.objects.push(this.net);
    // 縄ばしご（網を引き上げたあと）：桟橋の上から西の面に沿って水面まで。段は上からだけ乗れる
    this.ladder = scene.add.graphics().setDepth(1.4).setAlpha(0);
    const lx = pr.west - 10;
    this.ladder.lineStyle(2, 0xa89068, 1).lineBetween(lx - 6, pr.top, lx - 6, W + 6).lineBetween(lx + 6, pr.top, lx + 6, W + 6);
    for (let y = pr.top + 8; y < W + 4; y += 8) this.ladder.lineStyle(2, 0xc8b080, 1).lineBetween(lx - 6, y, lx + 6, y);
    this.objects.push(this.ladder);
    // 段（水からのジャンプ 47.5px で届く W−32 の高さ。そこから桟橋の上（W−64）へは 32px）
    const p = this.player;
    this.rung = scene.add.zone(lx, W - 32 + 4, 22, 8);
    scene.physics.add.existing(this.rung, true);
    this.rung.body.enable = false;
    this.colliders.push(scene.physics.add.collider(p, this.rung, null, () => p.body.velocity.y >= 0 && p.body.prev.y + p.body.height <= this.rung.body.top + 6));
    this.objects.push(this.rung);
  }

  // はじめて桟橋の上に立った：網を引き上げて、縄ばしごにして下ろす
  raiseNet() {
    this.netUp = true;
    const scene = this.scene;
    scene.tweens.add({ targets: this.net, alpha: 0, y: -24, duration: 600 });
    scene.tweens.add({ targets: this.ladder, alpha: 1, duration: 600, delay: 300 });
    this.rung.body.enable = true;
    Sound.play('rustle');
    scene.say?.({ kind: 'mechanism', pages: '桟橋の下の網を引き上げて、縄ばしごにして下ろした。\n……これで、下の水からも上がれる。鉄球も、桟橋の下を通れるようになった。' });
  }

  // ---------- 水門の穴（渦） ----------
  drawDrain() {
    const scene = this.scene;
    const D = this.drain;
    const cx = (D.x0 + D.x1) / 2;
    // 水の底の穴（暗い）と、水面の渦
    const hole = scene.add.graphics().setDepth(1.3);
    hole.fillStyle(0x050608, 1).fillEllipse(cx, D.floor + 2, D.x1 - D.x0, 10);
    hole.lineStyle(2, 0x4a4030, 1).strokeEllipse(cx, D.floor + 2, D.x1 - D.x0 + 4, 12);
    this.vortex = scene.add.graphics({ x: cx, y: this.water.top + 3 }).setDepth(10.65);
    this.vortexA = 0;
    this.drawVortex();
    // 渦のまわりから吸い込まれていく泡
    this.drainBubbles = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * Math.PI * 2, r: 10 + Math.random() * 30, g: scene.add.circle(0, 0, 1.5, 0xe8f4ff, 0.8).setDepth(10.65) }));
    this.objects.push(hole, this.vortex, ...this.drainBubbles.map((b) => b.g));
  }

  // 水面の渦：3本の腕のうずまき（上から見た渦を、平たくつぶして描く）
  drawVortex() {
    const g = this.vortex;
    g.clear();
    for (let k = 0; k < 3; k++) {
      g.lineStyle(2, 0xe8f4ff, 0.55 - k * 0.12);
      g.beginPath();
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const a = this.vortexA + k * 2.1 + t * Math.PI * 2.4;
        const r = 4 + t * 20;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r * 0.3);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.3);
      }
      g.strokePath();
    }
  }

  updateDrain(delta, player) {
    if (this.plugged) return;
    const D = this.drain;
    const cx = (D.x0 + D.x1) / 2;
    const dt = delta / 1000;
    // 渦は平たく回る（上下にはつぶれて見える）
    this.vortex.y = this.water.top + 3;
    this.vortexA += dt * 2.5;
    this.drawVortex();
    for (const b of this.drainBubbles) {
      b.a += dt * (1.5 + 30 / b.r);
      b.r -= dt * 14;
      if (b.r < 3) b.r = 30 + Math.random() * 10;
      b.g.setPosition(cx + Math.cos(b.a) * b.r, this.water.top + 3 + Math.sin(b.a) * b.r * 0.3);
    }
    // 音：穴に近いほど大きい
    const d = Math.hypot(player.x - cx, player.y - this.water.top);
    this.drainSound?.setLevel(Math.max(0, 1 - d / 520));
  }

  // 鉄球が穴の上に来た：沈んで栓になり、水位が上がり始める
  plug(b) {
    const s = b.sprite;
    const scene = this.scene;
    const D = this.drain;
    this.plugged = true;
    b.mode = 'plug';
    s.body.setVelocity(0, 0);
    s.body.enable = false;
    const cx = (D.x0 + D.x1) / 2;
    scene.tweens.add({ targets: s, x: cx, y: D.floor - 10, rotation: 3, duration: 1100, ease: 'Sine.easeIn' });
    scene.tweens.add({ targets: [this.vortex, ...this.drainBubbles.map((o) => o.g)], alpha: 0, duration: 900 });
    this.drainSound?.stop(1.2);
    this.drainSound = null;
    Sound.play('plug');
    scene.time.delayedCall(1100, () => {
      scene.cameras.main.shake(300, 0.004);
      this.splash(cx, this.water.top);
      this.riseFrom = this.water.top;
      this.riseAt = scene.time.now;
    });
  }

  // 水位が上がる（rise.ms かけて rise.rows 行）。水の絵と、プレイヤー・鉄球が浮く高さが一緒に上がる
  updateRise(time) {
    if (this.riseAt === undefined || this.riseDone) return;
    const P = this.cfg.rise;
    const k = Math.min(1, (time - this.riseAt) / P.ms);
    const top = this.riseFrom + (this.riseTo - this.riseFrom) * k;
    const w = this.water;
    w.top = top;
    w.body.setPosition(w.body.x, top);
    w.body.setSize(w.body.width, w.bottom - top);
    w.surface.setPosition(w.surface.x, top);
    if (k < 1) return;
    this.riseDone = true;
    // 歩道のいちばん下の段も水に沈むので、水の絵を広げる
    if (P.extendTo !== undefined) {
      this.baseX1 = this.baseX1 ?? w.x1;
      const x1 = this.toWorld(P.extendTo + 1, 0)[0];
      w.x1 = x1;
      w.body.setSize(x1 - w.x0, w.bottom - top);
      w.surface.setSize(x1 - w.x0, 2);
    }
    this.startWheel();
  }

  // ---------- 輪の水車 ----------
  makeWheel(W) {
    const scene = this.scene;
    ensureWheelTextures(scene);
    const [cx, cy] = this.toWorld(W.col, W.row);
    const R = W.radius * 16;
    const RIM = W.rim * 16;
    this.wheel = { cx, cy, R, RIM, period: W.period, turning: false };
    // 水車の絵：軸・腕・羽根（羽根の先は板の円より外。水が満ちると先が水に浸かる）。壁の中に入る所は壁の後ろに隠れる
    const g = scene.add.graphics({ x: cx, y: cy }).setDepth(-0.8);
    const arms = 8;
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2;
      g.lineStyle(4, 0x8a7a58, 0.9).lineBetween(Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a) * RIM, Math.sin(a) * RIM);
      g.fillStyle(0xa89868, 0.95).fillCircle(Math.cos(a) * (RIM - 10), Math.sin(a) * (RIM - 10), 9); // 羽根
    }
    g.lineStyle(3, 0xc8b574, 0.7).strokeCircle(0, 0, R);
    g.lineStyle(2, 0xc8b574, 0.4).strokeCircle(0, 0, RIM - 22);
    g.fillStyle(0xe8d9a0, 1).fillCircle(0, 0, 9);
    g.fillStyle(0x5a4a30, 1).fillCircle(0, 0, 4);
    this.wheel.g = g;
    this.objects.push(g);
    // ふちの板（月と同じ一方通行の足場）。止まっている間は畳まれていて乗れない
    const p = this.player;
    this.wheel.pads = Array.from({ length: W.pads }, (_, i) => {
      const m = new Moon(scene, { cx, cy, radius: R, period: W.period, clockwise: true, startAngle: Math.PI / 2 + (i / W.pads) * Math.PI * 2, texture: 'wheel-pad', body: { w: 40, h: 8, ox: 0, oy: 2 } });
      m.omega = 0;
      m.sprite.body.enable = false;
      m.sprite.setAlpha(0.25).setScale(0.5, 1); // 畳まれている
      this.colliders.push(m.addRider(p));
      return m;
    });
  }

  // 水位が上がっている（上がり始めてから、下がりきるまで）
  highWater() {
    return this.plugged || this.lowerAt !== undefined;
  }

  // 管の口が水に沈んでいるか
  mouthSubmerged() {
    return !!this.mouth && this.water.top < this.mouth.y + 6;
  }

  // 浜のレバー：栓を外す。栓の鉄球が穴から押し出されて浮き上がり、水位がゆっくり元に戻り、水車が止まる。
  // RoomFeatures から呼ばれ、メッセージのページを返す
  pullLever() {
    Sound.play('doorClose');
    this.scene.cameras.main.shake(200, 0.003);
    const plugBall = this.balls.find((b) => b.mode === 'plug');
    if (!plugBall || this.riseAt === undefined) return ['レバーを引いた。……水の底で、何かが動く音がした。\nけれど、何も起きない。'];
    const scene = this.scene;
    const D = this.drain;
    const s = plugBall.sprite;
    // 栓の鉄球：穴から押し出されて、穴のすぐ東に浮き上がる
    scene.tweens.killTweensOf(s);
    s.body.enable = true;
    s.setPosition(D.x1 + 18, this.water.top + FLOAT_DY);
    s.body.reset(s.x, s.y);
    s.rotation = 0;
    plugBall.mode = 'water';
    plugBall.vx = 0;
    this.splash(s.x, this.water.top);
    // 水位が下がる
    this.plugged = false;
    this.riseAt = undefined;
    this.riseDone = false;
    this.lowerFrom = this.water.top;
    this.lowerAt = scene.time.now;
    this.stopWheel();
    // 渦と音が戻る
    scene.tweens.add({ targets: [this.vortex, ...this.drainBubbles.map((o) => o.g)], alpha: 1, duration: 900 });
    this.drainSound = Sound.start('drainLoop');
    return ['レバーを引いた。\n……ごとん、と水の底で音がして、栓にしていた鉄球が浮き上がってきた。', '水が、また穴へ吸い込まれていく。'];
  }

  // 水位が元に戻る（rise.ms の半分で）。水の絵・プレイヤー・鉄球が一緒に下がる
  updateLower(time) {
    if (this.lowerAt === undefined) return;
    const P = this.cfg.rise;
    const k = Math.min(1, (time - this.lowerAt) / (P.ms / 2));
    const low = this.riseTo + P.rows * 16;
    const top = this.lowerFrom + (low - this.lowerFrom) * k;
    const w = this.water;
    w.top = top;
    if (P.extendTo !== undefined && this.baseX1 !== undefined) {
      w.x1 = this.baseX1;
      w.surface.setSize(this.baseX1 - w.x0, 2);
    }
    w.body.setPosition(w.body.x, top);
    w.body.setSize(w.x1 - w.x0, w.bottom - top);
    w.surface.setPosition(w.surface.x, top);
    if (k >= 1) this.lowerAt = undefined;
  }

  stopWheel() {
    const W = this.wheel;
    if (!W || !W.turning) return;
    W.turning = false;
    Sound.play('wheelStart');
    for (const m of W.pads) {
      m.omega = 0;
      m.sprite.body.enable = false;
      this.scene.tweens.add({ targets: m.sprite, alpha: 0.25, scaleX: 0.5, duration: 500 });
    }
  }

  // 管の口が水に沈んでいるあいだ、口からごぼごぼと泡が出る（気づける合図）
  updateMouthBubbles(time) {
    if (!this.mouth || !this.mouthSubmerged() || time < (this.nextMouthBubble ?? 0)) return;
    this.nextMouthBubble = time + 160 + Math.random() * 220;
    const { x, y } = this.mouth;
    const b = this.scene.add.circle(x - 10 + Math.random() * 8, y, 1.5 + Math.random() * 2, 0xe8f4ff, 0.8).setDepth(10.7);
    this.objects.push(b);
    this.scene.tweens.add({ targets: b, y: this.water.top - 2, x: b.x + (Math.random() - 0.5) * 10, alpha: 0.2, duration: 500 + Math.random() * 400, onComplete: () => b.destroy() });
    if (time > (this.nextGurgle ?? 0)) {
      this.nextGurgle = time + 1800;
      Sound.play('splash');
    }
  }

  startWheel() {
    const W = this.wheel;
    if (!W || W.turning) return;
    W.turning = true;
    const scene = this.scene;
    Sound.play('wheelStart');
    scene.cameras.main.shake(400, 0.003);
    for (const m of W.pads) {
      m.omega = (Math.PI * 2) / W.period; // 時計回り：左側を上へ運ばれる
      m.sprite.body.enable = true;
      scene.tweens.add({ targets: m.sprite, alpha: 1, scaleX: 1, duration: 600, ease: 'Back.easeOut' });
    }
    this.splash(W.cx, this.water.top);
  }

  updateWheel(time, delta, player) {
    const W = this.wheel;
    for (const m of W.pads) m.update(time, delta, player);
    W.g.rotation = W.pads[0].angle - Math.PI / 2;
  }

  makeBall(x, i) {
    const scene = this.scene;
    const p = this.player;
    const s = scene.physics.add.sprite(x, this.water.top + FLOAT_DY, 'ironball').setDepth(10.2).setImmovable(true);
    s.body.setAllowGravity(false);
    s.body.setSize(22, 8).setOffset(3, 1);
    // 上からだけ乗れる（月と同じ一方通行）
    this.colliders.push(scene.physics.add.collider(p, s, null, () => p.body.velocity.y >= s.body.velocity.y - 1 && p.body.prev.y + p.body.height <= s.body.prev.y + 6));
    this.objects.push(s);
    return { sprite: s, mode: 'water', vx: 0, vy: 0, phase: i * 1.7, pushedAt: -9999 };
  }

  // 歩道の上面の y（x の所。折れ線で近似）
  beltY(x) {
    const pts = this.belt.pts;
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [xa, ya] = pts[i - 1];
      const [xb, yb] = pts[i];
      if (x <= xb) return ya + ((yb - ya) * (x - xa)) / Math.max(1, xb - xa);
    }
    return pts[pts.length - 1][1];
  }

  // 休み場（坂の途中の平らな所）の上か
  onRest(x) {
    const r = this.belt.rest;
    return x >= r.x0 && x <= r.x1;
  }

  // 西の水たまり（桟橋より西）にいるか
  inWestBasin(x) {
    return !!this.pier && x < (this.pier.west + this.pier.east) / 2; // 桟橋の真ん中より西（押した直後に少し桟橋の下へ入っても、西のまま）
  }

  // 横から押されたか：プレイヤーが鉄球の横から、鉄球のほうへ動いていたら、押した向き（-1 / 1）。押していなければ 0
  pushDir(b, player) {
    const s = b.sprite;
    const pb = player.body;
    const dx = s.x - player.x;
    const side = Math.abs(dx) < 19 && Math.abs(pb.center.y - s.y) < 18 && pb.bottom > s.body.top + 3; // 上に乗っているときは押さない
    // 自分で歩いている向き（歩道に運ばれているだけのときは押していない。小さな速さの差は数えない）
    const rel = pb.velocity.x - (player.conveyX ?? 0);
    const dir = Math.abs(rel) > 40 ? Math.sign(rel) : 0;
    return side && dir && Math.sign(dx) === dir ? dir : 0;
  }

  // ---------- 水の上の鉄球 ----------
  updateWaterBall(b, time, delta, player, paused) {
    const s = b.sprite;
    const dt = delta / 1000;
    // 上下に揺れる（速度で動かして、乗っている人も一緒に動くように）
    const pr = this.pier;
    // 水位が上がって桟橋の上面が水面の高さまで来たら、桟橋の上では鉄球は桟橋の上面に乗って転がる
    const onPierTop = pr && this.water.top <= pr.top + 4 && s.x > pr.west - 6 && s.x < pr.topEast + 6;
    const ty = onPierTop ? pr.top - R : this.water.top + FLOAT_DY + Math.sin(time / 600 + b.phase) * 3;
    s.body.setVelocityY((ty - s.y) * 10);
    if (paused) {
      s.body.setVelocityX(0);
      return;
    }
    const dir = this.pushDir(b, player);
    if (dir) {
      b.vx = dir * PUSH_V;
      s.x = player.x + dir * 19; // 体の前に押し出す（すり抜けない）
      b.pushedAt = time;
      b.lastDir = dir;
    }
    b.vx *= Math.pow(0.15, dt);
    if (Math.abs(b.vx) < 3) b.vx = 0;

    // 桟橋の下で止まりかけた鉄球は、最後に押された向きへ、水の流れでゆっくり抜ける（どちらからも届かない所に残さない）
    const under = pr && !onPierTop && s.x > pr.west - WALL_GAP && s.x < pr.east + WALL_GAP;
    if (under && this.netUp && Math.abs(b.vx) < DRIFT_V) b.vx = (b.lastDir ?? -1) * DRIFT_V;

    // 止まる所：水の端、ほかの鉄球。網があるうちは、桟橋の下を通れない（西の鉄球は西に、東の鉄球は東に）
    let lo = this.lo;
    let hi = this.hi;
    if (pr && !this.netUp && !onPierTop) {
      if (this.inWestBasin(s.x)) hi = Math.min(hi, pr.west - WALL_GAP);
      else lo = Math.max(lo, pr.east + WALL_GAP);
    }
    for (const o of this.balls) {
      if (o === b || o.mode !== 'water') continue;
      if (o.sprite.x < s.x) lo = Math.max(lo, o.sprite.x + BALL_GAP);
      else hi = Math.min(hi, o.sprite.x - BALL_GAP);
    }
    // 水門の穴の上に来た：沈んで栓になる（1つだけ）
    const D = this.drain;
    if (D && !this.plugged && s.x > D.x0 && s.x < D.x1) {
      this.plug(b);
      return;
    }
    // 東の端（歩道の下の端）まで押された：歩道に乗る（水位が高いあいだは、歩道の下の端が沈んでいて乗れない）
    if (this.belt && !this.highWater() && b.vx > 0 && s.x >= this.hi - 1 && hi === this.hi) {
      this.toBelt(b, this.belt.x0 + 2);
      return;
    }
    if (s.x <= lo && b.vx < 0) b.vx = 0;
    if (s.x >= hi && b.vx > 0) b.vx = 0;
    s.x = Math.max(lo, Math.min(hi, s.x));
    s.body.setVelocityX(b.vx);
  }

  toBelt(b, x) {
    b.mode = 'belt';
    b.vx = 0;
    b.back = 0;
    b.boostUntil = 0;
    b.sprite.x = x;
    b.sprite.y = this.beltY(x) - R;
    Sound.play('land');
  }

  // ---------- 歩道の上の鉄球：上へ運ばれる（歩道は鉄球が乗っているあいだだけ動く） ----------
  updateBeltBall(b, time, delta, player, paused) {
    const s = b.sprite;
    const B = this.belt;
    const dt = delta / 1000;
    if (paused) {
      s.body.setVelocity(0, 0);
      return;
    }
    // 後ろから押すと速く、離すとゆっくり
    const push = this.pushDir(b, player);
    if (push > 0) {
      b.boostUntil = time + 150;
      s.x = Math.max(s.x, player.x + 19);
    }
    const boosted = time < b.boostUntil;
    // 上の端に着いた：平らな所へ転がり出る。歩道はプレイヤーが降りるまで（破片なしで）動き続ける（coast）
    if (s.x >= B.x1 - R && this.flat) {
      this.toLand(b, this.flat.x0 + R);
      this.coast = true;
      // 流れている破片は、鉄球が上の端に着いたところで砕けて消える（あとは破片なしで登りきれる）
      for (const d of this.debris) if (!d.done) this.breakDebris(d);
      for (const wn of this.warns) wn.glint.destroy();
      this.warns = [];
      return;
    }
    const forward = boosted ? B.fast : B.slow;
    // 大きい破片に押し戻された分（back）は少しずつ戻る
    const vx = forward + b.back;
    b.back *= Math.pow(0.05, dt);
    b.speed = forward; // 歩道の速さ（プレイヤーも同じ速さで運ばれる）
    const ty = this.beltY(s.x + vx * dt) - R;
    s.body.setVelocity(vx, (ty - s.y) * 14);
    s.rotation += (vx / R) * dt;
    // 押していないときに押し戻されても、下の端で踏みとどまる（落ちるのは、押している最中にはじき飛ばされたときだけ）
    if (s.x < B.x0 + 2 && vx < 0) {
      s.x = B.x0 + 2;
      b.back = 0;
    }
  }

  // はじき飛ばされた鉄球：坂を転げ落ちて、水に戻る
  updateRollBall(b, delta) {
    const s = b.sprite;
    const B = this.belt;
    const dt = delta / 1000;
    const vx = -260;
    const ty = this.beltY(s.x + vx * dt) - R;
    s.body.setVelocity(vx, (ty - s.y) * 14);
    s.rotation += (vx / R) * dt;
    if (s.x < B.x0 - 2) this.toFall(b, -60, -60);
  }

  // 平らな所に置く。平らな所に置けるのは1つだけ：先にあった鉄球は押されて格子のほうへ転がる
  toLand(b, x) {
    for (const o of this.balls) if (o !== b && o.mode === 'land') o.vx = 160;
    b.mode = 'land';
    b.vx = 0;
    b.sprite.x = x;
    Sound.play('land');
  }

  // ---------- 平らな所の鉄球：押せる。格子に押すと管へ ----------
  updateLandBall(b, time, delta, player, paused) {
    const s = b.sprite;
    const F = this.flat;
    const dt = delta / 1000;
    const ty = F.y - R;
    if (paused) {
      s.body.setVelocity(0, (ty - s.y) * 12);
      return;
    }
    const dir = this.pushDir(b, player);
    if (dir) {
      b.vx = dir * PUSH_V;
      s.x = player.x + dir * 19;
    }
    b.vx *= Math.pow(b.vx > PUSH_V ? 0.4 : 0.02, dt); // 地面の上はすぐ止まる（押し出されて転がるときは、格子まで転がる）
    if (Math.abs(b.vx) < 3) b.vx = 0;
    s.rotation += (b.vx / R) * dt;
    // 西へ押すと歩道に戻る（また上へ運ばれる）
    if (s.x < F.x0) {
      this.toBelt(b, F.x0 - 4);
      return;
    }
    // 格子の上：管に落ちる。管の口が水に沈んでいるときは入らない（格子の上で止まる）
    const G = this.grate;
    if (G && s.x > G.x0 + 4 && s.x < G.x1 - 4) {
      if (!this.mouthSubmerged()) {
        this.toPipe(b, time);
        return;
      }
      if (b.vx !== 0 || dir) {
        b.vx = 0;
        if (time > (this.mouthMsgAt ?? 0)) {
          this.mouthMsgAt = time + 4000;
          Sound.play('splash');
          this.scene.say?.({ kind: 'mechanism', pages: '鉄球は格子にはまったが、管の中へ落ちていかない。\n……管の口が、水に沈んでいるようだ。' });
        }
      }
    }
    const hi = F.x1 - WALL_GAP;
    if (s.x >= hi && b.vx > 0) b.vx = 0;
    s.x = Math.min(hi, s.x);
    s.body.setVelocity(b.vx, (ty - s.y) * 12);
  }

  toPipe(b, time) {
    const s = b.sprite;
    b.mode = 'pipe';
    b.until = time + 1400;
    s.body.setVelocity(0, 0);
    s.body.enable = false;
    Sound.play('fall');
    this.scene.tweens.add({ targets: s, y: s.y + 20, alpha: 0, duration: 250 });
  }

  updatePipeBall(b, time) {
    if (time < b.until) return;
    const s = b.sprite;
    this.scene.tweens.killTweensOf(s);
    s.setAlpha(1).setPosition(this.mouth.x, this.mouth.y);
    s.body.enable = true;
    s.body.reset(this.mouth.x, this.mouth.y);
    Sound.play('pop');
    this.toFall(b, -70, -40);
  }

  toFall(b, vx, vy) {
    b.mode = 'fall';
    b.vx = vx;
    b.vy = vy;
  }

  updateFallBall(b, delta) {
    const s = b.sprite;
    const dt = delta / 1000;
    b.vy += GRAVITY * dt;
    s.body.setVelocity(b.vx, b.vy);
    const top = this.water.top + FLOAT_DY;
    if (s.y >= top && b.vy > 0) {
      s.y = top;
      s.x = Math.max(this.lo, Math.min(this.hi - 2, s.x));
      b.mode = 'water';
      b.vx = 0;
      b.vy = 0;
      s.rotation = 0;
      this.splash(s.x, this.water.top);
      Sound.play('splash');
    }
  }

  // ---------- 輪の破片（歩道の上の端から、下の端へ流れ落ちてくる） ----------
  updateDebris(time, delta, player, paused) {
    const C = this.debrisCfg;
    const B = this.belt;
    const scene = this.scene;
    const dt = delta / 1000;
    // 歩道が動いているあいだだけ、上の端から破片が流れ落ちてくる
    if (!paused && this.beltRiding && time > this.nextDebris) {
      this.nextDebris = time + C.interval[0] + Math.random() * (C.interval[1] - C.interval[0]);
      const kind = Math.random() < C.bigChance ? 'big' : 'small';
      // 予告：流れてくる奥（歩道の上の端）に、先にきらめく光。大きい破片は赤く大きくきらめく（押すのをやめる合図）
      const gx = B.x1 - 8;
      const big = kind === 'big';
      const glint = scene.add.star(gx, this.beltY(gx) - 16, 4, big ? 5 : 3, big ? 15 : 9, big ? 0xff8a50 : 0xfff8d8, 0.95).setDepth(9);
      scene.tweens.add({ targets: glint, scale: { from: 0.4, to: 1.4 }, angle: 90, alpha: { from: 1, to: 0.3 }, duration: 220, yoyo: true, repeat: Math.ceil(C.warn / 440) });
      this.objects.push(glint);
      this.warns.push({ at: time + C.warn, kind, glint });
    }
    for (const wn of this.warns) {
      if (time < wn.at) continue;
      wn.done = true;
      scene.tweens.killTweensOf(wn.glint);
      wn.glint.destroy();
      this.spawnDebris(wn.kind);
    }
    this.warns = this.warns.filter((wn) => !wn.done);

    for (const d of this.debris) {
      if (paused) continue;
      d.x -= C.speed * dt;
      const sz = DEBRIS[d.kind];
      // 休み場の上は、ぴょんと跳び越えていく（休み場には破片が来ない）
      const r = B.rest;
      const hop = d.x > r.x0 - 8 && d.x < r.x1 + 8 ? Math.sin((Math.PI * (r.x1 + 8 - d.x)) / (r.x1 - r.x0 + 16)) * REST_HOP : 0;
      const y = this.beltY(d.x) - sz.h / 2 - hop;
      d.g.setPosition(d.x, y);
      d.g.rotation -= (d.kind === 'small' ? 6 : 3) * dt;
      if (hop > 20) continue; // 跳んでいる間は、何にも当たらない
      // 歩道の上の鉄球に当たった：小さい破片は砕ける。大きい破片は鉄球を押し戻す。
      // 押している最中（速いとき）に大きい破片がぶつかると、はじき飛ばされて坂を転げ落ちる
      const shield = this.balls.find((b) => b.mode === 'belt' && Math.abs(b.sprite.x - d.x) < R + sz.w / 2 && y + sz.h / 2 > b.sprite.y - R && y - sz.h / 2 < b.sprite.y + R);
      if (shield) {
        if (d.kind === 'big') {
          scene.cameras.main.shake(160, 0.004);
          if (this.scene.time.now < shield.boostUntil) {
            shield.mode = 'roll';
            Sound.play('thud');
          } else {
            shield.back = -C.bigPush;
            // すぐ後ろにいるプレイヤーも一緒に押し戻される（鉄球の前に出てしまわないように）
            const dxp = shield.sprite.x - player.x;
            if (dxp > 0 && dxp < 48) player.knock?.(-C.bigPush * 1.2, -60, 260);
          }
        }
        Sound.play('rockHit');
        this.breakDebris(d);
        continue;
      }
      // プレイヤーに当たった：攻撃（弾かれて点滅）
      const b = player.body;
      if (!d.hit && b.right > d.x - sz.w / 2 + 2 && b.left < d.x + sz.w / 2 - 2 && b.bottom > y - sz.h / 2 + 2 && b.top < y + sz.h / 2 - 2) {
        d.hit = true;
        this.onHit(d.x + 20);
      }
      // 歩道の下の端まで落ちた：水に落ちて消える
      if (d.x < B.x0 - 6) {
        this.splash(d.x, this.water.top);
        d.done = true;
        d.g.destroy();
      }
    }
    this.debris = this.debris.filter((d) => !d.done);
  }

  spawnDebris(kind) {
    const scene = this.scene;
    const B = this.belt;
    const x = B.x1 - 8;
    const g = scene.add.graphics({ x, y: this.beltY(x) }).setDepth(9);
    if (kind === 'small') {
      g.fillStyle(0xd8e8f4).fillPoints([{ x: -7, y: 2 }, { x: -3, y: -5 }, { x: 5, y: -4 }, { x: 7, y: 3 }, { x: 0, y: 5 }], true);
      g.fillStyle(0xffffff, 0.8).fillRect(-3, -3, 3, 2);
    } else {
      g.fillStyle(0x8a8070).fillPoints([{ x: -13, y: 4 }, { x: -8, y: -11 }, { x: 5, y: -12 }, { x: 13, y: -2 }, { x: 9, y: 12 }, { x: -7, y: 11 }], true);
      g.fillStyle(0xcfe4f0, 0.9).fillPoints([{ x: -5, y: -8 }, { x: 4, y: -9 }, { x: 7, y: -2 }, { x: -2, y: 0 }], true);
    }
    this.objects.push(g);
    this.debris.push({ kind, g, x, ph: Math.random() * 6 });
  }

  breakDebris(d) {
    sparkle(this.scene, d.x, d.g.y, { count: 6, color: 0xe8e4d8, depth: 9 });
    d.done = true;
    d.g.destroy();
  }

  // 歩道の流れ（上へ動く印）、平らな所の格子、管の口
  drawBeltParts() {
    const scene = this.scene;
    this.beltMarks = scene.add.graphics().setDepth(1.2);
    this.objects.push(this.beltMarks);
    const g = scene.add.graphics().setDepth(1.1);
    if (this.grate) {
      const { x0, x1 } = this.grate;
      const y = this.flat.y;
      g.fillStyle(0x1a1610, 1).fillRect(x0, y, x1 - x0, 6);
      g.fillStyle(0xa89868, 1);
      for (let x = x0 + 2; x < x1; x += 6) g.fillRect(x, y, 2, 6);
      g.fillStyle(0xc8b574, 1).fillRect(x0, y, x1 - x0, 2);
    }
    if (this.mouth) {
      const { x, y } = this.mouth;
      g.fillStyle(0x6a5a40, 1).fillRect(x - 6, y - 14, 22, 28);
      g.fillStyle(0x1a1610, 1).fillCircle(x - 6, y, 11);
      g.lineStyle(2, 0xa89868, 1).strokeCircle(x - 6, y, 12);
    }
    this.objects.push(g);
  }

  drawBeltMarks(time) {
    const B = this.belt;
    const g = this.beltMarks;
    g.clear();
    this.beltOff = ((this.beltOff ?? 0) + this.beltSpeed * (this.lastDelta ?? 16) / 1000) % 32;
    const off = this.beltOff;
    g.fillStyle(0xf4ecc8, this.beltSpeed > 0 ? 0.7 : 0.25);
    for (let x = B.x0 + off; x < B.x1; x += 32) {
      const y = this.beltY(x);
      g.fillTriangle(x - 3, y - 5, x - 3, y - 1, x + 3, y - 3);
    }
  }

  update(time, delta, player, paused) {
    // はじめて桟橋の上に立った：網を引き上げて縄ばしごにする
    const pr = this.pier;
    if (pr && !this.netUp && !paused && player.body.blocked.down && Math.abs(player.body.bottom - pr.top) < 3 && player.x > pr.west && player.x < pr.topEast) this.raiseNet();
    this.lastDelta = delta;
    // 先に、歩道の上のプレイヤーの運ばれる速さを決める（鉄球を押しているかは、この速さとの差で見るので）
    if (this.belt) this.updateBeltPlayer(time, player);
    for (const b of this.balls) {
      if (b.mode === 'water') this.updateWaterBall(b, time, delta, player, paused);
      else if (b.mode === 'belt') this.updateBeltBall(b, time, delta, player, paused);
      else if (b.mode === 'roll') this.updateRollBall(b, delta);
      else if (b.mode === 'land') this.updateLandBall(b, time, delta, player, paused);
      else if (b.mode === 'pipe') this.updatePipeBall(b, time);
      else if (b.mode === 'fall') this.updateFallBall(b, delta);
    }
    if (this.belt) this.drawBeltMarks(time);
    if (this.drain) this.updateDrain(delta, player);
    this.updateRise(time);
    this.updateLower(time);
    this.updateMouthBubbles(time);
    if (this.wheel) this.updateWheel(time, delta, player);
    if (this.belt && this.debrisCfg) this.updateDebris(time, delta, player, paused);
  }

  // 歩道の上のプレイヤー：歩道が動いていれば鉄球と同じ速さで運ばれる。止まっていれば、坂の上では滑り落ちる
  // （跳べない。休み場の上は平らなので滑らない）。だから鉄球がないと、歩いても跳んでも坂は登れない
  updateBeltPlayer(time, player) {
    const B = this.belt;
    const riding = this.balls.filter((b) => b.mode === 'belt');
    this.beltRiding = riding.length > 0;
    this.beltSpeed = riding.length ? Math.max(...riding.map((b) => b.speed ?? B.slow)) : this.coast ? B.slow : 0;
    const pb = player.body;
    // coast：鉄球が上の端に着いたあと、プレイヤーが歩道から降りる（地面に立つ・水に入る）まで歩道を動かしておく
    const offBelt = player.x < B.x0 || player.x > B.x1 || !!player.water;
    if (this.coast && offBelt && (pb.blocked.down || player.water)) this.coast = false;
    if (!pb.blocked.down || player.x < B.x0 || player.x > B.x1) return;
    // 体の下の両はしを見る（段の角に立っていても、坂の上にいるとわかるように）
    const onRing = [pb.left - 1, pb.center.x, pb.right + 1].some((x) => this.layer.getTileAtWorldXY(x, pb.bottom + 4)?.index === T.RING);
    if (!onRing) {
      if (this.coast && pb.blocked.down) this.coast = false; // 歩道でない地面（平らな所など）に立った
      return;
    }
    // 鉄球より少しだけ遅く運ぶ（段を登るたびに少し前へ出るので、立っているだけで鉄球の前に出てしまわないように）
    if (this.beltSpeed > 0) player.conveyX = Math.max(0, this.beltSpeed - 8);
    else if (!this.onRest(player.x)) {
      player.conveyX = -B.slip;
      player.slipUntil = time + 160;
    } else player.conveyX = 0;
  }

  splash(x, y) {
    sparkle(this.scene, x, y, { count: 8, color: 0xc8e4ff, depth: 10.7 });
  }

  // ミスのあと：流れている破片を消す
  reset() {
    for (const d of this.debris) d.g.destroy();
    this.debris = [];
    for (const wn of this.warns) wn.glint.destroy();
    this.warns = [];
    this.nextDebris = this.scene.time.now + 1500;
  }

  destroy() {
    this.reset();
    this.drainSound?.stop(0.3);
    this.drainSound = null;
    for (const m of this.wheel?.pads ?? []) m.destroy();
  }
}

function ensureWheelTextures(scene) {
  if (scene.textures.exists('wheel-pad')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xc8b574).fillRect(0, 2, 40, 8);
  g.fillStyle(0xf4ecc8).fillRect(0, 2, 40, 2);
  g.fillStyle(0x8a7a48).fillRect(0, 9, 40, 1);
  g.generateTexture('wheel-pad', 40, 12);
  g.destroy();
}
