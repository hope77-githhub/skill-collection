// 화면 전체의 흐름: 데이터 읽기, 주소(#) 관리, 단계마다 어떤 키를 놓을지, 목록과 설명 창, 하고 싶은 일로 찾기.
// 3D 를 그리는 일은 keyboard.js, 키의 자리를 정하는 일은 layout.js, 색은 palette.js 가 맡는다.
import { Keyboard } from './keyboard.js';
import { everyBoard, groupBoard, homeBoard, skillBoard } from './layout.js';
import { LOOKS, groupColors } from './palette.js';

const $ = (s) => document.querySelector(s);
const wide = matchMedia('(min-width: 900px)');
const SOURCES = { personal: '직접 설치', plugin: '플러그인', app: 'Claude 앱 기본', builtin: 'Claude Code 내장', project: '프로젝트 전용', repo: '아직 설치하지 않음' };

let data = { systems: [], collections: [], skills: [] };   // systems 는 기능, collections 는 출처가 같은 스킬 모음집
let keyboard = null;
let current = null;          // 열려 있는 스킬
let opener = null;           // 설명 창을 연 버튼 (닫으면 돌아갈 곳)
let steps = [];
let trail = { kind: 'all', id: '' };       // 스킬을 열기 전에 보던 판. '뒤로' 를 누르면 여기로 간다
const PINS = 12;             // 내 자리에 놓을 수 있는 개수

/** 사람마다 고른 것은 이 브라우저에 기억한다. 저장이 막혀 있으면 이번에만 적용된다. */
const keep = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(`skill-${key}`)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`skill-${key}`, JSON.stringify(value)); } catch { /* 이번에만 적용 */ } },
};
// 묶는 기준: from(설치한 모음집) 또는 use(기능). 위쪽 단추로 직접 고른 것만 기억한다.
// 예전 판은 들어가 보기만 해도 'skill-group' 에 저장했으므로, 이름을 바꿔 그 값이 새 첫 화면을 덮지 않게 한다
let grouping = keep.get('by', 'from') === 'use' ? 'use' : 'from';
let pins = [].concat(keep.get('pins', [])).filter((id) => typeof id === 'string');

/** 글자는 항상 텍스트로만 넣는다. 스킬 파일 내용이 코드로 실행되지 않게 하기 위해서다. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
const byId = (id) => data.skills.find((s) => s.id === id);
/** 화면 어디서나 쓰는 이름은 설치된 파일명(SKILL.md 가 든 폴더 이름)이다. 같은 파일명이 둘 이상이면 앞에 플러그인이나 프로젝트 이름을 붙여 구별한다 */
let twins = new Set();
const nameOf = (s) => (twins.has(s.name) ? s.id : s.name);
const koOf = (s) => (s.ko === s.name ? '' : s.ko);      // 설명집에 없는 스킬은 한국어 이름이 없다
const about = (s) => [koOf(s), s.one].filter(Boolean).join('. ');
const useOf = (skill) => data.systems.find((s) => s.id === skill.system);
const collectionOf = (id) => data.collections.find((c) => c.id === id);
const groupsOf = (by) => (by === 'use' ? data.systems : data.collections);
const inGroup = (by, id) => data.skills.filter((s) => (by === 'use' ? s.system : s.collection) === id);
/** 묶음에 붙는 개수. 설치하지 않은 스킬이 남아 있으면 함께 알려 준다. */
const countText = (skills) => { const have = skills.filter((s) => s.installed).length; return have === skills.length ? `${have}개` : have ? `${skills.length}개 중 ${have}개 설치` : `${skills.length}개 모두 설치 전`; };
const off = (s) => !s.installed && h('span', { class: 'off' }, '설치 전');      // 이름 옆에 붙는 표시
const mark = (el, on) => (on ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current'));
const dot = (color) => h('i', { class: 'dot', style: color && `--c:${color}` });
const repoLink = (c, text = c.repo) => h('a', { class: 'repo', href: c.url, target: '_blank', rel: 'noopener noreferrer', title: `GitHub에서 ${c.repo} 열기` }, text.split('/')[0], '/', h('wbr'), h('span', {}, text.split('/').slice(1).join('/'), icon(ICONS.out)));

// ---------------------------------------------------------------- 움직임: 시간 값은 css/transitions.css 에서 읽는다

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const calm = { still: keep.get('calm', false) === true, get matches() { return reduced.matches || this.still; } };      // 컴퓨터 설정과 이 사이트에서 고른 것 중 하나라도 켜져 있으면 멈춘다
const ms = (name) => (calm.matches ? 0 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0);
const reflow = (el) => void el.offsetHeight;
const later = new WeakMap();
const after = (el, wait, run) => { clearTimeout(later.get(el)); later.set(el, setTimeout(run, wait)); };

/** 글자를 제자리에서 바꾼다 (text states swap) */
function swapText(el, next) {
  if (el.dataset.text === next) return;
  const first = el.dataset.text === undefined;
  el.dataset.text = next;
  if (first || calm.matches) { el.textContent = next; return; }
  el.classList.add('is-exit');
  after(el, ms('--text-swap-dur'), () => {
    el.textContent = next;
    el.classList.remove('is-exit'); el.classList.add('is-enter-start'); reflow(el); el.classList.remove('is-enter-start');
  });
}
/** 같은 자리에 겹쳐 둔 두 아이콘 (icon swap) */
const iconPair = (a, b) => h('span', { class: 't-icon-swap', 'data-state': 'a' }, h('span', { class: 't-icon', 'data-icon': 'a' }, icon(a)), h('span', { class: 't-icon', 'data-icon': 'b' }, icon(b)));

/** 아래에서 차례로 떠오르게 한다 (texts reveal). 끝나면 흔적을 지워 글자를 또렷하게 둔다. */
function reveal(box, lines) {
  if (calm.matches) return;
  const step = ms('--stagger-stagger'), few = lines.slice(0, 9);
  box.classList.add('t-stagger'); box.classList.remove('is-shown');
  few.forEach((el) => { el.classList.add('t-stagger-line'); el.style.transition = 'none'; });      // 이미 보이던 글이면 먼저 숨긴 자리로 바로 옮긴다
  reflow(box);
  few.forEach((el, i) => { el.style.transition = ''; el.style.transitionDelay = `${i * step}ms`; });
  box.classList.add('is-shown');
  after(box, ms('--stagger-dur') + few.length * step + 60, () => {
    box.classList.remove('t-stagger', 'is-shown');
    few.forEach((el) => { el.classList.remove('t-stagger-line'); el.style.transitionDelay = ''; });
  });
}
/** 내용이 바뀐 상자의 높이를 이어 준다 (card resize) */
function resizeFrom(el, from) {
  el.style.height = '';
  const to = el.offsetHeight;
  if (calm.matches || Math.abs(to - from) < 2) return;
  el.style.height = `${from}px`; reflow(el); el.style.height = `${to}px`;
  after(el, ms('--resize-dur') + 30, () => { el.style.height = ''; setInsets(); });
}

async function api(path) {
  const r = await fetch(path);
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || '서버가 답하지 않아요.');
  return body;
}

