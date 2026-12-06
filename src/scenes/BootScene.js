import Phaser from 'phaser';
import { makeBaseTextures } from '../systems/Textures.js';
import { GameState } from '../systems/GameState.js';
import { PORTRAIT_SMALL, PORTRAIT_BIG } from '../objects/AuthorRoom.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  // 絵のファイルは、作者の自画像の2枚だけ（public/portrait/）。ほかの絵は全部コードで描く
  preload() {
    const dir = `${import.meta.env.BASE_URL}portrait/`;
    this.load.image(PORTRAIT_SMALL, `${dir}syofa_portrait_32.png`);
    this.load.image(PORTRAIT_BIG, `${dir}syofa_portrait_64.png`);
  }

  create() {
    makeBaseTextures(this);
    GameState.loadMeta();
    GameState.use('story');
    this.scene.launch('Hud');
    this.scene.start('Title');
  }
}
