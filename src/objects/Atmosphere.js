import Phaser from 'phaser';
import { TILE } from '../config/planets.js';
import { PAD } from '../systems/CircleMap.js';
import { ROOM_TEMPERATURE, ATMOSPHERE } from '../config/atmosphere.js';
import { Sound } from '../systems/Sound.js';

// 部屋の空気（見た目の土台。quality1.md、DESIGN.md「部屋の空気」）。今は深海の部屋だけで有効。ほかの部屋でも使える形にしてある。
//   1. 部屋の温度の色：画面全体に、部屋の色をうっすら重ねる（config/atmosphere.js の ROOM_TEMPERATURE）
//   2. 漂う粒：海の雪（1〜2pxの白い粒が下へ）と小さな泡（上へ）。奥（小さく遅い・暗さの下）と手前（大きく薄い）の2層で奥行き
//   3. 光源と暗さ：画面を黒く塗り、光源のまわりだけ段々の輪（4段）で抜く（赤い部屋の「闇の部屋」と同じ、RenderTexture の erase）。
//      暗さの層は地形のタイルの上（深さ DARK_DEPTH。quality2 で上に戻した。岩はふちの線で見せる）。渦・攻撃・レバー・ボタン・玉・
//      空気だまり・息のゲージは暗さより上に描かれるので、暗くしても必ず見える。ひびの岩は、ひびの光る線をいつもうっすら出す（CrackedWalls の minGlow）
//   4. 背景のシルエット：奥（カメラの0.2倍）＝遠い海底の山なみと沈んだ柱の影、中（0.5倍）＝海藻と岩。円のふちで切る
// 絵はドットのまま：粒・光の輪・シルエットの線は、どれも2pxの格子にそろえる（なめらかなぼかしは使わない）
//
// quality2.md 1（明暗をはっきりさせる）：
//   1-1 深さのグラデーション：背景を、上は明るい紺、下へ行くほど黒に近い色の段（8段）で塗る。暗さも深いほど濃い（同じ段）
//   1-2 上から差す光の筋：斜めの薄い帯（3〜6本。玉座の間に近いほど多く強く）。暗さを抜き、背景に淡い色を足す。カメラの0.3倍
//   1-3 岩は暗く、ふちだけ明るく：暗さの層を地形のタイルの「上」に戻し（部屋全体が暗くなる）、岩の上の面に明るい線、
//       横の面に少し暗めの線を、暗さより上に描く（RIM_DEPTH）。岩はふちの線で壁だと分かる
//       （quality1 では暗さを地形の上に重ねたら、岩の壁が水と同じ色に沈んだので下げていた）
//   1-4 画面のすみを段々に暗く（3段のビネット）
//   1-5 息が3割を切ったら：ビネットが狭くなる・音がこもる・心臓の音（息が減るほど速く）。空気だまりに入ると、すっと戻って「ぷはっ」
// 暗さより上にあるもの（いつもはっきり見える）：岩のふちの線・ひびの光る線（0.5）・レバー（1）・水の中の物（10〜）・玉・空気だまり・
// 渦・攻撃・息のゲージ。暗さの下：背景・シルエット・地形のタイル（ふちの線は上）
const DARK_DEPTH = 0.25;
const RIM_DEPTH = 0.27;
const DOT = 2; // ドットの大きさ（光の輪・粒をそろえる格子）
const LOW_BREATH = 0.3; // 息がこれより少ないと、ビネット・こもり・心臓の音（quality2 1-5）
const VIG_STEPS = 6; // ビネットの狭さの段（0 = ふだん、5 = 息がいちばん少ない）
const LIGHT_RADII = [48, 64, 88, 120, 160, 220]; // 光の輪の大きさ（このどれかに丸める）
const LIGHT_LEVELS = [0.45, 0.7, 0.95]; // 光の強さ（このどれかに丸める）

// 決まった種から作る乱数（シルエットと発光する物の置き場所を、毎回同じにする）
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 段々の光の輪（4段）。中心ほど強く抜く。2pxの格子で描く
function lightKey(scene, r, level) {
  const key = `atmo-light-${r}-${level}`;
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, r * 2, r * 2);
  const c = t.getContext();
  const img = c.createImageData(r * 2, r * 2);
  const steps = [
    [0.42, 1],
    [0.62, 0.72],
    [0.8, 0.46],
    [1, 0.2],
  ];
  for (let y = 0; y < r * 2; y += DOT)
    for (let x = 0; x < r * 2; x += DOT) {
      const d = Math.hypot(x + DOT / 2 - r, y + DOT / 2 - r) / r;
      const st = steps.find(([lim]) => d < lim);
      if (!st) continue;
      const a = Math.round(255 * st[1] * level);
      for (let yy = y; yy < y + DOT; yy++)
        for (let xx = x; xx < x + DOT; xx++) {
          const i = (yy * r * 2 + xx) * 4;
          img.data[i + 3] = a;
        }
    }
  c.putImageData(img, 0, 0);
  t.refresh();
  return key;
}

