// A song recipe: everything needed to make the same song again, as a short text
// code. No server is involved. The code travels in the link itself (after #song=).
//
// Codes can come from strangers, so decoding checks every field and drops
// anything it does not recognise.

import type { GenConfig } from '../generator/MelodyGenerator';
import { MAX_WRECK } from '../generator/accidents';
import { SCALES } from '../generator/MelodyGenerator';
import { CHANNELS, type ChannelId } from '../types';

export interface Recipe {
  config: GenConfig & { seed: number };
  title: string;
  vibe?: string;
  /** Built-in sound per channel, by program number. */
  sounds?: Partial<Record<ChannelId, number>>;
}

const PREFIX = 'BLOOP1.';
const MODES = ['ambient', 'mid', 'battle', 'jazzy', 'funky', 'silly', 'weird'];
const EXTRAS = ['extra1', 'extra2', 'extra3'] as const;
const WORD = /^[A-Za-z0-9]{1,24}$/;
const MAX_CODE = 4000;

export function encodeRecipe(r: Recipe): string {
  const c = r.config;
  const compact = <T extends object>(o: T | undefined, skip: (v: unknown) => boolean) => {
    const kept = Object.entries(o ?? {}).filter(([, v]) => v !== undefined && !skip(v));
    return kept.length ? Object.fromEntries(kept) : undefined;
  };
  const json = JSON.stringify({
    t: r.title, v: r.vibe, s: c.seed, m: c.mode, k: c.key, o: c.octave, b: c.bars, p: c.bpm,
    c: c.scaleType, d: c.generateNoise === false ? 0 : 1, q: c.sparseness, a: c.arpStyle, n: c.take,
    h: c.motifSeed, w: c.wreck, u: c.dropBeat ? 1 : undefined,
    cs: compact(c.channelSparseness, () => false),
    cy: compact(c.channelStyles, v => v === 'auto'),
    x: compact(c.extraChannelRoles, () => false),
    i: compact(r.sounds, () => false),
  });
  const binary = String.fromCharCode(...new TextEncoder().encode(json));
  return PREFIX + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Accepts a bare code or a whole link. Returns null when it is not a usable song. */
export function decodeRecipe(text: string): Recipe | null {
  const start = text.indexOf(PREFIX);
  if (start < 0) return null;
  const body = text.slice(start + PREFIX.length).match(/^[A-Za-z0-9_-]+/)?.[0];
  if (!body || body.length > MAX_CODE) return null;

  let raw: Record<string, unknown>;
  try {
    const binary = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, ch => ch.charCodeAt(0))));
  } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const number = (v: unknown, lo: number, hi: number): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined;
  const whole = (v: unknown, lo: number, hi: number) => { const n = number(v, lo, hi); return n === undefined ? undefined : Math.round(n); };
  const pickFields = <T>(v: unknown, keys: readonly string[], read: (x: unknown) => T | undefined): Record<string, T> => {
    const out: Record<string, T> = {};
    if (v && typeof v === 'object') for (const k of keys) {
      const got = Object.prototype.hasOwnProperty.call(v, k) ? read((v as Record<string, unknown>)[k]) : undefined;
      if (got !== undefined) out[k] = got;
    }
    return out;
  };
  const word = (v: unknown) => (typeof v === 'string' && WORD.test(v) ? v : undefined);

  const seed = whole(raw.s, 0, 0xffffffff);
  const mode = typeof raw.m === 'string' && MODES.includes(raw.m) ? raw.m : undefined;
  const key = whole(raw.k, 0, 11);
  const bars = whole(raw.b, 4, 128);
  if (seed === undefined || !mode || key === undefined || bars === undefined) return null;

  const styles = pickFields(raw.cy, CHANNELS, word);
  const hook = Array.isArray(raw.h) ? raw.h.slice(0, 8).map(n => whole(n, 0, 6)).filter((n): n is number => n !== undefined) : [];
  const scale = typeof raw.c === 'string' && Object.prototype.hasOwnProperty.call(SCALES, raw.c) ? raw.c : undefined;

  return {
    title: typeof raw.t === 'string' && raw.t.trim() ? raw.t.trim().slice(0, 60) : 'Mystery Bloop',
    vibe: word(raw.v),
    sounds: pickFields(raw.i, CHANNELS, v => whole(v, 0, 127)),
    config: {
      seed, key, bars,
      mode: mode as GenConfig['mode'],
      octave: whole(raw.o, 2, 6) ?? 4,
      bpm: whole(raw.p, 40, 220),
      scaleType: scale as GenConfig['scaleType'],
      generateNoise: raw.d !== 0,
      sparseness: number(raw.q, 0, 1) ?? 0.4,
      arpStyle: word(raw.a) ?? 'auto',
      take: whole(raw.n, 0, 1e6) || undefined,
      wreck: whole(raw.w, 0, MAX_WRECK) || undefined,
      dropBeat: raw.u === 1 || undefined,
      motifSeed: hook.length ? hook : undefined,
      channelSparseness: pickFields(raw.cs, CHANNELS, v => number(v, 0, 1)),
      channelStyles: { wave: 'auto', pulse3: 'auto', ...styles },
      extraChannelRoles: pickFields(raw.x, EXTRAS, word),
    },
  };
}
