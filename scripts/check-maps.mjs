// 全惑星の円形マップを生成し、プレイヤーの動きを簡易シミュレーションして確かめる。
//   1. 扉の前から、右端の台座（玉）まで行けるか
//   2. 行ける場所のどこからでも、扉の前（エレベーター）に戻れるか（抜け出せない穴がないか）
//   3. 拾うアイテム・調べる物・観測者・舞っているページ（嵐の部屋）のそばまで行けるか
//   4. 逃走パート：ひびの岩が崩れたあと、扉の前（天王星は穴の下の着地場所）から、崩れた岩の階段で棚の奥の穴まで行けるか
// 使い方: npm run check     （特定の惑星だけ: node scripts/check-maps.mjs earth mars）
//
// ジャンプ・歩行・重力はゲームと同じ値。空中で向きを変える操作もいくつか試す。
// 自動で1マス登る処理（Player.tryStepUp）は使わないので、実際のゲームより少し厳しめの判定になる。
import { buildCircleMap, escapeClimb, gougeCells, PAD } from '../src/systems/CircleMap.js';
import { PLANETS, BASE_GRAVITY, WALK_SPEED, JUMP_VELOCITY, TILE, PLANET_ORDER, RING, roomAt } from '../src/config/planets.js';
import { STAGES } from '../src/stages/index.js';
import { OBSERVERS } from '../src/config/story.js';
import { CLUES, CLUE_KIND } from '../src/config/clues.js';
import { autoSocket, riddleReady } from '../src/systems/Progress.js';
import { ATMOSPHERE, AMBIENCE, PARTICLE_CAP, particleCount, ambienceCount, tornadoCount } from '../src/config/atmosphere.js';

const BODY_W = 12;
const BODY_H = 26;
const MAX_FALL = 620;
const DT = 1 / 60;

function checkPlanet(id) {
  const planet = PLANETS[id];
  const cm = buildCircleMap(planet, STAGES[id] ?? null);
  if (STAGES[id]?.swim) return checkSwim(id, cm);
  if (STAGES[id]?.checkStates) {
    const r = checkStates(id, planet, cm, STAGES[id].checkStates);
    // COMBO_NO_LADDER=1：鉄球が棚に上がっても縄ばしごが下りない（前の作り）として調べる。詰みが見つかることの確かめ用
    if (STAGES[id].checkCombos) mergeCombos(r, checkCombos(id, planet, cm, STAGES[id].checkCombos, { ladderOnBall: !process.env.COMBO_NO_LADDER }));
    return r;
  }
  if (!STAGES[id]?.tailwind) return analyze(id, planet, cm, { windDir: 0, from: 'door', goal: 'door', spots: spotsOf(id) });

  // 追い風の部屋（木星）：行き（右向きの風）と帰り（玉を取った後の左向きの風）を別々に調べる
  //   行き：扉の前から出発。玉まで行けるか。行ける場所のどこからでも、玉か扉の前へ行けるか
  //   帰り：台座の上から出発。扉の前まで戻れるか。行ける場所のどこからでも、扉の前へ戻れるか
  const out = analyze(id, planet, cm, { windDir: 1, from: 'door', goal: 'orbOrDoor', spots: spotsOf(id) });
  const back = analyze(id, planet, cm, { windDir: -1, from: 'pedestal', goal: 'door' });
  return {
    id,
    nodes: out.nodes + back.nodes,
    trapped: [...out.trapped, ...back.trapped],
    orbReached: out.orbReached && back.startCanReturn,
    missed: out.missed,
    note: `  行き ${out.nodes}・帰り ${back.nodes}（追い風の向きを変えて2回）${back.startCanReturn ? '' : '  帰り：台座から扉へ戻れない'}`,
  };
}

