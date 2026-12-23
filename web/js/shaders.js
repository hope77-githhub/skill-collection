// 하늘, 은하, 별, 행성, 고리, 대기를 그리는 셰이더. 사진 파일 없이 전부 계산으로 만든다.
import * as THREE from '../vendor/three/three.module.min.js';

const NOISE = /* glsl */`
  vec3 h33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) * 2. - 1.; }
  float gn(vec3 x){                                  // 대략 -0.7 ~ 0.7
    vec3 i = floor(x), f = x - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(mix(dot(h33(i), f), dot(h33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(h33(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(h33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(h33(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(h33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(h33(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(h33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
  }
  const mat3 TURN = mat3(0., .80, .60, -.80, .36, -.48, -.60, -.48, .64);
  float fbm(vec3 p, int oct){
    float a = .5, s = 0.;
    for(int i = 0; i < 8; i++){ if(i >= oct) break; s += a * gn(p); p = TURN * p * 2.03 + 3.1; a *= .5; }
    return s;
  }
  float grain(vec2 px){ return h33(vec3(px, 1.7)).x / 255.; }   // 어두운 그러데이션이 층져 보이지 않게 하는 아주 약한 잡티
`;

const RING_IN = 1.28, RING_OUT = 1.84;
const RING = /* glsl */`
  float ringDensity(float r, float s){
    float x = (r - ${RING_IN.toFixed(2)}) / ${(RING_OUT - RING_IN).toFixed(2)};
    if(x < 0. || x > 1.) return 0.;
    float f = .60 + .80 * gn(vec3(x * 9., s, .3)) + .50 * gn(vec3(x * 38., s, 4.));
    f *= smoothstep(0., .05, x) * (1. - smoothstep(.93, 1., x)) * mix(.4, 1., smoothstep(.04, .3, x));
    f *= 1. - .93 * smoothstep(.60, .612, x) * (1. - smoothstep(.665, .68, x));   // 카시니 틈
    return clamp(f, 0., .94);
  }`;

const BODY_VERT = /* glsl */`
  varying vec3 vN, vP, vW; flat varying vec3 vC; flat varying float vR;
  void main(){
    vP = position; vN = normalize(mat3(modelMatrix) * normal);
    vC = modelMatrix[3].xyz; vR = length(modelMatrix[0].xyz);
    vec4 w = modelMatrix * vec4(position, 1.);
    vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const END = /* glsl */`
    #include <tonemapping_fragment>
    #include <colorspace_fragment>`;

// ---------------------------------------------------------------- 행성

