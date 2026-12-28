// Puts the public website together in demo/, which is pushed to the
// bloopmaker-site repository. Run it with: npm run build:site
//
//   demo/        the website (landing/), served at bloopmaker.net
//   demo/app/    the app (dist/), served at bloopmaker.net/app/
//
// The repository's own files (.git, README.md, docs/) are left alone.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const KEEP = new Set(['.git', 'README.md', 'docs']);

if (!existsSync('dist/index.html')) {
  console.error('Missing dist/. Run `npm run build:site`, which builds the app first.');
  process.exit(1);
}

mkdirSync('demo', { recursive: true });
for (const entry of readdirSync('demo')) if (!KEEP.has(entry)) rmSync(`demo/${entry}`, { recursive: true, force: true });

await build({ configFile: 'vite.site.config.ts' });
cpSync('dist', 'demo/app', { recursive: true });

const page = 'demo/app/index.html';
writeFileSync(page, readFileSync(page, 'utf8').replace('<link rel="canonical" href="https://bloopmaker.net/"', '<link rel="canonical" href="https://bloopmaker.net/app/"'));
writeFileSync('demo/CNAME', 'bloopmaker.net\n');
console.log('Website ready in demo/. See docs/deploy-demo.md for publishing it.');
