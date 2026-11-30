import Phaser from 'phaser';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { T, gougeCells } from '../systems/CircleMap.js';
import { TILE } from '../config/planets.js';
import { CLUES } from '../config/clues.js';
import { subtitle } from '../systems/Cutscene.js';

// 深海の部屋（海王星）の、ひびの入った岩と海竜の玉座（DESIGN.md「海王星」）。
//   探索    岩の壁1・壁2のすき間と、玉座の足元のくぼみが、ひびの入った岩（ほかの部屋の上ルートの伏線と同じ見た目）でふさがれている。
//           レバーを引くと、部屋が揺れて → 一拍おいて砕ける音 → 岩が砕けて沈み → 泡が立つ。砕けた岩は戻らない（セーブの neptuneOpen）
//   フィナーレ ひびの岩は全部もとに戻っている。レバーの場所にはボタン（触れるだけで作動。攻撃が当たっても押される。壊れない）。
//           ボスの叩きつけ・光線がひびの岩に当たると、まるくえぐれる（gougeCells）。玉座の胸の紋章の前の石の格子は、叩きつけでしか砕けない。
//           壊れた岩・押したボタンは、ミスしても戻らない（セーブの finaleOpen / finaleGouged）
//
// stage.platforms の breakable：砕けるひびの岩（'wall1' など。格子は 'lattice'）。CircleMap が cm.crackCells にマス目を集める。
// stage.crackLevers：[{ id, opens, col, row, post, far }]（row はレバーの取っ手。post は取っ手から足元までの行。far：開く岩が画面の外）
// 格子の前に来たら、すぐボスが格子の高さへ叩きつける（約1秒で砕ける）。プレイヤーに当たってよけそこねた・届かなかったときのために、
// 壊れるまで LATTICE_RETRY_MS ごとにくり返す（neptune-fix.md 3-2：前は8秒待ってからだった）
export const LATTICE_RETRY_MS = 2500;
export class CrackedWalls {
  constructor(scene, { stage, cm, layer, toWorld, mapX, mapY, finale, objects }) {
    this.scene = scene;
    this.layer = layer;
    this.toWorld = toWorld;
    this.mapX = mapX;
    this.mapY = mapY;
    this.finale = finale;
    this.objects = objects;
    this.busy = false;
    const st = GameState.data;
    const opened = new Set(finale ? (st.finaleOpen ?? []) : (st.neptuneOpen ?? []));
    // ひびの岩のまとまり（壁1・壁2・玉座の足元。格子は別）
    this.groups = {};
    for (const [id, cells] of Object.entries(cm.crackCells ?? {})) {
      if (id === 'lattice') continue;
      const g = scene.add.graphics().setDepth(0.5).setAlpha(0);
      objects.push(g);
      this.groups[id] = { id, cells: cells.map(([c, r]) => [c, r]), open: false, glow: g };
    }
    for (const id of opened) if (this.groups[id]) this.removeGroup(this.groups[id], true);
    if (finale) {
      for (const key of st.finaleGouged ?? []) {
        const [c, r] = key.split(',').map(Number);
        this.removeCell(c, r);
      }
    }
    for (const g of Object.values(this.groups)) this.drawGlow(g);
    // 玉のくぼみの口の岩（'throne'）：岩のすき間から、玉の光が漏れている。近づくと少し強くなる
    const tg = this.groups.throne;
    if (tg && !tg.open) {
      const leak = scene.add.graphics().setDepth(0.52);
      for (const [c, r] of tg.cells) {
        const x = mapX + c * TILE;
        const y = mapY + r * TILE;
        leak.fillStyle(0xbfe8ff, 0.9).fillRect(x + 7, y + 6, 2, 10).fillRect(x + 2, y + 14, 12, 2);
        leak.fillStyle(0x8ad8ff, 0.25).fillEllipse(x + 8, y + 12, 22, 10);
      }
      objects.push(leak);
      tg.leak = leak;
    }

    // 玉座の格子（壊せない。フィナーレでボスの叩きつけだけが砕く）
    const lat = cm.crackCells?.lattice ?? [];
    this.lattice = lat.length ? { cells: lat, open: false } : null;
    if (this.lattice) {
      const xs = lat.map(([c]) => c);
      const rs = lat.map(([, r]) => r);
      this.lattice.x = mapX + Math.min(...xs) * TILE;
      this.lattice.top = mapY + Math.min(...rs) * TILE;
      this.lattice.bottom = mapY + (Math.max(...rs) + 1) * TILE;
      this.lattice.y = (this.lattice.top + this.lattice.bottom) / 2;
      this.lattice.bars = drawLatticeBars(scene, this.lattice.x, this.lattice.top, this.lattice.bottom);
      objects.push(this.lattice.bars);
      if (finale && opened.has('lattice')) this.breakLattice(true);
    }
    this.nearLatticeAt = null; // フィナーレ：格子の前にはじめて来た時刻
    this.latticeSaid = false;
    this.nextForce = 0;

    // レバー（探索）・ボタン（フィナーレ）
    this.levers = (stage.crackLevers ?? []).map((l) => {
      const [x, y] = toWorld(l.col, l.row);
      const post = (l.post ?? 1.6) * TILE;
      const done = (this.groups[l.opens]?.open ?? true) || opened.has(l.id);
      const lever = { ...l, x, y, post, pulled: done, gfx: null };
      if (finale) {
        lever.bx = x;
        lever.by = y + post - 5; // ボタンは足元に
        lever.gfx = scene.add.graphics({ x: lever.bx, y: lever.by }).setDepth(1);
        drawButton(lever.gfx, done);
      } else {
        lever.gfx = scene.add.graphics({ x, y }).setDepth(1);
        drawCrackLever(lever.gfx, post, done);
      }
      objects.push(lever.gfx);
      return lever;
    });
    this.onForce = null; // フィナーレ：格子の高さへの叩きつけ（PlanetStageScene が FinaleChase.forceSlam につなぐ）
  }