// 画面のすみの段々の暗さ（3段）。k：狭さ（0〜VIG_STEPS-1）。4pxの格子で、なめらかにしない
function vignetteKey(scene, k) {
  const key = `atmo-vig-${k}`;
  if (scene.textures.exists(key)) return key;
  const W = 960;
  const H = 540;
  const t = scene.textures.createCanvas(key, W, H);
  const c = t.getContext();
  const img = c.createImageData(W, H);
  const shrink = k * 0.085;
  const steps = [
    [1.36 - shrink, 0.46 + k * 0.05],
    [1.24 - shrink, 0.28 + k * 0.05],
    [1.12 - shrink, 0.13 + k * 0.04],
  ];
  const B = 4;
  for (let y = 0; y < H; y += B)
    for (let x = 0; x < W; x += B) {
      const d = Math.hypot((x + B / 2 - W / 2) / (W / 2), (y + B / 2 - H / 2) / (H / 2));
      const st = steps.find(([lim]) => d > lim);
      if (!st) continue;
      const a = Math.round(255 * Math.min(0.85, st[1]));
      for (let yy = y; yy < y + B; yy++)
        for (let xx = x; xx < x + B; xx++) {
          const i = (yy * W + xx) * 4;
          img.data[i + 3] = a;
        }
    }
  c.putImageData(img, 0, 0);
  t.refresh();
  return key;
}