const PLANET_FRAG = /* glsl */`
  uniform vec3 cA, cB, cC, air, sun, sunColor, ringN; uniform float kind, seed, px, hover, time, ring, airAmount;
  varying vec3 vN, vP, vW; flat varying vec3 vC; flat varying float vR;
  ${NOISE}${RING}
  float craters(vec3 p, float s){
    vec3 q = p * s + seed, i = floor(q); float h = 0.;
    for(int x = -1; x <= 1; x++) for(int y = -1; y <= 1; y++) for(int z = -1; z <= 1; z++){
      vec3 o = i + vec3(x, y, z), k = h33(o) * .5 + .5;
      float R = .14 + .40 * k.x * k.x, d = length(q - (o + .5 + (k.yzx - .5) * .8)) / R;
      if(d < 1.7) h += (min(d * d - 1., 0.) * .55 + exp(-pow((d - 1.) * 4.4, 2.)) * .26) * R / s;
    }
    return h;
  }
  vec3 bump(vec3 N, float h, float amount){
    vec3 sx = dFdx(vW), sy = dFdy(vW), r1 = cross(sy, N), r2 = cross(N, sx);
    float det = dot(sx, r1);
    return normalize(abs(det) * N - amount * sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
  }
  void main(){
    vec3 p = normalize(vP), N = normalize(vN), V = normalize(cameraPosition - vW), S = normalize(sun - vW);
    vec3 L = normalize(S + V * .32);                 // 그늘진 쪽을 보고 있어도 가장자리는 읽히게 보는 쪽 빛을 조금 섞는다
    int oct = px < 26. ? 3 : px < 120. ? 5 : 7;
    float h = 0., water = 0., cloud = 0., city = 0., gas = 0.; vec3 c;

    if(kind < .5){                                   // 바다와 대륙과 구름 (지구)
      vec3 q = p * 1.35 + seed; q += .38 * vec3(gn(q * 1.7), gn(q * 1.7 + 5.2), gn(q * 1.7 + 9.7));
      float e = fbm(q, oct), land = smoothstep(.012, .030, e), alt = clamp((e - .02) * 3.1, 0., 1.);
      vec3 ground = mix(cA * .50, cA, .5 + 1.3 * fbm(p * 3.1 + seed * 2., 4));
      ground = mix(ground, cC, smoothstep(.40, .95, alt) * .8);
      c = mix(mix(cB, cB * 2.1 + .008, smoothstep(-.07, .015, e)), ground, land);
      float ice = smoothstep(.84, .90, abs(p.y) + e * .28);
      c = mix(c, vec3(.74, .80, .86), ice);
      float t = time * .012; vec3 r = vec3(p.x * cos(t) - p.z * sin(t), p.y, p.x * sin(t) + p.z * cos(t));
      vec3 k = r * vec3(2., 3.5, 2.) + seed * 1.7; k += .75 * vec3(gn(k * .9), gn(k * .9 + 3.), gn(k * .9 + 7.));
      cloud = smoothstep(.03, .36, fbm(k, oct));
      water = (1. - land) * (1. - ice) * (1. - cloud);
      h = mix(land * alt * .045 + fbm(p * 14. + seed, 3) * .010 * land, .03 + cloud * .018, cloud);
      c = mix(c, vec3(.86, .89, .92), cloud * .92);
      city = land * (1. - ice) * (1. - cloud) * smoothstep(.10, .42, gn(p * 74. + seed)) * smoothstep(.05, .34, gn(p * 7. + seed * 3.) + .02);
    } else if(kind < 1.5){                           // 가스 행성의 띠와 폭풍 (목성, 토성, 천왕성, 해왕성)
      gas = 1.;
      float turb = fbm(p * vec3(3., 10., 3.) + seed + time * .008, oct);
      vec3 eye = normalize(vec3(cos(seed), -.36, sin(seed)));
      float sd = length((p - eye) * vec3(1., 1.9, 1.)), y = p.y + turb * .085 + exp(-sd * sd * 26.) * .085 * sin(sd * 34. - seed);
      float band = .5 + .95 * gn(vec3(y * 4.4, seed, 0.)), fine = gn(vec3(y * 17., seed, 3.)), hair = gn(vec3(y * 48. + turb * 2.4, seed, 8.));
      c = mix(cA, cC, smoothstep(.38, .78, band + fine * .40));
      c = mix(c, cB, smoothstep(.56, .16, band + hair * .20) * .88);
      c *= 1. + .26 * hair + .34 * turb;
      c = mix(c, mix(cC, cB, .30 + .5 * smoothstep(.10, .0, abs(sd - .19))), smoothstep(.25, .17, sd) * .72);
      c = mix(c, cB * .75, smoothstep(.60, 1., abs(p.y)) * .65);
    } else if(kind < 2.5){                           // 운석 구덩이가 많은 암석 (수성, 화성, 달)
      h = fbm(p * 3.6 + seed, oct) * .055 + craters(p, 2.1) + craters(p, 5.3);
      if(px > 50.) h += craters(p, 12.5);
      float mare = smoothstep(-.02, .17, fbm(p * 1.15 + seed * 1.3, 4));
      c = mix(cA, cB, mare * .78) * (1. + .75 * fbm(p * 8. + seed, oct));
      c = mix(c, cC, smoothstep(.006, .036, h) * .5);
    } else {                                         // 두꺼운 대기가 휘도는 행성 (금성, 타이탄)
      gas = 1.;
      vec3 q = p * vec3(1.15, 1.9, 1.15) + seed, a = vec3(fbm(q, 4), fbm(q + 5.2, 4), fbm(q + 9.1, 4)), r = q + 2.7 * a;
      float f = fbm(r + time * .006, oct), g = fbm(r * 2.3 + a * 3., oct);
      c = mix(cB, cA, smoothstep(-.26, .20, f));
      c = mix(c, cC, smoothstep(.04, .42, g + length(a) * .34) * .82);
      c *= 1. + .35 * g;
    }

    vec3 n = bump(N, h * vR, (1. - gas) * smoothstep(12., 60., px));
    float geo = dot(N, L), facing = max(dot(N, V), 0.);
    float lit = mix(max(dot(n, L), 0.) * smoothstep(-.03, .14, geo), pow(max(geo * .94 + .06, 0.), .92), gas);
    if(ring > .5){                                   // 고리가 행성에 드리우는 그림자
      float t = dot(vC - vW, ringN) / dot(S, ringN);
      if(t > 0.) lit *= 1. - .82 * ringDensity(length(vW + S * t - vC) / vR, seed);
    }
    vec3 light = mix(vec3(1., .97, .93), sunColor, .22);
    vec3 col = c * (light * lit * 2.5 + vec3(.020, .026, .042) + .055 * facing);
    col += light * water * .85 * pow(max(dot(N, normalize(S + V)), 0.), 70.) * smoothstep(0., .2, geo);
    col += vec3(1., .66, .30) * city * smoothstep(.10, -.14, geo) * 1.5 * smoothstep(30., 90., px);
    float edge = 1. - facing;
    col += air * airAmount * (pow(edge, 3.4) * 1.25 + edge * .05) * smoothstep(-.35, .55, geo);
    col += (c * .45 + air * pow(edge, 2.2) * .7) * hover;
    gl_FragColor = vec4(col, 1.);
    ${END}
    gl_FragColor.rgb += grain(gl_FragCoord.xy);
  }`;

