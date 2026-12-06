import Phaser from 'phaser';
// 輪の部屋（土星）の鉄球と水位のパズル（DESIGN.md「土星」）。stage.puzzle を読む。座標は「円の左上 = (0,0)」のタイル座標。
//
// 部屋の背骨は「水位の上げ下げ」。水位は「低い」「高い」の2つだけ。
//   - 谷底の水門の穴に鉄球を押し込むと栓になって、水位が高くなる（水面が rise.rows 行上がる）
//   - 浜のレバーを引くと栓が外れ、鉄球が浮いて戻り、水位が低くなる。何度でも行き来できる
//
// 鉄球の決まり（どの鉄球も同じ。地面の形はタイルから読む）
//   - 水の上では浮く（中心は水面の2px下）。水のない所では地面に乗り、段の下へは落ちる
//   - 横から押すと転がる。水の上はゆっくり止まり、地面の上はすぐ止まる
//   - 浮いているときは、16px までの段なら浮き上がって乗り上げられる（水位が高いとき、棚のふちに乗り上げる）。
//     地面の上では 4px の段も越えられない（棚のくぼみに入った鉄球は、くぼみから出られない）
//   - 上からだけ乗れる。横からはぶつからないので、プレイヤーはすり抜けて裏側へ回れる
//   - 壁際で止まるのは中心が壁から14px。プレイヤーは壁から6pxまで泳げる → 壁際や隅に押し込んでも、裏側から押し戻せる
//   - 鉄球は3つとも部屋から出ない：谷に2つ（谷底 ⇄ 棚のくぼみ ⇄ 管 の輪でまわる）、飛び石の池に1つ（池から出ない）
//
// 仕掛け
//   - 低い梁（lintel）：谷の東の端の上。下面は高い水面の16px上 → 浮いた鉄球（上の端は水面の12px上）はくぐれる、
//     浮いたプレイヤー（頭は水面の22px上）はくぐれない。水位が高いあいだ、梁の下の鉄球は流れで棚のほうへ運ばれる
//   - 縄ばしご：はじめて梁か棚の上に立つか、鉄球が棚（ふち・くぼみ）に上がると、梁の西の面に下ろす（段は上からだけ乗れる）
//   - 板（plate）：棚のくぼみの床。鉄球かプレイヤーが乗っているあいだだけ、門（gate）が開く（人は降りたらすぐ閉まり、門まで間に合わない）
//   - 格子（grate）：くぼみの床。鉄球だけが下の管に落ち、谷の管の口（pipeMouth）から出てくる。
//     水位が高いと管の口が沈んでいて、格子の上で止まる（水位が下がると、そのまま管へ落ちる）
//   - 留め金（latch）：深い池の底のばねの上。鉄球が近くに来ると爪が開いて光る。沈めるとカチッとはまり（ばねが縮む）、latch.ms 後に外れて打ち上げられる。
//     上に乗っていたプレイヤーも一緒に打ち上げられる。水位が高いと強く（回し車の板まで届く）、低いと弱い
//   - 回し車（水車 wheel）：水位が高いと羽根の先が水に浸かって回り、ふちの板が開く（乗れる）。低いと止まって畳まれる
//
// 大事な数字（W2 = 高い水面、W1 = 低い水面 = W2 + 64）
//   - 梁の上面は W2−64：浮いた鉄球の上から跳ぶと届く（W2−99.6）、水からは届かない（W2−47.5）、水位が低いと鉄球の上からも届かない（W1−105.6 = W2−41.6）
//   - 回し車のいちばん下の板の上面は約 W2−139：浮いた鉄球の上からは届かない。打ち上げ（高い）なら約 W2−220 まで上がって届く
//     打ち上げ（低い）は約 W1−123 = W2−59 まで（届かない。水位が低いと板も畳まれている）
//   この関係が崩れるとパズルが壊れるので、数字を変えるときは DESIGN.md の表を確かめること
import { Sound } from '../systems/Sound.js';
import { Moon } from './Moon.js';
import { sparkle } from '../systems/Feel.js';
import { subtitle } from '../systems/Cutscene.js';
import { drawCarving } from './SaturnCarvings.js';

const FLOAT_DY = 2; // 鉄球の中心は水面の何px下か
const R = 14; // 鉄球の半径
const PUSH_V = 90; // 押したときの速さ（px/秒）
const BALL_GAP = 28; // 鉄球どうしの間（中心から中心）
const DRIFT_V = 30; // 水位が高いとき、梁の下から棚のほうへ運ぶ流れの速さ（px/秒）
const GRAVITY = 963; // 土星の重力（落ちる鉄球）
const STEP_FLOAT = 18; // 浮いている鉄球が乗り上げられる段（px）
const PEEK = { in: 350, hold: 800, out: 350, maxX: 260, maxY: 130 }; // 結果を見せるカメラ（合わせて1.5秒。操作は止めない）
const STEP_LAND = 4; // 地面の上の鉄球が越えられる段（px）

export class SaturnPuzzle {
  constructor(scene, { stage, toWorld, waters, layer, player, objects, colliders }) {
    this.scene = scene;
    this.cfg = stage.puzzle;
    this.toWorld = toWorld;
    this.layer = layer;
    this.player = player;
    this.objects = objects;
    this.colliders = colliders;
    const P = this.cfg;
    this.water = waters[P.water ?? 0];
    this.lowTop = this.water.top; // 低い水面（縄ばしごの長さにも使うので、はじめに決める）
    const xAt = (col) => toWorld(col, 0)[0];
    const yAt = (row) => toWorld(0, row)[1];
    if (P.lintel) this.lintel = { x0: xAt(P.lintel.from), x1: xAt(P.lintel.to + 1), top: yAt(P.lintel.topRow), bottom: yAt(P.lintel.bottomRow) };
    if (P.plate) this.plate = { x0: xAt(P.plate.from), x1: xAt(P.plate.to + 1), y: yAt(P.plate.row) };
    if (P.grate) this.grate = { x0: xAt(P.grate.from), x1: xAt(P.grate.to + 1), y: yAt(P.grate.row) };
    if (P.pipeMouth) this.mouth = { x: xAt(P.pipeMouth.col), y: yAt(P.pipeMouth.row) };
    this.balls = P.balls.map((b, i) => this.makeBall(xAt(b.col), waters[b.water ?? P.water ?? 0], i));
    this.drawShelfParts();
    if (P.gate) this.makeGate(P.gate, xAt, yAt);
    if (P.ladder) this.makeLadder(P.ladder, xAt, yAt);
    // 水門の穴と、水位
    if (P.drain) {
      this.drain = { x0: xAt(P.drain.from), x1: xAt(P.drain.to + 1), floor: yAt(P.drain.floorRow) };
      this.drawDrain();
      this.drainSound = Sound.start('drainLoop');
    }
    this.plugged = false;
    this.riseTo = P.rise ? this.water.top - P.rise.rows * 16 : null;
    if (P.latch) {
      this.latch = { x0: xAt(P.latch.from), x1: xAt(P.latch.to + 1), floor: yAt(P.latch.floorRow), ...P.latch };
      this.drawLatch();
    }
    if (P.wheel) this.makeWheel(P.wheel);
    // 壁の絵（文字のない3コマ。SaturnCarvings.js）
    for (const c of P.carvings ?? []) this.objects.push(...drawCarving(scene, c.kind, xAt(c.col), yAt(c.row), { post: c.postRow ? yAt(c.postRow) : null, depth: c.depth }));
    this.makeGlows();
  }