// プレイヤーの動きをシミュレーションして、行ける場所と、そこから goal へ行けるかを調べる
//   windDir：追い風の向き（0 なら風なし）。from：'door'（扉の前）か 'pedestal'（台座の上）
//   goal：'door'（扉の前）か 'orbOrDoor'（玉に届く所か扉の前）
function analyze(id, planet, cm, { windDir, from, goal, goalFn = null, spots = [], useItems = true, waterTop = null, waterTo = null, links: linkList = null, starts: rawStarts = [], simStarts = false, deadBelowY = null, solids = [], clears = [], voids = [], noDoor = false }) {
  const { data, cols, rows, floorRow, pedestal } = cm;
  const tw = STAGES[id]?.tailwind;
  // solids：仕掛けで閉じている所（土星の門・天王星の動かした後の氷塊など。stage.checkStates の solids）
  const extra = solids.map((b) => ({ c0: PAD + b.col0, c1: PAD + b.col1, r0: PAD + b.row0, r1: PAD + b.row1 }));
  // clears：乗れないマス（天王星の薄氷・崩れた雪庇）。[col, row]（円の座標）
  const cleared = new Set(clears.map(([c, r]) => `${PAD + c},${PAD + r}`));
  const solidCell = (c, r) =>
    r < 0 || r >= rows || c < 0 || c >= cols || (data[r][c] >= 0 && !cleared.has(`${c},${r}`)) || extra.some((b) => c >= b.c0 && c <= b.c1 && r >= b.r0 && r <= b.r1);
  // voids：落ちたら来た側の岸へ戻される所（天王星のクレバスと、薄氷の下の水）。足がその行の4pxより下に入ったら、そこから先へは進めない
  // （戻される先は、来るときに通った所なので、行ける場所は増えない）。SnowMountain の落ちたときの判定と同じ
  // （row〜rowEnd の行の中だけ。その下は、ふつうの場所）
  const voidZones = voids.map((v) => ({ x0: (PAD + v.col0) * TILE, x1: (PAD + v.col1 + 1) * TILE, y: (PAD + v.row) * TILE + 4, y1: (PAD + v.rowEnd + 1) * TILE }));
  const inVoid = (x, y) => voidZones.some((v) => x >= v.x0 && x < v.x1 && y > v.y && y <= v.y1);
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
  // 水（土星 stage.water）：浮いて、足は水面の4px下で止まる（そこに立てる）。水からのジャンプは0.75倍の速さ（Player.js と同じ）。
  // waterTop：水面の行（水位が上がった後を調べるとき）。水位が変わるのは rises の水だけ（土星の谷。飛び石の池は変わらない）
  const waters = (STAGES[id]?.water ?? []).map((w) => ({
    x0: (PAD + w.from) * TILE,
    x1: (PAD + ((w.rises && waterTo) || w.to) + 1) * TILE,
    float: (PAD + ((w.rises && waterTop) || w.top)) * TILE + 4,
  }));
  const floatAt = (x) => waters.find((w) => x >= w.x0 && x < w.x1)?.float ?? null;
  const floating = (x, y) => floatAt(x) === y;
  // 天王星のように扉が円のてっぺんにある部屋：足がてっぺんの穴（内側の上端より上）に入ったら、エレベーターに戻れたことにする
  const topDoor = cm.topDoor;
  const exitY = topDoor ? topDoor.interiorTop * TILE : null;
  const EXIT = [-1, -1];

  // 立っている所から、ある操作をしたときの着地点（なければ null。てっぺんの穴に入ったら EXIT）
  // simFrames：最後の sim が何フレームかかったか（時間つきで調べるとき。uranus3.md）
  let simFrames = 0;
  function sim(x, y, jump, dirA, switchFrame, dirB, track = null) {
    let vy = jump ? JUMP_VELOCITY * (floating(x, y) ? 0.75 : 1) : 0;
    let airborne = false;
    for (let f = 0; f < 600; f++) {
      simFrames = f + 1;
      if (track) track(x, y, f);
      const dir = f < switchFrame ? dirA : dirB;
      // 空中の横の速さ。追い風があれば Player.js と同じく、風に運ばれ、向かいに押すと遅い
      const vx = windDir ? dir * WALK_SPEED * (dir === -windDir ? tw.against : 1) + windDir * tw.air : dir * WALK_SPEED;
      const nx = x + vx * DT;
      if (!hit(nx, y)) x = nx;
      vy = Math.min(vy + g * DT, MAX_FALL);
      const ny = y + vy * DT;
      if (hit(x, ny)) {
        if (vy > 0) {
          y = Math.floor(ny / TILE) * TILE;
          if (hit(x, y) || inVoid(x, y)) return null;
          return [x, y];
        }
        y = Math.floor((ny - BODY_H) / TILE) * TILE + TILE + BODY_H; // 頭をぶつけた
        vy = 0;
      } else {
        // 水に落ちた：水面に浮く
        const fl = floatAt(x);
        // （水面より下にいたら浮き上がる）
        if (fl !== null && ny >= fl) return [x, fl];
        y = ny;
        airborne = true;
        if (inVoid(x, y)) return null;
        if (exitY !== null && y < exitY && x > topDoor.col0 * TILE && x < (topDoor.col1 + 1) * TILE) return EXIT;
      }
    }
    return airborne ? null : [x, y];
  }

  const plans = [];
  // 空中で向きを変えるタイミング
  const switches = [0, 8, 16, 24, 999];
  for (const a of [-1, 0, 1]) for (const sw of switches) for (const b of [-1, 0, 1]) plans.push([a, sw, b]);

  const keyOf = (x, y) => (x === -1 && y === -1 ? 'EXIT' : Math.round(x / 4) + ',' + Math.round(y));
  // 出発点：ふつうは扉の前の床。てっぺんに扉がある部屋は、穴から落ちて着地した所。
  // from === 'pedestal' なら台座の上（玉を取った直後）
  const start =
    from === 'pedestal'
      ? [(pedestal.col + 1) * TILE, pedestal.row * TILE]
      : topDoor
        ? sim(((topDoor.col0 + topDoor.col1 + 1) / 2) * TILE, topDoor.interiorTop * TILE, false, 0, 0, 0)
        : [2 * TILE + TILE / 2, floorRow * TILE];
  // 月などで運ばれて行く場所（アイテムの位置）からも出発させて、そこから戻れるかも調べる
  const itemSpots = (useItems ? (STAGES[id]?.items ?? []) : [])
    .map((it) => sim((PAD + it.col) * TILE, (PAD + it.row) * TILE + 6, false, 0, 0, 0))
    .filter(Boolean);
  const links = (linkList ?? STAGES[id]?.checkLinks ?? []).filter((l) => l.windDir === undefined || l.windDir === windDir).map((l) => ({
    id: l.id,
    fy: (PAD + l.from.row) * TILE,
    x0: (PAD + l.from.col0) * TILE,
    x1: (PAD + l.from.col1 + 1) * TILE,
    tx: (PAD + l.to.col + 0.5) * TILE,
    ty: (PAD + l.to.row) * TILE,
  }));
  // simStarts：出発点を少し上から落として、その状態の地面か水面に乗せる（土星の組み合わせの確かめ。水位で水面の高さが変わるので）
  const starts = simStarts ? rawStarts.map(([x, y]) => sim(x, y - 8, false, 0, 0, 0) ?? [x, y]) : rawStarts;
  // noDoor：扉の前からは出発しない（天王星の深い層のように、閉じた所の中だけを調べるとき。速くなる）
  const seeds = noDoor ? starts : [start, ...itemSpots, ...starts];
  const nodes = new Map(seeds.map((p) => [keyOf(...p), p]));
  const edges = new Map();
  const costs = new Map(); // key → Map(行き先の key → 秒)
  const queue = [...seeds];
  while (queue.length && nodes.size < 40000) {
    const [x, y] = queue.shift();
    const out = new Set();
    const cost = new Map();
    const add = (p, sec = 0.1) => {
      if (!p) return;
      const k = keyOf(...p);
      out.add(k);
      if (!(cost.get(k) <= sec)) cost.set(k, sec);
      if (!nodes.has(k)) {
        nodes.set(k, p);
        // deadBelowY：これより下（逃走パートの溶岩の中）に着いたら、そこから先へは進めない（入り口へ戻される）
        if (p !== EXIT && !(deadBelowY !== null && p[1] > deadBelowY)) queue.push(p);
      }
    };
    for (const dx of [-8, 8]) {
      const nx = x + dx;
      if (!hit(nx, y)) {
        if (hit(nx, y + 1) || floating(nx, y)) add([nx, y], 8 / WALK_SPEED);
        else {
          const q = sim(nx, y, false, 0, 0, 0);
          add(q, 8 / WALK_SPEED + simFrames * DT);
        }
      }
    }
    for (const p of plans) {
      const q = sim(x, y, true, ...p);
      add(q, simFrames * DT);
    }
    // 動く足場・弾き飛ばしでつながる場所（stage.checkLinks）：from の範囲に立てたら to へ行ける
    // （行き先に足場がなければ、そこから落ちた所へ。天王星の凍って滑る先の氷塊を外して確かめるとき）
    for (const l of links) if (y === l.fy && x >= l.x0 && x < l.x1) add(hit(l.tx, l.ty + 1) ? [l.tx, l.ty] : sim(l.tx, l.ty, false, 0, 0, 0), 1);
    edges.set(keyOf(x, y), out);
    costs.set(keyOf(x, y), cost);
  }

  // 逆向きにたどって、扉の前へ戻れる場所を集める
  const rev = new Map();
  for (const [a, outs] of edges) for (const b of outs) (rev.get(b) ?? rev.set(b, []).get(b)).push(a);
  const canReturn = new Set();
  const q2 = [];
  // 台座の上に立てるか、台座の横から跳んで玉（台座の上 約14px）に触れられる高さまで行けるか
  const pedL = pedestal.col * TILE;
  const pedR = (pedestal.col + 2) * TILE;
  const pedTopY = pedestal.row * TILE;
  // （台座より4行以上高い所は数えない：天王星の玉の部屋の屋根の上のように、あいだに天井があると届かないので）
  const nearOrb = (x, y) => x > pedL - 24 && x < pedR + 24 && y <= pedTopY + 2 * TILE && y >= pedTopY - 4 * TILE;
  for (const [k, [x, y]] of nodes) {
    const atDoor = topDoor ? k === 'EXIT' : y === floorRow * TILE && x < (cm.ledgeEnd - 1) * TILE;
    if (atDoor || (goal === 'orbOrDoor' && nearOrb(x, y)) || (goal === 'fn' && goalFn(x, y))) {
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
  const orbReached = [...nodes.values()].some(([x, y]) => nearOrb(x, y));

  const goalReached = !!goalFn && [...nodes.values()].some(([x, y]) => goalFn(x, y));
  // 届かない場所（立てる所のどこからも触れられない・調べられない）
  const stand = [...nodes.values()].filter((p) => p !== EXIT);
  const missed = spots.filter((sp) => !stand.some(([x, y]) => sp.test(x, y))).map((sp) => sp.label);
  // reach(pred)：pred(key, [x, y]) を満たす場所へ行ける場所（key の集まり）。土星の組み合わせの確かめで、goal を変えて何度も使う
  const reach = (pred) => {
    const got = new Set();
    const q = [];
    for (const [k, p] of nodes) if (pred(k, p)) (got.add(k), q.push(k));
    while (q.length) for (const a of rev.get(q.shift()) ?? []) if (!got.has(a)) (got.add(a), q.push(a));
    return got;
  };
  const isDoor = (k, [x, y]) => (topDoor ? k === 'EXIT' : y === floorRow * TILE && x < (cm.ledgeEnd - 1) * TILE);
  // 時間つき（uranus3.md）：出発点（{ x, y, t }。t は出発までにかかった秒）から、limit 秒のうちに行ける場所（key → 秒）
  const within = (from, limit) => {
    const best = new Map();
    const q = [];
    for (const { x, y, t } of from) {
      const k = keyOf(x, y);
      if (!nodes.has(k)) continue;
      if (!(best.get(k) <= t)) best.set(k, t);
      q.push(k);
    }
    // 小さな部屋なので、ふつうのくり返しで十分（Dijkstra の簡単な形）
    let changed = true;
    while (changed) {
      changed = false;
      for (const [a, ta] of best) {
        for (const [b, c] of costs.get(a) ?? []) {
          const tb = ta + c;
          if (tb <= limit && !(best.get(b) <= tb)) {
            best.set(b, tb);
            changed = true;
          }
        }
      }
    }
    return best;
  };
  // 空中のある点（足の位置）で、凍って浮いていた体が溶けた：そこから落ちながら左右に動いて着く所（{ x, y, t }）
  const landFrom = (x, y) => {
    const out = [];
    for (const p of plans) {
      const q = sim(x, y, false, ...p);
      if (q && q !== EXIT) out.push({ x: q[0], y: q[1], t: simFrames * DT });
    }
    return out;
  };
  // 立てる所から跳んで、空中で rect（px）の中を通る点（足の位置）を集める（巻き上がる所で凍って浮ける所）
  const arcPoints = (pred, rect) => {
    const pts = new Map();
    for (const [, [x, y]] of nodes) {
      if (x < 0 || !pred(x, y)) continue;
      for (const p of plans) {
        sim(x, y, true, ...p, (ax, ay, f) => {
          if (f % 3 || ax < rect.x0 || ax >= rect.x1 || ay < rect.y0 || ay >= rect.y1) return;
          pts.set(Math.round(ax / 4) + ',' + Math.round(ay / 4), [ax, ay]);
        });
      }
    }
    return [...pts.values()];
  };
  return {
    within,
    landFrom,
    arcPoints,
    keyOf,
    id,
    nodes: nodes.size,
    nodeList: [...nodes.values()],
    trapped,
    orbReached,
    goalReached,
    missed,
    startCanReturn: canReturn.has(keyOf(...start)),
    nodeMap: nodes,
    startKeys: starts.map((p) => keyOf(...p)),
    reach,
    isDoor,
    nearOrb: (k, [x, y]) => nearOrb(x, y),
  };
}

// 仕掛けで地形が変わる部屋（土星：水位の高い・低い、門の開け閉め）を、状態ごとに調べる（stage.checkStates）。
//   goal：{ col0, col1, row }  その列のその行に立っていれば（row は水面なら 334.25 のように）「行けた」とみなす
//     （そこで仕掛けを動かして、次の状態へ進める）
//   waterTop：水面の行（上がった後）、links：その状態の checkLinks、start：{ col, row } 出発点を足す
//   solids：その状態で閉じている所（門）
// 玉・アイテム・観測者は、どれかの状態で届けばよい
function checkStates(id, planet, cm, states) {
  // drop：{ link } か { solid }（その id のリンク・固い物を外して調べる。needs の確かめ）
  const run = (st, drop = {}, extra = []) => {
    const gw = st.goal;
    // beyond：goal の先の区間（一方通行で落ちる先など）。そこに着いたら、goal に着いたのと同じに数える（戻れない場所にしない）
    const inBeyond = (x, y) => (st.beyond ?? []).some((b) => x / TILE - PAD >= b.col0 && x / TILE - PAD < b.col1 + 1 && y / TILE - PAD >= b.row0 && y / TILE - PAD <= b.row1);
    const goalFn = gw ? (x, y) => (y === (PAD + gw.row) * TILE && x >= (PAD + gw.col0) * TILE && x < (PAD + gw.col1 + 1) * TILE) || inBeyond(x, y) : null;
    const starts = st.start ? [[(PAD + st.start.col) * TILE, (PAD + st.start.row) * TILE]] : [];
    return analyze(id, planet, cm, {
      windDir: 0,
      from: 'door',
      goal: gw ? 'fn' : 'door',
      goalFn,
      spots: spotsOf(id),
      waterTop: st.waterTop ?? null,
      waterTo: st.waterTo ?? null,
      links: st.links ? st.links.filter((l) => !drop.link || l.id !== drop.link) : null,
      solids: (st.solids ?? []).filter((b) => !drop.solid || b.id !== drop.solid),
      clears: st.clears ?? [],
      voids: st.voids ?? [],
      starts: [...starts, ...extra],
      noDoor: !!st.noDoor,
    });
  };
  const results = states.map((st) => run(st));
  // 間取りを作るときの確かめ用：DUMP_STATE=番号 で、その状態で行ける場所を、円の座標で出す（scripts/show-map.mjs と合わせて見る）。
  // DUMP_DROP=solid:b3 のように付けると、それを外したときの行ける場所
  if (process.env.DUMP_STATE !== undefined && (!process.env.DUMP_ID || process.env.DUMP_ID === id)) {
    const [kind, did] = (process.env.DUMP_DROP ?? ':').split(':');
    const r = process.env.DUMP_DROP ? run(states[Number(process.env.DUMP_STATE)], { [kind]: did }) : results[Number(process.env.DUMP_STATE)];
    const pts = (process.env.DUMP_TRAPPED ? r.trapped : r.nodeList).filter((p) => p[0] >= 0).map(([x, y]) => `${(x / TILE - PAD).toFixed(1)},${(y / TILE - PAD).toFixed(2)}`);
    console.log(pts.join(' '));
  }
  // 出発点から goal に行けること（行けないと次の状態へ進めない）。orb: true の状態では玉にも届くこと。
  // goal がない状態では、出発点から扉の前へ戻れること
  const fails = states.flatMap((st, i) => {
    const r = results[i];
    const out = [];
    if (st.goal && !st.expectNoGoal && !r.goalReached) out.push(`${st.label}：次へ進む所に行けない`);
    if (st.goal && st.expectNoGoal && r.goalReached) out.push(`${st.label}：行けてはいけない所（${st.goalLabel ?? '次へ進む所'}）に行ける`);
    // timed：時間の決まった足場（天王星の霧氷の枝。吹雪が終わってから3秒）。from の所から limit 秒のうちに goal に着けるか（expect）。
    //   from：{ col, row }（立っている所）か { float: { takeoff: { col0, col1, row }, zone: { col0, col1, row0, row1 } } }
    //   （takeoff に立って跳び、zone の中で凍って浮いた所から。凍った体は、吹雪が終わると溶けて落ちる）
    for (const tc of st.timed ?? []) {
      let starts = [];
      for (const f of tc.from) {
        if (f.float) {
          const tk = f.float.takeoff;
          const z = f.float.zone;
          const pts = r.arcPoints(
            (x, y) => y === (PAD + tk.row) * TILE && x >= (PAD + tk.col0) * TILE && x < (PAD + tk.col1 + 1) * TILE,
            { x0: (PAD + z.col0) * TILE, x1: (PAD + z.col1 + 1) * TILE, y0: (PAD + z.row0) * TILE, y1: (PAD + z.row1 + 1) * TILE },
          );
          tc.floatCount = pts.length;
          for (const [x, y] of pts) starts.push(...r.landFrom(x, y));
        } else starts.push({ x: (PAD + f.col) * TILE, y: (PAD + f.row) * TILE, t: 0 });
      }
      // 出発点（着いた所）も、行ける場所の地図に入れて調べ直す
      const r2 = run(st, {}, starts.map((q) => [q.x, q.y]));
      const got = r2.within(starts, tc.limit);
      const inGoal2 = (k) => {
        const q = r2.nodeMap.get(k);
        return q && q[1] === (PAD + tc.goal.row) * TILE && q[0] >= (PAD + tc.goal.col0) * TILE && q[0] < (PAD + tc.goal.col1 + 1) * TILE;
      };
      const ok = [...got.keys()].some(inGoal2);
      if (ok !== tc.expect) out.push(`${st.label}：${tc.label}（${tc.limit}秒で${tc.expect ? '届かない' : '届いてしまう'}${tc.floatCount !== undefined ? `。浮ける所 ${tc.floatCount}` : ''}）`);
    }
    if (st.orb && !r.orbReached) out.push(`${st.label}：玉に届かない`);
    if (st.noOrb && r.orbReached) out.push(`${st.label}：まだ玉に届いてはいけないのに、届く`);
    // unreachable：その状態では、立てるはずのない所（天王星：横たわる者の側から、崖の上の玉の側へ）。足の位置で調べる
    for (const ur of st.unreachable ?? []) {
      const inside = ([x, y]) => x >= 0 && x / TILE - PAD >= ur.col0 && x / TILE - PAD < ur.col1 + 1 && y / TILE - PAD >= ur.row0 && y / TILE - PAD <= ur.row1;
      const got = r.nodeList.filter(inside);
      if (got.length) out.push(`${st.label}：「${ur.label}」に行けてしまう（${got.length} か所。例 col ${(got[0][0] / TILE - PAD).toFixed(1)}, row ${(got[0][1] / TILE - PAD).toFixed(2)}）`);
    }
    if (!st.goal && !r.startCanReturn) out.push(`${st.label}：扉へ戻れない`);
    // enclosedScan（uranus-clip.md）：範囲の中の「立てる所」を全部出発点にして、ふつうに行ける所（この状態の扉・出発点から行ける所）へ
    // 戻れない所（閉じこめられる所。すり抜けて落ちたら出られない所）を探す
    if (st.enclosedScan) {
      const E = st.enclosedScan;
      const { data } = cm;
      const extra = (st.solids ?? []).map((b) => ({ c0: PAD + b.col0, c1: PAD + b.col1, r0: PAD + b.row0, r1: PAD + b.row1 }));
      const cleared = new Set((st.clears ?? []).map(([c, rr]) => `${PAD + c},${PAD + rr}`));
      const solid = (c, rr) => rr < 0 || rr >= data.length || c < 0 || c >= data[0].length || (data[rr][c] >= 0 && !cleared.has(`${c},${rr}`)) || extra.some((b) => c >= b.c0 && c <= b.c1 && rr >= b.r0 && rr <= b.r1);
      const R = data.length / 2;
      const seeds = [];
      for (let rr = E.row0; rr <= E.row1; rr++) {
        for (let c = E.col0; c <= E.col1; c++) {
          const gc = PAD + c;
          const gr = PAD + rr;
          if (Math.hypot(gc + 0.5 - R, gr - R) > R - 4) continue;
          // 落ちたら戻される所（voids：水・穴・クレバスの中）と、わざと閉じている所（E.ignore：逃走パートの棚の上など）は数えない
          const inRect = (v, a, b) => c >= v.col0 && c <= v.col1 && rr >= a && rr <= b;
          if ((st.voids ?? []).some((v) => inRect(v, v.row, v.rowEnd + 1)) || (E.ignore ?? []).some((v) => inRect(v, v.row0, v.row1))) continue;
          if (solid(gc, gr) && !solid(gc, gr - 1) && !solid(gc, gr - 2)) seeds.push([(gc + 0.5) * TILE, gr * TILE]);
        }
      }
      const normal = new Set(r.nodeMap.keys());
      const r3 = run(st, {}, seeds);
      // toGoal：ふつうに行ける所ではなく、goal（と alsoTo のどれも）へたどり着けること（深い層：どこからでも玉と出口へ）
      const at = (g) => (k, [x, y]) => y === (PAD + g.row) * TILE && x >= (PAD + g.col0) * TILE && x < (PAD + g.col1 + 1) * TILE;
      let ok;
      if (E.toGoal) {
        const sets = [st.goal, ...(E.alsoTo ?? [])].map((g) => r3.reach(at(g)));
        ok = new Set([...sets[0]].filter((k) => sets.every((S) => S.has(k))));
      } else ok = r3.reach((k) => normal.has(k));
      const stuck = seeds.filter(([x, y]) => {
        const k = r3.keyOf(x, y);
        return r3.nodeMap.has(k) && !ok.has(k);
      });
      st.enclosedCount = seeds.length;
      if (stuck.length) {
        const cells = [...new Set(stuck.map(([x, y]) => `(${Math.floor(x / TILE) - PAD}, ${y / TILE - PAD})`))];
        out.push(`${st.label}：閉じこめられる所 ${cells.length} か所（立てる所 ${seeds.length} のうち）：${cells.join(' ')}`);
      }
    }
    // needs：これを1つ外すと、玉に届かなくなる（expect: 'door' なら戻れない場所ができる、'goal' なら次へ進めなくなる）こと。
    // 外しても成り立つなら、飾りになっている
    for (const nd of st.needs ?? []) {
      const r2 = run(st, nd);
      const broken = nd.expect === 'door' ? r2.trapped.length > 0 || !r2.startCanReturn : nd.expect === 'goal' ? !r2.goalReached : !r2.orbReached;
      if (!broken) out.push(`${st.label}：「${nd.label}」がなくても${nd.expect === 'door' ? '戻れる' : nd.expect === 'goal' ? '次へ進める' : '玉に届く'}`);
    }
    return out;
  });
  const needText = states.flatMap((st) => (st.needs ?? []).map((nd) => nd.label));
  const urText = states.flatMap((st) => (st.unreachable ?? []).map((ur) => `${st.label}に${ur.label}`));
  const noGoalText = states.filter((st) => st.expectNoGoal).map((st) => st.label);
  const timedText = states.flatMap((st) => (st.timed ?? []).map((tc) => tc.label));
  const scanText = states.filter((st) => st.enclosedScan).map((st) => `${st.label}（立てる所 ${st.enclosedCount} か所を調べた）`);
  return {
    id,
    nodes: results.reduce((a, r) => a + r.nodes, 0),
    // 行けてはいけない所を確かめる状態（expectNoGoal）は、どこも goal に戻れないので、戻れない場所は数えない
    trapped: [...results.flatMap((r, i) => (states[i].expectNoGoal ? [] : r.trapped)), ...fails.map(() => [0, 0])],
    failText: fails,
    // 玉・アイテム・調べる物は、どれかの状態で届けばよい（土星は門を開けた後でないと台地へ行けない）
    orbReached: results.some((r) => r.orbReached),
    missed: results[0].missed.filter((label) => results.every((r) => r.missed.includes(label))),
    note:
      (fails.length ? `  NG: ${fails.join(' / ')}` : '') +
      '  ' +
      states.map((st, i) => `${st.label} ${results[i].nodes}${results[i].trapped.length ? `（戻れない ${results[i].trapped.length}）` : ''}`).join('・') +
      (needText.length ? `  1つ外すと行けなくなる（確かめた）：${needText.join('・')}` : '') +
      (urText.length ? `  入れない（確かめた）：${urText.join('・')}` : '') +
      (noGoalText.length ? `  先へ進めない（確かめた）：${noGoalText.join('・')}` : '') +
      (timedText.length ? `  時間つき（確かめた）：${timedText.join('・')}` : '') +
      (scanText.length ? `  閉じこめられる所はない（確かめた）：${scanText.join('・')}` : ''),
  };
}

// 仕掛けの置き場所の組み合わせを全部調べる（土星：谷の鉄球2つの置き場所 × 水位。stage.checkCombos）。
//   状態ごとに、部屋のあちこち（spec.starts）から出発して行ける場所を全部集め、
//   そのどこからでも「玉」と「扉の前」の両方へ行けるかを確かめる。行き方は、その状態のまま歩いて行くか、
//   仕掛けを動かして（spec.rules の actions）別の状態へ移り、移った先の着地点から行けるか。
//   「行ける」は全部の状態をまとめて、増えなくなるまでくり返して決める。
//   縄ばしご（下りている・いない）も状態に入れる。プレイヤーが梁か棚の上に立つと下りる（spec.rules の action）。
//   ladderOnBall：鉄球が棚（くぼみ・ふち）にあれば、縄ばしごはかならず下りている（ゲームと同じ）。
//   false にすると前の作り（プレイヤーが立ったときだけ下りる）を調べる。詰みが見つかることの確かめ用
function checkCombos(id, planet, cm, spec, { ladderOnBall = true } = {}) {
  const places = spec.places;
  // 2つの鉄球の置き場所（順番は区別しない）
  const pairs = [];
  for (let i = 0; i < places.length; i++)
    for (let j = i; j < places.length; j++) {
      if (i === j && spec.single.includes(places[i])) continue;
      const n = Object.fromEntries(places.map((p) => [p, 0]));
      n[places[i]] += 1;
      n[places[j]] += 1;
      pairs.push(n);
    }
  const onShelf = (n) => n['くぼみ'] > 0 || n['ふち'] > 0;
  const keyOfState = (n, high, ladder) =>
    places.flatMap((p) => Array(n[p]).fill(p)).join('・') + (high ? '／水位が高い' : '／水位が低い') + (ladder ? '／はしごあり' : '／はしごなし');
  const ladderAfter = (n, ladder) => ladder || (ladderOnBall && onShelf(n));
  const startsPx = spec.starts.map((st) => [(PAD + st.col) * TILE, (PAD + st.row) * TILE]);
  const states = new Map();
  for (const n of pairs)
    for (const high of [false, true])
      for (const ladder of [false, true]) {
      if (ladderAfter(n, ladder) !== ladder) continue; // 鉄球が棚にあるのに、はしごなし：ありえない（すぐ下りる）
      const r = spec.rules({ n, high, ladder });
      const res = analyze(id, planet, cm, {
        windDir: 0,
        from: 'door',
        goal: 'door',
        useItems: false,
        waterTop: r.waterTop,
        links: r.links,
        solids: r.solids,
        starts: startsPx,
        simStarts: true,
      });
      // 仕掛けを動かせる所：action.from のどれかの範囲に立っている
      const at = (rg, [x, y]) => y === (PAD + rg.row) * TILE && x >= (PAD + rg.col0) * TILE && x < (PAD + rg.col1 + 1) * TILE;
      const toKey = (a) => keyOfState(a.to.n, a.to.high, ladderAfter(a.to.n, a.to.ladder ?? ladder));
      states.set(keyOfState(n, high, ladder), { n, high, res, actions: r.actions.map((a) => ({ ...a, toKey: toKey(a) })), at });
      }
  const landKey = (st, label) => st.res.startKeys[spec.starts.findIndex((s) => s.label === label)];
  // goal：'orb' か 'door'。増えなくなるまで、状態ごとの「goal へ行ける場所」を広げる
  const solve = (goalPred) => {
    const good = new Map([...states.keys()].map((k) => [k, new Set()]));
    for (let changed = true; changed; ) {
      changed = false;
      for (const [k, st] of states) {
        const ok = (key, p) =>
          goalPred(st.res, key, p) ||
          st.actions.some((a) => a.from.some((rg) => st.at(rg, p)) && good.get(a.toKey)?.has(landKey(states.get(a.toKey), a.land)));
        const got = st.res.reach(ok);
        if (got.size !== good.get(k).size) {
          good.set(k, got);
          changed = true;
        }
      }
    }
    return good;
  };
  const toOrb = solve((res, key, p) => res.nearOrb(key, p));
  const toDoor = solve((res, key, p) => res.isDoor(key, p));
  const fails = [];
  let nodes = 0;
  for (const [k, st] of states) {
    nodes += st.res.nodes;
    const all = [...st.res.nodeMap.entries()].filter(([key]) => key !== 'EXIT');
    const noOrb = all.filter(([key]) => !toOrb.get(k).has(key));
    const noDoor = all.filter(([key]) => !toDoor.get(k).has(key));
    const where = (list) => {
      const [, [x, y]] = list[0];
      return `${list.length} か所。例 col ${(x / TILE - PAD).toFixed(1)}, row ${(y / TILE - PAD).toFixed(2)}`;
    };
    if (noOrb.length) fails.push(`${k}：玉へ行けない所がある（${where(noOrb)}）`);
    if (noDoor.length) fails.push(`${k}：扉へ戻れない所がある（${where(noDoor)}）`);
  }
  return { states: states.size, nodes, fails };
}

// 組み合わせの確かめの結果を、checkStates の結果に足す
function mergeCombos(r, c) {
  r.nodes += c.nodes;
  r.trapped.push(...c.fails.map(() => [0, 0]));
  r.note += `  鉄球2つの置き場所×水位×縄ばしご ${c.states} 通り：${c.fails.length ? 'NG: ' + c.fails.join(' / ') : 'どこからでも玉と扉へ行ける'}`;
}

// 拾うアイテム・調べる物・観測者・舞っているページの場所と、立っている足元 (x, y) から届くかの判定（ゲームと同じ範囲）
function spotsOf(id) {
  const st = STAGES[id] ?? {};
  const at = (c, r) => [(PAD + c) * TILE, (PAD + r) * TILE];
  const out = [];
  const touch = (label, c, r) => {
    const [px, py] = at(c, r);
    out.push({ label, test: (x, y) => Math.abs(x - px) < 14 && Math.abs(y - 14 - py) < 20 });
  };
  for (const it of st.items ?? []) touch(it.id, it.col, it.row);
  // 天王星のロープ（SnowMountain.actionNear と同じ範囲）
  (st.snow?.ropes ?? []).forEach((rp, i) => {
    const [px, py] = at(rp.col, rp.row);
    out.push({ label: `ロープ${i + 1}`, test: (x, y) => Math.abs(x - px - 6) < 24 && Math.abs(y - py) < 8 });
  });
  (st.pages ?? []).forEach((p, i) => touch(`ページ${i + 1}`, p.col, p.row));
  for (const n of st.notes ?? []) {
    const [px, py] = at(n.col, n.row);
    out.push({ label: n.clue ?? n.kind, test: (x, y) => Math.abs(x - px) < (n.rangeX ?? 26) && Math.abs(y - 14 - py) < (n.rangeY ?? 34) });
  }
  const ob = OBSERVERS[id];
  for (const [i, a] of (ob?.spots ?? (ob?.at ? [ob.at] : [])).entries()) {
    const [px, py] = at(a.col, a.row);
    const rx = id === 'uranus' ? 34 : 26;
    out.push({ label: `${ob.name}${ob.spots ? i + 1 : ''}`, test: (x, y) => Math.abs(x - px) < rx && Math.abs(y - py) < 34 });
  }
  return out;
}

// 水の中の部屋（海王星）：どこへでも泳げるので、ジャンプのシミュレーションはしない。
// かわりに、体（横1マス×縦2マス）が通れるすき間だけで、どこまでつながっているかを調べ、
// 道のりを泳ぐ時間（横の泳ぐ速さ 130px/秒 で概算）を出す。水の中は上下にも自由に動けるので、行けるなら帰れる（トラップの判定はいらない）
//
// ひびの岩（stage.platforms の breakable、stage.crackLevers）：レバーで砕ける岩を、状態ごとに調べる（DESIGN.md「海王星」）
//   探索      はじめ（全部ふさがっている）から、届いたレバーの岩を砕いていく。最後に玉に届くこと。
//             砕いていない岩が1つでもあると玉に届かないこと（＝ひびの岩を素通りできない）。
//             どのレバーも、1つ外すと（引けないことにすると）玉に届かなくなること。上の海流の帯の中からは、notFromBand のレバーを引けないこと
//   フィナーレ ひびの岩はもとに戻る。ボタン（触れるだけ）だけで、ボスの攻撃を当てなくても、紋章の格子の前まで行けること
//             攻撃でえぐるのは、1発では通れず、縦に2発重ねると通れること（gougeCells）
function checkSwim(id, cm) {
  const stage = STAGES[id];
  const { cols, rows, floorRow, pedestal } = cm;
  const groups = Object.fromEntries(Object.entries(cm.crackCells ?? {}).filter(([k]) => k !== 'lattice'));
  const levers = stage.crackLevers ?? [];
  const px = (c) => (c + 0.5) * TILE; // そのマスに立つ体の真ん中の x
  const feet = (r) => (r + 1) * TILE; // 足元の y
  const W = (col, row) => [(PAD + col) * TILE, (PAD + row) * TILE];
  const key = (c, r) => r * cols + c;
  const start = [2, floorRow - 1];
  // opened：砕いた岩のまとまり。extra：ほかに消えたマス（えぐれた所）
  const grid = (opened, extra = []) => {
    const data = cm.data.map((row) => row.slice());
    for (const g of opened) for (const [c, r] of groups[g] ?? []) data[r][c] = -1;
    for (const [c, r] of extra) data[r][c] = -1;
    return data;
  };
  const bfs = (data, from = [start]) => {
    const open = (c, r) => c >= 0 && r >= 1 && c < cols && r < rows && data[r][c] < 0 && data[r - 1][c] < 0;
    const dist = new Map(from.map((p) => [key(...p), 0]));
    const q = [...from];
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
    return dist;
  };
  const cells = (dist) => [...dist.keys()].map((k) => [k % cols, Math.floor(k / cols)]);
  const near = (dist, test) => cells(dist).filter(([c, r]) => test(px(c), feet(r)));
  const leverTest = (l) => {
    const [lx, ly] = W(l.col, l.row);
    return (x, y) => Math.abs(x - lx) < 20 && Math.abs(y - 14 - ly) < 34; // CrackedWalls.leverNear と同じ
  };
  const buttonTest = (l) => {
    const [bx, by0] = W(l.col, l.row);
    const by = by0 + (l.post ?? 1.6) * TILE - 5;
    return (x, y) => Math.abs(x - bx) < 22 && Math.abs(y - 13 - by) < 30; // CrackedWalls.update のボタンと同じ（体の真ん中）
  };
  // 玉に触れられるか（ゲームと同じ：体の真ん中（足元の14px上）から玉まで20px未満。玉は上下に4px揺れるので、そのぶん広めに）
  const orbX = (pedestal.col + 1) * TILE;
  const orbY = pedestal.row * TILE - 14;
  const orbIn = (dist) => cells(dist).some(([c, r]) => Math.hypot(px(c) - orbX, feet(r) - 14 - orbY) < 24);
  const sec = (tiles) => Math.round((tiles * TILE) / 130);

  // ひびの岩のない部屋
  if (!levers.length) {
    const dist = bfs(cm.data);
    const goal = dist.get(key(pedestal.col, pedestal.row - 1)) ?? dist.get(key(pedestal.col + 1, pedestal.row - 1));
    return { id, nodes: dist.size, trapped: [], orbReached: goal !== undefined, note: goal === undefined ? '' : `  泳いで台座まで約${sec(goal)}秒（いちばん近い道のり）` };
  }

  // 届いたレバー（ボタン）の岩を砕いていく。skip：引けないことにするレバー
  const chain = (test, skip = null) => {
    const opened = new Set();
    const order = [];
    const states = [];
    for (;;) {
      const dist = bfs(grid(opened));
      states.push({ opened: new Set(opened), dist });
      const l = levers.find((lv) => lv.id !== skip && !opened.has(lv.opens) && near(dist, test(lv)).length);
      if (!l) return { opened, order, states, dist };
      opened.add(l.opens);
      order.push(l.id);
    }
  };
  const fails = [];
  const ex = chain(leverTest);
  if (!orbIn(ex.dist)) fails.push(`探索：玉に届かない（引けたレバー：${ex.order.join('→') || 'なし'}）`);
  for (const g of Object.keys(groups)) {
    const rest = Object.keys(groups).filter((k) => k !== g);
    if (orbIn(bfs(grid(rest)))) fails.push(`探索：ひびの岩「${g}」を砕かなくても玉に届く`);
  }
  for (const l of levers) if (orbIn(chain(leverTest, l.id).dist)) fails.push(`探索：レバー「${l.id}」を引かなくても玉に届く`);
  // 上の海流の帯の中（右へ流れる帯）からは、notFromBand のレバーを引けない
  const bands = (stage.currents ?? []).filter((c) => c.dir > 0);
  for (const l of levers.filter((lv) => lv.notFromBand)) {
    const t = leverTest(l);
    const inBand = bands.some((b) => cells(ex.dist).some(([c, r]) => c >= PAD + b.colFrom && c <= PAD + b.colTo && r - 1 >= PAD + b.from && r <= PAD + b.to && t(px(c), feet(r))));
    if (inBand) fails.push(`探索：上の海流の帯の中から、レバー「${l.id}」を引けてしまう`);
  }
  // 息：レバーへの寄り道で、空気だまり（と扉の外）のない区間がいちばん長くなる所（引く前の空気だまり → レバー → 引いた後の空気だまり）
  const pockets = (stage.airPockets ?? []).map((a) => {
    const [ax, ay] = W(a.col, a.row);
    return (x, y) => Math.hypot(x - ax, y - 13 - ay) < a.r * TILE;
  });
  let longest = 0;
  let longestAt = '';
  ex.order.forEach((lid, i) => {
    const l = levers.find((lv) => lv.id === lid);
    const before = ex.states[i];
    const after = ex.states[i + 1];
    const at = near(before.dist, leverTest(l));
    const air = (dist) => [[start], ...pockets.map((pt) => near(dist, pt))].filter((a) => a.length);
    const d1 = Math.min(...air(before.dist).map((a) => bfs(grid(before.opened), a)).map((d) => Math.min(...at.map(([c, r]) => d.get(key(c, r)) ?? Infinity))));
    const fromLever = bfs(grid(after.opened), at);
    const d2 = Math.min(...air(after.dist).map((a) => Math.min(...a.map(([c, r]) => fromLever.get(key(c, r)) ?? Infinity))));
    const t = sec(d1 + d2);
    if (t > longest) {
      longest = t;
      longestAt = lid;
    }
  });

  // フィナーレ：ひびの岩はもとに戻る。ボタンだけで紋章の格子の前まで
  const emblem = (stage.notes ?? []).find((n) => n.kind === 'emblem');
  const [ex0, ey0] = W(emblem.col, emblem.row);
  const atEmblem = (x, y) => Math.abs(x - ex0) < emblem.rangeX && Math.abs(y - 14 - ey0) < emblem.rangeY;
  const fin = chain(buttonTest);
  if (!near(fin.dist, atEmblem).length) fails.push(`フィナーレ：ボタンだけで紋章の前まで行けない（押せたボタン：${fin.order.join('→') || 'なし'}）`);
  if (near(bfs(grid([])), atEmblem).length) fails.push('フィナーレ：ひびの岩を砕かなくても紋章の前まで行ける');
  // フィナーレの道のり：扉の前 → 要るボタン → 紋章の前。いちばん近い道のりを、泳ぐ速さ（130px/秒）で割った秒数（上下左右だけで数えるので、少し長め）
  const finRoute = (() => {
    let from = [start];
    let total = 0;
    const legs = [];
    const best = (d, targets) => targets.reduce((b, [c, r]) => (d.has(key(c, r)) && (!b || d.get(key(c, r)) < b[0]) ? [d.get(key(c, r)), c, r] : b), null);
    let k = 0;
    for (; k < fin.order.length && !near(fin.states[k].dist, atEmblem).length; k++) {
      const l = levers.find((lv) => lv.id === fin.order[k]);
      const b = best(bfs(grid(fin.states[k].opened), from), near(fin.states[k].dist, buttonTest(l)));
      if (!b) return null;
      total += b[0];
      legs.push(`${l.id}まで${sec(b[0])}秒`);
      from = [[b[1], b[2]]];
    }
    const b = best(bfs(grid(fin.states[k].opened), from), near(fin.states[k].dist, atEmblem));
    if (!b) return null;
    total += b[0];
    legs.push(`紋章まで${sec(b[0])}秒`);
    // 息（neptune-fix.md 3-3）：迷わず進んで（いちばん近い道のり。空気だまりに寄らない）、格子の前でボスの一撃（約1秒。待つあいだは息が減らない）を
    // 受けて格子を抜けたときの、息の残り。3割を切ったら NG（息で死ぬのは迷ったときだけにする）
    const left = (stage.breath ?? 60) - sec(total) - 1;
    if (left < (stage.breath ?? 60) * 0.3) fails.push(`フィナーレ：迷わず進んでも、格子を抜けたとき息が${left}秒（3割の${Math.ceil((stage.breath ?? 60) * 0.3)}秒より少ない）`);
    return `フィナーレの道のり 約${sec(total)}秒（${legs.join('・')}）・格子を抜けたときの息 約${left}秒／${stage.breath ?? 60}秒`;
  })();
  // 玉座の間の入り口（stage.bossStop）：紋章の前でプレイヤーがいる高さ（体の真ん中）は、すべて入り口のすき間と格子の高さの中
  // （プレイヤーの高さへの叩きつけが、すき間を通って格子に当たる）。すき間の岩はふさがっていて、すき間の外の高さは岩で止まる
  const bs = stage.bossStop;
  if (bs) {
    const lat = cm.crackCells?.lattice ?? [];
    const latRows = lat.map(([, r]) => r);
    const rowsAt = [...new Set(near(fin.dist, atEmblem).map(([, r]) => Math.floor((feet(r) - 13) / TILE)))];
    const c0 = PAD + bs.col;
    const gapOpen = [];
    for (let r = PAD + bs.gapFrom - 6; r <= PAD + bs.gapTo + 6; r++) if (cm.data[r][c0] < 0) gapOpen.push(r - PAD); // すき間のまわりだけ見る
    if (gapOpen.length && (Math.min(...gapOpen) < bs.gapFrom || Math.max(...gapOpen) > bs.gapTo)) fails.push(`フィナーレ：入り口の岩のすき間が bossStop と合わない（row ${Math.min(...gapOpen)}〜${Math.max(...gapOpen)}）`);
    if (!gapOpen.length) fails.push('フィナーレ：入り口の岩にすき間がない');
    // 実際に開いているすき間の行（グリッド）と、格子の行の両方に入っていること
    const bad = rowsAt.filter((r) => !gapOpen.includes(r - PAD) || r < Math.min(...latRows) || r > Math.max(...latRows));
    if (bad.length) fails.push(`フィナーレ：紋章の前の高さ（row ${bad.map((r) => r - PAD).join(',')}）が、入り口のすき間か格子から外れている`);
    // その高さでは、門から格子まで横一直線に水だけ（叩きつけが途中の岩で止まらない）
    const latC = Math.min(...lat.map(([c]) => c));
    const blocked = rowsAt.filter((r) => {
      for (let c = c0 + 2; c < latC; c++) if (cm.data[r][c] >= 0) return true;
      return false;
    });
    if (blocked.length) fails.push(`フィナーレ：門から格子までのあいだに岩がある（row ${blocked.map((r) => r - PAD).join(',')}）`);
  }
  // 攻撃でえぐる：壁1のまんなかの高さに、左から1発 → 通れない。その1つ下にもう1発 → 通れる
  let gougeText = '';
  const g1 = groups[levers[0]?.opens];
  if (g1 && levers[1]) {
    const c0 = Math.min(...g1.map(([c]) => c));
    const rs = g1.map(([, r]) => r);
    const rm = Math.floor((Math.min(...rs) + Math.max(...rs)) / 2);
    const beyond = leverTest(levers[1]);
    const isCr = (removed) => (c, r) => g1.some(([a, b]) => a === c && b === r) && !removed.some(([a, b]) => a === c && b === r);
    const hit1 = gougeCells(isCr([]), c0, rm, 1);
    const firstC = (removed, r) => Math.min(...g1.filter(([a, b]) => b === r && isCr(removed)(a, b)).map(([a]) => a));
    const hit2 = gougeCells(isCr(hit1), firstC(hit1, rm + 1), rm + 1, 1);
    const one = near(bfs(grid([], hit1)), beyond).length > 0;
    const two = near(bfs(grid([], [...hit1, ...hit2])), beyond).length > 0;
    if (one) fails.push('フィナーレ：壁を1発えぐっただけで通れてしまう');
    if (!two) fails.push('フィナーレ：壁を縦に2発えぐっても通れない');
    gougeText = `・えぐる 1発 ${one ? '通れる' : '通れない'}／縦に2発 ${two ? '通れる' : '通れない'}`;
  }

  // 玉座の間の真ん中（DESIGN.md「海王星」）：奥の玉座（throneX）・柱の列（center）・祭壇（altar の左右の端の真ん中）・
  // いちばん上の段（steps の row が floor の段の左右の端の真ん中）が、同じ列にそろっている
  const th = stage.throneHall;
  if (th) {
    const mid = ([a, b]) => (a + b + 1) / 2;
    const top = th.steps.find(([, , r]) => r === th.floor);
    const centers = { 玉座: th.throneX, 柱の列: th.center, 祭壇: mid([th.altar.col0, th.altar.col1]), いちばん上の段: top ? mid(top) : null };
    const off = Object.entries(centers).filter(([, v]) => Math.abs(v - th.throneX) > 0.01);
    if (off.length) fails.push(`玉座の間の真ん中がそろっていない（${Object.entries(centers).map(([k, v]) => `${k} ${v}`).join('・')}）`);
  }

  // 調べる物・観測者は、どれかの状態で届けばよい
  const all = [...ex.states, ...fin.states].flatMap((st) => cells(st.dist));
  const missed = spotsOf(id)
    .filter((sp) => !all.some(([c, r]) => sp.test(px(c), feet(r))))
    .map((sp) => sp.label);
  const orbDist = ex.dist.get(key(pedestal.col, pedestal.row - 1)) ?? ex.dist.get(key(pedestal.col + 1, pedestal.row - 1));
  return {
    id,
    nodes: ex.dist.size,
    trapped: fails.map(() => [0, 0]),
    orbReached: orbIn(ex.dist),
    missed,
    note:
      (fails.length ? `  NG: ${fails.join(' / ')}` : '') +
      `  レバー ${ex.order.join('→')}・フィナーレのボタン ${fin.order.join('→')}${gougeText}` +
      (finRoute ? `・${finRoute}` : '') +
      (orbDist !== undefined ? `・空気だまりのない区間 いちばん長いのは${longestAt}への寄り道で約${longest}秒` : ''),
  };
}

// 逃走パート：ひびの岩を消し、崩れた岩の階段を足したマップで、扉の前から棚の左端（穴）まで行けるか
// 逃走パートの部屋で、溶岩が満ちきったときの高さ（グリッドの行）。PlanetStageScene の setupEscapeRoom と同じ
//   ふつう：扉の前の床のすぐ下。縦の部屋（天王星）：stage.escapeLava.maxRow
function escapeLavaRow(cm, stage) {
  if (cm.topDoor) return PAD + (stage.escapeLava?.maxRow ?? 40);
  return cm.floorRow + 10 / TILE;
}
// 逃走パートで、部屋に入ったときに変わっている所（天王星：雪庇はもうない・つららが倒れて、崖へ登る坂になっている）
function escapeExtras(stage) {
  const sn = stage.snow;
  if (!sn) return { clear: [], fill: [] };
  const clear = [];
  const fill = [];
  if (sn.cornice) for (let c = sn.cornice.col0; c <= sn.cornice.col1; c++) clear.push([PAD + c, PAD + sn.cornice.row]);
  for (const [c, r] of sn.slope ?? []) fill.push([PAD + c, PAD + r]);
  return { clear, fill };
}

function checkEscapeClimb(id) {
  const planet = PLANETS[id];
  const stage = STAGES[id];
  const cm = buildCircleMap(planet, stage);
  const climb = escapeClimb(cm, stage, planet);
  if (!climb) return null;
  const data = cm.data.map((row) => row.slice());
  const ex = escapeExtras(stage);
  for (const [c, r] of [...climb.clear, ...ex.clear]) data[r][c] = -1;
  for (const [c, r] of [...climb.fill, ...ex.fill]) data[r][c] = 8;
  const goalY = climb.shelfRow * TILE;
  const goalX = (climb.shelfCol + (climb.shelfW ?? 3)) * TILE; // 棚の上に立てたら（棚の左端の穴へ入る）
  // goal 'fn'：棚（か入り口）へたどり着ける場所を集める。たどり着けない場所のうち、溶岩が満ちきる高さより上にあるものは詰み
  // （溶岩より下の場所は、溶岩に触れると部屋の入り口へ戻されるので詰みにならない）
  const r = analyze(id, planet, { ...cm, data }, { windDir: 0, from: 'door', goal: 'fn', useItems: false, deadBelowY: escapeLavaRow(cm, stage) * TILE, goalFn: (x, y) => y === goalY && x < goalX });
  const lavaY = escapeLavaRow(cm, stage) * TILE;
  const stuck = r.trapped.filter(([, y]) => y <= lavaY);
  const below = r.trapped.length - stuck.length;
  return { ok: r.goalReached && stuck.length === 0, reached: r.goalReached, stuck, below, step: climb.step };
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PLANETS);
let failed = false;
for (const id of ids) {
  const t = performance.now();
  const r = checkPlanet(id);
  const ms = Math.round(performance.now() - t);
  const ok = r.trapped.length === 0 && r.orbReached && !(r.missed ?? []).length;
  if (!ok) failed = true;
  // （trapped の [0, 0] は、状態ごとの確かめ（土星・海王星）の NG の数。中身は note に出る）
  const realTrapped = r.trapped.filter(([x, y]) => x || y);
  const trappedText = realTrapped.length
    ? `  抜け出せない場所 ${realTrapped.length} か所: ` +
      realTrapped
        .slice(0, 5)
        .map(([x, y]) => `(col ${(x / TILE).toFixed(1)}, row ${y / TILE})`)
        .join(' ')
    : '';
  console.log(
    `${ok ? 'OK  ' : 'NG  '}${PLANETS[id].name.padEnd(4, '　')} 到達できる足場 ${String(r.nodes).padStart(5)}  玉 ${r.orbReached ? '取れる' : '届かない'}  (${ms}ms)${trappedText}${r.note ?? ''}${(r.missed ?? []).length ? '  届かない場所: ' + r.missed.join('・') : ''}`,
  );
}
console.log('');
for (const id of ids) {
  const r = checkEscapeClimb(id);
  if (!r) continue;
  if (!r.ok) failed = true;
  const stuckText = r.stuck.length
    ? `  棚へ戻れない場所 ${r.stuck.length} か所: ` + r.stuck.slice(0, 5).map(([x, y]) => `(col ${(x / TILE - PAD).toFixed(1)}, row ${y / TILE - PAD})`).join(' ')
    : '';
  const belowText = r.below ? `（溶岩の下で戻れない場所 ${r.below} か所。溶岩で入り口へ戻される）` : '';
  console.log(`${r.ok ? 'OK  ' : 'NG  '}${PLANETS[id].name.padEnd(4, '　')} 逃走：崩れた岩の階段（${r.step}行ずつ）で棚の奥の穴まで ${r.reached ? '行ける' : '行けない'}、どこからでも棚へ戻れる${stuckText}${belowText}`);
}
// メモの種類（DESIGN.md「メモの種類」）：CLUES のメモは、かならず謎（riddle）か仕掛け（mechanism）のどちらかに決めてある
console.log('');
const noKind = Object.keys(CLUES).filter((k) => !['riddle', 'mechanism'].includes(CLUE_KIND[k]));
const noClue = Object.entries(STAGES).flatMap(([sid, st]) => (st?.notes ?? []).filter((n) => n.clue && !CLUES[n.clue]).map((n) => `${sid}:${n.clue}`));
if (noKind.length || noClue.length) {
  failed = true;
  if (noKind.length) console.log(`NG  メモの種類が決まっていない：${noKind.join('・')}（config/clues.js の CLUE_KIND に足す）`);
  if (noClue.length) console.log(`NG  文面のないメモ：${noClue.join('・')}`);
} else {
  const n = (k) => Object.values(CLUE_KIND).filter((v) => v === k).length;
  console.log(`OK  メモの種類：謎のヒント ${n('riddle')}・仕掛けのヒント ${n('mechanism')}（すべて決まっている）`);
}
// ボス戦への入り口（DESIGN.md「石碑」）：玉が8個そろったら、枠を何回回しても・どの部屋から戻っても・どの順で入っても、
// 赤い部屋の石碑で「これ何点？」に答えられる（正解でボス戦）。7個以下では答えられない。逃走パートでは出ない
{
  const bad = [];
  const placeAll = (orbs) => Object.fromEntries(Object.entries(orbs).map(([k, v]) => [k, v === 'carried' ? 'placed' : v]));
  for (let rev = 0; rev <= 16; rev++) {
    for (let start = 0; start < 8; start++) {
      for (const how of ['carried', 'placed', 'mixed']) {
        // 出発（「最初の部屋に入る」か「途中の部屋に戻る」）→ rev 回「回す」→ 赤い部屋へ戻る
        let st = { phase: 'explore', ringOffset: start, revolutions: 0, lastRoom: roomAt(start) };
        st.orbs = Object.fromEntries(PLANET_ORDER.map((id, i) => [id, how === 'mixed' ? (i % 2 ? 'carried' : 'placed') : how]));
        for (let k = 0; k < rev; k++) st = { ...st, ringOffset: (st.ringOffset + 1) % 8, revolutions: st.revolutions + 1, lastRoom: roomAt((st.ringOffset + 1) % 8) };
        const hasCarried = how !== 'placed';
        if (hasCarried && !autoSocket(st)) bad.push(`回転${rev}・出発${RING[(start + 7) % 8]}・${how}：石碑に近づいても玉がはまらない`);
        const after = hasCarried ? { ...st, orbs: placeAll(st.orbs) } : st;
        if (!riddleReady(after)) bad.push(`回転${rev}・出発${RING[(start + 7) % 8]}・${how}：「これ何点？」に答えられない`);
        if (riddleReady({ ...after, phase: 'escape' })) bad.push(`回転${rev}：逃走パートで答えられてしまう`);
      }
    }
  }
  const seven = Object.fromEntries(PLANET_ORDER.slice(0, 7).map((id) => [id, 'placed']));
  if (riddleReady({ phase: 'explore', orbs: seven }) || autoSocket({ phase: 'explore', orbs: { ...seven, neptune: undefined } })) bad.push('7個で答えられてしまう');
  if (bad.length) {
    failed = true;
    console.log(`NG  ボス戦への入り口：${bad.slice(0, 5).join(' / ')}${bad.length > 5 ? ` ほか${bad.length - 5}件` : ''}`);
  } else {
    console.log('OK  ボス戦への入り口：玉が8個そろえば、回転数（0〜16回）・出発した部屋・持ち方に関係なく、石碑で答えられる');
  }
}
// 部屋の空気（quality2.md）：粒・魚・泡は合わせて PARTICLE_CAP まで（重くしない）
for (const [id, cfg] of Object.entries(ATMOSPHERE)) {
  const n = particleCount(cfg);
  if (n > PARTICLE_CAP) {
    failed = true;
    console.log(`NG  ${id} の部屋の空気：粒・魚・泡が ${n}（${PARTICLE_CAP} まで）`);
  } else console.log(`OK  ${id} の部屋の空気：粒・魚・泡は合わせて ${n}（${PARTICLE_CAP} まで）`);
}
// quality3.md：深海の部屋以外の部屋の空気（RoomAmbience）。天王星は深い層（ATMOSPHERE）と合わせて数える
for (const [id, cfg] of Object.entries(AMBIENCE)) {
  // 上昇気流の竜巻（mars-tornado.md）の砂と風の線も、同じ部屋の粒として数える
  const n = ambienceCount(cfg) + (ATMOSPHERE[id] ? particleCount(ATMOSPHERE[id]) : 0) + tornadoCount(STAGES[id]?.updrafts?.length ?? 0);
  if (n > PARTICLE_CAP) {
    failed = true;
    console.log(`NG  ${id} の部屋の空気（quality3）：粒・生き物が ${n}（${PARTICLE_CAP} まで）`);
  } else console.log(`OK  ${id} の部屋の空気（quality3）：粒・生き物は合わせて ${n}（${PARTICLE_CAP} まで）`);
}
if (failed) {
  console.error('\nマップの確認に失敗しました。');
  process.exit(1);
}
console.log('\nすべての部屋で、玉まで行けて、どこからでもエレベーターに戻れます。');