const AIR_FRAG = /* glsl */`
  uniform vec3 air, sun; uniform float amount, hover; varying vec3 vN, vP, vW; flat varying vec3 vC; flat varying float vR;
  void main(){
    vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
    float in_ = clamp(-dot(N, V) / .36, 0., 1.), day = smoothstep(-.45, .55, dot(N, normalize(normalize(sun - vC) + V * .32)));
    gl_FragColor = vec4(air * pow(in_, 2.6) * (day * amount * 1.15 + hover * .55), 1.);
    ${END}
  }`;

const RING_FRAG = /* glsl */`
  uniform vec3 cA, cC, sun, sunColor; uniform float seed, inner; varying vec3 vN, vP, vW; flat varying vec3 vC; flat varying float vR;
  ${NOISE}${RING}
  void main(){
    float r = length(vP.xy) / inner, a = ringDensity(r, seed);
    if(a < .01) discard;
    vec3 L = normalize(sun - vW), V = normalize(cameraPosition - vW), oc = vW - vC, n = normalize(vN);
    float b = dot(oc, L), miss = sqrt(max(dot(oc, oc) - b * b, 0.)) / inner;
    float shade = b < 0. ? smoothstep(.96, 1.03, miss) : 1.;                   // 행성이 고리에 드리우는 그림자
    float side = sign(dot(n, V)) * sign(dot(n, L)) > 0. ? 1. : .50;           // 빛이 뒤에서 들면 어둡게 비친다
    vec3 c = mix(cA, cC, .45 + .9 * gn(vec3(r * 21., seed, 2.)));
    gl_FragColor = vec4(c * mix(vec3(1., .97, .93), sunColor, .2) * (shade * side * 1.45 + .035), a);
    ${END}
  }`;

// ---------------------------------------------------------------- 별

const STAR_FRAG = /* glsl */`
  uniform vec3 color; uniform float time, hover, px; varying vec3 vN, vP, vW;
  ${NOISE}
  void main(){
    vec3 p = normalize(vP); float mu = max(dot(normalize(vN), normalize(cameraPosition - vW)), 0.);
    int oct = px < 40. ? 3 : 6;
    float cell = fbm(p * 7. + vec3(0., time * .05, time * .03), oct), spot = smoothstep(.16, .36, fbm(p * 2.1 + vec3(time * .01), 4));
    vec3 c = mix(color * 1.25, vec3(1., .985, .96), .10 + .62 * mu * mu) * (2.3 + 3.2 * cell) * (1. - .42 * spot);
    c = mix(color * 2.1, c, smoothstep(0., .62, mu)) * (.60 + .75 * mu);     // 가장자리로 갈수록 제 색이 드러난다
    gl_FragColor = vec4(c * (1.55 + hover * .6), 1.);
    ${END}
  }`;

const HALO_FRAG = /* glsl */`
  uniform vec3 color; uniform float hover, time, core, amount; varying vec2 vUv;
  ${NOISE}
  void main(){
    vec2 v = (vUv - .5) * 2.; float d = length(v);
    if(d > 1.) discard;
    vec2 dir = v / max(d, .001); float e = max(d - core * .96, 0.) / (1. - core);
    float ray = .5;
    if(e < .24) ray += 1.1 * gn(vec3(dir * 2.3, time * .06)) + .7 * gn(vec3(dir * 6.5, time * .09 + 4.));   // 멀리서는 보이지 않으니 계산하지 않는다
    vec3 hot = mix(color, vec3(1.), .55);
    vec3 c = hot * exp(-e * 21.) * (.75 + .8 * ray) + color * (.34 * exp(-e * 8.) + .085 * exp(-e * 2.6)) * (1. + .5 * hover);
    c += hot * .20 * (exp(-abs(v.y) * 210.) * exp(-abs(v.x) * 6.5) + exp(-abs(v.x) * 210.) * exp(-abs(v.y) * 6.5));
    gl_FragColor = vec4(c * pow(1. - d, .8) * amount, 1.);
    ${END}
    gl_FragColor.rgb += grain(gl_FragCoord.xy);
  }`;

