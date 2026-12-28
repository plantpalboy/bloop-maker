// The tune. A song has one short hook (two bars) that keeps coming back exactly,
// and a second idea for contrast. Phrases are four bars: idea, tail, idea again,
// landing. The landing is held and then the lead takes a breath.
//
// Pitches are counted in scale steps from the key note (0 = home, 2 = third).

import type { GenMode } from './MelodyGenerator';

export interface Dice { next(): number; int(n: number): number; pick<T>(a: T[]): T; }

// One bar, 16 slots: x = new note, - = hold it, . = silence.
const CELLS: Record<GenMode, string[]> = {
  mid: ['x---x-x-x---x-..', 'x--xx---x-x-x---', 'x-x-x---x--xx---', '..x-x-x-x---x---', 'x-----x-x-x-x---', 'x---x---x-xxx---', 'x-xx--x-x---....', 'x--x--x-x---x-x-'],
  battle: ['x-x-x--xx-x-x---', 'x--xx-x-x--xx-x-', 'xxx-x-x-x---x-x-', 'x---x-xxx---x-xx', 'x-x--x--x-x-x-..', 'x--x--x-x-x-x---', 'x-xxx-x-x-xxx-..', '..xxx-x-x---x-x-'],
  jazzy: ['..x-x-x---x-....', 'x-----x-x-x-x---', 'x-x---..x-x-x---', '..x-x---..x-x-x-', 'x---..x-x-x---..', 'x-x-x-----x-x---', '....x-x-x-x-x---', 'x--x----..x-x-x-'],
  funky: ['x..x..x...x.x...', '..xx..x.x...x.x.', 'x.x..x..x.x.....', 'x..xx...x..x..x.', '.x..x.x.x..xx...', 'x...x.xx..x.x...', 'xx..x..x....x.x.', '..x.x..xx.x.....'],
  silly: ['x.x.xxx.x.x.x...', 'xx..xx..x.x.x...', 'x.xxx.x.x...xx..', 'x..xx..xx.x.x...', 'xxx.x...xxx.x...', 'x.x.x.xx..x.x...', 'x...xxxxx...x...', '..xx..xxx.x.x...'],
  ambient: ['x---x---x---x---', 'x-----x-x---x---', 'x---x-x-x---....', 'x-----x---x-x-..', '..x-x---x---x---', 'x---x-----x-x---', 'x--x--x-x-------', 'x-x-x-------x-..'],
  weird: ['x-----..x-x-....', '....x--x--------', 'x--x--x---......', '..x-----x.......', 'x.......xxx-----', 'x---------x-x-..', '......x-x-x-----', 'x--.x--.x-------'],
};

export interface TuneNote { slot: number; len: number; step: number; }

/** Turn a cell into notes. Gaps in the cell stay silent. */
function readCell(cell: string): { slot: number; len: number }[] {
  const out: { slot: number; len: number }[] = [];
  for (let i = 0; i < cell.length; i++) {
    if (cell[i] === 'x') out.push({ slot: i, len: 1 });
    else if (cell[i] === '-' && out.length) out[out.length - 1].len++;
  }
  return out;
}

/** Give each rhythm slot a pitch: mostly steps, and after a jump, step back. */
function shape(dice: Dice, cell: string, from: number, lo: number, hi: number, lean: number): TuneNote[] {
  let step = from, jumped = 0;
  return readCell(cell).map((n, i) => {
    if (i > 0) {
      const r = dice.next();
      let move = r < 0.14 ? 0 : r < 0.80 ? 1 : r < 0.95 ? 2 : 3;
      let dir = dice.next() < 0.5 + lean ? 1 : -1;
      if (jumped) { dir = -jumped; move = 1; }
      if (step + dir * move > hi || step + dir * move < lo) dir = -dir;
      step = Math.max(lo, Math.min(hi, step + dir * move));
      jumped = move >= 3 ? dir : 0;
    }
    return { ...n, step };
  });
}

export interface Ideas {
  a: TuneNote[][]; // the hook: two bars
  b: TuneNote[][]; // the contrast: two bars, sits a little higher
}

/** Invent the hook and its partner. `locked` is a hook the player chose to keep. */
export function makeIdeas(dice: Dice, mode: GenMode, size: number, locked?: number[]): Ideas {
  const cells = CELLS[mode];
  const first = dice.int(cells.length);
  const other = (not: number) => (not + 1 + dice.int(cells.length - 1)) % cells.length;
  const second = other(first);
  const top = size; // one octave above home
  const a0 = shape(dice, cells[first], dice.pick([0, 2, size - 3]), 0, top, 0.2);
  const a1 = shape(dice, cells[second], a0[a0.length - 1].step, 0, top, -0.1);
  if (locked?.length) [a0, a1].forEach(bar => bar.forEach((n, i) => { n.step = locked[i % locked.length] % size; }));
  const third = other(second);
  const b0 = shape(dice, cells[third], dice.pick([2, 3, 4]), 2, top + 1, 0.15);
  const b1 = shape(dice, cells[other(third)], b0[b0.length - 1].step, 2, top + 1, -0.15);
  return { a: [a0, a1], b: [b0, b1] };
}

/** The scale step closest to `step` that is one of the allowed chord steps. */
export function nearest(step: number, allowed: number[], size: number, lo: number, hi: number): number {
  for (let d = 0; d <= size; d++) {
    for (const s of [step - d, step + d]) {
      if (s >= lo && s <= hi && allowed.includes(((s % size) + size) % size)) return s;
    }
  }
  return step;
}

/** The last bar of a phrase: walk into the landing note, hold it, then rest. */
export function landing(dice: Dice, mode: GenMode, from: number, target: number): TuneNote[] {
  const dir = Math.sign(from - target) || 1;
  const slow = mode === 'ambient' || mode === 'weird';
  // Fast moods get three pick-up notes, calm ones a single long arrival.
  const run = slow ? 0 : dice.pick([1, 2, 2, 3]);
  const gap = slow ? 4 : 2;
  const notes: TuneNote[] = [];
  for (let i = 0; i < run; i++) notes.push({ slot: i * gap, len: gap, step: target + dir * (run - i) });
  notes.push({ slot: run * gap, len: (slow ? 12 : 10) - run * gap, step: target });
  return notes;
}
