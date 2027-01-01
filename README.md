<p align="center"><img src="docs/banner.gif" width="100%" alt="bloop maker: game music from code. no ai. just notes. the name is spelled in notes on a piano roll, and a typed dog sings along"></p>

# Bloop Maker

**Press a picture, get a game song.** Free, no AI, no account.

### [Try it now at bloopmaker.net](https://bloopmaker.net)

<p align="center"><img src="docs/screenshot.png" width="900" alt="Bloop Maker: twelve mood pictures, and below them the song that was just made"></p>

## What it does

1. **Pick a mood.** Cozy town, boss fight, spooky, silly and eight more. A new song starts playing right away.
2. **Nudge it.** Happier, darker, faster, calmer, longer, without drums, with new sounds. Or press **wreck it** and **drop a beat** to break it on purpose.
3. **Save it.** A loop for your game, a full song for a video, or MIDI for other music programs.

Also:

- **Game sounds that match the song:** coin, level up, secret, checkpoint, ouch and game over, in the same key.
- **Calm, normal and danger loops** of the same song, all the same length, so a game can fade between them.
- **A tape cover for every song,** drawn by its own notes.
- **Song pack in one zip:** song, loop, MIDI, cover and project, to keep or pass on.
- **Song shelf:** your songs stay in your browser, and the last one is waiting when you come back.
- **Share a song as a link.** Links and the shelf keep the song recipe. Save a Project file to keep hand edits.
- **Chip sounds are built in.** You can still load your own `.sf2` soundfonts.

## Simple and Studio

The app opens in **Simple**. Switch to **Studio** (top right) for everything else: scale, key, hooks and 28 chord styles, a note editor, nine instruments with their own sound, volume, pan and note tools, volume drawing, swing, echo, MIDI import, and recording from a MIDI keyboard.

| Key | What it does |
|-----|--------------|
| Space | Play or pause |
| R | Play from the start |
| F | Make another song |
| X | Surprise me |
| G | New sounds, same notes |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Ctrl+Up, Ctrl+Down | Speed (hold Shift for bigger steps) |

## Can I use the songs?

Yes, in games, videos and streams, free or paid. The songs are written by rules, not copied or trained from anyone's music. If you load your own soundfont, check that its license allows it.

## How it writes a song

Every song starts from a seed number. The same seed with the same settings gives the same song.

1. Pick a key and scale, and build a chord progression that fits.
2. Write a short hook, score it, and try again if it is weak.
3. Choose one rhythm for the song to keep coming back to.
4. Plan the parts: intro, verse, chorus, break, ending.
5. Write melody, harmony, bass, drums, sparkle and pad bar by bar, landing important notes on the chord.
6. Bring the first phrase back later with small changes, then add fills and loud and quiet parts.

## Run it yourself

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
git clone https://github.com/plantpalboy/bloop-maker.git
cd bloop-maker
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
|---------|--------------|
| `npm test` | Run the tests |
| `npm run build` | Build the app into `dist/` |
| `npm run dev:site` | Work on the website (`landing/`) |
| `npm run build:site` | Build the website and app into `demo/` |
| `npm run desktop` | Run the desktop version |

Written in TypeScript with the Web Audio API. The app sends nothing anywhere and works without internet once it has loaded.

## License

MIT. The bundled fonts, Fredoka One and Nunito, are under the SIL Open Font License (see `public/licenses/`).

<p align="center"><a href="https://github.com/sponsors/plantpalboy"><img src="https://img.shields.io/badge/Sponsor%20me-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=github&logoColor=white" alt="Sponsor me on GitHub"></a></p>
