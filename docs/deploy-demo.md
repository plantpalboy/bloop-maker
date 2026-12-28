# Publishing the website

bloopmaker.net is served by GitHub Pages from the `bloopmaker-site` repository. Everything in it is built from this one.

1. Once: `git clone https://github.com/plantpalboy/bloopmaker-site.git demo`
2. Update it: `git -C demo pull`
3. Build: `npm run build:site`
4. Look at it: `npx vite preview --outDir demo`
5. The build preserves README.md and docs/. Check those separately.
6. Publish: commit and push inside `demo/`

`demo/` is ignored by git here. The build replaces everything in it except `.git`, `README.md` and `docs/`.

- The website lives in `landing/`. The mood buttons come from `src/ui/vibes.ts`, so the site and the app always match.
- The app is at `/app/`. The old pages (`about`, `faq`, `examples`, `how-it-works`) only forward to the front page.
