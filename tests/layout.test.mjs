// 키 배치 시험. Node 가 있으면: node --test tests/layout.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { everyBoard, groupBoard, homeBoard, nextKey, rowsOf, skillBoard } from '../web/js/layout.js';
import { LOOKS, contrast, groupColors, readable } from '../web/js/palette.js';

const VIEWS = { wide: { w: 1340, h: 620 }, laptop: { w: 1100, h: 470 }, tablet: { w: 700, h: 760 }, phone: { w: 366, h: 540 }, tiny: { w: 300, h: 330 } };
const items = (n, tag = 'k') => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}` }));
const groups = (...counts) => counts.map((n, g) => ({ name: `묶음 ${g}`, items: items(n, `g${g}-`) }));

/** 키끼리 겹치지 않고, 모두 몸통 안에 있고, 손가락으로 누를 만큼 크고, 화면 폭을 넘지 않는다 */
function sound(b, view, least = [56, 44]) {
  const keys = b.keys.map((k) => ({ ...k, l: k.x - k.w / 2, r: k.x + k.w / 2, t: k.z - k.d / 2, b: k.z + k.d / 2 })), e = .01;
  for (const k of keys) {
    assert.ok(k.w >= least[0] && k.d >= least[1], `${k.id} 가 너무 작다: ${k.w}x${k.d}`);
    assert.ok(k.l >= -e && k.t >= -e && k.r <= b.W - b.pad * 2 + e && k.b <= b.D - b.pad * 2 + e, `${k.id} 가 몸통 밖에 있다`);
  }
  for (let i = 0; i < keys.length; i++) for (let j = 0; j < i; j++) { const p = keys[i], q = keys[j]; assert.ok(p.r <= q.l + e || q.r <= p.l + e || p.b <= q.t + e || q.b <= p.t + e, `${p.id} 와 ${q.id} 가 겹친다`); }
  assert.ok(b.W <= view.w + e, `판이 화면보다 넓다: ${b.W} > ${view.w}`);
  assert.equal(new Set(keys.map((k) => k.id)).size, keys.length);
}

for (const [name, view] of Object.entries(VIEWS)) {
  test(`처음 판 (${name})`, () => { for (const n of [1, 3, 7, 8, 13, 16, 24]) for (const m of [0, 1, 6, 12]) { const b = homeBoard({ groups: items(n, 'g'), mine: items(m, 'p'), total: { id: 'every' } }, view); sound(b, view); assert.equal(b.keys.length, n + m + 1); } });
  test(`묶음 판 (${name})`, () => { for (const [a, r] of [[1, 0], [0, 1], [2, 1], [29, 11], [200, 60]]) { const b = groupBoard({ have: items(a, 'h'), rest: items(r, 'r') }, view); sound(b, view, [110, 120]); assert.equal(b.keys.length, a + r); } });
  test(`모든 키 판 (${name})`, () => { for (const g of [groups(40, 21, 17, 17, 6, 6, 4, 1), groups(1), groups(...Array(30).fill(2)), groups(300, 100)]) { const b = everyBoard(g, view); sound(b, view); assert.equal(b.keys.length, g.reduce((a, x) => a + x.items.length, 0)); } });
  test(`스킬 판 (${name})`, () => { for (const p of [2, 3, 4]) for (const x of [0, 1, 2, 3, 5]) sound(skillBoard({ hero: { id: 'hero' }, parts: items(p, 'p'), extras: items(x, 'x') }, view), view, [50, 44]); });
}

test('줄마다 개수를 고르게 나눈다', () => { assert.deepEqual(rowsOf(7, 4), [4, 3]); assert.deepEqual(rowsOf(8, 4), [4, 4]); assert.deepEqual(rowsOf(9, 4), [3, 3, 3]); });

test('화살표로 모든 키에 닿는다', () => {
  for (const view of Object.values(VIEWS)) for (const b of [homeBoard({ groups: items(7, 'g'), mine: items(5, 'p'), total: { id: 'every' } }, view), everyBoard(groups(40, 21, 17, 17, 6, 6, 4, 1), view)]) {
    const seen = new Set([b.keys[0]]), todo = [b.keys[0]];
    while (todo.length) { const k = todo.pop(); for (const dir of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) { const to = nextKey(b.keys, k, dir); if (to && !seen.has(to)) { seen.add(to); todo.push(to); } } }
    assert.equal(seen.size, b.keys.length);
  }
});

test('모든 색 조합에서 키 위의 글자가 읽힌다', () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    for (const u of Object.keys(look.cap)) {
      assert.ok(contrast(look.on[u], look.cap[u]) >= 4.5, `${name} ${u} 키`);
      assert.ok(contrast(look.hue[u], look.key) >= 4.5, `${name} ${u} 밝은 키`);
      assert.ok(contrast(readable(look.hue[u], look.off), look.off) >= 4.5, `${name} ${u} 설치 전`);
    }
    assert.ok(contrast(look.soft, look.key) >= 4.5); assert.ok(contrast(look.print, look.shell) >= 4.5); assert.ok(contrast(look.onDown, look.down) >= 4.5);
    for (const color of ['#7FB2FF', '#FF9C8A', '#8FE3D0', '#F2D680', '#000000', '#ffffff', '#808080']) { const c = groupColors(look, { id: 'a/b', color }); assert.ok(contrast(c.ink, c.cap) >= 4.5, `${name} ${color}`); }
  }
});
