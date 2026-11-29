import { jumpHeight } from '../config/planets.js';

// 円形タイルマップの生成。
// 中心からの距離が半径より外 → 暗黒の固体タイル、境界 → 惑星の色の枠、内側 → 空間。
// 内壁の下半分がそのまま床になる。
//
// 外側の暗黒は枠のまわり PAD タイル分だけ実体を作り、それより外は null（空）にする。
// 木星（702タイル）でも Tile オブジェクトが数千個で済む。そこから先は背景の黒が「暗黒」。

export const T = {
  EMPTY: -1,
  DARK: 0,
  FRAME_A: 1,
  FRAME_B: 2,
  METAL: 3,
  WOOD: 4,
  FABRIC: 5,
  SHELF: 6,
  TV: 7,
  STONE: 8,
  PEDESTAL: 9,
  CRACKED: 10, // ひびの入った岩（探索中はふさがっている。逃走パートで崩れる上ルートの伏線）
  MIRROR: 11, // 鏡の床（金星の鏡ゾーン。操作が反転する範囲を見て分かるように）
  REDSPOT: 12, // 大赤斑（木星）：触れると回転しながら弾き飛ばされる床
  RING: 13, // 土星の輪（横から見た細い帯）。上に立つと動く歩道のように運ばれる
  ICE: 14, // メタンの氷の床（天王星）：滑る。止まりたい所で止まれない
  THRONE: 15, // 海竜の玉座（海王星）：深い青黒の、つるりと光る黒い石。壊せない（ひびは入っていない）
  LATTICE: 16, // 祭壇の紋章をふさぐ石の格子（海王星）。探索では壊せない。フィナーレでボスの叩きつけだけが砕く
  RUIN: 17, // 沈んだ遺跡の石（海王星の参道と玉座の間の床・門・梁）。触れるものなので、明るく少し暖かい色
  STATUE: 18, // 参道の石像と崩れた柱（海王星）：足場にも盾にもなる。フィナーレでは攻撃とボスの体で砕ける（ruin は砕けない）
  SNOW: 19, // 雪の床（天王星）：ふつうに歩ける。凍った体も氷塊も滑らない
  THIN_ICE: 20, // 薄氷（天王星）：歩くと割れて下の水に落ちる。凍った体と氷塊は割れずに滑って渡れる
  CORNICE: 21, // 雪庇（天王星）：乗ると1秒で崩れる（区間4の棚）。平地の右の端の雪庇は、雪崩の場面で崩れる
};
export const TILE_NAMES = { wood: T.WOOD, fabric: T.FABRIC, shelf: T.SHELF, tv: T.TV, stone: T.STONE, metal: T.METAL, cracked: T.CRACKED, mirror: T.MIRROR, redspot: T.REDSPOT, ring: T.RING, ice: T.ICE, throne: T.THRONE, lattice: T.LATTICE, ruin: T.RUIN, statue: T.STATUE, snow: T.SNOW, thinice: T.THIN_ICE, cornice: T.CORNICE };

export const PAD = 3; // 枠の外の暗黒の厚み（エレベーターまでの通路の長さにもなる）
const FRAME_THICKNESS = 1.5;
export const DOOR_ROWS = 4; // 扉の高さ（タイル）

function frameTile(planet, c, r, angle) {
  switch (planet.style) {
    case 'stripes':
      return Math.floor(r / (planet.stripe || 6)) % 2 ? T.FRAME_B : T.FRAME_A;
    case 'patches': {
      const v = Math.sin(angle * 5) + Math.sin(angle * 9 + 1.3) + 0.5 * Math.sin(angle * 17 + 0.5);
      return v > 0.35 ? T.FRAME_B : T.FRAME_A;
    }
    default:
      return (c * 7 + r * 13) % 5 === 0 ? T.FRAME_B : T.FRAME_A;
  }
}

/**
 * @param planet config/planets.js の惑星
 * @param stage  stages/*.js のデータ（なければ汎用の足場を置く）
 * 座標はすべて「円の左上 = (0,0)」のタイル座標で、ここで PAD を足す。
 */