  isOpen(id) {
    return !!this.groups[id]?.open;
  }

  get latticeOpen() {
    return !this.lattice || this.lattice.open;
  }

  // ---------- マス目 ----------
  tileAt(c, r) {
    return this.layer.getTileAt(c, r);
  }

  isCracked(c, r) {
    return this.tileAt(c, r)?.index === T.CRACKED;
  }

  // フィナーレで攻撃・ボスの体が砕ける岩：ひびの岩と、ふつうの岩（壁1・壁2・岩棚・渦の下の岩）と、参道の石像・崩れた柱。
  // 参道と玉座の間の石（ruin）・門・祭壇・格子・枠は砕けない（門は「ボスの体が入れない」を守る）
  isGougeable(c, r) {
    const i = this.tileAt(c, r)?.index;
    return i === T.CRACKED || i === T.STONE || i === T.STATUE;
  }

  removeCell(c, r) {
    if (!(this.finale ? this.isGougeable(c, r) : this.isCracked(c, r))) return false;
    this.layer.removeTileAt(c, r);
    for (const g of Object.values(this.groups)) {
      const n = g.cells.length;
      g.cells = g.cells.filter(([cc, rr]) => cc !== c || rr !== r);
      if (g.cells.length !== n && !g.cells.length) g.open = true;
    }
    return true;
  }

  removeGroup(g, instant = false) {
    const cells = g.cells.filter(([c, r]) => this.isCracked(c, r));
    for (const [c, r] of cells) this.layer.removeTileAt(c, r);
    g.cells = [];
    g.open = true;
    g.glow.clear();
    g.leak?.setVisible(false);
    if (!instant) this.crumble(cells);
  }

  // 砕けた岩のかけらが、ゆっくり沈んでいく。泡が立つ
  crumble(cells, { burst = 1 } = {}) {
    const s = this.scene;
    for (const [c, r] of cells) {
      const x = this.mapX + c * TILE + 8;
      const y = this.mapY + r * TILE + 8;
      for (let k = 0; k < 2; k++) {
        const chunk = s.add.rectangle(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8, 5 + Math.random() * 6, 5 + Math.random() * 6, 0x2e4a60).setDepth(10.4).setStrokeStyle(1, 0x142430);
        s.tweens.add({
          targets: chunk,
          y: chunk.y + 140 + Math.random() * 120,
          x: chunk.x + (Math.random() - 0.5) * 50,
          angle: (Math.random() - 0.5) * 360,
          alpha: 0,
          duration: 1500 + Math.random() * 900,
          ease: 'Sine.easeIn',
          onComplete: () => chunk.destroy(),
        });
      }
      for (let k = 0; k < 2 * burst; k++) {
        const b = s.add.circle(x + (Math.random() - 0.5) * 14, y, 1.5 + Math.random() * 3, 0xd8f0ff, 0.8).setDepth(10.8);
        s.tweens.add({
          targets: b,
          y: y - 50 - Math.random() * 70,
          x: b.x + (Math.random() - 0.5) * 20,
          alpha: 0,
          delay: 150 + Math.random() * 400,
          duration: 900 + Math.random() * 600,
          onComplete: () => b.destroy(),
        });
      }
    }
  }