const UV_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';

// ---------------------------------------------------------------- 하늘: 은하수를 처음 한 번만 그려 두고 되쓴다

const AXIS = new THREE.Vector3(.46, .86, -.40).normalize();                     // 은하면에 수직인 방향
const CORE = new THREE.Vector3(.42, -.40, -.82).projectOnPlane(AXIS).normalize(); // 은하 중심 쪽
const v3 = (v) => `vec3(${v.toArray().map((n) => n.toFixed(4)).join(',')})`;

const SKY_BAKE = /* glsl */`
  varying vec3 vP;
  ${NOISE}
  void main(){
    vec3 d = normalize(vP), w = vec3(fbm(d * 2.2 + 1.3, 5), fbm(d * 2.2 + 7.9, 5), fbm(d * 2.2 + 4.1, 5));
    float lat = dot(d, ${v3(AXIS)}) + w.x * .13, core = pow(max(dot(d, ${v3(CORE)}), 0.), 5.);
    float wide = .15 + .11 * core;
    float band = exp(-lat * lat / (wide * wide)), thin = exp(-lat * lat / (wide * wide * .20));
    float cloud = .5 + 1.15 * fbm(d * 6.4 + w * 1.5, 8), lane = fbm(d * vec3(4.2) + w * 3.1 + 9., 8);
    vec3 tone = mix(vec3(.40, .56, 1.), vec3(1., .90, .80), clamp(core * 1.1, 0., 1.));
    vec3 c = vec3(.0012, .0015, .0031) + tone * (band * (.018 + .034 * core) * clamp(cloud, 0., 1.6) + thin * (.018 + .085 * core) * clamp(cloud, 0., 1.5));
    float dust = smoothstep(-.10, .24, lane + .05) * exp(-lat * lat / (wide * wide * .36));       // 은하수를 가르는 어두운 먼지 띠
    c *= 1. - .90 * dust;
    c += vec3(.034, .011, .009) * dust * smoothstep(.05, .42, cloud - .35) * (.25 + core) * .5;
    float neb = smoothstep(.10, .46, fbm(d * 2.7 + w * 2.2 + 21., 7)), neb2 = smoothstep(.12, .50, fbm(d * 2.1 + w * 1.8 + 40., 7));
    c += vec3(.046, .010, .026) * neb * (.10 + band) + vec3(.007, .028, .062) * neb2 * (.42 + .75 * band);
    gl_FragColor = vec4(c, 1.);
  }`;

export function bakeSky(renderer, size) {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, fragmentShader: SKY_BAKE, vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }' });
  const box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), mat), scene = new THREE.Scene();
  scene.add(box);
  new THREE.CubeCamera(.1, 20, target).update(renderer, scene);
  box.geometry.dispose(); mat.dispose();
  return target.texture;
}

