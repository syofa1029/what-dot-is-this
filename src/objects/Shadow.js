// 火星の2体の影。触れるとミス。
//   phobos（恐怖）：速いが直線的。横一直線に往復し、壁に当たると折り返す
//   deimos（敗走）：遅いが壁をすり抜け、プレイヤーにゆっくり近づく。部屋の円の外には出ない
export class Shadow {
  constructor(scene, { type, x, y, speed, layer, room }) {
    this.scene = scene;
    this.type = type;
    this.home = { x, y };
    this.speed = speed;
    this.room = room; // { cx, cy, r }：ダイモスが出られない範囲
    this.sprite = scene.physics.add.sprite(x, y, type).setDepth(9);
    this.sprite.body.setAllowGravity(false);
    if (type === 'phobos') {
      this.sprite.body.setSize(18, 12);
      this.tileCollider = scene.physics.add.collider(this.sprite, layer);
    } else {
      this.sprite.body.setCircle(9, 4, 4);
      scene.tweens.add({ targets: this.sprite, alpha: { from: 0.65, to: 1 }, duration: 900, yoyo: true, repeat: -1 });
    }
    this.reset();
  }

  reset() {
    const s = this.sprite;
    s.body.reset(this.home.x, this.home.y);
    this.dir = -1;
    if (this.type === 'phobos') s.setVelocity(this.dir * this.speed, 0);
    else s.setVelocity(0, 0);
  }

  update(player, active) {
    const s = this.sprite;
    if (!active) {
      s.setVelocity(0, 0);
      return;
    }
    if (this.type === 'phobos') {
      if (s.body.blocked.left) this.dir = 1;
      else if (s.body.blocked.right) this.dir = -1;
      s.setVelocity(this.dir * this.speed, 0);
      s.setFlipX(this.dir > 0);
    } else {
      const dx = player.x - s.x;
      const dy = player.y - 14 - s.y;
      const d = Math.hypot(dx, dy) || 1;
      s.setVelocity((dx / d) * this.speed, (dy / d) * this.speed);
      // 円の外（暗黒）へは出ない
      const ox = s.x - this.room.cx;
      const oy = s.y - this.room.cy;
      const od = Math.hypot(ox, oy);
      if (od > this.room.r) s.body.reset(this.room.cx + (ox / od) * this.room.r, this.room.cy + (oy / od) * this.room.r);
    }
  }

  // 玉を取ったら消える（帰り道には出ない）
  vanish() {
    this.gone = true;
    this.sprite.body.enable = false;
    this.scene.tweens.killTweensOf(this.sprite);
    this.scene.tweens.add({ targets: this.sprite, alpha: 0, scale: 1.8, duration: 900, onComplete: () => this.sprite.setVisible(false) });
  }

  destroy() {
    this.tileCollider?.destroy();
    this.sprite.destroy();
  }
}