export function buildCircleMap(planet, stage = null) {
  const D = planet.diameterTiles;
  const R = D / 2;
  const cols = D + PAD * 2;
  const rows = cols;
  const cx = PAD + R;
  const cy = PAD + R;
  const inner2 = (R - FRAME_THICKNESS) ** 2;
  const R2 = R * R;
  const outer2 = (R + PAD) ** 2;

  const grid = new Int8Array(cols * rows).fill(T.EMPTY);
  const interior = new Uint8Array(cols * rows);
  const idx = (c, r) => r * cols + c;

  for (let r = 0; r < rows; r++) {
    const dy = r + 0.5 - cy;
    for (let c = 0; c < cols; c++) {
      const dx = c + 0.5 - cx;
      const d2 = dx * dx + dy * dy;
      const i = idx(c, r);
      // ちょうど境界上のマスは枠にする（直径が奇数の円で、床と天井に1マスのくぼみができないように）
      if (d2 < inner2 - 1e-9) interior[i] = 1;
      else if (d2 <= R2) grid[i] = frameTile(planet, c, r, Math.atan2(dy, dx));
      else if (d2 <= outer2) grid[i] = T.DARK;
    }
  }

  const isEmpty = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && grid[idx(c, r)] === T.EMPTY;
  const set = (c, r, t) => {
    if (c >= 0 && r >= 0 && c < cols && r < rows) grid[idx(c, r)] = t;
  };
  // 指定の列で、row から下に最初の固体タイルの行
  const floorBelow = (c, row) => {
    let r = row;
    while (r < rows && isEmpty(c, r)) r++;
    return r;
  };

  // --- エレベーターの扉：円の左端（中心の少し下）の内壁に通路をあける ---
  // 天王星（stage.doorSide === 'top'）だけは、画面が90°傾いたあとの縦のステージなので、扉は円のてっぺん。
  // 真ん中の4列に、上から内側まで縦の穴をあける（プレイヤーはここから落ちて入り、登ってここから出る）
  const floorRow = Math.floor(cy) + 2;
  let topDoor = null;
  if (stage?.doorSide === 'top') {
    const c0 = Math.floor(cx) - 2;
    let interiorTop = 0;
    for (let c = c0; c < c0 + 4; c++) {
      let r = 0;
      for (; r < rows && !interior[idx(c, r)]; r++) set(c, r, T.EMPTY);
      interiorTop = Math.max(interiorTop, r);
    }
    topDoor = { col0: c0, col1: c0 + 3, interiorTop }; // グリッド座標。interiorTop より上が穴
  } else {
    for (let r = floorRow - DOOR_ROWS; r < floorRow; r++) {
      for (let c = 0; c < cols && !interior[idx(c, r)]; c++) set(c, r, T.EMPTY);
    }
  }

  // --- 足場 ---
  let ledgeEnd; // 扉の前の床（円の座標で何列目まで）
  const darkCells = []; // 暗くなると見えなくなる足場のマス（グリッド座標）
  // 砕けるひびの岩（海王星の壁のすき間・玉座の足元：platforms の breakable）と、玉座の格子。{ id: [[c, r]] }（グリッド座標）
  const crackCells = {};
  // --- 地面（木星・土星のような巨大な部屋用）：stage.terrain の折れ線に沿って、厚みのある地面を作る ---
  // 地面より下は実体を作らない（届かない空洞。見た目は RoomFeatures が塗る）。
  // 各列は、両隣の地面のうち深いほうまで埋めて、段差の下にすき間ができないようにする。
  const terrainSurface = new Int16Array(cols).fill(-1); // 列ごとの地面の上面の行（グリッド座標）
  const tr = stage?.terrain;
  if (tr) {
    const pts = tr.points;
    for (let k = 0; k < pts.length - 1; k++) {
      const [c0, r0] = pts[k];
      const [c1, r1] = pts[k + 1];
      for (let c = c0; c <= c1; c++) terrainSurface[PAD + c] = PAD + Math.round(r0 + ((r1 - r0) * (c - c0)) / Math.max(1, c1 - c0));
    }
    const [lastC, lastR] = pts[pts.length - 1];
    for (let c = PAD + lastC + 1; c < cols; c++) terrainSurface[c] = PAD + lastR; // 右の内壁まで伸ばす
    const thick = tr.thickness ?? 4;
    const tile = TILE_NAMES[tr.tile] ?? T.STONE;
    for (let c = 0; c < cols; c++) {
      const top = terrainSurface[c];
      if (top < 0) continue;
      const deep = Math.max(top, terrainSurface[c - 1] ?? -1, terrainSurface[c + 1] ?? -1) + thick;
      for (let r = top; r < deep && r < rows; r++) if (interior[idx(c, r)] && isEmpty(c, r)) set(c, r, tile);
    }
    // 大赤斑：その範囲の地面のいちばん上を赤い渦の床にする
    if (stage.redSpot) {
      for (let c = PAD + stage.redSpot.from; c <= PAD + stage.redSpot.to; c++) set(c, terrainSurface[c], T.REDSPOT);
    }
    // 坂の歩道（土星）：その範囲の地面のいちばん上を輪のタイル（動く歩道）にする
    if (stage.ringSurface) {
      for (let c = PAD + stage.ringSurface.from; c <= PAD + stage.ringSurface.to; c++) set(c, terrainSurface[c], T.RING);
    }
  }

  if (stage) {
    ledgeEnd = PAD + stage.ledgeLength - 1;
    for (const p of stage.platforms) {
      const tile = TILE_NAMES[p.tile] ?? T.STONE;
      const c0 = PAD + p.col;
      const r0 = PAD + p.row;
      const put = (c, r) => {
        set(c, r, tile);
        if (p.hideInDark) darkCells.push([c, r]);
        if (p.breakable) (crackCells[p.breakable] ??= []).push([c, r]);
      };
      for (let c = c0; c < c0 + p.w; c++) {
        if (p.toFloor) {
          for (let r = r0; r < rows && isEmpty(c, r); r++) put(c, r);
        } else if (p.toCeiling) {
          for (let r = r0; r >= 0 && isEmpty(c, r); r--) put(c, r);
        } else {
          for (let r = r0; r < r0 + (p.h || 1); r++) if (isEmpty(c, r)) put(c, r);
        }
      }
    }
  } else {
    // 汎用：扉の前から橋を伸ばし、床の傾きがゆるくなる位置からジグザグの足場で床まで降りる。
    // （帰り道を必ず作るため。各惑星の中身ができたら stages/*.js に置き換える）
    const stairCol = PAD + Math.max(6, Math.ceil(R * (1 - Math.SQRT1_2)));
    ledgeEnd = stairCol - 1;
    const step = Math.max(2, Math.min(4, Math.floor((jumpHeight(planet.gravity) * 0.6) / 16)));
    const lanes = [stairCol + 1, stairCol + 7];
    // 足場を置く前に各レーンの床の高さを測っておく（置いた足場を床と見なさないように）
    const laneFloor = lanes.map((c0) => Math.min(floorBelow(c0, floorRow + 1), floorBelow(c0 + 3, floorRow + 1)));
    for (let k = 1; ; k++) {
      const lane = (k - 1) % 2;
      const c0 = lanes[lane];
      const row = floorRow + k * step;
      if (row >= laneFloor[lane] - 1) break;
      for (let c = c0; c < c0 + 4; c++) if (isEmpty(c, row)) set(c, row, T.STONE);
    }
  }
  if (!topDoor) for (let c = 0; c <= ledgeEnd; c++) set(c, floorRow, T.METAL); // 扉の前の床（上に扉がある天王星にはない）

  // --- 右端の台座（惑星の玉を置く） ---
  // 床の傾きが約1/2の所（重い木星でも段差を登れる）。高さは手前（左）の床から2段。
  // 台座の土台は右の内壁まで埋めて、壁との間に抜け出せないすき間を作らない。
  // stage.pedestal に row があれば、その高さに浮いた台座（2マス×1段）を置く。
  const ped = stage?.pedestal;
  const pedCol = PAD + (ped?.col ?? D - Math.ceil(R * (1 - 0.447)));
  let pedTop;
  if (ped?.row !== undefined) {
    pedTop = PAD + ped.row;
    set(pedCol, pedTop, T.PEDESTAL);
    set(pedCol + 1, pedTop, T.PEDESTAL);
  } else {
    pedTop = floorBelow(pedCol - 1, Math.floor(cy)) - 2;
    for (let c = pedCol; c < pedCol + 4; c++) {
      for (let r = pedTop; r < rows && isEmpty(c, r); r++) set(c, r, T.PEDESTAL);
    }
  }
  const pedestal = { col: pedCol, row: pedTop }; // 台座の左上（グリッド座標）

  // --- 鏡ゾーン：範囲の中の、下半分の枠（床と壁）を鏡の床にする ---
  const mz = stage?.mirrorZone;
  if (mz) {
    for (let c = PAD + mz.from; c <= PAD + mz.to; c++) {
      for (let r = Math.ceil(cy); r < rows; r++) {
        const v = grid[idx(c, r)];
        if (v === T.FRAME_A || v === T.FRAME_B) grid[idx(c, r)] = T.MIRROR;
      }
    }
  }

  // Phaser の tilemap 用に2次元配列へ
  const data = new Array(rows);
  for (let r = 0; r < rows; r++) data[r] = Array.from(grid.subarray(r * cols, (r + 1) * cols));

  return { data, cols, rows, cx, cy, R, floorRow, ledgeEnd, pedestal, darkCells, terrainSurface, topDoor, crackCells };
}

