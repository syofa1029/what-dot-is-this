import { buildCourse } from '../stages/escape.js';
import { FONT } from '../config/planets.js';
import { Sound } from '../systems/Sound.js';
import { Tornado } from './Tornado.js';

// 回し車（EscapeWheelScene）の星ごとの障害物と演出（DESIGN.md「逃走パート」の「星ごとの回し車」）。
// 置き場所は src/stages/escape.js の buildCourse。座標はすべてコースの位置 s（前への距離 px）と、床からの高さ h（px、上が正）。
// 探索で作った仕掛け（明と暗・霧・鏡・家具・月・砂嵐・影・追い風・雷・上昇気流・扉・輪の歩道・水と鉄球）を、回し車に合わせて使い回す。
//
// シーンが使うもの
//   holes / pools / blocks   床の穴・水たまり・床の上の固い物（当たり判定はシーンが作る）
//   cracks                   天井の割れ目を足す所 [[s0, s1]]（地球の月が見えるように）
//   update(time, dt, player, paused)   毎フレーム（風・水・反転などを player に決める。障害物に当たったら scene.hurt()）
//   drawInterior(g)  天井の奥（部屋の中）に描く物（割れ目からだけ見える）
//   drawBack(g)      トンネルを描いたあと（プレイヤーより奥）
//   drawMid(g)       プレイヤーのすぐ奥（水星の暗闇）
//   drawFront(g)     プレイヤーより手前（水・炎の明かり・霧の上の目印）
//   reset()          ミスしてやり直すとき
const FIRE = [0xff5a10, 0xff9a20, 0xffd040];

export class WheelFeatures {
  constructor(scene, id, cfg) {
    this.scene = scene;
    this.id = id;
    this.cfg = cfg;
    const c = buildCourse(id);
    this.c = c;
    this.holes = c.holes;
    this.pools = c.pools;
    this.cracks = [];
    this.objects = [];
    this.startTime = scene.time.now;
    // 床の上の固い物：岩・家具・鏡の柱、輪の動く歩道（薄い板）、水面の鉄球
    this.blocks = [
      ...c.blocks.map((b) => ({ s: b.s, w: b.w, h0: 0, h1: b.h, kind: b.kind })),
      ...c.belts.map((b) => ({ s: b.s, w: b.w, h0: b.h - 8, h1: b.h, kind: 'belt', speed: b.speed })),
      ...c.balls.map((b) => {
        const pool = c.pools.find((p) => b.s >= p.s && b.s < p.s + p.w);
        return { s: b.s - 12, w: 24, h0: pool.top - 4, h1: pool.top + 6, kind: 'ball' };
      }),
    ];
    if (c.moon) this.cracks.push([c.moon.s - 160, c.moon.s - 112], [c.moon.s + 64, c.moon.s + 112]);

    // 影（火星）：プレイヤーが近づくと動き出す
    this.phobos = c.phobos.map((p) => ({ ...p, x: p.s, active: false, gone: false }));
    this.deimos = c.deimos.map((d) => ({ ...d, h: cfg.ceiling + 30, active: false }));
    this.sprites = [];
    const sprite = (key) => {
      const im = scene.add.image(0, 0, key).setDepth(19).setVisible(false);
      this.objects.push(im);
      return im;
    };
    for (const p of this.phobos) p.img = sprite('phobos');
    for (const d of this.deimos) d.img = sprite('deimos');
    this.ballImgs = c.balls.map(() => sprite('ironball'));

    // 鏡ゾーン（金星）：入りきると入ってきた側が閉じる（見えない壁）
    if (c.mirror) {
      this.mirror = { ...c.mirror, inside: false };
      this.mirrorWall = scene.add.zone(c.mirror.s - 4, scene.FLOOR - cfg.ceiling / 2, 8, cfg.ceiling + 40);
      scene.physics.add.existing(this.mirrorWall, true);
      this.mirrorWall.body.enable = false;
      this.objects.push(this.mirrorWall);
    }

    // 霧（金星）：プレイヤーのまわりだけ見える。霧の上に、鏡の縁とマグマの赤い光を描く
    if (c.fog) {
      this.fog = scene.add.image(0, 0, ensureFog(scene, c.fog.radius)).setDepth(35);
      this.fogTop = scene.add.graphics().setDepth(36);
      this.objects.push(this.fog, this.fogTop);
    }

    // 砂嵐（火星）・追い風（木星）の筋：画面に固定して流す
    if (c.storm || cfg.tailwind) {
      const color = c.storm ? 0xf0a070 : 0xf8e8c8;
      this.streaks = Array.from({ length: c.storm ? 40 : 56 }, () => ({ x: Math.random() * 1400 - 220, y: Math.random() * 1000 - 230, len: 12 + Math.random() * 40 }));
      this.streakG = scene.add.graphics().setDepth(33);
      this.objects.push(this.streakG);
      this.streakColor = color;
    }
    if (c.storm) {
      this.sandOverlay = scene.add.rectangle(-400, -400, 1800, 1400, 0xb83a14, 0).setOrigin(0).setDepth(32);
      this.objects.push(this.sandOverlay);
    }

    // 雷（木星）
    this.strikes = [];
    this.nextStrike = scene.time.now + 3000;
    if (c.lightning) {
      this.flash = scene.add.rectangle(-400, -400, 1800, 1400, 0xfff6e0, 0).setOrigin(0).setDepth(34);
      this.objects.push(this.flash);
    }

    // 扉（木星）の「↑」
    if (c.door) {
      this.doorHint = scene.add.text(0, 0, '↑', { fontFamily: FONT, fontSize: '16px', color: '#ffffff' }).setOrigin(0.5).setDepth(31).setVisible(false);
      this.objects.push(this.doorHint);
      this.doorUsed = false;
    }
  }

