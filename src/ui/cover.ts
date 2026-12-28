// The tape cover. Every song tears its own mood picture and draws four ink
// creatures. Nothing here is random: each tear, tooth and hole is a note.

import type { ChannelId, NoteEvent } from '../types';
import { INK } from './vibes';

export interface CoverSong {
  title: string;
  facts: string;       // key and speed, printed small
  seed: number;
  icon: string[];      // 10 by 10 pixel art
  parts: Record<ChannelId, { notes: NoteEvent[] }>;
  duration: number;
  bpm: number;
}

// Two-ink print colours: paper, ink, and the two colours that slip apart.
const PRINTS = [
  ['#e9e0c8', '#24201f', '#e0452f', '#16807f'],
  ['#14121c', '#f1ead8', '#ff5a7a', '#3fd9c8'],
  ['#ffd640', '#221a35', '#ff3d7f', '#1b74e4'],
  ['#d9ecd0', '#1c2b26', '#ff6a2b', '#5b3fd6'],
  ['#2a1846', '#ffeecb', '#ff9430', '#4fc3ff'],
  ['#f7c9d4', '#2b1230', '#d6204e', '#0f8a63'],
];

const byTime = (a: NoteEvent, b: NoteEvent) => a.time - b.time;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The picture in one flat colour, or in its own colours. */
function stamp(icon: string[], colour?: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 10;
  const g = c.getContext('2d')!;
  icon.forEach((row, y) => [...row].forEach((v, x) => {
    if (v === '.') return;
    g.fillStyle = colour ?? INK[v] ?? '#fff';
    g.fillRect(x, y, 1, 1);
  }));
  return c;
}

/** The mood picture, pulled apart row by row by the tune. `until` is how much of the song has played. */
function tornPicture(g: CanvasRenderingContext2D, song: CoverSong, x: number, y: number, size: number, until: number, print: string[]) {
  const lead = [...song.parts.pulse1.notes].sort(byTime), bass = [...song.parts.wave.notes].sort(byTime);
  const plain = stamp(song.icon), warm = stamp(song.icon, print[2]), cold = stamp(song.icon, print[3]);
  const middle = lead.reduce((s, n) => s + n.midi, 0) / (lead.length || 1);
  const rows = Math.min(100, Math.round(size / 2)), rowH = size / rows;
  let li = 0, bi = 0;
  g.imageSmoothingEnabled = false;
  for (let r = 0; r < rows; r++) {
    const t = (r / rows) * song.duration;
    while (li + 1 < lead.length && lead[li + 1].time <= t) li++;
    while (bi + 1 < bass.length && bass[bi + 1].time <= t) bi++;
    const n = lead[li], b = bass[bi];
    let tear = 0, slip = 0;
    if (n && t <= until) {
      const leap = li ? n.midi - lead[li - 1].midi : 0;
      tear = clamp((n.midi - middle) * 0.006 + leap * 0.012, -0.16, 0.16) * size * (0.5 + n.velocity / 160);
      slip = b ? ((((n.midi - b.midi) % 12) + 12) % 12 - 5.5) * 0.007 * size : 0;
    }
    const sy = (r / rows) * 10, sh = 10 / rows, top = y + r * rowH;
    const row = (img: HTMLCanvasElement, dx: number) => g.drawImage(img, 0, sy, 10, sh, x + dx, top, size, rowH + 0.5);
    if (slip) { g.globalAlpha = 0.8; row(warm, tear - slip); row(cold, tear + slip); g.globalAlpha = 1; }
    row(plain, tear);
  }
  // Snares punch pieces out of it.
  g.fillStyle = print[0];
  for (const d of song.parts.noise.notes) {
    if (d.time > until || d.midi !== 38 || d.velocity < 60) continue;
    const beat = Math.round(d.time / (60 / song.bpm));
    g.fillRect(x + ((beat * 7) % 23) / 23 * size, y + (d.time / song.duration) * size, size * (0.06 + d.velocity / 1600), Math.max(1, rowH * 0.8));
  }
}

