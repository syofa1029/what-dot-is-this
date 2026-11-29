// 傾いた部屋（天王星）の仕掛け（DESIGN.md「天王星」）。横倒しの部屋（自転軸が倒れている）を遊びにする。
//   crossWinds  横向きの風の流れ：縦穴の何か所かの高さに、横へ吹く風のゾーン（左右交互）。空中にいるときだけ押される
//               （足場の上に立っていれば流されない）。見た目は横に流れる細い光の筋、ゾーンの上と下のふちに流れる向きの矢印
//   spinners    回る足場：棒が中心を軸にゆっくり逆回り（反時計回り）に回り、両端の板に乗ると運ばれる（月と同じ一方通行の足場）
//   ice         落ちてくる氷塊：画面の上のふちの、落ちる場所が0.6秒光ってから落ちる。当たると攻撃（弾かれる）。
//               足場の上に落ちると割れずに数秒だけ残り、乗れる足場になる（登るときの近道）
//   gravityBands 重力の帯：青く光る帯。中に入ると矢印の向きへ「落ちる」（side：横へ運ばれる、up：上へ浮かぶ）。
//               プレイヤーの絵も向きに合わせて回す（画面は回さない）。帯の中の動きは Player.js（player.band）
//   sleet       横向きに降る氷の粒：横向きの帯と横向きの風の中を、流れる向きへ飛ぶ。当たると押される（攻撃ではない）
//   ice（タイル）メタンの氷の床：足元が氷のタイルなら player.onIce（Player.js で滑る）
//   tiltDecor   横倒しの家具の模様（倒れた本棚、斜めの額縁、横向きの扉・時計・看板）。背景に埋め込む
// 座標は「円の左上 = (0,0)」のタイル座標（toWorld）。
import { TILE } from '../config/planets.js';
import { T } from '../systems/CircleMap.js';
import { Moon } from './Moon.js';
import { Sound } from '../systems/Sound.js';
import { dust, sparkle } from '../systems/Feel.js';

const ICE_W = 20;
const ICE_H = 26;

function ensureTextures(scene) {
  if (scene.textures.exists('spin-pad')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x4cb0aa).fillRect(0, 2, 40, 8);
  g.fillStyle(0x9ff0ea).fillRect(0, 2, 40, 2);
  g.fillStyle(0x2a7a76).fillRect(0, 9, 40, 1);
  g.generateTexture('spin-pad', 40, 12);
  g.clear();
  g.fillStyle(0xcff4ff, 0.95).fillRect(0, 0, ICE_W, ICE_H);
  g.fillStyle(0xffffff, 0.9).fillRect(2, 2, 5, ICE_H - 6);
  g.lineStyle(1, 0x7ac8e0, 1).strokeRect(0.5, 0.5, ICE_W - 1, ICE_H - 1);
  g.lineBetween(12, 4, 15, 14).lineBetween(15, 14, 11, 22);
  g.generateTexture('ice-block', ICE_W, ICE_H);
  g.destroy();
}

export class TiltedRoom {
  constructor(scene, { stage, toWorld, layer, player, onHit, isPaused, objects, colliders, explore }) {
    this.scene = scene;
    this.layer = layer;
    this.player = player;
    this.onHit = onHit;
    this.isPaused = isPaused;
    this.objects = objects;
    this.colliders = colliders;
    ensureTextures(scene);
    if (stage.tiltDecor) this.drawDecor(stage.tiltDecor, toWorld);
    if (!explore) return; // 逃走パートでは模様だけ
    this.setupWinds(stage.crossWinds ?? [], toWorld);
    this.setupBands(stage.gravityBands ?? [], toWorld);
    this.sleet = stage.sleet ? { ...stage.sleet, next: 0, grains: [] } : null;
    this.spinners = (stage.spinners ?? []).map((sp) => this.makeSpinner(sp, toWorld, player));
    this.ice = stage.ice ? { ...stage.ice, next: scene.time.now + 3000, falling: [], landed: [] } : null;
  }

