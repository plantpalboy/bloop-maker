import { dropBeats, MAX_WRECK, wreck } from './accidents';
import { GROOVES, type Groove } from './grooves';
import { landing, makeIdeas, nearest, type TuneNote } from './tune';
import type { NoteEvent, ChannelId } from '../types';

export type GenMode = 'ambient' | 'mid' | 'battle' | 'jazzy' | 'funky' | 'silly' | 'weird';
export type ScaleType =
  | 'minor' | 'mixolydian' | 'lydian' | 'major'
  | 'dorian' | 'pentatonicMinor' | 'pentatonicMajor' | 'wholeTone'
  | 'harmonicMinor';

export interface GenConfig {
  mode: GenMode;
  key: number;
  octave: number;
  bars: number;
  bpm?: number;
  scaleType?: ScaleType;
  generateNoise?: boolean;
  sparseness?: number;
  channelSparseness?: { pulse1?: number; pulse2?: number; wave?: number; noise?: number; pulse3?: number; pad?: number; extra1?: number; extra2?: number; extra3?: number };
  channelStyles?: { pulse1?: string; pulse2?: string; wave?: string; noise?: string; pulse3?: string; pad?: string };
  motifSeed?: number[];
  arpStyle?: string;
  extraChannelRoles?: { extra1?: string; extra2?: string; extra3?: string };
  seed?: number; // pass original seed to reproduce the same song structure
  take?: number; // same seed + a different take = same chords and hook, freshly played notes
  wreck?: number; // 1 to 3: mistakes on purpose, see accidents.ts
  dropBeat?: boolean; // every fourth bar is one beat short
  fixedBpm?: number; // exact tempo, skipping the small random drift (for adding to an existing song)
}

export interface GenResult {
  channels: Record<ChannelId, NoteEvent[]>;
  duration: number;
  bpm: number;
  seed: number;
  motifIntervals: number[]; // degree offsets of primary motif (for inspector)
  metricMod: boolean;       // true if this song uses double-time in chorus
  scaleType: ScaleType;     // the scale actually used, also when the config left it open
}

export const SCALES: Record<ScaleType, number[]> = {
  minor:          [0, 2, 3, 5, 7, 8, 10],
  mixolydian:     [0, 2, 4, 5, 7, 9, 10],
  lydian:         [0, 2, 4, 6, 7, 9, 11],
  major:          [0, 2, 4, 5, 7, 9, 11],
  dorian:         [0, 2, 3, 5, 7, 9, 10],
  pentatonicMinor:[0, 3, 5, 7, 10],
  pentatonicMajor:[0, 2, 4, 7, 9],
  wholeTone:      [0, 2, 4, 6, 8, 10],
  harmonicMinor:  [0, 2, 3, 5, 7, 8, 11], // raised 7th gives leading-tone drama
};

const PROGRESSIONS: Record<ScaleType, number[][]> = {
  minor: [
    [0, 6, 5, 6],   // i – VII – VI – VII (modal rock)
    [0, 3, 0, 4],   // i – III – i – iv
    [0, 5, 2, 6],   // i – v – ii° – VII
    [0, 4, 5, 0],   // i – iv – v – i
    [0, 6, 3, 4],   // i – VII – III – iv
    [0, 5, 6, 4],   // i – v – VII – iv
    [0, 2, 6, 5],   // i – ii° – VII – VI
    [0, 3, 6, 0],   // i – III – VII – i
    [0, 4, 6, 5],   // i – iv – VII – VI
    [0, 6, 0, 6],   // simple 2-chord vamp i–VII
    [0, 4, 0, 4],   // 2-chord vamp i–iv (Enemy Approaching)
    [0, 5, 6, 0],   // i – bVI – bVII – i (modal minor loop)
    [0, 3, 4, 5],   // i – iv – V – bVI (classical with modal landing)
  ],
  mixolydian: [
    [0, 6, 5, 6],
    [0, 4, 3, 4],
    [0, 2, 3, 4],
    [0, 5, 6, 4],
    [0, 3, 6, 0],
    [0, 4, 6, 0],
    [0, 5, 4, 6],
    [0, 6, 4, 0],
    [0, 6, 0, 6],   // 2-chord vamp
  ],
  lydian: [
    [0, 1, 0, 1],
    [0, 1, 6, 0],
    [0, 6, 5, 1],
    [0, 4, 1, 6],
    [0, 1, 4, 0],
    [0, 2, 1, 0],
    [0, 5, 1, 4],
    [0, 1, 0, 4],
  ],
  major: [
    [0, 3, 4, 0],
    [0, 5, 3, 4],
    [0, 5, 1, 4],
    [0, 3, 1, 4],
    [0, 4, 5, 0],
    [0, 1, 4, 0],
    [0, 3, 5, 4],
    [0, 5, 3, 0],
    [0, 2, 5, 0],
    [0, 3, 0, 4],   // simple I–IV–I–V
    [0, 4, 0, 4],   // 2-chord I–V vamp
  ],
  dorian: [
    [0, 5, 1, 4],
    [0, 4, 1, 0],
    [0, 3, 4, 5],
    [0, 1, 4, 0],
    [0, 5, 4, 1],
    [0, 4, 5, 0],
    [0, 3, 1, 4],
    [0, 6, 4, 0],
    [0, 4, 0, 4],   // 2-chord vamp
  ],
  harmonicMinor: [
    [0, 3, 4, 0],   // i – iv – V – i (classic with leading tone)
    [0, 5, 4, 0],   // i – bVI – V – i (Eastern flavor)
    [0, 3, 4, 5],   // i – iv – V – bVI
    [0, 6, 4, 0],   // i – VII° – V – i
    [0, 4, 0, 4],   // 2-chord i–V vamp
    [0, 5, 4, 5],   // i – bVI – V – bVI (unresolved tension loop)
    [0, 3, 6, 4],   // i – iv – VII° – V
  ],
  pentatonicMinor: [
    [0, 2, 3, 2],
    [0, 3, 2, 0],
    [0, 1, 2, 1],
    [0, 3, 4, 0],
    [0, 2, 4, 3],
    [0, 4, 2, 1],
    [0, 1, 4, 0],
  ],
  pentatonicMajor: [
    [0, 1, 3, 1],
    [0, 3, 1, 3],
    [0, 1, 2, 1],
    [0, 2, 3, 1],
    [0, 3, 2, 1],
    [0, 1, 3, 2],
    [0, 2, 1, 0],
  ],
  wholeTone: [
    [0, 1, 2, 1],
    [0, 2, 1, 0],
    [0, 1, 3, 2],
    [0, 3, 1, 2],
    [0, 2, 3, 0],
    [0, 1, 2, 3],
  ],
};

// ── RNG ───────────────────────────────────────────────────────

class RNG {
  private s: number;
  constructor(seed = Date.now()) { this.s = seed >>> 0 || 1; }
  next(): number {
    this.s ^= this.s << 13; this.s ^= this.s >> 17; this.s ^= this.s << 5;
    return (this.s >>> 0) / 0xFFFFFFFF;
  }
  int(n: number) { return Math.floor(this.next() * n); }
  pick<T>(a: T[]): T { return a[this.int(a.length)]; }
  /** Jump to a different, still repeatable, stream of numbers. */
  branch(n: number) { this.s = (this.s ^ Math.imul(n, 0x9E3779B1)) >>> 0 || 1; }
  weighted<T>(items: { value: T; w: number }[]): T {
    if (items.length === 0) throw new Error('weighted: empty array');
    const total = items.reduce((s, i) => s + i.w, 0);
    let r = this.next() * total;
    for (const item of items) { r -= item.w; if (r <= 0) return item.value; }
    return items[items.length - 1].value;
  }
}

