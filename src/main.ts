import '@fontsource/fredoka-one/latin-400.css';
import '@fontsource-variable/nunito/wght.css';
import './styles.css';
import './ui/screen.css';
import type { AppState, ChannelId, NoteEvent } from './types';
import { CHANNELS, DEFAULT_PANS, CHANNEL_META } from './types';
import { parseSF2 } from './sf2/SF2Parser';
import { SF2Sampler } from './sf2/SF2Sampler';
import { processMIDI } from './midi/MIDIProcessor';
import { buildMIDI, buildSingleChannelMIDI, downloadMIDI } from './midi/MIDIBuilder';
import { encodeWav, normalizingGain, renderSong, type RenderOptions } from './midi/WavExporter';
import { Scheduler } from './engine/Scheduler';
import { generate, type GenConfig, type GenMode, type ScaleType } from './generator/MelodyGenerator';
import { scramble, type ScramblerConfig } from './generator/MIDIScrambler';
import { coinRain, jump, woof } from './ui/fun';
import { MAX_WRECK, writtenBars } from './generator/accidents';
import { JINGLES, makeJingle, type JingleKind } from './generator/jingles';
import { VolumeAutomation } from './VolumeAutomation';
import { buildChipFont, chipPresetIndex, CHIP_FONT_NAME } from './sf2/ChipFont';
import { decodeRecipe, encodeRecipe, type Recipe } from './share/recipe';
import { songTitle } from './generator/titles';
import { drawSongPicture } from './ui/songPicture';
import { drawCover, drawThumb, type CoverSong } from './ui/cover';
import { makeZip } from './share/zip';
import { Shelf } from './ui/shelf';
import { findVibe, pixelIcon, soundsForMode, SURPRISE_ICON, VIBES, type SoundSet, type Vibe } from './ui/vibes';
import {
  IS_DEMO, DEMO_CHANNELS, DEMO_MODES, DEMO_PRESETS_PER_MODE, DEMO_ARP_STYLES,
  DEMO_ARCHETYPES, DEMO_STEER_MODES, DEMO_MAX_BARS, FULL_VERSION_URL,
} from './demo';

const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

function formatPan(v: number): string {
  if (v === 0) return 'C';
  const pct = Math.abs(v);
  return v < 0 ? `${pct}L` : `${pct}R`;
}

