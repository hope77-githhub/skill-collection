// 실물처럼 보이게 하는 모양과 재질. 상자를 쓰지 않고 테두리를 층층이 쌓아 모서리, 홈, 구멍을 진짜 모양으로 깎는다.
import * as THREE from '../vendor/three/three.module.min.js';
export { THREE };

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
/** 같은 글자를 넣으면 늘 같은 숫자들이 나오는 난수 */
export function seeded(text) {
  let h = 2166136261;
  for (const c of text) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6D2B79F5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- 테두리
// 점마다 { x, y: 둥근 모서리의 중심, r: 반지름(오목하면 음수), nx, ny: 바깥 방향 }. 안으로 i 만큼 줄인 점은 중심 + 바깥 * (r - i)

/** 꼭짓점 [x, y, 둥글기] 를 시계 반대 방향으로 적으면 모서리를 둥글린 테두리가 된다. */
export function poly(points, seg = 7) {
  const out = [], n = points.length;
  points.forEach(([x, y, r = 0], i) => {
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n], la = Math.hypot(x - a[0], y - a[1]), lb = Math.hypot(b[0] - x, b[1] - y);
    const d1 = [(x - a[0]) / la, (y - a[1]) / la], d2 = [(b[0] - x) / lb, (b[1] - y) / lb], turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]), s = Math.sign(turn) || 1;
    const t = r * Math.tan(Math.abs(turn) / 2), cx = x - d1[0] * t - s * d1[1] * r, cy = y - d1[1] * t + s * d1[0] * r, from = Math.atan2(-d1[0], d1[1]), k = Math.max(1, Math.ceil(seg * Math.abs(turn) / (Math.PI / 2)));
    for (let j = 0; j <= k; j++) { const q = from + turn * j / k; out.push({ x: cx, y: cy, r: s * r, nx: Math.cos(q), ny: Math.sin(q) }); }
  });
  return out;
}
export const rect = (w, h, r, x = 0, y = 0, seg = 7) => { const [a, b, c, d] = Array.isArray(r) ? r : [r, r, r, r]; return poly([[x + w / 2, y - h / 2, d], [x + w / 2, y + h / 2, a], [x - w / 2, y + h / 2, b], [x - w / 2, y - h / 2, c]], seg); };      // 둥글기 순서: 오른쪽 위, 왼쪽 위, 왼쪽 아래, 오른쪽 아래
export const disc = (r, x = 0, y = 0, n = 40) => Array.from({ length: n }, (_, i) => { const q = i / n * Math.PI * 2; return { x, y, r, nx: Math.cos(q), ny: Math.sin(q) }; });
/** 십자. l 은 전체 길이, a 는 팔의 폭 */
export const cross = (l, a, r, x = 0, y = 0) => { const L = l / 2, A = a / 2, q = r * .6; return poly([[A, -L, r], [A, -A, q], [L, -A, r], [L, A, r], [A, A, q], [A, L, r], [-A, L, r], [-A, A, q], [-L, A, r], [-L, -A, r], [-A, -A, q], [-A, -L, r]].map(([u, v, k]) => [u + x, v + y, k])); };
/** 기울어진 알약 */
export const pill = (w, h, turn = 0, x = 0, y = 0) => rect(w, h, h / 2 - .001).map((p) => { const c = Math.cos(turn), s = Math.sin(turn); return { x: x + p.x * c - p.y * s, y: y + p.x * s + p.y * c, r: p.r, nx: p.nx * c - p.ny * s, ny: p.nx * s + p.ny * c }; });
const at = (p, i) => [p.x + p.nx * (p.r - i), p.y + p.ny * (p.r - i)];

