// The mood cards on the first screen. Each one is a full set of song settings
// plus a matching set of built-in sounds, so one click gives a finished song.

import type { GenMode, ScaleType } from '../generator/MelodyGenerator';
import type { ChannelId } from '../types';

export type SoundSet = Partial<Record<ChannelId, number>>; // built-in sound by program number

export interface Vibe {
  id: string;
  label: string;
  hint: string;
  mode: GenMode;
  bpm: number;
  scales: ScaleType[]; // one is picked per song
  drums: boolean;
  sparseness: number;
  sounds: SoundSet;
  color: string;
  icon: string[]; // pixel art, one letter per colour in INK
}

export const INK: Record<string, string> = {
  k: '#2b2140', w: '#ffffff', r: '#ff4f6d', o: '#ff9430', y: '#ffd640', g: '#37c871',
  b: '#2f9df4', p: '#7b4dff', n: '#96602f', c: '#9fe4ff', s: '#8d97ab',
};

export const VIBES: Vibe[] = [
  { id: 'town', label: 'Cozy town', hint: 'Warm and friendly', mode: 'mid', bpm: 104, scales: ['major', 'mixolydian', 'pentatonicMajor'], drums: true, sparseness: 0.25, color: '#ffd9a8',
    sounds: { pulse1: 79, pulse2: 24, wave: 33, noise: 8, pulse3: 11, pad: 89 },
    icon: ['....rr....', '...rrrr...', '..rrrrrr..', '.rrrrrrrr.', '..wwwwww..', '..wbwwbw..', '..wwwwww..', '..wwnnww..', '..wwnnww..', 'gggggggggg'] },
  { id: 'adventure', label: 'Adventure', hint: 'Off to explore', mode: 'mid', bpm: 128, scales: ['mixolydian', 'major', 'lydian'], drums: true, sparseness: 0.1, color: '#bdf0c6',
    sounds: { pulse1: 81, pulse2: 80, wave: 38, noise: 0, pulse3: 73, pad: 48 },
    icon: ['...krr....', '...krrrr..', '...krrrrr.', '...krrr...', '...k......', '...k......', '..gkg.....', '.ggggggg..', 'gggggggggg', 'gggggggggg'] },
  { id: 'battle', label: 'Battle', hint: 'Fast and heroic', mode: 'battle', bpm: 168, scales: ['minor', 'dorian'], drums: true, sparseness: 0, color: '#ffb9b9',
    sounds: { pulse1: 80, pulse2: 81, wave: 38, noise: 0, pulse3: 24, pad: 48 },
    icon: ['........ss', '.......sws', '......sws.', '.....sws..', '....sws...', 'n..sws....', '.nsws.....', '..nn......', '.n.nn.....', 'n...n.....'] },
  { id: 'boss', label: 'Boss fight', hint: 'Big trouble', mode: 'battle', bpm: 184, scales: ['harmonicMinor', 'minor'], drums: true, sparseness: 0, color: '#c9a6e8',
    sounds: { pulse1: 81, pulse2: 61, wave: 38, noise: 0, pulse3: 16, pad: 91 },
    icon: ['..wwwwww..', '.wwwwwwww.', 'wwwwwwwwww', 'wkkwwwwkkw', 'wkrwwwwrkw', 'wwwwkkwwww', '.wwwwwwww.', '..wkwwkw..', '..wkwwkw..', '..........'] },
  { id: 'dungeon', label: 'Dungeon', hint: 'Dark and careful', mode: 'mid', bpm: 90, scales: ['dorian', 'harmonicMinor', 'minor'], drums: false, sparseness: 0.3, color: '#b9bfd6',
    sounds: { pulse1: 46, pulse2: 24, wave: 33, noise: 8, pulse3: 98, pad: 91 },
    icon: ['....y.....', '...yoy....', '..yooy....', '..yorooy..', '...yooy...', '...ssss...', '....nn....', '....nn....', '....nn....', '....nn....'] },
  { id: 'saveroom', label: 'Save room', hint: 'Safe and sleepy', mode: 'ambient', bpm: 62, scales: ['lydian', 'major'], drums: false, sparseness: 0.45, color: '#ffc9dc',
    sounds: { pulse1: 11, pulse2: 0, wave: 33, noise: 8, pulse3: 98, pad: 89 },
    icon: ['..........', '.rr...rr..', 'rwrr.rrrr.', 'rrrrrrrrr.', 'rrrrrrrrr.', '.rrrrrrr..', '..rrrrr...', '...rrr....', '....r.....', '..........'] },
  { id: 'shop', label: 'Item shop', hint: 'Bouncy browsing', mode: 'jazzy', bpm: 112, scales: ['mixolydian', 'dorian', 'major'], drums: true, sparseness: 0.2, color: '#fff0a3',
    sounds: { pulse1: 12, pulse2: 24, wave: 33, noise: 8, pulse3: 11, pad: 16 },
    icon: ['...oooo...', '..oyyyyo..', '.oyyooyyo.', '.oyoyyyyo.', '.oyyooyyo.', '.oyyyyoyo.', '.oyyooyyo.', '.oyyyyyyo.', '..oyyyyo..', '...oooo...'] },
  { id: 'spooky', label: 'Spooky', hint: 'Something is here', mode: 'weird', bpm: 78, scales: ['harmonicMinor', 'wholeTone', 'minor'], drums: false, sparseness: 0.4, color: '#b6a8f0',
    sounds: { pulse1: 108, pulse2: 16, wave: 33, noise: 8, pulse3: 98, pad: 91 },
    icon: ['...wwww...', '..wwwwww..', '.wwwwwwww.', '.wkkwwkkw.', '.wkkwwkkw.', '.wwwwwwww.', '.wwwkkwww.', '.wwwwwwww.', '.wwwwwwww.', '.w.ww.ww..'] },
  { id: 'cafe', label: 'Night cafe', hint: 'Smooth and jazzy', mode: 'jazzy', bpm: 88, scales: ['dorian', 'mixolydian'], drums: true, sparseness: 0.35, color: '#e2c3a0',
    sounds: { pulse1: 73, pulse2: 0, wave: 33, noise: 8, pulse3: 12, pad: 89 },
    icon: ['...s..s...', '..s..s....', '...s..s...', '..........', '.wwwwwww..', '.wnnnnnww.', '.wwwwwww.w', '.wwwwwwww.', '..wwwww...', '.sssssss..'] },
  { id: 'funky', label: 'Funky', hint: 'Get up and dance', mode: 'funky', bpm: 118, scales: ['dorian', 'mixolydian'], drums: true, sparseness: 0.15, color: '#ffb8ee',
    sounds: { pulse1: 81, pulse2: 61, wave: 38, noise: 0, pulse3: 46, pad: 16 },
    icon: ['...pppppp.', '...pppppp.', '...p....p.', '...p....p.', '...p....p.', '...p....p.', '.ppp..ppp.', 'pppp.pppp.', 'pppp.pppp.', '.pp...pp..'] },
  { id: 'silly', label: 'Silly', hint: 'Rubber duck energy', mode: 'silly', bpm: 164, scales: ['major', 'lydian', 'pentatonicMajor'], drums: true, sparseness: 0.1, color: '#b5ecff',
    sounds: { pulse1: 12, pulse2: 24, wave: 38, noise: 0, pulse3: 79, pad: 16 },
    icon: ['....yyy...', '...yyyyy..', '...ykyyoo.', '...yyyyooo', '...yyyy...', 'y..yyyyy..', 'yyyyyyyyy.', 'yyyyoyyyy.', '.yyyyyyy..', '..yyyyy...'] },
  { id: 'dreamy', label: 'Dreamy', hint: 'Floating in space', mode: 'ambient', bpm: 70, scales: ['lydian', 'wholeTone', 'pentatonicMajor'], drums: false, sparseness: 0.4, color: '#a9b8ff',
    sounds: { pulse1: 73, pulse2: 46, wave: 33, noise: 8, pulse3: 98, pad: 89 },
    icon: ['...yyy....', '..yyy...w.', '.yyy...www', '.yyy....w.', '.yyy......', '.yyyy.....', '.yyyyy..y.', '..yyyyyyy.', '...yyyyy..', '..........'] },
];

export const SURPRISE_ICON = ['kkkkkkkkkk', 'kwwwwwwwwk', 'kwrrwwrrwk', 'kwrrwwrrwk', 'kwwwrrwwwk', 'kwwwrrwwwk', 'kwrrwwrrwk', 'kwrrwwrrwk', 'kwwwwwwwwk', 'kkkkkkkkkk'];

export function pixelIcon(rows: string[]): string {
  const cells = rows.flatMap((row, y) => [...row].map((c, x) => (INK[c] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${INK[c]}"/>` : ''))).join('');
  return `<svg class="px-icon" viewBox="0 0 10 10" aria-hidden="true" shape-rendering="crispEdges">${cells}</svg>`;
}

export const findVibe = (id: string | undefined): Vibe | undefined => VIBES.find(v => v.id === id);

/** A fitting set of sounds for songs that were not started from a card. */
export function soundsForMode(mode: GenMode): SoundSet {
  const fits = VIBES.filter(v => v.mode === mode);
  const from = fits.length ? fits : VIBES;
  return from[Math.floor(Math.random() * from.length)].sounds;
}
