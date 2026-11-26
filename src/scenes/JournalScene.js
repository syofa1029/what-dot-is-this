import Phaser from 'phaser';
import { FONT, displayHubName, displayRoomName } from '../config/planets.js';
import { JOURNAL_ROOMS, roomEntries } from '../config/journal.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';
import { drawOrbitDiagram } from '../objects/OrbitDiagram.js';

// 記録帳（DESIGN.md「記録帳」）。赤い部屋・惑星の部屋で C（または Tab）を押すと、その場面を止めて上に開く。
// 左に部屋の一覧（↑↓で選ぶ）、右にその部屋で読んだメモと観測者の言葉（手に入れた順。まだのところは「……」）。
// C / Tab / Esc / X で閉じて、元の場面に戻る。
//   部屋の名前は表示名のルールどおり（逃走パート以降は本当の名前）。まだ入ったことのない部屋は「……」
const LIST_X = 56;
const LIST_Y = 104;
const LIST_GAP = 38;
const PANEL_X = 300;
const PANEL_W = 610;
const PANEL_TOP = 92;
const PANEL_BOTTOM = 470;
// メモの種類の見分け（DESIGN.md「メモの種類」）：見出し・印の色・文字の色
const KIND_LOOK = {
  riddle: { label: '謎のヒント', mark: '#e0a848', text: '#f2d49a' },
  mechanism: { label: '仕掛けのヒント', mark: '#4ad8c8', text: '#e8dcd4' },
};
const DIAGRAM_S = 0.4; // 記録帳の砂時計の図の大きさ（一辺160px）

export class JournalScene extends Phaser.Scene {
  constructor() {
    super('Journal');
  }