// 0〜1 の決まった値（j ごとに同じ。光の筋の幅・傾きなど）
function hash01(j) {
  const x = Math.sin(j * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// 色を target へ k だけ寄せる
function mix(a, b, k) {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(ca, cb, 100, Math.round(k * 100));
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}

export class Atmosphere {
  // 有効な部屋か（温度の色が enabled で、ATMOSPHERE に設定がある）
  static enabledFor(planetId) {
    return !!ROOM_TEMPERATURE[planetId]?.enabled && !!ATMOSPHERE[planetId];
  }

  // features：RoomFeatures（空気だまり・ひびの岩とレバー・玉座の間）。orbAt：玉の絵（なければ null）を返す関数
  constructor(scene, { planet, cm, mapX, mapY, features, orbAt = () => null, throneEntranceCol = null }) {
    this.scene = scene;
    this.cfg = ATMOSPHERE[planet.id];
    this.cm = cm;
    this.mapX = mapX;
    this.mapY = mapY;
    this.features = features;
    this.orbAt = orbAt;
    this.objects = [];
    this.rcx = mapX + cm.cx * TILE;
    this.rcy = mapY + cm.cy * TILE;
    this.R = cm.R * TILE;
    this.bg = planet.interior;
    this.hallX = throneEntranceCol !== null ? mapX + (throneEntranceCol + PAD) * TILE : Infinity;

    // 1. 部屋の温度の色（息のゲージ・字幕（900〜）より下）
    const T = ROOM_TEMPERATURE[planet.id];
    this.tint = scene.add.rectangle(0, 0, 960, 540, T.color, T.alpha).setOrigin(0).setScrollFactor(0).setDepth(890);
    this.objects.push(this.tint);

    // 1-1. 深さの段（world の y で。上の行 top 〜 下の行 bottom を段の数で分ける）
    const D = this.cfg.depth;
    this.depthTop = mapY + (PAD + D.top) * TILE;
    this.depthBot = mapY + (PAD + D.bottom) * TILE;
    this.bandOf = (wy) => Phaser.Math.Clamp(Math.floor(((wy - this.depthTop) / (this.depthBot - this.depthTop)) * D.colors.length), 0, D.colors.length - 1);
    this.roomMask = this.makeRoomMask();
    this.buildDepthGradient();

    // 4. 背景のシルエット
    if (this.cfg.silhouettes) this.buildSilhouettes();

    // 1-2. 上から差す光の筋（背景に淡い色。暗さを抜く形は update で RenderTexture へ）
    this.shaftG = scene.add.graphics().setScrollFactor(0).setDepth(-4.45);
    this.shaftErase = scene.make.graphics({}, false);
    this.objects.push(this.shaftG);
    this.shaftDim = 1; // 大きな影が横切るあいだ、少し暗く（quality2 3-2）

    // 1-3. 岩のふちの線（暗さより上）。カメラのまわりだけ描き、カメラが動いたら描き直す
    this.layer = features.layer;
    this.rimG = scene.add.graphics().setDepth(RIM_DEPTH);
    this.objects.push(this.rimG);
    this.rimRect = null;
    this.rimAt = 0;

    // 1-4. 画面のすみの暗さ（段々）。1-5 で息が減ると狭くなる。今までのなめらかなビネット（カメラの postFX）は使わない
    if (this.cfg.vignette) {
      for (let k = 0; k < VIG_STEPS; k++) vignetteKey(scene, k);
      this.vig = scene.add.image(0, 0, vignetteKey(scene, 0)).setOrigin(0).setScrollFactor(0).setDepth(880);
      this.objects.push(this.vig);
      if (features.breathVignette) {
        scene.cameras.main.postFX?.remove(features.breathVignette);
        features.breathVignette = null;
      }
    }
    this.lowFx = 0; // 息が少ないときの演出の強さ（0〜1。見た目と音だけ）
    this.nextBeat = 0;
    this.lastBreath = features.breath ?? null;
    this.wasLow = false;
    this.muffle = null;
    // 水の色（部屋の円の上に重ねる半透明の青）を少し薄くする。上に重なる青が、明暗の差を消していたので
    features.waterOverlay?.setAlpha(0.62);

    // 光る物（壁ぎわのクラゲと、床の海藻）
    this.glowers = this.placeGlowers();
    this.glowG = scene.add.graphics().setDepth(0.45); // 地形と暗さより上、水より下（水の中に見える）
    this.objects.push(this.glowG);

    // 3. 暗さ
    this.dark = scene.add.renderTexture(0, 0, 960, 540).setOrigin(0).setScrollFactor(0).setDepth(DARK_DEPTH);
    this.circleG = scene.make.graphics({}, false); // 暗さの形（部屋の円）。RenderTexture に描くだけ
    this.objects.push(this.dark);
    if (features.walls) features.walls.minGlow = 0.45; // ひびの岩：ひびの光る線をいつも出す（暗くても見える）

    // 2. 漂う粒（画面の座標で持つ。カメラが動いたら、層の奥行きの分だけずらす）
    this.farG = scene.add.graphics().setScrollFactor(0).setDepth(-3.5); // 奥：地形と暗さの下
    this.nearG = scene.add.graphics().setScrollFactor(0).setDepth(10.58); // 手前：水の上（薄く）
    this.objects.push(this.farG, this.nearG);
    const P = this.cfg.particles;
    const mk = (n, kind, layer) =>
      Array.from({ length: n }, () => ({
        kind,
        layer,
        x: Math.random() * 960,
        y: Math.random() * 540,
        v: kind === 'snow' ? (layer === 'far' ? 5 + Math.random() * 6 : 12 + Math.random() * 10) : layer === 'far' ? -(14 + Math.random() * 10) : -(26 + Math.random() * 14),
        ph: Math.random() * 6.28,
        size: kind === 'snow' ? (layer === 'far' ? 1 : 2) : layer === 'far' ? 2 : 3,
      }));
    this.particles = [...mk(P.snowFar, 'snow', 'far'), ...mk(P.snowNear, 'snow', 'near'), ...mk(P.bubbleFar, 'bubble', 'far'), ...mk(P.bubbleNear, 'bubble', 'near')];
    this.lastScroll = null;
    this.lightCount = 0;
  }

  // 部屋の円の形のマスク（背景の段・シルエットを、円のふちで切る）
  makeRoomMask() {
    const maskG = this.scene.make.graphics({}, false);
    maskG.fillStyle(0xffffff).fillCircle(this.rcx, this.rcy, this.R - TILE);
    this.maskG = maskG;
    return maskG.createGeometryMask();
  }

  // ---------- 1-1. 深さのグラデーション（背景の円の上に、段で塗る） ----------
  buildDepthGradient() {
    const { rcx, rcy, R } = this;
    const D = this.cfg.depth;
    const g = this.scene.add.graphics().setDepth(-4.9);
    g.setMask(this.roomMask);
    this.objects.push(g);
    const n = D.colors.length;
    const h = (this.depthBot - this.depthTop) / n;
    for (let i = 0; i < n; i++) {
      const y0 = i === 0 ? rcy - R : Math.round(this.depthTop + i * h);
      const y1 = i === n - 1 ? rcy + R : Math.round(this.depthTop + (i + 1) * h);
      g.fillStyle(D.colors[i], 1).fillRect(rcx - R, y0, R * 2, y1 - y0);
    }
  }

  // ---------- 背景のシルエット（奥 0.2倍・中 0.5倍。円のふちで切る） ----------
  buildSilhouettes() {
    const s = this.scene;
    const { rcx, rcy, R } = this;
    const mask = this.roomMask;
    const roomW = this.mapX + this.cm.cols * TILE;
    const layer = (f, depth) => {
      const g = s.add.graphics().setDepth(depth).setScrollFactor(f, 1);
      g.setMask(mask);
      this.objects.push(g);
      return g;
    };
    const snap = (v) => Math.round(v / DOT) * DOT;
    // 奥：遠い海底の山なみと、沈んだ柱の影。背景にいちばん近い色（遠い）
    {
      const f = 0.2;
      const g = layer(f, -4.6);
      const col = mix(this.bg, 0x2c5878, 0.16);
      const colDark = mix(this.bg, 0x2c5878, 0.1);
      const r = rng(7);
      const x0 = -300;
      const x1 = roomW * f + 1700;
      const base = rcy + R;
      // 山なみ（2pxの段で、ぎざぎざに）
      const pts = [{ x: x0, y: base }];
      let h = 0.5;
      for (let x = x0; x <= x1; x += 24) {
        h = Phaser.Math.Clamp(h + (r() - 0.5) * 0.18, 0.2, 0.9);
        pts.push({ x: snap(x), y: snap(rcy + 150 + (1 - h) * 260) });
      }
      pts.push({ x: x1, y: base });
      g.fillStyle(colDark).fillPoints(pts, true);
      // 沈んだ柱の影（太い柱と、折れた先）
      for (let x = x0 + 120; x < x1; x += 260 + r() * 260) {
        const w = snap(26 + r() * 30);
        const top = snap(rcy - 40 + r() * 200);
        const lean = (r() - 0.5) * 18;
        g.fillStyle(col).fillPoints(
          [
            { x: snap(x), y: base },
            { x: snap(x + lean), y: top + 10 },
            { x: snap(x + lean + w * 0.4), y: top },
            { x: snap(x + lean + w * 0.7), y: top + 14 },
            { x: snap(x + lean + w), y: top + 6 },
            { x: snap(x + w), y: base },
          ],
          true,
        );
        // 柱の頭の飾り（四角い段）
        if (r() < 0.5) g.fillRect(snap(x + lean - 6), top + 18, w + 12, 8);
      }
    }
    // 中：海藻と岩。奥より少し濃いが、触れるもの（タイル）よりは暗い
    {
      const f = 0.5;
      const g = layer(f, -4.3);
      const rock = mix(this.bg, 0x000000, 0.45);
      const weed = mix(this.bg, 0x1a5a4a, 0.22);
      const r = rng(11);
      const x0 = -300;
      const x1 = roomW * f + 1700;
      const base = rcy + R;
      for (let x = x0; x < x1; x += 120 + r() * 220) {
        // 岩（角ばった丸み）
        const w = snap(60 + r() * 120);
        const top = snap(rcy + 180 + r() * 160);
        g.fillStyle(rock).fillPoints(
          [
            { x: snap(x), y: base },
            { x: snap(x + w * 0.1), y: top + 20 },
            { x: snap(x + w * 0.35), y: top },
            { x: snap(x + w * 0.7), y: top + 8 },
            { x: snap(x + w), y: top + 30 },
            { x: snap(x + w * 1.05), y: base },
          ],
          true,
        );
        // 海藻（岩の上から、ゆらいだ帯）
        const n = 2 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) {
          const sx = x + w * (0.2 + r() * 0.6);
          const len = 60 + r() * 140;
          let px = sx;
          for (let yy = 0; yy < len; yy += DOT * 3) {
            const wob = Math.sin(yy / 22 + i) * 5;
            g.fillStyle(weed).fillRect(snap(px + wob), snap(top + 6 - yy), 4, DOT * 3);
          }
          px += 0;
        }
      }
    }
  }

  // ---------- 発光するクラゲ・海藻（壁ぎわと床に少し） ----------
  placeGlowers() {
    const { data, cols, rows } = this.cm;
    const solid = (c, r) => r < 0 || r >= rows || c < 0 || c >= cols || data[r][c] >= 0;
    const r = rng(23);
    const wallSpots = [];
    const floorSpots = [];
    const maxC = Math.min(cols - 2, Number.isFinite(this.hallX) ? Math.floor((this.hallX - this.mapX) / TILE) - 2 : cols - 2);
    for (let c = PAD + 8; c < maxC; c++)
      for (let rr = 2; rr < rows - 2; rr++) {
        if (solid(c, rr)) continue;
        // 床：下が固く、上3マスが水
        if (solid(c, rr + 1) && !solid(c, rr - 1) && !solid(c, rr - 2) && !solid(c, rr - 3)) floorSpots.push([c, rr]);
        // 壁ぎわ：左か右の2マス先が固く、まわりは水
        else if ((solid(c - 2, rr) || solid(c + 2, rr)) && !solid(c - 1, rr) && !solid(c + 1, rr) && !solid(c, rr - 1) && !solid(c, rr + 1) && rr % 3 === 0) wallSpots.push([c, rr]);
      }
    const pick = (list, n, kind, out) => {
      const pool = [...list];
      for (let tries = 0; tries < 400 && out.filter((g) => g.kind === kind).length < n && pool.length; tries++) {
        const i = Math.floor(r() * pool.length);
        const [c, rr] = pool.splice(i, 1)[0];
        const x = this.mapX + c * TILE + TILE / 2;
        const y = this.mapY + rr * TILE + (kind === 'weed' ? TILE : TILE / 2);
        if (out.some((g) => Math.hypot(g.x - x, g.y - y) < 18 * TILE)) continue;
        out.push({ kind, x, y, ph: r() * 6.28, len: 3 + Math.floor(r() * 3) });
      }
    };
    const out = [];
    pick(wallSpots, this.cfg.glowers.jelly, 'jelly', out);
    pick(floorSpots, this.cfg.glowers.weed, 'weed', out);
    return out;
  }

  drawGlowers(time) {
    const g = this.glowG;
    g.clear();
    const view = this.scene.cameras.main.worldView;
    for (const o of this.glowers) {
      if (o.x < view.x - 60 || o.x > view.right + 60 || o.y < view.y - 80 || o.y > view.bottom + 80) continue;
      const pulse = 0.75 + 0.25 * Math.sin(time / 700 + o.ph);
      if (o.kind === 'jelly') {
        // クラゲ：ゆっくり上下する傘と、ゆれる足（ドット）
        const y = Math.round((o.y + Math.sin(time / 1200 + o.ph) * 6) / DOT) * DOT;
        const x = Math.round(o.x / DOT) * DOT;
        g.fillStyle(0x8af0ff, 0.25 * pulse).fillRect(x - 10, y - 8, 20, 12);
        g.fillStyle(0xb8f8ff, 0.85 * pulse).fillRect(x - 6, y - 6, 12, 2).fillRect(x - 8, y - 4, 16, 4).fillRect(x - 8, y, 16, 2);
        g.fillStyle(0xe8ffff, 0.9).fillRect(x - 2, y - 4, 4, 2);
        for (let i = -1; i <= 1; i++) {
          for (let k = 0; k < o.len; k++) {
            const sway = Math.round(Math.sin(time / 500 + o.ph + k * 0.8) * (k * 0.6));
            g.fillStyle(0x8ae8ff, 0.7 * pulse * (1 - k / (o.len + 1))).fillRect(x + i * 5 + sway, y + 2 + k * 4, 2, 4);
          }
        }
      } else {
        // 発光する海藻：床から伸びる3本。先が光る
        const x = Math.round(o.x / DOT) * DOT;
        for (let i = -1; i <= 1; i++) {
          let px = x + i * 6;
          const n = o.len + 2 + (i === 0 ? 2 : 0);
          for (let k = 0; k < n; k++) {
            const sway = Math.round(Math.sin(time / 900 + o.ph + k * 0.6 + i) * k * 0.7);
            const tip = k >= n - 2;
            g.fillStyle(tip ? 0x9affc8 : 0x2a8a6a, tip ? 0.9 * pulse : 0.8).fillRect(px + sway, o.y - (k + 1) * 6, 2, 6);
          }
          px += 0;
        }
      }
    }
  }

  // ---------- 光源（画面に出すのは cfg.lights 個まで。プレイヤーがいちばん先） ----------
  collectLights(time, player) {
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const cx = view.centerX;
    const cy = view.centerY;
    const list = [];
    const on = (x, y, r) => x > view.x - r && x < view.right + r && y > view.y - r && y < view.bottom + r;
    for (const a of this.features.airPockets ?? []) if (!a.popped && on(a.x, a.y, a.r * 2)) list.push({ x: a.x, y: a.y, r: a.r * 2.1, s: 0.95 });
    for (const o of this.glowers) if (on(o.x, o.y, 80)) list.push({ x: o.x, y: o.y - (o.kind === 'weed' ? 22 : 0), r: o.kind === 'jelly' ? 72 : 60, s: 0.7 * (0.85 + 0.15 * Math.sin(time / 700 + o.ph)) });
    const orb = this.orbAt();
    if (orb && on(orb.x, orb.y, 100)) list.push({ x: orb.x, y: orb.y, r: 96, s: 0.95 });
    for (const l of this.features.walls?.levers ?? []) {
      const x = l.bx ?? l.x;
      const y = l.by ?? l.y;
      if (on(x, y, 60)) list.push({ x, y, r: 52, s: 0.45 });
    }
    list.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    // プレイヤーのまわり（ほんのり）はいつも
    const lights = [{ x: player.x, y: player.y - 13, r: 112, s: 0.72 }, ...list].slice(0, this.cfg.lights);
    this.lightCount = lights.length;
    return lights;
  }

  // ---------- 毎フレーム ----------
  update(time, delta, player) {
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const z = cam.zoom;
    const dt = Math.min(delta, 50) / 1000;

    // 暗さ：深いほど濃い（段）。玉座の間の中は薄く（光の柱を今のまま見せる）
    const inHall = Phaser.Math.Clamp((view.centerX - this.hallX) / 240 + 0.5, 0, 1);
    this.inHall = inHall;
    const darks = this.cfg.depth.darks;
    const rt = this.dark;
    rt.clear();
    // 部屋の円の中だけ、4pxの横の帯で塗る（ふちは段々。エレベーターは暗くしない）
    const cg = this.circleG;
    cg.clear();
    const Rd = this.R - TILE * 0.5;
    const STRIP = 4;
    for (let sy = 0; sy < 540; sy += STRIP) {
      const wy = view.y + (sy + STRIP / 2) / z;
      const dy = wy - this.rcy;
      if (Math.abs(dy) >= Rd) continue;
      const hw = Math.sqrt(Rd * Rd - dy * dy);
      const x0 = Math.max(0, Math.round(((this.rcx - hw - view.x) * z) / DOT) * DOT);
      const x1 = Math.min(960, Math.round(((this.rcx + hw - view.x) * z) / DOT) * DOT);
      if (x1 <= x0) continue;
      const a = Phaser.Math.Linear(darks[this.bandOf(wy)], this.cfg.darkHall, inHall);
      cg.fillStyle(0x000208, a).fillRect(x0, sy, x1 - x0, STRIP);
    }
    rt.draw(cg);
    // 1-2. 光の筋：暗さを抜く（背景に淡い色も足す）
    this.drawShafts(time, player, rt);
    for (const L of this.collectLights(time, player)) {
      const rr = LIGHT_RADII.reduce((best, v) => (Math.abs(v - L.r * z) < Math.abs(best - L.r * z) ? v : best), LIGHT_RADII[0]);
      const lv = LIGHT_LEVELS.reduce((best, v) => (Math.abs(v - L.s) < Math.abs(best - L.s) ? v : best), LIGHT_LEVELS[0]);
      const sx = Math.round(((L.x - view.x) * z) / DOT) * DOT;
      const sy = Math.round(((L.y - view.y) * z) / DOT) * DOT;
      rt.erase(lightKey(this.scene, rr, lv), sx - rr, sy - rr);
    }

    this.drawGlowers(time);
    this.drawRims(time, view);
    this.updateBreathFx(time, dt);

    // 粒：カメラが動いた分だけ、層の奥行き（奥 0.3倍・手前 1倍）でずらし、画面の外に出たら反対側へ
    const sc = { x: cam.scrollX, y: cam.scrollY };
    const d = this.lastScroll ? { x: (sc.x - this.lastScroll.x) * z, y: (sc.y - this.lastScroll.y) * z } : { x: 0, y: 0 };
    this.lastScroll = sc;
    const big = Math.abs(d.x) > 200 || Math.abs(d.y) > 200; // カメラが飛んだ（ワープ・やり直し）
    const fg = this.farG;
    const ng = this.nearG;
    fg.clear();
    ng.clear();
    const { data, cols, rows } = this.cm;
    for (const p of this.particles) {
      const f = p.layer === 'far' ? 0.3 : 1;
      if (!big) {
        p.x -= d.x * f;
        p.y -= d.y * f;
      }
      p.y += p.v * dt;
      p.x += Math.sin(time / (p.kind === 'snow' ? 1400 : 500) + p.ph) * (p.kind === 'snow' ? 4 : 10) * dt;
      if (p.x < -10) p.x += 980;
      if (p.x > 970) p.x -= 980;
      if (p.y < -10) p.y += 560;
      if (p.y > 550) p.y -= 560;
      // 円の外（暗黒）と、岩の中には出さない
      const wx = view.x + p.x / z;
      const wy = view.y + p.y / z;
      if (Math.hypot(wx - this.rcx, wy - this.rcy) > this.R - TILE * 1.5) continue;
      const c = Math.floor((wx - this.mapX) / TILE);
      const r = Math.floor((wy - this.mapY) / TILE);
      if (r >= 0 && r < rows && c >= 0 && c < cols && data[r][c] >= 0) continue;
      const x = Math.round(p.x / DOT) * DOT;
      const y = Math.round(p.y / DOT) * DOT;
      const g = p.layer === 'far' ? fg : ng;
      if (p.kind === 'snow') g.fillStyle(0xe8f4ff, p.layer === 'far' ? 0.55 : 0.22).fillRect(x, y, p.size, p.size);
      else {
        // 小さな泡（ドットの輪）
        const a = p.layer === 'far' ? 0.45 : 0.3;
        g.fillStyle(0xd8f0ff, a).fillRect(x - 1, y - p.size, 2, 1).fillRect(x - 1, y + p.size - 1, 2, 1).fillRect(x - p.size, y - 1, 1, 2).fillRect(x + p.size - 1, y - 1, 1, 2);
        g.fillStyle(0xffffff, a + 0.2).fillRect(x - 1, y - 1, 1, 1);
      }
    }
  }

  // ---------- 1-2. 上から差す光の筋 ----------
  // 画面の上から斜めに下りる薄い帯。カメラの0.3倍で横に流れ、10秒で1往復ゆれる。上ほど明るく、下へ4段で消える。
  // 筋の「列」は 150px おきにあり、どの列に筋が出るかは、玉座の間に近いほど多くなる（3〜6本）。玉座の間の中では、光の柱にまかせて消す
  drawShafts(time, player, rt) {
    const S = this.cfg.shafts;
    const g = this.shaftG;
    const e = this.shaftErase;
    g.clear();
    e.clear();
    if (!S) return;
    const cam = this.scene.cameras.main;
    const startX = this.mapX + (PAD + 6) * TILE;
    const near = Number.isFinite(this.hallX) ? Phaser.Math.Clamp((player.x - startX) / (this.hallX - startX), 0, 1) : 0;
    const SP = 150;
    const want = Phaser.Math.Linear(S.min, S.max, near); // 画面（960px）に出したい本数
    const density = Math.min(1, want / (960 / SP));
    const deep = Phaser.Math.Clamp((cam.worldView.centerY - this.depthTop) / (this.depthBot - this.depthTop), 0, 1);
    const k = (1 - this.inHall) * this.shaftDim * (1 - deep * 0.45);
    if (k <= 0.01) return;
    const strength = Phaser.Math.Linear(S.strength[0], S.strength[1], near) * k;
    const px = cam.scrollX * 0.3;
    const sway = Math.sin((time / 10000) * Math.PI * 2) * 26;
    const j0 = Math.floor((px - 300) / SP);
    const j1 = Math.ceil((px + 960 + 100) / SP);
    const STEP = 6;
    for (let j = j0; j <= j1; j++) {
      const h = hash01(j);
      const on = Phaser.Math.Clamp((density - h) / 0.12, 0, 1); // 近づくと、ふっと現れる
      if (on <= 0) continue;
      const w = 28 + Math.round(hash01(j + 50) * 30);
      const slope = 0.32 + hash01(j + 90) * 0.12;
      const len = 380 + hash01(j + 130) * 150;
      const x0 = j * SP + hash01(j + 170) * 60 - px + sway * (0.6 + h * 0.8);
      for (let y = -12; y < len; y += STEP) {
        const u = y / len;
        const lv = u < 0.25 ? 1 : u < 0.5 ? 0.7 : u < 0.75 ? 0.45 : 0.2;
        const x = Math.round((x0 + y * slope) / DOT) * DOT;
        if (x > 980 || x + w < -20) continue;
        e.fillStyle(0xffffff, strength * lv * on).fillRect(x, y, w, STEP);
        g.fillStyle(0x9ad4f4, 0.16 * lv * on * k).fillRect(x, y, w, STEP);
      }
    }
    rt.erase(e);
  }

  // ---------- 1-3. 岩のふち（上の面に明るい線、横の面に少し暗めの線）。暗さより上 ----------
  drawRims(time, view) {
    const g = this.rimG;
    const L = this.layer;
    if (!L) return;
    g.setAlpha(1 - this.inHall * 0.6);
    // カメラが、前に描いた範囲の中にいるあいだは描き直さない（岩が砕けたときのために、1秒ごとには描き直す）
    const r = this.rimRect;
    if (r && view.x > r.x && view.right < r.right && view.y > r.y && view.bottom < r.bottom && time - this.rimAt < 1000) return;
    const pad = 10 * TILE;
    this.rimRect = new Phaser.Geom.Rectangle(view.x - pad, view.y - pad, view.width + pad * 2, view.height + pad * 2);
    this.rimAt = time;
    g.clear();
    const data = L.layer.data;
    const rows = data.length;
    const cols = data[0].length;
    const c0 = Math.max(0, Math.floor((this.rimRect.x - this.mapX) / TILE));
    const c1 = Math.min(cols - 1, Math.ceil((this.rimRect.right - this.mapX) / TILE));
    const r0 = Math.max(0, Math.floor((this.rimRect.y - this.mapY) / TILE));
    const r1 = Math.min(rows - 1, Math.ceil((this.rimRect.bottom - this.mapY) / TILE));
    const solid = (c, rr) => rr >= 0 && rr < rows && c >= 0 && c < cols && (data[rr][c]?.index ?? -1) >= 0;
    const Rin = this.R - TILE * 1.2;
    const water = (c, rr) => !solid(c, rr) && Math.hypot(this.mapX + (c + 0.5) * TILE - this.rcx, this.mapY + (rr + 0.5) * TILE - this.rcy) < Rin;
    for (let rr = r0; rr <= r1; rr++)
      for (let c = c0; c <= c1; c++) {
        if (!solid(c, rr)) continue;
        const x = this.mapX + c * TILE;
        const y = this.mapY + rr * TILE;
        if (water(c, rr - 1)) {
          g.fillStyle(0x9ad8ec, 0.9).fillRect(x, y, TILE, 2);
          g.fillStyle(0x4e8aa8, 0.7).fillRect(x, y + 2, TILE, 2);
        }
        if (water(c - 1, rr)) g.fillStyle(0x3a6a86, 0.75).fillRect(x, y + 2, 2, TILE - 2);
        if (water(c + 1, rr)) g.fillStyle(0x3a6a86, 0.75).fillRect(x + TILE - 2, y + 2, 2, TILE - 2);
      }
  }

  // ---------- 1-4・1-5. ビネットと、息が少ないときの演出（見た目と音だけ。息の減る速さは変えない） ----------
  updateBreathFx(time, dt) {
    const f = this.features;
    if (!f.swim || !f.breathMax) {
      if (this.vig) this.vig.setTexture(vignetteKey(this.scene, 0));
      return;
    }
    const ratio = f.breath / f.breathMax;
    const rising = this.lastBreath !== null && f.breath > this.lastBreath + 1e-6;
    this.lastBreath = f.breath;
    const low = Math.max(0, 1 - ratio / LOW_BREATH);
    // 空気だまりに入った（息が戻りはじめた）：すっと戻る。3割を切っていたなら「ぷはっ」
    if (rising && this.wasLow) {
      this.wasLow = false;
      Sound.play('puha');
    }
    if (!rising && low > 0) this.wasLow = true;
    const target = rising ? 0 : low;
    this.lowFx += (target - this.lowFx) * Math.min(1, dt * (target < this.lowFx ? 6 : 1.5));
    if (this.lowFx < 0.01) this.lowFx = 0;
    // 心臓の音：息が減るほど速く（1.1秒 → 0.45秒おき）。鳴った瞬間、ビネットが1段狭くなる
    let beat = 0;
    if (this.lowFx > 0.05 && !this.scene.busy) {
      if (time >= this.nextBeat) {
        Sound.play('heartbeat', { vol: 0.3 + 0.35 * this.lowFx });
        this.nextBeat = time + Phaser.Math.Linear(1100, 450, this.lowFx);
        this.beatAt = time;
      }
      if (time - (this.beatAt ?? -1e9) < 160) beat = 1;
    }
    if (this.vig) {
      const k = Math.min(VIG_STEPS - 1, Math.round(this.lowFx * (VIG_STEPS - 2)) + beat * (this.lowFx > 0.05 ? 1 : 0));
      this.vig.setTexture(vignetteKey(this.scene, k));
    }
    // 音がこもる（息が少ないほど低い音だけになる）
    const hz = this.lowFx > 0.02 ? Math.round(Phaser.Math.Linear(this.baseMuffle ?? 22000, 520, this.lowFx) / 20) * 20 : (this.baseMuffle ?? null);
    if (hz !== this.muffle) {
      this.muffle = hz;
      Sound.setMuffle(hz);
    }
  }

  destroy() {
    Sound.setMuffle(null);
    for (const o of this.objects) o.destroy();
    this.shaftErase?.destroy();
    this.maskG?.destroy();
    this.circleG?.destroy();
    this.objects = [];
  }
}
