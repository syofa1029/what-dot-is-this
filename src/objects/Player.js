import Phaser from 'phaser';
import { BASE_GRAVITY, WALK_SPEED, JUMP_VELOCITY } from '../config/planets.js';
import { Sound } from '../systems/Sound.js';
import { dust } from '../systems/Feel.js';

const MAX_FALL = 620; // 16px タイルをすり抜けない上限
const COYOTE_MS = 90;
const SQUASH_MS = 120; // 着地でつぶれて戻るまで
const BODY_W = 12; // 当たり判定（見た目が伸び縮みしても変えない）
const BODY_H = 26;
const JUMP_BUFFER_MS = 110;
// メタンの氷の床（天王星）：地面の上で速さが目標に近づく割合（1秒あたり）。小さいほど滑る
export const ICE_GRIP = 2.2;
// 横向きの重力の帯の中で、左右キーで変えられる速さ（px/秒）
export const BAND_STEER = 60;

export class Player extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, gravityMultiplier = 1) {
    super(scene, x, y, 'player');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1).setDepth(10);
    this.body.setSize(12, 26).setOffset(1, 2);
    this.body.setMaxVelocityY(MAX_FALL);
    this.keys = scene.input.keyboard.addKeys({
      left: 'LEFT',
      right: 'RIGHT',
      up: 'UP',
      z: 'Z',
      space: 'SPACE',
    });
    this.locked = false;
    this.lastGrounded = -9999;
    this.lastJumpPress = -9999;
    this.jumpCut = false;
    this.windX = 0;
    this.band = null; // 天王星の重力の帯（TiltedRoom が毎フレーム決める）
    this.onIce = false; // 天王星のメタンの氷の床の上か（TiltedRoom が毎フレーム決める）
    this.iceVX = 0;
    this.mirrored = false;
    this.launchedAt = -9999;
    this.launchedUntil = 0;
    this.launchVX = 0;
    this.conveyX = 0; // 土星の輪（動く歩道）に運ばれる速さ。シーン側が毎フレーム決める
    this.tailwind = null; // 木星の追い風 { dir, ground, air, against }。シーン側が毎フレーム決める
    this.inUpdraft = false; // 木星の上昇気流の中にいるか（シーン側が決める）
    this.canGlide = false; // 上昇気流に乗った後、着地するまで滑空できる
    this.gliding = false;
    this.water = null; // 土星の水 { top }。シーン側が毎フレーム決める
    this.wasInWater = false;
    this.waterIgnoreUntil = 0;

    // 押した瞬間は keydown イベントで拾う。
    // （Phaser の JustDown は、1フレーム内に押して離すと消えてしまうため）
    this.pending = { up: false, jump: false };
    this.upThisFrame = false;
    const onKey = (e) => {
      if (this.locked || e.repeat) return;
      if (e.code === 'ArrowUp') this.pending.up = true;
      else if (e.code === 'KeyZ' || e.code === 'Space') this.pending.jump = true;
    };
    scene.input.keyboard.on('keydown', onKey);
    this.once('destroy', () => scene.input.keyboard?.off('keydown', onKey));

    this.setGravityMultiplier(gravityMultiplier);
  }

  setGravityMultiplier(m) {
    this.gravityMultiplier = m;
    this.body.setGravityY(BASE_GRAVITY * m);
  }

  lock() {
    this.locked = true;
    this.setVelocityX(0);
  }

  unlock() {
    this.locked = false;
    // ロック中の入力は捨てる（決定キーでジャンプしないように）
    this.pending.up = this.pending.jump = false;
    this.upThisFrame = false;
  }

  // ↑：乗る・調べる。このフレームに押されていれば true（1回だけ）
  interactPressed() {
    if (this.locked || !this.upThisFrame) return false;
    this.upThisFrame = false;
    return true;
  }

  // 円の床は1マスずつの段差が続くので、1マスの段差は歩くだけで登れるようにする。
  // stepProbe(worldX, worldY) は「そこが固体か」を返す関数で、シーンが設定する。
  tryStepUp(dir) {
    const b = this.body;
    if (!dir || !this.stepProbe || !this.onGround) return;
    if (!(dir > 0 ? b.blocked.right : b.blocked.left)) return;
    const solid = this.stepProbe;
    const fx = dir > 0 ? b.right + 2 : b.left - 2;
    const feet = b.bottom;
    const stepThere = solid(fx, feet - 8);
    const frontClear = !solid(fx, feet - 24) && !solid(fx, feet - 40);
    const headClear = !solid(b.left + 1, feet - 16 - b.height) && !solid(b.right - 1, feet - 16 - b.height);
    if (stepThere && frontClear && headClear) {
      this.y -= 16;
      this.x += dir * 2;
    }
  }

  // 回転しながら弾き飛ばす（vx, vy の速度で。着地するか ms 経つまで操作できない）
  launch(vx, vy, ms = 1200) {
    const now = this.scene.time.now;
    this.launchedAt = now;
    this.launchedUntil = now + ms;
    this.launchVX = vx;
    // 落下の上限速度（MAX_FALL）は上向きにも効くので、弾き飛ばしの間だけ上げる（そのままだと vy が削られて窪地から出られない）
    this.body.setMaxVelocityY(Math.max(MAX_FALL, Math.abs(vy)));
    this.body.setVelocity(vx, vy);
    this.lastGrounded = -9999;
    this.scene.tweens.killTweensOf(this, 'angle');
    this.angle = 0;
    this.scene.tweens.add({ targets: this, angle: vx < 0 ? -720 : 720, duration: 800, ease: 'Cubic.easeOut', onComplete: () => (this.angle = 0) });
  }

  // 攻撃を受けて少し弾かれる（回らない。短いあいだ操作が効かない）
  knock(vx, vy, ms = 240) {
    const now = this.scene.time.now;
    this.launchedAt = now;
    this.launchedUntil = now + ms;
    this.launchVX = vx;
    this.body.setVelocity(vx, vy);
    this.lastGrounded = -9999;
  }

  endLaunch() {
    this.launchedUntil = 0;
    this.launchVX = 0;
    this.body.setMaxVelocityY(MAX_FALL);
  }

  // 着地（効果音。手ざわりの演出は onLand を広げて足す）
  onLand(speed) {
    Sound.play('land');
    dust(this.scene, this.x, this.body.bottom, { count: speed > 400 ? 8 : 5 });
    this.squashUntil = this.scene.time.now + SQUASH_MS;
  }

  // 見た目の伸び縮み。Arcade の当たり判定は見た目の大きさに合わせて変わるので、
  // 当たり判定の大きさ（12×26）と足の位置が変わらないよう、元の大きさとずれ（offset）を逆に直す
  applyScale(sx, sy) {
    if (this.scaleX === sx && this.scaleY === sy) return;
    this.setScale(sx, sy);
    const b = this.body;
    b.sourceWidth = BODY_W / sx;
    b.sourceHeight = BODY_H / sy;
    b.offset.set(this.width / 2 - BODY_W / 2 / sx, this.height - BODY_H / sy);
    b.width = BODY_W;
    b.height = BODY_H;
    b.halfWidth = BODY_W / 2;
    b.halfHeight = BODY_H / 2;
    b._sx = sx;
    b._sy = sy;
    b.updateCenter();
  }

  get onGround() {
    return this.body.blocked.down || this.body.touching.down;
  }

  // シーンの update の最初に呼ぶ
  update(time) {
    const k = this.keys;
    // 着地した瞬間（ある程度の速さで落ちてきたとき）
    if (this.onGround && !this.wasOnGround && this.lastFallSpeed > 200) this.onLand(this.lastFallSpeed);
    this.wasOnGround = this.onGround;
    this.lastFallSpeed = this.body.velocity.y;
    if (this.onGround) this.lastGrounded = time;

    // ↑は押したフレームだけ有効（離れた場所で押したのが後で発動しないように）
    this.upThisFrame = this.pending.up;
    this.pending.up = false;

    if (this.locked) {
      this.setVelocityX(0);
      return;
    }

    // 弾き飛ばされている間（木星の大赤斑）は、操作を受けつけずに飛んでいく。
    // 壁に当たって横の速さが消えても、上に抜けたら台地へ乗れるよう、横の速さを毎フレームかけ直す
    if (time < this.launchedUntil) {
      if (this.onGround && time > this.launchedAt + 150) this.endLaunch(); // 着地したら終わり
      else {
        this.body.setVelocityX(this.launchVX);
        return;
      }
    } else if (this.launchVX) {
      this.endLaunch();
    }

    // 水：water はシーン側が毎フレーム決める。
    //   { top }          土星：足が水面より下なら水の中。足がほぼ水面に出たまま浮く
    //   { mode: 'swim' } 海王星：部屋じゅうが水。ジャンプボタンで泳ぐ
    const w = this.water;
    const swimming = !!w && w.mode === 'swim';
    const inWater = !!w && !swimming && time > this.waterIgnoreUntil && this.body.bottom > w.top - 1;

    let dir = (k.right.isDown ? 1 : 0) - (k.left.isDown ? 1 : 0);
    if (this.mirrored) dir = -dir; // 金星の鏡ゾーン：左右が反転
    const speed = swimming ? WALK_SPEED * 0.72 : inWater ? WALK_SPEED * 0.65 : WALK_SPEED; // 水の中はゆっくり
    // windX：火星の砂嵐などの横風、conveyX：土星の輪（動く歩道）
    this.setVelocityX(dir * speed + this.windX + this.conveyX);
    // メタンの氷の床（天王星）：onIce はシーン側が毎フレーム決める。地面の上では速さがゆっくりしか変わらない（滑る）
    const dtSec = this.scene.game.loop.delta / 1000;
    if (this.onIce && this.onGround) {
      this.iceVX += (dir * speed - this.iceVX) * Math.min(1, ICE_GRIP * dtSec);
      this.setVelocityX(this.iceVX + this.windX);
    } else this.iceVX = this.body.velocity.x - this.windX;
    if (dir !== 0) this.setFlipX(dir < 0);
    // 坂の歩道（土星）：立ち止まっていても、運ばれて1マスの段差を登る
    this.tryStepUp(dir || Math.sign(this.conveyX));

    if (this.pending.jump) {
      this.lastJumpPress = time;
      this.pending.jump = false;
    }
    const jumpHeld = k.z.isDown || k.space.isDown;

    // 重力の帯（天王星）：band はシーン側が毎フレーム決める（DESIGN.md「天王星」）。
    //   { kind: 'side', dir, speed }  横向きの帯：下へは落ちず、dir の向きへ運ばれる（横に落ちていく）。左右キーで少しだけ速さを変えられる
    //   { kind: 'up', speed }         上向きの帯：上へ浮いていく。左右には歩ける。天井に当たったら止まるだけ
    // 数字は scripts/check-maps.mjs のシミュレーションと同じ（1/60秒ごとに 0.85 倍、0.12 ずつ近づく）
    const band = this.band;
    if (band) {
      this.body.setAllowGravity(false);
      this.wasInWater = true; // 帯を出たら重力を戻す
      const f = dtSec * 60;
      if (band.kind === 'side') {
        this.setVelocityX(band.dir * band.speed + dir * BAND_STEER);
        this.setVelocityY(this.body.velocity.y * Math.pow(0.85, f));
      } else {
        const vy = this.body.velocity.y;
        this.setVelocityY(vy + (-band.speed - vy) * Math.min(1, 0.12 * f));
      }
      this.lastJumpPress = -9999;
      this.applyScale(1, 1);
      return;
    }

    if (swimming) {
      // ゆっくり沈み、ジャンプボタンを押すたびに上へ水をかく
      this.body.setAllowGravity(false);
      this.wasInWater = true;
      const dt = this.scene.game.loop.delta / 1000;
      // 1回かくと約3.4行上がる（強すぎると、壁のすき間や扉の通路を通り過ぎて岩にぶつかる）
      let vy = Math.min(this.body.velocity.y + 300 * dt, 100);
      if (time - this.lastJumpPress < JUMP_BUFFER_MS) {
        vy = -180;
        this.lastJumpPress = -9999;
      }
      this.setVelocityY(vy);
      this.applyScale(1, 1);
      return;
    }

    if (inWater) {
      // 土星は水より軽いので、足がほぼ水面に出たまま浮かぶ（重力を切って、水面の高さへ戻す）
      this.body.setAllowGravity(false);
      this.wasInWater = true;
      const target = w.top + 4;
      const vy = this.body.velocity.y;
      this.body.setVelocityY(vy + ((target - this.body.bottom) * 6 - vy) * 0.15);
      // 水面からのジャンプは弱い（約3行）。跳んだ直後は水の判定を少し止めて、浮力で押し戻さない
      if (time - this.lastJumpPress < JUMP_BUFFER_MS && Math.abs(this.body.bottom - target) < 10) {
        this.body.setAllowGravity(true);
        this.setVelocityY(JUMP_VELOCITY * 0.75);
        Sound.play('jump');
      dust(this.scene, this.x, this.body.bottom, { count: 4 });
        dust(this.scene, this.x, this.body.bottom, { count: 4 });
        this.lastJumpPress = -9999;
        this.jumpCut = true; // 水からのジャンプは高さ固定
        this.waterIgnoreUntil = time + 300;
      }
      this.applyScale(1, 1);
      return;
    }
    if (this.wasInWater) {
      this.body.setAllowGravity(true);
      this.wasInWater = false;
    }

    // slipUntil：土星の止まった坂の歩道で滑り落ちている間は跳べない
    if (time - this.lastJumpPress < JUMP_BUFFER_MS && time - this.lastGrounded < COYOTE_MS && !(time < (this.slipUntil ?? 0))) {
      this.setVelocityY(JUMP_VELOCITY);
      Sound.play('jump');
      this.lastJumpPress = -9999;
      this.lastGrounded = -9999;
      this.jumpCut = false;
    }
    // ボタンを早く離すと低いジャンプ（上昇気流で持ち上げられている間は切らない）
    if (!jumpHeld && !this.jumpCut && this.body.velocity.y < -120 && !this.inUpdraft) {
      this.setVelocityY(this.body.velocity.y * 0.45);
      this.jumpCut = true;
    }

    // 追い風（木星）：tailwind = { dir, ground, air, against } はシーン側が毎フレーム決める。
    //   地面：風の向きに走ると速く、向かいに走ると遅い。立ち止まっている間は押されない（止まって読める）
    //   空中：風に運ばれる（ボタンを離していても前へ飛ぶ）。だから低いジャンプでも横には遠くまで飛べる
    const tw = this.tailwind;
    if (tw) {
      let vx;
      if (this.onGround) vx = dir === tw.dir ? dir * (WALK_SPEED + tw.ground) : dir * WALK_SPEED * (dir ? tw.against : 0);
      else if (this.inUpdraft) vx = dir * WALK_SPEED * 0.4 + tw.dir * tw.air * 0.15; // 上昇気流の中では風に流されにくく、真上へ舞い上がる
      else vx = dir * WALK_SPEED * (dir === -tw.dir ? tw.against : 1) + tw.dir * tw.air;
      this.setVelocityX(vx + this.conveyX);
    }

    // 滑空（木星の上昇気流に乗った後）：着地するまで、ジャンプを押している間はゆっくり落ちる
    if (this.onGround) this.canGlide = false;
    this.gliding = this.canGlide && jumpHeld && !this.onGround && this.body.velocity.y > 60;
    if (this.gliding) this.setVelocityY(60);

    // 歩きの揺れ（仮のアニメーション）
    // 着地の瞬間は少しつぶれて戻る（squash：残り時間）。歩きの揺れと合わせる
    let sx = 1;
    let sy = this.onGround && dir !== 0 ? 1 + Math.sin(time / 45) * 0.04 : 1;
    if (this.squashUntil > time) {
      const k = (this.squashUntil - time) / SQUASH_MS;
      sx = 1 + 0.16 * k;
      sy *= 1 - 0.2 * k;
    }
    this.applyScale(sx, sy);
  }
}
