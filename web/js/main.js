// 화면 전체의 흐름: 데이터 읽기, 주소(#) 관리, 메뉴와 목록과 설명 패널, 하고 싶은 일로 찾기.
import { Universe, countText } from './universe.js';

const $ = (s) => document.querySelector(s);
const wide = matchMedia('(min-width: 900px)');
const SOURCES = { personal: '직접 설치', plugin: '플러그인', app: 'Claude 앱 기본', builtin: 'Claude Code 내장', project: '프로젝트 전용', repo: '아직 설치하지 않음' };

let data = { systems: [], collections: [], skills: [] };   // systems 는 쓰임새, collections 는 출처가 같은 스킬 모음집
let universe = null;
let current = null;          // 열려 있는 스킬
let opener = null;           // 패널을 연 버튼 (닫으면 돌아갈 곳)
let steps = [];
let grouping = 'from';       // 목록을 묶는 기준: from(모음집) 또는 use(쓰임새)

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
const useOf = (skill) => data.systems.find((s) => s.id === skill.system);
const collectionOf = (id) => data.collections.find((c) => c.id === id);
const off = (s) => !s.installed && h('span', { class: 'off' }, '설치 전');      // 이름 옆에 붙는 표시
const dot = (color) => h('i', { class: 'dot', style: color && `--c:${color}` });
const repoLink = (c, text = c.repo) => h('a', { class: 'repo', href: c.url, target: '_blank', rel: 'noopener noreferrer', title: `GitHub에서 ${c.repo} 열기` }, text.split('/')[0], '/', h('wbr'), h('span', {}, text.split('/').slice(1).join('/'), icon(ICONS.out)));

// ---------------------------------------------------------------- 움직임: 시간 값은 css/transitions.css 에서 읽는다

const calm = matchMedia('(prefers-reduced-motion: reduce)');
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

// ---------------------------------------------------------------- 주소: #/ , #/from/<모음집> , #/skill/<스킬>