// ── Scale helpers ─────────────────────────────────────────────

function scaleMidi(key: number, oct: number, scaleArr: number[], degree: number): number {
  const octShift = Math.floor(degree / scaleArr.length);
  const idx = ((degree % scaleArr.length) + scaleArr.length) % scaleArr.length;
  return (oct + 1) * 12 + key + scaleArr[idx] + octShift * 12;
}

function snapToScale(midi: number, key: number, scaleArr: number[]): number {
  const pc = ((midi % 12) + 12) % 12;
  const relPc = ((pc - key) + 12) % 12;
  let bestDelta = 99, best = relPc;
  for (const s of scaleArr) {
    const d = Math.min(Math.abs(s - relPc), 12 - Math.abs(s - relPc));
    if (d < Math.abs(bestDelta)) { bestDelta = s - relPc; best = s; }
  }
  return midi + bestDelta;
}

// ── Swing quantization ────────────────────────────────────────
// Shifts notes on even-8th positions (beat-and) forward by `amount` beats,
// giving the 3:2 lilt common in quirky game music.
// amount = 0.15 is a light shuffle; 0.167 is a full triplet swing (2:1).
function applySwing(notes: NoteEvent[], barStart: number, beatDur: number, amount = 0.15): NoteEvent[] {
  const eighth = beatDur * 0.5;
  return notes.map(n => {
    const relTime = n.time - barStart;
    // Snap to nearest 8th position; if it's an odd 8th (beat-and), swing it
    const eighthPos = Math.round(relTime / eighth);
    if (eighthPos % 2 === 1) {
      const shifted = barStart + eighthPos * eighth + amount * beatDur;
      return { ...n, time: shifted };
    }
    return n;
  });
}

// ── Accompaniment / harmony ────────────────────────────────────

function genAccompBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number, scaleType: ScaleType,
  prevChordRoot = -1,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const barDur = 4 * beatDur;

  let root    = scaleMidi(key, oct, scale, chordDeg);
  let third   = scaleMidi(key, oct, scale, chordDeg + 2);
  let fifth   = scaleMidi(key, oct, scale, chordDeg + 4);
  let seventh = scaleMidi(key, oct, scale, chordDeg + 6);
  let ninth   = scaleMidi(key, oct, scale, chordDeg + 1);
  const eleventh= scaleMidi(key, oct, scale, chordDeg + 3);

  // Voice leading: move chord tones minimally from previous chord
  if (prevChordRoot >= 0) {
    const wrap = (n: number, anchor: number) => {
      while (n > anchor + 7) n -= 12;
      while (n < anchor - 5) n += 12;
      return n;
    };
    root    = wrap(root,    prevChordRoot);
    third   = wrap(third,   prevChordRoot + 4);
    fifth   = wrap(fifth,   prevChordRoot + 7);
    seventh = wrap(seventh, prevChordRoot + 10);
    ninth   = wrap(ninth,   prevChordRoot + 2);
  }

  const voicingRoll = rng.next();
  let pattern: number[];

  // Simple 4-note patterns — not too busy, Animal Crossing style
  if (scaleType === 'lydian') {
    pattern = voicingRoll < 0.5
      ? [root, eleventh, seventh, ninth, root, eleventh, seventh, ninth]
      : [root, fifth, ninth, seventh, root, fifth, ninth, seventh];
  } else if (scaleType === 'wholeTone') {
    pattern = [root, root + 4, root + 8, root + 4, root, root + 4, root + 8, root + 4];
  } else if (scaleType === 'pentatonicMinor' || scaleType === 'pentatonicMajor') {
    pattern = voicingRoll < 0.5
      ? [root, fifth, root + 12, fifth, root, fifth, root + 12, fifth]
      : [root, third, fifth, third, root, third, fifth, third];
  } else if (scaleType === 'major') {
    pattern = voicingRoll < 0.33
      ? [root, fifth, seventh, fifth, root, fifth, seventh, fifth]
      : voicingRoll < 0.66
      ? [root, third, fifth, third, root, third, fifth, third]
      : [root, ninth, fifth, seventh, root, ninth, fifth, seventh];
  } else if (scaleType === 'mixolydian') {
    pattern = voicingRoll < 0.33
      ? [root, fifth, seventh, fifth, root, fifth, seventh, fifth]
      : voicingRoll < 0.66
      ? [root, third, seventh, fifth, root, third, seventh, fifth]
      : [root, ninth, fifth, seventh, root, ninth, fifth, seventh]; // add9 flat-7 color
  } else if (scaleType === 'dorian') {
    pattern = voicingRoll < 0.33
      ? [root, fifth, seventh, fifth, root, fifth, seventh, fifth]
      : voicingRoll < 0.66
      ? [root, third, fifth, seventh, root, third, fifth, seventh]
      : [root, ninth, fifth, third, root, ninth, fifth, third]; // add9 wistful color
  } else if (scaleType === 'harmonicMinor') {
    // Raised 7th creates tension; voice leading keeps 7th → 8th resolution audible
    pattern = voicingRoll < 0.4
      ? [root, fifth, seventh, fifth, root, fifth, seventh, fifth]   // root-5th-7th (leading tone flavor)
      : voicingRoll < 0.7
      ? [root, third, seventh, third, root, third, seventh, third]  // 7th suspended over root-3rd
      : [root, fifth, third, seventh, root, fifth, third, seventh]; // spread voicing
  } else {
    // minor
    pattern = voicingRoll < 0.35
      ? [root, fifth, seventh, fifth, root, fifth, seventh, fifth]
      : voicingRoll < 0.65
      ? [root, third, fifth, third, root, third, fifth, third]
      : voicingRoll < 0.85
      ? [root, fifth, root + 12, fifth, root, fifth, root + 12, fifth]
      : [root, ninth, fifth, seventh, root, ninth, fifth, seventh]; // minor add9 (melancholy color)
  }

  const stepDur = beatDur * 0.5;
  let t = barStart, i = 0;
  while (t < barStart + barDur - 0.01) {
    const remaining = barStart + barDur - t;
    if (remaining < stepDur * 0.5) break;
    const dur = Math.min(stepDur * 0.82, remaining);
    notes.push({ time: t, duration: dur, midi: Math.max(0, Math.min(127, pattern[i % pattern.length])), velocity: 52 + rng.int(18) });
    t += stepDur; i++;
  }
  return notes;
}

// Chord stab — short staccato chord hits on strong beats (Animal Crossing harmonic style)
function genChordStabBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const third = scaleMidi(key, oct, scale, chordDeg + 2);
  const fifth = scaleMidi(key, oct, scale, chordDeg + 4);

  // 1-3 stabs per bar at varied beat positions
  const stabOptions = [[0], [0, 2], [0, 1.5, 3], [0, 2.5]];
  const beats = rng.pick(stabOptions);
  for (const b of beats) {
    const t = barStart + b * beatDur;
    const dur = beatDur * (0.3 + rng.next() * 0.2);
    const vel = 55 + rng.int(20);
    notes.push({ time: t, duration: dur, midi: Math.max(0, Math.min(127, root)), velocity: vel });
    if (rng.next() < 0.8) notes.push({ time: t, duration: dur, midi: Math.max(0, Math.min(127, fifth)), velocity: vel - 6 });
    if (rng.next() < 0.55) notes.push({ time: t, duration: dur, midi: Math.max(0, Math.min(127, third)), velocity: vel - 10 });
  }
  return notes;
}