// ---------------------------------------------------------------- 옆면의 생김새: [안으로 들어간 만큼, 높이, 바깥 방향, 위 방향]
const arc = (n, fn) => Array.from({ length: n + 1 }, (_, i) => { const q = i / n * Math.PI / 2; return fn(Math.sin(q), Math.cos(q)); });
/** 위쪽 모서리를 r 만큼 둥글린 옆면 */
export const edge = (z0, z1, r, n = 6) => [[0, z0, 1, 0], ...arc(n, (s, c) => [r * (1 - c), z1 - r + r * s, c, s])];
/** 위아래 모서리를 모두 둥글린 옆면 */
export const slab = (z0, z1, r, n = 5) => [...arc(n, (s, c) => [r * (1 - s), z0 + r * (1 - c), s, -c]), ...arc(n, (s, c) => [r * (1 - c), z1 - r + r * s, c, s])];
/** 아래쪽 모서리를 둥글리고 z1 까지 곧게 올라간 옆면 */
export const foot = (z0, z1, r, n = 5) => [...arc(n, (s, c) => [r * (1 - s), z0 + r * (1 - c), s, -c]), [0, z1, 1, 0]];
/** 구멍: 판의 윗면 z 에서 입구를 lip 만큼 둥글리고 바닥 z0 까지 내려간다 */
export const hole = (z, z0, lip = .02, n = 3) => [...arc(n, (s, c) => [-lip * (1 - s), z - lip * (1 - c), -s, c]), [0, z0, -1, 0]];
/** 가운데가 볼록한 단추: r 은 단추 반지름, up 은 볼록한 정도 */
export const dome = (z0, z1, r, R, up, n = 7) => { const rows = edge(z0, z1, r); for (let i = 1; i <= n; i++) { const k = i / n, d = r + (R - r) * k; rows.push([Math.min(d, R - .0005), z1 + up * Math.sin(k * Math.PI / 2), up / (R - r) * Math.cos(k * Math.PI / 2), 1]); } return rows; };
/** 가운데가 오목한 접시 */
export const bowl = (z, R, deep, n = 6) => Array.from({ length: n + 1 }, (_, i) => { const k = i / n; return [Math.min(R * k, R - .0005), z - deep * Math.sin(k * Math.PI / 2), -deep / R * Math.cos(k * Math.PI / 2), 1]; });

