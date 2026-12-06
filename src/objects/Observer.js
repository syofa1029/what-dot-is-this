// 観測者（DESIGN.md「観測者」）。各部屋に1人ずつ閉じ込められている、目を焼かれた者。
// 半透明の人影で、目に包帯を巻いている（深海の部屋の「目のない者」だけは包帯がなく、最初から目がない）。
//
//   new Observer(scene, { id, mode, toWorld, features, shelf })
//     mode 'explore'：探索。近くで ↑ で話す。頼みを聞くと、玉の台座を覆う膜が消える（scene.dissolveMembrane）
//     mode 'escape' ：逃走パートの部屋。包帯を外して上ルートの棚のそばに立ち、穴のほうをそっと指さす（urge() で「行け。振り返るな」）
//   update(time, delta, player, paused) / nearby(player) / talk(dialog) / destroy()
//
// 頼みごとの進み具合はセーブの obs[id]、済んだ頼みは requests（isRequestDone）。話した言葉は clues に 'obs-<id>-a'（聞く前）/
// 'obs-<id>-b'（聞いたあと）として残し、記録帳に出す。
import Phaser from 'phaser';
import { FONT, TILE } from '../config/planets.js';
import { CLUES, ITEMS, NOTE_TEXT_COLOR } from '../config/clues.js';
import { OBSERVERS, OBSERVER_TEXT } from '../config/story.js';
import { GameState } from '../systems/GameState.js';
import { Sound, SONG_PHRASES } from '../systems/Sound.js';
import { subtitle } from '../systems/Cutscene.js';
import { sparkle } from '../systems/Feel.js';

const BODY = 0xd4dcee; // 半透明の人影の色
const SKIN = 0xe8e2d8;
const CLOTH = 0xf6f2e6; // 包帯
const PAGE_AHEAD = 45; // 取り逃したページが飛んでいく先（プレイヤーの何マス先か。全速で走っても、着く前に降りている距離）

export function isRequestDone(id) {
  return (GameState.data.requests ?? []).includes(id);
}

export function markRequestDone(id) {
  if (!isRequestDone(id)) GameState.set({ requests: [...(GameState.data.requests ?? []), id] });
}

export function rememberClue(id) {
  if (!GameState.data.clues.includes(id)) GameState.set({ clues: [...GameState.data.clues, id] });
}

function progress(id) {
  return GameState.data.obs?.[id] ?? {};
}

function setProgress(id, patch) {
  GameState.set({ obs: { ...(GameState.data.obs ?? {}), [id]: { ...progress(id), ...patch } } });
}

// ---------- 絵 ----------
// 立ち姿（足元が (0,0)、高さ約30px）。o.bandage：包帯（0 = なし、1 = きっちり、0〜1 の間はほどけかけ）、
// o.eyeless：目がない、o.eyes：包帯を外した、焼かれた目（閉じた赤い線）、o.arm：腕（'down' | 'point' | 'clasp' | 'wave'）
function drawStanding(g, o = {}) {
  const lean = o.lean ?? 0;
  g.fillStyle(BODY, 1).fillPoints(
    [
      { x: -5 + lean, y: -20 },
      { x: 5 + lean, y: -20 },
      { x: 8, y: 0 },
      { x: -8, y: 0 },
    ],
    true,
  );
  g.fillStyle(0xb8c2d8, 1).fillRect(-7, -2, 14, 2); // すその影
  drawArms(g, o.arm ?? 'down', lean, o.wave ?? 0);
  drawHead(g, lean, -25, o);
}

function drawArms(g, arm, lean, wave) {
  g.lineStyle(2.5, BODY, 1);
  if (arm === 'point') {
    g.lineBetween(-3 + lean, -18, -15 + lean, -21); // 左（穴のほう）を指さす
    g.lineBetween(4 + lean, -18, 6, -9);
  } else if (arm === 'clasp') {
    g.lineBetween(-4 + lean, -18, 0 + lean, -13).lineBetween(4 + lean, -18, 0 + lean, -13);
  } else if (arm === 'wave') {
    const a = -1.9 + Math.sin(wave) * 0.45; // 小さく手を振る
    g.lineBetween(4 + lean, -18, 4 + lean + Math.cos(a) * 9, -18 + Math.sin(a) * 9);
    g.lineBetween(-4 + lean, -18, -6, -9);
  } else {
    g.lineBetween(-4 + lean, -18, -6, -9).lineBetween(4 + lean, -18, 6, -9);
  }
}

