import { describe, expect, it } from 'vitest';
import { buildChipFont, chipPresetIndex } from '../src/sf2/ChipFont';
import { SF2Sampler } from '../src/sf2/SF2Sampler';

const started = performance.now();
const font = buildChipFont();
const buildMs = performance.now() - started;
const join = (f: typeof font) => {
  const last = f.sampleHeaders[f.sampleHeaders.length - 1];
  const all = new Int16Array(last.end);
  f.sampleHeaders.forEach((h, i) => {
    const sound = f.renderSample!(i);
    expect(sound.length, h.name).toBe(h.end - h.start);
    all.set(sound, h.start);
  });
  return all;
};
const pcm = join(font);
// findZone is pure lookup, so it can run without an audio device.
const findZone = SF2Sampler.prototype.findZone.bind(null as never);

describe('built-in chip sounds', () => {
  it('starts at once and stays small', () => {
    expect(buildMs).toBeLessThan(100);
    expect(pcm.byteLength).toBeLessThan(24 * 1024 * 1024);
  });

  it('has a playable, audible sample for every note of every sound', () => {
    for (const p of font.presets) {
      for (let midi = 0; midi < 128; midi++) {
        const z = findZone(font, p.index, midi, 100);
        expect(z, `${p.name} note ${midi}`).not.toBeNull();
        const h = font.sampleHeaders[z!.sampleIndex];
        let peak = 0;
        for (let i = h.start; i < h.start + 2000; i++) peak = Math.max(peak, Math.abs(pcm[i]));
        expect(peak, `${p.name} note ${midi}`).toBeGreaterThan(1000);
      }
    }
  });

  it('loops without a click', () => {
    for (const p of font.presets.filter(x => x.bank !== 128)) {
      const z = findZone(font, p.index, 57, 100)!;
      if (!z.loopMode) continue;
      // The sample after the loop end must continue where the loop start does.
      let biggestStep = 0;
      for (let i = z.loopStart + 1; i < z.loopEnd; i++) biggestStep = Math.max(biggestStep, Math.abs(pcm[i] - pcm[i - 1]));
      expect(Math.abs(pcm[z.loopStart] - pcm[z.loopEnd - 1]), p.name).toBeLessThanOrEqual(biggestStep * 1.1 + 2);
    }
  });

  it('is the same on every build', () => {
    expect(Buffer.from(join(buildChipFont()).buffer).equals(Buffer.from(pcm.buffer))).toBe(true);
  }, 60000);

  it('finds drums and melodic sounds by program', () => {
    expect(font.presets[chipPresetIndex(font, 0, true)].name).toBe('8-bit Kit');
    expect(font.presets[chipPresetIndex(font, 80)].name).toBe('Square Lead');
  });
});