// Arpeggio bar for pulse2/pulse3 channels
function genArpBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number, mode: GenMode,
  styleOverride?: string,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root   = scaleMidi(key, oct, scale, chordDeg);
  const second = scaleMidi(key, oct, scale, chordDeg + 1);
  const third  = scaleMidi(key, oct, scale, chordDeg + 2);
  const fifth  = scaleMidi(key, oct, scale, chordDeg + 4);
  const sev    = scaleMidi(key, oct, scale, chordDeg + 6);
  const ninth  = scaleMidi(key, oct, scale, chordDeg + 8);
  const high   = root + 12;
  const high3  = third + 12;
  const high5  = fifth + 12;
  const low    = root - 12;

  type ArpStyle = 'up' | 'down' | 'updown' | 'broken' | 'alberti' | 'bounce' | 'waltz' |
                  'cascading' | 'pinned' | 'clave' | 'doubletime' | 'jazzy' |
                  'spread' | 'stride' | 'riff' | 'spiral' | 'latin' | 'open5' |
                  'shimmer' | 'heartbeat' | 'barrel' | 'echo' | 'staircase' |
                  'clockwork' | 'trill' | 'pluck' | 'sweep' | 'cross';

  const stylePool: ArpStyle[] = mode === 'battle'
    ? ['up', 'down', 'doubletime', 'cascading', 'riff', 'open5', 'staircase', 'sweep', 'barrel']
    : mode === 'ambient'
    ? ['broken', 'waltz', 'pinned', 'alberti', 'bounce', 'spread', 'shimmer', 'pluck', 'echo']
    : mode === 'jazzy'
    ? ['jazzy', 'broken', 'bounce', 'pinned', 'cascading', 'stride', 'heartbeat', 'trill', 'cross']
    : mode === 'funky'
    ? ['clave', 'doubletime', 'latin', 'bounce', 'riff', 'barrel', 'clockwork', 'sweep']
    : mode === 'silly'
    ? ['doubletime', 'bounce', 'up', 'down', 'spiral', 'cascading', 'open5', 'staircase', 'trill']
    : mode === 'weird'
    ? ['cascading', 'jazzy', 'pinned', 'broken', 'spiral', 'spread', 'shimmer', 'cross', 'echo']
    : ['updown', 'broken', 'alberti', 'bounce', 'up', 'cascading', 'pinned', 'waltz', 'stride', 'latin', 'pluck', 'heartbeat'];

  const style: ArpStyle = (styleOverride && styleOverride !== 'auto')
    ? styleOverride as ArpStyle
    : rng.pick(stylePool);

  let pattern: number[] = [];

  switch (style) {
    case 'up':         pattern = [root, third, fifth, high, root, third, fifth, high]; break;
    case 'down':       pattern = [high, fifth, third, root, high, fifth, third, root]; break;
    case 'updown':     pattern = [root, third, fifth, high, fifth, third, root, third]; break;
    case 'broken':     pattern = [root, fifth, third, high, root, fifth, third, fifth]; break;
    case 'alberti':    pattern = [root, fifth, third, fifth, root, fifth, third, fifth]; break;
    case 'bounce':     pattern = [root, high, fifth, high, root, high, third, high]; break;
    case 'waltz':      pattern = [root, third, fifth, root, third, fifth, root, third]; break;
    case 'cascading':  pattern = [high, fifth, third, root, high5, high, fifth, third]; break;
    case 'pinned':     pattern = [root, third, root, fifth, root, high, root, fifth]; break;
    case 'clave':      pattern = [root, fifth, root, third, fifth, root, third, fifth]; break;
    case 'doubletime': pattern = [root, third, fifth, high, root, third, fifth, high, fifth, third, root, third, fifth, high, fifth, root]; break;
    case 'jazzy':      pattern = [root, sev, third, fifth, ninth, fifth, third, sev]; break;
    case 'spread':     pattern = [low, fifth, root, high, fifth, root, high, fifth]; break;
    case 'stride':     pattern = [low, third, fifth, root, low, fifth, root, third]; break;
    case 'riff':       pattern = [root, third, root, fifth, root, fifth, third, root]; break;
    case 'spiral':     pattern = [root, fifth, third, high, sev, high, fifth, third]; break;
    case 'latin':      pattern = [root, root, fifth, third, root, fifth, third, fifth]; break;
    case 'open5':      pattern = [root, root + 7, high, root + 7, root, root + 7, high, root + 7]; break;
    // new styles
    case 'shimmer':    pattern = [root, ninth, fifth, high, ninth, fifth, high, ninth]; break;       // add9 shimmer, dreamy
    case 'heartbeat':  pattern = [root, root, fifth, root, root, root, fifth, root]; break;          // two short then rest feel
    case 'barrel':     pattern = [root, fifth, high, fifth, root, third, fifth, third]; break;       // rolling barrel organ
    case 'echo':       pattern = [root, fifth, high, high, root, fifth, root, root]; break;          // note + delayed repeat
    case 'staircase':  pattern = [root, third, fifth, sev, high, sev, fifth, third]; break;          // full 7th chord staircase up-down
    case 'clockwork':  pattern = [root, third, root, third, fifth, third, fifth, high]; break;       // mechanical alternating pairs
    case 'trill':      pattern = [root, second, root, second, third, second, third, fifth]; break;   // trilling up stepwise
    case 'pluck':      pattern = [root, high, root, fifth, root, third, root, fifth]; break;         // plucked string feel — root anchor
    case 'sweep':      pattern = [low, root, third, fifth, high, high5, high, fifth]; break;         // wide ascending sweep
    case 'cross':      pattern = [root, high, third, high5, fifth, high, root, high5]; break;        // crossing voices — root vs high
  }

  // For some styles, occasionally use first-inversion (start on third) or second-inversion (start on fifth)
  if (style !== 'doubletime' && style !== 'sweep' && style !== 'staircase' && rng.next() < 0.3) {
    const inv = rng.next() < 0.5 ? 1 : 2;
    if (inv === 1) pattern = pattern.map(n => n === root ? root + 12 : n);
    else           pattern = pattern.map(n => (n === root || n === third) ? n + 12 : n);
  }

  // Note length — double-time uses 16ths, waltz/ambient uses dotted-quarters, others use 8ths
  const noteLen = style === 'doubletime'
    ? beatDur * 0.25
    : style === 'trill'
    ? beatDur * 0.25
    : mode === 'ambient' || style === 'waltz' || style === 'shimmer' || style === 'pluck'
    ? beatDur * (2 / 3)
    : beatDur * 0.5;

  const velBase = mode === 'ambient' ? 38 : mode === 'battle' ? 68 : 55;

  // Velocity accent pattern — downbeats louder
  const accentPattern = [1.0, 0.7, 0.85, 0.7, 0.9, 0.7, 0.8, 0.7, 0.95, 0.7, 0.85, 0.7, 0.9, 0.7, 0.8, 0.7];

  for (let i = 0; i < pattern.length; i++) {
    const t = barStart + i * noteLen;
    if (t >= barStart + 4 * beatDur - 0.01) break;
    if (mode === 'ambient' && rng.next() < 0.22) continue;
    if (mode === 'weird'   && rng.next() < 0.18) continue;
    if (style === 'heartbeat' && (i === 2 || i === 6) && rng.next() < 0.4) continue; // heartbeat gaps
    const accent = accentPattern[i % accentPattern.length];
    const gateMult = style === 'waltz' ? 0.7 : style === 'jazzy' ? 0.65 : style === 'pluck' ? 0.55 : style === 'trill' ? 0.5 : 0.82;
    notes.push({
      time: t,
      duration: noteLen * gateMult,
      midi: Math.max(0, Math.min(127, pattern[i])),
      velocity: Math.round(velBase * accent) + rng.int(10),
    });
  }
  return notes;
}