function drawHead(g, x, y, o = {}) {
  g.fillStyle(SKIN, 1).fillCircle(x, y, 4.6);
  g.fillStyle(0xb4b4bc, 1).fillRect(x - 4.6, y - 4.6, 9.2, 2.4); // 白髪まじりの髪
  if (o.eyeless) {
    // 目のない顔：目のあるはずの所が、なめらかにくぼんでいるだけ
    g.fillStyle(0xd2cabe, 1).fillEllipse(x - 1.8, y - 0.4, 2.4, 1.4).fillEllipse(x + 1.8, y - 0.4, 2.4, 1.4);
    return;
  }
  if (o.eyes) {
    g.lineStyle(1, 0x8a2a20, 1).lineBetween(x - 3, y - 0.5, x - 1, y - 0.5).lineBetween(x + 1, y - 0.5, x + 3, y - 0.5);
    return;
  }
  const b = o.bandage ?? 1;
  if (b <= 0) return;
  g.fillStyle(CLOTH, 1).fillRect(x - 5.2, y - 2, 10.4, 3);
  // 結び目から垂れる端。ほどけるほど長く、ゆらぐ
  const len = 3 + (1 - b) * 16;
  const sway = Math.sin((o.t ?? 0) / 300) * (1 - b) * 4;
  g.lineStyle(1.6, CLOTH, 1).lineBetween(x + 5, y - 1, x + 7 + sway * 0.5, y + len * 0.5).lineBetween(x + 7 + sway * 0.5, y + len * 0.5, x + 6 + sway, y + len);
}

// 姿勢ごとに描く（足元が (0,0)）
export function drawObserverPose(g, pose, o = {}) {
  g.clear();
  if (pose === 'chair') {
    // 揺り椅子に座っている
    g.lineStyle(2, 0x8a6a48, 0.9);
    g.lineBetween(-9, -26, -7, -6).lineBetween(-7, -8, 8, -8).lineBetween(7, -8, 6, -1).lineBetween(-7, -8, -6, -1);
    g.beginPath().arc(0, -22, 14, 1.15, 1.95).strokePath(); // 揺り木
    g.fillStyle(BODY, 1).fillRoundedRect(-6, -19, 10, 12, 3); // 胴
    g.fillRect(2, -10, 7, 3).fillRect(7, -10, 2.5, 8); // 脚
    g.lineStyle(2.5, BODY, 1).lineBetween(-1, -16, 5, -11);
    drawHead(g, -1, -23, o);
  } else if (pose === 'crouch') {
    // 岩陰でうずくまっている
    g.fillStyle(BODY, 1).fillEllipse(0, -7, 17, 13);
    g.lineStyle(2.5, BODY, 1).lineBetween(-5, -9, 4, -4);
    g.fillStyle(0x8a8478, 1).fillRect(-7, -12, 3, 9); // 背負った古い盾
    drawHead(g, 3, -14, o);
  } else if (pose === 'lying') {
    // 横倒しのまま寝ている（頭が左）
    g.fillStyle(BODY, 1).fillPoints(
      [
        { x: -20, y: -9 },
        { x: 6, y: -9 },
        { x: 8, y: 0 },
        { x: -20, y: 0 },
      ],
      true,
    );
    g.lineStyle(2.5, BODY, 1).lineBetween(-14, -4, -4, -2);
    drawHead(g, -25, -5, o);
  } else if (pose === 'telescope') {
    drawStanding(g, { ...o, arm: 'clasp' });
    // 壊れた望遠鏡を抱えている（筒が途中で折れている）
    g.fillStyle(0xb88a40, 0.95).fillPoints([{ x: -6, y: -13 }, { x: 1, y: -18 }, { x: 3, y: -16 }, { x: -4, y: -11 }], true);
    g.fillPoints([{ x: 3, y: -19 }, { x: 10, y: -26 }, { x: 12, y: -24 }, { x: 5, y: -17 }], true);
  } else if (pose === 'runner') {
    drawStanding(g, { ...o, lean: 2 });
    g.lineStyle(1.5, 0x8a7458, 1).lineBetween(-4, -20, 6, -8); // 肩かけかばんの紐
    g.fillStyle(0x8a7458, 1).fillRect(4, -10, 6, 5);
  } else if (pose === 'singer') {
    drawStanding(g, { ...o, arm: 'clasp' });
    g.fillStyle(0xb4b4bc, 1).fillRect(-5, -27, 2.5, 10).fillRect(2.5, -27, 2.5, 10); // 長い髪
  } else if (pose === 'keeper') {
    drawStanding(g, { ...o, lean: -1 });
    g.lineStyle(1.5, 0x8a7458, 1).lineBetween(9, -24, 9, 0); // 杖
    g.fillStyle(0xd8d8de, 1).fillTriangle(-3, -21, 3, -21, 0, -14); // 白いひげ
  } else if (pose === 'eyeless') {
    drawStanding(g, { ...o, eyeless: true, arm: o.arm ?? 'down' });
  } else {
    drawStanding(g, o);
  }
}

