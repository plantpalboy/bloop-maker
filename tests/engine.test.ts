import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Scheduler } from '../src/engine/Scheduler';
import { generate, type GenConfig } from '../src/generator/MelodyGenerator';
import { writtenBars } from '../src/generator/accidents';
import { JINGLES, makeJingle } from '../src/generator/jingles';
import { decodeRecipe, encodeRecipe, type Recipe } from '../src/share/recipe';
import { crc32, makeZip } from '../src/share/zip';
import { encodeWav, normalizingGain } from '../src/midi/WavExporter';
import { VIBES } from '../src/ui/vibes';
import { Shelf } from '../src/ui/shelf';
import { CHANNELS, type AppState, type NoteEvent } from '../src/types';

const config: GenConfig & { seed: number } = {
  mode: 'mid', key: 2, octave: 4, bars: 16, bpm: 120, scaleType: 'major', generateNoise: true, sparseness: 0.2, seed: 12345,
};

function stateWith(notes: Partial<Record<string, NoteEvent[]>>, duration: number, bpm = 120): AppState {
  const channels = {} as AppState['channels'];
  for (const id of CHANNELS) channels[id] = { id, notes: notes[id] ?? [], presetIndex: 0, muted: false };
  return { channels, duration, bpm, isPlaying: false, sf2: null, inputType: 'none', assignmentMode: 'auto' };
}

describe('playback', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function play(state: AppState, seconds: number, loop: boolean, tickLag = 0) {
    const ctx = { currentTime: 0, resume: async () => {} };
    const played: { at: number; midi: number }[] = [];
    const sampler = { playNote: (_p: number, midi: number, _v: number, at: number) => played.push({ at, midi }), stopAll: () => {} };
    const s = new Scheduler(ctx as never, sampler as never);
    s.loop = loop;
    await s.start(state);
    for (let t = 0; t < seconds; t += 0.05) { ctx.currentTime = t + 0.05 + tickLag; vi.advanceTimersByTime(50); }
    s.stop();
    return played;
  }

  it('plays the first beat of every loop, on time', async () => {
    const state = stateWith({ pulse1: [{ time: 0, duration: 0.2, midi: 60, velocity: 90 }] }, 2);
    const times = (await play(state, 7, true, 0.013)).map(p => p.at);
    expect(times.length).toBe(4);
    times.forEach((t, i) => expect(t).toBeCloseTo(i * 2, 5));
  });

  it('plays every note once even when they are out of order', async () => {
    const hats = [0, 1, 0.5, 1.5, 0.25].map(time => ({ time, duration: 0.05, midi: 42, velocity: 60 }));
    const played = await play(stateWith({ noise: hats }, 2), 3, false);
    expect(played.map(p => p.at).sort()).toEqual([0, 0.25, 0.5, 1, 1.5]);
  });

  it('plays the same number of notes on each pass of a real song', async () => {
    const song = generate({ ...config, bars: 4 });
    const total = CHANNELS.reduce((n, id) => n + new Set(song.channels[id].map(x => `${x.time.toFixed(4)}:${x.midi}`)).size, 0);
    const played = await play(stateWith(song.channels, song.duration, song.bpm), song.duration * 2 - 0.6, true);
    expect(played.length).toBe(total * 2);
  });
});

describe('song maker', () => {
  it('makes the same song from the same recipe', () => {
    expect(generate(config)).toEqual(generate(config));
  });

  it('a new take changes the notes but keeps tempo, length and seed', () => {
    const a = generate(config), b = generate({ ...config, take: 1 }), c = generate({ ...config, take: 2 });
    expect(b.channels.pulse1).not.toEqual(a.channels.pulse1);
    expect(c.channels.pulse1).not.toEqual(b.channels.pulse1);
    expect([b.bpm, b.duration, b.seed]).toEqual([a.bpm, a.duration, a.seed]);
  });

  it('adds bars at exactly the tempo asked for', () => {
    for (let seed = 1; seed < 40; seed++) expect(generate({ ...config, seed, bars: 8, fixedBpm: 117 }).bpm).toBe(117);
  });

  it('writes jingles in the key and scale of the song', () => {
    for (const { kind } of JINGLES) {
      const j = makeJingle(kind, 2, 'major');
      const dMajor = [2, 4, 6, 7, 9, 11, 1];
      for (const n of j.notes) expect(dMajor).toContain(n.note.midi % 12);
      expect(j.duration).toBeLessThan(3);
    }
  });
});

