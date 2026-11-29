import { TILE } from '../config/planets.js';
import { Sound } from '../systems/Sound.js';

// 海竜の玉座の間（海王星）の見た目（DESIGN.md「海王星」の「海竜の玉座の間」）。見た目だけで、当たり判定はタイル（stages/neptune.js）のまま。
// 壮大さは「大きさ」ではなく、奥行き・逆光・左右対称・くり返しで出す：
//   奥    玉座の後ろの壁いちめんに、上から落ちる光の柱（白銀 → 淡い水色。ゆっくり揺らぐ）と、きらめく水中の塵
//   中    参道の両脇の、対になった柱（4対）。玉座に近い（奥の）ものほど細く暗い。柱のあいだに破れた旗、足元に珊瑚の燭台
//   手前  部屋の左右のふちに、太い柱の断面（ほぼ黒。カメラに近いので少し速く流れる＝視差）
//   玉座  ほぼ黒のシルエット（黒・やや明るい黒・ふちの照り返しの3段）。正面から見た椅子：背もたれ（床から row 101）・座面・肘掛け（先は竜の爪）・脚。
//         竜は背もたれそのもの。体が椅子の枠を作り、頭が背もたれの上から前へ張り出して下を見下ろす。目は暗い（7つの穴が埋まると光る：wakeEyes）
//   参道  床の3段の階段の上を、沈んで色の褪せた赤い布（暗い臙脂）が玉座まで伸びる（海流でゆっくり波打つ）
//   入り口 崩れた大アーチ（もとは巨大な門。人ひとり分のすき間だけ残る。ふちはぎざぎざの瓦礫。上に折れた竜の彫刻）
//   動き  光の柱の揺らぎ・旗と布の波・燭台の明滅・玉座のまわりの発光する粒・ときどき床から天井へ上がる大きな泡
//   入るとき（探索だけ）入り口のすき間をくぐると、1.5秒かけてカメラを0.9倍へ引き、低い持続音を重ねる。部屋を出ると戻す
//
// stage.throneHall = { col0, col1, center, floor, backTop, steps: [[col0, col1, row]], carpet: [[col0, col1, row]], carpetDrops: [[col, row0, row1]],
//                      entrance: { col, gapFrom, gapTo } }（steps は床の上面の高さ。タイルは stage.platforms のまま）
const BLACK = 0x010206; // 玉座・竜（背景の青より3段暗い）
const MID = 0x07101e; // やや明るい黒
const RIM = 0x5a8ac0; // ふちの照り返し（逆光）
const ZOOM_IN_HALL = 0.9;

export class ThroneHall {
  constructor(scene, { hall, toWorld, cm, mapX, mapY, finale, objects }) {
    this.scene = scene;
    this.hall = hall;
    this.toWorld = toWorld;
    this.finale = finale;
    this.objects = objects;
    const W = (c, r) => toWorld(c, r);
    const [x0, floorY] = W(hall.col0, hall.floor);
    const [x1] = W(hall.col1 + 1, hall.floor);
    const [xc] = W(hall.center, 0);
    this.x0 = x0;
    this.x1 = x1;
    this.xc = xc;
    this.floorY = floorY;
    [this.entranceX] = W(hall.entrance.col + 2, 0);
    // 円の内側の上のふち（柱・光を天井まで届かせる。円の外にははみ出させない）
    const rcx = mapX + cm.cx * TILE;
    const rcy = mapY + cm.cy * TILE;
    const R = (cm.R - 1.5) * TILE;
    this.topAt = (x) => rcy - Math.sqrt(Math.max(0, R * R - (x - rcx) ** 2));
    // その列の床の上面（階段）
    this.floorAt = (x) => {
      const c = (x - mapX) / TILE - 3; // PAD
      for (const [a, b, row] of hall.steps) if (c >= a && c < b + 1) return W(0, row)[1];
      return floorY;
    };

    this.drawLight(); // 奥
    this.drawPillars(); // 中
    this.drawThrone();
    this.drawGate();
    this.carpetG = this.add(scene.add.graphics().setDepth(0.4));
    this.bannerG = this.add(scene.add.graphics().setDepth(-1.6));
    this.candleG = this.add(scene.add.graphics().setDepth(-1.4));
    this.moteG = this.add(scene.add.graphics().setDepth(10.56));
    this.drawFront(); // 手前
    this.motes = Array.from({ length: 40 }, () => this.newMote(true));
    this.bubbles = [];
    this.nextBubble = scene.time.now + 1500;
    this.inside = false;
    this.hum = null;
  }

  add(o) {
    this.objects.push(o);
    return o;
  }

