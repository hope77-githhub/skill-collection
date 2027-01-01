// 자리와 색 시험. Node 가 있으면: node --test tests/layout.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD, CART, FOOT, HEAD, TALL, WIDE, everyLayout, homeLayout, mapLayout, nextItem, stepLayout, wideFor } from '../web/js/layout.js';
import { LOOKS, contrast, fieldOf, groupColors } from '../web/js/palette.js';

// w, h 는 카트리지와 게임기를 놓을 자리, cover 는 그 아래쪽에서 입력칸이 덮는 높이
const ROOMS = { wide: { w: 1440, h: 836, cover: 90 }, laptop: { w: 1024, h: 660, cover: 90 }, low: { w: 667, h: 333, cover: 0 }, strip: { w: 546, h: 203, cover: 0 } }, PHONES = { tablet: { w: 768, h: 960, cover: 90 }, phone: { w: 375, h: 750, cover: 76 }, tiny: { w: 320, h: 500, cover: 76 } }, e = .001;
const box = (o, w, h, name) => ({ name, l: o.x - w / 2, r: o.x + w / 2, b: o.y - h / 2, t: o.y + h / 2 });
const apart = (list) => { for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) { const p = list[i], q = list[j]; assert.ok(p.r <= q.l + e || q.r <= p.l + e || p.t <= q.b + e || q.t <= p.b + e, `${p.name} 와 ${q.name} 가 겹친다`); } };
const inside = (a, b) => assert.ok(a.l >= b.l - e && a.r <= b.r + e && a.b >= b.b - e && a.t <= b.t + e, `${a.name} 가 ${b.name} 밖에 있다`);

for (const [rooms, tall] of [[ROOMS, false], [PHONES, true]]) for (const [name, room] of Object.entries(rooms)) {
  test(`첫 화면 (${name})`, () => {
    for (const carts of [1, 2, 3, 7, 8, 16, 24]) for (const pins of [0, 1, 5, 12]) {
      const S = tall ? TALL : WIDE, L = homeLayout({ carts, pins }, room, S), view = box(L.view, L.view.w, L.view.h, '화면'), con = box(L.con, S.bw * L.con.s, S.bh * L.con.s, '게임기');
      const cells = L.cells.map((c, i) => box(c, CART.w, CART.h, `카트리지 ${i}`)), cards = L.cards.map((c, i) => box(c, CARD.w, CARD.h, `카드 ${i}`));
      assert.equal(cells.length, carts); assert.equal(cards.length, pins); apart([con, ...cells]); apart([con, ...cards]);
      // 게임기는 아래로는 잘려도 되지만 위와 옆은 창 안이고, 액정의 윗부분은 늘 보인다
      inside({ ...con, b: view.b }, view); assert.ok(L.free > 0 && L.free <= 1); assert.ok((con.t - view.b) * L.unit >= 60, `게임기가 안 보인다: ${carts}개 ${pins}장`);
      // 한 줄로 밀어 보는 창에서는 어떤 카트리지와 카드도 밀면 창 안에 다 들어온다
      if (L.swipe) { assert.equal(L.rows, 1); for (const o of [...cells, ...cards]) { const d = Math.min(Math.max(0, view.l - o.l), L.swipe) || Math.max(Math.min(0, view.r - o.r), -L.swipe); inside({ ...o, l: o.l + d, r: o.r + d }, view); } } else [...cells, ...cards].forEach((c) => inside(c, view));
      assert.ok(L.unit * CART.w >= 50, `카트리지가 너무 작다: ${L.unit * CART.w}`);
    }
  });
  test(`모든 스킬 (${name})`, () => {
    for (const counts of [[40, 21, 17, 17, 6, 6, 4, 1], [1], Array(30).fill(2), [300, 100]]) { const L = everyLayout(counts, room), view = box(L.view, L.view.w, L.view.h, '화면'), cards = L.cards.map((c, i) => box(c, CARD.w, CARD.h, `카드 ${i}`)); assert.equal(cards.length, counts.reduce((a, b) => a + b)); cards.forEach((c) => inside(c, view)); if (cards.length < 200) apart([...cards, ...L.heads.map((h, i) => box({ x: h.x + 1, y: h.y }, 2, .42, `이름 ${i}`))]); }
  });
}