  // ひびのうっすらした光（近づくと見える）
  drawGlow(g) {
    const gr = g.glow;
    gr.clear();
    if (g.open) return;
    gr.lineStyle(1.5, 0xa8f0ff, 0.9);
    for (const [c, r] of g.cells) {
      const x = this.mapX + c * TILE;
      const y = this.mapY + r * TILE;
      gr.beginPath();
      gr.moveTo(x + 7.5, y + 1);
      gr.lineTo(x + 6.5, y + 5);
      gr.lineTo(x + 8.5, y + 8);
      gr.lineTo(x + 9.5, y + 14);
      gr.strokePath();
      gr.lineBetween(x + 3, y + 9.5, x + 6.5, y + 9.5);
    }
    const xs = g.cells.map(([c]) => c);
    const rs = g.cells.map(([, r]) => r);
    g.cx = this.mapX + ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * TILE;
    g.cy = this.mapY + ((Math.min(...rs) + Math.max(...rs) + 1) / 2) * TILE;
  }

  // ---------- 毎フレーム ----------
  update(time, delta, player, paused) {
    const px = player.body.center.x;
    const py = player.body.center.y;
    for (const g of Object.values(this.groups)) {
      if (g.open || !g.cells.length) continue;
      const d = Math.hypot(px - g.cx, py - g.cy);
      const near = Phaser.Math.Clamp(1 - (d - 40) / 140, 0, 1);
      // minGlow：部屋が暗いとき（Atmosphere）は、遠くてもひびの光る線をうっすら出す（暗くしても見える）
      g.glow.setAlpha(Math.max(this.minGlow ?? 0, near * (0.35 + 0.2 * Math.sin(time / 400))));
      g.leak?.setAlpha((0.4 + 0.5 * near) * (0.85 + 0.15 * Math.sin(time / 300)));
    }
    if (!this.finale || paused) return;
    // ボタン：触れるだけで作動（↑はいらない。止まったら追いつかれるので）
    for (const l of this.levers) {
      if (!l.pulled && Math.abs(px - l.bx) < 22 && Math.abs(py - l.by) < 30) this.press(l);
    }
    // 格子の前：はじめて来たら「あの一撃なら」。すぐボスが格子の高さへ叩きつける（触手が入り口のすき間から伸びる。約1秒）。
    // 壊れるまで 2.5秒ごとにくり返す。格子の前で待っているあいだは、息が減らない（holdBreath。RoomFeatures）
    const L = this.lattice;
    this.holdBreath = false;
    if (L && !L.open) {
      const near = Math.abs(px - L.x) < 90 && py > L.top - 40 && py < L.bottom + 20;
      this.holdBreath = near;
      if (near && this.nearLatticeAt === null) {
        this.nearLatticeAt = time;
        this.nextForce = time + LATTICE_RETRY_MS;
        this.onForce?.(L.y);
      }
      if (near && !this.latticeSaid) {
        this.latticeSaid = true;
        subtitle(this.scene, CLUES.neptuneLattice, { voice: 'plain', hold: 1800, y: 420 });
      }
      if (this.nearLatticeAt !== null && time > this.nextForce) {
        this.nextForce = time + LATTICE_RETRY_MS;
        this.onForce?.(L.y);
      }
    }
  }

  // ---------- 探索：レバー ----------
  leverNear(player) {
    if (this.finale) return null;
    return this.levers.find((l) => Math.abs(player.x - l.x) < 20 && Math.abs(player.y - 14 - l.y) < 34) ?? null;
  }

  // ↑でレバーを引く：部屋が揺れる → 一拍おいて砕ける音 → 岩が砕けて沈む → 泡。そのあいだは動けない。
  // 開く岩が画面の外（far）なら、最後に「遠くで、岩の砕ける音がした」
  async pull(l) {
    const s = this.scene;
    if (l.pulled) {
      Sound.play('cancel');
      return s.say(CLUES.neptuneLeverDone);
    }
    l.pulled = true;
    s.busy = true;
    s.player.lock();
    Sound.play('doorClose');
    drawCrackLever(l.gfx, l.post, true);
    await s.wait(250);
    Sound.play('quake', { dur: 1.1 });
    s.cameras.main.shake(900, 0.008);
    await s.wait(900);
    this.open(l.opens);
    await s.wait(600);
    s.busy = false;
    s.player.unlock();
    if (l.far) await s.say({ kind: 'mechanism', pages: CLUES.neptuneFar });
  }

