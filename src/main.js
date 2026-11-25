import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { SunHubScene } from './scenes/SunHubScene.js';
import { PlanetStageScene } from './scenes/PlanetStageScene.js';
import { BossScene } from './scenes/BossScene.js';

// デバッグ機能（DESIGN.md「デバッグ機能」）：npm run dev で URL に ?debug を付けたときだけ有効。
// import.meta.env.DEV は公開用のビルドでは false に置き換わり、下の分岐ごと消えるので、
// デバッグ用のコード（src/debug/）は公開用のビルドに入らない。
const debug = import.meta.env.DEV && new URLSearchParams(location.search).has('debug');

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 960,
  height: 540,
  pixelArt: true,
  backgroundColor: '#000000',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug }, // ?debug のときは当たり判定も表示。重力はプレイヤーの body に惑星ごとの倍率で掛ける
  },
  scene: [BootScene, TitleScene, SunHubScene, PlanetStageScene, BossScene],
});

if (import.meta.env.DEV) {
  window.game = game;
  if (debug) import('./debug/Debug.js').then((m) => m.installDebug(game));
}
