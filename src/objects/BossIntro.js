import Phaser from 'phaser';
import { Sound } from '../systems/Sound.js';
import { PLANET_ORDER } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { drawOrb } from '../systems/Orbs.js';
import { Music } from '../systems/Music.js';

// ボス戦の前のムービー（DESIGN.md「ボス戦」の「登場」）。文字は出さない（名前はまだ明かさない）。
//
// A（正解して玉が公転し始めたあと）
//   1. 静寂（約1秒）：揺れ・ノイズ・赤い霧の揺らめき・玉の公転が、すべて止まる
//   2. 引きの暗転（約2.5秒）：石碑を中心に、加速しながら一気に引く（ズーム 1.0 → ほぼ0）。
//      赤い部屋は、実は巨大な円盤（球）の表面の一部。引くにつれて赤い霧が晴れ、まわりが黒い宇宙になる
//   3. 太陽の全景（約3秒、止め絵）：黒い宇宙の真ん中に巨大な球（ふちが少し暗く、粒状の模様が揺らめく）。
//      表面に黒い点（石碑）、そのすぐ横に1ピクセルの点（プレイヤー）。まわりを8つの玉が細い軌道の上で公転する
//   4. 圧縮（約2秒）：球が一瞬ふるえ、ふちの炎が内側へ吸い込まれる。最初はゆっくり、最後は一気に縮み、
//      縮むほど白く明るくなる。小さな光の点になった瞬間、画面が真っ白に光る
//   → ここで SunHubScene が「闇の部屋」（5）を作り、白から戻す（fadeFromWhite）
//
// B（闇の部屋で、白く輝く玉に「手を伸ばす」）：ボスが現れる（partB の上の説明）。最後に画面が割れて、炎の空間へ。
//   そのあとの降臨（ボスが降りてきてセリフ）は BossScene の entrance。合わせて約30秒（boss-intro2.md）。
//   B はいつでも Enter 長押しで飛ばせる。2回目以降は自動で短い版
//
// A は、一度最後まで見たら Enter 長押し（0.7秒）でスキップできる。
// スキップすると、待ち時間とトゥイーンを一気に進めて、その部分の最後の状態にする。

const R = 50000; // 球の半径（ワールド座標）
const END_RADIUS = 230; // 引き切ったときの、画面上の球の半径（px）
const Z_END = END_RADIUS / R; // 引き切ったときのズーム
const ROOM_RED = 0xb3140c; // 赤い部屋の色（SunHubScene の背景と同じ）
const SKIP_HOLD_MS = 700;

export class BossMovie {
  constructor(scene) {
    this.scene = scene;
    this.cam = scene.cameras.main;
    this.skipping = false;
    this.timers = new Set();
    this.tweens = new Set();
    this.objects = [];
    ensureIntroTextures(scene);
  }

  // ---------- スキップできる待ち時間とトゥイーン ----------
  wait(ms) {
    if (this.skipping) return Promise.resolve();
    return new Promise((resolve) => {
      const t = this.scene.time.delayedCall(ms, () => {
        this.timers.delete(t);
        resolve();
      });
      t.__resolve = resolve;
      this.timers.add(t);
    });
  }

  tween(cfg) {
    return new Promise((resolve) => {
      const tw = this.scene.tweens.add({
        ...cfg,
        onComplete: (...a) => {
          this.tweens.delete(tw);
          cfg.onComplete?.(...a);
          resolve();
        },
      });
      if (this.skipping) tw.timeScale = 1000;
      this.tweens.add(tw);
    });
  }

  counter(cfg) {
    return new Promise((resolve) => {
      const tw = this.scene.tweens.addCounter({
        ...cfg,
        onComplete: () => {
          this.tweens.delete(tw);
          resolve();
        },
      });
      if (this.skipping) tw.timeScale = 1000;
      this.tweens.add(tw);
    });
  }

