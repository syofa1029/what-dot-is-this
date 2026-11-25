// 石碑の問い「ここは何点？」の答えの判定（DESIGN.md「謎解き」の「答えの判定」）。
// 画面やゲームの状態には触らない、ただの関数（node でもテストできる）。

// 入力を正規化する：全角・半角を揃え（NFKC）、カタカナをひらがなにし、空白と句読点を除く
export function normalizeAnswer(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s　]/g, '')
    .replace(/[。、．，.,!！?？「」『』"'”“]/g, '')
    .toLowerCase();
}

const CORRECT = ['黒点', 'こくてん'];
const CLOSE = ['太陽', 'たいよう', '日'];
const NUMBER = /[0-9一二三四五六七八九十百千万零〇]/;

// 戻り値：{ kind, message, countsAsWrong }
//   kind: 'correct' | 'close' | 'number' | 'wrong' | 'empty'
export function judgeAnswer(text) {
  const a = normalizeAnswer(text);
  if (!a) return { kind: 'empty', message: null, countsAsWrong: false };
  if (CORRECT.includes(a)) return { kind: 'correct', message: null, countsAsWrong: false };
  if (CLOSE.includes(a)) return { kind: 'close', message: '惜しい。ここは太陽の、何点？', countsAsWrong: false };
  if (NUMBER.test(a)) return { kind: 'number', message: '数ではない', countsAsWrong: true };
  return { kind: 'wrong', message: '違う', countsAsWrong: true };
}
