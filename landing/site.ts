import '@fontsource/fredoka-one/latin-400.css';
import '@fontsource-variable/nunito/wght.css';
import './site.css';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const moods = [...document.querySelectorAll<HTMLButtonElement>('[data-mood]')];
const player = $('player'), title = $('title'), toggle = $<HTMLButtonElement>('toggle');
const canvas = $<HTMLCanvasElement>('picture'), cover = $<HTMLCanvasElement>('cover'), playhead = $('playhead');

type Live = typeof import('./live');
let live: Promise<Live> | undefined;
let audio: AudioContext | undefined;
let current = '';
let playing = false;

const load = () => (live ??= import('./live'));
// Start fetching as soon as a finger or mouse comes near, so the first press answers at once.
document.querySelector('.moods')!.addEventListener('pointerover', () => void load(), { once: true });

function setPlaying(on: boolean) {
  playing = on;
  document.body.classList.toggle('playing', on);
  toggle.textContent = on ? 'Pause' : 'Play';
}

async function play(mood: string) {
  current = mood;
  audio ??= new AudioContext(); // must happen inside the click, or phones stay silent
  void audio.resume();
  for (const b of moods) b.setAttribute('aria-pressed', String(b.dataset.mood === mood));
  try {
    const engine = await load();
    if (mood !== current) return; // another button was pressed meanwhile
    player.hidden = false;
    const song = engine.play(audio, mood, canvas, cover, f => { playhead.style.transform = `translateX(${f * 100}%)`; });
    title.textContent = song.title;
    $<HTMLAnchorElement>('open').href = `./app/#song=${song.code}&from=site`;
    document.body.style.setProperty('--beat', `${(song.bpm > 133 ? 120 : 60) / song.bpm}s`); // everyone hops on the beat
    setPlaying(true);
    const box = player.getBoundingClientRect();
    if (box.bottom > innerHeight) player.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } catch {
    live = undefined; // let the next press try again
    player.hidden = false;
    title.textContent = 'That did not load. Press the button again?';
  }
}

for (const b of moods) b.addEventListener('click', () => void play(b.dataset.mood!));
$('another').addEventListener('click', () => void play(current));
toggle.addEventListener('click', async () => {
  const engine = await load();
  playing ? engine.pause() : engine.resume();
  setPlaying(!playing);
});
addEventListener('resize', async () => { if (live) (await live).redraw(canvas, cover); });
$('open').addEventListener('click', async () => { if (playing) { (await load()).pause(); setPlaying(false); } });
