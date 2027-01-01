// 어느 판에 어떤 키를 어디에 놓을지만 계산하는 파일. 화면도 three.js 도 모른다.
// 단위는 화면 픽셀이고 판의 왼쪽 위가 (0, 0) 이다. 키의 x, z 는 키 한가운데, w, d 는 키가 차지하는 칸의 크기다.

const PAD = 15;                       // 키보드 테두리 두께
const HEAD = 37, LINE = 11;           // 묶음 이름 줄의 높이와 글자 자리. 키가 솟아 있어서 아래쪽은 키에 가려지므로 글자를 위로 붙인다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const isNarrow = (view) => view.w < 620;

/** n개를 한 줄에 많아야 cols개씩 나눈다. 남는 칸이 없도록 줄마다 개수를 고르게 하고, 모자란 줄은 키가 넓어진다. */
export function rowsOf(n, cols) {
  const rows = Math.ceil(n / cols), base = Math.floor(n / rows), more = n % rows;
  return Array.from({ length: rows }, (_, r) => base + (r < more ? 1 : 0));
}

/** 폭 W 를 꽉 채우는 키 줄들. 다음 줄이 시작할 높이를 돌려준다. */
function fillRows(keys, items, { x = 0, z, W, cols, d }) {
  let at = 0;
  for (const n of rowsOf(items.length, cols)) {
    const w = W / n;
    for (let k = 0; k < n; k++) keys.push({ ...items[at++], x: x + (k + .5) * w, z: z + d / 2, w, d });
    z += d;
  }
  return z;
}

/** 칸 크기가 모두 같은 격자 */
function grid(keys, items, { x = 0, z, cols, w, d }) {
  items.forEach((it, k) => keys.push({ ...it, x: x + (k % cols + .5) * w, z: z + (Math.floor(k / cols) + .5) * d, w, d }));
  return z + Math.ceil(items.length / cols) * d;
}

const finish = (board) => ({ signs: [], wells: [], ...board, W: board.W + PAD * 2, D: board.D + PAD * 2, pad: PAD });

/** 1단계. 맨 윗줄은 내 자리, 가운데는 묶음, 맨 아래 긴 키는 모든 스킬 */
export function homeBoard({ groups, mine, total }, view) {
  const narrow = isNarrow(view), many = groups.length > 8, W = Math.min(view.w - PAD * 2, 1180), keys = [], wells = [], signs = [];
  const cols = narrow ? 2 : many ? (W > 900 ? 5 : 4) : W > 760 ? 4 : 3, rows = rowsOf(groups.length, cols).length;
  const head = HEAD + 7, fn = 62, space = narrow ? 56 : 60, gap = 16, fnCols = narrow ? 2 : W > 900 ? 6 : 4;
  const fnRows = Math.max(1, Math.ceil(mine.length / fnCols));
  const d = clamp((view.h - PAD * 2 - head - fn * fnRows - gap - space) / rows, narrow ? 94 : many ? 96 : 118, narrow ? 132 : 196);

  signs.push({ text: '내 자리', sub: mine.length ? '자주 쓰는 스킬' : '', x: 4, z: LINE, size: 15 });
  wells.push({ x: 0, z: head, w: W, d: fn * fnRows });
  if (mine.length) grid(keys, mine, { z: head, cols: fnCols, w: W / fnCols, d: fn });
  else signs.push({ text: '비어 있어요.', sub: narrow ? '스킬을 열고 내 자리에 놓아 보세요.' : '스킬을 열고 ‘내 자리에 놓기’를 누르면 여기서 바로 열 수 있어요.', x: 14, z: head + fn / 2, size: narrow ? 13 : 15, on: 'well' });
  let z = head + fn * fnRows + gap;
  const top = z;
  z = fillRows(keys, groups, { z, W, cols, d });
  keys.push({ ...total, x: W / 2, z: z + space / 2, w: W, d: space });
  z += space;
  wells.push({ x: 0, z: top, w: W, d: z - top });
  return finish({ keys, wells, signs, W, D: z, tilt: narrow ? 1.34 : 1.1 });
}

/** 2단계. 묶음 하나를 펼친 판. 키마다 이름과 한 줄 설명을 적을 만큼 크게 만든다. */
export function groupBoard({ have, rest }, view) {
  const narrow = isNarrow(view), max = view.w - PAD * 2, n = Math.max(have.length, rest.length);
  const most = narrow ? 2 : clamp(Math.floor(max / 222), 2, 6), cols = clamp(n, narrow ? 2 : Math.min(3, most), most);
  const w = Math.min(max / cols, 300), W = w * cols, d = narrow ? 164 : 154, keys = [], wells = [], signs = [];
  let z = 0;
  for (const [text, items] of [['설치한 스킬', have], ['설치 전', rest]]) {
    if (!items.length) continue;
    if (z) z += 14;
    signs.push({ text, sub: `${items.length}개`, x: 4, z: z + LINE, size: 15 });
    z += HEAD;
    const end = grid(keys, items, { z, cols, w, d });
    wells.push({ x: 0, z, w: W, d: end - z, tint: true });
    z = end;
  }
  return finish({ keys, wells, signs, W, D: z, tilt: narrow ? 1.38 : 1.3 });
}

