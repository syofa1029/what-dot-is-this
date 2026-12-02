import Phaser from 'phaser';
import { TILE } from '../config/planets.js';
import { PAD, T } from '../systems/CircleMap.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { dust } from '../systems/Feel.js';
import { uranusProgress } from './SnowMountain.js';
import { displayOrbName } from '../config/planets.js';

// 傾いた部屋（天王星）の、下半分の「深い氷の底」（uranus2.md、DESIGN.md「天王星」の「深い氷の底」）。stage.deep を読む。
//
// 流れ（obs.uranus.deep：なし → 'fell' → 'down' → 'done'）
//   崖の上   玉は台座から伸びた細い氷の柱の先、頭より上（ジャンプでは届かない）に浮かぶ。真下で↑（調べる）→「手を伸ばす／やめる」→
//            寄って、ゆっくり手を伸ばす → 風の予兆 → 玉がさらわれ、カメラが追う → 裂け目の闇へ落ちていくのを見届ける → 戻る。
//            玉があった所に小さな薄い黒い跡が一瞬残る（操作は止める。約9秒。orbFalls。uranus-orb3.md。
//            答えの場面のさりげない伏線：DESIGN.md「天王星」）→ 'fell'
//            裂け目のふちには、下から冷たい風が吹き上がって雪が舞う。ふちに立つと、カメラが少し下へ寄る。自分で飛び込むまで、どこへでも戻れる
//   飛び込む  クレバスに落ちると（'fell' のあいだは、岸へ戻されるかわりに）暗転して、深い層の区間5の上へ落ちる → 'down'
//   区間5    降ってくる結晶と、吹き上げ（下へ）。区間6：いちばん底（静か。玉）。区間7：玉を取ると、底から白い凍りの前線がせり上がる（上へ逃げる）
//   出口     区間7の上の端の出口の段に着くと、氷の壁が割れて、崖の上へ出る（一方通行）。裂け目の口は凍ってふさがる → 'done'
//
// 下の層の決まり
//   吹き上げ：吹雪と同じ周期（SnowMountain.weatherAt）。風よけは「頭の上をおおう物」（頭の上 SHELTER_ROWS 行以内の岩・張り出し・刺さった結晶）。
//             さらされると凍り（0.5秒）、凍った体は上へ押し上げられ、上に何かある所で止まる。吹き上げが終わると氷が割れて、その場に落ちる
//   結晶：天井の決まった場所から、決まった周期で降ってくる（落ちる前に天井がきらっと光る。0.6秒）。当たると弾かれる（死なない）。
//         落ちた結晶は床に刺さって5秒間足場になる（細い。上に乗れる。風よけにもなる）。そのあと砕ける。薄氷の上に落ちると、薄氷が割れる
//   氷のトゲ：触れると弾かれる（死なない）
//   凍りの前線（区間7）：触れると凍って、区間7の入口へ戻される（死なない）。前線も下へ戻る
const SHELTER_ROWS = 6; // 頭の上、これだけの行のうちに何かあれば、吹き上げの風よけ
const FREEZE_MS = 500;
const UP_SPEED = 150; // 凍った体が押し上げられる速さ（px/秒）
const CRYSTAL_H = 4; // 刺さった結晶の高さ（行）
const CRYSTAL_WARN = 600; // 天井がきらっと光る（予告）
const CRYSTAL_FALL = 560; // 落ちる速さ（px/秒）
const CRYSTAL_LIFE = 5000; // 刺さってから砕けるまで
const ZOOM = { s5: 0.85, s6: 1, s7: 1 }; // 区間ごとのカメラの倍率（ゆっくり切り替える）
// 玉の高さ：台座の上の面からこれだけ上（uranus3.md：崖の上の右寄り、頭の上が広くあいた所に移して、少し下げた）。
// 跳べば届く高さだが、手を伸ばす場面のあとまでは取れない（room.orbLocked）
const ORB_RISE = 44;
const REACH_X = 30; // 玉の真下（左右これ以内）で↑を押すと、選ぶメッセージが出る
const SKIP_HOLD_MS = 700; // 2回目以降、Enter をこれだけ押し続けると場面を飛ばす

export class DeepIce {
  constructor(scene, { cfg, toWorld, layer, player, snow, objects, colliders, pedestal }) {
    this.scene = scene;
    this.cfg = cfg;
    this.toWorld = toWorld;
    this.layer = layer;
    this.snow = snow;
    this.objects = objects;
    this.player = player;
    const W = (c, r) => toWorld(c, r);
    this.W = W;
    this.topY = W(0, cfg.ceiling)[1]; // ここより下（足）が深い層
    const rectW = (a) => ({ x0: W(a.col0, 0)[0], x1: W(a.col1 + 1, 0)[0], y0: W(0, a.row0)[1], y1: W(0, a.row1 + 1)[1] });
    this.areas = { s5: rectW(cfg.s5), s6: rectW(cfg.s6), s7: rectW(cfg.s7) };
    const cv = cfg.crevasse;
    this.crevasse = { x0: W(cv.col0, 0)[0], x1: W(cv.col1 + 1, 0)[0], y: W(0, cv.row)[1] };
    this.exitZone = rectW({ col0: cfg.exit.col0, col1: cfg.exit.col1, row0: cfg.exit.row - 1, row1: cfg.exit.row - 1 });

    this.g = scene.add.graphics().setDepth(9.4); // 吹き上げの雪・裂け目の口の暗がり
    this.crystalG = scene.add.graphics().setDepth(9.6); // 結晶・予告のきらめき・トゲ・出口の氷の壁
    this.iceG = scene.add.graphics().setDepth(10.6); // 体を包む氷
    this.frontG = scene.add.graphics().setDepth(10.7); // 凍りの前線
    this.glowG = scene.add.graphics().setDepth(-1); // いちばん底の、ほのかに暖かい光
    objects.push(this.g, this.crystalG, this.iceG, this.frontG, this.glowG);
    // 崖の上の玉：台座から伸びる細い氷の柱と、玉のまわりの光（まわりの雪がうっすら照らされる）
    this.pedestal = pedestal;
    this.pillarG = scene.add.graphics().setDepth(9.3); // プレイヤーより奥
    this.haloG = scene.add.graphics().setDepth(10.9); // 玉（11）のすぐ下
    objects.push(this.pillarG, this.haloG);
    this.drawPillar();

    // 結晶（決まった場所・決まった周期）。刺さったら、薄い当たり判定の足場になる（上に乗れる）
    this.crystals = cfg.crystals.map((c, i) => {
      const [x] = W(c.col + 0.5, 0);
      const [, floorY] = W(0, c.row);
      const [, ceilY] = W(0, c.ceil ?? cfg.top);
      const zone = scene.add.zone(x, floorY - (CRYSTAL_H * TILE) / 2, 12, CRYSTAL_H * TILE);
      scene.physics.add.existing(zone, true);
      zone.body.enable = false;
      colliders.push(scene.physics.add.collider(player, zone));
      objects.push(zone);
      return { ...c, i, x, floorY, ceilY, zone, state: 'wait', y: ceilY, hitDone: false, lastCycle: -1 };
    });
    this.spikes = (cfg.spikes ?? []).map((s) => ({ ...rectW(s), face: s.face }));
    this.drawStatic();

    this.updraft = Sound.start('updraft');
    this.upLevel = 0;
    this.exposure = 0;
    this.frozen = false;
    this.front = null; // 区間7の凍りの前線 { y, startAt }
    this.peek = 0;
    this.nextCreak = 0;
    this.busy = false;
    this.zoomK = null;
    this.lastPhase = 'calm';
    this.clock = null; // 結晶の周期の基準（最初の update の time。update の time と同じ時計を使う）
    this.now = 0;

    if (this.state === 'done') this.seal(true);
  }

