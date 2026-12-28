import { CHANNELS, CHANNEL_META, type ChannelId, type ChannelState } from '../types';

/** The whole song at a glance: every instrument in its own colour. */
export function drawSongPicture(canvas: HTMLCanvasElement, channels: Record<ChannelId, Pick<ChannelState, 'notes' | 'muted'>>, duration: number) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W) return; // not on screen
  const sharp = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * sharp);
  canvas.height = Math.round(H * sharp);
  ctx.scale(sharp, sharp);
  if (duration <= 0) return;

  const tuned = CHANNELS.filter(id => id !== 'noise').flatMap(id => channels[id].notes.map(n => n.midi));
  const lo = Math.min(...tuned, 60) - 1, hi = Math.max(...tuned, 72) + 1;
  for (const id of [...CHANNELS].reverse()) {
    ctx.fillStyle = CHANNEL_META[id].color;
    ctx.globalAlpha = channels[id].muted ? 0.12 : id === 'pad' ? 0.45 : 0.9;
    for (const n of channels[id].notes) {
      const x = (n.time / duration) * W;
      if (id === 'noise') ctx.fillRect(x, H - 5, 1.5, 5);
      else ctx.fillRect(x, 4 + (1 - (n.midi - lo) / (hi - lo)) * (H - 18), Math.max(2, (n.duration / duration) * W - 0.5), 4);
    }
  }
}
