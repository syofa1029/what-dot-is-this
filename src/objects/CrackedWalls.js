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
export const LATTICE_INSURANCE_MS = 8000; // 格子の前に来てから、これだけたっても壊れていなければ、ボスが格子の高さへ叩きつける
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
    this.onForce = null; // フィナーレ：保険の叩きつけ（PlanetStageScene が FinaleChase.forceSlam につなぐ）
    this.onArrive = null; // フィナーレ：格子の前に着いた → 次の攻撃を叩きつけに（FinaleChase.slamNext）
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

  removeCell(c, r) {
    if (!this.isCracked(c, r)) return false;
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
      g.glow.setAlpha(near * (0.35 + 0.2 * Math.sin(time / 400)));
    }
    if (!this.finale || paused) return;
    // ボタン：触れるだけで作動（↑はいらない。止まったら追いつかれるので）
    for (const l of this.levers) {
      if (!l.pulled && Math.abs(px - l.bx) < 22 && Math.abs(py - l.by) < 30) this.press(l);
    }
    // 格子の前：はじめて来たら「あの一撃なら」。次の攻撃は必ず叩きつけ（プレイヤーの高さへ）。
    // 8秒たっても壊れていなければ、ボスが格子の高さへ叩きつける（保険。3秒ごと）
    const L = this.lattice;
    if (L && !L.open) {
      const near = Math.abs(px - L.x) < 90 && py > L.top - 40 && py < L.bottom + 20;
      if (near && this.nearLatticeAt === null) {
        this.nearLatticeAt = time;
        this.onArrive?.();
      }
      if (near && !this.latticeSaid) {
        this.latticeSaid = true;
        subtitle(this.scene, CLUES.neptuneLattice, { voice: 'plain', hold: 1800, y: 420 });
      }
      if (this.nearLatticeAt !== null && time - this.nearLatticeAt > LATTICE_INSURANCE_MS && time > this.nextForce) {
        this.nextForce = time + 3000;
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
    if (t.index !== T.CRACKED) return;
    const cells = gougeCells((cc, rr) => this.isCracked(cc, rr), c, r, dir);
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
    // ふちがぎざぎざに砕けて、破片と泡が舞う
    Sound.play('rockHit');
    Sound.play('crack');
    this.scene.cameras.main.shake(180, 0.006);
    this.crumble(gone, { burst: 2 });
    const s = this.scene;
    const ring = s.add.circle(x, y, 8, 0xd8f0ff, 0.7).setDepth(10.8);
    s.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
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

// 石の格子（紋章の前の、太い石の棒）。紋章の上に重ねて描く
function drawLatticeBars(scene, x, top, bottom) {
  const g = scene.add.graphics().setDepth(0.6);
  const w = 3.2 * TILE;
  for (let i = 0; i < 5; i++) {
    const bx = x + i * (w / 4) - 2;
    g.fillStyle(0x4a5868).fillRect(bx, top + 4, 5, bottom - top - 8);
    g.fillStyle(0x8a98a8).fillRect(bx, top + 4, 1.5, bottom - top - 8);
  }
  for (const y of [top + 4, (top + bottom) / 2 - 2, bottom - 10]) {
    g.fillStyle(0x3a4858).fillRect(x - 3, y, w + 6, 6);
    g.fillStyle(0x7a8898).fillRect(x - 3, y, w + 6, 1.5);
  }
  return g;
}

// 海竜の玉座の間（海王星）の見た目：stage.throneHall = { col0, col1, floor, throne: { col, row, w }, tail: { col, row } }
//   玉座の後ろの壁に、海竜の尾が壁づたいに渦を巻く模様。玉座には、座った海竜の姿を彫る（玉座そのものは THRONE のタイル）
//   玉座の両脇に、折れた柱と、沈んだ王冠のような飾り。玉座のまわりだけ、上から光が落ちて、水がわずかに明るい
export function drawThroneHall(scene, toWorld, hall, objects) {
  const [, floorY] = toWorld(hall.col0, hall.floor);
  const th = hall.throne;
  const [tx, ty] = toWorld(th.col, th.row);
  const tw = th.w * TILE;
  const [sx] = toWorld(th.col - 2, 0); // 前足のあたり

  // 後ろの壁の、海竜の尾の渦（玉座より奥）
  const back = scene.add.graphics().setDepth(-1);
  const [cx, cy] = toWorld(hall.tail.col, hall.tail.row);
  back.lineStyle(10, 0x0e2a48, 0.9);
  back.beginPath();
  for (let t = 0; t <= 1; t += 0.01) {
    const a = t * Math.PI * 5.2;
    const rr = 10 + t * 130;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr * 0.9;
    if (t === 0) back.moveTo(x, y);
    else back.lineTo(x, y);
  }
  back.strokePath();
  back.lineStyle(2, 0x2a5a88, 0.7);
  for (let t = 0.05; t <= 1; t += 0.035) {
    const a = t * Math.PI * 5.2;
    const rr = 10 + t * 130;
    back.strokeCircle(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.9, 3 + t * 3); // 鱗
  }
  back.fillStyle(0x0e2a48, 0.9).fillTriangle(cx - 6, cy - 4, cx + 10, cy - 16, cx + 12, cy + 4); // 尾びれ
  objects.push(back);

  // 玉座に彫った、座った海竜（首をもたげた頭・鱗の体・前足）。タイルより手前に、うっすらと
  const carve = scene.add.graphics().setDepth(0.3);
  carve.lineStyle(2, 0x3a64a0, 0.75);
  // 背もたれのふち（頭と首）
  carve.beginPath();
  carve.moveTo(tx + 6, ty + 150);
  carve.lineTo(tx + 10, ty + 60);
  carve.lineTo(tx + 22, ty + 22);
  carve.lineTo(tx + 44, ty + 10);
  carve.lineTo(tx + 70, ty + 16);
  carve.lineTo(tx + 60, ty + 30);
  carve.lineTo(tx + 34, ty + 34);
  carve.strokePath();
  carve.fillStyle(0x8ad0e8, 0.8).fillCircle(tx + 46, ty + 20, 2.5); // 目（彫った石の目が、かすかに光る）
  carve.lineStyle(2, 0xc8b070, 0.7).lineBetween(tx + 40, ty + 10, tx + 34, ty - 4).lineBetween(tx + 48, ty + 9, tx + 48, ty - 6).lineBetween(tx + 56, ty + 11, tx + 62, ty - 3); // 三叉の角
  // 体の鱗
  carve.lineStyle(1.5, 0x2a4c80, 0.7);
  for (let r = 0; r < 6; r++) for (let k = 0; k < 4; k++) carve.beginPath().arc(tx + 18 + k * 14 + (r % 2) * 7, ty + 70 + r * 14, 6, 0.2, Math.PI - 0.2).strokePath();
  // 前足（座面の前で、組んだ爪）
  carve.lineStyle(2, 0x3a64a0, 0.75);
  carve.strokeEllipse(sx + 22, floorY - 12, 26, 14);
  for (let k = 0; k < 3; k++) carve.lineBetween(sx + 12 + k * 7, floorY - 6, sx + 9 + k * 7, floorY);
  objects.push(carve);

  // 折れた柱と、沈んだ王冠（両脇）
  const side = scene.add.graphics().setDepth(-0.5);
  const pillar = (col, h, tilt) => {
    const [px] = toWorld(col, 0);
    side.fillStyle(0x24384c).fillRect(px - 9, floorY - h, 18, h);
    side.fillStyle(0x3a5068).fillRect(px - 9, floorY - h, 4, h);
    side.fillStyle(0x24384c).fillTriangle(px - 9, floorY - h, px + 9, floorY - h, px + 9 * tilt, floorY - h - 10); // 折れ口
    side.fillStyle(0x1a2a3a).fillRect(px - 12, floorY - 8, 24, 8); // 台座
    // 倒れた上の部分
    side.fillStyle(0x24384c).fillRect(px + 14 * tilt - (tilt < 0 ? 40 : 0), floorY - 12, 40, 12);
  };
  pillar(hall.col0 + 6, 90, 1);
  pillar(hall.col1 - 3, 120, -1);
  const crown = (col) => {
    const [px] = toWorld(col, 0);
    side.fillStyle(0x8a7a38).fillRect(px - 10, floorY - 7, 20, 7);
    side.fillStyle(0xb89a48).fillTriangle(px - 10, floorY - 7, px - 6, floorY - 16, px - 2, floorY - 7);
    side.fillTriangle(px - 3, floorY - 7, px + 1, floorY - 18, px + 5, floorY - 7);
    side.fillTriangle(px + 4, floorY - 7, px + 8, floorY - 15, px + 10, floorY - 7);
    side.fillStyle(0xe87a6a).fillCircle(px + 1, floorY - 4, 1.8); // 珊瑚の玉
    side.fillStyle(0x3a7a6a, 0.8).fillCircle(px - 8, floorY - 2, 3); // 生えた海藻
  };
  crown(hall.col0 + 10);
  crown(hall.col1 - 7);
  objects.push(side);

  // 上から落ちる光（玉座のまわりだけ、水がわずかに明るい）
  const light = scene.add.graphics().setDepth(10.51);
  const lx = tx + tw / 2 - 30;
  for (let k = 0; k < 4; k++) {
    light.fillStyle(0xbfe8ff, 0.035);
    light.fillPoints([
      { x: lx - 40 - k * 18, y: ty - 260 },
      { x: lx + 40 + k * 18, y: ty - 260 },
      { x: lx + 120 + k * 30, y: floorY },
      { x: lx - 120 - k * 30, y: floorY },
    ], true);
  }
  scene.tweens.add({ targets: light, alpha: { from: 0.75, to: 1 }, duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  objects.push(light);
}
