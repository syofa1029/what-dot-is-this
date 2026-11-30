import { TILE } from '../config/planets.js';
import { Sound } from '../systems/Sound.js';

// 海竜の玉座の間（海王星）の見た目（DESIGN.md「海王星」の「海竜の玉座の間」）。見た目だけで、当たり判定はタイル（stages/neptune.js）のまま。
// 壮大さは「大きさ」ではなく、奥行き・逆光・左右対称・くり返しで出す。絵は「巨大な玉座の足元に、小さな祠がある」：
//   いちばん奥  光の柱（白銀 → 淡い水色。ゆっくり揺らぐ）・後光・水中の塵・巨大な玉座（竜が背もたれ）。
//               カメラの 0.35 倍しか動かない（視差）。空気遠近で、玉座は背景の色に近い（暗くせず、青寄りで、コントラストを落とす）。
//               玉座は 1.75 倍の大きさで、上は画面の外へはみ出す（頭まで見えないほうが大きい）。円の内側で、玉座の間の中だけに見える（マスク）
//   中          参道の両脇の、対になった柱（4対。玉座に近い＝奥のものほど細く暗い）。柱のあいだに破れた旗、足元に珊瑚の燭台
//   遊ぶ面      3段の階段と赤い布・祭壇（玉座の足元の石の構え。格子が嵌り、奥に紋章。てっぺんは奥の玉座の座面と同じ形）・
//               玉のくぼみ（祭壇の手前の下。ひびの岩）・崩れた門（入り口）
//   手前        部屋の左右の端にだけ、細めの柱の断面（ほぼ黒の額縁。視差で少し速く流れる）。後ろにプレイヤーか観測者がいると薄くなる
//   動き        光の揺らぎ・旗と布の波・燭台の明滅・玉座のまわりの発光する粒・ときどき床から天井へ上がる大きな泡
//   入るとき    （探索だけ）入り口のすき間をくぐると、1.5秒かけてカメラを ZOOM_IN_HALL 倍へ引き、低い持続音を重ねる。部屋を出ると戻す。
//               引いているあいだは、プレイヤーのまわりをほんのり明るくする（小さくなって見失わないように）
//
// stage.throneHall = { col0, col1, center, throneX, floor, seatRow, steps: [[col0, col1, row]], carpet: [[col0, col1, row]],
//                      carpetDrops: [[col, row0, row1]], altar: { col0, col1, top, shoulder, shoulderCol }, entrance: { col, gapFrom, gapTo } }
//   center：参道（柱・階段）の真ん中の列。throneX：奥の玉座の真ん中の列（祭壇の真ん中）。seatRow：奥の玉座の座面の行（祭壇の肩の高さ）
export const ZOOM_IN_HALL = 0.7; // 玉座の間に入ったときのカメラの倍率（0.7〜0.9 で変えてよい）
const PARALLAX_FAR = 0.35; // いちばん奥の層の動き（カメラの何倍）
const PARALLAX_FRONT = 0.22; // 手前の柱が、カメラより余分に動く割合
const THRONE_SCALE = 1.75;
// 奥の玉座の色（空気遠近：背景の青に近い。暗くしない）
const FAR = 0x0e2448;
const FAR_MID = 0x123058;
const FAR_RIM = 0x4a78a8;
const FRONT_ALPHA = { normal: 0.85, behind: 0.2, finale: 0.55 };

export class ThroneHall {
  constructor(scene, { hall, toWorld, cm, mapX, mapY, finale, objects }) {
    this.scene = scene;
    this.hall = hall;
    this.toWorld = toWorld;
    this.finale = finale;
    this.objects = objects;
    const [x0, floorY] = toWorld(hall.col0, hall.floor);
    const [x1] = toWorld(hall.col1 + 1, hall.floor);
    this.x0 = x0;
    this.x1 = x1;
    [this.xc] = toWorld(hall.center, 0);
    [this.tx] = toWorld(hall.throneX ?? hall.center, 0);
    this.floorY = floorY;
    [this.entranceX] = toWorld(hall.entrance.col + 2, 0);
    // 円の内側の上のふち（柱・光を天井まで届かせる）
    const rcx = mapX + cm.cx * TILE;
    const rcy = mapY + cm.cy * TILE;
    const R = (cm.R - 1.5) * TILE;
    this.topAt = (x) => rcy - Math.sqrt(Math.max(0, R * R - (x - rcx) ** 2));
    this.rcx = rcx;
    this.rcy = rcy;
    this.Rout = cm.R * TILE; // 枠の外側のふち（これより外は暗黒）
    // その列の床の上面（階段）
    this.floorAt = (x) => {
      const c = (x - mapX) / TILE - 3; // PAD
      for (const [a, b, row] of hall.steps) if (c >= a && c < b + 1) return toWorld(0, row)[1];
      return floorY;
    };

    // いちばん奥の層：カメラの 0.35 倍しか動かない。円の内側で、入り口の岩より右（玉座の間の中）だけに見える
    const far = scene.add.container(0, 0).setDepth(-3.9).setScrollFactor(PARALLAX_FAR, 1);
    this.far = this.add(far);
    // ちょうど玉座の真ん中にカメラが来たとき、ほかの層と同じ位置に見えるように、ずらしておく
    far.x = -(1 - PARALLAX_FAR) * (this.tx - scene.cameras.main.width / 2);
    const maskG = scene.make.graphics({}, false);
    const pts = [];
    for (let a = -Math.PI; a <= Math.PI + 1e-6; a += Math.PI / 90) {
      const x = rcx + Math.cos(a) * R;
      pts.push({ x: Math.max(x, this.entranceX), y: rcy + Math.sin(a) * R });
    }
    maskG.fillStyle(0xffffff).fillPoints(pts, true);
    this.maskG = maskG;
    far.setMask(maskG.createGeometryMask());

    this.drawLight();
    this.drawThrone();
    this.drawPillars(); // 中
    this.drawAltar(); // 遊ぶ面
    if (hall.approach) this.drawApproach();
    this.drawGate();
    this.carpetG = this.add(scene.add.graphics().setDepth(0.4));
    this.bannerG = this.add(scene.add.graphics().setDepth(-1.6));
    this.candleG = this.add(scene.add.graphics().setDepth(-1.4));
    this.moteG = this.add(scene.add.graphics().setDepth(10.56));
    this.drawFront(); // 手前
    // プレイヤーのまわりのほのかな明るさ（カメラを引いているあいだ）
    this.playerGlow = this.add(scene.add.graphics().setDepth(10.57).setAlpha(0));
    for (let k = 0; k < 5; k++) this.playerGlow.fillStyle(0xcfeeff, 0.05).fillCircle(0, 0, 70 - k * 12);
    this.motes = Array.from({ length: 40 }, () => this.newMote(true));
    this.bubbles = [];
    this.nextBubble = scene.time.now + 1500;
    this.inside = false;
    this.pillarBoost = 0; // 門をくぐったとき、光の柱を少し強く（quality2.md 3-3。0〜1）
    this.hum = null;
  }