  // ---------- 横向きの風 ----------
  setupWinds(list, toWorld) {
    const scene = this.scene;
    this.winds = list.map((w) => {
      const [x0, top] = toWorld(w.colFrom, w.from);
      const [x1, bottom] = toWorld(w.colTo + 1, w.to + 1);
      const g = scene.add.graphics().setDepth(-0.6);
      g.fillStyle(0xbff8f0, 0.05).fillRect(x0, top, x1 - x0, bottom - top);
      // ゾーンの上と下のふちに、流れる向きの矢印の模様（予告）
      g.lineStyle(2, 0xbff8f0, 0.55);
      for (let x = x0 + 12; x < x1 - 12; x += 28) {
        for (const y of [top + 6, bottom - 6]) {
          const d = w.dir * 5;
          g.lineBetween(x - d, y - 5, x + d, y).lineBetween(x + d, y, x - d, y + 5);
        }
      }
      const streaks = Array.from({ length: Math.round(((bottom - top) * (x1 - x0)) / 9000) }, () =>
        scene.add
          .rectangle(x0 + Math.random() * (x1 - x0), top + 10 + Math.random() * (bottom - top - 20), 16 + Math.random() * 30, 1.5, 0xdffcf8, 0.5)
          .setDepth(-0.5),
      );
      this.objects.push(g, ...streaks);
      return { ...w, x0, x1, top, bottom, streaks };
    });
  }

  // ---------- 重力の帯 ----------
  // 帯は青く光り、中に矢印（入る前に、どちらへ落ちるか分かる）。矢印はゆっくり流れる
  setupBands(list, toWorld) {
    const scene = this.scene;
    this.bands = list.map((b) => {
      const [x0, top] = toWorld(b.colFrom, b.from);
      const [x1, bottom] = toWorld(b.colTo + 1, b.to + 1);
      const g = scene.add.graphics().setDepth(-0.55);
      g.fillStyle(0x58a8ff, 0.13).fillRect(x0, top, x1 - x0, bottom - top);
      g.lineStyle(2, 0x9ad4ff, 0.7).strokeRect(x0 + 1, top + 1, x1 - x0 - 2, bottom - top - 2);
      g.lineStyle(6, 0x58a8ff, 0.15).strokeRect(x0 - 2, top - 2, x1 - x0 + 4, bottom - top + 4);
      const arrows = scene.add.graphics().setDepth(-0.5);
      this.objects.push(g, arrows);
      return { ...b, x0, x1, top, bottom, arrows, off: 0 };
    });
  }

  drawBandArrows(b, dt) {
    const g = b.arrows;
    g.clear();
    const side = b.kind === 'side';
    const step = 40;
    b.off = (b.off + dt * 30) % step;
    g.lineStyle(3, 0xd8f0ff, 0.75);
    if (side) {
      const cy = (b.top + b.bottom) / 2;
      for (let x = b.x0 + 14 + (b.dir > 0 ? b.off : step - b.off); x < b.x1 - 10; x += step) {
        const d = b.dir * 7;
        for (const y of [cy - 30, cy + 30].filter((yy) => yy > b.top + 10 && yy < b.bottom - 10).concat([cy])) g.lineBetween(x - d, y - 7, x + d, y).lineBetween(x + d, y, x - d, y + 7);
      }
    } else {
      const cx = (b.x0 + b.x1) / 2;
      for (let y = b.bottom - 14 - b.off; y > b.top + 10; y -= step) g.lineBetween(cx - 8, y + 7, cx, y).lineBetween(cx, y, cx + 8, y + 7);
    }
  }

  // プレイヤーがどの帯の中か（体の真ん中で見る。scripts/check-maps.mjs と同じ）
  bandAt(player) {
    const y = player.body.bottom - 13;
    return this.bands.find((b) => y >= b.top && y < b.bottom && player.x >= b.x0 && player.x < b.x1) ?? null;
  }

  updateBands(time, delta, player, paused) {
    const dt = delta / 1000;
    for (const b of this.bands) this.drawBandArrows(b, dt);
    const b = paused ? null : this.bandAt(player);
    if (b && !player.band) Sound.play('wind', { dur: 0.6 });
    player.band = b ? { kind: b.kind, dir: b.dir ?? 0, speed: b.speed } : null;
    // 絵の向き：横の帯では横倒し、上の帯では逆さま（ゆっくり回す。弾かれて回っているときはさわらない）
    const target = !b ? 0 : b.kind === 'side' ? b.dir * 90 : 180;
    if (!this.scene.tweens.isTweening(player)) {
      const d = target - player.angle;
      player.angle = Math.abs(d) < 2 ? target : player.angle + d * Math.min(1, dt * 10);
    }
  }

