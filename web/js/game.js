// 게임기와 카트리지. 모음집은 카트리지, 스킬은 그 안의 스테이지다.
// main.js 가 무엇을 보여 줄지(v)를 정해 show 로 넘기고, 여기서는 물건을 만들고 움직이고 눌린 것을 알려 준다.
import { Solid, THREE, bowl, clamp, cross, disc, dome, edge, foot, glossy, group, hole, keep, mesh, mix, paint, pill, plastic, poly, rect, seeded, sheet, slab, solid, tone, toss, write } from './forms.js';
import { Stage } from './stage.js';
import { CARD, CART, TALL, everyLayout, homeLayout, nextItem, wideFor } from './layout.js';
import { Lcd, card, cover, doors, level, logo, preview, status, world } from './lcd.js';
import { buddy } from './pixels.js';
import { play } from './sound.js';

const AWAY = 11;                                  // 카트리지를 꽂으면 나머지는 화면 위쪽 밖으로 비켜난다
const FAR = -70;                                  // 모든 스킬 카드는 아래쪽 먼 곳에 펼쳐 둔다
const INK = '#1d1d20', WHITE = '#ffffff';
const DIRS = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
const share = (geo) => { geo.userData.keep = true; return geo; };

// ---------------------------------------------------------------- 여럿이 함께 쓰는 모양 (한 번만 깎는다)
const ART = { w: 1.16, h: 1.2, y: .17 };          // 카트리지 위쪽의 그림 이름표. 게임기에 꽂아도 이름이 보이게 위에 붙인다
let SHAPES = null;
function shapes() {
  if (SHAPES) return SHAPES; const { w, h, d } = CART, x = w / 2, y = h / 2;
  const side = poly([[x, -y, .06], [x, y, .09], [-x, y, .09], [-x, -y, .06]], 6), label = rect(ART.w + .02, ART.h + .02, .05, 0, ART.y), mark = poly([[0, -.72, .02], [.13, -.55, .02], [-.13, -.55, .02]], 3);
  const body = solid((s) => {
    s.loft(side, foot(0, d * .5, .03, 4)); s.cap(side, .03, 0, [], -1); s.loft(side, edge(d * .5, d, .045, 5)); s.cap(side, .045, d, [[label, -.008], [mark, -.008]]);
    s.loft(label, hole(d, d - .016, .008)); s.cap(label, 0, d - .016); s.loft(mark, hole(d, d - .022, .008, 2)); s.cap(mark, 0, d - .022);
  });
  const pins = solid((s) => { for (let i = 0; i < 12; i++) s.place((i - 5.5) * .09, -y - .003, d / 2, Math.PI / 2).cap(rect(.055, .11, .004, 0, 0, 1), 0, 0); });
  const chip = rect(CARD.w, CARD.h, .09), paper = rect(CARD.w - .13, CARD.h - .13, .04, 0, 0, 4), cardBody = solid((s) => { s.loft(chip, slab(0, CARD.d, .02, 3)); s.cap(chip, .02, CARD.d, [[paper, -.006]]); s.cap(chip, .02, 0, [], -1); s.loft(paper, hole(CARD.d, CARD.d - .012, .006, 2)); s.cap(paper, 0, CARD.d - .012); });
  return SHAPES = { body: share(body), pins: share(pins), label: share(sheet(ART.w, ART.h, .045)), card: share(cardBody) };
}