describe('song codes', () => {
  const recipe: Recipe = {
    title: 'Wobbly Bloop Café', vibe: 'town', sounds: { pulse1: 80, noise: 0 },
    config: { ...config, take: 3, arpStyle: 'waltz', motifSeed: [0, 4, 2], channelSparseness: { pad: 1 }, channelStyles: { wave: 'walking', pulse3: 'auto' }, extraChannelRoles: { extra1: 'bell' } },
  };

  it('brings back exactly the same song, from a code or a link', () => {
    const code = encodeRecipe(recipe);
    for (const text of [code, `https://example.com/app/#song=${code}`, `  ${code}\n`]) {
      const back = decodeRecipe(text)!;
      expect(back.title).toBe(recipe.title);
      expect(back.sounds).toEqual(recipe.sounds);
      expect(generate(back.config)).toEqual(generate(recipe.config));
    }
  });

  it('refuses junk and tames hostile values', () => {
    const forge = (o: unknown) => 'BLOOP1.' + Buffer.from(JSON.stringify(o)).toString('base64url');
    for (const bad of ['', 'hello', 'BLOOP1.', 'BLOOP1.!!!', 'BLOOP1.abcd', forge(null), forge([]), forge({ s: 1 }), forge({ s: 1, m: 'evil', k: 0, b: 8 }), 'BLOOP1.' + 'A'.repeat(9000)]) {
      expect(decodeRecipe(bad), bad.slice(0, 30)).toBeNull();
    }
    const r = decodeRecipe(forge({ s: 5, m: 'mid', k: 99, b: 1e9, p: -4, c: 'constructor', q: 7, a: '<img>', h: ['x', 99], t: 'x'.repeat(500), i: { pulse1: 1e9, __proto__: { a: 1 } } }))!;
    expect(r.config.bars).toBe(128);
    expect(r.config.key).toBe(11);
    expect(r.config.bpm).toBe(40);
    expect(r.config.scaleType).toBeUndefined();
    expect(r.config.arpStyle).toBe('auto');
    expect(r.config.sparseness).toBe(1);
    expect(r.title.length).toBe(60);
    expect(r.sounds).toEqual({ pulse1: 127 });
    expect(() => generate(r.config)).not.toThrow();
  });
});

describe('files', () => {
  it('writes a WAV whose sizes add up, with loop points covering the whole file', () => {
    const left = Float32Array.from({ length: 100 }, (_, i) => Math.sin(i) * 0.5);
    const wav = encodeWav({ left, right: left, sampleRate: 44100, loop: true }, normalizingGain({ left, right: left }));
    const v = new DataView(wav.buffer);
    expect(v.getUint32(4, true)).toBe(wav.length - 8);
    expect(v.getUint32(40, true)).toBe(400);
    expect(new TextDecoder().decode(wav.slice(444, 448))).toBe('smpl');
    expect(v.getUint32(444 + 36, true)).toBe(1);
    expect(v.getUint32(444 + 56, true)).toBe(99);
  });

  it('writes a readable zip', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const zip = makeZip([{ name: 'a.txt', data: new TextEncoder().encode('hi') }, { name: 'b.txt', data: new Uint8Array(0) }]);
    const end = new DataView(zip.buffer, zip.length - 22);
    expect(end.getUint32(0, true)).toBe(0x06054b50);
    expect(end.getUint16(10, true)).toBe(2);
    expect(new DataView(zip.buffer).getUint32(end.getUint32(16, true), true)).toBe(0x02014b50);
  });
});

