// 天井付近を回る白い球（月）。上に乗ると運ばれる。
// 当たり判定は球の上の部分だけ（下をくぐる・横を通るときに押し出さない）。
// 中身のない円軌道なので、ステージ側で家具と重ならない半径を選ぶ（stages/earth.js）。
// 木星の4つの衛星も、同じ軌道を時計回りに回るこの足場（clockwise: true、tint で色を変える）。
// 天王星の回る足場（棒の両端の板）も、この足場（texture: 'spin-pad'）。
export class Moon {
  constructor(scene, { cx, cy, radius, period, startAngle = Math.PI / 2, clockwise = false, tint = null, scale = 1, texture = 'moon', body = null }) {
    this.scene = scene;
    this.cx = cx;
    this.cy = cy;
    this.radius = radius;
    // 角度の進む向き。y が下向きの画面では、角度が増えると時計回り（上 → 右 → 下 → 左）
    this.omega = ((Math.PI * 2) / period) * (clockwise ? 1 : -1); // 既定は反時計回り（下 → 右 → 上 → 左）
    this.angle = startAngle;
    const [x, y] = this.pointAt(this.angle);
    this.sprite = scene.physics.add.sprite(x, y, texture).setDepth(8).setImmovable(true);
    this.sprite.body.setAllowGravity(false);
    // body：当たり判定 { w, h, ox, oy }（天王星の回る足場の板など、月以外の絵のとき）
    if (body) this.sprite.body.setSize(body.w, body.h).setOffset(body.ox, body.oy);
    else this.sprite.body.setSize(30, 10).setOffset(5, 1);
    if (tint !== null) this.sprite.setTint(tint);
    if (scale !== 1) this.sprite.setScale(scale); // 当たり判定（上の部分）も一緒に大きくなる
    this.lastRide = -9999;
  }

  pointAt(a) {
    return [this.cx + this.radius * Math.cos(a), this.cy + this.radius * Math.sin(a)];
  }

  // 乗っているプレイヤーを、物理の衝突で運ぶ（横は Arcade の friction、縦は下の update で吸い付かせる）
  // 下からはすり抜けて、上から降りたときだけ乗れる（一方通行の足場）
  addRider(player) {
    const s = this.sprite;
    return this.scene.physics.add.collider(
      player,
      s,
      () => {
        if (player.body.touching.down && s.body.touching.up) this.lastRide = this.scene.time.now;
      },
      () => player.body.velocity.y >= s.body.velocity.y - 1 && player.body.prev.y + player.body.height <= s.body.prev.y + 6,
    );
  }

  update(time, delta, player) {
    this.angle += this.omega * (delta / 1000);
    const a = this.angle;
    const [tx, ty] = this.pointAt(a);
    const s = this.sprite;
    // 軌道の接線方向の速度 ＋ ずれの補正。d/dt (R cos a, R sin a) = R ω (-sin a, cos a)
    const v = this.radius * this.omega;
    s.body.setVelocity(-v * Math.sin(a) + (tx - s.x) * 4, v * Math.cos(a) + (ty - s.y) * 4);

    // 下っているときも足が離れないように（ジャンプ中は除く）
    if (player && time - this.lastRide < 120 && player.body.velocity.y >= 0 && s.body.velocity.y > 0) {
      player.body.setVelocityY(s.body.velocity.y + 20);
    }
  }

  destroy() {
    this.sprite.destroy();
  }
}
