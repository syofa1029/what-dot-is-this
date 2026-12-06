import Phaser from 'phaser';
import { TILE } from '../config/planets.js';
import { PAD } from '../systems/CircleMap.js';
import { ROOM_TEMPERATURE, ATMOSPHERE } from '../config/atmosphere.js';
import { Sound } from '../systems/Sound.js';
import { GameState } from '../systems/GameState.js';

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
// quality2.md 2（自分に反応させる。どれも当たり判定なし）：
//   口から泡（2〜3秒おき。泳いでいると多め）・小魚の群れ（近づくと散って逃げ、離れるとゆっくり集まり直す）・
//   海藻がしなる（通った向きへ）・着地の砂煙・渦が漂う粒を吸いこむ・クラゲが近いと明るくなる
// quality2.md 3（1回だけの出来事）：
//   3-1 （はじめて入ったとき深い所を見せる演出は、円のふちの壁と暗い水しか映らなかったので、neptune-fix.md でやめた）
//   3-2 渦の庭のまんなかで、奥の層（0.2倍）を大きな影が横切る（約10秒。頭は見せない。1つのセーブで1回だけ）
//   3-3 玉座の間の門をくぐると、光の柱が2秒かけて少し強くなる（ThroneHall）
// quality2.md 4（音。どれも Sound.js の作った音で、ほかの効果音より小さめ）：
//   環境音（海の底の低い音。大きな影のあいだは消え、玉座の間では静かに）・部屋の効果音のこもり（高い音を削る）・
//   20〜40秒おきの遠くの鳴き声・渦に近いほど大きくなる「ごーっ」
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

