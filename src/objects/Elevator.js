import { FONT, displayCounterLabel } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';

// PlanetStageScene の左端につながったエレベーター内部（別シーンにしない）。
// ワールド座標で固定：床の上面が y = 0、右の壁（扉）の外側が x = MAP_X。
// 惑星の部屋はこの右側に、扉の床の高さをそろえて組み立てる。
export const ELEV = {
  WALL: 16,
  WIDTH: 256, // 外寸
  HEIGHT: 96, // 内側の高さ
  DOOR_H: 64,
  MAP_X: 256, // ここから右が惑星の部屋
  SPAWN_X: 30, // 太陽側（左）から入ったときの位置
  PANEL_X: 66,
};

export class Elevator {
  constructor(scene) {
    this.scene = scene;
    const { WALL, WIDTH, HEIGHT, DOOR_H } = ELEV;
    const top = -HEIGHT - WALL;
    this.isOpen = false;

    // 見た目
    const g = scene.add.graphics().setDepth(6);
    g.fillStyle(0x15131a).fillRect(0, top, WIDTH, HEIGHT + WALL * 2); // 外殻
    g.fillStyle(0x2a2632).fillRect(WALL, -HEIGHT, WIDTH - WALL * 2, HEIGHT); // 奥の壁
    g.fillStyle(0x34303e);
    for (let x = WALL + 28; x < WIDTH - WALL; x += 40) g.fillRect(x, -HEIGHT, 2, HEIGHT);
    g.fillStyle(0x5b5e6a).fillRect(0, 0, WIDTH, 3); // 床
    g.fillStyle(0x3c3e47).fillRect(0, 3, WIDTH, WALL - 3);
    // 左の扉（太陽側・閉じたまま）
    g.fillStyle(0x6a1a14).fillRect(2, -DOOR_H, WALL - 4, DOOR_H);
    g.fillStyle(0xd04020).fillRect(5, -DOOR_H + 6, 6, 3);
    // 操作盤
    const px = ELEV.PANEL_X;
    g.fillStyle(0x0d0c10).fillRect(px - 9, -58, 18, 28);
    g.fillStyle(0x8a8e9c).fillRect(px - 8, -57, 16, 26);
    g.fillStyle(0xe0b040).fillCircle(px, -50, 3); // 回す
    g.fillStyle(0xd04020).fillCircle(px, -39, 3); // 太陽へ
    g.fillStyle(0x8a8e9c).fillRect(px - 1, -30, 2, 30); // 支柱
    // 公転数の表示板
    g.fillStyle(0x000000).fillRect(96, -88, 112, 22);
    g.lineStyle(1, 0x5b5e6a).strokeRect(96, -88, 112, 22);

    this.counter = scene.add
      .text(152, -77, '', { fontFamily: FONT, fontSize: '13px', color: '#ff5a3a' })
      .setOrigin(0.5)
      .setDepth(7);

    // 右の扉（見た目）
    this.doorGfx = scene.add
      .rectangle(WIDTH - WALL, -DOOR_H, WALL, DOOR_H, 0xb8b2a0)
      .setOrigin(0)
      .setDepth(7)
      .setStrokeStyle(1, 0x6b6658);

    // 当たり判定（静的な四角）
    this.solids = scene.physics.add.staticGroup();
    const wall = (x, y, w, h) => {
      const z = scene.add.zone(x + w / 2, y + h / 2, w, h);
      this.solids.add(z);
      return z;
    };
    wall(0, top, WALL, HEIGHT + WALL * 2); // 左
    wall(0, top, WIDTH, WALL); // 天井
    wall(0, 0, WIDTH, WALL); // 床
    wall(WIDTH - WALL, -HEIGHT, WALL, HEIGHT - DOOR_H); // 扉の上の壁
    this.doorBody = wall(WIDTH - WALL, -DOOR_H, WALL, DOOR_H);

    this.hint = scene.add
      .text(px, -76, '↑', { fontFamily: FONT, fontSize: '14px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(11)
      .setVisible(false);
  }

  // 逃走パート：「太陽の部屋へ戻る」の赤いボタンが溶けている（もう押せない）
  setMelted(on) {
    if (!on || this.melted) return;
    const px = ELEV.PANEL_X;
    const g = this.scene.add.graphics().setDepth(6.5);
    g.fillStyle(0x2a0a06).fillEllipse(px, -38, 10, 7);
    g.fillStyle(0x5a1a0e).fillEllipse(px - 1, -39, 6, 4);
    g.fillStyle(0x2a0a06).fillRect(px - 2, -36, 2, 6).fillRect(px + 2, -36, 1, 9).fillRect(px - 4, -36, 1, 4);
    this.melted = g;
  }

  // 逃走パート：持っている星珠の数（「星珠 3 / 7」）
  setStarOrbs(n) {
    if (!this.starText) {
      this.starText = this.scene.add
        .text(152, -58, '', { fontFamily: FONT, fontSize: '11px', color: '#9ae8ff' })
        .setOrigin(0.5)
        .setDepth(7);
    }
    this.starText.setText(n === null ? '' : `星珠 ${n} / 7`);
  }

  setCount(n) {
    this.counter.setText(`${displayCounterLabel(GameState.data.phase)}  ${String(n).padStart(4, '0')}`);
  }

  isAtPanel(player) {
    return Math.abs(player.x - ELEV.PANEL_X) < 22 && player.y <= 1 && player.y > -ELEV.HEIGHT;
  }

  isInside(player) {
    return player.x < ELEV.WIDTH && player.y <= 1 && player.y > -ELEV.HEIGHT;
  }

  _tweenDoor(scaleY, ms) {
    return new Promise((resolve) => {
      this.scene.tweens.add({ targets: this.doorGfx, scaleY, duration: ms, ease: 'Sine.easeInOut', onComplete: resolve });
    });
  }

  async open(ms = 450) {
    if (this.isOpen) return;
    this.isOpen = true;
    Sound.play('doorOpen');
    await this._tweenDoor(0, ms);
    this.doorBody.body.enable = false;
  }

  async close(ms = 350) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.doorBody.body.enable = true;
    Sound.play('doorClose');
    await this._tweenDoor(1, ms);
  }
}
