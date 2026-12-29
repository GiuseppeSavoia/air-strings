// A plucked string: Karplus-Strong. A burst of noise goes round a loop as long as one
// period, and every lap loses a little of its high end, as a real string does.

import { hertz } from './music.mjs';

export function renderPluck(rate, hz, bright, seconds = 3) {
  const out = new Float32Array(Math.floor(rate * seconds));
  const w = 2 * Math.PI * hz / rate;

  // One lap = delay line + damping filter + tuning filter, and it must last exactly one period.
  const damp = 0.5 - 0.35 * bright;
  const dampDelay = Math.atan2(damp * Math.sin(w), 1 - damp + damp * Math.cos(w)) / w;
  const rest = rate / hz - dampDelay;
  const size = Math.floor(rest - 0.2);
  const fraction = rest - size;
  const tune = Math.sin((1 - fraction) * w / 2) / Math.sin((1 + fraction) * w / 2);
  const ring = 3.6 * (196 / hz) ** 0.35;
  const keep = 10 ** (-3 / (hz * ring));

  // The burst: always the same noise, softened for gentle plucks, picked at a fifth of the string.
  const noise = new Float32Array(size);
  let seed = 20261229, low = 0;
  for (let i = 0; i < size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    low += (0.12 + 0.75 * bright) * (seed / 2 ** 31 - 1 - low);
    noise[i] = low;
  }
  const pick = Math.max(1, Math.round(size / 5));
  const line = noise.map((v, i) => v - 0.9 * noise[(i - pick + size) % size]);
  const mean = line.reduce((sum, v) => sum + v, 0) / size;
  for (let i = 0; i < size; i++) line[i] -= mean;

  let at = 0, lastIn = 0, lastDamped = 0, lastOut = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const x = line[at];
    const damped = (1 - damp) * x + damp * lastIn;
    const y = tune * damped + lastDamped - tune * lastOut;
    lastIn = x;
    lastDamped = damped;
    lastOut = y;
    line[at] = keep * y;
    at = at + 1 === size ? 0 : at + 1;
    out[i] = x;
    peak = Math.max(peak, Math.abs(x));
  }
  const fadeIn = rate * 0.001, fadeOut = rate * 0.2;
  for (let i = 0; i < out.length; i++) {
    out[i] *= 0.9 / peak * Math.min(1, i / fadeIn, (out.length - i) / fadeOut);
  }
  return out;
}

const TOUCHES = [0.25, 0.55, 0.9];

export class Sound {
  constructor() {
    const context = this.context = new AudioContext({ latencyHint: 'interactive' });
    this.buffers = new Map();
    this.voices = new Map();
    this.master = new GainNode(context, { gain: 0.8 });
    const limit = new DynamicsCompressorNode(context, { threshold: -12, ratio: 12, attack: 0.001, release: 0.15 });
    this.bus = new GainNode(context, { gain: 1 });
    const room = new ConvolverNode(context, { buffer: this.#room() });
    this.bus.connect(limit);
    this.bus.connect(room).connect(new GainNode(context, { gain: 0.3 })).connect(limit);
    // Whatever gets past the compressor is bent, never cut: many strings at once cannot crackle.
    const soft = new WaveShaperNode(context, { curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(i / 512 - 1)) });
    limit.connect(soft).connect(this.master).connect(context.destination);
  }

  // A small room: noise that dies away in a second and a half.
  #room() {
    const { sampleRate } = this.context, size = Math.floor(sampleRate * 1.5);
    const buffer = this.context.createBuffer(2, size, sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      let low = 0;
      for (let i = 0; i < size; i++) {
        low += 0.35 * (Math.random() * 2 - 1 - low);
        data[i] = low * Math.exp(-5 * i / size);
      }
    }
    return buffer;
  }

  prepare(note) { for (let touch = 0; touch < TOUCHES.length; touch++) this.#buffer(note, touch); }

  #buffer(note, touch) {
    const key = note * 10 + touch;
    if (!this.buffers.has(key)) {
      const samples = renderPluck(this.context.sampleRate, hertz(note), TOUCHES[touch]);
      const buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
      buffer.copyToChannel(samples, 0);
      this.buffers.set(key, buffer);
    }
    return this.buffers.get(key);
  }

  // `strength` from 0 to 1, `pan` from -1 to 1, `delay` in ms.
  pluck(id, note, strength, pan, delay = 0) {
    const { context } = this, start = context.currentTime + delay / 1000;
    this.stop(id, start);
    const touch = Math.min(TOUCHES.length - 1, Math.floor(strength * TOUCHES.length));
    const source = new AudioBufferSourceNode(context, { buffer: this.#buffer(note, touch) });
    const gain = new GainNode(context, { gain: 0.2 + 0.8 * strength });
    const side = new StereoPannerNode(context, { pan });
    source.connect(gain).connect(side).connect(this.bus);
    source.onended = () => side.disconnect();
    source.start(start);
    this.voices.set(id, { source, gain, note });
  }

  // A string still ringing slides to its new note.
  slide(id, note) {
    const voice = this.voices.get(id);
    voice?.source.playbackRate.setTargetAtTime(hertz(note) / hertz(voice.note), this.context.currentTime, 0.02);
  }

  stop(id, when = this.context.currentTime) {
    const voice = this.voices.get(id);
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(0, when, 0.012);
    voice.source.stop(when + 0.1);
    this.voices.delete(id);
  }

  setVolume(volume) { this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.02); }
}
