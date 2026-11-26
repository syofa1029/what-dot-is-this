import Phaser from 'phaser';
import { FONT, PLANETS } from '../config/planets.js';
import { WHEELS, EXIT_HOLE, ORB_HEIGHT, STAR_SYMBOLS, BOSS_VOICE, ESCAPE_ORDER } from '../stages/escape.js';
import { GameState } from '../systems/GameState.js';
import { Player } from '../objects/Player.js';
import { WheelFeatures } from '../objects/WheelFeatures.js';
import { WheelMinions } from '../objects/WheelMinions.js';
import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';
import { dust, hitStop, sparkle } from '../systems/Feel.js';
import { Run } from '../systems/Run.js';

// 逃走パートの回し車（DESIGN.md「逃走パート」、数字は src/stages/escape.js の表）。
// 部屋の枠（星の殻）の中のトンネルを、ハムスターの回し車のように1周走る。
//
// 計算は平ら、見た目は円：
//   物理（移動・ジャンプ・当たり判定）は、長さ L の平らな横長のコースとして計算する（画面の外の y = FLOOR あたり）。
//   画面に描くときだけ、コースを半径 R = L / 2π の円周に曲げる。コースの位置 s は角度 s / R に、
//   床からの高さ h は半径 R - h に変換して、毎フレームすべてを描き直す。
//   プレイヤーはいつも画面の下寄りの真ん中で、足元がいつも下。走るほど星（足元のトンネル）のほうが回って見える。
const FLOOR = 20000; // 物理の床の上面の y（画面には映らない所で計算する）
const START_S = 80; // 入り口の縦穴（s = 0〜64）のすぐ前
const SHAFT_W = 64; // 入り口の縦穴（部屋の棚の奥の穴から、ここへ落ちてくる）
// マグマは最初から、プレイヤーの後ろ（LEAD 秒ぶん後ろ）に見えている。速さは変えずに、スタートの距離に余裕を持たせる。
// 着地して走り出せる瞬間から動き出す。星珠の位置からやり直すときも同じだけ空ける
const LEAD = 3.5;
const ARROW_MS = 1000; // 最初の1回だけ出す、進む向きの大きな矢印
const T = 16; // タイル
const FLOOR_ROWS = 2; // 床のタイルの段数（その下は星の外側の光）
const CEIL_ROWS = 2;
const CEIL_BAND = 1400; // 天井のタイルの奥の岩の厚み（画面の上まで覆う。割れ目からだけ部屋の中が見える）
const LAVA = 0xff6a10;
const LAVA_HI = 0xffc040;

