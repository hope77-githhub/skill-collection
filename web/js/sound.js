// 단추와 카트리지 소리. 소리 파일 없이 그때그때 만들고, 꾸미기에서 켰을 때만 난다.
let ctx = null, out = null, noise = null;
export const sound = { on: false };
function ready() {
  if (!sound.on) return false;
  try { if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = .5; out.connect(ctx.destination); noise = ctx.createBuffer(1, ctx.sampleRate * .2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (ctx.state === 'suspended') ctx.resume(); return true; } catch { return false; }
}
/** 전자음. from 에서 to 로 높이가 바뀐다 */
function beep(from, to, len, { vol = .12, at = 0, type = 'square' } = {}) { const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0006, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + .02); }
/** 플라스틱이 부딪히는 소리 */
function knock(freq, len, vol, at = 0, q = 1.4) { const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0006, t + len); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * .1); s.stop(t + len + .02); }
const PLAY = {
  press() { knock(2100, .03, .55); knock(700, .045, .4); },
  lift() { knock(1300, .06, .22, 0, .7); },
  slot() { knock(900, .09, .35, 0, .6); knock(2600, .035, .9, .07); knock(320, .1, 1, .075); },
  out() { knock(1700, .04, .5); knock(800, .1, .3, .03, .6); },
  boot() { beep(1046, 1046, .09, { vol: .09 }); beep(2093, 2093, .5, { vol: .09, at: .09 }); },
  walk() { beep(520, 640, .05, { vol: .05 }); },
  hop() { beep(330, 760, .14, { vol: .07 }); },
  enter() { beep(660, 660, .06, { vol: .07 }); beep(990, 990, .12, { vol: .07, at: .06 }); },
  back() { beep(520, 330, .1, { vol: .06 }); },
  win() { [784, 988, 1175, 1568].forEach((f, i) => beep(f, f, .11, { vol: .06, at: i * .07 })); },
};
export function play(name) { if (ready()) PLAY[name]?.(); }