// ---------------------------------------------------------------- 쌓아서 하나의 모양으로
export class Solid {
  p = []; n = []; i = []; m = null;
  /** 이 뒤에 쌓는 것을 옮기거나 돌려 놓는다 */
  place(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)); return this; }
  put(x, y, z, nx, ny, nz) { const a = new THREE.Vector3(x, y, z), b = new THREE.Vector3(nx, ny, nz).normalize(); if (this.m) { a.applyMatrix4(this.m); b.transformDirection(this.m); } this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); return this.p.length / 3 - 1; }
  loft(ring, rows) {
    const w = ring.length, base = this.p.length / 3;
    for (const [i, z, o, u] of rows) for (const q of ring) { const [x, y] = at(q, i); this.put(x, y, z, q.nx * o, q.ny * o, u); }
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < w; k++) { const a = base + j * w + k, b = base + j * w + (k + 1) % w; this.i.push(a, b, a + w, b, b + w, a + w); }
    return this;
  }
  /** 테두리 안을 평평하게 메운다. holes 는 [테두리, 들어간 만큼] */
  cap(ring, i, z, holes = [], up = 1) {
    const to = (r, k) => r.map((q) => new THREE.Vector2(...at(q, k))), line = to(ring, i), gaps = holes.map(([r, k = 0]) => to(r, k).reverse()), all = [line, ...gaps].flat(), ids = all.map((v) => this.put(v.x, v.y, z, 0, 0, up));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(line, gaps)) { const A = all[a], B = all[b], C = all[c], turn = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x); if (turn * up > 0) this.i.push(ids[a], ids[b], ids[c]); else this.i.push(ids[a], ids[c], ids[b]); }
    return this;
  }
  /** 모서리를 둥글린 판 하나 */
  slab(ring, z0, z1, r, holes) { this.loft(ring, slab(z0, z1, r)); this.cap(ring, r, z1, holes); this.cap(ring, r, z0, [], -1); return this; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
export const solid = (make) => { const s = new Solid(); make(s); return s.geo(); };
/** 그림을 붙일 판. 모서리가 둥글고 그림 좌표는 0에서 1까지 */
export function sheet(w, h, r = 0) {
  const g = solid((s) => s.cap(rect(w, h, Math.max(r, .0001)), 0, 0)), p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / w + .5; uv[i * 2 + 1] = p.getY(i) / h + .5; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

// ---------------------------------------------------------------- 물건
const CH = { x: ['position', 'x'], y: ['position', 'y'], z: ['position', 'z'], rx: ['rotation', 'x'], ry: ['rotation', 'y'], rz: ['rotation', 'z'] };
export const read = (o, k) => (k === 's' ? o.scale.x : o[CH[k][0]][CH[k][1]]);
export const put = (o, k, v) => { if (k === 's') o.scale.setScalar(Math.max(v, 1e-4)); else o[CH[k][0]][CH[k][1]] = v; };
export function mesh(geo, mat, pose = {}, shade = true) { const m = new THREE.Mesh(geo, mat); for (const k in pose) put(m, k, pose[k]); m.castShadow = shade; m.receiveShadow = true; return m; }
export function group(pose = {}, ...kids) { const g = new THREE.Group(); for (const k in pose) put(g, k, pose[k]); if (kids.length) g.add(...kids.filter(Boolean)); return g; }
/** 안 쓰게 된 물건의 그래픽 메모리를 돌려준다. userData.keep 이 있으면 여럿이 함께 쓰는 것이라 남긴다 */
export function toss(o) { if (!o) return; o.parent?.remove(o); o.traverse((m) => { if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose(); for (const t of [].concat(m.material ?? [])) { if (t.userData.keep) continue; t.map?.dispose(); t.dispose(); } }); }

// ---------------------------------------------------------------- 재질
// 주변 조명 그림(환경)은 반사에만 쓴다. 바탕 밝기까지 주면 구석이 어두워지지 않아 장난감처럼 보인다
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
const NOISE = `
varying vec3 vAt; uniform vec3 uGrain;
float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
/** 금형에서 찍어 낸 플라스틱처럼 표면에 아주 잔 알갱이를 낸다. grain: [촘촘함, 깊이, 얼룩] */
export function grainy(m, [fine, deep, blot] = [64, .16, .1]) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uGrain = { value: new THREE.Vector3(fine, deep, blot) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vAt = position + instanceMatrix[3].xyz;
      #else
      vAt = position;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${NOISE}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat blot = ns(vAt * 2.3) * .6 + ns(vAt * 7.1) * .4; roughnessFactor = clamp(roughnessFactor + (blot - .5) * uGrain.z, .03, 1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 q = vAt * uGrain.x; float far = clamp(1.6 - length(fwidth(q)) * .9, 0., 1.);
          if (far > 0.) { vec3 g = vec3(ns(q), ns(q + 31.7), ns(q + 71.3)) - .5; normal = normalize(normal + g * uGrain.y * far); } }`);
  };
  m.customProgramCacheKey = () => 'grain'; return m;
}
export const plastic = (color, { rough = .46, grain, ...more } = {}) => grainy(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...more }), grain);
/** 매끈하게 코팅한 것: 버튼, 화면 테두리 */
export const glossy = (color, { rough = .5, coat = 1, coatRough = .08, ...more } = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: coat, clearcoatRoughness: coatRough, ...more });
export const keep = (m) => { m.userData.keep = true; return m; };

/** 스튜디오 조명: 위쪽의 넓은 소프트박스, 왼쪽의 긴 조명, 오른쪽의 옅은 반사판. 매끈한 곳에 이것이 비친다 */
export function studio(gl, dim = 1) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl); s.background = new THREE.Color(.16, .165, .18).multiplyScalar(dim);
  const lamp = (w, h, x, y, z, v, soft = .35) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ side: 2, transparent: true, depthWrite: false, uniforms: { v: { value: v * dim }, s: { value: soft } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float v,s;void main(){vec2 e=smoothstep(vec2(1.),vec2(1.-s),abs(u));float k=e.x*e.y;gl_FragColor=vec4(vec3(v)*(.75+.25*u.y),k);}' }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  lamp(11, 5.5, -2.5, 8, 6.5, 6.5); lamp(3.2, 12, -10, 1, 4, 3.4); lamp(5, 9, 10, 1, 5, 1.1, .6); lamp(16, 3, 0, -10, 3, .5, .6);
  const t = pm.fromScene(s, 0, .1, 100, { size: 512 }).texture; pm.dispose(); s.traverse((m) => { m.geometry?.dispose(); m.material?.dispose?.(); }); return t;
}

