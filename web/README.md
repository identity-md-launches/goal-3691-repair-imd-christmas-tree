# Christmas Tree website

The shared fir has 10,000 numbered ornament slots. Drag or pinch to explore the courtyard. Hang shows available slot previews, Find locates existing records, and Account reads legacy V1 credit. Entries are closed independently of the contract launch flag.

## Build and preview

From the repository root, serve the included production export with `python3 -m http.server 4173 --directory dist`. Open the loopback address in a WebGL2 browser. HTTPS hosting serves these same files with index.html at the site root.

Run `node web/scripts/verify-export.mjs` from the repository root to verify the complete checked-in export offline. The verifier checks every file against the release manifest, including the license texts, and rejects missing, additional or altered files. The static export includes all browser runtime dependencies.

To compile from source, use Node 22.12+ and npm 10. Run `npm ci`, `npm run build` and `npm test` from web. A clean source build needs the packages pinned by the existing lockfile, available from npm or a previously populated npm cache. Build tools and registry tarballs are excluded from the delivery. From the repository root, `node web/scripts/verify-export.mjs web/dist` compares the rebuilt output with the shipped release.

The protected manifests retain their inherited ktx2-encoder declaration. The active build uses external WebP textures and ships no Basis transcoder. The build runs TypeScript, Vite, asset digest verification and manifest generation. The final imd-deployment.json includes a SHA-256 inventory. Its sourceCommit identifies the original V1 contract deployment. The SHA-256 of the entire manifest identifies the frontend export.

## Tests

Run the following from the built checkout's web directory. The browser tests use the Chromium headless shell for the locked Playwright version and its system libraries. The compiler-backed judging tests use native solc 0.8.30. The website runtime requires neither npm nor a compiler on its host.

```sh
npm test
node tests/e2e/review-fixture.mjs
node tests/e2e/csp-export.mjs --fixtures-only
node tests/e2e/csp-export.mjs --fixtures-only --measure
```

For one timed sample, append `--viewport mobile --fixture 10000` to the measurement command. The default runs all three populations on both profiles. Each sample uses a fresh browser context with a two-second warmup and at least 30 seconds of foreground frame intervals.

Open `?fixture=0`, `?fixture=100` or `?fixture=10000` for isolated, labelled synthetic records. Each fixture disables wallet connections, chain reads and writes. The browser measurements use animated foreground frames. The reduced-motion run checks still poses, live preference changes, views, touch controls and the slot chooser.

## Assets

`npm run slots` verifies the model and slot SHA-256 pins. The original numbered slot file is an immutable build input. The two glTF files reference external geometry buffers and three same-origin WebP textures. GLTFLoader decodes the geometry with the bundled meshopt decoder. Both overview and close views use the original full-density needle cards with a smaller inner whorl. The overview keeps simplified cones and switches each frog's joint meshes by distance to that frog. Asset credits and software license texts ship at notices.html.
