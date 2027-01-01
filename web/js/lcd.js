// 게임 화면(액정). 이 사이트에서 가장 눈에 띄는 곳이다. 고른 카트리지의 색이 화면을 가득 채우고, 누를 수 있는 것만 하얀 칸으로 놓인다.
// 장면 하나는 { draw(g), spots } 로 되어 있다. spots 는 화면 속에서 누를 수 있는 곳이고, 길이 단위는 액정의 점이다.
import { THREE, fit, flow, mix, paint, round, tone, write } from './forms.js';
import { buddy, cat, stamp } from './pixels.js';
import { FOOT, HEAD, mapLayout, noteRoom, stepLayout } from './layout.js';
import { fieldOf } from './palette.js';

const P = 4, RED = '#e4002b';          // P 는 도트 그림의 점 하나가 차지하는 액정 점의 수

export class Lcd {
  /** sharp 는 글자를 얼마나 촘촘하게 쓸지. 도트 그림이 어긋나지 않게 0.25 단위로 준다 */
  constructor(size, dark, sharp = 1) {
    Object.assign(this, { W: size.W, H: size.H, tall: size.tall, dark: !!dark }); this.tex = paint(size.W, size.H, null, sharp, false); this.now = null;
    this.look = { on: { value: 0 }, map: { value: this.tex }, box: { value: new THREE.Vector4(size.sx, 0, size.sw, size.sh) } };
  }
  /** 장면을 그린다. mask 는 동그랗게 닫히고 열리는 정도(0 닫힘, 1 열림), at 은 그 가운데, slide 는 옆으로 밀린 만큼 */
  draw(scene, { mask = 1, at, slide = 0, with: other } = {}) {
    const g = this.tex.ctx, { W, H } = this, one = (s, dx) => { g.save(); g.translate(Math.round(dx), 0); g.imageSmoothingEnabled = false; s.draw(g); g.restore(); };
    this.now = scene; if (slide && other) { one(other, -slide * W); one(scene, (slide > 0 ? 1 - slide : -1 - slide) * W); } else one(scene, 0);
    if (mask < 1) { g.fillStyle = '#0b0b0d'; g.beginPath(); g.rect(0, 0, W, H); g.arc(at?.x ?? W / 2, at?.y ?? H / 2, Math.hypot(W, H) * .62 * mask * mask, 0, 7); g.fill('evenodd'); }
    this.tex.needsUpdate = true;
  }
}