  add(o) {
    this.objects.push(o);
    return o;
  }

  // ---------- いちばん奥：後ろの壁・光の柱・後光・塵 ----------
  // カメラを 0.7 倍に引くと、映る幅は約1370px。視差でずれるぶんも足して、玉座の間の両端よりずっと広く描く（左右 64 マス）
  drawLight() {
    const s = this.scene;
    const { tx, floorY } = this;
    const far = this.far;
    const g = s.add.graphics();
    far.add(g);
    const left = tx - 64 * TILE;
    const right = tx + 64 * TILE;
    const top = floorY - 140 * TILE; // マスク（円の内側）で切れるので、うんと上から
    const bottom = floorY + 20 * TILE;
    // 後ろの壁：大きな面だけ（階調は、壁・光・後光の3段まで）
    g.fillStyle(0x0c2448, 1).fillRect(left, top, right - left, bottom - top);
    // 座面の高さに、やわらかい横の帯（縦ばかりで目が迷わないように）
    const [, seatY] = this.toWorld(0, this.hall.seatRow);
    g.fillStyle(0x08193a, 0.8).fillRect(left, seatY - 10, right - left, 34);
    // 光の柱：太く、少なく（玉座の真後ろの1本と、左右の2本）
    const cols = [
      [0, 22, 0xd8eeff, 0.42],
      [-30, 9, 0x9cccf0, 0.2],
      [30, 9, 0x9cccf0, 0.2],
    ];
    this.lightCols = cols.map(([dx, w, color, a]) => {
      const cg = s.add.graphics({ x: tx + dx * TILE, y: 0 });
      far.add(cg);
      const hw = (w * TILE) / 2;
      for (let k = 0; k < 4; k++) {
        const ww = hw * (1 - k * 0.2);
        cg.fillStyle(color, a * (0.35 + k * 0.18));
        cg.fillPoints([
          { x: -ww * 0.6, y: top },
          { x: ww * 0.6, y: top },
          { x: ww * 1.2, y: floorY },
          { x: -ww * 1.2, y: floorY },
        ], true);
      }
      return { g: cg, a, ph: Math.random() * 6 };
    });
    // 玉座の後ろの光の輪（後光）
    const halo = s.add.graphics({ x: tx, y: seatY - 30 * TILE });
    far.add(halo);
    for (let k = 0; k < 6; k++) halo.fillStyle(0xdff2ff, 0.06 + k * 0.025).fillCircle(0, 0, 400 - k * 60);
    this.halo = halo;
    // 水中の塵（光の中でだけきらめく）
    this.dust = Array.from({ length: 70 }, () => ({
      x: tx + (Math.random() - 0.5) * 50 * TILE,
      y: floorY - Math.random() * 70 * TILE,
      r: 0.8 + Math.random() * 1.4,
      ph: Math.random() * 6,
      sp: 4 + Math.random() * 8,
    }));
    this.dustG = s.add.graphics();
    far.add(this.dustG);
  }

