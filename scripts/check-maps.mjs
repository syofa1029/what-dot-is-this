// 全惑星の円形マップを生成し、プレイヤーの動きを簡易シミュレーションして確かめる。
//   1. 扉の前から、右端の台座（玉）まで行けるか
//   2. 行ける場所のどこからでも、扉の前（エレベーター）に戻れるか（抜け出せない穴がないか）
// 使い方: npm run check     （特定の惑星だけ: node scripts/check-maps.mjs earth mars）
//
// ジャンプ・歩行・重力はゲームと同じ値。空中で向きを変える操作もいくつか試す。
// 自動で1マス登る処理（Player.tryStepUp）は使わないので、実際のゲームより少し厳しめの判定になる。
import { buildCircleMap, PAD } from '../src/systems/CircleMap.js';
import { PLANETS, BASE_GRAVITY, WALK_SPEED, JUMP_VELOCITY, TILE } from '../src/config/planets.js';
import { STAGES } from '../src/stages/index.js';

const BODY_W = 12;
const BODY_H = 26;
const MAX_FALL = 620;
const DT = 1 / 60;

function checkPlanet(id) {
  const planet = PLANETS[id];
  const cm = buildCircleMap(planet, STAGES[id] ?? null);
  if (STAGES[id]?.swim) return checkSwim(id, cm);
  const { data, cols, rows, floorRow, pedestal } = cm;
  const solidCell = (c, r) => r < 0 || r >= rows || c < 0 || c >= cols || data[r][c] >= 0;
  const hit = (x, y) => {
    // x: 中心, y: 足元（px）
    const c0 = Math.floor((x - BODY_W / 2) / TILE);
    const c1 = Math.floor((x + BODY_W / 2 - 0.01) / TILE);
    const r0 = Math.floor((y - BODY_H) / TILE);
    const r1 = Math.floor((y - 0.01) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (solidCell(c, r)) return true;
    return false;
  };
  const g = BASE_GRAVITY * planet.gravity;

  // 天王星のように扉が円のてっぺんにある部屋：足がてっぺんの穴（内側の上端より上）に入ったら、エレベーターに戻れたことにする
  const topDoor = cm.topDoor;
  const exitY = topDoor ? topDoor.interiorTop * TILE : null;
  const EXIT = [-1, -1];

  // 立っている所から、ある操作をしたときの着地点（なければ null。てっぺんの穴に入ったら EXIT）
  function sim(x, y, jump, dirA, switchFrame, dirB) {
    let vy = jump ? JUMP_VELOCITY : 0;
    let airborne = false;
    for (let f = 0; f < 600; f++) {
      const dir = f < switchFrame ? dirA : dirB;
      const nx = x + dir * WALK_SPEED * DT;
      if (!hit(nx, y)) x = nx;
      vy = Math.min(vy + g * DT, MAX_FALL);
      const ny = y + vy * DT;
      if (hit(x, ny)) {
        if (vy > 0) {
          y = Math.floor(ny / TILE) * TILE;
          if (hit(x, y)) return null;
          return [x, y];
        }
        y = Math.floor((ny - BODY_H) / TILE) * TILE + TILE + BODY_H; // 頭をぶつけた
        vy = 0;
      } else {
        y = ny;
        airborne = true;
        if (exitY !== null && y < exitY && x > topDoor.col0 * TILE && x < (topDoor.col1 + 1) * TILE) return EXIT;
      }
    }
    return airborne ? null : [x, y];
  }

  const plans = [];
  for (const a of [-1, 0, 1]) for (const sw of [0, 8, 16, 24, 999]) for (const b of [-1, 0, 1]) plans.push([a, sw, b]);

  const keyOf = (x, y) => (x === -1 && y === -1 ? 'EXIT' : Math.round(x / 4) + ',' + Math.round(y));
  // 出発点：ふつうは扉の前の床。てっぺんに扉がある部屋は、穴から落ちて着地した所
  const start = topDoor
    ? sim(((topDoor.col0 + topDoor.col1 + 1) / 2) * TILE, topDoor.interiorTop * TILE, false, 0, 0, 0)
    : [2 * TILE + TILE / 2, floorRow * TILE];
  // 月などで運ばれて行く場所（アイテムの位置）からも出発させて、そこから戻れるかも調べる
  const itemSpots = (STAGES[id]?.items ?? [])
    .map((it) => sim((PAD + it.col) * TILE, (PAD + it.row) * TILE + 6, false, 0, 0, 0))
    .filter(Boolean);
  const links = (STAGES[id]?.checkLinks ?? []).map((l) => ({
    fy: (PAD + l.from.row) * TILE,
    x0: (PAD + l.from.col0) * TILE,
    x1: (PAD + l.from.col1 + 1) * TILE,
    tx: (PAD + l.to.col + 0.5) * TILE,
    ty: (PAD + l.to.row) * TILE,
  }));
  const nodes = new Map([start, ...itemSpots].map((p) => [keyOf(...p), p]));
  const edges = new Map();
  const queue = [start, ...itemSpots];
  while (queue.length && nodes.size < 40000) {
    const [x, y] = queue.shift();
    const out = new Set();
    const add = (p) => {
      if (!p) return;
      const k = keyOf(...p);
      out.add(k);
      if (!nodes.has(k)) {
        nodes.set(k, p);
        if (p !== EXIT) queue.push(p);
      }
    };
    for (const dx of [-8, 8]) {
      const nx = x + dx;
      if (!hit(nx, y)) add(hit(nx, y + 1) ? [nx, y] : sim(nx, y, false, 0, 0, 0));
    }
    for (const p of plans) add(sim(x, y, true, ...p));
    // 動く足場・弾き飛ばしでつながる場所（stage.checkLinks）：from の範囲に立てたら to へ行ける
    for (const l of links) if (y === l.fy && x >= l.x0 && x < l.x1) add([l.tx, l.ty]);
    edges.set(keyOf(x, y), out);
  }

  // 逆向きにたどって、扉の前へ戻れる場所を集める
  const rev = new Map();
  for (const [a, outs] of edges) for (const b of outs) (rev.get(b) ?? rev.set(b, []).get(b)).push(a);
  const canReturn = new Set();
  const q2 = [];
  for (const [k, [x, y]] of nodes) {
    const atDoor = topDoor ? k === 'EXIT' : y === floorRow * TILE && x < (cm.ledgeEnd - 1) * TILE;
    if (atDoor) {
      canReturn.add(k);
      q2.push(k);
    }
  }
  while (q2.length) {
    for (const a of rev.get(q2.shift()) ?? []) {
      if (!canReturn.has(a)) {
        canReturn.add(a);
        q2.push(a);
      }
    }
  }

  const trapped = [...nodes].filter(([k]) => !canReturn.has(k) && k !== 'EXIT').map(([, p]) => p);
  // 台座の上に立てるか、台座の横から跳んで玉（台座の上 約14px）に触れられる高さまで行けるか
  const pedL = pedestal.col * TILE;
  const pedR = (pedestal.col + 2) * TILE;
  const pedTopY = pedestal.row * TILE;
  const orbReached = [...nodes.values()].some(([x, y]) => x > pedL - 24 && x < pedR + 24 && y <= pedTopY + 2 * TILE);

  return { id, nodes: nodes.size, trapped, orbReached };
}

// 水の中の部屋（海王星）：どこへでも泳げるので、ジャンプのシミュレーションはしない。
// かわりに、体（横1マス×縦2マス）が通れるすき間だけで、扉の前から台座の上までつながっているかを調べ、
// いちばん近い道のりを泳ぐ時間（横の泳ぐ速さ 130px/秒 で概算）を出す。
// 水の中は上下にも自由に動けるので、行けるなら帰れる（トラップの判定はいらない）
function checkSwim(id, cm) {
  const { data, cols, rows, floorRow, pedestal } = cm;
  const open = (c, r) => c >= 0 && r >= 1 && c < cols && r < rows && data[r][c] < 0 && data[r - 1][c] < 0;
  const key = (c, r) => r * cols + c;
  const start = [2, floorRow - 1];
  const dist = new Map([[key(...start), 0]]);
  const q = [start];
  while (q.length) {
    const [c, r] = q.shift();
    const d = dist.get(key(c, r));
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [c + dc, r + dr];
      if (!open(...n) || dist.has(key(...n))) continue;
      dist.set(key(...n), d + 1);
      q.push(n);
    }
  }
  const goal = dist.get(key(pedestal.col, pedestal.row - 1)) ?? dist.get(key(pedestal.col + 1, pedestal.row - 1));
  const seconds = goal === undefined ? null : Math.round((goal * TILE) / 130);
  return { id, nodes: dist.size, trapped: [], orbReached: goal !== undefined, note: seconds === null ? '' : `  泳いで台座まで約${seconds}秒（いちばん近い道のり）` };
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PLANETS);
let failed = false;
for (const id of ids) {
  const t = performance.now();
  const r = checkPlanet(id);
  const ms = Math.round(performance.now() - t);
  const ok = r.trapped.length === 0 && r.orbReached;
  if (!ok) failed = true;
  const trappedText = r.trapped.length
    ? `  抜け出せない場所 ${r.trapped.length} か所: ` +
      r.trapped
        .slice(0, 5)
        .map(([x, y]) => `(col ${(x / TILE).toFixed(1)}, row ${y / TILE})`)
        .join(' ')
    : '';
  console.log(
    `${ok ? 'OK  ' : 'NG  '}${PLANETS[id].name.padEnd(4, '　')} 到達できる足場 ${String(r.nodes).padStart(5)}  玉 ${r.orbReached ? '取れる' : '届かない'}  (${ms}ms)${trappedText}${r.note ?? ''}`,
  );
}
if (failed) {
  console.error('\nマップの確認に失敗しました。');
  process.exit(1);
}
console.log('\nすべての部屋で、玉まで行けて、どこからでもエレベーターに戻れます。');