// ---------------------------------------------------------------- 글자와 그림
export const FONT = 'Pretendard, system-ui, sans-serif';
export function paint(w, h, draw, scale = 1, mip = true) {
  const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale); const g = c.getContext('2d'); g.scale(scale, scale); draw?.(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } t.ctx = g; return t;
}
/** 칸 안에 들어갈 때까지 줄을 나누고 글자를 줄인다. 영어 이름은 - 와 : 뒤에서도 줄을 바꾼다. */
export function fit(g, text, { w, h, size = 40, min = 12, weight = 700, lines = 3, lead = 1.16 }) {
  const words = String(text).match(/[^\s:-]+[:-]*\s*|[:-]+\s*/g) ?? [String(text)]; let rows = [], s = size;
  for (; s >= min; s -= 1) {
    g.font = `${weight} ${s}px ${FONT}`; rows = ['']; let ok = true;
    for (const word of words) { const now = rows[rows.length - 1]; if (now && g.measureText((now + word).trimEnd()).width > w) rows.push(word); else rows[rows.length - 1] = now + word; if (g.measureText(word.trimEnd()).width > w) ok = false; }
    if (ok && rows.length <= lines && (!h || rows.length * s * lead <= h)) break;
  }
  s = Math.max(s, min); if (rows.length > lines) { rows = rows.slice(0, lines); rows[lines - 1] = `${rows[lines - 1].trimEnd()}…`; } return { rows, s };
}
export function write(g, text, o) {
  const { x = 0, y = 0, w, h, color = '#111', align = 'left', lead = 1.16, v = 'middle' } = o, { rows, s } = fit(g, text, o);
  const all = rows.length * s * lead, top = v === 'middle' && h ? y + (h - all) / 2 : v === 'bottom' ? y + h - all : y;
  g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; const ax = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
  rows.forEach((r, i) => g.fillText(r.trim(), ax, top + (i + .54) * s * lead)); return { rows: rows.length, size: s, bottom: top + all, width: Math.max(...rows.map((r) => g.measureText(r.trim()).width)) };
}
/** 굵기가 다른 낱말을 이어서 적을 자리를 정한다. 낱말 가운데에서는 줄을 바꾸지 않고, 넘치면 끝을 … 로 줄인다.
    words: [[글, 굵기]]. 자리를 한 번만 정해 두고 draw 로 여러 번 그린다. rows 는 줄 수, cut 은 줄여 적었는지 */
export function flow(g, words, { w, size = 26, min = 20, lines = 2, lead = 1.24 }) {
  let s = size, rows; const wide = (text, weight) => { g.font = `${weight} ${s}px ${FONT}`; return g.measureText(text).width; };
  for (; ; s -= 1) {
    rows = [[]]; let x = 0;
    for (const [text, weight] of words) { const t = wide(text, weight), gap = rows.at(-1).length ? s * .27 : 0; if (gap && x + gap + t > w) { rows.push([]); x = 0; } else x += gap; rows.at(-1).push({ text, weight, x, w: t }); x += t; }
    if (rows.length <= lines || s <= min) break;
  }
  const cut = rows.length > lines; if (cut) { rows.length = lines; const row = rows.at(-1), dot = wide('…', 600); while (row.length > 1 && row.at(-1).x + row.at(-1).w + dot > w) row.pop(); row.at(-1).text = `${row.at(-1).text.replace(/[,.]$/, '')}…`; }
  return { rows: rows.length, size: s, h: rows.length * s * lead, cut, draw(g, x, y, color) { g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'middle'; rows.forEach((row, i) => { for (const t of row) { g.font = `${t.weight} ${s}px ${FONT}`; g.fillText(t.text, x + t.x, y + (i + .54) * s * lead); } }); } };
}
export function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
/** 색을 진하게(k<0) 또는 밝게(k>0), sat 배만큼 선명하게 */
export function tone(color, k = 0, sat = 1, hue = 0) { const c = new THREE.Color(color), q = {}; c.getHSL(q, THREE.SRGBColorSpace); return `#${new THREE.Color().setHSL((q.h + hue + 1) % 1, clamp(q.s * sat, 0, 1), clamp(q.l + k, 0, 1), THREE.SRGBColorSpace).getHexString()}`; }