const route = () => {
  const [, kind, ...rest] = location.hash.replace(/^#/, '').split('/');
  return { kind: kind || 'all', id: decodeURIComponent(rest.join('/')) };
};
let pending = {};             // 다음 이동에만 쓰는 선택 사항 (신호 발사 여부 등)
function go(kind, id = '', opt = {}) {
  pending = opt;
  const next = kind === 'all' ? '#/' : `#/${kind}/${encodeURIComponent(id)}`;
  if (location.hash === next) apply(); else location.hash = next;
}

function apply() {
  const opt = pending; pending = {};
  const { kind, id } = route();
  const skill = kind === 'skill' ? byId(id) : null;
  const system = skill ? skill.collection : kind === 'from' && collectionOf(id) ? id : null;
  if (skill) openPanel(skill, opt); else closePanel();
  markIndex(system, skill?.id);
  setInsets();
  if (!universe) return;
  if (skill) universe.focusSkill(skill.id, { comet: opt.comet });
  else if (system) universe.focusSystem(system);
  else universe.focusAll();
}

function back() {
  const { kind, id } = route();
  if (kind === 'skill' && byId(id) && document.body.dataset.view === 'space') go('from', byId(id).collection);
  else if (kind !== 'all') go('all');
}

/** 메뉴, 패널, 입력창이 덮는 만큼을 3D 화면에 알려 준다. */
function setInsets() {
  const open = $('#panel').dataset.open === 'true';
  document.body.classList.toggle('has-panel', open);
  const ask = innerHeight - $(resultsOpen ? '#ask' : '.ask-box').getBoundingClientRect().top + (!resultsOpen && !open ? 46 : 12);
  const inset = wide.matches
    ? { left: 266, right: open ? $('#panel').offsetWidth + 24 : 24, top: 76, bottom: ask }
    : { left: 8, right: 8, top: 128, bottom: open ? $('#panel').offsetHeight + 6 : ask };
  document.documentElement.style.setProperty('--panel-w', wide.matches && open ? `${$('#panel').offsetWidth}px` : '0px');
  universe?.setInset(inset);
}

// ---------------------------------------------------------------- 왼쪽 메뉴와 목록

function drawIndex() {
  const have = data.skills.filter((s) => s.installed).length, rest = data.skills.length - have;
  swapText($('#count'), `설치한 스킬 ${have}개` + (rest ? `, 더 설치할 수 있는 스킬 ${rest}개` : ''));
  $('#index').replaceChildren(...data.collections.map((c) => {
    const mine = data.skills.filter((s) => s.collection === c.id);
    return h('section', { class: 'sys t-acc', 'data-system': c.id, 'data-open': 'false', style: `--c:${c.color}` },
      h('button', { type: 'button', class: 'sys-name t-press', 'aria-expanded': 'false', onclick: () => go(route().kind === 'from' && route().id === c.id ? 'all' : 'from', c.id) },
        dot(), h('span', {}, c.name), h('em', {}, mine.every((s) => s.installed) ? String(mine.length) : countText(mine))),
      h('div', { class: 't-acc-panel', inert: true }, h('div', { class: 't-acc-panel-inner' },
        c.url && repoLink(c),
        h('ul', {}, mine.map((s) => h('li', {}, h('button', { type: 'button', 'data-skill': s.id, title: useOf(s).name, class: !s.installed && 'is-off', onclick: (e) => pick(s.id, e.currentTarget) }, dot(useOf(s).color), s.ko, off(s))))))));
  }));
}

function markIndex(system, skill) {
  for (const sec of document.querySelectorAll('.sys')) {
    const on = sec.dataset.system === system;
    sec.classList.toggle('on', on); sec.dataset.open = String(on);
    sec.querySelector('.sys-name').setAttribute('aria-expanded', String(on));
    sec.querySelector('.t-acc-panel').inert = !on;
  }
  for (const b of document.querySelectorAll('[data-skill]')) {
    if (b.dataset.skill === skill) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
  if (!wide.matches) document.querySelector('.sys.on')?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
}

function drawList(animate = false) {
  const byUse = grouping === 'use', groups = byUse ? data.systems : data.collections;
  const tab = (id, text) => h('button', { type: 'button', 'aria-pressed': String(grouping === id), onclick: () => { if (grouping !== id) { grouping = id; drawList(true); $(`#list [data-group="${id}"]`).focus(); } }, 'data-group': id }, text);
  const old = $('#list .tabs');
  if (!old) $('#list').append(h('div', { class: 'tabs', role: 'group', 'aria-label': '묶는 기준' }, h('span', { class: 'tabs-pill', 'aria-hidden': 'true' }), tab('from', '모음집별'), tab('use', '쓰임새별')), h('div', { id: 'list-body' }));
  else for (const b of old.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.group === grouping));
  const sections = groups.map((g) => h('section', { style: `--c:${g.color}`, 'data-section': g.id },
    h('h2', {}, g.name), h('p', {}, g.desc, g.url && repoLink(g)),
    h('ul', {}, data.skills.filter((s) => (byUse ? s.system : s.collection) === g.id).map((s) => h('li', {},
      h('button', { type: 'button', class: !s.installed && 'is-off', 'data-skill': s.id, onclick: (e) => pick(s.id, e.currentTarget) },
        h('strong', {}, s.ko, off(s)), h('code', {}, s.name), h('span', {}, s.one), h('small', {}, byUse ? collectionOf(s.collection).name : h('span', {}, dot(useOf(s).color), useOf(s).name))))))));
  $('#list-body').replaceChildren(...sections);
  if (animate) { $('#list').scrollTop = 0; reveal($('#list-body'), sections); }
}

function pick(id, from) {
  opener = from ?? null;
  go('skill', id, { focus: !!from });
}

let resting;
function setView(view) {
  const list = view === 'list';
  document.body.dataset.view = view;
  $('#pages').dataset.page = list ? '2' : '1'; $('#list').inert = !list;
  clearTimeout(resting);
  if (universe && !list) universe.active = true;
  if (universe && list) resting = setTimeout(() => { universe.active = false; }, ms('--page-fade-dur') + 50);     // 다 사라진 뒤에 그리기를 쉰다
  for (const b of document.querySelectorAll('[data-view-to]')) b.setAttribute('aria-pressed', String(b.dataset.viewTo === view));
  setInsets();
}

// ---------------------------------------------------------------- 스킬 설명 패널

const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); for (const x of [].concat(d)) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', x); s.append(p); } return s; };
const ICONS = { copy: ['M9 9h10v11H9z', 'M5 15V4h10'], check: ['M5 12.5l4.5 4.5L19 7.5'], close: ['M6 6l12 12M18 6L6 18'], play: ['M8 5.5v13l10-6.5z'], pause: ['M8.5 6v12M15.5 6v12'], out: ['M9 6h9v9', 'M18 6L7 17'] };