export function skyMesh(texture) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: texture } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`uniform samplerCube map; varying vec3 vP; ${NOISE}
      float specks(vec3 d, float s, float chance){       // 하나하나 세기 어려운 잔별. 은하수가 밝은 곳일수록 촘촘하다
        vec3 q = d * s, id = floor(q), k = h33(id) * .5 + .5;
        return step(1. - chance, k.x) * smoothstep(.34, .06, length(q - id - .5)) * (.25 + .75 * k.y * k.y);
      }
      void main(){
        vec3 d = normalize(vP), c = textureCube(map, d).rgb; float rich = clamp(dot(c, vec3(9.)), 0., 1.);
        c = c * 1.45 + mix(vec3(.80, .88, 1.), vec3(1., .86, .70), rich) * (specks(d, 460., .012 + .10 * rich) * .30 + specks(d + 3., 240., .006 + .022 * rich) * .55);
        gl_FragColor = vec4(c, 1.); ${END}
        gl_FragColor.rgb += grain(gl_FragCoord.xy);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat);
  mesh.renderOrder = -3;
  return mesh;
}

// ---------------------------------------------------------------- 점: 배경 별, 가까운 먼지, 혜성

const POINT_FRAG = /* glsl */`
  varying vec4 vC; varying float vS;
  void main(){
    vec2 v = (gl_PointCoord - .5) * 2.; float r = length(v), a;
    if(vS < 7.) a = smoothstep(1., .15, r);
    else a = (exp(-r * r * 85.) * 1.7 + .15 * exp(-r * 5.5) + .42 * (exp(-abs(v.x) * 62.) * exp(-abs(v.y) * 5.) + exp(-abs(v.y) * 62.) * exp(-abs(v.x) * 5.))) * smoothstep(1., .55, r);
    gl_FragColor = vec4(vC.rgb, a * vC.a);
    #include <colorspace_fragment>
  }`;

const points = (attributes, uniforms, vertexShader) => {
  const geo = new THREE.BufferGeometry();
  for (const [name, arr, n] of attributes) geo.setAttribute(name, new THREE.BufferAttribute(arr, n));
  const mat = new THREE.ShaderMaterial({ vertexShader, fragmentShader: POINT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms });
  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
};

/** 밝은 별은 드물고 어두운 별은 많다. 셋 중 둘은 은하면 가까이에 모은다. */
export function starField(count, radius) {
  const pos = new Float32Array(count * 3), tint = new Float32Array(count * 4), size = new Float32Array(count), phase = new Float32Array(count);
  const tones = ['#9dbcff', '#c4d6ff', '#f2f5ff', '#fff6ea', '#ffe3bd', '#ffc58f'].map((c) => new THREE.Color(c)), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const r = (k) => seedOf(`${k}${i}`), a = r('a'), b = r('b'), c = r('c'), m = Math.pow(r('m'), 7);
    v.setFromSphericalCoords(1, Math.acos(2 * a - 1), b * Math.PI * 2);
    if (i % 3) v.addScaledVector(AXIS, -v.dot(AXIS) * (.70 + c * .26)).normalize();
    v.multiplyScalar(radius).toArray(pos, i * 3);
    const big = i < 34;
    tones[Math.floor(r('t') * tones.length)].toArray(tint, i * 4);
    tint[i * 4 + 3] = big ? .75 + c * .25 : .16 + .84 * m;
    size[i] = big ? 16 + Math.pow(a, 3) * 40 : 1.25 + m * 1.7;
    phase[i] = b;
  }
  const mesh = points([['position', pos, 3], ['tint', tint, 4], ['size', size, 1], ['phase', phase, 1]], { time: { value: 0 }, dpr: { value: 1 }, calm: { value: 0 } }, /* glsl */`
    attribute float size, phase; attribute vec4 tint; uniform float time, dpr, calm; varying vec4 vC; varying float vS;
    void main(){
      vC = tint; vS = size; vC.a *= mix(.90 + .10 * sin(time * (.5 + phase) + phase * 40.), 1., calm);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = size * dpr;
    }`);
  mesh.renderOrder = -2;
  return mesh;
}

/** 별 사이에 떠 있는 먼지. 카메라를 따라다니며 되풀이되고, 가까운 것이 빨리 지나가 거리감이 생긴다. */
export function dustField(count) {
  const pos = new Float32Array(count * 3), glow = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = (k) => seedOf(`${k}~${i}`);
    pos.set([r('x') * 180, r('y') * 180, r('z') * 180], i * 3); glow[i] = .12 + Math.pow(r('g'), 4) * .5;
  }
  return points([['position', pos, 3], ['glow', glow, 1]], { dpr: { value: 1 }, amount: { value: 1 } }, /* glsl */`
    attribute float glow; uniform float dpr, amount; varying vec4 vC; varying float vS;
    void main(){
      vec3 p = mod(position - cameraPosition + 90., 180.) - 90.;
      vec4 m = viewMatrix * vec4(p + cameraPosition, 1.); float z = -m.z;
      vS = 1.; vC = vec4(.72, .80, 1., glow * amount * smoothstep(1., 7., z) * smoothstep(90., 55., length(p)));
      gl_Position = projectionMatrix * m; gl_PointSize = clamp(46. / max(z, .1), 1., 3.2) * dpr;
    }`);
}

// ---------------------------------------------------------------- 은하: 나선팔과 먼지 띠는 그림으로 한 번 구워 두고, 그 위에 진짜 점 별을 뿌린다

const GALAXY_BAKE = /* glsl */`
  varying vec2 vUv; uniform float seed, arms, wind, bar, turn; uniform vec3 tint;
  ${NOISE}
  void main(){
    vec2 p = (vUv - .5) * 2.; float r = length(p);
    vec2 w = vec2(fbm(vec3(p * 2.4, seed), 5), fbm(vec3(p * 2.4, seed + 7.3), 5)), q = p + w * .24 * smoothstep(.05, .55, r);
    float rr = length(q), a = atan(q.y, q.x), s = arms * (a + log(max(rr, .02)) * wind - turn);
    float broken = clamp(.62 + 1.5 * fbm(vec3(q * 3.1, seed + 31.), 5), .12, 1.4), ridge = pow(.5 + .5 * cos(s), 3.4) * broken, lane = pow(.5 + .5 * cos(s + .85), 7.), spur = .5 + .5 * cos(s * 2. + 1.7 + w.x * 6.);
    float clump = fbm(vec3(q * 8., seed + 3.), 7), fine = fbm(vec3(q * 24., seed + 5.), 6), edge = smoothstep(.98, .42, rr);
    float inner = smoothstep(.05, .20, rr), disc = exp(-rr * 3.3) * edge;
    float old = disc * (.30 + .12 * fine), young = disc * inner * (ridge * clamp(.80 + 2.7 * clump + 1.5 * fine, .04, 3.4) * 1.75 + spur * broken * .30 * clamp(.45 + 2.6 * clump + fine, 0., 2.));
    float ca = cos(turn), sa = sin(turn); vec2 b = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y);
    float bulge = exp(-pow(length(p) / .085, 1.05)) * 1.5 + exp(-pow(length(b * vec2(1., 2.7)) / .17, 1.7)) * bar;
    vec3 warm = vec3(1., .80, .56), cool = mix(vec3(.56, .70, 1.), tint, .34);
    vec3 c = warm * bulge * .55 + mix(warm, vec3(.86, .80, .82), smoothstep(.1, .6, rr)) * old + mix(warm, cool, smoothstep(.07, .30, rr)) * young * 1.25;
    float dust = inner * edge * clamp(lane * (.85 + 1.8 * clump) + smoothstep(.06, .34, fbm(vec3(q * 6. + w * 2., seed + 11.), 8)) * .80, 0., 1.);
    c *= mix(vec3(1.), vec3(.17, .10, .07), dust * .93);
    float knot = smoothstep(.22, .40, fbm(vec3(q * 19., seed + 17.), 4)) * ridge * smoothstep(.12, .26, rr) * edge;
    c += (vec3(1., .24, .36) * knot * .85 + cool * smoothstep(.26, .5, fbm(vec3(q * 21., seed + 23.), 4)) * ridge * inner * edge * .42) * exp(-rr * 1.9);
    gl_FragColor = vec4(sqrt(clamp(c, 0., 4.) / 4.), 1.);
  }`;

export function bakeGalaxy(renderer, shape, size) {
  const target = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fragmentShader: GALAXY_BAKE, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    uniforms: Object.fromEntries(Object.entries({ ...shape, tint: new THREE.Color(shape.tint) }).map(([k, value]) => [k, { value }])) });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), before = renderer.getRenderTarget();
  quad.frustumCulled = false; scene.add(quad);
  renderer.setRenderTarget(target); renderer.render(scene, new THREE.Camera()); renderer.setRenderTarget(before);
  quad.geometry.dispose(); mat.dispose();
  return target.texture;
}

/** 구운 그림을 붙인 원반. near 가 1 이면 은하 안에 들어와 있다는 뜻이라 가운데를 비워 태양계가 보이게 한다. */
export function galaxyDisc(texture, radius) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: UV_VERT,
    uniforms: { map: { value: texture }, amount: { value: 1 }, near: { value: 0 }, hover: { value: 0 } },
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform float amount, near, hover; varying vec2 vUv; ${NOISE}
      void main(){
        float r = length(vUv - .5) * 2.; if(r > 1.) discard;
        vec3 c = texture2D(map, vUv).rgb; c = c * c * 4.;
        c *= amount * mix(1., smoothstep(.05, .42, r) * .55, near) * (1. + hover * .55);
        gl_FragColor = vec4(c * 1.25, 1.); ${END}
        gl_FragColor.rgb += grain(gl_FragCoord.xy) * step(.004, max(c.r, c.b));
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -1;
  return mesh;
}

/** 나선팔을 따라 모인 점 별. 가운데는 부풀어 있고 바깥은 납작하다. */
export function galaxyStars(count, radius, { seed, arms, wind, turn, tint }) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 4), size = new Float32Array(count);
  let state = (seed * 1e6) | 1;
  const rnd = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * .87;
  const old = ['#ffd9a3', '#ffc27d', '#ffe9c9'].map((c) => new THREE.Color(c)), young = ['#a9c6ff', '#cfe0ff', '#ffffff', tint].map((c) => new THREE.Color(c).lerp(new THREE.Color('#dbe6ff'), .35)), pink = new THREE.Color('#ff7f9d');
  for (let i = 0; i < count; i++) {
    const bulge = rnd() < .16;
    let r = bulge ? Math.abs(bell()) * .16 : Math.min(.97, .06 - Math.log(1 - rnd() * .96) * .27), a = rnd() * Math.PI * 2, y = bell() * (bulge ? .075 : .016 + .02 * r);
    if (!bulge && rnd() < .72) a = turn - Math.log(Math.max(r, .02)) * wind + (Math.floor(rnd() * arms) / arms) * Math.PI * 2 + (bell() * .62) / Math.sqrt(arms) / (.55 + r);
    pos.set([Math.cos(a) * r * radius, y * radius, -Math.sin(a) * r * radius], i * 3);
    const m = Math.pow(rnd(), 9), hot = !bulge && rnd() < .035;
    (hot ? pink : r < .16 ? old[i % 3] : young[i % 4]).toArray(col, i * 4);
    col[i * 4 + 3] = .13 + .27 * rnd() + .6 * m; size[i] = 1.05 + 1.5 * m + (hot ? .5 : 0);
  }
  const mesh = points([['position', pos, 3], ['tint', col, 4], ['size', size, 1]], { dpr: { value: 1 }, amount: { value: 1 } }, /* glsl */`
    attribute float size; attribute vec4 tint; uniform float dpr, amount; varying vec4 vC; varying float vS;
    void main(){
      vec4 m = modelViewMatrix * vec4(position, 1.); float z = -m.z;
      vS = 1.; vC = vec4(tint.rgb, tint.a * amount * smoothstep(26., 90., z));
      gl_Position = projectionMatrix * m; gl_PointSize = size * clamp(620. / max(z, 1.), .92, 1.5) * dpr;
    }`);
  mesh.renderOrder = -1;
  return mesh;
}

/** 멀리서 본 은하의 밝은 중심. 다가가면 옅어지면서 그 자리에 태양이 드러난다. */
export function galaxyCore(radius) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: UV_VERT, uniforms: { amount: { value: 1 } },
    fragmentShader: /* glsl */`
      uniform float amount; varying vec2 vUv; ${NOISE}
      void main(){
        float d = length(vUv - .5) * 2.; if(d > 1.) discard;
        vec3 c = vec3(1., .90, .74) * exp(-d * 17.) * 1.05 + vec3(1., .74, .46) * exp(-d * 5.2) * .20;
        gl_FragColor = vec4(c * pow(1. - d, 1.2) * amount, 1.); ${END}
        gl_FragColor.rgb += grain(gl_FragCoord.xy);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius, radius), mat);
  mesh.renderOrder = 0;
  return mesh;
}

