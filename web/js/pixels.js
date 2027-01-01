// 게임 화면과 카트리지에 쓰는 도트 그림. 모두 글자로 적은 그림이라 이미지 파일이 없다.
import { seeded, tone } from './forms.js';

export const NAVY = '#1b1f3f', WHITE = '#ffffff', CORAL = '#ef3b36';
const BASE = { k: NAVY, w: '#ffffff', s: '#cfd3e6', p: '#ff9db0', r: CORAL, y: '#ffd34d', t: '#8a5a3c', u: '#6d4430', o: '#f2a33a', e: '#8f96ad', f: '#b6bccd', h: '#6b728c' };
const SPR = {
  cat: ['..kk........kk..', '.kwwk......kwwk.', '.kwpwk....kwpwk.', '.kwwwwkkkkwwwwk.', '.kwwwwwwwwwwwsk.', '.kwwkwwwwwwkwsk.', '.kwwkwwwwwwkwsk.', '.kwpwwwkkwwwpsk.', '..kwwwwwwwwwsk..', '...krrrrrrrrk...', '..kwwwryrwwwsk..', '..kwwwwwwwwwsk..', '..kwwwwwwwwssk..'],
  flag: ['krrrrr..', 'krrrrrrr', 'krrrrr..', 'krrr....', 'k.......', 'k.......', 'k.......', 'k.......', 'k.......', 'k.......', 'k.......'],
  lock: ['..kkk..', '.k...k.', '.k...k.', 'kkkkkkk', 'kyyyyyk', 'kyykyyk', 'kyykyyk', 'kyyyyyk', 'kkkkkkk'],
  heart: ['.kk.kk.', 'krrkrrk', 'krrrrrk', '.krrrk.', '..krk..', '...k...'],
};
const FEET = [['..kwwk....kwsk..', '...kk......kk...'], ['..kwwk....kkk...', '...kk...........'], ['...kkk....kwsk..', '...........kk...']];
const store = new Map();
/** 글자 그림을 한 번만 그려 두고 나눠 쓴다 */
function sprite(rows, colors, id) { if (store.has(id)) return store.get(id); const c = document.createElement('canvas'); c.width = Math.max(...rows.map((r) => r.length)); c.height = rows.length; const g = c.getContext('2d'); rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') { g.fillStyle = colors[ch] ?? BASE[ch] ?? NAVY; g.fillRect(i, j, 1, 1); } })); store.set(id, c); return c; }
/** 이름이 붙은 그림. (x, y) 는 아래쪽 가운데 */
export function stamp(g, name, x, y, k = 1, line = NAVY) { const c = sprite(SPR[name], { k: line }, name + line); g.drawImage(c, Math.round(x - c.width * k / 2), Math.round(y - c.height * k), c.width * k, c.height * k); }
/** 고양이. 발이 (x, y)에 닿는다. step 이 바뀌면 발을 바꾼다 */
export function cat(g, x, y, { step = 0, left = false, k = 1, blink = false } = {}) {
  const f = step ? 1 + step % 2 : 0, rows = [...SPR.cat, ...FEET[f]]; if (blink) { rows[5] = '.kwwwwwwwwwwwsk.'; rows[6] = '.kwkkwwwwwkkwsk.'; }
  const c = sprite(rows, {}, `cat${f}${blink}`); g.save(); g.translate(Math.round(x), Math.round(y)); if (left) g.scale(-1, 1); g.drawImage(c, -8 * k, -15 * k, 16 * k, 15 * k); g.restore();
}
/** 이름으로 만드는 도트 친구. 같은 이름은 늘 같은 모습이다. px 는 점 하나의 크기 */
export function buddy(g, x, y, px, seed, color) {
  const r = seeded(`${seed}!`), pick = (n) => Math.floor(r() * n), on = {}, put = (i, j, v = 1) => { on[`${i},${j}`] = v; on[`${-i - 1},${j}`] = v; }, SH = [[3, 4, 5, 5, 5, 4], [2, 3, 4, 5, 6, 6], [5, 5, 5, 5, 5, 5], [4, 6, 6, 6, 5, 3], [3, 4, 4, 3, 5, 5], [5, 6, 6, 4, 3, 3]][pick(6)], ear = pick(6), leg = pick(4), arm = pick(3), eye = pick(4);
  const line = NAVY, lit = tone(color, .14, 1.05), deep = tone(color, -.13, 1.05), spot = tone(color, .24);
  SH.forEach((w, j) => { for (let i = 0; i < w; i++) put(i, j + 2); });
  if (ear === 0) { put(SH[0] - 1, 1); put(SH[0] - 1, 0); } else if (ear === 1) { put(0, 1); put(0, 0, 2); } else if (ear === 2) { for (const k of [0, 1]) put(SH[0] - 1 - k, 1); put(SH[0], 0); } else if (ear === 3) { put(SH[0], 1); put(SH[0], 2); put(SH[0] + 1, 1); } else if (ear === 4) { put(1, 1); put(2, 0); put(3, 0, 2); }
  if (arm) { const w = SH[3]; put(w, 5); put(w + 1, arm === 1 ? 4 : 6); }
  if (leg === 0) { put(1, 8); put(2, 8); put(1, 9); put(2, 9); } else if (leg === 1) { put(0, 8); put(SH[5] - 1, 8); put(SH[5] - 1, 9); put(0, 9); } else if (leg === 2) { put(2, 8); put(3, 9); put(2, 9); } else for (let i = 0; i < SH[5]; i += 2) { put(i, 8); if (i % 4) put(i, 9); }
  const has = (i, j) => on[`${i},${j}`], dot = (i, j, c) => { g.fillStyle = c; g.fillRect(x + i * px, y + (j - 10) * px, px + .6, px + .6); }; // 조금 겹쳐야 점 사이에 줄이 비치지 않는다
  for (let j = -1; j < 11; j++) for (let i = -9; i < 9; i++) { const a = has(i, j); if (a) dot(i, j, a === 2 || (j > 5 && j < 8 && Math.abs(i + .5) < 2) ? spot : !has(i - 1, j) || !has(i, j - 1) ? lit : !has(i + 1, j) || j > 7 ? deep : color); else if (has(i - 1, j) || has(i + 1, j) || has(i, j - 1) || has(i, j + 1)) dot(i, j, line); }
  const W = '#ffffff';
  if (eye === 0) for (const i of [-3, 2]) { dot(i, 4, line); dot(i, 3, line); } else if (eye === 1) { for (const i of [-2, -1, 0, 1]) for (const j of [3, 4]) dot(i, j, W); dot(0, 4, line); dot(-1, 4, line); } else if (eye === 2) for (const i of [-3, 1]) { for (const k of [0, 1]) for (const j of [3, 4]) dot(i + k, j, W); dot(i + (i < 0 ? 1 : 0), 4, line); } else for (const i of [-3, 1]) { dot(i, 4, line); dot(i + 1, 4, line); }
  if (eye === 1) { dot(-1, 6, line); dot(0, 6, line); } else { dot(-1, 5, line); dot(0, 5, line); }
}