// 顔の小さな絵（メッセージの左）。包帯を巻いた顔と、目のない顔
export function ensurePortraits(scene) {
  if (scene.textures.exists('portrait-bandage')) return;
  const make = (key, eyeless) => {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x10121a).fillRect(0, 0, 48, 48);
    g.fillStyle(0x6a7490, 0.5).fillRect(8, 36, 32, 12); // 肩
    g.fillStyle(SKIN).fillCircle(24, 24, 14);
    g.fillStyle(0xa8a8b2).fillRect(10, 9, 28, 7).fillRect(10, 9, 4, 16).fillRect(34, 9, 4, 16); // 髪
    if (eyeless) {
      g.fillStyle(0xd0c8bc).fillEllipse(19, 24, 7, 3).fillEllipse(29, 24, 7, 3);
    } else {
      g.fillStyle(CLOTH).fillRect(9, 20, 30, 7);
      g.fillStyle(0xd8d2c4).fillRect(9, 23, 30, 1);
      g.fillStyle(CLOTH).fillRect(36, 26, 3, 7).fillRect(38, 31, 3, 6); // 垂れた端
    }
    g.fillStyle(0xb89a88).fillRect(21, 33, 6, 1); // 口
    g.generateTexture(key, 48, 48);
    g.destroy();
  };
  make('portrait-bandage', false);
  make('portrait-eyeless', true);
}

export class Observer {
  constructor(scene, { id, mode, toWorld, features, shelf = null }) {
    this.scene = scene;
    this.id = id;
    this.mode = mode;
    this.features = features;
    this.data = OBSERVERS[id];
    this.toWorld = toWorld;
    ensurePortraits(scene);
    this.objects = [];
    const d = this.data;
    const escape = mode === 'escape';
    this.pose = escape ? 'stand' : d.pose;
    this.look = escape ? { eyes: true, arm: 'point' } : {};

    let x;
    let y;
    if (escape && shelf) {
      // 逃走パート：上ルートの棚の上の、穴から少し離れた所に立つ
      x = Math.min(shelf.right - 10, shelf.left + 56);
      y = shelf.top;
    } else if (d.spots) {
      this.spot = 0;
      [x, y] = toWorld(d.spots[0].col, d.spots[0].row);
    } else {
      [x, y] = toWorld(d.at.col, d.at.row);
    }
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.g = scene.add.graphics({ x, y }).setDepth(id === 'venus' ? 9.9 : 9).setAlpha(id === 'venus' || id === 'mercury' ? 0 : 0.62);
    this.objects.push(this.g);
    drawObserverPose(this.g, this.pose, this.look);

    if (escape) return;
    if (id === 'jupiter') this.setupPages();
    if (id === 'venus') this.song = null;
    if (id === 'mercury') this.lastPhase = 'light';
  }