  create(data) {
    this.from = data.from;
    const st = GameState.data;
    this.phase = st.phase;
    this.clues = st.clues ?? [];
    const visited = new Set([...(st.visited ?? []), ...Object.keys(st.orbs ?? {})]);
    this.rooms = JOURNAL_ROOMS.map((id) => {
      const e = roomEntries(id, this.clues);
      const known = id === 'hub' || visited.has(id) || e.read.length > 0;
      return { id, known, ...e };
    });

    this.add.rectangle(0, 0, 960, 540, 0x000000, 0.9).setOrigin(0);
    const g = this.add.graphics();
    g.lineStyle(2, 0x8a7a70, 0.9).strokeRect(24, 24, 912, 492);
    g.lineStyle(1, 0x4a403c, 1).lineBetween(PANEL_X - 26, 84, PANEL_X - 26, 480);
    this.add.text(48, 38, '記録帳', { fontFamily: FONT, fontSize: '26px', color: '#f2e6e0' });
    this.add
      .text(912, 494, '↑↓ 部屋を選ぶ　C / Tab / Esc 閉じる', { fontFamily: FONT, fontSize: '13px', color: '#8a7f7a' })
      .setOrigin(1, 1);

    // 部屋の一覧
    this.labels = this.rooms.map((r, i) => {
      const name = !r.known ? '……' : r.id === 'hub' ? displayHubName(this.phase) : displayRoomName(r.id, this.phase);
      const count = r.known ? `${r.read.length}` : '';
      const t = this.add.text(LIST_X + 22, LIST_Y + i * LIST_GAP, name, { fontFamily: FONT, fontSize: '19px', color: r.known ? '#e8dcd4' : '#5a5250' });
      const c = this.add.text(PANEL_X - 40, LIST_Y + i * LIST_GAP + 3, count, { fontFamily: FONT, fontSize: '13px', color: '#8a7f7a' }).setOrigin(1, 0);
      return { t, c, name };
    });
    this.pointer = this.add.text(LIST_X, LIST_Y, '▶', { fontFamily: FONT, fontSize: '17px', color: '#ff6a4a' });
    this.panel = this.add.container(0, 0);

    // はじめは今いる部屋
    const here = data.room && this.rooms.findIndex((r) => r.id === data.room);
    this.index = here > 0 ? here : 0;
    this.show();
    Sound.play('select');

    this.input.keyboard.on('keydown', (e) => {
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        const n = this.rooms.length;
        this.index = (this.index + (e.code === 'ArrowUp' ? n - 1 : 1)) % n;
        Sound.play('cursor');
        this.show();
      } else if (['KeyC', 'Tab', 'Escape', 'KeyX'].includes(e.code)) {
        e.preventDefault?.();
        this.close();
      }
    });
  }

  // 右の欄：選んだ部屋の名前と、項目（読んだもの → まだのところは「……」）
  show() {
    this.pointer.setY(LIST_Y + this.index * LIST_GAP);
    this.labels.forEach((l, i) => l.t.setColor(i === this.index ? '#ffffff' : this.rooms[i].known ? '#b8aca4' : '#5a5250'));
    const r = this.rooms[this.index];
    this.header?.destroy();
    this.header = this.add.text(PANEL_X, 46, this.labels[this.index].name, { fontFamily: FONT, fontSize: '22px', color: '#f2e6e0' });
    // メモの種類ごとに分けて並べる（謎のヒントが先、仕掛けのヒントが後）。見出しと印の色で見分ける
    const items = [];
    for (const g of r.groups) {
      items.push({ header: g.kind });
      for (const e of g.read) items.push({ id: e.id, text: e.text, read: true, kind: g.kind });
      for (let i = 0; i < g.unread; i++) items.push({ text: '……', read: false, kind: g.kind });
    }
    // 欄に収まるまで文字を小さくする
    for (const size of [16, 15, 14, 13, 12]) {
      this.panel.removeAll(true);
      let y = PANEL_TOP;
      for (const it of items) {
        const look = KIND_LOOK[it.kind ?? it.header];
        if (it.header) {
          const h = this.add.text(PANEL_X, y, look.label, { fontFamily: FONT, fontSize: `${size - 2}px`, color: look.mark });
          this.panel.add(h);
          y += h.height + Math.round(size * 0.4);
          continue;
        }
        const t = this.add.text(PANEL_X + 14, y, it.text, {
          fontFamily: FONT,
          fontSize: `${size}px`,
          color: it.read ? look.text : '#5a5250',
          lineSpacing: 5,
          wordWrap: { width: PANEL_W - 14, useAdvancedWrap: true },
        });
        const dot = this.add.text(PANEL_X, y, '◆', { fontFamily: FONT, fontSize: `${size - 6}px`, color: it.read ? look.mark : '#4a4240' }).setOrigin(0, -0.3);
        this.panel.add([dot, t]);
        y += t.height + Math.round(size * 0.8);
        if (it.id === 'saturnDiagram') {
          // 砂時計の台座の中の図を、文字ではなく図そのまま小さく
          const half = DIAGRAM_S * 200;
          const c = this.add.container(PANEL_X + 14 + half, y + half);
          drawOrbitDiagram(this, c, { s: DIAGRAM_S, labelSize: 10 });
          this.panel.add(c);
          y += half * 2 + Math.round(size * 0.8);
        }
      }
      if (y <= PANEL_BOTTOM) break;
    }
  }

  close() {
    if (this.closing) return;
    this.closing = true;
    Sound.play('cancel');
    const from = this.scene.get(this.from);
    this.scene.resume(this.from);
    from?.input?.keyboard?.resetKeys();
    from?.player?.unlock?.(); // 開いているあいだに押したキーは捨てる
    this.scene.stop();
  }
}

// 記録帳を開く（赤い部屋・惑星の部屋の update から。C か Tab が押されたとき）。room：はじめに選ぶ部屋
export function openJournal(scene, room) {
  if (scene.scene.isActive('Journal')) return;
  scene.scene.launch('Journal', { from: scene.scene.key, room });
  scene.scene.pause();
}
