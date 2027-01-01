// 무대: 그리기, 조명, 카메라, 움직임, 누르기.
// 움직이는 동안에는 빠르게 그린다. 멈추면 조명의 자리를 조금씩 옮겨 가며 여러 장을 겹쳐서, 넓은 조명이 만드는 부드러운 그림자와
// 구석의 어두움, 매끈한 가장자리를 만든다. 다 겹치면 그리기를 멈추므로 가만히 둔 화면은 그래픽카드를 쓰지 않는다.
import { THREE, clamp, mix, put, read, studio } from './forms.js';

const EASE = {
  out: (t) => 1 - (1 - t) ** 3, in: (t) => t ** 3, linear: (t) => t,
  inOut: (t) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2,
  drop: (t) => (t < .62 ? (t / .62) ** 2 : 1 - .1 * Math.sin((t - .62) / .38 * Math.PI)),
};
const SHOTS = 64, LONGEST = 2200;      // 겹칠 장수와, 느린 컴퓨터에서 그만둘 시간(밀리초)
const SUN = new THREE.Vector3(-.5, .62, 1).normalize();

export class Stage {
  constructor(host) {
    const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; host.append(e); return e; };
    this.canvas = el('canvas', 'scene'); this.list = el('div', 'scene-keys'); this.ringEl = el('div', 'scene-ring'); this.ringEl.hidden = true; this.canvas.setAttribute('aria-hidden', 'true');
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, preserveDrawingBuffer: true });
    const g = this.gl; g.shadowMap.enabled = true; g.shadowMap.type = THREE.PCFShadowMap; g.toneMapping = THREE.NeutralToneMapping; g.autoClear = false;
    this.fine = g.extensions.has('EXT_color_buffer_float') || g.extensions.has('EXT_color_buffer_half_float');
    this.cam = new THREE.PerspectiveCamera(15, 1, .5, 200); this.scene = new THREE.Scene();
    this.inset = { left: 0, right: 0, top: 0, bottom: 0 }; this.c = { x: 0, y: 0, z: 0, tilt: 0, H: 10, ox: 0, oy: 0, px: 900 };
    this.moves = new Map(); this.runs = new Map(); this.picks = []; this.pan = 0; this.room = 0; this.calm = false; this.active = true; this.drawn = 0; this.shot = -1; this.detail = 1.25; this.paces = [];
    this.ray = new THREE.Raycaster(); this.mouse = new THREE.Vector2(9, 9); this.hot = null;
    this.lamps(); this.pointer(); this.quads();
  }
  // ------------------------------------------------ 조명
  lamps() {
    const lamp = () => { const l = new THREE.DirectionalLight('#fff', 1); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0006; Object.assign(l.shadow.camera, { near: 1, far: 90 }); this.scene.add(l, l.target); return l; };
    this.sun = lamp(); this.dome = lamp(); this.dome.shadow.mapSize.set(1024, 1024); this.dome.shadow.autoUpdate = false; this.fill = new THREE.HemisphereLight('#fff', '#000', 1); this.fill.position.set(0, 0, 1); this.glow = new THREE.PointLight('#fff', 0, 14, 1.6); this.scene.add(this.fill, this.glow);
  }
  /** look: palette.js 의 조합 하나 */
  setLook(look) {
    this.look = look; this.scene.environment?.dispose(); this.scene.environment = studio(this.gl, look.room); this.scene.environmentIntensity = 1; this.scene.background = new THREE.Color(look.mat);
    this.fill.groundColor.set(look.mat).multiplyScalar(.34 * look.sky); this.day(); this.wake();
  }
  /** 빠르게 그릴 때의 조명 */
  day() { const k = this.look ?? { sun: 2, sky: 1, tint: '#fff' }; this.sun.intensity = k.sun; this.fill.color.set(k.tint); this.fill.intensity = 1; this.fill.color.multiplyScalar(k.sky); this.dome.intensity = 0; this.sun.shadow.radius = 5; }
  /** 그림자를 지금 보는 곳에 맞춰 촘촘하게 만든다 */
  frame(l, dir, loose = 0) {
    const c = this.c, H = c.H, W = H * innerWidth / innerHeight, r = Math.hypot(W, H) / 2 + 1.2, s = l.shadow; l.target.position.set(this.at.x, this.at.y, .4); l.position.copy(l.target.position).addScaledVector(dir, 40); l.target.updateMatrixWorld(); l.updateMatrixWorld();
    if (Math.abs((s.reach ?? 0) - r) > .001) { s.reach = r; Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r }); s.camera.updateProjectionMatrix(); } s.normalBias = r / (s.mapSize.x / 2) * (1.1 + loose);
  }
  // ------------------------------------------------ 크기
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return; this.gl.setPixelRatio(clamp(devicePixelRatio || 1, 1, 2)); this.gl.setSize(w, h, false);
    for (const t of ['one', 'sum', 'quick']) { this[t]?.dispose(); this[t] = null; } if (this.v) this.look_(this.v, 0); this.wake();
  }
  // ------------------------------------------------ 움직임
  /** 물건을 정한 자세로 옮긴다. 가던 중에 다시 부르면 지금 자리에서 이어서 간다. */
  to(o, pose, { dur = .55, delay = 0, ease = 'out', done } = {}) {
    if (!this.moves.has(o)) this.moves.set(o, new Map()); const m = this.moves.get(o), keys = Object.keys(pose); let left = keys.length;
    for (const k of keys) m.set(`${k}@${delay}`, { k, to: pose[k], from: null, t: this.calm ? 0 : -delay, dur: this.calm ? 0 : dur, ease: EASE[ease], end: () => { if (--left === 0) done?.(); } });
    this.wake(); return o;
  }
  /** 하던 움직임을 버리고 새로 시작한다 */
  halt(o) { this.moves.delete(o); return o; }
  set(o, pose) { this.moves.delete(o); for (const k in pose) put(o, k, pose[k]); this.wake(); return o; }
  /** 0에서 1까지 fn 을 부른다. 같은 이름으로 다시 부르면 앞의 것을 바꾼다. */
  run(name, dur, fn, { delay = 0, ease = 'inOut', done } = {}) { this.runs.delete(name); this.runs.set(name, { t: this.calm ? 0 : -delay, dur: this.calm ? 0 : dur, fn, ease: EASE[ease], done }); this.wake(); }
  after(name, s, fn) { this.run(name, s, () => {}, { done: fn }); }
  wake() { this.shot = -1; if (this.busy || !this.active) return; this.busy = true; this.last = performance.now(); requestAnimationFrame((t) => this.tick(t)); }
  /** 남은 움직임을 한 번에 끝낸다. 화면을 확인할 때만 쓴다. */
  skip(n = 600) { while (n-- && (this.moves.size || this.runs.size)) this.step(.05); this.draw(); }
  step(dt) {
    const ends = [];
    for (const [o, m] of this.moves) {
      for (const [id, w] of m) { w.t += dt; if (w.t < 0) continue; if (w.from === null) w.from = read(o, w.k); const q = w.dur ? Math.min(w.t / w.dur, 1) : 1; put(o, w.k, mix(w.from, w.to, w.ease(q))); if (q >= 1) { m.delete(id); ends.push(w.end); } }
      if (!m.size) this.moves.delete(o);
    }
    for (const [n, w] of this.runs) { w.t += dt; if (w.t < 0) continue; const q = w.dur ? Math.min(w.t / w.dur, 1) : 1; w.fn(w.ease(q), q); if (q >= 1) { if (this.runs.get(n) === w) this.runs.delete(n); if (w.done) ends.push(w.done); } }
    for (const f of ends) f(); return this.moves.size + this.runs.size > 0;
  }
  tick(now) {
    if (!this.active) { this.busy = false; return; }
    const dt = clamp((now - this.last) / 1000, 0, .1); this.last = now;
    if (this.shot >= 0) { if (this.develop()) requestAnimationFrame((t) => this.tick(t)); else { this.busy = false; this.shot = -1; } return; }
    const on = this.step(dt); this.draw(); this.pace(dt); if (!on && !this.moves.size && !this.runs.size) { this.pace(); if (!this.fine) { this.busy = false; return; } this.shot = 0; this.began = performance.now(); } requestAnimationFrame((t) => this.tick(t));
  }
  /** 움직이는 동안의 한 장. 화면보다 작게 그려 키운다. 멈추면 develop 이 원래 크기로 다시 그린다 */
  draw() {
    const g = this.gl; this.aim(); this.day(); this.frame(this.sun, SUN); this.drawn++; if (this.kb) this.ring();
    if (!this.fine) { g.setRenderTarget(null); g.clear(); g.render(this.scene, this.cam); return; }
    const k = Math.min(this.detail, g.getPixelRatio()); this.quick ??= new THREE.WebGLRenderTarget(Math.round(innerWidth * k), Math.round(innerHeight * k), { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, samples: 4 });
    g.setRenderTarget(this.quick); g.clear(); g.render(this.scene, this.cam); g.setRenderTarget(null); this.show_.u.t.value = this.quick.texture; this.show_.u.a.value = 1; g.render(this.show_, this.flat);
  }
  /** 움직임 하나가 끝날 때마다 빠르기를 보고, 뚝뚝 끊겼으면 다음부터 더 작게 그린다 */
  pace(dt) {
    if (dt) { if (dt < .09) this.paces.push(dt); return; } const l = this.paces.sort((a, b) => a - b); this.paces = []; if (l.length < 12 || l[l.length >> 1] < .022 || this.detail <= .8) return;
    this.detail = Math.max(Math.min(this.detail, this.gl.getPixelRatio()) * .8, .8); this.quick?.dispose(); this.quick = null;
  }
  // ------------------------------------------------ 멈춘 화면을 여러 장 겹쳐 곱게 만들기
  quads() {
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const quad = (frag, more) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: null }, a: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D t;uniform float a;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,a);${frag}}`, transparent: true, depthTest: false, depthWrite: false, ...more })); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); s.u = m.material.uniforms; return s; };
    this.add = quad('', { toneMapped: false }); this.show_ = quad('\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n');
  }
  develop() {
    const g = this.gl, i = this.shot++, size = g.getDrawingBufferSize(new THREE.Vector2()), k = this.look;
    if (!this.one) { const o = { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter }; this.one = new THREE.WebGLRenderTarget(size.x, size.y, o); this.sum = new THREE.WebGLRenderTarget(size.x, size.y, { ...o, depthBuffer: false }); }
    // 겹치는 순서가 고르게 흩어지도록 황금비로 자리를 정한다
    const f = (n, s) => ((i + .5) * n + s) % 1, r1 = f(.7548776662, .1), r2 = f(.5698402909, .7), r3 = f(.8191725134, .3), r4 = f(.6710436067, .5), dpr = g.getPixelRatio();
    const side = new THREE.Vector3(1, 0, .5).normalize(), up = new THREE.Vector3().crossVectors(SUN, side), R = .2 * Math.sqrt(r1), q = r2 * Math.PI * 2, sun = SUN.clone().addScaledVector(side, R * Math.cos(q)).addScaledVector(up, R * Math.sin(q)).normalize();
    const z = .2 + .8 * r3, h = Math.sqrt(1 - z * z), p = r4 * Math.PI * 2, sky = new THREE.Vector3(h * Math.cos(p), h * Math.sin(p), z), even = 1 + .45 * (sky.y * .7 - sky.x * .5);
    this.sun.shadow.radius = 1.6; this.dome.shadow.radius = 3 + 4 * (1 - z); this.fill.color.setScalar(0); this.dome.color.set(k.tint); this.dome.intensity = k.sky * 1.82 * even; this.dome.shadow.needsUpdate = true;
    this.aim((f(.7548776662, 0) - .5) / dpr, (f(.5698402909, 0) - .5) / dpr); this.frame(this.sun, sun); this.frame(this.dome, sky, 1);
    g.setRenderTarget(this.one); g.clear(); g.render(this.scene, this.cam);
    this.add.u.t.value = this.one.texture; this.add.u.a.value = 1 / (i + 1); g.setRenderTarget(this.sum); if (!i) g.clear(); g.render(this.add, this.flat);
    const end = i + 1 >= SHOTS || performance.now() - this.began > LONGEST; g.setRenderTarget(null);
    if (i > 4 || end) { this.show_.u.t.value = this.sum.texture; this.show_.u.a.value = end ? 1 : .13; g.render(this.show_, this.flat); }
    this.drawn++; if (end) this.day(); return !end;
  }
  // ------------------------------------------------ 카메라
  solve(v) {
    const w = innerWidth, h = innerHeight, i = this.inset, iw = Math.max(w - i.left - i.right, 60), ih = Math.max(h - i.top - i.bottom, 60), wide = v.w * h / iw, H = v.scroll ? wide : Math.max(wide, v.h * h / ih, v.min ? v.min * h / 900 : 0);
    this.room = v.scroll ? Math.max(0, (v.h - H * ih / h) / 2) : 0; return { x: v.x, y: v.y, z: v.z ?? .3, tilt: v.tilt ?? .17, H, ox: -(i.left + iw / 2 - w / 2), oy: -(i.top + ih / 2 - h / 2) };
  }
  /** (x, y) 를 가운데에 두고 w x h 가 빈자리에 꽉 차게 본다. scroll 이면 넘치는 높이는 굴려서 본다. */
  look_(v, dur = .9, opt = {}) {
    const same = this.v && v.id === this.v.id, a = { ...this.c }, from = this.pan; this.v = v; if (!same) this.rolled = false; const b = this.solve(v), pan = this.rolled ? clamp(from, -this.room, this.room) : -this.room; this.goal = b;
    if (!dur || this.calm) { Object.assign(this.c, b); this.pan = pan; this.runs.delete('cam'); this.wake(); return; }
    this.run('cam', dur, (t) => { for (const k in b) this.c[k] = k === 'H' ? a.H * (b.H / a.H) ** t : mix(a[k], b[k], t); this.pan = mix(from, pan, t); }, opt);
  }
  scroll(to) { if (this.runs.has('cam')) return; const p = clamp(to, -this.room, this.room); if (p === this.pan) return; this.rolled = true; this.pan = p; this.wake(); this.onscroll?.(); }
  aim(jx = 0, jy = 0) {
    const c = this.c, w = innerWidth, h = innerHeight, d = new THREE.Vector3(0, -Math.sin(c.tilt), Math.cos(c.tilt)), up = new THREE.Vector3(0, Math.cos(c.tilt), Math.sin(c.tilt)), at = this.at = new THREE.Vector3(c.x, c.y - this.pan, c.z), far = c.H / 2 / Math.tan(this.cam.fov * Math.PI / 360);
    this.cam.aspect = w / h; this.cam.near = Math.max(far * .4, .1); this.cam.far = far * 1.6 + 30; this.cam.position.copy(at).addScaledVector(d, far); this.cam.up.copy(up); this.cam.lookAt(at); this.cam.setViewOffset(w, h, c.ox + jx, c.oy + jy, w, h); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  // ------------------------------------------------ 누르기
  pointer() {
    const c = this.canvas; let down = null;
    const aim = (e) => this.mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, pan: this.pan, last: e.clientY, side: e.clientX, far: false }; aim(e); const p = this.under(); p?.pick.down?.(); });
    addEventListener('pointermove', (e) => {
      if (down) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.far = true; if (down.far && !this.ondrag?.(down.last - e.clientY, down.side - e.clientX)) this.scroll(down.pan - (e.clientY - down.y) * this.c.H / innerHeight); down.last = e.clientY; down.side = e.clientX; if (down.far) { if (this.hot) this.hover(null); return; } }
      if (e.target !== c) { if (this.hot) this.hover(null); return; } aim(e); if (e.pointerType === 'mouse') this.hover(this.under());
    });
    addEventListener('pointerup', (e) => { const d = down; down = null; if (!d || d.far || e.target !== c || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return; aim(e); const p = this.under(); if (p) { this.byKey = false; p.pick.act(p.hit, e.pointerType); } });
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.onwheel?.(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)) { this.scene.updateMatrixWorld(); aim(e); this.hover(this.under()); return; } this.scroll(this.pan + e.deltaY * this.c.H / innerHeight); if (e.target === c) { aim(e); this.hover(this.under()); } }, { passive: false });
  }
  /** list: { id, label, obj, test(닿은 곳), corners(), act(닿은 곳, 마우스인지 손가락인지), over(켜짐), x, y, quiet }. 마우스, 손가락, 탭 키로 모두 누를 수 있다. quiet 는 탭 키로는 건너뛴다. */
  setPicks(list, focus) {
    this.hover(null); this.picks = list; this.kb = null; this.ringEl.hidden = true;
    this.list.replaceChildren(...list.filter((p) => !p.quiet).map((p) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = p.label; b.dataset.key = p.id; b.onclick = () => { this.byKey = true; p.act(); };
      b.onfocus = () => { if (!b.matches(':focus-visible')) return; this.kb = p; p.over?.(true); this.reveal(p); if (!p.test) { this.aim(); this.ontip?.(p, this.box(p)); } this.wake(); }; b.onblur = () => { if (this.kb === p) { this.kb = null; this.ringEl.hidden = true; this.ontip?.(null); } p.over?.(false); this.wake(); }; p.button = b; return b;
    }));
    for (const id of focus ?? []) { const p = list.find((x) => x.id === id && x.button); if (p) { p.button.focus({ preventScroll: true }); break; } }
  }
  reveal(p) { if (p.reveal) return p.reveal(); if (!this.room) return; this.aim(); const b = this.box(p), h = innerHeight, i = this.inset, k = this.c.H / h; if (b.t < i.top + 20) this.scroll(this.pan - (i.top + 20 - b.t) * k); else if (b.b > h - i.bottom - 20) this.scroll(this.pan + (b.b - h + i.bottom + 20) * k); }
  under() {
    if (!this.picks.length) return null; this.aim(); this.ray.setFromCamera(this.mouse, this.cam); const seen = new Map(); let best = null;
    for (const pick of this.picks) { if (!seen.has(pick.obj)) seen.set(pick.obj, this.ray.intersectObject(pick.obj, true)); const hit = seen.get(pick.obj).find((x) => !pick.test || pick.test(x)); if (hit && (!best || hit.distance < best.hit.distance - 1e-6)) best = { pick, hit }; }
    return best;
  }
  hover(found) { const p = found?.pick ?? null; this.canvas.style.cursor = p ? 'pointer' : ''; if (p === this.hot) return; this.hot?.over?.(false); this.hot = p; p?.over?.(true); this.ontip?.(p, p && this.box(p)); this.wake(); }
  box(p) {
    const r = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }, v = new THREE.Vector3(); let pts = p.corners?.(); if (!pts) { const b = new THREE.Box3().setFromObject(p.obj); pts = Array.from({ length: 8 }, (_, i) => [i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z]); }
    for (const q of pts) { v.set(...q).project(this.cam); const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; r.l = Math.min(r.l, x); r.r = Math.max(r.r, x); r.t = Math.min(r.t, y); r.b = Math.max(r.b, y); } return r;
  }
  ring() { const b = this.box(this.kb), r = this.ringEl; r.hidden = false; Object.assign(r.style, { left: `${b.l - 4}px`, top: `${b.t - 4}px`, width: `${b.r - b.l + 8}px`, height: `${b.b - b.t + 8}px` }); }
}