/** 도트 그림을 액정 점 P 개 크기로 그린다 */
const dots = (g, fn) => { g.save(); g.scale(P, P); g.imageSmoothingEnabled = false; fn(g); g.restore(); };
const fill = (g, L, c) => { g.fillStyle = c; g.fillRect(0, 0, L.W, L.H); };
/** 누를 수 있는 칸. 고른 것에는 바깥에 굵은 선을 두르고, edge 가 있으면 왼쪽 끝에 그 색을 댄다 */
function tile(g, x, y, w, h, color, { on, edge, r = 14 } = {}) {
  g.fillStyle = '#00000026'; round(g, x, y + 5, w, h, r); g.fill(); g.fillStyle = color; round(g, x, y, w, h, r); g.fill();
  if (edge) { g.save(); round(g, x, y, w, h, r); g.clip(); g.fillStyle = edge; g.fillRect(x, y, 14, h); g.restore(); }
  if (on) { g.strokeStyle = on; g.lineWidth = 6; round(g, x - 9, y - 9, w + 18, h + 18, r + 9); g.stroke(); }
}
/** 글자가 든 단추. key 는 같은 일을 하는 게임기 단추의 이름 */
function button(g, u, s, { on, main, size = 34 } = {}) { tile(g, s.x, s.y, s.w, s.h, main ? u.text : u.card, { on: on && u.text, r: 14 }); write(g, s.text, { x: s.x + 16, y: s.y, w: s.w - 32, h: s.h, size, min: 20, weight: 750, color: main ? u.on : u.text, align: 'center', lines: 1 }); }
/** 여러 줄이 되는 글을 비슷한 길이로 나눈다. 마지막 줄에 한 낱말만 남지 않는다 */
function even(L, text, o) { const g = L.tex.ctx, n = fit(g, text, o); let w = o.w; if (n.rows.length > 1) for (;;) { const t = fit(g, text, { ...o, w: w - 12 }); if (w - 12 < o.w * .5 || t.rows.length > n.rows.length || t.s < n.s) break; w -= 12; } return { ...o, w, rows: n.rows.length }; }
/** 도트 친구. (x, y) 는 발이 닿는 가운데, px 는 점 하나의 크기 */
const friend = (g, L, x, y, px, seed, color) => { g.save(); g.translate(Math.round(x), Math.round(y)); buddy(g, 0, 0, px, seed, tone(color, L.dark ? .02 : -.08, 1.2)); g.restore(); };
/** 위에는 이름, 아래에는 어느 단추가 무슨 일을 하는지 */
function frame(g, L, u, left, right, hints = []) {
  const { W, H } = L; g.fillStyle = u.bg; g.fillRect(0, 0, W, HEAD); g.fillRect(0, H - FOOT, W, FOOT);
  write(g, left, { x: 34, y: 4, w: W * .72 - 34, h: HEAD - 4, size: 34, min: 20, weight: 800, color: u.text, lines: 1 }); if (right) write(g, right, { x: W * .74, y: 4, w: W * .26 - 34, h: HEAD - 4, size: 28, weight: 650, color: u.soft, align: 'right', lines: 1 });
  for (const s of hints) {
    let x = s.x + 10; const y = H - FOOT / 2 - 2; g.textBaseline = 'middle'; g.textAlign = 'center';
    for (const k of s.keys) { const w = k.length > 1 ? 26 + k.length * 20 : 34; g.fillStyle = u.key; round(g, x, y - 17, w, 34, s.keys.length > 1 || k.length > 1 ? 9 : 17); g.fill(); g.fillStyle = u.on; g.font = '800 22px Pretendard, sans-serif'; g.fillText(k, x + w / 2, y + 1.5); x += w + 5; }
    g.textAlign = 'left'; g.fillStyle = u.text; g.font = '650 27px Pretendard, sans-serif'; g.fillText(s.text, x + 5, y + 1.5);
  }
}
/** 아래쪽 안내의 자리. 글자 자체도 눌러서 쓸 수 있다. list: [단추, 하는 일, 이름] */
function foot(L, list = []) {
  const g = L.tex.ctx; g.font = '650 27px Pretendard, sans-serif'; const all = list.map(([k, text, id]) => { const keys = k.split(' '); return { id: `h:${id}`, keys, text, w: 20 + keys.reduce((a, c) => a + (c.length > 1 ? 26 + c.length * 20 : 34) + 5, 0) + 5 + g.measureText(text).width }; }); let x = L.W - 24;
  for (const s of [...all].reverse()) { x -= s.w; Object.assign(s, { x, y: L.H - FOOT, h: FOOT }); x -= 12; } return all;
}

/** 카트리지를 켤 때 나오는 표지 */
export function cover(L, name, color, seed, line) {
  const px = L.tall ? 30 : Math.round(L.H / 27), u = fieldOf(color, L.dark);
  return { draw(g) { fill(g, L, u.bg); friend(g, L, L.W / 2, L.H * .56, px, seed, color); write(g, name, { x: 40, y: L.H * .62, w: L.W - 80, h: L.H * .18, size: L.tall ? 84 : Math.min(104, L.H * .16), min: 40, weight: 850, color: u.text, align: 'center', lines: 1 }); if (line) write(g, line, { x: 40, y: L.H * .79, w: L.W - 80, h: L.H * .07, size: 32, min: 20, weight: 600, color: u.text, align: 'center', lines: 1 }); } };
}
/** 전원을 켰을 때 */
export const logo = (L) => (t) => ({ draw(g) { const k = Math.min(t * 1.25, 1), y = mix(-60, L.H * .3, k); fill(g, L, RED); dots(g, (q) => cat(q, L.W / 2 / P, y / P, { k: 2 })); write(g, '스킬컬렉션', { x: 0, y: y + 14, w: L.W, h: 90, size: 66, weight: 850, color: '#ffffff', align: 'center', lines: 1 }); } });

