import { Sound } from '../systems/Sound.js';
import { Music } from '../systems/Music.js';

// 逃走パートの回し車で、ボスが召喚する手下とボスの腕（DESIGN.md「逃走パートのボス（感情の高まり）」）。
// 座標は WheelFeatures と同じ：コースの位置 s（前への距離 px）と、床からの高さ h（px、上が正）。
// どの手下・攻撃にも予告があり、必ずよける道がある。当たったら scene.hurt()（死なない。チャレンジはライフの数だけ受けると死亡）。
//
//   火の小鬼（imp）      炎をまとった小さな人影。前から走ってきて、すれ違うと向きを変えて追ってくる。跳び越えるか、踏むと消える
//                        予告：家具がガタガタ揺れる（地球）／床から炎が噴き上がる（0.7秒）
//   火の玉の群れ（swarm） 3〜5個の火の玉が、波打ちながら前から飛んでくる。低い群れ（跳び越える）と高い群れ（立ったままくぐる）
//                        予告：飛んでくる高さの帯が、前のほうで赤く光る（1秒。霧の上にも描く）
//   マグマ人（golem）    溶岩の中から這い出して、歩いて追ってくる。踏めない
//                        予告：溶岩の穴がぼこぼこ泡立って明るくなる（0.9秒）
//   ボスの腕（arm）      天井の割れ目から黒い腕が伸びて、床を叩く。狙うのはプレイヤーが今いる場所（走り続ければよけられる）
//                        予告：割れ目が赤く光る（0.6秒）。水たまり（土星）の中には届かず、水の上に湯気が上がる
//   偽物の影（ghost）    金星の鏡ゾーンの中に、プレイヤーの偽物の影が映り、0.7秒遅れて同じ動きで追ってくる
//   豪雨（rain）         木星の中盤：雷鳴と一緒に嵐の豪雨。手下は湯気を上げて消え、マグマが少し後ろに下がる。それ以降、手下は出ない
const IMP_H = 22;
const IMP_RUN = 150; // 前から走ってくる速さ
const IMP_CHASE = 112; // すれ違ったあと、後ろから追う速さ（ふつうに走れば追いつかれない）
const SWARM_SPEED = 210;
const GHOST_DELAY = 700;
const ARM_W = 34;
const ARM = { warn: 600, down: 130, stay: 300, up: 320 };

// 星ごとの手下（位置は L に対する割合 f。プレイヤーが s = f × L を越えたら出る）
//   imps：{ f, from: 'furniture' | 'floor', ahead }、swarms：{ f, band: 'low' | 'high', n }、golems：{ hole }（f の先の穴）
//   arms：{ every: [最短, 最長] }、ghost、rain：{ f }、magmaGolems：後ろのマグマからも這い出す、glitch：狂乱の画面の乱れ
const PLAN = {
  mercury: {},
  venus: { ghost: true, swarms: [{ f: 0.64, band: 'low', n: 4 }] },
  earth: { imps: [{ furniture: 1 }, { furniture: 3 }, { furniture: 4 }] },
  mars: { imps: [{ f: 0.3, ahead: 380 }, { f: 0.7, ahead: 380 }], shadows: true },
  // 木星：前半は手下がいちばん多い。火の玉の群れは、上昇気流と溶岩の谷（f 0.29〜0.38）から離して出す。f 0.36 で豪雨
  jupiter: {
    imps: [{ f: 0.06, ahead: 520 }, { f: 0.24, ahead: 520 }],
    swarms: [{ f: 0.13, band: 'low', n: 4 }, { f: 0.17, band: 'high', n: 5 }],
    golems: [{ f: 0.05 }],
    magmaGolems: true,
    rain: { f: 0.36 },
  },
  saturn: { arms: { every: [1500, 2300] } },
  // 天王星：ボスの腕・火の玉の群れ・マグマが同時に来る。手下は出ない（ボス本体が全部やる）。ときどき画面が乱れる
  uranus: { arms: { every: [2100, 3000] }, swarms: [{ f: 0.2, band: 'high', n: 4 }, { f: 0.42, band: 'low', n: 4 }, { f: 0.68, band: 'high', n: 5 }], glitch: true },
};