describe('song shelf', () => {
  const memory = (initial?: string) => { let v = initial ?? null; return { getItem: () => v, setItem: (_k: string, x: string) => { v = x; } }; };

  it('keeps starred songs and only the latest others', () => {
    const store = memory();
    const shelf = new Shelf(store);
    shelf.toggleStar({ code: 'keep', title: 'Keeper' });
    for (let i = 0; i < 30; i++) shelf.add({ code: `c${i}`, title: `Song ${i}` });
    const again = new Shelf(store).list();
    expect(again.length).toBe(13);
    expect(again[0].title).toBe('Keeper');
    expect(again[1].title).toBe('Song 29');
  });

  it('survives a broken save', () => {
    for (const junk of ['{', '5', '[null,{"code":1}]']) expect(new Shelf(memory(junk)).list()).toEqual([]);
  });
});

describe('mistakes on purpose', () => {
  const clean = generate(config);

  it('wrecks a song the same way every time, and worse each level', () => {
    const one = generate({ ...config, wreck: 1 }), again = generate({ ...config, wreck: 1 }), three = generate({ ...config, wreck: 3 });
    expect(again.channels).toEqual(one.channels);
    expect(one.channels).not.toEqual(clean.channels);
    expect(one.duration).toBe(clean.duration);
    const untouched = (r: typeof one) => r.channels.pulse1.filter(n => clean.channels.pulse1.some(m => m.time === n.time && m.midi === n.midi)).length;
    expect(untouched(three)).toBeLessThan(untouched(one));
    for (const id of CHANNELS) for (const n of three.channels[id]) {
      expect(n.time).toBeGreaterThanOrEqual(0);
      expect(n.time).toBeLessThan(three.duration);
      expect(n.duration).toBeGreaterThan(0);
    }
  });

  it('drops one beat in every fourth bar', () => {
    const dropped = generate({ ...config, dropBeat: true });
    expect(dropped.duration).toBeCloseTo(clean.duration * 15 / 16, 6);
    for (const id of CHANNELS) for (const n of dropped.channels[id]) expect(n.time).toBeLessThan(dropped.duration);
    expect(writtenBars(dropped.duration, dropped.bpm, true)).toBe(config.bars);
    expect(writtenBars(clean.duration, clean.bpm, false)).toBe(config.bars);
  });

  it('travels inside a song code', () => {
    const broken = { ...config, arpStyle: 'auto', channelStyles: { wave: 'auto', pulse3: 'auto' }, wreck: 2, dropBeat: true };
    const back = decodeRecipe(encodeRecipe({ config: broken, title: 'Broken' }))!;
    expect(back.config.wreck).toBe(2);
    expect(back.config.dropBeat).toBe(true);
    expect(generate(back.config).channels).toEqual(generate(broken).channels);
  });
});

describe('song rules', () => {
  const songs = VIBES.flatMap(v => [11, 222, 3333].map((seed, i) => ({ vibe: v.id, key: i * 5, song: generate({
    mode: v.mode, key: i * 5, octave: 4, bars: 32, bpm: v.bpm, scaleType: v.scales[0], generateNoise: v.drums, sparseness: v.sparseness, arpStyle: 'auto', seed,
  }) })));

  it('ends every song on its home note', () => {
    for (const { song, key } of songs) {
      expect(song.channels.pulse1.at(-1)!.midi % 12).toBe(key);
      expect(song.channels.wave.at(-1)!.midi % 12).toBe(key);
    }
  });

  it('keeps the band a safe distance from the tune, except when it should be spooky', () => {
    for (const { song, vibe } of songs) {
      if (vibe === 'spooky') continue;
      const band = [...song.channels.pulse2, ...song.channels.wave, ...song.channels.pulse3, ...song.channels.pad];
      const sour = song.channels.pulse1.filter(l => band.some(b => b.time <= l.time + 0.01 && b.time + b.duration > l.time + 0.03 && [1, 11].includes(Math.abs(b.midi - l.midi) % 12)));
      expect(sour.length / song.channels.pulse1.length).toBeLessThan(0.02);
    }
  });

  it('keeps every note inside the song', () => {
    for (const { song } of songs) for (const id of CHANNELS) for (const n of song.channels[id]) {
      expect(n.time).toBeGreaterThanOrEqual(0);
      expect(n.time + n.duration).toBeLessThanOrEqual(song.duration + 1e-6);
    }
  });
});