/** 스킬 하나가 무슨 일을 하는지 적을 낱말. 한국어 이름은 굵게, 설명은 보통 굵기로 잇는다 */
const story = (s) => [...(s.low ? [['설치 전.', 800]] : []), ...(s.short ? `${s.short}.`.split(' ').map((t) => [t, 800]) : []), ...s.line.split(/\s+/).map((t) => [t, 550])];
/** 카트리지 안에 든 스킬의 이름을 들어가는 데까지 적고, 남으면 몇 개가 더 있는지 적는다. 이름은 가운데에서 자르지 않는다 */
function inside(L, { count, names = [] }, o) {
  const g = L.tex.ctx, all = names.length, put = (n) => flow(g, [[n ? `${count}:` : count, 750], ...names.slice(0, n).map((t, i) => [i < n - 1 ? `${t},` : t, 600]), ...(n < all ? [[`외 ${all - n}개`, 750]] : [])], o); let least = Math.min(1, all), most = all;
  while (least < most) { const n = Math.ceil((least + most) / 2); if (put(n).cut) most = n - 1; else least = n; } const f = put(least); return f.cut && all && count !== `${all}개` ? inside(L, { count: `${all}개`, names }, o) : f;      // 앞말이 길어서 하나도 못 적으면 개수만 남긴다
}
/** 첫 화면: 고른 카트리지(또는 내 자리 카드)가 무엇이고 안에 어떤 스킬이 들었는지 보여 준다. item: { name, color, seed, line, count, names, go }
    free 는 액정이 위에서부터 얼마나 보이는지 (아래는 창 밖이거나 입력칸이 덮는다). 조금만 보이면 설명을 빼고 이름부터 보여 준다 */
export function preview(L, { item, every, free = 1, hot }) {
  const { W, tall: T } = L, A = L.H * free, u = fieldOf(item.color, L.dark), big = A >= 320, go = [], say = { weight: 600, color: u.text, v: 'top' }, title = { weight: 850, color: u.text, lines: 1, lead: 1.1, v: 'top' }, high = (text, o) => { const f = fit(L.tex.ctx, text, o); return f.rows.length * f.s * o.lead; }; let show;
  if (big) {
    // 단추를 바닥에 놓고, 이름 목록이 두 줄은 들어가도록 제목을 줄인다
    const m = T ? 44 : 64, H = Math.min(A, T ? 600 : 500), y0 = (A - H) / 2, h = T ? 78 : 74, y = y0 + H - h - 24, gw = T ? 220 : 200, top = y0 + (T ? 26 : 30), step = 28 * 1.24, slim = H < 420; go.push({ id: 'go', text: item.go, x: m, y, w: gw, h }, { id: 'every', text: every, x: m + gw + 20, y, w: T ? W - m * 2 - gw - 20 : 340, h });
    const end = y - 14, full = { ...title, x: m, y: top, w: W - m * 2, h: 120, size: T ? (slim ? 62 : 84) : slim ? 78 : 100, min: 44 }, px = Math.floor(T ? Math.min(14, (end - step * (slim ? 1 : 2) - 20 - top - high(item.name, full)) / 11.5) : Math.min(W < 900 ? 6 : W < 1200 ? 15 : 24, (y - y0 + 40) / 12)), fx = W - m - px * 8.5, tw = fx - px * 9 - m, name = T ? full : { ...full, w: tw }, y2 = top + high(item.name, name) + 12;
    // 가로에서는 설명 아래에 이름을 잇고, 폭이 좁은 세로에서는 설명과 그림 아래에 이름을 폭 가득 적는다
    const o = even(L, item.line, { ...say, x: m, w: tw, h: Math.max(44, end - y2 - step * (slim ? 1 : 2)), size: 38, min: 26, lines: slim ? 2 : 3, lead: 1.24 }), y3 = y2 + high(item.line, o) + 10, list = inside(L, item, { w: T ? W - m * 2 : tw, size: 28, min: T ? 24 : W < 900 ? 21 : W < 1200 ? 22 : 25, lines: Math.max(1, Math.min(T ? (slim ? 1 : 2) : 5, Math.floor((end - y3) / step))) }), ly = T ? end - list.h : y3;
    show = (g) => { write(g, item.name, name); write(g, item.line, { ...o, y: y2 }); list.draw(g, m, ly, u.text); friend(g, L, fx, T ? ly - 14 : y + px * .5, px, item.seed, item.color); };
  } else {
    // 자리가 남는 만큼 글자와 그림을 함께 키운다. 폭이 좁으면 단추를 이름 옆에 두어 목록이 폭을 다 쓰게 한다
    const narrow = T || W < 1200, k = Math.min(1.35, Math.max(.8, A / 150)), bw = narrow ? 158 : 176 * Math.max(k, 1), px = Math.round(Math.max(5, Math.min(T ? 10 : W < 900 ? 8 : 12 * k, Math.floor((A - 26) / 12)))), th = 46 * k, step = 27 * 1.24, room = A - 12 - th, tiny = room < step && item.names, x = tiny ? 34 : 54 + px * 18, all = W - 30 - x, w = all - bw - 16;      // tiny: 한 줄밖에 없으면 그림을 빼고 이름 뒤에 바로 이어 적는다
    const o = { ...say, x, w: narrow ? all : w, h: 40 * k, size: Math.min(34, 29 * k), min: 21, lines: 1, lead: 1.24 }, told = room >= 36 * k + step * 2 && item.names, fitted = (o) => (item.names ? inside(L, tiny ? { ...item, count: item.name } : item, o) : flow(L.tex.ctx, story(item), o)), list = fitted({ w: narrow && !tiny ? all : w, size: tiny ? 24 : 27, min: tiny || W < 900 ? 20 : 24, lines: Math.max(1, Math.min(4, Math.floor((tiny ? A - 8 : room - (told ? 36 * k : 0)) / (tiny ? 30 : step)))) });
    const top = (A - (tiny ? 0 : th) - (told ? 36 * k : 0) - list.h) / 2, bh = tiny ? Math.min(40, A - 8) : narrow ? th : Math.min(66 * Math.min(k, 1.2), A - 36); go.push({ id: 'every', text: every.replace(/ \d.*$/, ''), x: W - bw - 24, y: narrow && !tiny ? top - 3 : (A - bh) / 2, w: bw, h: bh });
    show = (g) => { if (!tiny) friend(g, L, 34 + px * 9, A / 2 + px * 5, px, item.seed, item.color); if (!tiny) write(g, item.name, { ...title, x, y: top, w, h: th, size: 40 * k, min: 24 }); if (told) write(g, item.line, { ...o, y: top + th }); list.draw(g, x, top + (tiny ? 0 : th) + (told ? 36 * k : 0), u.text); };
  }
  return { spots: go, draw(g) { fill(g, L, u.bg); show(g); for (const s of go) button(g, u, s, { on: hot.id === s.id, main: s.id === 'go', size: big ? 34 : 30 }); } };
}