  open(id) {
    const g = this.groups[id];
    if (!g || g.open) return;
    Sound.play('crack');
    Sound.play('rockfall');
    Sound.play('bubbleRush');
    this.removeGroup(g);
    this.save(id);
  }

  save(id) {
    const key = this.finale ? 'finaleOpen' : 'neptuneOpen';
    const list = GameState.data[key] ?? [];
    if (!list.includes(id)) GameState.set({ [key]: [...list, id] });
  }

  // ---------- フィナーレ：ボタン・攻撃 ----------
  press(l) {
    if (l.pulled) return;
    l.pulled = true;
    drawButton(l.gfx, true);
    Sound.play('doorClose');
    this.scene.cameras.main.shake(260, 0.006);
    this.save(l.id);
    // 止まらずに抜けられるように、すぐ砕ける
    this.scene.time.delayedCall(320, () => this.open(l.opens));
  }

  // 攻撃の通り道（線分と太さ）にボタンがあれば、押されたことになる（ボスが自分で道を開けてしまう）
  sweep(x0, y0, x1, y1, half) {
    if (!this.finale) return;
    for (const l of this.levers) {
      if (l.pulled) continue;
      if (distToSeg(l.bx, l.by, x0, y0, x1, y1) < half + 12) this.press(l);
    }
  }

  // 攻撃が当たった所（kind：'slam' | 'beam'、dir：攻撃の向き）。ひびの岩ならえぐれる。格子は叩きつけでだけ砕ける
  impact(kind, x, y, dir) {
    if (!this.finale) return;
    const c = Math.floor((x - this.mapX) / TILE);
    const r = Math.floor((y - this.mapY) / TILE);
    const t = this.tileAt(c, r);
    if (!t) return;
    if (t.index === T.LATTICE) {
      if (kind === 'slam') this.breakLattice();
      return;
    }
    if (t.index !== T.CRACKED && t.index !== T.STONE && t.index !== T.STATUE) return;
    const cells = gougeCells((cc, rr) => this.isGougeable(cc, rr), c, r, dir);
    if (!cells.length) return;
    const gone = [];
    for (const [cc, rr] of cells) if (this.removeCell(cc, rr)) gone.push([cc, rr]);
    GameState.set({ finaleGouged: [...(GameState.data.finaleGouged ?? []), ...gone.map(([a, b]) => `${a},${b}`)] });
    for (const g of Object.values(this.groups)) {
      if (g.open) {
        g.glow.clear();
        if (!(GameState.data.finaleOpen ?? []).includes(g.id)) this.save(g.id);
      } else this.drawGlow(g);
    }
    // ふちがぎざぎざに砕けて、破片と泡と土けむりが舞う（崩れていくのが、音と絵で分かるように）
    Sound.play('rockHit');
    Sound.play('crack');
    if (gone.length >= 5) Sound.play('rockfall');
    this.scene.cameras.main.shake(220, 0.007);
    this.crumble(gone, { burst: 2 });
    this.dustCloud(x, y);
    const s = this.scene;
    const ring = s.add.circle(x, y, 8, 0xd8f0ff, 0.7).setDepth(10.8);
    s.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
  }

  // 砕けた所に、にごった水の煙が広がる
  dustCloud(x, y) {
    const s = this.scene;
    for (let k = 0; k < 6; k++) {
      const d = s.add.circle(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20, 10 + Math.random() * 10, 0x6a7a88, 0.35).setDepth(10.45);
      s.tweens.add({ targets: d, scale: 2.6, alpha: 0, x: d.x + (Math.random() - 0.5) * 60, y: d.y + (Math.random() - 0.5) * 50, duration: 900 + Math.random() * 500, onComplete: () => d.destroy() });
    }
  }