/** 안쪽 행성과 바깥쪽 행성 사이의 소행성대 */
export function asteroidBelt(count, inner, outer) {
  const pos = new Float32Array(count * 3), glow = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = (k) => seedOf(`${k}^${i}`), d = inner + (outer - inner) * (.5 + ((r('a') + r('b') + r('c')) / 3 - .5) * 1.7), a = r('t') * Math.PI * 2;
    pos.set([Math.cos(a) * d, (r('y') - .5) * .45, Math.sin(a) * d], i * 3); glow[i] = .26 + Math.pow(r('g'), 4) * .74;
  }
  return points([['position', pos, 3], ['glow', glow, 1]], { dpr: { value: 1 }, amount: { value: 1 } }, /* glsl */`
    attribute float glow; uniform float dpr, amount; varying vec4 vC; varying float vS;
    void main(){
      vec4 m = modelViewMatrix * vec4(position, 1.); float z = -m.z;
      vS = 1.; vC = vec4(.86, .76, .64, glow * amount); gl_Position = projectionMatrix * m;
      gl_PointSize = clamp((60. + glow * 120.) / max(z, .1), .9, 4.) * dpr;
    }`);
}

export function cometPoints(count) {
  const at = new Float32Array(count).map((_, i) => i / (count - 1));
  return points([['position', new Float32Array(count * 3), 3], ['at', at, 1]], { dpr: { value: 1 }, fade: { value: 1 } }, /* glsl */`
    attribute float at; uniform float dpr, fade; varying vec4 vC; varying float vS;
    void main(){
      vS = at < .001 ? 30. : 1.; vC = vec4(mix(vec3(.93, .97, 1.), vec3(.30, .56, 1.), smoothstep(0., .55, at)), pow(1. - at, 2.) * fade * (at < .001 ? 1. : .55));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = (at < .001 ? 90. : mix(11., 3., at)) * dpr;
    }`);
}

