import Phaser from 'phaser';
import { makeBaseTextures } from '../systems/Textures.js';
import { GameState } from '../systems/GameState.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    makeBaseTextures(this);
    GameState.loadMeta();
    GameState.use('story');
    this.scene.launch('Hud');
    this.scene.start('Title');
  }
}