let toastTimer;
function toast(text, stay = false) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('is-open');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => t.classList.remove('is-open'), 3600);
}

// ---------------------------------------------------------------- 주소: #/ , #/from/<모음집> , #/use/<기능> , #/every , #/skill/<스킬>/<기능>
// 단계마다 주소가 달라서 브라우저의 뒤로 가기, 새로고침, 즐겨찾기가 그대로 된다.

const PARTS = { use: '켜는 법', how: '일하는 순서', next: '이어서 쓰기', info: '스킬 정보' };
const route = () => {
  const [, kind, ...rest] = location.hash.replace(/^#/, '').split('/');
  const part = kind === 'skill' && rest.length > 1 && PARTS[rest.at(-1)] ? rest.pop() : 'use';
  let id = rest.join('/');
  try { id = decodeURIComponent(id); } catch { /* 잘못 적힌 주소는 그대로 두면 처음 화면으로 간다 */ }
  return { kind: kind || 'all', id, part };
};
const address = (kind, id, part) => (kind === 'all' ? '#/' : kind === 'every' ? '#/every' : `#/${kind}/${encodeURIComponent(id)}${part && part !== 'use' ? `/${part}` : ''}`);
let pending = {};             // 다음 이동에만 쓰는 선택 사항 (어느 키를 눌렀는지, 초점을 옮길지)
function go(kind, id = '', opt = {}) {
  pending = opt;
  const next = address(kind, id, opt.part);
  if (location.hash === next || (kind === 'all' && !location.hash)) apply();
  else if (opt.swap) { pending = opt; try { history.replaceState(null, '', next); apply(); } catch { location.hash = next; } } else location.hash = next;      // 기능 키는 옆으로 옮기는 것이라 뒤로 가기에 쌓지 않는다
}

/** 지금 주소가 가리키는 판. 없는 이름이면 처음 판 */
function here() {
  const { kind, id, part } = route();
  const skill = kind === 'skill' ? byId(id) : null;
  if (skill) return { kind, id, skill, part: partsOf(skill).includes(part) ? part : 'use' };
  if ((kind === 'use' || kind === 'from') && groupsOf(kind).some((g) => g.id === id)) return { kind, id, group: groupsOf(kind).find((g) => g.id === id) };
  return kind === 'every' ? { kind, id: '' } : { kind: 'all', id: '' };
}

let last = '';                // 방금 전 판의 기준 키. 뒤로 갈 때 그 키로 모이고 초점도 거기로 돌아간다
function apply() {
  const opt = pending; pending = {};
  const at = here(), { kind, id, skill, part } = at;
  if (!skill) {
    trail = { kind, id };
    if (kind === 'use' || kind === 'from') setGrouping(kind, false);
  } else if (trail.kind !== 'every' && !(trail.kind === 'use' && skill.system === trail.id) && !(trail.kind === 'from' && skill.collection === trail.id)) {
    const home = grouping === 'use' ? skill.system : skill.collection;                 // 찾기나 주소로 바로 왔으면 이 스킬이 든 묶음이 윗단계다
    trail = inGroup(grouping, home).length > 1 ? { kind: grouping, id: home } : { kind: 'all', id: '' };
  }
  document.body.dataset.level = skill ? 'skill' : kind === 'all' ? 'home' : 'group';
  const list = document.body.dataset.view === 'list';
  if (skill) openPanel(skill, part, opt); else closePanel();
  drawCrumbs(at); markIndex(at);
  document.title = [skill ? nameOf(skill) : at.group?.name ?? (kind === 'every' ? '모든 스킬' : ''), '스킬컬렉션'].filter(Boolean).join(', ');
  setInsets();
  const key = skill ? `s:${id}` : at.group ? `g:${kind}:${id}` : kind === 'every' ? 'every' : '';
  const holders = skill ? [`g:use:${skill.system}`, `g:from:${skill.collection}`, 'every'] : [];
  const from = [opt.from, key, last, ...holders].filter(Boolean);
  if (keyboard && !list) keyboard.show(key || 'home', boardMaker(at), { from, focus: !!opt.focusKey });
  if (key) last = key;
}

function back() {
  const { kind } = here();
  if (kind === 'all') return;
  const focusKey = !!document.activeElement?.closest?.('.sheet-3d, #panel, #crumbs');
  if (kind === 'skill' && document.body.dataset.view === 'keys') go(trail.kind, trail.id, { focusKey });
  else go('all', '', { focusKey });
}

/** 위쪽 막대, 설명 창, 입력창이 덮는 만큼을 3D 화면에 알려 준다. 키보드는 남은 자리의 한가운데에 놓인다. */
function setInsets() {
  const open = $('#panel').dataset.open === 'true', level = document.body.dataset.level, side = wide.matches && level === 'group';
  document.body.classList.toggle('has-panel', open);
  document.documentElement.style.setProperty('--panel-w', wide.matches && open ? `${$('#panel').offsetWidth}px` : '0px');
  const box = innerHeight - $('.ask-box').getBoundingClientRect().top, top = $('.top').offsetHeight, rail = $('#index').offsetHeight;
  document.documentElement.style.setProperty('--top', `${top}px`);
  keyboard?.setInset(wide.matches
    ? { left: side ? 214 : 20, right: open ? $('#panel').offsetWidth + 20 : 20, top: top + 18, bottom: box + (level === 'home' ? 46 : 16) }
    : { left: 0, right: 0, top: top + (level === 'group' ? rail : 0) + 12, bottom: open ? $('#panel').offsetHeight + 8 : box + (level === 'home' ? 44 : 12) });
}

// ---------------------------------------------------------------- 단계마다 놓는 키

const spoken = (s) => `${nameOf(s)}. ${about(s)}${s.installed ? '' : ' 설치 전.'}`;
const skillKey = (s, kind) => ({ id: `s:${s.id}`, kind, skill: s.id, label: nameOf(s), sub: koOf(s), note: s.installed ? s.one : `설치 전. ${s.one}`, use: useOf(s), low: !s.installed, say: spoken(s), press: () => go('skill', s.id, { from: `s:${s.id}`, focus: true }) });

/** 스킬이 하나뿐인 묶음은 한 번 더 고를 것이 없으니 바로 그 스킬을 연다 */
function openGroup(by, g, opt) {
  const mine = inGroup(by, g.id);
  if (mine.length === 1) go('skill', mine[0].id, { ...opt, focus: true }); else go(by, g.id, opt);
}

function groupKey(by, g) {
  const mine = inGroup(by, g.id), have = mine.filter((s) => s.installed);
  return { id: `g:${by}:${g.id}`, kind: 'group', group: g, label: g.name, note: g.desc, count: `${mine.length}개`, total: mine.length, skills: mine.map((s) => s.id),
    names: (have.length ? have : mine).map(nameOf), say: `${g.name}. ${g.desc}. ${countText(mine)}`, press: () => openGroup(by, g, { from: `g:${by}:${g.id}` }) };
}

/** 지금 판을 그리는 함수를 만든다. 창 크기가 바뀌면 keyboard.js 가 같은 함수를 새 크기로 다시 부른다. */
function boardMaker({ kind, id, group, skill, part }) {
  if (skill) return (room) => ({ ...skillBoard({ hero: heroKey(skill), parts: partKeys(skill, part), extras: extraKeys(skill, part) }, room), title: `${nameOf(skill)} 조작판`, color: groupColors(LOOKS[look], useOf(skill)).well });
  if (group) {
    const mine = inGroup(kind, id).map((s) => skillKey(s, 'skill'));
    return (room) => ({ ...groupBoard({ have: mine.filter((k) => !k.low), rest: mine.filter((k) => k.low) }, room), title: `${group.name}에 든 스킬`, color: groupColors(LOOKS[look], group).well });
  }
  if (kind === 'every') {
    const groups = groupsOf(grouping).map((g) => ({ name: g.name, items: inGroup(grouping, g.id).map((s) => skillKey(s, 'mini')) })).filter((g) => g.items.length);
    return (room) => ({ ...everyBoard(groups, room), title: '모든 스킬' });
  }
  const groups = groupsOf(grouping).map((g) => groupKey(grouping, g)), mine = pins.map(byId).filter(Boolean).map((s) => skillKey(s, 'mini'));
  const total = { id: 'every', kind: 'space', label: '모든 스킬 한눈에 보기', count: `${data.skills.length}개`, say: `모든 스킬 한눈에 보기. ${data.skills.length}개`, press: () => go('every', '', { from: 'every' }) };
  return (room) => ({ ...homeBoard({ groups, mine, total }, room), title: '스킬 묶음' });
}

/** 스킬에 그 내용이 있을 때만 기능 키를 놓는다 */
const partsOf = (s) => Object.keys(PARTS).filter((p) => (p === 'how' ? s.steps.length : p === 'next' ? s.next.length : true));
const firstWords = (s) => (s.installed ? `/${s.call}` : s.install);

function heroKey(s) {
  const text = firstWords(s);
  return { ...skillKey(s, 'hero'), note: s.one, low: false, still: !text, hint: text && (s.installed ? `누르면 ${text} 복사` : '누르면 설치 명령 복사'), hintShort: '누르면 부르는 이름 복사',
    say: s.installed ? `${nameOf(s)}. 누르면 ${text} 를 복사해요` : `${nameOf(s)}. 누르면 설치 명령을 복사해요`, press: () => copyText(text, s.installed ? 'Claude' : '터미널') };
}
const partKeys = (s, part) => partsOf(s).map((p) => ({ id: `p:${p}`, kind: 'part', label: PARTS[p], on: p === part,
  note: p === 'how' ? `${s.steps.length}단계` : p === 'next' ? `${s.next.length}개` : p === 'use' ? (s.installed ? (s.typed ? '직접 입력' : '말로 켜기') : '설치 전') : s.size ? '출처와 원문' : '출처', press: () => go('skill', s.id, { part: p, swap: true }) }));
function extraKeys(s, part) {
  if (part === 'how') return s.steps.map(([t], i) => ({ id: `t:${i}`, kind: 'step', num: i + 1, label: t, say: `${i + 1}단계. ${t}`, press: () => step(i, true) }));
  if (part === 'next') return s.next.map((id) => ({ ...skillKey(byId(id), 'next'), note: koOf(byId(id)) || byId(id).one }));
  const act = (id, label, note, press) => ({ id: `a:${id}`, kind: 'act', label, note, say: `${label}. ${note}`, press });
  if (part === 'info') {
    const home = collectionOf(s.collection), open = (url) => window.open(url, '_blank', 'noopener');
    return [s.path ? act('source', '지침서 원문 보기', s.size ? length(s.size) : '', () => showSource(s)) : s.page && act('source', '지침서 원문 보기', 'GitHub에서 열려요', () => open(s.page)),
      home.url && act('repo', '저장소 열기', home.repo, () => open(home.url))].filter(Boolean);
  }
  return s.typed ? [] : s.say.map((t, i) => act(`say${i}`, t, '누르면 복사', () => copyText(t)));
}

/** 키마다 누르면 할 일(press)을 들고 있다. 돌아갈 초점은 keyboard.js 가 기억하므로 opener 는 비운다 */
function onKey(key) { opener = null; key.press(); }

/** 이름만 적힌 키에 마우스를 올리면 한 줄 설명을 띄운다 */
function onTip(key, button) {
  const tip = $('#tip');
  if (!key || key.kind !== 'mini') { tip.hidden = true; return; }
  tip.replaceChildren(h('b', {}, key.label), key.sub && h('strong', {}, key.sub), h('span', {}, key.note)); tip.hidden = false;
  const r = button.getBoundingClientRect(), w = tip.offsetWidth, t = tip.offsetHeight;
  tip.style.transform = `translate(${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px, ${r.top - t - 10 < 60 ? r.bottom + 10 : r.top - t - 10}px)`;
}

// ---------------------------------------------------------------- 지금 위치, 옆 묶음, 목록

/** 처음 > Superpowers > brainstorming. 지금 어디인지 늘 보이고, 누르면 그 단계로 돌아간다 */
function drawCrumbs({ kind, id, group, skill }) {
  const nav = $('#crumbs'), list = document.body.dataset.view === 'list', up = trail.kind === 'every' ? '모든 스킬' : groupsOf(trail.kind === 'from' ? 'from' : 'use').find((g) => g.id === trail.id)?.name;
  nav.hidden = kind === 'all';
  if (nav.hidden) return;
  const items = [h('button', { type: 'button', onclick: () => go('all', '', { focusKey: true }) }, '처음'),
    skill && up && !list && h('button', { type: 'button', onclick: () => go(trail.kind, trail.id, { focusKey: true }) }, up),
    h('span', { 'aria-current': 'page' }, skill ? nameOf(skill) : group ? group.name : '모든 스킬')].filter(Boolean);
  nav.replaceChildren(h('button', { type: 'button', class: 'up t-press', 'aria-label': '한 단계 뒤로', onclick: back }, icon(ICONS.back), h('span', {}, '뒤로')), h('ol', {}, items.map((x) => h('li', {}, x))));
}

/** 옆 묶음으로 바로 건너가는 줄. 목록에서는 그 묶음이 있는 곳으로 내려간다 */
function drawIndex() {
  const have = data.skills.filter((s) => s.installed).length, rest = data.skills.length - have;
  swapText($('#count'), `설치한 스킬 ${have}개` + (rest ? `, 더 설치할 수 있는 스킬 ${rest}개` : ''));
  const jump = (g) => (document.body.dataset.view === 'list' ? document.querySelector(`[data-section="${g.id}"]`)?.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' }) : openGroup(grouping, g));
  $('#index').replaceChildren(...groupsOf(grouping).map((g) => h('button', { type: 'button', class: 't-press', 'data-group-id': g.id, onclick: () => jump(g) }, dot(dotColor(g)), h('span', {}, g.name), h('em', {}, String(inGroup(grouping, g.id).length)))),
    h('button', { type: 'button', class: 't-press all', 'data-group-id': '', onclick: () => go('every') }, h('span', {}, '모든 스킬'), h('em', {}, String(data.skills.length))));
}
const dotColor = (g) => { const c = groupColors(LOOKS[look], g); return look === 'candy' ? c.cap : c.ink; };

function markIndex({ kind, id, skill }) {
  for (const b of document.querySelectorAll('[data-group-id]')) {
    const on = kind === 'every' ? b.dataset.groupId === '' : !skill && kind !== 'all' && b.dataset.groupId === id;
    mark(b, on);
    if (on) b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }
  for (const b of document.querySelectorAll('[data-skill]')) mark(b, b.dataset.skill === skill?.id);
}

/** 모음집별, 기능별. 키보드와 목록이 같은 기준을 쓴다 */
function setGrouping(by, redraw = true) {
  const changed = grouping !== by;
  grouping = by;
  if (redraw) keep.set('by', by);
  for (const b of document.querySelectorAll('[data-group]')) b.setAttribute('aria-pressed', String(b.dataset.group === by));
  if (changed) { drawIndex(); drawList(redraw); }
  if (!changed || !redraw) return;
  if (here().group) go('all'); else apply();             // 묶음 안에 있다가 기준을 바꾸면 첫 판부터 다시 고른다
}

function drawList(animate = false) {
  const byUse = grouping === 'use';
  const sections = groupsOf(grouping).map((g) => h('section', { style: `--c:${dotColor(g)}`, 'data-section': g.id },
    h('h2', {}, g.name), h('p', {}, g.desc, g.url && repoLink(g)),
    h('ul', {}, inGroup(grouping, g.id).map((s) => h('li', {},
      h('button', { type: 'button', class: !s.installed && 'is-off', 'data-skill': s.id, onclick: (e) => pick(s.id, e.currentTarget) },
        h('strong', {}, nameOf(s), off(s)), h('code', {}, koOf(s)), h('span', {}, s.one), h('small', {}, byUse ? collectionOf(s.collection).name : h('span', {}, dot(dotColor(useOf(s))), useOf(s).name))))))));
  $('#list-body').replaceChildren(...sections);
  if (animate) { $('#list').scrollTop = 0; reveal($('#list-body'), sections); }
}

function pick(id, from) {
  opener = from ?? null;
  go('skill', id, { from: `s:${id}`, focus: !!from });
}

let resting;
function setView(view) {
  const list = view === 'list';
  document.body.dataset.view = view;
  $('#pages').dataset.page = list ? '2' : '1'; $('#list').inert = !list; $('#space').inert = list;
  clearTimeout(resting);
  if (keyboard && !list) keyboard.active = true;
  if (keyboard && list) resting = setTimeout(() => { keyboard.active = false; }, ms('--page-fade-dur') + 50);     // 다 사라진 뒤에 그리기를 쉰다
  for (const b of document.querySelectorAll('[data-view-to]')) b.setAttribute('aria-pressed', String(b.dataset.viewTo === view));
  setInsets();
}

// ---------------------------------------------------------------- 스킬 설명 창. 기능 키를 누르면 아래쪽 내용만 바뀐다

const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); for (const x of [].concat(d)) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', x); s.append(p); } return s; };
const ICONS = { copy: ['M9 9h10v11H9z', 'M5 15V4h10'], check: ['M5 12.5l4.5 4.5L19 7.5'], close: ['M6 6l12 12M18 6L6 18'], play: ['M8 5.5v13l10-6.5z'], pause: ['M8.5 6v12M15.5 6v12'], out: ['M9 6h9v9', 'M18 6L7 17'], back: ['M14.5 6l-6 6 6 6'], pin: ['M5 4h14v11H5z', 'M8 20h8'] };

async function copyText(text, where = 'Claude') {
  try { await navigator.clipboard.writeText(text); } catch { toast('복사하지 못했어요. 글자를 끌어서 직접 복사해 주세요.'); return false; }
  toast(`복사했어요. ${where}에 붙여 넣으세요.`);
  return true;
}

function copyLine(text, cls = '', where = 'Claude') {
  const b = h('button', { type: 'button', class: 'copy t-press t-press--icon', 'data-state': 'idle', 'aria-label': `복사: ${text}` },
    h('span', { class: 'copy-a' }, icon(ICONS.copy)), h('span', { class: 'copy-b' }, icon(ICONS.check)));
  b.addEventListener('click', async () => {
    if (!await copyText(text, where)) return;
    b.dataset.state = 'copied'; setTimeout(() => { b.dataset.state = 'idle'; }, 1600);
  });
  return h('div', { class: `line ${cls}` }, h('span', {}, text), b);
}

const length = (n) => (n >= 10000 ? `약 ${(n / 10000).toFixed(1)}만 자` : `약 ${(Math.round(n / 100) * 100).toLocaleString('ko')}자`);

/** 기능 하나의 내용 */
function drawPart(s, part) {
  const home = collectionOf(s.collection);
  if (part === 'how') {
    const playBtn = h('button', { type: 'button', class: 'play t-press', onclick: togglePlay }, iconPair(ICONS.play, ICONS.pause), h('span', { class: 't-text-swap' }));
    steps = s.steps.map(([t, d], i) => h('li', {}, h('button', { type: 'button', onclick: () => step(i, true) }, h('b', {}, String(i + 1)), h('span', {}, h('strong', {}, t), d && h('span', {}, d)))));
    return [h('section', { class: 'how' }, h('div', { class: 'how-top' }, h('h3', {}, s.curated ? '이런 순서로 일해요' : '지침서의 순서'), playBtn), h('ol', {}, steps))];
  }
  if (part === 'next') return [h('section', {}, h('h3', {}, '이어서 쓰면 좋은 스킬'), h('ul', { class: 'next' }, s.next.map((id) => { const n = byId(id); return h('li', {}, h('button', { type: 'button', class: !n.installed && 'is-off', onclick: (e) => pick(id, e.currentTarget) }, dot(dotColor(useOf(n))), h('strong', {}, nameOf(n), off(n)), h('span', {}, about(n)))); })))];
  if (part === 'info') {
    const facts = [
      ['기능', h('span', { class: 'use' }, dot(dotColor(useOf(s))), useOf(s).name)],
      ['모음집', home.name],
      ['출처', SOURCES[s.source] + (s.source === 'plugin' ? ` (${s.plugin})` : s.source === 'project' ? ` (${s.project})` : '')],
      ['저장소', home.url ? repoLink(home) : s.source === 'app' || s.source === 'builtin' ? 'GitHub 기록 없음 (프로그램에 포함)' : 'GitHub 기록 없음'],
      s.size && ['지침서 길이', length(s.size)],
      s.files && ['들어 있는 파일', `${s.files}개` + (s.scripts ? `, 그중 실행 프로그램 ${s.scripts}개` : '')],
      s.checked && ['저장소 확인', s.checked.replace(/(\d+)-0?(\d+)-0?(\d+)/, '$1년 $2월 $3일')],
    ].filter(Boolean);
    return [h('section', {}, h('h3', {}, '스킬 정보'), h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
      s.path ? h('button', { type: 'button', class: 'ghost t-press', onclick: () => showSource(s) }, '지침서 원문 보기') : s.page ? h('a', { class: 'repo', href: s.page, target: '_blank', rel: 'noopener noreferrer' }, 'GitHub에서 지침서 원문 보기', icon(ICONS.out)) : h('p', { class: 'quiet' }, 'Claude Code 안에 들어 있어서 따로 열어 볼 파일이 없어요. 버전에 따라 달라질 수 있어요.'))];
  }
  return [
    !s.installed && h('p', { class: 'note' }, '저장소에는 있지만 이 컴퓨터에는 아직 설치하지 않았어요. 설치하기 전에는 Claude에게 말해도 켜지지 않아요.'),
    !s.installed && h('section', {}, h('h3', {}, '설치하기'), s.install ? copyLine(s.install, 'code', '터미널') : h('p', { class: 'quiet' }, 'Claude 앱에서 이 플러그인을 업데이트하면 들어와요.'),
      s.install && h('p', { class: 'quiet after' }, `터미널에서 실행하거나, Claude에게 "${s.name} 스킬을 설치해 줘"라고 말하면 돼요.`)),
    s.say.length > 0 && !s.typed && h('section', {}, h('h3', {}, s.installed ? '이렇게 말하면 켜져요' : '설치한 다음에는 이렇게 말하면 켜져요'), s.say.map((t) => copyLine(t))),
    (s.installed || s.typed) && h('section', {}, h('h3', {}, !s.installed ? '설치한 다음에 직접 입력해야 켜져요' : s.typed ? '직접 입력해야만 켜져요' : '콕 집어 부르기'), copyLine(`/${s.call}`, 'code')),
  ].filter(Boolean);
}

function openPanel(s, part, { focus = false } = {}) {
  const panel = $('#panel'), same = current?.id === s.id, before = !same && current ? panel.querySelector('.panel-body') : null;
  const again = same && panel.dataset.part === part;
  current = s;
  stopPlay();
  panel.dataset.part = part; panel.style.setProperty('--c', dotColor(useOf(s)));
  if (part !== 'how') steps = [];
  const tabs = () => partsOf(s).map((p) => h('button', { type: 'button', 'data-part': p, 'aria-pressed': String(p === part), onclick: () => { go('skill', s.id, { part: p, swap: true }); $(`#panel [data-part="${p}"]`)?.focus(); } }, PARTS[p]));
  if (same) {                                          // 같은 스킬이면 이름은 그대로 두고 기능 내용만 바꾼다
    if (!again) {
      const pane = $('#pane');
      pane.replaceChildren(...drawPart(s, part)); panel.querySelector('.parts').replaceChildren(...tabs());
      panel.querySelector('.panel-body').scrollTop = 0; reveal(pane, [...pane.children]);
    }
  } else {
    let ghost = null;
    if (before && !calm.matches) {                      // 보던 설명은 그 자리에서 흐려지고 새 설명이 그 위로 떠오른다
      ghost = before.cloneNode(true); ghost.classList.add('leaving'); ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
      for (const x of ghost.querySelectorAll('[id]')) x.removeAttribute('id');
    }
    const top = before?.scrollTop ?? 0;
    panel.replaceChildren(
      h('div', { class: 'panel-top' },
        h('button', { type: 'button', class: 'pin t-press', onclick: () => togglePin(s) }),
        h('button', { type: 'button', class: 'close t-press t-press--icon', 'aria-label': '설명 닫기', onclick: back }, icon(ICONS.close))),
      h('div', { class: 'panel-body' },
        h('h2', { tabindex: '-1' }, nameOf(s)), koOf(s) && h('p', { class: 'real' }, koOf(s)), h('p', { class: 'one' }, s.one),
        !s.enabled && h('p', { class: 'note' }, '지금은 Claude 앱에서 꺼 둔 스킬이에요.'),
        !s.curated && h('p', { class: 'note' }, '아직 한국어 설명이 없어서 원문 설명을 그대로 보여 드려요. Claude에게 "ai_skill 설명집에 이 스킬을 추가해 줘"라고 하면 채울 수 있어요.'),
        h('div', { class: 'parts', role: 'group', 'aria-label': '볼 내용' }, tabs()),
        h('div', { id: 'pane' }, drawPart(s, part))));
    const body = panel.querySelector('.panel-body'); body.scrollTop = 0; reveal(body, [...body.children]);
    if (ghost) { panel.append(ghost); ghost.scrollTop = top; reflow(ghost); ghost.classList.add('gone'); setTimeout(() => ghost.remove(), ms('--duration-fast')); }
  }
  panel.inert = false; panel.dataset.open = 'true';
  markPin(s);
  if (part === 'how' && !again) { step(0, false); onPlay(false); } else if (part !== 'how') keyboard?.setDown([]);
  if (focus) panel.querySelector('h2').focus({ preventScroll: true });
}

function closePanel() {
  const panel = $('#panel');
  if (panel.dataset.open !== 'true') return;
  const inside = panel.contains(document.activeElement);
  stopPlay(); keyboard?.setDown([]);
  panel.dataset.open = 'false'; panel.inert = true; current = null; steps = [];
  if (inside && opener?.isConnected && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
}

// 내 자리: 자주 쓰는 스킬은 첫 화면 맨 윗줄에 놓고 한 번에 연다
function markPin(s) { const b = $('#panel .pin'), on = pins.includes(s.id); b.setAttribute('aria-pressed', String(on)); b.replaceChildren(icon(ICONS.pin), on ? '내 자리에서 빼기' : '내 자리에 놓기'); }
function togglePin(s) {
  const on = pins.includes(s.id);
  if (!on && pins.filter(byId).length >= PINS) return toast(`내 자리에는 ${PINS}개까지 놓을 수 있어요. 안 쓰는 스킬을 먼저 빼 주세요.`);
  pins = on ? pins.filter((id) => id !== s.id) : [...pins, s.id];
  keep.set('pins', pins); markPin(s);
  toast(on ? '내 자리에서 뺐어요.' : '첫 화면 맨 윗줄에 놓았어요.');
}

// 일하는 순서를 한 단계씩 눌러 보여 준다. 3D 의 단계 키와 설명 창이 함께 움직인다
const HOLD = 1600;
let playing = null, stepAt = 0;
function step(i, byHand) {
  if (byHand) stopPlay();
  stepAt = i;
  steps.forEach((li, k) => { li.classList.toggle('on', k === i); li.classList.toggle('past', k < i); mark(li.firstChild, k === i); });
  keyboard?.setDown([`t:${i}`]);
  if (byHand || playing) steps[i]?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
}
function onPlay(on) {
  const b = document.querySelector('.play');
  if (!b) return;
  b.firstChild.dataset.state = on ? 'b' : 'a'; swapText(b.lastChild, on ? '멈추기' : '순서대로 보기');
}
function stopPlay() { if (!playing) return; clearInterval(playing); playing = null; onPlay(false); }
function togglePlay() {
  if (playing) return stopPlay();
  playing = setInterval(() => { if (stepAt + 1 < steps.length) step(stepAt + 1, false); else stopPlay(); }, HOLD);
  step(0, false); onPlay(true);
}

async function showSource(s) {
  try {
    const { path, text } = await api(`/api/source?id=${encodeURIComponent(s.id)}`);
    $('#source-title').textContent = `${s.name} 지침서 원문`;
    $('#source-path').textContent = path; $('#source-text').textContent = text;
    $('#source').showModal(); $('#source-text').scrollTop = 0;
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------- 스킬 보는 법: 지금 설치된 스킬을 실제로 세어서 정리한다

function drawGuide() {
  const all = data.skills.filter((s) => s.installed), rest = data.skills.filter((s) => !s.installed), typed = all.filter((s) => s.typed), run = all.filter((s) => s.scripts > 0);
  const rows = (list) => h('dl', { class: 'guide-rows' }, list.map(([k, n, v]) => h('div', {}, h('dt', {}, k, n !== null && h('em', {}, `${n}개`)), h('dd', {}, v))));
  const links = (groups, key, open) => h('ul', { class: 'guide-uses' }, groups.map((g) => h('li', {}, h('button', { type: 'button', style: `--c:${dotColor(g)}`, onclick: () => { $('#guide').close(); open(g); } },
    dot(), h('strong', {}, g.name), h('em', {}, countText(data.skills.filter((s) => s[key] === g.id))), h('span', {}, g.desc)))));
  $('#guide-body').replaceChildren(
    h('h3', {}, '어디에서 왔나요'),
    h('p', { class: 'quiet' }, '같은 GitHub 저장소에서 온 스킬끼리 한 모음집으로 묶었어요. Claude 앱과 Claude Code에 든 스킬은 저장소 기록이 없어서 따로 묶었어요.'),
    links(data.collections, 'collection', (g) => { setView('keys'); go('from', g.id); }),
    h('h3', {}, '무엇에 쓰나요'),
    h('p', { class: 'quiet' }, '스킬 키의 색이 기능이에요. 위쪽에서 ‘기능별’을 누르면 이렇게 묶여요.'),
    links(data.systems, 'system', (g) => { setView('keys'); go('use', g.id); }),
    h('h3', {}, '어떻게 켜나요'),
    rows([
      ['말로 부탁하기', all.length - typed.length, '평소처럼 말하면 Claude가 맞는 스킬을 알아서 켜요. 꼭 집어 쓰고 싶으면 /와 스킬 이름을 입력해요.'],
      ...(typed.length ? [['직접 입력하기', typed.length, `${typed.map(nameOf).join(', ')}. 이 스킬은 /로 직접 입력해야만 켜져요.`]] : []),
    ]),
    h('h3', {}, '스킬마다 무엇이 다른가요'),
    rows([
      ['지침서 길이', null, '길수록 다루는 내용이 많고, 켤 때 Claude가 읽는 양도 늘어요. ‘스킬 정보’ 키를 누르면 나와요. Claude Code 내장 스킬은 길이를 알 수 없어요.'],
      ['실행 프로그램', run.length, '글로 된 지침뿐 아니라 직접 돌리는 프로그램도 든 스킬이에요. 몇 개인지는 ‘스킬 정보’에 있어요.'],
    ]),
    ...(rest.length ? [h('h3', {}, '아직 설치하지 않은 스킬'),
      h('p', { class: 'quiet' }, `설치한 스킬과 같은 저장소, 그리고 눈여겨보는 저장소에 ${rest.length}개가 더 있어요. 키가 낮고 색이 옅으며 "설치 전"이라고 적혀 있어요. 눌러 보면 무엇을 하는 스킬인지와 설치 방법이 나와요.`)] : []));
}

// ---------------------------------------------------------------- 하고 싶은 일로 찾기

let asked = 0, typing, resultsOpen = false;

/** 아는 이름을 일부만 적어도 바로 찾는다. 몇 단계 안쪽에 있든 상관없다 */
const squash = (t) => t.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
function byName(text) {
  const q = squash(text);
  if (q.length < 2) return [];
  return data.skills.map((s) => ({ s, at: Math.min(...[s.name, s.call, s.ko].map((n) => squash(n).indexOf(q)).map((i) => (i < 0 ? 99 : i))) }))
    .filter((x) => x.at < 99).sort((a, b) => a.at - b.at || b.s.installed - a.s.installed).slice(0, 4).map((x) => ({ id: x.s.id }));
}

/** 입력창 위로 자라나는 결과 상자 (menu dropdown). 이미 열려 있으면 높이만 이어서 바꾼다. */
function showResults(...nodes) {
  const box = $('#results'), from = box.offsetHeight, was = resultsOpen;
  clearTimeout(later.get(box)); box.hidden = false; box.style.height = ''; box.replaceChildren(...nodes);
  resultsOpen = true;
  if (was) return resizeFrom(box, from);
  box.classList.remove('is-closing'); reflow(box); box.classList.add('is-open');
}
function hideResults() {
  const box = $('#results');
  asked++; keyboard?.setHits(null);
  if (resultsOpen) {
    resultsOpen = false; box.style.height = ''; box.classList.remove('is-open'); box.classList.add('is-closing');
    after(box, ms('--dropdown-close-dur'), () => { box.hidden = true; box.classList.remove('is-closing'); box.replaceChildren(); });
  }
  setInsets();
}

async function ask(text, fire) {
  const turn = ++asked;
  if (!text.trim()) return hideResults();
  let results;
  try { ({ results } = await api(`/api/match?q=${encodeURIComponent(text)}`)); } catch {
    if (turn === asked) showResults(h('p', {}, '서버와 연결이 끊겼어요. 터미널에서 python3 main.py를 다시 켜 주세요.'));
    return;
  }
  if (turn !== asked) return;                         // 더 늦게 친 글자의 답이 이미 왔다
  const named = byName(text);
  results = [...named, ...results.filter((r) => byId(r.id) && !(named.length && r.weak) && !named.some((n) => n.id === r.id))].slice(0, 5);
  const weak = results[0]?.weak;
  keyboard?.setHits(results.map((r) => r.id));         // 맞는 스킬이 든 키가 솟아오른다
  showResults(
    h('p', {}, !results.length ? '맞는 스킬을 찾지 못했어요. 스킬이 없어도 Claude에게 그냥 부탁하면 돼요.' : weak ? '딱 맞는 스킬은 없지만, 이런 스킬이 가까워요.' : named.length ? '이름이 맞는 스킬이 먼저 나와요.' : results.length > 1 ? '잘 맞는 순서예요.' : '이 스킬을 써 보세요.'),
    results.length ? h('ul', {}, results.map((r) => {
      const s = byId(r.id);
      return h('li', {}, h('button', { type: 'button', 'data-skill': s.id, onclick: (e) => { opener = e.currentTarget; go('skill', s.id, { from: `s:${s.id}`, focus: true }); } },
        dot(dotColor(useOf(s))), h('strong', {}, nameOf(s), off(s)), h('span', {}, about(s))));
    })) : '');
  if (fire && results.length && !weak && wide.matches) { opener = $('#ask-input'); go('skill', results[0].id, { from: `s:${results[0].id}` }); }
  else setInsets();
}

// ---------------------------------------------------------------- 시작

async function load(first) {
  const fresh = await api('/api/skills');
  const sign = (d) => d.skills.map((s) => `${s.id}:${s.installed}:${s.updated}:${s.collection}`).join();
  if (!first && sign(fresh) === sign(data)) return;
  const known = new Set(data.skills.filter((s) => s.installed).map((s) => s.id));
  const added = fresh.skills.filter((s) => s.installed && !known.has(s.id));
  data = fresh;
  const seen = new Set(); twins = new Set();
  for (const s of data.skills) { if (seen.has(s.name)) twins.add(s.name); seen.add(s.name); }
  const size = (key) => (a, b) => data.skills.filter((s) => s[key] === b.id).length - data.skills.filter((s) => s[key] === a.id).length;
  data.collections.sort(size('collection')); data.systems.sort(size('system'));      // 첫 판, 옆 줄, 목록이 모두 스킬이 많은 묶음부터
  drawIndex(); drawList();
  const open = current?.id; current = null;             // 열려 있던 설명도 새 내용으로 다시 만든다
  apply();
  if (open && !current) toast('보고 있던 스킬이 없어졌어요.');
  if (!first) toast(added.length ? `새 스킬을 찾았어요: ${added.map(nameOf).join(', ')}` : '바뀐 스킬 정보를 반영했어요.');
}

function wire() {
  $('#home').addEventListener('click', () => { hideResults(); go('all'); });
  for (const b of document.querySelectorAll('[data-group]')) b.addEventListener('click', () => setGrouping(b.dataset.group));
  $('#look-open').addEventListener('click', () => $('#look').showModal());
  for (const b of document.querySelectorAll('[data-look-to]')) b.addEventListener('click', () => setLook(b.dataset.lookTo));
  $('#still').addEventListener('change', (e) => setStill(e.target.checked));
  $('#guide-open').addEventListener('click', () => { drawGuide(); $('#guide').showModal(); $('#guide').scrollTop = 0; });
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  for (const b of document.querySelectorAll('[data-view-to]')) b.addEventListener('click', () => { setView(b.dataset.viewTo); apply(); });
  const input = $('#ask-input');
  $('#ask').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(typing); ask(input.value, true); });
  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => ask(input.value, false), 220); });
  for (const b of document.querySelectorAll('#samples button')) b.addEventListener('click', () => { input.value = b.textContent; ask(input.value, true); });
  addEventListener('hashchange', apply);
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.isComposing) return;
    if (e.key === 'Escape') { if (resultsOpen && document.activeElement === input) hideResults(); else back(); }
    if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); input.select(); }
  });
  new ResizeObserver(() => { setInsets(); keyboard?.resize(); }).observe($('#space'));
  document.addEventListener('touchstart', () => {}, { passive: true });       // iOS 에서 누름 효과가 보이게 한다
  let checked = Date.now();
  addEventListener('focus', () => { if (Date.now() - checked > 3000) { checked = Date.now(); load(false).catch(() => {}); } });
}