  get state() {
    return uranusProgress().deep ?? null;
  }

  setState(v) {
    GameState.set({ obs: { ...(GameState.data.obs ?? {}), uranus: { ...uranusProgress(), deep: v } } });
  }

  // 崖の上の玉は、まだ裂け目へ落ちていないあいだは取れない（跳べば届く高さなので。uranus3.md）
  get orbLocked() {
    return !this.state;
  }

  inDeep(p) {
    return p.body.bottom > this.topY;
  }

  areaOf(p) {
    const x = p.x;
    const y = p.body.bottom - 2;
    for (const [k, a] of Object.entries(this.areas)) if (x >= a.x0 && x < a.x1 && y >= a.y0 && y < a.y1) return k;
    return null;
  }

  // ---------- 見た目（動かない物） ----------
  drawStatic() {
    const g = this.glowG.setDepth(0.3); // 暗さ（0.25）より上：岩のすき間から漏れる光は、暗くしても見える
    // いちばん底の、ほのかに暖かい光：奥（右の壁）の縦のすき間から漏れている。すき間のまわりの床と壁を、段々に暖かい色で照らす
    const [wx, wy] = this.W(this.cfg.warm.col, this.cfg.warm.row);
    for (let k = 0; k < 3; k++) {
      const a = [0.06, 0.1, 0.16][k];
      const w = [96, 60, 30][k];
      const h = [64, 44, 28][k];
      g.fillStyle(0xffa860, a).fillRect(wx - w, wy - h, w, h);
    }
    g.fillStyle(0xffd8a0, 0.9).fillRect(wx - 2, wy - 40, 2, 40); // すき間
    g.fillStyle(0xffb878, 0.6).fillRect(wx - 4, wy - 34, 2, 28).fillRect(wx - 60, wy - 2, 58, 2); // 床に落ちる光
  }