// Pad channel — sustained harmonic notes
function genPadBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number, scaleType: ScaleType,
): NoteEvent[] {
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const third = scaleMidi(key, oct, scale, chordDeg + 2);
  const fifth = scaleMidi(key, oct, scale, chordDeg + 4);

  const dur = 3.85 * beatDur;
  const velBase = 35 + rng.int(10);
  const notes: NoteEvent[] = [
    { time: barStart, duration: dur, midi: Math.max(0, Math.min(127, root)),  velocity: velBase },
    { time: barStart, duration: dur, midi: Math.max(0, Math.min(127, fifth)), velocity: velBase - 5 },
  ];
  // Add third only sometimes to keep it simple
  if (rng.next() < 0.65) {
    notes.push({ time: barStart, duration: dur, midi: Math.max(0, Math.min(127, third)), velocity: velBase - 8 });
  }
  // Occasional octave root for fullness
  if (scaleType !== 'wholeTone' && rng.next() < 0.4) {
    notes.push({ time: barStart, duration: dur, midi: Math.max(0, Math.min(127, root - 12)), velocity: velBase - 12 });
  }
  return notes;
}

// ── Bass generators ───────────────────────────────────────────

// Pedal point: sustain the tonic root while upper voices move freely above it.
// Beat 3 gets an optional fifth for a hint of movement without abandoning the pedal.
function genPedalBassBar(
  rng: RNG, scale: number[], key: number, oct: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const root  = scaleMidi(key, oct, scale, 0);
  const fifth = root + 7;
  const vel   = 72 + rng.int(12);
  const notes: NoteEvent[] = [
    { time: barStart, duration: 3.85 * beatDur, midi: Math.max(0, Math.min(127, root)), velocity: vel },
  ];
  if (rng.next() < 0.30) {
    notes.push({ time: barStart + 2 * beatDur, duration: beatDur * 0.85, midi: Math.max(0, Math.min(127, fifth)), velocity: vel - 10 });
  }
  return notes;
}

function genWaltzBassBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const third = scaleMidi(key, oct, scale, chordDeg + 2);
  const fifth = root + 7;
  const pattern = [root, fifth, third, root, fifth, third, root, fifth];
  const oom = beatDur * 0.75;
  pattern.forEach((midi, i) => {
    if (barStart + i * oom >= barStart + 4 * beatDur - 0.01) return;
    const isDownbeat = i % 3 === 0;
    const vel = isDownbeat ? 75 + rng.int(10) : 52 + rng.int(12);
    const dur = isDownbeat ? oom * 0.92 : oom * 0.78;
    notes.push({ time: barStart + i * oom, duration: dur, midi: Math.max(0, Math.min(127, midi)), velocity: vel });
  });
  return notes;
}

function genWalkingBassBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number, nextChordDeg: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const third = scaleMidi(key, oct, scale, chordDeg + 2);
  const fifth  = scaleMidi(key, oct, scale, chordDeg + 4);
  const nextRoot = scaleMidi(key, oct, scale, nextChordDeg);
  const approach = nextRoot - 1;
  const walk = [root, third, fifth, approach];
  walk.forEach((midi, i) => {
    notes.push({ time: barStart + i * beatDur, duration: beatDur * 0.88, midi: Math.max(0, Math.min(127, midi)), velocity: 78 + rng.int(14) });
  });
  return notes;
}

function genMarchBassBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root     = scaleMidi(key, oct, scale, chordDeg);
  const fifth    = root + 7;
  const approach = root - 1;
  const dq = beatDur * 0.75;
  const eq = beatDur * 0.25;
  const cells: { midi: number; dur: number }[] = [
    { midi: root, dur: dq }, { midi: approach, dur: eq },
    { midi: fifth, dur: dq }, { midi: approach, dur: eq },
    { midi: root, dur: dq }, { midi: approach, dur: eq },
    { midi: fifth, dur: dq }, { midi: approach, dur: eq },
  ];
  let t = barStart;
  for (const c of cells) {
    if (t >= barStart + 4 * beatDur - 0.01) break;
    const isStrong = c.midi === root || c.midi === fifth;
    const vel = isStrong ? 88 + rng.int(14) : 62 + rng.int(12);
    notes.push({ time: t, duration: c.dur * 0.88, midi: Math.max(0, Math.min(127, c.midi)), velocity: vel });
    t += c.dur;
  }
  return notes;
}

// Syncopated bass — anchor on downbeats (soft), accent on "& of beat" (offbeat bounce)
// Doc: "place bass on & of beat; ensure upper harmony implies tonic on downbeat"
function genSyncopatedBassBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const fifth = root + 7;
  const third = scaleMidi(key, oct, scale, chordDeg + 2);

  // Soft downbeat anchor (keeps tonic clarity) then accented offbeat
  const hits: { time: number; midi: number; vel: number; dur: number }[] = [
    { time: 0,      midi: root,  vel: 55 + rng.int(8),  dur: 0.35 * beatDur }, // beat 1 soft anchor
    { time: 0.5,    midi: root,  vel: 82 + rng.int(12), dur: 0.45 * beatDur }, // & of 1 accent
    { time: 1.5,    midi: fifth, vel: 68 + rng.int(10), dur: 0.40 * beatDur }, // & of 2
    { time: 2,      midi: root,  vel: 52 + rng.int(8),  dur: 0.35 * beatDur }, // beat 3 soft anchor
    { time: 2.5,    midi: fifth, vel: 80 + rng.int(12), dur: 0.45 * beatDur }, // & of 3 accent
    { time: 3.5,    midi: third, vel: 65 + rng.int(10), dur: 0.40 * beatDur }, // & of 4 color
  ];
  for (const h of hits) {
    notes.push({ time: barStart + h.time * beatDur, duration: h.dur, midi: Math.max(0, Math.min(127, h.midi)), velocity: h.vel });
  }
  return notes;
}

function genAlbertiBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const third = scaleMidi(key, oct, scale, chordDeg + 2);
  const fifth = scaleMidi(key, oct, scale, chordDeg + 4);
  const pattern = [root, fifth, third, fifth, root, fifth, third, fifth];
  const eighth = beatDur * 0.5;
  pattern.forEach((midi, i) => {
    const vel = i % 2 === 0 ? 72 + rng.int(12) : 55 + rng.int(10);
    notes.push({ time: barStart + i * eighth, duration: eighth * 0.85, midi: Math.max(0, Math.min(127, midi)), velocity: vel });
  });
  return notes;
}

function genBassBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number, mode: GenMode, scaleType: ScaleType,
  nextChordDeg = chordDeg,
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const root  = scaleMidi(key, oct, scale, chordDeg);
  const fifth = root + 7;
  const third = scaleMidi(key, oct, scale, chordDeg + 2);
  const chromatic = root + (rng.next() > 0.5 ? 1 : -1);
  const nextRoot = scaleMidi(key, oct, scale, nextChordDeg);

  if (scaleType === 'lydian' || scaleType === 'wholeTone') {
    notes.push({ time: barStart, duration: 3.9 * beatDur, midi: root, velocity: 72 });
    return notes;
  }

  if (mode === 'battle') {
    const pattern = [root, root, fifth, root, root, fifth, chromatic, fifth];
    pattern.forEach((midi, i) => {
      notes.push({ time: barStart + i * beatDur * 0.5, duration: beatDur * 0.45, midi: Math.max(0, Math.min(127, midi)), velocity: 85 + rng.int(15) });
    });
  } else if (mode === 'mid' || mode === 'jazzy' || mode === 'funky') {
    const walk = rng.next() > (mode === 'jazzy' ? 0.2 : 0.4);
    if (walk) {
      [root, third, fifth, chromatic].forEach((midi, i) => {
        notes.push({ time: barStart + i * beatDur, duration: beatDur * 0.9, midi: Math.max(0, Math.min(127, midi)), velocity: 78 + rng.int(12) });
      });
    } else {
      [root, rng.next() > 0.6 ? fifth : root, root, fifth].forEach((midi, i) => {
        notes.push({ time: barStart + i * beatDur, duration: beatDur * 0.9, midi, velocity: 80 });
      });
    }
  } else if (mode === 'silly') {
    // Bouncy staccato bass with octave hops
    const pattern = [root, root + 12, fifth, root, root + 12, fifth, third, root];
    pattern.forEach((midi, i) => {
      notes.push({ time: barStart + i * beatDur * 0.5, duration: beatDur * 0.35, midi: Math.max(0, Math.min(127, midi)), velocity: 80 + rng.int(18) });
    });
  } else {
    // Ambient + weird: simple root + occasional fifth pickup
    notes.push({ time: barStart, duration: 3.5 * beatDur, midi: root, velocity: 65 });
    if (rng.next() > 0.55) notes.push({ time: barStart + 3.5 * beatDur, duration: 0.5 * beatDur, midi: fifth, velocity: 58 });
  }

  // Approach-tone pickup: on beat 3.5 or 4, add a stepwise neighbor toward the next bar's root.
  // Only when nextRoot differs from current root and no note already occupies that slot.
  if (nextRoot !== root && rng.next() < 0.40 && notes.length > 0) {
    const lastNote = notes[notes.length - 1];
    const lastNoteEnd = lastNote.time + lastNote.duration;
    const pickupTime = barStart + 3.5 * beatDur;
    if (lastNoteEnd <= pickupTime + 0.01) {
      // Pick the chromatic neighbor one step toward nextRoot
      const approach = nextRoot > root ? root + 1 : root - 1;
      notes.push({ time: pickupTime, duration: beatDur * 0.48, midi: Math.max(0, Math.min(127, approach)), velocity: 62 });
    }
  }

  return notes;
}

function genGlockenspielBar(
  rng: RNG, scale: number[], key: number, oct: number, chordDeg: number,
  beatDur: number, barStart: number, prevDeg: number,
): { notes: NoteEvent[]; lastDeg: number } {
  const notes: NoteEvent[] = [];
  const highOct = oct + 2;
  const numNotes = 1 + rng.int(3);
  let deg = prevDeg;
  let t = barStart;
  const spacing = (4 * beatDur) / (numNotes + 1);
  for (let i = 0; i < numNotes; i++) {
    if (rng.next() < 0.35) { t += spacing; continue; }
    const midi = scaleMidi(key, highOct, scale, deg);
    const dur = beatDur * (0.5 + rng.next() * 0.5);
    notes.push({ time: t + i * spacing, duration: dur * 0.75, midi: Math.max(0, Math.min(127, midi)), velocity: 42 + rng.int(22) });
    deg += rng.next() < 0.65 ? -1 : 1;
    deg = Math.max(-2, Math.min(8, deg));
  }
  return { notes, lastDeg: deg };
}

// ── Drums and sections ────────────────────────────────────────

type SectionType = 'intro' | 'build' | 'verse' | 'chorus' | 'break' | 'outro';

/** The shape of the song, one entry per four-bar phrase. */
function songForm(phrases: number): SectionType[] {
  if (phrases <= 1) return ['chorus'];
  if (phrases === 2) return ['verse', 'chorus'];
  if (phrases === 3) return ['intro', 'chorus', 'outro'];
  if (phrases === 4) return ['intro', 'verse', 'chorus', 'outro'];
  const eight: SectionType[] = ['intro', 'build', 'verse', 'verse', 'chorus', 'chorus', 'break', 'chorus'];
  // Longer songs go round again, without dropping back to a bare intro. Always finish big.
  return Array.from({ length: phrases }, (_, p) => (p === phrases - 1 ? 'chorus' : p >= 8 && p % 8 === 0 ? 'verse' : eight[p % 8]));
}

// Which parts play in each section, and how loud the whole band is.
const LAYERS: Record<SectionType, { pulse2: boolean; noise: boolean; pulse3: boolean; pad: boolean; level: number }> = {
  intro:  { pulse2: false, noise: true,  pulse3: false, pad: true,  level: 0.70 }, // hats only in calm moods
  build:  { pulse2: true,  noise: true,  pulse3: false, pad: false, level: 0.80 },
  verse:  { pulse2: true,  noise: true,  pulse3: false, pad: true,  level: 0.90 },
  chorus: { pulse2: true,  noise: true,  pulse3: true,  pad: true,  level: 1.12 },
  break:  { pulse2: false, noise: false, pulse3: true,  pad: true,  level: 0.60 },
  outro:  { pulse2: false, noise: true,  pulse3: false, pad: true,  level: 0.75 },
};

// Quick moods bring the drums and backing in straight away.
const DRIVING: GenMode[] = ['battle', 'funky', 'silly'];

function drumBar(
  rng: RNG, groove: Groove, barStart: number, beatDur: number,
  opts: { hatsOnly: boolean; fill: boolean; crash: boolean; ghost: number; loose: boolean },
): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const hit = (slot: number, midi: number, velocity: number) =>
    notes.push({ time: barStart + slot * beatDur / 4, duration: midi === 49 ? 0.15 : 0.06, midi, velocity });
  for (let i = 0; i < 16; i++) {
    const filling = opts.fill && i >= 12;
    if (groove.hat[i] !== '.' && !filling && !(opts.loose && i % 4 && rng.next() < 0.15)) hit(i, groove.hat[i] === 'o' ? 46 : 42, (i % 4 === 0 ? 66 : 46) + rng.int(10));
    if (opts.hatsOnly) continue;
    if (groove.kick[i] !== '.') hit(i, 36, groove.kick[i] === 'X' ? 94 + rng.int(10) : 50 + rng.int(10));
    if (i === opts.ghost && !filling && groove.snare[i] === '.') hit(i, 38, 26 + rng.int(8));
    if (filling) hit(i, i < 14 ? 38 : 45, 62 + (i - 12) * 16 + rng.int(8));
    else if (groove.snare[i] !== '.') hit(i, 38, groove.snare[i] === 'X' ? 86 + rng.int(10) : 34 + rng.int(10));
  }
  if (opts.crash) hit(0, 49, 88);
  return notes;
}

// ── Keeping the band out of the tune's way ────────────────────

const pc = (midi: number) => ((midi % 12) + 12) % 12;
/** A semitone apart in any octave: the sound of a wrong note. */
const rubs = (a: number, b: number) => { const d = pc(a - b); return d === 1 || d === 11; };

/** Move a note to the closest pitch whose note name is in `tones`. */
function toTones(midi: number, tones: number[]): number {
  for (let d = 0; d < 7; d++) {
    if (tones.includes(pc(midi - d))) return midi - d;
    if (tones.includes(pc(midi + d))) return midi + d;
  }
  return midi;
}

