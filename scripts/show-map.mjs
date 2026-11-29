// 部屋のマップを文字で描いて見る（間取りを作るときの確かめ用。npm run check では使わない）
//   node scripts/show-map.mjs uranus [col0 col1 row0 row1]   （範囲は円の座標。省略すると全体）
// 記号：# 岩・枠  = 雪  ~ 氷  - 薄氷  ^ 雪庇  X ひびの岩  P 台座  （空白）空き
import { buildCircleMap, PAD, T } from '../src/systems/CircleMap.js';
import { PLANETS } from '../src/config/planets.js';
import { STAGES } from '../src/stages/index.js';

const [id = 'uranus', ...range] = process.argv.slice(2);
const cm = buildCircleMap(PLANETS[id], STAGES[id] ?? null);
const D = PLANETS[id].diameterTiles;
const [c0, c1, r0, r1] = range.length === 4 ? range.map(Number) : [0, D - 1, 0, D - 1];
const ch = (v) => {
  if (v < 0) return ' ';
  if (v === T.SNOW) return '=';
  if (v === T.ICE) return '~';
  if (v === T.THIN_ICE) return '-';
  if (v === T.CORNICE) return '^';
  if (v === T.CRACKED) return 'X';
  if (v === T.PEDESTAL) return 'P';
  if (v === T.DARK) return '.';
  return '#';
};
const head = (k) => {
  let s = '     ';
  for (let c = c0; c <= c1; c++) s += c % 10 === 0 ? String(Math.floor(c / 10) % 10) : k === 0 ? ' ' : String(c % 10);
  return s;
};
console.log(head(0));
console.log(head(1));
for (let r = r0; r <= r1; r++) {
  let s = String(r).padStart(4) + ' ';
  for (let c = c0; c <= c1; c++) s += ch(cm.data[PAD + r]?.[PAD + c] ?? -1);
  console.log(s);
}
