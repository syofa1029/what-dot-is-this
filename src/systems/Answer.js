// 石碑の問い「これ何点？」の答えの判定（DESIGN.md「謎解き」の「答えの判定」）。
// 画面やゲームの状態には触らない、ただの関数（node でもテストできる）。答えと返事の表は config/riddle-answers.js
import { CORRECT, CLOSE, OOGIRI } from '../config/riddle-answers.js';

// 入力を正規化する：全角・半角を揃え（NFKC）、カタカナをひらがなにし、空白と句読点を除く
export function normalizeAnswer(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s　]/g, '')
    .replace(/[。、．，.,!！?？「」『』"'”“]/g, '')
    .toLowerCase();
}

const NUMBER = /[0-9一二三四五六七八九十百千万零〇]/;
const find = (table, a) => table.find((row) => row.answers.some((x) => normalizeAnswer(x) === a));

// 戻り値：{ kind, message, countsAsWrong }
//   kind: 'correct' | 'close'（惜しい）| 'oogiri'（大喜利）| 'number' | 'wrong' | 'empty'
//   惜しい・大喜利は不正解に数えない（何回打っても）
export function judgeAnswer(text) {
  const a = normalizeAnswer(text);
  if (!a) return { kind: 'empty', message: null, countsAsWrong: false };
  if (CORRECT.some((x) => normalizeAnswer(x) === a)) return { kind: 'correct', message: null, countsAsWrong: false };
  const close = find(CLOSE, a);
  if (close) return { kind: 'close', message: close.reply, countsAsWrong: false };
  const oogiri = find(OOGIRI, a);
  if (oogiri) return { kind: 'oogiri', message: oogiri.reply, countsAsWrong: false };
  if (NUMBER.test(a)) return { kind: 'number', message: '数ではない', countsAsWrong: true };
  return { kind: 'wrong', message: '違う', countsAsWrong: true };
}