/** One ink creature per four-bar phrase: leaps turn the pen, long notes curl, the bass grows teeth, kicks punch rings. */
function inkWalk(g: CanvasRenderingContext2D, song: CoverSong, box: { x: number; y: number; w: number; h: number }, print: string[]) {
  const beat = 60 / song.bpm, phrase = beat * 16;
  const lead = [...song.parts.pulse1.notes].sort(byTime), bass = [...song.parts.wave.notes].sort(byTime), kicks = song.parts.noise.notes.filter(n => n.midi === 36);
  const all = [...new Set(lead.map(n => Math.floor(n.time / phrase + 1e-6)))];
  const shown = all.length <= 4 ? all : [0, 1, 2, 3].map(i => all[Math.round(i * (all.length - 1) / 3)]);
  const w = box.w / Math.max(1, shown.length);
  shown.forEach((p, slot) => {
    const notes = lead.filter(n => Math.floor(n.time / phrase + 1e-6) === p);
    let x = 0, y = 0, angle = -0.3;
    const path: { x: number; y: number }[] = [{ x, y }], teeth: { x: number; y: number; a: number; len: number }[] = [], rings: { x: number; y: number }[] = [];
    notes.forEach((n, i) => {
      const leap = i ? n.midi - notes[i - 1].midi : 0, beats = n.duration / beat;
      if (i) angle += clamp(leap, -12, 12) * Math.PI / 27 + (leap === 0 ? 0.7 : 0);
      const under = bass.filter(b => b.time <= n.time + 1e-3).at(-1);
      if (under) teeth.push({ x, y, a: angle + Math.PI / 2, len: 6 + (((n.midi - under.midi) % 12 + 12) % 12) * 1.6 });
      if (kicks.some(k => k.time >= n.time - 1e-3 && k.time < n.time + n.duration)) rings.push({ x, y });
      if (beats >= 1.25) {
        const r = 7 + Math.min(4, beats) * 5, dir = n.midi % 2 ? 1 : -1, from = angle - dir * Math.PI / 2;
        const cx = x + Math.cos(angle + dir * Math.PI / 2) * r, cy = y + Math.sin(angle + dir * Math.PI / 2) * r;
        for (let k = 1; k <= 20; k++) path.push({ x: cx + Math.cos(from + dir * k / 20 * Math.PI * 1.6) * r, y: cy + Math.sin(from + dir * k / 20 * Math.PI * 1.6) * r });
        ({ x, y } = path[path.length - 1]);
        angle += dir * Math.PI * 1.6;
      }
      x += Math.cos(angle) * (12 + beats * 24);
      y += Math.sin(angle) * (12 + beats * 24);
      path.push({ x, y });
    });
    const xs = path.map(q => q.x), ys = path.map(q => q.y);
    const minX = Math.min(...xs), minY = Math.min(...ys), wide = Math.max(1, Math.max(...xs) - minX), high = Math.max(1, Math.max(...ys) - minY);
    const k = Math.min((w - 36) / wide, (box.h - 24) / high);
    const ox = box.x + slot * w + (w - wide * k) / 2 - minX * k, oy = box.y + (box.h - high * k) / 2 - minY * k;
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = print[3]; g.lineWidth = 2;
    for (const t of teeth) { g.beginPath(); g.moveTo(t.x * k + ox, t.y * k + oy); g.lineTo(t.x * k + ox + Math.cos(t.a) * t.len, t.y * k + oy + Math.sin(t.a) * t.len); g.stroke(); }
    g.strokeStyle = print[1]; g.lineWidth = 5;
    g.beginPath(); path.forEach((q, i) => (i ? g.lineTo(q.x * k + ox, q.y * k + oy) : g.moveTo(q.x * k + ox, q.y * k + oy))); g.stroke();
    g.strokeStyle = print[2]; g.lineWidth = 3;
    for (const r of rings) { g.beginPath(); g.arc(r.x * k + ox, r.y * k + oy, 8, 0, Math.PI * 2); g.stroke(); }
  });
}

const printFor = (song: CoverSong) => PRINTS[(Math.imul(song.seed, 0x9E3779B1) >>> 16) % PRINTS.length];

/** The small live one next to the song. */
export function drawThumb(canvas: HTMLCanvasElement, song: CoverSong, until: number) {
  const size = canvas.clientWidth;
  if (!size) return;
  const sharp = window.devicePixelRatio || 1, print = printFor(song);
  canvas.width = canvas.height = Math.round(size * sharp);
  const g = canvas.getContext('2d')!;
  g.scale(sharp, sharp);
  g.fillStyle = print[0]; g.fillRect(0, 0, size, size);
  tornPicture(g, song, size * 0.14, size * 0.14, size * 0.72, until, print);
}

/** The full cover, 1000 by 1000. */
export function drawCover(canvas: HTMLCanvasElement, song: CoverSong) {
  const g = canvas.getContext('2d')!, print = printFor(song);
  canvas.width = canvas.height = 1000;
  g.fillStyle = print[0]; g.fillRect(0, 0, 1000, 1000);
  tornPicture(g, song, 270, 56, 460, Infinity, print);
  inkWalk(g, song, { x: 40, y: 540, w: 920, h: 210 }, print);

  // The title, as large as fits, on one or two lines.
  g.fillStyle = print[1]; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const words = song.title.split(' ');
  let best = { size: 0, lines: [song.title] };
  for (let cut = words.length; cut > 0; cut--) {
    const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')].filter(Boolean);
    g.font = "100px 'Fredoka One', sans-serif";
    const size = Math.min(lines.length === 1 ? 110 : 76, 90000 / Math.max(...lines.map(l => g.measureText(l).width)));
    if (size > best.size + (lines.length === 1 ? 0 : 12)) best = { size, lines };
  }
  g.font = `${best.size}px 'Fredoka One', sans-serif`;
  best.lines.forEach((line, i) => g.fillText(line, 500, (best.lines.length === 1 ? 880 : 838) + i * best.size * 1.08));

  g.font = "700 22px 'Nunito Variable', sans-serif";
  g.textAlign = 'left'; g.fillText(song.facts, 40, 968);
  g.textAlign = 'right'; g.fillText('drawn by its own notes', 960, 968);
}