/** 모음집. list: [{ id, name, color, low, short, line }]. 이름의 크기는 한 카트리지 안에서 모두 같다.
    아래에는 지금 고른 스킬이 무슨 일을 하는지 적는다. 마우스나 탭 키로 가리키는 것이 있으면 그것, 없으면 고양이가 선 것이다 */
export function world(L, { name, color, list, hint, hot, hits }) {
  const lay = mapLayout(list.length, L), T = lay.tiles, u = fieldOf(color, L.dark), feet = foot(L, hint), S = { lay, pos: 0, at: { x: T[0].x, y: T[0].y, up: 0, step: 0, left: false }, roll: 0, max: Math.max(0, lay.h - L.H), list };
  const text = { w: lay.tw - 40, h: lay.th - 6, size: lay.tw < 190 ? 27 : 33, min: 18, weight: 700, lines: 3, lead: 1.08 }, same = Math.min(...list.map((s) => fit(L.tex.ctx, s.name, text).s));
  const own = noteRoom(L), box = own ? { x: 34, y: L.H - FOOT - own, w: L.W - 68, h: own, size: L.tall ? 29 : 26, lines: own > 60 ? 2 : 1 } : { x: 34, y: L.H - FOOT - 8, w: Math.min(...feet.map((s) => s.x)) - 54, h: FOOT + 4, size: 25, lines: 2 }, notes = new Map();
  const note = (s) => { if (!notes.has(s.id)) notes.set(s.id, flow(L.tex.ctx, story(s), { ...box, min: 21 })); return notes.get(s.id); };
  S.clampRoll = (v) => Math.min(S.max, Math.max(0, v)); S.follow = (y) => S.clampRoll(y - L.H * .56);
  Object.defineProperty(S, 'spots', { get: () => [...feet, ...T.map((t, i) => ({ id: list[i].id, i, x: t.x - lay.tw / 2, y: t.y - lay.th / 2 - S.roll, w: lay.tw, h: lay.th + 6 }))] });
  S.draw = (g) => {
    fill(g, L, u.bg); g.save(); g.translate(0, -Math.round(S.roll)); g.strokeStyle = u.deep; g.lineWidth = 22; g.lineJoin = g.lineCap = 'round'; g.beginPath(); T.forEach((t, i) => (i ? g.lineTo(t.x, t.y) : g.moveTo(t.x, t.y))); g.stroke();
    T.forEach((t, i) => { const s = list[i], x = t.x - lay.tw / 2, y = t.y - lay.th / 2; if (y - S.roll > L.H || y - S.roll < -lay.th - 20) return; tile(g, x, y, lay.tw, lay.th, s.low ? u.off : u.card, { edge: !s.low && s.color, on: (hot.id === s.id || i === S.pos || hits?.has(s.id)) && u.text }); write(g, s.name, { ...text, x: x + 27, y: y + 3, size: same, color: u.text }); if (s.low) dots(g, (q) => stamp(q, 'lock', (x + lay.tw - 10) / P, (y + 16) / P)); });
    dots(g, (q) => cat(q, S.at.x / P, (S.at.y - lay.th / 2 - (S.at.up || 0)) / P, S.at)); g.restore(); frame(g, L, u, name, `${S.pos + 1} / ${list.length}`, feet);
    const n = note(list.find((s) => s.id === hot.id) ?? list[S.pos]); g.fillStyle = u.bg; g.fillRect(0, box.y, own ? L.W : box.x + box.w + 12, box.h); if (own) { g.fillStyle = u.line; g.fillRect(34, box.y, L.W - 68, 2); } n.draw(g, box.x, box.y + (box.h - n.h) / 2, u.text);
  };
  return S;
}

