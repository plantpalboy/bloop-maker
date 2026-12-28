// Mistakes on purpose. The song rules work hard to keep everything polite; these
// run last and undo some of that. They only depend on the seed, so a wrecked song
// is still the same wrecked song when somebody opens your link.

import { CHANNELS, type ChannelId, type NoteEvent } from '../types';

type Parts = Record<ChannelId, NoteEvent[]>;

export const MAX_WRECK = 3;
const HATS = new Set([42, 44, 46]);

function dice(seed: number) {
  let s = (seed ^ 0x5bd1e995) >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 0x100000000; };
}

/** Sour notes, late hands, missing hats and a stuck record. Level 1 to 3. */
export function wreck(parts: Parts, level: number, seed: number, bpm: number, duration: number): Parts {
  const roll = dice(seed);
  const beat = 60 / bpm, bar = beat * 4;
  const clamp = (n: NoteEvent): NoteEvent => {
    const time = Math.max(0, Math.min(duration - 0.02, n.time));
    return { ...n, time, duration: Math.min(n.duration, duration - time), midi: Math.max(0, Math.min(127, n.midi)) };
  };

  // Bars where the record sticks: the first half beat plays over and over.
  const bars = Math.floor(duration / bar);
  const stuck = new Set<number>();
  for (let b = 3; b < bars; b++) if (roll() < 0.05 * level) stuck.add(b);

  const out = {} as Parts;
  for (const id of CHANNELS) {
    const drums = id === 'noise';
    const notes: NoteEvent[] = [];
    for (const n of parts[id] ?? []) {
      if (stuck.has(Math.floor(n.time / bar + 1e-6))) continue;
      if (drums && HATS.has(n.midi) && roll() < 0.12 * level) continue;
      const sour = !drums && id !== 'wave' && id !== 'pad' && roll() < 0.07 * level;
      const late = roll() < 0.15 * level ? roll() * 0.03 * level : 0;
      notes.push(clamp({ ...n, midi: n.midi + (sour ? (roll() < 0.5 ? 1 : -1) : 0), time: n.time + late }));
    }
    for (const b of stuck) {
      const from = b * bar;
      const bit = (parts[id] ?? []).filter(n => n.time >= from - 1e-6 && n.time < from + beat / 2 - 1e-6);
      for (let i = 0; i < 8; i++) for (const n of bit) notes.push(clamp({ ...n, time: n.time + i * beat / 2, duration: Math.min(n.duration, beat * 0.45) }));
    }
    out[id] = notes.sort((a, b) => a.time - b.time);
  }
  // Never resolve: the tune stops one step above home.
  const last = out.pulse1[out.pulse1.length - 1];
  if (last) last.midi = Math.min(127, last.midi + 2);
  return out;
}

/** Every fourth bar loses its last beat, for everyone, so the song keeps tripping forward. */
export function dropBeats(parts: Parts, bpm: number, duration: number): { parts: Parts; duration: number } {
  const beat = 60 / bpm, lap = beat * 16, kept = beat * 15;
  const squeeze = (t: number) => { const laps = Math.floor(t / lap + 1e-9); return laps * kept + Math.min(kept, t - laps * lap); };
  const out = {} as Parts;
  for (const id of CHANNELS) {
    out[id] = (parts[id] ?? []).filter(n => (n.time + 1e-6) % lap < kept - 1e-6).map(n => {
      const time = squeeze(n.time);
      return { ...n, time, duration: Math.max(0.01, squeeze(Math.min(duration, n.time + n.duration)) - time) };
    });
  }
  return { parts: out, duration: squeeze(duration) };
}

/** How many bars were written for a song of this length. */
export function writtenBars(duration: number, bpm: number, dropped: boolean): number {
  const beats = duration * bpm / 60;
  if (!dropped) return Math.max(1, Math.ceil(beats / 4 - 0.01));
  const laps = Math.floor(beats / 15 + 1e-6);
  return Math.max(1, laps * 4 + Math.ceil((beats - laps * 15) / 4 - 0.01));
}
