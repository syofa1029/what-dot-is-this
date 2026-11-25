import { PAD, T } from '../systems/CircleMap.js';
import { TILE, PLANET_ORDER } from '../config/planets.js';
import { CLUES, ITEMS, measureText } from '../config/clues.js';
import { GameState } from '../systems/GameState.js';
import { Moon } from './Moon.js';

// 惑星の部屋の中身のうち、タイル以外のもの（月・アイテム・調べられる物・巻尺での測定）。
// stages/*.js の moon / items / notes を読んで置く。座標は「円の左上 = (0,0)」のタイル座標。
export class RoomFeatures {
  constructor(scene, { planet, stage, cm, mapX, mapY, layer, player }) {
    this.scene = scene;
    this.planet = planet;
    this.layer = layer;
    this.toWorld = (col, row) => [mapX + (PAD + col) * TILE, mapY + (PAD + row) * TILE];
    this.objects = [];
    this.colliders = [];

    // 月
    this.moon = null;
    if (stage?.moon) {
      const [cx, cy] = this.toWorld(cm.R, cm.R);
      this.moon = new Moon(scene, { cx, cy, radius: stage.moon.radius * TILE, period: stage.moon.period });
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
      return { ...n, x, y };
    });
  }

  update(time, delta, player) {
    this.moon?.update(time, delta, player);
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

  // ↑で調べられる物が近くにあれば、その文面を返す関数を返す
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

  destroy() {
    this.colliders.forEach((c) => c.destroy());
    this.moon?.destroy();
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