/** 스킬 하나: 일하는 순서가 계단이 된다. 고양이가 지나간 단계는 하얗게 켜진다 */
export function level(L, { name, field, steps, low, hint, hot }) {
  const n = steps.length, lay = stepLayout(n, L), u = fieldOf(field, L.dark), floor = L.H - FOOT - 20, feet = foot(L, hint), last = lay.at[n - 1], flip = L.tall && (n - 1) % 2 ? -1 : 1, S = { f: 0, lay, n };
  const text = { w: lay.pw - 28, h: lay.ph - 8, size: 34, min: 20, weight: 750, lines: 3, lead: 1.12 }, same = Math.min(...steps.map((t) => fit(L.tex.ctx, t, text).s));
  S.spots = [...feet, ...lay.at.map((t, i) => ({ id: `t:${i}`, i, x: t.x - lay.pw / 2, y: t.y - 20, w: lay.pw, h: lay.ph + 30 }))];
  S.draw = (g) => {
    fill(g, L, u.bg); g.fillStyle = u.deep; if (!L.tall) for (const t of lay.at) g.fillRect(t.x - lay.pw / 2 - 8, t.y + 20, lay.pw + 16.5, floor - t.y - 20); g.fillRect(0, floor, L.W, L.H - floor);
    dots(g, (q) => stamp(q, 'flag', (last.x + flip * (lay.pw / 2 - 26)) / P, last.y / P, 1, L.dark ? u.soft : undefined));
    lay.at.forEach((t, i) => { const x = t.x - lay.pw / 2; tile(g, x, t.y, lay.pw, lay.ph, S.f >= i - .05 ? u.card : u.off, { on: hot.id === `t:${i}` && u.text }); write(g, steps[i], { ...text, x: x + 14, y: t.y + 4, size: same, color: u.text, align: 'center' }); });
    const i = Math.min(Math.max(Math.floor(S.f), 0), n - 1), k = Math.max(S.f - i, 0), a = lay.at[i], b = lay.at[Math.min(i + 1, n - 1)], off = (j) => (n === 1 || j === n - 1 ? -flip * 5 : 0), up = Math.sin(k * Math.PI) * 17;
    dots(g, (q) => { if (S.f < 0) cat(q, mix(lay.at[0].x / P, -12, -S.f), mix(lay.at[0].y, floor, Math.min(1, -S.f * 2)) / P, { step: 1 + Math.floor(-S.f * 14) }); else { cat(q, mix(a.x / P + off(i), b.x / P + off(Math.min(i + 1, n - 1)), k), mix(a.y, b.y, k) / P - up, { step: k > 0 && k < 1 ? 1 : 0, left: b.x < a.x && k > 0 }); if (S.f >= n - 1 && S.won) stamp(q, 'heart', a.x / P + off(n - 1), a.y / P - 17); } });
    frame(g, L, u, name, low ? '설치 전' : '', feet);
  };
  return S;
}
/** 순서가 없는 스킬 */
export const card = (L, o) => { const c = cover(L, o.name, o.field, o.id, o.line), feet = foot(L, o.hint); return { n: 0, f: 0, spots: feet, draw(g) { c.draw(g); frame(g, L, fieldOf(o.field, L.dark), '', '', feet); } }; };