  // ---------- 奥：光の柱 ----------
  drawLight() {
    const s = this.scene;
    const { xc, floorY } = this;
    const g = this.add(s.add.graphics().setDepth(-4));
    // 後ろの壁いちめんの、ほのかな明るさ
    // （上のふちは円の内側に沿わせる。円の外の黒に、はみ出さないように）
    const back = [];
    for (let x = xc - 26 * TILE; x <= xc + 26 * TILE; x += TILE) back.push({ x, y: this.topAt(x) });
    g.fillStyle(0x163e70, 0.55).fillPoints([...back, { x: xc + 26 * TILE, y: floorY }, { x: xc - 26 * TILE, y: floorY }], true);
    // 光の柱（玉座の真後ろがいちばん明るい。白銀 → 淡い水色）
    const cols = [
      [0, 6, 0xe8f4ff, 0.55],
      [0, 10, 0xc8e8ff, 0.3],
      [-11, 3, 0xa8d8f8, 0.26],
      [11, 3, 0xa8d8f8, 0.26],
      [-19, 2.5, 0x88c0f0, 0.2],
      [19, 2.5, 0x88c0f0, 0.2],
    ];
    this.lightCols = cols.map(([dx, w, color, a]) => {
      const cg = this.add(s.add.graphics({ x: xc + dx * TILE, y: 0 }).setDepth(-3.9));
      const t = this.topAt(xc + dx * TILE);
      const hw = (w * TILE) / 2;
      for (let k = 0; k < 4; k++) {
        const ww = hw * (1 - k * 0.22);
        cg.fillStyle(color, a * (0.4 + k * 0.2));
        cg.fillPoints([
          { x: -ww * 0.7, y: t },
          { x: ww * 0.7, y: t },
          { x: ww * 1.25, y: floorY },
          { x: -ww * 1.25, y: floorY },
        ], true);
      }
      return { g: cg, a, ph: Math.random() * 6 };
    });
    // 玉座の後ろの光の輪（後光）
    const halo = this.add(s.add.graphics({ x: xc, y: floorY - 20 * TILE }).setDepth(-3.8));
    for (let k = 0; k < 6; k++) halo.fillStyle(0xdff2ff, 0.07 + k * 0.03).fillCircle(0, 0, 230 - k * 34);
    this.halo = halo;
    // 水中の塵（光の中でだけきらめく）
    this.dust = Array.from({ length: 70 }, () => {
      const x = xc + (Math.random() - 0.5) * 40 * TILE;
      const t = this.topAt(x);
      return { x, y: t + Math.random() * (floorY - t), r: 0.6 + Math.random() * 1.4, ph: Math.random() * 6, sp: 4 + Math.random() * 8 };
    });
    this.dustG = this.add(s.add.graphics().setDepth(-3.7));
  }

  // ---------- 中：対になった柱・旗・燭台 ----------
  // 玉座から ±(9, 14, 19, 24) マス。玉座に近い（奥の）ものほど細く暗い。柱は天井（円のふち）まで
  drawPillars() {
    const s = this.scene;
    const g = this.add(s.add.graphics().setDepth(-2));
    this.pillars = [];
    const D = [9, 14, 19, 24];
    D.forEach((d, i) => {
      const w = (1.3 + i * 0.45) * TILE; // 外（手前）ほど太い
      const shade = [0x060c18, 0x0a1426, 0x0e1a32, 0x12203c][i]; // 外ほど明るい
      for (const side of [-1, 1]) {
        const x = this.xc + side * d * TILE;
        const bottom = this.floorAt(x);
        const top = this.topAt(x) - 4;
        // 柱身と、逆光のふち（玉座の側）
        g.fillStyle(shade, 1).fillRect(x - w / 2, top, w, bottom - top);
        g.fillStyle(RIM, 0.35 - i * 0.05).fillRect(side < 0 ? x + w / 2 - 2 : x - w / 2, top, 2, bottom - top);
        // 縦の溝（くり返し）
        g.fillStyle(0x000000, 0.35);
        for (let k = 1; k < 3; k++) g.fillRect(x - w / 2 + (w * k) / 3 - 1, top, 2, bottom - top);
        // 柱頭と礎石
        g.fillStyle(shade, 1).fillRect(x - w / 2 - 5, bottom - 10, w + 10, 10);
        g.fillStyle(shade, 1).fillRect(x - w / 2 - 4, bottom - 18, w + 8, 4);
        this.pillars.push({ x, w, bottom, side, i });
      }
    });
  }

