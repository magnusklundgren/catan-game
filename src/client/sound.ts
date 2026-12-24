// Small sounds made on the spot, so there are no audio files.
let context: AudioContext | null = null;
let muted = localStorage.getItem('sheepville-muted') === '1';

export const isMuted = () => muted;
export function setMuted(value: boolean) {
  muted = value;
  localStorage.setItem('sheepville-muted', value ? '1' : '0');
}
// Browsers only allow sound after a click or key press.
for (const type of ['pointerdown', 'keydown']) {
  addEventListener(type, () => {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
  }, { passive: true });
}

function tone(c: AudioContext, at: number, hz: number, length: number, volume: number, shape: OscillatorType = 'sine', to = hz) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = shape;
  o.frequency.setValueAtTime(hz, at);
  o.frequency.exponentialRampToValueAtTime(to, at + length);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(volume, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + length + 0.02);
}
function noise(c: AudioContext, at: number, length: number, volume: number, hz: number, q = 1) {
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const s = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  s.buffer = buffer;
  Object.assign(f, { type: 'bandpass' });
  f.frequency.value = hz;
  f.Q.value = q;
  g.gain.value = volume;
  s.connect(f).connect(g).connect(c.destination);
  s.start(at);
}

const sounds = {
  dice: (c: AudioContext, t: number) => [0.42, 0.52, 0.78, 0.86, 1.02, 1.1].forEach((d, i) => {
    noise(c, t + d, 0.06, 0.5 / (1 + i * 0.35), 1700 + (i % 2) * 500, 3);
    tone(c, t + d, 320 - i * 12, 0.05, 0.05, 'triangle', 160);
  }),
  place: (c: AudioContext, t: number) => {
    noise(c, t + 0.27, 0.09, 0.4, 500, 1.4);
    tone(c, t + 0.27, 170, 0.14, 0.2, 'sine', 80);
  },
  goods: (c: AudioContext, t: number) => [523, 659, 784].forEach((hz, i) => tone(c, t + 0.45 + i * 0.07, hz, 0.22, 0.06, 'triangle')),
  turn: (c: AudioContext, t: number) => [587, 880].forEach((hz, i) => tone(c, t + i * 0.13, hz, 0.45, 0.1)),
  offer: (c: AudioContext, t: number) => [740, 740].forEach((hz, i) => tone(c, t + i * 0.12, hz, 0.14, 0.07, 'triangle')),
  trade: (c: AudioContext, t: number) => [494, 659].forEach((hz, i) => tone(c, t + i * 0.09, hz, 0.25, 0.08, 'triangle')),
  fog: (c: AudioContext, t: number) => {
    noise(c, t, 0.9, 0.22, 320, 0.6);
    tone(c, t, 150, 0.8, 0.07, 'sine', 95);
  },
  card: (c: AudioContext, t: number) => noise(c, t, 0.12, 0.25, 2600, 0.8),
  award: (c: AudioContext, t: number) => [523, 784, 1047].forEach((hz, i) => tone(c, t + i * 0.1, hz, 0.4, 0.07, 'triangle')),
  pause: (c: AudioContext, t: number) => [523, 392].forEach((hz, i) => tone(c, t + i * 0.15, hz, 0.4, 0.08)),
  resume: (c: AudioContext, t: number) => [392, 523].forEach((hz, i) => tone(c, t + i * 0.15, hz, 0.4, 0.08)),
  win: (c: AudioContext, t: number) => [523, 659, 784, 1047, 784, 1047].forEach((hz, i) => tone(c, t + i * 0.13, hz, 0.5, 0.09, 'triangle')),
};
export type Sound = keyof typeof sounds;
export function play(name: Sound) {
  if (!muted && context?.state === 'running') sounds[name](context, context.currentTime + 0.01);
}