// ---------------------------------------------------------------- 재질 만들기

export function seedOf(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13;
  return ((h >>> 0) % 100000) / 100000;
}

// 태양계 천체를 본뜬 겉모습. 색은 바탕, 어두운 곳, 밝은 곳, 대기 순서다.
const BODIES = {
  mercury: { kind: 2, thick: .03, colors: ['#8f857a', '#3f3a37', '#c9bfb2', '#8d99ad'] },
  mars: { kind: 2, thick: .34, colors: ['#b4603c', '#5a2b1e', '#e6b48c', '#e9a27a'] },
  moon: { kind: 2, thick: .02, colors: ['#98989b', '#47484e', '#d6d4d0', '#9aa4b8'] },
  pluto: { kind: 2, thick: .12, colors: ['#b59a83', '#56402f', '#efe2d2', '#a9b9d6'] },
  venus: { kind: 3, thick: .95, colors: ['#d6b277', '#8b5b2e', '#f7e9c6', '#f5d9a0'] },
  earth: { kind: 0, thick: 1.05, colors: ['#66703f', '#06182b', '#cdbf9f', '#6fa8ff'] },
  titan: { kind: 3, thick: 1.1, colors: ['#cf8f3e', '#6b3d17', '#f0c878', '#f0b765'] },
  savanna: { kind: 0, thick: .9, colors: ['#8a6a3a', '#0a2733', '#dccaa6', '#8fc4e8'] },
  jupiter: { kind: 1, thick: .42, colors: ['#c39a72', '#7d4a2e', '#f0e2cb', '#e6c7a0'] },
  saturn: { kind: 1, thick: .42, colors: ['#d9bf8b', '#a37f4d', '#f5e9c9', '#efd9a6'] },
  uranus: { kind: 1, thick: .75, colors: ['#9bd3da', '#74b6c6', '#cfeef0', '#b5ecf2'] },
  neptune: { kind: 1, thick: .75, colors: ['#3a68cf', '#1c3585', '#8fb6ff', '#6f9dff'] },
};
const GROUPS = {
  small: ['mercury', 'mars', 'moon', 'pluto'], middle: ['venus', 'earth', 'titan', 'savanna'], large: ['jupiter', 'neptune', 'saturn', 'uranus'], ringed: ['saturn', 'uranus', 'jupiter', 'neptune'],
  any: ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'savanna', 'titan', 'moon'],
};