function copyLine(text, cls = '', where = 'Claude') {
  const b = h('button', { type: 'button', class: 'copy t-press t-press--icon', 'data-state': 'idle', 'aria-label': `복사: ${text}` },
    h('span', { class: 'copy-a' }, icon(ICONS.copy)), h('span', { class: 'copy-b' }, icon(ICONS.check)));
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      b.dataset.state = 'copied'; toast(`복사했어요. ${where}에 붙여 넣으세요.`);
      setTimeout(() => { b.dataset.state = 'idle'; }, 1600);
    } catch { toast('복사하지 못했어요. 글자를 끌어서 직접 복사해 주세요.'); }
  });
  return h('div', { class: `line ${cls}` }, h('span', {}, text), b);
}

const length = (n) => (n >= 10000 ? `약 ${(n / 10000).toFixed(1)}만 자` : `약 ${(Math.round(n / 100) * 100).toLocaleString('ko')}자`);

function openPanel(s, { focus = false } = {}) {
  const home = collectionOf(s.collection), panel = $('#panel');
  const same = current?.id === s.id, before = !same && current ? panel.querySelector('.panel-body') : null;
  current = s;
  panel.style.setProperty('--c', home.color);
  const title = h('h2', { tabindex: '-1' }, s.ko);
  const playBtn = h('button', { type: 'button', class: 'play t-press', onclick: togglePlay }, iconPair(ICONS.play, ICONS.pause), h('span', { class: 't-text-swap' }));
  steps = s.steps.map(([t, d], i) => h('li', {}, h('button', { type: 'button', onclick: () => step(i, true) }, h('b', {}, String(i + 1)), h('span', {}, h('strong', {}, t), d && h('span', {}, d)))));
  const facts = [
    ['쓰임새', h('span', { class: 'use' }, dot(useOf(s).color), useOf(s).name)],
    ['출처', SOURCES[s.source] + (s.source === 'plugin' ? ` (${s.plugin})` : s.source === 'project' ? ` (${s.project})` : '')],
    ['저장소', home.url ? repoLink(home) : s.source === 'app' || s.source === 'builtin' ? 'GitHub 기록 없음 (프로그램에 포함)' : 'GitHub 기록 없음'],
    s.size && ['지침서 길이', length(s.size)],
    s.files && ['들어 있는 파일', `${s.files}개` + (s.scripts ? `, 그중 실행 프로그램 ${s.scripts}개` : '')],
    s.checked && ['저장소 확인', s.checked.replace(/(\d+)-0?(\d+)-0?(\d+)/, '$1년 $2월 $3일')],
  ].filter(Boolean);

  let ghost = null;
  if (before && !calm.matches) {                      // 보던 설명은 그 자리에서 흐려지고 새 설명이 그 위로 떠오른다
    ghost = before.cloneNode(true); ghost.classList.add('leaving'); ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
  }
  const top = before?.scrollTop ?? 0;
  panel.replaceChildren(
    h('div', { class: 'panel-top' },
      h('button', { type: 'button', class: 'crumb', onclick: () => go('from', s.collection) }, dot(), home.name),
      h('button', { type: 'button', class: 'close t-press t-press--icon', 'aria-label': '설명 닫기', onclick: back }, icon(ICONS.close))),
    h('div', { class: 'panel-body' },
      title, h('p', { class: 'real' }, s.name), h('p', { class: 'one' }, s.one),
      !s.enabled && h('p', { class: 'note' }, '지금은 Claude 앱에서 꺼 둔 스킬이에요.'),
      !s.installed && h('p', { class: 'note' }, '저장소에는 있지만 이 컴퓨터에는 아직 설치하지 않았어요. 설치하기 전에는 Claude에게 말해도 켜지지 않아요.'),
      !s.installed && h('section', {}, h('h3', {}, '설치하기'), s.install ? copyLine(s.install, 'code', '터미널') : h('p', { class: 'quiet' }, 'Claude 앱에서 이 플러그인을 업데이트하면 들어와요.'),
        s.install && h('p', { class: 'quiet after' }, `터미널에서 실행하거나, Claude에게 "${s.name} 스킬을 설치해 줘"라고 말하면 돼요.`)),
      !s.curated && h('p', { class: 'note' }, '아직 한국어 설명이 없어서 원문 설명을 그대로 보여 드려요. Claude에게 "ai_skill 설명집에 이 스킬을 추가해 줘"라고 하면 채울 수 있어요.'),
      s.say.length > 0 && !s.typed && h('section', {}, h('h3', {}, s.installed ? '이렇게 말하면 켜져요' : '설치한 다음에는 이렇게 말하면 켜져요'), s.say.map((t) => copyLine(t))),
      (s.installed || s.typed) && h('section', {}, h('h3', {}, !s.installed ? '설치한 다음에 직접 입력해야 켜져요' : s.typed ? '직접 입력해야만 켜져요' : '콕 집어 부르기'), copyLine(`/${s.call}`, 'code')),
      steps.length > 0 && h('section', { class: 'how' }, h('div', { class: 'how-top' }, h('h3', {}, s.curated ? '이런 순서로 일해요' : '지침서의 순서'), playBtn), h('ol', {}, steps)),
      s.next.length > 0 && h('section', {}, h('h3', {}, '이어서 쓰면 좋은 스킬'), h('div', { class: 'chips' }, s.next.map((id) => { const n = byId(id); return h('button', { type: 'button', class: 't-press', onclick: () => pick(id, title) }, dot(collectionOf(n.collection).color), n.ko, off(n)); }))),
      h('section', {}, h('h3', {}, '스킬 정보'), h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
        s.path ? h('button', { type: 'button', class: 'ghost t-press', onclick: () => showSource(s) }, '지침서 원문 보기') : s.page ? h('a', { class: 'repo', href: s.page, target: '_blank', rel: 'noopener noreferrer' }, 'GitHub에서 지침서 원문 보기', icon(ICONS.out)) : h('p', { class: 'quiet' }, 'Claude Code 안에 들어 있어서 따로 열어 볼 파일이 없어요. 버전에 따라 달라질 수 있어요.'))));
  panel.inert = false; panel.dataset.open = 'true';
  if (!same) { const body = panel.querySelector('.panel-body'); body.scrollTop = 0; reveal(body, [...body.children]); }
  if (ghost) { panel.append(ghost); ghost.scrollTop = top; reflow(ghost); ghost.classList.add('gone'); setTimeout(() => ghost.remove(), ms('--duration-fast')); }
  step(0, false, true);
  onPlay(false);
  playBtn.hidden = !universe || document.body.dataset.view === 'list';
  if (focus) title.focus({ preventScroll: true });
}

