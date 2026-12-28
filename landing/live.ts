// The mood buttons on the website. They write and play real songs with the same
// code as the app. This part is only fetched when someone presses a button.

import { generate } from '../src/generator/MelodyGenerator';
import { songTitle } from '../src/generator/titles';
import { Scheduler } from '../src/engine/Scheduler';
import { buildChipFont, chipPresetIndex } from '../src/sf2/ChipFont';
import { SF2Sampler } from '../src/sf2/SF2Sampler';
import { decodeRecipe, encodeRecipe } from '../src/share/recipe';
import { CHANNELS, type AppState, type ChannelId, type ChannelState } from '../src/types';
import { drawThumb, type CoverSong } from '../src/ui/cover';
import { drawSongPicture } from '../src/ui/songPicture';
import { findVibe } from '../src/ui/vibes';

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const font = buildChipFont();
let scheduler: Scheduler | null = null;
let sampler: SF2Sampler | null = null;
let song: Pick<AppState, 'channels' | 'duration' | 'bpm'> | null = null;
let at = 0;
let art: CoverSong | null = null;
let beat = -1;

/** Write a new song for a mood and play it. Returns its name and the code that remakes it in the app. */
export function play(ctx: AudioContext, moodId: string, canvas: HTMLCanvasElement, cover: HTMLCanvasElement, onTime: (fraction: number) => void) {
  const mood = findVibe(moodId)!;
  const code = encodeRecipe({
    title: songTitle(), vibe: mood.id, sounds: mood.sounds,
    config: {
      seed: Math.floor(Math.random() * 0xffffffff), mode: mood.mode, key: Math.floor(Math.random() * 12), octave: 4, bars: 32,
      bpm: mood.bpm, scaleType: pick(mood.scales), generateNoise: mood.drums, sparseness: mood.sparseness, arpStyle: 'auto',
      channelSparseness: { pulse1: 0, pulse2: 0, wave: 0, noise: 0, pulse3: 0, pad: 0 },
    },
  });
  // Read the code back, so this is exactly the song the app will make from it.
  const recipe = decodeRecipe(code)!;
  const made = generate(recipe.config);

  const channels = {} as Record<ChannelId, ChannelState>;
  for (const id of CHANNELS) {
    channels[id] = { id, notes: made.channels[id] ?? [], muted: false, presetIndex: chipPresetIndex(font, mood.sounds[id] ?? 80, id === 'noise') };
  }
  song = { channels, duration: made.duration, bpm: made.bpm };
  drawSongPicture(canvas, channels, made.duration);
  art = { title: recipe.title, facts: '', seed: made.seed, icon: mood.icon, parts: channels, duration: made.duration, bpm: made.bpm };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  drawThumb(cover, art, still ? Infinity : 0);
  beat = -1;

  scheduler?.stop();
  if (!sampler) { sampler = new SF2Sampler(ctx, font); sampler.setVolume(0.75); }
  scheduler = new Scheduler(ctx, sampler);
  scheduler.loop = true;
  scheduler.onTimeUpdate = t => {
    at = t;
    onTime(t / made.duration);
    // The notes tear the cover, one beat at a time.
    const now = Math.floor(t * made.bpm / 60);
    if (!still && now !== beat && art) { beat = now; drawThumb(cover, art, t); }
  };
  at = 0;
  resume();
  return { title: recipe.title, code, bpm: made.bpm };
}

export function pause() { scheduler?.stop(); }
export function resume() { if (song) void scheduler?.start(song as AppState, at); }
export function redraw(canvas: HTMLCanvasElement, cover: HTMLCanvasElement) {
  if (song) drawSongPicture(canvas, song.channels, song.duration);
  if (art) drawThumb(cover, art, at || Infinity);
}