// 色を明るく・暗く（k > 1 で明るく）
function shade(n, k) {
  const c = (v) => Math.min(255, Math.max(0, Math.round(v * k)));
  return (c((n >> 16) & 255) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255);
}
function mix(a, b, t) {
  const ch = (s) => [(a >> s) & 255, (b >> s) & 255];
  const m = (s) => {
    const [x, y] = ch(s);
    return Math.round(x + (y - x) * t) << s;
  };
  return m(16) | m(8) | m(0);
}
// 決まった乱数（割れ目の位置など、毎回同じにする）
function hash(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class EscapeWheelScene extends Phaser.Scene {
  constructor() {
    super('EscapeWheel');
  }

  create(data) {
    const id = data?.planet ?? 'mercury';
    this.pid = id;
    this.planet = PLANETS[id];
    this.cfg = WHEELS[id];
    const cfg = this.cfg;
    this.L = cfg.L;
    this.R = cfg.L / (Math.PI * 2);
    this.H = cfg.ceiling;
    this.sign = cfg.reverse ? -1 : 1; // 逆回り（金星・天王星）は描くときに左右を反転
    this.busy = false;
    this.ended = false;
    this.orbS = Math.round(this.L / 2 / T) * T; // コースのちょうど半分（エレベーターの反対側）
    this.orbTaken = false;
    this.exitHole = { s: this.L - EXIT_HOLE.fromEnd, w: EXIT_HOLE.w };
    this.belt = 0; // 床の流れ（見た目の縞の位置）

    // 画面の配置。天王星は画面ごと90°傾けたまま走るので、プレイヤーを画面の下（傾ける前の右）へずらす
    this.CX = cfg.tilt ? 640 : 480;
    this.FY = cfg.tilt ? 372 : 444; // 床の画面の高さ（傾ける前）
    this.CY = this.FY - this.R;

    const [fa, fb] = this.planet.frame;
    this.colors = {
      frameA: fa,
      frameB: fb,
      outer: mix(shade(fa, 1.25), 0xffffff, 0.15), // 床の下：星の外側が明るく光る
      outerHi: mix(fa, 0xffffff, 0.45),
      tunnel: shade(this.planet.interior, 0.9),
      rock: shade(fa, 0.32),
      rockLine: shade(fa, 0.22),
    };

    this.cameras.main.setBackgroundColor('#000000');
    this.FLOOR = FLOOR;
    this.viewS = START_S;
    this.magma = START_S - this.cfg.magmaSpeed * LEAD;
    this.features = new WheelFeatures(this, id, cfg);
    this.buildPhysics();
    this.minions = new WheelMinions(this, id); // ボスが召喚する手下とボスの腕（星ごと）

    // 描く物：トンネル（毎フレーム描き直す）、プレイヤー、星珠、手前の絵、マグマの赤い光
    this.g = this.add.graphics().setDepth(0);
    this.mid = this.add.graphics().setDepth(10);
    this.front = this.add.graphics().setDepth(30);
    this.edge = this.add.graphics().setDepth(40);
    this.pv = this.add.image(0, 0, 'player').setOrigin(0.5, 1).setDepth(20);
    this.orb = this.makeStarOrb();

    this.hudText = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '18px', color: '#fff4d0', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(900)
      .setAlpha(0);
    this.hud = [{ obj: this.hudText, sx: 480, sy: 40 }];

    // マグマ：最初からプレイヤーの後ろ（LEAD 秒ぶん）にあり、着地して走り出せる瞬間から、コース上を一定の速さで追ってくる
    this.magmaRunning = false;
    this.arrowAt = null;
    this.arrowShown = false;
    this.hum = Sound.start('magmaHum');
    this.events.once('shutdown', () => this.cleanup());

    // ボスの感情の高まり：星が進むほど（level 0〜6）、BGM が速く激しく、割れ目の向こうの溶岩が明るく、画面がよく揺れる
    this.level = Math.max(0, ESCAPE_ORDER.indexOf(id));
    this.voice = BOSS_VOICE[id] ?? {};
    Music.play(`escape${this.level}`);
    this.nextRumble = this.time.now + 3000;
    this.cameras.main.fadeIn(400, 0, 0, 0);
    // 入ったときのボスの声（天王星は、傾く「ガン」のあと）
    this.time.delayedCall(cfg.tilt ? 1100 : 600, () => this.bossSay(this.voice.enter, this.voice.enterO));
    if (cfg.tilt) this.tiltIn();
    this.render(this.time.now);
  }

  // ---------- 物理（平らなコース） ----------
  buildPhysics() {
    const { L, H } = this;
    this.solids = this.physics.add.staticGroup();
    const box = (s, w, h0, h1) => {
      const z = this.add.zone(s + w / 2, FLOOR - (h0 + h1) / 2, w, h1 - h0);
      this.solids.add(z);
      return z;
    };
    // 床（穴と水たまりのところはあける）。出口の穴にはふた。水たまりには底
    const holes = [...this.features.holes, ...this.features.pools, this.exitHole].sort((a, b) => a.s - b.s);
    for (const pl of this.features.pools) box(pl.s, pl.w, -pl.depth - 80, -pl.depth);
    this.allHoles = holes;
    let x = -64;
    for (const h of holes) {
      if (h.s > x) box(x, h.s - x, -80, 0);
      x = h.s + h.w;
    }
    box(x, L + 64 - x, -80, 0);
    this.lid = box(this.exitHole.s, this.exitHole.w, -12, 0);
    box(-64, L + 128, H, H + 80); // 天井
    box(-64, 64, -80, H + 80); // 入り口の後ろの壁（マグマの湧き出す所）
    box(L, 64, -80, H + 80); // 1周した所の壁
    for (const b of this.features.blocks) b.zone = box(b.s, b.w, b.h0 ?? 0, b.h1);

    // 床の穴（タイルごと）と、天井の割れ目（タイルごと）を先に決めておく
    const n = Math.round(L / T);
    this.tileCount = n;
    this.floorAt = new Uint8Array(n).fill(1);
    for (const h of holes) for (let i = Math.round(h.s / T); i < Math.round((h.s + h.w) / T); i++) this.floorAt[((i % n) + n) % n] = 0;
    this.crackAt = new Uint8Array(n);
    for (let i = 0; i < n; ) {
      const gap = 9 + Math.floor(hash(i) * 14);
      const w = 1 + Math.floor(hash(i + 0.5) * 2.4);
      for (let k = 0; k < w && i + gap + k < n; k++) this.crackAt[i + gap + k] = 1;
      i += gap + w;
    }
    for (let i = 0; i < SHAFT_W / T; i++) this.crackAt[i] = 2; // 入り口の縦穴
    for (const [a, b] of this.features.cracks) for (let i = Math.round(a / T); i < Math.round(b / T); i++) this.crackAt[((i % n) + n) % n] = 1;

    const p = new Player(this, START_S, FLOOR - this.H + 30, this.planet.gravity);
    this.player = p;
    p.setVisible(false);
    p.setFlipX(false);
    // 着地の手ざわり（土ぼこり）は、曲げた画面の上の足元に出す
    p.onLand = (speed) => {
      Sound.play('land');
      p.squashUntil = this.time.now + 120;
      const q = this.toScreen(p.x, FLOOR - p.y);
      dust(this, q.x, q.y, { count: speed > 400 ? 8 : 5, depth: 21 });
    };
    if (this.cfg.tailwind) p.tailwind = { dir: 1, ...this.cfg.tailwind };
    this.physics.add.collider(p, this.solids);
    if (this.features.mirrorWall) this.physics.add.collider(p, this.features.mirrorWall);
  }

  // ---------- 曲げて描く ----------
  // コースの位置 s・高さ h → 画面の位置と向き
  toScreen(s, h) {
    const L = this.L;
    let d = (s - this.viewS) % L;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    const a = (this.sign * d) / this.R;
    const r = this.R - h;
    return { x: this.CX + r * Math.sin(a), y: this.CY + r * Math.cos(a), rot: -a, a };
  }

  // 画面に映っている範囲（傾けたときは傾いた範囲）の、円の中心から見た角度の幅
  viewWindow() {
    const rot = this.cameras.main.rotation;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    let w = 0;
    let inside = true;
    const xs = [];
    for (const [sx, sy] of [[0, 0], [960, 0], [0, 540], [960, 540]]) {
      // 画面の隅 → 世界の位置（カメラの真ん中を中心に回す）
      const dx = sx - 480;
      const dy = sy - 270;
      const wx = 480 + dx * c + dy * s;
      const wy = 270 - dx * s + dy * c;
      xs.push([wx, wy]);
      w = Math.max(w, Math.abs(Math.atan2(wx - this.CX, wy - this.CY)));
    }
    // 円の中心が画面の中に入っていたら、ぐるりと全部
    const minX = Math.min(...xs.map((p) => p[0]));
    const maxX = Math.max(...xs.map((p) => p[0]));
    const minY = Math.min(...xs.map((p) => p[1]));
    const maxY = Math.max(...xs.map((p) => p[1]));
    if (!(this.CX > minX && this.CX < maxX && this.CY > minY && this.CY < maxY)) inside = false;
    this.visRect = { minX, maxX, minY, maxY };
    return inside ? Math.PI : Math.min(Math.PI, w + 0.12);
  }

  // 円弧の帯（s0〜s1、高さ h0〜h1）を塗る。1周の継ぎ目と、画面の外は切る
  sector(g, s0, s1, h0, h1, color, alpha = 1) {
    const { R, L, sign, win } = this;
    const r0 = Math.max(0, R - h0);
    const r1 = Math.max(0, R - h1);
    for (let k = -1; k <= 1; k++) {
      let u0 = (s0 + k * L - this.viewS) / R;
      let u1 = (s1 + k * L - this.viewS) / R;
      u0 = Math.max(u0, -win);
      u1 = Math.min(u1, win);
      if (u0 >= u1) continue;
      const a0 = sign > 0 ? u0 : -u1;
      const a1 = sign > 0 ? u1 : -u0;
      // Phaser の角度（x = cos、y = sin）に直す：a = 0 が真下
      const p0 = Math.PI / 2 - a1;
      const p1 = Math.PI / 2 - a0;
      g.fillStyle(color, alpha);
      g.beginPath();
      g.arc(this.CX, this.CY, r0, p0, p1, false);
      if (r1 > 0.5) g.arc(this.CX, this.CY, r1, p1, p0, true);
      else g.lineTo(this.CX, this.CY);
      g.closePath();
      g.fillPath();
    }
  }

  // 小さな四角（タイル・障害物）。四隅を曲げて描く
  quad(g, s0, s1, h0, h1, color, alpha = 1) {
    // 長い物（輪の歩道など）は、細かく分けて曲げる
    if (s1 - s0 > 48) {
      const n = Math.ceil((s1 - s0) / 32);
      for (let k = 0; k < n; k++) this.quad(g, s0 + ((s1 - s0) * k) / n, s0 + ((s1 - s0) * (k + 1)) / n + 0.5, h0, h1, color, alpha);
      return;
    }
    const a = this.toScreen(s0, h0);
    const b = this.toScreen(s1, h0);
    const c = this.toScreen(s1, h1);
    const d = this.toScreen(s0, h1);
    g.fillStyle(color, alpha);
    g.fillPoints([a, b, c, d], true);
  }

  // 画面に固定する文字（天王星で画面が傾いても、まっすぐ読めるように置き直す）
  placeHud() {
    const rot = this.cameras.main.rotation;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (const h of this.hud) {
      const dx = h.sx - 480;
      const dy = h.sy - 270;
      h.obj.setPosition(480 + dx * c + dy * s, 270 - dx * s + dy * c).setRotation(-rot);
    }
  }

  frameColor(i, row) {
    const st = this.planet.style;
    if (st === 'stripes') return Math.floor(i / 6) % 2 ? this.colors.frameB : this.colors.frameA;
    if (st === 'patches') return Math.sin(i * 0.31) + Math.sin(i * 0.17 + 1.3) + 0.5 * Math.sin(i * 0.7) > 0.35 ? this.colors.frameB : this.colors.frameA;
    return (i * 7 + row * 13) % 5 === 0 ? this.colors.frameB : this.colors.frameA;
  }

  render(time) {
    const g = this.g;
    const p = this.player;
    const { L, H, colors } = this;
    this.viewS = p.x;
    this.win = this.viewWindow();
    const n = this.tileCount;
    g.clear();

    // 星の外側（床の下）：その惑星の色で明るく光る。ゆっくり脈打つ
    const pulse = 0.5 + 0.5 * Math.sin(time / 700);
    g.fillStyle(mix(colors.outer, colors.outerHi, pulse * 0.5), 1).fillRect(-700, -700, 2400, 2000);
    // トンネルの中（床から天井まで）
    this.sector(g, this.viewS - Math.PI * this.R, this.viewS + Math.PI * this.R, 0, H, colors.tunnel);
    // 部屋の中（天井の奥）は溶岩で満たされ、オレンジに光る
    // 星が進むほど明るく、速く脈打つ（ボスの感情の高まり）
    const lp = 0.5 + 0.5 * Math.sin(time / (700 - this.level * 70));
    g.fillStyle(mix(LAVA, 0xfff0a0, Math.min(0.85, 0.2 + this.level * 0.08 + 0.3 * lp)), 1).fillCircle(this.CX, this.CY, Math.max(0, this.R - H));
    this.features.drawInterior(g, time);

    const i0 = Math.floor((this.viewS - this.win * this.R) / T) - 1;
    const i1 = Math.ceil((this.viewS + this.win * this.R) / T) + 1;
    // 天井：タイル2段と、その奥の岩。ところどころ割れていて、割れ目から部屋の中の溶岩が見える
    let runStart = null;
    for (let i = i0; i <= i1 + 1; i++) {
      const ic = ((i % n) + n) % n;
      const solid = i <= i1 && !this.crackAt[ic];
      if (solid && runStart === null) runStart = i;
      if (!solid && runStart !== null) {
        this.sector(g, runStart * T, i * T, H + CEIL_ROWS * T, H + CEIL_BAND, colors.rock);
        runStart = null;
      }
      if (i > i1) break;
      if (solid) {
        for (let r = 0; r < CEIL_ROWS; r++) this.quad(g, i * T, i * T + T, H + r * T, H + r * T + T, this.frameColor(ic, r + 5));
        this.quad(g, i * T, i * T + T, H, H + 2, shade(this.frameColor(ic, 5), 0.7));
      } else {
        // 割れ目のふちが溶岩の光で明るい
        this.quad(g, i * T, i * T + T, H, H + CEIL_ROWS * T, LAVA_HI, Math.min(0.95, (0.25 + 0.2 * pulse) * (1 + this.level * 0.22)));
      }
    }
    // 床：タイル2段（穴のところはない）。上を流れる縞（ランニングマシン）
    for (let i = i0; i <= i1; i++) {
      const ic = ((i % n) + n) % n;
      if (!this.floorAt[ic]) continue;
      for (let r = 0; r < FLOOR_ROWS; r++) this.quad(g, i * T, i * T + T, -r * T - T, -r * T, this.frameColor(ic, r));
      this.quad(g, i * T, i * T + T, -2, 0, shade(this.frameColor(ic, 0), 1.3));
    }
    const beltPhase = ((-this.belt % T) + T) % T;
    for (let i = i0; i <= i1; i++) {
      const s = i * T + beltPhase;
      if (!this.floorAt[((Math.floor(s / T) % n) + n) % n]) continue;
      this.quad(g, s, s + 5, -5, -3, 0xffffff, 0.35);
    }
    // 床の穴：底の溶岩
    for (const h of this.features.holes) this.sector(g, h.s, h.s + h.w, -FLOOR_ROWS * T, -FLOOR_ROWS * T - 10, LAVA, 0.9);

    // 入り口の縦穴（天井の上へ抜ける）
    this.sector(g, 0, SHAFT_W, H, H + CEIL_BAND, shade(colors.tunnel, 0.6));

    // 出口の穴：星珠を取るまではふた（赤い灯り）、取ったら開いて、下の光が見える
    const ex = this.exitHole;
    if (this.orbTaken) {
      this.sector(g, ex.s, ex.s + ex.w, 0, -FLOOR_ROWS * T - 40, 0x000000);
      this.sector(g, ex.s + 8, ex.s + ex.w - 8, -FLOOR_ROWS * T, -FLOOR_ROWS * T - 40, colors.outerHi, 0.4 + 0.4 * pulse);
      // 下向きの矢印
      const tip = this.toScreen(ex.s + ex.w / 2, 8);
      const l = this.toScreen(ex.s + ex.w / 2 - 12, 26 + 6 * pulse);
      const r = this.toScreen(ex.s + ex.w / 2 + 12, 26 + 6 * pulse);
      g.fillStyle(0xffffff, 0.8).fillTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
    } else {
      this.quad(g, ex.s, ex.s + ex.w, -12, 0, 0x4a4e58);
      for (let k = 0; k < 4; k++) this.quad(g, ex.s + 6 + k * 15, ex.s + 10 + k * 15, -10, -2, 0x2a2c34);
      this.quad(g, ex.s + ex.w / 2 - 4, ex.s + ex.w / 2 + 4, 0, 6, 0xff3020, 0.6 + 0.4 * pulse);
    }

    this.features.drawBack(g, time);
    this.minions.draw(time);

    // マグマ：入り口から追ってくる。先端は泡立つ
    const m = this.magma;
    {
      // 先端が入り口の縦穴を越えたら、縦穴からも流れ落ちる（部屋の溶岩があとから注ぎ込む）
      const fall = Math.min(1, Math.max(0, m / SHAFT_W));
      if (fall > 0) this.sector(g, 6, SHAFT_W - 6, -10, H + CEIL_BAND, LAVA, 0.85 * fall);
      // 溶岩の後ろの端（1周の継ぎ目より後ろは、コースの終わりの側に重なるので、長さを半周ちょっとまでにする）
      const tail = Math.max(START_S - this.cfg.magmaSpeed * LEAD - 400, m - L * 0.55);
      {
        // 先端の前の、熱い光（床に近いほど明るい）
        for (let k = 1; k <= 4; k++) this.sector(g, m, m + k * 26, 0, H * (0.35 + k * 0.1), LAVA_HI, 0.06);
        this.sector(g, tail, m, -1, H, LAVA);
        // 表面の黒っぽい流れ（ゆっくり動く筋）
        for (let k = 0; k < 4; k++) {
          const hh = H * (0.15 + 0.2 * k) + 6 * Math.sin(time / 400 + k * 2);
          this.sector(g, tail, Math.max(tail, m - 20 - k * 14), hh, hh + 5, 0x9a2008, 0.55);
        }
        // 先端は泡立つ
        for (let k = 0; k < 7; k++) {
          const hh = (k / 6) * H;
          const q = this.toScreen(m + 5 * Math.sin(time / 120 + k * 1.7), hh);
          g.fillStyle(k % 2 ? LAVA_HI : LAVA, 1).fillCircle(q.x, q.y, 9 + 4 * Math.sin(time / 90 + k));
        }
      }
    }

    // 星珠
    if (!this.orbTaken) {
      const q = this.toScreen(this.orbS, ORB_HEIGHT + 4 * Math.sin(time / 300));
      this.orb.setPosition(q.x, q.y).setRotation(q.rot).setVisible(true);
    } else this.orb.setVisible(false);

    // プレイヤー（見た目だけ。物理の体は画面の外）
    const q = this.toScreen(p.x, FLOOR - p.y);
    this.pv
      .setPosition(q.x, q.y)
      .setRotation(q.rot)
      .setFlipX(this.sign > 0 ? p.flipX : !p.flipX)
      .setScale(p.scaleX, p.scaleY);
    if (p.isTinted) this.pv.setTint(p.tintTopLeft);
    else this.pv.clearTint();

    this.mid.clear();
    this.features.drawMid(this.mid, time);
    this.front.clear();
    this.features.drawFront(this.front, time);

    // マグマとの距離が分かる赤い光（画面の後ろ側の端）。近いほど強い
    const e = this.edge;
    e.clear();
    // 光り始める距離は、マグマの速さで 5 秒ぶん（スタートの瞬間から、後ろがうっすら赤い）
    const dist = p.x - this.magma;
    const k = Math.min(1, Math.max(0, 1 - dist / (this.cfg.magmaSpeed * 5)));
    this.edgeK = k;
    if (k > 0.01) {
      const v = this.visRect;
      const back = this.sign > 0 ? v.minX : v.maxX;
      const dir = this.sign > 0 ? 1 : -1;
      const flick = 0.85 + 0.15 * Math.sin(time / 60);
      // 見た目の強さは平方根で持ち上げる（遠くても、スタート時にはっきり赤い。木星のようにマグマが画面の外でも分かる）
      const kv = Math.sqrt(k);
      for (let j = 0; j < 10; j++) {
        const x = back + dir * j * 14;
        e.fillStyle(0xff2a08, kv * flick * 0.55 * (1 - j / 10)).fillRect(dir > 0 ? x : x - 14, v.minY - 20, 14, v.maxY - v.minY + 40);
      }
    }
    // 最初の1回だけ：進む向きの大きな矢印（コースに沿って描くので、逆回り・傾いた星でも前を指す）
    if (this.arrowAt !== null) {
      const t = (time - this.arrowAt) / ARROW_MS;
      if (t >= 1) this.arrowAt = null;
      else {
        const a = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        const s0 = p.x + 40 + 16 * Math.sin(t * Math.PI * 2);
        const hm = Math.min(H * 0.5, 90);
        this.quad(e, s0, s0 + 80, hm - 12, hm + 12, 0xffffff, 0.9 * a);
        const tip = this.toScreen(s0 + 130, hm);
        const up = this.toScreen(s0 + 76, hm + 34);
        const dn = this.toScreen(s0 + 76, hm - 34);
        e.fillStyle(0xffffff, 0.9 * a).fillTriangle(tip.x, tip.y, up.x, up.y, dn.x, dn.y);
      }
    }
    this.placeHud();
  }

  // 星珠：透明な水色の珠の中に、その惑星の天文記号が光る
  makeStarOrb() {
    const c = this.add.container(0, 0).setDepth(19);
    const g = this.add.graphics();
    g.fillStyle(0x9ae8ff, 0.18).fillCircle(0, 0, 17);
    g.fillStyle(0xbff4ff, 0.32).fillCircle(0, 0, 12);
    g.lineStyle(2, 0xe8fcff, 0.85).strokeCircle(0, 0, 12);
    g.fillStyle(0xffffff, 0.85).fillCircle(-4, -5, 2.4);
    const sym = this.add
      .text(0, 1, STAR_SYMBOLS[this.pid] ?? '★', { fontFamily: 'serif', fontSize: '14px', color: '#fffbe0', stroke: '#2a8ab8', strokeThickness: 2 })
      .setOrigin(0.5);
    c.add([g, sym]);
    this.tweens.add({ targets: sym, alpha: { from: 0.65, to: 1 }, duration: 500, yoyo: true, repeat: -1 });
    return c;
  }

  magmaActive() {
    return this.magmaRunning;
  }

  invincible() {
    return !!this.registry.get('bossInvincible');
  }

  showHud(text, ms = 2600) {
    const t = this.hudText;
    t.setText(text);
    this.tweens.killTweensOf(t);
    t.setAlpha(0);
    this.tweens.chain({ targets: t, tweens: [{ alpha: 1, duration: 200 }, { alpha: 0, duration: 600, delay: ms }] });
  }

  // ---------- 毎フレーム ----------
  update(time, delta) {
    if (this.__hitStop) return;
    const p = this.player;
    const dt = Math.min(delta, 50) / 1000;
    const paused = this.busy;

    // 床の流れ（ランニングマシン）：地面に立っている間だけ、後ろへ運ばれる
    this.belt += this.cfg.drag * dt;
    p.conveyX = p.onGround ? -this.cfg.drag : 0;
    p.windX = 0;
    p.mirrored = false;
    this.features.update(time, dt, p, paused);
    this.minions.update(time, dt, p, paused);
    // 金星は逆回りなので左へ走る（左キーで前へ）。鏡ゾーンではさらに反転する
    if (this.cfg.reverse && !this.cfg.tilt) p.mirrored = !p.mirrored;
    p.update(time);

    if (!paused) {
      // マグマ：着地して走り出せる瞬間から、コース上を一定の速さで進む
      if (!this.magmaRunning && p.onGround) {
        this.magmaRunning = true;
        if (!this.arrowShown) {
          this.arrowShown = true;
          this.arrowAt = time;
        }
      }
      if (this.magmaRunning) this.magma = Math.min(this.L, this.magma + this.cfg.magmaSpeed * dt);
      if (this.magmaActive() && p.body.left < this.magma && !this.invincible()) this.hurtMagma();

      // 星珠を取る
      if (!this.orbTaken && Math.abs(p.x - this.orbS) < 18 && Math.abs(FLOOR - p.body.center.y - ORB_HEIGHT) < 30) this.takeOrb();

      // 床の穴に落ちた：出口の穴なら外へ、溶岩の穴ならミス
      const inPool = this.features.pools.some((pl) => p.x > pl.s && p.x < pl.s + pl.w);
      if (p.y > FLOOR + 30 && !inPool) {
        const ex = this.exitHole;
        if (this.orbTaken && p.x > ex.s && p.x < ex.s + ex.w) this.exit();
        else if (this.invincible()) {
          p.body.reset(p.x + 60, FLOOR - 120);
        } else this.hurtHole();
      }
    }

    // ボスの感情の高まり：星が進むほど、ときどき画面が揺れる（間隔が短く、強く）
    if (this.level > 0 && time > this.nextRumble && !this.busy) {
      this.nextRumble = time + Math.max(1400, 6000 - this.level * 750) * (0.7 + Math.random() * 0.6);
      this.cameras.main.shake(260 + this.level * 40, 0.0015 + this.level * 0.0007);
    }

    // うなり：マグマが近いほど大きい
    this.hum.setLevel(this.magmaActive() ? 0.12 + 0.88 * (this.edgeK ?? 0) ** 1.4 : 0);
    this.render(time);
  }

  takeOrb() {
    this.orbTaken = true;
    this.lid.body.enable = false;
    Sound.play('starOrb');
    const q = this.toScreen(this.orbS, ORB_HEIGHT);
    sparkle(this, q.x, q.y, { color: 0xc8f4ff });
    this.cameras.main.flash(160, 180, 230, 255);
    this.showHud('出口が開いた');
    this.bossSay(this.voice.orb, this.voice.orbO);
  }

  // ボスの声（流れを止めない字幕。HudScene が出すので、暗転しても残る）
  bossSay(text, o = {}) {
    if (text) this.game.events.emit('boss-say', text, o);
  }

  // ---------- 攻撃を受けた（systems/Run.js）。死なずに弾かれて、1秒点滅 ----------
  // 障害物（炎・影・雷など）：少し後ろへ弾かれる
  hurt() {
    if (this.busy) return;
    Run.hit(this, this.player, { knock: { vx: -200, vy: -260 }, blink: this.pv });
  }

  // マグマに追いつかれた：前へ押し出される（そのまま走り続けられる）
  hurtMagma() {
    if (this.busy) return;
    const p = this.player;
    const ahead = this.magma + Math.max(120, this.cfg.magmaSpeed * 1.5);
    const push = () => {
      p.body.reset(Math.max(p.x, ahead), Math.min(p.y, FLOOR) - 2);
      p.body.setVelocity(0, -260);
    };
    if (Run.hit(this, p, { push, blink: this.pv }) === 'ignored' && p.body.left < this.magma) push();
  }

  // 溶岩の穴に落ちた：穴の先の床へ押し出される（点滅中にまた落ちても、押し出すだけ）
  hurtHole() {
    if (this.busy) return;
    const p = this.player;
    const h = this.features.holes.find((o) => p.x > o.s - 24 && p.x < o.s + o.w + 24);
    const x = h ? h.s + h.w + 28 : p.x + 80;
    const push = () => {
      p.body.reset(x, FLOOR - 40);
      p.body.setVelocity(0, -220);
    };
    if (Run.hit(this, p, { push, blink: this.pv }) === 'ignored') push();
  }

  // ミス（今は使っていない：攻撃を受けても入り口からやり直しにはならない）
  async miss() {
    if (this.busy) return;
    this.busy = true;
    const p = this.player;
    p.lock();
    p.body.setVelocity(0, 0);
    p.body.setAllowGravity(false);
    p.setTint(0x5a1010);
    hitStop(this, 110);
    this.cameras.main.flash(220, 170, 30, 20);
    this.cameras.main.shake(260, 0.008);
    Sound.play('miss');
    await this.wait(550);
    const cam = this.cameras.main;
    cam.fadeOut(260, 0, 0, 0);
    await this.wait(300);
    p.clearTint();
    p.body.setAllowGravity(true);
    // 星珠を取った後なら星珠の位置から、取る前なら入り口から。どちらもマグマは LEAD 秒ぶん後ろに戻し、着地したら動き出す
    const from = this.orbTaken ? this.orbS : START_S;
    p.body.reset(from, this.orbTaken ? FLOOR : FLOOR - this.H + 30);
    this.magma = from - this.cfg.magmaSpeed * LEAD;
    this.magmaRunning = false;
    p.setVelocity(0, 0);
    p.setFlipX(false);
    this.features.reset();
    cam.fadeIn(300, 0, 0, 0);
    await this.wait(300);
    this.busy = false;
    p.unlock();
  }

  // 出口の穴に落ちた：この星の星珠を持っている状態をセーブして、部屋のエレベーターの真上へ
  async exit() {
    if (this.busy) return;
    this.busy = true;
    this.ended = true;
    const p = this.player;
    p.lock();
    Sound.play('fall');
    const st = GameState.data;
    GameState.set({ starOrbs: [...new Set([...(st.starOrbs ?? []), this.pid])] });
    // 出口に飛び込んだときのボスの声（木星だけは声なし。遠くで低いうなり）
    if (this.voice.exit) this.bossSay(this.voice.exit, this.voice.exitO);
    else Sound.play('deepHum', { dur: 2.5 });
    this.hum.stop(0.6);
    const cam = this.cameras.main;
    cam.fadeOut(600, 0, 0, 0);
    await this.wait(650);
    this.scene.start('PlanetStage', { entry: 'wheelReturn', planet: this.pid });
  }

  // 天王星：回し車に入るとき「ガン」と90°傾き、傾いたまま走る
  async tiltIn() {
    const cam = this.cameras.main;
    const p = this.player;
    this.busy = true;
    p.lock();
    await this.wait(380);
    const t = this.add
      .text(0, 0, 'ガン！', { fontFamily: FONT, fontSize: '56px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(950);
    const item = { obj: t, sx: 480, sy: 200 };
    this.hud.push(item);
    this.tweens.add({
      targets: t,
      scale: { from: 1.4, to: 1 },
      alpha: { from: 1, to: 0 },
      duration: 900,
      onComplete: () => {
        this.hud = this.hud.filter((h) => h !== item);
        t.destroy();
      },
    });
    Sound.play('slam');
    cam.shake(380, 0.012);
    await new Promise((r) => this.tweens.add({ targets: cam, rotation: Math.PI / 2, duration: 520, ease: 'Back.easeOut', onComplete: r }));
    this.busy = false;
    p.unlock();
  }

  wait(ms) {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  cleanup() {
    this.hum?.stop(0.3);
    this.features.destroy();
    this.minions?.destroy();
  }
}