/**
 * 逃走パート：扉の上の「ひびの岩でふさいだ棚」（上ルートの伏線）が崩れたあとの形。
 * ひびの岩（T.CRACKED）をすべて消し、崩れた岩が、扉の前の床から棚までの足場になる。
 *   - 棚の右端（ひびの岩があった列）に岩が1つ残り、棚が1マス伸びる
 *   - その右に、崩れた岩の薄い足場を2本のレーンに交互に置き、step 行ずつ下がっていく（いちばん上は棚の step 行下まで、最大3行下）。
 *     レーンは「棚のすぐ右の3マス」と「そこから2マスあけた3マス」（薄い足場へ下から跳ぶ所は、横に2マスあける）
 *   - step はその星のジャンプで届く高さ（(ジャンプの高さ − 14px) ÷ 16 の切り捨て、1〜4行）
 *   - 扉の前の床（ledgeEnd の次）から足場の下まで、床（橋）を伸ばす
 *   - stage.escapeClimb で上書きできる（天王星：{ floorRow, fill }。fill：崩れた岩が残る所を長方形で
 *     [{ col0, col1, row0, row1 }]（円の座標）。fill があるときは、上の階段と橋は作らない）
 * 棚の左端（壁）に穴があり、そこから殻の中のトンネル（回し車）へ入る。
 * 戻り値：{ clear: [[c, r]], fill: [[c, r]], shelfCol, shelfW, shelfRow, step }（グリッド座標）。ひびの岩がない部屋は null
 */