  // ---------- 仕掛けの物の印（近づくと小さく光る。調べられる物のうしろの光と同じ青緑色） ----------
  makeGlows() {
    const mid = (o) => (o.x0 + o.x1) / 2;
    const spots = this.balls.map((b) => ({ at: () => (b.mode === 'free' ? [b.sprite.x, b.sprite.y] : null), depth: 10.15, r: 22 }));
    if (this.drain) spots.push({ at: () => (this.plugged ? null : [mid(this.drain), this.drain.floor - 2]), depth: 10.62, r: 26 });
    if (this.plate) spots.push({ at: () => [mid(this.plate), this.plate.y - 2], depth: 1.12, r: 20 });
    if (this.grate) spots.push({ at: () => [mid(this.grate), this.grate.y - 2], depth: 1.12, r: 20 });
    if (this.latch) spots.push({ at: () => [mid(this.latch), this.latch.floor - 26], depth: 10.62, r: 26 });
    this.glows = spots.map((s) => {
      const g = this.scene.add.circle(0, 0, s.r, 0x4ad8c8, 1).setDepth(s.depth).setAlpha(0);
      const core = this.scene.add.circle(0, 0, s.r * 0.6, 0x9af4e8, 1).setDepth(s.depth).setAlpha(0);
      this.objects.push(g, core);
      return { ...s, g, core, k: 0 };
    });
  }

  updateGlows(time, delta, player) {
    for (const s of this.glows) {
      const at = s.at();
      // 谷底の物は、水面に浮いていても分かるように、縦は広めに見る
      const near = !!at && Math.abs(player.x - at[0]) < 76 && Math.abs(player.y - 14 - at[1]) < 190;
      s.k += ((near ? 1 : 0) - s.k) * Math.min(1, delta / 180);
      if (at) {
        s.g.setPosition(...at);
        s.core.setPosition(...at);
      }
      const a = s.k * (0.75 + 0.25 * Math.sin(time / 260));
      s.g.setAlpha(a * 0.22);
      s.core.setAlpha(a * 0.22);
    }
  }

  // ---------- 結果を見せる：カメラが (x, y) のほうへ少しだけ動いて、戻る ----------
  // カメラの追いかける位置をずらすだけなので、プレイヤーはいつも画面の中にいて、そのまま動ける
  peek(x, y) {
    const cam = this.scene.cameras.main;
    const p = this.player;
    const clamp = Phaser.Math.Clamp;
    const to = { x: clamp(p.x - x, -PEEK.maxX, PEEK.maxX), y: clamp(p.y - y, -PEEK.maxY, PEEK.maxY) };
    const off = cam.followOffset;
    this.peekTween?.stop();
    this.peekTween = this.scene.tweens.chain({
      targets: off,
      tweens: [
        { x: to.x, y: to.y, duration: PEEK.in, ease: 'Sine.easeInOut' },
        { x: 0, y: 0, delay: PEEK.hold, duration: PEEK.out, ease: 'Sine.easeInOut' },
      ],
    });
  }

  // ---------- 時の番人のヒント：今どこまで進んでいるか（config/story.js の OBSERVERS.saturn.steps の名前） ----------
  // back：玉を取ったあと（帰り）
  hintStep(back) {
    const L = this.lintel;
    const onShelf = this.balls.filter((b) => b.mode === 'free' && b.water === this.water && b.sprite.x > L.x1 - R).length;
    if (back) {
      if (onShelf) return this.highWater() ? 'lever' : 'grate';
      return this.plugged ? 'latch' : 'replug';
    }
    if (onShelf) return 'go';
    if (!this.plugged) return 'plug';
    return this.ladderDown ? 'weight' : 'ride';
  }

  // ---------- 地面の形（タイル） ----------
  tileAt(x, y) {
    const t = this.layer.getTileAtWorldXY(x, y);
    return t && t.collides ? t : null;
  }

  // x の列で、fromY より下にある、いちばん上の地面の上面（なければ Infinity）
  groundTop(x, fromY) {
    for (let y = fromY; y < fromY + 640; y += 8) {
      const t = this.tileAt(x, y);
      if (t) return t.getTop();
    }
    return Infinity;
  }

  // x の所で、y0〜y1 の高さに壁があれば、そのタイル
  wallAt(x, y0, y1) {
    for (let y = y0; y <= y1; y += 4) {
      const t = this.tileAt(x, y);
      if (t) return t;
    }
    return this.tileAt(x, y1);
  }

  // ---------- 鉄球 ----------
  makeBall(x, water, i) {
    const scene = this.scene;
    const p = this.player;
    const s = scene.physics.add.sprite(x, water.top + FLOAT_DY, 'ironball').setDepth(10.2).setImmovable(true);
    s.body.setAllowGravity(false);
    s.body.setSize(22, 8).setOffset(3, 1);
    // 上からだけ乗れる（月と同じ一方通行）
    this.colliders.push(scene.physics.add.collider(p, s, null, () => p.body.velocity.y >= s.body.velocity.y - 1 && p.body.prev.y + p.body.height <= s.body.prev.y + 6));
    this.objects.push(s);
    return { sprite: s, water, mode: 'free', vx: 0, vy: 0, phase: i * 1.7, floating: true, settled: true };
  }

