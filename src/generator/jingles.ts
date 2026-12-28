// Short game sounds in the same key and scale as the current song, so a coin
// pickup or a game over fits the music it interrupts.

import { SCALES } from './MelodyGenerator';
import type { ChannelId, NoteEvent } from '../types';

export type JingleKind = 'coin' | 'levelup' | 'secret' | 'save' | 'hurt' | 'gameover';

export const JINGLES: { kind: JingleKind; label: string; file: string }[] = [
  { kind: 'coin',     label: 'Coin',      file: 'coin' },
  { kind: 'levelup',  label: 'Level up',  file: 'level-up' },
  { kind: 'secret',   label: 'Secret',    file: 'secret' },
  { kind: 'save',     label: 'Checkpoint', file: 'checkpoint' },
  { kind: 'hurt',     label: 'Ouch',      file: 'ouch' },
  { kind: 'gameover', label: 'Game over', file: 'game-over' },
];

export interface Jingle { notes: { channel: ChannelId; note: NoteEvent }[]; duration: number; }

// [start, length, scale step, loudness]. Step 0 is the key note, 7 is an octave up in a 7-note scale.
type Step = [number, number, number, number];

const LEAD: Record<JingleKind, Step[]> = {
  coin:     [[0, 0.07, 4, 100], [0.07, 0.3, 7, 110]],
  levelup:  [[0, 0.09, 0, 96], [0.09, 0.09, 2, 98], [0.18, 0.09, 4, 102], [0.27, 0.09, 7, 106], [0.4, 0.6, 9, 114]],
  secret:   [[0, 0.1, 6, 84], [0.1, 0.1, 5, 86], [0.2, 0.1, 3, 88], [0.3, 0.1, 1, 90], [0.4, 0.1, 4, 94], [0.5, 0.5, 8, 100]],
  save:     [[0, 0.22, 4, 84], [0.2, 0.22, 2, 80], [0.4, 0.7, 7, 88]],
  hurt:     [[0, 0.06, 3, 112], [0.06, 0.16, -2, 108]],
  gameover: [[0, 0.28, 4, 100], [0.3, 0.28, 3, 94], [0.6, 0.28, 2, 88], [0.9, 1.1, 0, 84]],
};

const CHORD: Partial<Record<JingleKind, Step[]>> = {
  levelup:  [[0.4, 0.6, 0, 76], [0.4, 0.6, 2, 74], [0.4, 0.6, 4, 74]],
  save:     [[0.4, 0.8, 0, 66], [0.4, 0.8, 2, 64]],
  gameover: [[0.9, 1.2, -7, 88], [0.9, 1.2, -5, 66]],
};

export function makeJingle(kind: JingleKind, key: number, scaleType: keyof typeof SCALES): Jingle {
  const scale = SCALES[scaleType];
  // Steps are written for 7-note scales; stretch them so shorter scales keep the same shape.
  const pitch = (step: number, base: number) => {
    const s = Math.round((step * scale.length) / 7);
    const octave = Math.floor(s / scale.length);
    return base + key + 12 * octave + scale[s - octave * scale.length];
  };
  const build = (steps: Step[] | undefined, channel: ChannelId, base: number) =>
    (steps ?? []).map(([time, duration, step, velocity]) => ({ channel, note: { time, duration, midi: pitch(step, base), velocity } }));

  const notes = [...build(LEAD[kind], 'pulse1', 72), ...build(CHORD[kind], 'pulse2', 60)];
  return { notes, duration: Math.max(...notes.map(n => n.note.time + n.note.duration)) + 0.05 };
}