  get name() {
    return this.data.name;
  }

  get portrait() {
    return this.data.pose === 'eyeless' ? 'portrait-eyeless' : 'portrait-bandage';
  }

  // ---------- 毎フレーム ----------
  update(time, delta, player, paused) {
    const t = time;
    if (this.mode === 'escape') {
      this.g.y = this.baseY + Math.sin(t / 700) * 0.6;
      return;
    }
    if (this.id === 'earth') this.g.setAngle(Math.sin(t / 650) * 5); // 揺り椅子
    else if (this.id === 'neptune') this.g.y = this.baseY + Math.sin(t / 900) * 3; // 水の中で浮かぶ
    else if (this.id !== 'mercury') this.g.y = this.baseY + Math.sin(t / 1100) * 0.8;
    if (this.id === 'saturn') this.updateKeeper(player);
    if (this.id === 'mercury') this.updateMessenger(player);
    if (this.id === 'venus') this.updateSinger(time, delta, player, paused);
    if (this.id === 'jupiter') this.updatePages(time, player, paused);
  }

  // 時の番人：プレイヤーのいる所（左の腕・谷・台地）に合わせて、池のほとり・谷の水の上・砂時計のそばに現れる（消えてから移る）
  updateKeeper(player) {
    const P = this.features.puzzle;
    if (!P) return;
    const [pondEnd] = this.toWorld(62, 0);
    const want = player.x < pondEnd ? 'pond' : player.x < P.gate.x1 ? 'valley' : 'home';
    this.haunt ??= 'home';
    const moving = want !== this.haunt;
    this.g.setAlpha(this.g.alpha + ((moving ? 0 : 0.62) - this.g.alpha) * 0.12);
    if (moving && this.g.alpha < 0.03) {
      this.haunt = want;
      const at = want === 'home' ? this.data.at : this.data.haunts[want];
      [this.x, this.baseY] = this.toWorld(at.col, at.row ?? 0);
      this.g.x = this.x;
    }
    if (this.haunt === 'valley') this.baseY = P.water.top; // 水の上に立つ（水位と一緒に上下する）
    this.y = this.baseY;
    this.g.y = this.baseY + Math.sin(this.scene.time.now / 1100) * 0.8;
  }

  // 仕掛けのヒント：今の進み具合の言葉。同じ所で話すたびに、1つずつはっきりする
  async stepHint() {
    const back = !!GameState.data.orbs.saturn;
    const step = this.haunt === 'pond' ? (back ? 'home' : 'pond') : this.features.puzzle.hintStep(back);
    const list = this.data.steps[step];
    const told = progress('saturn').told ?? {};
    const n = Math.min(told[step] ?? 0, list.length - 1);
    setProgress('saturn', { told: { ...told, [step]: n + 1 } });
    await this.say(list[n]);
  }

  // 伝令：明るいときにだけ見える。暗くなるたびに、次の場所へ移る（つかまえた直後は、次に移るまで姿を消す）
  updateMessenger() {
    const phase = this.features.darkPhase ?? 'light';
    if (phase === 'dark' && this.lastPhase !== 'dark' && !isRequestDone('mercury')) {
      const spots = this.data.spots;
      this.spot = (this.spot + 1) % spots.length;
      [this.x, this.y] = this.toWorld(spots[this.spot].col, spots[this.spot].row);
      this.g.setPosition(this.x, this.y);
      this.fled = false;
    }
    this.lastPhase = phase;
    this.visible = phase !== 'dark' && !this.fled;
    const target = this.visible ? 0.62 : 0;
    this.g.setAlpha(this.g.alpha + (target - this.g.alpha) * 0.25);
  }