  // ---------- 横向きに降る氷の粒 ----------
  // 横向きの帯と横向きの風の中で、プレイヤーの近くに、流れる向きへ飛ぶ粒を出す。横向きの帯の中では、雨のように見える
  updateSleet(time, delta, player, paused) {
    const S = this.sleet;
    const scene = this.scene;
    const dt = delta / 1000;
    const zones = [...this.bands.filter((b) => b.kind === 'side'), ...(this.winds ?? [])];
    if (!paused && time > S.next) {
      S.next = time + S.every * (0.6 + Math.random() * 0.8);
      // プレイヤーに近いゾーン（上下 260px 以内）から
      const z = zones.find((zz) => player.y > zz.top - 260 && player.y < zz.bottom + 260 && player.x > zz.x0 - 200 && player.x < zz.x1 + 200);
      if (z) {
        const y = z.top + 6 + Math.random() * (z.bottom - z.top - 12);
        const x = z.dir > 0 ? z.x0 : z.x1;
        const g = scene.add.rectangle(x, y, 10, 3, 0xe8fbff, 0.9).setDepth(9.5).setAngle(z.dir > 0 ? 8 : -8);
        this.objects.push(g);
        S.grains.push({ g, dir: z.dir, x0: z.x0, x1: z.x1, hit: false });
      }
    }
    for (const gr of S.grains) {
      if (paused) continue;
      gr.g.x += gr.dir * S.speed * dt;
      const b = player.body;
      if (!gr.hit && Math.abs(gr.g.x - player.x) < 10 && gr.g.y > b.top && gr.g.y < b.bottom) {
        // 当たった：押される（攻撃ではないので数えない）
        gr.hit = true;
        player.knock(gr.dir * S.push, -60, 140);
        sparkle(scene, gr.g.x, gr.g.y, { count: 4, color: 0xe8fbff, depth: 9.6 });
        Sound.play('iceFall');
        gr.done = true;
      }
      if (gr.g.x < gr.x0 - 4 || gr.g.x > gr.x1 + 4) gr.done = true;
      if (gr.done) gr.g.destroy();
    }
    S.grains = S.grains.filter((gr) => !gr.done);
  }

  // ---------- 回る足場 ----------
  makeSpinner(sp, toWorld, player) {
    const scene = this.scene;
    const [cx, cy] = toWorld(sp.col, sp.row);
    const radius = sp.radius * TILE;
    const rod = scene.add.graphics({ x: cx, y: cy }).setDepth(7.5);
    rod.fillStyle(0x2a5a58, 1).fillRect(-radius, -2, radius * 2, 4);
    rod.fillStyle(0x9ff0ea, 1).fillCircle(0, 0, 5);
    rod.fillStyle(0x2a5a58, 1).fillCircle(0, 0, 2);
    this.objects.push(rod);
    // 棒の両端の板（逆回り＝反時計回り。天王星も逆向きに自転している）
    const pads = [0, Math.PI].map((a) => {
      const m = new Moon(scene, { cx, cy, radius, period: sp.period, startAngle: a + (sp.phase ?? 0), clockwise: false, texture: 'spin-pad', body: { w: 40, h: 8, ox: 0, oy: 2 } });
      this.colliders.push(m.addRider(player));
      return m;
    });
    return { rod, pads };
  }

