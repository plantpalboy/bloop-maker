import type { ChannelId, ChannelState, AppState } from '../types';
import { CHANNELS } from '../types';
import { SF2Sampler } from '../sf2/SF2Sampler';

const SCHEDULE_AHEAD_S = 0.5;
// Browsers slow timers to about one tick a second in background tabs, so look further ahead there.
const SCHEDULE_AHEAD_HIDDEN_S = 1.6;
const TICK_INTERVAL_MS = 50;
const NEAR_END_THRESHOLD_S = 4;

export class Scheduler {
  private ctx: AudioContext;
  private sampler: SF2Sampler;
  private timerID: number | null = null;
  private startContextTime = 0;
  private startSongTime = 0;
  private noteScheduled: Set<string> = new Set();
  private channels: Record<ChannelId, ChannelState> = {} as Record<ChannelId, ChannelState>;
  private nearEndFired = false;
  private beatScheduled: Set<string> = new Set();
  private pass = 0; // how many times the loop has wrapped, so each pass schedules its own notes
  bpm = 130;

  // Set before start() to enable swing (0 = off, 0.33 = max triplet swing)
  swingAmount = 0;
  // Metronome click track (synced to song beats)
  metronome = false;

  duration = 0;
  loop = false;
  onTimeUpdate?: (t: number) => void;
  onEnded?: () => void;
  onNearEnd?: () => void;
  onLoop?: () => void;

  constructor(ctx: AudioContext, sampler: SF2Sampler) {
    this.ctx = ctx;
    this.sampler = sampler;
  }

  async start(state: AppState, fromTime = 0): Promise<void> {
    await this.ctx.resume();
    this.channels = state.channels;
    this.duration = state.duration;
    this.bpm = state.bpm;
    this.startContextTime = this.ctx.currentTime;
    this.startSongTime = fromTime;
    this.noteScheduled.clear();
    this.beatScheduled.clear();
    this.nearEndFired = false;
    this.pass = 0;
    this.timerID = window.setInterval(() => this.tick(), TICK_INTERVAL_MS);
    this.tick(); // schedule immediately so notes at time=0 aren't missed
  }

  stop(): void {
    if (this.timerID !== null) { clearInterval(this.timerID); this.timerID = null; }
    this.sampler.stopAll();
  }

  extendDuration(newDuration: number): void {
    this.duration = newDuration;
    this.nearEndFired = false;
  }

  seek(time: number): void {
    this.sampler.stopAll();
    this.startContextTime = this.ctx.currentTime;
    this.startSongTime = time;
    this.noteScheduled.clear();
    this.beatScheduled.clear();
    if (this.duration - time > NEAR_END_THRESHOLD_S) this.nearEndFired = false;
  }

  get currentSongTime(): number {
    if (this.timerID === null) return this.startSongTime;
    return this.startSongTime + (this.ctx.currentTime - this.startContextTime);
  }

  get isRunning(): boolean { return this.timerID !== null; }

  /** How late the playback swing pushes a note. Shared with the WAV renderer. */
  static swingOffset(noteTime: number, chId: ChannelId, bpm: number, amount: number): number {
    if (amount === 0 || chId === 'noise') return 0;
    const beatDur = 60 / bpm;
    const posInBeat = noteTime % beatDur;
    const half = beatDur * 0.5;
    // Off-beat 8th note: within 15% of the half-beat position
    return Math.abs(posInBeat - half) < half * 0.18 ? amount * beatDur : 0;
  }

  private tick(): void {
    let songTime = this.currentSongTime;

    if (songTime >= this.duration) {
      if (!this.loop || this.duration <= 0) {
        this.onTimeUpdate?.(this.duration);
        this.stop(); this.onEnded?.(); return;
      }
      while (songTime >= this.duration) {
        this.startContextTime += this.duration;
        songTime -= this.duration;
        this.pass++;
      }
      // The start of this pass was already scheduled before the wrap; only forget older passes.
      for (const set of [this.noteScheduled, this.beatScheduled]) {
        for (const key of set) if (parseInt(key, 10) < this.pass) set.delete(key);
      }
      this.nearEndFired = false;
      this.onLoop?.();
    }

    this.onTimeUpdate?.(songTime);

    if (!this.nearEndFired && this.duration - songTime < NEAR_END_THRESHOLD_S) {
      this.nearEndFired = true;
      this.onNearEnd?.();
    }

    const hidden = typeof document !== 'undefined' && document.hidden;
    const scheduleUntil = songTime + (hidden ? SCHEDULE_AHEAD_HIDDEN_S : SCHEDULE_AHEAD_S);
    this.scheduleWindow(songTime, scheduleUntil, 0);
    // Reach over the loop point, so the first beat of the next pass is queued in time.
    if (this.loop && this.duration > 0) {
      for (let ahead = 1; scheduleUntil > ahead * this.duration; ahead++) this.scheduleWindow(songTime, scheduleUntil, ahead);
    }
  }

  private scheduleWindow(songTime: number, scheduleUntil: number, ahead: number): void {
    const shift = ahead * this.duration;
    const pass = this.pass + ahead;
    const toContext = (t: number) => this.startContextTime + (t + shift - this.startSongTime);
    const now = this.ctx.currentTime;

    for (const chId of CHANNELS) {
      const ch = this.channels[chId];
      if (!ch || ch.muted) continue;

      // Notes are not guaranteed to be in time order (drums are not), so check them all.
      for (const note of ch.notes) {
        const at = note.time + shift;
        if (at < songTime - 0.1 || at > scheduleUntil || note.time >= this.duration) continue;
        const noteKey = `${pass}:${chId}:${note.time.toFixed(4)}:${note.midi}`;
        if (this.noteScheduled.has(noteKey)) continue;
        this.noteScheduled.add(noteKey);

        const playAt = toContext(note.time + Scheduler.swingOffset(note.time, chId, this.bpm, this.swingAmount));
        // Slightly late is better than missing.
        this.sampler.playNote(ch.presetIndex, note.midi, note.velocity, Math.max(playAt, now), note.duration, chId);
      }
    }

    // Metronome: schedule a click on every beat in the lookahead window. The
    // first beat of each 4/4 bar is accented.
    if (this.metronome) {
      const beatDur = 60 / this.bpm;
      for (let b = Math.max(0, Math.floor((songTime - shift) / beatDur)); b * beatDur + shift <= scheduleUntil; b++) {
        const beatSong = b * beatDur;
        if (beatSong >= this.duration - 0.001) break;
        const key = `${pass}:${b}`;
        if (beatSong + shift < songTime - 0.05 || this.beatScheduled.has(key)) continue;
        this.beatScheduled.add(key);
        Scheduler.click(this.ctx, Math.max(toContext(beatSong), now), b % 4 === 0);
      }
    }
  }

  // Synthesize a short metronome click (a quick filtered blip). Static so the
  // app can reuse it for the pre-record count-in.
  static click(ctx: AudioContext, atTime: number, accent: boolean): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = accent ? 1760 : 1100;
    const peak = accent ? 0.22 : 0.13;
    gain.gain.setValueAtTime(0.0001, atTime);
    gain.gain.exponentialRampToValueAtTime(peak, atTime + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(atTime);
    osc.stop(atTime + 0.06);
  }
}