function closePanel() {
  const panel = $('#panel');
  if (panel.dataset.open !== 'true') return;
  const inside = panel.contains(document.activeElement);
  panel.dataset.open = 'false'; panel.inert = true; current = null; steps = [];
  if (inside && opener?.isConnected && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
}

function step(i, byHand, silent = false) {
  if (byHand && universe) { universe.autoplay = false; if (universe.playing) universe.play(false); }
  steps.forEach((li, k) => { li.classList.toggle('on', k === i); li.classList.toggle('past', k < i); li.firstChild.toggleAttribute('aria-current', k === i); });
  if (!silent) universe?.setStep(i);
}
function onPlay(on) {
  const b = document.querySelector('.play');
  if (!b) return;
  b.firstChild.dataset.state = on ? 'b' : 'a'; swapText(b.lastChild, on ? '멈추기' : '순서대로 보기');
}
function togglePlay() {
  if (!universe) return;
  if (universe.playing) return universe.play(false);
  step(0, false); universe.play(true);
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
  const links = (groups, key, open) => h('ul', { class: 'guide-uses' }, groups.map((g) => h('li', {}, h('button', { type: 'button', style: `--c:${g.color}`, onclick: () => { $('#guide').close(); open(g); } },
    dot(), h('strong', {}, g.name), h('em', {}, countText(data.skills.filter((s) => s[key] === g.id))), h('span', {}, g.desc)))));
  $('#guide-body').replaceChildren(
    h('h3', {}, '어디에서 왔나요'),
    h('p', { class: 'quiet' }, '같은 GitHub 저장소에서 온 스킬끼리 한 모음집으로 묶었어요. Claude 앱과 Claude Code에 든 스킬은 저장소 기록이 없어서 따로 묶었어요.'),
    links(data.collections, 'collection', (g) => { setView('space'); go('from', g.id); }),
    h('h3', {}, '무엇에 쓰나요'),
    h('p', { class: 'quiet' }, '스킬 이름 앞의 점 색이 쓰임새예요. 누르면 쓰임새별 목록이 열려요.'),
    links(data.systems, 'system', (g) => { grouping = 'use'; drawList(); go('all'); setView('list'); document.querySelector(`[data-section="${g.id}"]`)?.scrollIntoView({ block: 'start' }); }),
    h('h3', {}, '어떻게 켜나요'),
    rows([
      ['말로 부탁하기', all.length - typed.length, '평소처럼 말하면 Claude가 맞는 스킬을 알아서 켜요. 꼭 집어 쓰고 싶으면 /와 스킬 이름을 입력해요.'],
      ...(typed.length ? [['직접 입력하기', typed.length, `${typed.map((s) => s.ko).join(', ')}. 이 스킬은 /로 직접 입력해야만 켜져요.`]] : []),
    ]),
    h('h3', {}, '스킬마다 무엇이 다른가요'),
    rows([
      ['지침서 길이', null, '길수록 다루는 내용이 많고, 켤 때 Claude가 읽는 양도 늘어요. 짧은 스킬은 안쪽에 작게, 긴 스킬은 바깥쪽에 크게 나와요. Claude Code 내장 스킬은 길이를 알 수 없어서 크기가 모두 같아요.'],
      ['실행 프로그램', run.length, '글로 된 지침뿐 아니라 직접 돌리는 프로그램도 든 스킬이에요. 화면에서 고리를 두르고 있어요.'],
    ]),
    ...(rest.length ? [h('h3', {}, '아직 설치하지 않은 스킬'),
      h('p', { class: 'quiet' }, `설치한 스킬과 같은 저장소, 그리고 눈여겨보는 저장소에 ${rest.length}개가 더 있어요. 화면에서는 어둡게 나오고 이름 옆에 "설치 전"이 붙어요. 눌러 보면 무엇을 하는 스킬인지와 설치 방법이 나와요.`)] : []));
}

// ---------------------------------------------------------------- 하고 싶은 일로 찾기

let asked = 0, typing, resultsOpen = false;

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
  asked++;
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
  results = results.filter((r) => byId(r.id));
  const weak = results[0]?.weak;
  showResults(
    h('p', {}, !results.length ? '맞는 스킬을 찾지 못했어요. 스킬이 없어도 Claude에게 그냥 부탁하면 돼요.' : weak ? '딱 맞는 스킬은 없지만, 이런 스킬이 가까워요.' : results.length > 1 ? '잘 맞는 순서예요.' : '이 스킬을 써 보세요.'),
    results.length ? h('ul', {}, results.map((r) => {
      const s = byId(r.id);
      return h('li', {}, h('button', { type: 'button', 'data-skill': s.id, onclick: (e) => { opener = e.currentTarget; go('skill', s.id, { comet: true, focus: true }); } },
        dot(collectionOf(s.collection).color), h('strong', {}, s.ko, off(s)), h('span', {}, s.one)));
    })) : '');
  if (fire && results.length && !weak && wide.matches) { opener = $('#ask-input'); go('skill', results[0].id, { comet: true }); }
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
  drawIndex(); drawList(); setInsets();
  universe?.build(data);
  apply();
  if (!first) toast(added.length ? `새 스킬을 찾았어요: ${added.map((s) => s.ko).join(', ')}` : '바뀐 스킬 정보를 반영했어요.');
}