export class WheelMinions {
  constructor(scene, id) {
    this.scene = scene;
    this.id = id;
    this.plan = PLAN[id] ?? {};
    this.g = scene.add.graphics().setDepth(19); // 手下（プレイヤーのすぐ奥）
    this.top = scene.add.graphics().setDepth(37); // 予告（霧の上にも見える）
    this.objects = [this.g, this.top];
    if (this.plan.ghost) {
      this.ghostImg = scene.add.image(0, 0, 'player').setOrigin(0.5, 1).setDepth(19).setTintFill(0x2a1a4a).setAlpha(0).setVisible(false);
      this.objects.push(this.ghostImg);
    }
    if (this.plan.rain) {
      this.rainG = scene.add.graphics().setDepth(38);
      this.objects.push(this.rainG);
      this.drops = Array.from({ length: 140 }, () => ({ x: Math.random() * 1400 - 220, y: Math.random() * 1100 - 280, v: 900 + Math.random() * 500 }));
    }
    this.reset();
  }

  reset() {
    this.imps = [];
    this.swarms = [];
    this.golems = [];
    this.arms = [];
    this.steams = [];
    this.history = [];
    this.fired = new Set(); // 出しおわった予定（やり直しでも、もう一度は出さない）
    this.nextArm = this.scene.time.now + 2500;
    this.nextGolem = this.scene.time.now + 4000;
    this.nextGlitch = this.scene.time.now + 3500;
  }

  get rained() {
    return !!this.rainAt;
  }

