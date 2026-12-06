import Phaser from 'phaser';
import { FONT, PLANET_ORDER, GAME_TITLE } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';
import { Music } from '../systems/Music.js';
import { drawOrb } from '../systems/Orbs.js';
import { holdSkip } from '../systems/Cutscene.js';
import { drawObserverPose } from '../objects/Observer.js';
import { OBSERVERS } from '../config/story.js';
import { RING } from '../config/planets.js';

// エンドロール（DESIGN.md「エンドロール」）。黒い画面に白い文字が、下から上へゆっくり流れる。
// 背景を水星から海王星までの玉が順番に横切っていき、最後に太陽が白く輝いて終わる。そのあと目覚め（WakeUpScene）へ。
// クレジットの名前は全部 syofa（テストプレイだけ「キムチ」）。
const CREDITS = [
  ['title', GAME_TITLE],
  ['gap'],
  ['head', '企画・制作'],
  ['name', 'syofa'],
  ['gap'],
  ['head', 'プログラム'],
  ['name', 'syofa'],
  ['gap'],
  ['head', '絵'],
  ['name', 'syofa'],
  ['gap'],
  ['head', '音楽・効果音'],
  ['name', 'syofa'],
  ['gap'],
  // 全部 syofa、という並びそのものが小ネタ（feedback1.md 4-2）
  ['head', '歌'],
  ['name', 'syofa'],
  ['gap'],
  ['head', '海竜の鳴き声'],
  ['name', 'syofa'],
  ['gap'],
  ['head', 'テストプレイ'],
  ['name', 'キムチ'],
  ['gap'],
  ['head', 'Special Thanks'],
  ['name', 'ここまで遊んでくれた、あなた'],
  ['gap'],
  ['gap'],
  ['gap'],
  ['gap'],
  ['gap'],
  // いちばん最後のカード：画面の真ん中で止めて、ほかより長く（1.5倍）見せる（feedback1.md 4-1）
  ['end', 'Thank you for playing', 'last'],
];
// 文字は流れ続けるので、ひとつの行が画面の真ん中あたり（上下 1/3 の帯、180px）を通る時間を「1枚のカードの長さ」とみなし、
// 最後のカードはその1.5倍、真ん中で止める
const CARD_MS = (180 / 34) * 1000;
const LAST_HOLD_MS = CARD_MS * 1.5;
const SCROLL = 34; // 文字が流れる速さ（px/秒）
const OBS_RISE = 46; // 観測者が昇っていく速さ（px/秒）

// 観測者に出会った順（エンドロールの並び）。目のない者（深海の部屋）はいつも最後
export function meetOrder(met = GameState.data.metOrder ?? []) {
  const LAST = 'neptune';
  const seen = met.filter((id, i) => RING.includes(id) && id !== LAST && met.indexOf(id) === i);
  return [...seen, ...RING.filter((id) => id !== LAST && !seen.includes(id)), LAST];
}

export class EndingScene extends Phaser.Scene {
  constructor() {
    super('Ending');
  }

