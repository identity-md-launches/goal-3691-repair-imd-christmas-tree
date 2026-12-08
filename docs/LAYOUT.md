# IMD Christmas Tree trunk layout

The imported site and contract are from the latest published frontend repository commit, [c70d1ea9e5600008d8c06ba3ac62a03c170f699b](https://github.com/identity-md-launches/launch-3684-workflow-frontend-stage-context/tree/c70d1ea9e5600008d8c06ba3ac62a03c170f699b). The Sepolia deployment was built from contract-stage commit [24fbec684328a125d429c4deaab18f66a049dbdc](https://github.com/identity-md-launches/launch-3683-workflow-contract-stage-context/tree/24fbec684328a125d429c4deaab18f66a049dbdc). Its Solidity source is byte-identical to the frontend repository copy.

## Scene and assets

| File | Responsibility |
| --- | --- |
| `web/src/scene/TreeScene.ts` | Frames the tree between the header and panel. Renders two fir LODs, reflective instanced ornaments, snow, garlands and star. Reset fits the front view to the current viewport. |
| `web/src/scene/selection.ts` | Ranks projected slot centres in CSS pixels. Each candidate must be visible past the woody mesh and outside UI. Nearby alternatives open a numbered chooser. |
| `web/src/scene/courtyard.ts`, `frogs.ts` | Build the lantern-lit courtyard, planted paths, gifts and articulated frogs. The far frog representation batches each coloured joint and preserves activity props. |
| `web/public/slots/slots-v1.json` | Pinned zero-based IDs 0–9999 with branch contact XYZ, ornament centre XYZ and Euler XYZ in radians. |
| `web/public/models/` | Two meshopt glTFs with external .bin buffers and WebP textures. Full needle coverage on both rendered levels. Attribution and modifications are in the exported notices. |
| `web/scripts/build-assets.mjs` | Verifies the pinned geometry, textures and slot file before manifest creation. |
| `web/src/App.tsx`, `web/src/release.ts` | Participant views, versioned V1 balances, transaction status and release-wide action gating. |
| `web/vite.config.ts` | Bundles frontend code, generates software notices and serves the development manifest. |

The scene uses metres with +Y up, the trunk at the origin and the front view looking from +Z. The visible stage determines the camera distance and projection offset on every preset.

## Contract, site and hosting

| File | Responsibility |
| --- | --- |
| `src/ImdChristmasTree.sol` | Slot IDs, prices, wishes, referrals, claims, launch configuration and onchain settlement and refund logic. |
| `foundry.toml`, `remappings.txt`, `lib/forge-std/` | Solidity 0.8.30 with optimization enabled at 200 runs, Cancun target and metadata bytecode hash disabled. Forge Standard Library v1.9.7 is vendored as ordinary files with its licenses. |
| `test/` and `script/` | Solidity tests are in `test/`. `script/` is Foundry's default script path. The original source includes no deployment scripts, so this path has no tracked files. |
| `launch.json` | Original contract launch descriptor with the owner supplied by the deployment workflow. |
| `deployments/handoff.json`, `deployments/network.json`, `deployments/abi/ImdChristmasTree.json` | Original Sepolia deployment evidence, network configuration and raw ABI. The site serves a byte-identical ABI from `web/public/abi/ImdChristmasTree.json`. |
| `web/scripts/deployment.mjs`, `web/scripts/emit-manifest.mjs` | Read the handoff and chain configuration, validate the ABI hash and write the runtime manifest and build asset hashes. |
| `web/src/main.tsx`, `web/src/config.ts` | Load the runtime manifest and configure React, chain clients and wallet providers. |
| `web/src/wallet/wagmi.ts`, `ConnectSheet.tsx`, `open-in.ts`, `wallet-icons.ts` (all under `web/src/wallet/`) | Wagmi connectors and RPC transports, wallet picker, mobile wallet links and built-in wallet icons. |
| `web/src/chain.ts`, `web/src/App.tsx` | Viem contract reads and confirmed snapshots are in `chain.ts`. Connection status, chain switching and transaction actions are in `App.tsx`. |
| `web/src/App.tsx` | Hardcoded participant-facing refund text lives in the `AccountPanel` and `RulesPanel`. `SetupPanel` also describes refund-related actions. See `docs/contracts.md` and the Solidity contract for the onchain terms. |
| `web/index.html` | HTML entry point. The hosted Content-Security-Policy lives in the IMD site's HTTP response header. The imported source has no CSP meta tag or host-header configuration. The published header includes `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`, `img-src 'self' data: blob: https:` and `worker-src 'self' blob:`. Local Vite preview does not exercise that hosting policy. |

The published site is [imd-christmas-tree-hang-an-ornam.imd.site](https://imd-christmas-tree-hang-an-ornam.imd.site/). Historical browser validation is preserved in [frontend-validation.md](frontend-validation.md).

## Local build and tests

Use Foundry with solc 0.8.30 installed and Node.js 24 with npm. Prime the npm cache once when dependencies are available, then use an offline clean install and build. `npm ci` replaces `node_modules`, and Vite empties its build destination. Run the web build before the web tests, because the unit tests validate the exported manifest and its assets.

```sh
# From the repository root
forge build --offline --force
forge test --offline

cd web
npm ci --no-audit --no-fund
npm ci --offline --no-audit --no-fund
npm run build
npm test
```

The static export is `web/dist/`. Use `npm run dev` for development or `npm run preview` to serve the built export from `web/`. The original browser probes are under `web/tests/e2e/`. With Chromium installed via `npx playwright install chromium`, run `node tests/e2e/run.mjs <outDir>` or `node tests/e2e/review-fixture.mjs` from `web/`. The revision fixture mocks RPC responses. The general browser probe can use live read-only RPC calls. Append `#fixture=0`, `#fixture=100` or `#fixture=10000` to select the corresponding synthetic ornament count.
