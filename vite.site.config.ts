import { defineConfig } from 'vite'
import { VIBES, pixelIcon } from './src/ui/vibes'

// The website (landing/). `npm run dev:site` to work on it, `npm run build:site` to build it.
export default defineConfig({
  root: 'landing',
  base: './',
  server: { port: 5175 },
  build: { target: 'esnext', outDir: '../demo', emptyOutDir: false, assetsInlineLimit: 0 },
  plugins: [{
    name: 'mood-buttons', // drawn from the same list as the app
    transformIndexHtml: html => html.replace('<!-- moods -->', VIBES.map(v =>
      `<button class="mood" data-mood="${v.id}" aria-pressed="false" style="--tint:${v.color}">${pixelIcon(v.icon)}<span>${v.label}</span></button>`).join('\n        ')),
  }],
})
