// ストーリーモードとチャレンジモード（DESIGN.md「モード」）。
//
//   ストーリー：攻撃を受けても死なない。少し弾かれ、1秒ほど点滅して無敵。受けた回数（被弾）を数える
//   チャレンジ：同じく弾かれて点滅するが、HEARTS 回（config/rules.js）受けたら死亡 →「これ何点？」からやり直し。タイムを計る
//
//   Run.isChallenge()          今がチャレンジモードか
//   Run.hit(scene, player, o)  攻撃を受けた。無敵のあいだは何もしない（'ignored'）。死亡したら 'dead'、それ以外は 'hit'
//                              o.knock：{ vx, vy } 弾く速さ（null なら弾かない）、o.blink：点滅させる絵（省略時は player）
//                              o.push：弾く代わりに呼ぶ関数（マグマ・溶岩で前へ押し出す）
//   Run.invulnerable(scene, player)  点滅中（無敵）か
//   Run.startTimer() / stopTimer() / elapsed() / format(ms)   チャレンジのタイム
//   Run.startChallenge(scene)  チャレンジを「これ何点？」から始める（死亡したときも）
//
// 「攻撃」は、ボス戦・逃走パート・フィナーレの攻撃、敵、マグマ、溶岩、雷。探索の落下・息切れなどは、今までどおりのミス。
import { PLANET_ORDER } from '../config/planets.js';
import { HEARTS } from '../config/rules.js';
import { GameState } from './GameState.js';
import { Sound } from './Sound.js';
import { hitStop } from './Feel.js';

export const INVULN_MS = 1000;
// チャレンジでは、正解のあとのムービーや会話を最初から飛ばせる（見たことにしておく）
const TALK_KEYS = ['t12', 't23', 'ultimate'];

let timer = { start: null, stop: null };

export const Run = {
  isChallenge() {
    return GameState.data.mode === 'challenge';
  },

  hits() {
    return GameState.data.hits ?? 0;
  },

  hearts() {
    return Math.max(0, HEARTS - this.hits());
  },

  invulnerable(scene, player) {
    return scene.time.now < (player.hurtUntil ?? 0);
  },

  hit(scene, player, { knock = null, blink = null, push = null } = {}) {
    if (this.invulnerable(scene, player) || scene.__dying) return 'ignored';
    player.hurtUntil = scene.time.now + INVULN_MS;
    const hits = this.hits() + 1;
    GameState.set({ hits });
    Sound.play('hurt');
    hitStop(scene, 70);
    const cam = scene.cameras.main;
    cam.flash(140, 200, 40, 30);
    cam.shake(180, 0.006);
    if (this.isChallenge() && hits >= HEARTS) {
      this.die(scene, player);
      return 'dead';
    }
    if (push) push();
    else if (knock) player.knock?.(knock.vx, knock.vy);
    const target = blink ?? player;
    scene.tweens.killTweensOf(target, 'alpha');
    target.alpha = 1;
    scene.tweens.add({
      targets: target,
      alpha: { from: 0.2, to: 1 },
      duration: 90,
      yoyo: false,
      repeat: Math.floor(INVULN_MS / 90) - 1,
      onComplete: () => (target.alpha = 1),
    });
    return 'hit';
  },

  // チャレンジ：5回目で死亡。画面が止まって暗転し、「これ何点？」から（タイムも被弾も最初から）
  die(scene, player) {
    scene.__dying = true;
    scene.events.once('shutdown', () => (scene.__dying = false));
    scene.busy = true;
    player.lock?.();
    player.body?.setVelocity?.(0, 0);
    player.body?.setAllowGravity?.(false);
    player.setTint?.(0x5a1010);
    Sound.play('miss');
    this.stopTimer();
    scene.game.events.emit('run-dead');
    const cam = scene.cameras.main;
    cam.shake(400, 0.01);
    scene.time.delayedCall(1500, () => cam.fadeOut(600, 0, 0, 0));
    scene.time.delayedCall(2200, () => this.startChallenge(scene));
  },

  // チャレンジを始める（タイトルから・死亡したとき）。玉が8個はまって「これ何点？」が出たところから
  startChallenge(scene) {
    if (GameState.mode !== 'challenge') GameState.use('challenge');
    GameState.reset();
    GameState.set({
      orbs: Object.fromEntries(PLANET_ORDER.map((id) => [id, 'placed'])),
      seenIntroA: true,
      seenIntroB: true,
      seenFinale: true,
      bossTalkSeen: [...TALK_KEYS],
      cleared: true,
    });
    timer = { start: null, stop: null };
    scene.game.events.emit('run-reset');
    scene.scene.start('SunHub', { from: 'challenge' });
  },

  startTimer() {
    if (!this.isChallenge() || timer.start !== null) return;
    timer = { start: performance.now(), stop: null };
  },

  stopTimer() {
    if (timer.start !== null && timer.stop === null) timer.stop = performance.now();
    return this.elapsed();
  },

  timerRunning() {
    return timer.start !== null && timer.stop === null;
  },

  elapsed() {
    if (timer.start === null) return 0;
    return (timer.stop ?? performance.now()) - timer.start;
  },

  // 03:42.15
  format(ms) {
    const cs = Math.floor(ms / 10);
    const m = Math.floor(cs / 6000);
    const s = Math.floor(cs / 100) % 60;
    const c = cs % 100;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
  },

  // チャレンジのクリア：ベストを更新したら true
  recordClear() {
    const t = this.stopTimer();
    const best = GameState.data.bestTime;
    const isBest = best === null || best === undefined || t < best;
    if (isBest) GameState.set({ bestTime: t, bestHits: this.hits() });
    return { time: t, hits: this.hits(), isBest };
  },
};
