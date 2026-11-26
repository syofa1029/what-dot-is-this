// 回し車（EscapeWheelScene）の星ごとの障害物と演出。段階Cで中身を足す。
// 座標はすべてコースの位置 s（前への距離 px）と、床からの高さ h（px、上が正）。
//
// シーンが使うもの
//   holes   床の穴 [{ s, w }]（落ちるとミス。s と w は16の倍数）
//   blocks  床の上の固い物 [{ s, w, h0, h1, color, look }]（当たり判定あり）
//   update(time, dt, player)  毎フレーム（風・水・反転などを player に決める。ミスなら scene.miss()）
//   drawBack(g) / drawFront(g)  トンネルを描いたあと・プレイヤーを描いたあとに足す絵
//   reset()   ミスしてやり直すとき
//   destroy()
export class WheelFeatures {
  constructor(scene, id, cfg) {
    this.scene = scene;
    this.id = id;
    this.cfg = cfg;
    this.holes = [];
    this.blocks = [];
    this.objects = [];
  }

  update() {}

  drawBack() {}

  drawFront() {}

  reset() {}

  destroy() {
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
  }
}
