// 記録帳（DESIGN.md「記録帳」）：これまでに読んだメモと、観測者の言葉を、部屋ごとに一覧で見る。
// 部屋の並びは、最初の部屋 → 探索で回る順。部屋ごとに、手に入れた順（セーブの clues の順）に並べ、
// まだ読んでいないところは「……」にする。文面は clues.js と story.js のものをそのまま使う。
import { CLUES, MEASURE_SUN, clueKind } from './clues.js';
import { OBSERVERS, WHISPERS } from './story.js';
import { PLANETS, RING } from './planets.js';

export const JOURNAL_ROOMS = ['hub', ...RING];

// 部屋ごとの項目（id の並び。この数だけ「……」が並ぶ）
const obs = (id) => [`obs-${id}-a`, `obs-${id}-b`];
const ENTRIES = {
  hub: ['measure-sun', ...Object.keys(WHISPERS).map((n) => `whisper-${n}`)],
  earth: [...obs('earth'), 'calendar', 'tvStatic', 'tvNews', 'measure-earth'],
  mercury: [...obs('mercury'), 'mercuryEnvelope', 'measure-mercury'],
  venus: [...obs('venus'), 'venusMirror', 'measure-venus'],
  mars: [...obs('mars'), 'marsMemo', 'measure-mars'],
  jupiter: [...obs('jupiter'), 'jupiterGalileo', 'jupiterSpot', 'jupiterDoor', 'measure-jupiter'],
  saturn: [...obs('saturn'), 'obs-saturn-h', 'saturnHourglass', 'saturnDiagram', 'saturnWheelTop', 'saturnWheelMemo', 'saturnLeverMemo', 'saturnLatchMemo', 'saturnPlateMemo', 'measure-saturn'],
  uranus: [...obs('uranus'), 'obs-uranus-h', 'uranusTelescope', 'uranusMemo', 'uranusCrack', 'uranusThinIce', 'measure-uranus'],
  neptune: [...obs('neptune'), 'neptuneCrackMemo', 'neptuneCrack', 'neptuneMemo', 'neptuneEmblem', 'measure-neptune'],
};

// メモの文面：ページの配列はつなげる（鏡文字のページと図のページは除く。鏡文字は読めたページが残る）
function clueText(id) {
  const c = CLUES[id];
  if (!c) return null;
  const pages = (Array.isArray(c) ? c : [c]).filter((p) => typeof p === 'string');
  return pages.join('\n');
}

// 1つの項目の文面
export function entryText(id) {
  if (id === 'measure-sun') return MEASURE_SUN;
  if (id.startsWith('measure-')) return `巻尺で枠を測った。……直径 ${PLANETS[id.slice(8)].meters}m。`;
  if (id.startsWith('whisper-')) return `どこからか、声がした。\n「${WHISPERS[id.slice(8)]}」`;
  if (id.startsWith('obs-')) {
    const [, room, part] = id.split('-');
    const o = OBSERVERS[room];
    const text = part === 'a' ? o.before : part === 'h' ? o.lines.hint : o.after; // 'h'：ヒントの一言（時の番人）
    return text.startsWith('（') ? `${o.name}${text}` : `${o.name}「${text.replace(/\n/g, '')}」`;
  }
  if (id === 'saturnDiagram') return CLUES.saturnOpened; // 図そのものは JournalScene が文の下に小さく描く
  return clueText(id);
}

// 部屋の項目を、メモの種類ごとに分ける（謎のヒントが先、仕掛けのヒントが後）。
// それぞれ、読んだもの（手に入れた順）と、まだ読んでいない数
export function roomEntries(room, clues) {
  const all = ENTRIES[room] ?? [];
  const group = (kind) => {
    const ids = all.filter((id) => clueKind(id) === kind);
    const read = clues.filter((id) => ids.includes(id));
    return { kind, read: read.map((id) => ({ id, text: entryText(id) })), unread: ids.length - read.length };
  };
  const groups = [group('riddle'), group('mechanism')].filter((g) => g.read.length + g.unread > 0);
  return { groups, read: groups.flatMap((g) => g.read), unread: groups.reduce((a, g) => a + g.unread, 0) };
}