/** 폭이 L칸인 줄기 M개에 묶음을 쌓는다. 한 줄이 안 되는 작은 묶음은 옆으로 나란히 붙인다. */
function stack(groups, L, M, c) {
  const shelves = [], small = [];
  for (const g of groups) {
    const n = g.items.length;
    if (n >= L) { shelves.push({ parts: [{ g, x: 0, cols: L }], rows: Math.ceil(n / L) }); continue; }
    const need = Math.min(L, Math.max(n, 2)), home = small.find((s) => s.used + need <= L);      // 키가 하나여도 묶음 이름이 들어갈 두 칸은 준다
    if (home) { home.parts.push({ g, x: home.used, cols: need }); home.used += need; } else { const s = { parts: [{ g, x: 0, cols: need }], rows: 1, used: need }; small.push(s); shelves.push(s); }
  }
  const lanes = Array.from({ length: M }, () => ({ z: 0, shelves: [] }));
  for (const s of shelves.sort((a, b) => b.rows - a.rows)) {
    const lane = lanes.reduce((a, b) => (b.z < a.z - 1e-6 ? b : a));
    s.z = lane.z; lane.shelves.push(s); lane.z += c.head + s.rows * c.d + c.gap;
  }
  return { lanes, L, M, W: M * L * c.w + (M - 1) * c.lane, D: Math.max(...lanes.map((l) => l.z)) - c.gap };
}

/** 모든 키 판. 화면 비율에 맞춰 이름이 가장 크게 보이는 배치를 고른다. 좁은 화면에서는 이름이 읽히는 폭을 지키고 아래로 길어진다. */
export function everyBoard(groups, view) {
  const narrow = isNarrow(view), unit = { w: 1, d: narrow ? .46 : .5, head: .25, gap: .08, lane: .16 }, least = 138, good = 156, most = 186;       // 파일명과 한국어 이름, 두 줄이 읽히는 크기
  let best = null;
  for (let M = 1; M <= 6; M++) for (let L = 2; L <= 14; L++) {
    const p = stack(groups, L, M, unit), px = Math.min((view.w - PAD * 2) / p.W, most);
    if (px < least) continue;
    const tall = (view.h - PAD * 2) / p.D, fit = Math.min(px, tall);
    const score = fit >= least ? 1000 + fit : 500 - Math.abs(px - good) * 4 - (p.D * px) / 100;       // 한 화면에 들어가면 글자가 큰 쪽, 아니면 알맞은 크기에서 짧은 쪽
    if (!best || score > best.score) best = { ...p, score, px: fit >= least ? fit : px };
  }
  best ??= { ...stack(groups, 2, 1, unit), px: (view.w - PAD * 2) / 2 };
  const u = best.px, keys = [], wells = [], signs = [];
  best.lanes.forEach((lane, m) => {
    const x0 = m * (best.L * unit.w + unit.lane) * u;
    for (const s of lane.shelves) for (const { g, x, cols } of s.parts) {
      const left = x0 + x * unit.w * u, top = s.z * u, head = unit.head * u;
      signs.push({ text: g.name, sub: String(g.items.length), x: left + 3, z: top + LINE, size: 14.5, max: cols * unit.w * u - 6 });
      wells.push({ x: left, z: top + head, w: cols * unit.w * u, d: s.rows * unit.d * u });
      grid(keys, g.items, { x: left, z: top + head, cols, w: unit.w * u, d: unit.d * u });
    }
  });
  return finish({ keys, wells, signs, W: best.W * u, D: best.D * u, tilt: narrow ? 1.38 : 1.3 });
}

/** 3단계. 스킬 하나의 조작판. 큰 키가 스킬이고, 가운데 줄을 누르면 아래 줄과 설명 창이 바뀐다. */
export function skillBoard({ hero, parts, extras }, view) {
  const narrow = isNarrow(view), W = Math.min(view.w - PAD * 2, 860), H = Math.min(view.h - PAD * 2, 600), keys = [], wells = [];
  const gap = narrow ? 6 : 14, d1 = clamp(H * .42, 84, 230), d2 = clamp(H * .22, 46, 104), d3 = clamp(H - d1 - d2 - gap * 2, 58, 150);
  keys.push({ ...hero, x: W / 2, z: d1 / 2, w: W, d: d1 });
  fillRows(keys, parts, { z: d1 + gap, W, cols: 4, d: d2 });
  const z = d1 + d2 + gap * 2;
  if (extras.length > 1) fillRows(keys, extras, { z, W, cols: 5, d: d3 }); else grid(keys, extras, { z, cols: 1, w: W * (narrow ? 1 : .6), d: d3 });
  wells.push({ x: 0, z: 0, w: W, d: d1, tint: true }, { x: 0, z: d1 + gap, w: W, d: d2 }, { x: 0, z, w: W, d: d3 });
  return finish({ keys, wells, W, D: z + d3, tilt: narrow ? 1.34 : 1.16 });
}

/** 화살표를 눌렀을 때 그 방향에서 가장 가까운 키 */
export function nextKey(keys, from, dir) {
  const [dx, dz] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[dir];
  let best = null, least = Infinity;
  for (const k of keys) {
    if (k === from) continue;
    const x = k.x - from.x, z = k.z - from.z, ahead = x * dx + z * dz, side = Math.abs(x * dz) + Math.abs(z * dx);
    if (ahead < (dx ? from.w : from.d) * .3) continue;
    const far = ahead + side * (dx ? 6 : 2);                 // 옆으로 갈 때는 같은 줄을 지키고, 위아래는 가까운 줄부터
    if (far < least) { least = far; best = k; }
  }
  return best;
}