  // ---------- 玉座（正面から見た椅子。竜が背もたれ） ----------
  drawThrone() {
    const s = this.scene;
    const { xc, floorY } = this;
    const [, topY] = this.toWorld(0, this.hall.backTop);
    const H = floorY - topY; // 背もたれの高さ（528px）
    const BW = 8 * TILE; // 背もたれの半分の幅
    const g = this.add(s.add.graphics().setDepth(-1));
    // 3段：ふちの照り返し（少しずらして下に敷く）→ 黒 → やや明るい黒
    const layer = (fn) => {
      g.fillStyle(RIM, 0.55);
      fn(-2, -2);
      g.fillStyle(BLACK, 1);
      fn(0, 0);
    };
    // 竜の体：背もたれの両わきを、床から上へのぼる太い柱（体）。上でうねって頭へ
    const body = (side, ox, oy) => {
      const pts = [];
      const n = 18;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const y = floorY - t * (H - 40);
        const wv = Math.sin(t * Math.PI * 2.2) * 10;
        pts.push({ x: xc + side * (BW - 10 + wv) + ox, y: y + oy, w: 30 - t * 8 });
      }
      for (const p of pts) g.fillCircle(p.x, p.y, p.w);
    };
    layer((ox, oy) => {
      // 背もたれの板（体のあいだ。上はとがったアーチ）
      g.fillPoints([
        { x: xc - BW + 14 + ox, y: floorY + oy },
        { x: xc - BW + 14 + ox, y: topY + 120 + oy },
        { x: xc + ox, y: topY + 30 + oy },
        { x: xc + BW - 14 + ox, y: topY + 120 + oy },
        { x: xc + BW - 14 + ox, y: floorY + oy },
      ], true);
      body(-1, ox, oy);
      body(1, ox, oy);
    });
    // 背もたれの浮き彫り（やや明るい黒）：中のアーチと、鱗のくり返し
    g.fillStyle(MID, 1).fillPoints([
      { x: xc - BW + 40, y: floorY - 70 },
      { x: xc - BW + 40, y: topY + 150 },
      { x: xc, y: topY + 80 },
      { x: xc + BW - 40, y: topY + 150 },
      { x: xc + BW - 40, y: floorY - 70 },
    ], true);
    for (let r = 0; r < 9; r++) {
      for (let k = -2; k <= 2; k++) {
        const y = topY + 170 + r * 32;
        if (y > floorY - 150) continue;
        g.fillStyle(BLACK, 1).fillEllipse(xc + k * 24 + (r % 2) * 12, y, 18, 12);
      }
    }
    // 座面・肘掛け（先は竜の爪）・脚
    const seatY = floorY - 2.2 * TILE;
    const armY = floorY - 6.2 * TILE;
    layer((ox, oy) => {
      g.fillRect(xc - BW - 6 + ox, seatY + oy, 2 * BW + 12, 12); // 座面
      for (const side of [-1, 1]) {
        const ax = xc + side * (BW + 18);
        const inner = xc + side * (BW - 20);
        g.fillRect(Math.min(ax, inner) - 4 + ox, armY + oy, Math.abs(ax - inner) + 8, 12); // 肘掛け（背もたれから外へ）
        g.fillRect(ax - 7 + ox, armY + oy, 14, seatY - armY); // 肘掛けの柱
        g.fillRect(ax - 6 + ox, seatY + oy, 12, floorY - seatY); // 脚
        // 竜の爪（肘掛けの先）
        for (let k = 0; k < 3; k++) g.fillTriangle(ax + side * 10 + ox, armY - 2 + k * 5 + oy, ax + side * 30 + ox, armY + 4 + k * 6 + oy, ax + side * 10 + ox, armY + 6 + k * 5 + oy);
        g.fillCircle(ax + side * 8 + ox, armY + 6 + oy, 9);
      }
    });
    // 頭：背もたれの上から前へ張り出して、下を見下ろす（三叉の角・たてがみ）
    const hy = topY + 22;
    layer((ox, oy) => {
      g.fillEllipse(xc + ox, hy + 10 + oy, 70, 54); // 頭
      g.fillTriangle(xc - 22 + ox, hy + 22 + oy, xc + 22 + ox, hy + 22 + oy, xc + ox, hy + 70 + oy); // 下を向いた鼻づら
      for (const side of [-1, 1]) {
        g.fillTriangle(xc + side * 14 + ox, hy - 8 + oy, xc + side * 34 + ox, hy - 48 + oy, xc + side * 26 + ox, hy - 2 + oy); // 角
        g.fillTriangle(xc + side * 26 + ox, hy - 24 + oy, xc + side * 46 + ox, hy - 34 + oy, xc + side * 32 + ox, hy - 14 + oy);
        g.fillTriangle(xc + side * 30 + ox, hy + 8 + oy, xc + side * 64 + ox, hy + 26 + oy, xc + side * 34 + ox, hy + 26 + oy); // たてがみ
      }
      g.fillTriangle(xc - 5 + ox, hy - 10 + oy, xc + 5 + ox, hy - 10 + oy, xc + ox, hy - 54 + oy); // まんなかの角
    });
    g.fillStyle(MID, 1).fillEllipse(xc, hy + 18, 40, 22);
    // 目（暗く沈んでいる。まだ眠っている）。wakeEyes で光る
    g.fillStyle(0x0a1830, 1).fillEllipse(xc - 13, hy + 18, 10, 5).fillEllipse(xc + 13, hy + 18, 10, 5);
    this.eyes = this.add(s.add.graphics({ x: xc, y: hy + 18 }).setDepth(-0.9).setAlpha(0));
    this.eyes.fillStyle(0xc8f4ff, 1).fillEllipse(-13, 0, 10, 5).fillEllipse(13, 0, 10, 5);
    this.eyes.fillStyle(0x8ad8ff, 0.4).fillCircle(-13, 0, 12).fillCircle(13, 0, 12);
  }

  // 7つの星珠がはまった：竜の目が光る（フィナーレ）
  wakeEyes() {
    this.scene.tweens.add({ targets: this.eyes, alpha: 1, duration: 900, ease: 'Sine.easeIn' });
  }

  // ---------- 入り口：崩れた大アーチ（当たり判定は入り口の岩のまま） ----------
  drawGate() {
    const s = this.scene;
    const e = this.hall.entrance;
    const [gx] = this.toWorld(e.col, 0); // 岩の左端
    const [, gTop] = this.toWorld(0, e.gapFrom);
    const [, gBot] = this.toWorld(0, e.gapTo + 1);
    const gw = 2 * TILE;
    const g = this.add(s.add.graphics().setDepth(0.45));
    const top = this.topAt(gx + gw / 2);
    // 門の柱（岩の上に重ねる大きな切り石）
    for (let y = top; y < this.floorAt(gx + gw + 4) + 60; y += 22) {
      if (y + 22 > gTop - 6 && y < gBot + 6) continue;
      g.fillStyle(0x0c1626, 1).fillRect(gx - 6, y, gw + 12, 20);
      g.fillStyle(0x24405c, 1).fillRect(gx - 6, y, gw + 12, 2);
    }
    // 崩れたアーチの残り（門の上から、左右へ折れた弧）
    g.fillStyle(0x0c1626, 1);
    const ay = gTop - 70;
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + 0.25 + k * 0.16;
      g.fillCircle(gx + gw / 2 + 120 + Math.cos(a) * 150, ay + 40 + Math.sin(a) * 120, 13);
    }
    // 落ちて積もったアーチの石（すき間の上下のふちのぎざぎざの瓦礫：すき間を狭く見せる）
    const jag = (y, dir) => {
      const pts = [{ x: gx - 10, y }];
      for (let i = 0; i <= 6; i++) pts.push({ x: gx - 10 + i * ((gw + 20) / 6), y: y + dir * (3 + ((i * 37) % 7)) });
      pts.push({ x: gx + gw + 10, y });
      g.fillStyle(0x0c1626, 1).fillPoints(pts, true);
    };
    jag(gTop, 1);
    jag(gBot, -1);
    for (let k = 0; k < 6; k++) {
      g.fillStyle(0x16263a, 1).fillRect(gx - 22 + k * 9, gBot + 2 + (k % 3) * 4, 10, 8);
      g.fillStyle(0x16263a, 1).fillRect(gx + gw - 8 + k * 7, gTop - 14 - (k % 2) * 6, 9, 9);
    }
    // 門の上の、折れた竜の彫刻（頭と角のかけら）
    const dy = gTop - 130;
    g.fillStyle(0x0a1422, 1).fillEllipse(gx + gw / 2, dy, 46, 30);
    g.fillTriangle(gx + gw / 2 - 8, dy - 8, gx + gw / 2 + 2, dy - 40, gx + gw / 2 + 8, dy - 6);
    g.fillTriangle(gx + gw / 2 + 12, dy + 4, gx + gw / 2 + 40, dy + 18, gx + gw / 2 + 14, dy + 14);
    g.fillStyle(0x2a4a6a, 1).fillRect(gx + gw / 2 - 20, dy + 10, 30, 2); // 折れ口
  }

  // ---------- 手前：部屋の左右のふちの、太い柱の断面（視差） ----------
  drawFront() {
    const s = this.scene;
    this.front = [this.x0 + 4 * TILE, this.x1 - 2 * TILE].map((x) => {
      const g = this.add(s.add.graphics().setDepth(10.9).setAlpha(this.finale ? 0.55 : 0.85));
      const top = this.topAt(x) - 200;
      const bottom = this.floorY + 400;
      g.fillStyle(0x000000, 1).fillRect(-28, top, 56, bottom - top);
      g.fillStyle(0x0a1424, 1).fillRect(-28, top, 6, bottom - top);
      return { g, x };
    });
  }

  // ---------- 毎フレーム ----------
  newMote(anywhere = false) {
    const { xc, floorY } = this;
    return {
      x: xc + (Math.random() - 0.5) * 22 * TILE,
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
    const visible = view.right > this.x0 - 200 && view.x < this.x1 + 200;
    // 入るとき（探索だけ）：カメラを少し引いて、低い持続音
    if (!this.finale) {
      const inside = player.x > this.entranceX && player.x < this.x1 + 2 * TILE;
      if (inside !== this.inside) {
        this.inside = inside;
        this.scene.tweens.killTweensOf(cam);
        this.scene.tweens.add({ targets: cam, zoom: inside ? ZOOM_IN_HALL : 1, duration: 1500, ease: 'Sine.easeInOut' });
        if (inside) {
          this.hum = Sound.start('throneHum');
          this.hum.setLevel(1);
        } else {
          this.hum?.stop(1.2);
          this.hum = null;
        }
      }
    }
    if (!visible) return;
    const t = time / 1000;
    // 光の柱が揺らぐ
    for (const c of this.lightCols) c.g.setAlpha(0.8 + 0.2 * Math.sin(t * 0.7 + c.ph)).setScale(1 + 0.03 * Math.sin(t * 0.5 + c.ph), 1);
    this.halo.setAlpha(0.85 + 0.15 * Math.sin(t * 0.9));
    // 塵
    const dg = this.dustG;
    dg.clear();
    for (const d of this.dust) {
      d.y += d.sp * dt;
      d.x += Math.sin(t * 0.6 + d.ph) * 3 * dt;
      if (d.y > this.floorY) d.y = this.topAt(d.x) + 10;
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
        // 破れた下のふち
        const tip = [];
        for (let i = 0; i <= 4; i++) tip.push({ x: right[n].x - (i * w) / 4, y: topY + len + (i % 2 ? -14 : 6) });
        bg.fillStyle(col, 0.95).fillPoints([...left, ...tip, ...right.reverse()], true);
        bg.fillStyle(0x000000, 0.4).fillRect(xm - w / 2 - 6, topY - 4, w + 12, 6); // 竿
        // 海藻（旗にからまって垂れる）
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
    // 赤い布（階段の上を、玉座まで。段の上面と、段差を伝って垂れる。ゆっくり波打つ）
    const kg = this.carpetG;
    kg.clear();
    const steps = this.hall.carpet;
    for (const [a, b, row] of steps) {
      const [xa, y] = this.toWorld(a, row);
      const [xb] = this.toWorld(b + 1, row);
      kg.fillStyle(0x4a0e18, 0.95);
      const pts = [];
      for (let x = xa; x <= xb; x += 8) pts.push({ x, y: y - 2 + Math.sin(t * 1.3 + x * 0.05) * 1.2 });
      kg.fillPoints([...pts, { x: xb, y: y + 3 }, { x: xa, y: y + 3 }], true);
      kg.fillStyle(0x6a1a24, 0.8).fillRect(xa, y - 3, xb - xa, 1.5); // 褪せた照り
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
      mg.fillStyle(0xe8ffff, 0.9 * a).fillCircle(m.x, m.y, 1.3);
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
      mg.lineStyle(1.5, 0xe8f8ff, 0.55).strokeCircle(x, b.y, b.r);
      mg.fillStyle(0xffffff, 0.6).fillCircle(x - b.r * 0.4, b.y - b.r * 0.4, b.r * 0.18);
    }
    // 手前の柱：カメラに近いので、少し速く流れる（視差）
    const ref = (this.x0 + this.x1) / 2 - view.width / 2;
    for (const f of this.front) f.g.x = f.x - (view.x - ref) * 0.22;
  }

  destroy() {
    this.hum?.stop(0.3);
    this.hum = null;
    if (this.inside) {
      const cam = this.scene.cameras.main;
      this.scene.tweens.killTweensOf(cam);
      cam.setZoom(1);
    }
  }
}

