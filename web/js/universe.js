// 3D 우주. 은하(같은 저장소에서 온 모음집) → 태양계(그 안의 스킬들) → 작동 순서를 도는 탐사선의 세 단계로 다가간다.
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { MOON, OFF, airMaterial, asteroidBelt, bakeGalaxy, bakeSky, cometPoints, dustField, galaxyCore, galaxyDisc, galaxyStars, haloMaterial, planetLook, planetMaterial, ringMesh, seedOf, skyMesh, starField, starMaterial } from './shaders.js';

const SIGNAL = '#6ea8ff';                             // 신호와 지나온 길: 발사 불꽃의 파란색
const GLOW = 30;                                      // 태양 빛무리 판의 크기
const FOV = 42;
const SUN = 2.3;                                      // 태양의 반지름
const TRAVEL = 0.95, HOLD = 1.7;                      // 탐사선이 한 단계를 가는 시간과 머무는 시간(초)
const GALAXY = 400, LEAN = .78;                       // 은하의 반지름과 기울기. 스킬이 몇 개든 모두 같은 크기로 보여 준다
const RHO = 1.25;                                     // 카메라가 옮겨 갈 때 얼마나 뒤로 물러났다 들어갈지

const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** 모음집에 붙는 개수. 저장소에 설치하지 않은 스킬이 남아 있으면 함께 알려 준다. */
export const countText = (skills) => { const have = skills.filter((s) => s.installed).length; return have === skills.length ? `${have}개` : have ? `${skills.length}개 중 ${have}개 설치` : `${skills.length}개 모두 설치 전`; };
const flat = (color, opt = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opt });

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const settle = (dt, speed) => 1 - Math.exp(-dt * speed);   // 화면 주사율이 달라도 같은 빠르기로 따라간다

/** 지침서가 길수록 큰 행성. 내장 스킬은 파일이 없어 길이를 알 수 없으므로 모두 같은 크기로 둔다. */
function planetRadius(skill) {
  if (!skill.size) return 1.2;
  return .70 + 1.65 * Math.pow(clamp((Math.log(skill.size) - Math.log(1500)) / (Math.log(45000) - Math.log(1500)), 0, 1), 1.4);
}
const planetGroup = (skill) => (!skill.size ? 'any' : skill.size < 7000 ? 'small' : skill.size < 13000 ? 'middle' : skill.scripts > 0 ? 'ringed' : 'large');
const moonCount = (files) => (!files || files < 2 ? 0 : files < 6 ? 1 : files < 20 ? 2 : files < 60 ? 3 : 4);

/** 은하들이 화면에서 겹치지 않으면서 가장 크게 보이는 배치를 고른다. 몇 개가 되든 같은 입력이면 같은 배치가 나온다. */
function pack(items, aspect) {
  let best = null;
  for (let k = 0; k < 90; k++) {
    const at = scatter(items, aspect, k), x0 = Math.min(...at.map((p, i) => p.x - items[i].w)), x1 = Math.max(...at.map((p, i) => p.x + items[i].w)), y0 = Math.min(...at.map((p, i) => p.y - items[i].h)), y1 = Math.max(...at.map((p, i) => p.y + items[i].h));
    const size = Math.max((x1 - x0) / aspect, y1 - y0);
    if (!best || size < best.size) best = { size, at: at.map((p) => ({ x: p.x - (x0 + x1) / 2, y: p.y - (y0 + y1) / 2 })) };
  }
  return best;
}

/** 서로 밀어내고 가운데로 모이기를 되풀이한다. */
function scatter(items, aspect, k) {
  const at = items.map((it, i) => ({ x: (seedOf(`${k}x${i}`) - .5) * 2600 * aspect, y: (seedOf(`${k}y${i}`) - .5) * 2600 }));
  for (let n = 0; n < 260; n++) {
    const pull = .05 * (1 - n / 268);
    for (const p of at) { p.x -= p.x * pull / aspect; p.y -= p.y * pull * aspect; }
    for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) {
      const dx = at[i].x - at[j].x || .01, dy = at[i].y - at[j].y || .01, w = items[i].w + items[j].w, h = items[i].h + items[j].h, d = Math.hypot(dx / w, dy / h);
      if (d >= 1) continue;
      const push = ((1 - d) / Math.max(d, .05)) * .5;
      at[i].x += dx * push; at[i].y += dy * push; at[j].x -= dx * push; at[j].y -= dy * push;
    }
  }
  return at;
}

/** 멀리 있는 두 곳을 잇는 가장 편안한 확대·이동 경로(van Wijk, Nuij 2003). 확대 속도가 어디서나 같게 느껴진다. */
function zoomPath(w0, w1, dist) {
  const rho2 = RHO * RHO;
  if (dist < w0 * 1e-3) {
    const S = Math.log(w1 / w0) / RHO;
    return { S: Math.abs(S), at: (k) => [w0 * Math.exp(RHO * k * S), k] };
  }
  const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * dist * dist) / (2 * w0 * rho2 * dist), b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * dist * dist) / (2 * w1 * rho2 * dist);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (r1 - r0) / RHO;
  return { S: Math.abs(S), at: (k) => {
    const x = RHO * k * S + r0;
    return [(w0 * Math.cosh(r0)) / Math.cosh(x), clamp((w0 / (rho2 * dist)) * (Math.cosh(r0) * Math.tanh(x) - Math.sinh(r0)), 0, 1)];
  } };
}