  // 横から押されたか：プレイヤーが鉄球の横から、鉄球のほうへ動いていたら、押した向き（-1 / 1）。押していなければ 0
  pushDir(b, player) {
    const s = b.sprite;
    const pb = player.body;
    const dx = s.x - player.x;
    const side = Math.abs(dx) < 19 && Math.abs(pb.center.y - s.y) < 18 && pb.bottom > s.body.top + 3; // 上に乗っているときは押さない
    const dir = Math.abs(pb.velocity.x) > 40 ? Math.sign(pb.velocity.x) : 0;
    return side && dir && Math.sign(dx) === dir ? dir : 0;
  }

  // 鉄球が棚のほう（梁の下〜棚のふち）にいるか
  nearLintel(x) {
    const L = this.lintel;
    return !!L && x > L.x0 - R && x < L.x1 + R + 4;
  }

  updateFreeBall(b, time, delta, player, paused) {
    const s = b.sprite;
    const dt = Math.max(1, delta) / 1000;
    const w = b.water;
    const inWaterX = s.x >= w.x0 && s.x < w.x1;
    const gTop = this.groundTop(s.x, s.y - R + 1);
    const restY = gTop - R;
    const floatY = inWaterX ? w.top + FLOAT_DY : Infinity;
    const floating = floatY <= restY;
    const bob = floating ? Math.sin(time / 600 + b.phase) * 3 : 0;
    const targetY = (floating ? floatY : restY) + bob;
    // 乗り上げている途中：浮いていた鉄球の中心が棚のふちを越えて、まだふちの高さまで上がりきっていない。
    // このあいだも浮いているときと同じ段の高さで見る（そうしないと、乗り上げるはずの棚が壁になって、梁の下へ押し戻される）
    b.climb = !floating && (b.floating || !!b.climb) && s.y > restY + 2;
    b.floating = floating;
    b.groundTop = gTop;

    // 縦：支えより上にいたら落ちる。支えに乗っていたら（浮いていたら）、その高さへ寄せる
    let vyBody;
    if (b.vy !== 0 || s.y < targetY - 7) {
      b.vy = Math.min(b.vy + GRAVITY * dt, 620);
      let ny = s.y + b.vy * dt;
      if (b.vy > 0 && ny >= targetY) {
        ny = targetY;
        b.vy = 0;
        if (floating) {
          this.splash(s.x, w.top);
          Sound.play('splash');
        } else Sound.play('land');
        s.rotation = 0;
      }
      vyBody = (ny - s.y) / dt;
      b.settled = false;
    } else {
      vyBody = (targetY - s.y) * 10;
      b.settled = true;
    }
    s.body.setVelocityY(vyBody);
    if (paused) {
      s.body.setVelocityX(0);
      return;
    }

    // 横：押す・止まる・流れ
    const dir = b.settled ? this.pushDir(b, player) : 0;
    if (dir) {
      b.vx = dir * PUSH_V;
      s.x = player.x + dir * 19; // 体の前に押し出す（すり抜けない）
    }
    if (b.settled) b.vx *= Math.pow(floating ? 0.15 : 0.05, dt);
    if (Math.abs(b.vx) < 3) b.vx = 0;
    // 水位が高いあいだ、梁の下〜棚のふちの鉄球は、流れで棚のくぼみへ運ばれる（プレイヤーは梁の下に入れないので）
    if (w === this.water && this.highWater() && this.nearLintel(s.x) && b.vx < DRIFT_V) b.vx = DRIFT_V;

    let nx = s.x + b.vx * dt;
    if (b.vx !== 0) {
      const sign = Math.sign(b.vx);
      const top = s.y - R + 2;
      const bottom = s.y + R - (floating || b.climb ? STEP_FLOAT : STEP_LAND);
      const t = this.wallAt(nx + sign * R, top, bottom);
      if (t) {
        nx = sign > 0 ? t.getLeft() - R : t.getRight() + R;
        b.vx = 0;
      }
    }
    // ほかの鉄球（同じくらいの高さのもの）とは重ならない
    for (const o of this.balls) {
      if (o === b || o.mode !== 'free' || Math.abs(o.sprite.y - s.y) > 20) continue;
      if (o.sprite.x < s.x && nx < o.sprite.x + BALL_GAP) {
        nx = o.sprite.x + BALL_GAP;
        if (b.vx < 0) b.vx = 0;
      } else if (o.sprite.x >= s.x && nx > o.sprite.x - BALL_GAP) {
        nx = o.sprite.x - BALL_GAP;
        if (b.vx > 0) b.vx = 0;
      }
    }
    if (!floating) s.rotation += ((nx - s.x) / R) * 1;
    s.body.setVelocityX((nx - s.x) / dt);

    if (!b.settled) return;
    // 水門の穴の上に来た（浮いている）：沈んで栓になる（1つだけ）
    const D = this.drain;
    if (D && floating && w === this.water && !this.plugged && s.x > D.x0 && s.x < D.x1) {
      this.plug(b);
      return;
    }
    // 留め金の上に来た（浮いている）：沈めてはめる（1つだけ）
    const La = this.latch;
    if (La && floating && w === this.water && !this.latched && s.x > La.x0 && s.x < La.x1) {
      this.toLatch(b, time);
      return;
    }
    // 格子の上（地面）：管に落ちる。管の口が水に沈んでいるときは入らない（格子の上で止まる）
    const G = this.grate;
    if (G && !floating && Math.abs(gTop - G.y) < 2 && s.x > G.x0 + 4 && s.x < G.x1 - 4) {
      if (!this.mouthSubmerged()) {
        this.toPipe(b, time);
        return;
      }
      if (dir && time > (this.mouthMsgAt ?? 0)) {
        this.mouthMsgAt = time + 4000;
        Sound.play('splash');
        this.scene.say?.({ kind: 'mechanism', pages: '鉄球は格子にはまったが、管の中へ落ちていかない。\n……管の口が、水に沈んでいるようだ。' });
      }
    }
  }

  // 管の道すじ（ワールド座標の点）：格子の真ん中から下りて、棚のふちの下で西へ曲がり、管の口へ上がる
  pipePath() {
    const G = this.grate;
    const M = this.mouth;
    const gx = (G.x0 + G.x1) / 2;
    const low = G.y + 30; // 格子の下 30px まで下りる
    const turnX = M.x + 12; // 口の少し東で上へ曲がる
    return [
      { x: gx, y: G.y + 4 },
      { x: gx, y: low },
      { x: turnX, y: low },
      { x: turnX, y: M.y },
      { x: M.x - 2, y: M.y },
    ];
  }