  // プレイヤーの体（コースの座標）
  box(player) {
    const F = this.scene.FLOOR;
    const b = player.body;
    return { l: b.left, r: b.right, h0: F - b.bottom, h1: F - b.top, x: b.center.x };
  }

  hits(pb, s0, s1, h0, h1) {
    return pb.r > s0 && pb.l < s1 && pb.h1 > h0 && pb.h0 < h1;
  }

  update(time, dt, player, paused) {
    const scene = this.scene;
    const c = this.c;
    const pb = this.box(player);
    const F = scene.FLOOR;
    // 障害物に当たった：弾かれて点滅（死なない。systems/Run.js）
    const dead = () => {
      if (!paused && !scene.invincible()) scene.hurt();
    };

    // 輪の動く歩道（土星）：上に立つと前へ運ばれる（床の流れはかからない）
    const onBelt = player.onGround && this.blocks.find((b) => b.kind === 'belt' && pb.x > b.s && pb.x < b.s + b.w && Math.abs(pb.h0 - b.h1) < 2);
    if (onBelt) player.conveyX = onBelt.speed;
    else if (player.onGround && this.blocks.some((b) => b.kind === 'ball' && pb.x > b.s - 4 && pb.x < b.s + b.w + 4 && Math.abs(pb.h0 - b.h1) < 2)) player.conveyX = 0;

    // 水たまり（土星）：水の中は浮いてゆっくり。床の流れはかからない
    const pool = this.pools.find((p) => pb.x > p.s && pb.x < p.s + p.w);
    player.water = pool ? { top: F - pool.top } : null;
    if (pool && pb.h0 < pool.top + 2) player.conveyX = 0;
    this.inWater = !!pool && pb.h0 < pool.top + 2;

    // 炎（地球）
    for (const f of c.flames) if (this.hits(pb, f.s + 2, f.s + f.w - 2, f.h0, f.h1 - 3)) dead();

    // 鏡ゾーン（金星）：入りきると入ってきた側が閉じ、中では左右の操作が反転する
    const m = this.mirror;
    if (m) {
      if (!m.inside && pb.l > m.s + 2 && pb.r < m.s + m.w - 2) {
        m.inside = true;
        scene.cameras.main.flash(180, 200, 190, 255);
        Sound.play('dodge');
      } else if (m.inside && pb.l > m.s + m.w) m.inside = false;
      this.mirrorWall.body.enable = m.inside;
      if (m.inside) player.mirrored = !player.mirrored;
    }

    // 砂嵐（火星）：凪 → 予告（赤くなり始める）→ 横風（向かい風と追い風が交互）
    if (c.storm) {
      const { calm, warn, storm, wind } = c.storm;
      const period = calm + warn + storm;
      const el = time - this.startTime;
      const t = el % period;
      const dir = Math.floor(el / period) % 2 === 0 ? -1 : 1; // 最初は向かい風
      let k = 0;
      if (t >= calm + warn) k = 1;
      else if (t >= calm) k = (t - calm) / warn;
      this.stormK = k;
      this.stormDir = dir;
      player.windX = k === 1 ? dir * wind : 0;
      this.sandOverlay.setAlpha(k * 0.38);
    }

    // 影（火星）
    for (const p of this.phobos) {
      if (p.gone) continue;
      if (!p.active && p.x - pb.x < 560) p.active = true;
      if (p.active && !paused) p.x -= 160 * dt;
      if (p.x < pb.x - 700) p.gone = true;
      if (this.hits(pb, p.x - 9, p.x + 9, 2, 16)) dead();
    }
    for (const d of this.deimos) {
      if (!d.active && d.s - pb.x < 520 && d.s - pb.x > -100) d.active = true;
      if (d.active && !paused) d.h = Math.max(6, d.h - 46 * dt);
      if (d.h < scene.H && this.hits(pb, d.s - 9, d.s + 9, d.h - 9, d.h + 9)) dead();
    }

    // 追い風（木星）と上昇気流
    if (this.cfg.tailwind) {
      player.tailwind = { dir: 1, ...this.cfg.tailwind };
      const up = c.updrafts.find((u) => pb.x > u.s && pb.x < u.s + u.w && pb.h0 < u.top);
      player.inUpdraft = !!up;
      if (up && !paused) {
        player.body.setVelocityY(Math.max(player.body.velocity.y - 4200 * dt, -560));
        player.canGlide = true;
      }
    }
    if (c.lightning) this.updateLightning(time, pb, paused, dead);

    // 扉（木星）：↑でくぐると近道。扉の向こうから嵐の風の音がする
    if (c.door) {
      const near = !paused && player.onGround && Math.abs(pb.x - (c.door.s + 16)) < 22 && pb.h0 < 4;
      const q = scene.toScreen(c.door.s + 16, 62);
      this.doorHint.setVisible(near).setPosition(q.x, q.y).setRotation(q.rot);
      if (near && player.interactPressed()) this.useDoor(player);
    }
  }

