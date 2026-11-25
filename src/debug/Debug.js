// テスト用のデバッグ機能（DESIGN.md「デバッグ機能」）。
// npm run dev で URL に ?debug を付けたときだけ main.js から読み込まれる。公開用のビルドには入らない。
//
//   F1     玉を8個すべて「持っている」状態にする
//   F2     アイテム（巻尺・錆びた鍵・遮光フィルター）を全部持つ
//   F3     今いる部屋の、玉の台座の前へワープ（赤い部屋では石碑の前）
//   F4     今いる部屋のエレベーター前へワープ
//   1〜8   外周をその部屋（1=居間 … 8=深海の部屋）につないだ状態でエレベーターの中へ
//   F5     セーブを消して最初から（タイトルへ）
//   F6     正解した直後からボス戦前のムービーを流す（玉を8個はめた状態にして、赤い部屋で）
//   F7〜F9 ボス戦のフェーズ1〜3から
//   F10    ボス戦の無敵の切り替え（攻撃の見た目を確認するため）
import { PLANET_ORDER, RING, offsetOf, displayRoomName } from '../config/planets.js';
import { GameState } from '../systems/GameState.js';

const ALL_ITEMS = ['tape', 'rustyKey', 'solarFilter'];

export function installDebug(game) {
  const hud = document.createElement('div');
  Object.assign(hud.style, {
    position: 'fixed',
    top: '6px',
    right: '8px',
    zIndex: 20,
    font: '11px/1.45 monospace',
    color: '#ffe8a0',
    background: 'rgba(0,0,0,0.6)',
    padding: '4px 8px',
    borderRadius: '3px',
    pointerEvents: 'none',
    whiteSpace: 'pre',
  });
  document.body.appendChild(hud);

  const toast = document.createElement('div');
  Object.assign(toast.style, {
    position: 'fixed',
    top: '6px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 20,
    font: '12px monospace',
    color: '#000',
    background: '#ffe8a0',
    padding: '3px 10px',
    borderRadius: '3px',
    pointerEvents: 'none',
    opacity: '0',
    transition: 'opacity 0.3s',
  });
  document.body.appendChild(toast);
  let toastTimer = null;
  const say = (text) => {
    toast.textContent = text;
    toast.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.style.opacity = '0'), 1600);
  };

  const active = () => {
    const keys = game.scene.getScenes(true).map((s) => s.scene.key);
    if (keys.includes('PlanetStage')) return game.scene.getScene('PlanetStage');
    if (keys.includes('SunHub')) return game.scene.getScene('SunHub');
    if (keys.includes('Boss')) return game.scene.getScene('Boss');
    if (keys.includes('Title')) return game.scene.getScene('Title');
    return null;
  };
  const canWarp = (s) => s && (s.scene.key === 'SunHub' || (s.scene.key === 'PlanetStage' && s.room)) && !s.busy;
  const ringLabel = (n) => `${n}=${displayRoomName(RING[n - 1], 'explore')}`;

  // 今使えるキーの一覧
  const renderHud = () => {
    const s = active();
    const lines = ['DEBUG', 'F1 玉を8個持つ', 'F2 アイテムを全部持つ'];
    if (canWarp(s)) {
      lines.push(s.scene.key === 'SunHub' ? 'F3 石碑の前へ' : 'F3 台座の前へ');
      lines.push('F4 エレベーター前へ');
    }
    lines.push('1〜8 その部屋につないでエレベーターへ');
    lines.push(`  ${[1, 2, 3, 4].map(ringLabel).join(' ')}`);
    lines.push(`  ${[5, 6, 7, 8].map(ringLabel).join(' ')}`);
    lines.push('F5 セーブを消して最初から');
    lines.push('F6 正解した直後からムービー');
    lines.push('F7/F8/F9 ボス戦のフェーズ1/2/3から');
    lines.push(`F10 ボス戦の無敵：${game.registry.get('bossInvincible') ? 'ON' : 'OFF'}`);
    hud.textContent = lines.join('\n');
  };
  renderHud();
  setInterval(renderHud, 400);

  const startBoss = (n) => {
    GameState.set({ orbs: Object.fromEntries(PLANET_ORDER.map((id) => [id, 'placed'])), phase: 'boss', bossPhase: n });
    const s = active();
    (s ?? game.scene.getScene('Boot')).scene.start('Boss', { from: 'debug', phase: n });
    say(`ボス戦のフェーズ${n}から`);
  };

  const actions = {
    F1: () => {
      GameState.set({ orbs: Object.fromEntries(PLANET_ORDER.map((id) => [id, 'carried'])) });
      active()?.debugRefresh?.();
      say('玉を8個すべて持った');
    },
    F2: () => {
      GameState.set({ items: [...new Set([...GameState.data.items, ...ALL_ITEMS])] });
      active()?.debugRefresh?.();
      say('巻尺・錆びた鍵・遮光フィルターを持った');
    },
    F3: () => {
      const s = active();
      if (!canWarp(s)) return say('ここでは使えない');
      s.debugWarp('pedestal');
      say(s.scene.key === 'SunHub' ? '石碑の前へ' : '台座の前へ');
    },
    F4: () => {
      const s = active();
      if (!canWarp(s)) return say('ここでは使えない');
      s.debugWarp('elevator');
      say('エレベーター前へ');
    },
    F6: () => {
      GameState.set({ orbs: Object.fromEntries(PLANET_ORDER.map((id) => [id, 'placed'])), wrongAnswers: 0, phase: 'explore' });
      const s = active();
      (s ?? game.scene.getScene('Boot')).scene.start('SunHub', { from: 'title', debugIntro: true });
      say('正解した直後からムービー');
    },
    F7: () => startBoss(1),
    F8: () => startBoss(2),
    F9: () => startBoss(3),
    F10: () => {
      const on = !game.registry.get('bossInvincible');
      game.registry.set('bossInvincible', on);
      say(`ボス戦の無敵：${on ? 'ON' : 'OFF'}`);
    },
    F5: () => {
      GameState.clear();
      const s = active();
      (s ?? game.scene.getScene('Boot')).scene.start('Title');
      say('セーブを消した');
    },
  };
  for (let n = 1; n <= 8; n++) {
    actions[`Digit${n}`] = () => {
      const id = RING[n - 1];
      GameState.set({ ringOffset: offsetOf(id) });
      const s = active();
      if (!s) return;
      s.scene.start('PlanetStage', { entry: 'resume' });
      say(`${displayRoomName(id, 'explore')}につないでエレベーターへ`);
    };
  }

  window.addEventListener(
    'keydown',
    (e) => {
      const key = /^F([1-9]|10)$/.test(e.key) ? e.key : e.code;
      const act = actions[key];
      if (!act) return;
      if (document.activeElement?.tagName === 'INPUT') return; // 答えの入力中は数字をそのまま打てるように
      e.preventDefault(); // F1（ヘルプ）・F5（再読み込み）をブラウザに渡さない
      e.stopPropagation();
      act();
    },
    true,
  );
}
