// 傾いた部屋（天王星）の雪山（DESIGN.md「天王星」）。stage.snow を読む。座標は「円の左上 = (0,0)」のタイル座標。
//
// 芯の一言：吹雪は敵であり、動力でもある
//   - 吹雪の周期（静か10秒 → 予兆3秒 → 吹雪4秒。いつも同じ）。上の平地は山の陰で吹雪が届かない（雪崩の場面の1回だけ例外）
//   - 吹雪のあいだ、風よけ（自分の左、体の高さを覆う岩・崖・氷塊）の後ろにいなければ、0.5秒で凍る（死なない）
//   - 凍っているあいだは動けない。凍った体は風で右へ押される：氷・薄氷の上は何かに当たるまで滑る、雪の上は止まったまま
//   - 氷塊（2×2マス）：押して動かす。雪の上は押しているあいだだけ、氷の上は何かに当たるまで滑る。風では動かない。
//     氷の上で氷塊がほかの氷塊にぶつかると、ぶつかった方は止まり、ぶつけられた方が勢いをもらって滑る（凍った自分は、当たったら止まるだけ）
//   - 薄氷：歩くと割れて下の水に落ちる（区間2の入り口の岸へ戻される）。凍った体と氷塊は割れずに滑って渡れる
//   - 雪庇の棚：乗ると1秒で崩れる（しばらくすると積もり直す）
//   - ロープ：引くと、その区間の氷塊がすべて元の場所に戻る
//   - 雪崩の場面：平地の右の端の雪庇に刺さったサングラスを↑で引くと、吹雪が来て凍り、足元の雪庇が崩れて、山の底まで落ちる
//   - 玉の側は、跳んでも届かない崖の上（崖の上からは飛び降りて戻る一方通行）。崖のふもとのクレバスに落ちたら、横たわる者の側の岸へ戻される。
//     崖のそばに大きなつららが垂れ下がっている（見た目だけ）
// 逃走パート（mode 'escape'）：吹雪はやみ、空が赤い。つららが倒れて、クレバスをまたいで崖へ登る斜めの坂になる。玉の側では熱風が吹く
// （吹雪と同じ決まりで、凍るかわりに右へ押し戻される）
import Phaser from 'phaser';
import { FONT, TILE } from '../config/planets.js';
import { PAD, T } from '../systems/CircleMap.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { dust, sparkle } from '../systems/Feel.js';
import { OBSERVERS } from '../config/story.js';

const FREEZE_MS = 500; // 吹雪にさらされてから凍りきるまで（氷が育つ）
const SHELTER = 40; // 風よけ：自分の左、この距離（px）までに体の高さを覆う物があれば平気
const WIND_SLIDE = 170; // 凍った体が氷の上を右へ滑る速さ（px/秒）
const WIND_AIR = 90; // 凍った体が空中で右へ流される速さ
const BLOCK_SLIDE = 220; // 氷塊が氷の上を滑る速さ
const BLOCK_PUSH = 72; // 雪の上で押しているあいだ動く速さ
const BLOCK_FALL = 480;
const PUSH_HOLD = 120; // 押し始めてから動きだすまで（ms）
const THIN_WALK_MS = 500; // 薄氷の上を歩いて割れるまで
const THIN_BACK_MS = 2600; // 割れた薄氷が張り直すまで
const CORNICE_MS = 1000; // 雪庇の棚に乗ってから崩れるまで
const CORNICE_BACK_MS = 4500; // 崩れた雪庇が積もり直すまで
const SLIP = new Set([T.ICE, T.THIN_ICE]);
// uranus3.md
const FROST_SLIDE = 120; // 霜の床の上を氷塊が滑る速さ（人の走る速さ 180 より遅い。押してから走って追い越せる）
const BALL_GROW = 5; // 雪玉が雪の上をこれだけ（マス）転がるたびに、1段大きくなる（1 → 2 → 3）
const RIME_MS = 3000; // 吹雪が終わってから、霧氷の枝が崩れ落ちるまで
const RIME_BLINK = 900; // 崩れる前の点滅

// ハーシェルの望遠鏡（天王星）：横倒しで、太陽のほう（左）を向いて雪の上に置いてある（RoomFeatures の notes の telescope で lying: true）
export function drawLyingTelescope(scene, x, y, fallen = false) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.lineStyle(2, 0x5a4a30).lineBetween(8, 16, 14, 4).lineBetween(14, 4, 22, 16); // 倒れた三脚
  g.fillStyle(0xb88a40).fillRect(-26, 6, 40, 7); // 真鍮の筒（左が筒の先）
  g.fillStyle(0xd8aa58).fillRect(-26, 6, 40, 2);
  g.fillStyle(0x8a6a30).fillRect(-30, 5, 5, 9).fillRect(12, 7, 6, 5);
  if (!fallen) g.fillStyle(0xf4feff, 0.9).fillRect(-24, 4, 30, 2); // 筒の上に積もった雪
  if (fallen) g.setAngle(8); // 逃走パート：持ち主のいない望遠鏡が、傾いて倒れている
  return g;
}

export function uranusProgress() {
  return GameState.data.obs?.uranus ?? {};
}

function setUranus(patch) {
  GameState.set({ obs: { ...(GameState.data.obs ?? {}), uranus: { ...uranusProgress(), ...patch } } });
}

function lerpColor(a, b, k) {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  return Phaser.Display.Color.GetColor(ca.red + (cb.red - ca.red) * k, ca.green + (cb.green - ca.green) * k, ca.blue + (cb.blue - ca.blue) * k);
}