interface GenPreset { label: string; mode: GenMode; bpm: number; scale: string; generateNoise: boolean; sparseness?: number; }
const GEN_PRESETS: GenPreset[] = [
  // ── Ambient / Chill ──
  { label: 'Peaceful Walk',        mode: 'ambient', bpm: 72,  scale: 'lydian',           generateNoise: false },
  { label: 'Home Theme',           mode: 'ambient', bpm: 76,  scale: 'major',            generateNoise: false },
  { label: 'Snowy Forest',         mode: 'ambient', bpm: 62,  scale: 'lydian',           generateNoise: false },
  { label: 'Lo-fi Chill',          mode: 'ambient', bpm: 82,  scale: 'mixolydian',       generateNoise: false },
  { label: 'Forest Walk',          mode: 'ambient', bpm: 68,  scale: 'pentatonicMajor',  generateNoise: false },
  { label: 'Dreamscape',           mode: 'ambient', bpm: 60,  scale: 'wholeTone',        generateNoise: false },
  { label: 'Waterfall',            mode: 'ambient', bpm: 70,  scale: 'minor',            generateNoise: false },
  { label: 'Ruins',                mode: 'ambient', bpm: 80,  scale: 'dorian',           generateNoise: false },
  { label: 'Mystery Cave',         mode: 'ambient', bpm: 55,  scale: 'minor',            generateNoise: false },
  { label: 'Starlit Ocean',        mode: 'ambient', bpm: 65,  scale: 'lydian',           generateNoise: false },
  { label: 'Sleepy Village',       mode: 'ambient', bpm: 58,  scale: 'major',            generateNoise: false },
  { label: 'Haunted Library',      mode: 'ambient', bpm: 52,  scale: 'minor',            generateNoise: false },
  { label: 'Cloud Kingdom',        mode: 'ambient', bpm: 72,  scale: 'lydian',           generateNoise: false },
  { label: 'Bamboo Grove',         mode: 'ambient', bpm: 78,  scale: 'pentatonicMajor',  generateNoise: false },
  { label: 'Desert Night',         mode: 'ambient', bpm: 63,  scale: 'pentatonicMinor',  generateNoise: false },
  { label: 'Coral Reef',           mode: 'ambient', bpm: 74,  scale: 'wholeTone',        generateNoise: false },
  { label: 'Ancient Shrine',       mode: 'ambient', bpm: 57,  scale: 'dorian',           generateNoise: false },
  { label: 'Cozy Cabin',           mode: 'ambient', bpm: 67,  scale: 'major',            generateNoise: false },
  { label: 'Twilight Plains',      mode: 'ambient', bpm: 70,  scale: 'mixolydian',       generateNoise: false },
  { label: 'Floating Islands',     mode: 'ambient', bpm: 76,  scale: 'lydian',           generateNoise: false },
  { label: 'Mushroom Forest',      mode: 'ambient', bpm: 84,  scale: 'major',            generateNoise: true  },
  { label: 'Rainy Town',           mode: 'ambient', bpm: 78,  scale: 'dorian',           generateNoise: true  },
  { label: 'Ice Palace',           mode: 'ambient', bpm: 60,  scale: 'minor',            generateNoise: false },
  // ── Mid / Town / Adventure ──
  { label: 'Town Theme',           mode: 'mid',     bpm: 110, scale: 'major',            generateNoise: true  },
  { label: 'Snowy Town',              mode: 'mid',     bpm: 108, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Underground Market',   mode: 'mid',     bpm: 120, scale: 'dorian',           generateNoise: true  },
  { label: 'Adventure',            mode: 'mid',     bpm: 130, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Dungeon Crawl',        mode: 'mid',     bpm: 115, scale: 'dorian',           generateNoise: true  },
  { label: 'Jazz Cafe',            mode: 'mid',     bpm: 105, scale: 'dorian',           generateNoise: true  },
  { label: 'Boss Prelude',         mode: 'mid',     bpm: 140, scale: 'minor',            generateNoise: true  },
  { label: 'Ghost Chase',             mode: 'mid',     bpm: 150, scale: 'minor',            generateNoise: true  },
  { label: 'Bittersweet',          mode: 'mid',     bpm: 95,  scale: 'mixolydian',       generateNoise: false },
  { label: 'Castle Theme',         mode: 'mid',     bpm: 125, scale: 'minor',            generateNoise: true  },
  { label: 'Overworld Map',        mode: 'mid',     bpm: 118, scale: 'major',            generateNoise: true  },
  { label: 'Pirate Cove',          mode: 'mid',     bpm: 138, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Volcano Zone',         mode: 'mid',     bpm: 145, scale: 'minor',            generateNoise: true  },
  { label: 'Sky Temple',           mode: 'mid',     bpm: 112, scale: 'lydian',           generateNoise: true  },
  { label: 'Circus Theme',         mode: 'mid',     bpm: 160, scale: 'major',            generateNoise: true  },
  { label: 'Harbor Town',          mode: 'mid',     bpm: 100, scale: 'major',            generateNoise: true  },
  { label: 'Witch Workshop',       mode: 'mid',     bpm: 122, scale: 'dorian',           generateNoise: true  },
  { label: 'Trading Post',         mode: 'mid',     bpm: 108, scale: 'pentatonicMajor',  generateNoise: true  },
  { label: 'Sewer Level',          mode: 'mid',     bpm: 130, scale: 'pentatonicMinor',  generateNoise: true  },
  { label: 'Miniboss',             mode: 'mid',     bpm: 148, scale: 'minor',            generateNoise: true  },
  { label: 'Tech Lab',             mode: 'mid',     bpm: 135, scale: 'wholeTone',        generateNoise: true  },
  { label: 'Kingdom March',        mode: 'mid',     bpm: 120, scale: 'major',            generateNoise: true  },
  { label: 'Goblin Market',        mode: 'mid',     bpm: 132, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Puzzle Room',          mode: 'mid',     bpm: 96,  scale: 'dorian',           generateNoise: false },
  { label: 'Title Screen',         mode: 'mid',     bpm: 102, scale: 'major',            generateNoise: false },
  { label: 'Credits Roll',         mode: 'mid',     bpm: 88,  scale: 'lydian',           generateNoise: false },
  { label: 'Shop Theme',           mode: 'mid',     bpm: 115, scale: 'major',            generateNoise: true  },
  { label: 'Sad Ending',           mode: 'mid',     bpm: 80,  scale: 'minor',            generateNoise: false },
  // ── Battle / Boss ──
  { label: 'Enemies Ahead',           mode: 'battle',  bpm: 168, scale: 'minor',            generateNoise: true  },
  { label: 'Battle!',              mode: 'battle',  bpm: 183, scale: 'minor',            generateNoise: true  },
  { label: 'Broken Crown',            mode: 'battle',  bpm: 160, scale: 'minor',            generateNoise: true  },
  { label: 'Final Boss',           mode: 'battle',  bpm: 160, scale: 'minor',            generateNoise: true  },
  { label: 'Sky Chase',            mode: 'battle',  bpm: 200, scale: 'pentatonicMinor',  generateNoise: true  },
  { label: 'Last Stand',              mode: 'battle',  bpm: 210, scale: 'minor',            generateNoise: true  },
  { label: 'Panic Attack',         mode: 'battle',  bpm: 188, scale: 'dorian',           generateNoise: true  },
  { label: 'Dragon Boss',          mode: 'battle',  bpm: 175, scale: 'minor',            generateNoise: true  },
  { label: 'Cyber Boss',           mode: 'battle',  bpm: 195, scale: 'wholeTone',        generateNoise: true  },
  { label: 'True Final Boss',      mode: 'battle',  bpm: 220, scale: 'minor',            generateNoise: true  },
  { label: 'Rage Fight',           mode: 'battle',  bpm: 205, scale: 'pentatonicMinor',  generateNoise: true  },
  { label: 'Spear Knight',            mode: 'battle',  bpm: 178, scale: 'dorian',           generateNoise: true  },
  { label: 'Robot Army',           mode: 'battle',  bpm: 192, scale: 'minor',            generateNoise: true  },
  { label: 'Ice Queen',            mode: 'battle',  bpm: 165, scale: 'minor',            generateNoise: true  },
  { label: 'Chaos Theme',          mode: 'battle',  bpm: 215, scale: 'dorian',           generateNoise: true  },
  { label: 'Climax',               mode: 'battle',  bpm: 185, scale: 'lydian',           generateNoise: true  },
  // ── Jazzy ──
  { label: 'Jazz Lounge',          mode: 'jazzy',  bpm: 105, scale: 'dorian',           generateNoise: true  },
  { label: 'Bossa Nova Walk',      mode: 'jazzy',  bpm: 98,  scale: 'mixolydian',       generateNoise: true  },
  { label: 'Cool Cat Cafe',        mode: 'jazzy',  bpm: 112, scale: 'dorian',           generateNoise: true  },
  { label: 'Night Club',           mode: 'jazzy',  bpm: 108, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Uptown Groove',        mode: 'jazzy',  bpm: 118, scale: 'dorian',           generateNoise: true  },
  { label: 'Bebop Alley',          mode: 'jazzy',  bpm: 130, scale: 'dorian',           generateNoise: true  },
  { label: 'Mellow Sax',           mode: 'jazzy',  bpm: 88,  scale: 'dorian',           generateNoise: false },
  { label: 'Late Night Drive',     mode: 'jazzy',  bpm: 92,  scale: 'mixolydian',       generateNoise: false },
  // ── Funky ──
  { label: 'Funky Town',           mode: 'funky',  bpm: 118, scale: 'dorian',           generateNoise: true  },
  { label: 'Groove Machine',       mode: 'funky',  bpm: 125, scale: 'dorian',           generateNoise: true  },
  { label: 'Bass Drop',            mode: 'funky',  bpm: 120, scale: 'dorian',           generateNoise: true  },
  { label: 'Chicken Scratch',      mode: 'funky',  bpm: 130, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Wah Wah World',        mode: 'funky',  bpm: 115, scale: 'dorian',           generateNoise: true  },
  { label: 'Disco Fever',          mode: 'funky',  bpm: 128, scale: 'mixolydian',       generateNoise: true  },
  { label: 'Soul Kitchen',         mode: 'funky',  bpm: 110, scale: 'dorian',           generateNoise: true  },
  // ── Silly ──
  { label: 'Clown Car',            mode: 'silly',  bpm: 175, scale: 'major',            generateNoise: true  },
  { label: 'Rubber Ducky',         mode: 'silly',  bpm: 160, scale: 'lydian',           generateNoise: true  },
  { label: 'Banana Slip',          mode: 'silly',  bpm: 180, scale: 'major',            generateNoise: true  },
  { label: 'Circus Peanuts',       mode: 'silly',  bpm: 190, scale: 'pentatonicMajor',  generateNoise: true  },
  { label: 'Kazoo Hero',           mode: 'silly',  bpm: 165, scale: 'major',            generateNoise: true  },
  { label: 'Silly Walk',           mode: 'silly',  bpm: 170, scale: 'lydian',           generateNoise: false },
  { label: 'Toyland',              mode: 'silly',  bpm: 155, scale: 'major',            generateNoise: true  },
  // ── Weird ──
  { label: 'Haunted Attic',        mode: 'weird',  bpm: 85,  scale: 'wholeTone',        generateNoise: true  },
  { label: 'Glitch City',          mode: 'weird',  bpm: 110, scale: 'wholeTone',        generateNoise: true  },
  { label: 'Liminal Space',        mode: 'weird',  bpm: 72,  scale: 'wholeTone',        generateNoise: false },
  { label: 'Broken Robot',         mode: 'weird',  bpm: 100, scale: 'wholeTone',        generateNoise: true  },
  { label: 'Dream Sequence',       mode: 'weird',  bpm: 80,  scale: 'lydian',           generateNoise: false },
  { label: 'Eldritch Market',      mode: 'weird',  bpm: 95,  scale: 'wholeTone',        generateNoise: true  },
  { label: 'Void Theme',           mode: 'weird',  bpm: 65,  scale: 'wholeTone',        generateNoise: false },
  // ── Game Roles (from role mapping doc) ──
  { label: 'Menu Screen',          mode: 'ambient', bpm: 68,  scale: 'major',            generateNoise: false, sparseness: 0.4 },
  { label: 'Save Room',            mode: 'ambient', bpm: 55,  scale: 'lydian',           generateNoise: false, sparseness: 0.5 },
  { label: 'Game Over',            mode: 'ambient', bpm: 60,  scale: 'minor',            generateNoise: false, sparseness: 0.3 },
  { label: 'Exploration',          mode: 'mid',     bpm: 95,  scale: 'pentatonicMajor',  generateNoise: false, sparseness: 0.2 },
  { label: 'Field Theme',          mode: 'mid',     bpm: 100, scale: 'major',            generateNoise: true,  sparseness: 0.1 },
  { label: 'Dungeon Explore',      mode: 'mid',     bpm: 88,  scale: 'dorian',           generateNoise: false, sparseness: 0.2 },
  { label: 'Boss Intro',           mode: 'battle',  bpm: 145, scale: 'minor',            generateNoise: true,  sparseness: 0   },
  { label: 'Final Confrontation',  mode: 'battle',  bpm: 172, scale: 'minor',            generateNoise: true,  sparseness: 0   },
  { label: 'Eastern Boss',         mode: 'battle',  bpm: 158, scale: 'harmonicMinor',   generateNoise: true,  sparseness: 0   },
  { label: 'Victory Fanfare',      mode: 'mid',     bpm: 140, scale: 'major',            generateNoise: true,  sparseness: 0   },
  { label: 'Cutscene Drama',       mode: 'ambient', bpm: 72,  scale: 'minor',            generateNoise: false, sparseness: 0.3 },
  // ── Quirky nostalgic ──
  { label: 'Quirky Nostalgic',     mode: 'jazzy',   bpm: 92,  scale: 'dorian',           generateNoise: false, sparseness: 0.3 },
  { label: 'Wistful Town',         mode: 'jazzy',   bpm: 84,  scale: 'dorian',           generateNoise: true,  sparseness: 0.25 },
  { label: 'Tense Dungeon',        mode: 'ambient', bpm: 78,  scale: 'harmonicMinor',   generateNoise: false, sparseness: 0.35 },
  { label: 'Bittersweet Journey',  mode: 'mid',     bpm: 108, scale: 'mixolydian',       generateNoise: false, sparseness: 0.2 },
];

interface HistoryEntry {
  channels: Record<ChannelId, NoteEvent[]>;
  duration: number;
  bpm: number;
  song: SongInfo;
  presets: Record<ChannelId, number>;
}

/** What we know about the current song besides its notes. */
interface SongInfo {
  title: string;
  vibe?: string;
  config: (GenConfig & { seed: number }) | null; // null for imported MIDI and old projects
  scale: ScaleType | null;                       // the scale actually used
  sounds?: SoundSet;
  code: string;                                  // share code, '' when it cannot be recreated
  edited: boolean;                               // notes changed by hand since it was made
}

const NO_SONG: SongInfo = { title: '', config: null, scale: null, code: '', edited: false };

type PlayMode = 'loop' | 'once' | 'endless';
type Tweak = 'longer' | 'shorter' | 'fresh' | 'happier' | 'darker' | 'faster' | 'slower' | 'busier' | 'calmer' | 'drums' | 'wreck' | 'dropbeat';

const SCALE_WORDS: Record<ScaleType, string> = {
  major: 'major', minor: 'minor', mixolydian: 'mixolydian', lydian: 'lydian', dorian: 'dorian',
  pentatonicMinor: 'minor pentatonic', pentatonicMajor: 'major pentatonic', wholeTone: 'whole tone', harmonicMinor: 'harmonic minor',
};
// Darkest to brightest, for the "Happier" and "Darker" buttons.
const MOOD_LADDER: ScaleType[] = ['harmonicMinor', 'minor', 'pentatonicMinor', 'dorian', 'mixolydian', 'pentatonicMajor', 'major', 'lydian'];

const ICON = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3h10v10H3z" fill="currentColor"/></svg>',
  back: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h3v12H2zM14 2v12L6 8z" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.4 3.5 14.8l.9-5L.8 6.3l5-.7z" fill="currentColor"/></svg>',
};

interface BloopProject {
  version: number;
  bpm: number;
  duration: number;
  channels: Record<string, NoteEvent[]>;
  channelPresets?: Record<string, number>;
  channelPans?: Record<string, number>;
  channelVolumes?: Record<string, number>;
  channelFonts?: Record<string, string>; // soundfont name per channel
  title?: string;
  code?: string;
}

function makeDefaultState(): AppState {
  const channels = {} as AppState['channels'];
  for (const id of CHANNELS) channels[id] = { id, notes: [], presetIndex: 0, muted: false };
  return { channels, duration: 0, bpm: 130, isPlaying: false, sf2: null, inputType: 'none', assignmentMode: 'auto' };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h * 12) % 12; return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255); };
  return [f(0), f(8), f(4)];
}

// ── ASCII art pools for the visualizer ───────────────────────
const ASCII_POOLS: string[][] = [
  // cats
  ['ฅ^•ﻌ•^ฅ','(^._.^)','=^..^=','(=^･ω･^=)','ฅ(^ω^ฅ)','(=ↀωↀ=)','>^.^<','(^◡^✿)'],
  // dogs & bears
  ['▼・ᴥ・▼','U・ᴥ・U','ʕ•ᴥ•ʔ','ʕ•̫͡•ʕ','ʕ≧ᴥ≦ʔ','(ᵕ◡ᵕ)','ʕっ•ᴥ•ʔっ'],
  // bugs & silly
  ['(ᵒ̤̑ ₀̑ ᵒ̤̑)','(¬‿¬)','(◣_◢)','ε=┌(;￣▽￣)┘','ᕙ(⇀‸↼)ᕗ','(⌐■_■)','ლ(ಠ益ಠლ)'],
  // music
  ['♪(●′▽‵●)♬','(♩‿♪)','(ノ♪)ノ','♬♩♭♪','(◕‿◕)♬','♪♫♬♩'],
  // cute & love (user additions)
  ['(◍•ᴗ•◍)♡','(˘▾˘✿)','(≧◡≦)','(｡♥‿♥｡)','(✿◠‿◠)','(*˘︶˘*)','∩｡•ᵕ•｡∩♡'],
  // hearts & love kaomoji
  ['(◍＞◡＜◍)⋈✧♡','(ღ˘⌣˘)♥','♡(˘⌣˘)♡','٩(*❛⊰❛)～❤','♥‿♥','(灬♥ω♥灬)','ෆ╹.̮╹ෆ'],
  ['(っ˘з(˘⌣˘)','(˵ ͡°͜ʖ ͡°˵)♡','(づ ￣³￣)づ','(∩˃o˂∩)♡','( ♥3♥)','໒(♥◡♥)७~♪'],
  ['(ﾉ◕ヮ◕)ﾉ*❤','(✿´⌣`✿)╯♡','(•ε•)','(˶˘³˘)♡','♡ⓛⓞⓥⓔ♡','꒒০⌵୧♡'],
  // sparkle
  ['✦ ✧ ✦','⋆｡°✩','✨(◕‿◕)✨','☆*:.｡(˘▾˘)','(>^o^)><(^o^<)','(/^-^(^ ^)/'],
];

const VIZ_SCHEMES: { r: number; g: number; b: number }[] = [
  { r:0,   g:200, b:0   }, // green
  { r:200, g:0,   b:255 }, // neon purple
  { r:0,   g:200, b:255 }, // cyan
  { r:255, g:160, b:0   }, // amber
  { r:255, g:50,  b:150 }, // pink
  { r:140, g:200, b:255 }, // ice blue
  { r:255, g:255, b:100 }, // yellow
  { r:-1,  g:-1,  b:-1  }, // rainbow (cycling)
];

// Multi-line ASCII art — rendered as fading background pieces on the canvas
const ASCII_ART_BIG: string[][] = [
  ['   ___', ' __/ _`.  .-"-.',  ' \\_,` | \\-\'  )`-\')', '  "") `"`  \\  ((`"`', '  ___Y  ,   .\'7 /|', '(_,___/...-` (_/_/'],
  [' /\\︵-︵/\\', '|(◉)(◉)|', '\\ ︶V︶ /', '/ ↺↺↺↺ \\', '↺↺↺↺↺|', '\\↺↺↺↺/', '¯¯/\\¯/\\¯'],
  ['  __    __', "o-''))_____\\\\", '  "--__/ * * *)', ' c_c__/-c____/'],
  [' ^..^      /', '/_/\\_____/', '   /\\   /\\', '  /  \\ /  \\'],
  ['  ||  ||', '  \\\\()//', '//(__)\\\\', '  ||    ||'],
  [' /^-----^\\', 'V  o o  V', ' |  Y  |', '  \\ Q /', '  / - \\', ' |    \\'],
  ['       (\\/)','        \\/','  (\\/)  .-.  .-.',"   \\/  ((`-)(-`))","        \\\\    //", ' .="""=._))((_.="""=.'],
  ['        (','         )','        (','   /\\  .-"""-. /\\', '  //\\\\ ,,,  //\\\\', '  |/\\|,;;;;;,|/\\|', ' //\\\\;-"""-;///\\\\'],
  ['    __    __', "  o-''))_____\\\\", '  "--__/ * * *)', '   c_c__/-c____/'],
  [' ,_     _', ' |\\_,-~/', ' / _  _ |  ,--.', '(  @  @ )  / ,-\'', ' \\  _T_/-._( ('],
  ['        ,-._', "    _.-'  '--.", "  .'      _  -`\\_", " / .----.`_.'----'", ' ;/     `', ' /_; '],
];

class App {
  private state: AppState = makeDefaultState();
  private audioCtx: AudioContext | null = null;
  private sampler: SF2Sampler | null = null;
  private scheduler: Scheduler | null = null;
  private metronomeOn = false;
  private currentTime = 0;
  private isDraggingSeek = false;
  private song: SongInfo = NO_SONG;
  private takeCount = 0; // numbers fresh takes for New take, extra bars and endless play
  private midiLoaded = false;
  // ── Live MIDI keyboard input ──────────────────────────────────
  private midiAccess: any = null;
  private midiArmedChannels = new Set<ChannelId>();
  private midiRecording = false;
  private midiActiveNotes = new Map<number, { startTime: number; velocity: number }>();
  private sf2FileName = '';
  private genMode: GenMode = 'mid';
  private currentVibe: Vibe | undefined;
  private view: 'simple' | 'studio' = 'simple';
  private playMode: PlayMode = 'loop';
  private shelf = new Shelf(localStorage);
  private refreshSteer = () => {};

  // Solo
  private soloedChannel: ChannelId | null = null;
  private preSoloMutes: Record<ChannelId, boolean> | null = null;

  // Oscilloscope
  private oscRafId: number | null = null;
  private oscAnalyser: AnalyserNode | null = null;
  private matrixCanvas!: HTMLCanvasElement;
  private matrixRafId: number | null = null;

  // Undo/redo
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private readonly MAX_HISTORY = 25;

  // Piano roll editor
  private editingChannels = new Set<ChannelId>();
  private channelPitchRanges = new Map<ChannelId, { lo: number; hi: number }>();
  // Scroll-wheel zoom per channel: {start, end} in seconds (undefined = full view)
  private pianoRollZoom = new Map<ChannelId, { start: number; end: number }>();

  // Per-channel pan values (-1 left, 0 center, 1 right)
  private channelPanValues: Record<ChannelId, number> = {} as Record<ChannelId, number>;
  // Per-channel sparseness (0 = always plays, 1 = very sparse)
  private channelSparseValues: Partial<Record<ChannelId, number>> = {};
  // Per-channel generation toggle (false = exclude from generation entirely)
  // Per-channel lock (true = Regen skips this channel)
  private channelLocked: Partial<Record<ChannelId, boolean>> = {};
  // Per-channel style preset for generation
  private channelStyle: Partial<Record<ChannelId, string>> = {};
  // Multi-SF2 support
  // The first entry is always the built-in chip font, so there is always sound.
  private loadedSF2s: { name: string; sf2: ReturnType<typeof parseSF2> }[] = [{ name: CHIP_FONT_NAME, sf2: buildChipFont() }];
  private channelSF2Idx: Partial<Record<ChannelId, number>> = {};

  // Energy curve (20 points, 0=silent 1=full)
  private energyCurve: number[] = [];
  // Locked motif (scale degree indices 0-6)
  private lockedMotif: number[] = [];
  // Arp style override ('auto' = random per song)
  private arpStyleOverride = 'auto';
  // When true, Randomize Everything also picks a random archetype + arp style
  private randomizeArchAndArp = false;
  // Steering mode
  private steeringMode: 'bright' | 'focused' | 'cinematic' | 'lush' | 'punchy' | 'lofi' | null = null;
  // Swing toggle state
  private swingActive = false;
  // Last generation metadata for inspector + JSON export
  private lastSeed = 0;
  private activeExtraChannels: Set<ChannelId> = new Set();
  private extraChannelRoles: Partial<Record<ChannelId, string>> = {};
  private bpmLocked = false;
  private currentTheme = 'bloop';
  private volAuto = new VolumeAutomation();
  private vizColorIdx = 0;
  private vizCharPool: string[] = [];
  private lastMotifIntervals: number[] = [];

  // DOM refs
  private root: HTMLElement;
  private canvases:          Record<ChannelId, HTMLCanvasElement>  = {} as any;
  private selects:           Record<ChannelId, HTMLSelectElement>  = {} as any;
  private muteBtns:          Record<ChannelId, HTMLButtonElement>  = {} as any;
  private soloBtns:          Record<ChannelId, HTMLButtonElement>  = {} as any;
  private regenBtns:         Record<ChannelId, HTMLButtonElement>  = {} as any;
  private exportChBtns:      Record<ChannelId, HTMLButtonElement>  = {} as any;
  private editBtns:          Record<ChannelId, HTMLButtonElement>  = {} as any;
  private panValEls:         Record<ChannelId, HTMLElement>      = {} as any;
  private channelVolValues:  Record<ChannelId, number>            = {} as any;
  private noteCountEls:      Record<ChannelId, HTMLElement>        = {} as any;
  private statusEl!:         HTMLElement;
  private statusPanel!:      HTMLElement;
  private progressFill!:     HTMLElement;
  private progressWrap!:     HTMLElement;
  private playBtn!:          HTMLButtonElement;
  private stopBtn!:          HTMLButtonElement;
  private restartBtn!:       HTMLButtonElement;
  private seekSlider!:       HTMLInputElement;
  private timeDisplay!:      HTMLElement;
  private bpmInput!:         HTMLInputElement;
  private downloadBtn!:      HTMLButtonElement;
  private wavBtn!:           HTMLButtonElement;
  private sf2StatusEl!:      HTMLElement;
  private sf2DropZone!:      HTMLElement;
  private midiDropZone!:     HTMLElement;
  private scrambleBtn!:      HTMLButtonElement;
  private midiFileNameEl!:   HTMLElement;
  private sf2RandomBtn!:     HTMLButtonElement;
  private sf2ListEl!:        HTMLElement;
  private oscCanvas!:        HTMLCanvasElement;
  private undoBtn!:          HTMLButtonElement;
  private redoBtn!:          HTMLButtonElement;
  private humanizeBtn!:      HTMLButtonElement;
  private swingSlider!:      HTMLInputElement;
  private reverbWetSlider!:  HTMLInputElement;
  private reverbDecaySlider!: HTMLInputElement;
  private faqModal!:         HTMLElement;
  private aboutModal!:       HTMLElement;
  private projectLoadInput!: HTMLInputElement;
  private bloopBuffer = '';

  constructor(rootEl: HTMLElement) {
    this.root = rootEl;
    for (const id of CHANNELS) { this.channelPanValues[id] = DEFAULT_PANS[id]; this.channelVolValues[id] = 1; }
    this.state.sf2 = this.loadedSF2s[0].sf2;
    this.render();
    this.bindEvents();
    this.bindFriendlyControls();
    this.populateInstrumentSelectors(true);
    this.updateSF2List();
    this.setView(new URLSearchParams(location.search).get('studio') === '1' || localStorage.getItem('bloopView') === 'studio' ? 'studio' : 'simple', false);
    this.setPlayMode('loop');
    this.renderShelf();
    this.updateTransportButtons();
    this.watchCanvases();
    this.startOscIdle();
    this.startMatrixIdle();
    // Restore theme preference ('dark' is a theme now; migrate the legacy bloopDark flag)
    this.vizCharPool = ASCII_POOLS[0].concat(ASCII_POOLS[4]);
    const savedTheme = localStorage.getItem('bloopTheme')
      ?? (localStorage.getItem('bloopDark') === '1' ? 'dark' : 'bloop');
    this.applyTheme(savedTheme, false);
    this.injectSidePanels();
    this.applyDemoLimits();
    this.injectDemoBanner();
    this.openSharedLink();
    window.addEventListener('hashchange', () => this.openSharedLink());
  }

  // Top banner shown only in the demo build: a note plus Buy + Back-to-homepage buttons.
  private injectDemoBanner() {
    if (!IS_DEMO) return;
    const bar = document.createElement('div');
    bar.id = 'demo-banner';
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#ff8a3d;color:#1a1a1a;'
      + 'font:700 12px/1.4 Tahoma,sans-serif;display:flex;align-items:center;gap:8px;padding:6px 10px;'
      + 'box-shadow:0 2px 8px rgba(0,0,0,.3)';
    const btn = 'display:inline-block;padding:4px 12px;border-radius:8px;border:2px solid #1a1a1a;'
      + 'font-weight:800;text-decoration:none;color:#1a1a1a;white-space:nowrap';
    bar.innerHTML =
      `<span style="flex:1;min-width:0"><b>Bloop Maker demo.</b> 4 instruments, no file export.</span>`
      + `<a href="${FULL_VERSION_URL}" target="_blank" rel="noopener" style="${btn}background:#ffe14a">Full version (free)</a>`
      + `<a href="../" style="${btn}background:#36e0c4">Back to homepage</a>`;
    document.body.appendChild(bar);
    document.body.style.paddingTop = '34px';
  }

  // ── Render ────────────────────────────────────────────────────

  private render() {
    this.root.innerHTML = `
      ${this.renderFAQModal()}
      ${this.renderShareModal()}
      ${this.renderCoverModal()}
      <input type="file" id="load-project-input" accept=".bloop" style="display:none">

      <div class="win-titlebar">
        <a class="win-title-text" href="https://bloopmaker.net" target="_blank" rel="noopener" title="Visit bloopmaker.net" style="text-decoration:none">${this.colorTitle('Bloop Maker')}</a>
      </div>

      <nav class="win-menubar" aria-label="Application menu">
        <div class="win-menu-item studio-only" id="menu-file" role="button" aria-haspopup="true" aria-expanded="false" tabindex="0">File
          <div class="win-dropdown">
            <div class="win-dropdown-item" data-action="new-project">New Project</div>
            <div class="win-dropdown-item" data-action="load-project">Open Project...</div>
            <div class="win-dropdown-item" data-action="save-project">Save Project...</div>
            <div class="win-dropdown-sep"></div>
            <div class="win-dropdown-item" data-action="open-code">Open a Song Code...</div>
            <div class="win-dropdown-item" data-action="share">Share This Song...</div>
          </div>
        </div>
        <div class="win-menu-item studio-only" id="menu-generate" role="button" aria-haspopup="true" aria-expanded="false" tabindex="0">Make
          <div class="win-dropdown">
            <div class="win-dropdown-item" data-action="random-preset">Surprise Me</div>
            <div class="win-dropdown-item" data-action="more-bars">Add 16 More Bars</div>
            <div class="win-dropdown-sep"></div>
            <div class="win-dropdown-item" data-action="quick-ambient">Quick Ambient</div>
            <div class="win-dropdown-item" data-action="quick-battle">Quick Battle</div>
            <div class="win-dropdown-item" data-action="quick-town">Quick Town Theme</div>
            <div class="win-dropdown-item" data-action="quick-jazz">Jazz Vibes</div>
            <div class="win-dropdown-item" data-action="quick-dream">Dreamy Whole-Tone</div>
          </div>
        </div>
        <div class="win-menu-item studio-only" id="menu-presets" role="button" aria-haspopup="true" aria-expanded="false" tabindex="0">Presets
          <div class="win-dropdown" id="presets-dropdown">
            ${(IS_DEMO
                ? (DEMO_MODES as GenMode[])
                : (['ambient','mid','battle','jazzy','funky','silly','weird'] as GenMode[])
              ).map(mode => {
              const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1);
              let presets = GEN_PRESETS.map((p, i) => ({ p, i })).filter(x => x.p.mode === mode);
              if (IS_DEMO) presets = presets.slice(0, DEMO_PRESETS_PER_MODE);
              // Flat list: every preset shown directly, tagged with its category (mode) — no submenus.
              return presets.map(({ p, i }) => `<div class="win-dropdown-item" data-preset-idx="${i}"><span class="preset-cat">${modeLabel}</span> ${p.label}</div>`).join('');
            }).join('')}
          </div>
        </div>
        <div class="win-menu-item" id="menu-themes" role="button" aria-haspopup="true" aria-expanded="false" tabindex="0">Themes
          <div class="win-dropdown">
            <div class="win-dropdown-item" data-theme="bloop"><i class="theme-dot" style="background:linear-gradient(120deg,#fff8de 50%,#ff4aa2 50%)"></i>Bloop</div>
            <div class="win-dropdown-item" data-theme="aero"><i class="theme-dot" style="background:linear-gradient(120deg,#e6f4ff 50%,#0063b1 50%)"></i>Aero</div>
            <div class="win-dropdown-item" data-theme="green"><i class="theme-dot" style="background:linear-gradient(120deg,#e8f5e9 50%,#1a8a1a 50%)"></i>Forest</div>
            <div class="win-dropdown-item" data-theme="dark"><i class="theme-dot" style="background:linear-gradient(120deg,#060e26 50%,#2882de 50%)"></i>Dark</div>
            <div class="win-dropdown-item" data-theme="campfire"><i class="theme-dot" style="background:linear-gradient(120deg,#32261c 50%,#e8a838 50%)"></i>Smores</div>
            <div class="win-dropdown-item" data-theme="matrix"><i class="theme-dot" style="background:linear-gradient(120deg,#061208 50%,#00ff66 50%)"></i>Slime</div>
            <div class="win-dropdown-item" data-theme="twilight"><i class="theme-dot" style="background:linear-gradient(120deg,#282440 50%,#bd93f9 50%)"></i>Grape</div>
            <div class="win-dropdown-item" data-theme="arctic"><i class="theme-dot" style="background:linear-gradient(120deg,#2e3440 50%,#88c0d0 50%)"></i>Brrr</div>
            <div class="win-dropdown-item" data-theme="sunset"><i class="theme-dot" style="background:linear-gradient(120deg,#ffebde 50%,#e0563c 50%)"></i>Peachy</div>
            <div class="win-dropdown-item" data-theme="ocean"><i class="theme-dot" style="background:linear-gradient(120deg,#0a2e36 50%,#26c4c4 50%)"></i>Splash</div>
            <div class="win-dropdown-item" data-theme="cyber"><i class="theme-dot" style="background:linear-gradient(120deg,#120820 50%,#ff2eb4 50%)"></i>Zap</div>
            <div class="win-dropdown-item" data-theme="paper"><i class="theme-dot" style="background:linear-gradient(120deg,#f4f2ec 50%,#3a3630 50%)"></i>Doodle</div>
            <div class="win-dropdown-item" data-theme="sakura"><i class="theme-dot" style="background:linear-gradient(120deg,#ffebf4 50%,#e85a96 50%)"></i>Bubblegum</div>
            <div class="win-dropdown-item" data-theme="mint"><i class="theme-dot" style="background:linear-gradient(120deg,#e0f7f0 50%,#12a884 50%)"></i>Sprout</div>
          </div>
        </div>
        <div class="win-menu-item" id="menu-help" role="button" aria-haspopup="true" aria-expanded="false" tabindex="0">Help
          <div class="win-dropdown">
            <div class="win-dropdown-item" data-action="show-faq">How to Use</div>
            <div class="win-dropdown-item" data-action="show-tour">Show Me Around</div>
            <div class="win-dropdown-sep"></div>
            <div class="win-dropdown-item" data-action="show-about">About</div>
            <div class="win-dropdown-item" data-action="visit-site">bloopmaker.net &#8599;</div>
          </div>
        </div>
        <span class="menubar-gap"></span>
        <button class="toolbar-btn" id="undo-btn" disabled title="Undo (Ctrl+Z)">Undo</button>
        <button class="toolbar-btn" id="redo-btn" disabled title="Redo (Ctrl+Y)">Redo</button>
        <div class="view-switch" role="group" aria-label="How much to show">
          <button id="view-simple" title="Just the essentials">Simple</button>
          <button id="view-studio" title="Every control">Studio</button>
        </div>
      </nav>

      <main class="win-body" aria-label="Bloop Maker workspace">

        <!-- Pick a mood -->
        <section class="card home-card" aria-labelledby="home-title">
          <footer class="win-status" id="status-bar" aria-label="Messages">
            <button class="dog-btn" id="dog-btn" aria-label="Pet the dog"><pre class="status-dog" aria-hidden="true">  / \\__
 (    @\\___
 /         O
/   (_____/
/_____/   U</pre></button>
            <div class="status-bubble">
              <div class="win-status-panel" id="status-text" role="status" aria-live="polite" aria-atomic="true">Press a picture to make a song!</div>
            </div>
          </footer>
          <h1 class="sr-only" id="home-title">Pick a mood to make a song</h1>
          <div class="vibe-grid">
            ${VIBES.map(v => `
            <button class="vibe" data-vibe="${v.id}" title="${v.hint}" aria-pressed="false" style="--tint:${v.color}">
              ${pixelIcon(v.icon)}
              <span class="vibe-text"><b>${v.label}</b></span>
            </button>`).join('')}
          </div>
          <div class="go-row">
            <button class="btn-surprise" id="surprise-btn" title="Random everything (X)">${pixelIcon(SURPRISE_ICON)} Surprise me</button>
            <button class="btn-generate needs-song" id="gen-btn" title="A new song with the same mood (F)">Make a song</button>
          </div>
        </section>

        <!-- The song -->
        <section class="card song-card needs-song" aria-labelledby="ct-song-lbl">
          <div class="card-title ct-transport" id="ct-song-lbl">Your song</div>
          <div class="song-head">
            <input type="text" id="song-title" maxlength="60" aria-label="Song name" title="Click to rename" spellcheck="false">
            <span id="song-facts"><span id="song-key" class="studio-only"></span><span id="song-length"></span></span>
            <button id="star-btn" class="btn-star" aria-pressed="false" title="Keep this song on your shelf">${ICON.star}<span>Keep</span></button>
            <button id="share-btn" title="Copy a link that makes this exact song">Share</button>
          </div>
          <div class="chip-row needs-recipe" role="group" aria-label="Same song, but different">
            <span class="chip-lead">Same song, but</span>
            <button data-tweak="fresh" title="Same chords and hook, played differently">new notes</button>
            <button data-tweak="happier">happier</button>
            <button data-tweak="darker">darker</button>
            <button data-tweak="faster">faster</button>
            <button data-tweak="slower">slower</button>
            <button data-tweak="busier">busier</button>
            <button data-tweak="calmer">calmer</button>
            <button data-tweak="longer">longer</button>
            <button data-tweak="shorter">shorter</button>
            <button data-tweak="drums" id="tweak-drums">no drums</button>
            <button data-tweak="dropbeat" id="tweak-dropbeat" title="Every fourth bar loses a beat">drop a beat</button>
            <button data-tweak="wreck" class="chip-wreck" title="Sour notes, late hands, a stuck record. Press again for worse.">wreck it</button>
            <button id="new-sounds-btn" title="Swap every instrument (G)">new sounds</button>
          </div>
          <div class="chip-row sounds-row needs-recipe" role="group" aria-label="Game sounds that match">
            <span class="chip-lead">Game sounds that match</span>
            ${JINGLES.map(j => `<button data-jingle="${j.kind}" title="Play it">${j.label}</button>`).join('')}
            <button id="jingles-save" class="chip-save" title="Download all ${JINGLES.length} as WAV files in one zip">Save all ${JINGLES.length}</button>
            <button id="jingle-save" class="chip-save" hidden></button>
          </div>
          <div class="picture-row">
          <button id="cover-btn" class="cover-btn" title="The tape cover. The notes of this song draw it"><canvas id="cover-thumb" width="98" height="98"></canvas><span class="sr-only">Open the tape cover of this song</span></button>
          <div class="overview-wrap">
            <canvas id="overview" width="1000" height="96" role="img" aria-label="Picture of the whole song. Click to jump to a spot."></canvas>
            <div class="playhead" id="playhead-overview" hidden></div>
          </div>
          </div>
        </section>

        <!-- Instruments -->
        <section class="card needs-song studio-only" aria-labelledby="ct-channels-lbl">
          <div class="card-title ct-channels" id="ct-channels-lbl">Instruments</div>
          <div class="channels-list" id="channels-list">
            ${this.visibleChannelIds().map(id => this.renderChannelRow(id)).join('')}
            ${IS_DEMO ? '<div class="fine-print">Demo: 4 instruments. The full version adds sparkle, pad and 3 extra instruments.</div>' : this.renderAddChannel()}
          </div>
        </section>

        <section class="card shelf-card" id="shelf-card" aria-labelledby="ct-shelf-lbl" hidden>
          <div class="card-title ct-pp" id="ct-shelf-lbl">Song shelf</div>
          <div class="shelf-list" id="shelf-list"></div>
          <div class="fine-print">Your songs stay on this device. The star keeps one for good.<span class="studio-only"> Changed notes by hand? Save a Project too.</span></div>
        </section>

        <!-- Fine tuning -->
        <section class="card studio-only" aria-labelledby="ct-create-lbl">
          <div class="card-title ct-create" id="ct-create-lbl">Fine tuning</div>
          <div class="create-grid">
            <div>
              <div class="gen-noise-row">
                <input type="checkbox" id="gen-noise" checked>
                <label for="gen-noise">Drums</label>
              </div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-gen-key">Key</span>
                <select class="gen-select" id="gen-key" aria-labelledby="lbl-gen-key">
                  <option value="any" selected>Any (new one each song)</option>
                  ${NOTE_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('')}
                </select>
              </div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-gen-scale">Scale</span>
                <select class="gen-select" id="gen-scale" aria-labelledby="lbl-gen-scale">
                  <option value="">Auto</option>
                  <option value="lydian">Lydian (bright / floating)</option>
                  <option value="major">Major (bright, resolved)</option>
                  <option value="mixolydian">Mixolydian (bittersweet)</option>
                  <option value="minor">Minor (dark, dramatic)</option>
                  <option value="harmonicMinor">Harmonic Minor (eastern / tense)</option>
                  <option value="dorian">Dorian (minor + bright 6th)</option>
                  <option value="pentatonicMinor">Penta Minor (5-note minor)</option>
                  <option value="pentatonicMajor">Penta Major (5-note major)</option>
                  <option value="wholeTone">Whole Tone (dreamy)</option>
                </select>
              </div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-gen-bpm">Speed (BPM)</span>
                <input type="number" class="gen-input" id="gen-bpm" value="130" min="40" max="220" aria-labelledby="lbl-gen-bpm">
                <button class="toolbar-btn" id="tap-tempo-btn" title="Tap along to set the speed">Tap</button>
                <button class="toolbar-btn" id="gen-bpm-lock" title="Lock the speed, so moods and presets do not change it" aria-pressed="false">Lock</button>
              </div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-gen-bars">Bars</span>
                <input type="number" class="gen-input" id="gen-bars" value="32" min="4" max="128" aria-labelledby="lbl-gen-bars">
              </div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-gen-sparseness">Empty space</span>
                <input type="range" class="gen-input" id="gen-sparseness" min="0" max="1" value="0.4" step="0.05" aria-labelledby="lbl-gen-sparseness" aria-valuetext="40%">
              </div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-arp-style">Chord style</span>
                <select id="arp-style-sel" class="gen-input" aria-labelledby="lbl-arp-style">
                  <option value="auto">Auto (random per song)</option>
                  <optgroup label="Classic">
                    <option value="up">Up</option>
                    <option value="down">Down</option>
                    <option value="updown">Up-Down</option>
                    <option value="broken">Broken</option>
                    <option value="alberti">Alberti</option>
                    <option value="waltz">Waltz</option>
                    <option value="pinned">Pinned</option>
                    <option value="bounce">Bounce</option>
                  </optgroup>
                  <optgroup label="Rhythmic">
                    <option value="clave">Clave</option>
                    <option value="doubletime">2x Time</option>
                    <option value="latin">Latin</option>
                    <option value="riff">Riff</option>
                    <option value="clockwork">Clockwork</option>
                    <option value="heartbeat">Heartbeat</option>
                    <option value="barrel">Barrel</option>
                    <option value="gallop">Gallop (dotted)</option>
                  </optgroup>
                  <optgroup label="Harmonic">
                    <option value="jazzy">Jazzy (7ths)</option>
                    <option value="staircase">Staircase (7th chord)</option>
                    <option value="spread">Spread (wide)</option>
                    <option value="stride">Stride (piano)</option>
                    <option value="open5">Open 5ths</option>
                    <option value="cascading">Cascading</option>
                    <option value="cross">Cross voice</option>
                  </optgroup>
                  <optgroup label="Texture">
                    <option value="shimmer">Shimmer (add9)</option>
                    <option value="echo">Echo</option>
                    <option value="pluck">Pluck</option>
                    <option value="sweep">Sweep</option>
                    <option value="trill">Trill</option>
                    <option value="spiral">Spiral</option>
                  </optgroup>
                </select>
              </div>
            </div>
            <div>
              <div class="gen-row">
                <span class="gen-label" id="lbl-archetype">Hook shape</span>
                <select id="archetype-sel" class="gen-input" title="Select a motif archetype — sets the repeating melodic shape for the whole song" aria-labelledby="lbl-archetype">
                  <option value="">None (free generation)</option>
                  <optgroup label="3-note (Short &amp; punchy)">
                    <option value="motif-preset-jab">Jab — root, 5th, back</option>
                    <option value="motif-preset-sigh">Sigh — gentle fall 5th to root</option>
                    <option value="motif-preset-call">Call — three rising steps</option>
                    <option value="motif-preset-drop">Drop — big fall 7th to root</option>
                    <option value="motif-preset-ping">Ping — root, leap, settle on 5th</option>
                  </optgroup>
                  <optgroup label="4-note">
                    <option value="motif-preset-hook">Hook — leap to 5th, descent</option>
                    <option value="motif-preset-hero">Hero — rising stepwise to 5th</option>
                    <option value="motif-preset-sad">Sad — descending 5th to root</option>
                    <option value="motif-preset-bounce">Bounce — root-5th ostinato</option>
                    <option value="motif-preset-march">March — repeated note then rise</option>
                    <option value="motif-preset-jazz">Jazz — maj7 arpeggio</option>
                  </optgroup>
                  <optgroup label="5-note">
                    <option value="motif-preset-wave">Wave — arch up and back</option>
                    <option value="motif-preset-fanfare">Fanfare — arpeggio through 7th</option>
                    <option value="motif-preset-quest">Quest — rise, lands on 6th</option>
                    <option value="motif-preset-boss">Boss — 7th drops to root</option>
                    <option value="motif-preset-chase">Chase — leaping root to 7th</option>
                    <option value="motif-preset-skip">Skip — alternating leaps</option>
                    <option value="motif-preset-lullaby">Lullaby — gentle rocking 3rd-root</option>
                    <option value="motif-preset-tumble">Tumble — long fall 5th to root</option>
                    <option value="motif-preset-taunt">Taunt — repeated jab, 4th drop</option>
                    <option value="motif-preset-lament">Lament — chromatic descent</option>
                    <option value="motif-preset-creep">Creep — neighbor tone oscillation</option>
                    <option value="motif-preset-boing">Boing — giant root/7th bounces</option>
                    <option value="motif-preset-backwards">Backwards — reversed arch</option>
                    <option value="motif-preset-cry">Cry — falling, each note lower</option>
                  </optgroup>
                  <optgroup label="6-note">
                    <option value="motif-preset-spiral">Spiral — winding upward</option>
                    <option value="motif-preset-triumph">Triumph — 5th then descend</option>
                    <option value="motif-preset-panic">Panic — wild jagged leaps</option>
                    <option value="motif-preset-hiccup">Hiccup — stuttery with leaps</option>
                    <option value="motif-preset-wobbly">Wobbly — wobbles up by step</option>
                    <option value="motif-preset-dizzy">Dizzy — spins, never settles</option>
                    <option value="motif-preset-glitch">Glitch — high/low extremes</option>
                    <option value="motif-preset-alien">Alien — whole-tone oscillation</option>
                    <option value="motif-preset-trance">Trance — hypnotic then leap</option>
                    <option value="motif-preset-dream">Dream — floaty unresolved shimmer</option>
                    <option value="motif-preset-clock">Clock — tick-tock alternating</option>
                    <option value="motif-preset-prayer">Prayer — symmetrical arch</option>
                    <option value="motif-preset-stomp">Stomp — three root hits, leap</option>
                    <option value="motif-preset-moonwalk">Moonwalk — gliding around 5th</option>
                    <option value="motif-preset-stutter">Stutter — repeats then step-up</option>
                    <option value="motif-preset-sneak">Sneak — creep up, leap down</option>
                    <option value="motif-preset-dance">Dance — bright upward staircase</option>
                    <option value="motif-preset-signal">Signal — call and response</option>
                    <option value="motif-preset-pendulum">Pendulum — swinging around 3rd</option>
                    <option value="motif-preset-gallop">Gallop — dotted-rhythm feel</option>
                  </optgroup>
                  <optgroup label="8-note (Long &amp; flowing)">
                    <option value="motif-preset-journey">Journey — rise to 5th then full descent</option>
                    <option value="motif-preset-thunder">Thunder — doubled hits, climax, resolve</option>
                    <option value="motif-preset-hymn">Hymn — chorale arch with 7th peak</option>
                    <option value="motif-preset-river">River — stepwise flowing upward</option>
                    <option value="motif-preset-orbit">Orbit — wide spiral back to root</option>
                    <option value="motif-preset-groove">Groove — funky repeats with movement</option>
                  </optgroup>
                </select>
                <button id="arch-rand-toggle" class="btn-sm" aria-pressed="false" title="When lit, Surprise me also picks a random hook and chord style">Mix</button>
                <button id="arch-clear" class="btn-sm" title="Clear the hook">Clear</button>
              </div>
              <div class="gen-row">
                <span class="gen-label">Draw a hook</span>
                <div id="motif-btns"></div>
                <canvas id="motif-canvas" width="120" height="22"></canvas>
              </div>
              <div class="gen-row wrap">
                <span class="gen-label">Steer</span>
                <button id="steer-bright"    class="btn-sm" title="Major scales, higher notes, energetic backing">Bright</button>
                <button id="steer-focused"   class="btn-sm" title="Simple rhythm and lots of repeats: very catchy">Focused</button>
                <button id="steer-cinematic" class="btn-sm" title="Minor scales, held bass, no drums">Cinematic</button>
                <button id="steer-lush"      class="btn-sm" title="Major scales, big pads, smooth notes, no drums">Lush</button>
                <button id="steer-punchy"    class="btn-sm" title="Short notes and hard accents, drums on">Punchy</button>
                <button id="steer-lofi"      class="btn-sm" title="Slow, quiet and a little sad, no drums">Lofi</button>
              </div>
              <div class="gen-row wrap">
                <span class="gen-label">Seed</span>
                <input id="seed-input" type="text" inputmode="numeric" placeholder="number" title="The same seed with the same settings makes the same song" aria-label="Seed number">
                <button id="use-seed-btn" class="btn-sm" title="Make a song from the number on the left">Use</button>
                <button id="copy-seed-btn" class="btn-sm" title="Copy the current seed">Copy</button>
                <span id="seed-display" class="mono">seed: none yet</span>
                <span id="motif-inspector" class="mono"></span>
              </div>
              <div class="shortcuts-panel">
                <div class="shortcuts-title">Keyboard shortcuts</div>
                <div class="shortcuts-grid">
                  <span><kbd>Space</kbd> Play / Pause</span>
                  <span><kbd>R</kbd> Play from the start</span>
                  <span><kbd>F</kbd> Make a song</span>
                  <span><kbd>X</kbd> Surprise me</span>
                  <span><kbd>G</kbd> New sounds</span>
                  <span><kbd>Ctrl</kbd>+<kbd>Z</kbd> Undo</span>
                  <span><kbd>Ctrl</kbd>+<kbd>Y</kbd> Redo</span>
                  <span><kbd>Ctrl</kbd>+<kbd>&uarr;</kbd>/<kbd>&darr;</kbd> Speed (Shift: bigger steps)</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Finishing touches -->
        <section class="card studio-only" aria-labelledby="ct-pp-lbl">
          <div class="card-title ct-pp" id="ct-pp-lbl">Finishing touches</div>
          <div class="gen-row wrap">
            <span class="gen-label">Whole song</span>
            <button id="global-swing"    class="btn-sm" aria-pressed="false" title="Nudge the off-beat notes 30 ms later. Click again to undo it">Nudge off-beats</button>
            <button id="global-compress" class="btn-sm" title="Bring loud and quiet notes closer together">Even out loudness</button>
            <button id="global-swell"    class="btn-sm" title="Quiet start, loud end">Swell</button>
            <button id="global-doubletime" class="btn-sm" title="Squeeze the song into half the time">2x time</button>
            <button id="global-halftime"   class="btn-sm" title="Stretch the song to twice the time">0.5x time</button>
            <button id="global-quantize"   class="btn-sm" title="Snap every note to the grid. Tidies up recorded playing">Snap to grid</button>
            <select id="quantize-grid" class="gen-select" title="Grid size" aria-label="Grid size">
              <option value="4">1/4</option>
              <option value="8" selected>1/8</option>
              <option value="16">1/16</option>
            </select>
          </div>
          <div class="pp-grid">
            <div>
              <div class="pp-row">
                <span class="pp-label" id="lbl-swing">Swing</span>
                <input type="range" class="range-input" id="swing-slider" min="0" max="0.33" value="0" step="0.01" aria-labelledby="lbl-swing" aria-valuetext="0%">
                <span class="pp-val" id="swing-val" aria-hidden="true">0%</span>
              </div>
              <div class="pp-note">For playing and WAV files. Notes stay as they are.</div>
            </div>
            <div>
              <div class="pp-row">
                <span class="pp-label" id="lbl-humanize">Sloppiness</span>
                <input type="range" class="range-input" id="humanize-amount" min="0" max="1" value="0.35" step="0.05" aria-labelledby="lbl-humanize" aria-valuetext="35%">
                <span class="pp-val" id="humanize-val" aria-hidden="true">35%</span>
              </div>
              <button class="btn-humanize" id="humanize-btn" disabled>Play it sloppier</button>
            </div>
            <div>
              <div class="pp-row">
                <span class="pp-label" id="lbl-reverb">Echo room</span>
                <input type="range" class="range-input" id="reverb-wet" min="0" max="1" value="0" step="0.05" aria-labelledby="lbl-reverb" aria-valuetext="0%">
                <span class="pp-val" id="reverb-val" aria-hidden="true">0%</span>
              </div>
              <div class="pp-row">
                <span class="pp-label" id="lbl-reverb-decay">Room size</span>
                <input type="range" class="range-input" id="reverb-decay" min="0.3" max="5" value="1.5" step="0.1" aria-labelledby="lbl-reverb-decay" aria-valuetext="1.5s">
                <span class="pp-val" id="reverb-decay-val" aria-hidden="true">1.5s</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Bring your own -->
        <section class="card studio-only" aria-labelledby="ct-sf2-lbl">
          <div class="card-title ct-sf2" id="ct-sf2-lbl">Bring your own</div>
          <div class="own-grid">
            <div>
              <h2 class="own-title">Sounds</h2>
              <div class="sf2-drop-zone" id="sf2-drop">
                <input type="file" id="sf2-input" accept=".sf2" multiple aria-label="Add soundfont files">
                <div class="sf2-status" id="sf2-status">Drop .sf2 soundfonts here, or click. Optional: chip sounds are built in.</div>
              </div>
              <div class="progress-wrap" id="sf2-progress-wrap"><div class="progress-fill" id="sf2-progress-fill" style="width:0%"></div></div>
              <div id="sf2-list"></div>
              <button class="btn-random-sf2" id="sf2-random-btn">Shuffle all sounds</button>
            </div>
            <div>
              <h2 class="own-title">A MIDI file</h2>
              <div class="drop-zone" id="midi-drop">
                <input type="file" id="midi-input" accept=".mid,.midi" aria-label="Open a MIDI file">
                <div class="drop-label">Drop a .mid here, or click</div>
                <div class="drop-filename" id="midi-filename"></div>
              </div>
              <div class="scramble-row">
                <span class="scramble-label">Octave</span>
                <input type="range" class="range-input" id="sc-transpose" min="-12" max="12" value="0" step="1" aria-label="Octave shift">
                <span class="scramble-val" id="sc-transpose-val">0 oct</span>
              </div>
              <div class="scramble-row">
                <span class="scramble-label">Variation</span>
                <input type="range" class="range-input" id="sc-variation" min="0" max="1" value="0.3" step="0.05" aria-label="Variation">
                <span class="scramble-val" id="sc-variation-val">0.3</span>
              </div>
              <div class="scramble-row">
                <label class="scramble-check"><input type="checkbox" id="sc-snap" checked> Keep in scale</label>
                <select class="gen-select" id="sc-scale" aria-label="Scale to keep to">
                  <option value="minor">Minor</option>
                  <option value="harmonicMinor">Harmonic Minor</option>
                  <option value="mixolydian">Mixolydian</option>
                  <option value="lydian">Lydian</option>
                  <option value="major">Major</option>
                  <option value="dorian">Dorian</option>
                  <option value="pentatonicMinor">Penta Minor</option>
                  <option value="pentatonicMajor">Penta Major</option>
                  <option value="wholeTone">Whole Tone</option>
                </select>
              </div>
              <button class="btn-scramble" id="scramble-btn" disabled>Scramble the notes</button>
            </div>
            <div>
              <h2 class="own-title">A MIDI keyboard</h2>
              <ol class="own-steps">
                <li>Connect it.</li>
                <li>Press <b>Arm</b> on the instrument you want to play.</li>
                <li>Press <b>Record</b> and play. Press it again to stop.</li>
              </ol>
              <div class="gen-row wrap">
                <button class="btn-sm" id="midi-connect">Connect keyboard</button>
                <button class="btn-sm" id="midi-record" disabled>&#9679; Record</button>
              </div>
              <div id="midi-status" class="fine-print">Nothing connected</div>
              <div id="midi-armed" class="fine-print"></div>
            </div>
          </div>
        </section>

        <div class="more-row simple-only needs-song">
          <span>Want to change the instruments, edit notes or use your own sounds?</span>
          <button id="open-studio">Open the Studio</button>
        </div>

        <canvas id="matrix-canvas" title="Click to change colors" width="1200" height="80"></canvas>

      </main>

      <!-- Player -->
      <div class="player" role="region" aria-label="Player">
        <div class="progress-wrap" id="progress-wrap"><div class="progress-fill" id="progress-fill" style="width:0%"></div></div>
        <div class="player-row">
          <button class="btn-transport" id="restart-btn" disabled title="Back to the start (R plays from the start)" aria-label="Back to the start">${ICON.back}</button>
          <button class="btn-transport btn-play" id="play-btn" disabled aria-label="Play" title="Play or pause (Space)">${ICON.play}</button>
          <button class="btn-transport" id="stop-btn" disabled aria-label="Stop" title="Stop">${ICON.stop}</button>
          <div class="seek-wrap"><input type="range" class="seek-slider" id="seek-slider" min="0" max="300" value="0" step="0.1" aria-label="Playback position"></div>
          <div class="seek-time" id="time-display">0:00 / 0:00</div>
          <select id="play-mode" aria-label="What happens at the end" title="What happens at the end">
            <option value="loop">Repeat</option>
            <option value="once">Play once</option>
            <option value="endless">Never stop</option>
          </select>
          <span class="studio-only player-extra">
            <label class="bpm-label" for="bpm-input">BPM</label>
            <input type="number" class="bpm-input" id="bpm-input" placeholder="--" min="20" max="300" title="Change the speed of this song">
            <button class="btn-transport" id="metro-btn" title="Metronome: click on every beat" aria-label="Metronome" aria-pressed="false">&#9685;</button>
            <button class="btn-transport" id="jam-btn" title="Jam: loop from the start and record your keyboard" aria-label="Jam: loop and record your keyboard">&#9679; Jam</button>
          </span>
          <label class="vol" title="Listening volume. Saved files are always full volume."><span>Volume</span><input type="range" id="vol-slider" min="0" max="1" value="0.75" step="0.01" aria-valuetext="75%"><span id="vol-val" class="sr-only">75%</span></label>
          <canvas id="osc-canvas" class="osc-canvas" width="220" height="108" aria-hidden="true"></canvas>
          <div class="save-wrap">
            <button class="btn-save" id="save-btn" disabled aria-haspopup="true" aria-expanded="false" aria-controls="save-menu">Save</button>
            <div class="save-menu" id="save-menu" hidden>
              <div class="save-top"><b>Save your song</b><button id="save-close" aria-label="Close">${ICON.close}</button></div>
              <button id="wav-loop-btn"><b>For a game</b><span>Repeats with no gap (WAV loop)</span></button>
              <button id="wav-btn"><b>The whole song</b><span>With an ending, for videos and streams (WAV)</span></button>
              <p class="save-rights">It is yours. Use it in videos and games, even paid ones. No credit needed.</p>
              <details id="save-more">
                <summary>More ways to save</summary>
                <label class="save-name">File name <input type="text" id="export-name" maxlength="80" placeholder="song name"></label>
                <button id="layers-btn"><b>Calm, normal and danger loops</b><span>3 WAVs that line up, so a game can fade between them</span></button>
                <button id="download-btn"><b>MIDI</b><span>The notes, for other music programs</span></button>
                <button id="save-project-btn"><b>Project</b><span>Everything, to keep working on later</span></button>
                <button id="pack-btn"><b>Song pack</b><span>Song, loop, MIDI, cover and project in one zip</span></button>
                <button id="info-btn" class="studio-only"><b>Session notes</b><span>Text file with seed, settings and instruments</span></button>
              </details>
            </div>
          </div>
        </div>
      </div>
    `;

    // DOM refs
    this.statusEl       = document.getElementById('status-bar')!;
    this.statusPanel    = document.getElementById('status-text')!;
    this.progressFill   = document.getElementById('progress-fill')!;
    this.progressWrap   = document.getElementById('progress-wrap')!;
    this.playBtn        = document.getElementById('play-btn')      as HTMLButtonElement;
    this.stopBtn        = document.getElementById('stop-btn')      as HTMLButtonElement;
    this.restartBtn     = document.getElementById('restart-btn')   as HTMLButtonElement;
    this.seekSlider     = document.getElementById('seek-slider')   as HTMLInputElement;
    this.timeDisplay    = document.getElementById('time-display')!;
    this.bpmInput       = document.getElementById('bpm-input')     as HTMLInputElement;
    this.downloadBtn    = document.getElementById('download-btn')  as HTMLButtonElement;
    this.wavBtn         = document.getElementById('wav-btn')       as HTMLButtonElement;
    this.sf2StatusEl    = document.getElementById('sf2-status')!;
    this.sf2DropZone    = document.getElementById('sf2-drop')!;
    this.midiDropZone   = document.getElementById('midi-drop')!;
    this.scrambleBtn    = document.getElementById('scramble-btn')  as HTMLButtonElement;
    this.midiFileNameEl = document.getElementById('midi-filename')!;
    this.sf2RandomBtn   = document.getElementById('sf2-random-btn') as HTMLButtonElement;
    this.sf2ListEl      = document.getElementById('sf2-list')!;
    this.oscCanvas      = document.getElementById('osc-canvas')    as HTMLCanvasElement;
    this.undoBtn        = document.getElementById('undo-btn')      as HTMLButtonElement;
    this.redoBtn        = document.getElementById('redo-btn')      as HTMLButtonElement;
    this.humanizeBtn    = document.getElementById('humanize-btn')  as HTMLButtonElement;
    this.swingSlider    = document.getElementById('swing-slider')  as HTMLInputElement;
    this.reverbWetSlider   = document.getElementById('reverb-wet')    as HTMLInputElement;
    this.reverbDecaySlider = document.getElementById('reverb-decay')  as HTMLInputElement;
    this.faqModal       = document.getElementById('faq-modal')!;
    this.aboutModal     = document.getElementById('about-modal')!;
    this.projectLoadInput = document.getElementById('load-project-input') as HTMLInputElement;
    this.matrixCanvas     = document.getElementById('matrix-canvas')       as HTMLCanvasElement;

    for (const id of CHANNELS) {
      this.canvases[id]          = document.getElementById(`canvas-${id}`)     as HTMLCanvasElement;
      this.selects[id]           = document.getElementById(`select-${id}`)     as HTMLSelectElement;
      this.muteBtns[id]          = document.getElementById(`mute-${id}`)       as HTMLButtonElement;
      this.soloBtns[id]          = document.getElementById(`solo-${id}`)       as HTMLButtonElement;
      this.regenBtns[id]         = document.getElementById(`regen-${id}`)      as HTMLButtonElement;
      this.exportChBtns[id]      = document.getElementById(`export-ch-${id}`)  as HTMLButtonElement;
      this.editBtns[id]          = document.getElementById(`edit-${id}`)       as HTMLButtonElement;
      this.noteCountEls[id] = document.getElementById(`count-${id}`)!;
      this.panValEls[id]    = document.getElementById(`pan-val-${id}`)!;
      const va = document.getElementById(`volauto-${id}`) as HTMLCanvasElement;
      if (va) this.volAuto.bindCanvas(id, va);
    }
  }

  private renderAddChannel(): string {
    const n = this.activeExtraChannels.size;
    return `<div class="add-channel">
      ${n >= 3 ? '' : '<button class="toolbar-btn" id="add-channel-btn">+ Add an instrument</button>'}
      <span class="fine-print">${n === 0 ? 'Up to 3 more. They join in on the next song, or press New take.' : `${n} of 3 added. Press New take to fill it.`}</span>
    </div>`;
  }

  private bindAddChannel() {
    document.getElementById('add-channel-btn')?.addEventListener('click', () => {
      const next = (['extra1', 'extra2', 'extra3'] as ChannelId[]).find(e => !this.activeExtraChannels.has(e));
      if (!next) return;
      this.activeExtraChannels.add(next);
      this.extraChannelRoles[next] = 'arp';
      this.rerenderChannelsList();
    });
  }

  private renderChannelRow(id: ChannelId): string {
    const m = CHANNEL_META[id];
    const extra = id.startsWith('extra');
    const styles: Partial<Record<ChannelId, [string, string][]>> = {
      pulse3: [['arp', 'Arpeggio'], ['melody', 'Melody']],
      wave: [['bass', 'Plain bass'], ['pedal', 'Held bass'], ['synco', 'Off-beat bass'], ['march', 'March'], ['walking', 'Walking'], ['waltz', 'Waltz'], ['alberti', 'Rolling'], ['melody', 'Melody']],
    };
    const styleOptions = extra ? [['arp', 'Arpeggio'], ['bell', 'Bells'], ['pad', 'Pad'], ['strum', 'Strum'], ['bass', 'Bass']] : styles[id];
    const tool = (name: string, label: string, title: string) => `<button class="btn-sm" id="${name}-${id}" disabled title="${title}">${label}</button>`;
    return `
      <div class="channel-row" data-channel="${id}" id="row-${id}" style="border-left-color:${m.color}">
        <div class="ch-top">
          <div class="channel-label"><b>${m.label}</b><span>${m.job}</span></div>
          <div class="ch-canvas-wrap">
            <canvas class="channel-canvas" id="canvas-${id}" width="400" height="52"></canvas>
            <canvas class="vol-auto-canvas" id="volauto-${id}" width="400" height="52" title="Click to add a volume point, drag to move it, double-click to remove it"></canvas>
            <div class="playhead" id="playhead-${id}" hidden></div>
          </div>
        </div>
        <div class="ch-btns">
          <button class="btn-mute"      id="mute-${id}" title="Silence this instrument">Mute</button>
          <button class="btn-solo"      id="solo-${id}" title="Hear only this instrument">Solo</button>
          <button class="btn-regen"     id="regen-${id}" disabled title="New notes for this instrument. The rest of the song stays">New take</button>
          <button class="btn-lock"      id="lock-${id}" aria-pressed="false" title="Keep these notes when you make the next song">Lock</button>
          <button class="btn-edit-roll" id="edit-${id}" title="Add notes by clicking, remove them by clicking again">Edit notes</button>
          <select class="ch-sf2-select" id="sf2-src-${id}" title="Which set of sounds" aria-label="${m.label} sound set" style="display:none"></select>
          <select class="instrument-select" id="select-${id}" aria-label="${m.label} sound" title="Sound"></select>
          <span class="ch-step-ctrl" title="Volume">
            <button class="btn-chstep" id="chvol-dn-${id}" aria-label="${m.label} quieter">-</button>
            <span class="ch-step-val" id="chvol-val-${id}">${Math.round((this.channelVolValues[id] ?? 1) * 100)}%</span>
            <button class="btn-chstep" id="chvol-up-${id}" aria-label="${m.label} louder">+</button>
          </span>
          ${extra ? `<button class="btn-remove-ch" id="remove-ch-${id}" title="Remove this instrument">Remove</button>` : ''}
        </div>
        <div class="ch-btns roll-nav" id="roll-nav-${id}" hidden>
          <button class="btn-sm" id="roll-prev-${id}" aria-label="Earlier bars">&#9668;</button>
          <b id="roll-bars-${id}"></b>
          <button class="btn-sm" id="roll-next-${id}" aria-label="Later bars">&#9658;</button>
          <button class="btn-sm" id="roll-all-${id}">Whole song</button>
          <span class="fine-print">Click to add a note, drag to make it longer, click a note to remove it.</span>
        </div>
        <details class="ch-more studio-only"><summary>More tools</summary>
        <div class="ch-btns">
          <span class="ch-step-ctrl" title="Left or right speaker">
            <button class="btn-chstep" id="pan-dn-${id}" aria-label="${m.label} more left">&#9668;</button>
            <span class="ch-step-val ch-pan-val" id="pan-val-${id}">${formatPan(Math.round(this.channelPanValues[id] * 100))}</span>
            <button class="btn-chstep" id="pan-up-${id}" aria-label="${m.label} more right">&#9658;</button>
          </span>
          <button class="btn-volline" id="volline-${id}" aria-pressed="false" title="Draw volume changes over the notes">Volume line</button>
          <button class="btn-midi-arm" id="midi-arm-${id}" title="Play this instrument from your MIDI keyboard">Arm</button>
          <span class="ch-grp-lbl">Notes</span>
          ${tool('simplify', 'Simplify', 'Thin out fast runs')}
          ${tool('ghost', 'Quieter', 'Play every note softer')}
          ${tool('boost', 'Louder', 'Play every note harder')}
          ${tool('staccato', 'Short', 'Cut notes to 40% of their length')}
          ${tool('legato', 'Smooth', 'Trim notes to 95% of their length')}
          ${tool('harmonize', 'Harmony', 'Add a second note below each note')}
          ${tool('retrograde', 'Reverse', 'Play the notes backwards')}
          ${tool('oct-dn', 'Octave -', 'One octave lower')}
          ${tool('oct-up', 'Octave +', 'One octave higher')}
          <button class="btn-sm" id="tr-dn-${id}" title="One semitone lower">-1</button>
          <button class="btn-sm" id="tr-up-${id}" title="One semitone higher">+1</button>
          <button class="btn-sm" id="clear-${id}" title="Remove every note">Clear</button>
          <button class="btn-export-ch" id="export-ch-${id}" disabled title="Save only this instrument as MIDI">Save MIDI</button>
          <button class="btn-sm" id="export-wav-${id}" title="Save only this instrument as sound">Save WAV</button>
          <span class="ch-grp-lbl">Next song</span>
          <label class="ch-sparse-wrap" title="How often this instrument rests. All the way right leaves it out.">Rests
            <input type="range" class="ch-sparse" id="sparse-${id}" min="0" max="1" value="${this.channelSparseValues[id] ?? 0}" step="0.05" aria-valuetext="${Math.round((this.channelSparseValues[id] ?? 0) * 100)}%">
          </label>
          ${styleOptions ? `<select class="ch-style-select" id="style-${id}" aria-label="${m.label} playing style" title="Playing style">
            <option value="auto">Any style</option>${styleOptions.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
          </select>` : ''}
          <span class="channel-note-count" id="count-${id}">0 notes</span>
        </div></details>
      </div>
    `;
  }

  private renderFAQModal(): string {
    return `
      <div id="faq-modal" class="modal-overlay" role="dialog" aria-modal="true" aria-label="How to use Bloop Maker">
        <div class="modal-window" style="max-width:600px">
          <div class="modal-titlebar">
            <span class="modal-title-text">How to use Bloop Maker</span>
            <button class="modal-close" id="faq-close">Close</button>
          </div>
          <div class="modal-body">
            <h3>The short version</h3>
            <p>pick a mood. a song starts playing. not quite right? press <strong>Make another</strong>, or nudge it with the <em>Same song, but</em> buttons. like it? press <strong>Keep</strong>, then <strong>Save</strong>.</p>

            <h3>What is this?</h3>
            <p>Bloop Maker writes original game music with music-theory rules: chords, hooks, bass lines and drum patterns, all in code. no AI, no samples from other music, and your songs never leave your computer.</p>

            <h3>Changing a song</h3>
            <p><strong>Same song, but</strong> keeps the song and changes one thing. <strong>New take</strong> on an instrument rewrites just that part, in the same key and chords. <strong>Lock</strong> keeps an instrument's notes when you make the next song. <strong>Edit notes</strong> opens the notes: click an empty spot to add one (drag right to make it longer), click a note to remove it, scroll to zoom.</p>

            <h3>Saving</h3>
            <p><strong>Loop for a game</strong> is cut to the exact length, and the ringing end carries over into the start, so it repeats with no gap.<br>
            <strong>Full song</strong> plays once and fades out naturally.<br>
            <strong>Calm, normal and danger loops</strong> are three versions of the same length. start all three together in your game and fade between them.<br>
            <strong>MIDI</strong> is the notes only, for other music programs.<br>
            <strong>Project</strong> keeps everything, with your hand edits, so you can carry on later.</p>

            <h3>Sharing</h3>
            <p><strong>Share</strong> gives you a link or a code. it holds the recipe of the song, so whoever opens it gets the same notes. changes you made by hand are not in it. send a Project file for those.</p>

            <h3>The Studio</h3>
            <p>switch from <strong>Simple</strong> to <strong>Studio</strong> at the top for everything else: key, scale, hook shapes, steering, note tools, volume lines, echo, MIDI files, MIDI keyboards, and your own <strong>.sf2 soundfonts</strong> for different instruments. (search for <em>GeneralUser GS sf2</em>, it is free.)</p>

            <h3>Keyboard shortcuts</h3>
            <div class="tip">
              <strong>Space</strong> play / pause &nbsp;·&nbsp; <strong>R</strong> play from the start &nbsp;·&nbsp; <strong>F</strong> make a song &nbsp;·&nbsp; <strong>X</strong> surprise me<br>
              <strong>G</strong> new sounds &nbsp;·&nbsp; <strong>Backspace</strong> back 5 seconds &nbsp;·&nbsp; <strong>Ctrl+Z</strong> undo &nbsp;·&nbsp; <strong>Ctrl+Y</strong> redo
            </div>

            <h3>Questions</h3>
            <p><strong>Can I use the songs in videos and games?</strong> yes, free or paid, and no credit is needed. nothing is copied from other music. if you load your own soundfont, check that its license allows it too.</p>
            <p><strong>Does this use AI?</strong> no. it is chord tables, melody rules and pattern generators written in TypeScript.</p>
            <p><strong>Why does it sound dark or odd sometimes?</strong> some moods and scales lean that way. press <em>happier</em>, or pick Cozy town.</p>
            <p><strong>How do I get the same song again?</strong> look on the song shelf, or open its share link. in the Studio, the same seed with the same settings also makes the same song.</p>
            <p><strong>I hear nothing.</strong> check the volume slider at the bottom, and that no instrument is on Solo.</p>
          </div>
          <div class="modal-footer"><button id="faq-close-btn">Got it!</button></div>
        </div>
      </div>
      ${this.renderAboutModal()}
    `;
  }

  private renderCoverModal(): string {
    return `
      <div id="cover-modal" class="modal-overlay" role="dialog" aria-modal="true" aria-label="Tape cover">
        <div class="modal-window" style="max-width:560px">
          <div class="modal-titlebar">
            <span class="modal-title-text">Tape cover</span>
            <button class="modal-close" id="cover-close">Close</button>
          </div>
          <div class="modal-body">
            <canvas id="cover-big" width="1000" height="1000" role="img" aria-label="The cover of this song"></canvas>
            <p>No other song gets this one. High notes and jumps tear the picture, the tune walks the pen, the bass grows the teeth.</p>
            <button id="cover-save" class="btn-save">Save picture</button>
          </div>
        </div>
      </div>`;
  }

  private renderShareModal(): string {
    return `
      <div id="share-modal" class="modal-overlay" role="dialog" aria-modal="true" aria-label="Share or open a song">
        <div class="modal-window" style="max-width:520px">
          <div class="modal-titlebar">
            <span class="modal-title-text">Share or open a song</span>
            <button class="modal-close" id="share-close">Close</button>
          </div>
          <div class="modal-body">
            <div id="share-mine">
              <h3>This song</h3>
              <p id="share-note"></p>
              <div class="share-line"><input type="text" id="share-text" readonly aria-label="Link or code for this song"><button id="share-copy">Copy</button></div>
            </div>
            <h3>Got one from a friend?</h3>
            <div class="share-line"><input type="text" id="code-input" placeholder="paste a link or code here" aria-label="Song link or code"><button id="code-open">Open</button></div>
            <p id="code-error" role="alert"></p>
          </div>
        </div>
      </div>`;
  }

  private renderAboutModal(): string {
    const DOG = [
      '  / \\__',
      ' (    @\\___',
      ' /         O',
      '/   (_____/',
      '/_____/   U',
    ].join('\n');
    return `
      <div id="about-modal" class="modal-overlay">
        <div class="modal-window" style="max-width:520px">
          <div class="modal-titlebar">
            <span class="modal-title-text">About SNCKPCK</span>
            <button class="modal-close" id="about-close">Close</button>
          </div>
          <div class="modal-body" style="font-size:12px;line-height:1.6">
            <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
              <pre aria-hidden="true" style="font:700 11px/1.05 'Courier New',monospace;margin:0;white-space:pre">${DOG}</pre>
              <div style="flex:1;min-width:220px">
                <p>SNCKPCK is an online artist making songs, books, and playful, friendly little tools, weird software for planet earth.</p>
                <p>more bloops and experiments live over at <a href="https://snckpck.com" target="_blank" rel="noopener">snckpck.com</a></p>
              </div>
            </div>
            <h3>Say hi</h3>
            <p>got a question, a bug, an idea, or just want to send a bloop? email <a href="mailto:plantpalboy@gmail.com">plantpalboy@gmail.com</a>.</p>
            <p style="margin-top:16px;color:var(--txt-dis);font-size:10px;text-align:center">Bloop Maker is made by SNCKPCK · <a href="https://bloopmaker.net" target="_blank" rel="noopener">bloopmaker.net</a></p>
          </div>
          <div class="modal-footer">
            <button id="about-close-btn">Got it!</button>
          </div>
        </div>
      </div>
    `;
  }

  // ── Events ────────────────────────────────────────────────────

  private bindEvents() {
    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target.isContentEditable || (e.code === 'Space' && target.closest('button,input,summary,a[href],[role="button"]'))) return;
      const tag = target.tagName;
      if (tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (tag === 'INPUT' && !['range', 'checkbox'].includes((e.target as HTMLInputElement).type)) return;
      if (document.querySelector('.modal-overlay.open')) return;
      const withModifier = e.ctrlKey || e.metaKey || e.altKey;
      if (e.code === 'Space') { e.preventDefault(); this.togglePlay(); }
      if (!withModifier && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); this.restartAndPlay(); }
      if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); this.undo(); }
      if ((e.key === 'y' && (e.ctrlKey || e.metaKey)) || (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && e.shiftKey)) { e.preventDefault(); this.redo(); }
      if (e.key === 'Backspace') {
        e.preventDefault();
        const newTime = Math.max(0, this.currentTime - 5);
        if (this.state.isPlaying) this.seekTo(newTime);
        else this.currentTime = newTime;
      }
      if (!withModifier && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); this.makeAnother(); }
      if (!withModifier && (e.key === 'g' || e.key === 'G')) { e.preventDefault(); this.randomizeSF2Presets(); }
      if (!withModifier && (e.key === 'x' || e.key === 'X')) { e.preventDefault(); this.randomAndGenerate(); }
      // Ctrl/Cmd + Arrow adjusts BPM (plain arrows are left free for keyboard/AT navigation)
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        const bpmEl = document.getElementById('gen-bpm') as HTMLInputElement;
        const step = e.shiftKey ? 5 : 1;
        const cur = parseInt(bpmEl.value, 10) || 130;
        bpmEl.value = String(Math.max(40, Math.min(220, cur + (e.key === 'ArrowUp' ? step : -step))));
      }
      // Easter egg: type "bloop"
      if (e.key.length === 1) {
        this.bloopBuffer = (this.bloopBuffer + e.key.toLowerCase()).slice(-5);
        if (this.bloopBuffer === 'bloop') { this.bloopBuffer = ''; this.triggerBloopEasterEgg(); }
      }
    });

    // Close dropdowns on outside click
    document.addEventListener('click', e => {
      if (!(e.target as HTMLElement).closest('.win-menu-item')) {
        document.querySelectorAll('.win-menu-item.open').forEach(el => {
          el.classList.remove('open');
          (el as HTMLElement).setAttribute('aria-expanded', 'false');
        });
      }
    });

    // Menu items — open/close on click, also handle Enter/Space for keyboard users
    document.querySelectorAll('.win-menu-item').forEach(item => {
      const toggle = (e: Event) => {
        e.stopPropagation();
        const wasOpen = item.classList.contains('open');
        document.querySelectorAll('.win-menu-item.open').forEach(el => {
          el.classList.remove('open');
          (el as HTMLElement).setAttribute('aria-expanded', 'false');
        });
        if (!wasOpen) {
          item.classList.add('open');
          (item as HTMLElement).setAttribute('aria-expanded', 'true');
        }
      };
      item.addEventListener('click', toggle);
      item.addEventListener('keydown', (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Enter' || ke.key === ' ') { ke.preventDefault(); toggle(ke); }
        if (ke.key === 'Escape') {
          item.classList.remove('open');
          (item as HTMLElement).setAttribute('aria-expanded', 'false');
          (item as HTMLElement).focus();
        }
      });
    });

    // Dropdown actions — support both click and keyboard activation
    document.querySelectorAll('.win-dropdown-item').forEach(item => {
      (item as HTMLElement).setAttribute('tabindex', '0');
      if (!(item as HTMLElement).dataset.action) return; // themes and presets have their own handlers
      const activate = (e: Event) => {
        e.stopPropagation();
        document.querySelectorAll('.win-menu-item.open').forEach(el => {
          el.classList.remove('open');
          (el as HTMLElement).setAttribute('aria-expanded', 'false');
        });
        const action = (item as HTMLElement).dataset.action;
        if (action) this.handleMenuAction(action);
      };
      item.addEventListener('click', activate);
      item.addEventListener('keydown', (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Enter' || ke.key === ' ') { ke.preventDefault(); activate(ke); }
      });
    });

    // Undo/redo buttons
    this.undoBtn.addEventListener('click', () => this.undo());
    this.redoBtn.addEventListener('click', () => this.redo());

    // Theme menu items — click + keyboard, and close the menu after choosing
    document.querySelectorAll('[data-theme]').forEach(item => {
      (item as HTMLElement).setAttribute('tabindex', '0');
      const activateTheme = (e: Event) => {
        e.stopPropagation();
        document.querySelectorAll('.win-menu-item.open').forEach(el => {
          el.classList.remove('open');
          (el as HTMLElement).setAttribute('aria-expanded', 'false');
        });
        this.applyTheme((item as HTMLElement).dataset.theme ?? 'aero', true);
      };
      item.addEventListener('click', activateTheme);
      item.addEventListener('keydown', (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Enter' || ke.key === ' ') { ke.preventDefault(); activateTheme(ke); }
      });
    });

    // Click the visualizer to change its colors
    document.getElementById('matrix-canvas')?.addEventListener('click', e => {
      const at = e.offsetX / (e.currentTarget as HTMLElement).clientWidth;
      this.boop(JINGLES[Math.max(0, Math.min(JINGLES.length - 1, Math.floor(at * JINGLES.length)))].kind, e.currentTarget as HTMLElement);
      this.vizColorIdx = (this.vizColorIdx + 1) % VIZ_SCHEMES.length;
      this.updateSidePanelColors();
      if (this.oscAnalyser) { this.startMatrixOsc(); } else { this.startMatrixIdle(); }
    });
    this.bindAddChannel();

    // Presets submenu items — support both click and keyboard activation
    document.querySelectorAll('[data-preset-idx]').forEach(item => {
      (item as HTMLElement).setAttribute('tabindex', '0');
      const activatePreset = (e: Event) => {
        e.stopPropagation();
        document.querySelectorAll('.win-menu-item.open').forEach(el => {
          el.classList.remove('open');
          (el as HTMLElement).setAttribute('aria-expanded', 'false');
        });
        const idx = parseInt((item as HTMLElement).dataset.presetIdx!, 10);
        const p = GEN_PRESETS[idx];
        if (p) this.applyPreset(p);
      };
      item.addEventListener('click', activatePreset);
      item.addEventListener('keydown', (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Enter' || ke.key === ' ') { ke.preventDefault(); activatePreset(ke); }
      });
    });

    document.getElementById('gen-btn')!.addEventListener('click', () => this.makeAnother());
    document.getElementById('midi-connect')?.addEventListener('click', () => void this.connectMIDI());
    document.getElementById('midi-record')?.addEventListener('click', () => void this.toggleMidiRecord());

    // Tap tempo
    let tapTimes: number[] = [];
    document.getElementById('tap-tempo-btn')!.addEventListener('click', () => {
      const now = Date.now();
      tapTimes = tapTimes.filter(t => now - t < 3000);
      tapTimes.push(now);
      if (tapTimes.length >= 2) {
        const intervals = tapTimes.slice(1).map((t, i) => t - tapTimes[i]);
        const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        const bpm = Math.round(60000 / avgInterval);
        const clamped = Math.max(40, Math.min(220, bpm));
        (document.getElementById('gen-bpm') as HTMLInputElement).value = String(clamped);
      }
    });

    const sparseSlider = document.getElementById('gen-sparseness') as HTMLInputElement;
    sparseSlider.addEventListener('input', () => {
      const v = parseFloat(sparseSlider.value);
      const pctText = `${Math.round(v * 100)}%`;
      sparseSlider.setAttribute('aria-valuetext', pctText);
    });

    // MIDI drop zone
    this.setupDropZone(this.midiDropZone, files => { if (files[0]) void this.loadMIDI(files[0]); });
    document.getElementById('midi-input')!.addEventListener('change', e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) void this.loadMIDI(f);
    });

    // SF2 drop zone — supports multiple files at once
    this.setupDropZone(this.sf2DropZone, async files => {
      for (let i = 0; i < files.length; i++) {
        if (files[i].name.toLowerCase().endsWith('.sf2')) await this.loadSF2(files[i]);
      }
    });
    document.getElementById('sf2-input')!.addEventListener('change', async e => {
      const files = (e.target as HTMLInputElement).files;
      if (files) for (let i = 0; i < files.length; i++) await this.loadSF2(files[i]);
      (e.target as HTMLInputElement).value = '';
    });
    this.sf2RandomBtn.addEventListener('click', () => this.randomizeSF2Presets());

    // Scramble sliders
    const trSlider = document.getElementById('sc-transpose') as HTMLInputElement;
    const vaSlider = document.getElementById('sc-variation') as HTMLInputElement;
    trSlider.addEventListener('input', () => {
      const v = parseInt(trSlider.value, 10);
      document.getElementById('sc-transpose-val')!.textContent = `${v > 0 ? '+' : ''}${v} oct`;
    });
    vaSlider.addEventListener('input', () => {
      document.getElementById('sc-variation-val')!.textContent = vaSlider.value;
    });
    this.scrambleBtn.addEventListener('click', () => this.runScrambler());

    // Swing slider
    this.swingSlider.addEventListener('input', () => {
      const v = parseFloat(this.swingSlider.value);
      const pct = Math.round(v / 0.33 * 100);
      document.getElementById('swing-val')!.textContent = `${pct}%`;
      if (this.scheduler) this.scheduler.swingAmount = v;
    });

    // Humanize
    document.getElementById('humanize-amount')!.addEventListener('input', e => {
      const v = parseFloat((e.target as HTMLInputElement).value);
      document.getElementById('humanize-val')!.textContent = `${Math.round(v * 100)}%`;
    });
    this.humanizeBtn.addEventListener('click', () => this.applyHumanize());

    // Reverb
    this.reverbWetSlider.addEventListener('input', () => {
      const wet = parseFloat(this.reverbWetSlider.value);
      document.getElementById('reverb-val')!.textContent = `${Math.round(wet * 100)}%`;
      const decay = parseFloat(this.reverbDecaySlider.value);
      this.sampler?.setReverbAmount(wet, decay);
    });
    this.reverbDecaySlider.addEventListener('input', () => {
      const decay = parseFloat(this.reverbDecaySlider.value);
      document.getElementById('reverb-decay-val')!.textContent = `${decay.toFixed(1)}s`;
      const wet = parseFloat(this.reverbWetSlider.value);
      if (wet > 0) this.sampler?.setReverbAmount(wet, decay);
    });

    // BPM input (rescale notes on change, including arrow keys)
    let bpmDebounce: number | null = null;
    const applyBPMChange = () => {
      const newBPM = parseInt(this.bpmInput.value, 10);
      if (!isNaN(newBPM) && newBPM >= 20 && newBPM <= 300) {
        const wasPlaying = this.state.isPlaying;
        this.rescaleBPM(newBPM);
        if (wasPlaying) this.startPlayback();
      }
    };
    this.bpmInput.addEventListener('change', applyBPMChange);
    this.bpmInput.addEventListener('input', () => {
      if (bpmDebounce) clearTimeout(bpmDebounce);
      bpmDebounce = window.setTimeout(applyBPMChange, 250);
    });
    this.bpmInput.addEventListener('keydown', e => { if (e.key === 'Enter') this.bpmInput.blur(); });

    // Gen BPM lock button
    const genBpmLockBtn = document.getElementById('gen-bpm-lock') as HTMLButtonElement;
    genBpmLockBtn?.addEventListener('click', () => {
      this.bpmLocked = !this.bpmLocked;
      genBpmLockBtn.classList.toggle('active', this.bpmLocked);
      genBpmLockBtn.setAttribute('aria-pressed', String(this.bpmLocked));
    });

    // Transport
    this.restartBtn.addEventListener('click', () => this.restartPlayback());
    this.playBtn.addEventListener('click',    () => this.togglePlay());
    this.stopBtn.addEventListener('click',    () => this.stopPlayback());
    document.getElementById('jam-btn')?.addEventListener('click', () => void this.toggleJamLoop());
    const metroBtn = document.getElementById('metro-btn') as HTMLButtonElement;
    metroBtn?.addEventListener('click', () => {
      this.metronomeOn = !this.metronomeOn;
      metroBtn.classList.toggle('active', this.metronomeOn);
      metroBtn.setAttribute('aria-pressed', String(this.metronomeOn));
      if (this.scheduler) this.scheduler.metronome = this.metronomeOn;
      this.setStatus('ok', this.metronomeOn ? 'Metronome on.' : 'Metronome off.');
    });
    this.downloadBtn.addEventListener('click', () => this.runDownload());
    this.wavBtn.addEventListener('click',      () => void this.exportAudio('once'));

    this.seekSlider.addEventListener('mousedown',  () => { this.isDraggingSeek = true; });
    this.seekSlider.addEventListener('touchstart', () => { this.isDraggingSeek = true; }, { passive: true });
    this.seekSlider.addEventListener('input', () => this.updateTimeDisplay(parseFloat(this.seekSlider.value)));
    this.seekSlider.addEventListener('change', () => {
      this.isDraggingSeek = false;
      this.seekTo(parseFloat(this.seekSlider.value));
    });

    const volSlider = document.getElementById('vol-slider') as HTMLInputElement;
    volSlider.addEventListener('input', () => {
      const v = parseFloat(volSlider.value);
      const pct = `${Math.round(v * 100)}%`;
      document.getElementById('vol-val')!.textContent = pct;
      volSlider.setAttribute('aria-valuetext', pct);
      this.sampler?.setVolume(v);
    });

    // FAQ modal close
    const closeFAQ = () => this.faqModal.classList.remove('open');
    document.getElementById('faq-close')!.addEventListener('click', closeFAQ);
    document.getElementById('faq-close-btn')!.addEventListener('click', closeFAQ);
    this.faqModal.addEventListener('click', e => { if (e.target === this.faqModal) closeFAQ(); });

    // About modal close
    const closeAbout = () => this.aboutModal.classList.remove('open');
    document.getElementById('about-close')!.addEventListener('click', closeAbout);
    document.getElementById('about-close-btn')!.addEventListener('click', closeAbout);
    this.aboutModal.addEventListener('click', e => { if (e.target === this.aboutModal) closeAbout(); });

    // Project load input
    this.projectLoadInput.addEventListener('change', e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) void this.loadProject(f);
    });

    // Channel controls
    this.bindChannelRowEvents();

    // Energy canvas wiring
    this.bindEnergyCanvas();

    // Motif lock wiring
    this.bindMotifLock();
  }

  private bindEnergyCanvas() {
    const canvas = document.getElementById('energy-canvas') as HTMLCanvasElement;
    if (!canvas) return;
    const POINTS = 20;
    let painting = false;

    const getX = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return Math.max(0, Math.min(POINTS - 1, Math.floor((e.clientX - rect.left) / canvas.width * POINTS)));
    };
    const getY = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / canvas.height));
    };
    const paintPoint = (e: MouseEvent) => {
      const xi = getX(e);
      if (this.energyCurve.length !== POINTS) {
        this.energyCurve = new Array(POINTS).fill(1);
      }
      this.energyCurve[xi] = getY(e);
      this.drawEnergyCanvas();
    };
    canvas.addEventListener('mousedown', e => { painting = true; paintPoint(e); });
    canvas.addEventListener('mousemove', e => { if (painting) paintPoint(e); });
    document.addEventListener('mouseup', () => { painting = false; });

    document.getElementById('energy-reset')?.addEventListener('click', () => {
      this.energyCurve = [];
      this.drawEnergyCanvas();
    });

    this.drawEnergyCanvas();
  }

  private drawEnergyCanvas() {
    const canvas = document.getElementById('energy-canvas') as HTMLCanvasElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, W, H);

    const POINTS = 20;
    const curve = this.energyCurve.length === POINTS ? this.energyCurve : new Array(POINTS).fill(1);
    const stepW = W / POINTS;

    ctx.strokeStyle = '#4af';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < POINTS; i++) {
      const x = i * stepW + stepW / 2;
      const y = H - curve[i] * H;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Draw dots
    ctx.fillStyle = '#4af';
    for (let i = 0; i < POINTS; i++) {
      const x = i * stepW + stepW / 2;
      const y = H - curve[i] * H;
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private getEnergyMultiplier(barIndex: number, totalBars: number): number {
    if (this.energyCurve.length !== 20) return 1.0;
    const t = totalBars <= 1 ? 0 : barIndex / (totalBars - 1);
    const pos = t * 19; // 0..19
    const lo = Math.floor(pos);
    const hi = Math.min(19, lo + 1);
    const frac = pos - lo;
    return this.energyCurve[lo] * (1 - frac) + this.energyCurve[hi] * frac;
  }

  private bindMotifLock() {
    const container = document.getElementById('motif-btns')!;
    const canvas = document.getElementById('motif-canvas') as HTMLCanvasElement;
    const DEGREE_NAMES = ['1','2','3','4','5','6','7'];
    const DEGREE_COLORS = ['#e87','#eb7','#af7','#7cf','#87e','#f7a','#7ea'];

    const drawMotifCanvas = () => {
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (this.lockedMotif.length === 0) {
        ctx.fillStyle = '#999'; ctx.font = '10px sans-serif';
        ctx.fillText('no hook yet', 4, 14); return;
      }
      const w = canvas.width / Math.max(this.lockedMotif.length, 4);
      this.lockedMotif.forEach((deg, i) => {
        // Map degree 0-6 to vertical position (higher degree = higher)
        const y = canvas.height - 4 - (deg / 6) * (canvas.height - 8);
        ctx.fillStyle = DEGREE_COLORS[deg];
        ctx.fillRect(i * w + 1, y - 3, w - 2, 6);
        // Connect dots with a line
        if (i > 0) {
          const prevDeg = this.lockedMotif[i - 1];
          const py = canvas.height - 4 - (prevDeg / 6) * (canvas.height - 8);
          ctx.strokeStyle = '#666'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo((i - 0.5) * w, py); ctx.lineTo((i + 0.5) * w, y); ctx.stroke();
        }
      });
    };

    for (let i = 0; i < 7; i++) {
      const btn = document.createElement('button');
      btn.textContent = DEGREE_NAMES[i];
      btn.className = 'btn-sm';
      btn.setAttribute('aria-label', `Add step ${DEGREE_NAMES[i]} to the hook`);
      btn.style.cssText = `background:${DEGREE_COLORS[i]}44;border-color:${DEGREE_COLORS[i]}`;
      btn.addEventListener('click', () => {
        if (this.lockedMotif.length >= 8) return;
        this.lockedMotif.push(i);
        drawMotifCanvas();
      });
      container.appendChild(btn);
    }

    // Preset archetypes: one-click motif patterns
    const ARCHETYPES: Record<string, number[]> = {
      'motif-preset-hook':     [0, 4, 3, 2],       // leap to 5th, stepwise descent
      'motif-preset-hero':     [0, 1, 2, 4],       // rising stepwise to 5th
      'motif-preset-sad':      [4, 2, 1, 0],       // descending from 5th to root
      'motif-preset-wave':     [0, 2, 4, 2, 0],    // arch up and back
      'motif-preset-fanfare':  [0, 2, 4, 6, 4],    // arpeggio up through 7th, partial descent
      'motif-preset-quest':    [0, 1, 2, 3, 5],    // stepwise rise, lands on 6th (unresolved)
      'motif-preset-boss':     [6, 4, 0, 6, 4],    // dark — starts on 7th, drops to root, repeats
      'motif-preset-chase':    [0, 4, 2, 6, 4],    // active leaping: root→5th→3rd→7th→5th
      'motif-preset-bounce':   [0, 4, 0, 4],       // root-5th ostinato
      'motif-preset-march':    [0, 0, 2, 4],       // repeated note then rise (march feel)
      'motif-preset-jazz':     [0, 2, 4, 6],       // maj7 arpeggio outline
      'motif-preset-skip':     [0, 3, 1, 4, 2],    // playful alternating leaps
      'motif-preset-lullaby':  [2, 1, 0, 1, 2],    // gentle rocking: 3rd→2nd→root→2nd→3rd
      'motif-preset-tumble':   [4, 6, 3, 1, 0],    // long fall from 5th through 7th down to root
      'motif-preset-spiral':   [0, 2, 1, 3, 2, 4], // winding upward: step up, step back, repeat
      'motif-preset-taunt':    [0, 0, 3, 2, 0],    // repeated root jab then 4th drop (nyah-nyah)
      'motif-preset-triumph':  [0, 4, 4, 6, 5, 4], // 5th, sustained, then descend with flair
      'motif-preset-lament':   [0, 6, 5, 3, 2],    // chromatic descent using 7th-6th-4th-3rd
      'motif-preset-panic':    [0, 4, 1, 5, 2, 6], // wild alternating leaps — jagged, tense
      'motif-preset-creep':    [0, 1, 0, 6, 0],    // neighbor tone oscillation around root
      // silly
      'motif-preset-hiccup':   [0, 0, 4, 0, 0, 6], // stuttery repeats with surprise leaps
      'motif-preset-boing':    [0, 6, 0, 6, 0],    // giant bounces between root and 7th
      'motif-preset-wobbly':   [0, 1, 0, 2, 0, 3], // wobbles up one step at a time from root
      'motif-preset-dizzy':    [0, 3, 5, 2, 0, 3], // spins in circles, never settles
      // weird
      'motif-preset-glitch':   [0, 6, 1, 5, 2, 4], // alternates between high and low extremes
      'motif-preset-alien':    [0, 3, 6, 3, 6, 3], // tritone / whole-tone oscillation
      'motif-preset-trance':   [0, 0, 0, 0, 5, 0], // hypnotic repeats then sudden 6th jump
      'motif-preset-backwards':[6, 4, 2, 0, 2, 4], // descends then climbs back — reversed arch
      // new
      'motif-preset-dream':    [0, 2, 5, 4, 6, 4], // floaty: root→3rd→6th→5th→7th→5th
      'motif-preset-clock':    [0, 2, 0, 2, 0, 4], // tick-tock: alternating root + step
      'motif-preset-prayer':   [4, 3, 2, 0, 2, 4], // arch resolving to root — reverent
      'motif-preset-stomp':    [0, 0, 0, 4, 0, 0], // grounded: three root hits, leap, return
      'motif-preset-moonwalk': [4, 3, 2, 3, 4, 3], // gliding back-and-forth around the 5th
      'motif-preset-stutter':  [0, 0, 2, 0, 0, 4], // two quick repeats then a step-up pair
      'motif-preset-sneak':    [0, 1, 2, 1, 0, 6], // creeping up then sudden leap down
      'motif-preset-cry':      [4, 4, 3, 2, 1, 0], // falling from 5th, each note lower
      'motif-preset-dance':    [0, 2, 4, 2, 4, 6], // bright upward staircase
      'motif-preset-signal':   [0, 4, 0, 4, 6, 4], // call-and-response
      'motif-preset-pendulum': [2, 4, 2, 0, 2, 4], // swinging around the 3rd
      'motif-preset-gallop':   [0, 0, 4, 0, 0, 6], // dotted-rhythm feel
      // 3-note (short, punchy)
      'motif-preset-jab':      [0, 4, 0],           // root → 5th → back, one punch
      'motif-preset-sigh':     [4, 2, 0],           // gentle fall from 5th to root
      'motif-preset-call':     [0, 2, 4],           // three rising steps, open question
      'motif-preset-drop':     [6, 3, 0],           // big drop from 7th through 4th to root
      'motif-preset-ping':     [0, 6, 4],           // root, leap high, settle on 5th
      // 8-note (long flowing phrases)
      'motif-preset-journey':  [0, 1, 2, 4, 3, 2, 1, 0], // rise to 5th then full descent
      'motif-preset-thunder':  [0, 0, 4, 4, 0, 0, 6, 4], // doubled heavy hits, climax, resolve
      'motif-preset-hymn':     [0, 2, 4, 3, 2, 4, 6, 4], // chorale arch with 7th peak
      'motif-preset-river':    [0, 2, 1, 3, 2, 4, 3, 5], // stepwise flowing upward
      'motif-preset-orbit':    [0, 3, 6, 4, 2, 5, 3, 0], // wide spiral back to root
      'motif-preset-groove':   [0, 0, 4, 2, 0, 0, 6, 4], // funky repeats with inner movement
    };

    // Wire archetype dropdown
    const archetypeSel = document.getElementById('archetype-sel') as HTMLSelectElement;
    archetypeSel.addEventListener('change', () => {
      const key = archetypeSel.value;
      if (!key || !ARCHETYPES[key]) {
        this.lockedMotif = [];
      } else {
        this.lockedMotif = [...ARCHETYPES[key]];
      }
      drawMotifCanvas();
    });

    // Wire arp style dropdown
    const arpSelEl = document.getElementById('arp-style-sel') as HTMLSelectElement;
    arpSelEl.addEventListener('change', () => {
      this.arpStyleOverride = arpSelEl.value || 'auto';
    });

    // Wire arch+arp randomize toggle
    const archRandBtn = document.getElementById('arch-rand-toggle') as HTMLButtonElement;
    const updateArchRandBtn = () => {
      archRandBtn.classList.toggle('active', this.randomizeArchAndArp);
      archRandBtn.setAttribute('aria-pressed', String(this.randomizeArchAndArp));
    };
    archRandBtn.addEventListener('click', () => {
      this.randomizeArchAndArp = !this.randomizeArchAndArp;
      updateArchRandBtn();
    });
    updateArchRandBtn();

    // Wire clear button (clears both dropdown selection and manual motif lock)
    document.getElementById('arch-clear')!.addEventListener('click', () => {
      this.lockedMotif = [];
      archetypeSel.value = '';
      drawMotifCanvas();
    });

    drawMotifCanvas();

    // Steering buttons — Bright / Focused / Cinematic / Lush / Punchy / Lofi
    const steerButtons: Record<string, 'bright' | 'focused' | 'cinematic' | 'lush' | 'punchy' | 'lofi'> = {
      'steer-bright':    'bright',
      'steer-focused':   'focused',
      'steer-cinematic': 'cinematic',
      'steer-lush':      'lush',
      'steer-punchy':    'punchy',
      'steer-lofi':      'lofi',
    };

    // Global post-gen buttons
    // Swing is a real toggle — lights up when active, removes swing when clicked again
    const swingBtn = document.getElementById('global-swing') as HTMLButtonElement;
    const updateSwingBtn = () => {
      swingBtn.classList.toggle('active', this.swingActive);
      swingBtn.setAttribute('aria-pressed', String(this.swingActive));
    };
    swingBtn.addEventListener('click', () => { this.globalSwing(); updateSwingBtn(); });

    // One-shot buttons flash briefly on click to confirm the action
    const flashBtn = (id: string, action: () => void) => {
      const btn = document.getElementById(id) as HTMLButtonElement | null;
      if (!btn) return;
      btn.addEventListener('click', () => {
        action();
        btn.classList.add('active');
        setTimeout(() => btn.classList.remove('active'), 400);
      });
    };
    flashBtn('global-compress',   () => this.globalCompress());
    flashBtn('global-swell',      () => this.globalSwell());
    flashBtn('global-doubletime', () => this.globalTimeStretch(0.5, '2x Time'));
    flashBtn('global-halftime',   () => this.globalTimeStretch(2.0, 'Half Time'));
    flashBtn('global-quantize',   () => this.globalQuantize());
    const updateSteerBtns = () => {
      for (const [id, mode] of Object.entries(steerButtons)) {
        const btn = document.getElementById(id) as HTMLButtonElement;
        const active = this.steeringMode === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    };
    for (const [id, mode] of Object.entries(steerButtons)) {
      document.getElementById(id)!.addEventListener('click', () => {
        this.steeringMode = this.steeringMode === mode ? null : mode;
        updateSteerBtns();
        this.setStatus('ok', this.steeringMode
          ? `The next song will lean ${this.steeringMode}.`
          : 'Steering off.');
      });
    }
    this.refreshSteer = updateSteerBtns;
    updateSteerBtns();

    // Inspector + export buttons
    document.getElementById('copy-seed-btn')!.addEventListener('click', () => {
      if (!this.song.config) { this.setStatus('err', 'Make a song first.'); return; }
      void this.copyText(String(this.lastSeed), `Seed ${this.lastSeed} copied. To share the whole song, use Share.`);
    });
    document.getElementById('use-seed-btn')!.addEventListener('click', () => this.runGenerator({ useSeed: true }));
    (document.getElementById('seed-input') as HTMLInputElement).addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') this.runGenerator({ useSeed: true });
    });
  }

  // Reads the seed input box. Returns a parsed seed number, or undefined for a
  // fresh random seed (empty box). Non-numeric input is ignored (treated as random).
  private readSeedInput(): number | undefined {
    const el = document.getElementById('seed-input') as HTMLInputElement | null;
    if (!el) return undefined;
    const raw = el.value.trim();
    if (raw === '') return undefined;
    const n = Number(raw);
    if (!Number.isFinite(n)) return undefined;
    return n >>> 0;
  }

  private updateInspector() {
    const arrowMap: [number, string][] = [[-3,'↓↓'],[-2,'↓'],[-1,'↘'],[0,'→'],[1,'↗'],[2,'↑'],[3,'↑↑']];
    const arrow = (v: number) => arrowMap.find(([k]) => k === v)?.[1] ?? (v > 0 ? `+${v}` : `${v}`);
    const motifStr = this.lastMotifIntervals.map(arrow).join(' ');
    (document.getElementById('seed-display') as HTMLElement).textContent = `seed: ${this.lastSeed}`;
    (document.getElementById('motif-inspector') as HTMLElement).textContent = `hook: ${motifStr || 'free'}`;
  }

  // ── Menu action dispatch ───────────────────────────────────────

  private handleMenuAction(action: string) {
    switch (action) {
      case 'new-project':      this.newProject(); break;
      case 'load-project':     this.projectLoadInput.click(); break;
      case 'save-project':     this.saveProject(); break;
      case 'quick-ambient':    this.quickGenerate({ mode:'ambient', bpm:72,  scale:'lydian',          generateNoise:false }); break;
      case 'quick-battle':     this.quickGenerate({ mode:'battle',  bpm:183, scale:'minor',            generateNoise:true  }); break;
      case 'quick-town':       this.quickGenerate({ mode:'mid',     bpm:110, scale:'major',            generateNoise:true  }); break;
      case 'quick-jazz':       this.quickGenerate({ mode:'mid',     bpm:105, scale:'dorian',           generateNoise:true  }); break;
      case 'quick-dream':      this.quickGenerate({ mode:'ambient', bpm:60,  scale:'wholeTone',        generateNoise:false }); break;
      case 'open-code':        this.openShareModal(true); break;
      case 'share':            this.openShareModal(false); break;
      case 'more-bars':        this.addMoreBars(16); break;
      case 'random-preset':    this.randomAndGenerate(); break;
      case 'show-faq':         this.faqModal.classList.add('open'); break;
      case 'show-about':       this.aboutModal.classList.add('open'); break;
      case 'show-tour':        this.startTour(); break;
      case 'visit-site':       window.open('https://bloopmaker.net', '_blank', 'noopener'); break;
    }
  }

  private bindChannelRowEvents() {
    const visibleChannels = this.visibleChannelIds();
    for (const id of visibleChannels) {
      this.muteBtns[id]?.addEventListener('click',     () => this.toggleMute(id));
      this.soloBtns[id]?.addEventListener('click',     () => this.toggleSolo(id));
      document.getElementById(`midi-arm-${id}`)?.addEventListener('click', () => this.armMidiChannel(id));
      document.getElementById(`clear-${id}`)?.addEventListener('click', () => this.clearChannel(id));
      this.regenBtns[id]?.addEventListener('click',    () => this.regenChannel(id));
      document.getElementById(`simplify-${id}`)?.addEventListener('click',   () => this.simplifyChannel(id));
      document.getElementById(`ghost-${id}`)?.addEventListener('click',      () => this.channelVelocityShift(id, -25, 'Ghosted'));
      document.getElementById(`boost-${id}`)?.addEventListener('click',      () => this.channelVelocityShift(id, +20, 'Boosted'));
      document.getElementById(`staccato-${id}`)?.addEventListener('click',   () => this.channelGate(id, 0.40, 'Staccato'));
      document.getElementById(`legato-${id}`)?.addEventListener('click',     () => this.channelGate(id, 0.95, 'Legato'));
      document.getElementById(`harmonize-${id}`)?.addEventListener('click',  () => this.harmonizeChannel(id));
      document.getElementById(`retrograde-${id}`)?.addEventListener('click', () => this.retrogradeChannel(id));
      document.getElementById(`oct-up-${id}`)?.addEventListener('click',     () => this.channelOctave(id, +12));
      document.getElementById(`oct-dn-${id}`)?.addEventListener('click',     () => this.channelOctave(id, -12));
      this.exportChBtns[id]?.addEventListener('click', () => this.exportChannel(id));
      this.editBtns[id]?.addEventListener('click',     () => this.toggleChannelEdit(id));
      this.attachScrubHandler(id);
      document.getElementById(`roll-prev-${id}`)?.addEventListener('click', () => this.turnPage(id, -1));
      document.getElementById(`roll-next-${id}`)?.addEventListener('click', () => this.turnPage(id, 1));
      document.getElementById(`roll-all-${id}`)?.addEventListener('click', () => { this.pianoRollZoom.delete(id); this.drawPianoRoll(id); });
      document.getElementById(`export-wav-${id}`)?.addEventListener('click', () => void this.exportAudio('part', id));
      const lockBtn = document.getElementById(`lock-${id}`) as HTMLButtonElement;
      lockBtn?.addEventListener('click', () => {
        this.channelLocked[id] = !this.channelLocked[id];
        lockBtn.classList.toggle('active', !!this.channelLocked[id]);
        lockBtn.setAttribute('aria-pressed', String(!!this.channelLocked[id]));
      });
      const lineBtn = document.getElementById(`volline-${id}`);
      lineBtn?.addEventListener('click', () => {
        const on = document.getElementById(`row-${id}`)!.classList.toggle('drawing-volume');
        lineBtn.classList.toggle('active', on);
        lineBtn.setAttribute('aria-pressed', String(on));
      });
      const volValEl = document.getElementById(`chvol-val-${id}`);
      if (volValEl) {
        const adjVol = (delta: number) => {
          this.channelVolValues[id] = Math.max(0, Math.min(1, (this.channelVolValues[id] ?? 1) + delta));
          volValEl.textContent = `${Math.round(this.channelVolValues[id] * 100)}%`;
          this.sampler?.setChannelVolume(id, this.channelVolValues[id]);
        };
        document.getElementById(`chvol-dn-${id}`)?.addEventListener('click', () => adjVol(-0.05));
        document.getElementById(`chvol-up-${id}`)?.addEventListener('click', () => adjVol(0.05));
      }
      const sparseEl    = document.getElementById(`sparse-${id}`) as HTMLInputElement;
      sparseEl?.addEventListener('input', () => {
        const v = parseFloat(sparseEl.value);
        this.channelSparseValues[id] = v;
        sparseEl.setAttribute('aria-valuetext', `${Math.round(v * 100)}%`);
      });
      const sf2SrcEl = document.getElementById(`sf2-src-${id}`) as HTMLSelectElement;
      sf2SrcEl?.addEventListener('change', () => {
        const idx = parseInt(sf2SrcEl.value, 10);
        this.channelSF2Idx[id] = idx;
        this.sampler?.setChannelSF2(id, idx);
        this.updateChannelInstrumentSelector(id, true);
      });
      document.getElementById(`tr-up-${id}`)?.addEventListener('click',     () => this.transposeChannel(id, 1));
      document.getElementById(`tr-dn-${id}`)?.addEventListener('click',     () => this.transposeChannel(id, -1));
      this.selects[id]?.addEventListener('change', e => {
        this.state.channels[id].presetIndex = parseInt((e.target as HTMLSelectElement).value, 10);
      });
      const styleEl = document.getElementById(`style-${id}`) as HTMLSelectElement;
      if (styleEl) {
        styleEl.value = this.channelStyle[id] ?? 'auto';
        styleEl.addEventListener('change', () => {
          this.channelStyle[id] = styleEl.value;
          if (['extra1','extra2','extra3'].includes(id)) {
            this.extraChannelRoles[id] = styleEl.value;
          }
        });
      }
      const adjPan = (delta: number) => {
        const cur = Math.round((this.channelPanValues[id] ?? 0) * 100);
        const next = Math.max(-100, Math.min(100, cur + delta));
        this.channelPanValues[id] = next / 100;
        if (this.panValEls[id]) this.panValEls[id].textContent = formatPan(next);
        this.sampler?.setChannelPan(id, next / 100);
      };
      document.getElementById(`pan-dn-${id}`)?.addEventListener('click', () => adjPan(-10));
      document.getElementById(`pan-up-${id}`)?.addEventListener('click', () => adjPan(10));
      if (['extra1','extra2','extra3'].includes(id)) {
        document.getElementById(`remove-ch-${id}`)?.addEventListener('click', () => this.removeChannel(id));
      }
    }
  }

  private removeChannel(id: ChannelId) {
    this.pushHistory();
    if (this.soloedChannel === id) this.toggleSolo(id);
    this.volAuto.clear(id);
    this.activeExtraChannels.delete(id);
    delete this.extraChannelRoles[id as keyof typeof this.extraChannelRoles];
    this.state.channels[id].notes = [];
    // Clear stale DOM refs
    (this.selects as Record<string,unknown>)[id] = null;
    (this.muteBtns as Record<string,unknown>)[id] = null;
    (this.soloBtns as Record<string,unknown>)[id] = null;
    (this.regenBtns as Record<string,unknown>)[id] = null;
    (this.exportChBtns as Record<string,unknown>)[id] = null;
    (this.editBtns as Record<string,unknown>)[id] = null;
    this.rerenderChannelsList();
    this.updateAllCanvases();
    this.updateNoteCountBadges();
  }

  private rerenderChannelsList() {
    const list = document.getElementById('channels-list');
    if (!list) return;
    list.innerHTML = CHANNELS
      .filter(id => !['extra1','extra2','extra3'].includes(id) || this.activeExtraChannels.has(id))
      .map(id => this.renderChannelRow(id)).join('') +
      this.renderAddChannel();
    // Re-cache DOM refs for newly rendered channels
    for (const id of CHANNELS) {
      const canvas = document.getElementById(`canvas-${id}`) as HTMLCanvasElement;
      if (canvas) this.canvases[id] = canvas;
      const sel = document.getElementById(`select-${id}`) as HTMLSelectElement;
      if (sel) this.selects[id] = sel;
      const mute = document.getElementById(`mute-${id}`) as HTMLButtonElement;
      if (mute) this.muteBtns[id] = mute;
      const solo = document.getElementById(`solo-${id}`) as HTMLButtonElement;
      if (solo) this.soloBtns[id] = solo;
      const regen = document.getElementById(`regen-${id}`) as HTMLButtonElement;
      if (regen) this.regenBtns[id] = regen;
      const exportCh = document.getElementById(`export-ch-${id}`) as HTMLButtonElement;
      if (exportCh) this.exportChBtns[id] = exportCh;
      const edit = document.getElementById(`edit-${id}`) as HTMLButtonElement;
      if (edit) this.editBtns[id] = edit;
      const noteCount = document.getElementById(`count-${id}`);
      if (noteCount) this.noteCountEls[id] = noteCount;
      const panVal = document.getElementById(`pan-val-${id}`);
      if (panVal) this.panValEls[id] = panVal;
      const va = document.getElementById(`volauto-${id}`) as HTMLCanvasElement;
      if (va) this.volAuto.bindCanvas(id, va);
    }
    this.volAuto.setDuration(this.state.duration);
    this.bindChannelRowEvents();
    this.populateInstrumentSelectors();
    this.updateSF2List();
    // The rebuilt HTML starts blank — redraw the existing notes and restore toggle
    // states so adding a channel never appears to wipe the song.
    this.watchCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.editingChannels.clear();
    for (const id of CHANNELS) {
      const muted = this.state.channels[id].muted;
      document.getElementById(`row-${id}`)?.classList.toggle('muted', muted);
      if (this.muteBtns[id]) this.muteBtns[id].textContent = muted ? 'Unmute' : 'Mute';
      this.soloBtns[id]?.classList.toggle('active', this.soloedChannel === id);
      this.muteBtns[id]?.classList.toggle('active', !!this.state.channels[id].muted);
      document.getElementById(`lock-${id}`)?.classList.toggle('active', !!this.channelLocked[id]);
      document.getElementById(`midi-arm-${id}`)?.classList.toggle('active', this.midiArmedChannels.has(id));
    }
    this.bindAddChannel();
  }

  // ── Dark mode ────────────────────────────────────────────────

  private applyTheme(theme: string, save: boolean) {
    this.currentTheme = theme;
    const isDark = theme === 'dark';
    document.body.classList.remove('theme-bloop', 'theme-neon', 'theme-amber', 'theme-green', 'theme-campfire', 'theme-matrix', 'theme-twilight', 'theme-arctic', 'theme-sunset', 'theme-ocean', 'theme-cyber', 'theme-paper', 'theme-sakura', 'theme-mint');
    // 'dark' is the body.dark overlay (the look the toolbar Dark button gives); other
    // themes are palette classes and turn the overlay off.
    document.body.classList.toggle('dark', isDark);
    if (!isDark && theme !== 'aero') document.body.classList.add(`theme-${theme}`);
    document.querySelectorAll('[data-theme]').forEach(btn => {
      const isActive = (btn as HTMLElement).dataset.theme === theme;
      btn.classList.toggle('active', isActive);
      (btn as HTMLElement).setAttribute('aria-pressed', String(isActive));
    });
    this.updateSidePanelColors();
    if (save) {
      localStorage.setItem('bloopTheme', theme);
      localStorage.setItem('bloopDark', isDark ? '1' : '0');
    }
  }

  private injectSidePanels() {
    const makePanel = (side: 'left' | 'right') => {
      const div = document.createElement('div');
      div.className = `ascii-side ascii-side-${side}`;
      div.id = `ascii-side-${side}`;
      const chars = this.vizCharPool.slice(0, 7);
      chars.forEach((ch, i) => {
        const span = document.createElement('span');
        span.textContent = ch;
        span.style.animationDelay = `${(i / chars.length) * 4}s`;
        span.style.animationDuration = `${3 + i * 0.4}s`;
        div.appendChild(span);
      });
      document.body.appendChild(div);
    };
    makePanel('left');
    makePanel('right');
    this.updateSidePanelColors();
  }

  private updateSidePanelColors() {
    const scheme = VIZ_SCHEMES[this.vizColorIdx];
    const [r, g, b] = scheme.r < 0
      ? [100, 200, 255]
      : [scheme.r, scheme.g, scheme.b];
    const color = `rgba(${r},${g},${b},0.35)`;
    document.querySelectorAll('.ascii-side span').forEach(s => {
      (s as HTMLElement).style.color = color;
    });
  }

  // ── BPM rescaling ────────────────────────────────────────────

  private rescaleBPM(newBPM: number) {
    const oldBPM = this.state.bpm;
    if (newBPM === oldBPM) return;
    this.pushHistory();
    const scale = oldBPM / newBPM;
    for (const id of CHANNELS) {
      this.state.channels[id].notes = this.state.channels[id].notes.map(n => ({
        ...n,
        time:     Math.max(0, n.time * scale),
        duration: Math.max(0.01, n.duration * scale),
      }));
    }
    this.state.duration *= scale;
    this.state.bpm = newBPM;
    this.keepBeat();
    if (this.scheduler) { this.scheduler.stop(); this.state.isPlaying = false; }
    this.currentTime = 0;
    this.seekSlider.max   = String(this.state.duration);
    this.seekSlider.value = '0';
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.updateTimeDisplay(0);
    this.setStatus('ok', `Speed is now ${newBPM} BPM.`);
  }

  // ── Channel pan ───────────────────────────────────────────────

  private setChannelPan(id: ChannelId, pan: number) {
    const clamped = Math.max(-1, Math.min(1, pan));
    this.channelPanValues[id] = clamped;
    this.sampler?.setChannelPan(id, clamped);
    const intVal = Math.round(clamped * 100);
    if (this.panValEls[id])  this.panValEls[id].textContent = formatPan(intVal);
  }

  private applyAllPans() {
    for (const id of CHANNELS) {
      this.sampler?.setChannelPan(id, this.channelPanValues[id]);
    }
  }

  // ── Project save / load / new ─────────────────────────────────

  private newProject() {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (hasNotes && !confirm('Start fresh? Your song stays on the shelf, but hand edits are lost unless you save a project.')) return;
    this.stopPlayback();
    this.pushHistory();
    for (const id of CHANNELS) this.state.channels[id].notes = [];
    this.state.duration = 0;
    this.state.inputType = 'none';
    this.volAuto.reset();
    this.setSong(NO_SONG);
    this.bpmInput.value = '';
    this.seekSlider.max   = '300';
    this.seekSlider.value = '0';
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.updateTimeDisplay(0);
    this.currentTime = 0;
    this.setStatus('ok', 'Fresh start! Pick a mood.');
  }

  private saveProject() {
    if (this.demoGate('Project save')) return;
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (!hasNotes) { this.setStatus('err', 'Nothing to save yet!'); return; }
    this.saveFile(this.projectFile(), `${this.fileName()}.bloop`, 'application/json');
    this.setStatus('ok', 'Project saved. Open it again from the File menu in the Studio.');
  }

  private projectFile(): Uint8Array {
    const project: BloopProject = {
      version: 1,
      bpm: this.state.bpm,
      duration: this.state.duration,
      channels: {} as Record<string, NoteEvent[]>,
      channelPresets: {} as Record<string, number>,
      channelPans: {} as Record<string, number>,
      channelVolumes: { ...this.channelVolValues },
      channelFonts: {},
      title: this.song.title,
      code: this.song.code || undefined,
    };
    for (const id of CHANNELS) {
      project.channels[id]       = this.state.channels[id].notes;
      project.channelPresets![id] = this.state.channels[id].presetIndex;
      project.channelPans![id]    = this.channelPanValues[id];
      project.channelFonts![id]   = this.loadedSF2s[this.channelSF2Idx[id] ?? 0]?.name ?? CHIP_FONT_NAME;
    }
    return new TextEncoder().encode(JSON.stringify(project));
  }

  private async loadProject(file: File) {
    try {
      const text = await file.text();
      const project: BloopProject = JSON.parse(text);
      if (project.version !== 1 || !project.channels || !(project.bpm > 0) || !(project.duration >= 0)) {
        throw new Error('Invalid .bloop file format');
      }
      const isNote = (n: NoteEvent) => [n?.time, n?.duration, n?.midi, n?.velocity].every(Number.isFinite);
      this.stopPlayback();
      this.pushHistory();
      this.state.bpm      = project.bpm;
      this.state.duration = project.duration;
      this.state.inputType = 'midi';
      this.volAuto.reset();
      for (const id of ['extra1', 'extra2', 'extra3'] as ChannelId[]) {
        if (project.channels[id]?.length) this.activeExtraChannels.add(id);
      }
      let missingFont = '';
      for (const id of CHANNELS) {
        this.state.channels[id].notes = (project.channels[id] ?? []).filter(isNote).map(n => ({ ...n }));
        const fontName = project.channelFonts?.[id];
        const font = this.loadedSF2s.findIndex(f => f.name === fontName);
        if (font < 0) missingFont = fontName ?? 'its own soundfont';
        // Without the original font, fall back to the closest built-in sound.
        this.channelSF2Idx[id] = Math.max(0, font);
        this.state.channels[id].presetIndex = font >= 0 ? project.channelPresets?.[id] ?? -1 : -1;
        if (typeof project.channelPans?.[id] === 'number') this.channelPanValues[id] = Math.max(-1, Math.min(1, project.channelPans[id]));
        if (typeof project.channelVolumes?.[id] === 'number') this.channelVolValues[id] = Math.max(0, Math.min(1, project.channelVolumes[id]));
      }
      this.sampler = null; // rebuilt on the next play with the loaded settings
      const recipe = project.code ? decodeRecipe(project.code) : null;
      this.setSong({
        title: (typeof project.title === 'string' && project.title.trim().slice(0, 60)) || file.name.replace(/\.bloop$/i, ''),
        config: recipe?.config ?? null,
        scale: recipe ? generate(recipe.config).scaleType : null,
        vibe: recipe?.vibe, sounds: recipe?.sounds, code: recipe ? project.code! : '', edited: true,
      });
      this.rerenderChannelsList();
      this.bpmInput.value   = String(Math.round(project.bpm));
      this.seekSlider.max   = String(project.duration);
      this.seekSlider.value = '0';
      this.updateAllCanvases();
      this.updateNoteCountBadges();
      this.updateTransportButtons();
      this.updateTimeDisplay(0);
      this.currentTime = 0;
      this.setStatus('ok', missingFont ? `Opened ${file.name}. It used sounds from ${missingFont}, so I picked built-in ones.` : `Opened ${file.name}. Press play!`);
    } catch (err) {
      this.setStatus('err', `Failed to load project: ${(err as Error).message}`);
    }
    this.projectLoadInput.value = '';
  }

  // ── Quick generate / add bars ─────────────────────────────────

  private applyPreset(p: GenPreset) { this.quickGenerate(p, p.label); }

  private quickGenerate(p: Omit<GenPreset, 'label'>, name?: string) {
    this.setVibe(undefined);
    this.genMode = p.mode;
    const defaults: Partial<Record<GenMode, number>> = { ambient: 0.5, battle: 0.1, jazzy: 0.35, funky: 0.25, silly: 0.15 };
    this.setControls({ bpm: p.bpm, scale: p.scale, drums: p.generateNoise, sparseness: p.sparseness ?? defaults[p.mode] ?? 0.4 });
    this.runGenerator({ sounds: soundsForMode(p.mode), note: name });
  }

  private randomAndGenerate() {
    if (this.randomizeArchAndArp) {
      // Pick a random archetype (all archetypes — 3-note, 4-note, 6-note, 8-note)
      const archetypeValues = [
        // 3-note
        [0, 4, 0], [4, 2, 0], [0, 2, 4], [6, 3, 0], [0, 6, 4],
        // 4-note
        [0, 4, 3, 2], [0, 1, 2, 4], [4, 2, 1, 0], [0, 2, 4, 6], [0, 0, 2, 4],
        [0, 4, 0, 4], [6, 4, 0, 4], [0, 0, 0, 4], [0, 4, 2, 0], [4, 3, 2, 0],
        // 5-6-note
        [0, 2, 4, 2, 0], [0, 2, 4, 6, 4], [0, 1, 2, 3, 5], [6, 4, 0, 6, 4],
        [0, 4, 2, 6, 4], [0, 3, 1, 4, 2], [2, 1, 0, 1, 2], [4, 6, 3, 1, 0],
        [0, 2, 1, 3, 2, 4], [0, 0, 3, 2, 0], [0, 4, 4, 6, 5, 4], [0, 6, 5, 3, 2],
        [0, 4, 1, 5, 2, 6], [0, 1, 0, 6, 0], [0, 0, 4, 0, 0, 6], [0, 6, 0, 6, 0],
        [0, 1, 0, 2, 0, 3], [0, 3, 5, 2, 0, 3], [0, 6, 1, 5, 2, 4], [0, 3, 6, 3, 6, 3],
        [0, 0, 0, 0, 5, 0], [6, 4, 2, 0, 2, 4], [0, 2, 5, 4, 6, 4], [0, 2, 0, 2, 0, 4],
        [4, 3, 2, 0, 2, 4], [0, 0, 0, 4, 0, 0], [4, 3, 2, 3, 4, 3], [0, 0, 2, 0, 0, 4],
        [0, 1, 2, 1, 0, 6], [4, 4, 3, 2, 1, 0], [0, 2, 4, 2, 4, 6], [0, 4, 0, 4, 6, 4],
        [2, 4, 2, 0, 2, 4], [0, 0, 4, 0, 0, 6],
        // 8-note
        [0, 1, 2, 4, 3, 2, 1, 0], [0, 0, 4, 4, 0, 0, 6, 4], [0, 2, 4, 3, 2, 4, 6, 4],
        [0, 2, 1, 3, 2, 4, 3, 5], [0, 3, 6, 4, 2, 5, 3, 0], [0, 0, 4, 2, 0, 0, 6, 4],
      ];
      this.lockedMotif = [...archetypeValues[Math.floor(Math.random() * archetypeValues.length)]];
      // Pick a random arp style
      const arpStyles = ['auto', 'up', 'down', 'updown', 'broken', 'alberti', 'bounce', 'waltz',
        'cascading', 'pinned', 'clave', 'doubletime', 'jazzy', 'spread', 'stride', 'riff', 'spiral', 'latin', 'open5'];
      this.arpStyleOverride = arpStyles[Math.floor(Math.random() * arpStyles.length)];
      // Sync dropdowns
      const arpSel = document.getElementById('arp-style-sel') as HTMLSelectElement | null;
      if (arpSel) arpSel.value = this.arpStyleOverride;
      // Reset archetype dropdown to blank (random pick doesn't map cleanly to a named preset)
      const archSel = document.getElementById('archetype-sel') as HTMLSelectElement | null;
      if (archSel) archSel.value = '';
    }

    // Lean toward calmer presets, which would otherwise be outnumbered by fast ones.
    const weights = GEN_PRESETS.map(p => p.bpm < 90 ? 2 : p.bpm < 110 ? 1.5 : 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < GEN_PRESETS.length; i++) {
      r -= weights[i];
      if (r <= 0) { this.quickGenerate(GEN_PRESETS[i], GEN_PRESETS[i].label); return; }
    }
    this.applyPreset(GEN_PRESETS[GEN_PRESETS.length - 1]);
  }

  private addMoreBars(bars = 16) {
    if (this.demoGate('Adding more bars')) return;
    if (!this.song.config) { this.setStatus('err', 'Make a song first, then I can add to it.'); return; }
    this.pushHistory();
    this.appendBars(bars);
    this.seekSlider.max = String(this.state.duration);
    this.scheduler?.extendDuration(this.state.duration);
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.setStatus('ok', `Added ${bars} more bars.`);
  }

  /** More of the same song: same chords, hook, key and exact tempo, with freshly played notes. */
  private appendBars(bars: number) {
    if (!this.song.config) return;
    const extra = generate({ ...this.song.config, bars, take: this.nextTake(), fixedBpm: this.state.bpm });
    const offset = this.state.duration;
    for (const id of CHANNELS) {
      if (this.channelLocked[id]) continue;
      this.state.channels[id].notes.push(...extra.channels[id].map(n => ({ ...n, time: n.time + offset })));
    }
    this.state.duration += extra.duration;
    this.volAuto.setDuration(this.state.duration);
  }

  /** Always a take number this song has not used yet. */
  private nextTake(): number {
    this.takeCount = Math.max(this.takeCount, this.song.config?.take ?? 0) + 1;
    return this.takeCount;
  }

  private triggerBloopEasterEgg() {
    const DOG = [
      '  / \\__',
      ' (    @\\___',
      ' /         O',
      '/   (_____/',
      '/_____/   U',
    ];
    const RAINBOW = ['#ff4444','#ff9900','#ffee00','#44dd44','#4488ff','#9944ff','#ff44cc'];
    // Fly all cards off screen
    const cards = Array.from(document.querySelectorAll('.card, .win-toolbar, .win-menubar, .win-body > *')) as HTMLElement[];
    const cardData: {el: HTMLElement; origTransform: string; origOpacity: string}[] = [];
    cards.forEach((el, i) => {
      cardData.push({ el, origTransform: el.style.transform, origOpacity: el.style.opacity });
      const angle = (i / cards.length) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 800 + Math.random() * 400;
      const tx = Math.cos(angle) * dist;
      const ty = Math.sin(angle) * dist;
      const rot = (Math.random() - 0.5) * 720;
      el.style.transition = `transform 0.6s cubic-bezier(0.55,0,1,0.45) ${i * 0.04}s, opacity 0.5s ease ${i * 0.04}s`;
      el.style.transform = `translate(${tx}px, ${ty}px) rotate(${rot}deg)`;
      el.style.opacity = '0';
    });
    // Show dog overlay
    const overlay = document.createElement('div');
    overlay.id = 'bloop-dog-overlay';
    Object.assign(overlay.style, {
      position: 'fixed', inset: '0', display: 'flex', alignItems: 'center',
      justifyContent: 'center', zIndex: '99999', pointerEvents: 'none',
      flexDirection: 'column', gap: '0',
    });
    const dogDiv = document.createElement('pre');
    Object.assign(dogDiv.style, {
      fontFamily: 'monospace', fontSize: '20px', lineHeight: '1.4',
      textAlign: 'left', opacity: '0', transition: 'opacity 0.4s ease 0.5s',
      userSelect: 'none',
    });
    let frame = 0;
    const colorInterval = setInterval(() => {
      dogDiv.innerHTML = DOG.map(line =>
        [...line].map(ch => {
          const color = RAINBOW[(frame++) % RAINBOW.length];
          return `<span style="color:${color}">${ch === ' ' ? '&nbsp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch}</span>`;
        }).join('')
      ).join('\n');
      frame++;
    }, 80);
    overlay.appendChild(dogDiv);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => { dogDiv.style.opacity = '1'; });
    // Restore after 2 seconds
    setTimeout(() => {
      clearInterval(colorInterval);
      dogDiv.style.transition = 'opacity 0.3s ease';
      dogDiv.style.opacity = '0';
      cardData.forEach(({ el, origTransform }) => {
        el.style.transition = `transform 0.7s cubic-bezier(0.175,0.885,0.32,1.275), opacity 0.5s ease`;
        el.style.transform = origTransform || '';
        el.style.opacity = '';
      });
      setTimeout(() => {
        overlay.remove();
        cardData.forEach(({ el }) => { el.style.transition = ''; });
      }, 800);
    }, 2000);
  }


  // ── Helpers ──────────────────────────────────────────────────

  // Onboarding tour: a sequence of steps that spotlight a UI element with a
  // tooltip + Next/Back/Skip. Auto-shows once on first visit (localStorage),
  // replayable from Help. Closable at any time.
  private startTour() {
    document.getElementById('tour-overlay')?.remove();

    const steps: { sel: string; title: string; body: string }[] = [
      { sel: '.vibe-grid',  title: 'Pick a mood', body: 'One click writes a new song and plays it.' },
      { sel: '.go-row',     title: 'Or let me pick', body: 'Surprise me chooses everything. Every song is different.' },
      { sel: '.song-card',  title: 'Nudge it', body: 'Keep the song but make it happier, faster or calmer. Star the good ones so they stay on your shelf.' },
      { sel: '#channels-list', title: 'Change one part', body: 'Mute an instrument, swap its sound, or press New take to rewrite only that part.' },
      { sel: '.player',     title: 'Listen and save', body: 'Play, pause and save from here. Loop for a game repeats with no gap.' },
      { sel: '.view-switch', title: 'Want more?', body: 'The Studio has every control: scales, hooks, note tools, recording and your own sounds.' },
    ].filter(step => (document.querySelector(step.sel) as HTMLElement | null)?.offsetParent !== null || step.sel === '.player');

    const overlay = document.createElement('div');
    overlay.id = 'tour-overlay';
    overlay.innerHTML = `
      <div class="tour-spotlight"></div>
      <div class="tour-box">
        <div class="tour-title"></div>
        <div class="tour-body"></div>
        <div class="tour-controls">
          <span class="tour-progress"></span>
          <span style="flex:1"></span>
          <button class="tour-skip">Skip</button>
          <button class="tour-back">Back</button>
          <button class="tour-next">Next</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const spotlight = overlay.querySelector('.tour-spotlight') as HTMLElement;
    const box       = overlay.querySelector('.tour-box') as HTMLElement;
    const titleEl   = overlay.querySelector('.tour-title') as HTMLElement;
    const bodyEl    = overlay.querySelector('.tour-body') as HTMLElement;
    const progEl    = overlay.querySelector('.tour-progress') as HTMLElement;
    const backBtn   = overlay.querySelector('.tour-back') as HTMLButtonElement;
    const nextBtn   = overlay.querySelector('.tour-next') as HTMLButtonElement;
    const skipBtn   = overlay.querySelector('.tour-skip') as HTMLButtonElement;

    let i = 0;
    const close = () => { localStorage.setItem('bloopTourSeen', '1'); overlay.remove(); window.removeEventListener('resize', show); };

    const show = () => {
      const step = steps[i];
      const target = document.querySelector(step.sel) as HTMLElement | null;
      titleEl.textContent = step.title;
      bodyEl.textContent  = step.body;
      progEl.textContent  = `${i + 1} / ${steps.length}`;
      backBtn.style.visibility = i === 0 ? 'hidden' : 'visible';
      nextBtn.textContent = i === steps.length - 1 ? 'Done' : 'Next';

      if (target) {
        target.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = target.getBoundingClientRect();
        const pad = 6;
        spotlight.style.display = 'block';
        spotlight.style.top    = `${r.top - pad}px`;
        spotlight.style.left   = `${r.left - pad}px`;
        spotlight.style.width  = `${r.width + pad * 2}px`;
        spotlight.style.height = `${r.height + pad * 2}px`;
        // Place the box below the target, or above if no room.
        const below = r.bottom + 12;
        const boxTop = below + 180 > window.innerHeight ? Math.max(12, r.top - 12 - 160) : below;
        box.style.transform = '';
        box.style.top  = `${boxTop}px`;
        box.style.left = `${Math.min(Math.max(12, r.left), window.innerWidth - 332)}px`;
      } else {
        spotlight.style.display = 'none';
        box.style.top  = '50%';
        box.style.left = '50%';
        box.style.transform = 'translate(-50%,-50%)';
      }
    };

    nextBtn.addEventListener('click', () => { if (i < steps.length - 1) { i++; show(); } else close(); });
    backBtn.addEventListener('click', () => { if (i > 0) { i--; show(); } });
    skipBtn.addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    window.addEventListener('resize', show);
    show();
  }

  private colorTitle(text: string): string {
    const COLORS = ['#e63030','#1a8fff','#e8b800','#22aa44','#e63030','#1a8fff','#e8b800','#22aa44'];
    let ci = 0;
    return [...text].map(ch => {
      if (ch === ' ') return '<span style="display:inline-block;width:0.3em"></span>';
      return `<span class="title-letter" style="color:${COLORS[ci++ % COLORS.length]}">${ch}</span>`;
    }).join('');
  }

  private setupDropZone(el: HTMLElement, handler: (files: FileList) => void) {
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', e => {
      e.preventDefault(); el.classList.remove('drag-over');
      if (e.dataTransfer?.files?.length) handler(e.dataTransfer.files);
    });
  }

  // ── Undo/Redo ─────────────────────────────────────────────────

  private snapshot(): HistoryEntry {
    const copy = <T>(read: (id: ChannelId) => T) => Object.fromEntries(CHANNELS.map(id => [id, read(id)])) as Record<ChannelId, T>;
    return {
      channels: copy(id => this.state.channels[id].notes.map(n => ({ ...n }))),
      presets: copy(id => this.state.channels[id].presetIndex),
      duration: this.state.duration,
      bpm: this.state.bpm,
      song: this.song,
    };
  }

  /** Call before changing notes. Everything except making a new song counts as a hand edit. */
  private pushHistory(edit = true) {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > this.MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    if (edit && this.song.title) this.song = { ...this.song, edited: true };
    this.updateHistoryButtons();
  }

  private undo() {
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.redoStack.push(this.snapshot());
    this.restoreHistoryEntry(entry);
  }

  private redo() {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push(this.snapshot());
    this.restoreHistoryEntry(entry);
  }

  private restoreHistoryEntry(entry: HistoryEntry) {
    const otherSong = entry.song.config !== this.song.config || entry.song.title !== this.song.title;
    const newTiming = entry.duration !== this.state.duration || entry.bpm !== this.state.bpm;
    const wasPlaying = this.state.isPlaying;
    if (newTiming) this.stopPlayback();
    for (const id of CHANNELS) {
      this.state.channels[id].notes = entry.channels[id];
      // Going back to another song brings its sounds along. Undoing an edit leaves sounds alone.
      if (otherSong && (this.channelSF2Idx[id] ?? 0) === 0) this.setPreset(id, entry.presets[id]);
    }
    this.state.duration = entry.duration;
    this.state.bpm = entry.bpm;
    this.volAuto.setDuration(entry.duration);
    this.setSong(entry.song);
    this.bpmInput.value = String(Math.round(entry.bpm));
    this.seekSlider.max = String(entry.duration);
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.updateHistoryButtons();
    this.updateTimeDisplay(this.currentTime);
    if (newTiming && wasPlaying && entry.duration > 0) void this.startPlayback();
  }

  private updateHistoryButtons() {
    this.undoBtn.disabled = this.undoStack.length === 0;
    this.redoBtn.disabled = this.redoStack.length === 0;
  }

  // ── Generator ────────────────────────────────────────────────

  private runGenerator(opts: { useSeed?: boolean; vibe?: Vibe; sounds?: SoundSet; note?: string } = {}) {
    const keyChoice     = (document.getElementById('gen-key') as HTMLSelectElement).value;
    const key           = keyChoice === 'any' ? Math.floor(Math.random() * 12) : parseInt(keyChoice, 10);
    const bpm           = parseInt((document.getElementById('gen-bpm')   as HTMLInputElement).value, 10) || 130;
    let   bars          = parseInt((document.getElementById('gen-bars')  as HTMLInputElement).value, 10) || 32;
    const scaleRaw      = (document.getElementById('gen-scale') as HTMLSelectElement).value as ScaleType | '';

    bars = Math.max(4, Math.min(128, bars));
    // Demo: cap song length.
    if (IS_DEMO && bars > DEMO_MAX_BARS) bars = DEMO_MAX_BARS;

    const sparseness = parseFloat((document.getElementById('gen-sparseness') as HTMLInputElement).value);
    // Per-channel sparseness (0 = full/busy, 1 = empty/skip this channel).
    const channelSparseness = {
      pulse1: this.channelSparseValues['pulse1'] ?? 0,
      pulse2: this.channelSparseValues['pulse2'] ?? 0,
      wave:   this.channelSparseValues['wave']   ?? 0,
      noise:  this.channelSparseValues['noise']  ?? 0,
      // Demo: only 4 channels — pulse3 (arp) and pad never generate.
      pulse3: IS_DEMO ? 1 : (this.channelSparseValues['pulse3'] ?? 0),
      pad:    IS_DEMO ? 1 : (this.channelSparseValues['pad']    ?? 0),
      extra1: this.channelSparseValues['extra1'] ?? 0.3,
      extra2: this.channelSparseValues['extra2'] ?? 0.3,
      extra3: this.channelSparseValues['extra3'] ?? 0.3,
    };
    const channelStyles = {
      pulse1: this.channelStyle['pulse1'] ?? 'auto',
      pulse2: this.channelStyle['pulse2'] ?? 'auto',
      wave:   this.channelStyle['wave']   ?? 'auto',
      noise:  this.channelStyle['noise']  ?? 'auto',
      pulse3: this.channelStyle['pulse3'] ?? 'auto',
      pad:    this.channelStyle['pad']    ?? 'auto',
    };

    // Apply steering mode overrides before building config
    let steeredScale = scaleRaw || undefined as ScaleType | undefined;
    let steeredSparseness = sparseness;
    let steeredBpm = bpm;
    let steeredChannelStyles = { ...channelStyles };
    if (this.steeringMode === 'bright') {
      // Force a bright scale if none set or a dark one is set
      const darkScales = ['minor', 'harmonicMinor', 'dorian'];
      if (!steeredScale || darkScales.includes(steeredScale)) {
        const brightScales: ScaleType[] = ['major', 'lydian', 'pentatonicMajor', 'mixolydian'];
        steeredScale = brightScales[Math.floor(Math.random() * brightScales.length)];
        (document.getElementById('gen-scale') as HTMLSelectElement).value = steeredScale;
      }
      // Nudge BPM up slightly if very slow — bright songs need some energy
      if (steeredBpm < 90) { steeredBpm = 95 + Math.floor(Math.random() * 20); }
      steeredSparseness = Math.min(steeredSparseness, 0.25);
    } else if (this.steeringMode === 'focused') {
      // Keep existing scale; sparseness moderate; nothing else — let phrase caching + signature rhythm do the work
      steeredSparseness = Math.min(steeredSparseness, 0.30);
    } else if (this.steeringMode === 'cinematic') {
      const cinematicScales: ScaleType[] = ['minor', 'harmonicMinor', 'dorian'];
      if (!steeredScale || !cinematicScales.includes(steeredScale)) {
        steeredScale = cinematicScales[Math.floor(Math.random() * cinematicScales.length)];
        (document.getElementById('gen-scale') as HTMLSelectElement).value = steeredScale;
      }
      steeredChannelStyles = { ...steeredChannelStyles, wave: 'pedal' };
      if (steeredBpm > 100) { steeredBpm = 72 + Math.floor(Math.random() * 24); }
      steeredSparseness = Math.max(steeredSparseness, 0.35);
      (document.getElementById('gen-noise') as HTMLInputElement).checked = false;
    } else if (this.steeringMode === 'lush') {
      // Warm cozy: major/lydian, heavy pad, legato gate, moderate BPM, no drums
      const lushScales: ScaleType[] = ['major', 'lydian', 'pentatonicMajor'];
      if (!steeredScale || ['minor','harmonicMinor'].includes(steeredScale)) {
        steeredScale = lushScales[Math.floor(Math.random() * lushScales.length)];
        (document.getElementById('gen-scale') as HTMLSelectElement).value = steeredScale;
      }
      if (steeredBpm > 105) { steeredBpm = 80 + Math.floor(Math.random() * 26); }
      steeredSparseness = Math.min(steeredSparseness, 0.20);
      steeredChannelStyles = { ...steeredChannelStyles, pad: 'pad', wave: 'pedal' };
      (document.getElementById('gen-noise') as HTMLInputElement).checked = false;
    } else if (this.steeringMode === 'punchy') {
      // Tight energetic: mid/battle mode, low sparseness, no pad
      if (this.genMode === 'ambient') this.genMode = 'mid';
      if (steeredBpm < 110) { steeredBpm = 120 + Math.floor(Math.random() * 40); }
      steeredSparseness = Math.min(steeredSparseness, 0.10);
      // Suppress pad so staccato lead sits clean
      steeredChannelStyles = { ...steeredChannelStyles };
      (document.getElementById('gen-noise') as HTMLInputElement).checked = true;
    } else if (this.steeringMode === 'lofi') {
      // Sad intimate: dorian/pentatonicMinor, slow, very sparse, no drums
      const lofiScales: ScaleType[] = ['dorian', 'pentatonicMinor', 'minor'];
      if (!steeredScale || !lofiScales.includes(steeredScale)) {
        steeredScale = lofiScales[Math.floor(Math.random() * lofiScales.length)];
        (document.getElementById('gen-scale') as HTMLSelectElement).value = steeredScale;
      }
      if (steeredBpm > 85) { steeredBpm = 60 + Math.floor(Math.random() * 26); }
      steeredSparseness = Math.max(steeredSparseness, 0.50);
      (document.getElementById('gen-noise') as HTMLInputElement).checked = false;
    }

    const config: GenConfig = { mode: this.genMode, key, octave: 4, bars, bpm: Math.max(40, Math.min(220, steeredBpm)), scaleType: steeredScale, generateNoise: (document.getElementById('gen-noise') as HTMLInputElement).checked, sparseness: steeredSparseness, channelSparseness, channelStyles: steeredChannelStyles, motifSeed: this.lockedMotif.length > 0 ? [...this.lockedMotif] : undefined, arpStyle: this.arpStyleOverride, seed: opts.useSeed ? this.readSeedInput() : undefined,
      extraChannelRoles: Object.fromEntries(
        (['extra1','extra2','extra3'] as ChannelId[])
          .filter(id => this.activeExtraChannels.has(id))
          .map(id => [id, this.extraChannelRoles[id] ?? 'arp'])
      ) as { extra1?: string; extra2?: string; extra3?: string },
    };
    this.makeSong(config, { vibe: opts.vibe?.id, sounds: opts.sounds, note: opts.note });
  }

  private skippable: { code: string; at: number } | null = null;

  /** Turn a config into the current song, and play it. */
  private makeSong(config: GenConfig, opts: { title?: string; vibe?: string; sounds?: SoundSet; note?: string; play?: boolean; ignoreLocks?: boolean; keepPlace?: boolean } = {}) {
    // A changed song carries on from the same spot, so you hear the difference.
    const place = opts.keepPlace && this.state.isPlaying && this.state.duration > 0 ? this.currentTime / this.state.duration : 0;
    let result: ReturnType<typeof generate>;
    try { result = generate(config); }
    catch (err) {
      this.setStatus('err', `That one did not work out: ${(err as Error).message}`);
      console.error(err);
      return;
    }
    this.stopPlayback();
    this.pushHistory(false);
    if (opts.ignoreLocks) for (const id of CHANNELS) this.setLock(id, false);
    this.volAuto.reset();
    this.applyResult(result.channels, result.duration, result.bpm);
    this.state.inputType = 'generated';
    this.lastSeed = result.seed;
    this.lastMotifIntervals = result.motifIntervals;
    this.takeCount = 0;

    const full = { ...config, seed: result.seed };
    const title = opts.title ?? songTitle();
    const sounds = opts.sounds ?? this.song.sounds;
    if (sounds) this.applySounds(sounds);
    const code = encodeRecipe({ config: full, title, vibe: opts.vibe, sounds });
    // Locked instruments still hold notes from an earlier song, which a code cannot describe.
    const edited = CHANNELS.some(id => this.channelLocked[id]);
    this.setSong({ title, vibe: opts.vibe, config: full, scale: result.scaleType, sounds, code, edited });
    // Songs skipped within a few seconds do not fill up the shelf.
    if (this.skippable && performance.now() - this.skippable.at < 4000 && !this.shelf.isStarred(this.skippable.code)) this.shelf.remove(this.skippable.code);
    this.skippable = this.shelf.has(code) ? null : { code, at: performance.now() };
    this.shelf.add({ code, title, vibe: opts.vibe });
    this.renderShelf();
    this.updateInspector();
    this.updateTransportButtons();
    this.setStatus('ok', opts.note ? `${opts.note}: "${title}".` : `Here is "${title}". Not it? Make another!`);
    if (opts.play !== false) {
      if (place > 0) this.seekTo(place * this.state.duration);
      void this.startPlayback();
    }
    if (!opts.keepPlace) this.showSong();
  }

  /** On a phone the new song would be below the screen, so bring it up. */
  private showSong() {
    if (!matchMedia('(max-width: 680px)').matches) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelector('.go-row')!.scrollIntoView({ block: 'start', behavior: calm ? 'instant' : 'smooth' });
  }

  private regenChannel(id: ChannelId) {
    if (this.channelLocked[id]) return;
    if (!this.song.config) return;
    this.pushHistory();
    const beatDur = 60 / this.state.bpm;
    const bars = writtenBars(this.state.duration, this.state.bpm, !!this.song.config.dropBeat);
    const chSparse = this.channelSparseValues[id] ?? 0;
    // Force all other channels maximally sparse so only the target channel generates.
    // Pass the original seed so chord progressions, motif shape, and arrangement
    // are identical to the original song — only the target channel's notes differ.
    const channelSparseness = {
      pulse1: id === 'pulse1' ? chSparse : 1,
      pulse2: id === 'pulse2' ? chSparse : 1,
      wave:   id === 'wave'   ? chSparse : 1,
      noise:  id === 'noise'  ? chSparse : 1,
      pulse3: id === 'pulse3' ? chSparse : 1,
      pad:    id === 'pad'    ? chSparse : 1,
    };
    const extraChannelRoles = id.startsWith('extra') ? { [id]: this.extraChannelRoles[id] ?? 'arp' } : undefined;
    const channelStyles = { ...this.song.config.channelStyles, ...(this.channelStyle[id] ? { [id]: this.channelStyle[id] } : {}) };
    const result = generate({
      ...this.song.config, bars, sparseness: 0, channelSparseness, channelStyles, extraChannelRoles,
      generateNoise: id === 'noise' || this.song.config.generateNoise, take: this.nextTake(), fixedBpm: this.state.bpm,
    });
    this.state.channels[id].notes = result.channels[id];
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.setStatus('ok', `New ${CHANNEL_META[id].label.toLowerCase()} part. Undo brings the old one back.`);
  }

  // ── Humanize ─────────────────────────────────────────────────

  private applyHumanize() {
    const amount = parseFloat((document.getElementById('humanize-amount') as HTMLInputElement).value);
    this.pushHistory();
    for (const id of CHANNELS) {
      this.state.channels[id].notes = this.state.channels[id].notes.map(n => {
        const timeJitter = (Math.random() - 0.5) * 0.04 * amount;
        const velJitter  = Math.round((Math.random() - 0.5) * 18 * amount);
        return {
          ...n,
          time:     Math.max(0, n.time + timeJitter),
          velocity: Math.max(1, Math.min(127, n.velocity + velJitter)),
        };
      });
    }
    this.updateAllCanvases();
    this.setStatus('ok', `Sloppier by ${Math.round(amount * 100)}%. Press again for more.`);
  }

  // ── Simplify channel ──────────────────────────────────────────

  private simplifyChannel(id: ChannelId) {
    const notes = this.state.channels[id].notes;
    if (notes.length === 0) return;
    this.pushHistory();

    const beatDur = 60 / this.state.bpm;
    const shortThreshold = beatDur * 0.42; // notes shorter than ~dotted-8th are "fast"
    const sorted = [...notes].sort((a, b) => a.time - b.time);
    const result: NoteEvent[] = [];
    let i = 0;

    while (i < sorted.length) {
      const note = sorted[i];

      // Detect a run: 3+ consecutive short notes with tiny gaps between them
      if (note.duration < shortThreshold) {
        let runEnd = i;
        while (runEnd + 1 < sorted.length) {
          const gap = sorted[runEnd + 1].time - (sorted[runEnd].time + sorted[runEnd].duration);
          if (sorted[runEnd + 1].duration < shortThreshold && gap < beatDur * 0.18) {
            runEnd++;
          } else break;
        }

        const runLen = runEnd - i + 1;
        if (runLen >= 3) {
          // Keep roughly every other note; always keep the first (musical anchor)
          const runNotes = sorted.slice(i, runEnd + 1);
          const spanEnd  = runNotes[runLen - 1].time + runNotes[runLen - 1].duration;
          const spanStart = runNotes[0].time;
          const keepIdx: number[] = [];
          for (let k = 0; k < runLen; k += 2) keepIdx.push(k);
          // Distribute the span evenly across kept notes
          const slotDur = (spanEnd - spanStart) / keepIdx.length;
          for (let k = 0; k < keepIdx.length; k++) {
            const orig = runNotes[keepIdx[k]];
            result.push({
              ...orig,
              time:     spanStart + k * slotDur,
              duration: slotDur * 0.80,
            });
          }
          i = runEnd + 1;
          continue;
        }
      }

      result.push(note);
      i++;
    }

    // Breathe pass: add a small gap before notes that are back-to-back
    const breathed = result.map((note, idx) => {
      if (idx === 0) return note;
      const prev = result[idx - 1];
      const gap = note.time - (prev.time + prev.duration);
      if (gap < 0.02 && prev.duration > beatDur * 0.3) {
        return { ...prev, duration: Math.max(prev.duration * 0.78, beatDur * 0.15) };
      }
      return note;
    });

    this.state.channels[id].notes = breathed.sort((a, b) => a.time - b.time);
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.setStatus('ok', `Simplified ${id} — thinned fast runs and added breathing room.`);
  }

  // ── Per-channel post-gen operations ───────────────────────────

  private channelVelocityShift(id: ChannelId, delta: number, label: string) {
    const notes = this.state.channels[id].notes;
    if (notes.length === 0) return;
    this.pushHistory();
    this.state.channels[id].notes = notes.map(n => ({
      ...n, velocity: Math.max(1, Math.min(127, n.velocity + delta)),
    }));
    this.updateAllCanvases();
    this.setStatus('ok', `${label} ${id}`);
  }

  private channelGate(id: ChannelId, gateRatio: number, label: string) {
    const notes = this.state.channels[id].notes;
    if (notes.length === 0) return;
    this.pushHistory();
    const beatDur = 60 / this.state.bpm;
    this.state.channels[id].notes = notes.map(n => {
      // Gate is relative to the note's own spacing — keep at least 0.03s
      const nextNoteGap = beatDur * 0.5; // approximate available space
      return { ...n, duration: Math.max(0.03, Math.min(n.duration, nextNoteGap) * gateRatio) };
    });
    this.updateAllCanvases();
    this.setStatus('ok', `${label} applied to ${id}`);
  }

  private channelOctave(id: ChannelId, semitones: number) {
    const notes = this.state.channels[id].notes;
    if (notes.length === 0) return;
    this.pushHistory();
    this.state.channels[id].notes = notes.map(n => ({
      ...n, midi: Math.max(0, Math.min(127, n.midi + semitones)),
    }));
    this.updateAllCanvases();
    this.setStatus('ok', `${id} shifted ${semitones > 0 ? 'up' : 'down'} one octave`);
  }

  private harmonizeChannel(id: ChannelId) {
    const notes = this.state.channels[id].notes;
    if (notes.length === 0) return;
    this.pushHistory();
    const harmony: NoteEvent[] = notes.map(n => ({
      ...n,
      midi: Math.max(0, Math.min(127, n.midi - 4)), // minor 3rd below
      velocity: Math.max(1, n.velocity - 15),
    }));
    this.state.channels[id].notes = [...notes, ...harmony].sort((a, b) => a.time - b.time);
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.setStatus('ok', `Harmonized ${id} — added scale-third below each note`);
  }

  private retrogradeChannel(id: ChannelId) {
    const notes = this.state.channels[id].notes;
    if (notes.length === 0) return;
    this.pushHistory();
    const sorted = [...notes].sort((a, b) => a.time - b.time);
    const totalDur = sorted[sorted.length - 1].time + sorted[sorted.length - 1].duration;
    // Mirror each note's time around the midpoint
    this.state.channels[id].notes = sorted
      .map(n => ({ ...n, time: totalDur - n.time - n.duration }))
      .sort((a, b) => a.time - b.time);
    this.updateAllCanvases();
    this.setStatus('ok', `Retrograded ${id} — note order reversed in time`);
  }

  // ── Global post-gen operations ─────────────────────────────────

  private globalSwing() {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (!hasNotes) return;
    this.pushHistory();
    const beatDur = 60 / this.state.bpm;
    const eighth = beatDur * 0.5;
    const swingMs = 0.030;
    // Toggle: if swing is on, reverse it (subtract offset); if off, apply it (add offset)
    const delta = this.swingActive ? -swingMs : swingMs;
    this.swingActive = !this.swingActive;
    for (const id of CHANNELS) {
      this.state.channels[id].notes = this.state.channels[id].notes.map(n => {
        const eighthPos = Math.round(n.time / eighth);
        if (eighthPos % 2 === 1) return { ...n, time: Math.max(0, n.time + delta) };
        return n;
      });
    }
    this.updateAllCanvases();
    this.setStatus('ok', this.swingActive ? 'Off-beat notes nudged 30 ms later.' : 'Off-beat notes are back in place.');
  }

  private globalCompress() {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (!hasNotes) return;
    this.pushHistory();
    for (const id of CHANNELS) {
      const notes = this.state.channels[id].notes;
      if (notes.length === 0) continue;
      const velocities = notes.map(n => n.velocity);
      const avg = velocities.reduce((a, b) => a + b, 0) / velocities.length;
      // Pull each note 40% toward the average velocity
      this.state.channels[id].notes = notes.map(n => ({
        ...n, velocity: Math.max(1, Math.min(127, Math.round(n.velocity + (avg - n.velocity) * 0.4))),
      }));
    }
    this.updateAllCanvases();
    this.setStatus('ok', 'Loud and quiet notes are closer together now.');
  }

  private globalSwell() {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (!hasNotes) return;
    this.pushHistory();
    const totalDur = this.state.duration || 1;
    for (const id of CHANNELS) {
      this.state.channels[id].notes = this.state.channels[id].notes.map(n => {
        const progress = n.time / totalDur; // 0 = start, 1 = end
        // Scale velocity: start at 60% of original, end at 115%
        const multiplier = 0.60 + progress * 0.55;
        return { ...n, velocity: Math.max(1, Math.min(127, Math.round(n.velocity * multiplier))) };
      });
    }
    this.updateAllCanvases();
    this.setStatus('ok', 'Quiet start, loud end.');
  }

  private globalTimeStretch(factor: number, label: string) {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (!hasNotes) return;
    this.pushHistory();
    for (const id of CHANNELS) {
      this.state.channels[id].notes = this.state.channels[id].notes.map(n => ({
        ...n,
        time:     n.time * factor,
        duration: n.duration * factor,
      }));
    }
    this.state.duration = this.state.duration * factor;
    if (this.seekSlider) this.seekSlider.max = String(this.state.duration);
    this.scheduler?.extendDuration(this.state.duration);
    this.updateAllCanvases();
    this.setStatus('ok', `${label}: the song is ${factor < 1 ? 'half' : 'twice'} as long now.`);
  }

  // Snap every note's start time to the grid chosen in the Quantize dropdown
  // (1/4, 1/8, or 1/16). Great for tightening MIDI you recorded by hand.
  private globalQuantize() {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    if (!hasNotes) { this.setStatus('err', 'Nothing to quantize yet — generate or record some notes first.'); return; }
    const division = parseInt((document.getElementById('quantize-grid') as HTMLSelectElement)?.value ?? '8', 10);
    const beatDur = 60 / (this.state.bpm || 120);
    const grid = beatDur * (4 / division); // 1/4 = beatDur, 1/8 = beatDur/2, 1/16 = beatDur/4
    this.pushHistory();
    for (const id of CHANNELS) {
      for (const n of this.state.channels[id].notes) {
        n.time = Math.max(0, Math.round(n.time / grid) * grid);
      }
      this.state.channels[id].notes.sort((a, b) => a.time - b.time);
    }
    this.updateAllCanvases();
    this.setStatus('ok', `Quantized all notes to 1/${division} grid.`);
  }

  // ── Channel transpose ─────────────────────────────────────────

  private transposeChannel(id: ChannelId, semitones: number) {
    this.pushHistory();
    this.state.channels[id].notes = this.state.channels[id].notes.map(n => ({
      ...n, midi: Math.max(0, Math.min(127, n.midi + semitones)),
    }));
    this.drawPianoRoll(id);
  }

  // ── Piano roll editor ─────────────────────────────────────────

  private toggleChannelEdit(id: ChannelId) {
    const canvas = this.canvases[id];
    const btn    = this.editBtns[id];
    if (this.editingChannels.has(id)) {
      this.editingChannels.delete(id);
      document.getElementById(`roll-nav-${id}`)!.hidden = true;
      canvas.classList.remove('editing');
      btn.classList.remove('active');
      canvas.style.cursor = 'ew-resize';
      canvas.removeEventListener('mousedown', (canvas as any)._editHandler);
      canvas.removeEventListener('wheel', (canvas as any)._wheelHandler);
      this.pianoRollZoom.delete(id);
    } else {
      this.editingChannels.add(id);
      document.getElementById(`roll-nav-${id}`)!.hidden = false;
      this.turnPage(id, 0);
      canvas.classList.add('editing');
      btn.classList.add('active');
      canvas.style.cursor = 'crosshair';
      const handler = (e: MouseEvent) => this.handleCanvasMouseDown(id, e);
      (canvas as any)._editHandler = handler;
      canvas.addEventListener('mousedown', handler);
      const wheelHandler = (e: WheelEvent) => {
        e.preventDefault();
        const duration = this.state.duration;
        if (!duration) return;
        const zoom = this.pianoRollZoom.get(id) ?? { start: 0, end: duration };
        const rect  = canvas.getBoundingClientRect();
        const pivot = zoom.start + ((e.clientX - rect.left) / rect.width) * (zoom.end - zoom.start);
        const factor = e.deltaY > 0 ? 1.25 : 0.8;
        let newStart = pivot - (pivot - zoom.start) * factor;
        let newEnd   = pivot + (zoom.end - pivot) * factor;
        const minSpan = 60 / (this.state.bpm || 130) * 2; // at least 2 beats
        if (newEnd - newStart < minSpan) { const c = (newStart + newEnd) / 2; newStart = c - minSpan / 2; newEnd = c + minSpan / 2; }
        newStart = Math.max(0, newStart);
        newEnd   = Math.min(duration, newEnd);
        if (newEnd - newStart < minSpan) newEnd = Math.min(duration, newStart + minSpan);
        if (newStart === 0 && newEnd === duration) this.pianoRollZoom.delete(id);
        else this.pianoRollZoom.set(id, { start: newStart, end: newEnd });
        this.drawPianoRoll(id);
      };
      (canvas as any)._wheelHandler = wheelHandler;
      canvas.addEventListener('wheel', wheelHandler, { passive: false });
    }
    this.drawPianoRoll(id);
  }

  /** Four bars at a time is a comfortable size for editing. */
  private turnPage(id: ChannelId, by: number) {
    const page = this.pageLength(), last = Math.max(0, Math.ceil(this.state.duration / page - 0.01) - 1);
    const from = by === 0 ? this.currentTime : this.pianoRollZoom.get(id)?.start ?? 0;
    const at = Math.max(0, Math.min(last, Math.floor(from / page + 0.01) + by));
    this.pianoRollZoom.set(id, { start: at * page, end: (at + 1) * page });
    this.drawPianoRoll(id);
  }

  private pageLength(): number { return (60 / (this.state.bpm || 120)) * (this.song.config?.dropBeat ? 15 : 16); }

  private showPage(id: ChannelId, start: number, end: number) {
    const label = document.getElementById(`roll-bars-${id}`);
    if (!label) return;
    const bar = this.pageLength() / 4;
    label.textContent = `Bars ${Math.floor(start / bar + 0.05) + 1} to ${Math.max(1, Math.ceil(end / bar - 0.05))}`;
  }

  private handleCanvasMouseDown(id: ChannelId, e: MouseEvent) {
    const canvas   = this.canvases[id];
    const rect     = canvas.getBoundingClientRect();
    const xNorm    = (e.clientX - rect.left) / rect.width;
    const yNorm    = (e.clientY - rect.top)  / rect.height;
    const duration = this.state.duration;
    const range    = this.channelPitchRanges.get(id);
    if (!duration || !range) return;

    const KW = 20; // piano key strip width (matches drawPianoRoll)
    const { lo, hi } = range;
    const { width: W, height: H } = rect;
    // Click inside the piano key strip → preview that pitch
    this.ensureSampler();
    if (xNorm * W < KW && this.sampler) {
      const clickMidi = Math.min(hi, Math.floor(lo + (1 - yNorm) * (hi - lo + 1)));
      if (clickMidi >= 0 && clickMidi <= 127) {
        this.sampler.playNote(this.state.channels[id].presetIndex, clickMidi, 100, this.audioCtx?.currentTime ?? 0, 0.4, id);
      }
      return;
    }

    const zoom      = this.pianoRollZoom.get(id);
    const viewStart = zoom ? zoom.start : 0;
    const viewEnd   = zoom ? zoom.end   : duration;
    const viewSpan  = viewEnd - viewStart;

    const noteH  = Math.max(2, H / (hi - lo + 1));
    const slack  = noteH < 4 ? 1 : 0; // very thin rows are hard to hit exactly
    const notes  = this.state.channels[id].notes;
    const beatDur  = 60 / this.state.bpm;
    const snapUnit = beatDur * 0.25;

    const timeToX = (t: number) => ((t - viewStart) / viewSpan) * W;

    // Hit-test existing notes
    const hitIdx = notes.findIndex(n => {
      const nx1 = timeToX(n.time);
      const nx2 = timeToX(n.time + n.duration);
      const ny  = H - ((n.midi - lo + 1) / (hi - lo + 1)) * H;
      const cx  = xNorm * W, cy = yNorm * H;
      return cx >= nx1 - 1 && cx <= nx2 + 1 && cy >= ny - slack && cy < ny + noteH + slack;
    });

    if (hitIdx >= 0) {
      // Click existing note → delete it
      this.pushHistory();
      notes.splice(hitIdx, 1);
      this.drawPianoRoll(id);
      this.updateNoteCountBadges();
      this.updateTransportButtons();
      return;
    }

    // Click empty space → start drag to create note
    const clickTime = viewStart + xNorm * viewSpan;
    const noteTime  = Math.max(0, Math.floor(clickTime / snapUnit + 0.001) * snapUnit);
    const clickMidi = Math.min(hi, Math.floor(lo + (1 - yNorm) * (hi - lo + 1)));
    if (clickMidi < 0 || clickMidi > 127) return;

    this.pushHistory();
    const newNote = { time: noteTime, duration: snapUnit, midi: clickMidi, velocity: 90 };
    notes.push(newNote);
    notes.sort((a, b) => a.time - b.time);
    this.drawPianoRoll(id);

    // Preview the placed note through the sampler
    if (this.sampler) {
      const previewDur = Math.max(0.12, snapUnit);
      this.sampler.playNote(this.state.channels[id].presetIndex, clickMidi, 90, this.audioCtx?.currentTime ?? 0, previewDur, id);
    }

    const onMove = (me: MouseEvent) => {
      const r     = canvas.getBoundingClientRect();
      const xN2   = (me.clientX - r.left) / r.width;
      const dragTime = Math.max(0, viewStart + xN2 * viewSpan);
      const rawDur   = dragTime - noteTime;
      newNote.duration = Math.max(snapUnit, Math.ceil(rawDur / snapUnit) * snapUnit);
      this.drawPianoRoll(id);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.updateNoteCountBadges();
      this.updateTransportButtons();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  // ── MIDI / SF2 loaders ────────────────────────────────────────

  private async loadMIDI(file: File) {
    if (this.demoGate('Importing MIDI')) return;
    this.setStatus('busy', `Loading ${file.name}...`);
    try {
      const buf = await file.arrayBuffer();
      const result = processMIDI(buf);
      this.midiFileNameEl.textContent = file.name;
      this.midiDropZone.classList.add('loaded');
      this.stopPlayback();
      this.pushHistory(false);
      this.volAuto.reset();
      this.applyResult(result.channels, result.duration, result.bpm);
      this.state.inputType = 'midi';
      this.setVibe(undefined);
      this.setSong({ ...NO_SONG, title: file.name.replace(/\.midi?$/i, '').slice(0, 60) || 'Imported song' });
      this.updateTransportButtons();
      this.midiLoaded = true;
      this.scrambleBtn.disabled = false;
      this.setStatus('ok', `Loaded: ${file.name} -- ${Math.round(result.bpm)} BPM -- ${this.formatTime(result.duration)}`);
    } catch (err) {
      this.setStatus('err', `Failed to load MIDI: ${(err as Error).message}`);
    }
  }

  private runScrambler() {
    if (!this.midiLoaded && this.state.inputType !== 'generated') {
      this.setStatus('err', 'Load a MIDI file or generate something first!'); return;
    }
    const transpose = parseInt((document.getElementById('sc-transpose') as HTMLInputElement).value, 10) * 12;
    const variation = parseFloat((document.getElementById('sc-variation') as HTMLInputElement).value);
    const scaleSnap = (document.getElementById('sc-snap') as HTMLInputElement).checked;
    const scaleType = (document.getElementById('sc-scale') as HTMLSelectElement).value as ScaleType;
    const key       = this.songKey();

    const cfg: ScramblerConfig = { transposeSteps: transpose, variationLevel: variation, scaleSnap, scaleRoot: key, scaleType };
    const original = {} as Record<ChannelId, NoteEvent[]>;
    for (const id of CHANNELS) original[id] = [...this.state.channels[id].notes];

    this.pushHistory();
    const scrambled = scramble(original, cfg);
    for (const id of CHANNELS) this.state.channels[id].notes = scrambled[id];

    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.setStatus('ok', `Scrambled! Transpose: ${transpose / 12 >= 0 ? '+' : ''}${transpose / 12} oct  Variation: ${variation}`);
  }

  private async loadSF2(file: File) {
    this.sf2FileName = file.name;
    const sfProg = document.getElementById('sf2-progress-fill')! as HTMLElement;
    const sfWrap = document.getElementById('sf2-progress-wrap')! as HTMLElement;
    sfWrap.classList.add('visible'); sfProg.style.width = '10%';
    this.sf2StatusEl.textContent = `Parsing ${file.name}...`;

    try {
      const buf = await file.arrayBuffer();
      sfProg.style.width = '55%';
      const sf2 = parseSF2(buf);
      sfProg.style.width = '100%';

      // Full version: append to the loaded fonts list. Demo: only 1 font at a time,
      // so replace any existing font instead of stacking them.
      if (IS_DEMO) { this.stopPlayback(); this.sampler = null; this.loadedSF2s = [this.loadedSF2s[0], { name: file.name, sf2 }]; }
      else this.loadedSF2s.push({ name: file.name, sf2 });
      const sf2Idx = this.loadedSF2s.length - 1;

      setTimeout(() => { sfWrap.classList.remove('visible'); sfProg.style.width = '0%'; }, 600);
      this.sf2StatusEl.textContent = `${file.name} is ready, with ${sf2.presets.length} sounds.`;
      this.sf2StatusEl.classList.add('loaded');
      this.sf2DropZone.classList.add('loaded');

      this.sampler?.addSF2(sf2);
      // Someone who loads a soundfont wants to hear it, so every instrument moves over.
      for (const id of CHANNELS) {
        this.channelSF2Idx[id] = sf2Idx;
        this.sampler?.setChannelSF2(id, sf2Idx);
      }
      this.populateInstrumentSelectors(true);
      this.updateSF2List();
      this.updateTransportButtons();
    } catch (err) {
      sfWrap.classList.remove('visible');
      this.sf2StatusEl.textContent = `Error: ${(err as Error).message}`;
      this.sf2StatusEl.classList.remove('loaded');
      console.error(err);
    }
  }

  private updateSF2List(): void {
    if (!this.sf2ListEl) return;
    this.sf2ListEl.replaceChildren(...this.loadedSF2s.slice(1).map((f, i) => {
      const row = document.createElement('div');
      const name = document.createElement('span');
      name.textContent = f.name;
      const remove = document.createElement('button');
      remove.className = 'btn-sm';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => this.removeSF2(i + 1));
      row.append(name, remove);
      return row;
    }));
    // Update per-channel SF2 pickers
    for (const id of CHANNELS) {
      const sel = document.getElementById(`sf2-src-${id}`) as HTMLSelectElement;
      if (!sel) continue;
      if (this.loadedSF2s.length <= 1) {
        sel.style.display = 'none';
      } else {
        sel.style.display = '';
        sel.replaceChildren(...this.loadedSF2s.map((f, i) => new Option(f.name.replace(/\.sf2$/i, ''), String(i))));
        sel.value = String(this.channelSF2Idx[id] ?? 0);
      }
    }
  }

  private removeSF2(idx: number): void {
    if (idx < 1) return; // the built-in sounds stay
    this.stopPlayback();
    this.loadedSF2s.splice(idx, 1);
    this.sampler = null; // rebuilt on the next play
    for (const id of CHANNELS) {
      const was = this.channelSF2Idx[id] ?? 0;
      if (was === idx) { this.channelSF2Idx[id] = 0; this.updateChannelInstrumentSelector(id, true); }
      else if (was > idx) this.channelSF2Idx[id] = was - 1;
    }
    if (this.loadedSF2s.length === 1) {
      this.sf2StatusEl.textContent = 'Drop .sf2 soundfonts here, or click. Optional: chip sounds are built in.';
      this.sf2StatusEl.classList.remove('loaded');
      this.sf2DropZone.classList.remove('loaded');
    }
    this.updateSF2List();
    this.updateTransportButtons();
  }

  private updateChannelInstrumentSelector(id: ChannelId, pickBest = false): void {
    const sf2Idx = this.channelSF2Idx[id] ?? 0;
    if (sf2Idx >= this.loadedSF2s.length) return;
    const { sf2 } = this.loadedSF2s[sf2Idx];
    const sel = this.selects[id];
    const prev = this.state.channels[id].presetIndex;
    if (sel) sel.innerHTML = '';
    if (sel) sf2.presets.forEach((p, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = sf2Idx === 0 ? p.name : `${p.bank === 128 ? 'Drums: ' : ''}${p.name}`;
      sel.appendChild(opt);
    });
    const defaultProg = CHANNEL_META[id].defaultProgram;
    let bestIdx = 0, bestDist = 999;
    if (id === 'noise') {
      const drumIdx = sf2.presets.findIndex(p => p.bank === 128);
      bestIdx = drumIdx >= 0 ? drumIdx : 0;
    } else {
      sf2.presets.forEach((p, i) => {
        if (p.bank === 128) return;
        const d = Math.abs(p.program - defaultProg);
        if (d < bestDist) { bestDist = d; bestIdx = i; }
      });
    }
    const finalIdx = !pickBest && prev >= 0 && prev < sf2.presets.length ? prev : bestIdx;
    this.setPreset(id, finalIdx);
  }

  private populateInstrumentSelectors(pickBest = false): void {
    for (const id of CHANNELS) this.updateChannelInstrumentSelector(id, pickBest);
  }

  private randomizeSF2Presets() {
    // Shuffle within the sounds each instrument already uses, so your own soundfont stays in charge.
    const picked: SoundSet = {};
    for (const id of CHANNELS) {
      const { presets } = this.loadedSF2s[this.channelSF2Idx[id] ?? 0].sf2;
      let pool = presets.map((_, i) => i).filter(i => (presets[i].bank === 128) === (id === 'noise'));
      // Bass needs a sound with body, or the whole song turns thin.
      if (id === 'wave' && (this.channelSF2Idx[id] ?? 0) === 0) pool = pool.filter(i => [16, 24, 33, 38, 61].includes(presets[i].program));
      if (pool.length === 0) continue;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      this.setPreset(id, pick);
      if ((this.channelSF2Idx[id] ?? 0) === 0) picked[id] = presets[pick].program;
    }
    if (this.song.config) {
      const { config, title, vibe, code } = this.song;
      const sounds = { ...this.song.sounds, ...picked };
      const newCode = encodeRecipe({ config, title, vibe, sounds });
      this.shelf.rename(code, newCode, title);
      this.setSong({ ...this.song, sounds, code: newCode });
      this.renderShelf();
    }
    this.setStatus('ok', 'New sounds! Same notes.');
  }

  private setPreset(id: ChannelId, index: number) {
    this.state.channels[id].presetIndex = index;
    if (this.selects[id]) this.selects[id].value = String(index);
  }

  /** Give built-in sounds to the instruments that use the built-in set. */
  private applySounds(sounds: SoundSet) {
    for (const id of CHANNELS) {
      const program = sounds[id];
      if (program !== undefined && (this.channelSF2Idx[id] ?? 0) === 0) this.setPreset(id, chipPresetIndex(this.loadedSF2s[0].sf2, program, id === 'noise'));
    }
  }

  private applyChannelVolumes() {
    if (!this.sampler) return;
    for (const id of CHANNELS) {
      const v = this.channelVolValues[id] ?? 1;
      this.sampler.setChannelVolume(id, v);
    }
    const mv = parseFloat((document.getElementById('vol-slider') as HTMLInputElement)?.value ?? '0.75');
    this.sampler.setVolume(mv);
  }

  // ── Result application ────────────────────────────────────────

  private applyResult(channels: Record<ChannelId, NoteEvent[]>, duration: number, bpm: number) {
    this.state.duration = duration;
    this.state.bpm      = bpm;
    this.bpmInput.value = String(Math.round(bpm));
    this.volAuto.setDuration(duration);
    // Locked channels keep their current notes (even if empty) — generation skips them.
    for (const id of CHANNELS) {
      if (this.channelLocked[id]) continue;
      this.state.channels[id].notes = channels[id];
    }
    this.seekSlider.max   = String(duration);
    this.seekSlider.value = '0';
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.updateTimeDisplay(0);
    this.currentTime = 0;
    this.humanizeBtn.disabled = false;
    // Reset swing toggle state when a new song is generated
    if (this.swingActive) {
      this.swingActive = false;
      const swingBtn = document.getElementById('global-swing');
      swingBtn?.classList.remove('active');
      swingBtn?.setAttribute('aria-pressed', 'false');
    }
  }

  // ── Playback ─────────────────────────────────────────────────

  private ensureAudioContext() {
    if (!this.audioCtx || this.audioCtx.state === 'closed') this.audioCtx = new AudioContext();
  }

  private ensureSampler(): { ctx: AudioContext; sampler: SF2Sampler } {
    this.ensureAudioContext();
    const ctx = this.audioCtx!;
    if (!this.sampler) {
      this.sampler = new SF2Sampler(ctx, this.loadedSF2s[0].sf2);
      for (const f of this.loadedSF2s.slice(1)) this.sampler.addSF2(f.sf2);
      for (const id of CHANNELS) this.sampler.setChannelSF2(id, this.channelSF2Idx[id] ?? 0);
      this.oscAnalyser = this.sampler.getAnalyser();
      this.applyChannelVolumes();
      this.applyAllPans();
    }
    return { ctx, sampler: this.sampler };
  }

  private setPlayMode(mode: PlayMode) {
    this.playMode = mode;
    (document.getElementById('play-mode') as HTMLSelectElement).value = mode;
    if (this.scheduler) this.scheduler.loop = mode === 'loop';
  }

  private togglePlay() {
    // If a channel is armed (or we're recording), allow play even on an empty
    // song so the playhead moves and you can perform / record against it.
    const allowEmpty = this.midiArmedChannels.size > 0 || this.midiRecording;
    if (this.state.isPlaying) this.pausePlayback(); else void this.startPlayback(allowEmpty);
  }

  private restartAndPlay() {
    const allowEmpty = this.midiArmedChannels.size > 0 || this.midiRecording;
    if (!allowEmpty && !CHANNELS.some(id => this.state.channels[id].notes.length > 0)) return;
    if (this.state.isPlaying) { this.seekTo(0); }
    else { this.currentTime = 0; void this.startPlayback(allowEmpty); }
  }

  private async startPlayback(allowEmpty = false) {
    const total = CHANNELS.reduce((s, id) => s + this.state.channels[id].notes.length, 0);
    if (total === 0) {
      if (!allowEmpty) { this.setStatus('err', 'Nothing to play yet. Pick a mood!'); return; }
      // Recording into an empty song: give it a default 8-bar clock to record
      // against, so the playhead actually moves and notes land in time.
      if (this.state.duration <= 0) {
        const bpm = this.state.bpm || 120;
        this.state.duration = (60 / bpm) * 4 * 8;
        this.seekSlider.max = String(this.state.duration);
      }
    }

    const { ctx, sampler } = this.ensureSampler();
    if (this.scheduler) this.scheduler.stop();

    this.scheduler = new Scheduler(ctx, sampler);
    this.scheduler.swingAmount = parseFloat(this.swingSlider.value);
    this.scheduler.metronome = this.metronomeOn;

    // Apply reverb if set
    const wet = parseFloat(this.reverbWetSlider.value);
    const decay = parseFloat(this.reverbDecaySlider.value);
    if (wet > 0) sampler.setReverbAmount(wet, decay);

    this.scheduler.onTimeUpdate = t => {
      this.currentTime = t;
      if (!this.isDraggingSeek) { this.seekSlider.value = String(t); this.updateTimeDisplay(t); }
      this.movePlayheads();
      for (const id of CHANNELS) {
        if (this.volAuto.hasAutomation(id) && this.sampler) {
          const base = this.channelVolValues[id] ?? 1;
          this.sampler.setChannelVolume(id, base * this.volAuto.getVolume(id, t));
        }
      }
    };

    this.scheduler.loop = this.playMode === 'loop';
    this.scheduler.onLoop = () => {
      this.currentTime = 0;
      this.seekSlider.value = '0';
    };

    this.scheduler.onEnded = () => {
      this.state.isPlaying = false;
      this.currentTime = 0;
      this.seekSlider.value = '0';
      this.updateTransportButtons();
      this.updateAllCanvases();
      this.updateTimeDisplay(0);
      this.stopOscilloscope();
    };

    this.scheduler.onNearEnd = () => {
      if (this.playMode !== 'endless' || !this.song.config) return;
      this.appendBars(8);
      this.song = { ...this.song, edited: true };
      this.seekSlider.max = String(this.state.duration);
      this.scheduler?.extendDuration(this.state.duration);
      this.updateAllCanvases();
    };

    this.state.isPlaying = true;
    this.updateTransportButtons();
    this.startOscilloscope();
    await this.scheduler.start(this.state, this.currentTime);
  }

  private pausePlayback() {
    if (this.midiRecording) this.setMidiRecording(false); // pause also stops jam recording
    if (this.scheduler) this.currentTime = this.scheduler.currentSongTime;
    this.scheduler?.stop();
    this.state.isPlaying = false;
    this.updateTransportButtons();
    this.stopOscilloscope();
  }

  private stopPlayback() {
    if (this.midiRecording) this.setMidiRecording(false);
    this.scheduler?.stop();
    this.state.isPlaying = false;
    this.currentTime = 0;
    this.seekSlider.value = '0';
    this.updateTransportButtons();
    this.updateTimeDisplay(0);
    this.updateAllCanvases();
    this.stopOscilloscope();
  }

  private restartPlayback() {
    if (this.state.isPlaying) { this.seekTo(0); }
    else { this.currentTime = 0; this.seekSlider.value = '0'; this.updateTimeDisplay(0); this.updateAllCanvases(); }
  }

  // Lets you drag a playhead across a channel's piano roll to scrub the song.
  // Only active when the channel is NOT in edit mode (edit mode uses the canvas
  // for placing/deleting notes instead).
  private attachScrubHandler(id: ChannelId) {
    const canvas = this.canvases[id];
    if (!canvas) return;
    // Avoid stacking duplicate listeners across re-renders.
    if ((canvas as any)._scrubHandler) {
      canvas.removeEventListener('mousedown', (canvas as any)._scrubHandler);
    }
    const xToTime = (clientX: number): number => {
      const rect = canvas.getBoundingClientRect();
      const duration = this.state.duration;
      const zoom = this.pianoRollZoom.get(id);
      const viewStart = zoom ? zoom.start : 0;
      const viewEnd   = zoom ? zoom.end   : duration;
      const xNorm = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Math.max(0, Math.min(duration, viewStart + xNorm * (viewEnd - viewStart)));
    };
    const onDown = (e: MouseEvent) => {
      if (this.editingChannels.has(id)) return;      // edit mode owns the canvas
      if (!this.state.duration) return;
      e.preventDefault();
      const move = (ev: MouseEvent) => this.seekTo(xToTime(ev.clientX));
      const up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      this.seekTo(xToTime(e.clientX));
    };
    (canvas as any)._scrubHandler = onDown;
    canvas.addEventListener('mousedown', onDown);
    if (!this.editingChannels.has(id)) canvas.style.cursor = 'ew-resize';
  }

  private seekTo(time: number) {
    this.currentTime = time;
    if (this.scheduler?.isRunning) this.scheduler.seek(time);
    this.updateTimeDisplay(time);
    this.updateAllCanvases();
  }

  // ── Mute / Solo ───────────────────────────────────────────────

  private toggleMute(id: ChannelId) {
    if (this.soloedChannel !== null && id !== this.soloedChannel) return;
    this.state.channels[id].muted = !this.state.channels[id].muted;
    const muted = this.state.channels[id].muted;
    document.getElementById(`row-${id}`)!.classList.toggle('muted', muted);
    this.muteBtns[id].classList.toggle('active', muted);
    this.muteBtns[id].textContent = muted ? 'Unmute' : 'Mute';
  }

  private toggleSolo(id: ChannelId) {
    if (this.soloedChannel === id) {
      this.soloedChannel = null;
      if (this.preSoloMutes) {
        for (const ch of CHANNELS) {
          this.state.channels[ch].muted = this.preSoloMutes[ch];
          document.getElementById(`row-${ch}`)?.classList.toggle('muted', this.preSoloMutes[ch]);
          this.muteBtns[ch]?.classList.toggle('active', this.preSoloMutes[ch]);
          if (this.muteBtns[ch]) this.muteBtns[ch].textContent = this.preSoloMutes[ch] ? 'Unmute' : 'Mute';
        }
        this.preSoloMutes = null;
      }
      this.soloBtns[id]?.classList.remove('active');
    } else {
      this.preSoloMutes = {} as Record<ChannelId, boolean>;
      for (const ch of CHANNELS) this.preSoloMutes[ch] = this.state.channels[ch].muted;
      if (this.soloedChannel) this.soloBtns[this.soloedChannel]?.classList.remove('active');
      this.soloedChannel = id;
      for (const ch of CHANNELS) {
        const shouldMute = ch !== id;
        this.state.channels[ch].muted = shouldMute;
        document.getElementById(`row-${ch}`)?.classList.toggle('muted', shouldMute);
        this.muteBtns[ch]?.classList.toggle('active', shouldMute);
        if (this.muteBtns[ch]) this.muteBtns[ch].textContent = shouldMute ? 'Unmute' : 'Mute';
      }
      this.soloBtns[id]?.classList.add('active');
    }
  }

  // ── Export ────────────────────────────────────────────────────

  private runDownload() {
    const total = CHANNELS.reduce((s, id) => s + this.state.channels[id].notes.length, 0);
    if (total === 0) { this.setStatus('err', 'Nothing to export yet!'); return; }
    try {
      downloadMIDI(buildMIDI(this.state.channels, this.state.bpm, this.channelVolValues), `${this.fileName()}.mid`);
      this.setStatus('ok', 'MIDI saved to your downloads.');
    } catch (err) { this.setStatus('err', `Export failed: ${(err as Error).message}`); }
  }

  private exportSessionNotes() {
    const c = this.song.config;
    const bpm = Math.round(this.state.bpm);
    const now = new Date().toLocaleString();

    const lines: string[] = [
      `${this.song.title || 'Bloop Maker song'}`,
      `Saved     : ${now}`,
      `BPM       : ${bpm}`,
      `Key       : ${c ? NOTE_NAMES[c.key] : 'unknown'}`,
      `Scale     : ${this.song.scale ? SCALE_WORDS[this.song.scale] : 'unknown'}`,
      `Mode      : ${c?.mode ?? 'unknown'}`,
      `Bars      : ${c?.bars ?? 'unknown'}`,
      `Seed      : ${c?.seed ?? 'none'}`,
      `Song code : ${this.song.code || 'none'}${this.song.code && this.song.edited ? ' (without your hand edits)' : ''}`,
      '',
      'Channel Assignments',
      '─'.repeat(72),
      `${'Channel'.padEnd(8)} │ ${'Role'.padEnd(20)} │ ${'SF2 File'.padEnd(22)} │ ${'Preset'.padEnd(24)} │ Idx`,
      '─'.repeat(72),
    ];

    for (const id of CHANNELS) {
      const sfIdx    = this.channelSF2Idx[id] ?? 0;
      const sfName   = this.loadedSF2s[sfIdx]?.name ?? '(no SF2)';
      const sel      = this.selects[id];
      const preset   = sel?.selectedOptions[0]?.text ?? 'none';
      const pIdx     = this.state.channels[id]?.presetIndex ?? 0;
      const role     = CHANNEL_META[id].label;
      const noteCount = this.state.channels[id]?.notes.length ?? 0;
      const activeTag = noteCount > 0 ? '' : ' (silent)';
      lines.push(
        `${id.padEnd(8)} │ ${role.padEnd(20)} │ ${sfName.padEnd(22)} │ ${preset.padEnd(24)} │ ${pIdx}${activeTag}`
      );
    }

    lines.push('─'.repeat(72));

    if (this.loadedSF2s.length > 1) {
      lines.push('');
      lines.push('Loaded Soundfonts');
      this.loadedSF2s.forEach((sf, i) => lines.push(`  [${i}] ${sf.name}`));
    }

    this.saveFile(new TextEncoder().encode(lines.join('\n')), `${this.fileName()}-notes.txt`, 'text/plain');
  }

  private exportChannel(id: ChannelId) {
    if (this.demoGate('Channel MIDI export')) return;
    const ch = this.state.channels[id];
    if (ch.notes.length === 0) { this.setStatus('err', `${CHANNEL_META[id].label} has no notes.`); return; }
    try {
      downloadMIDI(buildSingleChannelMIDI(id, ch, this.state.bpm), `${this.fileName()}-${CHANNEL_META[id].label.toLowerCase().replace(/\s+/g, '-')}.mid`);
      this.setStatus('ok', `${CHANNEL_META[id].label} saved as MIDI.`);
    } catch (err) { this.setStatus('err', `Export failed: ${(err as Error).message}`); }
  }

  private renderOptions(): RenderOptions {
    return {
      state: this.state,
      channelVolumes: this.channelVolValues,
      channelPans: this.channelPanValues,
      sf2List: this.loadedSF2s.map(f => f.sf2),
      channelSF2Idx: this.channelSF2Idx,
      reverbWet: parseFloat(this.reverbWetSlider.value),
      reverbDecay: parseFloat(this.reverbDecaySlider.value),
      swing: parseFloat(this.swingSlider.value),
      automation: id => (this.volAuto.hasAutomation(id) ? t => this.volAuto.getVolume(id, t) : undefined),
    };
  }

  private async exportAudio(kind: 'once' | 'loop' | 'layers' | 'pack' | 'part' | 'jingles' | JingleKind, part?: ChannelId) {
    if (this.demoGate('Saving audio')) return;
    if (!CHANNELS.some(id => this.state.channels[id].notes.length > 0)) { this.setStatus('err', 'Nothing to save yet. Pick a mood!'); return; }
    if (this.exporting) return;
    this.exporting = true;
    this.updateTransportButtons();
    this.setStatus('busy', 'Making your file. This can take a few seconds.');
    this.progressWrap.classList.add('visible');
    const progress = (f: number) => { this.progressFill.style.width = `${Math.round(f * 100)}%`; };
    try {
      const name = this.fileName();
      // Work on a frozen copy, so edits made while rendering cannot leak into the file.
      const base = this.renderOptions();
      const frozen = this.snapshot();
      base.state = {
        bpm: this.state.bpm, duration: this.state.duration,
        channels: Object.fromEntries(CHANNELS.map(id => [id, { ...this.state.channels[id], notes: frozen.channels[id] }])) as AppState['channels'],
      };

      if (kind === 'once' || kind === 'loop') {
        const audio = await renderSong({ ...base, loop: kind === 'loop', onProgress: progress });
        this.saveFile(encodeWav(audio, normalizingGain(audio)), `${name}${kind === 'loop' ? '-loop' : ''}.wav`, 'audio/wav');
        this.setStatus('ok', kind === 'loop' ? 'Loop saved. Set it to repeat in your game and it will not skip.' : 'Song saved to your downloads.');
      } else if (kind === 'part') {
        const { label } = CHANNEL_META[part!];
        if (!base.state.channels[part!].notes.length) { this.setStatus('err', `${label} has no notes in this song.`); return; }
        const audio = await renderSong({ ...base, only: [part!], onProgress: progress });
        this.saveFile(encodeWav(audio, normalizingGain(audio)), `${name}-${label.toLowerCase()}.wav`, 'audio/wav');
        this.setStatus('ok', `${label} saved on its own.`);
      } else if (kind === 'pack') {
        const text = (t: string) => new TextEncoder().encode(t);
        const midi = buildMIDI(this.state.channels, this.state.bpm, this.channelVolValues), project = this.projectFile(), cover = await this.coverFile();
        const { title, code } = this.song;
        const once = await renderSong({ ...base, onProgress: f => progress(f / 2) });
        const loop = await renderSong({ ...base, loop: true, onProgress: f => progress(0.5 + f / 2) });
        this.saveFile(makeZip([
          { name: `${name}.wav`, data: encodeWav(once, normalizingGain(once)) },
          { name: `${name}-loop.wav`, data: encodeWav(loop, normalizingGain(loop)) },
          { name: `${name}.mid`, data: midi },
          { name: `${name}-cover.png`, data: cover },
          { name: `${name}.bloop`, data: project },
          { name: 'READ ME.txt', data: text(`${title}\n\nThis song is yours. Use it, sell it, chop it up, burn it to a tape. No credit needed.\nIf you loaded your own soundfont, its license counts too.\n\nThe .bloop file opens in Bloop Maker, so anyone you hand this to can change it.\n${code ? `\nSong code, for sending by hand:\n${code}\n` : ''}`) },
        ]), `${name}-everything.zip`, 'application/zip');
        this.setStatus('ok', 'Song pack saved. Game sounds and layered loops download separately.');
      } else if (kind === 'layers') {
        const layers: { file: string; only: ChannelId[] }[] = [
          { file: '1-calm',   only: ['wave', 'pulse3', 'pad'] },
          { file: '2-normal', only: ['wave', 'pulse3', 'pad', 'pulse1', 'pulse2'] },
          { file: '3-danger', only: CHANNELS },
        ];
        const audio: Awaited<ReturnType<typeof renderSong>>[] = [];
        for (const [i, l] of layers.entries()) {
          audio.push(await renderSong({ ...base, only: l.only, loop: true }));
          progress((i + 1) / layers.length);
        }
        const gain = Math.min(...audio.map(a => normalizingGain(a))); // one gain, so fades between layers do not jump
        this.saveFile(makeZip([
          ...layers.map((l, i) => ({ name: `${name}-${l.file}.wav`, data: encodeWav(audio[i], gain) })),
          { name: 'READ ME.txt', data: new TextEncoder().encode('Three loops of the same song, all exactly the same length.\nStart them together, set each one to repeat, and fade their volumes to match the action.\n\ncalm: bass, sparkle and pad\nnormal: calm plus the tune and harmony\ndanger: everything, with drums if the song has them\n') },
        ]), `${name}-layers.zip`, 'application/zip');
        this.setStatus('ok', 'Three matching loops saved in one zip.');
      } else if (kind !== 'jingles') {
        const { file, label } = JINGLES.find(j => j.kind === kind)!;
        const audio = await renderSong({ ...base, state: this.jingleState(kind), swing: 0, automation: undefined });
        this.saveFile(encodeWav(audio, normalizingGain(audio)), `${file}.wav`, 'audio/wav');
        this.setStatus('ok', `${label} sound saved to your downloads.`);
      } else {
        const files = [];
        const sounds = JINGLES.map(j => ({ file: j.file, state: this.jingleState(j.kind) }));
        for (const j of sounds) {
          const audio = await renderSong({ ...base, state: j.state, swing: 0, automation: undefined });
          files.push({ name: `${j.file}.wav`, data: encodeWav(audio, normalizingGain(audio)) });
          progress(files.length / JINGLES.length);
        }
        this.saveFile(makeZip(files), `${name}-game-sounds.zip`, 'application/zip');
        this.setStatus('ok', `${files.length} matching game sounds saved in one zip.`);
      }
    } catch (err) {
      this.setStatus('err', `Saving failed: ${(err as Error).message}`);
      console.error(err);
    } finally {
      this.exporting = false;
      this.updateTransportButtons();
      setTimeout(() => { this.progressWrap.classList.remove('visible'); this.progressFill.style.width = '0%'; }, 800);
    }
  }

  private jingleState(kind: JingleKind): RenderOptions['state'] {
    const jingle = makeJingle(kind, this.songKey(), this.song.scale ?? 'major');
    const channels = Object.fromEntries(CHANNELS.map(id => [id, {
      ...this.state.channels[id], muted: false, notes: jingle.notes.filter(n => n.channel === id).map(n => n.note),
    }])) as AppState['channels'];
    return { channels, duration: jingle.duration, bpm: 120 };
  }

  /** Poke the dog or a creature: it jumps, makes a noise and says something. */
  private boop(kind: JingleKind, who: Element) {
    jump(who);
    this.soundJingle(kind);
    this.setStatus('ok', woof());
  }

  private lastJingle: JingleKind = 'coin';
  private coins = 0;

  private playJingle(kind: JingleKind) {
    this.lastJingle = kind;
    const { label } = JINGLES.find(j => j.kind === kind)!;
    const save = document.getElementById('jingle-save') as HTMLButtonElement;
    save.hidden = IS_DEMO;
    save.textContent = `Save "${label}"`;
    if (kind === 'coin') {
      this.coins++;
      this.setStatus('ok', this.coins % 10 === 0 ? `COIN RAIN! ${this.coins} coins!` : this.coins === 1 ? 'You got a coin!' : `You got ${this.coins} coins!`);
      if (this.coins % 10 === 0) coinRain(Math.min(80, 20 + this.coins));
    }
    this.soundJingle(kind);
  }

  private soundJingle(kind: JingleKind) {
    const { ctx, sampler } = this.ensureSampler();
    void ctx.resume();
    const { channels } = this.jingleState(kind);
    for (const id of CHANNELS) {
      for (const n of channels[id].notes) sampler.playNote(channels[id].presetIndex, n.midi, n.velocity, ctx.currentTime + 0.03 + n.time, n.duration, id);
    }
  }

  // ── The friendly layer: moods, tweaks, shelf, sharing ─────────

  private exporting = false;

  private bindFriendlyControls() {
    const on = (id: string, handler: () => void) => document.getElementById(id)!.addEventListener('click', handler);
    const input = (id: string) => document.getElementById(id) as HTMLInputElement;

    document.querySelectorAll<HTMLElement>('[data-vibe]').forEach(b => b.addEventListener('click', () => this.playVibe(findVibe(b.dataset.vibe)!)));
    document.querySelectorAll<HTMLElement>('[data-tweak]').forEach(b => b.addEventListener('click', () => this.tweakSong(b.dataset.tweak as Tweak)));
    document.querySelectorAll<HTMLElement>('[data-jingle]').forEach(b => b.addEventListener('click', () => this.playJingle(b.dataset.jingle as JingleKind)));
    on('surprise-btn', () => this.randomAndGenerate());
    on('new-sounds-btn', () => this.randomizeSF2Presets());
    on('jingles-save', () => void this.exportAudio('jingles'));
    on('jingle-save', () => void this.exportAudio(this.lastJingle));
    on('dog-btn', () => this.boop('coin', document.querySelector('.status-dog')!));
    document.querySelectorAll('.ascii-side span').forEach((s, i) => s.addEventListener('click', () => this.boop(JINGLES[i % JINGLES.length].kind, s)));
    on('save-close', () => document.getElementById('save-btn')!.click());
    on('star-btn', () => this.toggleStar());
    on('share-btn', () => this.openShareModal(false));
    on('view-simple', () => this.setView('simple'));
    on('view-studio', () => this.setView('studio'));
    on('open-studio', () => { this.setView('studio'); window.scrollTo({ top: 0 }); });

    const title = input('song-title');
    title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); });
    title.addEventListener('change', () => this.renameSong(title.value));

    document.getElementById('play-mode')!.addEventListener('change', e => {
      this.setPlayMode((e.target as HTMLSelectElement).value as PlayMode);
      this.setStatus('ok', { loop: 'The song will loop.', once: 'The song will play once.', endless: 'I will keep writing more until you stop me.' }[this.playMode]);
    });

    const overview = document.getElementById('overview') as HTMLCanvasElement;
    overview.addEventListener('pointerdown', e => {
      if (!this.state.duration) return;
      overview.setPointerCapture(e.pointerId);
      const jump = (ev: PointerEvent) => {
        const r = overview.getBoundingClientRect();
        this.seekTo(Math.max(0, Math.min(0.999, (ev.clientX - r.left) / r.width)) * this.state.duration);
      };
      jump(e);
      overview.onpointermove = jump;
      overview.onpointerup = overview.onpointercancel = () => { overview.onpointermove = null; };
    });

    // Save menu
    const menu = document.getElementById('save-menu')!, saveBtn = document.getElementById('save-btn')!;
    const openMenu = (open: boolean) => {
      menu.hidden = !open;
      this.toast?.classList.remove('on');
      if (open) (document.getElementById('save-more') as HTMLDetailsElement).open = this.view === 'studio' || IS_DEMO;
      saveBtn.setAttribute('aria-expanded', String(open));
      if (open) input('export-name').placeholder = this.fileName(true);
    };
    saveBtn.addEventListener('click', () => openMenu(menu.hidden));
    document.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('.save-wrap')) openMenu(false); });
    menu.querySelectorAll('button').forEach(b => b.addEventListener('click', () => openMenu(false)));
    on('wav-loop-btn', () => void this.exportAudio('loop'));
    on('layers-btn', () => void this.exportAudio('layers'));
    on('pack-btn', () => void this.exportAudio('pack'));
    on('save-project-btn', () => this.saveProject());
    on('info-btn', () => this.exportSessionNotes());

    // Sharing
    const cover = document.getElementById('cover-modal')!;
    on('cover-btn', () => { drawCover(document.getElementById('cover-big') as HTMLCanvasElement, this.coverSong()); cover.classList.add('open'); document.getElementById('cover-save')!.focus(); });
    on('cover-close', () => { cover.classList.remove('open'); document.getElementById('cover-btn')!.focus(); });
    on('cover-save', async () => { this.saveFile(await this.coverFile(), `${this.fileName()}-cover.png`, 'image/png'); this.setStatus('ok', 'Cover saved. Print it, fold it, put it on a tape.'); });

    const share = document.getElementById('share-modal')!;
    on('share-close', () => share.classList.remove('open'));
    share.addEventListener('click', e => { if (e.target === share) share.classList.remove('open'); });
    on('share-copy', () => { input('share-text').select(); void this.copyText(input('share-text').value, 'Copied! Send it to someone.'); });
    const openCode = () => {
      const recipe = decodeRecipe(input('code-input').value);
      document.getElementById('code-error')!.textContent = recipe ? '' : 'I cannot read that one. Copy the whole link or code and try again.';
      if (!recipe) return;
      share.classList.remove('open');
      input('code-input').value = '';
      this.openRecipe(recipe);
    };
    on('code-open', openCode);
    input('code-input').addEventListener('keydown', e => { if (e.key === 'Enter') openCode(); });

    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (!menu.hidden) { openMenu(false); saveBtn.focus(); }
      document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
    });
  }

  private setView(view: 'simple' | 'studio', save = true) {
    this.view = view;
    document.body.classList.toggle('view-simple', view === 'simple');
    document.body.classList.toggle('view-studio', view === 'studio');
    for (const v of ['simple', 'studio']) document.getElementById(`view-${v}`)!.setAttribute('aria-pressed', String(v === view));
    if (save) localStorage.setItem('bloopView', view);
  }

  private setControls(c: { bpm: number; scale: string; drums: boolean; sparseness: number }) {
    const el = (id: string) => document.getElementById(id) as HTMLInputElement;
    if (!this.bpmLocked) el('gen-bpm').value = String(c.bpm);
    el('gen-scale').value = c.scale;
    el('gen-noise').checked = c.drums;
    el('gen-sparseness').value = String(c.sparseness);
    el('gen-sparseness').setAttribute('aria-valuetext', `${Math.round(c.sparseness * 100)}%`);
  }

  private setVibe(vibe: Vibe | undefined) {
    this.currentVibe = vibe;
    document.querySelectorAll<HTMLElement>('[data-vibe]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vibe === vibe?.id)));
  }

  private playVibe(vibe: Vibe, keepSettings = false) {
    this.setVibe(vibe);
    this.genMode = vibe.mode;
    this.steeringMode = null;
    this.refreshSteer();
    const scale = vibe.scales[Math.floor(Math.random() * vibe.scales.length)];
    if (keepSettings) (document.getElementById('gen-scale') as HTMLSelectElement).value = scale;
    else this.setControls({ bpm: vibe.bpm, scale, drums: vibe.drums, sparseness: vibe.sparseness });
    this.runGenerator({ vibe, sounds: vibe.sounds });
  }

  /** Same mood and sliders, new song. In the Studio the visible controls decide everything. */
  private makeAnother() {
    if (this.view === 'simple' && this.currentVibe) this.playVibe(this.currentVibe, true);
    else this.runGenerator({ vibe: this.currentVibe, sounds: this.currentVibe?.sounds ?? soundsForMode(this.genMode) });
  }

  private tweakSong(kind: Tweak) {
    const from = this.song.config;
    if (!from) return;
    const c: GenConfig = { ...from };
    const speed = from.bpm ?? 120, space = from.sparseness ?? 0;
    let label: string = kind;
    if (kind === 'happier' || kind === 'darker') {
      const scale = this.song.scale ?? 'major';
      const at = MOOD_LADDER.indexOf(scale);
      const step = kind === 'happier' ? 2 : -2;
      const to = at < 0 ? (kind === 'happier' ? 6 : 0) : Math.max(0, Math.min(MOOD_LADDER.length - 1, at + step));
      if (to === at) { this.setStatus('ok', `This is as ${kind === 'happier' ? 'happy' : 'dark'} as I can go.`); return; }
      c.scaleType = MOOD_LADDER[to];
    } else if (kind === 'faster' || kind === 'slower') {
      c.bpm = Math.round(Math.max(40, Math.min(220, kind === 'faster' ? speed * 1.15 : speed / 1.15)));
      if (c.bpm === speed) { this.setStatus('ok', `This is as ${kind === 'faster' ? 'fast' : 'slow'} as I can go.`); return; }
    } else if (kind === 'busier' || kind === 'calmer') {
      c.sparseness = Math.round(Math.max(0, Math.min(0.8, space + (kind === 'busier' ? -0.2 : 0.2))) * 100) / 100;
      if (c.sparseness === space) { this.setStatus('ok', `This is as ${kind === 'busier' ? 'busy' : 'calm'} as I can go.`); return; }
    } else if (kind === 'longer' || kind === 'shorter') {
      c.bars = Math.max(8, Math.min(IS_DEMO ? DEMO_MAX_BARS : 128, kind === 'longer' ? from.bars * 2 : Math.round(from.bars / 2)));
      if (c.bars === from.bars) { this.setStatus('ok', `This is as ${kind === 'longer' ? 'long' : 'short'} as I can go.`); return; }
    } else if (kind === 'drums') {
      c.generateNoise = from.generateNoise === false;
      label = c.generateNoise ? 'with drums' : 'no drums';
    } else if (kind === 'dropbeat') {
      c.dropBeat = !from.dropBeat || undefined;
      label = c.dropBeat ? 'tripping' : 'steady';
    } else if (kind === 'wreck') {
      c.wreck = (from.wreck ?? 0) + 1;
      if (c.wreck > MAX_WRECK) { this.setStatus('ok', 'It cannot get more wrecked than this. Respect. Undo repairs it.'); return; }
      label = ['wrecked', 'very wrecked', 'totally wrecked'][c.wreck - 1];
    } else {
      c.take = (from.take ?? 0) + 1;
      label = `take ${c.take + 1}`;
    }
    const base = this.song.title.replace(/ \((happier|darker|faster|slower|busier|calmer|longer|shorter|with drums|no drums|tripping|steady|wrecked|very wrecked|totally wrecked|take \d+)\)$/, '');
    const title = `${base.slice(0, 46)} (${label})`;
    this.makeSong(c, { title, vibe: this.song.vibe, sounds: this.song.sounds, keepPlace: true });
    this.setStatus('ok', `Same song, ${kind === 'fresh' ? 'new notes' : label}. Undo brings the old one back.`);
  }

  /** Everything that hops does it on the beat of this song. */
  private keepBeat() {
    const beat = 60 / (this.state.bpm || 120);
    document.body.style.setProperty('--beat', `${beat < 0.45 ? beat * 2 : beat}s`);
  }

  private setSong(song: SongInfo) {
    document.getElementById('jingle-save')!.hidden = true;
    this.song = song;
    this.keepBeat();
    const title = document.getElementById('song-title') as HTMLInputElement;
    title.value = song.title;
    title.classList.toggle('long', song.title.length > 22);
    const c = song.config;
    const facts = [
      c ? `${NOTE_NAMES[c.key]} ${song.scale ? SCALE_WORDS[song.scale] : ''}` : 'Imported',
      `${Math.round(this.state.bpm)} BPM`,
    ];
    document.getElementById('song-key')!.textContent = song.title ? `${facts.join('  ·  ')}  ·  ` : '';
    document.getElementById('song-length')!.textContent = song.title ? this.formatTime(this.state.duration) : '';
    document.getElementById('tweak-dropbeat')!.textContent = c?.dropBeat ? 'give the beat back' : 'drop a beat';
    document.getElementById('tweak-drums')!.textContent = c?.generateNoise === false ? 'add drums' : 'no drums';
    document.body.classList.toggle('has-recipe', !!c);
    this.updateStar();
  }

  private renameSong(raw: string) {
    const title = raw.trim().slice(0, 60);
    if (!title) { this.setSong(this.song); return; }
    const { config, vibe, sounds, code } = this.song;
    const newCode = config ? encodeRecipe({ config, title, vibe, sounds }) : '';
    if (config) this.shelf.rename(code, newCode, title);
    this.setSong({ ...this.song, title, code: newCode });
    this.renderShelf();
  }

  private updateStar() {
    const btn = document.getElementById('star-btn') as HTMLButtonElement;
    const starred = this.shelf.isStarred(this.song.code);
    btn.disabled = !this.song.code;
    btn.setAttribute('aria-pressed', String(starred));
    btn.querySelector('span')!.textContent = starred ? 'Kept' : 'Keep';
  }

  private starredAt = 0;

  private toggleStar() {
    if (performance.now() - this.starredAt < 600) return; // a double click means keep, not keep and drop again
    this.starredAt = performance.now();
    const { code, title, vibe, edited } = this.song;
    if (!code) return;
    const starred = this.shelf.toggleStar({ code, title, vibe });
    if (starred === null) this.setStatus('err', 'The shelf is full. Unstar an old song first.');
    else if (starred) this.setStatus('ok', edited ? 'Kept, as it was first made. For your hand edits, save a Project too.' : 'Kept! It stays on your shelf.');
    else this.setStatus('ok', 'No longer kept.');
    this.updateStar();
    this.renderShelf();
  }

  private renderShelf() {
    if (this.song.code) try { localStorage.setItem('bloopLast', this.song.code); } catch { /* storage full or blocked */ }
    const songs = this.shelf.list();
    document.getElementById('shelf-card')!.hidden = songs.length === 0;
    document.getElementById('shelf-list')!.replaceChildren(...songs.map(s => {
      const item = document.createElement('div');
      item.className = `shelf-song${s.starred ? ' starred' : ''}${s.code === this.song.code ? ' current' : ''}`;
      const open = document.createElement('button');
      open.className = 'shelf-open';
      open.title = 'Play this song';
      const vibe = findVibe(s.vibe);
      open.innerHTML = (s.starred ? ICON.star : '') + pixelIcon(vibe?.icon ?? SURPRISE_ICON); // fixed artwork only
      const name = document.createElement('span');
      name.textContent = s.title; // may come from a link, so never as HTML
      open.append(name);
      open.addEventListener('click', () => {
        const recipe = decodeRecipe(s.code);
        if (recipe) this.openRecipe(recipe);
        else { this.shelf.remove(s.code); this.renderShelf(); this.setStatus('err', 'That one could not be read, so I took it off the shelf.'); }
      });
      const remove = document.createElement('button');
      remove.className = 'shelf-remove';
      remove.textContent = 'x';
      remove.title = 'Take off the shelf';
      remove.setAttribute('aria-label', `Take ${s.title} off the shelf`);
      remove.addEventListener('click', () => { this.shelf.remove(s.code); this.renderShelf(); this.updateStar(); });
      item.append(open, remove);
      return item;
    }));
  }

  private openRecipe(recipe: Recipe, play = true, ready = `Someone sent you "${recipe.title}". Press play!`) {
    if (IS_DEMO) recipe.config.bars = Math.min(recipe.config.bars, DEMO_MAX_BARS);
    const { config } = recipe;
    this.genMode = config.mode;
    this.setVibe(findVibe(recipe.vibe));
    this.setControls({ bpm: config.bpm ?? 120, scale: config.scaleType ?? '', drums: config.generateNoise !== false, sparseness: config.sparseness ?? 0.4 });
    (document.getElementById('gen-bars') as HTMLInputElement).value = String(config.bars);
    const extras = Object.entries(config.extraChannelRoles ?? {}) as [ChannelId, string][];
    if (!IS_DEMO && extras.some(([id]) => !this.activeExtraChannels.has(id))) {
      for (const [id, role] of extras) { this.activeExtraChannels.add(id); this.extraChannelRoles[id] = role; this.channelStyle[id] = role; }
      this.rerenderChannelsList();
    }
    this.makeSong(config, { title: recipe.title, vibe: recipe.vibe, sounds: recipe.sounds ?? {}, play, ignoreLocks: true });
    this.setStatus('ok', play ? `"${recipe.title}" is back.` : ready);
  }

  /** On a return visit the song you had last is waiting, ready to play. */
  private openLastSong() {
    if (this.song.code) return;
    const last = this.shelf.list().find(s => s.code === localStorage.getItem('bloopLast'));
    const recipe = last && decodeRecipe(last.code);
    if (recipe) this.openRecipe(recipe, false, `Welcome back! "${recipe.title}" is where you left it. Press play!`);
  }

  private openSharedLink() {
    if (!location.hash.startsWith('#song=')) { this.openLastSong(); return; }
    const recipe = decodeRecipe(location.hash), fromSite = location.hash.endsWith('&from=site');
    history.replaceState(null, '', location.pathname + location.search);
    // Browsers only allow sound after a click, so wait for Play.
    if (recipe) this.openRecipe(recipe, false, fromSite ? `Here is "${recipe.title}". Press play!` : undefined);
    else this.setStatus('err', 'That song link is broken or incomplete. Ask for it again, or pick a mood!');
  }

  private openShareModal(toOpen: boolean) {
    const { code, edited } = this.song;
    const onWeb = /^https?:$/.test(location.protocol);
    document.getElementById('share-mine')!.hidden = toOpen || !code;
    document.getElementById('code-error')!.textContent = '';
    if (code) {
      document.getElementById('share-note')!.textContent =
        (onWeb ? 'Anyone who opens this link gets the same song.' : 'Anyone with Bloop Maker can open this code from the File menu in the Studio.')
        + (edited ? ' It does not include notes you changed by hand. Send a Project file for those.' : '');
      (document.getElementById('share-text') as HTMLInputElement).value = onWeb ? `${location.origin}${location.pathname}#song=${code}` : code;
    }
    document.getElementById('share-modal')!.classList.add('open');
    document.getElementById(toOpen || !code ? 'code-input' : 'share-copy')!.focus();
  }

  private async copyText(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); this.setStatus('ok', done); }
    catch { this.setStatus('err', 'Your browser blocked copying. Select the text and press Ctrl+C.'); }
  }

  private setLock(id: ChannelId, on: boolean) {
    this.channelLocked[id] = on;
    const btn = document.getElementById(`lock-${id}`);
    btn?.classList.toggle('active', on);
    btn?.setAttribute('aria-pressed', String(on));
  }

  private songKey(): number {
    if (this.song.config) return this.song.config.key;
    const chosen = parseInt((document.getElementById('gen-key') as HTMLSelectElement).value, 10);
    return Number.isNaN(chosen) ? 0 : chosen;
  }

  /** A tidy file name from the name box or the song title. */
  private fileName(ignoreCustom = false): string {
    const custom = ignoreCustom ? '' : (document.getElementById('export-name') as HTMLInputElement).value.trim();
    if (custom) return custom.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').slice(0, 80);
    return this.song.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'bloop';
  }

  private saveFile(data: Uint8Array, name: string, type: string) {
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000); // give the browser time to start the download
  }

  private coverSong(): CoverSong {
    const c = this.song.config;
    const facts = [c ? `${NOTE_NAMES[c.key]} ${this.song.scale ? SCALE_WORDS[this.song.scale] : ''}` : '', `${Math.round(this.state.bpm)} BPM`, c ? `no. ${c.seed}` : ''];
    return {
      title: this.song.title || 'Untitled', facts: facts.filter(Boolean).join('  /  '), seed: c?.seed ?? 0,
      icon: findVibe(this.song.vibe)?.icon ?? SURPRISE_ICON, parts: this.state.channels, duration: this.state.duration, bpm: this.state.bpm || 120,
    };
  }

  private async coverFile(): Promise<Uint8Array> {
    const canvas = document.createElement('canvas');
    drawCover(canvas, this.coverSong());
    const blob = await new Promise<Blob>((done, fail) => canvas.toBlob(b => (b ? done(b) : fail(new Error('no picture'))), 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }

  private thumbNote = -1;

  /** The little cover tears itself up while the song plays, one tune note at a time. */
  private drawThumb(always = false) {
    const canvas = document.getElementById('cover-thumb') as HTMLCanvasElement;
    if (!this.state.duration) return;
    const still = !this.state.isPlaying || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const beat = still ? -1 : Math.floor(this.currentTime / (60 / (this.state.bpm || 120)));
    if (!always && (beat === this.thumbNote || !this.onScreen.has(canvas))) return;
    this.thumbNote = beat;
    drawThumb(canvas, this.coverSong(), still ? Infinity : this.currentTime);
  }

  private drawOverview() {
    this.drawThumb(true);
    drawSongPicture(document.getElementById('overview') as HTMLCanvasElement, this.state.channels, this.state.duration);
    this.movePlayheads();
  }

  // ── Oscilloscope ──────────────────────────────────────────────

  private startOscilloscope() {
    if (!this.oscAnalyser || !this.oscCanvas) return;
    this.stopOscilloscope();
    this.startMatrixOsc();
    const canvas = this.oscCanvas;
    const ctx    = canvas.getContext('2d')!;
    const W = canvas.width, H = canvas.height;
    const bufLen = this.oscAnalyser.frequencyBinCount;
    const data   = new Float32Array(bufLen);
    let hue = 0;
    const sparks: { x: number; y: number; vx: number; vy: number; life: number; h: number }[] = [];

    const draw = () => {
      this.oscRafId = requestAnimationFrame(draw);
      if (!this.onScreen.has(canvas)) return;
      this.oscAnalyser!.getFloatTimeDomainData(data);
      hue = (hue + 1.2) % 360;

      // Translucent trail for motion blur feel
      ctx.fillStyle = 'rgba(4,2,18,0.72)';
      ctx.fillRect(0, 0, W, H);

      // Subtle grid in current hue color
      ctx.strokeStyle = `hsla(${hue},80%,65%,0.10)`;
      ctx.lineWidth = 0.5;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(0, (H / 4) * i); ctx.lineTo(W, (H / 4) * i); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();

      // Glow pass — fat, soft halo
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0,    `hsla(${hue},100%,70%,0.18)`);
      grad.addColorStop(0.25, `hsla(${(hue+60)%360},100%,70%,0.18)`);
      grad.addColorStop(0.5,  `hsla(${(hue+120)%360},100%,72%,0.18)`);
      grad.addColorStop(0.75, `hsla(${(hue+200)%360},100%,70%,0.18)`);
      grad.addColorStop(1,    `hsla(${(hue+300)%360},100%,70%,0.18)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 7;
      ctx.beginPath();
      for (let i = 0; i < bufLen; i++) {
        const x = (i / bufLen) * W;
        const y = H / 2 + data[i] * H * 0.44;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Sharp waveform line with rainbow gradient
      const grad2 = ctx.createLinearGradient(0, 0, W, 0);
      grad2.addColorStop(0,    `hsl(${hue},100%,80%)`);
      grad2.addColorStop(0.25, `hsl(${(hue+72)%360},100%,82%)`);
      grad2.addColorStop(0.5,  `hsl(${(hue+144)%360},100%,80%)`);
      grad2.addColorStop(0.75, `hsl(${(hue+216)%360},100%,82%)`);
      grad2.addColorStop(1,    `hsl(${(hue+288)%360},100%,80%)`);
      ctx.strokeStyle = grad2;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < bufLen; i++) {
        const x = (i / bufLen) * W;
        const y = H / 2 + data[i] * H * 0.44;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        // Spawn spark at amplitude peaks
        if (i % 8 === 0 && Math.abs(data[i]) > 0.5) {
          sparks.push({ x, y, vx: (Math.random()-0.5)*2, vy: (Math.random()-1)*2.5, life: 1, h: (hue+i)%360 });
        }
      }
      ctx.stroke();

      // Sparks
      for (let si = sparks.length - 1; si >= 0; si--) {
        const s = sparks[si];
        s.x += s.vx; s.y += s.vy; s.vy += 0.12; s.life -= 0.055;
        if (s.life <= 0) { sparks.splice(si, 1); continue; }
        ctx.beginPath();
        ctx.arc(s.x, s.y, 1.5 * s.life, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${s.h},100%,80%,${s.life})`;
        ctx.fill();
      }
      if (sparks.length > 120) sparks.splice(0, sparks.length - 120);
    };
    draw();
  }

  private stopOscilloscope() {
    if (this.oscRafId !== null) { cancelAnimationFrame(this.oscRafId); this.oscRafId = null; }
    if (this.matrixRafId !== null) { cancelAnimationFrame(this.matrixRafId); this.matrixRafId = null; }
    this.startOscIdle();
    this.startMatrixIdle();
  }

  private startOscIdle() {
    const canvas = this.oscCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width, H = canvas.height;
    let hue = 200;
    const draw = () => {
      const t = 0; // a still picture: nothing is playing
      ctx.fillStyle = 'rgba(4,2,18,1)';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = `hsla(${hue},60%,60%,0.09)`;
      ctx.lineWidth = 0.5;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(0, (H / 4) * i); ctx.lineTo(W, (H / 4) * i); ctx.stroke();
      }
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0,   `hsla(${hue},100%,70%,0.45)`);
      grad.addColorStop(0.5, `hsla(${(hue+80)%360},100%,72%,0.45)`);
      grad.addColorStop(1,   `hsla(${(hue+160)%360},100%,70%,0.45)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = 0; x <= W; x++) {
        const y = H / 2 + Math.sin((x / W) * Math.PI * 4 + t) * H * 0.07;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    draw();
  }

  // The wave and the little creatures only cost work while they can be seen.
  private onScreen = new Set<Element>();
  private screenWatch = new IntersectionObserver(entries => {
    for (const e of entries) e.isIntersecting ? this.onScreen.add(e.target) : this.onScreen.delete(e.target);
  });

  // Note pictures are drawn at the exact size they are shown, so they stay sharp.
  private sizeWatch = new ResizeObserver(entries => {
    for (const { target } of entries) {
      if (target.id === 'overview') { this.drawOverview(); continue; }
      const id = target.id.replace('canvas-', '') as ChannelId;
      this.drawPianoRoll(id);
      this.volAuto.draw(id);
    }
  });

  private watchCanvases() {
    this.sizeWatch.disconnect();
    this.sizeWatch.observe(document.getElementById('overview')!);
    for (const id of CHANNELS) if (this.canvases[id]) this.sizeWatch.observe(this.canvases[id]);
    this.screenWatch.observe(this.oscCanvas);
    this.screenWatch.observe(this.matrixCanvas);
    this.screenWatch.observe(document.getElementById('cover-thumb')!);
  }

  // ── Matrix oscilloscope ──────────────────────────────────────

  private startMatrixOsc() {
    if (!this.oscAnalyser || !this.matrixCanvas) return;
    if (this.matrixRafId !== null) { cancelAnimationFrame(this.matrixRafId); this.matrixRafId = null; }
    const canvas = this.matrixCanvas;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width, H = canvas.height;
    const bufLen = this.oscAnalyser.fftSize >> 1;
    const timeData = new Uint8Array(this.oscAnalyser.fftSize);
    const freqData = new Uint8Array(bufLen);

    // ASCII creatures that bounce to the music
    const CHARS = this.vizCharPool.length > 0 ? this.vizCharPool : ASCII_POOLS[0];
    const NUM = Math.min(CHARS.length, 10);
    type Creature = { x: number; vx: number; charIdx: number; bobPhase: number; bobSpeed: number; };
    const creatures: Creature[] = Array.from({ length: NUM }, (_, i) => ({
      x: (i / NUM) * W + W / NUM / 2,
      vx: (Math.random() - 0.5) * 0.4,
      charIdx: i % CHARS.length,
      bobPhase: Math.random() * Math.PI * 2,
      bobSpeed: 0.04 + Math.random() * 0.03,
    }));
    let t = 0;

    const draw = () => {
      this.matrixRafId = requestAnimationFrame(draw);
      t++;
      if (t % 2 || !this.onScreen.has(canvas)) return; // half speed is plenty here
      this.oscAnalyser!.getByteFrequencyData(freqData);
      this.oscAnalyser!.getByteTimeDomainData(timeData);

      // Overall amplitude (0–1)
      let sum = 0;
      for (let i = 0; i < timeData.length; i++) sum += Math.abs(timeData[i] - 128);
      const amp = Math.min(1, (sum / timeData.length) / 40);

      // Per-creature frequency band (spread creatures across freq spectrum)
      ctx.clearRect(0, 0, W, H);

      // Slowly cycle big ASCII art in the background
      const artIdx = Math.floor(t / 420) % ASCII_ART_BIG.length;
      const artLines = ASCII_ART_BIG[artIdx];
      const artFade = Math.sin((t % 420) / 420 * Math.PI) * 0.18;
      if (artFade > 0.01) {
        const sc = VIZ_SCHEMES[this.vizColorIdx];
        const [ar, ag, ab] = sc.r < 0 ? [80, 160, 255] : [sc.r, sc.g, sc.b];
        ctx.font = '9px monospace';
        ctx.textBaseline = 'top';
        artLines.forEach((line, li) => {
          ctx.fillStyle = `rgba(${ar},${ag},${ab},${artFade})`;
          ctx.fillText(line, W / 2 - ctx.measureText(line).width / 2, li * 11 + (H - artLines.length * 11) / 2);
        });
      }

      for (let ci = 0; ci < creatures.length; ci++) {
        const c = creatures[ci];

        // Each creature listens to its own freq band
        const binStart = Math.floor((ci / NUM) * bufLen * 0.6);
        const binEnd   = Math.floor(((ci + 1) / NUM) * bufLen * 0.6);
        let bandSum = 0;
        for (let b = binStart; b < binEnd; b++) bandSum += freqData[b];
        const bandAmp = Math.min(1, (bandSum / ((binEnd - binStart) * 255)) * 3.5);

        // Move and bounce off walls
        c.x += c.vx * (1 + bandAmp * 3);
        if (c.x < 20) { c.x = 20; c.vx = Math.abs(c.vx); }
        if (c.x > W - 20) { c.x = W - 20; c.vx = -Math.abs(c.vx); }

        // Bob up and down with the beat
        c.bobPhase += c.bobSpeed + amp * 0.12;
        const bob = Math.sin(c.bobPhase) * (6 + bandAmp * 18);
        const y = H / 2 + bob;

        // Size pulses with its band amplitude
        const fontSize = Math.round(11 + bandAmp * 14);
        const alpha = 0.55 + bandAmp * 0.45;
        const scheme = VIZ_SCHEMES[this.vizColorIdx];
        let cr: number, cg: number, cb: number;
        if (scheme.r < 0) {
          // Rainbow: cycle hue per creature + time
          const hue = ((ci / NUM) * 360 + t * 0.5) % 360;
          const [hr, hg, hb] = hslToRgb(hue / 360, 1, 0.55 + bandAmp * 0.25);
          cr = hr; cg = hg; cb = hb;
        } else {
          const lo = 0.45, hi = 1.0;
          cr = Math.round(scheme.r * (lo + bandAmp * (hi - lo)));
          cg = Math.round(scheme.g * (lo + bandAmp * (hi - lo)));
          cb = Math.round(scheme.b * (lo + bandAmp * (hi - lo)));
        }
        ctx.font = `${fontSize}px monospace`;
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha})`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(CHARS[c.charIdx % CHARS.length], c.x, y);

        // Tiny sparkle on loud hits
        if (bandAmp > 0.7) {
          ctx.fillStyle = `rgba(${cr},${cg},${cb},${bandAmp - 0.4})`;
          ctx.font = `${Math.round(fontSize * 0.55)}px monospace`;
          ctx.fillText('✦', c.x + fontSize * 0.8, y - fontSize * 0.7);
        }
      }
    };
    draw();
  }

  private startMatrixIdle() {
    if (!this.matrixCanvas) return;
    if (this.matrixRafId !== null) { cancelAnimationFrame(this.matrixRafId); this.matrixRafId = null; }
    const canvas = this.matrixCanvas;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width, H = canvas.height;

    const CHARS = this.vizCharPool.length > 0 ? this.vizCharPool : ASCII_POOLS[0];
    type IdleCreature = { x: number; y: number; vx: number; charIdx: number; phase: number; };
    const creatures: IdleCreature[] = Array.from({ length: 7 }, (_, i) => ({
      x: (i / 7) * W, y: H / 2, vx: 0.18 + Math.random() * 0.12,
      charIdx: i % CHARS.length, phase: (i / 7) * Math.PI * 2,
    }));
    let t = 0;

    const draw = () => {
      this.matrixRafId = requestAnimationFrame(draw);
      t++;
      if (t % 4 || !this.onScreen.has(canvas)) return; // a slow stroll is enough when nothing plays
      ctx.clearRect(0, 0, W, H);

      // Big art cycles slowly in idle
      const artIdx = Math.floor(t / 360) % ASCII_ART_BIG.length;
      const artLines = ASCII_ART_BIG[artIdx];
      const artFade = Math.sin((t % 360) / 360 * Math.PI) * 0.14;
      if (artFade > 0.01) {
        const sc = VIZ_SCHEMES[this.vizColorIdx];
        const [ar, ag, ab] = sc.r < 0 ? [80, 160, 255] : [sc.r, sc.g, sc.b];
        ctx.font = '9px monospace'; ctx.textBaseline = 'top';
        artLines.forEach((line, li) => {
          ctx.fillStyle = `rgba(${ar},${ag},${ab},${artFade})`;
          ctx.fillText(line, W / 2 - ctx.measureText(line).width / 2, li * 11 + (H - artLines.length * 11) / 2);
        });
      }

      for (const c of creatures) {
        c.x = (c.x + c.vx * 4 + W) % W;
        c.phase += 0.1;
        const y = H / 2 + Math.sin(c.phase) * 10;
        const sc = VIZ_SCHEMES[this.vizColorIdx];
        const pulse = 0.4 + Math.sin(c.phase) * 0.12;
        const [ir, ig, ib] = sc.r < 0 ? [80, 180, 255] : [Math.round(sc.r * pulse), Math.round(sc.g * pulse), Math.round(sc.b * pulse)];
        ctx.font = '11px monospace';
        ctx.fillStyle = `rgba(${ir},${ig},${ib},0.55)`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(CHARS[c.charIdx % CHARS.length], c.x, y);
      }
    };
    draw();
  }

  // ── Piano Roll drawing ────────────────────────────────────────

  private updateAllCanvases() {
    for (const id of CHANNELS) this.drawPianoRoll(id);
    this.drawOverview();
  }

  /** The line that shows where the music is. It lies over the pictures, so they need no redrawing while a song plays. */
  private movePlayheads() {
    const { duration, isPlaying } = this.state;
    const t = this.currentTime;
    const place = (name: string, from: number, to: number) => {
      const line = document.getElementById(`playhead-${name}`);
      if (!line) return;
      const at = (t - from) / (to - from);
      line.hidden = !(duration > 0 && (isPlaying || t > 0) && at >= 0 && at <= 1);
      line.style.transform = `translateX(${at * 100}%)`;
    };
    place('overview', 0, duration);
    this.drawThumb();
    for (const id of CHANNELS) {
      const zoom = this.pianoRollZoom.get(id);
      place(id, zoom?.start ?? 0, zoom?.end ?? duration);
    }
  }

  private drawPianoRoll(id: ChannelId) {
    const canvas = this.canvases[id];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W) return; // not on screen; it is drawn when it shows up
    const sharp = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * sharp);
    canvas.height = Math.round(H * sharp);
    ctx.scale(sharp, sharp);
    this.movePlayheads();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const notes    = this.state.channels[id].notes;
    const duration = this.state.duration;
    const color    = CHANNEL_META[id].color;
    const isEditing = this.editingChannels.has(id);
    const zoom     = this.pianoRollZoom.get(id);
    const viewStart = zoom ? zoom.start : 0;
    const viewEnd   = zoom ? zoom.end   : duration;
    const viewSpan  = viewEnd - viewStart;
    if (isEditing) this.showPage(id, viewStart, viewEnd);

    const timeToX = (t: number) => ((t - viewStart) / viewSpan) * W;

    if (notes.length === 0 || duration <= 0) {
      ctx.fillStyle = '#f8f8ff';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = color + '88';
      ctx.font = `bold ${isEditing ? 13 : 11}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('no notes yet', W / 2, H / 2 + 4);
      return;
    }

    let lo = 127, hi = 0;
    for (const n of notes) { if (n.midi < lo) lo = n.midi; if (n.midi > hi) hi = n.midi; }
    const span = Math.max(isEditing ? 24 : 12, hi - lo + 4);
    const mid  = (lo + hi) / 2;
    lo = Math.max(0, Math.floor(mid - span / 2));
    hi = Math.min(127, Math.ceil(mid + span / 2));
    // While editing, the rows must not jump under the mouse after every click.
    const before = this.channelPitchRanges.get(id);
    if (isEditing && before && before.hi - before.lo >= 24 && notes.every(n => n.midi >= before.lo && n.midi <= before.hi)) ({ lo, hi } = before);
    this.channelPitchRanges.set(id, { lo, hi });

    if (isEditing && this.state.bpm > 0) {
      const beatDur = 60 / this.state.bpm;
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 0.5;
      for (let t = viewStart; t <= viewEnd + beatDur; t += beatDur) {
        const x = timeToX(t);
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 1;
      for (let t = Math.floor(viewStart / (beatDur * 4)) * beatDur * 4; t <= viewEnd + beatDur * 4; t += beatDur * 4) {
        const x = timeToX(t);
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(80,80,200,0.10)';
      ctx.lineWidth = 0.5;
      for (let p = lo; p <= hi; p++) {
        if (p % 12 === 0) {
          const y = H - ((p - lo + 1) / (hi - lo + 1)) * H;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
        }
      }
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,0.05)';
      ctx.lineWidth = 0.5;
      for (let p = lo; p <= hi; p += 12) {
        const y = H - ((p - lo) / (hi - lo + 1)) * H;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
    }

    const noteH = Math.max(2, H / (hi - lo + 1));
    for (const n of notes) {
      const x = timeToX(n.time);
      const w = Math.max(2, (n.duration / viewSpan) * W);
      const y = H - ((n.midi - lo + 1) / (hi - lo + 1)) * H;
      const a = 0.4 + (n.velocity / 127) * 0.55;
      ctx.fillStyle = color + Math.round(a * 255).toString(16).padStart(2, '0');
      ctx.fillRect(x, y, w, noteH);
      if (isEditing && noteH >= 4) {
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(x, y, w, noteH);
      }
    }

    if (isEditing) {
      const KW = 20;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, KW, H);
      ctx.strokeStyle = '#ccc';
      ctx.lineWidth = 0.5;
      for (let p = lo; p <= hi; p++) {
        const pc = p % 12;
        const y  = H - ((p - lo + 1) / (hi - lo + 1)) * H;
        const nh = H / (hi - lo + 1);
        if ([1, 3, 6, 8, 10].includes(pc)) {
          ctx.fillStyle = '#2a2a2a';
          ctx.fillRect(0, y, KW * 0.65, nh);
        }
        if (pc === 0) {
          ctx.fillStyle = '#333';
          ctx.font = '9px sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(`C${Math.floor(p / 12) - 1}`, KW - 1, Math.min(H - 1, y + nh / 2 + 3));
        }
      }
      ctx.strokeStyle = '#aaa';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, 0, KW, H);
    }
  }

  // ── UI Helpers ────────────────────────────────────────────────

  private updateNoteCountBadges() {
    for (const id of CHANNELS) {
      const c = this.state.channels[id].notes.length;
      // Extra channels (extra1-3) only have a row/badge when active, so the element
      // may not exist — guard against null instead of crashing the generator.
      const el = this.noteCountEls[id];
      if (el) el.textContent = `${c} note${c !== 1 ? 's' : ''}`;
    }
  }

  private clearChannel(id: ChannelId) {
    if (this.state.channels[id].notes.length === 0) { this.setStatus('ok', `${CHANNEL_META[id].label} is already empty.`); return; }
    this.pushHistory();
    this.state.channels[id].notes = [];
    this.updateAllCanvases();
    this.updateNoteCountBadges();
    this.updateTransportButtons();
    this.setStatus('ok', `Cleared ${CHANNEL_META[id].label}.`);
  }

  // ── Live MIDI keyboard input ──────────────────────────────────

  private async connectMIDI() {
    const nav = navigator as any;
    if (!nav.requestMIDIAccess) {
      this.setStatus('err', 'Web MIDI is not supported in this browser. Try Chrome, Edge, or the desktop app.');
      return;
    }
    try {
      this.midiAccess = await nav.requestMIDIAccess({ sysex: false });
    } catch {
      this.setStatus('err', 'MIDI access was denied.');
      return;
    }
    const attach = () => {
      const inputs: any[] = Array.from(this.midiAccess.inputs.values());
      for (const inp of inputs) inp.onmidimessage = (e: any) => this.handleMIDIMessage(e.data);
      const names = inputs.map(i => i.name).filter(Boolean);
      const statusEl = document.getElementById('midi-status');
      if (statusEl) statusEl.textContent = names.length ? `Connected: ${names.join(', ')}` : 'No MIDI inputs found (plug one in)';
      const recBtn = document.getElementById('midi-record') as HTMLButtonElement | null;
      if (recBtn) recBtn.disabled = names.length === 0;
    };
    attach();
    this.midiAccess.onstatechange = attach; // re-attach on hot-plug
    this.setStatus('ok', 'Keyboard connected. Press Arm on an instrument, then play!');
  }

  private handleMIDIMessage(data: Uint8Array) {
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const note = data[1];
    const velocity = data[2] ?? 0;
    if (this.midiArmedChannels.size === 0) return;
    const armed = [...this.midiArmedChannels];

    this.ensureSampler();
    const isNoteOn  = status === 0x90 && velocity > 0;
    const isNoteOff = status === 0x80 || (status === 0x90 && velocity === 0);

    if (isNoteOn) {
      for (const ch of armed) this.sampler?.noteOn(this.state.channels[ch].presetIndex, note, velocity, ch);
      if (this.midiRecording) {
        const t = this.scheduler?.currentSongTime ?? this.currentTime;
        this.midiActiveNotes.set(note, { startTime: t, velocity });
      }
    } else if (isNoteOff) {
      for (const ch of armed) this.sampler?.noteOff(note, ch);
      const rec = this.midiActiveNotes.get(note);
      if (rec && this.midiRecording) {
        this.midiActiveNotes.delete(note);
        const endT = this.scheduler?.currentSongTime ?? this.currentTime;
        const dur = Math.max(0.05, endT - rec.startTime);
        for (const ch of armed) {
          this.state.channels[ch].notes.push({ time: rec.startTime, duration: dur, midi: note, velocity: rec.velocity });
          this.state.channels[ch].notes.sort((a, b) => a.time - b.time);
          this.drawPianoRoll(ch);
        }
        this.updateNoteCountBadges();
      }
    }
  }

  private armMidiChannel(id: ChannelId) {
    // Toggle: each channel can be independently armed. Multiple can be armed at once.
    if (this.midiArmedChannels.has(id)) this.midiArmedChannels.delete(id);
    else this.midiArmedChannels.add(id);
    for (const cid of CHANNELS) {
      document.getElementById(`midi-arm-${cid}`)?.classList.toggle('active', this.midiArmedChannels.has(cid));
    }
    const labels = [...this.midiArmedChannels].map(c => CHANNEL_META[c].label);
    const armedEl = document.getElementById('midi-armed');
    if (armedEl) armedEl.textContent = labels.length ? `Playing through: ${labels.join(', ')}` : '';
    if (labels.length) {
      this.setStatus('ok', `${labels.join(', ')} armed for MIDI. Play your keyboard${this.midiAccess ? '' : ' (connect a device first)'}.`);
    }
  }

  // Single source of truth for recording state; keeps both record buttons (the
  // MIDI bar 'Record' on top and the transport 'Jam' on the bottom) in sync.
  private setMidiRecording(on: boolean) {
    if (on === this.midiRecording) return;
    this.midiRecording = on;
    this.midiActiveNotes.clear();
    if (on) this.pushHistory();
    document.getElementById('midi-record')?.classList.toggle('active', on);
    document.getElementById('jam-btn')?.classList.toggle('active', on);
  }

  private async toggleMidiRecord() {
    if (this.midiArmedChannels.size === 0) { this.setStatus('err', 'Press Arm on the instrument you want to record first.'); return; }
    if (this.midiRecording) { this.setMidiRecording(false); this.setStatus('ok', 'Recording stopped.'); return; }
    // Start the song rolling (from the current playhead) so your playing is
    // captured in time. Loop so a take keeps cycling until you stop. Works even
    // on a totally empty track (allowEmpty gives it a clock).
    this.setPlayMode('loop');
    if (!this.state.isPlaying) {
      await this.countIn();          // 1-bar count-in before recording
      await this.startPlayback(true);
    }
    if (!this.state.isPlaying) return; // couldn't start (no SF2 loaded)
    this.setMidiRecording(true);
    const labels = [...this.midiArmedChannels].map(c => CHANNEL_META[c].label).join(', ');
    this.setStatus('ok', `Recording into ${labels}. Play your keyboard now — press Record again to stop.`);
  }

  // Plays a one-bar (4-beat) metronome count-in and resolves when it finishes,
  // so recording starts on the downbeat. Accents beat 1.
  private async countIn(): Promise<void> {
    this.ensureAudioContext();
    const ctx = this.audioCtx;
    if (!ctx) return;
    await ctx.resume();
    const beatDur = 60 / (this.state.bpm || 120);
    const start = ctx.currentTime + 0.08;
    for (let i = 0; i < 4; i++) Scheduler.click(ctx, start + i * beatDur, i === 0);
    this.setStatus('busy', 'Count-in… get ready to play!');
    await new Promise(res => setTimeout(res, beatDur * 4 * 1000));
  }

  // Jam mode: restart from the top, turn looping on, start playback, and record.
  // The song loops forever while your MIDI playing is captured, until you pause
  // or hit the record/jam button again.
  private async toggleJamLoop() {
    if (this.midiRecording) { this.setMidiRecording(false); this.setStatus('ok', 'Recording stopped.'); return; }
    if (this.midiArmedChannels.size === 0) { this.setStatus('err', 'Press Arm on an instrument first.'); return; }
    this.setPlayMode('loop');
    this.currentTime = 0;
    if (this.state.isPlaying) this.seekTo(0);
    else {
      await this.countIn();          // 1-bar count-in before the loop rolls
      await this.startPlayback(true); // allow recording into an empty track
    }
    if (!this.state.isPlaying) return; // couldn't start (no SF2 loaded)
    this.setMidiRecording(true);
    const labels = [...this.midiArmedChannels].map(c => CHANNEL_META[c].label).join(', ');
    this.setStatus('ok', `Jam mode: looping and recording into ${labels}. Hit pause or the record/jam button to stop.`);
  }

  private setStatus(type: 'ok' | 'busy' | 'err', text: string) {
    this.statusEl.className  = `win-status ${type}`;
    this.statusPanel.textContent = text;
    this.showToast(text);
  }

  private toast?: HTMLElement;
  private toastTimer = 0;

  /** Repeats a message above the player when the speech bubble is scrolled away or covered. */
  private showToast(text: string) {
    const box = this.statusPanel.getBoundingClientRect();
    const player = document.querySelector('.player')!.getBoundingClientRect();
    const seen = box.bottom > 0 && box.bottom < player.top && !document.querySelector('.modal-overlay.open');
    clearTimeout(this.toastTimer);
    if (seen || document.readyState !== 'complete') { this.toast?.classList.remove('on'); return; }
    if (!this.toast) {
      this.toast = document.createElement('div');
      this.toast.className = 'toast';
      this.toast.setAttribute('aria-hidden', 'true'); // the bubble already reads it out
      document.body.append(this.toast);
    }
    this.toast.textContent = text;
    this.toast.style.bottom = `${innerHeight - player.top + 14}px`;
    this.toast.classList.add('on');
    this.toastTimer = window.setTimeout(() => this.toast?.classList.remove('on'), 3500);
  }

  // ── Demo gating helpers ───────────────────────────────────────

  // The channels visible/usable in this build (4 in the demo, all in full).
  private visibleChannelIds(): ChannelId[] {
    if (IS_DEMO) return CHANNELS.filter(id => DEMO_CHANNELS.includes(id));
    return CHANNELS.filter(id => !['extra1','extra2','extra3'].includes(id) || this.activeExtraChannels.has(id));
  }

  // Call at the top of a gated action. Returns true (and shows an upgrade prompt)
  // if this is the demo build, meaning the caller should stop.
  private demoGate(actionLabel: string): boolean {
    if (!IS_DEMO) return false;
    this.setStatus('err', `${actionLabel} is available in the full version of Bloop Maker — get it at ${FULL_VERSION_URL.replace(/^https?:\/\//, '')}`);
    return true;
  }

  // In the demo, trim the arp + archetype dropdowns to the allowed subsets and
  // cap the bars input. Runs once after the UI is built.
  private applyDemoLimits() {
    if (!IS_DEMO) return;

    const trimSelect = (id: string, allowed: Set<string>, keepEmpty: boolean) => {
      const sel = document.getElementById(id) as HTMLSelectElement | null;
      if (!sel) return;
      sel.querySelectorAll('option').forEach(opt => {
        if (keepEmpty && opt.value === '') return;
        if (!allowed.has(opt.value)) opt.remove();
      });
      // Drop any optgroups left empty after trimming.
      sel.querySelectorAll('optgroup').forEach(g => {
        if (g.querySelectorAll('option').length === 0) g.remove();
      });
    };
    trimSelect('arp-style-sel', DEMO_ARP_STYLES, false);
    trimSelect('archetype-sel', DEMO_ARCHETYPES, true);

    // Cap the bars input.
    const barsEl = document.getElementById('gen-bars') as HTMLInputElement | null;
    if (barsEl) {
      barsEl.max = String(DEMO_MAX_BARS);
      if (parseInt(barsEl.value, 10) > DEMO_MAX_BARS) barsEl.value = String(DEMO_MAX_BARS);
      barsEl.title = `Demo limited to ${DEMO_MAX_BARS} bars`;
    }

    // Hide the full-version-only steer buttons.
    for (const id of ['steer-lush', 'steer-punchy', 'steer-lofi']) {
      const btn = document.getElementById(id);
      if (btn && !DEMO_STEER_MODES.has(id.replace('steer-', ''))) btn.style.display = 'none';
    }

    // Hide the WAV export button entirely (paid feature).
    for (const id of ['wav-btn', 'wav-loop-btn', 'layers-btn', 'pack-btn', 'jingles-save', 'save-project-btn']) document.getElementById(id)!.style.display = 'none';
  }

  private formatTime(s: number): string {
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2,'0')}`;
  }

  private updateTimeDisplay(t: number) {
    this.timeDisplay.textContent = `${this.formatTime(t)} / ${this.formatTime(this.state.duration)}`;
  }

  private updateTransportButtons() {
    const hasNotes = CHANNELS.some(id => this.state.channels[id].notes.length > 0);
    const canRegen = this.song.config !== null;
    document.body.classList.toggle('has-song', hasNotes);
    document.getElementById('gen-btn')!.textContent = hasNotes ? 'Make another' : 'Make a song';
    (document.getElementById('save-btn') as HTMLButtonElement).disabled = !hasNotes;
    for (const id of ['wav-loop-btn', 'layers-btn', 'pack-btn', 'jingles-save']) (document.getElementById(id) as HTMLButtonElement).disabled = this.exporting;
    this.scrambleBtn.disabled = !hasNotes;
    this.playBtn.disabled    = !hasNotes;
    this.stopBtn.disabled    = !this.state.isPlaying;
    this.restartBtn.disabled = !hasNotes;
    this.downloadBtn.disabled= !hasNotes;
    this.wavBtn.disabled     = !hasNotes || this.exporting;
    this.humanizeBtn.disabled= !hasNotes;
    this.playBtn.innerHTML = this.state.isPlaying ? ICON.pause : ICON.play;
    this.playBtn.setAttribute('aria-label', this.state.isPlaying ? 'Pause' : 'Play');
    this.playBtn.classList.toggle('playing', this.state.isPlaying);
    document.body.classList.toggle('playing', this.state.isPlaying); // wakes the background animations
    for (const id of CHANNELS) {
      if (this.regenBtns[id])    this.regenBtns[id].disabled    = !canRegen;
      if (this.exportChBtns[id]) this.exportChBtns[id].disabled = !hasNotes;
      const chHasNotes = this.state.channels[id].notes.length > 0;
      for (const name of ['simplify','ghost','boost','staccato','legato','harmonize','retrograde','oct-up','oct-dn']) {
        const btn = document.getElementById(`${name}-${id}`) as HTMLButtonElement | null;
        if (btn) btn.disabled = !chHasNotes;
      }
    }
    // Enable global post-gen buttons when any notes exist
    for (const name of ['global-swing','global-compress','global-swell','global-doubletime','global-halftime','global-quantize']) {
      const btn = document.getElementById(name) as HTMLButtonElement | null;
      if (btn) btn.disabled = !hasNotes;
    }
  }
}

const appEl = document.getElementById('app');
if (!appEl) throw new Error('No #app element');
new App(appEl);