  // 板の上に鉄球かプレイヤーが乗っているか（土星の鉄球は水より軽く、人は水より重い。鉄球で開くなら人でも開く）。
  // プレイヤーは板の上に立っているあいだだけ（跳んだら、降りたのと同じ）。降りると門はすぐ固くなり、0.4秒で下りきる。
  // 板の東の端から門まで 170px（足の速さ 180px/秒で約0.94秒）あるので、走っても間に合わない
  plateLoaded() {
    const Pl = this.plate;
    if (!Pl) return false;
    const pb = this.player?.body;
    if (pb && pb.blocked.down && Math.abs(pb.bottom - Pl.y) < 3 && this.player.x > Pl.x0 && this.player.x < Pl.x1) return true;
    return this.balls.some((b) => b.mode === 'free' && b.settled && !b.floating && Math.abs(b.groundTop - Pl.y) < 2 && b.sprite.x > Pl.x0 && b.sprite.x < Pl.x1);
  }

  // ---------- 格子と管 ----------
  toPipe(b, time) {
    const s = b.sprite;
    b.mode = 'pipe';
    b.until = time + 1400;
    s.body.setVelocity(0, 0);
    s.body.enable = false;
    Sound.play('fall');
    this.scene.tweens.add({ targets: s, y: s.y + 20, alpha: 0, duration: 250 });
    // 管の断面の中を、小さな鉄球が通っていく（格子と管の口がつながっていると分かるように）
    const pts = this.pipePath();
    const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    const total = lens.reduce((a, b) => a + b, 0);
    const dot = this.scene.add.circle(pts[0].x, pts[0].y, 4, 0x8a8a92).setDepth(0.55).setStrokeStyle(1, 0x3a3a40);
    this.objects.push(dot);
    this.scene.tweens.addCounter({
      from: 0,
      to: total,
      delay: 150,
      duration: 1400 - 250,
      ease: 'Quad.easeIn',
      onUpdate: (tw) => {
        let d = tw.getValue();
        for (let i = 0; i < lens.length; i++) {
          if (d <= lens[i] || i === lens.length - 1) {
            const t = Math.min(1, d / lens[i]);
            dot.setPosition(pts[i].x + (pts[i + 1].x - pts[i].x) * t, pts[i].y + (pts[i + 1].y - pts[i].y) * t);
            break;
          }
          d -= lens[i];
        }
      },
      onComplete: () => dot.destroy(),
    });
  }

  updatePipeBall(b, time) {
    if (time < b.until) return;
    const s = b.sprite;
    this.scene.tweens.killTweensOf(s);
    s.setAlpha(1).setPosition(this.mouth.x - 8, this.mouth.y);
    s.body.enable = true;
    s.body.reset(s.x, s.y);
    s.rotation = 0;
    Sound.play('pop');
    b.mode = 'free';
    b.vx = -70;
    b.vy = -40;
  }

  // 管の口が水に沈んでいるか
  mouthSubmerged() {
    return !!this.mouth && this.water.top < this.mouth.y + 6;
  }

  // 管の口が水に沈んでいるあいだ、口からごぼごぼと泡が出る（気づける合図）
  updateMouthBubbles(time) {
    if (!this.mouth || !this.mouthSubmerged() || time < (this.nextMouthBubble ?? 0)) return;
    this.nextMouthBubble = time + 160 + Math.random() * 220;
    const { x, y } = this.mouth;
    const b = this.scene.add.circle(x - 10 + Math.random() * 8, y, 1.5 + Math.random() * 2, 0xe8f4ff, 0.8).setDepth(10.7);
    this.objects.push(b);
    this.scene.tweens.add({ targets: b, y: this.water.top - 2, x: b.x + (Math.random() - 0.5) * 10, alpha: 0.2, duration: 500 + Math.random() * 400, onComplete: () => b.destroy() });
    if (time > (this.nextGurgle ?? 0)) {
      this.nextGurgle = time + 1800;
      Sound.play('splash');
    }
  }

  // ---------- 門（板に鉄球かプレイヤーが乗っているあいだだけ開く） ----------
  makeGate(G, xAt, yAt) {
    const scene = this.scene;
    const x0 = xAt(G.col);
    const y0 = yAt(G.fromRow);
    const y1 = yAt(G.toRow + 1);
    this.gate = { x0, x1: x0 + 16, y0, y1, open: false };
    // 落とし格子（鉄の棒）。開くと上へ引き上がる
    const g = scene.add.graphics({ x: x0, y: y0 }).setDepth(1.6);
    const h = y1 - y0;
    g.fillStyle(0x3a3428, 1).fillRect(-4, -10, 24, 10); // 上の枠（動かない絵は別にしないで、一緒に上がる）
    for (let x = 1; x < 16; x += 5) g.fillStyle(0x8a8070, 1).fillRect(x, 0, 3, h);
    for (let y = 10; y < h; y += 22) g.fillStyle(0x6a6050, 1).fillRect(0, y, 16, 3);
    g.fillStyle(0xa89868, 1).fillRect(0, h - 4, 16, 4);
    this.gate.g = g;
    const frame = scene.add.graphics().setDepth(1.7);
    frame.fillStyle(0x2a241c, 1).fillRect(x0 - 6, y0 - 14, 28, 6).fillRect(x0 - 6, y0 - 14, 4, h + 14).fillRect(x0 + 18, y0 - 14, 4, h + 14);
    this.objects.push(g, frame);
    this.gate.zone = scene.add.zone(x0 + 8, (y0 + y1) / 2, 16, h);
    scene.physics.add.existing(this.gate.zone, true);
    this.colliders.push(scene.physics.add.collider(this.player, this.gate.zone));
    this.objects.push(this.gate.zone);
  }

  updateGate(player) {
    const G = this.gate;
    const want = this.plateLoaded();
    if (want === G.open) return;
    if (!want) {
      // 門の下にプレイヤーがいたら、出るまで閉めない（はさまない）
      const pb = player.body;
      if (pb.right > G.x0 - 2 && pb.left < G.x1 + 2 && pb.bottom > G.y0 && pb.top < G.y1) return;
    }
    G.open = want;
    const scene = this.scene;
    scene.tweens.killTweensOf(G.g);
    scene.tweens.add({ targets: G.g, y: want ? G.y0 - (G.y1 - G.y0) + 8 : G.y0, duration: want ? 900 : 400, ease: want ? 'Sine.easeOut' : 'Quad.easeIn' });
    G.zone.body.enable = !want;
    Sound.play(want ? 'doorOpen' : 'slam');
    // 門が開くところを見せる（板に乗ったり降りたりしても、続けては動かさない）
    if (want && scene.time.now > (this.nextGatePeek ?? 0)) {
      this.nextGatePeek = scene.time.now + 8000;
      this.peek(G.x0 + 8, (G.y0 + G.y1) / 2);
    }
    if (!want) scene.cameras.main.shake(160, 0.003);
  }