export class Game {
  constructor(host, { onTip, back } = {}) {
    this.stage = new Stage(host); this.host = host; this.back = back; this.hot = { id: null }; this.hits = null; this.want = null; this.v = null; this.inside = null; this.shift = null; this.lift = 0; this.area = { top: 60, cover: 90 }; this.pickId = null;
    this.stage.ontip = (p, box) => onTip?.(p?.tip ? p : null, box); this.stage.onwheel = (d) => this.rollBy(d * .9); this.stage.ondrag = (dy, dx) => this.rollBy(this.v?.level === 'home' ? dx : dy * 1.6); addEventListener('keydown', (e) => this.key(e));
  }
  get calm() { return this.stage.calm; } set calm(v) { this.stage.calm = v; }
  get active() { return this.stage.active; } set active(v) { this.stage.active = v; if (v) this.stage.wake(); else this.stage.hover(null); }
  wake() { this.stage.wake(); }
  // ------------------------------------------------ 재질
  setLook(look) { this.look = look; this.stage.setLook(look); if (this.v) this.rebuild(); }
  mats() {
    for (const k in this.M ?? {}) this.M[k].dispose(); const L = this.look, G = L.gb, skin = { rough: .5, grain: [88, .06, .05] }, M = {
      body: plastic(L.body, { rough: .55, grain: [88, .08, .05] }), left: plastic(L.left, skin), right: plastic(L.right, skin), shell: plastic(G.shell, skin), key: plastic(L.key, { rough: .4, grain: [95, .05, .05] }), grip: plastic(L.key, { rough: .72, grain: [60, .2, .05] }), a: glossy(G.a, { rough: .4, coat: .6, coatRough: .18 }), pill: plastic(G.pill, { rough: .75, grain: [80, .2, .06] }),
      cart: plastic(L.lit ? '#5b5d65' : '#3b3c42', { rough: .5, grain: [80, .08, .05] }), deep: new THREE.MeshStandardMaterial({ color: '#08080b', roughness: 1, envMapIntensity: 0 }), gold: new THREE.MeshStandardMaterial({ color: '#e7b650', metalness: 1, roughness: .28 }), led: new THREE.MeshStandardMaterial({ color: this.tall ? '#3a0d10' : '#20242b', roughness: .3, emissive: this.tall ? '#ff3b3b' : '#9fd8ff', emissiveIntensity: 0 }), ghost: new THREE.MeshBasicMaterial(),
    }; for (const k in M) keep(M[k]); this.M = M;
  }
  /** 바탕은 무늬 없이 한 가지 색이다. 물건의 그림자만 떨어진다 */
  table() { return mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ color: this.look.mat, roughness: 1, envMapIntensity: 0 }), {}, false); }
  // ------------------------------------------------ 게임기
  console_() {
    const S = this.size, con = this.con = group({}), px = this.lcdWidth() * Math.min(devicePixelRatio || 1, 2) / S.W; this.parts = {};
    this.lcd = new Lcd(S, this.look.lit, Math.min(1.5, Math.max(1, Math.round(px * 4) / 4))); if (S.tall) this.upright(con, S, this.M); else this.wide(con, S, this.M); this.scene.add(con);
  }
  /** 단추 위의 글자나 표시. draw 가 글자이면 그대로 쓰고, 함수이면 128 칸짜리 도화지에 그린다 */
  print(draw, size, color, pose, w = 128) {
    const t = paint(w, 128, (g) => { if (typeof draw === 'string') write(g, draw, { x: 0, y: 0, w, h: 128, size: 104, weight: 750, color, align: 'center', lines: 1 }); else { g.fillStyle = g.strokeStyle = color; draw(g); } });
    return mesh(new THREE.PlaneGeometry(size * w / 128, size), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .6 }), pose, false);
  }
  /** 가로 게임기: 검은 판 양옆에 색이 다른 손잡이 두 개가 끼워져 있다 */
  wide(con, S, M) {
    const { bw, bh, sw, sh } = S, x = bw / 2, y = bh / 2, in_ = x - 2.02, F = .82, top = .72, gw = in_ * 2 - .26, gh = bh - .25, cx = x - 1.01;
    const plate = rect(in_ * 2 - .03, bh, .1, 0, 0, 4), lens = rect(gw + .02, gh + .02, .08, 0, 0, 4);
    con.add(mesh(solid((s) => { s.loft(plate, foot(.06, .4, .08, 5)); s.loft(plate, edge(.4, top, .06, 5)); s.cap(plate, .06, top, [[lens, -.008]]); s.loft(lens, hole(top, top - .03, .008, 2)); }), M.body), mesh(solid((s) => s.cap(lens, -.02, top - .032)), M.deep, {}, false));
    this.lens = mesh(sheet(gw, gh, .07), this.glass(0, '#050506'), { z: top - .008 }, false); con.add(this.lens);
    con.add(mesh(solid((s) => { for (const k of [-1, 1]) for (let i = 0; i < 7; i++) s.place(k * (1.5 + i * .17), -y - .002, .38, Math.PI / 2).cap(pill(.1, .05), 0, 0); s.place(0, -y - .002, .38, Math.PI / 2).cap(pill(.52, .15), 0, 0); }), M.deep, {}, false));
    const stick = disc(.6, 0, 0, 52), put = (id, u, v, geo, m, ...more) => { const o = this.parts[id] = group({ x: u, y: v }, mesh(geo, m), ...more); con.add(o); return o; };
    const round_ = solid((s) => s.loft(disc(.255, 0, 0, 44), dome(F - .12, F + .07, .035, .255, .018, 6))), at = { stickY: 1.27, padY: -.27, gap: .47, low: -1.5, tip: 2.3 };
    for (const k of [-1, 1]) {
      const c = k * cx, a = k * in_, b = k * x, R = 1.03, r = .15, out = k < 0 ? poly([[a, -y, r], [a, y, r], [b, y, R], [b, -y, R]], 18) : poly([[b, -y, R], [b, y, R], [a, y, r], [a, -y, r]], 18), skin = k < 0 ? M.left : M.right;
      const sy = k < 0 ? at.stickY : at.padY, py = k < 0 ? at.padY : at.stickY, dish = stick.map((p) => ({ ...p, x: c, y: sy })), wells = Object.values(DIRS).map(([u, v]) => disc(.28, c + u * at.gap, py + v * at.gap, 44));
      con.add(mesh(solid((s) => {
        s.loft(out, foot(.02, .4, .16, 7)); s.loft(out, edge(.4, F, .14, 8)); s.cap(out, .14, F, [[dish, -.03], ...wells.map((w) => [w, -.015])]); s.loft(dish, hole(F, F - .06, .03, 4)); s.loft(dish, bowl(F - .06, .6, .09));
        for (const w of wells) { s.loft(w, hole(F, F - .1, .015, 3)); s.cap(w, 0, F - .1); }
      }), skin));
      // 스틱
      const knob = disc(.43, 0, 0, 60), cup = disc(.36, 0, 0, 60), pivot = F - .2; put(k < 0 ? 'stick' : 'stick2', c, sy, solid((s) => { s.loft(disc(.25, 0, 0, 36), [[-.03, 0, 1, .2], [0, .2, 1, 0], [0, .42, 1, 0]]); s.loft(knob, slab(.38, .58, .06, 5)); s.cap(knob, .06, .38, [], -1); s.cap(knob, .06, .58, [[cup, -.015]]); s.loft(cup, hole(.58, .55, .015, 3)); s.loft(cup, bowl(.55, .36, .035)); }), M.grip).position.z = pivot;
      // 동그란 단추 넷
      const face = k < 0 ? { up: 0, down: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 } : { x: 'X', b: 'B', y: 'Y', a: 'A' }, spotOf = { up: 'up', down: 'down', left: 'left', right: 'right', x: 'up', b: 'down', y: 'left', a: 'right' };
      for (const id in face) { const [u, v] = DIRS[spotOf[id]], t = face[id]; put(id, c + u * at.gap, py + v * at.gap, round_, M.key, typeof t === 'string' ? this.print(t, .3, this.look.glyph, { z: F + .0905 }) : this.print((g) => { g.beginPath(); g.moveTo(64, 34); g.lineTo(96, 88); g.lineTo(32, 88); g.fill(); }, .24, this.look.glyph, { z: F + .0905, rz: t })); }
      // 위아래의 작은 단추
      if (k < 0) { put('select', c + .52, at.tip, solid((s) => s.slab(rect(.34, .1, .03), F - .05, F + .045, .025)), M.key); put('shot', c + .42, at.low, solid((s) => s.slab(rect(.3, .3, .05), F - .05, F + .04, .025)), M.key, this.print((g) => { g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 34, 0, 7); g.stroke(); }, .25, this.look.glyph, { z: F + .0415 })); }
      else { put('start', c - .52, at.tip, solid((s) => s.slab(cross(.34, .1, .03), F - .05, F + .045, .025)), M.key); con.add(mesh(solid((s) => s.slab(disc(.235, c - .42, at.low, 44), F - .05, F + .02, .02)), M.led, {}, false)); put('home', c - .42, at.low, solid((s) => s.slab(disc(.19, 0, 0, 40), F - .05, F + .045, .025)), M.key, this.print((g) => { g.beginPath(); g.moveTo(64, 26); g.lineTo(104, 64); g.lineTo(92, 64); g.lineTo(92, 98); g.lineTo(74, 98); g.lineTo(74, 76); g.lineTo(54, 76); g.lineTo(54, 98); g.lineTo(36, 98); g.lineTo(36, 64); g.lineTo(24, 64); g.fill(); }, .25, this.look.glyph, { z: F + .0465 })); }
      // 어깨 단추: 손잡이 위로 살짝 올라온 곡선만 보인다
      const bar = k < 0 ? poly([[a - .2, y - 1.3, .1], [a - .2, y + .12, .07], [b - .07, y + .12, R], [b - .07, y - 1.3, .1]], 18) : poly([[b + .07, y - 1.3, .1], [b + .07, y + .12, R], [a + .2, y + .12, .07], [a + .2, y - 1.3, .1]], 18), hit = mesh(new THREE.PlaneGeometry(1.9, .5), M.ghost, { y: y + .16, z: .6 }, false); hit.visible = false; put(k < 0 ? 'l' : 'r', c, 0, solid((s) => s.place(-c).slab(bar, .2, .6, .06)), M.key, hit);
    }
  }
  /** 세로 게임기: 휴대폰처럼 긴 창에서 나온다. 옅은 회색 몸통, 십자 단추, 비스듬한 동그란 단추 두 개 */
  upright(con, S, M) {
    const { bw, bh, sx, sy, sw, sh } = S, G = this.look.gb, x = bw / 2, y = bh / 2, F = .95, R = .16, out = poly([[x, -y, 1.5], [x, y, .26], [-x, y, .26], [-x, -y, .32]], 18), lw = sw + .46, lh = sh + .8, ly = sy + .02, lens = rect(lw + .02, lh + .02, [.14, .14, .14, .75], sx, ly, 12);
    const px = -1.42, py = -2.82, turn = .42, A = [1.86, -2.62], B = [.86, -3.04], pills = [[-.72, -4.08], [.16, -4.08]], dish = disc(.78, px, py, 60), wells = [A, B].map((p) => disc(.4, ...p, 48)), slots = pills.map(([u, v]) => pill(.6, .2, turn, u, v)), groove = pill(bw - .56, .045, 0, 0, y - .3), vents = Array.from({ length: 6 }, (_, i) => pill(.62, .085, Math.PI / 2 + turn, 1.06 + i * .19, -4.1 + i * .08));
    con.add(mesh(solid((s) => {
      s.loft(out, edge(.5, F, R, 8)); s.cap(out, R, F, [[lens, -.02], [dish, -.02], [groove, -.01], ...wells.map((w) => [w, -.02]), ...slots.map((w) => [w, -.015]), ...vents.map((w) => [w, -.012])]); s.loft(lens, hole(F, F - .04, .02, 4)); s.loft(dish, hole(F, F - .012, .02, 4)); s.loft(dish, bowl(F - .012, .78, .05)); s.loft(groove, hole(F, F - .035, .01, 2)); s.cap(groove, 0, F - .035);
      for (const w of wells) { s.loft(w, hole(F, F - .14, .02, 4)); s.cap(w, 0, F - .14); } for (const w of slots) { s.loft(w, hole(F, F - .06, .015, 3)); s.cap(w, 0, F - .06); } for (const w of vents) { s.loft(w, hole(F, F - .09, .012, 3)); s.cap(w, 0, F - .09); }
    }), M.shell), mesh(solid((s) => s.loft(out, foot(.05, .486, .2, 8))), M.shell), mesh(solid((s) => s.loft(out, [[.018, .47, 1, 0], [.018, .52, 1, 0]])), M.deep, {}, false), mesh(solid((s) => s.cap(rect(lw - .1, lh - .1, .1, sx, ly), 0, F - .06)), M.deep, {}, false));
    const glass = new Solid(); glass.cap(rect(lw, lh, [.13, .13, .13, .74], 0, 0, 12), 0, 0); this.lens = mesh(glass.geo(), this.glass(sy - ly, G.lens), { x: sx, y: ly, z: F - .012 }, false); con.add(this.lens);
    // 액정 위의 두 줄과 이름, 전원 불빛
    const w = 980, t = paint(w, 64, (g) => { g.font = '700 30px Pretendard, sans-serif'; const n = g.measureText('스킬컬렉션').width + 34; G.line.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, 21 + i * 16, (w - n) / 2, 7); g.fillRect((w + n) / 2, 21 + i * 16, (w - n) / 2, 7); }); write(g, '스킬컬렉션', { x: 0, y: 0, w, h: 64, size: 30, weight: 700, color: '#e9e9ee', align: 'center', lines: 1 }); });
    con.add(mesh(new THREE.PlaneGeometry(lw - .36, (lw - .36) * 64 / w), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }), { x: sx, y: ly + lh / 2 - .2, z: F - .0105 }, false), mesh(solid((s) => s.loft(disc(.05, 0, 0, 24), dome(0, .014, .006, .05, .01, 3))), M.led, { x: sx - sw / 2 - .115, y: sy + .9, z: F - .012 }, false));
    // 십자 단추
    const plus = cross(1.3, .43, .06), pad = this.parts.pad = group({ x: px, y: py }, mesh(solid((s) => { const c = disc(.14, 0, 0, 28); s.loft(plus, edge(F - .1, F + .13, .045, 5)); s.cap(plus, .045, F + .13, [[c, -.01]]); s.loft(c, hole(F + .13, F + .125, .01, 2)); s.loft(c, bowl(F + .125, .14, .025)); for (const q of [0, 1, 2, 3]) for (let i = 0; i < 3; i++) s.place(0, 0, 0, 0, 0, q * Math.PI / 2).slab(rect(.03, .26, .012, .38 + i * .08, 0, 3), F + .12, F + .142, .008); }), M.key)); con.add(pad);
    for (const id in DIRS) { const [u, v] = DIRS[id], o = this.parts[id] = mesh(new THREE.PlaneGeometry(u ? .6 : .52, v ? .6 : .52), M.ghost, { x: px + u * .5, y: py + v * .5, z: F + .16 }, false); o.visible = false; con.add(o); }
    // 동그란 단추와 고무 단추
    [['a', A, 'A'], ['b', B, 'B']].forEach(([id, [u, v], n]) => { const o = this.parts[id] = group({ x: u, y: v }, mesh(solid((s) => s.loft(disc(.35, 0, 0, 56), dome(F - .12, F + .1, .05, .35, .03, 9))), M.a)); con.add(o, this.print(n, .3, G.print, { x: u + .12, y: v - .51, z: F + .002, rz: turn })); });
    pills.forEach(([u, v], i) => { const o = this.parts[i ? 'start' : 'select'] = mesh(solid((s) => s.slab(pill(.52, .135, turn), F - .05, F + .05, .035)), M.pill, { x: u, y: v }); con.add(o, this.print(i ? '시작' : '선택', .17, G.print, { x: u + .1, y: v - .25, z: F + .002, rz: turn }, 256)); });
  }
  /** 유리 아래 액정. 깊이, 뒤 조명의 고르지 않음, 꺼졌을 때의 검은 유리까지 한 장에서 계산한다 */
  glass(dy, around) {
    const m = new THREE.MeshPhysicalMaterial({ color: '#040406', roughness: .12, specularIntensity: .3, envMapIntensity: .4, emissive: '#fff' }), U = this.lcd.look; U.box.value.set(0, dy, this.size.sw, this.size.sh); keep(m);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uOn: U.on, uLcd: U.map, uBox: U.box, uRim: { value: new THREE.Color(around) } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy; vE = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - position;');
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('NUM_POINT_LIGHTS', '0')).replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec3 vE; uniform float uOn; uniform sampler2D uLcd; uniform vec4 uBox; uniform vec3 uRim;').replace('#include <emissivemap_fragment>', `
        { vec2 q = (vP - vE.xy / vE.z * .02 - uBox.xy) / uBox.zw + .5, edge = min(q, 1. - q) * uBox.zw; float in_ = smoothstep(0., .006, min(edge.x, edge.y));
          vec3 c = texture2D(uLcd, clamp(q, 0., 1.)).rgb; float rim = mix(.86, 1., smoothstep(0., .03, min(edge.x, edge.y)));
          totalEmissiveRadiance = mix(vec3(.006, .007, .008), c * .98, uOn) * in_ * rim;
          // 유리에 비스듬히 비치는 창문 빛. 보는 각도가 바뀌면 함께 미끄러진다
          float band = vP.x * .55 + vP.y + vE.x / vE.z * 3. + vE.y / vE.z * 3.; totalEmissiveRadiance += vec3(.9, .95, 1.) * smoothstep(3.1, 3.2, band) * (1. - smoothstep(4.2, 4.3, band)) * .012;
          diffuseColor.rgb = mix(uRim, vec3(.008), in_); }`);
    }; m.customProgramCacheKey = () => 'lcd'; return m;
  }
  // ------------------------------------------------ 카트리지와 카드
  cartridge(c) {
    const S = shapes(), col = c.color, M = this.M, w = 464, h = 480, band = 196;
    const art = paint(w, h, (g) => {
      const top = tone(col, .03, 1.05); g.fillStyle = top; g.fillRect(0, 0, w, h); g.fillStyle = WHITE; g.fillRect(0, 0, w, band); write(g, c.name, { x: 14, y: 8, w: w - 28, h: band - 16, size: 74, min: 38, weight: 800, color: INK, align: 'center', lines: 2, lead: 1.04 });
      buddy(g, w / 2, h - 46, 20, c.seed, tone(col, -.1, 1.2));
    }, 1.25);
    return group({}, mesh(S.body, M.cart), mesh(S.pins, M.gold, {}, false), mesh(S.label, new THREE.MeshPhysicalMaterial({ map: art, roughness: .5, clearcoat: .5, clearcoatRoughness: .25, envMapIntensity: .8 }), { y: ART.y, z: CART.d - .009 }, false));
  }
  /** 이름이 적힌 작은 카드. 이름표 그림은 큰 종이 한 장에 모아 적어 나눠 쓴다 */
  cards(list) {
    const S = shapes(), cw = 440, ch = 108, cols = 4, rows = Math.ceil(list.length / cols), W = cols * cw, H = Math.max(rows, 1) * ch;
    const tex = paint(W, H, (g) => list.forEach((c, i) => { const x = i % cols * cw, y = Math.floor(i / cols) * ch; g.fillStyle = c.low ? '#d9dade' : WHITE; g.fillRect(x, y, cw, ch); g.fillStyle = c.low ? '#a6a8b0' : c.color; g.fillRect(x, y, 18, ch); write(g, c.name, { x: x + 34, y, w: cw - 50, h: ch, size: 42, min: 24, weight: 720, color: c.low ? '#55565e' : INK, lines: 2, lead: 1.05 }); }), Math.min(1, 4000 / H)), paper = new THREE.MeshStandardMaterial({ map: tex, roughness: .62 });
    return list.map((c, i) => { const geo = sheet(CARD.w - .15, CARD.h - .15, .034), uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, (i % cols + uv.getX(k)) / cols, 1 - (Math.floor(i / cols) + 1 - uv.getY(k)) / rows); return { ...c, g: group({}, mesh(S.card, this.M.cart), mesh(geo, paper, { z: CARD.d - .008 }, false)) }; });
  }
  // ------------------------------------------------ 차리기
  room() { const h = innerHeight, i = this.stage.inset; return { w: Math.max(innerWidth - i.left - i.right, 240), h: Math.max(h - i.top - i.bottom, 200) }; }
  /** 첫 화면의 자리. 안쪽 화면에서 시작해도 첫 화면의 빈자리를 기준으로 잡는다 */
  plan(v) { return homeLayout({ carts: v.carts.length, pins: v.pins.length }, { w: Math.max(innerWidth, 240), h: Math.max(innerHeight - this.area.top, 140), cover: this.area.cover }, this.size); }
  /** 낮고 좁은 창에서는 손잡이를 잘라 액정을 크게 본다. 그때 창 너비에 담을 폭 */
  get least() { const S = this.size; return innerHeight - this.area.top < 420 && innerWidth < 500 ? S.sw + 1.3 : S.bw + .3; }
  /** 게임기를 가득 채워 볼 때 액정이 보이는 폭(화면 점) */
  lcdWidth() { const S = this.size, h = innerHeight - this.area.top; return S.tall ? Math.min(innerWidth / (S.bw + .1), h / 8) * S.sw : Math.min(innerWidth / this.least, h / (h < 420 ? S.sh + .3 : S.bh + .9)) * S.sw; }
  choose() { this.tall = innerWidth / innerHeight < .8; this.size = this.tall ? TALL : wideFor(1e4); if (!this.tall) this.size = wideFor(this.lcdWidth()); return this.size; }
  moved(v) { const key = (l) => JSON.stringify([l.cols, l.con, l.view.w, l.view.h, l.free]); return v.level === 'home' && key(this.plan(v)) !== key(this.home); }
  get scene() { return this.stage.scene; }
  build() {
    const S = this.stage, v = this.v; for (const o of [...this.scene.children]) if (!o.isLight && o !== S.sun.target && o !== S.dome.target) toss(o); S.moves.clear(); S.runs.clear(); this.lcd?.tex.dispose(); this.lens?.material.dispose(); this.board = null; this.inside = null; this.map = this.level = null; this.view = null;
    this.choose(); this.mats(); this.scene.add(this.table()); this.console_(); this.furnish(v); S.dome.shadow.needsUpdate = true;
  }
  /** 카트리지와 내 자리 카드. 묶는 기준이나 내 자리가 바뀌면 이것만 다시 놓는다 */
  furnish(v, lively) {
    const S = this.stage; for (const q of this.rack ?? []) if (q !== this.inside) toss(q.g); toss(this.under);
    const had = this.home?.swipe, L = this.home = this.plan(v); this.lift = 0; this.shift = L.swipe ? clamp(had ? this.shift : L.swipe, -L.swipe, L.swipe) : 0; S.set(this.con, L.con); this.con.userData.y = L.con.y; S.glow.position.set(L.con.x, L.con.y + this.size.sy * L.con.s, 2.4); S.glow.intensity = this.look.lit * 10; S.glow.color.set('#b8ccff');
    this.rack = v.carts.map((c, i) => { const old = this.inside?.id === c.id ? this.inside : null, g = old?.g ?? this.cartridge(c), q = Object.assign(old ?? {}, { ...c, g, cell: { x: L.cells[i].x + this.shift, y: L.cells[i].y, z: 0, rx: 0, ry: 0, rz: 0, s: 1 } }); if (!old) { S.set(g, q.cell); this.scene.add(g); if (lively) { S.set(g, { z: 2.6, y: q.cell.y + .5 }); S.to(g, { y: q.cell.y }, { dur: .42, delay: i * .025 }); S.to(g, { z: q.cell.z }, { dur: .42, delay: i * .025, ease: 'in' }); } } return q; });
    this.under = group({}); this.scene.add(this.under); this.pins = this.cards(v.pins); this.pins.forEach((q, i) => { q.cell = { x: L.cards[i].x + this.shift, y: L.cards[i].y, z: 0, rx: 0, ry: 0, rz: 0 }; S.set(q.g, q.cell); this.under.add(q.g); }); this.sig = this.sign(v);
  }
  sign = (v) => `${v.carts.map((c) => `${c.id}${c.name}${c.names}`)}|${v.pins.map((c) => c.id + c.low)}`;
  rebuild() { const v = this.v; this.build(); this.show(v, { still: true }); }
  spreadAll(v) {
    const key = v.sections.map((s) => s.name + s.items.map((c) => c.id + c.low)).join() + this.room().w; if (this.board?.key === key) return; toss(this.board?.g); const L = everyLayout(v.sections.map((s) => s.items.length), this.room()), g = group({ y: FAR }), list = this.cards(v.sections.flatMap((s) => s.items));
    list.forEach((q, i) => { q.cell = { x: L.cards[i].x, y: L.cards[i].y, z: 0, rx: 0, rz: 0 }; this.stage.set(q.g, q.cell); g.add(q.g); }); v.sections.forEach((s, i) => { const T = paint(900, 84, (c) => write(c, s.name, { x: 0, y: 0, w: 900, h: 84, size: 58, weight: 800, color: this.look.lit ? '#f4f4f6' : INK, lines: 1 })); g.add(mesh(new THREE.PlaneGeometry(4.5, .42), new THREE.MeshBasicMaterial({ map: T, transparent: true, depthWrite: false }), { x: L.heads[i].x + 2.25, y: L.heads[i].y, z: .004 }, false)); });
    this.scene.add(g); this.board = { key, g, list, view: { ...L.view, id: `every${key}`, y: L.view.y + FAR, tilt: .16 } };
  }
  // ------------------------------------------------ 카메라 자리
  views(v) {
    const S = this.size, c = this.home.con, k = c.s, T = S.tall, r = this.room(), near = r.w / r.h; if (v.level === 'home') return { ...this.home.view, id: 'home', z: .5, tilt: .1 }; if (v.level === 'every') return this.board.view;
    if (T) return v.level === 'skill' ? { id: 'lcd', x: c.x, y: c.y + (S.sy - .05) * k, z: .9 * k, w: (S.sw + .6) * k, h: (S.sh + .5) * k, tilt: .05 } : { id: 'pad', x: c.x, y: c.y + .5 * k, z: .9 * k, w: (S.bw + .1) * k, h: 8.3 * k, tilt: .08 };
    // 낮은 창에서는 액정을, 설명 창이 열린 좁은 자리에서는 손잡이를 조금 잘라 액정을 크게 본다
    const low = innerHeight - this.area.top < 420, h = low ? S.sh + .3 : S.bh + .9, w = clamp(h * near, v.level === 'skill' ? S.sw + 1.5 : this.least, S.bw + .3);
    return { id: `con${low}${v.level === 'skill'}`, x: c.x, y: c.y + (low ? 0 : .34) * k, z: .7 * k, w: w * k, h: h * k, tilt: .07 };
  }
  setInset(i) { const a = this.stage.inset; if (['left', 'right', 'top', 'bottom'].every((k) => Math.abs(a[k] - i[k]) < 1)) return; this.stage.inset = i; if (this.view) this.stage.look_(this.view, .4); }
  resize() {
    const S = this.stage; S.resize(); if (!this.v) return;
    clearTimeout(this.soon); this.soon = setTimeout(() => { const was = this.size; if (this.choose() !== was && this.size.W !== was.W) { this.rebuild(); return; } this.size = was; if (this.moved(this.v) || this.v.level === 'every') this.rebuild(); }, 160);
  }
  // ------------------------------------------------ 꽂고 빼기
  /** 이번에 사이트를 연 뒤로 한 번이라도 꽂아 본 카트리지. 처음 한 번만 긴 장면을 보여 준다 */
  seen = new Set();
  mouth() { const c = this.home.con, s = c.s; return { x: c.x, y: c.y + (this.size.bh / 2 - .17) * s, z: .3 * s, rx: 0, ry: 0, rz: 0, s }; }
  insert(q, still) {
    if (this.inside === q) return 0; const S = this.stage, out = this.eject(), m = this.mouth(); this.inside = q; S.halt(q.g); if (still || S.calm) { S.set(q.g, m); return 0; } const a = out ? .18 : 0, y = this.con.userData.y;
    if (this.seen.has(q.id)) { S.to(q.g, { x: m.x, y: m.y + 1.3 * m.s, z: m.z, rx: 0, rz: 0, s: m.s }, { dur: .2, delay: a * .8, ease: 'inOut' }); S.to(q.g, { y: m.y }, { dur: .1, delay: a * .8 + .2, ease: 'in' }); S.after('clack', a * .8 + .28, () => play('slot')); S.halt(this.con); S.to(this.con, { y: y - .05 }, { dur: .04, delay: a * .8 + .3 }); S.to(this.con, { y }, { dur: .16, delay: a * .8 + .34, ease: 'back' }); return a * .8 + .3; }
    play('lift'); S.to(q.g, { z: 2, rx: -.16, rz: 0 }, { dur: .24, delay: a }); S.to(q.g, { x: m.x, s: m.s }, { dur: .5, delay: a + .12, ease: 'inOut' }); S.to(q.g, { y: m.y + 1.62 * m.s }, { dur: .5, delay: a + .12, ease: 'inOut' }); S.to(q.g, { z: m.z, rx: 0 }, { dur: .2, delay: a + .58, ease: 'inOut' }); S.to(q.g, { y: m.y + .34 * m.s }, { dur: .17, delay: a + .76 }); S.to(q.g, { y: m.y }, { dur: .09, delay: a + .97, ease: 'in' });
    S.after('clack', a + .96, () => play('slot')); S.halt(this.con); S.to(this.con, { y: y - .07 }, { dur: .05, delay: a + 1.05 }); S.to(this.con, { y }, { dur: .24, delay: a + 1.11, ease: 'back' }); return a + 1.1;
  }
  eject() { const q = this.inside, S = this.stage; if (!q) return false; const m = this.mouth(); this.inside = null; play('out'); S.halt(q.g); if (!this.rack.includes(q)) { S.to(q.g, { y: m.y + 9 }, { dur: .4, ease: 'in', done: () => toss(q.g) }); return true; } S.to(q.g, { y: m.y + 1.4 * m.s }, { dur: .2 }); S.to(q.g, { z: 2 }, { dur: .2, delay: .14 }); S.to(q.g, { x: q.cell.x, y: q.cell.y + this.lift, s: 1 }, { dur: .5, delay: .24, ease: 'inOut' }); S.to(q.g, { z: q.cell.z }, { dur: .2, delay: .72, ease: 'in', done: () => this.rest(q) }); return true; }
  tap(id) {
    const P = this.parts, S = this.stage, d = DIRS[id]; play('press'); const lean = P.pad ?? P.stick;
    if (d) { const k = P.pad ? .11 : .26; S.halt(lean); S.to(lean, { rx: -d[1] * k, ry: d[0] * k }, { dur: .07 }); S.to(lean, { rx: 0, ry: 0 }, { dur: .2, delay: .14, ease: 'back' }); if (P.pad) return; }
    const o = P[id]; if (!o) return; const k = id === 'l' || id === 'r' ? 'y' : 'z', at = o.userData[k] ??= o.position[k], deep = k === 'y' ? .06 : ['select', 'start', 'shot', 'home'].includes(id) ? .035 : .065; S.halt(o); S.to(o, { [k]: at - deep }, { dur: .045 }); S.to(o, { [k]: at }, { dur: .15, delay: .09, ease: 'back' });
  }
  // ------------------------------------------------ 액정
  put(scene, how = 'cut', at) {
    const S = this.stage, L = this.lcd, was = L.now; S.runs.delete('lcd'); this.screen = scene; if (how === 'cut' || S.calm || !was) { L.draw(scene); S.wake(); return 0; }
    if (how === 'iris') { S.run('lcd', .76, (t, q) => (q < .48 ? L.draw(was, { mask: 1 - q / .48, at }) : L.draw(scene, { mask: (q - .48) / .52 }), L.now = q < .48 ? was : scene), { ease: 'linear', done: () => L.draw(this.screen) }); return .76; }
    const dir = how === 'left' ? 1 : -1; S.run('lcd', .36, (t) => { L.draw(scene, { slide: dir * t, with: was }); }, { done: () => L.draw(this.screen) }); return .36;
  }
  /** 첫 화면에서 고른 카트리지(또는 내 자리 카드). 늘 하나는 골라져 있고, 게임 화면이 그것을 보여 준다 */
  get chosen() { return [...this.rack, ...this.pins].find((q) => q.id === this.pickId) ?? this.rack[0]; }
  front() { const q = this.chosen; if (this.look.lit) this.stage.glow.color.set(q.color); return preview(this.lcd, { item: q, every: this.v.every.text, free: this.home.free, hot: this.hot }); }
  aim(q, near) {
    const was = this.chosen, all = [...this.rack, ...this.pins]; if (!q || q === was || this.v.level !== 'home') return; this.pickId = q.id; this.rest(was); this.rest(q); this.put(this.front(), all.indexOf(q) > all.indexOf(was) ? 'left' : 'right');
    if (near && this.home.swipe) { const half = this.home.view.w / 2 - 1; this.slide(clamp(q.cell.x, -half, half) - q.cell.x, true); }
  }
  redraw() { if (!this.screen || this.stage.runs.has('lcd') || this.stage.runs.has('power')) return; this.lcd.draw(this.screen); this.stage.wake(); }
  power(on) { this.lcd.look.on.value = on; this.M.led.emissiveIntensity = on ? 2.2 : 0; }
  /** 전원이 꺼졌다 켜지며 표지를 보여 준 다음 첫 장면으로 들어간다. 본 카트리지이면 끄지 않고 바로 첫 장면을 연다. 걸리는 시간을 돌려준다 */
  boot(q, scene, wait) {
    const S = this.stage, L = this.lcd, face = cover(L, q.name, q.color, q.seed); this.screen = scene; if (S.calm) { this.power(1); L.draw(scene); return 0; } S.runs.delete('lcd');
    if (this.seen.has(q.id)) { this.power(1); S.run('lcd', .24, (t) => L.draw(scene, { mask: t }), { delay: wait, ease: 'out', done: () => L.draw(this.screen) }); return wait + .24; } this.seen.add(q.id); S.run('dim', .12, (t) => this.power(1 - t), {});
    S.run('power', .34, (t) => this.power(t), { delay: wait, done: () => {} }); S.run('face', .01, () => { L.draw(face); play('boot'); }, { delay: wait, ease: 'linear' }); S.run('lcd', .76, (t, p) => (p < .48 ? L.draw(face, { mask: 1 - p / .48 }) : L.draw(scene, { mask: (p - .48) / .52 })), { delay: wait + .95, ease: 'linear', done: () => L.draw(this.screen) }); return wait + 1.5;
  }
  toPanel(p) { const S = this.size, q = this.con.worldToLocal(p.clone()); return [(q.x - S.sx + S.sw / 2) / S.sw * S.W, (S.sy + S.sh / 2 - q.y) / S.sh * S.H]; }
  spot(id, label, act, more) {
    const find = () => this.screen?.spots?.find((s) => s.id === id), S = this.size; return { id, label, act, obj: this.lens, test: (hit) => { const s = find(); if (!s) return false; const [x, y] = this.toPanel(hit.point); return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h; }, corners: () => { const s = find() ?? { x: 0, y: 0, w: 1, h: 1 }; return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => this.con.localToWorld(new THREE.Vector3(S.sx - S.sw / 2 + (s.x + a * s.w) / S.W * S.sw, S.sy + S.sh / 2 - (s.y + b * s.h) / S.H * S.sh, .8)).toArray()); }, over: (on) => { if (on) this.hot.id = id; else if (this.hot.id === id) this.hot.id = null; this.redraw(); }, ...more };
  }
  /** 어느 화면에서나 같은 일을 하는 단추: 찾기, 목록, 처음으로, 꾸미기. main.js 가 정해 준다 */
  sides(v, without = []) { return Object.entries(v.sys).filter(([id]) => !without.includes(id)).map(([id, o]) => this.knob(id, o.label, o.press)); }
  /** 액정 아래쪽의 안내 글자. 같은 일을 하는 단추가 이미 있으므로 탭 키 순서에는 넣지 않는다 */
  soft(acts) { return Object.entries(acts).map(([id, fn]) => this.spot(`h:${id}`, '', () => { this.tap(id); fn(); }, { quiet: true })); }
  knob(id, label, fn) { return this.parts[id] && { id: `k:${id}`, label, obj: this.parts[id], down: () => this.tap(id), act: () => { if (this.stage.byKey) this.tap(id); fn(); } }; }
  // ------------------------------------------------ 지도에서 걷기
  rollBy(d) { const m = this.map; if (this.v?.level === 'home') return this.slide(-d / this.home.unit); if (this.v?.level !== 'group' || !m?.max) return false; const r = m.clampRoll(m.roll + d * this.size.H / innerHeight); if (r !== m.roll) { m.roll = r; this.redraw(); } return true; }
  /** 카트리지를 한 줄로 늘어놓은 낮은 창에서 옆으로 민다 */
  slide(d, soft) {
    const L = this.home, S = this.stage; if (!L?.swipe) return false; const to = clamp(this.shift + d, -L.swipe, L.swipe), by = to - this.shift; if (!by) return true; this.shift = to;
    for (const q of [...this.rack, ...this.pins]) { q.cell.x += by; if (q === this.inside) continue; if (soft) S.to(q.g, { x: q.cell.x }, { dur: .3 }); else q.g.position.x = q.cell.x; } S.wake(); return true;
  }
  walk(to, then) {
    const m = this.map, S = this.stage, T = m.lay.tiles, a = m.pos, n = Math.abs(to - a); if (!n) { then?.(); return; } const beside = T[a].col === T[to].col && Math.abs(T[a].row - T[to].row) === 1, path = beside ? [T[a], T[to]] : Array.from({ length: n + 1 }, (_, i) => T[a + Math.sign(to - a) * i]), L = path.length - 1, roll = m.roll, goal = m.follow(T[to].y); m.pos = to; if (this.hot.id !== this.v.stages[to].id) this.hot.id = null; play('walk');
    S.run('walk', Math.min(.2 + L * .09, .8), (t, q) => { const f = q * L, i = Math.min(Math.floor(f), L - 1), k = f - i, p = path[i], o = path[i + 1]; m.at = { x: mix(p.x, o.x, k), y: mix(p.y, o.y, k), up: Math.abs(Math.sin(f * Math.PI)) * 14, step: q < 1 ? 1 + Math.floor(q * L * 4) : 0, left: o.x < p.x - 1 }; m.roll = mix(roll, goal, t); this.redraw(); }, { ease: 'inOut', done: () => { this.memo.set(this.v.cart, to); then?.(); } });
  }
  steer(id) {
    if (this.v.level === 'home') { const list = [...this.rack, ...this.pins].map((q) => ({ q, x: q.cell.x, y: q.cell.y })); this.aim(nextItem(list, list.find((o) => o.q === this.chosen), `Arrow${id[0].toUpperCase()}${id.slice(1)}`)?.q, true); return; }
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[id], m = this.map, v = this.v; if (v.level === 'skill') { v.keys.pad?.(id); return; } if (!m || v.level !== 'group' || this.stage.runs.has('walk')) return; const T = m.lay.tiles, t = T[m.pos]; let to = T.findIndex((o) => (d[1] ? o.row === t.row + d[1] && o.col === t.col : o.row === t.row && o.col === t.col + d[0])); if (to < 0 && d[1]) { const row = T.filter((o) => o.row === t.row + d[1]); if (row.length) to = T.indexOf(row.sort((p, q) => Math.abs(p.col - t.col) - Math.abs(q.col - t.col))[0]); } if (to >= 0) this.walk(to);
  }
  memo = new Map();
  // ------------------------------------------------ 스테이지
  /** 지금 보고 있는 단계로 고양이가 뛰어간다. main.js 의 순서대로 보기와 함께 움직인다 */
  setDown(ids) { const i = ids.length ? Number(ids[0].split(':')[1]) : null; this.want = i; if (i !== null && this.level?.n && this.v?.level === 'skill') this.hop(i); }
  hop(to, wait = 0) {
    const l = this.level, S = this.stage, from = l.f, n = l.n, far = Math.abs(to - from); l.won = false; if (!far) { l.won = to === n - 1; this.redraw(); return; } let heard = Math.floor(from);
    S.run('hop', clamp(far * .42, .3, 2.2), (t, q) => { const was = l.f; l.f = mix(from, to, q); if (Math.floor(l.f) !== heard && l.f > was) { heard = Math.floor(l.f); play('hop'); } this.redraw(); }, { delay: wait, ease: 'linear', done: () => { l.f = to; l.won = to === n - 1; if (l.won) play('win'); this.redraw(); } });
  }
  setHits(ids) { this.hits = ids ? new Set(ids.map((i) => `s:${i}`)) : null; if (!this.v) return; if (ids?.length) this.aim(this.rack.find((q) => q.skills.includes(`s:${ids[0]}`)), true); for (const q of [...this.rack ?? [], ...this.pins ?? [], ...this.board?.list ?? []]) if (q !== this.inside && !this.stage.moves.has(q.g)) this.rest(q); this.redraw(); }
  /** 카트리지와 내 자리 카드를 제자리에 두거나 화면 밖으로 비켜 둔다 */
  aside(far, still, quick) {
    const S = this.stage, was = this.lift; this.lift = far ? AWAY : 0; if (this.lift === was && !still) return;
    for (const q of [...this.rack, ...this.pins]) if (q !== this.inside) { const pose = { y: q.cell.y + this.lift, z: q.cell.z, rx: 0, rz: 0 }; if (still) S.set(q.g, pose); else S.to(q.g, pose, { dur: quick ? .34 : far ? .55 : .7, delay: quick ? 0 : far ? .1 : .12, ease: far ? 'in' : 'out' }); }
  }
  rest(q, over) { if (q === this.inside || !q.cell || this.lift) return; const hit = this.hits && (q.skills ? q.skills.some((s) => this.hits.has(s)) : this.hits.has(q.id)), c = q.cell, big = !!q.skills; over ||= !this.hits && this.v.level === 'home' && q === this.chosen; this.stage.to(q.g, over ? { y: c.y + .05, z: c.z + (big ? .62 : .34), rx: big ? .2 : .16, rz: big ? .035 : 0 } : hit ? { y: c.y + .03, z: c.z + (big ? .46 : .24), rx: .14, rz: 0 } : { y: c.y, z: c.z, rx: 0, rz: 0 }, { dur: over || hit ? .3 : .24, ease: over || hit ? 'back' : 'out' }); }
  thing(q) {
    const row = this.v.level === 'home' && this.home.swipe, half = this.home.view.w / 2 - 1; return { id: q.id, label: q.say, obj: q.g, get x() { return q.cell.x; }, y: q.cell.y, tip: this.v.level === 'home' ? null : q.tip, act: () => q.press(), over: (on) => { if (on) this.aim(q); this.rest(q, on); }, reveal: row ? () => this.slide(clamp(q.cell.x, -half, half) - q.cell.x, true) : undefined };
  }
  // ------------------------------------------------ 화면마다
  show(v, { focus, still } = {}) {
    const S = this.stage, was = this.v, first = !was, held = this.host.contains(document.activeElement) && document.activeElement.matches(':focus-visible'); this.v = v; if (first) this.build(); else if (this.sig !== this.sign(v) || this.moved(v)) this.furnish(v, was.level === 'home' && v.level === 'home' && !still); S.setPicks([]); for (const k of ['walk', 'hop', 'power', 'face', 'dim', 'clack']) S.runs.delete(k); this.hot.id = null; const now = first || still, L = this.lcd;
    if (v.level === 'every') this.spreadAll(v); if (v.cart) this.pickId = v.cart; const cart = v.cart && this.rack.find((q) => q.id === v.cart), same = this.inside && this.inside === cart; let wait = 0;
    const deep = v.level === 'group' || v.level === 'skill', quick = !!cart && this.seen.has(cart.id); if (!deep) this.aside(false, now); if (!cart) { if (this.inside) this.eject(); } else if (!same) wait = this.insert(cart, now); if (deep) this.aside(true, now, quick); this.view = this.views(v); S.look_(this.view, now ? 0 : same ? .7 : quick ? .5 : 1, { delay: 0 });
    const part = v.level === 'skill' ? v.part : null, from = was?.level === 'skill' && v.level === 'skill' && was.skill.id === v.skill.id ? was.part : null, K = v.keys ?? {}, picks = [];
    if (v.level === 'home' || v.level === 'every') {
      this.map = this.level = null; const scene = this.front(), open_ = () => this.chosen.press();
      if (first && !S.calm) { const open = logo(L); this.power(0); this.screen = scene; S.run('power', .5, (t) => this.power(t), { delay: .35 }); S.run('lcd', .8, (t) => L.draw(open(t)), { delay: .35, ease: 'out', done: () => { play('boot'); this.put(scene, 'cut'); } }); L.draw(open(0)); }
      else { this.power(1); if (now || was.level !== 'home') this.put(scene, now ? 'cut' : 'iris'); else this.put(scene); }
      if (v.level === 'home') picks.push(...this.rack.map((q) => this.thing(q)), this.spot('every', v.every.say, v.every.press, { x: this.home.con.x, y: this.home.con.y }), this.spot('go', '', open_, { quiet: true }), ...this.wheel().filter(Boolean).map((p) => ({ ...p, quiet: true })), ...this.pins.map((q) => this.thing(q)), ...this.sides(v, ['home']), this.knob('a', '고른 카트리지 꽂기', open_)); else picks.push(...this.board.list.map((q) => this.thing(q))); for (const q of [...this.rack, ...this.pins]) if (!S.moves.has(q.g)) this.rest(q);
    } else if (v.level === 'group') {
      const m = world(L, { name: cart.name, color: cart.color, list: v.stages, hint: v.hints(this.tall), hot: this.hot, hits: { has: (i) => this.hits?.has(i) } }); m.id = v.cart; const pos = clamp(this.memo.get(v.cart) ?? 0, 0, v.stages.length - 1); m.pos = pos; m.at = { x: m.lay.tiles[pos].x, y: m.lay.tiles[pos].y }; m.roll = m.follow(m.lay.tiles[pos].y); this.map = m; this.level = null; if (held && !focus?.some((f) => v.stages.some((x) => x.id === f))) focus = [v.stages[pos].id];
      if (now) { this.power(1); this.put(m); } else if (same) { this.power(1); this.put(m, 'iris'); } else this.boot(cart, m, wait + .1);
      // 손가락은 올려 둘 수가 없어서, 처음 누르면 고양이만 걸어가 설명을 보여 주고 다시 누르면 연다
      const go = (i) => { const s = v.stages[i]; this.walk(i, () => { play('enter'); s.press(); }); }; picks.push(...v.stages.map((s, i) => this.spot(s.id, s.say, (_, by) => (by === 'touch' && i !== m.pos ? this.walk(i) : go(i)), { tip: s.tip, reveal: () => { m.roll = m.follow(m.lay.tiles[i].y); this.redraw(); } })), ...this.wheel(), this.knob('a', '고른 스킬 열기', () => go(m.pos)), this.knob('start', '고른 스킬 열기', () => go(m.pos)), this.knob('b', '뒤로', () => this.leave()), this.knob('l', K.l.label, K.l.press), this.knob('r', K.r.label, K.r.press), this.knob('select', K.r.label, K.r.press), ...this.sides(v), ...this.soft({ a: () => go(m.pos), b: () => this.leave(), r: K.r.press }));
    } else {
      this.memo.set(v.cart, Math.max(0, v.at ?? 0)); if (this.map && this.map.id !== v.cart) this.map = null;
      const story = (p) => p === 'use' || p === 'how', s = { ...v.skill, field: cart?.color ?? v.skill.color, hint: v.hints(this.tall), hot: this.hot }; let scene = this.screen, how = null;
      if (story(part) && story(from) && this.level) scene.won = false; else { scene = story(part) ? (v.skill.steps.length ? level(L, s) : card(L, s)) : part === 'next' ? doors(L, s) : status(L, s); this.level = story(part) ? scene : null; how = from ? (v.order.indexOf(part) > v.order.indexOf(from) ? 'left' : 'right') : 'iris'; if (this.level?.n && !from && !now) this.level.f = -1; }
      let late = 0; if (now) { this.power(1); this.put(scene); } else if (!same) late = this.boot(cart, scene, wait + .1); else if (how) { this.power(1); late = this.put(scene, how, this.map?.at && !from ? { x: this.map.at.x, y: this.map.at.y - this.map.roll } : null); }
      if (this.level?.n) this.hop(part === 'how' ? this.want ?? 0 : this.level.n - 1, late + (from ? 0 : .1)); if (now && this.level?.n) S.skip();
      if (story(part)) picks.push(...v.skill.steps.map((t, k) => this.spot(`t:${k}`, `${k + 1}단계. ${t}`, () => K.step(k)))); else for (const o of part === 'next' ? v.skill.list : v.skill.acts) picks.push(this.spot(o.id, o.say ?? o.label, () => { play('enter'); o.press(); }, { tip: o.tip }));
      picks.push(...this.wheel(), this.knob('a', K.a.label, K.a.press), this.knob('b', '뒤로', () => this.leave()), this.knob('l', '앞 내용', K.l), this.knob('r', '다음 내용', K.r), this.knob('select', '다음 내용', K.r), this.knob('start', '순서대로 보기', K.start), ...this.sides(v), ...this.soft({ a: K.a.press, b: () => this.leave(), r: K.r }));
    }
    S.setPicks(picks.filter(Boolean), focus);
  }
  wheel() { return [['up', '위로'], ['down', '아래로'], ['left', '왼쪽으로'], ['right', '오른쪽으로']].map(([id, label]) => this.knob(id, label, () => this.steer(id))); }
  leave() { play('back'); this.back(); }
  /** 화살표는 게임기의 십자 단추, 첫 화면에서는 옆 카트리지로 옮기기 */
  key(e) {
    const at = document.activeElement; if (!this.active || !this.v || !e.key.startsWith('Arrow') && e.key !== 'Enter' || e.isComposing || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(at?.tagName) || at?.closest?.('.panel, .index, .results')) return; const mine = this.host.contains(at), id = e.key.slice(5).toLowerCase();
    if (e.key === 'Enter') { if (mine || at !== document.body || this.v.level !== 'group' && this.v.level !== 'home') return; this.tap('a'); this.stage.picks.find((p) => p.id === 'k:a')?.act(); return; } e.preventDefault(); this.stage.byKey = false;
    if (this.v.level === 'group' || this.v.level === 'skill') { const on = this.v.level === 'group' && mine && this.v.stages.some((x) => x.id === at.dataset.key); this.tap(id); this.steer(id); if (on) { this.stage.picks.find((p) => p.id === this.v.stages[this.map.pos].id)?.button.focus({ preventScroll: true }); } return; } const list = this.stage.picks.filter((p) => p.button && p.x !== undefined), home = this.v.level === 'home', now = list.find((p) => p.button === at) ?? (home && list.find((p) => p.id === this.chosen.id)), to = now ? nextItem(list, now, e.key) : list[0]; if (home) this.tap(id); to?.button.focus({ preventScroll: true });
  }
}