  // 一度見た部分だけ、Enter 長押しでスキップできるようにする
  // Enter の押し下げはブラウザのイベントで直接見る（シーンを開き直した直後でも確実に拾えるように）
  // always：見たことがなくても飛ばせる（ボスが現れるムービー。DESIGN.md「登場」）
  allowSkip(seenFlag, always = false) {
    this.stopSkipWatch();
    if (!always && !GameState.data[seenFlag]) return;
    let downSince = null;
    const onDown = (e) => {
      // 押しっぱなしのまま始まった場合も、キーリピートで拾う
      if (e.code === 'Enter' && downSince === null) downSince = performance.now();
    };
    const onUp = (e) => {
      if (e.code === 'Enter') downSince = null;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    this.skipListeners = () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
    this.skipHint = makeSkipHint(this.scene.game);
    this.skipWatch = this.scene.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (downSince !== null && performance.now() - downSince >= SKIP_HOLD_MS) this.skip();
      },
    });
  }

  stopSkipWatch() {
    this.skipWatch?.remove();
    this.skipWatch = null;
    this.skipListeners?.();
    this.skipListeners = null;
    this.skipHint?.remove();
    this.skipHint = null;
  }

  skip() {
    if (this.skipping) return;
    this.skipping = true;
    for (const t of this.timers) {
      t.remove();
      t.__resolve();
    }
    this.timers.clear();
    for (const tw of this.tweens) tw.timeScale = 1000;
    Sound.stopAll(0.1); // 円環で重ねている音も止める
  }

  // ---------- A：1〜4 ----------
  async partA({ stele, player, freeze, overlays }) {
    const scene = this.scene;
    const cam = this.cam;
    this.allowSkip('seenIntroA');

    // 1. 静寂
    // 効果音：ここまで鳴っていた音（ゴゴゴ…など）をすべて止める（BGM も止めて静寂に）
    Music.stop(0.2);
    Sound.stopAll(0.2);
    cam.shakeEffect.reset();
    cam.flashEffect.reset();
    freeze();
    if (scene.noiseEvent) scene.noiseEvent.paused = true;
    for (const tw of scene.tweens.getTweens()) tw.pause(); // ここまでの揺らめき・明滅をすべて止める（このあと作る動きは止まらない）
    await this.wait(1000);

    // 2. 引きの暗転
    // 効果音：低く長い風の音が、引くにつれて大きくなる
    if (!this.skipping) Sound.play('wind', { dur: 2.5 });
    const center = { x: stele.x + R * 0.25, y: stele.y + R * 0.35 }; // 球の中心（石碑の点が表面の左上寄りに見える）
    this.center = center;
    const disk = this.keep(scene.add.image(center.x, center.y, 'intro-disk').setDisplaySize(R * 2, R * 2).setTint(ROOM_RED).setDepth(-30));
    const sunA = this.keep(scene.add.image(center.x, center.y, 'intro-sun-a').setDisplaySize(R * 2, R * 2).setDepth(-29).setAlpha(0));
    const sunB = this.keep(scene.add.image(center.x, center.y, 'intro-sun-b').setDisplaySize(R * 2, R * 2).setDepth(-28).setAlpha(0));
    const spot = this.keep(scene.add.image(stele.x, stele.y, 'intro-spot').setDepth(-27).setAlpha(0));
    const fogTargets = overlays.filter(Boolean);

    cam.stopFollow();
    cam.removeBounds();
    cam.setBackgroundColor('#000000'); // 円盤の外は黒い宇宙
    cam.setZoom(1);
    cam.centerOn(stele.x, stele.y);
    // 赤い霧（画面に固定したノイズ・端の霧・揺らめき）は、引き始めてすぐに晴らす（ズームで縮むと四角いふちが見えるため）
    this.tween({ targets: fogTargets, alpha: 0, duration: 500, ease: 'Sine.easeOut' });

    await this.counter({
      from: 0,
      to: 1,
      duration: 2500,
      ease: 'Cubic.easeIn', // 加速しながら引く
      onUpdate: (tw) => {
        const t = tw.getValue();
        const z = Math.exp(Math.log(Z_END) * t);
        cam.setZoom(z);
        const k = Phaser.Math.SmoothStep(t, 0.55, 1);
        cam.centerOn(stele.x + (center.x - stele.x) * k, stele.y + (center.y - stele.y) * k);
        sunA.setAlpha(Phaser.Math.SmoothStep(t, 0.25, 0.8));
        spot.setAlpha(Phaser.Math.SmoothStep(t, 0.5, 0.8)).setDisplaySize(16 / z, 16 / z);
      },
    });
    disk.setVisible(false);
    for (const o of fogTargets) o.setAlpha(0);

    // 3. 太陽の全景（止め絵）：BGM は大きく広がる音
    Music.play('vast');
    // 効果音：無音に近い、かすかな低い響き
    if (!this.skipping) Sound.play('deepHum', { dur: 3 });
    const z = Z_END;
    // 黒い点（石碑）のすぐ横に、1ピクセルの点（プレイヤー）
    const dot = this.keep(scene.add.rectangle(stele.x + 12 / z, stele.y + 3 / z, 1.2 / z, 1.2 / z, 0xe8f0ff).setDepth(-26));
    void player;
    // 8つの玉が、細い軌道（横長の楕円）の上で公転する
    const orbitLines = this.keep(scene.add.graphics().setDepth(-31));
    orbitLines.lineStyle(1 / z, 0x9a8a78, 0.55);
    const planets = PLANET_ORDER.map((id, i) => {
      const rx = (290 + i * 22) / z;
      const ry = rx * 0.34;
      orbitLines.strokeEllipse(center.x, center.y, rx * 2, ry * 2);
      const g = this.keep(scene.add.graphics().setDepth(-25));
      drawOrb(g, id, 0, 0, (i === 4 || i === 5 ? 5 : 3.5) / z);
      return { g, rx, ry, a: i * 0.8, speed: 0.9 / (1 + i * 0.4) };
    });
    const movePlanets = (dt) => {
      for (const p of planets) {
        p.a += p.speed * dt;
        // 奥（上側）を通るときは球の後ろ
        p.g.setPosition(center.x + Math.cos(p.a) * p.rx, center.y + Math.sin(p.a) * p.ry).setDepth(Math.sin(p.a) < 0 ? -31 : -25);
      }
    };
    movePlanets(0);
    const orbitEvent = scene.time.addEvent({ delay: 16, loop: true, callback: () => movePlanets(0.016) });
    this.tween({ targets: [orbitLines, ...planets.map((p) => p.g)], alpha: { from: 0, to: 1 }, duration: 600 });
    // 粒状の模様が違う2枚を、ゆっくり重ねたり離したりして揺らめかせる
    const shimmer = scene.tweens.add({ targets: sunB, alpha: { from: 0, to: 1 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    await this.wait(3000);

    // 4. 圧縮
    // 効果音：低いうなりが高くなっていき、最後に「キン」と鳴る
    if (!this.skipping) Sound.play('compress', { dur: 2.0 });
    shimmer.stop();
    const corona = this.keep(scene.add.image(center.x, center.y, 'intro-corona').setDisplaySize(R * 2.5, R * 2.5).setDepth(-29.5).setAlpha(0.9));
    const white = this.keep(scene.add.image(center.x, center.y, 'intro-disk').setDisplaySize(R * 2, R * 2).setDepth(-27.5).setAlpha(0));
    const sunParts = [sunA, sunB, spot, dot, white];
    // 一瞬ふるえる
    await this.counter({
      from: 0,
      to: 1,
      duration: 350,
      onUpdate: (tw) => {
        const j = (1 - tw.getValue()) * R * 0.012;
        for (const o of [...sunParts, corona]) o.x = center.x + (Math.random() - 0.5) * j;
      },
    });
    for (const o of [...sunParts, corona]) o.x = center.x;
    // 縮む（最初はゆっくり、最後は一気に）。ふちの炎はそれより速く内側へ吸い込まれる。縮むほど白く
    await this.counter({
      from: 0,
      to: 1,
      duration: 1650,
      ease: 'Expo.easeIn',
      onUpdate: (tw) => {
        const t = tw.getValue();
        const s = Math.max(0.004, 1 - t);
        for (const o of [sunA, sunB, white]) o.setDisplaySize(R * 2 * s, R * 2 * s);
        corona.setDisplaySize(R * 2.5 * Math.max(0.002, 1 - t * 1.25), R * 2.5 * Math.max(0.002, 1 - t * 1.25)).setAlpha(0.9 * (1 - t));
        white.setAlpha(Phaser.Math.SmoothStep(t, 0.1, 0.85));
        spot.setAlpha(1 - Phaser.Math.SmoothStep(t, 0, 0.3));
        dot.setAlpha(1 - Phaser.Math.SmoothStep(t, 0, 0.3));
        // 公転する玉も、軌道ごと内側へ
        for (const p of planets) p.g.setAlpha(1 - t);
        orbitLines.setAlpha(1 - t);
      },
    });
    orbitEvent.remove();
    // 小さな光の点になった瞬間、画面が真っ白に光る（白のまま保つ。闇の部屋を作ってから fadeFromWhite で戻す）
    await new Promise((resolve) => {
      Music.stop(0.4); // 真っ白に光ったら、音楽は消える（闇の部屋は静寂）
      cam.fadeOut(this.skipping ? 1 : 140, 255, 255, 255);
      cam.once('camerafadeoutcomplete', resolve);
    });
    this.clearObjects();
    this.stopSkipWatch();
    GameState.set({ seenIntroA: true });
  }

  // 白から戻す（闇の部屋を作ったあとに呼ぶ）
  fadeFromWhite() {
    return new Promise((resolve) => {
      this.cam.fadeIn(this.skipping ? 200 : 900, 255, 255, 255);
      this.cam.once('camerafadeincomplete', resolve);
    });
  }

  // ---------- B：ボスが現れる（手を伸ばしてから、画面が割れるまで。boss-intro2.md） ----------
  // 前半（闇の部屋）
  //   1. 白く輝く玉の黒い点が、ゆっくり大きくなる（2.5秒。心臓の音だけ）
  //   2. 画面が白く飛ぶ。目を閉じたときの残像のように、黒い点だけが残る（1.5秒。心臓の音）
  //   3. 明かりが落ちる。画面のふちの赤い壁が脈を打つ。点は画面のまんなかへ（2秒。心臓の音が大きくなる）
  // 円環（集めてきた8つの玉が、黒い点に呑まれる。ring）
  //   4a. 黒い点が一度脈を打つ。8つの玉が内側から1つずつ現れ、そのたびに軌道の輪が細く引かれる（4秒。低い音が1つずつ重なる）
  //   4b. 8つがそろって回る。だんだん速くなり、輪が明るくなる（1.5秒。重なった音がうなる）
  //   4c. 黒い点が膨らみ、外側の玉から順に吸い寄せられて光が消える（1.5秒。音が1つずつ抜けて、最後は無音）
  //   5.  真っ暗。何もない（0.8秒。無音）
  // 形になる
  //   6. 膨らんで、ふちが炎のように揺らめく黒い染みになる。小さな赤い目がぽつぽつ開く（2.5秒。地鳴り）
  //   7. 大きな目が開いて、プレイヤーのほうを見る。カメラが寄る（2秒。一気に鳴らす）
  //   → 画面が割れる（1.5秒）。降臨（8a〜8f）は BossScene の entrance
  // ムービー中は文字を一切出さない（名前も出さない）。いつでも Enter 長押しで飛ばせる。
  // 2回目以降（seenIntroB）は短い版：1（1秒）→ 4（8つが一度に現れて、すぐ吸い込まれる。2秒）→ 7（1.5秒）→ 割れる
  async partB({ orb, player, freeze, hideWorld }) {
    const scene = this.scene;
    const cam = this.cam;
    this.skipping = false;
    const short = !!GameState.data.seenIntroB;
    this.short = short;
    this.allowSkip('seenIntroB', true);
    freeze();
    const sx = orb.x - cam.worldView.x;
    const sy = orb.y - cam.worldView.y;
    const CX = 480;
    const CY = 250;
    const D = 2800; // 重ねる深さ（闇の部屋の上）
    const beat = (vol = 1) => {
      if (!this.skipping) Sound.play('heartbeat', { vol });
    };
    // 画面いっぱいの幕（白・黒）と、赤い壁の脈、黒い点、円環、形、目
    const white = this.keep(scene.add.rectangle(0, 0, 960, 540, 0xffffff, 0).setOrigin(0).setScrollFactor(0).setDepth(D));
    const black = this.keep(scene.add.rectangle(0, 0, 960, 540, 0x000000, 0).setOrigin(0).setScrollFactor(0).setDepth(D + 1));
    const red = this.keep(scene.add.graphics().setScrollFactor(0).setDepth(D + 2).setAlpha(0));
    for (let k = 0; k < 6; k++) red.lineStyle(70 - k * 10, 0x9a1008, 0.18 + k * 0.05).strokeRect(-20 + k * 6, -20 + k * 6, 1000 - k * 12, 580 - k * 12);
    const dot = { x: sx - 4, y: sy - 3, r: 2.4 };
    const dotG = this.keep(scene.add.graphics().setScrollFactor(0).setDepth(D + 3));
    const drawDot = (glow = 0) => {
      dotG.clear();
      if (dot.r <= 0) return;
      if (glow > 0) dotG.fillStyle(0x3a0a10, 0.35 * glow).fillCircle(dot.x, dot.y, dot.r * 1.8);
      dotG.fillStyle(0x000000, 1).fillCircle(dot.x, dot.y, dot.r);
    };
    const shape = this.keep(scene.add.graphics().setScrollFactor(0).setDepth(D + 4));

    if (!short) {
      // 1. 黒い点が、ゆっくり大きくなる（心臓の音だけ）
      beat();
      const beats = scene.time.addEvent({ delay: 900, repeat: 1, callback: () => beat() });
      await this.counter({ from: 2.4, to: 46, duration: 2500, ease: 'Sine.easeIn', onUpdate: (tw) => ((dot.r = tw.getValue()), drawDot(0.3)) });
      beats.remove();

      // 2. 画面が白く飛ぶ。黒い点だけが残る（残像のように、少しにじんで揺れる）
      white.setFillStyle(0xffffff, 1);
      beat();
      const beats2 = scene.time.addEvent({ delay: 800, callback: () => beat() });
      await this.counter({
        from: 0,
        to: 1,
        duration: 1500,
        onUpdate: (tw) => {
          const k = tw.getValue();
          dot.r = 46 - 14 * k;
          dot.x = sx - 4 + Math.sin(k * 24) * 1.5;
          drawDot(1 - k);
        },
      });
      beats2.remove();

      // 3. 明かりが落ちる（白 → 黒）。赤い壁が脈を打つ。点は画面のまんなかへ漂う。心臓の音が大きくなる
      beat(1.3);
      let n3 = 0;
      const beats3 = scene.time.addEvent({ delay: 650, repeat: 1, callback: () => beat(1.6 + 0.3 * n3++) });
      this.tween({ targets: white, fillAlpha: 0, duration: 600 });
      this.tween({ targets: black, fillAlpha: 1, duration: 600 });
      const fromX = dot.x;
      const fromY = dot.y;
      await this.counter({
        from: 0,
        to: 1,
        duration: 2000,
        ease: 'Sine.easeInOut',
        onUpdate: (tw) => {
          const k = tw.getValue();
          dot.x = fromX + (CX - fromX) * k;
          dot.y = fromY + (CY - fromY) * k;
          dot.r = 32 - 18 * k;
          red.setAlpha(0.35 + 0.65 * Math.abs(Math.sin(k * Math.PI * 3)));
          drawDot();
        },
      });
      beats3.remove();
    } else {
      // 短く：1（黒い点が大きくなる）を1秒で、明かりを落として、まんなかへ
      beat();
      await this.counter({ from: 2.4, to: 30, duration: 1000, ease: 'Sine.easeIn', onUpdate: (tw) => ((dot.r = tw.getValue()), drawDot(0.3)) });
      this.tween({ targets: black, fillAlpha: 1, duration: 300 });
      red.setAlpha(0.8);
      dot.x = CX;
      dot.y = CY;
    }
    dot.r = 14;
    drawDot();

    // ---------- 円環：集めてきた8つの玉（drawOrb で同じ絵）が現れて、回って、黒い点に呑まれる ----------
    await this.ring({ CX, CY, D, dot, drawDot, red, short });

    // 5. 真っ暗。何もない（無音）
    red.setAlpha(0);
    dot.r = 0;
    drawDot();
    if (!short) await this.wait(800);

    // 6. 膨らんで、ふちが炎のように揺らめく黒い染みになる。小さな赤い目がぽつぽつ開く（地鳴り）
    if (!short) {
      if (!this.skipping) Sound.play('rumble', { dur: 2.6 });
      await this.counter({
        from: 0,
        to: 1,
        duration: 2500,
        onUpdate: (tw) => {
          const k = tw.getValue();
          red.setAlpha(0.55 * Phaser.Math.SmoothStep(k, 0.1, 0.7) * (0.75 + 0.25 * Math.sin(k * Math.PI * 5)));
          drawBossShape(shape, CX, CY, 6 + 154 * Phaser.Math.Easing.Cubic.Out(k), Phaser.Math.SmoothStep(k, 0, 0.8), scene.time.now);
        },
      });
    }

    // 7. 大きな目が開く。カメラが寄る。ここで一気に鳴らす（文字は出さない）
    if (!this.skipping) {
      Sound.play('squelch');
      Sound.play('eyesOpen');
      Sound.play('roar');
      Sound.play('kiin');
      Sound.play('deepHum', { dur: 2.5 });
    }
    cam.shake(this.skipping ? 1 : 700, 0.01);
    red.setAlpha(1);
    const T7 = short ? 1500 : 2000;
    const lookDir = player.x < orb.x ? -1 : 1;
    this.tween({ targets: cam, zoom: 1.25, duration: T7, ease: 'Sine.easeInOut' });
    await this.counter({
      from: 0,
      to: 1,
      duration: T7,
      onUpdate: (tw) => {
        const k = tw.getValue();
        if (short) {
          // 短い版は 6 を飛ばすので、ここで一気に膨らんで形になる
          const u = Math.min(1, k * 2.5);
          drawBossShape(shape, CX, CY, 6 + 154 * Phaser.Math.Easing.Cubic.Out(u) + 10 * k, u, scene.time.now);
          drawBossEye(shape, CX, CY - 10, Phaser.Math.Clamp((k - 0.3) * 2.5, 0, 1), lookDir);
          return;
        }
        drawBossShape(shape, CX, CY, 160 + 10 * k, 1, scene.time.now);
        drawBossEye(shape, CX, CY - 10, Math.min(1, k * 2.2), lookDir);
      },
    });

    // → 画面が割れて、炎の空間へ（今の画面を破片にする）
    if (!this.skipping) Sound.play('crack');
    const cracks = this.keep(scene.add.graphics().setScrollFactor(0).setDepth(D + 8));
    const lines = makeCracks(CX, CY);
    await this.counter({ from: 0, to: 1, duration: 500, ease: 'Cubic.easeOut', onUpdate: (tw) => drawCracks(cracks, lines, tw.getValue()) });
    drawCracks(cracks, lines, 1);
    await this.wait(250);
    Sound.play('shatter');
    const snap = await snapshot(scene.game);
    cam.setZoom(1);
    for (const o of [white, black, red, dotG, shape, cracks]) o?.setVisible(false);
    hideWorld();
    const back = this.keep(makeFireSpace(scene)); // 破片の奥の、赤い炎の色がよみがえった巨大な空間
    const shards = makeShards(scene, snap, CX, CY);
    shards.forEach((s) => this.keep(s));
    await Promise.all(
      shards.map((s) => {
        const dx = s.x - CX;
        const dy = s.y - CY;
        const d = Math.hypot(dx, dy) || 1;
        return this.tween({
          targets: s,
          x: s.x + (dx / d) * (60 + Math.random() * 160),
          y: s.y + 650 + Math.random() * 450,
          rotation: (Math.random() - 0.5) * 6,
          alpha: { from: 1, to: 0.2 },
          scale: 0.85,
          delay: Math.min(500, d * 0.6) + Math.random() * 120, // まんなかに近い破片から割れ落ちる
          duration: 1100 + Math.random() * 400,
          ease: 'Quad.easeIn',
        });
      }),
    );
    shards.forEach((s) => s.destroy());
    this.back = back;
    this.stopSkipWatch();
    GameState.set({ seenIntroB: true });
  }

  // 円環（4a〜4c）。8つの玉は、プレイヤーが集めてきた8部屋の玉そのもの（drawOrb で同じ絵）。旅を振り返って、それが黒い点に呑まれる
  async ring({ CX, CY, D, dot, drawDot, red, short }) {
    const scene = this.scene;
    const tones = [55, 65.4, 73.4, 82.4, 98, 110, 130.8, 146.8]; // 玉ごとの低い音（内側ほど低い）
    const rings = this.keep(scene.add.graphics().setScrollFactor(0).setDepth(D + 2.5)); // 軌道の輪（はっきり見える細い線）
    const orbs = PLANET_ORDER.map((id, i) => {
      const rx = 46 + i * 29;
      const big = id === 'jupiter' || id === 'saturn';
      const g = this.keep(scene.add.graphics().setScrollFactor(0).setDepth(D + 3.5).setVisible(false));
      drawOrb(g, id, 0, 0, big ? 9 : 6);
      // shown：現れた度合い（0〜1）、ringK：輪を引いた度合い、pull：吸い寄せられた度合い
      return { g, rx, ry: rx * 0.36, a: -Math.PI / 2 + i * 0.9, sp: 1.3 / (1 + i * 0.28), shown: 0, ringK: 0, pull: 0, hum: null, f: tones[i] };
    });
    let ringAlpha = 0.5;
    let ringColor = 0xc89a80;
    const draw = () => {
      rings.clear();
      for (const o of orbs) {
        if (o.ringK <= 0 || o.pull >= 1) continue;
        const k = 1 - o.pull;
        rings.lineStyle(1.5, ringColor, ringAlpha * k);
        // 玉の今の位置から、ぐるりと輪を引いていく
        const span = Math.PI * 2 * o.ringK;
        const n = Math.max(2, Math.ceil(64 * o.ringK));
        rings.beginPath();
        for (let j = 0; j <= n; j++) {
          const a = o.a - span * (j / n);
          const x = CX + Math.cos(a) * o.rx * k;
          const y = CY + Math.sin(a) * o.ry * k;
          if (j === 0) rings.moveTo(x, y);
          else rings.lineTo(x, y);
        }
        rings.strokePath();
      }
      for (const o of orbs) {
        const k = 1 - Phaser.Math.Easing.Cubic.In(o.pull);
        const vis = o.shown > 0 && o.pull < 1;
        o.g.setVisible(vis);
        if (!vis) continue;
        // 奥（上側）を通るときは黒い点の後ろ。吸い寄せられるほど小さく、光が消える
        o.g
          .setPosition(CX + Math.cos(o.a) * o.rx * k, CY + Math.sin(o.a) * o.ry * k)
          .setScale(o.shown * (0.35 + 0.65 * k))
          .setAlpha(Math.min(1, o.shown * 1.5) * (1 - o.pull * 0.8))
          .setDepth(Math.sin(o.a) < 0 ? D + 2.8 : D + 3.5);
      }
    };
    const startHum = (o) => {
      if (!this.skipping && !o.hum) o.hum = Sound.start('orbTone', { f: o.f });
    };
    const stopHum = (o) => {
      o.hum?.stop(0.25);
      o.hum = null;
    };
    let speed = 1;
    let last = scene.time.now;
    const step = () => {
      const dt = Math.min(50, scene.time.now - last) / 1000;
      last = scene.time.now;
      for (const o of orbs) o.a += o.sp * speed * dt;
    };

    if (short) {
      // 短い版：8つが一度に現れて、すぐ吸い込まれる（2秒）
      orbs.forEach(startHum);
      await this.counter({
        from: 0,
        to: 1,
        duration: 2000,
        onUpdate: (tw) => {
          const k = tw.getValue();
          speed = 1 + 4 * k;
          step();
          for (const [i, o] of orbs.entries()) {
            o.shown = Math.min(1, k * 4);
            o.ringK = Math.min(1, k * 3);
            o.pull = Phaser.Math.Clamp((k - 0.45 - (7 - i) * 0.035) / 0.25, 0, 1);
            if (o.pull >= 1) stopHum(o);
          }
          dot.r = 14 + 22 * Phaser.Math.SmoothStep(k, 0.4, 1);
          red.setAlpha(0.6 + 0.4 * Math.abs(Math.sin(k * Math.PI * 3)));
          drawDot();
          draw();
        },
      });
      orbs.forEach(stopHum);
      rings.setVisible(false);
      for (const o of orbs) o.g.setVisible(false);
      return;
    }

    // 4a. 黒い点が一度脈を打つ
    if (!this.skipping) Sound.play('heartbeat', { vol: 1.4 });
    await this.counter({ from: 0, to: 1, duration: 400, onUpdate: (tw) => ((dot.r = 14 + 8 * Math.sin(tw.getValue() * Math.PI)), drawDot(0.6)) });
    dot.r = 14;
    drawDot();
    //     まわりに8つの玉が、内側から1つずつ現れる（0.5秒ずつ）。現れるたびに、その玉の軌道の輪が細く引かれる
    let appeared = 0;
    await this.counter({
      from: 0,
      to: 8,
      duration: 4000,
      onUpdate: (tw) => {
        const v = tw.getValue();
        step();
        while (appeared < 8 && v >= appeared) startHum(orbs[appeared++]);
        for (const [i, o] of orbs.entries()) {
          const u = Phaser.Math.Clamp(v - i, 0, 1);
          o.shown = Phaser.Math.Easing.Back.Out(Math.min(1, u * 1.6));
          o.ringK = Phaser.Math.Easing.Sine.InOut(u);
        }
        red.setAlpha(0.45 + 0.25 * Math.abs(Math.sin(v * Math.PI * 0.5)));
        draw();
      },
    });
    for (const o of orbs) startHum(o);

    // 4b. 8つがそろって回る。だんだん速くなる。輪が明るくなる。重なった音がうなる
    await this.counter({
      from: 0,
      to: 1,
      duration: 1500,
      ease: 'Sine.easeIn',
      onUpdate: (tw) => {
        const k = tw.getValue();
        speed = 1 + 5 * k;
        step();
        ringAlpha = 0.5 + 0.45 * k;
        ringColor = Phaser.Display.Color.GetColor(200 + 55 * k, 154 + 70 * k, 128 + 60 * k);
        for (const o of orbs) o.hum?.setLevel(0.65 + 0.35 * k);
        red.setAlpha(0.55 + 0.45 * Math.abs(Math.sin(k * Math.PI * 4)));
        draw();
      },
    });

    // 4c. 黒い点が膨らむ。外側の玉から順に吸い寄せられて、光が消える。音が1つずつ抜けていき、最後は無音
    await this.counter({
      from: 0,
      to: 1,
      duration: 1500,
      onUpdate: (tw) => {
        const k = tw.getValue();
        step();
        for (const [i, o] of orbs.entries()) {
          const order = 7 - i; // 外側から
          o.pull = Phaser.Math.Clamp((k - order * 0.1) / 0.28, 0, 1);
          if (o.pull >= 1) stopHum(o);
        }
        dot.r = 14 + 26 * Phaser.Math.Easing.Sine.In(k);
        red.setAlpha(0.8 * (1 - k));
        drawDot(k);
        draw();
      },
    });
    orbs.forEach(stopHum);
    rings.setVisible(false);
    for (const o of orbs) o.g.setVisible(false);
  }

  keep(o) {
    this.objects.push(o);
    return o;
  }

  clearObjects() {
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }
}

// ---------- 画面のスナップショットと破片 ----------
export function snapshot(game) {
  return new Promise((resolve) => {
    game.renderer.snapshot((img) => {
      if (img.complete) resolve(img);
      else img.onload = () => resolve(img);
    });
  });
}

// 玉のまわりを、角度と距離で区切った三角形に分ける。各破片は、その三角形だけを切り抜いた小さなテクスチャの画像
export function makeShards(scene, img, cx, cy) {
  const K = 11;
  const radii = [0, 80, 200, 380, 650, 1100];
  const pt = (k, j) => {
    const a = (k / K) * Math.PI * 2 + (j % 2) * 0.18;
    const r = radii[j] * (j === 0 ? 0 : 0.9 + ((k * 7 + j * 3) % 5) * 0.05);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const tris = [];
  for (let j = 0; j < radii.length - 1; j++) {
    for (let k = 0; k < K; k++) {
      const a = pt(k, j);
      const b = pt((k + 1) % K, j);
      const c = pt(k, j + 1);
      const d = pt((k + 1) % K, j + 1);
      if (j === 0) tris.push([a, c, d]);
      else tris.push([a, b, d], [a, d, c]);
    }
  }
  const shards = [];
  tris.forEach((tri, i) => {
    const xs = tri.map((p) => p[0]);
    const ys = tri.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const x1 = Math.min(960, Math.ceil(Math.max(...xs)));
    const y1 = Math.min(540, Math.ceil(Math.max(...ys)));
    if (x1 - x0 < 2 || y1 - y0 < 2) return; // 画面の外の破片は作らない
    const key = `shard-${Date.now()}-${i}`;
    const tex = scene.textures.createCanvas(key, x1 - x0, y1 - y0);
    const c = tex.getContext();
    c.beginPath();
    c.moveTo(tri[0][0] - x0, tri[0][1] - y0);
    c.lineTo(tri[1][0] - x0, tri[1][1] - y0);
    c.lineTo(tri[2][0] - x0, tri[2][1] - y0);
    c.closePath();
    c.clip();
    // スナップショットは実際の画面の大きさ（拡大縮小後）なので、ゲームの 960×540 に合わせて描く
    c.drawImage(img, 0, 0, img.width, img.height, -x0, -y0, 960, 540);
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1;
    c.stroke();
    tex.refresh();
    const gx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
    const gy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
    const s = scene.add
      .image(gx, gy, key)
      .setOrigin((gx - x0) / (x1 - x0), (gy - y0) / (y1 - y0))
      .setScrollFactor(0)
      .setDepth(3100);
    s.once('destroy', () => scene.textures.remove(key));
    shards.push(s);
  });
  return shards;
}

// ボスが現れるムービーの、黒い染みの形（ふちが炎のように揺らめく）。r：大きさ、u：形になった度合い（0 まるい点 → 1 染み）
function drawBossShape(g, cx, cy, r, u, time) {
  g.clear();
  const n = 40;
  const pts = (scale, wob) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const w = 1 + u * wob * (Math.sin(a * 5 + time / 300) * 0.5 + Math.sin(a * 9 - time / 210) * 0.35 + Math.sin(a * 3 + 1.7) * 0.3);
      out.push({ x: cx + Math.cos(a) * r * scale * w * (1 + 0.5 * u), y: cy + Math.sin(a) * r * scale * w * (1 - 0.25 * u) });
    }
    return out;
  };
  g.fillStyle(0xff5010, 0.22 * u).fillPoints(pts(1.12, 0.22), true); // ふちの炎
  g.fillStyle(0x8a1a08, 0.5 * u).fillPoints(pts(1.05, 0.18), true);
  g.fillStyle(0x000000, 1).fillPoints(pts(1, 0.14), true);
  // 小さな目が、ぽつぽつと開いていく
  const small = [[-0.55, -0.25], [0.5, -0.3], [-0.3, 0.35], [0.4, 0.3], [0.05, -0.55]];
  small.forEach(([ex, ey], i) => {
    const k = Phaser.Math.Clamp((u - 0.4 - i * 0.1) * 4, 0, 1);
    if (k <= 0) return;
    g.fillStyle(0xc81a10, k).fillEllipse(cx + ex * r * 1.3, cy + ey * r, 10 * k, 5 * k);
  });
}

// 大きな目が開く（t：0 閉じている → 1 開ききった）。dir の向き（-1 左 / 1 右）にいるプレイヤーを見る
function drawBossEye(g, x, y, t, dir) {
  if (t <= 0) return;
  const w = 26 + 60 * t;
  const h = 4 + 30 * t;
  g.fillStyle(0xff2010, 0.25 * t).fillEllipse(x, y, w * 1.6, h * 2);
  g.fillStyle(0xf4ece6, 1).fillEllipse(x, y, w, h);
  g.fillStyle(0x9a1a0c, 1).fillCircle(x + dir * 6 * t, y, 13 * t);
  g.fillStyle(0x000000, 1).fillEllipse(x + dir * 7 * t, y, 5 * t, 20 * t);
  g.fillStyle(0xffe0a0, 0.8).fillCircle(x + dir * 3 * t - 4, y - 5 * t, 2.5 * t);
}

// 玉を中心に、画面のふちまで走るガラスのひび（ギザギザの線と、小さな枝）
function makeCracks(cx, cy) {
  const lines = [];
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const pts = [[cx, cy]];
    let r = 0;
    while (r < 1200) {
      r += 40 + Math.random() * 70;
      const aa = a + (Math.random() - 0.5) * 0.25;
      pts.push([cx + Math.cos(aa) * r, cy + Math.sin(aa) * r]);
    }
    lines.push(pts);
    // 枝分かれ
    const bi = 2 + Math.floor(Math.random() * 3);
    if (pts[bi]) {
      const [bx, by] = pts[bi];
      const ba = a + (Math.random() < 0.5 ? -0.6 : 0.6);
      lines.push([[bx, by], [bx + Math.cos(ba) * 90, by + Math.sin(ba) * 90], [bx + Math.cos(ba) * 170, by + Math.sin(ba) * 160]]);
    }
  }
  return lines;
}