  // ---------- 毎フレーム ----------
  update(time, dt, player, paused) {
    const scene = this.scene;
    const f = scene.features;
    const pb = f.box(player);
    const L = scene.L;
    const plan = this.plan;
    const hit = () => {
      if (!paused && !scene.invincible()) scene.hurt();
    };
    const once = (key, cond, fn) => {
      if (!this.fired.has(key) && cond) {
        this.fired.add(key);
        fn();
      }
    };
    const calm = this.rained; // 豪雨のあとは、手下は出ない

    // 予定どおりに出す
    if (!paused && scene.magmaActive() && !calm) {
      (plan.imps ?? []).forEach((d, i) => {
        if (d.furniture !== undefined) {
          const b = f.blocks.filter((o) => o.kind && o.kind !== 'belt' && o.kind !== 'ball')[d.furniture];
          if (b) once(`imp${i}`, pb.x > b.s - 460 && pb.x < b.s, () => this.impFromFurniture(b, time));
        } else once(`imp${i}`, pb.x > d.f * L, () => this.impFromFloor(pb.x + d.ahead, time));
      });
      (plan.swarms ?? []).forEach((d, i) => once(`sw${i}`, pb.x > d.f * L, () => this.swarm(pb.x + 600, d.band, d.n, time)));
      (plan.golems ?? []).forEach((d, i) => {
        const h = f.holes.find((o) => o.s > d.f * L);
        if (h) once(`go${i}`, pb.x > h.s - 560 && pb.x < h.s, () => this.golemFromHole(h, time));
      });
      if (plan.rain) once('rain', pb.x > plan.rain.f * L, () => this.startRain(time));
      // 後ろのマグマから：遅れてマグマが近づくと、マグマ人が這い出してくる
      if (plan.magmaGolems && time > this.nextGolem && pb.x - scene.magma < 620) {
        this.nextGolem = time + 5000;
        this.golems.push({ s: scene.magma + 10, h: 0, state: 'rise', t: 0, vx: scene.cfg.magmaSpeed + 25, chase: true });
        Sound.play('squelch');
      }
      // ボスの腕：プレイヤーが今いる場所を狙う（入り口・星珠のまわり・出口の手前はやめる）
      if (plan.arms && time > this.nextArm) {
        const [a, b] = plan.arms.every;
        this.nextArm = time + a + Math.random() * (b - a);
        const s = pb.x + (player.body.velocity.x > 40 ? 30 : 0);
        if (s > 420 && Math.abs(s - scene.orbS) > 90 && s < L - 360) this.arm(s, time);
      }
    }

    // 火の小鬼
    for (const m of this.imps) {
      if (m.state === 'warn') {
        if (time >= m.at) {
          m.state = 'run';
          Sound.play('flameUp');
        }
        continue;
      }
      if (m.state !== 'run' || paused) continue;
      // 前から走ってきて、すれ違ったら向きを変えて追う
      if (m.vx < 0 && m.s < pb.x - 24) m.vx = IMP_CHASE;
      m.s += m.vx * dt;
      m.vy = (m.vy ?? 0) - 1400 * dt;
      m.h = Math.max(m.ground ?? 0, m.h + m.vy * dt);
      if (m.h <= (m.ground ?? 0)) m.vy = 0;
      if (m.ground && (m.s < m.b0 || m.s > m.b1)) m.ground = 0; // 家具の上から跳び降りる
      // 溶岩の穴に落ちたら消える
      if (!m.ground && f.holes.some((o) => m.s > o.s + 6 && m.s < o.s + o.w - 6)) this.kill(m, 'fall');
      if (m.s < pb.x - 900) m.state = 'gone';
      if (m.state !== 'run') continue;
      // 踏む（落ちてきて、足が頭の上）
      const over = pb.r > m.s - 9 && pb.l < m.s + 9;
      if (over && player.body.velocity.y > 30 && pb.h0 > m.h + IMP_H - 10 && pb.h0 < m.h + IMP_H + 8) {
        this.kill(m, 'stomp');
        player.body.setVelocityY(-330);
        Sound.play('stomp');
        continue;
      }
      if (f.hits(pb, m.s - 7, m.s + 7, m.h, m.h + IMP_H - 4)) hit();
    }

    // 火の玉の群れ
    for (const w of this.swarms) {
      if (w.state === 'warn') {
        if (time >= w.at) {
          w.state = 'fly';
          Sound.play('flareShoot');
        }
        continue;
      }
      if (w.state !== 'fly' || paused) continue;
      w.t += dt;
      w.s -= SWARM_SPEED * dt;
      for (const b of this.swarmBalls(w)) if (f.hits(pb, b.s - 6, b.s + 6, b.h - 6, b.h + 6)) hit();
      if (w.s < pb.x - 900) w.state = 'gone';
    }

    // マグマ人
    for (const m of this.golems) {
      if (paused || m.state === 'gone' || m.state === 'steam') continue;
      if (m.state === 'warn') {
        if (time >= m.at) {
          m.state = 'rise';
          Sound.play('squelch');
        }
        continue;
      }
      m.t += dt;
      if (m.state === 'rise') {
        if (m.t > 0.6) m.state = 'walk';
        continue;
      }
      if (!m.chase && m.s < pb.x - 20) {
        m.chase = true; // すれ違ったら、後ろから追う
        m.vx = 150;
      }
      m.s += m.vx * dt;
      if (m.s < pb.x - 1100) m.state = 'gone';
      if (f.hits(pb, m.s - 9, m.s + 9, 0, 30)) hit();
    }

    // ボスの腕
    for (const a of this.arms) {
      if (paused) continue;
      const el = time - a.t0;
      if (el < ARM.warn) a.state = 'warn';
      else if (el < ARM.warn + ARM.down) {
        if (a.state === 'warn') {
          Sound.play('slam');
          scene.cameras.main.shake(140, 0.006);
          if (a.wet) {
            Sound.play('sizzle');
            this.steam(a.s, a.floor + 6, time);
          }
        }
        a.state = 'down';
      } else if (el < ARM.warn + ARM.down + ARM.stay) a.state = 'stay';
      else if (el < ARM.warn + ARM.down + ARM.stay + ARM.up) a.state = 'up';
      else a.state = 'gone';
      const tip = this.armTip(a, time);
      if (!a.wet && (a.state === 'down' || a.state === 'stay') && f.hits(pb, a.s - ARM_W / 2 + 3, a.s + ARM_W / 2 - 3, tip, scene.H)) hit();
    }

    // 偽物の影（金星の鏡ゾーン）：0.7秒前のプレイヤーの動きをなぞる
    if (plan.ghost && f.mirror) {
      this.history.push({ t: time, x: player.x, y: player.y, flip: player.flipX });
      while (this.history.length && this.history[0].t < time - GHOST_DELAY - 400) this.history.shift();
      const past = this.history.find((h) => h.t >= time - GHOST_DELAY);
      const m = f.mirror;
      const inZone = (x) => x > m.s + 8 && x < m.s + m.w - 8;
      this.ghost = past && m.inside && inZone(past.x) && time - this.history[0].t >= GHOST_DELAY ? past : null;
      if (this.ghost && !paused) {
        const gh = { l: this.ghost.x - 5, r: this.ghost.x + 5, h0: scene.FLOOR - this.ghost.y, h1: scene.FLOOR - this.ghost.y + 22 };
        if (pb.r > gh.l && pb.l < gh.r && pb.h1 > gh.h0 && pb.h0 < gh.h1) hit();
      }
    }

    // 豪雨（木星）：手下は湯気を上げて消える
    if (this.rainAt && !paused) {
      const g = this.rainG;
      g.clear();
      const k = Math.min(1, (time - this.rainAt) / 800) * (time - this.rainAt > 9000 ? Math.max(0.45, 1 - (time - this.rainAt - 9000) / 6000) : 1);
      for (const d of this.drops) {
        d.y += d.v * dt;
        d.x -= d.v * 0.18 * dt;
        if (d.y > 820) {
          d.y = -280;
          d.x = Math.random() * 1400 - 220;
        }
        g.lineStyle(2, 0xc8e0ff, 0.45 * k).lineBetween(d.x, d.y, d.x - 6, d.y + 30);
      }
    }

    // 狂乱（天王星）：ときどき画面の色が反転したり、ノイズが走ったりする（見えにくくしすぎない）
    if (plan.glitch && time > this.nextGlitch && !paused) {
      this.nextGlitch = time + 3500 + Math.random() * 3000;
      this.glitch(time);
    }

    this.imps = this.imps.filter((m) => m.state !== 'gone');
    this.swarms = this.swarms.filter((w) => w.state !== 'gone');
    this.golems = this.golems.filter((m) => m.state !== 'gone');
    this.arms = this.arms.filter((a) => a.state !== 'gone');
    this.steams = this.steams.filter((s) => time - s.t0 < 900);
  }