function ensureTextures(scene) {
  if (scene.textures.exists('snow-block')) return;
  // 氷塊（2×2マス）：青緑の透けた氷。白い照り返しと、中のひび
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x9fe4e0).fillRect(0, 0, 32, 32);
  g.fillStyle(0xc8f6f2).fillRect(2, 2, 28, 6);
  g.fillStyle(0x6cc2c0).fillRect(0, 26, 32, 6);
  g.fillStyle(0xffffff, 0.9).fillRect(4, 4, 7, 2).fillRect(4, 6, 2, 9);
  g.lineStyle(1, 0x4a9aa0, 1).strokeRect(0.5, 0.5, 31, 31);
  g.lineStyle(1, 0x5aaab0, 0.8).lineBetween(18, 8, 22, 16).lineBetween(22, 16, 17, 24).lineBetween(22, 16, 27, 19);
  g.generateTexture('snow-block', 32, 32);
  g.destroy();
  // 雪玉（1〜3マス）：白い玉。左上が明るく、右下に青い影（段々）
  for (const n of [1, 2, 3]) {
    const S = n * 16;
    const b = scene.make.graphics({ x: 0, y: 0 }, false);
    const r = S / 2;
    for (let y = 0; y < S; y += 2) {
      for (let x = 0; x < S; x += 2) {
        const dx = x + 1 - r;
        const dy = y + 1 - r;
        const d = Math.hypot(dx, dy);
        if (d > r - 0.5) continue;
        const shade = (dx + dy) / (r * 2); // 右下ほど暗い
        const col = shade > 0.35 ? 0xb8d4e4 : shade > 0.05 ? 0xdcecf4 : shade > -0.3 ? 0xf2f8fc : 0xffffff;
        b.fillStyle(col).fillRect(x, y, 2, 2);
      }
    }
    b.fillStyle(0x9ab8cc).fillRect(r - 2, S - 2, 4, 2);
    b.generateTexture(`snowball-${n}`, S, S);
    b.destroy();
  }
  // 画面のふちが白く凍る（予兆と吹雪）
  const tex = scene.textures.createCanvas('frost-edge', 480, 270);
  const ctx = tex.getContext();
  const grad = ctx.createRadialGradient(240, 135, 90, 240, 135, 300);
  grad.addColorStop(0, 'rgba(235,250,255,0)');
  grad.addColorStop(0.55, 'rgba(225,246,255,0.25)');
  grad.addColorStop(1, 'rgba(245,252,255,0.95)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 480, 270);
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 170 + Math.random() * 120;
    const x = 240 + Math.cos(a) * r * 1.2;
    const y = 135 + Math.sin(a) * r * 0.62;
    ctx.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.5})`;
    ctx.fillRect(x, y, 1 + Math.random() * 3, 1);
  }
  tex.refresh();
}

export class SnowMountain {
  constructor(scene, { cfg, cm, toWorld, layer, player, objects, colliders, mode }) {
    this.scene = scene;
    this.cfg = cfg;
    this.cm = cm;
    this.toWorld = toWorld;
    this.layer = layer;
    this.player = player;
    this.objects = objects;
    this.colliders = colliders;
    this.escape = mode === 'escape';
    // グリッド（PAD を足した座標）→ ワールド（左上）
    this.gx = (c) => toWorld(c - PAD, 0)[0];
    this.gy = (r) => toWorld(0, r - PAD)[1];
    this.stormTop = toWorld(0, cfg.plateauRow + 1)[1]; // 足がこれより下なら、吹雪の届く山道
    this.deepTop = cfg.deepRow ? toWorld(0, cfg.deepRow)[1] : Infinity; // 足がこれより下は深い層（吹雪は届かない。DeepIce の吹き上げ）
    this.onCrevasse = null; // クレバスに落ちたとき（DeepIce：玉が落ちたあとは、深い層へ飛び込む。true なら岸へ戻さない）
    this.zoneK = 0;
    this.exposure = 0;
    this.frozen = false;
    this.crackMs = 0;
    this.prevVy = 0;
    this.broken = []; // 割れた薄氷 { c, r, at }
    ensureTextures(scene);
    const [rcx, rcy] = toWorld(cm.R, cm.R);
    this.center = { x: rcx, y: rcy, r: cm.R * TILE };

    this.drawSky();
    this.drawShadowsAndRime();
    this.flags = (cfg.flags ?? []).map((f) => this.makeFlag(f));
    (cfg.trees ?? []).forEach((t) => this.drawTree(t));
    const avalanche = !!uranusProgress().avalanche;
    if (this.escape || avalanche) this.removeCornice();
    this.makeCurtain();
    this.makeOverlays();
    this.cornices = this.findCornices();
    const cv = cfg.crevasse;
    this.crevasse = { x0: this.gx(PAD + cv.col0), x1: this.gx(PAD + cv.col1 + 1), y: this.gy(PAD + cv.row), y1: this.gy(PAD + cv.rowEnd + 1), left: cv.left, right: cv.right };
    const lk = cfg.lake;
    this.voids = [{ ...this.crevasse, kind: 'crevasse' }];
    if (!this.escape) this.voids.push({ x0: this.gx(PAD + lk.col0), x1: this.gx(PAD + lk.col1 + 1), y: this.gy(PAD + lk.row), y1: this.gy(PAD + lk.rowEnd + 1), back: lk.back, kind: 'lake' });
    // uranus3.md：区間Aの穴・区間4の薄氷の下の水（kind 'pit' は穴に落ちた、'lake' は水に落ちた）
    if (!this.escape) for (const v of cfg.voids ?? []) this.voids.push({ x0: this.gx(PAD + v.col0), x1: this.gx(PAD + v.col1 + 1), y: this.gy(PAD + v.row), y1: this.gy(PAD + v.rowEnd + 1), back: v.back, kind: v.kind ?? 'lake' });
    if (!this.escape) for (const v of cfg.deepVoids ?? []) this.voids.push({ x0: this.gx(PAD + v.col0), x1: this.gx(PAD + v.col1 + 1), y: this.gy(PAD + v.row), y1: this.gy(PAD + v.rowEnd + 1), back: v.back, kind: 'lake' });
    this.lastGroundX = player.x;

    if (this.escape) {
      this.setupEscape();
      return;
    }
    this.frostCells = new Set();
    for (const f of cfg.frost ?? []) for (let c = f.col0; c <= f.col1; c++) this.frostCells.add(`${PAD + c},${PAD + f.row}`);
    this.blocks = [...(cfg.blocks ?? []).map((b) => this.makeBlock(b)), ...(cfg.snowballs ?? []).map((b) => this.makeBlock(b, 'ball'))];
    this.drawFrost();
    this.makeUpdrafts();
    this.makeBranches();
    this.makeDrifts();
    this.ropes = (cfg.ropes ?? []).map((r) => this.makeRope(r));
    if (!avalanche) this.makeSunglasses();
    // 吹雪の周期：雪崩の場面のあとから始まる。もう雪崩を見たあとなら、部屋に入ったときから（最初の「静か」はふつうの長さ）
    this.cycle = avalanche ? { start: scene.time.now, first: cfg.cycle.calm } : null;
    this.wind = Sound.start('blizzard');
    this.lastPhase = 'calm';
  }

  // ---------- 見た目 ----------
  // 空（円の内側）：上は深い紺、地平線（左の低い所に止まったままの小さな光）のあたりが明るい。縦に立った輪。遠くの雪山。
  // 逃走パートは、ボスの熱で赤い空
  drawSky() {
    const scene = this.scene;
    const { x: cx, y: cy, r } = this.center;
    const esc = this.escape;
    const top = esc ? 0x2a0608 : 0x061226;
    const horizon = esc ? 0xd8602a : 0x6a9eac;
    const low = esc ? 0x3a1208 : 0x1c3440;
    const hy = this.toWorld(0, 60)[1]; // 地平線の高さ
    const g = scene.add.graphics().setDepth(-4.9);
    for (let y = cy - r; y < cy + r; y += 8) {
      const dy = y + 4 - cy;
      const half = Math.sqrt(Math.max(0, r * r - dy * dy));
      const k = y < hy ? Phaser.Math.Clamp((y - (cy - r)) / (hy - (cy - r)), 0, 1) : Phaser.Math.Clamp((y - hy) / 900, 0, 1);
      const col = y < hy ? lerpColor(top, horizon, k * k) : lerpColor(horizon, low, Math.sqrt(k));
      g.fillStyle(col, 1).fillRect(cx - half, y, half * 2, 8);
    }
    this.objects.push(g);
    // 星（探索のときだけ）
    if (!esc) {
      const st = scene.add.graphics().setDepth(-4.85);
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * r * 0.95;
        const x = cx + Math.cos(a) * d;
        const y = cy + Math.sin(a) * d;
        if (y > hy - 200) continue;
        st.fillStyle(0xffffff, 0.25 + Math.random() * 0.5).fillRect(x, y, Math.random() < 0.2 ? 2 : 1, 1);
      }
      this.objects.push(st);
    }
    // 遠くの雪山（地平線の上の、ぎざぎざの影）
    const m = scene.add.graphics().setDepth(-4.8);
    const pts = [];
    for (let x = cx - r; x <= cx + r; x += 48) pts.push({ x, y: hy - 30 - Math.abs(Math.sin(x / 210)) * 120 - Math.abs(Math.sin(x / 77)) * 40 });
    pts.push({ x: cx + r, y: hy + 400 }, { x: cx - r, y: hy + 400 });
    m.fillStyle(esc ? 0x4a1a10 : 0x2a4a58, 0.9).fillPoints(pts, true);
    this.objects.push(m);
    // 左の地平線の低い所に、止まったまま動かない小さな光（極が光のほうを向いている。昼が42年続く）
    const [sx, sy] = this.toWorld(30, 57);
    const sun = scene.add.graphics({ x: sx, y: sy }).setDepth(-4.7);
    const sc = esc ? 0xffb070 : 0xfff6d8;
    sun.fillStyle(sc, 0.06).fillCircle(0, 0, 90);
    sun.fillStyle(sc, 0.12).fillCircle(0, 0, 44);
    sun.fillStyle(sc, 0.95).fillCircle(0, 0, 9);
    this.objects.push(sun);
    // 縦に立った輪（自転軸が98度傾いているので、輪も縦に見える）
    const [ox, oy] = this.toWorld(178, 44);
    const ring = scene.add.graphics({ x: ox, y: oy }).setDepth(-4.75);
    const rc = esc ? 0xff7a40 : 0xcff8f4;
    ring.lineStyle(5, rc, esc ? 0.32 : 0.16).strokeEllipse(0, 0, 40, 560);
    ring.lineStyle(2, rc, esc ? 0.7 : 0.45).strokeEllipse(0, 0, 30, 540);
    ring.lineStyle(1, rc, esc ? 0.45 : 0.3).strokeEllipse(0, 0, 18, 500);
    this.objects.push(ring);
  }

  // 長い影（止まったままの低い光は左にあるので、影はずっと右へ長い）と、霧氷（風上の左へ横に伸びる「エビのしっぽ」）
  drawShadowsAndRime() {
    const layer = this.layer;
    const solid = (c, r) => !!layer.getTileAt(c, r)?.collides;
    const sh = this.scene.add.graphics().setDepth(0.2);
    const rime = this.scene.add.graphics().setDepth(0.25);
    for (let r = PAD + 6; r < PAD + 92; r++) {
      for (let c = PAD + 8; c < PAD + 162; c++) {
        if (!solid(c, r)) continue;
        // 床の上面で、すぐ左に2マス以上の高さの物がある所から、右へ長い影
        if (!solid(c, r - 1) && solid(c - 1, r - 1) && solid(c - 1, r - 2)) {
          let n = 0;
          while (n < 9 && solid(c + n, r) && !solid(c + n, r - 1)) n++;
          for (let k = 0; k < n; k++) sh.fillStyle(0x08202c, 0.32 * (1 - k / 9)).fillRect(this.gx(c + k), this.gy(r), TILE, 3);
        }
        // 霧氷：岩や段の左上の角に、左へ伸びる白いとげ
        if (!solid(c - 1, r) && !solid(c, r - 1)) {
          const x = this.gx(c);
          const y = this.gy(r);
          rime.fillStyle(0xf4feff, 0.9).fillTriangle(x, y + 1, x, y + 5, x - 6, y + 2);
          rime.fillStyle(0xf4feff, 0.7).fillTriangle(x, y + 6, x, y + 9, x - 4, y + 7);
        }
      }
    }
    this.objects.push(sh, rime);
  }

  // 霧氷のついた旗竿：静かなときは旗が垂れていて、予兆で揺れはじめる（周期を読む手がかり）
  makeFlag(f) {
    const [x, y] = this.toWorld(f.col, f.row);
    const pole = this.scene.add.graphics({ x, y }).setDepth(0.6);
    pole.fillStyle(0x6a5a48).fillRect(-1, -46, 2, 46);
    pole.fillStyle(0xf4feff, 0.9).fillTriangle(-1, -44, -1, -38, -8, -42).fillTriangle(-1, -28, -1, -24, -6, -27);
    const flag = this.scene.add.graphics({ x, y: y - 44 }).setDepth(0.61);
    this.objects.push(pole, flag);
    return { flag, ph: Math.random() * 6 };
  }

  updateFlags(time, k) {
    for (const f of this.flags) {
      const g = f.flag;
      g.clear();
      // k = 0：垂れている、1：真横にはためく。予兆のあいだにだんだん揺れはじめる
      const a = Phaser.Math.Linear(1.35, 0.08, k) + Math.sin(time / (k > 0.5 ? 70 : 260) + f.ph) * (0.05 + 0.25 * k);
      const L = 18;
      const pts = [{ x: 1, y: 0 }];
      for (let i = 1; i <= 4; i++) {
        const d = (L * i) / 4;
        const wob = Math.sin(time / 60 + i * 1.3 + f.ph) * 2.2 * k;
        pts.push({ x: 1 + Math.cos(a) * d - Math.sin(a) * wob, y: Math.sin(a) * d + Math.cos(a) * wob });
      }
      for (let i = 4; i >= 0; i--) {
        const d = (L * i) / 4;
        pts.push({ x: 1 + Math.cos(a) * d - Math.sin(a) * 9 * (1 - i / 10), y: Math.sin(a) * d + Math.cos(a) * 9 });
      }
      g.fillStyle(this.escape ? 0x8a3a2a : 0xc84a3a, 1).fillPoints(pts, true);
    }
  }

  // 枯れ木（枝の左側に霧氷）
  drawTree(t) {
    const [x, y] = this.toWorld(t.col, t.row);
    const g = this.scene.add.graphics({ x, y }).setDepth(-0.4);
    g.lineStyle(3, 0x3a3028).lineBetween(0, 0, 1, -40);
    g.lineStyle(2, 0x3a3028).lineBetween(1, -22, 12, -32).lineBetween(1, -30, -9, -38).lineBetween(1, -14, -10, -20).lineBetween(1, -36, 6, -46);
    g.fillStyle(0xf4feff, 0.9);
    for (const [px, py] of [[0, -38], [-9, -38], [-10, -20], [0, -24], [0, -10], [7, -31]]) g.fillTriangle(px, py - 2, px, py + 2, px - 7, py);
    this.objects.push(g);
  }

  // 画面に貼りつく吹雪の見た目：横に流れる雪の筋・白いもや・ふちの凍り
  makeOverlays() {
    const scene = this.scene;
    this.streaks = Array.from({ length: 80 }, () =>
      scene.add
        .rectangle(Math.random() * 960, Math.random() * 540, 8 + Math.random() * 30, Math.random() < 0.3 ? 2 : 1, this.escape ? 0xffb070 : 0xffffff)
        .setScrollFactor(0)
        .setDepth(52)
        .setAlpha(0),
    );
    this.fog = scene.add.rectangle(0, 0, 960, 540, this.escape ? 0xd84a20 : 0xeaf8ff).setOrigin(0).setScrollFactor(0).setDepth(51).setAlpha(0);
    this.frost = scene.add.image(480, 270, 'frost-edge').setScale(2).setScrollFactor(0).setDepth(53).setAlpha(0);
    if (this.escape) this.frost.setTint(0xff8040);
    this.ice = scene.add.graphics().setDepth(10.5); // 体を包む氷
    this.crackG = scene.add.graphics().setDepth(0.7); // 薄氷のひび
    this.objects.push(...this.streaks, this.fog, this.frost, this.ice, this.crackG);
  }

  // 吹雪の強さ（0〜1）で、画面の見た目と風の音を変える
  drawWeather(delta, phase, k) {
    const z = this.zoneK;
    let s; // 雪の筋の濃さ
    let fog;
    let frost;
    let wind;
    if (phase === 'storm') {
      s = 0.9;
      fog = 0.24;
      frost = 0.85;
      wind = 1;
    } else if (phase === 'warn') {
      s = 0.15 + 0.5 * k;
      fog = 0.06 * k;
      frost = 0.6 * k;
      wind = 0.15 + 0.6 * k;
    } else {
      s = 0;
      fog = 0;
      frost = 0;
      wind = 0;
    }
    const speed = (phase === 'storm' ? 1400 : 300 + 800 * k) * (delta / 1000);
    for (const st of this.streaks) {
      st.x += speed * (0.6 + (st.width / 38) * 0.8);
      st.y += speed * 0.06;
      if (st.x > 990) {
        st.x = -40;
        st.y = Math.random() * 540;
      }
      st.setAlpha(s * z * (0.5 + (st.width / 38) * 0.5));
    }
    this.fog.setAlpha(fog * z);
    this.frost.setAlpha(frost * z);
    this.wind?.setLevel(wind * z * (this.scene.room?.hush ?? 1)); // hush：玉に手を伸ばす場面で、まわりの音を絞る（uranus-orb3.md）
  }

  // ---------- 吹雪の周期 ----------
  weatherAt(time) {
    const f = this.forced;
    const { calm, warn, storm } = this.cfg.cycle;
    if (f) {
      const t = time - f.start;
      if (t < warn) return { phase: 'warn', k: t / warn };
      return { phase: 'storm', k: 1 };
    }
    const c = this.cycle;
    if (!c) return { phase: 'calm', k: 0 };
    let t = time - c.start;
    if (t < c.first) return { phase: 'calm', k: 0 };
    t = (t - c.first) % (warn + storm + calm);
    if (t < warn) return { phase: 'warn', k: t / warn };
    if (t < warn + storm) return { phase: 'storm', k: 1 };
    return { phase: 'calm', k: 0 };
  }

  // ---------- 毎フレーム ----------
  update(time, delta, player, paused) {
    const p = player;
    if (this.escape) {
      this.updateEscape(time, delta, p, paused);
      return;
    }
    const w = this.weatherAt(time);
    this.dtMs = delta;
    const inZone = p.body.bottom > this.stormTop && p.body.bottom <= this.deepTop;
    const target = this.forced || inZone ? 1 : 0;
    this.zoneK += (target - this.zoneK) * Math.min(1, delta / 350);
    this.drawWeather(delta, w.phase, w.k);
    this.updateFlags(time, w.phase === 'storm' ? 1 : w.phase === 'warn' ? w.k : 0);
    // 予兆の始まり：霧氷がきしむ。吹雪の終わり：氷が割れて動ける。区間の外へ落ちた氷塊は元の場所へ
    if (w.phase !== this.lastPhase) {
      if (w.phase === 'warn' && (inZone || this.forced)) Sound.play('rimeCreak');
      if (w.phase === 'warn') this.crumbleDrifts(time);
      if (this.lastPhase === 'storm' && !this.forced) {
        if (this.frozen) this.thaw(p);
        for (const b of this.blocks) if (b.lost) b.pendingReset = true;
        this.rimeReady(time);
        this.formDrifts();
      }
      this.lastPhase = w.phase;
    }
    this.w = w;
    // 足元が氷・薄氷なら滑る（Player.js の onIce）
    p.onIce = this.slipUnder(p);
    if (!paused) {
      this.unstick(p);
      this.updateFreeze(delta, p, inZone);
      this.updateBlocks(time, delta, p);
      this.updateThinIce(time, delta, p);
      this.updateCornices(time, p);
      this.updateVoids(p);
    }
    this.updateRestore(time, p);
    this.updateBranches(time, w, p);
    this.updateDrifts(time);
    this.drawUpdrafts(time, w);
    this.prevVy = p.body.velocity.y;
  }

  // ---------- 凍る ----------
  sheltered(p) {
    const b = p.body;
    return [b.bottom - 6, b.bottom - 21].every((y) => {
      for (let x = b.left - 1; x >= b.left - SHELTER; x -= 4) if (this.solidAt(x, y)) return true;
      return false;
    });
  }

  solidAt(x, y) {
    if (this.layer.getTileAtWorldXY(x, y)?.collides) return true;
    return !!this.blocks?.some((bl) => x >= bl.s.x && x < bl.s.x + bl.n * TILE && y >= bl.s.y && y < bl.s.y + bl.n * TILE);
  }

  updateFreeze(delta, p, inZone) {
    if (this.frozen) {
      this.moveFrozen(p, delta);
      this.drawIce(p, 1);
      return;
    }
    const exposed = this.w.phase === 'storm' && inZone && !p.locked && !this.sheltered(p);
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
    if (this.floating) {
      this.floating = false;
      p.body.setAllowGravity(true);
    }
    this.exposure = 0;
    this.drawIce(p, 0);
    if (quiet) return;
    Sound.play('thaw');
    for (let i = 0; i < 10; i++) {
      const s = this.scene.add.rectangle(p.x + (Math.random() - 0.5) * 16, p.y - 13 + (Math.random() - 0.5) * 22, 3 + Math.random() * 3, 2 + Math.random() * 3, 0xd8fbff).setDepth(10.6);
      this.scene.tweens.add({ targets: s, x: s.x + (Math.random() - 0.5) * 50, y: s.y + 10 + Math.random() * 30, angle: Math.random() * 360, alpha: 0, duration: 450 + Math.random() * 250, onComplete: () => s.destroy() });
    }
  }

  // 凍った体：氷・薄氷・氷塊の上は、何かに当たるまで右へ滑る。雪の上は止まったまま。空中は右へ流される
  moveFrozen(p, delta) {
    const b = p.body;
    // 巻き上がる所（uranus3.md）：その場に浮いて止まる
    if (!p.onGround && this.inUpdraft(p)) {
      if (!this.floating) {
        this.floating = true;
        b.setAllowGravity(false);
      }
      b.setVelocity(0, 0);
      return;
    }
    if (this.floating) {
      this.floating = false;
      b.setAllowGravity(true);
    }
    const k = Math.min(1, (delta / 1000) * 5);
    if (p.onGround) {
      const slip = this.slipUnder(p, true);
      const blocked = b.blocked.right || b.touching.right;
      const target = slip && !blocked ? WIND_SLIDE : 0;
      b.velocity.x = slip ? b.velocity.x + (target - b.velocity.x) * k : 0;
      if (blocked) b.velocity.x = 0;
    } else {
      b.velocity.x += (WIND_AIR - b.velocity.x) * k;
    }
  }

  // 体を包む氷（k：0〜1。育っていく）
  drawIce(p, k) {
    const g = this.ice;
    g.clear();
    if (k <= 0) return;
    const w = 10 + 10 * k;
    const h = 14 + 18 * k;
    g.fillStyle(0xc8f4fa, 0.25 + 0.4 * k).fillRoundedRect(p.x - w / 2, p.y - h, w, h, 3);
    g.lineStyle(1, 0xffffff, 0.5 + 0.4 * k).strokeRoundedRect(p.x - w / 2, p.y - h, w, h, 3);
    if (k >= 1) g.fillStyle(0xffffff, 0.7).fillRect(p.x - w / 2 + 2, p.y - h + 3, 3, h - 8);
  }

  // 足元が氷・薄氷か（blocks：氷塊の上も数える。凍った体が滑るか）
  slipUnder(p, blocks = false) {
    const b = p.body;
    if (!p.onGround) return false;
    for (const x of [b.left + 1, b.center.x, b.right - 1]) {
      const t = this.layer.getTileAtWorldXY(x, b.bottom + 2);
      if (t?.collides && SLIP.has(t.index)) return true;
    }
    if (blocks) return this.blocks.some((bl) => Math.abs(b.bottom - bl.s.y) < 3 && b.right > bl.s.x && b.left < bl.s.x + bl.n * TILE);
    return false;
  }

  // ---------- 氷塊・雪玉 ----------
  // 氷塊は 2×2 マス。雪玉（uranus3.md C）は 1〜3 マス（n）で、雪の上を転がると大きくなる。どちらも同じ決まりで動く
  // （雪の上は押しているあいだだけ、氷の上は何かに当たるまで滑る、風では動かない）。
  // 霜の床（uranus3.md B）の上では、氷塊はゆっくり滑る（FROST_SLIDE。人が走って追い越せる）。
  // 凍った体は、氷塊にとって氷の床と同じ（くぼみに凍った体が入っていると、氷塊はその上を滑って渡る。uranus3.md B）
  makeBlock(def, kind = 'block') {
    const scene = this.scene;
    const n = kind === 'ball' ? (def.size ?? 1) : 2;
    const c = PAD + def.col;
    const r = PAD + def.row;
    const s = scene.physics.add.sprite(this.gx(c), this.gy(r), kind === 'ball' ? `snowball-${n}` : 'snow-block').setOrigin(0).setDepth(9.4).setImmovable(true);
    s.body.setAllowGravity(false);
    s.body.setSize(n * TILE, n * TILE, false);
    s.body.reset(this.gx(c), this.gy(r));
    this.colliders.push(scene.physics.add.collider(this.player, s));
    this.objects.push(s);
    const a = def.area;
    return { id: def.id, kind, n, home: { c, r, n }, c, r, s, state: 'rest', dir: 0, slide: false, rolled: 0, area: { c0: PAD + a.col0, c1: PAD + a.col1, r0: PAD + a.row0, r1: PAD + a.row1 }, hold: 0, lost: false };
  }

  // そのマスに、ほかの氷塊・雪玉があるか（動いている物は、行き先のマスも数える）
  blockAt(c, r, except = null) {
    return this.blocks.find((b) => {
      if (b === except) return false;
      const inside = (bc, br) => c >= bc && c <= bc + b.n - 1 && r >= br && r <= br + b.n - 1;
      return inside(b.c, b.r) || (b.state !== 'rest' && inside(b.tc ?? b.c, b.tr ?? b.r));
    });
  }

  cellsFree(c0, c1, r0, r1, except) {
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.layer.getTileAt(c, r)?.collides || this.blockAt(c, r, except)) return false;
    return true;
  }

  // m：左右の遊び（px）。押している人が、雪玉にぴったりくっついているのを「中にいる」と数えないように
  playerIn(c0, c1, r0, r1, m = 0) {
    const b = this.player.body;
    return b.right - m > this.gx(c0) && b.left + m < this.gx(c1 + 1) && b.bottom > this.gy(r0) + 1 && b.top < this.gy(r1 + 1);
  }

  // 下に乗っている物：any（どこかに乗っている）、slip（乗っている所がぜんぶ氷・薄氷・氷塊・凍った体）、frost（霜の床の上）
  support(bl) {
    const r = bl.r + bl.n;
    let any = false;
    let slip = true;
    let frost = false;
    for (let c = bl.c; c < bl.c + bl.n; c++) {
      if (this.blockAt(c, r, bl)) {
        any = true;
        continue;
      }
      if (this.frozen && this.playerIn(c, c, r, r)) {
        any = true; // 凍った体は、氷の床と同じ（くぼみのふた）
        continue;
      }
      const t = this.layer.getTileAt(c, r);
      if (t?.collides) {
        any = true;
        if (!SLIP.has(t.index)) slip = false;
        if (this.frostCells.has(`${c},${r}`)) frost = true;
      }
    }
    return { any, slip: any && slip, frost };
  }

  // 横から押しているか（dir の向きへ）
  pushing(bl, dir, p) {
    const b = p.body;
    if (!dir || !p.onGround || p.frozen || p.locked) return false;
    const want = (p.keys.right.isDown ? 1 : 0) - (p.keys.left.isDown ? 1 : 0);
    if (want !== dir) return false;
    const x0 = bl.s.x;
    const h = bl.n * TILE;
    const vert = b.bottom > bl.s.y + 4 && b.top < bl.s.y + h - 2;
    return vert && (dir > 0 ? Math.abs(b.right - x0) < 3 : Math.abs(b.left - (x0 + h)) < 3);
  }

  // 進めないとき false。滑っていて、前にいるのが人だけなら 'player'（afterStep で、人がどくまで待つ）
  tryMove(bl, dir, slide) {
    const nc = dir > 0 ? bl.c + bl.n : bl.c - 1;
    if (!this.cellsFree(nc, nc, bl.r, bl.r + bl.n - 1, bl)) return false;
    if (this.playerIn(nc, nc, bl.r, bl.r + bl.n - 1)) return slide ? 'player' : false;
    // くぼみに（凍っていない）人がいたら、その手前で止まる（上を通ると、人がはさまってしまう）
    if (!this.frozen && this.playerIn(nc, nc, bl.r + bl.n, bl.r + bl.n + 1)) return false;
    if (slide && !bl.slide) Sound.play('blockSlide');
    bl.state = 'move';
    bl.dir = dir;
    bl.slide = slide;
    bl.tc = bl.c + dir;
    bl.tr = bl.r;
    const speed = slide ? (this.support(bl).frost ? FROST_SLIDE : BLOCK_SLIDE) : BLOCK_PUSH;
    bl.s.body.setVelocity(dir * speed, 0);
    return true;
  }

  // 氷の上で、bl が dir の向きの氷塊・雪玉にぶつかった：ぶつけられた方が、同じ高さで氷の上に止まっていれば、勢いをもらって滑りだす
  kickNext(bl, dir) {
    const nc = dir > 0 ? bl.c + bl.n : bl.c - 1;
    const bottom = bl.r + bl.n - 1;
    const o = this.blockAt(nc, bottom, bl);
    if (!o || o.state !== 'rest' || o.r + o.n !== bl.r + bl.n || !this.support(o).slip) return false;
    o.hold = 0;
    return this.tryMove(o, dir, true);
  }

  // 滑っている氷塊・雪玉が、前にいる人がどくまで、いたマスで待つ（勢いは残す）
  waitFor(bl) {
    bl.waiting = 1;
    bl.state = 'move';
    bl.tc = bl.c;
    bl.tr = bl.r;
    bl.s.body.reset(this.gx(bl.c), this.gy(bl.r));
  }

  stopBlock(bl) {
    bl.waiting = 0;
    const wasSliding = bl.state !== 'rest' && (bl.slide || bl.state === 'fall');
    bl.state = 'rest';
    bl.s.body.setVelocity(0, 0);
    if (wasSliding) {
      Sound.play('blockStop');
      dust(this.scene, bl.s.x + bl.n * 8, bl.s.y + bl.n * TILE, { count: 5, color: 0xeaf8ff, depth: 9.5 });
    }
    bl.slide = false;
    this.markLost(bl);
  }

  startFall(bl) {
    const r = bl.r + bl.n;
    if (!this.cellsFree(bl.c, bl.c + bl.n - 1, r, r, bl) || this.playerIn(bl.c, bl.c + bl.n - 1, r, r)) return this.stopBlock(bl);
    bl.state = 'fall';
    bl.tc = bl.c;
    bl.tr = bl.r + 1;
    bl.s.body.setVelocity(0, BLOCK_FALL);
    return null;
  }

  updateBlocks(time, delta, p) {
    const dir = (p.keys.right.isDown ? 1 : 0) - (p.keys.left.isDown ? 1 : 0);
    for (const bl of this.blocks) {
      if (bl.state === 'rest') {
        if (!bl.lost && this.pushing(bl, dir, p)) {
          bl.hold += delta;
          if (bl.hold >= PUSH_HOLD) {
            const slip = this.support(bl).slip;
            // 氷の上で、すぐ先にほかの氷塊がくっついていたら、押した勢いはその氷塊へ（押した方は動かない）
            if (this.tryMove(bl, dir, slip) !== true && slip && this.kickNext(bl, dir)) {
              Sound.play('blockStop');
              bl.hold = 0;
            }
          }
        } else bl.hold = 0;
        continue;
      }
      if (bl.state === 'move') {
        // 進む先の列に人が入ってきたら、いたマスまで下がって待つ（勢いは残す。人がどいたら、また進む）。
        // 人を壁に押しつけて重ならないように。区間B の先回りで、前に降りた人に当たっても止まってしまわないように（uranus-clip.md）
        const lead = bl.dir > 0 ? bl.c + bl.n : bl.c - 1;
        if (this.playerIn(lead, lead, bl.r, bl.r + bl.n - 1, 1)) {
          if (!bl.waiting) this.waitFor(bl);
          continue;
        }
        if (bl.waiting) {
          bl.waiting = 0;
          if (this.tryMove(bl, bl.dir, true) !== true) this.stopBlock(bl);
          continue;
        }
        const tx = this.gx(bl.tc);
        if ((bl.dir > 0 && bl.s.x >= tx) || (bl.dir < 0 && bl.s.x <= tx)) {
          bl.c = bl.tc;
          bl.s.body.reset(tx, this.gy(bl.r));
          this.afterStep(bl, p);
        }
      } else if (bl.state === 'fall') {
        // 落ちる先に人がいたら、その上で止まる（人の上に落ちて重ならないように）
        if (this.playerIn(bl.c, bl.c + bl.n - 1, bl.tr + bl.n - 1, bl.tr + bl.n - 1, 1)) {
          bl.s.body.reset(this.gx(bl.c), this.gy(bl.r));
          this.stopBlock(bl);
          continue;
        }
        const ty = this.gy(bl.tr);
        if (bl.s.y >= ty) {
          bl.r = bl.tr;
          bl.s.body.reset(this.gx(bl.c), ty);
          this.afterFall(bl);
        }
      }
    }
  }

  afterStep(bl, p) {
    const sup = this.support(bl);
    if (!sup.any) return this.startFall(bl);
    // 氷の上：何かに当たるまで滑る（雪の上から押し出されて氷に乗っても、そこから滑る）。霜の床の上では、ゆっくり
    if (sup.slip) {
      const res = this.tryMove(bl, bl.dir, true);
      if (res === 'player') {
        this.waitFor(bl);
        return null;
      }
      if (!res) {
        this.stopBlock(bl);
        this.kickNext(bl, bl.dir); // ほかの氷塊にぶつかったら、そっちが滑りだす
      }
      return null;
    }
    // 雪の上：押しているあいだだけ動く。雪玉は転がった距離で大きくなる
    if (bl.kind === 'ball') this.rollBall(bl);
    if (!bl.slide && this.pushing(bl, bl.dir, p) && this.tryMove(bl, bl.dir, false)) return null;
    this.stopBlock(bl);
    return null;
  }

  afterFall(bl) {
    const sup = this.support(bl);
    if (!sup.any) {
      if (bl.r > this.cm.rows - 4) {
        bl.pendingReset = true;
        return this.stopBlock(bl);
      }
      if (this.playerIn(bl.c, bl.c + bl.n - 1, bl.r + bl.n, bl.r + bl.n)) return this.stopBlock(bl);
      bl.tr = bl.r + 1;
      bl.s.body.setVelocity(0, BLOCK_FALL);
      return null;
    }
    // 落ちた先が氷なら、落ちる前に滑っていた向きへ滑りつづける（上の段から落ちた氷塊は、下の段を左へ）
    const wasSlide = bl.slide;
    bl.state = 'rest';
    bl.s.body.setVelocity(0, 0);
    Sound.play('blockStop');
    dust(this.scene, bl.s.x + bl.n * 8, bl.s.y + bl.n * TILE, { count: 6, color: 0xeaf8ff, depth: 9.5 });
    if (wasSlide && sup.slip) {
      const res = this.tryMove(bl, bl.dir, true);
      if (res === 'player') {
        this.waitFor(bl);
        return null;
      }
      if (res) return null;
    }
    bl.slide = false;
    this.markLost(bl);
    if (wasSlide && sup.slip) this.kickNext(bl, bl.dir);
    return null;
  }

  // 雪玉：雪の上を BALL_GROW マス転がるたびに、1段大きくなる（3段まで）。下の行はそのままで、上と、転がる向きへ広がる。
  // 広がる所がふさがっていたら、あいたときに大きくなる
  rollBall(bl) {
    if (bl.n >= 3) return;
    bl.rolled++;
    if (bl.rolled < BALL_GROW) return;
    const n2 = bl.n + 1;
    const c2 = bl.dir < 0 ? bl.c - 1 : bl.c;
    const r2 = bl.r - 1;
    if (!this.cellsFree(c2, c2 + n2 - 1, r2, r2 + n2 - 1, bl) || this.playerIn(c2, c2 + n2 - 1, r2, r2 + n2 - 1, 3)) return;
    bl.rolled = 0;
    this.setBallSize(bl, n2, c2, r2);
    Sound.play('rustle', { dur: 0.25 });
    dust(this.scene, bl.s.x + n2 * 8, bl.s.y + n2 * TILE, { count: 6, color: 0xf4feff, depth: 9.5 });
  }

  setBallSize(bl, n, c, r) {
    bl.n = n;
    bl.c = c;
    bl.r = r;
    bl.s.setTexture(`snowball-${n}`);
    bl.s.body.setSize(n * TILE, n * TILE, false);
    bl.s.body.reset(this.gx(c), this.gy(r));
  }

  // 区間の外で止まった氷塊は、次の吹雪のあとで元の場所へ
  markLost(bl) {
    const a = bl.area;
    bl.lost = bl.c < a.c0 || bl.c + bl.n - 1 > a.c1 || bl.r < a.r0 || bl.r + bl.n - 1 > a.r1;
  }

  // 元の場所へ戻す（そこにプレイヤーかほかの氷塊がいたら、いなくなるまで待つ）。雪玉は、はじめの大きさに戻る
  resetBlock(bl) {
    const { c, r, n } = bl.home;
    if (this.playerIn(c, c + n - 1, r, r + n - 1) || this.blocks.some((o) => o !== bl && o.c <= c + n - 1 && o.c + o.n - 1 >= c && o.r <= r + n - 1 && o.r + o.n - 1 >= r)) return false;
    sparkle(this.scene, bl.s.x + bl.n * 8, bl.s.y + bl.n * 8, { count: 8, color: 0xd8fbff, depth: 9.6 });
    bl.state = 'rest';
    bl.slide = false;
    bl.lost = false;
    bl.pendingReset = false;
    bl.rolled = 0;
    bl.waiting = 0;
    if (bl.kind === 'ball') this.setBallSize(bl, n, c, r);
    else {
      bl.c = c;
      bl.r = r;
      bl.s.body.reset(this.gx(c), this.gy(r));
    }
    sparkle(this.scene, bl.s.x + n * 8, bl.s.y + n * 8, { count: 10, color: 0xd8fbff, depth: 9.6 });
    return true;
  }

  // ---------- 巻き上がる所（uranus3.md）：壁にぶつかった風が、弱く上へ巻き上がる ----------
  // 凍った体は、ここではその場に浮いて止まる（上へ運ぶほど強くない。落ちもしない）。ほかの所の決まり（右へ運ばれる）は変えない。
  // 吹雪のとき（予兆から少し）、雪の筋が壁にそって上へ曲がるのが見える
  makeUpdrafts() {
    this.updrafts = (this.cfg.updrafts ?? []).map((u) => ({
      x0: this.gx(PAD + u.col0),
      x1: this.gx(PAD + u.col1 + 1),
      y0: this.gy(PAD + u.row0),
      y1: this.gy(PAD + u.row1 + 1),
      seeds: Array.from({ length: 7 }, (_, i) => ({ ph: Math.random(), off: (i + 0.5) / 7 })),
    }));
    this.curlG = this.scene.add.graphics().setDepth(9.35);
    this.objects.push(this.curlG);
  }

  inUpdraft(p) {
    const b = p.body;
    return this.updrafts.find((u) => b.center.x >= u.x0 && b.center.x < u.x1 && b.center.y >= u.y0 && b.center.y < u.y1) ?? null;
  }

  // 巻き上がる雪の筋：左から流れてきて、壁の手前で上へ曲がる（2px の点を並べた弧。予兆のときは薄く、吹雪で濃い）
  drawUpdrafts(time, w) {
    const g = this.curlG;
    g.clear();
    const a = w.phase === 'storm' ? 0.75 : w.phase === 'warn' ? 0.12 + 0.35 * w.k : 0;
    if (a <= 0) return;
    const view = this.scene.cameras.main.worldView;
    const speed = w.phase === 'storm' ? 1 : 0.45;
    for (const u of this.updrafts) {
      if (u.x1 < view.x - 40 || u.x0 > view.right + 40 || u.y1 < view.y || u.y0 > view.bottom) continue;
      const W = u.x1 - u.x0;
      const H = u.y1 - u.y0;
      for (const sd of u.seeds) {
        const t = (((time / 1000) * speed + sd.ph) % 1 + 1) % 1;
        // 弧：横に W 進むあいだに、だんだん上向きになって、壁ぞいを H のぶん上がる
        const yBase = u.y1 - 6 - sd.off * H * 0.5;
        for (let j = 0; j < 6; j++) {
          const s = t - j * 0.035;
          if (s < 0) continue;
          const x = u.x0 + Math.min(1, s * 1.6) * (W - 6);
          const up = Math.max(0, s * 1.6 - 0.7) / 0.9;
          const y = yBase - up * up * H * 0.9;
          if (y < u.y0) continue;
          g.fillStyle(0xf4feff, a * (1 - j / 6)).fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 2, 2);
        }
      }
    }
  }

  // ---------- 霧氷の枝（uranus3.md A） ----------
  // ふだんは細い枯れ枝（乗れない）。吹雪のあいだ、風上の側から霧氷が白く育ち、吹雪が終わったときに乗れる太さになる。
  // 吹雪が終わって RIME_MS（3秒）たつと崩れ落ちる（最後の RIME_BLINK は点滅して予告）。次の吹雪でまた育つ
  makeBranches() {
    const scene = this.scene;
    this.branchG = scene.add.graphics().setDepth(0.62);
    this.objects.push(this.branchG);
    // 枯れ木の幹（見た目だけ。区間Aの穴の上の枝の根もと）
    const tg = scene.add.graphics().setDepth(0.6);
    for (const t of this.cfg.trunks ?? []) {
      const x = this.gx(PAD + t.col) + 5;
      const y0 = this.gy(PAD + t.row0);
      const y1 = this.gy(PAD + t.row1 + 1);
      tg.fillStyle(0x3a3028).fillRect(x, y0, 6, y1 - y0);
      tg.fillStyle(0x4e4034).fillRect(x + 1, y0, 2, y1 - y0);
      tg.fillStyle(0x3a3028).fillRect(x - 2, y0 - 6, 2, 8).fillRect(x + 6, y0 - 10, 2, 12); // 折れた先
      tg.fillStyle(0xf4feff, 0.9).fillTriangle(x, y0 + 6, x, y0 + 10, x - 6, y0 + 8).fillTriangle(x, y0 + 30, x, y0 + 34, x - 5, y0 + 32);
    }
    this.objects.push(tg);
    this.branches = (this.cfg.branches ?? []).map((d) => {
      const x0 = this.gx(PAD + d.col0);
      const x1 = this.gx(PAD + d.col1 + 1);
      const y = this.gy(PAD + d.row);
      // 乗れる所：上の面だけ（下からは通り抜けられる）
      const z = scene.add.zone(x0, y, x1 - x0, 6).setOrigin(0);
      scene.physics.add.existing(z, true);
      z.body.checkCollision.down = false;
      z.body.checkCollision.left = false;
      z.body.checkCollision.right = false;
      z.body.enable = false;
      this.colliders.push(scene.physics.add.collider(this.player, z));
      this.objects.push(z);
      return { ...d, x0, x1, y, z, grow: 0, solidUntil: 0, root: d.root ?? 'left' };
    });
  }

  updateBranches(time, w, p) {
    const g = this.branchG;
    g.clear();
    for (const br of this.branches) {
      if (w.phase === 'storm') br.grow = Math.min(1, br.grow + this.dtMs / this.cfg.cycle.storm);
      // 体と重なっている所には現れない（体が離れるまで待つ。上に立っているのはよい。uranus-clip.md）
      const pb = p.body;
      const inside = pb.right > br.x0 && pb.left < br.x1 && pb.bottom > br.y + 2 && pb.top < br.y + 6;
      const solid = time < br.solidUntil && !(inside && !br.z.body.enable);
      if (br.z.body.enable !== solid) br.z.body.enable = solid;
      if (!solid && br.solidUntil && time >= br.solidUntil) {
        // 崩れ落ちる
        br.solidUntil = 0;
        br.grow = 0;
        Sound.play('cornice');
        for (let x = br.x0; x < br.x1; x += 6) {
          const s = this.scene.add.rectangle(x + 3, br.y + 2, 5, 4, 0xf4feff).setDepth(9.2);
          this.scene.tweens.add({ targets: s, y: s.y + 60 + Math.random() * 40, angle: Math.random() * 200, alpha: 0, duration: 600 + Math.random() * 300, onComplete: () => s.destroy() });
        }
      }
      this.drawBranch(g, br, time, solid);
    }
  }

  // 吹雪が終わった：育った霧氷の枝が、乗れる足場になる
  rimeReady(time) {
    for (const br of this.branches) {
      if (br.grow < 0.95) continue;
      br.grow = 1;
      br.solidUntil = time + RIME_MS;
    }
  }

  drawBranch(g, br, time, solid) {
    const { x0, x1, y } = br;
    // 根もと（壁から生えている側）
    const rx = br.root === 'left' ? x0 : x1;
    g.fillStyle(0x3a3028).fillRect(br.root === 'left' ? rx - 4 : rx, y + 1, 4, 4);
    // 細い枯れ枝（2px）。先へ行くほど少し下がる
    for (let x = x0; x < x1; x += 2) {
      const k = br.root === 'left' ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0);
      g.fillStyle(0x4a3a2e).fillRect(x, y + 2 + Math.round(k * 2), 2, 2);
    }
    // 霧氷：風上（左）の側から白く育つ。育ちきると上の面が平らな白い足場（厚さ6px）
    const k = br.grow;
    if (k <= 0) return;
    const blink = solid && time > br.solidUntil - RIME_BLINK && Math.floor((br.solidUntil - time) / 110) % 2 === 0;
    const a = blink ? 0.45 : 1;
    const len = (x1 - x0) * Math.min(1, k * 1.15);
    const th = Math.max(2, Math.round(6 * k));
    for (let x = x0; x < x0 + len; x += 2) {
      const j = (x - x0) / Math.max(1, len);
      const h = Math.max(2, Math.round(th * (0.7 + 0.3 * (1 - j))));
      g.fillStyle(0xe8fbff, 0.95 * a).fillRect(x, y + 4 - h + 2, 2, h);
      if ((x / 2) % 3 === 0) g.fillStyle(0xffffff, a).fillTriangle(x, y + 1, x, y + 4, x - 4, y + 2); // 風上へ伸びるとげ
    }
    if (solid) g.fillStyle(0xffffff, 0.9 * a).fillRect(x0, y, x1 - x0, 2);
  }

  // ---------- 吹きだまり（uranus3.md D） ----------
  // 吹雪が終わると、吹きだまりのできる雪原（cfg.driftAreas）で、風よけ（2マス以上の岩・氷塊・雪玉）の右側（風下）の雪の床に、
  // 高さ1マス・幅2マスの雪の段ができる。次の予兆が始まると、ゆっくり崩れて消える（静かな10秒のあいだは使える）
  makeDrifts() {
    this.driftAreas = (this.cfg.driftAreas ?? []).map((a) => ({ c0: PAD + a.col0, c1: PAD + a.col1, r0: PAD + a.row0, r1: PAD + a.row1 }));
    this.drifts = []; // { c, r, t }
    this.driftG = this.scene.add.graphics().setDepth(0.66);
    this.objects.push(this.driftG);
  }

  inDriftArea(c, r) {
    return this.driftAreas.some((a) => c >= a.c0 && c <= a.c1 && r >= a.r0 && r <= a.r1);
  }

  formDrifts() {
    const L = this.layer;
    const solid = (c, r) => !!L.getTileAt(c, r)?.collides || !!this.blockAt(c, r);
    // 雪の床と、薄氷の上（薄氷に積もった雪には乗れる。区間4）
    const snowFloor = (c, r) => [T.SNOW, T.THIN_ICE].includes(L.getTileAt(c, r)?.index);
    const cells = new Set();
    const tryAt = (c, r) => {
      for (const cc of [c, c + 1]) {
        if (!this.inDriftArea(cc, r) || solid(cc, r) || !snowFloor(cc, r + 1)) return;
      }
      cells.add(`${c},${r}`).add(`${c + 1},${r}`);
    };
    for (const a of this.driftAreas) {
      for (let r = a.r0; r <= a.r1; r++) {
        for (let c = a.c0; c <= a.c1; c++) {
          // 岩：左のマスが、この行と1つ上の行でふさがっていて（2マス以上の高さ）、このマスがあいている雪の床の上
          if (!solid(c, r) && L.getTileAt(c - 1, r)?.collides && L.getTileAt(c - 1, r - 1)?.collides) tryAt(c, r);
        }
      }
    }
    // 氷塊・雪玉（2マス以上）
    for (const bl of this.blocks) if (bl.state === 'rest' && bl.n >= 2) tryAt(bl.c + bl.n, bl.r + bl.n - 1);
    // 体と重なる所には、すぐには積もらない（体が離れたら積もる。次の予兆まで待つ。uranus-clip.md）
    this.pendingDrifts = [...cells].map((k) => k.split(',').map(Number));
    this.placeDrifts();
  }

  placeDrifts() {
    if (!this.pendingDrifts?.length) return;
    const L = this.layer;
    this.pendingDrifts = this.pendingDrifts.filter(([c, r]) => {
      if (L.getTileAt(c, r)?.collides || this.blockAt(c, r)) return false;
      if (this.playerIn(c, c, r, r)) return true;
      L.putTileAt(T.SNOW, c, r).setCollision(true, true, true, true);
      this.drifts.push({ c, r, gone: 0 });
      dust(this.scene, this.gx(c) + 8, this.gy(r) + 12, { count: 3, color: 0xf4feff, depth: 9 });
      return false;
    });
  }

  // 予兆が始まった：吹きだまりが、ゆっくり崩れて消える（1.2秒。点滅してから）
  crumbleDrifts(time) {
    this.pendingDrifts = [];
    for (const d of this.drifts) if (!d.gone) d.gone = time + 1200;
  }

  updateDrifts(time) {
    this.placeDrifts();
    const g = this.driftG;
    g.clear();
    this.drifts = this.drifts.filter((d) => {
      const t = this.layer.getTileAt(d.c, d.r);
      if (d.gone && time >= d.gone) {
        this.layer.removeTileAt(d.c, d.r);
        dust(this.scene, this.gx(d.c) + 8, this.gy(d.r) + 8, { count: 4, color: 0xf4feff, depth: 9 });
        return false;
      }
      if (t && d.gone) t.setAlpha(Math.floor((d.gone - time) / 120) % 2 ? 0.5 : 1);
      // 吹きだまりの上の面の、風下へなだらかな雪の盛り上がり（見た目）
      g.fillStyle(0xffffff, 0.8).fillRect(this.gx(d.c), this.gy(d.r), TILE, 2);
      return true;
    });
  }

  // ---------- 霜の床（uranus3.md B）：ざらざらの霜。人には氷と同じ（滑る）。氷塊はゆっくり滑る ----------
  drawFrost() {
    const g = this.scene.add.graphics().setDepth(0.64);
    for (const k of this.frostCells) {
      const [c, r] = k.split(',').map(Number);
      const x = this.gx(c);
      const y = this.gy(r);
      g.fillStyle(0xf4feff, 0.85).fillRect(x, y, TILE, 2);
      for (let i = 0; i < 4; i++) g.fillStyle(0xffffff, 0.9).fillRect(x + ((c * 7 + i * 5) % 14), y + 2 + ((i * 3 + c) % 3) * 2, 2, 2);
    }
    this.objects.push(g);
  }

  // ---------- めり込み・すり抜け（uranus-clip.md） ----------
  // 1. 体が岩・氷塊・雪玉のマスに重なっていたら、いちばん近い空いている所へ押し出す（まず上へ、次に左右へ。下へは押し出さない）。
  //    押し出せなければ、いた区間の入口へ戻す
  // 2. 1フレームで床（岩の上の面・止まっている氷塊の上）を通りぬけて下へ落ちたら、その区間の入口へ戻す（区間の氷塊・雪玉も元に戻す）。
  //    ふつうに穴から落ちる・飛び降りるのは今のまま。場面の切り替えなどで一気に動いたとき（20px より大きい）は数えない
  solidIn(x, y, w, h, m = 2) {
    const x0 = x + m;
    const x1 = x + w - m;
    const y0 = y + m;
    const y1 = y + h - m;
    if (this.layer.getTilesWithinWorldXY(x0, y0, x1 - x0, y1 - y0, { isColliding: true }).length) return true;
    return this.blocks.some((bl) => x0 < bl.s.x + bl.n * TILE && x1 > bl.s.x && y0 < bl.s.y + bl.n * TILE && y1 > bl.s.y);
  }

  // 前のフレームの足（yPrev）から今の足（yNow）までのあいだに、上の面がある床を横切ったか
  crossedFloor(x0, x1, yPrev, yNow) {
    const tiles = this.layer.getTilesWithinWorldXY(x0, yPrev, x1 - x0, yNow - yPrev, { isColliding: true });
    if (tiles.some((t) => {
      const top = t.pixelY + this.layer.y;
      return top >= yPrev - 1 && top < yNow - 3 && !this.layer.getTileAt(t.x, t.y - 1)?.collides;
    })) return true;
    return this.blocks.some((bl) => bl.state === 'rest' && bl.s.y >= yPrev - 1 && bl.s.y < yNow - 3 && x0 < bl.s.x + bl.n * TILE && x1 > bl.s.x);
  }

  unstick(p) {
    const b = p.body;
    const prev = this.prevBottom;
    this.prevBottom = b.bottom;
    if (p.locked) return;
    const dy = prev == null ? 0 : b.bottom - prev;
    if (dy > 3 && dy <= 20 && this.crossedFloor(b.left + 2, b.right - 2, prev, b.bottom)) {
      this.backToSection(p);
      return;
    }
    if (!this.solidIn(b.x, b.y, b.width, b.height)) {
      if (p.onGround) this.lastSection = this.sectionAt(p); // 区間の外（平地・深い層）に立ったら、戻す先はない
      return;
    }
    for (let k = 1; k <= 48; k++) {
      if (!this.solidIn(b.x, b.y - k, b.width, b.height)) {
        p.body.reset(p.x, p.y - k);
        this.prevBottom = null;
        return;
      }
    }
    for (const dx of [2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12]) {
      if (!this.solidIn(b.x + dx, b.y, b.width, b.height)) {
        p.body.reset(p.x + dx, p.y);
        this.prevBottom = null;
        return;
      }
    }
    this.backToSection(p);
  }

  // 区間（cfg.sections）：足の位置で探す
  sectionAt(p) {
    const c = (p.x - this.gx(PAD)) / TILE;
    const r = (p.body.bottom - this.gy(PAD)) / TILE;
    return (this.cfg.sections ?? []).find((sc) => c >= sc.col0 && c < sc.col1 + 1 && r >= sc.row0 && r <= sc.row1 + 1) ?? null;
  }

  // 深い層に入ってはいけないときに入っていた（DeepIce から）：雪山の、いちばん近い区間の入口へ戻す
  rescueToMountain(p) {
    let best = null;
    for (const sc of this.cfg.sections ?? []) {
      const [x, y] = this.toWorld(sc.entry[0], sc.entry[1]);
      const d = Math.hypot(x - p.x, y - p.body.bottom);
      if (!best || d < best.d) best = { sc, d };
    }
    if (best) this.backToSection(p, best.sc);
  }

  // いた区間（sc を渡せばその区間）の入口へ戻す。その区間の氷塊・雪玉も元に戻す（戻ったときに解けなくならないように）
  backToSection(p, given = null) {
    const sc = given ?? this.lastSection ?? this.sectionAt(p);
    if (!sc) return;
    if (this.frozen) this.thaw(p, true);
    Sound.play('fall');
    this.scene.cameras.main.flash(260, 20, 20, 40);
    const [x, y] = this.toWorld(sc.entry[0], sc.entry[1]);
    p.body.reset(x, y);
    p.setVelocity(0, 0);
    this.lastGroundX = x;
    this.prevBottom = null;
    for (const id of sc.blocks ?? []) {
      const bl = this.blocks.find((o) => o.id === id);
      if (!bl) continue;
      if (bl.state !== 'rest') {
        bl.s.body.setVelocity(0, 0);
        bl.state = 'rest';
      }
      if (!this.resetBlock(bl)) bl.pendingReset = true;
    }
  }

  // ---------- ロープ ----------
  // 遠くからでも見つかるように：背の高い柱と横木、赤と白のしま模様の太い綱、てっぺんの鐘。鐘はときどき光る
  makeRope(def) {
    const scene = this.scene;
    const [x, y] = this.toWorld(def.col, def.row);
    const g = scene.add.graphics({ x, y }).setDepth(0.65);
    g.fillStyle(0xfff2c0, 0.1).fillCircle(0, -40, 34); // まわりのほのかな光
    g.fillStyle(0x6a5038).fillRect(-3, -64, 6, 64);
    g.fillStyle(0x8a6a48).fillRect(-3, -64, 2, 64);
    g.fillStyle(0x6a5038).fillRect(-3, -64, 18, 4); // 横木
    g.fillStyle(0xf4feff, 0.9).fillRect(-4, -67, 20, 3).fillTriangle(-3, -50, -3, -44, -10, -48).fillTriangle(-3, -26, -3, -21, -9, -24);
    const bell = scene.add.graphics({ x, y: y - 70 }).setDepth(0.66);
    bell.fillStyle(0xe8b840).fillRoundedRect(-6, -8, 12, 10, { tl: 6, tr: 6, bl: 1, br: 1 });
    bell.fillStyle(0xfff0a0).fillRect(-3, -6, 2, 5);
    bell.fillStyle(0xa87820).fillCircle(0, 3, 2);
    scene.tweens.add({ targets: bell, alpha: { from: 0.75, to: 1 }, scale: { from: 1, to: 1.15 }, duration: 600, yoyo: true, repeat: -1, repeatDelay: 1400 });
    // 綱：横木の先から垂れ下がる、赤と白のしま
    const rope = scene.add.graphics({ x: x + 12, y: y - 60 }).setDepth(0.66);
    for (let i = 0; i < 9; i++) rope.fillStyle(i % 2 ? 0xf4f0e8 : 0xd83a2a).fillRect(-2, i * 4, 4, 4);
    rope.fillStyle(0xd83a2a).fillCircle(0, 38, 4);
    rope.fillStyle(0xffffff, 0.6).fillCircle(-1, 37, 1.5);
    scene.tweens.add({ targets: rope, angle: { from: -4, to: 4 }, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.objects.push(g, bell, rope);
    return { ...def, x, y, rope, bell };
  }

  pullRope(rp) {
    Sound.play('rope');
    this.scene.tweens.add({ targets: rp.rope, y: rp.rope.y + 5, duration: 120, yoyo: true });
    this.scene.tweens.add({ targets: rp.bell, angle: { from: -25, to: 25 }, duration: 90, yoyo: true, repeat: 2, onComplete: () => (rp.bell.angle = 0) });
    let waiting = false;
    for (const id of rp.blocks) {
      const bl = this.blocks.find((b) => b.id === id);
      if (!bl) continue;
      if (bl.state !== 'rest') {
        bl.s.body.setVelocity(0, 0);
        bl.state = 'rest';
      }
      if (!this.resetBlock(bl)) {
        bl.pendingReset = true;
        waiting = true;
      }
    }
    return waiting ? '氷塊が、元の場所に戻ろうとしている。……その場所から離れよう。' : null;
  }

  // ---------- 薄氷 ----------
  thinUnder(p) {
    const b = p.body;
    for (const x of [b.left + 1, b.center.x, b.right - 1]) {
      const t = this.layer.getTileAtWorldXY(x, b.bottom + 2);
      if (t?.index === T.THIN_ICE) return t;
    }
    return null;
  }

  updateThinIce(time, delta, p) {
    const b = p.body;
    const g = this.crackG;
    const t = p.onGround && !this.frozen ? this.thinUnder(p) : null;
    if (t) {
      // 跳んで乗ると、その場で割れる（跳び石のように渡れないように）。歩くとひびが広がって0.5秒で割れる。立ち止まっていれば割れない
      if (!this.wasOnThin && this.prevVy > 220) {
        this.breakThin(time, p);
        return;
      }
      if (Math.abs(b.velocity.x) > 20) {
        const before = this.crackMs;
        this.crackMs += delta;
        if (Math.floor(before / 170) !== Math.floor(this.crackMs / 170)) Sound.play('thinCrack');
      }
      if (this.crackMs >= THIN_WALK_MS) {
        this.breakThin(time, p);
        return;
      }
    } else if (!this.frozen) this.crackMs = Math.max(0, this.crackMs - delta * 0.5);
    this.wasOnThin = !!t;
    g.clear();
    if (t && this.crackMs > 0) {
      const k = this.crackMs / THIN_WALK_MS;
      const x = p.x;
      const y = b.bottom + 1;
      g.lineStyle(1, 0xffffff, 0.9);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI + 0.3;
        const len = 6 + 22 * k;
        g.lineBetween(x, y, x + Math.cos(a) * len * (i % 2 ? 1 : -1), y + Math.min(6, Math.sin(a) * 4));
      }
    }
  }

  breakThin(time, p) {
    const b = p.body;
    const r = this.layer.worldToTileY(b.bottom + 2);
    const c0 = this.layer.worldToTileX(b.left) - 1;
    const c1 = this.layer.worldToTileX(b.right) + 1;
    for (let c = c0; c <= c1; c++) {
      const t = this.layer.getTileAt(c, r);
      if (t?.index !== T.THIN_ICE || this.blockAt(c, r - 1)) continue;
      this.layer.removeTileAt(c, r);
      this.broken.push({ c, r, at: time + THIN_BACK_MS, kind: T.THIN_ICE });
      for (let i = 0; i < 3; i++) {
        const s = this.scene.add.rectangle(this.gx(c) + Math.random() * 16, this.gy(r) + 2, 5, 3, 0xd8fbff).setDepth(9);
        this.scene.tweens.add({ targets: s, y: s.y + 28, angle: Math.random() * 180, alpha: 0, duration: 500, onComplete: () => s.destroy() });
      }
    }
    Sound.play('thinCrack');
    Sound.play('crack');
    this.crackMs = 0;
    this.crackG.clear();
    this.wasOnThin = false;
  }

  // ---------- 雪庇の棚（区間4） ----------
  findCornices() {
    const runs = [];
    const cv = this.cfg.cornice;
    const plateau = (c, r) => r === PAD + cv.row && c >= PAD + cv.col0 && c <= PAD + cv.col1;
    const seen = new Set();
    this.layer.forEachTile((t) => {
      if (t.index !== T.CORNICE || plateau(t.x, t.y) || seen.has(`${t.x},${t.y}`)) return;
      const cells = [];
      for (let c = t.x; this.layer.getTileAt(c, t.y)?.index === T.CORNICE; c++) {
        cells.push([c, t.y]);
        seen.add(`${c},${t.y}`);
      }
      runs.push({ cells, timer: 0, gone: false, back: 0 });
    });
    return runs;
  }

  updateCornices(time, p) {
    const b = p.body;
    for (const run of this.cornices) {
      if (run.gone) continue;
      const on = p.onGround && run.cells.some(([c, r]) => Math.abs(b.bottom - this.gy(r)) < 2 && b.right > this.gx(c) && b.left < this.gx(c + 1));
      if (on && !run.timer) {
        run.timer = time + CORNICE_MS;
        Sound.play('thinCrack');
      }
      if (run.timer) {
        // 崩れる前に、ちらちら揺れる
        const blink = Math.floor((run.timer - time) / 90) % 2 === 0;
        for (const [c, r] of run.cells) this.layer.getTileAt(c, r)?.setAlpha(blink ? 0.55 : 1);
        if (time >= run.timer) {
          for (const [c, r] of run.cells) {
            this.layer.removeTileAt(c, r);
            dust(this.scene, this.gx(c) + 8, this.gy(r) + 8, { count: 3, color: 0xf4feff, depth: 9 });
          }
          Sound.play('cornice');
          run.gone = true;
          run.timer = 0;
          run.back = time + CORNICE_BACK_MS;
        }
      }
    }
  }

  // ---------- 落ちたら戻される所（クレバス・薄氷の下の水） ----------
  updateVoids(p) {
    const b = p.body;
    const inside = (v) => p.x >= v.x0 && p.x < v.x1 && b.bottom > v.y + 4 && b.bottom <= v.y1 + 2;
    if (p.onGround && !this.voids.some(inside)) this.lastGroundX = p.x;
    const v = this.voids.find(inside);
    if (v) this.fellIn(v, p);
  }

  fellIn(v, p) {
    if (v.kind === 'crevasse' && this.onCrevasse?.()) return;
    let to;
    if (v.kind === 'crevasse') to = this.lastGroundX < (v.x0 + v.x1) / 2 ? v.left : v.right;
    else if (v.kind === 'pit') to = v.back;
    else to = v.back;
    if (this.frozen) this.thaw(p, true);
    Sound.play(v.kind === 'lake' ? 'splash' : 'fall');
    const cam = this.scene.cameras.main;
    cam.flash(260, v.kind === 'lake' ? 120 : 20, v.kind === 'lake' ? 200 : 20, v.kind === 'lake' ? 255 : 40);
    const [x, y] = this.toWorld(to[0], to[1]);
    p.body.reset(x, y);
    p.setVelocity(0, 0);
    this.lastGroundX = x;
    this.crackMs = 0;
    this.prevBottom = null;
  }

  // 割れた薄氷・崩れた雪庇を張り直す／積もり直す。区間の外へ落ちた氷塊を元の場所へ（プレイヤーがその場所にいなければ）
  updateRestore(time, p) {
    this.broken = this.broken.filter((bk) => {
      if (time < bk.at || this.playerIn(bk.c, bk.c, bk.r, bk.r)) return true;
      const t = this.layer.putTileAt(bk.kind, bk.c, bk.r);
      t.setCollision(true, true, true, true);
      return false;
    });
    for (const run of this.cornices ?? []) {
      if (!run.gone || time < run.back || run.cells.some(([c, r]) => this.playerIn(c, c, r - 1, r))) continue;
      for (const [c, r] of run.cells) this.layer.putTileAt(T.CORNICE, c, r).setCollision(true, true, true, true);
      run.gone = false;
    }
    for (const bl of this.blocks ?? []) if (bl.pendingReset && bl.state === 'rest') this.resetBlock(bl);
  }

  // ---------- ↑で使う物（ロープ・サングラス） ----------
  actionNear(p) {
    if (this.escape) return null;
    const rp = this.ropes.find((r) => Math.abs(p.x - r.x - 6) < 24 && Math.abs(p.y - r.y) < 8);
    if (rp) return () => this.pullRope(rp);
    const gl = this.glasses;
    if (gl && !this.forced && Math.abs(p.x - gl.x) < 22 && Math.abs(p.y - gl.floorY) < 8) return () => (this.pullGlasses(), null);
    return null;
  }

  // ---------- 雪崩の場面（操作はできない） ----------
  makeSunglasses() {
    const sg = this.cfg.sunglasses;
    const [x, floorY] = this.toWorld(sg.col, sg.row);
    const g = this.scene.add.graphics({ x, y: floorY - 3 }).setDepth(0.7).setAngle(-18);
    g.lineStyle(1.5, 0x2a2a30).lineBetween(-7, 0, 7, 0);
    g.fillStyle(0x14141a).fillEllipse(-5, 2, 8, 6).fillEllipse(5, 2, 8, 6);
    g.fillStyle(0x8aa0b0, 0.8).fillRect(-7, 0, 2, 1).fillRect(3, 0, 2, 1);
    this.scene.tweens.add({ targets: g, alpha: { from: 0.85, to: 1 }, duration: 700, yoyo: true, repeat: -1 });
    this.objects.push(g);
    this.glasses = { x, floorY, g };
  }

  async pullGlasses() {
    const scene = this.scene;
    const p = this.player;
    const gl = this.glasses;
    const wait = (ms) => new Promise((r) => scene.time.delayedCall(ms, r));
    scene.busy = true;
    p.lock();
    p.setFlipX(false);
    // 2〜3回ぐいぐい引く。そのあいだに吹雪の予兆が来る（山道の予兆とまったく同じ見た目と音）
    for (let i = 0; i < 4; i++) {
      Sound.play('rustle', { dur: 0.3 });
      scene.tweens.add({ targets: p, x: p.x - 3, duration: 110, yoyo: true });
      scene.tweens.add({ targets: gl.g, angle: -18 + (i % 2 ? 10 : -10), duration: 110, yoyo: true });
      if (i === 0) this.forced = { start: scene.time.now };
      await wait(i === 3 ? 900 : 650);
    }
    // 吹雪。体が氷に包まれて固まる
    while (this.weatherAt(scene.time.now).phase !== 'storm') await wait(50);
    Sound.play('freeze');
    await new Promise((r) => scene.tweens.addCounter({ from: 0, to: 1, duration: FREEZE_MS, onUpdate: (tw) => this.drawIce(p, tw.getValue()), onComplete: r }));
    // サングラスを手に持つ（引き抜けた）
    scene.tweens.killTweensOf(gl.g);
    gl.g.destroy();
    this.glasses = null;
    await wait(500);
    // ばきっ。足元の雪庇が先に崩れて落ちていく。凍ったまま、空中に一瞬とどまる（0.7秒）
    p.body.setAllowGravity(false);
    p.body.setVelocity(0, 0);
    Sound.play('cornice');
    scene.cameras.main.shake(400, 0.008);
    this.removeCornice(true);
    await wait(700);
    // 氷が割れて体が動くようになった瞬間、落ちる。雪崩と一緒に雪の谷を落ちていく（カメラが追う）
    this.thaw(p);
    p.body.setAllowGravity(true);
    Sound.play('avalanche');
    scene.cameras.main.shake(2200, 0.006);
    const cv = this.cfg.cornice;
    const x0 = this.gx(PAD + cv.col0);
    const x1 = this.gx(PAD + cv.col1 + 1);
    const snowEv = scene.time.addEvent({
      delay: 35,
      repeat: 70,
      callback: () => {
        const s = scene.add.circle(x0 + Math.random() * (x1 - x0), p.y - 60 - Math.random() * 140, 3 + Math.random() * 6, 0xf4feff, 0.9).setDepth(10.8);
        scene.tweens.add({ targets: s, y: s.y + 500 + Math.random() * 200, alpha: 0.2, duration: 700 + Math.random() * 300, ease: 'Quad.easeIn', onComplete: () => s.destroy() });
      },
    });
    const t0 = scene.time.now;
    await wait(300);
    while (!p.onGround && scene.time.now - t0 < 5000) await wait(40);
    snowEv.remove();
    // 底に着く。雪が落ち着く。サングラスは手に持っている
    Sound.play('thud');
    dust(scene, p.x, p.y, { count: 18, color: 0xf4feff, spread: 3, depth: 11 });
    const pile = scene.add.ellipse(p.x + 6, p.y + 2, 70, 16, 0xeef8fc, 0.95).setDepth(9.6);
    scene.tweens.add({ targets: pile, alpha: 0, delay: 6000, duration: 2500, onComplete: () => pile.destroy() });
    setUranus({ avalanche: true, glasses: true });
    await wait(700);
    this.toast(OBSERVERS.uranus.lines.glasses);
    await wait(1300);
    // 見上げると、平地ははるか上。風がやむ
    const cam = scene.cameras.main;
    cam.stopFollow();
    cam.pan(p.x - 120, this.stormTop - 120, 1400, 'Sine.easeInOut');
    await wait(1900);
    this.forced = null;
    this.zoneK = 1;
    this.cycle = { start: scene.time.now, first: this.cfg.cycle.firstCalm };
    this.lastPhase = 'calm';
    cam.pan(p.x, p.y, 900, 'Sine.easeInOut');
    await wait(950);
    cam.startFollow(p, true, 0.15, 0.15);
    scene.busy = false;
    p.unlock();
  }

  toast(text) {
    const t = this.scene.add
      .text(480, 108, text, { fontFamily: FONT, fontSize: '18px', color: '#eefaff', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(950);
    this.scene.tweens.add({ targets: t, alpha: 0, y: 96, delay: 1600, duration: 500, onComplete: () => t.destroy() });
  }

  // 平地の右の端の雪庇（雪崩のあとは、二度と戻らない）
  removeCornice(fall = false) {
    const cv = this.cfg.cornice;
    for (let c = PAD + cv.col0; c <= PAD + cv.col1; c++) {
      const r = PAD + cv.row;
      if (!this.layer.getTileAt(c, r)) continue;
      this.layer.removeTileAt(c, r);
      if (!fall) continue;
      const chunk = this.scene.add.rectangle(this.gx(c) + 8, this.gy(r) + 8, 14, 12, 0xeef8fc).setDepth(10.7);
      this.scene.tweens.add({ targets: chunk, y: chunk.y + 700, angle: (Math.random() - 0.5) * 300, duration: 1300 + Math.random() * 300, ease: 'Quad.easeIn', onComplete: () => chunk.destroy() });
    }
  }

  // ---------- 崖のそばのつらら（見た目だけ） ----------
  makeCurtain() {
    const cv = this.cfg.curtain;
    const x0 = this.gx(PAD + cv.col0);
    const x1 = this.gx(PAD + cv.col1 + 1);
    const top = this.gy(PAD + cv.row0);
    const bottom = this.gy(PAD + cv.row1 + 1);
    const g = this.scene.add.graphics().setDepth(0.3);
    g.fillStyle(0x9fdcdc, 0.95).fillRect(x0 + 4, top, x1 - x0 - 8, bottom - top - 24);
    // 垂れ下がる大きなつららの先
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = x0 + 2 + ((x1 - x0 - 4) * i) / n;
      const b = x0 + 2 + ((x1 - x0 - 4) * (i + 1)) / n;
      const tip = i === 2 ? bottom : i % 2 ? bottom - 10 : bottom - 16;
      g.fillStyle(i % 2 ? 0xbff0f0 : 0xa8e4e4, 0.95).fillTriangle(a, bottom - 26, b, bottom - 26, (a + b) / 2, tip);
    }
    g.fillStyle(0xffffff, 0.7).fillRect(x0 + 10, top, 3, bottom - top - 34).fillRect(x0 + 30, top + 20, 2, bottom - top - 60);
    this.objects.push(g);
    this.curtain = { g };
  }

  // ---------- 逃走パート ----------
  setupEscape() {
    this.slope = null;
    this.hot = null;
    this.lastHot = 'calm';
    this.drips = this.scene.time.addEvent({ delay: 140, loop: true, callback: () => this.drip() });
    this.objects.push({ destroy: () => this.drips.remove() });
    // 横たわる者はいない。望遠鏡だけが倒れている
    const tl = this.cfg.telescope;
    if (tl) this.objects.push(drawLyingTelescope(this.scene, ...this.toWorld(tl.col, tl.row), true));
  }

  // 霧氷がしずくになって落ちる・足元から湯気（見た目だけ）
  drip() {
    const p = this.player;
    const scene = this.scene;
    const x = p.x + (Math.random() - 0.5) * 900;
    const y = p.y - 200 + Math.random() * 300;
    // 下を見ると、つづら折りの山道が崩れ落ちていく（平地の下の、区間4のくぼみに、岩と雪のかたまりが落ちていく）
    if (Math.random() < 0.08) {
      const [bx, by] = this.toWorld(50 + Math.random() * 30, 27);
      const chunk = scene.add.rectangle(bx, by, 8 + Math.random() * 10, 6 + Math.random() * 8, Math.random() < 0.5 ? 0xe8f4f6 : 0x3a5a60).setDepth(0.35);
      scene.tweens.add({ targets: chunk, y: by + 160 + Math.random() * 80, angle: (Math.random() - 0.5) * 300, duration: 900 + Math.random() * 400, ease: 'Quad.easeIn', onComplete: () => chunk.destroy() });
    }
    if (Math.random() < 0.5) {
      const d = scene.add.rectangle(x, y, 1.5, 4, 0xcff4ff, 0.8).setDepth(0.9);
      scene.tweens.add({ targets: d, y: y + 80, alpha: 0, duration: 600, ease: 'Quad.easeIn', onComplete: () => d.destroy() });
    } else {
      const s = scene.add.circle(x, p.y + 4, 4 + Math.random() * 6, 0xffe0d0, 0.18).setDepth(0.9);
      scene.tweens.add({ targets: s, y: s.y - 50, scale: 2, alpha: 0, duration: 1400, onComplete: () => s.destroy() });
    }
  }

  // 怒りの揺れで、崖のそばの大きなつららが倒れて、クレバスをまたいで崖へ登る坂になる（PlanetStageScene が、部屋に落ちて入ったあとに呼ぶ）
  async dropIcicle() {
    if (this.slope) return;
    const scene = this.scene;
    const c = this.curtain;
    Sound.play('quake', { dur: 1.1 });
    scene.cameras.main.shake(900, 0.008);
    await new Promise((r) => scene.time.delayedCall(700, r));
    if (!c.g.active) return;
    scene.tweens.add({ targets: c.g, alpha: 0, y: 40, duration: 380, ease: 'Quad.easeIn' });
    await new Promise((r) => scene.time.delayedCall(360, r));
    Sound.play('shatter');
    scene.cameras.main.shake(300, 0.012);
    this.putSlope();
    // クレバスの下から、溶岩がせり上がってくる
    const L = scene.room?.lava;
    if (L) L.rising = true;
  }

  // 坂：2列ごとに1行ずつ上がる、見えない足場（1行の段差は歩いて登れる）。その上に、斜めに倒れた太いつららを描く
  putSlope() {
    const cells = this.cfg.slope ?? [];
    if (!cells.length) return;
    for (const [c, r] of cells) if (!this.layer.getTileAt(PAD + c, PAD + r)) this.layer.putTileAt(T.ICE, PAD + c, PAD + r).setCollision(true, true, true, true).setVisible(false);
    // 段の上のまん中あたりを通る線（足が沈みすぎず、浮きすぎない）
    const lo = cells.reduce((a, b) => (b[0] > a[0] ? b : a));
    const hi = cells.reduce((a, b) => (b[0] < a[0] ? b : a));
    const x0 = this.gx(PAD + hi[0]) - 10;
    const y0 = this.gy(PAD + hi[1]) + 2;
    const x1 = this.gx(PAD + lo[0] + 1) + 6;
    const y1 = this.gy(PAD + lo[1] + 1) + 2;
    const g = this.scene.add.graphics().setDepth(0.8);
    const th = 12;
    g.fillStyle(0xa8e4e4, 0.95).fillPoints([{ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x1, y: y1 + th }, { x: x0, y: y0 + th }], true);
    g.fillStyle(0x7ac4c8, 0.95).fillPoints([{ x: x0, y: y0 + th - 3 }, { x: x1, y: y1 + th - 3 }, { x: x1, y: y1 + th }, { x: x0, y: y0 + th }], true);
    g.lineStyle(2, 0xe8ffff, 0.9).lineBetween(x0 + 6, y0 + 2, x1 - 14, y1 + 2);
    // 折れた太い根もとは崖の上に、とがった先は平地に
    g.fillStyle(0xa8e4e4, 0.95).fillTriangle(x1, y1, x1, y1 + th, x1 + 16, y1 + th);
    g.fillStyle(0xc8f4f4, 0.95).fillRect(x0 - 4, y0 - 2, 8, th + 4);
    this.objects.push(g);
    this.slope = { g };
  }

  // 溶岩に触れて入り口へ戻されたとき（坂は倒れたまま残っているので、何もしない）
  onLavaReset() {}

  updateEscape(time, delta, p, paused) {
    // 坂を登って崖の上（玉の側）に着いた：怒りの揺れで、ひびの岩が崩れて棚の口が開く。熱風が吹きはじめる。
    // （坂は残る。熱風で崖から落とされても、坂を登り直せる）
    const cl = this.cfg.cliff;
    if (this.slope && !this.hot && p.onGround && p.x < this.gx(PAD + cl.col1 + 1) - 10 && p.body.bottom <= this.gy(PAD + cl.row) + 1) {
      this.hot = { start: time + 700 };
      this.scene.time.delayedCall(700, () => this.scene.room?.features?.snow === this && this.scene.collapse());
    }
    const hw = this.cfg.hotWind;
    let phase = 'calm';
    let k = 0;
    if (this.hot && time >= this.hot.start) {
      let t = time - this.hot.start;
      if (t >= hw.firstCalm) {
        t = (t - hw.firstCalm) % (hw.warn + hw.gust + hw.calm);
        if (t < hw.warn) {
          phase = 'warn';
          k = t / hw.warn;
        } else if (t < hw.warn + hw.gust) {
          phase = 'gust';
          k = 1;
        }
      }
    }
    const a = hw.area;
    const inArea = p.x >= this.gx(PAD + a.col0) && p.x < this.gx(PAD + a.col1 + 1) && p.body.bottom <= this.gy(PAD + a.row1) + 2 && p.body.bottom >= this.gy(PAD + a.row0);
    this.zoneK += ((inArea ? 1 : 0) - this.zoneK) * Math.min(1, delta / 300);
    if (phase !== this.lastHot) {
      if (phase === 'warn' && inArea) Sound.play('hotWind');
      if (phase === 'calm') this.gustHit = false;
      this.lastHot = phase;
    }
    // 熱風の見た目：赤い霞が濃くなり、しずくが横に流れる
    const z = this.zoneK;
    const s = phase === 'gust' ? 0.8 : phase === 'warn' ? 0.1 + 0.4 * k : 0;
    const speed = (phase === 'gust' ? 1200 : 300 + 700 * k) * (delta / 1000);
    for (const st of this.streaks) {
      st.x += speed * (0.6 + (st.width / 38) * 0.8);
      if (st.x > 990) {
        st.x = -40;
        st.y = Math.random() * 540;
      }
      st.setAlpha(s * z * 0.7);
    }
    this.fog.setAlpha((phase === 'gust' ? 0.3 : phase === 'warn' ? 0.15 * k : 0) * z);
    this.frost.setAlpha((phase === 'gust' ? 0.5 : 0.3 * k) * z);
    this.updateFlags(time, phase === 'gust' ? 1 : k);
    // 熱風のあいだ、風よけの後ろにいなければ、溶けた雪の上を右へ押し戻される（1段ぶん）。死なない
    if (phase === 'gust' && inArea && !paused && !this.gustHit && !p.locked && !this.sheltered(p)) {
      this.gustHit = true;
      p.knock(hw.push, -90, hw.pushMs);
      Sound.play('dodge');
    }
    if (!paused) this.updateVoids(p);
  }

  reset() {
    if (this.frozen) this.thaw(this.player, true);
  }

  destroy() {
    this.wind?.stop(0.3);
    if (this.player) {
      this.player.frozen = false;
      this.player.onIce = false;
    }
  }
}
