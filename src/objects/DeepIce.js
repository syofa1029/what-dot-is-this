import Phaser from 'phaser';
import { TILE } from '../config/planets.js';
import { PAD, T } from '../systems/CircleMap.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { dust } from '../systems/Feel.js';
import { uranusProgress } from './SnowMountain.js';

// 傾いた部屋（天王星）の、下半分の「深い氷の底」（uranus2.md、DESIGN.md「天王星」の「深い氷の底」）。stage.deep を読む。
//
// 流れ（obs.uranus.deep：なし → 'fell' → 'down' → 'done'）
//   崖の上   玉に手を伸ばした瞬間、崖のふちの雪が割れて、玉が転がって裂け目（クレバス）の底へ落ちていく（操作は止める。約2.5秒）→ 'fell'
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
const ZOOM = { s5: 0.85, s6: 1, s7: 1.1 }; // 区間ごとのカメラの倍率（ゆっくり切り替える）

export class DeepIce {
  constructor(scene, { cfg, toWorld, layer, player, snow, objects, colliders }) {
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
    this.placeOrb();
    // 崖の上：玉に手を伸ばすと、玉が裂け目へ落ちる
    if (!st && !paused && !this.busy) this.checkOrbReach(p);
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
    if (st === 'fell' || st === 'down') {
      this.scene.tweens.killTweensOf(orb);
      const [x, y] = this.W(this.cfg.orbRest[0], this.cfg.orbRest[1]);
      orb.setPosition(x, y - 14).setScale(1).setAlpha(1);
      this.scene.tweens.add({ targets: orb, y: y - 18, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.orbPlaced = true;
    }
  }

  checkOrbReach(p) {
    const orb = this.scene.room?.orb;
    if (!orb || GameState.data.orbs.uranus) return;
    if (Math.hypot(p.x - orb.x, p.y - 14 - orb.y) < 40) this.orbFalls(orb);
  }

  // 玉に手を伸ばした瞬間：崖のふちの雪が割れて、玉が転がり、裂け目の底へ光りながら小さくなっていく（約2.5秒。操作は止める）
  async orbFalls(orb) {
    const s = this.scene;
    const p = this.player;
    this.busy = true;
    s.busy = true;
    p.lock();
    p.setVelocity(0, 0);
    s.tweens.killTweensOf(orb);
    Sound.play('crack');
    Sound.play('rumble', { dur: 2.4 });
    s.cameras.main.shake(700, 0.006);
    for (let i = 0; i < 6; i++) dust(s, orb.x + (Math.random() - 0.5) * 30, orb.y + 16, { count: 3, color: 0xf4feff, depth: 9 });
    const cx = (this.crevasse.x0 + this.crevasse.x1) / 2;
    await new Promise((r) => s.tweens.add({ targets: orb, x: cx, angle: 540, duration: 1000, ease: 'Quad.easeIn', onComplete: r }));
    Sound.play('fall');
    await new Promise((r) => s.tweens.add({ targets: orb, y: orb.y + 360, scale: 0.25, alpha: 0.35, duration: 1500, ease: 'Quad.easeIn', onComplete: r }));
    orb.setAngle(0);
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
    // 裂け目の口：玉が落ちたあとは、深い暗がりに見える（下から雪が舞い上がる）
    if (st === 'fell' || st === 'down') {
      const { x0, x1, y } = this.crevasse;
      for (let k = 0; k < 4; k++) g.fillStyle(0x020814, 0.35 + k * 0.15).fillRect(x0 + k, y + k * 8, x1 - x0 - k * 2, 40 - k * 8);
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

  // ---------- 区間7：凍りの前線 ----------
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
    if (!paused && !this.busy && fr.startAt !== null && time >= fr.startAt) fr.y -= F.speed * dt;
    // 前線：白く凍っていく面（上のふちはぎざぎざ）。画面の下のふちに、いつも見えるように
    const view = this.scene.cameras.main.worldView;
    const top = Math.min(fr.y, view.bottom - 10);
    const [x0] = this.W(this.cfg.s7.col0 - 1, 0);
    const [x1] = this.W(this.cfg.s6.col1 + 1, 0);
    for (let x = Math.max(x0, view.x - 8); x < Math.min(x1, view.right + 8); x += 8) {
      const jag = Math.round(Math.sin(x * 0.07 + time / 400) * 4 + Math.sin(x * 0.19) * 3);
      g.fillStyle(0xf4feff, 0.95).fillRect(x, top + jag, 8, view.bottom - top + 20);
      g.fillStyle(0xbfeaff, 0.8).fillRect(x, top + jag - 3, 8, 3);
    }
    if (paused || this.busy) return;
    if (p.body.bottom > fr.y + 4) this.caught(time, p);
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

  // ---------- カメラ：区間5は少し引く（0.85倍）、区間7（前線から逃げる）は少し寄って、上を広く ----------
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
    // 前線から逃げるあいだは、プレイヤーを画面の下寄りに（上を広く見せる）
    const oy = this.front ? 110 : 0;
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
