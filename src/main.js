import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { SunHubScene } from './scenes/SunHubScene.js';
import { PlanetStageScene } from './scenes/PlanetStageScene.js';

// ?debug をURLに付けると当たり判定を表示
const debug = new URLSearchParams(location.search).has('debug');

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
    arcade: { gravity: { x: 0, y: 0 }, debug }, // 重力はプレイヤーの body に惑星ごとの倍率で掛ける
  },
  scene: [BootScene, TitleScene, SunHubScene, PlanetStageScene],
});

if (import.meta.env.DEV) window.game = game;