  // ボスの体が岩に届いた（フィナーレ）：先端（x）までの列の、体の高さ（yTop〜yBot）の岩を砕く。
  // 壁の陰は「ボスが来るまでの猶予」であって、永遠の安全ではない
  crush(x, yTop, yBot) {
    if (!this.finale) return;
    const c1 = Math.floor((x - this.mapX) / TILE);
    if (this.crushedTo === undefined) this.crushedTo = c1; // 部屋に入ったときより後ろは数えない
    if (c1 <= this.crushedTo) return;
    const r0 = Math.floor((yTop - this.mapY) / TILE);
    const r1 = Math.floor((yBot - this.mapY) / TILE);
    const gone = [];
    for (let c = this.crushedTo + 1; c <= c1; c++) for (let r = r0; r <= r1; r++) if (this.removeCell(c, r)) gone.push([c, r]);
    this.crushedTo = c1;
    if (!gone.length) return;
    GameState.set({ finaleGouged: [...(GameState.data.finaleGouged ?? []), ...gone.map(([a, b]) => `${a},${b}`)] });
    for (const g of Object.values(this.groups)) if (g.open) g.glow.clear();
    Sound.play('rockfall');
    Sound.play('rockHit');
    this.scene.cameras.main.shake(260, 0.01);
    this.crumble(gone.filter((_, i) => i % 2 === 0), { burst: 1 });
    const [c, r] = gone[Math.floor(gone.length / 2)];
    this.dustCloud(this.mapX + c * TILE + 8, this.mapY + r * TILE + 8);
  }

  // 格子が砕ける（ボス自身の一撃で）。紋章が開く
  breakLattice(instant = false) {
    const L = this.lattice;
    if (!L || L.open) return;
    L.open = true;
    for (const [c, r] of L.cells) this.layer.removeTileAt(c, r);
    L.bars.setVisible(false);
    if (instant) return;
    this.save('lattice');
    const s = this.scene;
    Sound.play('shatter');
    Sound.play('rockfall');
    s.cameras.main.shake(500, 0.012);
    s.cameras.main.flash(200, 160, 220, 255);
    this.crumble(L.cells, { burst: 2 });
    s.game.events.emit('boss-say', '……しまっ……！', { shake: true, hold: 1200 });
    // 紋章が開く：7つの穴がうっすら光る
    const glow = s.add.circle(L.x + 1.8 * TILE, L.y, 40, 0xc8f4ff, 0.5).setDepth(0.55);
    this.objects.push(glow);
    s.tweens.add({ targets: glow, alpha: { from: 0.6, to: 0.15 }, scale: { from: 0.9, to: 1.15 }, duration: 900, yoyo: true, repeat: -1 });
  }
}

function distToSeg(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const L2 = dx * dx + dy * dy || 1;
  const t = Phaser.Math.Clamp(((px - x0) * dx + (py - y0) * dy) / L2, 0, 1);
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

// 探索のレバー（ひびの岩を揺らして砕く）：岩に立てた柱と、取っ手。pulled なら取っ手が倒れている。y は取っ手の付け根
function drawCrackLever(g, post, pulled) {
  g.clear();
  g.fillStyle(0x2a3a48).fillRect(-2, -2, 4, post + 2); // 柱（足元まで）
  g.fillStyle(0x3e5468).fillRect(-6, -5, 12, 6); // 軸
  g.lineStyle(3, 0x8aa0b0);
  if (pulled) g.lineBetween(0, -2, -11, -10);
  else g.lineBetween(0, -2, 9, -16);
  g.fillStyle(pulled ? 0x5a6a78 : 0x4ad8c8).fillCircle(pulled ? -11 : 9, pulled ? -10 : -16, 3);
}

// フィナーレのボタン（触れるだけで作動）：まるい石のボタンと、光る輪。pressed なら沈んで光が消える
function drawButton(g, pressed) {
  g.clear();
  g.fillStyle(0x1e2e3c).fillRoundedRect(-11, -2, 22, 7, 2); // 台
  g.fillStyle(pressed ? 0x2a4a58 : 0x4ad8c8).fillEllipse(0, pressed ? 0 : -3, 16, pressed ? 4 : 8);
  if (!pressed) g.lineStyle(1.5, 0xbff8f0, 0.8).strokeEllipse(0, -3, 22, 12);
}

// 石の格子（紋章の前の、太い石の棒）。紋章の上に重ねて描く。触れるものなので、明るい石の色
function drawLatticeBars(scene, x, top, bottom) {
  const g = scene.add.graphics().setDepth(0.6);
  const w = 3.2 * TILE;
  for (let i = 0; i < 5; i++) {
    const bx = x + i * (w / 4) - 2;
    g.fillStyle(0x8a8270).fillRect(bx, top + 4, 5, bottom - top - 8);
    g.fillStyle(0xe0d8c0).fillRect(bx, top + 4, 1.5, bottom - top - 8);
  }
  for (const y of [top + 4, (top + bottom) / 2 - 2, bottom - 10]) {
    g.fillStyle(0x7a7262).fillRect(x - 3, y, w + 6, 6);
    g.fillStyle(0xd0c8b0).fillRect(x - 3, y, w + 6, 1.5);
  }
  return g;
}

