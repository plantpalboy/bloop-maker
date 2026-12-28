// The song shelf: every song you make is remembered on this device as a small
// recipe, so a good one is never lost to the next click.

export interface ShelfSong { code: string; title: string; vibe?: string; starred: boolean; }

const STORE_KEY = 'bloopShelf';
const MAX_RECENT = 12;
const MAX_STARRED = 60;

export class Shelf {
  private songs: ShelfSong[] = [];

  constructor(private store: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const saved: unknown = JSON.parse(store.getItem(STORE_KEY) ?? '[]');
      if (Array.isArray(saved)) {
        this.songs = saved
          .filter(s => s && typeof s.code === 'string' && typeof s.title === 'string')
          .map(s => ({ code: s.code, title: s.title, vibe: typeof s.vibe === 'string' ? s.vibe : undefined, starred: s.starred === true }));
      }
    } catch { /* unreadable shelf: start fresh */ }
  }

  /** Kept songs first, then recent ones, newest first. */
  list(): ShelfSong[] { return [...this.songs.filter(s => s.starred), ...this.songs.filter(s => !s.starred)]; }

  has(code: string): boolean { return this.songs.some(s => s.code === code); }
  isStarred(code: string): boolean { return this.songs.some(s => s.code === code && s.starred); }

  add(song: Omit<ShelfSong, 'starred'>): void {
    if (this.has(song.code)) return;
    this.songs.unshift({ ...song, starred: false });
    let recent = 0;
    this.songs = this.songs.filter(s => s.starred || ++recent <= MAX_RECENT);
    this.save();
  }

  /** Returns the new state, or null when the shelf is full. */
  toggleStar(song: Omit<ShelfSong, 'starred'>): boolean | null {
    this.add(song);
    const found = this.songs.find(s => s.code === song.code)!;
    if (!found.starred && this.songs.filter(s => s.starred).length >= MAX_STARRED) return null;
    found.starred = !found.starred;
    this.save();
    return found.starred;
  }

  rename(oldCode: string, code: string, title: string): void {
    const found = this.songs.find(s => s.code === oldCode);
    if (!found) return;
    found.code = code; found.title = title;
    this.save();
  }

  remove(code: string): void {
    this.songs = this.songs.filter(s => s.code !== code);
    this.save();
  }

  private save(): void {
    try { this.store.setItem(STORE_KEY, JSON.stringify(this.songs)); } catch { /* storage full or blocked: keep it for this visit */ }
  }
}