  // ---------- 出す ----------
  impFromFurniture(b, time) {
    // 予告：家具がガタガタ揺れる（0.8秒）→ 家具の上に火の小鬼が湧き出して、跳び降りて走ってくる
    b.shakeUntil = time + 800;
    Sound.play('crawl');
    const n = this.imps.length;
    this.imps.push({ s: b.s + b.w / 2, h: b.h1, ground: b.h1, b0: b.s, b1: b.s + b.w, vx: -IMP_RUN, state: 'warn', at: time + 800, id: n });
  }

  impFromFloor(s, time) {
    this.imps.push({ s, h: 0, ground: 0, vx: -IMP_RUN, state: 'warn', at: time + 700, floorWarn: true });
  }

  swarm(s, band, n, time) {
    const hC = band === 'low' ? 24 : 84;
    const amp = band === 'low' ? 12 : 14;
    this.swarms.push({ s, hC, amp, n, band, t: 0, state: 'warn', at: time + 1000, warnS: s });
    Sound.play('charge');
  }

  swarmBalls(w) {
    return Array.from({ length: w.n }, (_, k) => ({ s: w.s + k * 30, h: w.hC + w.amp * Math.sin(w.t * 6 + k * 0.9) }));
  }

  golemFromHole(h, time) {
    // 穴の手前のふちから這い出して、こちらへ歩いてくる（跳び越える）。すれ違うと追ってくる
    this.golems.push({ s: h.s - 18, h: 0, state: 'warn', at: time + 900, t: 0, vx: -70, hole: h });
  }

  arm(s, time) {
    const scene = this.scene;
    const pool = scene.features.pools.find((p) => s > p.s - 10 && s < p.s + p.w + 10);
    this.arms.push({ s, t0: time, state: 'warn', wet: !!pool, floor: pool ? pool.top : 0 });
    Sound.play('crack');
  }

