// 3D 키보드. layout.js 가 정한 자리에 키를 꽂고, 판이 바뀔 때 누른 키에서 다음 키들이 나오게 한다.
//
// 동작 순서
//  1. show(판) 이 키마다 '가야 할 값(goal)' 을 적는다. 직전 판에 같은 키가 있었으면 그 자리에서 출발한다.
//  2. tick() 이 용수철 계산으로 지금 값(cur)을 goal 쪽으로 조금씩 옮기고 한 장면을 그린다.
//  3. 모두 멈추면 그리기를 쉰다. 가만히 둔 화면은 그래픽카드를 쓰지 않는다.
//  4. 누르는 일은 키 위에 겹쳐 둔 진짜 <button> 이 맡는다. 그래서 탭 키, 화면 읽기 프로그램, 스크롤이 그대로 된다.
import * as THREE from '../vendor/three/three.module.min.js';
import { LOOKS, blend, groupColors, readable } from './palette.js';
import { nextKey } from './layout.js';

const PX = .01;                       // 화면 1픽셀 = 3D 공간의 0.01
const FOV = 20, CAP_H = .42, REST = .13;
const LIP_X = .17, LIP_Z = .15;       // 키 바닥보다 윗면이 얼마나 작은지
const FONT = 'Pretendard, system-ui, sans-serif';
const CH = { x: 0, y: 1, z: 2, s: 3, sy: 4, dim: 5 }, N = 6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 임계 감쇠 용수철 한 걸음. 가던 중에 목표가 바뀌어도 속도를 이어받아 튀지 않는다. */
function spring(cur, vel, i, goal, w, dt) {
  const e = Math.exp(-w * dt), d = cur[i] - goal, t = (vel[i] + w * d) * dt;
  vel[i] = (vel[i] - w * t) * e; cur[i] = goal + (d + t) * e;
  if (Math.abs(cur[i] - goal) > 5e-4 || Math.abs(vel[i]) > 5e-3) return true;
  cur[i] = goal; vel[i] = 0;
  return false;
}

// ---------------------------------------------------------------- 모양

/** 위로 갈수록 좁아지고 윗면이 살짝 파인 키캡. uv 는 윗면을 0~1 로 덮는다. */
function capGeometry(w, d) {
  const W = w - .07, D = d - .07, TW = w - LIP_X, TD = d - LIP_Z;
  const ring = (a, b, r) => { const out = []; for (const [sx, sz, q] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 5; k++) { const t = (q + k / 5) * Math.PI / 2; out.push([sx * (a / 2 - r) + Math.cos(t) * r, sz * (b / 2 - r) + Math.sin(t) * r]); } return out; };
  const rows = [[W, D, .09, 0], [W - .01, D - .01, .09, .05], [TW + .07, TD + .06, .12, CAP_H - .07], [TW + .04, TD + .035, .12, CAP_H - .025], [TW, TD, .11, CAP_H - .006], [TW - .05, TD - .05, .1, CAP_H]];
  for (const k of [.8, .55, .28]) rows.push([(TW - .05) * k, (TD - .05) * k, .1 * k, CAP_H - .03 * (1 - k * k)]);
  const pos = [], uv = [], top = [], idx = [], n = 24;
  rows.forEach(([a, b, r, y], j) => ring(a, b, r).forEach(([x, z]) => { pos.push(x, y, z); uv.push(x / TW + .5, z / TD + .5); top.push(j >= 4 ? 1 : 0); }));
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c = a + n, e = b + n; idx.push(a, c, b, b, c, e); }
  const mid = pos.length / 3, last = (rows.length - 1) * n;             // 가운데 점 하나로 윗면을 막는다
  pos.push(0, CAP_H - .03, 0); uv.push(.5, .5); top.push(1);
  for (let i = 0; i < n; i++) idx.push(last + i, mid, last + (i + 1) % n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** 모서리가 둥근 상자 */
function slab(w, h, d, r, bevel) {
  const s = new THREE.Shape(), a = w / 2 - bevel, b = d / 2 - bevel; r = Math.min(r, a, b);
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
  return new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, bevel, 0);
}

// ---------------------------------------------------------------- 키에 새기는 글자. 크기는 화면 픽셀로 적는다.