  // ---------- 落ちてくる氷塊 ----------
  updateIce(time, delta, player, paused) {
    const I = this.ice;
    const scene = this.scene;
    const cam = scene.cameras.main;
    const dt = delta / 1000;
    if (!paused && time > I.next) {
      I.next = time + I.interval[0] + Math.random() * (I.interval[1] - I.interval[0]);
      // プレイヤーの近く（左右に少しずらす）。画面の上のふちが0.6秒光ってから落ちる
      const x = player.x + (Math.random() - 0.5) * 2 * I.spread;
      const warn = scene.add.rectangle(x, cam.worldView.top, ICE_W + 10, 18, 0xcff4ff, 0.75).setOrigin(0.5, 0).setDepth(9.5);
      scene.tweens.add({ targets: warn, alpha: { from: 0.25, to: 0.9 }, duration: 100, yoyo: true, repeat: -1 });
      this.objects.push(warn);
      I.falling.push({ x, warn, at: time + I.warn, sprite: null, vy: 0 });
    }
    for (const f of I.falling) {
      if (!f.sprite) {
        f.warn.y = cam.worldView.top;
        if (time < f.at) continue;
        scene.tweens.killTweensOf(f.warn);
        f.warn.destroy();
        f.sprite = scene.add.image(f.x, cam.worldView.top - ICE_H, 'ice-block').setDepth(9);
        this.objects.push(f.sprite);
        Sound.play('iceFall');
        continue;
      }
      if (paused) continue;
      f.vy = Math.min(I.speed, f.vy + 1400 * dt);
      f.sprite.y += f.vy * dt;
      const s = f.sprite;
      const bottom = s.y + ICE_H / 2;
      // プレイヤーに当たった
      const b = player.body;
      if (b.right > s.x - ICE_W / 2 && b.left < s.x + ICE_W / 2 && b.bottom > s.y - ICE_H / 2 && b.top < bottom) {
        this.onHit(s.x);
        this.shatter(s);
        f.done = true;
        continue;
      }
      // 足場の上に落ちた：数秒だけ乗れる足場になる
      const tile = this.layer.getTileAtWorldXY(s.x, bottom);
      if (tile?.collides) {
        const top = this.layer.y + tile.pixelY;
        s.y = top - ICE_H / 2;
        this.land(s, time);
        f.done = true;
        continue;
      }
      if (s.y > cam.worldView.bottom + 300) {
        s.destroy();
        f.done = true;
      }
    }
    I.falling = I.falling.filter((f) => !f.done);
    for (const l of I.landed) {
      if (l.done || time < l.until) continue;
      l.done = true;
      l.collider.destroy();
      this.shatter(l.sprite);
      l.zone.destroy();
    }
    I.landed = I.landed.filter((l) => !l.done);
  }

  land(s, time) {
    const scene = this.scene;
    Sound.play('land');
    dust(scene, s.x, s.y + ICE_H / 2, { count: 4, depth: 9 });
    const zone = scene.add.zone(s.x, s.y, ICE_W, ICE_H);
    scene.physics.add.existing(zone, true);
    const p = this.player;
    // 上からだけ乗れる（横や下からは押し出さない）
    const collider = scene.physics.add.collider(p, zone, null, () => p.body.velocity.y >= 0 && p.body.prev.y + p.body.height <= zone.body.top + 6);
    const l = { sprite: s, zone, collider, until: time + this.ice.stay };
    // 消える少し前に、ちかちかする
    scene.tweens.add({ targets: s, alpha: 0.4, duration: 120, yoyo: true, repeat: 5, delay: this.ice.stay - 1400 });
    this.ice.landed.push(l);
  }

  shatter(s) {
    sparkle(this.scene, s.x, s.y, { count: 8, color: 0xdff8ff, depth: 9 });
    this.scene.tweens.killTweensOf(s);
    s.destroy();
  }

  // ---------- 横倒しの家具の模様 ----------
  drawDecor(list, toWorld) {
    const scene = this.scene;
    for (const d of list) {
      const [x, y] = toWorld(d.col, d.row);
      const g = scene.add.graphics({ x, y }).setDepth(-4).setAngle(d.angle ?? 90).setAlpha(0.55);
      drawFurniture(g, d.kind);
      this.objects.push(g);
    }
  }

