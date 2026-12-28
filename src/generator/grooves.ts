// Drum patterns, written out so they can be read. 16 slots per bar.
// Kick and snare: X = hit, o = soft ghost hit. Hats: x = closed, o = open.

import type { GenMode } from './MelodyGenerator';

export interface Groove { kick: string; snare: string; hat: string; }

const g = (kick: string, snare: string, hat: string): Groove => ({ kick, snare, hat });

export const GROOVES: Record<GenMode, Groove[]> = {
  mid: [
    g('X.......X.......', '....X.......X...', 'x.x.x.x.x.x.x.x.'),
    g('X.......X.X.....', '....X.......X...', 'x...x...x...x.x.'),
    g('X.....X.X.......', '....X.......X..o', 'x.x.x.x.x.x.x.o.'),
    g('X...X...X...X...', '....X.......X...', '..x...x...x...x.'),
    g('X......XX.......', '....X..o....X...', 'x.xxx.x.x.xxx.x.'),
  ],
  battle: [
    g('X.......X.X.....', '....X.......X...', 'x.x.x.x.x.x.x.x.'),
    g('X.XXX.XXX.XXX.XX', '....X.......X...', 'x.x.x.x.x.x.x.x.'), // gallop
    g('X.....X...X.....', '....X.......X...', 'xxxxxxxxxxxxxxxx'),
    g('X...X...X...X...', '....X.......X..X', '..o...o...o...o.'),
    g('X.X.......XX....', '....X..o.o..X...', 'x.x.x.x.x.x.x.x.'),
  ],
  jazzy: [
    g('X.....o.X.....o.', '...X..X...X..X..', 'x.x.x.x.x.x.x.x.'), // bossa
    g('X.......X.......', '....X.......X...', 'x...x.x.x...x.x.'), // swing ride
    g('X.........X.....', '....X..o....X...', 'x.x.x.x.x.x.x.o.'),
    g('X......o..X.....', '....X.......X.o.', 'x..xx..xx..xx..x'),
  ],
  funky: [
    g('X.X.......X.....', '....X..o.o..X...', 'xxxxxxxxxxxxxxox'),
    g('X......X..XX....', '....X.......X..o', 'x.xxx.xxx.xxx.xx'),
    g('X..X....X.X..X..', '....X..o....X...', 'x.x.x.o.x.x.x.o.'),
    g('X.....X..X......', '....X.......X.oo', 'xx.xxx.xxx.xxx.x'),
  ],
  silly: [
    g('X...X...X...X...', '..X...X...X...X.', 'x.x.x.x.x.x.x.x.'), // oom-pah
    g('X.......X.......', '....X.......X.XX', 'xxxxxxxxxxxxxxxx'),
    g('X..X..X.X..X..X.', '....X.......X...', '..o...o...o...o.'),
    g('X.....X.....X...', '...X.....X...X.X', 'x..x..x..x..x.x.'),
  ],
  ambient: [
    g('................', '................', 'x.......x.......'),
    g('o...............', '................', '....x.......x...'),
    g('................', '................', 'x...x...x...x...'),
  ],
  weird: [
    g('X..o............', '................', '..........x.....'),
    g('X.........o.....', '................', '....x.........x.'),
    g('o..o............', '........o.......', 'x.....x.....x...'),
  ],
};
