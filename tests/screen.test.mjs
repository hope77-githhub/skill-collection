// 게임 화면에 적히는 글 시험. 브라우저 없이 글자의 자리만 본다. Node 가 있으면: node --test tests/screen.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

/** 그림은 버리고 적힌 글만 모으는 도화지. 글자 폭은 Pretendard 와 비슷하게 어림한다 */
function paper() {
  const g = { said: [], font: '', size: 16, at: [0, 0], stack: [], textAlign: 'left' }, wide = (s) => [...String(s)].reduce((a, c) => a + (/[가-힣]/.test(c) ? .87 : /[\s.,:]/.test(c) ? .27 : /[A-Z0-9]/.test(c) ? .66 : .56), 0);
  return new Proxy(g, {
    get(o, k) {
      if (k === 'measureText') return (s) => ({ width: wide(s) * o.size });
      if (k === 'fillText') return (s, x, y) => { const w = wide(s) * o.size, l = o.at[0] + x - (o.textAlign === 'center' ? w / 2 : o.textAlign === 'right' ? w : 0); o.said.push({ text: String(s), size: o.size, l, r: l + w, t: o.at[1] + y - o.size / 2, b: o.at[1] + y + o.size / 2 }); };
      if (k === 'save') return () => o.stack.push([...o.at]);
      if (k === 'restore') return () => { o.at = o.stack.pop() ?? [0, 0]; };
      if (k === 'translate') return (x, y) => { o.at = [o.at[0] + x, o.at[1] + y]; };
      return k in o ? o[k] : () => {};
    },
    set(o, k, v) { o[k] = v; if (k === 'font') o.size = Number(v.match(/([\d.]+)px/)[1]); return true; },
  });
}
globalThis.document = { createElement: () => ({ getContext: paper }) };

const { preview, world } = await import('../web/js/lcd.js');
const { FOOT, HEAD, TALL, WIDE, wideFor } = await import('../web/js/layout.js');

const SIZES = { '가로 1280': WIDE, '가로 960': wideFor(600), '가로 768': wideFor(300), 세로: TALL };
const LONG = ['finishing-a-development-branch', 'verification-before-completion', 'vercel-react-view-transitions', 'dispatching-parallel-agents', 'subagent-driven-development'];
const skills = (n) => Array.from({ length: n }, (_, i) => ({ id: `s:${i}`, name: i % 3 ? `skill-${i}` : `${LONG[i % 5]}-${i}`, color: '#4f9bf5', short: `작업 계획서 ${i}`, line: `처음 보는 개발자도 따라 할 수 있게, 할 일을 작은 단위로 나눈 ${i}번 계획서를 써요.`, low: i % 7 === 4 }));
const hints = (tall) => [[tall ? '선택' : 'L R', '다른 카트리지', 'r'], ['B', '뒤로', 'b'], ['A', '열기', 'a']];
const screen = (S) => ({ W: S.W, H: S.H, tall: S.tall, dark: false, tex: { ctx: paper() } });
const drawn = (scene) => { const g = paper(); scene.draw(g); return g.said; };
const joined = (said) => said.map((w) => w.text).join(' ').replace(/\s+/g, ' ');
const group = (S, n, more = {}) => world(screen(S), { name: 'Superpowers', color: '#7FB2FF', list: skills(n), hint: hints(S.tall), hot: { id: null }, ...more });