  // ---------- いちばん奥：巨大な玉座（正面から見た椅子。竜が背もたれ） ----------
  // 座面（y = 0）を原点に描いて、THRONE_SCALE 倍にする。座面の高さは祭壇の肩（seatRow）にそろえる。
  // 階調3段（地の色・やや明るい色・ふちの照り返し）の塗りだけで形を作る（線では描かない）
  drawThrone() {
    const s = this.scene;
    const [, seatY] = this.toWorld(0, this.hall.seatRow);
    const g = s.add.graphics({ x: this.tx, y: seatY }).setScale(THRONE_SCALE);
    this.far.add(g);
    const H = 528; // 背もたれの高さ（座面から。1.75 倍で約920px、上は画面の外へ）
    const BW = 8 * TILE; // 背もたれの半分の幅（1.75 倍で、0.7 倍の画面の約1/3）
    const legs = (this.floorY - seatY) / THRONE_SCALE; // 座面から床まで
    const layer = (fn) => {
      g.fillStyle(FAR_RIM, 0.35);
      fn(-2, -2);
      g.fillStyle(FAR, 1);
      fn(0, 0);
    };
    // 竜の体：背もたれの両わきを、下から上へのぼる太い体。上でうねって頭へ
    const body = (side, ox, oy) => {
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const y = legs - t * (H + legs - 40);
        const wv = Math.sin(t * Math.PI * 2.2) * 10;
        g.fillCircle(side * (BW - 10 + wv) + ox, y + oy, 30 - t * 8);
      }
    };
    layer((ox, oy) => {
      g.fillPoints([
        { x: -BW + 14 + ox, y: legs + oy },
        { x: -BW + 14 + ox, y: -H + 120 + oy },
        { x: ox, y: -H + 30 + oy },
        { x: BW - 14 + ox, y: -H + 120 + oy },
        { x: BW - 14 + ox, y: legs + oy },
      ], true);
      body(-1, ox, oy);
      body(1, ox, oy);
    });
    // 背もたれの浮き彫り：中のアーチと、鱗のくり返し
    g.fillStyle(FAR_MID, 1).fillPoints([
      { x: -BW + 40, y: -40 },
      { x: -BW + 40, y: -H + 150 },
      { x: 0, y: -H + 80 },
      { x: BW - 40, y: -H + 150 },
      { x: BW - 40, y: -40 },
    ], true);
    for (let r = 0; r < 12; r++) {
      for (let k = -2; k <= 2; k++) {
        const y = -H + 170 + r * 30;
        if (y > -60) continue;
        g.fillStyle(FAR, 1).fillEllipse(k * 24 + (r % 2) * 12, y, 18, 12);
      }
    }
    // 座面・肘掛け（先は竜の爪）・脚
    const armY = -4 * TILE;
    layer((ox, oy) => {
      g.fillRect(-BW - 6 + ox, oy, 2 * BW + 12, 12); // 座面
      for (const side of [-1, 1]) {
        const ax = side * (BW + 18);
        const inner = side * (BW - 20);
        g.fillRect(Math.min(ax, inner) - 4 + ox, armY + oy, Math.abs(ax - inner) + 8, 12); // 肘掛け
        g.fillRect(ax - 7 + ox, armY + oy, 14, -armY); // 肘掛けの柱
        g.fillRect(ax - 6 + ox, oy, 12, legs); // 脚
        for (let k = 0; k < 3; k++) g.fillTriangle(ax + side * 10 + ox, armY - 2 + k * 5 + oy, ax + side * 30 + ox, armY + 4 + k * 6 + oy, ax + side * 10 + ox, armY + 6 + k * 5 + oy); // 竜の爪
        g.fillCircle(ax + side * 8 + ox, armY + 6 + oy, 9);
      }
    });
    // 頭：背もたれの上から前へ張り出して、下を見下ろす（三叉の角・たてがみ）
    const hy = -H + 22;
    layer((ox, oy) => {
      g.fillEllipse(ox, hy + 10 + oy, 70, 54);
      g.fillTriangle(-22 + ox, hy + 22 + oy, 22 + ox, hy + 22 + oy, ox, hy + 70 + oy);
      for (const side of [-1, 1]) {
        g.fillTriangle(side * 14 + ox, hy - 8 + oy, side * 34 + ox, hy - 48 + oy, side * 26 + ox, hy - 2 + oy);
        g.fillTriangle(side * 26 + ox, hy - 24 + oy, side * 46 + ox, hy - 34 + oy, side * 32 + ox, hy - 14 + oy);
        g.fillTriangle(side * 30 + ox, hy + 8 + oy, side * 64 + ox, hy + 26 + oy, side * 34 + ox, hy + 26 + oy);
      }
      g.fillTriangle(-5 + ox, hy - 10 + oy, 5 + ox, hy - 10 + oy, ox, hy - 54 + oy);
    });
    g.fillStyle(FAR_MID, 1).fillEllipse(0, hy + 18, 40, 22);
    // 目（暗く沈んでいる。まだ眠っている）。wakeEyes で光る
    g.fillStyle(0x0a1a34, 1).fillEllipse(-13, hy + 18, 10, 5).fillEllipse(13, hy + 18, 10, 5);
    const ex = this.tx;
    const ey = seatY + (hy + 18) * THRONE_SCALE;
    this.eyeY = ey;
    // 光ったときだけ一気に目立つ：目と、目のまわりの明るくなった水と、祭壇まで降りる光
    this.eyeGlow = s.add.graphics({ x: ex, y: ey }).setAlpha(0);
    for (let k = 0; k < 7; k++) this.eyeGlow.fillStyle(0x8ad8ff, 0.06 + k * 0.02).fillCircle(0, 0, 420 - k * 55);
    this.eyeGlow.fillStyle(0xbfeeff, 0.14).fillPoints([{ x: -40, y: 0 }, { x: 40, y: 0 }, { x: 160, y: this.floorY - ey }, { x: -160, y: this.floorY - ey }], true);
    this.eyes = s.add.graphics({ x: ex, y: ey }).setAlpha(0);
    for (const side of [-1, 1]) {
      this.eyes.fillStyle(0x8ad8ff, 0.45).fillCircle(side * 13 * THRONE_SCALE, 0, 24);
      this.eyes.fillStyle(0xe8fcff, 1).fillEllipse(side * 13 * THRONE_SCALE, 0, 10 * THRONE_SCALE, 5 * THRONE_SCALE);
    }
    this.far.add([this.eyeGlow, this.eyes]);
  }

  // 竜が目を覚ますときのカメラ（PlanetStageScene.startFinale）：竜の頭・目と、紋章（fromX, fromY）の両方が画面に入り、
  // 画面が円の内側（円の外の暗黒が映らない）に収まる中で、いちばん引ける倍率（0.4 倍から探す）と、カメラの真ん中。
  // 奥の層（玉座・目）はカメラの 0.35 倍しか動かないので、カメラの真ん中を玉座より左へ寄せても、目は画面の中に残る（ただし門より右）
  wakeView(fromX, fromY) {
    const cam = this.scene.cameras.main;
    const top = this.eyeY - 140; // 角の先まで
    const bottom = fromY + 90;
    const inside = (x, y) => Math.hypot(x - this.rcx, y - this.rcy) <= this.Rout;
    for (let z = 0.4; z <= 0.8001; z += 0.01) {
      const vw = cam.width / z;
      const vh = cam.height / z;
      if (vh < bottom - top) continue;
      for (let k = 0; k <= 4; k++) {
        const cy = bottom - vh / 2 + ((top + vh / 2 - (bottom - vh / 2)) * k) / 4;
        for (let cx = fromX - vw / 2 + 80; cx <= fromX + vw / 2 - 80; cx += 16) {
          const eyeX = this.tx + (1 - PARALLAX_FAR) * (cx - this.tx); // 目が画面に見える位置
          if (Math.abs(eyeX - cx) > vw / 2 - 120) continue;
          if (eyeX - 160 < this.entranceX) continue; // 奥の層は門より右にしか見えない（マスク）。頭が門の左にはみ出さないように
          const x0 = cx - vw / 2;
          const x1 = cx + vw / 2;
          const y0 = cy - vh / 2;
          const y1 = cy + vh / 2;
          if ([[x0, y0], [x1, y0], [x0, y1], [x1, y1]].every(([x, y]) => inside(x, y))) return { x: cx, y: cy, zoom: Math.round(z * 100) / 100 };
        }
      }
    }
    return { x: this.tx, y: (top + bottom) / 2, zoom: 0.8 };
  }

  // 7つの星珠がはまった：竜の目が光る（フィナーレ）。目のまわりの水も明るくなる
  wakeEyes() {
    this.scene.tweens.add({ targets: [this.eyes, this.eyeGlow], alpha: 1, duration: 900, ease: 'Sine.easeIn' });
  }

  // ---------- 中：対になった柱・旗・燭台 ----------
  // 参道の真ん中から ±(9, 14, 19, 24) マス。玉座に近い（奥の）ものほど細く暗い。柱は天井（円のふち）まで
  drawPillars() {
    const s = this.scene;
    const g = this.add(s.add.graphics().setDepth(-2));
    this.pillars = [];
    const throneHalf = 18 * TILE; // 奥の玉座（肘掛けの爪まで）が見える半分の幅。ここに重なる柱は省く
    [19, 25, 31].forEach((d, i) => {
      const w = (1.6 + i * 0.4) * TILE; // 外（手前）ほど太い
      const shade = [0x081430, 0x0a1834, 0x0c1c3a][i]; // 触れないもの：暗く、背景に近い
      for (const side of [-1, 1]) {
        const x = this.xc + side * d * TILE;
        if (Math.abs(x - this.tx) - w / 2 < throneHalf) continue;
        if (x < this.x0 || x > this.x1) continue;
        const bottom = this.floorAt(x);
        const top = this.topAt(x) - 4;
        g.fillStyle(shade, 0.45).fillRect(x - w / 2 - 4, top, w + 8, bottom - top); // ふちをぼかす
        g.fillStyle(shade, 1).fillRect(x - w / 2, top, w, bottom - top);
        g.fillStyle(shade, 1).fillRect(x - w / 2 - 6, bottom - 12, w + 12, 12); // 礎石
        this.pillars.push({ x, w, bottom, side, i });
      }
    });
    // 回廊の手すり（横の線）：柱の高い所を、左右に走る。玉座のシルエットの上には描かない
    const [, railY] = this.toWorld(0, this.hall.seatRow - 12);
    for (const [a, b] of [[this.x0, this.tx - throneHalf], [this.tx + throneHalf, this.x1]]) {
      if (b <= a) continue;
      g.fillStyle(0x0a1834, 1).fillRect(a, railY, b - a, 10);
      g.fillStyle(0x0a1834, 0.5).fillRect(a, railY + 10, b - a, 4);
      for (let x = a + 12; x < b - 6; x += 24) g.fillStyle(0x0a1834, 1).fillRect(x, railY + 10, 5, 26); // 手すりの子柱
      g.fillStyle(0x0a1834, 1).fillRect(a, railY + 36, b - a, 6);
    }
  }

  // ---------- 遊ぶ面：祭壇（玉座の足元の石の構え。当たり判定は玉座のタイルのまま） ----------
  // 前の面に紋章のくぼみ（格子が嵌る。格子と紋章は CrackedWalls / RoomFeatures）。てっぺんは、奥の玉座の座面と同じ形（板と、両端の竜の爪）
  drawAltar() {
    const s = this.scene;
    const a = this.hall.altar;
    const [ax0, topY] = this.toWorld(a.col0, a.top);
    const [ax1] = this.toWorld(a.col1 + 1, a.top);
    const g = this.add(s.add.graphics().setDepth(0.3));
    // 上面の板（座面と同じ形）と、両端の竜の爪
    g.fillStyle(0xd8ccb0, 1).fillRect(ax0 - 6, topY - 3, ax1 - ax0 + 12, 6);
    g.fillStyle(0x6a6050, 1).fillRect(ax0 - 6, topY + 3, ax1 - ax0 + 12, 2);
    for (const [x, side] of [[ax0 - 6, -1], [ax1 + 6, 1]]) {
      for (let k = 0; k < 3; k++) g.fillStyle(0xb0a488, 1).fillTriangle(x, topY - 2 + k * 3, x + side * 10, topY + 1 + k * 3, x, topY + 3 + k * 3);
    }
    // 正面の帯の彫り（横の線）
    for (let y = topY + 40; y < this.floorY - 16; y += 48) g.fillStyle(0x5a5446, 1).fillRect(ax0 + 4 * TILE, y, ax1 - ax0 - 4.5 * TILE, 3);
    // 紋章のくぼみ（格子の奥。暗い）
    const [nx, ny] = this.toWorld(a.nicheCol0, a.nicheTop);
    const [nx1, ny1] = this.toWorld(a.nicheCol1, a.nicheBottom);
    g.fillStyle(0x03070e, 1).fillRect(nx, ny, nx1 - nx, ny1 - ny);
    g.fillStyle(0xd8ccb0, 1).fillRect(nx1, ny, 3, ny1 - ny); // くぼみのふち（くっきり）
    // 玉座の背の、崩れた梁（レバー3）：両端が折れて、鎖が垂れている
    const b = this.hall.beam;
    if (b) {
      const [bx0, by] = this.toWorld(b.col0, b.row);
      const [bx1] = this.toWorld(b.col1 + 1, b.row);
      g.fillStyle(0x6e6a60, 1).fillTriangle(bx0, by, bx0 - 10, by + 6, bx0, by + 16);
      g.fillTriangle(bx1, by, bx1 + 12, by + 10, bx1, by + 16);
      g.fillStyle(0xb0a890, 1).fillRect(bx0, by, bx1 - bx0, 2);
      for (const x of [bx0 + 10, bx1 - 14]) for (let k = 0; k < 6; k++) g.fillStyle(0x4a4a50, 1).fillRect(x, by + 18 + k * 7, 3, 5);
    }
  }

  // ---------- 沈んだ参道：門までの長い廊下 ----------
  // 両側（奥の列と手前の列）に、崩れた柱と頭の落ちた石像が並び、門に近いほど背が高い。床にちぎれた絨毯の切れ端。奥ほど水が明るい
  drawApproach() {
    const s = this.scene;
    const ap = this.hall.approach;
    const [x0, floorY] = this.toWorld(ap.col0, ap.floor);
    const [x1] = this.toWorld(ap.col1 + 1, ap.floor);
    const back = this.add(s.add.graphics().setDepth(-2.2));
    const mid = this.add(s.add.graphics().setDepth(-1.9));
    const n = 8;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = x0 + 2 * TILE + u * (x1 - x0 - 4 * TILE);
      const h = (4 + u * 9) * TILE; // 門に近いほど背が高い
      for (const [g, dx, shade, k] of [[back, 1.2 * TILE, 0x081430, 0.8], [mid, -0.6 * TILE, 0x0c1c3a, 1]]) {
        const xx = x + dx;
        const hh = h * k;
        if (i % 2 === 0) {
          // 崩れた柱（上がぎざぎざに折れている）
          const w = 1.6 * TILE * k;
          g.fillStyle(shade, 1).fillRect(xx - w / 2, floorY - hh, w, hh);
          g.fillTriangle(xx - w / 2, floorY - hh, xx + w / 2, floorY - hh, xx + w * 0.2, floorY - hh - 14);
          g.fillRect(xx - w / 2 - 5, floorY - 10, w + 10, 10);
        } else {
          // 頭の落ちた石像（台座の上の、肩から下。折れた首）
          const w = 2.2 * TILE * k;
          g.fillStyle(shade, 1).fillRect(xx - w / 2 - 4, floorY - 0.3 * hh, w + 8, 0.3 * hh); // 台座
          g.fillPoints([
            { x: xx - w * 0.5, y: floorY - 0.3 * hh },
            { x: xx - w * 0.6, y: floorY - 0.85 * hh },
            { x: xx - w * 0.2, y: floorY - hh },
            { x: xx + w * 0.2, y: floorY - hh },
            { x: xx + w * 0.6, y: floorY - 0.85 * hh },
            { x: xx + w * 0.5, y: floorY - 0.3 * hh },
          ], true);
          g.fillRect(xx - 6, floorY - hh - 8, 12, 10); // 折れた首
        }
      }
    }
    // 落ちた石像の頭（床に転がっている）
    mid.fillStyle(0x0c1c3a, 1).fillEllipse(x0 + 0.45 * (x1 - x0), floorY - 9, 26, 18).fillEllipse(x0 + 0.8 * (x1 - x0), floorY - 10, 30, 20);
    // ちぎれた絨毯の切れ端（玉座の間の布と同じ色）。点々と門まで続く
    const scraps = this.add(s.add.graphics().setDepth(0.4));
    for (let i = 0; i < 9; i++) {
      const x = x0 + (i + 0.5) * ((x1 - x0) / 9) + ((i * 37) % 13) - 6;
      const w = 14 + ((i * 53) % 20);
      scraps.fillStyle(0x4a0e18, 0.95).fillTriangle(x, floorY - 2, x + w, floorY - 3, x + w * 0.6, floorY + 2);
      scraps.fillRect(x, floorY - 3, w * 0.7, 3);
    }
    // 奥（門）に近いほど、水が少し明るい（玉座の間の光が漏れている）
    const glow = this.add(s.add.graphics().setDepth(10.51));
    const top = this.topAt((x0 + x1) / 2);
    for (let i = 0; i < 12; i++) {
      const u = i / 11;
      glow.fillStyle(0x9ad0ff, 0.012 + u * 0.05).fillRect(x0 + u * (x1 - x0) * 0.92, top, (x1 - x0) * 0.08 + 2, floorY - top);
    }
  }

  // ---------- 遊ぶ面：崩れた大アーチの入り口（当たり判定は門の岩のまま）。触れるものなので、明るい石の色 ----------
  drawGate() {
    const s = this.scene;
    const e = this.hall.entrance;
    const [gx] = this.toWorld(e.col, 0);
    const [, gTop] = this.toWorld(0, e.gapFrom);
    const [, gBot] = this.toWorld(0, e.gapTo + 1);
    const gw = 2 * TILE;
    const g = this.add(s.add.graphics().setDepth(0.45));
    const top = this.topAt(gx + gw / 2);
    // 門の柱（岩の上に重ねる大きな切り石）
    for (let y = top; y < this.floorAt(gx + gw + 4) + 60; y += 22) {
      if (y + 22 > gTop - 6 && y < gBot + 6) continue;
      g.fillStyle(0x5e5a52, 1).fillRect(gx - 6, y, gw + 12, 20);
      g.fillStyle(0xb0a890, 1).fillRect(gx - 6, y, gw + 12, 2);
    }
    // 崩れたアーチの残り（門の上から、右へ折れた弧）
    g.fillStyle(0x5e5a52, 1);
    const ay = gTop - 70;
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + 0.25 + k * 0.16;
      g.fillCircle(gx + gw / 2 + 120 + Math.cos(a) * 150, ay + 40 + Math.sin(a) * 120, 13);
    }
    // すき間の上下のふちのぎざぎざの瓦礫（すき間を狭く見せる）
    const jag = (y, dir) => {
      const pts = [{ x: gx - 10, y }];
      for (let i = 0; i <= 6; i++) pts.push({ x: gx - 10 + i * ((gw + 20) / 6), y: y + dir * (3 + ((i * 37) % 7)) });
      pts.push({ x: gx + gw + 10, y });
      g.fillStyle(0x5e5a52, 1).fillPoints(pts, true);
    };
    jag(gTop, 1);
    jag(gBot, -1);
    for (let k = 0; k < 6; k++) {
      g.fillStyle(0x4e4a42, 1).fillRect(gx - 22 + k * 9, gBot + 2 + (k % 3) * 4, 10, 8);
      g.fillStyle(0x4e4a42, 1).fillRect(gx + gw - 8 + k * 7, gTop - 14 - (k % 2) * 6, 9, 9);
    }
    // 門の上の、折れた竜の彫刻（頭と角のかけら）
    const dy = gTop - 130;
    g.fillStyle(0x4a463e, 1).fillEllipse(gx + gw / 2, dy, 46, 30);
    g.fillTriangle(gx + gw / 2 - 8, dy - 8, gx + gw / 2 + 2, dy - 40, gx + gw / 2 + 8, dy - 6);
    g.fillTriangle(gx + gw / 2 + 12, dy + 4, gx + gw / 2 + 40, dy + 18, gx + gw / 2 + 14, dy + 14);
    g.fillStyle(0x8a8474, 1).fillRect(gx + gw / 2 - 20, dy + 10, 30, 2);
  }

  // ---------- 手前：部屋の左右の端にだけ、柱の断面（視差）。後ろに誰かいると薄くなる ----------
  drawFront() {
    const s = this.scene;
    const w = 37; // 前の 56px の 2/3
    this.front = [this.x0 + 0.5 * TILE, this.x1 - 3 * TILE].map((x) => {
      const g = this.add(s.add.graphics().setDepth(10.9));
      const top = this.topAt(x) - 200;
      const bottom = this.floorY + 400;
      g.fillStyle(0x000000, 1).fillRect(-w / 2, top, w, bottom - top);
      g.fillStyle(0x0a1424, 1).fillRect(-w / 2, top, 4, bottom - top);
      const base = this.finale ? FRONT_ALPHA.finale : FRONT_ALPHA.normal;
      g.setAlpha(base);
      return { g, x, base, alpha: base };
    });
  }

  // ---------- 毎フレーム ----------
  newMote(anywhere = false) {
    const { tx, floorY } = this;
    return {
      x: tx + (Math.random() - 0.5) * 22 * TILE,
      y: anywhere ? floorY - Math.random() * 34 * TILE : floorY - Math.random() * 6 * TILE,
      vx: (Math.random() - 0.5) * 6,
      vy: -(3 + Math.random() * 6),
      ph: Math.random() * 6,
      life: 6 + Math.random() * 8,
    };
  }

  update(time, delta, player) {
    const dt = Math.min(delta, 50) / 1000;
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    // 入るとき（探索だけ）：カメラを引いて、低い持続音
    if (!this.finale) {
      const inside = player.x > this.entranceX && player.x < this.x1 + 2 * TILE;
      if (inside !== this.inside) {
        this.inside = inside;
        this.scene.tweens.killTweensOf(cam);
        this.scene.tweens.add({ targets: cam, zoom: inside ? ZOOM_IN_HALL : 1, duration: 1500, ease: 'Sine.easeInOut' });
        // 門をくぐったら、光の柱が2秒かけて少し強くなる（出たら戻る）
        this.scene.tweens.killTweensOf(this);
        this.scene.tweens.add({ targets: this, pillarBoost: inside ? 1 : 0, duration: inside ? 2000 : 1200, ease: 'Sine.easeInOut' });
        if (inside) {
          this.hum = Sound.start('throneHum');
          this.hum.setLevel(1);
        } else {
          this.hum?.stop(1.2);
          this.hum = null;
        }
      }
      // 引いているぶんだけ、プレイヤーのまわりをほんのり明るく
      const k = Math.max(0, Math.min(1, (1 - cam.zoom) / (1 - ZOOM_IN_HALL || 1)));
      this.playerGlow.setPosition(player.x, player.y - 14).setAlpha(k);
    }
    // 手前の柱：カメラに近いので少し速く流れる（視差）。後ろ（横に 100px 以内）にプレイヤーか観測者がいれば、0.3秒で 0.2 まで薄く
    const ref = (this.x0 + this.x1) / 2 - view.width / 2;
    const obs = this.scene.room?.observer?.g;
    for (const f of this.front) {
      f.g.x = f.x - (view.x - ref) * PARALLAX_FRONT;
      const behind = Math.abs(player.x - f.g.x) < 100 || (obs && obs.visible && Math.abs(obs.x - f.g.x) < 100);
      const want = behind ? FRONT_ALPHA.behind : f.base;
      f.alpha += (want - f.alpha) * Math.min(1, dt / 0.1); // 約0.3秒でほぼ合う
      f.g.setAlpha(f.alpha);
    }
    const visible = view.right > this.x0 - 400 && view.x < this.x1 + 400;
    this.far.setVisible(visible);
    if (!visible) return;
    const t = time / 1000;
    // 光の柱が揺らぐ
    const B = this.pillarBoost;
    for (const c of this.lightCols) c.g.setAlpha(0.8 + 0.2 * Math.sin(t * 0.7 + c.ph) * (1 - B) + 0.2 * B).setScale((1 + 0.03 * Math.sin(t * 0.5 + c.ph)) * (1 + 0.14 * B), 1);
    this.halo.setAlpha(0.85 + 0.15 * Math.sin(t * 0.9) * (1 - B) + 0.15 * B);
    // 塵
    const dg = this.dustG;
    dg.clear();
    for (const d of this.dust) {
      d.y += d.sp * dt;
      d.x += Math.sin(t * 0.6 + d.ph) * 3 * dt;
      if (d.y > this.floorY) d.y = this.floorY - 70 * TILE;
      dg.fillStyle(0xf0faff, 0.35 + 0.35 * Math.sin(t * 2 + d.ph)).fillCircle(d.x, d.y, d.r);
    }
    // 旗（柱のあいだ。上から垂れて、海流で揺れる。下のふちは破れている）と、海藻
    const bg = this.bannerG;
    bg.clear();
    for (const side of [-1, 1]) {
      const ps = this.pillars.filter((p) => p.side === side).sort((a, b) => a.i - b.i);
      for (let k = 0; k < ps.length - 1; k++) {
        const a = ps[k];
        const b = ps[k + 1];
        const xm = (a.x + b.x) / 2;
        const w = Math.abs(b.x - a.x) * 0.42;
        const topY = Math.min(a.bottom, b.bottom) - 28 * TILE;
        const len = 15 * TILE;
        const n = 10;
        const col = k % 2 ? 0x3a1420 : 0x1a2048;
        const left = [];
        const right = [];
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const sw = Math.sin(t * 1.1 + u * 3 + k + side) * 10 * u;
          left.push({ x: xm - w / 2 + sw, y: topY + u * len });
          right.push({ x: xm + w / 2 + sw, y: topY + u * len });
        }
        const tip = [];
        for (let i = 0; i <= 4; i++) tip.push({ x: right[n].x - (i * w) / 4, y: topY + len + (i % 2 ? -14 : 6) });
        bg.fillStyle(col, 0.95).fillPoints([...left, ...tip, ...right.reverse()], true);
        bg.fillStyle(0x000000, 0.4).fillRect(xm - w / 2 - 6, topY - 4, w + 12, 6);
        bg.lineStyle(3, 0x1e4a3a, 0.9).beginPath();
        for (let i = 0; i <= 8; i++) {
          const u = i / 8;
          const x = xm + w / 3 + Math.sin(t * 1.4 + u * 5 + k) * 8 * u;
          const y = topY + 20 + u * (len + 40);
          if (i === 0) bg.moveTo(x, y);
          else bg.lineTo(x, y);
        }
        bg.strokePath();
      }
    }
    // 珊瑚の燭台（柱の足元。青白く光って明滅する）
    const cg = this.candleG;
    cg.clear();
    for (const p of this.pillars) {
      const x = p.x + p.side * -(p.w / 2 + 10);
      const y = p.bottom;
      cg.fillStyle(0x6a4a58, 1).fillRect(x - 2, y - 34, 4, 34);
      cg.fillRect(x - 12, y - 30, 24, 3);
      cg.fillRect(x - 12, y - 40, 3, 10).fillRect(x + 9, y - 40, 3, 10);
      cg.fillStyle(0x8a6070, 1).fillCircle(x - 3, y - 10, 3).fillCircle(x + 4, y - 18, 2.5);
      for (const [fx, fy, k] of [[x - 10, y - 44, 0], [x, y - 40, 1], [x + 11, y - 44, 2]]) {
        const f = 0.6 + 0.4 * Math.sin(t * 5 + p.x * 0.01 + k * 2) * Math.sin(t * 1.7 + k);
        cg.fillStyle(0x8ad8ff, 0.22 * f).fillCircle(fx, fy, 12);
        cg.fillStyle(0xdff8ff, 0.9 * f).fillEllipse(fx, fy, 5, 9);
      }
    }
    // 赤い布（階段の上を、玉座の足元まで。段差を伝って垂れる。ゆっくり波打つ）
    const kg = this.carpetG;
    kg.clear();
    for (const [a, b, row] of this.hall.carpet) {
      const [xa, y] = this.toWorld(a, row);
      const [xb] = this.toWorld(b + 1, row);
      kg.fillStyle(0x4a0e18, 0.95);
      const pts = [];
      for (let x = xa; x <= xb; x += 8) pts.push({ x, y: y - 2 + Math.sin(t * 1.3 + x * 0.05) * 1.2 });
      kg.fillPoints([...pts, { x: xb, y: y + 3 }, { x: xa, y: y + 3 }], true);
      kg.fillStyle(0x6a1a24, 0.8).fillRect(xa, y - 3, xb - xa, 2); // 褪せた照り（1pxだとちらつくので2px）
    }
    for (const [x, y0, y1] of this.hall.carpetDrops ?? []) {
      const [wx, wy0] = this.toWorld(x, y0);
      const [, wy1] = this.toWorld(x, y1);
      const sway = Math.sin(t * 1.3 + wx * 0.05) * 1.5;
      kg.fillStyle(0x3a0a14, 0.95).fillRect(wx - 3 + sway, wy0, 6, wy1 - wy0 + 2);
    }
    // 玉座のまわりの、発光する粒
    const mg = this.moteG;
    mg.clear();
    this.motes = this.motes.map((m) => {
      m.life -= dt;
      m.x += (m.vx + Math.sin(t + m.ph) * 4) * dt;
      m.y += m.vy * dt;
      if (m.life <= 0) return this.newMote();
      const a = Math.min(1, m.life / 2) * (0.5 + 0.5 * Math.sin(t * 3 + m.ph));
      mg.fillStyle(0x9ae8ff, 0.25 * a).fillCircle(m.x, m.y, 4);
      mg.fillStyle(0xe8ffff, 0.9 * a).fillCircle(m.x, m.y, 1.5);
      return m;
    });
    // たまに大きな泡が、床から天井へ
    if (time > this.nextBubble) {
      this.nextBubble = time + 2500 + Math.random() * 3000;
      const x = this.x0 + 3 * TILE + Math.random() * (this.x1 - this.x0 - 6 * TILE);
      this.bubbles.push({ x, y: this.floorAt(x) - 8, r: 9 + Math.random() * 9, ph: Math.random() * 6 });
    }
    this.bubbles = this.bubbles.filter((b) => {
      b.y -= (34 + b.r) * dt;
      b.ph += dt * 2;
      return b.y > this.topAt(b.x) + b.r;
    });
    for (const b of this.bubbles) {
      const x = b.x + Math.sin(b.ph) * 6;
      mg.fillStyle(0xc8ecff, 0.12).fillCircle(x, b.y, b.r);
      mg.lineStyle(2, 0xe8f8ff, 0.55).strokeCircle(x, b.y, b.r);
      mg.fillStyle(0xffffff, 0.6).fillCircle(x - b.r * 0.4, b.y - b.r * 0.4, b.r * 0.18);
    }
  }

  destroy() {
    this.hum?.stop(0.3);
    this.hum = null;
    this.far.clearMask(true);
    this.maskG.destroy();
    if (this.inside) {
      const cam = this.scene.cameras.main;
      this.scene.tweens.killTweensOf(cam);
      cam.setZoom(1);
    }
  }
}