function wire() {
  $('#home').addEventListener('click', () => { hideResults(); go('all'); });
  $('#guide-open').addEventListener('click', () => { drawGuide(); $('#guide').showModal(); $('#guide').scrollTop = 0; });
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  for (const b of document.querySelectorAll('[data-view-to]')) b.addEventListener('click', () => { setView(b.dataset.viewTo); if (b.dataset.viewTo === 'space') apply(); });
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
  addEventListener('resize', setInsets);
  document.addEventListener('touchstart', () => {}, { passive: true });       // iOS 에서 누름 효과가 보이게 한다
  let checked = Date.now();
  addEventListener('focus', () => { if (Date.now() - checked > 3000) { checked = Date.now(); load(false).catch(() => {}); } });
}

/** 계속 움직이는 화면은 멈출 수 있어야 한다. 고른 값은 다음에도 기억한다. */
function setMotion(paused, remember = true) {
  if (universe) universe.paused = paused;
  const b = $('#motion');
  if (!b.firstChild) b.append(iconPair(ICONS.pause, ICONS.play), h('span', { class: 'word t-text-swap' }));
  b.setAttribute('aria-pressed', String(paused));
  b.firstChild.dataset.state = paused ? 'b' : 'a'; swapText(b.lastChild, paused ? '움직이기' : '멈추기');
  b.setAttribute('aria-label', paused ? '우주 움직임 다시 켜기' : '우주 움직임 멈추기');
  if (remember) try { localStorage.setItem('motion', paused ? 'off' : 'on'); } catch { /* 저장이 막혀 있으면 이번에만 적용 */ }
}

function startSpace() {
  try {
    universe = new Universe($('#space'), $('#labels'), {
      onSystem: (id) => go('from', id), onSkill: (id) => pick(id, null), onStep: (i, byHand) => step(i, byHand), onPlay,
      onRebuild: () => { universe.build(data); apply(); },
    });
    window.__universe = universe;
  } catch (e) {
    console.error(e);
    document.body.classList.add('no-3d'); setView('list');
    toast('이 브라우저에서는 3D를 켤 수 없어서 목록으로 보여 드려요.');
  }
}

wire();
startSpace();
$('#boot').remove();
let saved = null;
try { saved = localStorage.getItem('motion'); } catch { /* 위와 같음 */ }
setMotion(saved === 'off', false);
$('#motion').addEventListener('click', () => setMotion(!universe?.paused));
load(true).catch((e) => { $('#count').textContent = ''; toast('스킬을 불러오지 못했어요. 터미널에서 python3 main.py를 켜고 새로고침해 주세요.', true); });