function drawCracks(g, lines, t) {
  g.clear();
  for (const pts of lines) {
    const n = Math.max(1, Math.floor((pts.length - 1) * t));
    g.lineStyle(3, 0x000000, 0.5);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= n; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.strokePath();
    g.lineStyle(1.5, 0xf4f8ff, 0.95);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= n; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.strokePath();
  }
}

// 破片の奥に見える、赤い炎の色がよみがえった巨大な空間（画面に固定）
function makeFireSpace(scene) {
  const c = scene.add.container(0, 0).setScrollFactor(0).setDepth(3000);
  c.add(scene.add.image(480, 270, 'intro-fire').setDisplaySize(960, 540));
  for (let i = 0; i < 70; i++) {
    const e = scene.add.circle(Math.random() * 960, 540 + Math.random() * 200, 1 + Math.random() * 2.5, Math.random() < 0.5 ? 0xffd080 : 0xff7030, 0.9);
    scene.tweens.add({ targets: e, y: -20, x: e.x + (Math.random() - 0.5) * 120, duration: 2500 + Math.random() * 3000, repeat: -1, delay: Math.random() * 2000 });
    c.add(e);
  }
  return c;
}

// Enter 長押しでスキップできることを、画面の右下に小さく出す（ズームの影響を受けないよう、HTML で重ねる）
function makeSkipHint(game) {
  const el = document.createElement('div');
  const rect = game.canvas.getBoundingClientRect();
  Object.assign(el.style, {
    position: 'fixed',
    left: `${rect.right - 190}px`,
    top: `${rect.bottom - 30}px`,
    width: '180px',
    textAlign: 'right',
    font: '12px sans-serif',
    color: 'rgba(255,255,255,0.7)',
    zIndex: 15,
    pointerEvents: 'none',
  });
  el.textContent = 'Enter 長押しでスキップ';
  document.body.appendChild(el);
  return el;
}