for (const [name, S] of Object.entries(SIZES)) {
  test(`모음집 (${name}): 고양이가 선 스킬이 무슨 일을 하는지 적혀 있다`, () => {
    for (const n of [1, 3, 9, 25]) { const m = group(S, n); m.pos = n - 1; const said = joined(drawn(m)); assert.match(said, new RegExp(`작업 계획서 ${n - 1}`)); assert.match(said, /처음 보는 개발자도/); }
  });
  test(`모음집 (${name}): 가리키거나 탭 키로 고른 스킬이 있으면 그 스킬의 설명으로 바뀐다`, () => {
    const hot = { id: null }, m = group(S, 9, { hot }); assert.match(joined(drawn(m)), /작업 계획서 0/); hot.id = 's:5'; const said = joined(drawn(m)); assert.match(said, /작업 계획서 5/); assert.doesNotMatch(said, /작업 계획서 0/);
    hot.id = 'h:a'; assert.match(joined(drawn(m)), /작업 계획서 0/);
  });
  test(`모음집 (${name}): 설치하지 않은 스킬은 그렇다고 적는다`, () => { const m = group(S, 9); assert.doesNotMatch(joined(drawn(m)), /설치 전/); m.pos = 4; assert.match(joined(drawn(m)), /설치 전/); });
  test(`모음집 (${name}): 설명은 칸과 단추 안내를 가리지 않는다`, () => {
    for (const n of [1, 4, 9, 15, 25]) {
      const m = group(S, n); m.pos = n - 1; m.roll = m.max; const feet = m.spots.filter((s) => s.id.startsWith('h:')), tiles = m.spots.filter((s) => s.id.startsWith('s:')), low = Math.max(...tiles.map((s) => s.y + s.h));
      const note = drawn(m).filter((w) => w.t > low - 1 && !feet.some((f) => w.l >= f.x - 1 && w.r <= f.x + f.w + 1 && w.t >= f.y)); assert.ok(note.length, '설명이 마지막 칸보다 아래에 있어야 한다');
      for (const w of note) { assert.ok(w.l >= 24 && w.r <= S.W - 24 && w.b <= S.H - 1, `화면 밖: ${w.text}`); for (const f of feet) assert.ok(w.r <= f.x || w.b <= f.y + 2, `안내와 겹친다: ${w.text}`); }
      assert.ok(tiles.at(-1).y >= HEAD);
    }
  });
  test(`첫 화면 (${name}): 카트리지 안에 든 스킬의 이름이 보인다`, () => {
    for (const names of [['impeccable'], ['brainstorming', 'writing-plans'], skills(15).map((s) => s.name), skills(40).map((s) => s.name)]) for (const free of [.06, .09, .12, .16, .2, .26, .32, .43, .45, .5, .55, .7, .9, 1]) { if (S.H * free < (S.tall ? 140 : 36)) continue;      // 창을 어떻게 줄여도 이보다 적게 보이지 않는다
      const p = preview(screen(S), { item: { name: 'Claude Code 내장', color: '#B9A6FF', seed: 'a', line: 'Claude Code에 처음부터 들어 있어요', count: `스킬 ${names.length}개`, go: '꽂기', names }, every: '모든 스킬 111개', free, hot: { id: null } }), said = drawn(p), words = said.map((w) => w.text.replace(/,$/, '')), seen = names.filter((n) => words.includes(n)), rest = names.length - seen.length, where = `${names.length}개, 보이는 만큼 ${free}`;
      assert.ok(seen.length >= 1, `이름이 하나도 없다: ${where}`); if (rest) assert.ok(joined(said).includes(`외 ${rest}개`), `남은 개수가 틀리다: ${where} ${joined(said)}`); else assert.doesNotMatch(joined(said), /외 \d+개/);
      const list = said.filter((w) => seen.includes(w.text.replace(/,$/, ''))); for (const w of list) { assert.ok(w.b <= S.H * free + 1, `가려지는 자리에 있다: ${where} ${w.text}`); for (const s of p.spots) assert.ok(w.r <= s.x || w.l >= s.x + s.w || w.b <= s.y || w.t >= s.y + s.h, `단추와 겹친다: ${where} ${w.text}`); }
      for (const s of p.spots) assert.ok(s.y >= 0 && s.y + s.h <= S.H * free + 1, `단추가 가려진다: ${where}`);
      for (const [i, a] of said.entries()) for (const b of said.slice(0, i)) assert.ok(a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + a.size * .2 || b.b <= a.t + a.size * .2, `글이 겹친다: ${where} "${a.text}" "${b.text}"`);
    }
  });
}
test('첫 화면: 내 자리 카드를 고르면 그 스킬의 설명이 그대로 나온다', () => {
  for (const S of Object.values(SIZES)) for (const free of [.3, .9]) assert.match(joined(drawn(preview(screen(S), { item: { name: 'dataviz', color: '#ff7a66', seed: 'b', line: '데이터에 맞는 그래프를 골라요.', short: '차트와 그래프', count: '차트와 그래프', go: '열기' }, every: '모든 스킬 111개', free, hot: { id: null } }))), /그래프/);
});