  // 腕の先の高さ（床からの高さ）。水たまりの上では水面で止まる
  armTip(a, time) {
    const H = this.scene.H;
    const el = time - a.t0 - ARM.warn;
    const bottom = a.wet ? a.floor + 4 : 0;
    if (el < 0) return H;
    if (el < ARM.down) return H - (H - bottom) * (el / ARM.down);
    if (el < ARM.down + ARM.stay) return bottom;
    return bottom + (H - bottom) * Math.min(1, (el - ARM.down - ARM.stay) / ARM.up);
  }

  kill(m, how) {
    m.state = 'gone';
    this.steam(m.s, m.h + 8, this.scene.time.now, how === 'stomp' ? 0xffb060 : 0xdddddd);
    if (how === 'fall') Sound.play('sizzle');
  }

  steam(s, h, time, color = 0xe8eef4) {
    this.steams.push({ s, h, t0: time, color });
  }

  startRain(time) {
    const scene = this.scene;
    this.rainAt = time;
    Sound.play('thunder');
    scene.cameras.main.flash(300, 230, 240, 255);
    scene.cameras.main.shake(300, 0.008);
    this.rainLoop = Sound.start('rainLoop');
    // 手下は湯気を上げて消える
    for (const m of [...this.imps, ...this.golems]) if (m.state !== 'gone') this.kill(m, 'rain');
    for (const w of this.swarms) {
      for (const b of this.swarmBalls(w)) this.steam(b.s, b.h, time);
      w.state = 'gone';
    }
    // マグマの勢いが一瞬弱まる：先端が少しだけ後ろに下がる
    scene.magma -= scene.cfg.magmaSpeed * 1.2;
    this.magmaSteam = time;
    scene.bossSay?.(scene.voice?.rain, { shake: true });
    // BGM：一度静かになり、追い風の区間で明るく盛り上がる
    Music.stop(0.6);
    scene.time.delayedCall(3200, () => scene.sys.isActive() && !scene.ended && Music.play('escapeBright'));
  }

  glitch(time) {
    const scene = this.scene;
    const cam = scene.cameras.main;
    this.noiseUntil = time + 260;
    if (cam.postFX && Math.random() < 0.6) {
      const fx = cam.postFX.addColorMatrix();
      fx.negative();
      scene.time.delayedCall(90, () => cam.postFX.remove(fx));
    }
    Sound.play('crack');
  }

