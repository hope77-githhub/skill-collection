// 무엇을 어디에 놓을지 계산한다. 그리는 일은 하지 않아서 브라우저 없이 시험할 수 있다 (tests/layout.test.mjs).
// 길이 단위는 3D 공간의 칸(카트리지 폭이 1.34)이고, y 는 위로 갈수록 커진다. 게임 화면 안의 지도만 화면 점 단위다.

export const CART = { w: 1.34, h: 1.7, d: .26, dx: 1.58, dy: 1.96 };
export const CARD = { w: 2.06, h: .6, d: .1, dx: 2.24, dy: .76 };
/** 게임기: bw, bh 몸통, sw, sh 액정, sx, sy 액정 자리, W, H 액정의 점 개수 */
export const WIDE = { tall: false, bw: 13.6, bh: 5.73, sw: 8.7, sh: 4.9, sx: 0, sy: 0, W: 1280, H: 720 };
export const TALL = { tall: true, bw: 5.4, bh: 9.3, sw: 4.5, sh: 5.25, sx: 0, sy: 1.25, W: 720, H: 840 };
/** 가로 게임기의 액정이 작게 보이는 창에서는 점을 줄여 글자를 크게 쓴다. px 는 액정이 보이는 폭 */
export const wideFor = (px) => (px > 640 ? WIDE : px > 440 ? { ...WIDE, W: 960, H: 540 } : { ...WIDE, W: 768, H: 432 });

const spread = (n, cols, dx, dy, x0, y0) => Array.from({ length: n }, (_, i) => { const row = Math.floor(i / cols), last = Math.ceil(n / cols) - 1, cnt = row === last ? n - last * cols : cols; return { row, col: i % cols, x: x0 + (i % cols - (cnt - 1) / 2) * dx, y: y0 - row * dy }; });

/** 첫 화면: 위에 카트리지, 아래에 창 너비를 채운 게임기. 게임기는 아래쪽이 창 밖으로 나가도 되고, 카트리지를 꽂으면 카메라가 내려가 전부 보인다.
    room 은 빈자리의 크기(화면 점), cover 는 그 아래쪽에서 입력칸이 덮는 높이. 모두 놓으면 너무 작아지는 낮은 창에서는 한 줄로 놓고 옆으로 민다(swipe) */
export function homeLayout({ carts, pins }, { w, h, cover = 0 }, S) {
  const side = w < 600 ? 8 : 14, cw = Math.min(w - side * 2, h * (S.tall ? .95 : 2.6)), ch = cw * S.bh / S.bw, gap = .3, most = 100, wide = w - side * 2, pinRows = (u) => (pins ? Math.ceil(pins / Math.max(1, Math.floor(wide / u / CARD.dx))) : 0), pinH = (u) => (pins ? pinRows(u) * CARD.dy + .12 : 0);
  const fit = (r, f) => { const cols = Math.ceil(carts / r); let u = Math.min(most, wide / (cols * CART.dx)); for (let i = 0; i < 4; i++) u = Math.min(u, (h - f * ch) / (r * CART.dy + gap + pinH(u))); return { r, f, cols, u }; };
  const tries = []; for (const f of [1, .9, .8, .7, .6, .5, .42, .34]) for (let r = 1; r <= Math.min(carts, 8); r++) tries.push(fit(r, f));
  const top = Math.max(...tries.map((t) => t.u)); let best = tries.filter((t) => t.u >= top * .93).sort((a, b) => b.f - a.f || b.u - a.u)[0], swipe = 0; const line = best.u * CART.w < 62;
  if (line) { const u = Math.min(most, (h - .34 * ch) / (CART.dy + gap + (pins ? CARD.dy + .12 : 0))); best = { r: 1, cols: carts, u }; swipe = Math.max(0, (Math.max(carts * CART.dx, pins * CARD.dx) + .2 - w / u) / 2); }
  // 한 줄로 밀 때는 카트리지와 카드가 왼쪽 끝에서 나란히 시작한다
  const left = (n, dx) => (swipe ? (n * dx - Math.max(carts * CART.dx, pins * CARD.dx)) / 2 : 0), { r, u, cols } = best, W = w / u, H = h / u, s = cw / u / S.bw, pr = line ? Math.min(pins, 1) : pinRows(u), ph = pr ? pr * CARD.dy + .12 : 0, used = r * CART.dy + gap + ph + S.bh * s, y0 = -Math.max(0, (H - used) / 2);
  const y1 = y0 - r * CART.dy - .08, con = { x: 0, y: y1 - ph - (gap - .08) - S.bh / 2 * s, s }, lcd = con.y + (S.sy + S.sh / 2) * s, free = Math.min(1, Math.max(.08, (lcd + H - cover / u) / (S.sh * s))), per = line && pins ? pins : Math.max(1, Math.floor(wide / u / CARD.dx));
  return { cols, rows: r, unit: u, con, swipe, free, cells: spread(carts, cols, CART.dx, CART.dy, left(carts, CART.dx), y0 - CART.dy / 2), cards: spread(pins, per, CARD.dx, CARD.dy, left(pins, CARD.dx), y1 - CARD.dy / 2), view: { x: 0, y: -H / 2, w: W, h: H, scroll: false } };
}