export class Universe {
  constructor(host, labelHost, events) {
    this.host = host; this.labelHost = labelHost; this.events = events;
    this.level = 'all'; this.system = null; this.skill = null;
    this.inset = { top: 0, right: 0, bottom: 0, left: 0 };
    this.view = { x: 0, y: 0 };
    this.flow = 1; this.hovered = null; this.active = true; this.time = 0;
    this.systems = new Map(); this.planets = new Map(); this.labels = []; this.baked = new Map();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.sharp = 2;                                     // 화면 배율 상한. 느린 컴퓨터에서는 스스로 낮춘다
    this.renderer.setPixelRatio(this.ratio());
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const canvas = this.renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '스킬을 출처별로 묶어 보여 주는 3D 화면. 같은 내용을 왼쪽 메뉴와 목록 보기에서 글로 볼 수 있어요.');
    host.append(canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, .1, 12000);
    this.camera.position.set(900, 3200, 4600);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: .07, enablePan: false, rotateSpeed: .55, zoomSpeed: .7, minPolarAngle: .2, maxPolarAngle: 2.3 });
    this.controls.addEventListener('start', () => { this.dragged = true; });

    const small = this.small = Math.min(host.clientWidth, host.clientHeight) < 600;      // 휴대폰은 별과 하늘을 가볍게
    this.sky = skyMesh(bakeSky(this.renderer, small ? 512 : 1024));
    this.stars = starField(small ? 3000 : 7000, 760); this.dust = dustField(small ? 350 : 900);
    this.key = new THREE.DirectionalLight('#fff4e2', 4.2);
    this.scene.add(this.sky, this.stars, this.dust, this.key, new THREE.HemisphereLight('#9db8ff', '#1a2036', .9));
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    this.world = new THREE.Group(); this.scene.add(this.world);
    this.stage = new THREE.Group(); this.scene.add(this.stage);      // 고른 스킬에만 붙는 것(작동 궤도, 연결선)
    this.fx = new THREE.Group(); this.scene.add(this.fx);
    this.ray = new THREE.Raycaster(); this.pointer = new THREE.Vector2(9, 9);
    this.ball = new THREE.SphereGeometry(1, 48, 32); this.pebble = new THREE.SphereGeometry(1, 18, 12);

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.calm = calm.matches;
    calm.addEventListener('change', (e) => { this.calm = e.matches; });
    this.paused = false;                                // 사용자가 누르는 '움직임 멈추기'

    this.listen(canvas);
    new ResizeObserver(() => this.resize()).observe(host);
    document.fonts?.ready.then(() => this.measure());
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  // ------------------------------------------------------------ 만들기

  build(data) {
    this.clear(this.world); this.clear(this.stage); this.clear(this.fx);
    this.labelHost.replaceChildren(); this.labels = []; this.systems.clear(); this.planets.clear(); this.steps = null; this.hovered = null;
    this.portrait = this.host.clientWidth < this.host.clientHeight;

    const uses = new Map(data.systems.map((u) => [u.id, u.color]));
    const eye = this.eye(), right = new THREE.Vector3(0, 1, 0).cross(eye).normalize(), up = eye.clone().cross(right);
    const all = data.collections.map((c) => {
      const skills = data.skills.filter((s) => s.collection === c.id), seed = seedOf(c.id);
      const R = GALAXY, node = (seedOf(`${c.id}/node`) - .5) * 1.5;
      const w = R * .84 * Math.hypot(Math.cos(node), Math.sin(node) * Math.cos(LEAN)), h = R * .84 * Math.hypot(Math.sin(node), Math.cos(node) * Math.cos(LEAN));
      return { ...c, skills, seed, R, node, w: Math.max(w, 300) + 20, h: h + 95 };
    }).sort((a, b) => b.skills.length - a.skills.length || a.seed - b.seed);
    this.labelHost.classList.toggle('crowded', all.length > 12);      // 은하가 많으면 이름표에서 개수를 빼서 서로 겹치지 않게 한다
    const { clientWidth: W, clientHeight: H } = this.host, { inset } = this;
    const layout = pack(all, Math.max(200, W - inset.left - inset.right) / Math.max(200, H - inset.top - inset.bottom));

    all.forEach((c, i) => {
      const group = new THREE.Group();                    // 앞뒤로 흩으면 가까운 은하가 커 보이므로 모두 같은 거리에 둔다
      group.position.copy(right).multiplyScalar(layout.at[i].x).addScaledVector(up, layout.at[i].y);

      const tilt = new THREE.Group(), spin = new THREE.Group();
      this.lean(tilt, eye, c.node);
      const shape = { seed: c.seed * 60 + 2, arms: [2, 3, 2, 4][Math.floor(c.seed * 97) % 4], wind: 2.1 + 1.3 * seedOf(`${c.id}/wind`), bar: Math.max(0, seedOf(`${c.id}/bar`) * 1.7 - .6), turn: c.seed * 6.28, tint: c.color };
      if (!this.baked.has(c.id)) this.baked.set(c.id, bakeGalaxy(this.renderer, shape, this.small ? 512 : 1024));
      const disc = galaxyDisc(this.baked.get(c.id), c.R), dots = galaxyStars(this.small ? 2600 : 5200, c.R, shape), core = galaxyCore(c.R * .95);
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(c.R * .72, c.R * .72, c.R * .16, 24)); hit.visible = false; hit.userData = { system: c.id };
      spin.add(disc, dots); tilt.add(spin, hit); group.add(tilt, core);

      const sys = this.makeSolarSystem(c, uses);
      group.add(sys.orbit, sys.star, sys.halo);
      this.world.add(group);
      const label = this.makeLabel('label-system', c.name, countText(c.skills), () => this.events.onSystem(c.id));
      this.systems.set(c.id, { ...c, group, tilt, spin, disc, dots, core, hit, label, near: 0, dim: 1, hover: 0, ...sys, skills: c.skills.map((s) => s.id) });
    });
    const rims = () => { this.world.updateMatrixWorld(true); for (const s of this.systems.values()) s.rim = this.circle(s, 24); return [...this.systems.values()].flatMap((s) => s.rim); };
    const { center, dist } = this.frameAll(rims(), eye, 30), seat = center.addScaledVector(eye, dist);
    for (const s of this.systems.values()) this.lean(s.tilt, seat.clone().sub(s.group.position).normalize(), s.node);      // 가장자리 은하도 똑같은 각도로 보이게 실제 보는 자리에서 다시 기울인다
    rims();
    this.measure(); this.warm();
  }

  /** 은하 원반을 보는 쪽(view)에서 LEAN 만큼 기울인다. 기우는 방향(node)만 은하마다 다르다. */
  lean(tilt, view, node) {
    const right = new THREE.Vector3(0, 1, 0).cross(view).normalize(), up = view.clone().cross(right);
    const axis = right.multiplyScalar(Math.cos(node)).addScaledVector(up, Math.sin(node));
    tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), view.clone().applyAxisAngle(axis, LEAN));
  }

  /** 은하 한가운데의 태양계. 스킬 하나가 궤도 하나를 쓰고, 지침서가 짧은 것부터 안쪽에서 돈다. */
  makeSolarSystem(c, uses) {
    const orbit = new THREE.Group(), color = `#${new THREE.Color('#ffb052').lerp(new THREE.Color(c.color), .16).getHexString()}`;
    orbit.rotation.set((c.seed - .5) * .16, 0, (seedOf(`${c.id}/z`) - .5) * .16);
    const star = new THREE.Mesh(this.ball, starMaterial(color)); star.scale.setScalar(SUN);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMaterial(color, SUN / (GLOW / 2)));
    halo.scale.setScalar(GLOW); halo.renderOrder = 1;
    const line = new THREE.LineBasicMaterial({ color: '#b9c9ee', transparent: true, opacity: .2, toneMapped: false, depthWrite: false }), dash = new THREE.LineDashedMaterial({ color: '#b9c9ee', transparent: true, opacity: .2, toneMapped: false, depthWrite: false, dashSize: .34, gapSize: .46 });
    const order = c.skills.map((s) => ({ s, r: planetRadius(s) })).sort((a, b) => a.r - b.r), n = order.length, used = {};
    const giants = order.findIndex(({ s }) => s.size >= 13000), split = n < 8 ? -1 : giants > 1 && giants < n - 1 ? giants : order[0].s.size ? -1 : Math.floor(n / 2);
    const few = n < 3;                                  // 스킬이 한둘이면 태양이 화면을 다 차지하지 않게 궤도를 넓힌다
    let at = SUN + (few ? 8.6 : 3.1), belt = null, planets = [];
    order.forEach(({ s, r }, i) => {
      if (i) at += .57 * (order[i - 1].r + r) + .72;
      if (i === split) { belt = asteroidBelt(this.small ? 700 : 1700, at + .2, at + 2.0); orbit.add(belt); at += 2.7 + r * .5; }
      const kind = s.installed ? planetGroup(s) : 'off', k = (used[kind] = (used[kind] ?? Math.floor(c.seed * 4) * (n < 3 ? 1 : 0) - 1) + 1);
      const p = this.makePlanet(s, c, s.installed ? planetLook(kind, k, seedOf(s.id)) : OFF, r, color, uses.get(s.system));
      Object.assign(p, { orbit: at, angle: n < 5 ? [-.55, -2.5, .45, 3.3][i] : i * 2.399 + c.seed * 6.28, speed: .085 * Math.pow((SUN + 3.1) / at, 1.5) });
      const path = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 221 }, (_, j) => new THREE.Vector3(Math.cos((j / 220) * Math.PI * 2) * at, 0, Math.sin((j / 220) * Math.PI * 2) * at))), s.installed ? line : dash);
      if (!s.installed) path.computeLineDistances();       // 설치하지 않은 스킬의 궤도는 점선
      orbit.add(p.group, path);
      planets.push(p);
    });
    const system = { orbit, star, halo, line, dash, belt, planets, radius: Math.max(at + order[n - 1].r, 9) };
    this.turnPlanets(system, 0);
    return system;
  }

  turnPlanets(s, dt) {
    for (const p of s.planets) { p.angle += dt * p.speed; p.group.position.set(Math.cos(p.angle) * p.orbit, 0, -Math.sin(p.angle) * p.orbit); }
    if (s.belt) s.belt.rotation.y += dt * .012;
  }

  makePlanet(skill, sys, look, r, sunColor, useColor) {
    const seed = seedOf(skill.id), ringed = skill.scripts > 0, group = new THREE.Group();
    const body = new THREE.Mesh(this.ball, planetMaterial(look, seed, sunColor, ringed)), air = new THREE.Mesh(this.ball, airMaterial(look));
    air.scale.setScalar(r * 1.055); air.renderOrder = 2;
    body.scale.setScalar(r); body.rotation.set((seed - .5) * .7, seed * 6, (seed - .5) * .5);
    group.add(body, air);

    let ring = null;
    if (ringed) {
      const tilt = new THREE.Group(); tilt.rotation.set(1.22 + seed * .3, (seed - .5) * .7, 0);
      ring = ringMesh(r, look.colors, seed, sunColor); ring.renderOrder = 3;
      tilt.add(ring);
      group.add(tilt);
    }
    const moons = new THREE.Group(); moons.rotation.set(.35 - seed * .5, 0, .2);
    for (let i = 0; i < moonCount(skill.files); i++) {
      const m = new THREE.Mesh(this.pebble, planetMaterial(MOON, seed + i * .13, sunColor));
      const a = i * 1.75 + seed * 6, d = r * ((ringed ? 1.98 : 1.62) + i * .12);
      m.scale.setScalar(r * (.125 - i * .016)); m.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      moons.add(m);
    }
    group.add(moons);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(Math.max(r * 1.3, 1.15), 12, 8)); hit.visible = false; hit.userData = { skill: skill.id };
    group.add(hit);

    const label = this.makeLabel(skill.installed ? 'label-planet' : 'label-planet label-off', skill.ko, skill.installed ? '' : '설치 전', () => this.events.onSkill(skill.id), useColor);
    const planet = { id: skill.id, skill, system: sys.id, group, body, air, ring, moons, hit, r, label, pos: new THREE.Vector3(), glow: 0, size: 0 };
    this.planets.set(skill.id, planet);
    return planet;
  }

  makeLabel(cls, text, extra, onClick, color) {
    const el = document.createElement('button');
    el.type = 'button'; el.tabIndex = -1; el.className = `label ${cls}`;
    if (color) { const dot = document.createElement('i'); dot.className = 'dot'; dot.style.setProperty('--c', color); el.append(dot); }
    el.append(text);
    if (extra) { const s = document.createElement('span'); s.textContent = extra; el.append(s); }
    el.addEventListener('click', onClick);
    this.labelHost.append(el);
    const label = { el, w: 0, h: 0, shown: null, cls };
    this.labels.push(label);
    return label;
  }

  measure() { for (const l of this.labels) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; } }

  clear(group) {
    group.traverse((o) => {
      if (o.geometry && o.geometry !== this.ball && o.geometry !== this.pebble) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    group.clear();
  }

  // ------------------------------------------------------------ 이동

  setInset(inset) { Object.assign(this.inset, inset); }

  /** 가로 rx, 세로 ry 크기가 가려지지 않은 화면 영역에 꼭 맞는 거리 */
  fit(rx, ry, labels = 0) {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1, t = Math.tan((FOV * Math.PI) / 360);
    const uw = Math.max(160, w - this.inset.left - this.inset.right), uh = Math.max(110, h - this.inset.top - this.inset.bottom - labels);
    return Math.max((ry * h) / (t * uh), (rx * h) / (t * uw));
  }

  /** 모든 점이 가려지지 않은 영역에 들어오는 중심과 거리를 찾는다. 원근 때문에 앞쪽이 커지므로 되풀이해서 맞춘다. */
  frameAll(points, direction, pad) {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1, t = Math.tan((FOV * Math.PI) / 360);
    const halfX = (t * Math.max(160, w - this.inset.left - this.inset.right)) / h, halfY = (t * Math.max(160, h - this.inset.top - this.inset.bottom)) / h;
    const dir = direction.clone().normalize(), right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right);
    const center = points.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(points.length), v = new THREE.Vector3();
    let dist = Math.max(20, points.reduce((a, p) => Math.max(a, p.distanceTo(center)), 0) * 3);
    for (let n = 0; n < 40; n++) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of points) {
        v.copy(p).sub(center);
        const z = Math.max(1, dist - v.dot(dir)), x = v.dot(right), y = v.dot(up);
        x0 = Math.min(x0, (x - pad) / z); x1 = Math.max(x1, (x + pad) / z); y0 = Math.min(y0, (y - pad) / z); y1 = Math.max(y1, (y + pad) / z);
      }
      center.addScaledVector(right, ((x0 + x1) / 2) * dist * .8).addScaledVector(up, ((y0 + y1) / 2) * dist * .8);
      dist *= 1 + (Math.max((x1 - x0) / (2 * halfX), (y1 - y0) / (2 * halfY)) - 1) * .8;
    }
    return { center, dist };
  }

  /** 은하 가장자리의 점들. 태양계는 orbitRim 을 쓴다. */
  circle(s, n = 16) { return Array.from({ length: n }, (_, i) => s.tilt.localToWorld(new THREE.Vector3(Math.cos((i / n) * 6.283), 0, Math.sin((i / n) * 6.283)).multiplyScalar(s.R * .74))); }
  orbitRim(s, n = 20) { return Array.from({ length: n }, (_, i) => s.orbit.localToWorld(new THREE.Vector3(Math.cos((i / n) * 6.283), 0, Math.sin((i / n) * 6.283)).multiplyScalar(s.radius))); }

  /** 전체를 볼 때의 시선 방향 */
  eye() { return new THREE.Vector3(0, this.portrait ? 1.1 : .78, 1).normalize(); }

  /** 확대와 이동을 한 경로로 묶어 날아간다. 가던 중에 목적지가 바뀌면 속도를 이어받는다. */
  fly(target, direction, distance, { quick = false } = {}) {
    const from = this.camera.position.clone().sub(this.controls.target), d0 = Math.max(from.length(), .01), move = this.controls.target.distanceTo(target);
    const a = new THREE.Spherical().setFromVector3(from), b = new THREE.Spherical().setFromVector3(direction);
    b.theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));       // 가까운 쪽으로 돈다
    const path = zoomPath(d0, distance, move), turn = Math.hypot(b.theta - a.theta, b.phi - a.phi);
    const dur = this.calm ? 0 : quick ? .7 : clamp(.85 + path.S * .46 + turn * .18, 1.1, 3.1);
    const old = this.flight, carry = old && old.dur ? clamp((old.speed * old.path.S * dur) / (old.dur * Math.max(path.S, .3)), 0, 2.4) : 0;
    this.flight = { t: 0, dur, path, a, b, t0: this.controls.target.clone(), t1: target.clone(), carry, speed: 0, d1: distance };
    this.controls.enabled = false; this.distance = distance;
    this.controls.minDistance = .5; this.controls.maxDistance = 9000;
  }

  focusAll(opt) {
    this.level = 'all'; this.system = this.skill = null; this.endStage();
    if (!this.systems.size) return;
    this.inset.bottom += 34;                           // 아래쪽 이름표가 들어갈 자리
    const { center, dist } = this.frameAll([...this.systems.values()].flatMap((s) => s.rim), this.eye(), 30);
    this.inset.bottom -= 34;
    this.fly(center, this.eye(), dist, opt);
  }

  focusSystem(id, opt) {
    const s = this.systems.get(id);
    if (!s) return this.focusAll(opt);
    this.level = 'system'; this.system = id; this.skill = null; this.endStage();
    const { clientWidth: W, clientHeight: H } = this.host, { inset } = this;
    const lift = Math.asin(clamp((H - inset.top - inset.bottom) / Math.max(1, W - inset.left - inset.right), .57, .94));      // 빈 자리가 세로로 길수록 위에서 내려다본다
    const dir = new THREE.Vector3(.22, Math.tan(lift) * 1.02, 1);
    const { center, dist } = this.frameAll(this.orbitRim(s), dir, s.planets.length < 3 ? 1 : 2);
    this.fly(center, dir, dist, opt);
  }

  focusSkill(id, { comet = false, step = 0, autoplay = true } = {}) {
    const p = this.planets.get(id);
    if (!p) return this.focusAll();
    const s = this.systems.get(p.system), from = this.camera.position.clone();
    this.level = 'skill'; this.system = p.system; this.skill = id; this.flow = 0; this.endStage();
    this.world.updateMatrixWorld(true);
    p.group.getWorldPosition(p.pos);
    const R = p.r * 2.45, distance = this.fit(R * 1.40, R * 1.04, 44), dir = this.clearSide(p, s, R, distance);
    this.fly(p.pos, dir, distance);
    this.makeStage(p, dir, R);
    this.key.position.copy(s.group.position).sub(p.pos).normalize().addScaledVector(dir, .5);      // 탐사선도 같은 별빛을 받는다
    this.setStep(step, false);
    this.autoplay = autoplay && !this.calm;
    if (comet && !this.calm) this.launch(from, p);
  }

  /** 별빛이 비스듬히 들면서 다른 행성이 앞을 덜 가리는 방향을 고른다. 그래도 가리는 행성은 잠시 숨긴다. */
  clearSide(p, s, R, distance) {
    const sun = s.group.position.clone().sub(p.pos).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
    const others = [{ id: null, pos: s.group.position, r: SUN }];
    for (const q of this.planets.values()) if (q.system === p.system && q !== p) others.push({ id: q.id, pos: q.group.getWorldPosition(new THREE.Vector3()), r: q.r * 1.6 });
    let best = null;
    for (let k = -12; k <= 12; k++) {
      const a = k * .22, dir = sun.clone().applyAxisAngle(up, a).setY(.42).normalize(), cam = p.pos.clone().addScaledVector(dir, distance), blocked = [];
      let cost = Math.abs(Math.abs(a) - 1) * .7;
      for (const o of others) {
        v.copy(cam).sub(o.pos);
        const along = v.dot(dir), side = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
        if (along < -o.r || along > distance) continue;               // 카메라 뒤이거나 행성보다 멀다
        const room = (R * 1.35) / distance + o.r / Math.max(along, .1) - side / Math.max(along, .1);
        if (room > 0) { cost += .6 + Math.min(room, 1.5); blocked.push(o.id); }
      }
      if (!best || cost < best.cost) best = { cost, dir, blocked };
    }
    this.blocked = new Set(best.blocked);
    return best.dir;
  }

  /** 한 장면에 그리는 점을 420만 개로 묶어 큰 화면에서도 움직임이 끊기지 않게 한다. */
  ratio() { return Math.min(devicePixelRatio, this.sharp, Math.max(1, Math.sqrt(4.2e6 / Math.max(1, this.host.clientWidth * this.host.clientHeight)))); }

  /** 처음 다가갈 때 멈칫하지 않도록, 나중에 쓸 재질까지 미리 준비해 둔다. */
  warm() {
    if (!this.spare) {
      this.spare = new THREE.Group();
      const dash = new THREE.LineDashedMaterial({ transparent: true, toneMapped: false }), ball = (mat) => new THREE.Mesh(this.pebble, mat);
      this.spare.add(this.makeProbe(1), new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]), dash), ball(flat(SIGNAL)), ball(flat(SIGNAL, { transparent: true })), ball(flat(SIGNAL, { transparent: true, side: THREE.DoubleSide, depthWrite: false })), cometPoints(2));
    }
    const ready = () => { for (const p of this.renderer.info.programs) { p.getUniforms(); p.getAttributes(); } };      // 첫 사용 때 하는 확인을 지금 끝낸다
    Promise.all([this.renderer.compileAsync(this.scene, this.camera), this.renderer.compileAsync(this.spare, this.camera, this.scene)]).then(ready, () => {});
  }

  resize(moved = true) {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.ratio());
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    const size = `${w}x${h}`, first = !this.size, same = this.size === size;
    this.size = size;
    if (!moved || first || same) return;               // 처음 잰 크기이거나 해상도만 바뀐 것이면 카메라는 그대로 둔다
    clearTimeout(this.resizing);
    this.resizing = setTimeout(() => {
      if (!this.systems.size) return;
      if (this.portrait !== w < h) this.events.onRebuild();          // 가로와 세로는 은하 배치가 다르다
      else this.refit();
    }, 160);
  }

  refit() {
    if (this.level === 'skill') this.focusSkill(this.skill, { step: this.step, autoplay: false });
    else if (this.level === 'system') this.focusSystem(this.system, { quick: true });
    else this.focusAll({ quick: true });
  }

  // ------------------------------------------------------------ 작동 순서

  makeStage(p, dir, R) {
    const steps = p.skill.steps;
    if (!steps.length) return;
    const up = new THREE.Vector3(0, 1, 0), right = up.clone().cross(dir).normalize();
    const camUp = dir.clone().cross(right).normalize();
    const w = dir.clone().multiplyScalar(.80).addScaledVector(camUp, -.60);
    const at = (a) => p.pos.clone().addScaledVector(right, Math.cos(a) * R).addScaledVector(w, Math.sin(a) * R);
    const angle = (i) => Math.PI * .92 - (i / steps.length) * Math.PI * 2;
    const arc = new THREE.Curve(); arc.getPoint = arc.getPointAt = (t) => at(angle(0) + (angle(steps.length - 1) - angle(0)) * t);
    const tube = (thick, mat) => new THREE.Mesh(new THREE.TubeGeometry(arc, 200, thick, 6), mat);
    const path = tube(p.r * .006, flat('#c9d8f5', { transparent: true, opacity: .42 }));
    const done = tube(p.r * .013, flat(SIGNAL));
    const nodes = steps.map((_, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p.r * .036, 20, 14), flat('#c9d8f5'));
      m.position.copy(at(angle(i))); m.userData = { step: i };
      const hit = new THREE.Mesh(new THREE.SphereGeometry(p.r * .24, 8, 6)); hit.visible = false; hit.userData = { step: i }; m.add(hit);
      return m;
    });
    const labels = steps.map(([title], i) => {
      const l = this.makeLabel('label-step', title, '', () => this.events.onStep(i, true));
      const num = document.createElement('b'); num.textContent = i + 1; l.el.prepend(num);
      l.w = l.el.offsetWidth; l.h = l.el.offsetHeight;
      return l;
    });
    const probe = this.makeProbe(p.r * .105);
    this.stage.add(path, done, probe, ...nodes);
    this.steps = { nodes, labels, at, angle, done, probe, center: p.pos, count: steps.length, pos: 0, from: 0, to: 0, t: 1, hold: 0 };

    for (const id of p.skill.next) {                                 // 이어서 쓰기 좋은 스킬까지 점선
      const q = this.planets.get(id);
      if (!q) continue;
      const b = q.group.getWorldPosition(new THREE.Vector3()), mid = p.pos.clone().lerp(b, .5); mid.y += p.pos.distanceTo(b) * .22;
      const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(p.pos, mid, b).getPoints(70)), new THREE.LineDashedMaterial({ color: '#c9d8f5', dashSize: .22, gapSize: .30, transparent: true, opacity: .32, toneMapped: false }));
      arc.computeLineDistances(); this.stage.add(arc);
    }
  }

  makeProbe(s) {
    const g = new THREE.Group();
    const add = (geo, color, x, y, z, shine = 20) => { const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color, shininess: shine, specular: shine > 40 ? '#ffe2a8' : '#59627a', side: THREE.DoubleSide })); m.position.set(x, y, z); g.add(m); return m; };
    add(new THREE.BoxGeometry(.72, .82, .95), '#b98a3a', 0, 0, 0, 70);                                   // 금박 단열재로 싼 몸체
    add(new THREE.BoxGeometry(.5, .1, .6), '#8d94a3', 0, .46, 0);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(.035, .035, .5, 8), '#aeb6c6', s * .58, 0, 0).rotation.z = Math.PI / 2;
      for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(.66, .035, .82), '#16264f', s * (1.14 + i * .70), 0, 0, 60);   // 태양 전지판
    }
    const dish = add(new THREE.SphereGeometry(.46, 24, 10, 0, Math.PI * 2, 0, .95), '#e9edf5', 0, .30, .62); dish.rotation.x = -Math.PI / 2; dish.position.set(0, .05, .12);
    add(new THREE.CylinderGeometry(.018, .018, .8, 6), '#dfe5f0', .2, .85, -.2);
    g.scale.setScalar(s);
    return g;
  }

  setStep(i, animate = true) {
    const s = this.steps;
    if (!s) return;
    this.step = clamp(i, 0, s.count - 1);
    s.from = s.pos; s.to = this.step; s.t = animate && !this.calm ? 0 : 1; s.hold = 0;
    if (s.t === 1) s.pos = s.to;
    s.nodes.forEach((n, k) => { n.material.color.set(k === this.step ? '#ffffff' : k < this.step ? SIGNAL : '#c9d8f5'); });
    s.labels.forEach((l, k) => l.el.classList.toggle('on', k === this.step));
  }

  play(on) { this.playing = on && !!this.steps; if (this.playing) this.steps.hold = 0; this.events.onPlay(this.playing); }

  endStage() {
    this.clear(this.stage); this.playing = this.autoplay = false; this.blocked = null;
    if (this.steps) { const gone = new Set(this.steps.labels); gone.forEach((l) => l.el.remove()); this.labels = this.labels.filter((l) => !gone.has(l)); }
    this.steps = null;
  }

  // ------------------------------------------------------------ 신호

  launch(from, planet) {
    this.clear(this.fx);
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    const start = from.addScaledVector(forward, this.camera.position.distanceTo(planet.pos) * .12).add(new THREE.Vector3(0, -this.camera.position.distanceTo(planet.pos) * .05, 0));
    const N = 900, tail = cometPoints(N);
    tail.material.uniforms.dpr.value = this.renderer.getPixelRatio();
    const wave = new THREE.Mesh(new THREE.RingGeometry(.985, 1, 128), flat(SIGNAL, { transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    wave.position.copy(planet.pos);
    this.fx.add(tail, wave);
    const mid = start.clone().lerp(planet.pos, .5); mid.y += start.distanceTo(planet.pos) * .12;
    this.comet = { t: 0, dur: Math.max(.7, this.flight.dur * .84), rate: Math.max(1, Math.log(start.distanceTo(planet.pos) / (planet.r * 4))), curve: new THREE.QuadraticBezierCurve3(start, mid, planet.pos.clone()), tail, wave, r: planet.r, N };
  }

  moveComet(dt) {
    const c = this.comet;
    c.t += dt / c.dur;
    const e = ease(Math.min(c.t, 1)), along = (x) => (1 - Math.exp(-c.rate * Math.max(0, x))) / (1 - Math.exp(-c.rate)), at = along(e), v = new THREE.Vector3(), pos = c.tail.geometry.attributes.position;
    const wide = .022 * this.camera.position.distanceTo(c.curve.getPoint(at, v));
    for (let i = 0; i < c.N; i++) {                                    // 꼬리는 뒤로 갈수록 옅게 퍼진다
      const k = i / c.N, s = wide * k * 1.1;
      c.curve.getPoint(along(e - k * Math.min(.30, e)), v);                // 막 떠났을 때도 점을 모두 써서 꼬리가 끊겨 보이지 않게 한다
      pos.setXYZ(i, v.x + Math.sin(i * 12.9898) * s, v.y + Math.sin(i * 78.233) * s, v.z + Math.sin(i * 37.719) * s);
    }
    pos.needsUpdate = true;
    c.tail.material.uniforms.fade.value = 1 - clamp((c.t - .9) / .16, 0, 1);
    const w = clamp((c.t - .97) / .8, 0, 1);
    c.wave.quaternion.copy(this.camera.quaternion); c.wave.scale.setScalar(c.r * (1.04 + 1.1 * (1 - Math.pow(1 - w, 3)))); c.wave.material.opacity = w > 0 ? (1 - w) * (1 - w) * .8 : 0;
    if (w >= 1) { this.clear(this.fx); this.comet = null; }
  }

  // ------------------------------------------------------------ 입력

  listen(canvas) {
    let down = null;
    canvas.addEventListener('pointermove', (e) => { this.setPointer(e); this.pointing = e.pointerType !== 'touch'; });
    canvas.addEventListener('pointerleave', () => { this.pointing = false; });
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    let cut = false;
    const hold = () => { cut = !!this.flight && this.flight.t > .12; if (cut) this.land(); };        // 날아가는 중에 잡으면 그 자리에서 조작을 넘긴다
    this.host.addEventListener('pointerdown', hold, true); this.host.addEventListener('wheel', hold, { capture: true, passive: true });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      down = null; this.setPointer(e);
      const hit = this.pick();
      if (!hit) { if (cut) this.refit(); return; }              // 빈 곳을 가볍게 눌렀으면 가던 길을 마저 간다
      if (hit.step !== undefined) this.events.onStep(hit.step, true);
      else if (hit.skill) this.events.onSkill(hit.skill);
      else this.events.onSystem(hit.system);
    });
  }

  setPointer(e) {
    const b = this.host.getBoundingClientRect();
    this.pointer.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  }

  pick() {
    const list = [];
    if (this.steps) list.push(...this.steps.nodes.map((n) => n.children[0]));
    for (const p of this.planets.values()) if (this.level !== 'all' && p.system === this.system && p.id !== this.skill) list.push(p.hit);
    if (this.level === 'all') for (const s of this.systems.values()) list.push(s.hit);
    this.ray.setFromCamera(this.pointer, this.camera);
    return this.ray.intersectObjects(list, false)[0]?.object.userData ?? null;
  }

  /** 비행을 끝내고 손으로 움직일 수 있게 한다. */
  land() {
    const { controls } = this;
    this.flight = null; controls.enabled = true;
    const now = this.camera.position.distanceTo(controls.target);
    controls.minDistance = Math.min(now, this.distance * (this.level === 'skill' ? .55 : .3)); controls.maxDistance = Math.max(now, this.distance * 1.9);
    if (this.autoplay) { this.autoplay = false; this.play(true); }
  }

  /** 화면이 계속 느리면 해상도를 한 단계씩 낮춘다. 낮춰도 빨라지지 않으면(절전 모드의 30프레임 제한 등) 되돌리고 그만둔다. */
  watchSpeed(gap) {
    if (this.settledSpeed) return;
    if (gap > .25 || this.flight || document.visibilityState !== 'visible') { this.slow = this.frames = 0; return; }
    this.slow = (this.slow ?? 0) + gap; this.frames = (this.frames ?? 0) + 1;
    if (this.frames < 80) return;
    const now = this.slow / this.frames, before = this.beforeDrop;
    this.slow = this.frames = 0;
    if (before && now > before * .85) { this.sharp += .5; this.settledSpeed = true; this.resize(false); return; }
    this.beforeDrop = null;
    if (now > 1 / 40 && this.sharp > 1) { this.beforeDrop = now; this.sharp -= .5; this.resize(false); }
  }

  // ------------------------------------------------------------ 매 장면

  frame(now) {
    const gap = (now - this.last) / 1000, dt = Math.min(gap, .05); this.last = now;
    if (!this.active || !this.host.clientWidth) return;
    this.watchSpeed(gap);
    this.still = this.calm || this.paused;
    if (!this.still) this.time += dt;
    const { camera, controls } = this;

    if (this.flight) {
      const f = this.flight, t = (f.t = f.dur ? Math.min(1, f.t + dt / f.dur) : 1), { a, b, carry } = f;
      const e = 3 * t * t - 2 * t * t * t + carry * (t * t * t - 2 * t * t + t);
      f.speed = 6 * t - 6 * t * t + carry * (3 * t * t - 4 * t + 1);
      const [d, along] = f.path.at(clamp(e, 0, 1)), swing = smooth(0, 1, e);
      controls.target.lerpVectors(f.t0, f.t1, t === 1 ? 1 : along);
      camera.position.setFromSphericalCoords(t === 1 ? f.d1 : d, a.phi + (b.phi - a.phi) * swing, a.theta + (b.theta - a.theta) * swing).add(controls.target);
      camera.lookAt(controls.target);
      if (f.t === 1) {
        this.land();
      }
    }
    if (controls.enabled) controls.update();
    this.shiftView(dt);

    this.flow += ((this.level === 'skill' || this.still ? 0 : 1) - this.flow) * settle(dt, 2);
    if (this.level === 'skill') this.flow = 0;
    for (const s of this.systems.values()) {
      if (!this.still) s.spin.rotation.y += dt * .010;
      if (s.id === this.system && this.flow > .001) this.turnPlanets(s, dt * this.flow);
    }
    this.world.updateMatrixWorld(true); camera.updateMatrixWorld();

    this.hover();
    this.paint(dt);
    if (this.steps) this.moveProbe(dt);
    if (this.comet) this.moveComet(dt);
    this.placeLabels();
    this.renderer.render(this.scene, camera);
  }

  /** 패널과 입력창에 가려지지 않은 영역의 한가운데로 화면 중심을 옮긴다. */
  shiftView(dt) {
    const w = this.host.clientWidth, h = this.host.clientHeight, k = this.calm ? 1 : settle(dt, 4.2);
    this.view.x += ((this.inset.right - this.inset.left) / 2 - this.view.x) * k;
    this.view.y += ((this.inset.bottom - this.inset.top) / 2 - this.view.y) * k;
    this.camera.setViewOffset(w, h, this.view.x, this.view.y, w, h);
  }

  hover() {
    const hit = this.pointing && !this.flight ? this.pick() : null;
    this.hovered = hit;
    this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
  }

  pixels(world, r) { return (r / this.camera.position.distanceTo(world)) * (this.host.clientHeight / (2 * Math.tan((FOV * Math.PI) / 360))); }

  paint(dt) {
    const dpr = this.renderer.getPixelRatio(), k = settle(dt, 9), { camera } = this;
    const dust = this.dust.material.uniforms; dust.dpr.value = dpr; dust.amount.value = 1 - smooth(160, 420, camera.position.distanceTo(this.controls.target));
    this.sky.position.copy(camera.position); this.stars.position.copy(camera.position);
    Object.assign(this.stars.material.uniforms.time, { value: this.time }); this.stars.material.uniforms.dpr.value = dpr; this.stars.material.uniforms.calm.value = this.still ? 1 : 0;
    this.close = (this.close ?? 0) + ((this.level === 'skill' ? 1 : 0) - (this.close ?? 0)) * settle(dt, 2);
    for (const s of this.systems.values()) {
      const on = this.level === 'all' && (this.hovered?.system === s.id || s.label.el.matches(':hover')) ? 1 : 0;
      s.hover += (on - s.hover) * k;
      s.dim += ((this.level === 'all' || s.id === this.system ? 1 : .42) - s.dim) * settle(dt, 2.6);       // 들어간 은하가 아니면 배경으로 물러난다
      const near = s.near = 1 - smooth(s.R * .38, s.R * 1.25, camera.position.distanceTo(s.group.position));
      const d = s.disc.material.uniforms, g = s.dots.material.uniforms;
      d.amount.value = s.dim * (1 - .5 * near) * (1 - .55 * near * this.close); d.near.value = near; d.hover.value = s.hover;
      g.dpr.value = dpr; g.amount.value = s.dim * (1 + .35 * s.hover);
      s.core.visible = near < .995; s.core.material.uniforms.amount.value = s.dim * (1 - near) * (1 + .5 * s.hover); s.core.quaternion.copy(camera.quaternion);
      s.orbit.visible = s.star.visible = s.halo.visible = near > .004;
      if (!s.orbit.visible) continue;
      const u = s.star.material.uniforms, h = s.halo.material.uniforms;
      u.time.value = this.time; u.px.value = this.pixels(s.group.position, SUN); h.time.value = this.time; h.amount.value = near;
      s.line.opacity = .21 * near; s.dash.opacity = .34 * near; s.halo.quaternion.copy(camera.quaternion);
      if (s.belt) { s.belt.material.uniforms.dpr.value = dpr; s.belt.material.uniforms.amount.value = near; }
    }
    for (const p of this.planets.values()) {
      const home = this.systems.get(p.system);
      if (!home.orbit.visible) { p.size = p.glow = 0; continue; }
      p.group.getWorldPosition(p.pos);
      p.glow += ((this.hovered?.skill === p.id || p.label.el.matches(':hover') ? 1 : 0) - p.glow) * k;
      const sun = home.group.position, px = this.pixels(p.pos, p.r);
      for (const m of [p.body, ...p.moons.children]) {
        const u = m.material.uniforms; u.sun.value.copy(sun); u.px.value = m === p.body ? px : px * .12; u.hover.value = p.glow; u.time.value = this.time;
      }
      const a = p.air.material.uniforms; a.sun.value.copy(sun); a.hover.value = p.glow; p.air.visible = px > 7;
      if (p.ring) { p.ring.material.uniforms.sun.value.copy(sun); p.ring.getWorldDirection(p.body.material.uniforms.ringN.value); }
      p.size += ((this.blocked?.has(p.id) ? 0 : smooth(.05, .7, home.near)) - p.size) * (this.calm ? 1 : settle(dt, 6));
      p.group.visible = p.size > .02; p.group.scale.setScalar(Math.max(.001, p.size * (1 + p.glow * .06)));
      if (!this.still) { p.body.rotation.y += dt * .045; p.moons.rotation.y += dt * .10; }
    }
  }

  moveProbe(dt) {
    const s = this.steps;
    if (s.t < 1) { s.t = Math.min(1, s.t + dt / TRAVEL); s.pos = s.from + (s.to - s.from) * ease(s.t); }
    else if (this.playing && (s.hold += dt) > HOLD) {
      if (this.step + 1 < s.count) this.events.onStep(this.step + 1, false); else this.play(false);
    }
    const a = s.angle(s.pos), bob = Math.sin(this.time * 1.4) * .012;
    s.probe.position.copy(s.at(a)).addScaledVector(this.camera.up, s.probe.scale.x * 2.1 + bob);
    s.probe.lookAt(s.center); s.probe.rotateZ(Math.sin(this.time * .7) * .05);
    s.done.geometry.setDrawRange(0, Math.round((s.pos / Math.max(1, s.count - 1)) * 200) * 36);
    s.nodes.forEach((n, i) => { n.scale.setScalar(i === this.step ? 1.5 : 1); });
  }

  placeLabels() {
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3(), c = new THREE.Vector3(), taken = [], settled = !this.flight || this.flight.t > .72;
    const place = (l, world, dx, dy, want, force = false, keep = false, avoid = null) => {
      v.copy(world).project(this.camera);
      let x = (v.x * .5 + .5) * w + dx - l.w / 2, y = (-v.y * .5 + .5) * h + dy;
      if (keep === 'edge') x = clamp(x, Math.max(4, this.inset.left - 24), Math.max(4, w - Math.max(4, this.inset.right - 24) - l.w));
      else if (keep) {                                                    // 메뉴나 패널에 닿으면 안쪽으로 밀고 점 아래에 붙인다
        const near = clamp(x, this.inset.left + 2, Math.max(this.inset.left + 2, w - this.inset.right + 20 - l.w));
        if (near !== x) { x = near; y = (-v.y * .5 + .5) * h + 13; }
      }
      const box = [x - 3, y - 1, x + l.w + 3, y + l.h + 1];
      const hits = (b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1], free = !taken.some(hits) && !avoid?.some(hits);
      const { inset } = this, inside = x > Math.max(2, inset.left - 26) && x + l.w < w - Math.max(2, inset.right - 26) && y > inset.top - 34 && y + l.h < h - inset.bottom + 16;
      const show = want && v.z < 1 && (force || free) && inside;
      if (show) taken.push(box);
      if (show !== l.shown) { l.shown = show; l.el.classList.toggle('show', show); }
      if (v.z < 1) l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      return show;
    };
    if (this.steps) {
      c.copy(this.steps.center).project(this.camera);
      const order = [this.step, ...this.steps.labels.keys()].filter((x, i, all) => all.indexOf(x) === i);
      for (const i of order) {
        const l = this.steps.labels[i], n = this.steps.nodes[i].position;
        v.copy(n).project(this.camera);
        const dx = (v.x - c.x) * w, dy = -(v.y - c.y) * h, len = Math.hypot(dx, dy) || 1;
        const side = Math.abs(dx) / len;
        place(l, n, (dx / len) * (l.w / 2 + 16) * side, dy > 0 ? 14 : -l.h - (i === this.step ? 44 : 14), settled, true, true);
      }
    }
    const near = [...this.planets.values()].sort((a, b) => b.glow - a.glow || a.pos.distanceToSquared(this.camera.position) - b.pos.distanceToSquared(this.camera.position));
    const balls = [];                                                 // 이름표가 다른 행성이나 태양을 덮지 않게 먼저 피해 본다
    if (this.level === 'system' && settled) for (const p of [...near.filter((q) => q.system === this.system), { pos: this.systems.get(this.system).group.position, r: SUN }]) {
      const px = this.pixels(p.pos, p.r) * .9; v.copy(p.pos).project(this.camera);
      const x = (v.x * .5 + .5) * w, y = (-v.y * .5 + .5) * h; balls.push([x - px, y - px, x + px, y + px, p]);
    }
    for (const p of near) {
      const here = p.system === this.system && this.level === 'system';
      const gap = this.pixels(p.pos, p.r) + 7, l = p.label, want = here && settled;
      const spots = [[0, gap], [0, -gap - l.h], [gap + l.w / 2, -l.h / 2], [-gap - l.w / 2, -l.h / 2]];      // 아래, 위, 오른쪽, 왼쪽
      const tries = !want ? [0] : [p.side ?? 0, 0, 1, 2, 3];                       // 붙어 있던 쪽을 먼저 써서 이리저리 튀지 않게 한다
      const others = balls.filter((b) => b[4] !== p), put = (avoid) => tries.some((k) => place(l, p.pos, ...spots[k], want, false, false, avoid) && ((p.side = k), true));
      if (!put(others) && !(want && put(null)) && p.glow > .5) place(l, p.pos, ...spots[0], want, true);
    }
    for (const s of this.systems.values()) {                          // 이름표는 궤도 맨 아래에 붙여 행성을 가리지 않게 한다
      v.copy(s.group.position).project(this.camera);
      const mid = v.y;
      let low = 1e9, high = -1e9;
      for (const q of s.rim) { const y = v.copy(q).project(this.camera).y; low = Math.min(low, y); high = Math.max(high, y); }
      const want = this.level === 'all' && settled, gap = 5;
      const below = ((mid - low) / 2) * h + gap;
      // 아래에 자리가 없으면 조금 비키거나 위에 붙이고, 전체 화면에서는 이름을 숨기지 않는다
      const above = -((high - mid) / 2) * h - gap - s.label.h;
      const spots = [[0, below], [14, below], [-14, below], [28, below], [-28, below], [0, below - 14], [0, below + 14], [0, above], [42, below], [-42, below], [0, below + s.label.h]];
      const tries = want ? [this.flight ? 0 : s.side ?? 0, ...spots.keys()] : [0];
      if (!tries.some((k) => place(s.label, s.group.position, ...spots[k], want, false, 'edge') && ((s.side = k), true)) && want) place(s.label, s.group.position, ...spots[0], true, true, 'edge');
    }
  }
}
