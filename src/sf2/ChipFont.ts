// Built-in chip sounds.
//
// Synthesizes a small General-MIDI-style soundfont in memory, in the same shape
// SF2Parser produces, so the sampler, WAV export and instrument menus treat it
// like any loaded .sf2 file. Nothing is downloaded and nothing is sampled from
// a recording: every waveform below is computed from sines and seeded noise.

import type { SF2ParsedData, SF2Generator } from '../types';

export const CHIP_FONT_NAME = 'Built-in chip sounds';

const RATE = 56320; // 128 samples per cycle at A4, so every zone loops on whole samples
const ROOTS = [33, 45, 57, 69, 81, 93];
const TABLE = 2048;

const GEN = { attack: 34, release: 38, instrument: 41, keyRange: 43, attenuation: 48, sampleId: 53, sampleModes: 54, rootKey: 58 };

type Wave = (harmonic: number) => number; // amplitude of the nth harmonic

const pulse = (duty: number): Wave => n => (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
const triangle: Wave = n => (n % 2 ? (n % 4 === 1 ? 1 : -1) / (n * n) : 0);
const saw: Wave = n => 0.6 / n;
const softSaw: Wave = n => 0.8 / Math.pow(n, 1.6);
const partials = (map: Record<number, number>): Wave => n => map[n] ?? 0;

interface Voice {
  name: string;
  program: number;
  wave: Wave;
  /** Seconds for the sound to fall to about a third. Omit for a steady tone. */
  decay?: number;
  /** Level it falls to, 0..1. At 0 the note dies away by itself. */
  sustain?: number;
  attack?: number;
  release?: number;
  /** Adds a slightly detuned second voice for width. */
  chorus?: boolean;
  /** Extra quietness in dB. */
  soften?: number;
}

const VOICES: Voice[] = [
  { name: 'Toy Piano',      program: 0,   wave: partials({ 1: 1, 2: 0.45, 3: 0.3, 4: 0.12, 6: 0.08 }), decay: 0.45, sustain: 0, release: 0.2 },
  { name: 'Toy Bells',      program: 11,  wave: partials({ 1: 1, 4: 0.45, 9: 0.12 }), decay: 0.55, sustain: 0, release: 0.5, soften: 2 },
  { name: 'Marimba',        program: 12,  wave: partials({ 1: 1, 4: 0.3, 10: 0.06 }), decay: 0.2, sustain: 0, release: 0.2 },
  { name: 'Tiny Organ',     program: 16,  wave: partials({ 1: 1, 2: 0.6, 3: 0.35, 4: 0.3, 8: 0.15 }), release: 0.06, soften: 3 },
  { name: 'Chip Guitar',    program: 24,  wave: pulse(0.125), decay: 0.35, sustain: 0.05, release: 0.12, soften: 1 },
  { name: 'Triangle Bass',  program: 33,  wave: triangle, decay: 0.9, sustain: 0.7, release: 0.06 },
  { name: 'Square Bass',    program: 38,  wave: n => triangle(n) + 0.22 * pulse(0.5)(n), decay: 0.4, sustain: 0.55, release: 0.06 },
  { name: 'Pixel Harp',     program: 46,  wave: pulse(0.25), decay: 0.28, sustain: 0, release: 0.3, soften: 2 },
  { name: '8-bit Strings',  program: 48,  wave: saw, attack: 0.09, release: 0.25, chorus: true, soften: 5 },
  { name: 'Brass Blip',     program: 61,  wave: saw, decay: 0.25, sustain: 0.6, attack: 0.02, release: 0.08, soften: 3 },
  { name: 'Chip Flute',     program: 73,  wave: partials({ 1: 1, 2: 0.18, 3: 0.22, 5: 0.06 }), decay: 0.5, sustain: 0.65, attack: 0.015, release: 0.12 },
  { name: 'Ocarina',        program: 79,  wave: partials({ 1: 1, 3: 0.08 }), attack: 0.03, release: 0.12 },
  { name: 'Square Lead',    program: 80,  wave: pulse(0.5), decay: 0.35, sustain: 0.6, release: 0.07, soften: 2 },
  { name: 'Thin Lead',      program: 81,  wave: pulse(0.25), decay: 0.3, sustain: 0.5, release: 0.07, soften: 3 },
  { name: 'Warm Pad',       program: 89,  wave: softSaw, attack: 0.18, release: 0.6, chorus: true, soften: 5 },
  { name: 'Choir Pad',      program: 91,  wave: partials({ 1: 1, 2: 0.5, 3: 0.12, 4: 0.18, 5: 0.05 }), attack: 0.2, release: 0.6, chorus: true, soften: 5 },
  { name: 'Crystal',        program: 98,  wave: partials({ 1: 1, 3: 0.5, 6: 0.25, 11: 0.08 }), decay: 0.4, sustain: 0, release: 0.5, soften: 3 },
  { name: 'Spooky Whistle', program: 108, wave: partials({ 1: 1, 2: 0.05 }), attack: 0.06, release: 0.3, chorus: true, soften: 2 },
];

/** Bank 128 marks a drum kit, as in real soundfonts. */
const KITS: { name: string; program: number; soften: number; soft: boolean }[] = [
  { name: '8-bit Kit', program: 0, soften: 1, soft: false },
  { name: 'Cozy Kit',  program: 8, soften: 4, soft: true },
];

const timecents = (sec: number) => Math.round(1200 * Math.log2(sec));
const freqOf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** One cycle of a waveform with no harmonic above what the zone can play cleanly. */
function buildCycle(wave: Wave, rootFreq: number): Float32Array {
  const highestNote = rootFreq * Math.pow(2, 6 / 12);
  const harmonics = Math.max(1, Math.min(64, Math.floor(20000 / highestNote)));
  const out = new Float32Array(TABLE);
  for (let h = 1; h <= harmonics; h++) {
    const amp = wave(h);
    if (!amp) continue;
    for (let i = 0; i < TABLE; i++) out[i] += amp * Math.sin((2 * Math.PI * h * i) / TABLE);
  }
  let sum = 0;
  for (const v of out) sum += v * v;
  const rms = Math.sqrt(sum / TABLE) || 1;
  for (let i = 0; i < TABLE; i++) out[i] *= 0.3 / rms; // equal loudness across waveforms
  return out;
}

interface Layout { total: number; loopStart: number; loopEnd: number; loops: boolean; }

/** How long a sound is and where it loops, without working out the sound itself. */
function layoutVoice(v: Voice, root: number) {
  const freq = freqOf(root);
  const cycleLen = Math.round(RATE / freq);
  // The loop is a whole number of cycles. A chorus voice fits exactly one extra
  // cycle into it, which keeps the join silent and sets how fast it shimmers.
  const loopCycles = v.chorus ? Math.max(24, Math.round(freq * 0.9)) : 8;
  const loopLen = loopCycles * cycleLen;
  const dies = v.decay !== undefined && !v.sustain;
  const bodyLen = v.decay ? Math.ceil((v.decay * (dies ? 5 : 3) * RATE) / cycleLen) * cycleLen : 0;
  const total = dies ? bodyLen : bodyLen + loopLen;
  return { freq, cycleLen, loopCycles, dies, bodyLen, total, loopStart: bodyLen, loopEnd: total, loops: !dies };
}

function renderVoice(v: Voice, root: number): Float32Array {
  const { freq, cycleLen, loopCycles, dies, bodyLen, total } = layoutVoice(v, root);
  const table = buildCycle(v.wave, freq);

  const at = (cycles: number) => table[Math.floor((cycles - Math.floor(cycles)) * TABLE) % TABLE];
  const cycle = Float32Array.from({ length: cycleLen }, (_, i) => at(i / cycleLen));
  const second = v.chorus ? (loopCycles + 1) / (loopCycles * cycleLen) : 0;

  const data = new Float32Array(total);
  const sustain = v.sustain ?? 1;
  const fall = v.decay ? Math.exp(-1 / RATE / v.decay) : 1;
  const fadeLen = 0.05 * RATE;
  let level = 1;
  for (let i = 0; i < total; i++) {
    let s = cycle[i % cycleLen];
    if (v.chorus) s = 0.6 * s + 0.6 * at(i * second);
    let env = v.decay ? sustain + (1 - sustain) * level : 1;
    if (i < bodyLen) level *= fall; // hold steady once the loop starts
    if (dies && total - i < fadeLen) env *= (total - i) / fadeLen; // reach true silence
    data[i] = s * env;
  }
  return data;
}

/** Small seeded noise source, so the kit is identical on every machine. */
function noiseSource(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
}

interface Drum { keys: [number, number]; seconds: number; hit: (t: number, noise: () => number, soft: boolean) => number; }

const sweep = (t: number, from: number, to: number, speed: number) =>
  Math.sin(2 * Math.PI * (to * t + ((from - to) * (1 - Math.exp(-t * speed))) / speed));

function tom(keys: [number, number], freq: number): Drum {
  return { keys, seconds: 0.35, hit: t => 0.8 * sweep(t, freq * 1.7, freq, 22) * Math.exp(-t * 11) };
}

function drums(): Drum[] {
  let low = 0; // one-pole filter memory, reset by each render through t === 0
  const highpass = (t: number, x: number, k: number) => { if (t === 0) low = 0; low += k * (x - low); return x - low; };
  const metal = (t: number) => [2, 3, 4.16, 5.43, 6.79, 8.21].reduce((a, r) => a + Math.sign(Math.sin(2 * Math.PI * 410 * r * t)), 0) / 6;
  return [
    { keys: [0, 36], seconds: 0.32, hit: (t, _n, soft) => sweep(t, soft ? 110 : 190, 48, 32) * Math.exp(-t * (soft ? 13 : 10)) },
    { keys: [37, 38], seconds: 0.24, hit: (t, n, soft) => 0.45 * sweep(t, 260, 175, 40) * Math.exp(-t * 26) + (soft ? 0.3 : 0.6) * highpass(t, n(), 0.12) * Math.exp(-t * (soft ? 28 : 19)) },
    { keys: [39, 39], seconds: 0.22, hit: (t, n) => 0.6 * highpass(t, n(), 0.2) * (t < 0.03 ? Math.exp(-((t % 0.01) * 260)) : Math.exp(-(t - 0.03) * 24)) },
    { keys: [40, 40], seconds: 0.22, hit: (t, n) => 0.4 * sweep(t, 330, 210, 40) * Math.exp(-t * 28) + 0.6 * highpass(t, n(), 0.2) * Math.exp(-t * 22) },
    tom([41, 41], 82),
    { keys: [42, 42], seconds: 0.07, hit: (t, n, soft) => (soft ? 0.3 : 0.45) * highpass(t, 0.6 * n() + 0.5 * metal(t), 0.6) * Math.exp(-t * 75) },
    tom([43, 43], 98),
    { keys: [44, 44], seconds: 0.05, hit: (t, n) => 0.35 * highpass(t, n(), 0.6) * Math.exp(-t * 95) },
    tom([45, 45], 118),
    { keys: [46, 46], seconds: 0.35, hit: (t, n, soft) => (soft ? 0.25 : 0.4) * highpass(t, 0.6 * n() + 0.5 * metal(t), 0.6) * Math.exp(-t * 11) },
    tom([47, 48], 140),
    { keys: [49, 49], seconds: 1.1, hit: (t, n) => 0.5 * highpass(t, 0.8 * n() + 0.3 * metal(t), 0.45) * Math.exp(-t * 3.8) },
    tom([50, 50], 170),
    { keys: [51, 51], seconds: 0.6, hit: (t, n) => 0.28 * highpass(t, 0.25 * n() + 0.9 * metal(t), 0.6) * Math.exp(-t * 6.5) },
    { keys: [52, 127], seconds: 0.09, hit: (t, n) => 0.35 * highpass(t, n(), 0.4) * Math.exp(-t * 48) },
  ];
}

export function buildChipFont(): SF2ParsedData {
  const renderers: (() => Float32Array)[] = [];
  const ready = new Map<number, Int16Array>();
  let length = 0;
  const font: SF2ParsedData = {
    presets: [], presetBags: [], presetGens: [], instruments: [], instrumentBags: [], instrumentGens: [],
    sampleHeaders: [], sampleDataBuffer: new ArrayBuffer(0), sampleDataOffset: 0,
    renderSample: i => {
      let pcm = ready.get(i);
      if (!pcm) ready.set(i, pcm = Int16Array.from(renderers[i](), v => Math.round(Math.max(-1, Math.min(1, v)) * 32767)));
      return pcm;
    },
  };
  const gen = (oper: number, amount: number): SF2Generator => ({ oper, amount, amountLo: amount & 0xff, amountHi: (amount >> 8) & 0xff });

  const addPreset = (name: string, bank: number, program: number) => {
    const index = font.presets.length;
    font.presets.push({ name, bank, program, index, bagIndex: font.presetBags.length });
    font.presetBags.push({ genNdx: font.presetGens.length, modNdx: 0 });
    font.presetGens.push(gen(GEN.instrument, font.instruments.length));
    font.instruments.push({ name, bagIndex: font.instrumentBags.length });
  };

  const addZone = (r: Layout, render: () => Float32Array, name: string, keys: [number, number], root: number, attack: number, release: number, softenDb: number) => {
    const start = length;
    renderers.push(render);
    length += r.total;
    font.instrumentBags.push({ genNdx: font.instrumentGens.length, modNdx: 0 });
    font.instrumentGens.push(
      gen(GEN.keyRange, keys[0] | (keys[1] << 8)),
      gen(GEN.attack, timecents(attack)),
      gen(GEN.release, timecents(release)),
      gen(GEN.attenuation, Math.round(softenDb * 10)),
      gen(GEN.sampleModes, r.loops ? 1 : 0),
      gen(GEN.rootKey, root),
      gen(GEN.sampleId, font.sampleHeaders.length),
    );
    font.sampleHeaders.push({
      name, start, end: start + r.total, loopStart: start + r.loopStart, loopEnd: start + r.loopEnd,
      sampleRate: RATE, originalPitch: root, pitchCorrection: 0, sampleType: 1,
    });
  };

  for (const v of VOICES) {
    addPreset(v.name, 0, v.program);
    ROOTS.forEach((root, i) => {
      const lo = i === 0 ? 0 : root - 6;
      const hi = i === ROOTS.length - 1 ? 127 : root + 5;
      addZone(layoutVoice(v, root), () => renderVoice(v, root), v.name, [lo, hi], root, v.attack ?? 0.003, v.release ?? 0.08, v.soften ?? 0);
    });
  }

  for (const kit of KITS) {
    addPreset(kit.name, 128, kit.program);
    for (const d of drums()) {
      const total = Math.ceil(d.seconds * RATE);
      const render = () => {
        const noise = noiseSource(0x1b100b + d.keys[1]);
        const data = new Float32Array(total);
        for (let i = 0; i < total; i++) data[i] = d.hit(i / RATE, noise, kit.soft) * Math.min(1, (total - i) / (0.01 * RATE));
        return data;
      };
      // One shared pitch per piece: ranges cover odd keys without retuning much.
      const root = d.keys[1] === 127 ? 60 : d.keys[1];
      addZone({ total, loopStart: 0, loopEnd: total, loops: false }, render, kit.name, d.keys, root, 0.001, Math.max(0.05, d.seconds), kit.soften);
    }
  }

  return font;
}

/** Index of a built-in sound by its program number, for the vibe cards. */
export function chipPresetIndex(font: SF2ParsedData, program: number, drums = false): number {
  const i = font.presets.findIndex(p => p.program === program && (p.bank === 128) === drums);
  return i < 0 ? 0 : i;
}