/** 모든 스킬: 묶음 이름 아래에 작은 카드를 줄 맞춰 놓는다. counts 는 묶음마다 든 개수 */
export function everyLayout(counts, room) {
  const cols = Math.max(2, Math.min(8, Math.floor(room.w / 168))), w = cols * CARD.dx + .3, cards = [], heads = []; let y = -.2;
  counts.forEach((n, g) => { heads.push({ x: -w / 2 + .15 + (CARD.dx - CARD.w) / 2, y: y - .28 }); y -= .62; for (let i = 0; i < n; i++) cards.push({ group: g, col: i % cols, x: (i % cols - (cols - 1) / 2) * CARD.dx, y: y - Math.floor(i / cols) * CARD.dy - CARD.dy / 2 }); y -= Math.ceil(n / cols) * CARD.dy + .34; });
  return { cols, cards, heads, view: { x: 0, y: y / 2, w, h: -y, scroll: true } };
}

/** 게임 화면 위쪽 이름 줄과 아래쪽 단추 안내 줄의 높이 */
export const HEAD = 56, FOOT = 60;
/** 모음집 화면에서 고른 스킬의 설명에 따로 내주는 높이. 넓은 액정은 단추 안내의 왼쪽이 비어 있어서 거기에 적으므로 0 이다 */
export const noteRoom = ({ W, H, tall }) => (tall ? 84 : W >= 1200 ? 0 : H >= 500 ? 70 : 40);
/** 게임 화면 속 지도: 스테이지를 뱀처럼 이어진 길에 놓는다. 넘치면 h 가 화면보다 커지고 걸어가면 따라 움직인다 */
export function mapLayout(n, { W, H, tall }) {
  const top = HEAD + 8, low = FOOT + noteRoom({ W, H, tall }), cols = tall ? (n < 4 ? 1 : n < 10 ? 2 : 3) : n < 4 ? n : n < 10 ? 3 : n <= 16 || W < 1200 ? 4 : 5, rows = Math.ceil(n / cols), cx = (W - 48) / cols, least = tall ? 168 : 146, room = H - top - low - 12, cy = Math.max(least, Math.min(room / rows, 240)), all = Math.max(H, top + rows * cy + low + 12), y0 = top + (all - top - low - 12 - rows * cy) / 2;
  const tw = Math.min(cx - 28, 300), th = Math.min(84, cy - 66);
  return { cols, rows, h: all, tw, th, tiles: Array.from({ length: n }, (_, i) => { const row = Math.floor(i / cols), k = i % cols, col = row % 2 ? cols - 1 - k : k; return { row, col, x: 24 + (col + .5) * cx, y: y0 + row * cy + cy - th / 2 - 12 }; }) };
}

/** 스테이지 속 발판: 일하는 순서가 왼쪽 아래에서 오른쪽 위로 올라간다 */
export function stepLayout(n, { W, H, tall }) {
  if (tall) { const pw = Math.min(W * .58, 420), ph = 92, gap = Math.min(140, (H - 340) / Math.max(n - 1, 1)); return { pw, ph, at: Array.from({ length: n }, (_, i) => ({ x: n === 1 ? W / 2 : W * (i % 2 ? .66 : .34), y: H - 212 - i * gap })) }; }
  const pw = Math.min((W - 40) / n - 16, 260), ph = 96, low = H - (H < 500 ? 196 : 240), rise = n > 1 ? Math.min(74, (low - HEAD - 62) / (n - 1)) : 0;
  return { pw, ph, at: Array.from({ length: n }, (_, i) => ({ x: 20 + (i + .5) * (W - 40) / n, y: low - i * rise })) };
}

/** 지금 것에서 화살표 방향으로 가장 가까운 것. 없으면 null */
export function nextItem(list, now, dir) {
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[dir] ?? [0, 0]; let best = null, least = Infinity;
  for (const o of list) { if (o === now) continue; const ax = o.x - now.x, ay = o.y - now.y, along = ax * dx + ay * dy, side = Math.abs(ax * dy) + Math.abs(ay * dx); if (along < .05) continue; const far = along + side * 2.6; if (far < least) { least = far; best = o; } }
  return best;
}