// ---------- テクスチャ（最初の1回だけ作る） ----------
// ボス戦（BossScene）の背景にも使う
export function ensureIntroTextures(scene) {
  if (scene.textures.exists('intro-disk')) return;
  // 白い円（色は setTint で付ける）
  const d = scene.textures.createCanvas('intro-disk', 512, 512);
  const dc = d.getContext();
  dc.fillStyle = '#ffffff';
  dc.beginPath();
  dc.arc(256, 256, 256, 0, Math.PI * 2);
  dc.fill();
  d.refresh();
  makeSun(scene, 'intro-sun-a', 1);
  makeSun(scene, 'intro-sun-b', 2);
  // 黒い点（遮光フィルター越しに見たときと同じ：真ん中が黒く、まわりに薄い縁）
  const s = scene.textures.createCanvas('intro-spot', 32, 32);
  const sc = s.getContext();
  sc.fillStyle = '#4a1c06';
  sc.beginPath();
  sc.arc(16, 16, 16, 0, Math.PI * 2);
  sc.fill();
  sc.fillStyle = '#000000';
  sc.beginPath();
  sc.arc(16, 16, 9, 0, Math.PI * 2);
  sc.fill();
  s.refresh();
  // ふちの炎（円の外側にとがった炎の舌が並ぶ輪。真ん中は透明）
  const cr = scene.textures.createCanvas('intro-corona', 640, 640);
  const cc = cr.getContext();
  const r0 = 256; // 球のふち（640 の画像に対して 2R が 512 になる大きさで表示する）
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + Math.random() * 0.05;
    const len = 18 + Math.random() * 40;
    const w = 0.03 + Math.random() * 0.03;
    const grad = cc.createLinearGradient(320 + Math.cos(a) * r0, 320 + Math.sin(a) * r0, 320 + Math.cos(a) * (r0 + len), 320 + Math.sin(a) * (r0 + len));
    grad.addColorStop(0, 'rgba(255,190,90,0.9)');
    grad.addColorStop(1, 'rgba(255,90,20,0)');
    cc.fillStyle = grad;
    cc.beginPath();
    cc.moveTo(320 + Math.cos(a - w) * r0, 320 + Math.sin(a - w) * r0);
    cc.lineTo(320 + Math.cos(a) * (r0 + len), 320 + Math.sin(a) * (r0 + len));
    cc.lineTo(320 + Math.cos(a + w) * r0, 320 + Math.sin(a + w) * r0);
    cc.closePath();
    cc.fill();
  }
  cr.refresh();
  // 赤い炎の色の空間
  const f = scene.textures.createCanvas('intro-fire', 480, 270);
  const fc = f.getContext();
  const fg = fc.createRadialGradient(240, 150, 10, 240, 150, 300);
  fg.addColorStop(0, '#ffb040');
  fg.addColorStop(0.35, '#e0401a');
  fg.addColorStop(0.75, '#7a0c06');
  fg.addColorStop(1, '#2a0302');
  fc.fillStyle = fg;
  fc.fillRect(0, 0, 480, 270);
  for (let i = 0; i < 40; i++) {
    fc.fillStyle = `rgba(255,${120 + Math.random() * 80},40,${0.15 + Math.random() * 0.2})`;
    fc.beginPath();
    fc.ellipse(Math.random() * 480, 270 - Math.random() * 120, 10 + Math.random() * 30, 30 + Math.random() * 60, 0, 0, Math.PI * 2);
    fc.fill();
  }
  f.refresh();
}

function makeSun(scene, key, seed) {
  const size = 1024;
  const t = scene.textures.createCanvas(key, size, size);
  const c = t.getContext();
  const r = size / 2;
  const g = c.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, '#f8b848');
  g.addColorStop(0.6, '#e88a2a');
  g.addColorStop(0.88, '#c8601a');
  g.addColorStop(1, '#8a3008');
  c.fillStyle = g;
  c.beginPath();
  c.arc(r, r, r, 0, Math.PI * 2);
  c.fill();
  let x = seed * 9301 + 49297;
  const rand = () => (x = (x * 9301 + 49297) % 233280) / 233280;
  c.save();
  c.beginPath();
  c.arc(r, r, r - 2, 0, Math.PI * 2);
  c.clip();
  for (let i = 0; i < 2600; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r;
    c.fillStyle = rand() < 0.5 ? 'rgba(255,210,120,0.35)' : 'rgba(150,60,10,0.3)';
    c.beginPath();
    c.arc(r + Math.cos(a) * d, r + Math.sin(a) * d, 3 + rand() * 6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  t.refresh();
}
