// フィナーレ・エンディングの演出の部品。
//   subtitle(scene, text, o)   画面の下に字幕（1文字ずつ。o.voice: 'boss'（赤み・低い音）| 'dragon'（水色）| 'plain'）。
//                              表示し終わってから o.hold ミリ秒で消え、Promise が終わる
//   holdSkip(scene, onSkip)    Enter 長押し（0.7秒）でスキップ。画面の右下に「Enter 長押しでスキップ」。戻り値の stop() でやめる
import { FONT } from '../config/planets.js';
import { Sound } from './Sound.js';

const STYLES = {
  boss: { color: '#ff9c84', size: 27, low: true },
  dragon: { color: '#a8e8ff', size: 27, low: true },
  plain: { color: '#f4ece6', size: 24, low: false },
};

export function subtitle(scene, text, { voice = 'boss', hold = 1800, y = 470, shake = false, depth = 960 } = {}) {
  const st = STYLES[voice];
  const t = scene.add
    .text(480, y, '', { fontFamily: FONT, fontSize: `${st.size}px`, color: st.color, stroke: '#000000', strokeThickness: 5 })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(depth);
  const chars = Array.from(text);
  let shown = 0;
  return new Promise((resolve) => {
    const timer = scene.time.addEvent({
      delay: 40,
      loop: true,
      callback: () => {
        shown += 1;
        t.setText(chars.slice(0, shown).join(''));
        if (shown % 2 === 1 && !/[\s　、。…！？「」]/.test(chars[shown - 1])) Sound.play('text', { low: st.low });
        if (shown >= chars.length) {
          timer.remove();
          scene.time.delayedCall(hold, () => {
            scene.tweens.add({ targets: t, alpha: 0, duration: 300, onComplete: () => t.destroy() });
            resolve();
          });
        }
      },
    });
    if (shake) {
      const baseX = t.x;
      scene.time.addEvent({ delay: 40, repeat: Math.ceil((chars.length * 40 + hold) / 40), callback: () => t.active && t.setX(baseX + (Math.random() - 0.5) * 3) });
    }
  });
}

export function holdSkip(scene, onSkip, { ms = 700 } = {}) {
  let downSince = null;
  const onDown = (e) => {
    if (e.code === 'Enter' && downSince === null) downSince = performance.now();
  };
  const onUp = (e) => {
    if (e.code === 'Enter') downSince = null;
  };
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  const hint = scene.add
    .text(948, 528, 'Enter 長押しでスキップ', { fontFamily: FONT, fontSize: '12px', color: '#ffffff' })
    .setOrigin(1, 1)
    .setScrollFactor(0)
    .setAlpha(0.7)
    .setDepth(990);
  let done = false;
  const watch = scene.time.addEvent({
    delay: 50,
    loop: true,
    callback: () => {
      if (done || downSince === null || performance.now() - downSince < ms) return;
      stop();
      onSkip();
    },
  });
  const stop = () => {
    if (done) return;
    done = true;
    window.removeEventListener('keydown', onDown);
    window.removeEventListener('keyup', onUp);
    watch.remove();
    hint.destroy();
  };
  scene.events.once('shutdown', stop);
  return { stop };
}