  // ---------- 描く ----------
  draw(time) {
    const scene = this.scene;
    const g = this.g;
    const t = this.top;
    g.clear();
    t.clear();
    const q = (gg, s0, s1, h0, h1, c, a = 1) => scene.quad(gg, s0, s1, h0, h1, c, a);

    // 火の小鬼：黒い小さな人影に、ゆらめく炎。白い目
    for (const m of this.imps) {
      if (m.state === 'warn') {
        if (m.floorWarn) {
          // 床から炎が噴き上がる予告
          const k = 0.5 + 0.5 * Math.sin(time / 50);
          q(t, m.s - 18, m.s + 18, 0, 4, 0xff7020, 0.5 + 0.4 * k);
          for (let i = 0; i < 3; i++) {
            const a = scene.toScreen(m.s - 10 + i * 10, 0);
            const b = scene.toScreen(m.s - 10 + i * 10, 12 + 10 * k + i * 3);
            t.lineStyle(4, 0xffa030, 0.8).lineBetween(a.x, a.y, b.x, b.y);
          }
        }
        continue;
      }
      const dir = Math.sign(m.vx) || -1;
      for (let i = 0; i < 4; i++) {
        const fl = 4 * Math.sin(time / 60 + i * 2 + m.s);
        const base = scene.toScreen(m.s - 6 + i * 4, m.h + 4);
        const tip = scene.toScreen(m.s - 6 + i * 4 - dir * 6, m.h + IMP_H + 6 + fl);
        g.fillStyle(i % 2 ? 0xff9a20 : 0xff5a10, 0.9).fillTriangle(base.x - 4, base.y, base.x + 4, base.y, tip.x, tip.y);
      }
      q(g, m.s - 6, m.s + 6, m.h + 3, m.h + IMP_H - 6, 0x1a0a08);
      const head = scene.toScreen(m.s, m.h + IMP_H - 5);
      g.fillStyle(0x1a0a08).fillCircle(head.x, head.y, 7);
      const eye = scene.toScreen(m.s + dir * 2, m.h + IMP_H - 5);
      g.fillStyle(0xfff4c0).fillCircle(eye.x - 2, eye.y, 1.7).fillCircle(eye.x + 2, eye.y, 1.7);
      // 走る脚
      const lg = Math.sin(time / 50) * 3;
      q(g, m.s - 4 + lg, m.s - 1 + lg, m.h, m.h + 5, 0x1a0a08);
      q(g, m.s + 1 - lg, m.s + 4 - lg, m.h, m.h + 5, 0x1a0a08);
    }

    // 火の玉の群れ（予告：飛んでくる高さの帯が、前で赤く光る）
    for (const w of this.swarms) {
      if (w.state === 'warn') {
        const k = 0.5 + 0.5 * Math.sin(time / 60);
        const h0 = w.hC - w.amp - 8;
        const h1 = w.hC + w.amp + 8;
        for (let i = 1; i <= 3; i++) scene.sector(t, w.warnS - 30 * i, w.warnS + 20, h0, h1, 0xff3010, 0.08 + 0.08 * k);
        q(t, w.warnS - 6, w.warnS + 6, h0, h1, 0xffc060, 0.5 + 0.4 * k);
        continue;
      }
      for (const b of this.swarmBalls(w)) {
        const p = scene.toScreen(b.s, b.h);
        t.fillStyle(0xff5010, 0.3).fillCircle(p.x, p.y, 13); // 赤い光は霧の上にも（霧の向こうから来るのが見える）
        g.fillStyle(0xff8a20, 1).fillCircle(p.x, p.y, 6.5);
        g.fillStyle(0xffe090, 1).fillCircle(p.x, p.y, 3);
        const tail = scene.toScreen(b.s + 12, b.h);
        g.lineStyle(3, 0xff7020, 0.6).lineBetween(p.x, p.y, tail.x, tail.y);
      }
    }

    // マグマ人：溶岩でできた人の形。光る割れ目と目
    for (const m of this.golems) {
      if (m.state === 'warn') {
        // 予告：穴の溶岩がぼこぼこ泡立って明るくなる
        const hl = m.hole;
        if (hl) {
          scene.sector(t, hl.s, hl.s + hl.w, -30, 6, 0xffd060, 0.25 + 0.2 * Math.sin(time / 70));
          for (let i = 0; i < 4; i++) {
            const p = scene.toScreen(hl.s + 10 + ((i * 37 + time / 9) % (hl.w - 20)), -4 + 6 * Math.sin(time / 90 + i));
            t.fillStyle(0xffb040, 0.9).fillCircle(p.x, p.y, 4 + 2 * Math.sin(time / 80 + i));
          }
        }
        continue;
      }
      const rise = m.state === 'rise' ? Math.min(1, m.t / 0.6) : 1;
      const top = 32 * rise;
      const bob = m.state === 'walk' ? Math.sin(time / 120) * 1.5 : 0;
      q(g, m.s - 9, m.s + 9, -2, top - 8 + bob, 0x8a1a08);
      q(g, m.s - 7, m.s + 7, top - 14 + bob, top + bob, 0xa02a0a);
      q(g, m.s - 3, m.s + 3, 4, top - 10 + bob, 0xff8a20, 0.8); // 光る割れ目
      if (rise > 0.6) {
        const e = scene.toScreen(m.s + Math.sign(m.vx) * 3, top - 6 + bob);
        g.fillStyle(0xffe060).fillCircle(e.x - 2.5, e.y, 1.6).fillCircle(e.x + 2.5, e.y, 1.6);
      }
      // しずく
      const d = scene.toScreen(m.s - 8, (top * ((time / 400) % 1)) | 0);
      g.fillStyle(0xff6a10, 0.8).fillCircle(d.x, d.y, 2);
    }

    // ボスの腕（予告：天井の割れ目が赤く光る）
    for (const a of this.arms) {
      const H = scene.H;
      const k = 0.5 + 0.5 * Math.sin(time / 45);
      if (a.state === 'warn') {
        q(t, a.s - ARM_W / 2 - 6, a.s + ARM_W / 2 + 6, H - 4, H + 32, 0xff2010, 0.5 + 0.45 * k);
        q(t, a.s - ARM_W / 2, a.s + ARM_W / 2, a.wet ? a.floor : 0, H, 0xff3010, 0.08 + 0.06 * k);
        continue;
      }
      const tip = this.armTip(a, time);
      q(g, a.s - ARM_W / 2 + 4, a.s + ARM_W / 2 - 4, tip + 10, H + 40, 0x0a0406);
      q(g, a.s - ARM_W / 2 + 4, a.s - ARM_W / 2 + 7, tip + 10, H + 40, 0xff3010, 0.6); // ふちの炎
      q(g, a.s - ARM_W / 2, a.s + ARM_W / 2, tip, tip + 16, 0x0a0406); // こぶし
      const e = scene.toScreen(a.s, tip + 22);
      g.fillStyle(0xff3018).fillCircle(e.x, e.y, 3); // 腕の目
    }

    // 影の兄弟（火星）：ボスの手下として戻ってきた印に、赤くにじむ光
    if (this.plan.shadows) {
      const f = scene.features;
      for (const p of f.phobos) {
        if (!p.active || p.gone) continue;
        const a = scene.toScreen(p.x, 9);
        g.fillStyle(0xff2010, 0.25 + 0.1 * Math.sin(time / 80)).fillCircle(a.x, a.y, 16);
      }
      for (const d of f.deimos) {
        if (!d.active || d.h > scene.H + 20) continue;
        const a = scene.toScreen(d.s, d.h);
        g.fillStyle(0xff2010, 0.25 + 0.1 * Math.sin(time / 80)).fillCircle(a.x, a.y, 16);
      }
    }

    // 偽物の影（金星）
    if (this.ghostImg) {
      const gh = this.ghost;
      if (gh) {
        const p = scene.toScreen(gh.x, scene.FLOOR - gh.y);
        this.ghostImg.setVisible(true).setPosition(p.x, p.y).setRotation(p.rot).setFlipX(scene.sign > 0 ? gh.flip : !gh.flip);
        this.ghostImg.setAlpha(0.55 + 0.2 * Math.sin(time / 90));
      } else this.ghostImg.setVisible(false);
    }

    // 湯気
    for (const s of this.steams) {
      const k = (time - s.t0) / 900;
      for (let i = 0; i < 4; i++) {
        const p = scene.toScreen(s.s - 8 + i * 6, s.h + k * 40 + i * 4);
        g.fillStyle(s.color, 0.6 * (1 - k)).fillCircle(p.x, p.y, 5 + k * 9);
      }
    }
    // 豪雨のあと、マグマの先端から湯気
    if (this.magmaSteam && time - this.magmaSteam < 2500) {
      const k = (time - this.magmaSteam) / 2500;
      for (let i = 0; i < 8; i++) {
        const p = scene.toScreen(scene.magma - 10, ((i * 23 + time / 8) % scene.H) | 0);
        g.fillStyle(0xf0f4f8, 0.5 * (1 - k)).fillCircle(p.x, p.y, 10 + (i % 3) * 5);
      }
    }
    // 狂乱のノイズ（横に走る線）
    if (this.noiseUntil && time < this.noiseUntil) {
      const v = scene.visRect;
      for (let i = 0; i < 10; i++) {
        const y = v.minY + Math.random() * (v.maxY - v.minY);
        t.fillStyle(Math.random() < 0.5 ? 0xffffff : 0xff2010, 0.25).fillRect(v.minX - 20, y, v.maxX - v.minX + 40, 2 + Math.random() * 5);
      }
    }
  }

  destroy() {
    this.rainLoop?.stop(0.4);
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
  }
}
