import { PAD, T } from '../systems/CircleMap.js';
import { TILE, PLANET_ORDER } from '../config/planets.js';
import { CLUES, ITEMS, measureText } from '../config/clues.js';
import { GameState } from '../systems/GameState.js';
import { Moon } from './Moon.js';
import { Shadow } from './Shadow.js';

// 惑星の部屋の中身のうち、タイル以外のもの。stages/*.js の次の項目を読んで置く。
//   moon      月の足場（地球）
//   items     拾えるアイテム
//   notes     ↑で調べられる物（カレンダー・テレビ・封筒・メモ）
//   enemies   触れるとミスになる敵（火星の影）
//   darkCycle 明と暗の切り替え（水星）
//   sandstorm 砂嵐と横風（火星）
// 座標は「円の左上 = (0,0)」のタイル座標。
export class RoomFeatures {
  /**
   * @param opts.onMiss    敵に触れたときに呼ぶ
   * @param opts.isPaused  true の間は敵が止まる（メッセージ表示中など）
   */
  constructor(scene, { planet, stage, cm, mapX, mapY, layer, player, onMiss, isPaused }) {
    this.scene = scene;
    this.planet = planet;
    this.stage = stage;
    this.layer = layer;
    this.isPaused = isPaused ?? (() => false);
    this.toWorld = (col, row) => [mapX + (PAD + col) * TILE, mapY + (PAD + row) * TILE];
    this.roomStartX = mapX + PAD * TILE; // ここより右にいれば「部屋の中」
    this.objects = [];
    this.colliders = [];
    this.startTime = scene.time.now;
    const [rcx, rcy] = this.toWorld(cm.R, cm.R);

    // 月
    this.moon = null;
    if (stage?.moon) {
      this.moon = new Moon(scene, { cx: rcx, cy: rcy, radius: stage.moon.radius * TILE, period: stage.moon.period });
      this.colliders.push(this.moon.addRider(player));
    }

    // 拾えるアイテム（まだ持っていないものだけ）
    this.items = (stage?.items ?? [])
      .filter((it) => !GameState.data.items.includes(it.id))
      .map((it) => {
        const [x, y] = this.toWorld(it.col, it.row);
        const gfx = drawItem(scene, it.id, x, y);
        scene.tweens.add({ targets: gfx, y: gfx.y - 3, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.objects.push(gfx);
        return { ...it, x, y, gfx };
      });

    // 調べられる物
    this.notes = (stage?.notes ?? []).map((n) => {
      const [x, y] = this.toWorld(n.col, n.row);
      if (n.kind === 'calendar') this.objects.push(drawCalendar(scene, x, y));
      if (n.kind === 'envelope') this.objects.push(drawEnvelope(scene, x, y));
      if (n.kind === 'memo') this.objects.push(drawMemo(scene, x, y));
      return { ...n, x, y };
    });

    // 敵（玉を取った後の部屋には出ない）
    this.enemies = [];
    if (stage?.enemies && !GameState.data.orbs[planet.id]) {
      this.enemies = stage.enemies.map((e) => {
        const [x, y] = this.toWorld(e.col, e.row);
        const sh = new Shadow(scene, { ...e, x, y, layer, room: { cx: rcx, cy: rcy, r: (cm.R - 2.5) * TILE } });
        this.colliders.push(scene.physics.add.overlap(player, sh.sprite, () => !sh.gone && onMiss?.()));
        return sh;
      });
    }

    // 明と暗（水星）：暗いときは hideInDark の足場が見えなくなる。当たり判定は残る
    if (stage?.darkCycle) {
      this.darkTiles = cm.darkCells.map(([c, r]) => layer.getTileAt(c, r)).filter(Boolean);
      this.darkOverlay = this.screenRect(0x000000, 9.5); // プレイヤー（10）より下、足場（0）より上
    }

    // 砂嵐（火星）：赤いもやと、砂の筋と、横風
    if (stage?.sandstorm) {
      this.sandOverlay = this.screenRect(0xb83a14, 50);
      this.sandStreaks = Array.from({ length: 36 }, () =>
        scene.add
          .rectangle(Math.random() * 960, Math.random() * 540, 10 + Math.random() * 26, 2, 0xf0a070)
          .setScrollFactor(0)
          .setDepth(51)
          .setAlpha(0),
      );
      this.objects.push(...this.sandStreaks);
    }
  }

  screenRect(color, depth) {
    const r = this.scene.add.rectangle(0, 0, 960, 540, color).setOrigin(0).setScrollFactor(0).setDepth(depth).setAlpha(0);
    this.objects.push(r);
    return r;
  }

  inRoom(player) {
    return player.x > this.roomStartX;
  }

  update(time, delta, player) {
    this.moon?.update(time, delta, player);
    const inRoom = this.inRoom(player);
    const paused = this.isPaused();
    for (const e of this.enemies) if (!e.gone) e.update(player, inRoom && !paused);
    if (this.darkTiles) this.updateDark(time, inRoom);
    if (this.sandOverlay) this.updateSandstorm(time, delta, player, inRoom);
  }

  // 明 → ちらつき（予告） → 暗 → 明 …
  updateDark(time, inRoom) {
    const { light, warn, dark } = this.stage.darkCycle;
    const t = (time - this.startTime) % (light + warn + dark);
    let overlay = 0;
    let tiles = 1;
    if (t >= light + warn) {
      overlay = 0.62;
      tiles = 0;
    } else if (t >= light) {
      const on = Math.floor((t - light) / 90) % 2 === 0; // ちらちら
      overlay = on ? 0.4 : 0.05;
      tiles = on ? 0.35 : 1;
    }
    this.darkPhase = tiles === 0 ? 'dark' : t >= light ? 'warn' : 'light';
    for (const tile of this.darkTiles) tile.setAlpha(tiles);
    this.darkOverlay.setAlpha(inRoom ? overlay : 0);
  }

  // 凪 → 赤くなり始める（予告） → 砂嵐（横風） → 凪 …  風向きは毎回入れ替わる
  updateSandstorm(time, delta, player, inRoom) {
    const { calm, warn, storm, wind } = this.stage.sandstorm;
    const period = calm + warn + storm;
    const elapsed = time - this.startTime;
    const t = elapsed % period;
    const dir = Math.floor(elapsed / period) % 2 === 0 ? 1 : -1;
    let k = 0; // 嵐の強さ 0〜1
    if (t >= calm + warn) k = 1;
    else if (t >= calm) k = (t - calm) / warn;
    this.stormStrength = k;
    this.windDir = dir;
    const shown = inRoom ? k : 0;
    this.sandOverlay.setAlpha(shown * 0.42);
    player.windX = inRoom && k === 1 ? dir * wind : 0;
    const speed = (500 + 700 * k) * (delta / 1000);
    for (const s of this.sandStreaks) {
      s.x += dir * speed * (0.6 + (s.width / 36) * 0.8);
      if (dir > 0 && s.x > 980) s.x = -30;
      if (dir < 0 && s.x < -30) s.x = 980;
      s.setAlpha(shown * 0.7);
    }
  }

  // ミスした後：敵を最初の位置に戻す
  reset() {
    this.enemies.forEach((e) => e.reset());
  }

  // 玉を取った：影は消えて、帰り道には出ない
  onOrbTaken() {
    this.enemies.forEach((e) => e.vanish());
  }

  // 触れているアイテム（なければ null）
  touchingItem(player) {
    return this.items.find((it) => Math.abs(player.x - it.x) < 14 && Math.abs(player.y - 14 - it.y) < 20) ?? null;
  }

  takeItem(item) {
    this.items = this.items.filter((it) => it !== item);
    GameState.set({ items: [...GameState.data.items, item.id] });
    const g = item.gfx;
    this.scene.tweens.killTweensOf(g);
    this.scene.tweens.add({ targets: g, y: g.y - 20, alpha: 0, duration: 400, onComplete: () => g.destroy() });
    return ITEMS[item.id].message;
  }

  // ↑で調べられる物が近くにあれば、その文面（文字列か、ページの配列）を返す関数を返す
  nearbyAction(player) {
    const note = this.notes.find((n) => Math.abs(player.x - n.x) < (n.rangeX ?? 26) && Math.abs(player.y - 14 - n.y) < (n.rangeY ?? 34));
    if (note) return () => this.readNote(note);
    if (GameState.data.items.includes('tape') && this.touchingFrame(player)) return () => this.measure();
    return null;
  }

  readNote(note) {
    let id = note.clue;
    if (note.kind === 'tv') {
      const orbs = Object.keys(GameState.data.orbs).filter((k) => PLANET_ORDER.includes(k)).length;
      id = orbs >= 5 ? 'tvNews' : 'tvStatic'; // 玉を5個集めた後だけ、砂嵐の向こうから声がする
    }
    remember(id);
    return CLUES[id];
  }

  measure() {
    remember(`measure-${this.planet.id}`);
    return measureText(this.planet.meters);
  }

  // 円の枠（いちばん外側の壁・床）に触れているか
  touchingFrame(player) {
    const b = player.body;
    const isFrame = (x, y) => {
      const t = this.layer.getTileAtWorldXY(x, y);
      return !!t && (t.index === T.FRAME_A || t.index === T.FRAME_B);
    };
    return isFrame(b.left - 3, b.bottom - 8) || isFrame(b.right + 3, b.bottom - 8) || isFrame(b.center.x, b.bottom + 4);
  }

  destroy(player) {
    if (player) player.windX = 0;
    this.colliders.forEach((c) => c.destroy());
    this.moon?.destroy();
    this.enemies.forEach((e) => e.destroy());
    this.objects.forEach((o) => o.destroy());
  }
}

function remember(clueId) {
  if (!GameState.data.clues.includes(clueId)) GameState.set({ clues: [...GameState.data.clues, clueId] });
}

function drawItem(scene, id, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(9);
  if (id === 'tape') {
    // 巻尺：黄色いケースと、少し出たテープ
    g.fillStyle(0xe8c030).fillCircle(0, 0, 6);
    g.fillStyle(0x6a5010).fillCircle(0, 0, 2);
    g.fillStyle(0xf4f0e0).fillRect(5, 2, 7, 2);
  } else if (id === 'rustyKey') {
    // 錆びた鍵
    g.lineStyle(2, 0x9a5a2a).strokeCircle(-5, 0, 3.5);
    g.fillStyle(0x9a5a2a).fillRect(-2, -1, 10, 2).fillRect(5, 1, 2, 3).fillRect(8, 1, 1, 2);
    g.fillStyle(0x6a3416).fillRect(1, -1, 2, 2);
  } else {
    g.fillStyle(0xffffff).fillCircle(0, 0, 5);
  }
  return g;
}

// 壁のカレンダー（背景）。月〜土の6マスと、黒く塗られた日曜の1マス
function drawCalendar(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(-1);
  g.fillStyle(0xf0ece0).fillRect(-17, -13, 34, 26);
  g.fillStyle(0xc84a3a).fillRect(-17, -13, 34, 6);
  g.fillStyle(0x333333).fillRect(-1, -16, 2, 4); // 吊るす釘
  for (let i = 0; i < 7; i++) {
    const cx = -15 + i * 4.4;
    g.fillStyle(i === 6 ? 0x000000 : 0x8a8a8a).fillRect(cx, -4, 3.4, i === 6 ? 15 : 3);
    if (i < 6) g.fillRect(cx, 2, 3.4, 3).fillRect(cx, 7, 3.4, 3);
  }
  return g;
}

// 床に落ちている封筒（水星）
function drawEnvelope(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(1);
  g.fillStyle(0xf2eee2).fillRect(-8, -1, 16, 7);
  g.lineStyle(1, 0xb8b2a0).lineBetween(-8, -1, 0, 3).lineBetween(8, -1, 0, 3);
  g.fillStyle(0xc84a3a).fillRect(-1, 2, 2, 2); // 封蝋
  return g;
}

// 床に落ちている紙切れ（火星）
function drawMemo(scene, x, y) {
  const g = scene.add.graphics({ x, y }).setDepth(1);
  g.fillStyle(0xd8c8a8).fillTriangle(-7, 6, 7, 4, 5, -1).fillTriangle(-7, 6, 5, -1, -6, 0);
  g.lineStyle(1, 0x9a6a4a).lineBetween(-4, 2, 3, 1).lineBetween(-4, 4, 4, 3);
  return g;
}