/** 이어서 쓰는 스킬 */
export function doors(L, { name, field, list, hint, hot }) {
  const n = list.length, u = fieldOf(field, L.dark), feet = foot(L, hint), room = L.H - HEAD - FOOT, t = Math.min(room - 150, (L.W - 60) / n - 50, 320), y = HEAD + (room - t - 104) / 2, X = (i) => L.W / 2 + (i - (n - 1) / 2) * (t + Math.min(110, L.W * .07)) - t / 2;
  return { spots: [...feet, ...list.map((s, i) => ({ id: s.id, x: X(i) - 20, y: y - 10, w: t + 40, h: t + 110 }))], draw(g) {
    fill(g, L, u.bg); list.forEach((s, i) => { const x = X(i); tile(g, x, y, t, t, s.low ? u.off : u.card, { on: hot.id === s.id && u.text }); friend(g, L, x + t / 2, y + t * .8, Math.max(6, Math.round(t / 17)), s.id, s.color); write(g, s.name, { x: x - 34, y: y + t + 22, w: t + 68, h: 82, size: 36, min: 22, weight: 750, color: u.text, align: 'center', lines: 2, lead: 1.1, v: 'top' }); }); frame(g, L, u, name, '', feet);
  } };
}
/** 스킬 정보 */
export function status(L, { id, name, color, field, facts, acts, hint, hot }) {
  const T = L.tall, u = fieldOf(field, L.dark), feet = foot(L, hint), room = L.H - HEAD - FOOT, m = 40, row = T ? 62 : Math.min(74, (room - 150) / facts.length), t = T ? 190 : row * facts.length, bh = T ? 78 : Math.min(84, room * .2), gap = T ? 14 : 20, all = T ? t + 22 + row * facts.length + 22 + acts.length * (bh + gap) - gap : t + 30 + bh, y0 = HEAD + Math.max(14, (room - all) / 2), fx = T ? m : m + t + 44, fy = T ? y0 + t + 22 : y0, fw = L.W - fx - m, ay = T ? fy + row * facts.length + 22 : y0 + t + 30, bw = T ? L.W - m * 2 : Math.min((L.W - m * 2 - (acts.length - 1) * gap) / Math.max(acts.length, 1), 480);
  const spot = acts.map((a, i) => ({ id: a.id, text: a.label, x: m + (T ? 0 : i * (bw + gap)), y: ay + (T ? i * (bh + gap) : 0), w: bw, h: bh }));
  return { spots: [...feet, ...spot], draw(g) {
    fill(g, L, u.bg); const tx = T ? (L.W - t) / 2 : m; tile(g, tx, y0, t, t, u.card); friend(g, L, tx + t / 2, y0 + t * .8, Math.max(5, Math.round(t / 17)), id, color);
    facts.forEach(([k, v], i) => { const y = fy + i * row; if (i) { g.fillStyle = u.line; g.fillRect(fx, y - 1, fw, 2); } write(g, k, { x: fx + 6, y, w: 120, h: row, size: 28, weight: 600, color: u.soft, lines: 1 }); write(g, v, { x: fx + 140, y, w: fw - 146, h: row, size: 32, min: 18, weight: 750, color: u.text, align: 'right', lines: 1 }); });
    for (const s of spot) button(g, u, s, { on: hot.id === s.id }); frame(g, L, u, name, '', feet);
  } };
}