  async useDoor(player) {
    const scene = this.scene;
    const to = this.c.door.to;
    scene.busy = true;
    player.lock();
    Sound.play('wind', { dur: 1.6 });
    Sound.play('doorOpen');
    const cam = scene.cameras.main;
    cam.fadeOut(220, 0, 0, 0);
    await scene.wait(260);
    player.body.reset(to + 16, scene.FLOOR);
    scene.viewS = to + 16;
    cam.fadeIn(300, 0, 0, 0);
    scene.showHud('扉の向こうから、嵐の風が吹きこんでくる', 1800);
    this.doorUsed = true;
    scene.busy = false;
    player.unlock();
  }

  // 雷：進む方向の少し先の、平らな床に落ちる。約1秒前に光って予告し、落ちた瞬間に床のすぐ上にいたらミス
  updateLightning(time, pb, paused, dead) {
    const L = this.c.lightning;
    const scene = this.scene;
    const c = this.c;
    if (!paused && time >= this.nextStrike && scene.magmaActive()) {
      this.nextStrike = time + L.interval[0] + Math.random() * (L.interval[1] - L.interval[0]);
      const x = pb.x + L.ahead[0] + Math.random() * (L.ahead[1] - L.ahead[0]);
      const near = (a, b, m) => x > a - m && x < b + m;
      const ok =
        !c.holes.some((h) => near(h.s, h.s + h.w, 90)) &&
        !c.updrafts.some((u) => near(u.s, u.s + u.w, 90)) &&
        !(c.door && near(c.door.s, c.door.s + 32, 80)) &&
        !near(scene.orbS, scene.orbS, 100) &&
        x < scene.L - 420 &&
        !this.strikes.some((s) => Math.abs(s.x - x) < 60);
      if (ok) {
        this.strikes.push({ x, at: time + L.warn, until: 0, state: 'warn' });
        this.flash.setAlpha(0.14);
        scene.tweens.add({ targets: this.flash, alpha: 0, duration: 260 });
      }
    }
    for (const s of this.strikes) {
      if (s.state === 'warn' && time >= s.at) {
        s.state = 'strike';
        s.until = time + L.strike;
        this.flash.setAlpha(0.4);
        scene.tweens.add({ targets: this.flash, alpha: 0, duration: 380 });
        scene.cameras.main.shake(160, 0.006);
        Sound.play('thunder');
      }
      if (s.state === 'strike') {
        if (this.hits(pb, s.x - L.width / 2, s.x + L.width / 2, 0, L.height)) dead();
        if (time >= s.until) s.state = 'done';
      }
    }
    this.strikes = this.strikes.filter((s) => s.state !== 'done');
  }

