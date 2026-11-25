// 手ざわり（操作の気持ちよさ）の演出。DESIGN.md「演出」。見た目だけで、難しさ（速さ・当たり判定・予告の時間）は変えない。
//
//   hitStop(scene, ms)        ほんの一瞬、時間を止める（物理・トゥイーン・タイマー。シーンの update は scene.__hitStop を見て止まる）
//   dust(scene, x, y, o)      足元の小さな土ぼこり
//   sparkle(scene, x, y, o)   光の粒が散る（玉を拾ったとき）
//   shockRing(scene, x, y, o) 輪の衝撃波（ボスの目を踏んだとき）

export function hitStop(scene, ms) {
  if (scene.__hitStop) return;
  scene.__hitStop = true;
  scene.physics.world.pause();
  scene.tweens.timeScale = 0;
  scene.time.timeScale = 0;
  // 実際の時間で戻す（止めているあいだはシーンの時計も止まっているため）
  setTimeout(() => {
    scene.__hitStop = false;
    if (!scene.sys || !scene.sys.isActive()) return;
    scene.physics.world.resume();
    scene.tweens.timeScale = 1;
    scene.time.timeScale = 1;
  }, ms);
}

export function dust(scene, x, y, { count = 6, spread = 1, color = 0xcfc2b4, depth = 11 } = {}) {
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const d = scene.add.circle(x + side * (2 + Math.random() * 4), y - 1, 1.5 + Math.random() * 1.8, color, 0.75).setDepth(depth);
    scene.tweens.add({
      targets: d,
      x: d.x + side * (8 + Math.random() * 12) * spread,
      y: y - 3 - Math.random() * 6,
      alpha: 0,
      scale: 0.4,
      duration: 260 + Math.random() * 160,
      ease: 'Quad.easeOut',
      onComplete: () => d.destroy(),
    });
  }
}

export function sparkle(scene, x, y, { count = 16, color = 0xfff4c0, depth = 30 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
    const r = 18 + Math.random() * 22;
    const s = scene.add.rectangle(x, y, 2, 2, i % 3 ? color : 0xffffff).setDepth(depth);
    scene.tweens.add({
      targets: s,
      x: x + Math.cos(a) * r,
      y: y + Math.sin(a) * r - 6,
      alpha: 0,
      duration: 500 + Math.random() * 300,
      ease: 'Cubic.easeOut',
      onComplete: () => s.destroy(),
    });
  }
}

export function shockRing(scene, x, y, { color = 0xfff0c0, radius = 70, depth = 40 } = {}) {
  const g = scene.add.graphics().setDepth(depth);
  const o = { r: 6, a: 1 };
  scene.tweens.add({
    targets: o,
    r: radius,
    a: 0,
    duration: 380,
    ease: 'Cubic.easeOut',
    onUpdate: () => {
      g.clear();
      g.lineStyle(3, color, o.a).strokeCircle(x, y, o.r);
      g.lineStyle(1, 0xffffff, o.a * 0.8).strokeCircle(x, y, o.r * 0.7);
    },
    onComplete: () => g.destroy(),
  });
}
