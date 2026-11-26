import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { SunHubScene } from './scenes/SunHubScene.js';
import { PlanetStageScene } from './scenes/PlanetStageScene.js';
import { BossScene } from './scenes/BossScene.js';
import { EscapeWheelScene } from './scenes/EscapeWheelScene.js';
import { FinaleScene } from './scenes/FinaleScene.js';
import { EndingScene } from './scenes/EndingScene.js';
import { WakeUpScene } from './scenes/WakeUpScene.js';
import { HudScene } from './scenes/HudScene.js';
import { ResultScene } from './scenes/ResultScene.js';
import { JournalScene } from './scenes/JournalScene.js';
import { Sound } from './systems/Sound.js';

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
  scene: [BootScene, TitleScene, SunHubScene, PlanetStageScene, BossScene, EscapeWheelScene, FinaleScene, EndingScene, WakeUpScene, ResultScene, JournalScene, HudScene], // HudScene は最後（ほかの場面の上に重ねる）
});

// 音：ブラウザは操作があるまで音を鳴らせないので、最初にキーを押したとき（ふつうはタイトル画面）に有効にする。
// M キーで音のオン／オフ（セーブに保存。BGM も一緒に消える）。答えの入力中は M をそのまま打てるようにする
const soundToast = document.createElement('div');
Object.assign(soundToast.style, {
  position: 'fixed',
  left: '12px',
  bottom: '10px',
  zIndex: 15,
  font: '13px sans-serif',
  color: 'rgba(255,255,255,0.85)',
  background: 'rgba(0,0,0,0.5)',
  padding: '3px 8px',
  borderRadius: '3px',
  pointerEvents: 'none',
  opacity: '0',
  transition: 'opacity 0.3s',
});
document.body.appendChild(soundToast);
let soundToastTimer = null;
window.addEventListener(
  'keydown',
  (e) => {
    Sound.unlock();
    if (e.code !== 'KeyM' || e.repeat || document.activeElement?.tagName === 'INPUT') return;
    const on = Sound.toggle();
    soundToast.textContent = on ? '音：オン' : '音：オフ';
    soundToast.style.opacity = '1';
    clearTimeout(soundToastTimer);
    soundToastTimer = setTimeout(() => (soundToast.style.opacity = '0'), 1200);
  },
  true,
);

if (import.meta.env.DEV) {
  window.game = game;
  if (debug) import('./debug/Debug.js').then((m) => m.installDebug(game));
}