const JELLY_BOUNCE = -245; // クラゲではねる速さ（ひとかきは -180。約6行上がる）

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
    // region：部屋の一部だけに使う（天王星：深い層だけ。rowFrom より下）。その外では、暗さ・粒・ふちの線・色・ビネットを出さない
    this.regionY = this.cfg.region ? mapY + (PAD + this.cfg.region.rowFrom) * TILE : -Infinity;
    this.regionK = this.cfg.region ? 0 : 1; // 今、その中にいる度合い（0〜1。ゆっくり変わる）
    const T = ROOM_TEMPERATURE[planet.id];
    this.tintA = T.alpha;
    this.tint = scene.add.rectangle(0, 0, 960, 540, T.color, T.alpha * this.regionK).setOrigin(0).setScrollFactor(0).setDepth(890);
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
    this.shaftG.setMask(this.roomMask); // 部屋の円の中だけ（円の外の黒い所に、灰色の帯が出ないように。neptune-fix.md 2）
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
    this.startAudio();
    // 水の色（部屋の円の上に重ねる半透明の青）を少し薄くする。上に重なる青が、明暗の差を消していたので
    features.waterOverlay?.setAlpha(0.62);

    // 光る物（壁ぎわのクラゲと、床の海藻）
    this.glowers = this.placeGlowers();
    this.glowG = scene.add.graphics().setDepth(0.45); // 地形と暗さより上、水より下（水の中に見える）
    this.weedG = scene.add.graphics().setDepth(0.1); // 光らない海藻：地形の上、暗さの下（岩と同じく暗い）
    this.fxG = scene.add.graphics().setDepth(10.59); // 口の泡・砂煙・渦に吸いこまれる粒・小魚（水の上）
    this.objects.push(this.glowG, this.weedG, this.fxG);
    this.buildLife();
    // 3-2. 大きな影（奥の層を動く）。暗さの下に置くと、暗い背景にまぎれて見えなかったので、暗さの上に描き、
    // 岩のマスには描かない（岩の後ろにいるように見える）
    this.shadowG = scene.add.graphics().setScrollFactor(0).setDepth(0.26);
    this.objects.push(this.shadowG);
    this.shadow = null;
    this.shadowX = this.cfg.shadow ? this.mapX + (PAD + this.cfg.shadow.atCol) * TILE : Infinity;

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
        // rise：雪が下から上へ舞う（天王星の深い層）
        v: (kind === 'snow' ? (layer === 'far' ? 5 + Math.random() * 6 : 12 + Math.random() * 10) : layer === 'far' ? -(14 + Math.random() * 10) : -(26 + Math.random() * 14)) * (this.cfg.rise && kind === 'snow' ? -1.6 : 1),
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
      const y0 = i === 0 ? Math.max(rcy - R, this.regionY) : Math.round(this.depthTop + i * h);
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
    // 円の外は「空」（-1）なので、水と見分けがつかない。円の内側（ふちから2マス）だけを水とみなす
    const inCircle = (c, r) => Math.hypot(this.mapX + (c + 0.5) * TILE - this.rcx, this.mapY + (r + 0.5) * TILE - this.rcy) < this.R - 2 * TILE;
    const solid = (c, r) => r < 0 || r >= rows || c < 0 || c >= cols || data[r][c] >= 0 || !inCircle(c, r);
    const r = rng(23);
    const wallSpots = [];
    const floorSpots = [];
    const maxC = Math.min(cols - 2, Number.isFinite(this.hallX) ? Math.floor((this.hallX - this.mapX) / TILE) - 2 : cols - 2);
    // 泳いで通る高さ（深さの段の少し外まで）だけに置く（部屋のずっと下の底に置いても、誰も見ない）
    const r0 = Math.max(2, PAD + this.cfg.depth.top - 8);
    const r1 = Math.min(rows - 2, PAD + this.cfg.depth.bottom + 4);
    for (let c = PAD + 8; c < maxC; c++)
      for (let rr = r0; rr < r1; rr++) {
        if (solid(c, rr)) continue;
        // 床：下が固く、上3マスが水
        if (solid(c, rr + 1) && !solid(c, rr - 1) && !solid(c, rr - 2) && !solid(c, rr - 3)) floorSpots.push([c, rr]);
        // 壁ぎわ：左か右の2マス先が固く、まわりは水
        else if ((solid(c - 2, rr) || solid(c + 2, rr)) && !solid(c - 1, rr) && !solid(c + 1, rr) && !solid(c, rr - 1) && !solid(c, rr + 1) && rr % 3 === 0) wallSpots.push([c, rr]);
      }
    const pick = (list, n, kind, out, minDist = 18) => {
      const pool = [...list];
      for (let tries = 0; tries < 400 && out.filter((g) => g.kind === kind).length < n && pool.length; tries++) {
        const i = Math.floor(r() * pool.length);
        const [c, rr] = pool.splice(i, 1)[0];
        const x = this.mapX + c * TILE + TILE / 2;
        const y = this.mapY + rr * TILE + (kind === 'weed' ? TILE : TILE / 2);
        if (out.some((g) => Math.hypot(g.x - x, g.y - y) < minDist * TILE)) continue;
        out.push({ kind, x, y, ph: r() * 6.28, len: 3 + Math.floor(r() * 3), bend: 0, bendV: 0, near: 0 });
      }
    };
    const out = [];
    pick(wallSpots, this.cfg.glowers.jelly, 'jelly', out);
    pick(floorSpots, this.cfg.glowers.weed, 'weed', out);
    // 光らない海藻（quality2 2-3。光る物の置き場所を変えないよう、あとから足す）
    pick(floorSpots, this.cfg.weeds ?? 0, 'plain', out, 5);
    // クラゲは乗るとはねるので、フィナーレ（追われる場面）には出さない（海藻の置き場所を変えないよう、あとから外す）
    return this.features.finale ? out.filter((o) => o.kind !== 'jelly') : out;
  }

  // クラゲの上に乗ると、ぽよんとはねる（feedback1.md 3-1）。沈みながら傘の上に足が触れたときだけ。横や下からは通りぬける
  bounceOnJelly(o, dt, player) {
    o.squash = Math.max(0, (o.squash ?? 0) - dt * 2.5);
    const top = (o.drawY ?? o.y) - 6;
    const feet = player.body.bottom;
    const was = o.lastFeet ?? 99; // 前のフレームの、傘から見た足の高さ（下がプラス）
    o.lastFeet = feet - top;
    if (player.locked || player.water?.mode !== 'swim' || player.body.velocity.y <= 0) return;
    if (Math.abs(player.x - o.x) > 15 || was > 3 || feet - top < -1 || feet - top > 10) return;
    player.setVelocityY(JELLY_BOUNCE);
    o.squash = 1;
    Sound.play('boing');
  }

  drawGlowers(time) {
    const g = this.glowG;
    g.clear();
    this.weedG.clear();
    const view = this.scene.cameras.main.worldView;
    for (const o of this.glowers) {
      if (o.x < view.x - 60 || o.x > view.right + 60 || o.y < view.y - 80 || o.y > view.bottom + 80) continue;
      let pulse = 0.75 + 0.25 * Math.sin(time / 700 + o.ph);
      if (o.kind === 'plain') {
        this.drawWeed(this.weedG, o, time, 0x1c5446, 0x2e7a60, 0.9);
        continue;
      }
      if (o.kind === 'jelly') {
        // クラゲ：ゆっくり上下する傘と、ゆれる足（ドット）
        // ふわふわ上下（10px）。プレイヤーが近いと、少し明るくなる（near）
        const y = Math.round((o.y + Math.sin(time / 1200 + o.ph) * 10) / DOT) * DOT;
        const x = Math.round(o.x / DOT) * DOT;
        o.drawY = y;
        pulse = Math.min(1.25, pulse * (1 + 0.5 * o.near));
        const sq = o.squash ?? 0; // はねた瞬間 1 → 0：傘がぎゅっと平たく縮んで、ぱっと光る
        if (sq > 0.02) {
          g.fillStyle(0xd8ffff, 0.22 * sq).fillCircle(x, y, 34).fillStyle(0xffffff, 0.3 * sq).fillCircle(x, y, 20);
          pulse = Math.min(1.25, pulse + sq * 0.5);
        }
        if (sq > 0.35) {
          g.fillStyle(0xe8ffff, 0.95).fillRect(x - 10, y - 2, 20, 2).fillRect(x - 12, y, 24, 2);
        } else {
          g.fillStyle(0x8af0ff, 0.25 * pulse).fillRect(x - 10, y - 8, 20, 12);
          g.fillStyle(0xb8f8ff, Math.min(1, 0.85 * pulse)).fillRect(x - 6, y - 6, 12, 2).fillRect(x - 8, y - 4, 16, 4).fillRect(x - 8, y, 16, 2);
          g.fillStyle(0xe8ffff, 0.9).fillRect(x - 2, y - 4, 4, 2);
        }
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
            const sway = Math.round(Math.sin(time / 900 + o.ph + k * 0.6 + i) * k * 0.7 + o.bend * ((k + 1) / n) ** 2 * 12);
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
    for (const o of this.glowers) {
      if (o.kind === 'plain' || !on(o.x, o.y, 80)) continue;
      const jelly = o.kind === 'jelly';
      list.push({ x: o.x, y: jelly ? (o.drawY ?? o.y) : o.y - 22, r: jelly ? 72 + 24 * o.near + 50 * (o.squash ?? 0) : 60, s: (0.7 + (jelly ? 0.25 * o.near : 0)) * (0.85 + 0.15 * Math.sin(time / 700 + o.ph)) });
    }
    for (const b of this.features.airBubbles ?? []) if (on(b.x, b.y, 40)) list.push({ x: b.x, y: b.y, r: 40, s: 0.7 });
    const orb = this.orbAt();
    if (orb && on(orb.x, orb.y, 100)) list.push({ x: orb.x, y: orb.y, r: 96, s: 0.95 });
    for (const l of this.features.walls?.levers ?? []) {
      const x = l.bx ?? l.x;
      const y = l.by ?? l.y;
      if (on(x, y, 60)) list.push({ x, y, r: 52, s: 0.45 });
    }
    // ほかの仕掛けが持っている光（天王星の深い層：結晶・トゲ・底の暖かい光・凍りの前線）
    for (const L of this.features.deep?.lights(view) ?? []) list.push(L);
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

    // region（天王星の深い層だけ）：中にいる度合い。飛び込んだ瞬間から暗く（速く）、出たらすっと戻る
    if (this.cfg.region) {
      const want = player.body.bottom > this.regionY ? 1 : 0;
      this.regionK += (want - this.regionK) * Math.min(1, dt * 4);
      this.tint.setAlpha(this.tintA * this.regionK);
      this.vig?.setAlpha(this.regionK);
      this.farG.setAlpha(this.regionK);
      this.nearG.setAlpha(this.regionK);
    }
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
      // region の中にいるときは、画面ぜんぶを暗くする（深い層から見上げた、天井の上の明るい雪が浮かないように）
      if (wy < this.regionY && this.regionK < 0.5) continue;
      const dy = wy - this.rcy;
      if (Math.abs(dy) >= Rd) continue;
      const hw = Math.sqrt(Rd * Rd - dy * dy);
      const x0 = Math.max(0, Math.round(((this.rcx - hw - view.x) * z) / DOT) * DOT);
      const x1 = Math.min(960, Math.round(((this.rcx + hw - view.x) * z) / DOT) * DOT);
      if (x1 <= x0) continue;
      const a = Phaser.Math.Linear(darks[this.bandOf(wy)], this.cfg.darkHall, inHall);
      // 円のふちの壁（枠のタイル）も、ほかの岩と同じく暗くする：円の帯の外へ、岩のマスが続くあいだ伸ばす（扉の通路の中は空なので止まる。
      // エレベーターは暗くしない）。neptune-fix.md 2
      const [wl, wr] = this.extendOverWall(wy, this.rcx - hw, this.rcx + hw);
      const ex0 = Math.max(0, Math.round(((wl - view.x) * z) / DOT) * DOT);
      const ex1 = Math.min(960, Math.round(((wr - view.x) * z) / DOT) * DOT);
      cg.fillStyle(0x000208, a).fillRect(ex0, sy, ex1 - ex0, STRIP);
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

    this.updateShadow(time, player);
    this.updateAudio(time, player);
    this.updateLife(time, dt, player, view);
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
      let wx = view.x + p.x / z;
      let wy = view.y + p.y / z;
      // 海流の帯の中の粒（雪・泡）は、流れの向きに速く運ばれる（帯を出るとゆっくりに戻る。neptune-current.md）
      const band = this.bandAt(wx, wy);
      if (band) {
        p.x += band.dir * band.speed * (p.layer === 'far' ? 1.1 : 1.8) * dt * z;
        wx = view.x + p.x / z;
      }
      // 2-5. 渦のそばの粒は、回りながら真ん中へ吸いこまれて消える（消えたら画面のふちから出直す）
      const v = this.vortexAt(wx, wy);
      if (v) {
        const dx = v.x - wx;
        const dy = v.y - wy;
        const d = Math.hypot(dx, dy) || 1;
        if (d < Math.max(6, v.core)) {
          p.x = Math.random() * 960;
          p.y = p.kind === 'snow' ? -8 : 548;
          continue;
        }
        const pull = 40 + 140 * (1 - d / v.R);
        p.x += ((dx / d) * pull + (dy / d) * pull * 0.9) * dt * z;
        p.y += ((dy / d) * pull - (dx / d) * pull * 0.9) * dt * z;
        wx = view.x + p.x / z;
        wy = view.y + p.y / z;
      }
      if (Math.hypot(wx - this.rcx, wy - this.rcy) > this.R - TILE * 1.5 || wy < this.regionY) continue;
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

  // ---------- quality2 2：自分に反応するもの（どれも当たり判定なし） ----------
  buildLife() {
    const F = this.cfg.fish;
    const r = rng(41);
    this.schools = (F?.schools ?? []).map(([c, rr], si) => {
      const hx = this.mapX + (PAD + c) * TILE;
      const hy = this.mapY + (PAD + rr) * TILE;
      const fish = Array.from({ length: F.perSchool }, () => {
        const ox = (r() - 0.5) * 44;
        const oy = (r() - 0.5) * 22;
        return { ox, oy, x: hx + ox, y: hy + oy, vx: 0, vy: 0, ph: r() * 6.28, scared: 0, dir: 1 };
      });
      return { hx, hy, ph: si * 2.1, fish, cx: hx, cy: hy };
    });
    this.mouth = [];
    this.nextMouth = 0;
    this.sand = [];
    this.wasGround = true;
    this.suck = [];
  }

  // 渦（features.vortices）のうち、その点が引っぱる範囲の中にあるもの
  // 海流の帯の中か（RoomFeatures の帯。なければ null）
  bandAt(x, y) {
    return this.features.bandFx?.bandAt(x, y) ?? null;
  }

  vortexAt(x, y) {
    for (const v of this.features.vortices ?? []) if (Math.hypot(x - v.x, y - v.y) < v.R * 0.9) return v;
    return null;
  }

  solidAt(x, y) {
    const d = this.layer?.layer.data;
    if (!d) return false;
    const c = Math.floor((x - this.mapX) / TILE);
    const r = Math.floor((y - this.mapY) / TILE);
    return r >= 0 && r < d.length && c >= 0 && c < d[0].length && (d[r][c]?.index ?? -1) >= 0;
  }

  // 小魚の群れを、いっせいに散らす（大きな影が横切るとき）
  scatterFish(fromX = null, fromY = null) {
    for (const s of this.schools) for (const f of s.fish) this.scare(f, fromX ?? f.x - 100, fromY ?? f.y + (Math.random() - 0.5) * 40);
  }

  scare(f, fromX, fromY) {
    const dx = f.x - fromX;
    const dy = f.y - fromY;
    const sp = 150 + Math.random() * 70;
    const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.1;
    f.vx = Math.cos(a) * sp;
    f.vy = Math.sin(a) * sp;
    f.scared = 1;
  }

  updateLife(time, dt, player, view) {
    const g = this.fxG;
    g.clear();
    const swimming = !!player.water;
    const onScreen = (x, y, m = 20) => x > view.x - m && x < view.right + m && y > view.y - m && y < view.bottom + m;
    const snap = (v) => Math.round(v / DOT) * DOT;

    // 2-1. 口から泡：2〜3秒おきに、ぽこっと。泳いでいる（動いている）あいだは多め
    const moving = Math.abs(player.body.velocity.x) > 20 || Math.abs(player.body.velocity.y) > 40;
    if (swimming && !this.scene.busy && time >= this.nextMouth) {
      this.nextMouth = time + (moving ? 900 + Math.random() * 500 : 2000 + Math.random() * 1000);
      if (this.mouth.length < (this.cfg.mouthBubbles ?? 0)) {
        const fx = player.flipX ? -1 : 1;
        this.mouth.push({ x: player.x + fx * 4, y: player.y - 22, size: Math.random() < 0.4 ? 3 : 2, ph: Math.random() * 6.28, life: 2.6 });
      }
    }
    this.mouth = this.mouth.filter((b) => {
      b.life -= dt;
      b.y -= (26 + b.size * 6) * dt;
      b.x += Math.sin(time / 260 + b.ph) * 10 * dt;
      if (b.life <= 0 || this.solidAt(b.x, b.y) || Math.hypot(b.x - this.rcx, b.y - this.rcy) > this.R - TILE * 1.5) return false;
      const x = snap(b.x);
      const y = snap(b.y);
      const a = Math.min(1, b.life / 0.6) * 0.8;
      if (b.size === 2) g.fillStyle(0xd8f0ff, a).fillRect(x, y, 2, 2);
      else {
        g.fillStyle(0xd8f0ff, a).fillRect(x - 1, y - 2, 2, 1).fillRect(x - 1, y + 1, 2, 1).fillRect(x - 2, y - 1, 1, 2).fillRect(x + 1, y - 1, 1, 2);
        g.fillStyle(0xffffff, a).fillRect(x - 1, y - 1, 1, 1);
      }
      return true;
    });

    // 2-4. 砂煙：床に降りたとき（水の中で）、足もとに3〜4粒
    const ground = player.body.blocked.down;
    if (ground && !this.wasGround && swimming) {
      const n = 3 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < n && this.sand.length < (this.cfg.sand ?? 0); i++) {
        const side = i % 2 ? 1 : -1;
        this.sand.push({ x: player.x + side * (2 + Math.random() * 4), y: player.body.bottom - 2, vx: side * (18 + Math.random() * 26), vy: -(14 + Math.random() * 20), life: 0.6 + Math.random() * 0.2 });
      }
    }
    this.wasGround = ground;
    this.sand = this.sand.filter((s) => {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 1 - dt * 2.5;
      s.vy += 30 * dt;
      if (s.life <= 0) return false;
      g.fillStyle(0xa8a890, Math.min(1, s.life / 0.4) * 0.75).fillRect(snap(s.x), snap(s.y), 2, 2);
      return true;
    });

    // 2-3. 海藻がしなる：そばを通ると、通った向きへしなって、ゆっくり戻る。2-6. クラゲ：プレイヤーが近いと、少し明るく
    for (const o of this.glowers) {
      if (o.kind === 'jelly') {
        const near = Math.hypot(player.x - o.x, player.y - 14 - o.y) < 110 ? 1 : 0;
        o.near += (near - o.near) * Math.min(1, dt * 3);
        this.bounceOnJelly(o, dt, player);
        continue;
      }
      const h = (o.len + 4) * 6;
      const touch = Math.abs(player.x - o.x) < 18 && player.y > o.y - h - 4 && player.y - 28 < o.y;
      const vx = player.body.velocity.x;
      // 海流の帯にかかっている海藻は、流れの向きになびく（先のほうが帯に入っていれば。少し揺れながら）
      const band = this.bandAt(o.x, o.y - h * 0.7);
      if (touch && Math.abs(vx) > 15) {
        const want = Math.sign(vx) * Math.min(1, Math.abs(vx) / 110);
        o.bend += (want - o.bend) * Math.min(1, dt * 9);
        o.bendV = 0;
      } else if (band) {
        const want = band.dir * (0.75 + 0.15 * Math.sin(time / 300 + o.ph));
        o.bend += (want - o.bend) * Math.min(1, dt * 3);
        o.bendV = 0;
      } else {
        o.bendV += (-o.bend * 10 - o.bendV * 2.6) * dt;
        o.bend += o.bendV * dt;
      }
    }

    // 2-5. 渦に吸いこまれる粒：画面に見えている渦のまわりを、回りながら真ん中へ（真ん中で消えて、外から出直す）
    const vs = (this.features.vortices ?? []).filter((v) => onScreen(v.x, v.y, v.R));
    const cap = this.cfg.suck ?? 0;
    this.suck = this.suck.filter((p) => vs.includes(p.v));
    for (const v of vs) {
      const want = v.size === 'large' ? 5 : v.size === 'medium' ? 4 : 2;
      let have = this.suck.filter((p) => p.v === v).length;
      while (have < want && this.suck.length < cap) {
        this.suck.push({ v, a: Math.random() * 6.28, r: v.R * (0.55 + Math.random() * 0.4) });
        have++;
      }
    }
    for (const p of this.suck) {
      const v = p.v;
      const core = Math.max(5, v.core);
      p.a -= (0.9 + 2.4 * (1 - p.r / v.R)) * dt * (v.size === 'small' ? 1.4 : 1);
      p.r -= (18 + 90 * (1 - p.r / v.R)) * dt;
      if (p.r < core) {
        p.a = Math.random() * 6.28;
        p.r = v.R * (0.7 + Math.random() * 0.25);
      }
      const x = v.x + Math.cos(p.a) * p.r;
      const y = v.y + Math.sin(p.a) * p.r;
      if (this.solidAt(x, y)) continue;
      const a = 0.75 * Math.min(1, (p.r - core) / (v.R * 0.3)) * Math.min(1, (v.R - p.r) / (v.R * 0.15) + 0.2);
      g.fillStyle(0xc8e4f4, a).fillRect(snap(x), snap(y), 2, 2);
    }

    // 2-2. 小魚の群れ：群れでゆらゆら。近づくと（約80px）ぱっと散って逃げ、離れるとゆっくり集まり直す
    const scareR = this.cfg.fish?.scare ?? 80;
    const t = time / 1000;
    for (const s of this.schools) {
      const ncx = s.hx + Math.sin(t / 5.2 + s.ph) * 70;
      const ncy = s.hy + Math.sin(t / 3.7 + s.ph) * 22;
      const sdir = Math.sign(ncx - s.cx) || 1;
      s.cx = ncx;
      s.cy = ncy;
      for (const f of s.fish) {
        if (f.scared < 0.4 && Math.hypot(player.x - f.x, player.y - 14 - f.y) < scareR) {
          // 1匹が驚くと、群れ全体がぱっと散る
          for (const o of s.fish) if (o.scared < 0.4) this.scare(o, player.x, player.y - 14);
        }
        if (f.scared > 0) {
          f.scared -= dt / 1.8;
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          f.vx *= 1 - dt * 1.3;
          f.vy *= 1 - dt * 1.3;
          f.dir = Math.sign(f.vx) || f.dir;
        } else {
          const tx = s.cx + f.ox + Math.sin(t * 1.4 + f.ph) * 4;
          const ty = s.cy + f.oy + Math.cos(t * 1.1 + f.ph) * 3;
          const k = Math.min(1, dt * 0.9);
          const mx = (tx - f.x) * k;
          f.x += mx;
          f.y += (ty - f.y) * k;
          f.dir = Math.abs(mx) > 0.05 ? Math.sign(mx) : sdir;
        }
        // 海流の帯に入った魚は、流れに乗って速く泳ぐ：1匹ずつ下流へ流れていき（群れの前後 140px）、
        // 端まで行くと薄くなって消え、上流の端からまた入ってくる（群れの場所は変えない）
        const band = f.scared > 0 ? null : this.bandAt(f.x, f.y);
        let fa = 1;
        if (band) {
          f.fx = (f.fx ?? 0) + band.dir * band.speed * 1.4 * dt;
          if (Math.abs(f.fx) > 140) f.fx -= Math.sign(f.fx) * 280;
          fa = Math.min(1, (140 - Math.abs(f.fx)) / 30);
          f.dir = band.dir;
        } else if (f.fx) f.fx += (0 - f.fx) * Math.min(1, dt * 1.5);
        const fxp = f.x + (f.fx ?? 0);
        if (!onScreen(fxp, f.y) || this.solidAt(fxp, f.y)) continue;
        const x = snap(fxp);
        const y = snap(f.y);
        g.fillStyle(0x8cc4d8, 0.85 * fa).fillRect(x - 1, y, 3, 2);
        g.fillStyle(0xe0f6ff, 0.9 * fa).fillRect(f.dir > 0 ? x + 1 : x - 1, y, 1, 1);
        g.fillStyle(0x6aa0b8, 0.8 * fa).fillRect(f.dir > 0 ? x - 2 : x + 2, y - 1, 1, 1).fillRect(f.dir > 0 ? x - 2 : x + 2, y + 2, 1, 1);
      }
    }
  }

  // 床の海藻（光らない）。bend：しなり（-1〜1）
  drawWeed(g, o, time, stem, tipColor, alpha) {
    const x = Math.round(o.x / DOT) * DOT;
    for (let i = -1; i <= 1; i++) {
      const n = o.len + 3 + (i === 0 ? 2 : 0);
      for (let k = 0; k < n; k++) {
        const sway = Math.round(Math.sin(time / 1000 + o.ph + k * 0.5 + i) * k * 0.6 + o.bend * ((k + 1) / n) ** 2 * 14);
        g.fillStyle(k >= n - 2 ? tipColor : stem, alpha).fillRect(x + i * 5 + sway, o.y - (k + 1) * 6, 2, 6);
      }
    }
  }

  // ---------- 3-2. 大きな影が横切る（1つのセーブで1回だけ） ----------
  // 渦の庭のまんなか（cfg.shadow.atCol）を越えたとき。奥の層（カメラの0.2倍）を、とても大きな影が右から左へ、約10秒でゆっくり横切る。
  // 見えるのは長い胴と、ひれの一部だけ。頭はいつも画面の下の外（深い暗がり）にあって、胴の背中だけが波打って見え隠れする。
  // そのあいだ：環境音がすっと消え（Sound の ambient）、低いうなり声が1回、光の筋が少し暗くなり、小魚の群れがいっせいに逃げる。
  // 操作はできるまま。当たり判定なし、攻撃もしない
  updateShadow(time, player) {
    const C = this.cfg.shadow;
    if (!C) return;
    if (!this.shadow && !this.features.finale && !GameState.data.neptuneShadowSeen && player.x > this.shadowX && !this.scene.busy) this.startShadow(time);
    const S = this.shadow;
    const g = this.shadowG;
    g.clear();
    if (!S) return;
    const u = (time - S.t0) / C.duration;
    if (u >= 1) {
      this.shadow = null;
      this.scene.tweens.add({ targets: this, shaftDim: 1, duration: 1500 });
      this.onShadowEnd?.();
      return;
    }
    if (!S.growled && u > 0.2) {
      S.growled = true;
      Sound.play('leviathan');
    }
    const cam = this.scene.cameras.main;
    const z = cam.zoom;
    const shiftX = -(cam.scrollX - S.sx0) * 0.2 * z;
    const shiftY = -(cam.scrollY - S.sy0) * z;
    const N = 64; // 胴のふし
    const SEG = 24;
    const headX = 1160 - u * (1160 + N * SEG + 120); // 頭は右の外から入り、左の外へ
    const t = time / 1000;
    const B = 4; // 4pxの格子
    const snap = (v) => Math.round(v / B) * B;
    const view = cam.worldView;
    // 4pxのマスで塗る。岩のマスは飛ばす。背中（いちばん上のマス）は、上からの光で少し明るい（岩のふちの線と同じ考え）
    const cell = (x0, y0, w, h, rim) => {
      for (let cx = snap(x0); cx < x0 + w; cx += B) {
        if (cx < -B || cx > 960) continue;
        let top = true;
        for (let cy = snap(y0); cy < y0 + h; cy += B) {
          if (cy < -B || cy > 540) continue;
          if (this.solidAt(view.x + (cx + 2) / z, view.y + (cy + 2) / z)) {
            top = true;
            continue;
          }
          if (top && rim) g.fillStyle(0x2a5070, 0.55).fillRect(cx, cy, B, B);
          else g.fillStyle(0x00040a, 0.62).fillRect(cx, cy, B, B);
          top = false;
        }
      }
    };
    for (let i = 0; i < N; i++) {
      const x = headX + i * SEG + shiftX;
      if (x < -60 || x > 1020) continue;
      // 頭のほうほど深く（画面の下の外）。背中が波打って、いちばん高いところだけ見える
      const dip = Math.max(0, 16 - i) * 18;
      const y = 470 + Math.sin(i * 0.12 - t * 0.8) * 100 + dip + shiftY;
      const w = 18 + 36 * Math.pow(1 - i / N, 0.7); // 尾へ向かって細く
      // 背中のとげ（ふし3つおき）
      const spike = i % 3 === 0 ? 8 : 0;
      cell(x - SEG / 2, y - w / 2 - spike, SEG, w + spike, true);
      // ひれ：胴の途中に2枚（背びれ）と、下へ1枚（胸びれ）。どれも先が段々に細く
      if (i === 20 || i === 34) for (let k = 0; k < 6; k++) cell(x - 30 + k * 8, y - w / 2 - 16 - k * 10, 44 - k * 7, 12, k === 5);
      if (i === 16) for (let k = 0; k < 5; k++) cell(x - 10 - k * 10, y + w / 2 + k * 9, 38 - k * 6, 10, false);
    }
  }

  startShadow(time) {
    const cam = this.scene.cameras.main;
    GameState.set({ neptuneShadowSeen: true });
    this.shadow = { t0: time, sx0: cam.scrollX, sy0: cam.scrollY, growled: false };
    this.scatterFish();
    this.scene.tweens.add({ targets: this, shaftDim: 0.55, duration: 1500 });
    this.onShadowStart?.();
  }

  // 円の帯（xl〜xr、world）の外側へ、岩のマスが続くあいだ伸ばす。枠の外の暗黒（PAD）の先は空なので止まる
  extendOverWall(wy, xl, xr) {
    const d = this.layer?.layer.data;
    if (!d) return [xl, xr];
    const r = Math.floor((wy - this.mapY) / TILE);
    if (r < 0 || r >= d.length) return [xl, xr];
    const row = d[r];
    const solid = (c) => c >= 0 && c < row.length && (row[c]?.index ?? -1) >= 0;
    let c = Math.floor((xl - this.mapX) / TILE);
    let n = 0;
    while (solid(c) && n++ < 8) {
      xl = this.mapX + c * TILE;
      c--;
    }
    c = Math.floor((xr - this.mapX) / TILE);
    n = 0;
    while (solid(c) && n++ < 8) {
      xr = this.mapX + (c + 1) * TILE;
      c++;
    }
    return [xl, xr];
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
    for (let rr = Math.max(r0, Math.ceil((this.regionY - this.mapY) / TILE)); rr <= r1; rr++)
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
      if (this.vig) this.vig.setTexture(vignetteKey(this.scene, 0)).setAlpha(this.regionK);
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

  // ---------- 4. 音 ----------
  startAudio() {
    const S = this.cfg.sound;
    if (!S || this.features.finale) return; // フィナーレ（追われる場面）は、今の音のまま
    this.ambient = Sound.start('deepAmbient');
    this.ambient.setLevel(1);
    this.ambLevel = 1;
    this.roar = Sound.start('vortexRoar');
    this.roarLevel = 0;
    this.baseMuffle = S.muffle;
    this.muffle = S.muffle;
    Sound.setMuffle(S.muffle);
    this.nextWhale = this.scene.time.now + 8000 + Math.random() * 8000;
  }

  updateAudio(time, player) {
    if (!this.ambient) return;
    // 環境音：大きな影が横切るあいだは、すっと消える。玉座の間の中では静かに
    const hall = !!this.features.hall?.inside;
    const amb = this.shadow ? 0 : hall ? 0.25 : 1;
    if (amb !== this.ambLevel) {
      this.ambLevel = amb;
      this.ambient.setLevel(amb);
    }
    // 遠くの鳴き声（20〜40秒おき）
    if (time >= this.nextWhale) {
      const [a, b] = this.cfg.sound.whale;
      this.nextWhale = time + a + Math.random() * (b - a);
      if (!this.shadow && !hall) Sound.play('whale');
    }
    // 渦の「ごーっ」：いちばん近い渦ほど大きく（大きい渦ほど大きい）
    let k = 0;
    for (const v of this.features.vortices ?? []) {
      const d = Math.hypot(player.x - v.x, player.y - 14 - v.y);
      const size = v.size === 'large' ? 1 : v.size === 'medium' ? 0.75 : 0.5;
      k = Math.max(k, size * Phaser.Math.Clamp(1 - (d - v.core) / (v.R * 1.6), 0, 1) ** 1.5);
    }
    k = Math.round(k * 50) / 50;
    if (k !== this.roarLevel) {
      this.roarLevel = k;
      this.roar.setLevel(k);
    }
  }

  destroy() {
    this.ambient?.stop(0.8);
    this.roar?.stop(0.5);
    Sound.setMuffle(null);
    for (const o of this.objects) o.destroy();
    this.shaftErase?.destroy();
    this.maskG?.destroy();
    this.circleG?.destroy();
    this.objects = [];
  }
}