  // 歌い手：鏡ゾーンに入ると、鏡の向こうに見えて、歌いはじめる（約19秒）。歌は途中で切らない：歩き出しても離れても続き、離れるほど小さくなる。
  // 歌い終わるまで、歌い手・♪・字幕は消えない。終わりまでそばにいると、鏡文字と同じ言葉を教えてくれる（立ち止まらなくてよい）。
  // 途中で遠くへ行ってしまったら、ゾーンに入り直すと、またはじめから歌う
  updateSinger(time, delta, player, paused) {
    const inside = !!this.features.mz?.inside;
    this.visible = inside || !!this.song;
    const target = this.visible ? 0.55 : 0;
    this.g.setAlpha(this.g.alpha + (target - this.g.alpha) * 0.12);
    this.g.setScale(-1, 1); // 鏡の向こう（左右反転）
    if (!this.song) {
      if (inside && !paused && !isRequestDone('venus')) this.startSong();
      return;
    }
    const s = this.song;
    const d = Math.hypot(player.x - this.x, player.y - this.y);
    s.handle.setLevel(Phaser.Math.Clamp(1 - (d - 160) / 560, 0.06, 1));
    const t = performance.now() - s.start; // 音と同じ時計（記録帳を開いていても進む）
    while (s.notes.length < SONG_PHRASES.length && t >= SONG_PHRASES[s.notes.length] * s.stretch) s.notes.push(this.floatNote(s.notes.length));
    for (const n of s.notes) n.setY(n.baseY + Math.sin(time / 500 + n.ph) * 3);
    // 終わっても、話せるとき（床に立っていて、ほかのメッセージが出ていない）まで待つ
    if (t < s.ms) return;
    const near = inside || d < 260;
    const waiting = !isRequestDone('venus') && near;
    if (waiting && (paused || this.scene.busy || player.locked || !player.body.blocked.down)) return;
    this.endSong();
    if (waiting) this.scene.talkObserver?.(() => this.songEnds());
  }

