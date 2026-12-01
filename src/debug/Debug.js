// テスト用のデバッグ機能（DESIGN.md「デバッグ機能」）。
// npm run dev で URL に ?debug を付けたときだけ main.js から読み込まれる。公開用のビルドには入らない。
//
//   F1     玉を8個すべて「持っている」状態にする（観測者の頼みごとも済んだ扱い）
//   F2     アイテム（巻尺・錆びた鍵・遮光フィルター）を全部持つ
//   F3     今いる部屋の、玉の台座の前へワープ（赤い部屋では石碑の前）
//   F4     今いる部屋のエレベーター前へワープ
//   1〜8   外周をその部屋（1=居間 … 8=深海の部屋）につないだ状態でエレベーターの中へ
//   F5     セーブを消して最初から（タイトルへ）
//   F6     正解した直後からボス戦前のムービーを流す（玉を8個はめた状態にして、赤い部屋で）
//   F7〜F9 ボス戦のフェーズ1〜3から
//   F10    無敵の切り替え（ボス戦の攻撃の見た目・回し車の確認のため）
//   F11    ストーリーモードをクリア済みにする（チャレンジモードを選べる。タイトルなら開き直す）
//   Shift + 1〜7  その星（1=水星 … 7=天王星）の回し車から直接始める（phase を 'escape' にし、前の星の星珠は持っている）
//   Shift + 8     海王星のフィナーレの最初から（星珠を7つ持って、海王星につないだエレベーターの中）
//   Shift + 9     エンドロールから（そのあと目覚め → タイトル）
//
// URL に &go=wheel:mercury のように付けると、開いてすぐその場面から始める（画面の確認用）
//   &go=explore:saturn&at=128,330 で、玉集めのその部屋の、その場所（円の座標の列,行）から
import { PLANET_ORDER, RING, offsetOf, displayRoomName } from '../config/planets.js';
import { ESCAPE_ORDER } from '../stages/escape.js';
import { GameState } from '../systems/GameState.js';
import { Sound } from '../systems/Sound.js';

const ALL_ITEMS = ['tape', 'rustyKey', 'solarFilter'];