  // Atmosphere が集める光源（画面に見えている物）
  lights(view) {
    const out = [];
    const on = (x, y, m) => x > view.x - m && x < view.right + m && y > view.y - m && y < view.bottom + m;
    for (const c of this.crystals) {
      if (c.state === 'warn' && on(c.x, c.ceilY, 60)) out.push({ x: c.x, y: c.ceilY + 6, r: 48, s: 0.7 });
      if ((c.state === 'fall' || c.state === 'stuck') && on(c.x, c.y, 80)) out.push({ x: c.x, y: c.y - 30, r: 64, s: 0.7 });
    }
    for (const s of this.spikes) if (on((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, 80)) out.push({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2, r: 48, s: 0.45 });
    const [wx, wy] = this.W(this.cfg.warm.col, this.cfg.warm.row);
    if (on(wx, wy, 200)) out.push({ x: wx - 20, y: wy - 24, r: 120, s: 0.7 });
    if (this.front && on(this.player.x, this.front.y, 300)) out.push({ x: this.player.x, y: this.front.y, r: 120, s: 0.45 });
    return out;
  }

  // ---------- 毎フレーム ----------
  update(time, delta, p, paused) {
    this.now = time;
    this.clock ??= time;
    const dt = Math.min(delta, 50) / 1000;
    const st = this.state;
    const deep = this.inDeep(p);
    // 深い層にいてよいのは、裂け目に飛び込んだあと（'down'）だけ。玉が裂け目へ飛ばされる前（区間7の出口が開かない）や、
    // 出口を抜けたあと（裂け目の口が凍っている）に、すり抜けなどで深い層へ入ってしまったら、すぐ雪山のいちばん近い区間の入口へ戻す
    // （その区間の仕掛けも戻す。深い層に閉じこめられないように）
    if (deep && st !== 'down' && !this.busy && !paused) {
      this.snow?.rescueToMountain(p);
      return;
    }
    this.placeOrb();
    if (!st && !this.busy) this.drawHalo(this.scene.room?.orb, 1);
    else if (!this.busy) this.haloG.clear();
    // 崖の上：玉の真下で↑を押すと選べる（RoomFeatures.nearbyAction → orbAction）
    // 裂け目のふち：下の暗がり・吹き上がる雪・カメラが少し下へ
    this.drawCrevasse(time, st, p);
    // 深い層
    const w = this.snow?.weatherAt(time) ?? { phase: 'calm', k: 0 };
    const area = deep ? this.areaOf(p) : null;
    const quiet = area === 's6';
    this.updateUpdraft(time, delta, p, deep && !quiet, w, paused);
    this.updateCrystals(time, p, deep, paused);
    this.updateSpikes(p, paused);
    this.updateFront(time, dt, p, paused);
    this.updateCamera(dt, p, deep, area);
    if (!paused && !this.busy && deep && st === 'down' && p.onGround && this.inside(p, this.exitZone) && GameState.data.orbs.uranus) this.exitUp();
    // 遠くの氷のきしみ（下の層の環境音。音楽は止める）
    if (deep && time > this.nextCreak) {
      this.nextCreak = time + 5000 + Math.random() * 9000;
      Sound.play('deepCreak');
    }
    this.silent = deep;
  }

  inside(p, a) {
    return p.x >= a.x0 && p.x < a.x1 && p.body.bottom > a.y0 - 4 && p.body.bottom <= a.y1 + 2;
  }

  // 玉の置き場所：落ちたあとは、いちばん底
  placeOrb() {
    const orb = this.scene.room?.orb;
    if (!orb || this.orbPlaced) return;
    const st = this.state;
    // まだ落ちていない：台座の上の、氷の柱の先（頭より上）
    if (!st && this.pedestal && !this.orbRaised) {
      this.scene.tweens.killTweensOf(orb);
      const y = this.pedestal.y - ORB_RISE;
      orb.setPosition(this.pedestal.x, y);
      this.scene.tweens.add({ targets: orb, y: y - 3, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.orbRaised = true;
      return;
    }
    if (st === 'fell' || st === 'down') {
      this.scene.tweens.killTweensOf(orb);
      const [x, y] = this.W(this.cfg.orbRest[0], this.cfg.orbRest[1]);
      orb.setPosition(x, y - 14).setScale(1).setAlpha(1);
      this.scene.tweens.add({ targets: orb, y: y - 18, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.orbPlaced = true;
    }
  }

  // 玉の真下（左右 REACH_X 以内、台座の高さ）で、地面に立っているとき：↑で調べられる（ほかの調べられる物と同じ印が出る）。
  // 真下に来ただけでは始まらない（uranus-orb3.md）
  orbAction(p) {
    const orb = this.scene.room?.orb;
    if (this.state || this.busy || !orb || GameState.data.orbs.uranus || !p.onGround) return null;
    const ped = this.pedestal;
    const under = ped ? Math.abs(p.x - ped.x) < REACH_X && p.body.bottom > ped.y - ORB_RISE - 60 && p.body.bottom < ped.y + 24 : Math.hypot(p.x - orb.x, p.y - 14 - orb.y) < 40;
    return under ? () => (this.askReach(orb), null) : null;
  }

  // 1. 選ぶ：赤い部屋の白く輝く玉と同じ形（見出しは玉の呼び名、「手を伸ばす」「やめる」）。「やめる」なら何も起きない（もう一度↑で選び直せる）
  async askReach(orb) {
    const s = this.scene;
    const p = this.player;
    this.busy = true;
    s.busy = true;
    p.lock();
    p.setVelocity(0, 0);
    const i = await s.dialog.choose(displayOrbName('uranus', GameState.data.phase), [{ label: '手を伸ばす' }, { label: 'やめる' }]);
    if (i !== 0) {
      this.busy = false;
      s.busy = false;
      p.unlock();
      return;
    }
    await this.orbFalls(orb);
  }

  // 台座から上へ伸びる細い氷の柱（先に玉が浮かぶ。玉が飛ばされたあとも柱は残る）。当たり判定はない（台座は動かさない）
  drawPillar() {
    const g = this.pillarG;
    const ped = this.pedestal;
    g.clear();
    if (!ped) return;
    const x = Math.round(ped.x);
    const top = Math.round(ped.y - ORB_RISE + 12);
    const h = Math.round(ped.y) - top;
    g.fillStyle(0x7fc8dc, 0.9).fillRect(x - 3, top + 10, 6, h - 10);
    g.fillStyle(0x9ae0ee, 0.95).fillRect(x - 2, top, 4, h);
    g.fillStyle(0xe8fcff, 0.9).fillRect(x - 2, top + 2, 1, h - 4);
    g.fillStyle(0x7fc8dc, 0.9).fillRect(x - 5, Math.round(ped.y) - 6, 10, 6); // 根もと
    g.fillStyle(0xc8f4fa, 1).fillRect(x - 3, top - 2, 6, 3); // 先の小さな受け皿
  }

  // 玉のまわりの光：小さな2段の輪（まわりの雪がうっすら照らされる程度）。k：強さ（1 がふだん。手を伸ばすと少しだけ強く）
  drawHalo(orb, k) {
    const g = this.haloG;
    g.clear();
    if (!orb || k <= 0) return;
    const sc = orb.scale ?? 1;
    g.fillStyle(0xfff8e8, 0.07 * k).fillCircle(orb.x, orb.y, 24 * sc);
    g.fillStyle(0xfff8e8, 0.12 * k).fillCircle(orb.x, orb.y, 16 * sc);
  }

  // 玉に手を伸ばす場面（約9秒。操作は止める。uranus-orb3.md）。答えの場面（闇の部屋で、頭の上の光る玉の真ん中が黒くなる）のさりげない伏線。
  // 画面を白く／暗くしない。黒い跡は小さく・薄く・短く（uranus-orb2.md のまま）。文字は選ぶメッセージと最後の知らせだけ。DESIGN.md「天王星」
  //   2. 寄る（1.2秒）：カメラがゆっくり約2倍に寄る（玉が画面の上寄り、プレイヤーが下寄り）。まわりの音（吹雪の名残り・環境音）を絞る
  //   3. 手を伸ばす（1.5秒）：背伸びして、ゆっくり上へ。玉の光が少しずつ強くなり、顔と手がうっすら照らされる。指先があと少しの所で0.4秒止まる
  //   4. 風の予兆（0.6秒）：足もとの雪の粒が裂け目のほうへさらさら流れはじめる。小さな風の音。玉がかすかに揺れる
  //   5. さらわれる（2秒）：ごうっと風。腕で顔をかばってよろける。玉が柱の先から浮いて、くるくる回りながら風に運ばれる。カメラは玉を追う。
  //      玉が離れた瞬間、柱の先に小さく薄い黒い跡（0.6秒で消える）
  //   6. 落ちていく（2秒）：裂け目の上で風から離れて、闇の中へ。光りながら小さく・暗くなる。カメラは裂け目の口の上で止まって見届ける。
  //      最後に、ずっと下のほうでかすかに一度光る。風がやむ
  //   7. 戻る（1秒）：カメラがゆっくり元の大きさに戻り、プレイヤーへ。「玉が、裂け目の底へ落ちていった」
  // 2回目以降（部屋のやり直しのあとなど。GameState.uranusOrbSeen）は、Enter 長押しで飛ばせる
  async orbFalls(orb) {
    const s = this.scene;
    const p = this.player;
    const cam = s.cameras.main;
    this.busy = true;
    s.busy = true;
    p.lock();
    p.setVelocity(0, 0);
    s.tweens.killTweensOf(orb);
    const live = new Set();
    let skipping = false;
    const tween = (cfg) =>
      new Promise((r) => {
        const tw = s.tweens.add({ ...cfg, onComplete: () => (live.delete(tw), r()) });
        if (skipping) tw.timeScale = 1000;
        live.add(tw);
      });
    const count = (duration, onUpdate, ease = 'Linear') => tween({ targets: { k: 0 }, k: 1, duration, ease, onUpdate: (tw, o) => onUpdate(o.k) });
    const wait = (ms) => count(ms, () => {});
    // 2回目以降：Enter 長押しで飛ばす（残りの動きを一気に終わらせる）
    let downSince = null;
    const onDown = (e) => e.code === 'Enter' && downSince === null && (downSince = performance.now());
    const onUp = (e) => e.code === 'Enter' && (downSince = null);
    const canSkip = !!GameState.data.uranusOrbSeen;
    if (canSkip) {
      window.addEventListener('keydown', onDown);
      window.addEventListener('keyup', onUp);
    }
    const skipWatch = canSkip
      ? s.time.addEvent({
          delay: 50,
          loop: true,
          callback: () => {
            if (skipping || downSince === null || performance.now() - downSince < SKIP_HOLD_MS) return;
            skipping = true;
            for (const tw of live) tw.timeScale = 1000;
          },
        })
      : null;

    const home = { x: orb.x, y: orb.y };
    const cx = (this.crevasse.x0 + this.crevasse.x1) / 2;
    const mouthY = this.crevasse.y;
    const wind = cx > home.x ? 1 : -1; // 風は裂け目のほうへ吹き抜ける（玉を裂け目の上まで運ぶ）
    const facing = orb.x < p.x ? -1 : 1;
    p.setFlipX?.(facing < 0);
    const py0 = p.y;
    const px0 = p.x;

    // カメラ：追うのをやめて、自分で動かす（最後に戻す）
    const zoom0 = cam.zoom;
    const zoom1 = zoom0 * 2;
    const offset0 = { x: cam.followOffset.x, y: cam.followOffset.y };
    cam.stopFollow();
    const look = { x: cam.midPoint.x, y: cam.midPoint.y };
    const centerAt = (x, y) => {
      look.x = x;
      look.y = y;
      cam.centerOn(x, y);
    };

    // 腕・背伸び・顔の照り（プレイヤーの絵に重ねる）。pose：'reach' 上へ伸ばす（k：0〜1）/ 'shield' 顔の前で横にかばう
    const arm = s.add.graphics().setDepth(10.5);
    const drawArm = (pose, k = 1, lit = 0) => {
      arm.clear();
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (pose === 'reach') {
        const len = Math.round(4 + 22 * k); // 肩（頭の横）から上へ。指先が玉のすぐ下まで
        arm.fillStyle(0x8fb4e8).fillRect(x + facing * 4 - 1, y - 18 - len, 3, len);
        arm.fillStyle(0xf1c9a5).fillRect(x + facing * 4 - 1, y - 21 - len, 3, 3); // 手
        if (lit > 0) {
          // 顔と手が、玉の光でうっすら照らされる（2段。白く飛ばさない）
          arm.fillStyle(0xfff8e8, 0.1 * lit).fillRect(x - 5, y - 30, 10, 8);
          arm.fillStyle(0xfff8e8, 0.18 * lit).fillRect(x + facing * 4 - 2, y - 22 - len, 5, 5);
        }
      } else if (pose === 'shield') {
        arm.fillStyle(0x8fb4e8).fillRect(x - 7, y - 23, 14, 3); // 顔の前に横に
        arm.fillStyle(0xf1c9a5).fillRect(x - wind * 7 - 1, y - 24, 3, 4); // 風上の側に手
      }
    };
    // 雪の粒（足もとから裂け目のほうへ流れる）
    const flakes = [];
    const blow = (n, { low, strong }) => {
      for (let i = 0; i < n; i++) {
        const fx = p.x - wind * (20 + Math.random() * (strong ? 160 : 60)) + (Math.random() - 0.5) * 40;
        const fy = low ? p.body.bottom - 2 - Math.random() * 10 : home.y - 20 + Math.random() * (p.body.bottom - home.y + 30);
        const f = s.add.rectangle(Math.round(fx / 2) * 2, Math.round(fy / 2) * 2, 2, 2, 0xf4feff, low ? 0.7 : 0.9).setDepth(10.95);
        flakes.push(f);
        const tw = s.tweens.add({
          targets: f,
          x: fx + wind * (strong ? 260 + Math.random() * 200 : 70 + Math.random() * 60),
          y: fy - (strong ? 20 + Math.random() * 70 : Math.random() * 6),
          alpha: 0,
          duration: (strong ? 700 : 900) + Math.random() * 500,
          delay: Math.random() * (strong ? 900 : 500),
          ease: strong ? 'Sine.easeIn' : 'Linear',
          onComplete: () => f.destroy(),
        });
        if (skipping) tw.timeScale = 1000;
      }
    };

    // 2. 寄る：玉が画面の上寄り、プレイヤーが下寄り。まわりの音を絞る
    const room = s.room;
    const target = { x: (home.x + p.x) / 2, y: (home.y + p.y - 14) / 2 };
    const from = { ...look };
    await count(1200, (k) => {
      cam.setZoom(zoom0 + (zoom1 - zoom0) * k);
      centerAt(from.x + (target.x - from.x) * k, from.y + (target.y - from.y) * k);
      if (room) room.hush = 1 - 0.65 * k;
    }, 'Sine.easeInOut');

    // 3. 手を伸ばす：背伸びして、ゆっくり。玉の光が強くなる。指先があと少しの所で止まる
    await count(1500, (k) => {
      p.y = py0 - Math.round(2 * Math.min(1, k * 3)); // 背伸び（2px）
      drawArm('reach', 0.9 * k, k);
      this.drawHalo(orb, 1 + 0.8 * k);
    }, 'Sine.easeInOut');
    await wait(400);

    // 4. 風の予兆：足もとの雪がさらさら流れはじめる。小さな風の音。玉がかすかに揺れる
    Sound.play('wind', { dur: 0.9, vol: 0.35 });
    blow(14, { low: true, strong: false });
    await count(600, (k) => {
      orb.x = home.x + Math.sin(k * 26) * 1 * k;
      drawArm('reach', 0.9, 1);
      this.drawHalo(orb, 1.8);
    });

    this.abyss = true; // 裂け目の闇を見せはじめる（drawCrevasse）
    // 5. さらわれる：ごうっと風。腕でかばってよろける。玉が浮いて、回りながら運ばれる。カメラは玉を追う
    Sound.play('wind', { dur: 2.2 });
    blow(46, { low: false, strong: true });
    p.y = py0;
    drawArm('shield');
    s.tweens.add({ targets: p, x: px0 + wind * 3, duration: 160, yoyo: true, repeat: 2, ease: 'Sine.easeInOut', onUpdate: () => drawArm('shield') });
    const after = s.add.graphics().setDepth(10.85);
    s.tweens.add({
      targets: { a: 1 },
      a: 0,
      duration: 600,
      ease: 'Sine.easeIn',
      onUpdate: (tw, o) => {
        after.clear();
        after.lineStyle(1, 0x3a0a10, 0.25 * o.a).strokeCircle(home.x, home.y, 12); // ごく細い輪
        after.fillStyle(0x000000, 0.5 * o.a).fillCircle(home.x, home.y, 8); // 玉と同じくらいの小さな丸。濃さ半分
      },
      onComplete: () => after.destroy(),
    });
    const sx = orb.x;
    const above = mouthY - 40; // 裂け目の口の上
    const lift = 40;
    const camFrom = { ...look };
    await count(2000, (k) => {
      const e = Phaser.Math.Easing.Sine.InOut(k);
      orb.x = sx + (cx - sx) * e;
      orb.y = home.y - Math.sin(k * Math.PI) * lift + (above - home.y) * e;
      orb.angle = wind * 900 * k; // くるくる回る
      this.drawHalo(orb, 1.5);
      // カメラ：寄ったまま、玉に合わせてゆっくり（少し遅れて）横へ
      const ck = Math.min(1, k * 1.15);
      centerAt(camFrom.x + (orb.x - camFrom.x) * ck, camFrom.y + (orb.y + 20 - camFrom.y) * ck);
      if (k > 0.5) drawArm(null);
    });

    // 6. 落ちていく：裂け目の闇の中へ。光りながら小さく・暗く。カメラは口の上で止まって見届ける。最後に、ずっと下でかすかに一度光る
    Sound.play('fall');
    const camStop = { x: cx, y: mouthY + 30 };
    const camFrom2 = { ...look };
    const depth = 130; // 裂け目の闇の中を、画面の下寄りまで（寄ったままでも見えている）
    await count(1700, (k) => {
      orb.y = above + (depth + 40) * k * k;
      orb.x = cx + Math.sin(k * 5) * 2;
      orb.setScale(1 - 0.8 * k).setAlpha(1 - 0.75 * k);
      orb.angle = wind * (900 + 300 * k);
      this.drawHalo(orb, 1.5 * (1 - k));
      const ck = Math.min(1, k * 2);
      centerAt(camFrom2.x + (camStop.x - camFrom2.x) * ck, camFrom2.y + (camStop.y - camFrom2.y) * ck);
    });
    orb.setAlpha(0);
    this.haloG.clear();
    const glint = s.add.graphics().setDepth(10.85);
    const gy = above + depth + 50;
    await count(500, (k) => {
      const a = Math.sin(k * Math.PI);
      glint.clear();
      glint.fillStyle(0xfff8e8, 0.12 * a).fillRect(cx - 3, gy - 3, 6, 6);
      glint.fillStyle(0xffffff, 0.35 * a).fillRect(cx - 1, gy - 1, 2, 2);
    });
    glint.destroy();

    // 7. 戻る：ゆっくり元の大きさに戻り、プレイヤーへ。まわりの音も戻す
    const camFrom3 = { ...look };
    await count(1000, (k) => {
      cam.setZoom(zoom1 + (zoom0 - zoom1) * k);
      centerAt(camFrom3.x + (p.x - camFrom3.x) * k, camFrom3.y + (p.y - 14 - offset0.y - camFrom3.y) * k);
      if (room) room.hush = 0.35 + 0.65 * k;
    }, 'Sine.easeInOut');
    if (room) room.hush = 1;
    cam.setZoom(zoom0);
    cam.startFollow(p, true, 0.15, 0.15);
    cam.setFollowOffset(offset0.x, offset0.y);

    skipWatch?.remove();
    if (canSkip) {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    }
    arm.destroy();
    for (const f of flakes) f.active && f.destroy();
    orb.setAngle(0).setAlpha(1).setScale(1);
    p.x = px0;
    p.y = py0;

    this.abyss = false;
    GameState.set({ uranusOrbSeen: true });
    this.setState('fell');
    this.orbPlaced = false;
    this.placeOrb();
    this.snow?.toast('玉が、裂け目の底へ落ちていった');
    this.busy = false;
    s.busy = false;
    p.unlock();
  }

  // SnowMountain.fellIn から：玉が落ちたあとは、クレバスに落ちたら岸へ戻すかわりに、深い層へ（true を返す）
  onCrevasse() {
    const st = this.state;
    if (st !== 'fell' && st !== 'down') return false;
    this.dive();
    return true;
  }

  async dive() {
    if (this.busy) return;
    const s = this.scene;
    const p = this.player;
    this.busy = true;
    s.busy = true;
    p.lock();
    Sound.play('fall');
    Sound.play('wind', { dur: 1.6 });
    const cam = s.cameras.main;
    cam.fadeOut(450, 0, 0, 0);
    await s.wait(700);
    const [x, y] = this.W(this.cfg.arrive[0], this.cfg.arrive[1]);
    p.body.reset(x, y - 40);
    p.setVelocity(0, 0);
    this.setState('down');
    this.peek = 0;
    cam.setFollowOffset(0, 0);
    cam.fadeIn(700, 0, 0, 0);
    Sound.play('thud');
    this.busy = false;
    s.busy = false;
    p.unlock();
  }

  drawCrevasse(time, st, p) {
    const g = this.g;
    g.clear();
    const cam = this.scene.cameras.main;
    // 裂け目の口：玉が落ちていくとき（abyss）と落ちたあとは、深い暗がりに見える（下から雪が舞い上がる）。
    // 口から下へ細い闇が続き、底のほうは段々に岩へ溶ける（玉が闇の底へ落ちていくのを見届けられるように。uranus-orb3.md）
    if (this.abyss) {
      const { x0, x1, y } = this.crevasse;
      for (let k = 0; k < 4; k++) g.fillStyle(0x020814, 0.35 + k * 0.15).fillRect(x0 + k, y + k * 8, x1 - x0 - k * 2, 40 - k * 8);
    }
    if (st === 'fell' || st === 'down' || this.abyss) {
      const { x0, x1, y } = this.crevasse;
      if (!this.abyss) for (let k = 0; k < 4; k++) g.fillStyle(0x020814, 0.35 + k * 0.15).fillRect(x0 + k, y + k * 8, x1 - x0 - k * 2, 40 - k * 8);
      g.fillStyle(0x020814, 0.92).fillRect(x0 + 4, y + 32, x1 - x0 - 8, 120);
      [0.65, 0.4, 0.18].forEach((a, i) => g.fillStyle(0x020814, a).fillRect(x0 + 6 + i * 2, y + 152 + i * 16, x1 - x0 - 12 - i * 4, 16));
      for (let i = 0; i < 10; i++) {
        const u = ((time / 1400 + i * 0.137) % 1 + 1) % 1;
        const sx = x0 + 4 + ((i * 37) % Math.max(1, x1 - x0 - 8)) + Math.sin(time / 300 + i) * 6;
        g.fillStyle(0xf4feff, 0.8 * (1 - u)).fillRect(Math.round(sx), Math.round(y + 30 - u * 110), 2, 2);
      }
      // ふちに立つと、下の暗がりが少し見える（カメラが少し下へ）
      const near = !this.inDeep(p) && Math.abs(p.x - (x0 + x1) / 2) < 80 && p.body.bottom < y + 8 && p.body.bottom > y - 160;
      this.peek += ((near ? 1 : 0) - this.peek) * 0.05;
      if (!this.front) cam.setFollowOffset(0, -70 * this.peek);
    } else if (st === 'done' && !this.inDeep(p) && this.peek > 0.01) {
      this.peek *= 0.9;
      cam.setFollowOffset(0, -70 * this.peek);
    }
  }

  // ---------- 吹き上げ（吹雪を90度回した版） ----------
  sheltered(p) {
    const b = p.body;
    for (let r = 1; r <= SHELTER_ROWS; r++) {
      const y = b.top - r * TILE + 4;
      for (const x of [b.left + 2, b.center.x, b.right - 2]) if (this.layer.getTileAtWorldXY(x, y)?.collides) return true;
    }
    // 刺さった結晶の下
    return this.crystals.some((c) => c.state === 'stuck' && Math.abs(c.x - b.center.x) < 12 && c.floorY - CRYSTAL_H * TILE > b.top - SHELTER_ROWS * TILE && c.floorY - CRYSTAL_H * TILE < b.top);
  }

  updateUpdraft(time, delta, p, active, w, paused) {
    const phase = active ? w.phase : 'calm';
    const level = phase === 'storm' ? 1 : phase === 'warn' ? 0.2 + 0.5 * w.k : 0;
    if (Math.abs(level - this.upLevel) > 0.02) {
      this.upLevel = level;
      this.updraft.setLevel(level);
    }
    if (phase !== this.lastPhase) {
      if (phase === 'warn') Sound.play('updraftWarn');
      if (this.lastPhase === 'storm' && this.frozen) this.thaw(p);
      this.lastPhase = phase;
    }
    // 吹き上がる雪の筋（予兆で流れはじめ、吹き上げで強く）
    if (level > 0) {
      const g = this.g;
      const view = this.scene.cameras.main.worldView;
      const n = Math.round(30 * level);
      for (let i = 0; i < n; i++) {
        const x = view.x + ((i * 97.3) % view.width);
        const u = ((time / (phase === 'storm' ? 500 : 1100) + i * 0.173) % 1 + 1) % 1;
        const y = view.bottom - u * (view.height + 40);
        if (y < this.topY) continue;
        g.fillStyle(0xe8f8ff, 0.5 * level).fillRect(Math.round(x), Math.round(y), 2, phase === 'storm' ? 12 : 6);
      }
    }
    if (paused) return;
    if (this.frozen) {
      // 凍った体：上へ押し上げられ、上に何かある所で止まる
      const b = p.body;
      b.setAllowGravity(false);
      b.velocity.x = 0;
      b.velocity.y = b.blocked.up ? 0 : -UP_SPEED;
      this.drawIce(p, 1);
      return;
    }
    const exposed = phase === 'storm' && !p.locked && !this.sheltered(p);
    this.exposure = exposed ? this.exposure + delta : Math.max(0, this.exposure - delta * 2);
    this.drawIce(p, this.exposure / FREEZE_MS);
    if (this.exposure >= FREEZE_MS) this.freeze(p);
  }

  freeze(p) {
    this.frozen = true;
    p.frozen = true;
    this.exposure = FREEZE_MS;
    Sound.play('freeze');
  }

  thaw(p, quiet = false) {
    this.frozen = false;
    p.frozen = false;
    p.body.setAllowGravity(true);
    this.exposure = 0;
    this.drawIce(p, 0);
    if (quiet) return;
    Sound.play('thaw');
    for (let i = 0; i < 10; i++) {
      const s = this.scene.add.rectangle(p.x + (Math.random() - 0.5) * 16, p.y - 13 + (Math.random() - 0.5) * 22, 3, 3, 0xd8fbff).setDepth(10.6);
      this.scene.tweens.add({ targets: s, x: s.x + (Math.random() - 0.5) * 50, y: s.y + 20 + Math.random() * 30, alpha: 0, duration: 500, onComplete: () => s.destroy() });
    }
  }

  drawIce(p, k) {
    const g = this.iceG;
    g.clear();
    if (k <= 0) return;
    const w = 10 + 10 * k;
    const h = 14 + 18 * k;
    g.fillStyle(0xc8f4fa, 0.25 + 0.4 * k).fillRect(Math.round(p.x - w / 2), Math.round(p.y - h), Math.round(w), Math.round(h));
    g.lineStyle(1, 0xffffff, 0.5 + 0.4 * k).strokeRect(Math.round(p.x - w / 2), Math.round(p.y - h), Math.round(w), Math.round(h));
  }

  // ---------- 降ってくる結晶 ----------
  // 周期 period（ミリ秒）ごとに、phase だけずらして：予告（天井がきらっと光る）→ 落ちる → 刺さる（5秒、足場）→ 砕ける
  updateCrystals(time, p, deep, paused) {
    const g = this.crystalG;
    g.clear();
    this.drawSpikes(g);
    this.drawExitWall(g, time);
    if (!deep && !this.crystals.some((c) => c.state === 'stuck')) return;
    for (const c of this.crystals) {
      if (paused) {
        this.drawCrystal(g, c, time);
        continue;
      }
      const t = time - this.clock - c.phase;
      const cyc = Math.floor(t / c.period);
      const tt = t - cyc * c.period;
      if (t >= 0 && cyc !== c.lastCycle && tt < CRYSTAL_WARN) {
        // 新しい周期：予告から（まだ前の結晶が刺さっていれば、砕いてから）
        if (c.state === 'stuck') this.shatter(c);
        c.lastCycle = cyc;
        c.state = 'warn';
        c.warnAt = time;
        c.y = c.ceilY;
        c.hitDone = false;
        if (Math.abs(c.x - p.x) < 600 && deep) Sound.play('crystalWarn');
      }
      if (c.state === 'warn' && time - c.warnAt >= CRYSTAL_WARN) c.state = 'fall';
      if (c.state === 'fall') {
        c.y += CRYSTAL_FALL * (Math.min(this.scene.game.loop.delta, 50) / 1000);
        // 当たると弾かれる（死なない）
        const b = p.body;
        if (!c.hitDone && b.right > c.x - 6 && b.left < c.x + 6 && b.top < c.y && b.bottom > c.y - CRYSTAL_H * TILE) {
          c.hitDone = true;
          p.knock(p.x < c.x ? -170 : 170, -120, 260);
          Sound.play('hurt');
          this.scene.cameras.main.shake(140, 0.004);
        }
        if (c.y >= c.floorY) this.stick(c, time, p);
      }
      if (c.state === 'stuck' && time - c.stuckAt >= CRYSTAL_LIFE) this.shatter(c);
      this.drawCrystal(g, c, time);
    }
  }

  stick(c, time, p) {
    c.y = c.floorY;
    c.state = 'stuck';
    c.stuckAt = time;
    // プレイヤーと重なる所には足場を出さない（中に埋まらないように）。そのときは、刺さった見た目だけで砕ける
    const b = p.body;
    const overlap = b.right > c.x - 6 && b.left < c.x + 6 && b.bottom > c.floorY - CRYSTAL_H * TILE && b.top < c.floorY;
    c.zone.body.enable = !overlap;
    if (!overlap) c.zone.body.updateFromGameObject?.();
    Sound.play('crystalLand');
    dust(this.scene, c.x, c.floorY, { count: 4, color: 0xd8f6ff, depth: 9.7 });
    // 薄氷の上に落ちると、薄氷が割れる（しばらくすると張り直す：SnowMountain.updateRestore）
    if (c.thin) {
      const col = PAD + Math.floor(c.col);
      const row = PAD + c.row;
      for (const cc of [col - 1, col, col + 1]) {
        const t = this.layer.getTileAt(cc, row);
        if (t?.index !== T.THIN_ICE) continue;
        this.layer.removeTileAt(cc, row);
        this.snow?.broken.push({ c: cc, r: row, at: time + CRYSTAL_LIFE + 1500, kind: T.THIN_ICE });
      }
      Sound.play('thinCrack');
    }
  }

  shatter(c) {
    c.state = 'wait';
    c.zone.body.enable = false;
    Sound.play('crystalShatter');
    const s = this.scene;
    for (let i = 0; i < 6; i++) {
      const r = s.add.rectangle(c.x + (Math.random() - 0.5) * 8, c.floorY - Math.random() * CRYSTAL_H * TILE, 3, 3, 0xbff4ff).setDepth(9.7);
      s.tweens.add({ targets: r, x: r.x + (Math.random() - 0.5) * 40, y: r.y + 20 + Math.random() * 20, alpha: 0, duration: 500, onComplete: () => r.destroy() });
    }
  }

  // 結晶：細い六角柱（ドット）。予告は天井の小さなきらめき
  drawCrystal(g, c, time) {
    const x = Math.round(c.x);
    if (c.state === 'warn') {
      const k = (time - c.warnAt) / CRYSTAL_WARN;
      const blink = Math.floor(k * 6) % 2 === 0;
      g.fillStyle(0xe8fcff, blink ? 0.95 : 0.5).fillRect(x - 1, c.ceilY, 2, 6).fillRect(x - 4, c.ceilY + 2, 8, 2);
      g.fillStyle(0x9ae8ff, 0.4).fillRect(x - 6, c.ceilY - 2, 12, 10);
      return;
    }
    if (c.state !== 'fall' && c.state !== 'stuck') return;
    const top = Math.round(c.y - CRYSTAL_H * TILE);
    const life = c.state === 'stuck' ? 1 - (time - c.stuckAt) / CRYSTAL_LIFE : 1;
    const blink = c.state === 'stuck' && life < 0.25 && Math.floor(time / 90) % 2 === 0;
    g.fillStyle(0x6ad0f0, blink ? 0.5 : 0.85).fillRect(x - 6, top + 4, 12, CRYSTAL_H * TILE - 4);
    g.fillStyle(0xc8f6ff, blink ? 0.6 : 0.95).fillRect(x - 4, top, 8, 4).fillRect(x - 4, top + 4, 3, CRYSTAL_H * TILE - 6);
    g.fillStyle(0xffffff, 0.9).fillRect(x - 2, top + 6, 2, 10);
  }

  // ---------- 氷のトゲ（触れると弾かれる） ----------
  updateSpikes(p, paused) {
    if (paused || this.frozen) return;
    const b = p.body;
    for (const s of this.spikes) {
      if (b.right > s.x0 - 2 && b.left < s.x1 + 2 && b.bottom > s.y0 && b.top < s.y1) {
        if (this.now < (this.spikeUntil ?? 0)) return;
        this.spikeUntil = this.now + 500;
        p.knock(s.face === 'left' ? -200 : 200, -140, 260);
        Sound.play('hurt');
        return;
      }
    }
  }

  drawSpikes(g) {
    for (const s of this.spikes) {
      for (let y = s.y0; y < s.y1; y += 8) {
        const dir = s.face === 'left' ? -1 : 1;
        const bx = dir > 0 ? s.x0 : s.x1;
        g.fillStyle(0xc85060, 0.9).fillTriangle(bx, y, bx, y + 8, bx + dir * 9, y + 4);
        g.fillStyle(0xffd0d8, 0.8).fillRect(bx + dir * 2 - (dir < 0 ? 2 : 0), y + 3, 2, 2);
      }
    }
  }

  // 区間7の出口の上の、割れる氷の壁
  drawExitWall(g, time) {
    if (this.state === 'done') return;
    const a = this.exitZone;
    const y1 = a.y0;
    const y0 = this.W(0, this.cfg.top)[1];
    g.fillStyle(0xa8e4f0, 0.8).fillRect(a.x0, y0, a.x1 - a.x0, y1 - y0);
    g.fillStyle(0xe8fcff, 0.9).fillRect(a.x0, y1 - 2, a.x1 - a.x0, 2);
    const k = GameState.data.orbs.uranus ? 0.6 + 0.3 * Math.sin(time / 200) : 0.3;
    g.lineStyle(1, 0x5aa8c0, k).lineBetween(a.x0 + 20, y0 + 4, a.x0 + 40, y1 - 6).lineBetween(a.x0 + 40, y1 - 6, a.x0 + 70, y0 + 10);
  }

  // ---------- 区間7：凍りの前線（uranus-front.md） ----------
  // 前線はいつも本当の高さに描く。速さは、前線とプレイヤーの足の距離で変える（cfg.front.speed の表。遠いと速く、近いとじわじわ）。
  // 画面の外（下）にいるあいだは、下のふちが白く凍っていく霜と、壁づたいに這い上がる氷の結晶と、きしむ音の大きさで近さを知らせる
  frontSpeed(d) {
    const tbl = this.cfg.front.speed;
    if (typeof tbl === 'number') return tbl;
    if (d <= tbl[0][0]) return tbl[0][1];
    for (let i = 1; i < tbl.length; i++) {
      const [d1, v1] = tbl[i];
      const [d0, v0] = tbl[i - 1];
      if (d <= d1) return v0 + (v1 - v0) * Phaser.Math.SmoothStep((d - d0) / (d1 - d0), 0, 1);
    }
    return tbl[tbl.length - 1][1];
  }

  updateFront(time, dt, p, paused) {
    const F = this.cfg.front;
    const st = this.state;
    // いちばん底で玉を取った瞬間、前線がせり上がりはじめる（吹き上げの周期も、ここからそろえる）
    if (!this.front && st === 'down' && GameState.data.orbs.uranus && this.inDeep(p)) this.startFront(time);
    const fr = this.front;
    const g = this.frontG;
    g.clear();
    if (!fr) return;
    // 玉を取った知らせ（メッセージ）を閉じて、動けるようになってから数える（吹き上げの周期も、ここからそろえる）
    if (fr.startAt === null && !paused && !this.busy) {
      fr.startAt = time + F.delay;
      if (this.snow?.cycle) this.snow.cycle = { start: time, first: F.firstCalm };
    }
    const d = fr.y - p.body.bottom; // 前線から足までの距離（前線が下なら正）
    if (!paused && !this.busy && fr.startAt !== null && time >= fr.startAt) fr.y -= this.frontSpeed(Math.max(0, d)) * dt;
    // きしむ音：近いほど大きく
    this.frontLoop?.setLevel(Phaser.Math.Clamp(1.1 - d / 600, 0.12, 1));

    const view = this.scene.cameras.main.worldView;
    const [x0] = this.W(this.cfg.s7.col0 - 1, 0);
    // 縦穴の中では縦穴の幅だけ。いちばん底の部屋（区間6）の高さでは、部屋の右のはしまで
    const inShaft = fr.y < this.W(0, this.cfg.s6.row0)[1];
    const [x1] = this.W((inShaft ? this.cfg.s7.col1 : this.cfg.s6.col1) + 1, 0);
    const vx0 = Math.max(x0, Math.floor((view.x - 16) / 8) * 8);
    const vx1 = Math.min(x1, view.right + 16);
    this.drawFrozen(g, fr, view, vx0, vx1);
    this.drawWallCrystals(g, fr, view, vx0, vx1, time);
    if (fr.y < view.bottom + 90) this.drawFrontBody(g, fr, view, vx0, vx1, time);
    if (fr.y > view.bottom - 20) this.drawEdgeFrost(g, fr, view, time);
    if (paused || this.busy) return;
    if (p.body.bottom > fr.y + 4) this.caught(time, p);
  }

  // 前線の本体：ぎざぎざの氷のトゲが上へ伸びる、厚い氷の面（少し透けて、凍りついた足場が見える）。上に白い冷気のもや
  drawFrontBody(g, fr, view, vx0, vx1, time) {
    const top = fr.y;
    const bottom = view.bottom + 20;
    // 冷気のもや（段々。ゆっくり漂う）
    for (let k = 0; k < 4; k++) {
      const y = top - 18 - k * 14 + Math.sin(time / 700 + k) * 3;
      g.fillStyle(0xeaf8ff, 0.24 - k * 0.05).fillRect(vx0, y - 14, vx1 - vx0, 14);
    }
    // 厚い氷の面
    g.fillStyle(0xd8f4ff, 0.55).fillRect(vx0, top + 6, vx1 - vx0, Math.max(0, bottom - top - 6));
    g.fillStyle(0xffffff, 0.35).fillRect(vx0, top + 6, vx1 - vx0, 4);
    // 上のふちのトゲ：場所ごとに、育っては伸びる（いつも動いている）
    for (let x = vx0; x < vx1; x += 6) {
      const seed = Math.sin(x * 12.9898) * 43758.5453;
      const r = seed - Math.floor(seed);
      const grow = (((time / (700 + r * 900) + r) % 1) + 1) % 1; // 0→1 で伸びて、また短く
      const h = 6 + r * 14 + grow * 12;
      const w = 4 + Math.round(r * 3);
      const cx = x + 3;
      for (let j = 0; j < h; j += 2) {
        const ww = Math.max(1, Math.round(w * (1 - j / h)));
        g.fillStyle(j < 3 ? 0xbfeaff : 0xf4feff, 0.9).fillRect(cx - ww / 2, top + 8 - j, ww, 2);
      }
    }
    g.fillStyle(0x9ad8f0, 0.7).fillRect(vx0, top + 6, vx1 - vx0, 2);
  }

  // 前線が通り過ぎた所：足場も壁も白く凍りつく（下を見ると、さっきまでいた足場が凍っている）
  drawFrozen(g, fr, view, vx0, vx1) {
    const y0 = Math.max(fr.y - 4, view.y);
    const y1 = view.bottom + 16;
    if (y1 <= y0) return;
    const tiles = this.layer.getTilesWithinWorldXY(vx0, y0, vx1 - vx0, y1 - y0, { isColliding: true });
    for (const t of tiles) {
      const x = t.pixelX + this.layer.x;
      const y = t.pixelY + this.layer.y;
      if (y + TILE < fr.y) continue;
      g.fillStyle(0xe8fbff, 0.45).fillRect(x, y, TILE, TILE);
      if (!this.layer.getTileAt(t.x, t.y - 1)?.collides) g.fillStyle(0xffffff, 0.95).fillRect(x, y - 2, TILE, 4); // 上の面に霜
    }
  }

  // 壁の結晶：前線より少し先（上 GROW px まで）を、壁づたいに這い上がる。前線に近いほど大きい
  drawWallCrystals(g, fr, view, vx0, vx1, time) {
    const GROW = 260;
    const y0 = Math.max(fr.y - GROW, view.y);
    const y1 = Math.min(fr.y, view.bottom + 16);
    if (y1 <= y0) return;
    const tiles = this.layer.getTilesWithinWorldXY(vx0, y0, vx1 - vx0, y1 - y0, { isColliding: true });
    for (const t of tiles) {
      const x = t.pixelX + this.layer.x;
      const y = t.pixelY + this.layer.y;
      const k = 1 - (fr.y - (y + TILE / 2)) / GROW; // 前線に近いほど 1
      if (k <= 0) continue;
      for (const side of [-1, 1]) {
        if (this.layer.getTileAt(t.x + side, t.y)?.collides) continue; // 空いている面だけ
        const r = Math.abs(Math.sin(t.x * 7.1 + t.y * 3.3));
        for (let i = 0; i < 2; i++) {
          // 斜め上へ伸びる氷の結晶（根もとは太く、先は細い）
          const len = Math.round((8 + r * 14 - i * 4) * k + Math.sin(time / 300 + t.y + i) * 2 * k);
          if (len < 2) continue;
          const yy = y + 4 + i * 8;
          for (let j = 0; j < len; j += 2) {
            const w = j < len * 0.3 ? 4 : j < len * 0.7 ? 3 : 2;
            const px = side > 0 ? x + TILE + j : x - j - 2;
            g.fillStyle(j >= len - 2 ? 0xffffff : 0xcff2ff, 0.55 + 0.4 * k).fillRect(px, yy - Math.round(j * 0.5), 2, w);
          }
        }
      }
    }
  }

  // 画面の下のふち：前線が画面の外にいるあいだ、白く凍っていく（霜の段々。近いほど高く・濃く。遠いときはうっすら）
  drawEdgeFrost(g, fr, view, time) {
    const gap = fr.y - view.bottom; // 画面の下から前線まで
    const k = Phaser.Math.Clamp(1 - gap / 360, 0.15, 1);
    const H = 10 + 46 * k;
    for (let i = 0; i < 4; i++) {
      const h = H * (1 - i * 0.25);
      g.fillStyle(0xeaf8ff, 0.08 + 0.2 * k).fillRect(view.x, view.bottom - h, view.width, h);
    }
    // ふちの霜の粒（ちらちら）
    for (let x = Math.floor(view.x / 10) * 10; x < view.right; x += 10) {
      const r = Math.sin(x * 3.7) * 0.5 + 0.5;
      const h = Math.round((4 + r * 10) * k + Math.sin(time / 500 + x) * 2 * k);
      g.fillStyle(0xffffff, 0.35 + 0.5 * k).fillRect(x + 3, view.bottom - h, 2, Math.max(1, h));
    }
  }

  startFront(time) {
    const F = this.cfg.front;
    this.front = { y: this.W(0, F.startRow)[1], startAt: null }; // startAt：動けるようになってから決める（updateFront）
    this.frontLoop = Sound.start('frostFront');
    this.frontLoop.setLevel(1);
    Sound.play('iceGroan');
  }

  // 前線に触れた：凍って、区間7の入口へ戻される。前線も下へ戻る
  async caught(time, p) {
    const s = this.scene;
    this.busy = true;
    s.busy = true;
    if (this.frozen) this.thaw(p, true);
    p.lock();
    p.setTint(0xc8f4ff);
    Sound.play('freeze');
    s.cameras.main.flash(300, 230, 250, 255);
    await s.wait(700);
    const [x, y] = this.W(this.cfg.front.entry[0], this.cfg.front.entry[1]);
    p.body.reset(x, y - 2);
    p.clearTint();
    this.front.y = this.W(0, this.cfg.front.startRow)[1];
    const now = this.now; // update の time と同じ時計
    this.front.startAt = now + this.cfg.front.delay;
    if (this.snow?.cycle) this.snow.cycle = { start: now, first: this.cfg.front.firstCalm };
    this.busy = false;
    s.busy = false;
    p.unlock();
  }

  // ---------- 出口：氷の壁を割って、崖の上へ（一方通行） ----------
  async exitUp() {
    const s = this.scene;
    const p = this.player;
    this.busy = true;
    s.busy = true;
    p.lock();
    p.setVelocity(0, 0);
    Sound.play('crack');
    Sound.play('shatter');
    s.cameras.main.shake(500, 0.01);
    const a = this.exitZone;
    for (let i = 0; i < 14; i++) dust(s, a.x0 + Math.random() * (a.x1 - a.x0), a.y0 - Math.random() * 40, { count: 2, color: 0xd8f6ff, depth: 10.8 });
    await s.wait(450);
    s.cameras.main.flash(400, 240, 252, 255);
    await s.wait(150);
    const [x, y] = this.W(this.cfg.exit.to[0], this.cfg.exit.to[1]);
    p.body.reset(x, y - 2);
    this.setState('done');
    this.front = null;
    this.frontLoop?.stop(1);
    this.frontLoop = null;
    this.frontG.clear();
    if (this.frozen) this.thaw(p, true);
    this.seal(false);
    this.busy = false;
    s.busy = false;
    p.unlock();
  }

  // 裂け目の口が凍ってふさがる（もう下へは戻れない。崖から平地への橋にもなる）
  seal(instant) {
    const cv = this.cfg.crevasse;
    for (let c = cv.col0; c <= cv.col1; c++) {
      const t = this.layer.putTileAt(T.ICE, PAD + c, PAD + cv.row);
      t.setCollision(true, true, true, true);
    }
    if (instant) return;
    Sound.play('freeze');
    const { x0, x1, y } = this.crevasse;
    for (let i = 0; i < 8; i++) dust(this.scene, x0 + Math.random() * (x1 - x0), y, { count: 2, color: 0xf4feff, depth: 10 });
    this.snow?.toast('裂け目の口が、白く凍りついた');
  }

  // ---------- カメラ：区間5は少し引く（0.85倍）、区間7（前線から逃げる）は1倍で、プレイヤーを少し下に ----------
  updateCamera(dt, p, deep, area) {
    const cam = this.scene.cameras.main;
    if (!deep) {
      if (this.zoomK !== null) {
        cam.setZoom(cam.zoom + (1 - cam.zoom) * Math.min(1, dt * 1.5));
        if (Math.abs(cam.zoom - 1) < 0.003) {
          cam.setZoom(1);
          this.zoomK = null;
        }
      }
      return;
    }
    this.zoomK = 1;
    const want = this.front ? ZOOM.s7 : area === 's5' ? ZOOM.s5 : area === 's7' ? ZOOM.s7 : ZOOM.s6;
    cam.setZoom(cam.zoom + (want - cam.zoom) * Math.min(1, dt * 1.2));
    // 前線から逃げるあいだは、プレイヤーを画面のまん中より少し下に（上も見えて、下に前線が見える余白も残す。uranus-front.md）
    const oy = this.front ? 30 : 0;
    cam.setFollowOffset(0, cam.followOffset.y + (oy - cam.followOffset.y) * Math.min(1, dt * 2));
  }

  reset() {
    if (this.frozen) this.thaw(this.player, true);
  }

  destroy() {
    this.updraft?.stop(0.4);
    this.frontLoop?.stop(0.4);
    const cam = this.scene.cameras.main;
    cam.setFollowOffset(0, 0);
  }
}