  // ---------- 縄ばしご ----------
  makeLadder(Ld, xAt, yAt) {
    const scene = this.scene;
    const lx = xAt(Ld.col);
    const L = this.lintel;
    const ROPE = 0x7a4a22;
    const ROPE_D = 0x4a2a10;
    const WOOD = 0xd89a54;
    const len = this.lowTop + 6 - L.top;
    // 茶色の縄と、明るい茶色の木の段。梁の上のはしを軸に、ばさっと下りて揺れる
    const g = scene.add.graphics({ x: lx, y: L.top }).setDepth(1.4).setVisible(false);
    for (const x of [-8, 6]) g.fillStyle(ROPE_D, 1).fillRect(x - 1, 0, 4, len).fillStyle(ROPE, 1).fillRect(x, 0, 2, len);
    for (let y = 3; y < len; y += 6) g.fillStyle(0xa06a38, 1).fillRect(-8, y, 2, 2).fillRect(6, y, 2, 2); // 縄のより目
    for (let y = 10; y < len - 2; y += 12) {
      g.fillStyle(ROPE_D, 1).fillRect(-11, y - 1, 22, 6);
      g.fillStyle(WOOD, 1).fillRect(-10, y, 20, 4);
      g.fillStyle(0xf4c888, 1).fillRect(-10, y, 20, 1);
    }
    this.ladderG = g;
    // 下ろす前：梁のはしに巻いてある縄ばしご（木の段のはしが、巻いた縄からのぞく）。梁のふちから縄の端が少し垂れる
    const c = scene.add.graphics({ x: L.x0 + 9, y: L.top - 9 }).setDepth(1.4);
    c.fillStyle(ROPE_D, 1).fillCircle(0, 0, 10);
    c.fillStyle(ROPE, 1).fillCircle(0, 0, 8.5);
    c.lineStyle(1.5, ROPE_D, 1).strokeCircle(0, 0, 5.5);
    c.fillStyle(ROPE_D, 1).fillCircle(0, 0, 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      c.fillStyle(WOOD, 1).fillRect(Math.round(Math.cos(a) * 7) - 2, Math.round(Math.sin(a) * 7) - 2, 4, 4);
    }
    c.fillStyle(ROPE_D, 1).fillRect(-14, 4, 8, 3).fillRect(-14, 4, 3, 18);
    c.fillStyle(WOOD, 1).fillRect(-18, 20, 11, 3);
    this.ladderRoll = c;
    this.objects.push(g, c);
    // 段（上からだけ乗れる）
    const p = this.player;
    this.rungs = Ld.rungs.map((row) => {
      const z = scene.add.zone(lx, yAt(row) + 4, 22, 8);
      scene.physics.add.existing(z, true);
      z.body.enable = false;
      this.colliders.push(scene.physics.add.collider(p, z, null, () => p.body.velocity.y >= 0 && p.body.prev.y + p.body.height <= z.body.top + 6));
      this.objects.push(z);
      return z;
    });
    this.ladderDown = false;
  }

  // 縄ばしごを下ろす（それからは、水位が高くても低くても、谷の水から梁の上へ登れる）。
  //   - プレイヤーがはじめて梁か棚の上に立ったとき（ふつうの解き方：浮いた鉄球から梁へ跳ぶ）
  //   - 鉄球が棚（ふち・くぼみ）に上がったとき。水位が高いと、鉄球だけが梁の下を流れて先に棚へ上がることがある。
  //     そのとき下ろさないと、谷に足場の鉄球がなくなって、プレイヤーが棚へ行けずに詰む
  updateLadder(player) {
    if (this.ladderDown || !this.lintel) return;
    const pb = player.body;
    const L = this.lintel;
    const right = this.gate ? this.gate.x0 : L.x1 + 256;
    const onTop = pb.blocked.down && player.x >= L.x0 && player.x <= right && pb.bottom <= L.bottom + 40;
    const ballUp = this.balls.some((b) => b.mode === 'free' && !b.floating && b.sprite.x > L.x1 && b.sprite.x < right && b.sprite.y < L.bottom + 48);
    if (!onTop && !ballUp) return;
    this.ladderDown = true;
    // ばさっと下りて、揺れて止まる
    const scene = this.scene;
    const g = this.ladderG;
    this.ladderRoll.setVisible(false);
    g.setVisible(true).setScale(1, 0.08);
    scene.tweens.add({ targets: g, scaleY: 1, duration: 520, ease: 'Bounce.easeOut' });
    scene.tweens.chain({ targets: g, tweens: [9, -7, 5, -3, 1.5, 0].map((angle, i) => ({ angle, duration: i ? 260 : 320, ease: 'Sine.easeInOut' })) });
    for (const z of this.rungs) z.body.enable = true;
    Sound.play('rustle');
    scene.time.delayedCall(330, () => Sound.play('softThud'));
    this.peek(g.x, (L.top + this.lowTop) / 2);
    // 操作を止めない字幕で知らせる
    subtitle(scene, onTop ? '縄ばしごを下ろした。水からも、登れる。' : '梁のはしの縄ばしごが、ほどけて落ちた。', { voice: 'plain', hold: 1800 });
  }