  startSong() {
    rememberClue('obs-venus-a'); // （鏡の向こうから、歌声だけ）
    const handle = Sound.start('venusSong');
    const caption = this.scene.add
      .text(480, 486, this.data.lines.listen, { fontFamily: FONT, fontSize: '18px', color: '#f0e6ff', stroke: '#000000', strokeThickness: 4, align: 'center' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(940)
      .setAlpha(0);
    this.scene.tweens.add({ targets: caption, alpha: 0.95, duration: 700 });
    const last = SONG_PHRASES[SONG_PHRASES.length - 1];
    this.objects.push(caption);
    // stretch：♪ を出す間（録音した歌は長さが違うので、長さに合わせてのばす）
    this.song = { handle, caption, start: performance.now(), ms: handle.ms, stretch: Math.max(0.1, (handle.ms * 0.8) / last), notes: [] };
  }

  endSong() {
    const s = this.song;
    this.song = null;
    s.handle.stop(0.5);
    for (const o of [s.caption, ...s.notes]) {
      this.scene.tweens.killTweensOf(o);
      this.scene.tweens.add({ targets: o, alpha: 0, duration: 900, onComplete: () => o.destroy() });
    }
  }

  // ふしごとに1つ、歌い手の頭の上に弧を描いて並ぶ ♪（歌い終わるまで残る）
  floatNote(i) {
    const a = Math.PI + ((i + 0.5) / SONG_PHRASES.length) * Math.PI;
    const r = 34 + (i % 2) * 9;
    const n = this.scene.add
      .text(this.x, this.y - 26, '♪', { fontFamily: FONT, fontSize: '14px', color: '#e8dcff', stroke: '#3a2a5a', strokeThickness: 2 })
      .setOrigin(0.5)
      .setDepth(9.95)
      .setAlpha(0);
    n.ph = i * 1.3;
    n.baseY = this.y - 26;
    this.scene.tweens.add({ targets: n, x: this.x + Math.cos(a) * r, baseY: this.y - 30 + Math.sin(a) * r, alpha: 0.9, duration: 900, ease: 'Sine.easeOut' });
    this.objects.push(n);
    return n;
  }

  // 嵐の部屋：追い風の中を舞っている手記のページ（3枚）。触れると拾う
  setupPages() {
    const got = progress('jupiter').pages ?? [];
    const pages = this.features.stage?.pages ?? [];
    this.pages = pages
      .map((p, i) => {
        if (got.includes(i) || isRequestDone('jupiter')) return null;
        const [x, y] = this.toWorld(p.col, p.row);
        const g = this.scene.add.graphics({ x, y }).setDepth(9);
        g.fillStyle(0xf0e6cc, 1).fillRect(-5, -6, 10, 12);
        g.lineStyle(1, 0x8a7458, 0.9).lineBetween(-3, -3, 3, -3).lineBetween(-3, 0, 3, 0).lineBetween(-3, 3, 2, 3);
        this.objects.push(g);
        return { i, x, y, g, ph: i * 1.9 };
      })
      .filter(Boolean);
  }

  updatePages(time, player, paused) {
    for (const p of this.pages) {
      if (p.got) continue;
      // ひらひら舞う（風に流されては戻る）
      p.g.setPosition(p.x + Math.sin(time / 260 + p.ph) * 5, p.y + (p.hop ?? 0) + Math.sin(time / 410 + p.ph) * 4);
      p.g.setAngle(Math.sin(time / 180 + p.ph) * (p.flying ? 160 : 35));
      if (paused || p.flying) continue;
      // 取り逃した（追い風の向きに追い越した）：ページが追い風に運ばれて、少し先へ飛んでいく（戻らなくていいように）
      if (player.x > p.x + 48 && !isRequestDone('jupiter')) {
        this.flyAhead(p, player);
        continue;
      }
      if (Math.abs(player.x - p.g.x) < 14 && Math.abs(player.y - 14 - p.g.y) < 20) {
        p.got = true;
        const got = [...(progress('jupiter').pages ?? []), p.i];
        setProgress('jupiter', { pages: got });
        Sound.play('page');
        sparkle(this.scene, p.g.x, p.g.y, { count: 6, color: 0xfff4d0 });
        this.scene.tweens.add({ targets: p.g, y: p.g.y - 20, alpha: 0, duration: 400, onComplete: () => p.g.destroy() });
        this.toast(this.data.lines.picked(got.length));
      }
    }
  }

  // 追い風に運ばれて、プレイヤーの少し先（約30マス先。台座の右の台地まで）の、平らな地面の上へ飛んでいく。
  // 窪地（大赤斑）や坂の途中には降りない。高さは地面の1.4行上（走りながら触れる高さ）
  flyAhead(p, player) {
    const f = this.features;
    const s = f.cm.terrainSurface;
    const toCol = (x) => Math.floor((x - f.mapX) / TILE);
    const last = s.length - 4;
    const flat = (c) => s[c] > 0 && [-2, -1, 1, 2].every((d) => s[c + d] === s[c]);
    // 観測者（台座の手前）を大きく越えた先までは飛ばない。それでもプレイヤーの後ろになるときは、すぐ前へ
    let c = Math.min(toCol(player.x) + PAGE_AHEAD + p.i * 3, toCol(this.x) + 12, last);
    if (c <= toCol(player.x) + 2) c = toCol(player.x) + 4;
    while (c < last && !flat(c)) c += 1;
    if (!flat(c)) return; // 降りる場所がない（ふつうは起きない）
    const tx = f.mapX + (c + 0.5) * TILE;
    const ty = f.mapY + (s[c] - 1.4) * TILE;
    p.flying = true;
    Sound.play('page');
    this.scene.tweens.add({
      targets: p,
      x: tx,
      duration: 1400,
      ease: 'Sine.easeInOut',
      onComplete: () => (p.flying = false),
    });
    this.scene.tweens.add({ targets: p, y: ty, duration: 1400, ease: 'Sine.easeInOut' });
    p.hop = 0;
    this.scene.tweens.add({ targets: p, hop: -56, duration: 700, yoyo: true, ease: 'Sine.easeOut' }); // 一度ふわっと舞い上がってから降りる
  }

  toast(text) {
    const t = this.scene.add
      .text(480, 108, text, { fontFamily: FONT, fontSize: '18px', color: '#fff4d8', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(950);
    this.scene.tweens.add({ targets: t, alpha: 0, y: 96, delay: 1200, duration: 500, onComplete: () => t.destroy() });
  }

  // ---------- 話す ----------
  nearby(player) {
    if (this.mode !== 'explore') return false;
    if ((this.id === 'mercury' || this.id === 'venus') && !this.visible) return false;
    if (this.id === 'saturn' && this.g.alpha < 0.3) return false;
    const rx = this.id === 'neptune' ? 40 : this.id === 'uranus' ? 34 : 26;
    const ry = this.id === 'neptune' ? 48 : 34;
    return Math.abs(player.x - this.x) < rx && Math.abs(player.y - this.y) < ry;
  }

  async talk(dialog) {
    this.dialog = dialog;
    const id = this.id;
    // 会った順（はじめて話しかけた順）を覚える。エンドロールの並びと包帯のほどけ方は、部屋ではなく、この順で決める
    const met = GameState.data.metOrder ?? [];
    if (!met.includes(id)) GameState.set({ metOrder: [...met, id] });
    if (id === 'mercury') return this.talkMessenger();
    if (id === 'venus') {
      // 歌っているあいだは、字幕をもう一度明るくするだけ（歌を止めない）。頼みのあとは、話すとまた歌ってくれる
      if (this.song) {
        this.scene.tweens.add({ targets: this.song.caption, scale: { from: 1.08, to: 1 }, duration: 350 });
        return null;
      }
      if (isRequestDone('venus')) await this.after();
      if (!this.song) this.startSong();
      return null;
    }
    // 時の番人：池と谷では仕掛けのヒントだけ。台地では頼みごとの話。玉を取ったあとは、帰り方のヒント
    if (id === 'saturn') {
      if (this.haunt !== 'home') return this.stepHint();
      if (GameState.data.orbs.saturn && GameState.data.clues.includes('obs-saturn-b')) return this.stepHint();
    }
    if (isRequestDone(id)) {
      if (id === 'saturn') await this.sayHint(); // 頼みが済んだあとに初めて話しても、ヒントは言う
      return this.after();
    }
    const L = this.data.lines;
    const items = GameState.data.items;
    const first = !progress(id).met;
    if (first) {
      setProgress(id, { met: true });
      await this.before();
    }
    if (id === 'earth') {
      if (!GameState.data.clues.includes('calendar')) return this.say(L.ask);
      if (first) await this.say(L.ask);
      await this.narr(L.tell);
      await this.say(L.reply);
      await this.complete();
      await this.say(items.includes('tape') ? L.tapeHave : L.tape);
      return this.after();
    }
    if (id === 'mars') {
      if (!items.includes('rustyKey')) return this.say(L.ask);
      await this.narr(L.show);
      await this.say(L.reply);
      await this.complete();
      return this.after();
    }
    if (id === 'uranus') {
      // サングラスは、雪崩の場面で手に入る（SnowMountain が obs.uranus.glasses を立てる）
      if (!progress('uranus').glasses) return this.say(L.ask);
      await this.say(L.thanks);
      rememberClue('obs-uranus-h');
      await this.say(L.hint, true); // 昔は、これを通して……黒いしみがいくつも
      await this.after(); // 雲のすき間だと思っておった（黒点の謎のヒント）
      await this.say(L.give);
      if (!items.includes('solarFilter')) GameState.set({ items: [...GameState.data.items, 'solarFilter'] });
      Sound.play('pickup');
      await this.narr(ITEMS.solarFilter.message);
      await this.complete();
      return null;
    }
    if (id === 'jupiter') {
      const n = (progress('jupiter').pages ?? []).length;
      if (n < 3) return this.say(`${L.ask}\n${L.left(3 - n)}`);
      await this.narr(L.give);
      await this.say(L.reply);
      rememberClue('jupiterGalileo');
      for (const page of CLUES.jupiterGalileo) await this.dialog.message(page, { color: NOTE_TEXT_COLOR.riddle }); // 謎のヒント（琥珀色の文字）
      await this.complete();
      return this.after();
    }
    if (id === 'saturn') {
      await this.sayHint();
      if (GameState.data.clues.includes('saturnDiagram')) {
        // 鍵で台座を開けたあと（頼みは、開けたときに済んでいる）
        await this.say(L.opened);
        return this.after();
      }
      const talks = (progress('saturn').talks ?? 0) + 1;
      setProgress('saturn', { talks });
      if (talks === 1) return this.say(L.ask);
      if (talks === 2) return this.say(L.ask2);
      await this.say(L.giveUp);
      await this.complete();
      return this.after();
    }
    if (id === 'neptune') {
      // 頼みごとはない。話すだけで膜が消える
      await this.complete();
      return this.after();
    }
    return null;
  }

  // 伝令：明るいうちに3回つかまえると、封筒を渡してくれる
  async talkMessenger() {
    if (isRequestDone('mercury')) return this.after();
    const L = this.data.lines;
    const n = (progress('mercury').catches ?? 0) + 1;
    setProgress('mercury', { catches: n });
    if (n === 1) {
      await this.before();
      await this.say(L.catch1);
    } else if (n === 2) {
      await this.say(L.catch2);
    } else {
      await this.say(L.catch3);
      rememberClue('mercuryEnvelope');
      for (const page of CLUES.mercuryEnvelope) await this.dialog.message(page, { color: NOTE_TEXT_COLOR.riddle }); // 謎のヒント（琥珀色の文字）
      await this.complete();
      return this.after();
    }
    // 走り去る（次に暗くなって、別の場所に移るまで姿を消す）
    this.fled = true;
    Sound.play('dodge');
    return null;
  }

  // 歌い手：歌い終わると、鏡文字と同じ言葉を教えてくれる
  async songEnds() {
    this.dialog = this.scene.dialog;
    const L = this.data.lines;
    await this.narr(L.end);
    await this.say(L.clue, true); // 鏡文字と同じ言葉：謎のヒント
    rememberClue('venusMirror');
    await this.complete();
    return this.after();
  }

  // riddle：謎のヒント（物語のかけら）として、文字を琥珀色にする（DESIGN.md「メモの種類」）。頼みごとのやりとりは白のまま
  say(text, riddle = false) {
    return this.dialog.message(text, { name: this.name, portrait: this.portrait, color: riddle ? NOTE_TEXT_COLOR.riddle : undefined });
  }

  narr(text) {
    return this.dialog.message(text);
  }

  async before() {
    rememberClue(`obs-${this.id}-a`);
    await this.say(this.data.before, true);
  }

  // 時の番人：帰りのパズル（水門と水車）のヒントの一言。まだ言っていなければ言う（記録帳に残る）
  async sayHint() {
    if (GameState.data.clues.includes('obs-saturn-h')) return;
    rememberClue('obs-saturn-h');
    await this.say(this.data.lines.hint, true);
  }

  async after() {
    rememberClue(`obs-${this.id}-b`);
    await this.say(this.data.after, true);
  }

  // 頼みが済んだ：玉の台座を覆っていた膜が消える
  async complete() {
    markRequestDone(this.id);
    if (this.scene.dissolveMembrane?.()) await this.narr(OBSERVER_TEXT.unveiled);
  }

  // 逃走パート：崩れた岩の橋がかかったら、そっと指さして「行け。振り返るな」
  urge() {
    if (this.mode !== 'escape') return;
    this.scene.tweens.add({ targets: this.g, alpha: { from: 0.62, to: 0.85 }, duration: 500, yoyo: true });
    subtitle(this.scene, OBSERVER_TEXT.go, { voice: 'plain', hold: 1800, y: 440 });
  }

  destroy() {
    this.song?.handle.stop(0.3);
    this.song = null;
    this.objects.forEach((o) => {
      this.scene.tweens.killTweensOf(o);
      o.destroy();
    });
    this.objects = [];
  }
}
