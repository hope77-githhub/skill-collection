// 색 조합. 키캡을 갈아 끼우듯 바꾼다. 화면 글자와 창의 색은 css/style.css 의 body[data-look] 에 같은 이름으로 있다.

const USES = ['design', 'build', 'review', 'docs', 'research', 'auto', 'manage', 'unknown'];
const table = (...colors) => Object.fromEntries(USES.map((u, i) => [u, colors[i] ?? colors[0]]));

/** mat 바닥, shell 키보드 몸통, print 몸통에 찍힌 글자, key 설명이 적히는 밝은 키, cap 쓰임새별 키, on 그 키 위의 글자, hue 밝은 키 위의 이름, down 눌린 키, glow 와 lift 는 지금 보고 있는 단계에 곱하고 더하는 빛 */
export const LOOKS = {
  candy: {
    mat: '#1d6a68', shell: '#f2efe8', print: '#4a4740', key: '#fffdf8', ink: '#23302f', soft: '#52605e', off: '#dfdbd1', dim: '#d8d3c8', glow: '#ffd969', lift: '#000000', down: '#17403f', onDown: '#ffffff',
    cap: table('#ff7a66', '#5aa2f5', '#4dc08d', '#ffd257', '#ff9f45', '#f79ac6', '#a996f2', '#c3ced1'),
    on: table('#4a0f07', '#04203f', '#032c18', '#453000', '#472300', '#4f0f30', '#1f114f', '#1f2c31'),
    hue: table('#b32f1b', '#1558ab', '#0b6b42', '#7a5600', '#984800', '#a82668', '#5a3cc4', '#45585f'),
  },
  milk: {
    mat: '#e9a7b4', shell: '#fffdf9', print: '#5b5358', key: '#ffffff', ink: '#3b2b31', soft: '#6b565e', off: '#ece5e2', dim: '#efe9e5', glow: '#ffc2cf', lift: '#000000', down: '#8f2f49', onDown: '#ffffff',
    cap: table('#ffffff'),
    on: table('#b32f1b', '#1558ab', '#0b6b42', '#7a5600', '#984800', '#a82668', '#5a3cc4', '#45585f'),
    hue: table('#b32f1b', '#1558ab', '#0b6b42', '#7a5600', '#984800', '#a82668', '#5a3cc4', '#45585f'),
    well: table('#ffc9c0', '#c5ddfa', '#bfe8d3', '#ffe9ad', '#ffd9b3', '#fbd3e5', '#dad1fa', '#dbe2e4'),
  },
  night: {
    mat: '#4b3a73', shell: '#1f1a2e', print: '#d5ccef', key: '#3a3154', ink: '#f1ecff', soft: '#cfc6ea', off: '#2b2540', dim: '#2a243c', glow: '#ffffff', lift: '#4a37a0', down: '#cabfff', onDown: '#1f1a2e',
    cap: table('#3a3154'),
    on: table('#ff9c8c', '#8cc4ff', '#7fe3b4', '#ffe08a', '#ffbe80', '#ffb3d8', '#cabfff', '#c6d3da'),
    hue: table('#ff9c8c', '#8cc4ff', '#7fe3b4', '#ffe08a', '#ffbe80', '#ffb3d8', '#cabfff', '#c6d3da'),
    well: table('#5c3742', '#2f4668', '#2c5549', '#5b4f2c', '#5d4530', '#5a3550', '#483c78', '#3f4654'),
  },
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const blend = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const light = (c) => { const [r, g, b] = rgb(c).map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

/** color 의 느낌을 남기면서 바탕 위에서 읽히는 글자색을 만든다. 설명집에 어떤 색을 적어도 글자가 묻히지 않는다. */
export function readable(color, on, least = 5) {
  const to = light(on) > .2 ? '#000000' : '#ffffff';
  for (let t = 0; t < 1; t += .08) { const c = blend(color, to, t); if (contrast(c, on) >= least) return c; }
  return to;
}

/** 묶음 하나의 색. 쓰임새는 위 표에서, 모음집은 설명집에 적힌 색에서 만든다. */
export function groupColors(look, group) {
  const known = look.cap[group.id];
  if (known) return { cap: known, ink: look.on[group.id], well: look.well?.[group.id] ?? known };
  const plain = look.cap.design === look.cap.build;            // 키 색이 모두 같은 조합에서는 글자에만 색을 준다
  const cap = plain ? look.cap.design : group.color;
  return { cap, ink: readable(group.color, cap), well: plain ? blend(group.color, look.shell, .55) : group.color };
}
