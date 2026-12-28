import { SF2Sampler } from '../sf2/SF2Sampler';
import { Scheduler } from '../engine/Scheduler';
import type { AppState, SF2ParsedData, ChannelId } from '../types';
import { CHANNELS, DEFAULT_PANS } from '../types';

const SAMPLE_RATE = 44100;
const TAIL_S = 2.5;

export interface RenderOptions {
  state: Pick<AppState, 'channels' | 'duration' | 'bpm'>;
  channelVolumes: Partial<Record<ChannelId, number>>;
  channelPans: Partial<Record<ChannelId, number>>;
  sf2List: SF2ParsedData[];
  channelSF2Idx?: Partial<Record<ChannelId, number>>;
  reverbWet?: number;
  reverbDecay?: number;
  swing?: number;
  /** Volume drawn over time for a channel, or undefined when it has none. */
  automation?: (id: ChannelId) => ((t: number) => number) | undefined;
  /** Render only these channels. */
  only?: ChannelId[];
  /** Cut to the exact song length, with the ringing end carried over into the start. */
  loop?: boolean;
  onProgress?: (fraction: number) => void;
}

export interface Rendered { left: Float32Array; right: Float32Array; sampleRate: number; loop: boolean; }

export async function renderSong(o: RenderOptions): Promise<Rendered> {
  if (o.sf2List.length === 0) throw new Error('No sounds loaded');
  const { state } = o;
  const songFrames = Math.round(state.duration * SAMPLE_RATE);
  // A loop starts with a run-up: the end of the song, played first and then cut
  // off. So the loop's first moments hold the echoes and long notes of its end.
  const longest = CHANNELS.reduce((max, id) => (state.channels[id]?.notes ?? []).reduce((m, n) => Math.max(m, n.duration), max), 0);
  const runUp = o.loop ? Math.round(Math.min(state.duration, longest + TAIL_S + (o.reverbWet ? o.reverbDecay ?? 1.5 : 0)) * SAMPLE_RATE) : 0;
  const start = runUp / SAMPLE_RATE;
  const passStarts = o.loop ? [start - state.duration, start] : [0];
  const frames = o.loop ? runUp + songFrames : Math.ceil((state.duration + TAIL_S) * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, Math.max(1, frames), SAMPLE_RATE);
  const sampler = new SF2Sampler(ctx as unknown as AudioContext, o.sf2List[0]);
  for (const font of o.sf2List.slice(1)) sampler.addSF2(font);

  sampler.setVolume(1);
  for (const id of CHANNELS) {
    sampler.setChannelSF2(id, o.channelSF2Idx?.[id] ?? 0);
    const volume = o.channelVolumes[id] ?? 1;
    sampler.setChannelVolume(id, volume);
    sampler.setChannelPan(id, o.channelPans[id] ?? DEFAULT_PANS[id]);
    const curve = o.automation?.(id);
    if (curve) for (const from of passStarts) sampler.automateChannelVolume(id, t => volume * curve(t), state.duration, from);
  }
  if (o.reverbWet) sampler.setReverbAmount(o.reverbWet, o.reverbDecay);

  const notes: { at: number; play: () => void }[] = [];
  for (const from of passStarts) {
    for (const id of CHANNELS) {
      const ch = state.channels[id];
      if (!ch || ch.muted || (o.only && !o.only.includes(id))) continue;
      for (const n of ch.notes) {
        if (n.time >= state.duration) continue;
        const at = n.time + Scheduler.swingOffset(n.time, id, state.bpm, o.swing ?? 0) + from;
        if (at < 0) continue;
        notes.push({ at, play: () => sampler.playNote(ch.presetIndex, n.midi, n.velocity, at, n.duration, id) });
      }
    }
  }

  // The browser works on every note it knows about, even the silent ones, so a
  // whole song at once takes minutes. Hand the notes over a second at a time.
  notes.sort((a, b) => a.at - b.at);
  let next = 0;
  const playUntil = (t: number) => { while (next < notes.length && notes[next].at < t) notes[next++].play(); };
  const length = frames / SAMPLE_RATE;
  if (typeof ctx.suspend === 'function') {
    playUntil(2);
    for (let t = 1; t < length; t++) {
      void ctx.suspend(t).then(() => {
        playUntil(t + 2);
        o.onProgress?.(0.9 * t / length);
        void ctx.resume();
      });
    }
  } else {
    playUntil(Infinity);
  }
  const buffer = await ctx.startRendering();
  o.onProgress?.(0.9);
    return {
    left: buffer.getChannelData(0).slice(runUp),
    right: buffer.getChannelData(1).slice(runUp),
    sampleRate: SAMPLE_RATE,
    loop: !!o.loop,
  };
}

/** Gain that brings the loudest moment just under full volume. */
export function normalizingGain(r: Pick<Rendered, 'left' | 'right'>, target = 0.89): number {
  let peak = 0;
  for (const side of [r.left, r.right]) for (const v of side) peak = Math.max(peak, Math.abs(v));
  return peak > 0.0001 ? target / peak : 1;
}

/** 16-bit stereo WAV. Loops also carry a "smpl" chunk, which some game engines read as loop points. */
export function encodeWav(r: Rendered, gain = 1): Uint8Array {
  const frames = r.left.length;
  const dataSize = frames * 4;
  const smplSize = r.loop ? 68 : 0;
  const bytes = new Uint8Array(44 + dataSize + smplSize);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  const u32 = (at: number, v: number) => view.setUint32(at, v, true);
  const u16 = (at: number, v: number) => view.setUint16(at, v, true);

  tag(0, 'RIFF'); u32(4, bytes.length - 8); tag(8, 'WAVE');
  tag(12, 'fmt '); u32(16, 16); u16(20, 1); u16(22, 2);
  u32(24, r.sampleRate); u32(28, r.sampleRate * 4); u16(32, 4); u16(34, 16);
  tag(36, 'data'); u32(40, dataSize);

  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (const v of [r.left[i], r.right[i]]) {
      view.setInt16(at, Math.round(Math.max(-1, Math.min(1, v * gain)) * 32767), true);
      at += 2;
    }
  }

  if (r.loop) {
    tag(at, 'smpl'); u32(at + 4, 60);
    u32(at + 16, Math.round(1e9 / r.sampleRate)); // nanoseconds per sample
    u32(at + 20, 60);                             // middle C
    u32(at + 36, 1);                              // one loop
    u32(at + 52, 0);                              // from the first frame
    u32(at + 56, frames - 1);                     // to the last frame
  }
  return bytes;
}