  create() {
    GameState.set({ phase: 'end' });
    this.cameras.main.setBackgroundColor('#000000');
    Music.play('ending');
    this.done = false;

    // 背景の星
    const stars = this.add.graphics().setDepth(0);
    for (let i = 0; i < 120; i++) stars.fillStyle(0xffffff, 0.15 + Math.random() * 0.5).fillRect(Math.random() * 960, Math.random() * 540, 1, 1);

    // 文字（下から上へ）
    this.credits = this.add.container(480, 580).setDepth(10);
    let y = 0;
    let lastTop = null;
    for (const [kind, text, tag] of CREDITS) {
      if (kind === 'gap') {
        y += 46;
        continue;
      }
      const size = kind === 'title' ? 44 : kind === 'head' ? 16 : kind === 'end' ? 30 : 24;
      const color = kind === 'head' ? '#a8a0a0' : '#ffffff';
      if (tag === 'last' && lastTop === null) lastTop = y;
      this.credits.add(this.add.text(0, y, text, { fontFamily: FONT, fontSize: `${size}px`, color }).setOrigin(0.5, 0));
      y += size + 14;
    }
    this.creditsH = y;
    this.lastMid = (lastTop + y) / 2; // 最後のカードの真ん中（文字の入れ物の中の位置）

    // 水星から海王星までの玉が、順番に背景を横切る
    PLANET_ORDER.forEach((id, i) => {
      const g = this.add.graphics().setDepth(2).setAlpha(0.85);
      const r = id === 'jupiter' || id === 'saturn' ? 34 : 22;
      drawOrb(g, id, 0, 0, r);
      const fromLeft = i % 2 === 0;
      g.setPosition(fromLeft ? -60 : 1020, 90 + ((i * 137) % 360));
      this.tweens.add({ targets: g, x: fromLeft ? 1020 : -60, y: g.y + (i % 3 - 1) * 40, duration: 9000, delay: 1500 + i * 3200, ease: 'Linear' });
    });
    // 8人の観測者が、出会った順に1人ずつ、左右交互に下から昇っていく。呼び名だけ出す。
    // 後の人ほど包帯がほどけていき、最後の「目のない者」は途中で止まって、小さく手を振る。
    // 順番はセーブの metOrder（はじめて話しかけた順）。話しかけなかった人は、そのあとに外周の順で。目のない者はいつも最後
    const order = meetOrder();
    this.observers = order.map((id, i) => {
      const d = OBSERVERS[id];
      const last = i === order.length - 1;
      const x = i % 2 === 0 ? 170 : 790;
      const c = this.add.container(x, 600).setDepth(4).setAlpha(0);
      const g = this.add.graphics().setScale(2.2);
      const label = this.add.text(0, 14, d.name, { fontFamily: FONT, fontSize: '15px', color: '#b8b0b8' }).setOrigin(0.5, 0);
      c.add([g, label]);
      const o = { id, d, c, g, last, bandage: 1 - (i / (order.length - 2)) * 0.92, at: 1200 + i * 3000, stopY: last ? 330 : null };
      this.tweens.add({ targets: c, alpha: 0.8, duration: 900, delay: o.at });
      return o;
    });
    this.startTime = this.time.now;

    // 最後に太陽が白く輝く
    this.sun = this.add.circle(480, 270, 60, 0xffffff, 0).setDepth(3);
    this.sunGlow = this.add.circle(480, 270, 120, 0xfff6d8, 0).setDepth(3);

    if (GameState.data.cleared) this.skip = holdSkip(this, () => this.finish());
    this.cameras.main.fadeIn(1500, 255, 255, 255);
  }

  update(time, delta) {
    if (this.done) return;
    this.updateObservers(time, delta);
    if (this.stopped) return;
    this.credits.y -= SCROLL * (delta / 1000);
    // 最後のカード（Thank you for playing）が画面の真ん中に来たら止める。1.5倍の長さ見せてから、文字が消えて、太陽が白く輝く
    if (this.credits.y + this.lastMid <= 270) {
      this.credits.y = 270 - this.lastMid;
      this.stopped = true;
      this.time.delayedCall(LAST_HOLD_MS, () => {
        if (this.done) return;
        this.tweens.add({ targets: this.credits, alpha: 0, duration: 900 });
        this.tweens.add({ targets: this.sun, fillAlpha: 1, scale: 1.4, duration: 4000, delay: 500, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: this.sunGlow, fillAlpha: 0.35, scale: 2.4, duration: 4500, delay: 500, ease: 'Sine.easeInOut' });
        this.time.delayedCall(7000, () => this.finish());
      });
    }
  }

  updateObservers(time, delta) {
    const t = time - this.startTime;
    for (const o of this.observers) {
      if (t < o.at) continue;
      // 昇っていく（目のない者は途中で止まる）
      if (o.stopY === null || o.c.y > o.stopY) o.c.y -= OBS_RISE * (delta / 1000) * (o.stopY !== null ? Math.max(0.15, Math.min(1, (o.c.y - o.stopY) / 120)) : 1);
      const waving = o.last && o.c.y < o.stopY + 6;
      drawObserverPose(o.g, o.d.pose, { bandage: o.d.pose === 'eyeless' ? 0 : o.bandage, t: time, arm: waving ? 'wave' : undefined, wave: time / 160 });
      if (o.c.y < -120) o.c.setVisible(false);
    }
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.skip?.stop();
    Music.stop(2);
    this.cameras.main.fadeOut(1800, 255, 255, 255);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('WakeUp'));
  }
}