  // ---------- 棚のくぼみの板・格子、管の口 ----------
  drawShelfParts() {
    const scene = this.scene;
    const g = scene.add.graphics().setDepth(1.1);
    if (this.grate) {
      const { x0, x1, y } = this.grate;
      g.fillStyle(0x1a1610, 1).fillRect(x0, y, x1 - x0, 6);
      g.fillStyle(0xa89868, 1);
      for (let x = x0 + 2; x < x1; x += 6) g.fillRect(x, y, 2, 6);
      g.fillStyle(0xc8b574, 1).fillRect(x0, y, x1 - x0, 2);
    }
    // 格子から管の口まで、岩の中を通る管（断面）。岩を切って中を見せた絵：管の壁と、暗い中。格子の下から下りて、西へ曲がり、口へ上がる
    if (this.grate && this.mouth) {
      const pts = this.pipePath();
      const cut = scene.add.graphics().setDepth(0.5);
      // 岩の切り口（管のまわりを少し暗く）
      cut.lineStyle(22, 0x14100a, 0.55).strokePoints(pts);
      for (const pt of pts) cut.fillStyle(0x14100a, 0.55).fillCircle(pt.x, pt.y, 11);
      // 管の壁
      cut.lineStyle(14, 0x7a6a4c, 1).strokePoints(pts);
      for (const pt of pts) cut.fillStyle(0x7a6a4c, 1).fillCircle(pt.x, pt.y, 7);
      // 管の中（暗い）
      cut.lineStyle(8, 0x0e0c08, 1).strokePoints(pts);
      for (const pt of pts) cut.fillStyle(0x0e0c08, 1).fillCircle(pt.x, pt.y, 4);
      // 継ぎ目の輪（ドットの大きさで、等間隔に）
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        for (let d = 10; d < len - 6; d += 14) {
          const t = d / len;
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t;
          if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y)) cut.fillStyle(0xa89868, 1).fillRect(x - 1, y - 7, 2, 2).fillRect(x - 1, y + 5, 2, 2);
          else cut.fillStyle(0xa89868, 1).fillRect(x - 7, y - 1, 2, 2).fillRect(x + 5, y - 1, 2, 2);
        }
      }
      this.objects.push(cut);
    }
    if (this.mouth) {
      const { x, y } = this.mouth;
      g.fillStyle(0x6a5a40, 1).fillRect(x - 6, y - 14, 14, 28);
      g.fillStyle(0x1a1610, 1).fillCircle(x - 6, y, 11);
      g.lineStyle(2, 0xa89868, 1).strokeCircle(x - 6, y, 12);
    }
    this.objects.push(g);
    if (this.plate) {
      const { x0, x1, y } = this.plate;
      this.plateG = scene.add.graphics({ x: x0, y }).setDepth(1.15);
      this.plateG.fillStyle(0x5a5040, 1).fillRect(0, -3, x1 - x0, 4);
      this.plateG.fillStyle(0xd8c070, 1).fillRect(2, -4, x1 - x0 - 4, 2);
      this.objects.push(this.plateG);
    }
  }

  // ---------- 水門の穴（渦） ----------
  drawDrain() {
    const scene = this.scene;
    const D = this.drain;
    const cx = (D.x0 + D.x1) / 2;
    const hole = scene.add.graphics().setDepth(1.3);
    hole.fillStyle(0x050608, 1).fillEllipse(cx, D.floor + 2, D.x1 - D.x0, 10);
    hole.lineStyle(2, 0x4a4030, 1).strokeEllipse(cx, D.floor + 2, D.x1 - D.x0 + 4, 12);
    this.vortex = scene.add.graphics({ x: cx, y: this.water.top + 3 }).setDepth(10.65);
    this.vortexA = 0;
    this.drawVortex();
    this.drainBubbles = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * Math.PI * 2, r: 10 + Math.random() * 30, g: scene.add.circle(0, 0, 1.5, 0xe8f4ff, 0.8).setDepth(10.65) }));
    this.objects.push(hole, this.vortex, ...this.drainBubbles.map((b) => b.g));
  }

  drawVortex() {
    const g = this.vortex;
    g.clear();
    for (let k = 0; k < 3; k++) {
      g.lineStyle(2, 0xe8f4ff, 0.55 - k * 0.12);
      g.beginPath();
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const a = this.vortexA + k * 2.1 + t * Math.PI * 2.4;
        const r = 4 + t * 20;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r * 0.3);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.3);
      }
      g.strokePath();
    }
  }

  updateDrain(delta, player) {
    if (this.plugged) return;
    const D = this.drain;
    const cx = (D.x0 + D.x1) / 2;
    const dt = delta / 1000;
    this.vortex.y = this.water.top + 3;
    this.vortexA += dt * 2.5;
    this.drawVortex();
    for (const b of this.drainBubbles) {
      b.a += dt * (1.5 + 30 / b.r);
      b.r -= dt * 14;
      if (b.r < 3) b.r = 30 + Math.random() * 10;
      b.g.setPosition(cx + Math.cos(b.a) * b.r, this.water.top + 3 + Math.sin(b.a) * b.r * 0.3);
    }
    const d = Math.hypot(player.x - cx, player.y - this.water.top);
    this.drainSound?.setLevel(Math.max(0, 1 - d / 520));
  }

  // 鉄球が穴の上に来た：沈んで栓になり、水位が上がり始める
  plug(b) {
    const s = b.sprite;
    const scene = this.scene;
    const D = this.drain;
    this.plugged = true;
    b.mode = 'plug';
    s.body.setVelocity(0, 0);
    s.body.enable = false;
    const cx = (D.x0 + D.x1) / 2;
    scene.tweens.add({ targets: s, x: cx, y: D.floor - 10, rotation: 3, duration: 1100, ease: 'Sine.easeIn' });
    scene.tweens.add({ targets: [this.vortex, ...this.drainBubbles.map((o) => o.g)], alpha: 0, duration: 900 });
    this.drainSound?.stop(1.2);
    this.drainSound = null;
    Sound.play('plug');
    scene.time.delayedCall(1100, () => {
      if (!this.plugged) return;
      scene.cameras.main.shake(300, 0.004);
      this.splash(cx, this.water.top);
      this.lowerAt = undefined;
      this.riseFrom = this.water.top;
      this.riseAt = scene.time.now;
      this.riseDone = false;
      // 水位が上がるところ（梁のほうの水ぎわ）を見せる
      if (this.lintel) this.peek(this.lintel.x0, this.lintel.bottom);
    });
  }

  setWaterTop(top) {
    const w = this.water;
    w.top = top;
    w.body.setPosition(w.body.x, top);
    w.body.setSize(w.x1 - w.x0, w.bottom - top);
    w.surface.setPosition(w.surface.x, top);
  }

  // 水位が上がる（rise.ms かけて rise.rows 行）
  updateRise(time) {
    if (this.riseAt === undefined || this.riseDone) return;
    const k = Math.min(1, (time - this.riseAt) / this.cfg.rise.ms);
    this.setWaterTop(this.riseFrom + (this.riseTo - this.riseFrom) * k);
    if (k < 1) return;
    this.riseDone = true;
    this.startWheel();
  }

  // 水位が元に戻る（rise.ms の半分で）
  updateLower(time) {
    if (this.lowerAt === undefined) return;
    const k = Math.min(1, (time - this.lowerAt) / (this.cfg.rise.ms / 2));
    this.setWaterTop(this.lowerFrom + (this.lowTop - this.lowerFrom) * k);
    if (k >= 1) this.lowerAt = undefined;
  }

  // 水位が高い（栓をしてから、下がりきるまで）
  highWater() {
    return this.plugged || this.lowerAt !== undefined;
  }

  // 浜のレバー：栓を外す。栓の鉄球が穴から押し出されて浮き上がり、水位がゆっくり元に戻り、回し車が止まる。
  // RoomFeatures から呼ばれ、メッセージのページを返す
  pullLever() {
    Sound.play('doorClose');
    this.scene.cameras.main.shake(200, 0.003);
    const plugBall = this.balls.find((b) => b.mode === 'plug');
    if (!plugBall) return ['レバーを引いた。……水の底で、何かが動く音がした。\nけれど、何も起きない。'];
    const scene = this.scene;
    const D = this.drain;
    const s = plugBall.sprite;
    scene.tweens.killTweensOf(s);
    s.body.enable = true;
    s.setPosition(D.x1 + 18, this.water.top + FLOAT_DY);
    s.body.reset(s.x, s.y);
    s.rotation = 0;
    plugBall.mode = 'free';
    plugBall.vx = 0;
    plugBall.vy = 0;
    this.splash(s.x, this.water.top);
    this.plugged = false;
    if (this.riseAt !== undefined) {
      this.riseAt = undefined;
      this.riseDone = false;
      this.lowerFrom = this.water.top;
      this.lowerAt = scene.time.now;
    }
    this.stopWheel();
    scene.tweens.add({ targets: [this.vortex, ...this.drainBubbles.map((o) => o.g)], alpha: 1, duration: 900 });
    this.drainSound?.stop(0.3); // 鳴っていたら止めてから（2つ重ならないように）
    this.drainSound = Sound.start('drainLoop');
    return ['レバーを引いた。\n……ごとん、と水の底で音がして、栓にしていた鉄球が浮き上がってきた。', '水が、また穴へ吸い込まれていく。'];
  }

  // ---------- 深い池の留め金と、打ち上げ ----------
  drawLatch() {
    const La = this.latch;
    this.latchG = this.scene.add.graphics().setDepth(1.3);
    // 光（水の上に重ねる。水を通しても見えるように）
    this.latchGlow = this.scene.add.graphics().setDepth(10.56).setBlendMode(Phaser.BlendModes.ADD);
    this.latchOpen = 0; // 爪の開き（0 閉じている 〜 1 開いている）
    this.objects.push(this.latchG, this.latchGlow);
    this.renderLatch(0);
  }

  // 留め金の絵：池の底に、ばね（縮むと低く）と、その上の受け皿と、左右の爪。
  // 鉄球が近くに来ると、爪が開いて光る（沈めてと言っている）。はまっているあいだは、ばねが縮んで、爪が閉じる
  renderLatch(time) {
    const La = this.latch;
    const g = this.latchG;
    const cx = (La.x0 + La.x1) / 2;
    const floor = La.floor;
    const squeeze = this.latched ? 1 : 0;
    const springH = 22 - 12 * squeeze; // ばねの高さ
    const top = floor - springH; // 受け皿の下
    g.clear();
    // 台座
    g.fillStyle(0x3a3428, 1).fillRect(cx - 22, floor - 4, 44, 4);
    // ばね（ジグザグ。ドットの太さの線）
    const turns = 5;
    g.lineStyle(2, 0xb8b0a0, 1);
    let px = cx - 10;
    let py = floor - 4;
    for (let i = 1; i <= turns * 2; i++) {
      const nx = i % 2 ? cx + 10 : cx - 10;
      const ny = floor - 4 - ((springH - 6) * i) / (turns * 2);
      g.lineBetween(px, py, nx, ny);
      px = nx;
      py = ny;
    }
    // 受け皿
    g.fillStyle(0x6a6050, 1).fillRect(cx - 18, top - 6, 36, 6);
    g.fillStyle(0xc8b574, 1).fillRect(cx - 4, top - 4, 8, 2);
    // 爪（開くと外へ倒れる）
    const k = this.latchOpen;
    const lean = Math.round(6 * k);
    g.fillStyle(0x8a8070, 1);
    g.fillRect(cx - 18 - lean, top - 16 + Math.round(4 * k), 5, 10);
    g.fillRect(cx + 13 + lean, top - 16 + Math.round(4 * k), 5, 10);
    g.fillRect(cx - 18 - lean, top - 18 + Math.round(4 * k), 8, 3);
    g.fillRect(cx + 10 + lean, top - 18 + Math.round(4 * k), 8, 3);
    // 光：段々の輪（3段）。開いているほど明るく、ゆっくり脈を打つ
    const gl = this.latchGlow;
    gl.clear();
    const glow = k * (0.75 + 0.25 * Math.sin(time / 180));
    if (glow > 0.02) {
      const gy = top - 8;
      gl.fillStyle(0xffd870, 0.1 * glow).fillCircle(cx, gy, 30);
      gl.fillStyle(0xffd870, 0.16 * glow).fillCircle(cx, gy, 20);
      gl.fillStyle(0xffe8a0, 0.3 * glow).fillCircle(cx, gy, 10);
    }
  }

  // 毎フレーム：谷の鉄球（浮いているもの）が留め金の真上の近くにあれば、爪を開いて光らせる
  updateLatch(time, delta) {
    const La = this.latch;
    const cx = (La.x0 + La.x1) / 2;
    const near = !this.latched && this.balls.some((b) => b.mode === 'free' && b.water === this.water && Math.abs(b.sprite.x - cx) < 64);
    const want = near ? 1 : 0;
    const prev = this.latchOpen;
    this.latchOpen += Math.sign(want - prev) * Math.min(Math.abs(want - prev), delta / 300);
    if (prev < 0.5 && this.latchOpen >= 0.5) Sound.play('cursor'); // かちゃ（開いた）
    this.renderLatch(time);
  }

  // 鉄球を留め金に沈める：カチッとはまり、ms 後に外れる
  toLatch(b, time) {
    const La = this.latch;
    const s = b.sprite;
    this.latched = b;
    b.mode = 'latch';
    b.vx = 0;
    b.until = time + La.ms;
    b.nextTick = time + 500;
    s.x = (La.x0 + La.x1) / 2;
    Sound.play('socket');
    this.splash(s.x, this.water.top);
    this.scene.cameras.main.shake(120, 0.003);
  }

  updateLatchBall(b, time, player) {
    const s = b.sprite;
    // 沈めたまま（上の端が水面の8px上）。上に乗れる
    const ty = this.water.top + 6;
    s.body.setVelocity(0, (ty - s.y) * 10);
    if (time > b.nextTick && time < b.until) {
      b.nextTick = time + 500;
      Sound.play('cursor'); // カチ、カチ（外れるまでの合図）
      sparkle(this.scene, s.x, this.water.top, { count: 3, color: 0xc8e4ff, depth: 10.7 });
    }
    if (time < b.until) return;
    // 外れた：打ち上げられる。水位が高いほど勢いが強い（深い水で押し上げられる）
    const v = this.highWater() ? this.latch.high : this.latch.low;
    const pb = player.body;
    const riding = Math.abs(player.x - s.x) < 20 && Math.abs(pb.bottom - s.body.top) < 8 && pb.velocity.y >= -1;
    if (riding) {
      pb.setAllowGravity(true);
      player.setVelocityY(-v);
      player.jumpCut = true; // ボタンを離しても勢いを切らない
      player.waterIgnoreUntil = time + 400;
    }
    b.mode = 'free';
    b.vy = -v * 0.7;
    this.latched = null;
    Sound.play('launch');
    this.splash(s.x, this.water.top);
    this.scene.cameras.main.shake(200, 0.004);
  }

  // ---------- 輪の水車（回し車） ----------
  makeWheel(W) {
    const scene = this.scene;
    ensureWheelTextures(scene);
    const [cx, cy] = this.toWorld(W.col, W.row);
    const RR = W.radius * 16;
    const RIM = W.rim * 16;
    this.wheel = { cx, cy, R: RR, RIM, period: W.period, turning: false };
    const g = scene.add.graphics({ x: cx, y: cy }).setDepth(-0.8);
    const arms = 8;
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2;
      g.lineStyle(4, 0x8a7a58, 0.9).lineBetween(Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a) * RIM, Math.sin(a) * RIM);
      g.fillStyle(0xa89868, 0.95).fillCircle(Math.cos(a) * (RIM - 10), Math.sin(a) * (RIM - 10), 9); // 羽根
    }
    g.lineStyle(3, 0xc8b574, 0.7).strokeCircle(0, 0, RR);
    g.lineStyle(2, 0xc8b574, 0.4).strokeCircle(0, 0, RIM - 22);
    g.fillStyle(0xe8d9a0, 1).fillCircle(0, 0, 9);
    g.fillStyle(0x5a4a30, 1).fillCircle(0, 0, 4);
    this.wheel.g = g;
    this.objects.push(g);
    // ふちの板（月と同じ一方通行の足場）。止まっている間は畳まれていて乗れない
    const p = this.player;
    this.wheel.pads = Array.from({ length: W.pads }, (_, i) => {
      const m = new Moon(scene, { cx, cy, radius: RR, period: W.period, clockwise: true, startAngle: Math.PI / 2 + (i / W.pads) * Math.PI * 2, texture: 'wheel-pad', body: { w: 40, h: 8, ox: 0, oy: 2 } });
      m.omega = 0;
      m.sprite.body.enable = false;
      m.sprite.setAlpha(0.25).setScale(0.5, 1);
      this.colliders.push(m.addRider(p));
      return m;
    });
  }

  startWheel() {
    const W = this.wheel;
    if (!W || W.turning) return;
    W.turning = true;
    const scene = this.scene;
    Sound.play('wheelStart');
    scene.cameras.main.shake(400, 0.003);
    for (const m of W.pads) {
      m.omega = (Math.PI * 2) / W.period; // 時計回り：左側を上へ運ばれる
      m.sprite.body.enable = true;
      scene.tweens.add({ targets: m.sprite, alpha: 1, scaleX: 1, duration: 600, ease: 'Back.easeOut' });
    }
    this.splash(W.cx, this.water.top);
  }

  stopWheel() {
    const W = this.wheel;
    if (!W || !W.turning) return;
    W.turning = false;
    Sound.play('wheelStart');
    for (const m of W.pads) {
      m.omega = 0;
      m.sprite.body.enable = false;
      this.scene.tweens.add({ targets: m.sprite, alpha: 0.25, scaleX: 0.5, duration: 500 });
    }
  }

  updateWheel(time, delta, player) {
    const W = this.wheel;
    for (const m of W.pads) m.update(time, delta, player);
    W.g.rotation = W.pads[0].angle - Math.PI / 2;
  }

  // ---------- 毎フレーム ----------
  update(time, delta, player, paused) {
    if (this.ladderG && !paused) this.updateLadder(player);
    for (const b of this.balls) {
      if (b.mode === 'free') this.updateFreeBall(b, time, delta, player, paused);
      else if (b.mode === 'pipe') this.updatePipeBall(b, time);
      else if (b.mode === 'latch') this.updateLatchBall(b, time, player);
    }
    if (this.gate) this.updateGate(player);
    if (this.plateG) this.plateG.y = this.plate.y + (this.plateLoaded() ? 2 : 0);
    if (this.drain) this.updateDrain(delta, player);
    this.updateRise(time);
    this.updateLower(time);
    this.updateMouthBubbles(time);
    if (this.wheel) this.updateWheel(time, delta, player);
    if (this.latch) this.updateLatch(time, delta);
    this.updateGlows(time, delta, player);
  }

  splash(x, y) {
    sparkle(this.scene, x, y, { count: 8, color: 0xc8e4ff, depth: 10.7 });
  }

  // ミスのあと：（流れている物はないので）何もしない
  reset() {}

  destroy() {
    if (this.peekTween) {
      this.peekTween.stop();
      this.scene.cameras.main.setFollowOffset(0, 0);
    }
    this.drainSound?.stop(0.3);
    this.drainSound = null;
    for (const m of this.wheel?.pads ?? []) m.destroy();
  }
}

function ensureWheelTextures(scene) {
  if (scene.textures.exists('wheel-pad')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xc8b574).fillRect(0, 2, 40, 8);
  g.fillStyle(0xf4ecc8).fillRect(0, 2, 40, 2);
  g.fillStyle(0x8a7a48).fillRect(0, 9, 40, 1);
  g.generateTexture('wheel-pad', 40, 12);
  g.destroy();
}