// ── Main export ───────────────────────────────────────────────

// Enforce monophony: truncate any note that overlaps the next note's start on the same channel
function enforceMonophony(notes: NoteEvent[]): NoteEvent[] {
  const s = [...notes].sort((a, b) => a.time - b.time);
  for (let i = 0; i < s.length - 1; i++) {
    const gap = s[i + 1].time - s[i].time;
    if (gap < s[i].duration) s[i] = { ...s[i], duration: Math.max(0.02, gap - 0.005) };
  }
  return s;
}

export function generate(config: GenConfig): GenResult {
  // High-entropy seed: time + random + key + mode hash
  // If a seed is passed (e.g. from regenChannel), reuse it so structure matches the original song
  const modeHash = config.mode === 'ambient' ? 1 : config.mode === 'mid' ? 2 : config.mode === 'battle' ? 3 : config.mode === 'jazzy' ? 4 : config.mode === 'funky' ? 5 : config.mode === 'silly' ? 6 : 7;
  const seed = config.seed ?? ((Date.now() ^ (config.key * 1337) ^ (Math.random() * 0xFFFF | 0) ^ (modeHash * 999)) >>> 0);
  const rng = new RNG(seed);
  for (let i = 0; i < 6; i++) rng.next(); // neighbouring seeds start alike, so skip ahead

  const DEFAULT_BPM_MAP: Record<GenMode, number> = { ambient: 65, mid: 130, battle: 148, jazzy: 105, funky: 120, silly: 170, weird: 100 };
  const baseBpm = config.bpm ?? DEFAULT_BPM_MAP[config.mode];
  const bpmJitter = (rng.next() - 0.5) * baseBpm * 0.10; // ±5% drift
  const bpm = config.fixedBpm ?? Math.round(baseBpm + bpmJitter);
  const beatDur = 60 / bpm;
  const barDur  = 4 * beatDur;
  const mode = config.mode;

  const WEIRD_SCALES: ScaleType[] = ['pentatonicMajor', 'wholeTone', 'harmonicMinor'];
  const DEFAULT_SCALE: Record<GenMode, ScaleType> = { ambient: 'lydian', mid: 'major', battle: rng.next() < 0.35 ? 'harmonicMinor' : 'minor', jazzy: 'dorian', funky: 'mixolydian', silly: 'major', weird: rng.pick(WEIRD_SCALES) };
  const scaleType: ScaleType = config.scaleType ?? DEFAULT_SCALE[mode];
  const scale = SCALES[scaleType];
  const size = scale.length;
  const key = config.key;

  // Two chord progressions: one for the hook, one for the contrast
  const allProgs = PROGRESSIONS[scaleType];
  const progA = rng.pick(allProgs);
  const progB = rng.pick(allProgs.filter(p => p !== progA));

  const generateNoise = config.generateNoise !== false;
  const sparseness = Math.max(0, Math.min(1, config.sparseness ?? 0));
  const sparse = (id: keyof NonNullable<GenConfig['channelSparseness']>) => Math.max(0, Math.min(1, config.channelSparseness?.[id] ?? 0));

  // ── The plan: sections, then one chord per bar ──────────────
  const totalBars = config.bars;
  const form = songForm(Math.ceil(totalBars / 4));
  const usesB = (p: number) => form.length >= 4 && (p % 8 === 3 || p % 8 === 6) && p !== form.length - 1;
  const chords = Array.from({ length: totalBars }, (_, bar) => (usesB(Math.floor(bar / 4)) ? progB : progA)[bar % 4]);
  // Come home at the end: a leaving chord, then the key chord, which leads back to the top.
  const fifthStep = size === 7 ? 4 : size === 5 ? 3 : 2;
  if (totalBars > 1) chords[totalBars - 2] = fifthStep;
  chords[totalBars - 1] = 0;

  const stepsOf = (deg: number) => [deg, deg + 2, deg + 4].map(s => s % size);
  const pitchOf = (deg: number) => pc(scaleMidi(key, 0, scale, deg));
  /** Note names of the chord under a bar. Jazzy moods add the seventh. */
  const tonesOf = (bar: number) => {
    const d = chords[bar];
    return (mode === 'jazzy' && size === 7 ? [d, d + 2, d + 4, d + 6] : [d, d + 2, d + 4]).map(pitchOf);
  };

  // ── The hook ────────────────────────────────────────────────
  const ideas = makeIdeas(rng, mode, size, config.motifSeed);
  const hatGroove = rng.pick(GROOVES[mode]);
  const verseGroove = rng.pick(GROOVES[mode]);
  const chorusGroove = rng.pick(GROOVES[mode].filter(x => x !== verseGroove));
  const ghost = rng.pick([3, 6, 7, 9, 10, 11, 14]); // this song's own little extra snare tap
  const pulse2Mode = rng.pick(['arp', 'arp', 'arp', 'stab', 'stab', 'sparse']);
  const arpOverride = config.arpStyle && config.arpStyle !== 'auto' ? config.arpStyle : undefined;
  const metricModActive = mode !== 'ambient' && rng.next() < 0.45; // chorus hats go double time
  const chorusDouble = rng.next() < 0.6; // chorus: sparkle doubles the tune an octave up

  // Ambient songs in dark-sounding settings sit an octave lower or higher
  const octAdj = mode === 'ambient' ? (scaleType === 'lydian' || scaleType === 'wholeTone' ? 1 : scaleType === 'minor' ? -1 : 0) : 0;
  const melodyOct = config.octave + octAdj + ((config.bpm ?? bpm) > 130 ? 1 : 0);
  const accompOct = config.octave - 1;
  const bassOct   = config.octave - 3;
  const padOct    = config.octave - 2;

  // Everything above (chords, hook, structure) belongs to the seed. A new take only re-rolls the playing.
  if (config.take) rng.branch(config.take);
  const band = new RNG(Math.floor(rng.next() * 0xFFFFFFFF)); // backing has its own dice

  // ── Writing the tune ────────────────────────────────────────
  const lead: NoteEvent[] = [];
  const leadByBar: NoteEvent[][] = [];
  const top = size + 1;
  const gate = mode === 'ambient' ? 0.97 : mode === 'jazzy' ? 0.90 : mode === 'funky' || mode === 'silly' ? 0.72 : 0.85;
  // Sleepy settings leave some of the little in-between notes out
  const thin = Math.max(0, sparseness - 0.2) * 0.8;

  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    const phrase = Math.floor(bar / 4), pos = bar % 4;
    const contrast = usesB(phrase);
    const idea = contrast ? ideas.b : ideas.a;
    const final = bar === totalBars - 1;
    const allowed = stepsOf(chords[bar]);
    const lo = contrast ? 2 : 0;

    let written: TuneNote[];
    if (pos < 3 && !final) {
      written = idea[pos === 1 ? 1 : 0].map(n => ({ ...n }));
      // Answering phrases repeat the idea a third higher, so returns don't wear thin
      if (pos === 2 && phrase % 2 === 1) written.forEach(n => { n.step = Math.min(top, n.step + 2); });
      // In a new take, the third bar may turn its tail around
      if (pos === 2 && written.length > 2 && rng.next() < 0.5) {
        const last = written[written.length - 1];
        last.step = Math.max(lo, Math.min(top, last.step + (rng.next() < 0.5 ? 2 : -2)));
      }
    } else {
      // Odd phrases ask (stop away from home), even phrases answer (stop on home)
      const asks = phrase % 2 === 0 && phrase !== form.length - 1;
      const from = idea[0][0].step;
      const wanted = asks ? chords[bar] + 2 : chords[bar];
      const target = nearest(from, [wanted % size], size, lo, top);
      written = final ? [{ slot: 0, len: 10, step: nearest(from, [0], size, 0, top) }] : landing(rng, mode, from, target).map(n => ({ ...n, step: Math.max(0, Math.min(top, n.step)) }));
    }

    const notes: NoteEvent[] = [];
    for (let i = 0; i < written.length; i++) {
      const n = written[i];
      // Notes on the beat and long notes must belong to the chord
      const strong = n.slot % 8 === 0 || n.len >= 4;
      let step = strong ? nearest(n.step, allowed, size, lo, top) : n.step;
      if (!strong && i > 0 && pos < 3 && rng.next() < thin) continue;
      let midi = scaleMidi(key, melodyOct, scale, step);
      if (mode === 'silly' && pos === 2 && i === written.length - 1 && rng.next() < 0.5) midi += 12; // boing
      const time = barStart + n.slot * beatDur / 4;
      const length = n.len * beatDur / 4;
      const velocity = (n.slot % 8 === 0 ? 96 : n.slot % 4 === 0 ? 86 : 74) + rng.int(9);
      // Spooky leans on the note above and sinks; silly slides up into it
      if (mode === 'weird' && !final && n.len >= 6 && rng.next() < 0.3) {
        notes.push({ time, duration: beatDur * 0.5, midi: midi + 1, velocity: velocity - 8 });
        notes.push({ time: time + beatDur * 0.5, duration: length * gate - beatDur * 0.5, midi, velocity });
        continue;
      }
      if (mode === 'silly' && n.len >= 2 && n.slot > 0 && rng.next() < 0.12) {
        notes.push({ time: time - beatDur / 8, duration: beatDur / 9, midi: midi - 1, velocity: velocity - 20 });
      }
      notes.push({ time, duration: length * gate, midi, velocity });
    }
    // One short pick-up into the next phrase, never near the ending
    if (pos === 3 && bar < totalBars - 4 && mode !== 'ambient' && rng.next() < 0.45) {
      const next = usesB(phrase + 1) ? ideas.b : ideas.a;
      notes.push({ time: barStart + 3.5 * beatDur, duration: beatDur * 0.4, midi: scaleMidi(key, melodyOct, scale, Math.max(0, next[0][0].step - 1)), velocity: 70 });
    }
    leadByBar.push(notes);
    lead.push(...notes);
  }

  // ── The band ────────────────────────────────────────────────
  const pulse2: NoteEvent[] = [], wave: NoteEvent[] = [], noise: NoteEvent[] = [];
  const pulse3: NoteEvent[] = [], pad: NoteEvent[] = [];
  const extra1: NoteEvent[] = [], extra2: NoteEvent[] = [], extra3: NoteEvent[] = [];

  /** Put every backing note on a chord tone. Passing notes may stay if they are off the beat and short. */
  const inChord = (notes: NoteEvent[], bar: number, passing = false): NoteEvent[] => {
    const tones = tonesOf(bar);
    return notes.map(n => {
      const beat = (n.time - bar * barDur) / beatDur;
      const free = passing && n.duration <= beatDur && Math.abs(beat / 2 - Math.round(beat / 2)) > 0.1;
      return free ? n : { ...n, midi: toTones(n.midi, tones) };
    });
  };

  let playing = { pulse2: true, pulse3: true, pad: true, noise: true };
  let prevBass = -1;
  for (let bar = 0; bar < totalBars; bar++) {
    const barStart = bar * barDur;
    const phrase = Math.floor(bar / 4), pos = bar % 4;
    const section = form[phrase];
    const layer = LAYERS[section];
    const final = bar === totalBars - 1;
    const chord = chords[bar];
    const driving = DRIVING.includes(mode);
    const tail = (notes: NoteEvent[]) => (final ? notes.filter(n => n.time < barStart + beatDur - 0.01) : notes);

    // Each phrase, a thinned-out channel may sit out
    if (pos === 0) {
      const stays = (s: number) => s < 1 && band.next() >= s * 0.65;
      playing = { pulse2: stays(sparse('pulse2')), pulse3: stays(sparse('pulse3')), pad: stays(sparse('pad')), noise: sparse('noise') < 1 };
    }

    if (playing.pulse2 && (layer.pulse2 || driving)) {
      const answering = pos === 3 && !final && !arpOverride;
      let notes: NoteEvent[] = [];
      if (answering) {
        // Call and response: the lead holds its landing, the backing answers
        const figure = band.pick([[4, 2, 0], [0, 2, 4], [2, 4, 7], [7, 4, 2]]);
        notes = figure.map((d, i) => ({ time: barStart + (2.5 + i * 0.5) * beatDur, duration: beatDur * 0.4, midi: scaleMidi(key, accompOct, scale, chord + d), velocity: 70 }));
      } else if (arpOverride || pulse2Mode === 'arp') {
        notes = genArpBar(band, scale, key, accompOct, chord, beatDur, barStart, mode, arpOverride);
        if (section === 'verse' || section === 'build') notes = notes.filter((_, i) => i % 2 === 0);
      } else if (pulse2Mode === 'stab' || pos % 2 === 0) {
        notes = genChordStabBar(band, scale, key, accompOct, chord, beatDur, barStart);
      }
      pulse2.push(...tail(inChord(notes, bar)).map(n => ({ ...n, velocity: n.velocity - 6 })));
    }

    // Bass
    if (sparse('wave') < 1) {
      const nextChord = chords[(bar + 1) % totalBars];
      const style = config.channelStyles?.wave && config.channelStyles.wave !== 'auto' ? config.channelStyles.wave
        : section === 'intro' || section === 'break' ? 'pedal'
        : section === 'chorus' && (mode === 'jazzy' || mode === 'mid') ? 'walking'
        : mode === 'funky' ? 'synco'
        : 'root';
      let notes: NoteEvent[];
      if (final) notes = [{ time: barStart, duration: beatDur * 2.6, midi: scaleMidi(key, bassOct, scale, 0), velocity: 88 }];
      else if (style === 'synco' || style === 'syncopated') notes = genSyncopatedBassBar(band, scale, key, bassOct, chord, beatDur, barStart);
      else if (style === 'pedal') notes = [{ time: barStart, duration: 3.6 * beatDur, midi: scaleMidi(key, bassOct, scale, chord), velocity: 74 }];
      else if (style === 'alberti') notes = genAlbertiBar(band, scale, key, bassOct, chord, beatDur, barStart);
      else if (style === 'waltz') notes = genWaltzBassBar(band, scale, key, bassOct, chord, beatDur, barStart);
      else if (style === 'walking') notes = genWalkingBassBar(band, scale, key, bassOct, chord, nextChord, beatDur, barStart);
      else if (style === 'march') notes = genMarchBassBar(band, scale, key, bassOct, chord, beatDur, barStart);
      else notes = genBassBar(band, scale, key, bassOct, chord, beatDur, barStart, mode, scaleType, nextChord);
      notes = inChord(notes, bar, true);
      // Avoid a big jump between bars
      if (notes.length && prevBass >= 0 && notes[0].midi - prevBass > 7) notes = notes.map(n => ({ ...n, midi: n.midi - 12 < 24 ? n.midi : n.midi - 12 }));
      if (notes.length) prevBass = notes[0].midi;
      wave.push(...notes);
    }

    // Drums: hats only to open, full groove later, a fill before each new section
    if (generateNoise && playing.noise && layer.noise) {
      const newSection = pos === 3 && form[phrase + 1] !== undefined && form[phrase + 1] !== section;
      const base = section === 'chorus' ? chorusGroove : section === 'intro' && !driving ? hatGroove : verseGroove;
      const groove = section === 'chorus' && metricModActive && !['ambient', 'weird'].includes(mode) ? { ...base, hat: 'x.x.x.x.x.x.x.x.' } : base;
      const opts = { hatsOnly: section === 'intro' && !driving, fill: (newSection || (pos === 3 && phrase % 2 === 1)) && mode !== 'ambient' && mode !== 'weird' && !final, crash: pos === 0 && section === 'chorus', ghost: mode === 'ambient' || mode === 'weird' ? -1 : ghost, loose: mode === 'jazzy' };
      if (final) {
        // Land with the band, then a little pull back to the start
        noise.push({ time: barStart, duration: 0.1, midi: 36, velocity: 100 }, { time: barStart, duration: 0.15, midi: 49, velocity: 82 });
        if (mode !== 'ambient' && mode !== 'weird') for (const b of [3.5, 3.75]) noise.push({ time: barStart + b * beatDur, duration: 0.05, midi: 38, velocity: 46 + b * 8 });
      } else noise.push(...drumBar(band, groove, barStart, beatDur, opts));
    }

    // Sparkle: doubles the tune in the chorus, otherwise a quiet arpeggio
    const style3 = config.channelStyles?.pulse3;
    if (playing.pulse3 && layer.pulse3 && !final) {
      const double = style3 === 'melody' || (style3 !== 'arp' && chorusDouble && section === 'chorus');
      if (double) {
        pulse3.push(...leadByBar[bar].map(n => ({ ...n, midi: n.midi + 12 > 100 ? n.midi : n.midi + 12, velocity: n.velocity - 32 })));
      } else {
        const arp = genArpBar(band, scale, key, config.octave, chord, beatDur, barStart, mode, arpOverride);
        pulse3.push(...inChord(arp, bar).map(n => ({ ...n, velocity: n.velocity - 22 })));
      }
    }

    // Pad
    if (playing.pad && (layer.pad || (mode === 'ambient' && section !== 'build'))) {
      const notes = inChord(genPadBar(band, scale, key, padOct, chord, beatDur, barStart, scaleType), bar);
      pad.push(...notes.map(n => ({ ...n, velocity: n.velocity - 6 })));
    }
  }

  // Extra channels — generate based on assigned role
  if (config.extraChannelRoles) {
    const extraArrays = { extra1, extra2, extra3 };
    for (const extId of ['extra1', 'extra2', 'extra3'] as const) {
      const role = config.extraChannelRoles[extId];
      if (!role || role === 'off') continue;
      const extraSparse = config.channelSparseness?.[extId] ?? 0.3;
      for (let bar = 0; bar < totalBars; bar++) {
        // Respect sparseness — skip bar probabilistically
        if (rng.next() < extraSparse) continue;
        const chord = chords[bar], barStart = bar * barDur;
        let notes: NoteEvent[] = [];
        if (role === 'bell') notes = genGlockenspielBar(rng, scale, key, melodyOct - 1, chord, beatDur, barStart, chord + 4).notes;
        else if (role === 'arp') notes = genArpBar(rng, scale, key, accompOct, chord, beatDur, barStart, mode, 'up').filter((_, i) => i % 2 === 0);
        else if (role === 'pad') notes = genPadBar(rng, scale, key, padOct, chord, beatDur, barStart, scaleType);
        else if (role === 'bass') notes = genBassBar(rng, scale, key, bassOct, chord, beatDur, barStart, mode, scaleType);
        else if (role === 'strum') notes = genChordStabBar(rng, scale, key, accompOct, chord, beatDur, barStart);
        extraArrays[extId].push(...inChord(notes, bar).map(n => ({ ...n, velocity: n.velocity - 8 })));
      }
    }
  }

  // ── Finishing ───────────────────────────────────────────────
  const duration0 = totalBars * barDur;
  /** Jazzy songs swing: everything on an off-beat eighth arrives late, the same for every player. */
  const swing = (t: number) => {
    if (mode !== 'jazzy') return t;
    const eighths = t / (beatDur / 2);
    return Math.abs(eighths - Math.round(eighths)) < 0.05 && Math.round(eighths) % 2 === 1 ? t + beatDur * 0.14 : t;
  };
  // Loudness by section, so the chorus really is bigger than the intro
  const finish = (notes: NoteEvent[]): NoteEvent[] => notes
    .filter(n => n.time >= -1e-6 && n.time < duration0 - 0.01)
    .map(n => {
      const level = LAYERS[form[Math.min(form.length - 1, Math.floor(n.time / barDur / 4 + 1e-6))]].level;
      const time = swing(Math.max(0, n.time));
      return { time, midi: Math.max(0, Math.min(127, n.midi)), velocity: Math.max(16, Math.min(120, Math.round(n.velocity * level))), duration: Math.max(0.02, Math.min(n.duration, duration0 - time)) };
    })
    .sort((a, b) => a.time - b.time);

  const tune = enforceMonophony(finish(lead));
  // The tune wins: any backing note a semitone from it steps aside.
  const makeRoom = (notes: NoteEvent[]): NoteEvent[] => {
    const out: NoteEvent[] = [];
    for (const n of notes) {
      const over = tune.filter(m => m.time < n.time + n.duration - 0.01 && m.time + m.duration > n.time + 0.01);
      if (!over.some(m => rubs(m.midi, n.midi))) { out.push(n); continue; }
      const bar = Math.min(totalBars - 1, Math.floor(n.time / barDur + 1e-6));
      const other = tonesOf(bar).map(t => toTones(n.midi, [t])).find(m => !over.some(x => rubs(x.midi, m)));
      if (other !== undefined) out.push({ ...n, midi: other });
    }
    return out;
  };

  // Lead may be switched off, but the band is written around it either way
  const leadSparse = sparse('pulse1');
  const leadGate = new RNG(seed ^ 0x2545F491);
  const audible: boolean[] = form.map(() => leadGate.next() > leadSparse * 0.7);
  const pulse1 = leadSparse >= 1 ? [] : tune.filter(n => audible[Math.min(form.length - 1, Math.floor(n.time / barDur / 4 + 1e-6))]);

  // Motif intervals for the inspector (degree offsets between consecutive notes)
  const hook = ideas.a[0].slice(0, 8);
  const motifIntervals = hook.map((n, i) => (i === 0 ? n.step : n.step - hook[i - 1].step));

  let channels: Record<ChannelId, NoteEvent[]> = {
    pulse1,
    pulse2: makeRoom(finish(pulse2)),
    wave:   makeRoom(finish(wave)),
    noise:  finish(noise),
    pulse3: enforceMonophony(makeRoom(finish(pulse3))),
    pad:    mode === 'weird' ? finish(pad) : makeRoom(finish(pad)), // spooky keeps its rubbing chords
    extra1: makeRoom(finish(extra1)), extra2: makeRoom(finish(extra2)), extra3: makeRoom(finish(extra3)),
  };
  let duration = duration0;
  if (config.wreck) channels = wreck(channels, Math.min(MAX_WRECK, config.wreck), seed, bpm, duration);
  if (config.dropBeat) ({ parts: channels, duration } = dropBeats(channels, bpm, duration));
  return {
    channels, duration, bpm, seed, motifIntervals, metricMod: metricModActive, scaleType,
  };
}