let look = 'candy';
function setLook(name, remember = true) {
  look = LOOKS[name] ? name : 'candy';
  document.body.dataset.look = look;
  $('meta[name="theme-color"]').content = LOOKS[look].mat;
  for (const b of document.querySelectorAll('[data-look-to]')) b.setAttribute('aria-pressed', String(b.dataset.lookTo === look));
  if (remember) keep.set('look', look);
  if (!data.skills.length) return;
  drawIndex(); drawList(); markIndex(here());
  if (current) $('#panel').style.setProperty('--c', dotColor(useOf(current)));
  keyboard?.setLook(look);
}
function setStill(on, remember = true) {
  calm.still = on; $('#still').checked = on; document.body.classList.toggle('still-mode', on);
  if (keyboard) { keyboard.calm = calm.matches; keyboard.wake(); }
  if (remember) keep.set('calm', on);
}

function startKeys() {
  try {
    keyboard = new Keyboard($('#space'), { onKey, onTip }, window.__keyboardEnv);      // 뒤의 값은 시험할 때만 있다
    window.__keyboard = keyboard;
    keyboard.setLook(look); keyboard.resize();
  } catch (e) {
    console.error(e);
    keyboard = null; document.body.classList.add('no-3d'); setView('list');
    toast('이 브라우저에서는 3D를 켤 수 없어서 목록으로 보여 드려요.');
  }
}

wire();
setLook(keep.get('look', 'candy'), false);
startKeys();
setStill(calm.still, false);
reduced.addEventListener('change', () => setStill(calm.still, false));
for (const b of document.querySelectorAll('[data-group]')) b.setAttribute('aria-pressed', String(b.dataset.group === grouping));
$('#boot').remove();
// 키에 새기는 글자는 그림으로 굳기 때문에 글꼴이 준비된 다음에 그린다. 글꼴이 늦으면 2초만 기다린다
Promise.race([document.fonts?.load('700 20px Pretendard', '가나다 Claude'), new Promise((r) => setTimeout(r, 2000))]).catch(() => {})
  .then(() => load(true)).catch((e) => { console.error(e); $('#count').textContent = ''; toast('스킬을 불러오지 못했어요. 터미널에서 python3 main.py를 켜고 새로고침해 주세요.', true); });
