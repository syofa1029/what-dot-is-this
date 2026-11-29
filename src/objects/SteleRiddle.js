import { allOrbsPlaced } from '../systems/Progress.js';
import { FONT, PLANET_ORDER } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { judgeAnswer } from '../systems/Answer.js';
import { drawOrb } from '../systems/Orbs.js';
import { Run } from '../systems/Run.js';
import { subtitle } from '../systems/Cutscene.js';
import { Sound } from '../systems/Sound.js';

// 石碑の謎解き（DESIGN.md「石碑」「謎解き」）。赤い部屋（SunHubScene）が使う。
//   - 8個そろうと、玉は穴にはまったまま石碑がかすかに光り、「これ何点？」が浮かぶ
//   - 「これ何点？」の入力と判定。不正解の回数・2回目のヒント（黒い染み）・3回目のバッドエンド
//   - 正解すると、玉が穴から浮かび上がって石碑のまわりを公転し始める（答える前に見せるとヒントが強すぎるため、正解の後だけ）
//   - 遮光フィルター越しに見る（赤い霧が晴れて、部屋が巨大な球に、石碑がその表面の黒い点に見える）
// 画面の文字には「太陽」「黒点」を出さない（返事の表 config/riddle-answers.js の文面だけは DESIGN.md の例外）。
export class SteleRiddle {
  /**
   * @param scene  SunHubScene
   * @param stele  { x, top, w, h, holes }：石碑の中心のx、上端のy、幅、高さ、穴の位置と大きさ
   */
  constructor(scene, stele) {
    this.scene = scene;
    this.stele = stele;
    this.center = { x: stele.x, y: stele.top + stele.h / 2 };

    // 公転の軌道（内側から水・金・地・火・木・土・天・海の順）。横長の楕円で、奥側は石碑の後ろを通る
    this.orbits = PLANET_ORDER.map((id, i) => ({
      id,
      rx: 150 + i * 22,
      ry: (150 + i * 22) * 0.32,
      speed: 0.9 / (1 + i * 0.45), // 内側ほど速い
      angle: i * 0.8,
      r: stele.holes[id].r - 1,
      gfx: null,
    }));
    this.orbitLines = scene.add.graphics().setDepth(-0.6);
    this.orbiting = false;

    // 8個そろった石碑のかすかな光（ゆっくり明滅する、石碑のまわりの赤い光）
    this.glow = scene.add.graphics().setDepth(-0.7).setVisible(false);
    for (let k = 3; k >= 1; k--) {
      this.glow.fillStyle(0xff6030, 0.08).fillRoundedRect(stele.x - stele.w / 2 - k * 7, stele.top - k * 7, stele.w + k * 14, stele.h + k * 7, 10);
    }
    scene.tweens.add({ targets: this.glow, alpha: { from: 0.5, to: 1 }, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // 石碑の表面の文字と、黒い染み（2回間違えたときのヒント）
    this.engraving = scene.add
      .text(stele.x, stele.top + stele.h - 40, 'これ何点？', { fontFamily: FONT, fontSize: '22px', color: '#c8301c' })
      .setOrigin(0.5)
      .setDepth(1)
      .setVisible(false);
    scene.tweens.add({ targets: this.engraving, alpha: { from: 0.55, to: 1 }, duration: 1400, yoyo: true, repeat: -1 });
    this.stain = scene.add.graphics().setDepth(1.5).setVisible(false);
    drawStain(this.stain, stele.x, stele.top + stele.h * 0.55);

    // 間違えるたびに強まる赤い光（画面全体）
    this.redLight = scene.add.rectangle(0, 0, 960, 540, 0xff2010, 0).setOrigin(0).setScrollFactor(0).setDepth(24);

    this.refresh();
  }

  // 8個とも穴にはまっているか（判定は systems/Progress.js にまとめてある）
  static allPlaced() {
    return allOrbsPlaced(GameState.data.orbs);
  }

  // 保存されている状態に合わせて見た目をそろえる（正解する前は、8個そろっていても玉は穴にはまったまま）
  refresh() {
    const aligned = SteleRiddle.allPlaced();
    this.glow.setVisible(aligned);
    this.engraving.setVisible(aligned);
    this.stain.setVisible(GameState.data.wrongAnswers >= 2);
    this.redLight.setAlpha(Math.min(0.3, GameState.data.wrongAnswers * 0.1));
  }

  // 8個目がはまった：石碑がかすかに光り、表面に「これ何点？」が浮かぶ（玉は穴にはまったまま）
  async awaken() {
    const scene = this.scene;
    this.glow.setVisible(true);
    scene.cameras.main.flash(500, 255, 120, 60);
    scene.cameras.main.shake(600, 0.002);
    this.engraving.setVisible(true).setAlpha(0);
    await new Promise((r) => scene.tweens.add({ targets: this.engraving, alpha: 1, duration: 900, onComplete: r }));
  }

  orbitPos(o) {
    return { x: this.center.x + Math.cos(o.angle) * o.rx, y: this.center.y + Math.sin(o.angle) * o.ry };
  }

  update(time, delta) {
    if (!this.orbiting || this.frozen) return; // frozen：ボス戦前のムービーで、すべてが止まる
    for (const o of this.orbits) {
      if (o.animating) continue;
      o.angle += o.speed * (delta / 1000);
      const p = this.orbitPos(o);
      // 奥（上側）を通るときは石碑の後ろ、手前は前
      o.gfx.setPosition(p.x, p.y).setDepth(Math.sin(o.angle) < 0 ? -0.5 : 2);
    }
  }

  // 正解した：はまっていた玉が穴から浮かび上がり、石碑のまわりの軌道へ移って公転し始める
  async alignAnimation(clearHoleOrbs) {
    const scene = this.scene;
    this.orbiting = true;
    this.orbitLines.clear();
    clearHoleOrbs();
    const moves = this.orbits.map((o, i) => {
      const h = this.stele.holes[o.id];
      o.gfx = o.gfx ?? scene.add.graphics();
      o.gfx.clear();
      drawOrb(o.gfx, o.id, 0, 0, o.r);
      o.gfx.setPosition(h.x, h.y).setDepth(2);
      o.animating = true;
      const target = this.orbitPos(o);
      return new Promise((resolve) => {
        scene.tweens.chain({
          targets: o.gfx,
          tweens: [
            { y: h.y - 46, duration: 600, delay: i * 120, ease: 'Sine.easeOut' },
            { x: target.x, y: target.y, duration: 900, ease: 'Sine.easeInOut' },
          ],
          onComplete: () => {
            o.animating = false;
            resolve();
          },
        });
      });
    });
    scene.cameras.main.shake(1400, 0.002);
    await Promise.all(moves);
    this.orbitLines.lineStyle(1, 0x2a0805, 0.6);
    for (const o of this.orbits) this.orbitLines.strokeEllipse(this.center.x, this.center.y, o.rx * 2, o.ry * 2);
  }

  // 「これ何点？」の入力欄。答えの文字列（Esc なら null）を返す。日本語入力（IME）が使えるよう、本物の input 要素を重ねる
  prompt() {
    const scene = this.scene;
    const panel = scene.add.container(480, 230).setScrollFactor(0).setDepth(990);
    const bg = scene.add.rectangle(0, 0, 440, 170, 0x000000, 0.88).setStrokeStyle(2, 0xc8301c);
    const q = scene.add.text(0, -52, 'これ何点？', { fontFamily: FONT, fontSize: '26px', color: '#f4ece6' }).setOrigin(0.5);
    const help = scene.add
      .text(0, 58, 'Enter で答える　Esc でやめる', { fontFamily: FONT, fontSize: '14px', color: '#a89890' })
      .setOrigin(0.5);
    panel.add([bg, q, help]);
    Run.startTimer(); // チャレンジモード：タイムは、入力欄がはじめて出た瞬間から
    return openTextInput(scene, { x: 480 - 150, y: 230 - 20, width: 300, height: 40 }).then((v) => {
      panel.destroy();
      return v;
    });
  }

  // 答えを判定して、反応を見せる。戻り値は judgeAnswer の kind か 'badEnd'
  async answer(text, say) {
    const scene = this.scene;
    const r = judgeAnswer(text);
    if (r.kind === 'empty') return 'empty';
    if (r.kind === 'correct') return 'correct';
    if (r.kind === 'close' || r.kind === 'oogiri') {
      // 惜しい・大喜利：石碑の奥から返事（まだ封印の中にいる、ボスの声）。不正解に数えない
      await this.reply(r.message);
      return r.kind;
    }
    // 不正解に数える：赤い光が強まる
    const wrong = GameState.data.wrongAnswers + 1;
    GameState.set({ wrongAnswers: wrong });
    scene.cameras.main.flash(300, 255, 40, 20);
    scene.cameras.main.shake(300, 0.006);
    this.refresh();
    await say(r.message);
    if (wrong === 2) {
      // 2回目：石碑の表面に黒い染みがにじむ（ヒント）
      this.stain.setVisible(true).setAlpha(0);
      await new Promise((res) => scene.tweens.add({ targets: this.stain, alpha: 1, duration: 1600, onComplete: res }));
      await say('石碑の表面に、黒い染みがにじみ出てきた……。');
    }
    if (wrong >= 3) return 'badEnd';
    return r.kind;
  }

  // 石碑の奥からの返事：石碑がぼうっと赤く光り、低い声で、赤みのある字幕
  async reply(text) {
    const scene = this.scene;
    Sound.play('voice');
    const was = this.glow.visible;
    this.glow.setVisible(true);
    scene.cameras.main.shake(260, 0.002);
    const pulse = scene.tweens.add({ targets: this.engraving, scale: { from: 1, to: 1.12 }, duration: 260, yoyo: true });
    await subtitle(scene, text, { voice: 'boss', hold: 1300, y: 470 });
    pulse.stop();
    this.engraving.setScale(1);
    this.glow.setVisible(was || SteleRiddle.allPlaced());
  }

  // 3回目：探索者が黒い染みになって消える。そのあと不正解の回数を戻して、もう一度答えられる
  async badEnd(player, say) {
    const scene = this.scene;
    const cam = scene.cameras.main;
    player.lock();
    player.setTintFill(0x000000);
    cam.shake(1600, 0.004);
    await new Promise((r) => scene.tweens.add({ targets: player, scaleY: 0.12, scaleX: 2.4, duration: 1400, ease: 'Cubic.easeIn', onComplete: r }));
    await new Promise((r) => scene.tweens.add({ targets: player, alpha: 0, duration: 900, onComplete: r }));
    // 真っ黒な幕（メッセージ欄 1000 より下、ほかのすべてより上）を下ろして、文字を出す
    const blackout = scene.add.rectangle(0, 0, 960, 540, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(999).setAlpha(0);
    await new Promise((r) => scene.tweens.add({ targets: blackout, alpha: 1, duration: 700, onComplete: r }));
    const msg = scene.add
      .text(480, 250, '探索者は、黒い染みになって消えた。', { fontFamily: FONT, fontSize: '26px', color: '#f4ece6' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(999.5)
      .setAlpha(0);
    const sub = scene.add
      .text(480, 300, '― BAD END ―', { fontFamily: FONT, fontSize: '18px', color: '#c8301c' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(999.5)
      .setAlpha(0);
    await new Promise((r) => scene.tweens.add({ targets: [msg, sub], alpha: 1, duration: 900, onComplete: r }));
    await new Promise((r) => scene.time.delayedCall(2200, r));
    await say('……もう一度、答えを入力できる。');
    // 元に戻す（不正解の回数もリセット）
    msg.destroy();
    sub.destroy();
    GameState.set({ wrongAnswers: 0 });
    this.refresh();
    this.stain.setVisible(false);
    player.clearTint();
    player.setScale(1).setAlpha(1);
    player.body.reset(this.stele.x - 150, player.body.bottom);
    await new Promise((r) => scene.tweens.add({ targets: blackout, alpha: 0, duration: 600, onComplete: r }));
    blackout.destroy();
  }

  // 遮光フィルター越しに見る：赤い霧が晴れ、部屋が巨大な球に、石碑がその表面の黒い点に見える
  async filterView(say) {
    const scene = this.scene;
    await say('遮光フィルターを目に当てた。');
    const c = scene.add.container(480, 270).setScrollFactor(0).setDepth(980).setAlpha(0).setScale(3.2);
    const space = scene.add.rectangle(0, 0, 960 * 4, 540 * 4, 0x000000);
    const sphere = scene.add.graphics();
    const R = 1150;
    const cy = R - 70; // 球のてっぺんが画面の中ほどに来る
    const shades = [0x6a2a08, 0x8a3a0c, 0xa84c12, 0xc06018, 0xd07020, 0xd87c26];
    shades.forEach((col, i) => sphere.fillStyle(col).fillCircle(0, cy, R * (1 - i * 0.012)));
    // 粒々の模様
    for (let i = 0; i < 260; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.1;
      const d = R * (0.86 + Math.random() * 0.13);
      sphere.fillStyle(Math.random() < 0.5 ? 0xe08a34 : 0xb85a18, 0.6).fillCircle(Math.cos(a) * d, cy + Math.sin(a) * d, 2 + Math.random() * 4);
    }
    // 石碑＝表面の黒い点（まわりにうすい縁）
    const dot = scene.add.graphics();
    dot.fillStyle(0x4a1c06).fillCircle(0, 30, 15);
    dot.fillStyle(0x000000).fillCircle(0, 30, 8);
    c.add([space, sphere, dot]);
    await new Promise((r) => scene.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 1800, ease: 'Cubic.easeOut', onComplete: r }));
    await say('赤い霧が、すうっと晴れていく。\n……ここは、果てしなく大きな球の表面だった。');
    await say('石碑は、その表面にぽつんと浮かぶ、小さな黒い点に見える。');
    await new Promise((r) => scene.tweens.add({ targets: c, alpha: 0, duration: 900, onComplete: r }));
    c.destroy();
    if (!GameState.data.clues.includes('filterView')) GameState.set({ clues: [...GameState.data.clues, 'filterView'] });
  }

  // 正解：ボス戦はまだないので、ここで止める
  // 闇の部屋（ボス戦前のムービーの5）：赤いものと、石碑のまわりを回っていた玉を消す（玉は白く輝く玉のまわりへ移る）
  hideForDarkRoom() {
    this.frozen = true;
    this.orbitLines.setVisible(false);
    for (const o of this.orbits) o.gfx?.setVisible(false);
    this.engraving.setVisible(false);
    this.glow.setVisible(false);
    this.stain.setVisible(false);
    this.redLight.setAlpha(0);
  }

  // quiet：ムービーのあと（揺らさず、光らせず、文字だけ出す）
  stopForBoss({ quiet = false } = {}) {
    const scene = this.scene;
    if (!quiet) {
      scene.cameras.main.shake(800, 0.01);
      scene.cameras.main.flash(500, 255, 255, 255);
    }
    const text = scene.add
      .text(480, 240, '（ここからボス戦）', { fontFamily: FONT, fontSize: '34px', color: '#ffffff', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(5000); // 割れた画面の破片（3100）や炎の空間（3000）より手前
    // ムービーで大きく引いた後はカメラのズームがほぼ0。画面に固定した文字もズームで小さくなるので、
    // カメラの真ん中（ワールド座標）に、ズームの逆数の大きさで置く
    const cam = scene.cameras.main;
    if (cam.zoom !== 1) {
      text.setScrollFactor(1).setScale(1 / cam.zoom).setPosition(cam.midPoint.x, cam.midPoint.y + (190 - 270) / cam.zoom);
    }
  }
}

// 黒い染み：真っ黒なにじみと、その縁の暗い赤（黒い石碑の上でも見えるように）
function drawStain(g, x, y) {
  g.fillStyle(0x6a0c06, 0.9);
  for (const [dx, dy, r] of [[0, 0, 34], [26, 10, 18], [-24, 14, 20], [8, -22, 16], [-14, -16, 14], [30, -12, 10]]) g.fillCircle(x + dx, y + dy, r + 5);
  g.fillStyle(0x000000, 1);
  for (const [dx, dy, r] of [[0, 0, 34], [26, 10, 18], [-24, 14, 20], [8, -22, 16], [-14, -16, 14], [30, -12, 10]]) g.fillCircle(x + dx, y + dy, r);
}

// 本物の input 要素をゲーム画面の上に重ねる（x, y, width, height はゲーム画面 960×540 の座標）
function openTextInput(scene, { x, y, width, height }) {
  const canvas = scene.game.canvas;
  const rect = canvas.getBoundingClientRect();
  const s = rect.width / 960;
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 20;
  input.autocomplete = 'off';
  input.dataset.role = 'stele-answer';
  Object.assign(input.style, {
    position: 'fixed',
    left: `${rect.left + x * s}px`,
    top: `${rect.top + y * s}px`,
    width: `${width * s}px`,
    height: `${height * s}px`,
    fontSize: `${22 * s}px`,
    fontFamily: FONT,
    background: '#120604',
    color: '#f4ece6',
    border: '2px solid #c8b8a0',
    outline: 'none',
    padding: '0 8px',
    boxSizing: 'border-box',
    textAlign: 'center',
    zIndex: 10,
  });
  document.body.appendChild(input);
  // 入力中はゲームのキー操作を止める（Z やスペースが入力欄に入るように）
  const kb = scene.input.keyboard;
  kb.enabled = false;
  kb.disableGlobalCapture();
  setTimeout(() => input.focus(), 0);
  return new Promise((resolve) => {
    const done = (v) => {
      input.remove();
      kb.enabled = true;
      kb.enableGlobalCapture();
      kb.resetKeys();
      resolve(v);
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return; // 変換を確定する Enter では送らない
      if (e.key === 'Enter') done(input.value);
      else if (e.key === 'Escape') done(null);
    });
  });
}