  // ---------- 描く ----------
  drawInterior(g, time) {
    const scene = this.scene;
    // 月（地球）：天井の割れ目の向こうを、白い球が一瞬通り過ぎる
    const moon = this.c.moon;
    if (moon) {
      const d = scene.viewS - (moon.s - 400);
      if (d > 0 && d < 900) {
        const q = scene.toScreen(moon.s - 300 + d * 1.6, scene.H + 140);
        g.fillStyle(0xe8e6dc, 1).fillCircle(q.x, q.y, 34);
        g.fillStyle(0xf8f6ee, 1).fillCircle(q.x - 6, q.y - 8, 22);
        g.fillStyle(0xcfccc0, 1).fillCircle(q.x + 10, q.y + 8, 6).fillCircle(q.x - 12, q.y + 12, 4);
      }
    }
  }

  drawBack(g, time) {
    const scene = this.scene;
    const c = this.c;
    // 床の上の固い物
    for (const b of this.blocks) this.drawBlock(g, b, time);
    // 水たまり（土星）：くぼみ（水は手前に描く）
    for (const p of this.pools) {
      scene.sector(g, p.s, p.s + p.w, -p.depth, 0, 0x101820);
      scene.sector(g, p.s, p.s + p.w, -p.depth - 32, -p.depth, scene.colors.frameB);
    }
    // 鉄球（水面で揺れる）
    c.balls.forEach((b, i) => {
      const pool = this.pools.find((p) => b.s >= p.s && b.s < p.s + p.w);
      const q = scene.toScreen(b.s, pool.top - 8 + Math.sin(time / 600 + i * 1.7) * 1.5);
      this.ballImgs[i].setPosition(q.x, q.y).setRotation(q.rot).setVisible(true).setDisplaySize(26, 26);
    });
    // 上昇気流（木星）：探索の部屋と同じ竜巻の漏斗（Tornado.js。mars-tornado.md）。効く範囲（s〜s+w、床から top）は前の光る柱のまま。
    // 竜巻は前への距離 s を横、−高さを縦にして描き、四角を輪の曲がった座標（quad）に置きかえる。映っていない竜巻は描かない
    for (const u of c.updrafts) {
      if (!u.tornado) u.tornado = new Tornado(scene, { x0: u.s, x1: u.s + u.w, top: -u.top, ground: 0 }, { graphics: false, dir: scene.sign });
      const q = scene.toScreen(u.s + u.w / 2, 0);
      if (Math.abs(q.a) > scene.win + (u.w * 1.5) / scene.R) continue;
      u.tornado.draw(time, null, (x, y, w, h, color, alpha) => scene.quad(g, x, x + w, -(y + h), -y, color, alpha));
    }
    // 扉（木星）：探索で閉ざされていた扉と同じ見た目。逃走中は開いていて、奥に嵐が見える
    if (c.door) {
      const s0 = c.door.s;
      scene.quad(g, s0 - 4, s0 + 36, 0, 46, 0x3a2a1a);
      scene.quad(g, s0, s0 + 32, 0, 42, 0x120a06);
      for (let k = 0; k < 3; k++) {
        const hh = 8 + k * 11 + Math.sin(time / 90 + k) * 2;
        scene.quad(g, s0 + 3 + ((time / 4 + k * 9) % 22), s0 + 9 + ((time / 4 + k * 9) % 22), hh, hh + 2, 0xf8e8c8, 0.6);
      }
      scene.quad(g, s0 + 32, s0 + 42, 0, 42, 0x7a6a58); // 開いた扉の板
      scene.quad(g, s0 + 34, s0 + 40, 18, 21, 0x2a1a10);
    }
    // 雷の予告（床が光り、空から細い光）と、落ちた稲妻
    for (const s of this.strikes) {
      if (s.state === 'warn') {
        const k = 0.5 + 0.5 * Math.sin(time / 50);
        scene.quad(g, s.x - 24, s.x + 24, 0, 5, 0xfff2a0, 0.4 + 0.5 * k);
        scene.quad(g, s.x - 1.5, s.x + 1.5, 0, scene.H, 0xfff6d0, 0.25);
      } else if (s.state === 'strike') {
        let x = s.x;
        for (let h = scene.H; h > 0; h -= 30) {
          const nx = h - 30 <= 0 ? s.x : s.x + (Math.random() - 0.5) * 30;
          const a = scene.toScreen(x, h);
          const b = scene.toScreen(nx, Math.max(0, h - 30));
          g.lineStyle(5, 0xfffbe8, 1).lineBetween(a.x, a.y, b.x, b.y);
          x = nx;
        }
        scene.quad(g, s.x - 28, s.x + 28, 0, 14, 0xfff6c0, 0.9);
      }
    }
    // 影（火星）
    for (const p of this.phobos) {
      const q = scene.toScreen(p.x, 9);
      p.img.setVisible(!p.gone && p.active).setPosition(q.x, q.y).setRotation(q.rot).setFlipX(scene.sign < 0);
    }
    for (const d of this.deimos) {
      const q = scene.toScreen(d.s, d.h);
      d.img.setVisible(d.active && d.h < scene.H + 20).setPosition(q.x, q.y).setRotation(q.rot).setAlpha(d.h > scene.H - 10 ? 0.5 : 0.9);
    }
    // 鏡ゾーンの中はうっすら薄紫
    if (this.mirror) scene.sector(g, this.mirror.s, this.mirror.s + this.mirror.w, 0, scene.H, 0xb8a8ff, 0.12);
  }