/** group 안에서 i 번째 겉모습. 이웃한 행성끼리 비슷해지지 않게 차례로 돌려 쓰고, 색을 조금씩 흔든다. */
export function planetLook(group, i, seed) {
  const list = GROUPS[group], b = BODIES[list[i % list.length]];
  const colors = b.colors.map((c, k) => (k === 3 ? new THREE.Color(c) : new THREE.Color(c).offsetHSL((seed - .5) * .035, (seed - .5) * .08, (seed - .5) * .03)));
  return { kind: b.kind, thick: b.thick, colors };
}
/** 아직 설치하지 않은 스킬: 색과 대기가 없는 어두운 암석 */
export const OFF = { kind: 2, thick: .015, colors: ['#4a4f5a', '#2b2f38', '#6c727f', '#8f99ad'].map((c) => new THREE.Color(c)) };
export const MOON = { kind: 2, thick: .02, colors: BODIES.moon.colors.map((c) => new THREE.Color(c)) };

const shared = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: BODY_VERT, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), ...extra });

export function planetMaterial({ kind, colors, thick }, seed, sunColor, ring = false) {
  return shared(PLANET_FRAG, {
    cA: colors[0], cB: colors[1], cC: colors[2], air: colors[3], sunColor: new THREE.Color(sunColor), sun: new THREE.Vector3(), ringN: new THREE.Vector3(0, 1, 0),
    kind, seed: seed * 40 + 3, px: 20, hover: 0, time: 0, ring: ring ? 1 : 0, airAmount: thick,
  });
}

export function airMaterial({ colors, thick }) {
  return shared(AIR_FRAG, { air: colors[3], sun: new THREE.Vector3(), amount: thick, hover: 0 }, { side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}

export function ringMesh(radius, colors, seed, sunColor) {
  const mat = shared(RING_FRAG, { cA: colors[1].clone().lerp(colors[0], .55), cC: colors[2], sunColor: new THREE.Color(sunColor), sun: new THREE.Vector3(), seed: seed * 40 + 3, inner: radius }, { side: THREE.DoubleSide, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.RingGeometry(radius * RING_IN, radius * RING_OUT, 160, 1), mat);
}

export function starMaterial(hex) { return shared(STAR_FRAG, { color: new THREE.Color(hex), time: 0, hover: 0, px: 30 }); }

export function haloMaterial(hex, core) {
  return new THREE.ShaderMaterial({
    vertexShader: UV_VERT, fragmentShader: HALO_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(hex) }, core: { value: core }, hover: { value: 0 }, time: { value: 0 }, amount: { value: 1 } },
  });
}