/** 낱말 단위로 줄을 바꾸고, max 줄을 넘으면 말줄임표를 붙인다. 긴 파일명은 붙임표 뒤에서, 그것도 없으면 중간에서 끊는다. */
export function wrap(x, text, font, width, max = 9) {
  x.font = font;
  const words = text.split(' ').flatMap((w) => {
    if (x.measureText(w).width <= width) return [w];
    const out = []; let part = '';
    for (const c of w) { if (part && x.measureText(part + c).width > width) { const cut = Math.max(...['-', ':', '_', '/'].map((m) => part.lastIndexOf(m))) + 1; out.push(cut > 2 ? part.slice(0, cut) : part); part = cut > 2 ? part.slice(cut) : ''; } part += c; }
    return [...out.map((p) => p + '\u0000'), part];            // \u0000: 앞 조각과 띄어 쓰지 않고 다음 줄로 넘긴다
  });
  const lines = [];
  let open = false;
  for (const w of words) {
    const t = w.replace('\u0000', ''), join = `${lines.at(-1)} ${t}`;
    if (open && x.measureText(join).width <= width) lines[lines.length - 1] = join; else lines.push(t);
    open = !w.endsWith('\u0000');
  }
  if (lines.length <= max) return lines;
  let last = lines[max - 1];
  while (last && x.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  return [...lines.slice(0, max - 1), `${last.trimEnd()}…`];
}

/** 칸에 들어가는 가장 큰 글자 크기를 찾는다. 파일명은 붙임표나 쌍점 뒤에서 줄을 바꿀 수 있다 */
function fit(x, text, weight, width, height, big, small, max) {
  for (let size = big; ; size -= .5) {
    const font = `${weight} ${size}px ${FONT}`, lines = wrap(x, text, font, width, 99);
    if (size <= small) return { font, size, lines: wrap(x, text, font, width, max) };
    if (lines.length <= max && lines.length * size * 1.2 <= height && lines.every((l) => x.measureText(l).width <= width) && !text.split(/ |(?<=[-:_/])/).some((w) => x.measureText(w).width > width)) return { font, size, lines };
  }
}

function write(x, lines, font, color, left, top, step) { x.font = font; x.fillStyle = color; lines.forEach((l, i) => x.fillText(l, left, top + step * (i + .5))); return top + step * lines.length; }

/** 키 하나의 윗면을 그린다. c 는 그 키의 색 { cap, ink, soft } */
function paint(x, k, w, h, c) {
  const pad = w < 130 ? 7 : w < 200 ? 11 : 15, W = w - pad * 2;
  x.textBaseline = 'middle'; x.textAlign = 'left';
  if (k.kind === 'group') {
    const size = clamp(w * .1, 17, 27), name = fit(x, k.label, 800, W, h * .5, size, 15, 2), y = write(x, name.lines, name.font, c.ink, pad, pad - 3, name.size * 1.24);
    const small = w < 200 ? 13 : 14.5, step = small * 1.4, font = `650 ${small}px ${FONT}`;
    const names = inside(x, k, font, W, Math.min(2, Math.floor((h - y - pad + 4) / step)));              // 들어가기 전에 안에 무엇이 있는지 보이도록 실제 스킬 이름을 적는다
    const plain = `550 ${small}px ${FONT}`, note = wrap(x, k.note, plain, W);
    if (k.note && y + (note.length + names.length) * step + 8 <= h - pad) write(x, note, plain, c.ink, pad, y + 2, step);      // 설명은 통째로 들어갈 때만 적는다
    write(x, names, font, c.ink, pad, h - pad + 2 - names.length * step, step);
  } else if (k.kind === 'space') {
    const a = `750 ${w < 420 ? 16 : 18}px ${FONT}`, b = `500 ${w < 420 ? 14 : 15}px ${FONT}`;
    x.font = a; const wa = x.measureText(k.label).width; x.font = b; const wb = x.measureText(k.count).width, left = (w - wa - wb - 10) / 2;
    write(x, [k.label], a, c.ink, left, 0, h); write(x, [k.count], b, c.soft, left + wa + 10, 0, h);
  } else if (k.kind === 'mini') {
    const sub = k.sub ? 17 : 0, t = fit(x, k.label, 750, W, h - 6 - sub, w > 150 ? 16 : 14.5, 11.5, 2), all = t.lines.length * t.size * 1.18 + sub;
    const y = write(x, t.lines, t.font, c.ink, pad, (h - all) / 2, t.size * 1.18);
    if (sub) write(x, wrap(x, k.sub, `500 12.5px ${FONT}`, W, 1), `500 12.5px ${FONT}`, c.soft, pad, y, sub);
  } else if (k.kind === 'skill') {
    const t = fit(x, k.label, 780, W, 44, w < 190 ? 16 : 17.5, 14, 2), small = w < 190 ? 12.5 : 13.5;
    let y = write(x, t.lines, t.font, c.ink, pad, pad - 2, t.size * 1.22) + 2;
    if (k.sub) y = write(x, wrap(x, k.sub, `650 ${small}px ${FONT}`, W, 1), `650 ${small}px ${FONT}`, c.body, pad, y, small * 1.5) + 1;
    const font = `450 ${small}px ${FONT}`;
    write(x, wrap(x, k.note, font, W, Math.max(1, Math.floor((h - y - pad + 4) / (small * 1.42)))), font, c.soft, pad, y, small * 1.42);
  } else if (k.kind === 'hero') {
    const big = clamp(Math.min(w * .062, h * .2), 21, 38), t = h < 130 ? fit(x, k.label, 800, W, h * .5, big, 14, 1) : fit(x, k.label, 800, W, h * .5, big, 18, 2), small = w < 420 ? 13.5 : 16, left = pad + (w > 420 ? 9 : 0);
    let y = write(x, t.lines, t.font, c.ink, left, pad + (h > 130 ? 6 : 0), t.size * 1.24) + 2;
    if (k.sub && h > 76) y = write(x, wrap(x, k.sub, `650 ${small + 1}px ${FONT}`, W, 1), `650 ${small + 1}px ${FONT}`, c.ink, left, y, small * 1.6);
    const font = `500 ${small}px ${FONT}`, foot = k.hint ? small * 1.6 : 0, room = Math.floor((h - y - pad - foot) / (small * 1.48));
    if (room > 0) write(x, wrap(x, k.note, font, W - (w > 420 ? 30 : 0), room), font, c.ink, left, y, small * 1.48);
    x.font = `700 ${small}px ${FONT}`;
    if (k.hint) write(x, [x.measureText(k.hint).width <= W ? k.hint : k.hintShort], `700 ${small}px ${FONT}`, c.ink, left, Math.max(y - 2, h - pad - foot), foot);
  } else {                                                       // part, step, act, next: 짧은 이름과 작은 설명
    const num = k.num ? `${k.num}  ` : '', t = fit(x, num + k.label, 700, W, k.note ? h - 22 : h - 8, clamp(w * .1, 14, 18), 12, w < 110 ? 3 : 2), small = 13;
    const note = k.note && h > 52 ? wrap(x, k.note, `500 ${small}px ${FONT}`, W, Math.max(1, Math.floor((h - 14 - t.lines.length * t.size * 1.22) / (small * 1.35)))) : [];
    const all = t.lines.length * t.size * 1.22 + (note.length ? 3 + note.length * small * 1.35 : 0), y = write(x, t.lines, t.font, c.ink, pad, (h - all) / 2, t.size * 1.22);
    write(x, note, `500 ${small}px ${FONT}`, c.soft, pad, y + 3, small * 1.35);
  }
}

/** 'brainstorming, writing-plans 외 13개' 처럼 max 줄 안에 들어가는 만큼만 이름을 적는다 */
function inside(x, k, font, W, max) {
  for (let n = Math.min(4, k.names.length); n > 0; n--) {
    const rest = k.total - n, text = k.names.slice(0, n).join(', ') + (rest ? ` 외 ${rest}개` : ''), lines = wrap(x, text, font, W, 99);
    if (lines.length <= max) return lines;
  }
  return [k.count];
}

// ---------------------------------------------------------------- 키보드

export class Keyboard {
  /** host 는 화면이 들어갈 상자. env 를 넘기면 브라우저가 없어도 같은 코드로 그려 볼 수 있다. */
  constructor(host, { onKey, onTip }, env = null) {
    Object.assign(this, { host, onKey, onTip, look: LOOKS.candy, calm: false, hits: null, down: new Set(), held: null, over: null, places: new Map() });
    this.env = env ?? {
      renderer: new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }),
      canvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }),
      texture: (cv) => { const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); return t; },
      ratio: () => Math.min(devicePixelRatio || 1, 2),
    };
    this.renderer = this.env.renderer;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = this.env.ratio(); this.renderer.setPixelRatio(this.ratio);
    this.size = { w: 1, h: 1 }; this.inset = { left: 0, right: 0, top: 0, bottom: 0 };
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200); this.probe = this.camera.clone();
    this.eye = { cur: new Float32Array(2), vel: new Float32Array(2), goal: new Float32Array(2) };         // 바라보는 앞뒤 자리와 기울기
    this.shift = { cur: new Float32Array(2), vel: new Float32Array(2), goal: new Float32Array(2) };       // 메뉴와 설명 창에 가려지지 않는 쪽으로 비켜난 거리
    this.sky = new THREE.HemisphereLight('#ffffff', this.look.mat, 1.5);
    this.sun = new THREE.DirectionalLight('#fff6e8', 2.1); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow, { radius: 4, normalBias: .03, bias: -.0006 }); Object.assign(this.sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 60 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .28 }));
    floor.position.y = -.5; floor.receiveShadow = true;
    this.scene.add(this.sky, this.sun, this.sun.target, floor);
    this.m = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
    this.build();
  }

  /** 그림판 위에 스크롤 상자를 겹친다. 판이 길면 이 상자가 스크롤되고, 3D 카메라가 그만큼 따라간다. */
  build() {
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    this.scroller = document.createElement('div'); this.scroller.className = 'scroller'; this.scroller.tabIndex = -1;
    this.sheet = document.createElement('div'); this.sheet.className = 'sheet-3d'; this.sheet.setAttribute('role', 'group');
    this.scroller.append(this.sheet); this.host.append(canvas, this.scroller);
    this.scroller.addEventListener('scroll', () => this.scrolled(), { passive: true });
    this.sheet.addEventListener('keydown', (e) => this.arrows(e));
    canvas.addEventListener('webglcontextrestored', () => this.render());
  }

  set active(on) { this.resting = !on; if (on) this.wake(); }
  setInset(inset) { this.inset = inset; }
  setLook(name) { this.look = LOOKS[name] ?? LOOKS.candy; if (this.make) this.render(); }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || (w === this.size.w && h === this.size.h)) return;
    this.size = { w, h }; this.renderer.setSize(w, h, false);
    if (this.make) this.render();
  }

  // ------------------------------------------------------------ 카메라. 화면 가운데에서 3D 1단위가 늘 100픽셀(아주 큰 화면에서는 zoom 배)이 되게 거리를 맞춘다.

  get zoom() { return clamp(Math.min(this.size.w / 1500, this.size.h / 900), 1, 1.6); }

  get far() { return ((this.size.h / 2 / Math.tan((FOV * Math.PI) / 360)) * PX) / this.zoom; }
  /** 바라보는 곳에서 화면 위아래로 y픽셀 떨어진 곳이 판 위에서는 얼마나 앞뒤인지 */
  ahead(y, tilt) { const D = this.far; return (y * D) / ((D * Math.sin(tilt) * this.zoom) / PX + y * Math.cos(tilt)); }
  /** 가려지지 않은 화면에 들어가는 판의 크기(픽셀). 판마다 기울기가 달라서 layout 을 부를 때 함께 쓴다. */
  room(tilt) {
    const { w, h } = this.size, i = this.inset, half = Math.max(70, (h - i.top - i.bottom) / 2);
    return { w: Math.max(240, ((w - i.left - i.right) * (w < 900 ? .94 : .955)) / this.zoom), h: (this.ahead(half, tilt) - this.ahead(-half, tilt)) / PX };
  }
  aim(camera, z, tilt, sx, sy) {
    const { w, h } = this.size, D = this.far;
    camera.aspect = w / h; camera.near = Math.max(.5, D - 12); camera.far = D + 40;
    camera.position.set(0, Math.sin(tilt) * D, z + Math.cos(tilt) * D); camera.lookAt(0, 0, z);
    camera.setViewOffset(w, h, sx, sy, w, h); camera.updateMatrixWorld();
  }

  // ------------------------------------------------------------ 판 바꾸기

  /** make(room) 은 판을 만드는 함수다. 창 크기가 바뀌면 같은 함수를 다시 불러 배치를 새로 한다.
   *  from 은 이동의 기준이 되는 키 이름들. 그 키에서 새 키들이 나오고, 뒤로 갈 때는 그 키로 모인다. */
  show(name, make, { from = [], focus = false } = {}) {
    if (this.name) this.places.set(this.name, this.scroller.scrollTop);
    const fresh = this.name !== name;
    this.name = name; this.make = make;
    this.render({ from, focus, move: true, fresh });
  }

  render({ from = [], focus = false, move = false, fresh = false } = {}) {
    if (this.size.w < 2) return;
    const old = this.board, tilt0 = this.make(this.room(1.2)).tilt, board = this.make(this.room(tilt0)), held = this.sheet.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    this.clear(this.ghost); this.ghost = null;
    board.keys = board.keys.map((k) => ({ ...k, x: (k.x + board.pad - board.W / 2) * PX, z: (k.z + board.pad - board.D / 2) * PX, w: k.w * PX, d: k.d * PX }));
    this.board = board; this.at = new Map(board.keys.map((k) => [k.id, k]));
    this.makeCase(board, move ? old : null); this.makeCaps(board);

    const was = new Map((old?.keys ?? []).map((k) => [k.id, k])), pivot = from.map((id) => this.at.get(id)).find(Boolean), left = from.map((id) => was.get(id)).find(Boolean);
    const origin = pivot ? [pivot.x, pivot.z] : left ? [left.cur[0], left.cur[2]] : null;
    for (const k of board.keys) {
      const o = was.get(k.id);
      k.cur = new Float32Array(N); k.vel = new Float32Array(N); k.goal = new Float32Array(N); k.push = new Float32Array(1); k.pushV = new Float32Array(1); k.wait = 0;
      this.target(k);
      k.cur.set(k.goal);
      if (!move) { if (o) k.cur[CH.dim] = o.cur[CH.dim]; continue; }
      if (o) { k.cur.set(o.cur); k.vel.set(o.vel); k.cur[CH.s] = Math.min(3, (o.w * o.cur[CH.s]) / k.w); if (k.w !== o.w) k.cur[CH.y] += .25; continue; }
      const far = origin ? Math.hypot(k.x - origin[0], k.z - origin[1]) : (k.x + board.W * PX / 2) * .8 + 1;
      if (origin) { k.cur[CH.x] = origin[0] + (k.x - origin[0]) * .35; k.cur[CH.z] = origin[1] + (k.z - origin[1]) * .35; }
      k.cur[CH.s] = .2; k.cur[CH.y] = origin ? .1 : 1.1; k.wait = Math.min(.22, far * .022);
    }
    if (old) { if (move) this.retire(old, origin); else this.clear(old); }

    // 카메라와 스크롤
    const { w, h } = this.size, i = this.inset, half = Math.max(70, (h - i.top - i.bottom) / 2), D = board.D * PX;
    const up = this.ahead(-half, board.tilt), low = this.ahead(half, board.tilt);
    board.z0 = D <= low - up + .02 ? -(up + low) / 2 : -D / 2 - up; board.z1 = D <= low - up + .02 ? board.z0 : D / 2 - low;
    board.travel = ((board.z1 - board.z0) / PX) * Math.sin(board.tilt) * this.zoom;
    this.shift.goal.set([(i.right - i.left) / 2, (i.bottom - i.top) / 2]);
    this.sheet.style.height = `${h + board.travel}px`; this.sheet.setAttribute('aria-label', board.title ?? '');
    this.makeButtons(board);
    const top = fresh ? this.places.get(this.name) ?? 0 : this.scroller.scrollTop;
    this.scroller.scrollTop = focus || pivot ? top : fresh ? 0 : top;
    this.look3d(true);
    if (pivot && fresh) this.bring(pivot); else if (fresh) this.toHit();
    if (!move || !old) { this.eye.cur.set(this.eye.goal); this.shift.cur.set(this.shift.goal); this.eye.vel.fill(0); this.shift.vel.fill(0); }
    const next = focus ? (pivot ?? board.keys.find((k) => k.button)) : held ? this.at.get(held) ?? pivot ?? board.keys.find((k) => k.button) : null;
    next?.button?.focus({ preventScroll: true });
    this.wake();
  }

  /** 지금 상태에서 이 키가 있어야 할 자리. 찾은 키는 떠오르고, 설치 전인 키는 낮게 깔린다. */
  target(k) {
    const ids = k.skills ?? (k.skill && k.kind !== 'hero' ? [k.skill] : null), hit = !!this.hits && !!ids?.some((id) => this.hits.has(id)), step = this.down.has(k.id), down = k.on || step;
    k.goal.set([k.x, REST + (hit ? .42 : 0) + (this.over === k.id && !down ? .05 : 0) - (down ? .16 : 0), k.z, 1, k.low ? .5 : 1, step ? -1 : this.hits && ids && !hit ? .42 : 0]);
  }
  retarget() { for (const k of this.board?.keys ?? []) this.target(k); this.wake(); }
  /** 찾은 스킬이 든 키를 띄운다 */
  setHits(ids) { this.hits = ids?.length ? new Set(ids) : null; this.retarget(); this.toHit(); }
  /** 긴 판에서 첫 결과가 안 보이면 거기까지 올려 준다. 아래쪽은 결과 상자에 가려지므로 위쪽 절반에 둔다 */
  toHit() {
    const first = this.hits && [...this.hits][0], k = first && this.board?.keys.find((x) => x.skill === first && x.box), top = this.scroller.scrollTop;
    if (k && this.board.travel > 0 && (k.box.y - top < this.inset.top || k.box.y - top > this.size.h * .45)) this.scroller.scrollTop = k.box.y - this.inset.top - 46;
  }
  /** 순서대로 보기에서 지금 단계의 키를 눌린 채로 둔다 */
  setDown(ids) { this.down = new Set(ids); this.retarget(); }

  /** 물러나는 판은 기준 키 쪽으로 모이며 사라진다 */
  retire(old, origin) {
    for (const k of old.keys) {
      if (this.at.has(k.id)) { k.gone = true; continue; }                          // 같은 키가 새 판으로 옮겨 갔다
      k.goal.set([origin ? k.cur[0] + (origin[0] - k.cur[0]) * .4 : k.cur[0], -.25, origin ? k.cur[2] + (origin[1] - k.cur[2]) * .4 : k.cur[2], 0, 1, k.cur[5]]); k.wait = 0;
    }
    this.scene.remove(old.shell); this.dispose(old.shell); old.shell = null;
    this.ghost = old;
  }

  dispose(o) { o?.traverse((m) => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } }); }
  clear(board) {
    if (!board) return;
    for (const set of board.sets) { this.scene.remove(set.mesh); set.mesh.geometry.dispose(); set.mesh.material.dispose(); set.mesh.dispose(); set.map.dispose(); }
    if (board.shell) { this.scene.remove(board.shell); this.dispose(board.shell); }
  }

  // ------------------------------------------------------------ 몸통과 키 만들기

  makeCase(board, old) {
    const { look } = this, g = board.shell = new THREE.Group(), W = board.W * PX, D = board.D * PX, at = (v, all) => (v + board.pad) * PX - all / 2;
    const body = new THREE.Mesh(slab(W + .1, .62, D + .1, .3, .09), new THREE.MeshStandardMaterial({ color: look.shell, roughness: .5 }));
    body.position.y = -.5; body.castShadow = body.receiveShadow = true; g.add(body);
    for (const r of board.wells) {
      const color = r.tint && board.color ? board.color : blend(look.shell, look.print, look === LOOKS.night ? .08 : .2);
      const m = new THREE.Mesh(slab(r.w * PX + .05, .08, r.d * PX + .05, .1, .02), new THREE.MeshStandardMaterial({ color, roughness: .9 }));
      m.position.set(at(r.x + r.w / 2, W), .065, at(r.z + r.d / 2, D)); m.receiveShadow = true; g.add(m);
    }
    for (const s of board.signs) { const m = this.sign(s); m.position.set(at(s.x, W), s.on ? .16 : .13, at(s.z, D)); g.add(m); }
    board.grow = { cur: new Float32Array(old ? [old.W / board.W, old.D / board.D] : [1, 1]), vel: new Float32Array(2) };
    this.scene.add(g);
    this.scene.background = new THREE.Color(look.mat); this.sky.groundColor.set(look.mat);
  }

  /** 몸통에 찍힌 글자 한 줄 */
  sign({ text, sub = '', size, max = 2000 }) {
    const { look } = this, r = this.ratio * this.zoom * 1.25, probe = this.env.canvas(8, 8).getContext('2d'), a = `700 ${size}px ${FONT}`, b = `500 ${size * .92}px ${FONT}`;
    probe.font = a; const wa = probe.measureText(text).width; probe.font = b; const wb = sub ? probe.measureText(sub).width + 7 : 0, w = Math.ceil(wa + wb + 2), h = Math.ceil(size * 1.5), cv = this.env.canvas(Math.ceil(w * r), Math.ceil(h * r)), x = cv.getContext('2d');
    x.scale(r, r); x.textBaseline = 'middle'; write(x, [text], a, look.print, 0, 0, h); if (sub) write(x, [sub], b, blend(look.print, look.shell, .22), wa + 7, 0, h);
    const k = Math.min(1, max / w), geo = new THREE.PlaneGeometry(w * k * PX, h * k * PX); geo.translate((w * k * PX) / 2, 0, 0); geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.env.texture(cv), transparent: true, depthWrite: false, toneMapped: false }));
  }

  /** 키 하나의 색. 설명까지 적는 키는 밝은 바탕, 이름만 적는 키는 기능 색 */
  colors(k) {
    const { look } = this;
    if (k.on) return { cap: look.down, ink: look.onDown, soft: look.onDown };
    if (k.kind === 'group') { const g = groupColors(look, k.group); return { cap: g.cap, ink: g.ink, soft: g.ink }; }
    const use = k.use && { cap: look.cap[k.use.id] ?? look.cap.unknown, on: look.on[k.use.id] ?? look.on.unknown, hue: look.hue[k.use.id] ?? look.hue.unknown };
    if (k.low && k.kind !== 'hero') return { cap: look.off, ink: readable(use ? use.hue : look.ink, look.off), soft: readable(look.soft, look.off), body: readable(look.ink, look.off) };
    if (use && k.kind !== 'skill') return { cap: use.cap, ink: use.on, soft: use.on };
    return { cap: look.key, ink: use ? use.hue : look.ink, soft: look.soft, body: look.ink };
  }

  /** 크기가 같은 키끼리 한 묶음으로 만든다. 글자는 묶음마다 그림 한 장에 모아서, 키가 111개여도 그리기 명령은 몇 번이면 된다. */
  makeCaps(board) {
    const sets = new Map();
    for (const k of board.keys) { const id = `${k.w.toFixed(3)}x${k.d.toFixed(3)}`; if (!sets.has(id)) sets.set(id, []); sets.get(id).push(k); }
    board.sets = [...sets.values()].map((keys) => {
      const { w, d } = keys[0], tw = (w - LIP_X) / PX, td = (d - LIP_Z) / PX, r = Math.min(this.ratio * this.zoom * 1.2, 4096 / tw, Math.sqrt((4096 * 3600) / (tw * td * keys.length)));
      const cw = Math.ceil(tw * r), ch = Math.ceil(td * r), cols = Math.max(1, Math.min(keys.length, Math.floor(4096 / cw))), rows = Math.ceil(keys.length / cols), cv = this.env.canvas(cols * cw, rows * ch), x = cv.getContext('2d');
      const cell = new Float32Array(keys.length * 2), dim = new Float32Array(keys.length);
      keys.forEach((k, i) => {
        const c = k.color = this.colors(k), a = i % cols, b = Math.floor(i / cols);
        x.save(); x.beginPath(); x.rect(a * cw, b * ch, cw, ch); x.clip(); x.translate(a * cw, b * ch); x.fillStyle = c.cap; x.fillRect(0, 0, cw, ch); x.scale(cw / tw, ch / td); paint(x, k, tw, td, c); x.restore();
        cell.set([a, b], i * 2); k.tone = new THREE.Color(c.cap);
      });
      const map = this.env.texture(cv), geo = capGeometry(w, d), skin = new THREE.MeshStandardMaterial({ roughness: .62 });
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
      const fade = new THREE.InstancedBufferAttribute(dim, 1); geo.setAttribute('aDim', fade);
      const pale = new THREE.Color(this.look.dim), glow = new THREE.Color(this.look.glow), lift = new THREE.Color(this.look.lift);
      skin.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { atlas: { value: map }, grid: { value: new THREE.Vector2(cols, rows) }, pale: { value: pale }, glow: { value: glow }, lift: { value: lift } });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell; attribute float aTop; attribute float aDim; varying vec2 vCell; varying vec2 vSpot; varying float vTop; varying float vDim;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = aCell; vSpot = uv; vTop = aTop; vDim = aDim;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D atlas; uniform vec2 grid; uniform vec3 pale; varying vec2 vCell; varying vec2 vSpot; varying float vTop; varying float vDim; uniform vec3 glow; uniform vec3 lift;')
          .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 face = texture2D(atlas, (vCell + clamp(vSpot, .004, .996)) / grid).rgb;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vDim < 0. ? mix(face, face * glow + lift, -vDim) : mix(face, pale, vDim), step(.5, vTop));');
      };
      const mesh = new THREE.InstancedMesh(geo, skin, keys.length);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.scene.add(mesh);
      return { keys, mesh, map, fade, pale, glow, lift };
    });
  }

  // ------------------------------------------------------------ 키 위에 겹쳐 둔 진짜 버튼

  makeButtons(board) {
    this.over = null; this.onTip?.(null);
    this.sheet.replaceChildren(...board.keys.map((k) => {
      if (k.still) return null;
      const b = k.button = document.createElement('button');
      b.type = 'button'; b.className = 'key'; b.dataset.key = k.id; b.setAttribute('aria-label', k.say ?? k.label);
      if (k.on !== undefined) b.setAttribute('aria-pressed', String(!!k.on));
      const hold = (on) => { this.held = on ? k.id : this.held === k.id ? null : this.held; this.wake(); };
      const hover = (on) => { if (on === (this.over === k.id)) return; this.over = on ? k.id : null; this.retarget(); this.onTip?.(on ? k : null, b); };
      b.addEventListener('pointerdown', () => hold(true));
      for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'blur', 'keyup']) b.addEventListener(t, () => hold(false));
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') hold(true); });
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover(true); });
      b.addEventListener('pointerleave', () => hover(false));
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) hover(true); });
      b.addEventListener('blur', () => hover(false));
      b.addEventListener('click', (e) => this.onKey(k, e));
      return b;
    }).filter(Boolean));
  }

  /** 스크롤한 만큼 카메라가 볼 곳을 정하고, 버튼을 키 윗면에 맞춘다. 버튼은 움직임이 끝날 자리에 바로 놓여서 기다리지 않고 누를 수 있다. */
  look3d(all) {
    const b = this.board, top = this.scroller.scrollTop, z = b.z0 + (b.travel > 0 ? clamp(top / b.travel, 0, 1) * (b.z1 - b.z0) : 0), { w, h } = this.size, v = this.p;
    this.eye.goal.set([z, b.tilt]);
    this.aim(this.probe, z, b.tilt, this.shift.goal[0], this.shift.goal[1]);
    if (all || b.travel > 0) for (const k of b.keys) {
      if (!k.button) continue;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { v.set(k.x + (sx * (k.w - .1)) / 2, REST + CAP_H * (k.low ? .5 : 1), k.z + (sz * (k.d - .1)) / 2).project(this.probe); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      k.box = { x: x0, y: y0 + top, w: x1 - x0, h: y1 - y0 };
      k.button.style.cssText = `left:${x0.toFixed(1)}px;top:${(y0 + top).toFixed(1)}px;width:${(x1 - x0).toFixed(1)}px;height:${(y1 - y0).toFixed(1)}px`;
    }
  }
  scrolled() {
    if (!this.board) return;
    this.look3d(false);
    if (!this.moving) { this.eye.cur[0] = this.eye.goal[0]; this.eye.vel[0] = 0; }            // 손이나 휠을 그대로 따라간다
    this.onTip?.(null); this.wake();
  }
  /** 키가 메뉴나 입력창에 가려져 있으면 보이는 곳까지 스크롤한다 */
  bring(k) {
    if (!k.box || this.board.travel <= 0) return;
    const top = this.scroller.scrollTop, a = this.inset.top + 8, b = this.size.h - this.inset.bottom - 8;
    if (k.box.y - top < a) this.scroller.scrollTop = k.box.y - a; else if (k.box.y + k.box.h - top > b) this.scroller.scrollTop = k.box.y + k.box.h - b;
    this.look3d(true);
  }
  arrows(e) {
    const from = this.at?.get(e.target.dataset?.key);
    if (!from || !e.key.startsWith('Arrow') || e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const to = nextKey(this.board.keys.filter((k) => k.button), from, e.key);
    if (to) { to.button.focus({ preventScroll: true }); this.bring(to); }
  }

  // ------------------------------------------------------------ 그리기

  wake() {
    if (this.running || this.resting || !this.board) return;
    this.running = true; this.last = null;
    const loop = (now) => {
      const dt = this.last === null ? 1 / 60 : clamp((now - this.last) / 1000, 0, .04); this.last = now;
      if (!this.resting && this.tick(dt)) requestAnimationFrame(loop); else this.running = false;
    };
    requestAnimationFrame(loop);
  }

  /** 한 장면. 모두 멈췄으면 false 를 돌려주고 그리기를 쉰다. */
  tick(dt) {
    let moving = false;
    const { calm } = this, b = this.board;
    for (const board of [this.ghost, b]) {
      if (!board) continue;
      let alive = false;
      for (const set of board.sets) {
        set.keys.forEach((k, i) => {
          if (calm) { k.cur.set(k.goal); k.vel.fill(0); k.wait = 0; k.push[0] = this.held === k.id ? .2 : 0; k.pushV[0] = 0; }
          const late = k.wait > 0;
          if (late) { k.wait -= dt; alive = true; } else for (let c = 0; c < N; c++) alive = spring(k.cur, k.vel, c, k.goal[c], board === this.ghost ? 24 : c === CH.y ? 15 : 13, dt) || alive;
          alive = spring(k.push, k.pushV, 0, this.held === k.id ? .2 : 0, 46, dt) || alive;
          const s = k.gone || late ? .0001 : Math.max(.0001, k.cur[CH.s]);
          this.m.compose(this.p.set(k.cur[CH.x], k.cur[CH.y] - k.push[0], k.cur[CH.z]), this.q, this.s.set(s, s * k.cur[CH.sy], s));
          const f = set.fade.array[i] = k.cur[CH.dim];                         // 0 보통, 1 쪽은 색이 빠지고, -1 쪽은 불이 켜진다
          set.mesh.setMatrixAt(i, this.m); this.c.copy(k.tone); if (f > 0) this.c.lerp(set.pale, f); else if (f < -.5) this.c.multiply(set.glow).add(set.lift);
          set.mesh.setColorAt(i, this.c);
        });
        set.mesh.instanceMatrix.needsUpdate = set.mesh.instanceColor.needsUpdate = set.fade.needsUpdate = true;
      }
      if (board === this.ghost && !alive) { this.clear(board); this.ghost = null; }
      moving = alive || moving;
    }
    for (const g of [this.eye, this.shift]) { if (calm) { g.cur.set(g.goal); g.vel.fill(0); } for (let c = 0; c < 2; c++) moving = spring(g.cur, g.vel, c, g.goal[c], 11, dt) || moving; }
    if (calm) b.grow.cur.fill(1);
    for (let c = 0; c < 2; c++) moving = spring(b.grow.cur, b.grow.vel, c, 1, 13, dt) || moving;
    b.shell.scale.set(b.grow.cur[0], 1, b.grow.cur[1]);
    const z = this.eye.cur[0];
    this.aim(this.camera, z, this.eye.cur[1], this.shift.cur[0], this.shift.cur[1]);
    this.sun.target.position.set(0, 0, z); this.sun.position.set(-7, 17, z + 5);
    this.renderer.render(this.scene, this.camera);
    return (this.moving = moving);
  }
}