export function escapeClimb(cm, stage, planet) {
  // （海王星の砕けるひびの岩（breakable）は上ルートの伏線ではないので数えない。海王星は逃走パートの通り道ではない）
  const cr = stage?.platforms?.find((p) => p.tile === 'cracked' && !p.breakable);
  if (!cr) return null;
  const shelf = stage.platforms.find((p) => p.tile !== 'cracked' && p.row === cr.row && p.col + p.w === cr.col);
  const { data } = cm;
  const S = PAD + cr.row;
  const c = PAD + cr.col;
  const ec = stage.escapeClimb ?? {};
  const F = ec.floorRow !== undefined ? PAD + ec.floorRow : cm.floorRow;
  const step = ec.step ?? Math.max(1, Math.min(4, Math.floor((jumpHeight(planet.gravity) - 14) / 16)));
  const clear = [];
  for (let r = 0; r < data.length; r++) for (let cc = 0; cc < data[r].length; cc++) if (data[r][cc] === T.CRACKED) clear.push([cc, r]);
  const cleared = new Set(clear.map(([x, y]) => x + ',' + y));
  const empty = (x, y) => y >= 0 && y < data.length && (data[y][x] < 0 || cleared.has(x + ',' + y));
  const fill = [];
  const seen = new Set();
  const put = (x, y) => {
    const k = x + ',' + y;
    if (!seen.has(k) && empty(x, y)) {
      seen.add(k);
      fill.push([x, y]);
    }
  };
  if (ec.fill) {
    for (const f of ec.fill) for (let y = f.row0; y <= f.row1; y++) for (let x = f.col0; x <= f.col1; x++) put(PAD + x, PAD + y);
  } else {
    put(c, S); // 棚の右端に残った岩
    const lanes = [c + 1, c + 6];
    let k = 0;
    for (let row = S + Math.min(step, 3); row < F; row += step, k++) {
      for (let x = lanes[k % 2]; x < lanes[k % 2] + 3; x++) put(x, row);
    }
    const from = ec.floorRow !== undefined ? c : cm.ledgeEnd + 1;
    const to = ec.bridgeTo !== undefined ? PAD + ec.bridgeTo : c + 10;
    for (let x = from; x <= to; x++) put(x, F);
  }
  return { clear, fill, shelfCol: PAD + (shelf?.col ?? cr.col - 1), shelfW: shelf?.w ?? 1, shelfRow: S, step };
}

// 海王星のフィナーレ：ボスの攻撃が、ひびの岩に当たったとき（src/objects/CrackedWalls.js。到達チェックでも使う）
const GOUGE_DEPTH = 3; // えぐれる深さ（マス。壁の厚みぶん）

// 攻撃が岩に当たったとき、えぐれるマス目（[c, r]）。円形（半径約2.5マス）にえぐれる。盾は使うほど壊れる：
//   当たった高さの1マスは、当たった所から攻撃の向き（dir：右へ 1、左へ -1）へ GOUGE_DEPTH マスまで（壁の厚みぶん。貫通する）
//   その上と下の1マスは、手前に残っている岩から2マス。上と下の2マス目は、手前に残っている岩の1マス
// だから1発では高さ1マスの穴（プレイヤーは通れない）。2発を縦に重ねると高さ3マスになって通れる
export function gougeCells(isCracked, c, r, dir) {
  const out = [];
  for (let k = 0; k < GOUGE_DEPTH; k++) if (isCracked(c + dir * k, r)) out.push([c + dir * k, r]);
  for (const [rr, n] of [[r - 1, 2], [r + 1, 2], [r - 2, 1], [r + 2, 1]]) {
    let got = 0;
    for (let k = 0; k < GOUGE_DEPTH + 2 && got < n; k++) {
      if (isCracked(c + dir * k, rr)) {
        out.push([c + dir * k, rr]);
        got += 1;
      }
    }
  }
  return out;
}
