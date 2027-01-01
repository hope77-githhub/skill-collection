// 색 조합. 게임기 껍데기를 갈아 끼우듯 바꾼다. 화면 글자와 창의 색은 css/style.css 의 body[data-look] 에 같은 이름으로 있다.

const USES = ['design', 'build', 'review', 'docs', 'research', 'auto', 'manage', 'unknown'];
const table = (...colors) => Object.fromEntries(USES.map((u, i) => [u, colors[i] ?? colors[0]]));

/** mat 바닥, left right 양옆 손잡이, body 가운데 몸통, key 단추, glyph 단추 글자, sun sky 조명의 세기, tint sky 빛깔, lit 불 꺼진 방(액정도 어두운 바탕), cap 기능 색, ink 설명 창 위에서 읽히는 기능 색.
    gb 는 세로 화면에서 나오는 옛날 게임기: shell 몸통, lens 액정 둘레, a 동그란 단추, pill 고무 단추, print 글자, line 액정 위의 두 줄 */
export const LOOKS = {
  candy: {
    mat: '#dfe1e6', left: '#00b2e3', right: '#ff3a2c', body: '#1d1d20', key: '#26262a', glyph: '#f1f1f3', sun: 2.5, sky: 1.5, tint: '#ffffff', lit: 0, room: 1,
    gb: { shell: '#cfccc2', lens: '#5d5f70', a: '#a81e57', pill: '#8d8c92', print: '#2c3a86', line: ['#a81e57', '#3c4fb0'] },
    cap: table('#ff7a66', '#4f9bf5', '#35b97f', '#f5c02f', '#ff9434', '#f388bd', '#9c86f0', '#a9b8be'),
    ink: table('#c43a24', '#1558ab', '#0b6b42', '#7a5600', '#984800', '#a82668', '#5a3cc4', '#45585f'),
  },
  milk: {
    mat: '#dcd7d0', left: '#f3f2ee', right: '#f3f2ee', body: '#1d1d20', key: '#26262a', glyph: '#f1f1f3', sun: 2.5, sky: 1.45, tint: '#ffffff', lit: 0, room: 1,
    gb: { shell: '#f1efe9', lens: '#2a2b33', a: '#2a2b33', pill: '#b4b2b0', print: '#6b6863', line: ['#d9534a', '#4fa3c7'] },
    cap: table('#ff8f7f', '#74b1f6', '#5fc998', '#f5cb57', '#ffac5f', '#f5a0ca', '#ac9af3', '#b5c2c7'),
    ink: table('#b32f1b', '#1558ab', '#0b6b42', '#7a5600', '#984800', '#a82668', '#5a3cc4', '#45585f'),
  },
  night: {
    mat: '#35363c', left: '#6b6e76', right: '#6b6e76', body: '#17171a', key: '#1d1d21', glyph: '#d9dae0', sun: 1.7, sky: 1.05, tint: '#dfe4ff', lit: 1, room: .7,
    gb: { shell: '#55585f', lens: '#1c1d23', a: '#c23a4f', pill: '#82858d', print: '#d5d7de', line: ['#c23a4f', '#5b78c9'] },
    cap: table('#f0705e', '#4a94ea', '#37ac7b', '#dcae38', '#ec8a3a', '#dd7db0', '#907be6', '#8d9da6'),
    ink: table('#ff9c8c', '#8cc4ff', '#7fe3b4', '#ffe08a', '#ffbe80', '#ffb3d8', '#cabfff', '#c6d3da'),
  },
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const blend = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const light = (c) => { const [r, g, b] = rgb(c).map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

/** color 의 느낌을 남기면서 바탕 위에서 읽히는 글자색을 만든다. 설명집에 어떤 색을 적어도 글자가 묻히지 않는다. */
export function readable(color, on, least = 5) {
  const to = light(on) > .18 ? '#000000' : '#ffffff';
  for (let t = 0; t < 1; t += .08) { const c = blend(color, to, t); if (contrast(c, on) >= least) return c; }
  return to;
}

/** 묶음 하나의 색. 기능은 위 표에서, 모음집은 설명집에 적힌 색에서 만든다. ink 는 그 색 위의 글자 */
export function groupColors(look, group) {
  const cap = look.cap[group.id] ?? blend(group.color ?? '#a7b8d4', '#000000', look.lit ? .14 : .04);
  return { cap, ink: readable(cap, cap, 6) };
}

/** 카트리지의 색으로 가득 찬 게임 화면. 어떤 색이 와도 글자가 읽히도록 바탕을 먼저 맞춘다.
    bg 바탕, deep 길과 기둥, line 가는 줄, text soft 글자, card 누를 수 있는 칸, off 설치 전이거나 아직 안 간 칸, key on 단추 그림과 그 글자 */
export function fieldOf(color, dark) {
  const text = dark ? '#f6f6f8' : '#1d1d20', to = dark ? '#101014' : '#ffffff'; let bg = color;
  for (let t = dark ? .5 : 0; t < 1; t += .04) { bg = blend(color, to, t); if (contrast(text, bg) >= (dark ? 7.2 : 6.6)) break; }
  return { bg, text, deep: blend(bg, '#000000', dark ? .3 : .12), line: blend(bg, text, .3), soft: blend(text, bg, .14), card: dark ? blend(bg, '#ffffff', .15) : '#ffffff', off: dark ? blend(bg, '#000000', .22) : blend(bg, '#ffffff', .42), key: text, on: dark ? bg : '#ffffff' };
}