  update(time, delta, player, paused) {
    // 横向きの風：空中にいるときだけ押される
    let wind = 0;
    for (const w of this.winds ?? []) {
      const inside = player.y - 13 > w.top && player.y - 13 < w.bottom && player.x > w.x0 && player.x < w.x1;
      if (inside && !player.body.blocked.down) wind = w.dir * w.speed;
      for (const s of w.streaks) {
        s.x += w.dir * (w.speed * 3 + s.width * 4) * (delta / 1000);
        if (w.dir > 0 && s.x > w.x1) s.x = w.x0;
        if (w.dir < 0 && s.x < w.x0) s.x = w.x1;
      }
    }
    if (this.winds?.length) player.windX = paused ? 0 : wind;
    for (const sp of this.spinners ?? []) {
      for (const m of sp.pads) m.update(time, delta, player);
      sp.rod.rotation = sp.pads[0].angle;
    }
    if (this.ice) this.updateIce(time, delta, player, paused);
    if (this.bands?.length) this.updateBands(time, delta, player, paused);
    if (this.sleet) this.updateSleet(time, delta, player, paused);
    // メタンの氷の床：足元のタイルが氷なら滑る
    const t = this.layer.getTileAtWorldXY(player.x, player.body.bottom + 4);
    player.onIce = !!t && t.index === T.ICE && player.body.blocked.down;
  }

  // ミスのあと：落ちている氷・氷の粒を消す
  reset() {
    for (const gr of this.sleet?.grains ?? []) gr.g.destroy();
    if (this.sleet) this.sleet.grains = [];
    if (this.player) {
      this.player.band = null;
      this.player.onIce = false;
    }
    if (!this.ice) return;
    for (const f of this.ice.falling) {
      f.warn?.destroy();
      f.sprite?.destroy();
    }
    this.ice.falling = [];
    this.ice.next = this.scene.time.now + 2500;
  }

  destroy() {
    if (this.player) this.player.angle = 0;
    for (const sp of this.spinners ?? []) sp.pads.forEach((m) => m.destroy());
    for (const l of this.ice?.landed ?? []) {
      l.collider.destroy();
      l.zone.destroy();
      l.sprite.destroy();
    }
    this.reset();
  }
}

// 横倒しの家具（角度は呼び出し側。原点のまわりに描く）
function drawFurniture(g, kind) {
  if (kind === 'bookshelf') {
    g.fillStyle(0x5a3a22).fillRect(-18, -34, 36, 68);
    for (let i = 0; i < 4; i++) {
      g.fillStyle(0x3a2414).fillRect(-16, -32 + i * 17, 32, 2);
      for (let k = 0; k < 6; k++) g.fillStyle([0xa83a2a, 0x2a6aa8, 0xc8a040, 0x4a8a4a][(i + k) % 4]).fillRect(-14 + k * 5, -29 + i * 17, 4, 12);
    }
  } else if (kind === 'frame') {
    g.fillStyle(0xb88a40).fillRect(-14, -11, 28, 22);
    g.fillStyle(0x6a8ab8).fillRect(-10, -7, 20, 14);
    g.fillStyle(0x4a7a4a).fillTriangle(-10, 7, 0, -2, 10, 7);
  } else if (kind === 'door') {
    g.fillStyle(0x6a4a30).fillRect(-12, -24, 24, 48);
    g.fillStyle(0x8a6a48).fillRect(-9, -21, 18, 18).fillRect(-9, 1, 18, 18);
    g.fillStyle(0xd8c070).fillCircle(7, 2, 2);
  } else if (kind === 'clock') {
    g.fillStyle(0x3a3020).fillCircle(0, 0, 13);
    g.fillStyle(0xefe6c8).fillCircle(0, 0, 10);
    g.fillStyle(0x2a2010).fillRect(-1, -8, 2, 8).fillRect(-1, -1, 6, 2);
  } else if (kind === 'sign') {
    g.fillStyle(0x4a4038).fillRect(-1, 0, 3, 30);
    g.fillStyle(0x2a6a66).fillRect(-20, -12, 40, 14);
    g.fillStyle(0xbff8f0).fillRect(-16, -8, 10, 2).fillRect(-3, -8, 16, 2).fillRect(-16, -4, 24, 2); // 文字のような線（読めない）
  } else {
    // 'lamp'：横倒しのスタンド
    g.fillStyle(0x4a4038).fillRect(-1, -20, 3, 30).fillRect(-7, 9, 15, 3);
    g.fillStyle(0xe8d8a0).fillTriangle(-9, -20, 10, -20, 0, -32);
  }
}