for (const S of [WIDE, wideFor(600), wideFor(300), TALL]) {
  const kind = `${S.tall ? '세로' : '가로'} ${S.W}x${S.H}`;
  test(`${kind} 게임 화면의 지도`, () => {
    for (const n of [1, 2, 3, 4, 7, 9, 10, 15, 25, 40, 120]) { const L = mapLayout(n, S), all = { name: '지도', l: 0, r: S.W, b: HEAD, t: L.h - FOOT }, tiles = L.tiles.map((t, i) => box(t, L.tw, L.th, `스테이지 ${i}`)); assert.equal(tiles.length, n); assert.ok(L.tw >= 110 && L.th >= 60, `스테이지가 너무 작다: ${L.tw}x${L.th}`); tiles.forEach((t) => inside(t, all)); apart(tiles);
      for (let i = 1; i < n; i++) { const a = L.tiles[i - 1], b = L.tiles[i]; assert.equal(Math.abs(a.row - b.row) + Math.abs(a.col - b.col), 1, '길은 바로 옆으로만 이어진다'); } }
  });
  test(`${kind} 게임 화면의 단계`, () => { for (const n of [1, 2, 3, 4, 5, 6]) { const L = stepLayout(n, S), all = { name: '화면', l: 0, r: S.W, b: HEAD, t: S.H - FOOT }, steps = L.at.map((p, i) => box(p, L.pw, L.ph, `단계 ${i + 1}`)); steps.forEach((p) => inside(p, all)); apart(steps); } });
}

test('화살표로 모든 카트리지와 카드에 닿는다', () => {
  for (const [rooms, tall] of [[ROOMS, false], [PHONES, true]]) for (const room of Object.values(rooms)) {
    const H = homeLayout({ carts: 16, pins: 5 }, room, tall ? TALL : WIDE), E = everyLayout([40, 21, 17, 17, 6, 6, 4, 1], room);
    for (const list of [[...H.cells, H.con, ...H.cards], E.cards]) { const seen = new Set([list[0]]), todo = [list[0]]; while (todo.length) { const k = todo.pop(); for (const dir of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) { const to = nextItem(list, k, dir); if (to && !seen.has(to)) { seen.add(to); todo.push(to); } } } assert.equal(seen.size, list.length); }
  }
});

test('모든 색 조합에서 스테이지와 카드의 글자가 읽힌다', () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    for (const u of Object.keys(look.cap)) { assert.ok(contrast('#1b1f3f', look.cap[u]) >= 4.5, `${name} ${u} 스테이지`); assert.ok(contrast(look.ink[u], look.lit ? '#241f3c' : '#fffdf6') >= 4.5, `${name} ${u} 설명 창`); }
    for (const color of ['#7FB2FF', '#FF9C8A', '#8FE3D0', '#F2D680', '#000000', '#ffffff', '#808080']) { const c = groupColors(look, { id: 'a/b', color }); assert.ok(contrast(c.ink, c.cap) >= 4.5, `${name} ${color}`); }
  }
});

test('어떤 카트리지 색으로 화면을 채워도 글자가 읽힌다', () => {
  const list = [...Object.keys(LOOKS.candy.cap).map((id) => ({ id })), ...['#ffffff', '#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#7FB2FF', '#808080'].map((color) => ({ id: color, color }))];
  for (const [name, look] of Object.entries(LOOKS)) for (const g of list) {
    const u = fieldOf(groupColors(look, g).cap, look.lit), check = (what, a, b) => assert.ok(contrast(a, b) >= 4.5, `${name} ${g.id} ${what} ${contrast(a, b).toFixed(2)}`);
    check('바탕', u.text, u.bg); check('흐린 글자', u.soft, u.bg); check('누르는 칸', u.text, u.card); check('설치 전 칸', u.text, u.off); check('단추 그림', u.on, u.key);
  }
});