export function installDebug(game) {
  window.GameState = GameState; // 画面の確認用（コンソールから状態を見る・変える）
  window.Sound = Sound; // 画面の確認用（鳴り続けている音の数：Sound.loopCount）
  window.__game = game; // 画面の確認用（コンソールから場面を触る）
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
    if (keys.includes('EscapeWheel')) return game.scene.getScene('EscapeWheel');
    if (keys.includes('Finale')) return game.scene.getScene('Finale');
    if (keys.includes('Ending')) return game.scene.getScene('Ending');
    if (keys.includes('WakeUp')) return game.scene.getScene('WakeUp');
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
    lines.push(`F10 無敵（ボス戦・回し車）：${game.registry.get('bossInvincible') ? 'ON' : 'OFF'}`);
    lines.push(`F11 ストーリークリア済み（チャレンジ解放）：${GameState.meta.storyCleared ? '済' : 'まだ'}`);
    lines.push(`モード：${GameState.mode === 'challenge' ? 'チャレンジ' : 'ストーリー'}`);
    lines.push('Shift+1〜7 その星の回し車から  Shift+8 フィナーレ  Shift+9 エンドロール');
    lines.push('  1=水星 2=金星 3=地球 4=火星 5=木星 6=土星 7=天王星');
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
      // 観測者の頼みごとも、すべて済んだ扱いにする（台座の膜が消える）
      GameState.set({ orbs: Object.fromEntries(PLANET_ORDER.map((id) => [id, 'carried'])), requests: [...PLANET_ORDER] });
      active()?.debugRefresh?.();
      say('玉を8個すべて持った（頼みごとも済んだ）');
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
      say(`無敵：${on ? 'ON' : 'OFF'}`);
    },
    F11: () => {
      GameState.setMeta({ storyCleared: true });
      const s = active();
      if (s?.scene.key === 'Title') s.scene.restart();
      say('ストーリーをクリア済みにした（チャレンジモードを選べる）');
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

  // 逃走パートの途中の状態にそろえる（n = ESCAPE_ORDER の番号。その星の前までの星珠は持っている）
  const escapeState = (n) => {
    GameState.set({
      orbs: Object.fromEntries(PLANET_ORDER.map((id) => [id, 'placed'])),
      phase: n >= 7 ? 'finale' : 'escape',
      bossPhase: 'pinch',
      escapeAt: n,
      starOrbs: ESCAPE_ORDER.slice(0, Math.min(n, 7)),
      revolutions: n + 1,
      finaleOpen: [], // フィナーレのひびの岩は、もとに戻った形から
      finaleGouged: [],
      finaleDeaths: 0,
    });
  };
  const startWheel = (n) => {
    const id = ESCAPE_ORDER[n - 1];
    escapeState(n - 1);
    const s = active();
    (s ?? game.scene.getScene('Boot')).scene.start('EscapeWheel', { planet: id });
    say(`${n}の星の回し車から`);
  };
  for (let n = 1; n <= 7; n++) actions[`Shift+Digit${n}`] = () => startWheel(n);
  actions['Shift+Digit9'] = () => {
    escapeState(7);
    (active() ?? game.scene.getScene('Boot')).scene.start('Ending');
    say('エンドロールから');
  };
  actions['Shift+Digit8'] = () => {
    escapeState(7);
    (active() ?? game.scene.getScene('Boot')).scene.start('PlanetStage', { entry: 'resume' });
    say('海王星のフィナーレから');
  };

  // URL の &go=…（開いてすぐその場面から）
  const go = new URLSearchParams(location.search).get('go');
  if (go) {
    const run = () => {
      if (!active()) return setTimeout(run, 100);
      const [kind, arg] = go.split(':');
      if (kind === 'wheel') startWheel(ESCAPE_ORDER.indexOf(arg) + 1);
      else if (kind === 'finale') actions['Shift+Digit8']();
      else if (kind === 'ending') actions['Shift+Digit9']();
      else if (kind === 'wakeup') active().scene.start('WakeUp', { cut: Number(arg ?? 1) }); // &go=wakeup:13 で13番目（染み）から（それより前は早送り）
      else if (kind === 'room' || kind === 'back') {
        // room：逃走パートでその星につないだエレベーターの中から。back：その星の回し車を抜けて戻ってきたところから
        const n = ESCAPE_ORDER.indexOf(arg);
        escapeState(n);
        if (kind === 'back') GameState.set({ starOrbs: ESCAPE_ORDER.slice(0, n + 1) });
        active().scene.start('PlanetStage', kind === 'back' ? { entry: 'wheelReturn', planet: arg } : { entry: 'resume' });
      }
      else if (kind === 'explore') {
        // explore：玉集めのその部屋につないだエレベーターの中から。&at=列,行 で、部屋のその場所（円の座標）へワープ
        actions[`Digit${RING.indexOf(arg) + 1}`]();
        const at = new URLSearchParams(location.search).get('at');
        if (at) {
          const [c, r] = at.split(',').map(Number);
          setTimeout(() => {
            const s = active();
            const [x, y] = s.room.features.toWorld(c, r);
            s.curtain.setAlpha(0);
            s.player.setPosition(x, y - 14).setVelocity(0, 0);
          }, 1500);
        }
      }
      else if (actions[kind]) actions[kind](arg);
    };
    setTimeout(run, 300);
  }
  // 画面の確認用：&inv で無敵、&hold=ArrowRight でそのキーを押しっぱなしにする
  const qs = new URLSearchParams(location.search);
  if (qs.has('inv')) game.registry.set('bossInvincible', true);
  const hold = qs.get('hold');
  if (hold) {
    const codes = { ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, Space: 32 };
    setTimeout(() => {
      const ev = new KeyboardEvent('keydown', { key: hold, code: hold });
      Object.defineProperty(ev, 'keyCode', { get: () => codes[hold] });
      window.dispatchEvent(ev);
    }, Number(qs.get('holdAt') ?? 600));
  }

  window.addEventListener(
    'keydown',
    (e) => {
      const base = /^F([1-9]|1[01])$/.test(e.key) ? e.key : e.code;
      const key = e.shiftKey && actions[`Shift+${base}`] ? `Shift+${base}` : base;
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