  drawBlock(g, b, time) {
    const scene = this.scene;
    const q = (s0, s1, h0, h1, col, a = 1) => scene.quad(g, s0, s1, h0, h1, col, a);
    const { w, h0, h1 } = b;
    // 手下が湧き出す予告（地球）：家具がガタガタ揺れる
    const s = b.s + (b.shakeUntil > time ? Math.sin(time / 22) * 3 : 0);
    switch (b.kind) {
      case 'sofa':
        q(s, s + w, 0, h1, 0x8c3b4a);
        q(s, s + 10, 0, h1 + 10, 0xa84d5d);
        q(s + w - 10, s + w, 0, h1 + 4, 0xa84d5d);
        q(s + 2, s + w - 2, h1 - 4, h1, 0x5a2030); // 焦げ
        break;
      case 'shelf': {
        q(s, s + w, 0, h1, 0x6e4626);
        const books = [0xc84a3a, 0x3a7ac8, 0xe0c050, 0x3aa05a];
        for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) q(s + 3 + k * 6.5, s + 8 + k * 6.5, 3 + r * 12, 12 + r * 12, books[(k + r) % 4]);
        break;
      }
      case 'table':
        q(s, s + w, h1 - 6, h1, 0xa87244);
        q(s + 4, s + 10, 0, h1 - 6, 0x6e4626);
        q(s + w - 10, s + w - 4, 0, h1 - 6, 0x6e4626);
        break;
      case 'mirror':
        q(s, s + w, 0, h1, 0xb8bccc);
        q(s + 3, s + w - 3, 4, h1 - 6, 0xa8a0d0);
        q(s, s + w, h1 - 3, h1, 0xe8c860);
        break;
      case 'belt': {
        q(s, s + w, h0, h1, 0xd8c890);
        q(s, s + w, h1 - 2, h1, 0xf4ecc8);
        const off = (time / 1000) * (b.speed ?? 85);
        for (let x = s + (off % 32); x < s + w - 8; x += 32) q(x, x + 10, h1 - 5, h1 - 3, 0xfff8e0, 0.9);
        break;
      }
      case 'ball':
        break; // 鉄球は画像で描く
      default:
        q(s, s + w, h0, h1, scene.colors.rock);
        q(s, s + w, h1 - 3, h1, scene.colors.frameA);
        q(s + 4, s + w - 4, h1 * 0.4, h1 * 0.4 + 2, scene.colors.rockLine);
    }
  }

  drawMid(g, time) {
    const scene = this.scene;
    // 明と暗（水星）：暗いあいだは床（と穴）が見えない。当たり判定は残る。暗くなる前にちらつく
    const dk = this.c.dark;
    if (dk) {
      const t = (time - this.startTime) % (dk.light + dk.warn + dk.dark);
      let k = 0;
      if (t >= dk.light + dk.warn) k = 1;
      else if (t >= dk.light) k = Math.floor((t - dk.light) / 90) % 2 === 0 ? 0.7 : 0;
      this.darkK = k;
      if (k > 0) {
        g.fillStyle(0x000000, 0.62 * k).fillRect(-700, -700, 2400, 2000);
        scene.sector(g, scene.viewS - Math.PI * scene.R, scene.viewS + Math.PI * scene.R, -60, 2, 0x07070a, k);
      }
    }
  }

  drawFront(g, time) {
    const scene = this.scene;
    const c = this.c;
    // 炎（地球）：ゆらめく三角
    for (const f of c.flames) {
      const n = Math.max(1, Math.round(f.w / 12));
      for (let k = 0; k < n; k++) {
        const s0 = f.s + (k * f.w) / n;
        const s1 = s0 + f.w / n;
        const top = f.h1 + Math.sin(time / 70 + k * 1.9 + f.s) * 3;
        const a = scene.toScreen(s0, f.h0);
        const b = scene.toScreen(s1, f.h0);
        const tip = scene.toScreen((s0 + s1) / 2 + Math.sin(time / 110 + k) * 2, top);
        g.fillStyle(FIRE[k % 2], 0.95).fillTriangle(a.x, a.y, b.x, b.y, tip.x, tip.y);
        const tip2 = scene.toScreen((s0 + s1) / 2, f.h0 + (top - f.h0) * 0.55);
        g.fillStyle(FIRE[2], 0.9).fillTriangle(a.x + (b.x - a.x) * 0.25, a.y + (b.y - a.y) * 0.25, a.x + (b.x - a.x) * 0.75, a.y + (b.y - a.y) * 0.75, tip2.x, tip2.y);
      }
    }
    // 水（土星）：プレイヤーより手前に半透明で
    for (const p of this.pools) {
      scene.sector(g, p.s, p.s + p.w, -p.depth, p.top, 0x3a78c8, 0.45);
      scene.sector(g, p.s, p.s + p.w, p.top - 2, p.top, 0xc8e4ff, 0.8);
    }
    // 風の筋（火星の砂嵐・木星の追い風）。前へ（または嵐の向きへ）流れる
    if (this.streakG) {
      const sg = this.streakG;
      sg.clear();
      let dir;
      let alpha;
      let speed;
      if (c.storm) {
        dir = this.stormDir * scene.sign;
        alpha = (this.stormK ?? 0) * 0.7;
        speed = 500 + 700 * (this.stormK ?? 0);
      } else {
        dir = scene.sign;
        alpha = 0.5;
        speed = 900;
      }
      const dt = scene.game.loop.delta / 1000;
      for (const st of this.streaks) {
        st.x += dir * speed * dt * (0.6 + st.len / 60);
        if (st.x > 1200) st.x = -240;
        if (st.x < -240) st.x = 1200;
        if (alpha > 0.01) sg.fillStyle(this.streakColor, alpha).fillRect(st.x, st.y, st.len, 2);
      }
    }
    // 霧（金星）：プレイヤーのまわりだけ見える。霧の上に鏡の縁（遠くからでも見える）と、迫るマグマの赤い光
    if (this.fog) {
      const p = scene.toScreen(scene.player.x, scene.FLOOR - scene.player.y + 14);
      this.fog.setPosition(p.x, p.y);
      const t = this.fogTop;
      t.clear();
      if (this.mirror) {
        for (const s of [this.mirror.s, this.mirror.s + this.mirror.w]) {
          const a = scene.toScreen(s, 0);
          const b = scene.toScreen(s, scene.H);
          t.lineStyle(6, 0xe8c860, 0.95).lineBetween(a.x, a.y, b.x, b.y);
          t.lineStyle(2, 0xfff0b0, 0.9).lineBetween(a.x, a.y, b.x, b.y);
          const m = scene.toScreen(s, scene.H * 0.5);
          t.fillStyle(0xe8c860, 1).fillCircle(m.x, m.y, 9);
          t.fillStyle(0x5a3a8a, 1).fillTriangle(m.x - 5, m.y, m.x - 1, m.y - 4, m.x - 1, m.y + 4).fillTriangle(m.x + 5, m.y, m.x + 1, m.y - 4, m.x + 1, m.y + 4);
        }
      }
      // マグマの赤い光（スタートの瞬間から、霧の向こうに見える）
      for (let k = 0; k < 5; k++) scene.sector(t, scene.magma - 80, scene.magma + k * 30, 0, scene.H, 0xff3a10, 0.09);
    }
  }

  reset() {
    for (const p of this.phobos) {
      p.x = p.s;
      p.active = false;
      p.gone = false;
    }
    for (const d of this.deimos) {
      d.h = this.cfg.ceiling + 30;
      d.active = false;
    }
    if (this.mirror) {
      this.mirror.inside = false;
      this.mirrorWall.body.enable = false;
    }
    this.strikes = [];
    this.nextStrike = this.scene.time.now + 2500;
  }

  destroy() {
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
  }
}

// 霧のテクスチャ：画面の2倍の大きさの黄色い霧に、真ん中だけ円い穴（ふちはぼかす）
function ensureFog(scene, radius) {
  const key = `wheel-fog-${radius}`;
  if (scene.textures.exists(key)) return key;
  const w = 2000;
  const h = 1400;
  const tex = scene.textures.createCanvas(key, w, h);
  const ctx = tex.getContext();
  ctx.fillStyle = 'rgba(214,188,92,1)';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-out';
  const gr = ctx.createRadialGradient(w / 2, h / 2, radius * 0.7, w / 2, h / 2, radius * 1.35);
  gr.addColorStop(0, 'rgba(0,0,0,1)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();
  tex.refresh();
  return key;
}
