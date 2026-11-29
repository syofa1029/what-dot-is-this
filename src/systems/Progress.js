// 進み具合の判定（どの場面からも同じ答えになるように、ここだけで決める）。
// ボス戦（石碑の「これ何点？」）に進めるかは、玉が8個そろっているかだけで決める。
// エレベーターの回転数（revolutions）・外周の位置（ringOffset）・最後にいた部屋（lastRoom）は見ない
// （枠を何回回しても、どの順で部屋に入っても、答えが変わらないように）。
// scripts/check-maps.mjs がこの関数を全部の回転数・外周の位置で確かめる。
import { PLANET_ORDER } from '../config/planets.js';

// 集めた玉の数（持っている・はめた、どちらも数える）
export function orbsCollected(orbs = {}) {
  return PLANET_ORDER.filter((id) => orbs[id] === 'carried' || orbs[id] === 'placed').length;
}

// 8個そろったか（持っている・はめた、どちらでも）
export function allOrbsCollected(orbs = {}) {
  return orbsCollected(orbs) === PLANET_ORDER.length;
}

// 8個とも石碑にはまっているか
export function allOrbsPlaced(orbs = {}) {
  return PLANET_ORDER.every((id) => orbs[id] === 'placed');
}

// 石碑に「これ何点？」の入力欄を出せるか（ここで正解するとボス戦へ）。
// 探索パートのあいだ、8個とも石碑にはまっていれば、いつでも答えられる
export function riddleReady(state) {
  return (state?.phase ?? 'explore') === 'explore' && allOrbsPlaced(state?.orbs);
}

// 赤い部屋で石碑に近づいたとき、持っている玉を自動で穴に吸い込ませるか。
// 8個そろったら、↑を押し忘れても必ず石碑の謎（とボス戦）に進めるように
export function autoSocket(state) {
  if ((state?.phase ?? 'explore') !== 'explore') return false;
  const orbs = state?.orbs ?? {};
  return allOrbsCollected(orbs) && PLANET_ORDER.some((id) => orbs[id] === 'carried');
}
