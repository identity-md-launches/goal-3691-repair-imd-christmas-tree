# Christmas Tree repair verification

**The production export is ready. IMD publication is blocked.** The active contributor job reports `host: false`, `site: null` and repository delivery. The existing HTTPS name still serves the older site. IMD has issued no URL or CID for this repair. [Job record](https://api.imd.fun/jobs/7907705e-0dab-4b8b-ae67-61274323b8b3) · [Existing site](https://imd-christmas-tree-hang-an-ornam.imd.site/)

## Release identity

| Item | Verified value |
|---|---|
| Baseline | `0b83ddae633bdfdcd413ae390e0a53fd99580899` |
| Release commit | The `refs/heads/repair` entry in [the tested revision bundle](verified.bundle) identifies the source and export used for the packaging rerun. |
| Export | 26 files, 3,547,495 bytes including the manifest |
| Export manifest SHA-256 | `321dda1f28ca8507aa1cfce630839277a65a732a19e969c0434424c285801962` |
| Local archive root CID | `bafybeidou4rdo3nazdfsy5gv3p2u5tu27gew3zazip75o5t2hcobedsuiy` |
| HTML SHA-256 | `89d7283fcff7a16efb8c0ce3cd2ea0d4ca14ae0d1522ccb425535bcfddcfed26` |
| 10,000 slot coordinates SHA-256 | `e8b16598b7864600bfb8335ce697cf065409d7954572bcf8b4aa48b835aadec7` |

The submission carries the 26-file static export, including all runtime modules, models, textures and notices. Packaging excludes package-manager archives and the duplicate CAR. A clean source build uses the protected npm lockfile. The manifest lets an operator verify the export offline before serving it. [Website guide](../web/README.md)

The local CID was generated with `ipfs-car 3.1.0 pack dist --no-wrap`. Independently unpacking that CAR reproduced all 26 files. The archive SHA-256 was `2525b6896796a2ff46d1c0fef9d04b0d969fb2be1634530a5df0fe1ae423f33d`. IMD still needs to pin the site and assign its HTTPS name.

The packaging rerun uses an isolated Git object store because the uploader manages the submission checkout. The small filtered bundle contains the tested commit and its trees. The submitted repository supplies the file blobs. After delivery, import the revision into a clone containing the baseline and the submitted files.

```sh
git bundle list-heads release/verified.bundle
git fetch release/verified.bundle refs/heads/repair:refs/heads/tested-tree-repair
git show tested-tree-repair:dist/imd-deployment.json | sha256sum
```

The sections below preserve the earlier checks and measurements from commit `8a3ce480c837506a85f668e614ebbcc66e5c747c` of the same export. The packaging rerun records fresh results in [packaging verification](checks.md).

## Contracts, tools and browser checks

| Check | Result and coverage |
|---|---|
| Foundry 1.9.0, solc 0.8.30 | `forge build` and `forge fmt --check` passed. `forge test` passed all 100 tests in 11 suites with zero skips. |
| Sepolia fork in Foundry | Seven of those 100 tests used the published V1 runtime from block 12,293,923. Local impersonation and simulated time exercised the same-slot race, exact prices, referral and claim accounting, ten-winner settlement, free wishes and the three shortfall/timeout refund paths. |
| Node tool suites | All 82 passed with compiler and runtime inputs enabled. Both judging and migration preflight accepted the final compiler output and rejected altered runtime bytes and immutable values. The snapshot collector and hosted-probe adapter suites also passed. |
| Frontend unit tests | All 68 passed. Cases include touch radius, ambiguous candidates, trunk and panel occlusion, each frog's distance-based LOD, ground clearance across cycles and planted support feet. |
| Mock wallet and RPC browser tests | 26 checks passed. Includes account/network changes, a restarted page with a cancelled or reverted replacement, rejected signing requests, refund balances by outcome, claim availability and a changed-block export refusal. |
| Live-read browser smoke | 26 checks passed using public Sepolia reads with a simulated wallet. Covers 320px and 390px layouts, sale closure, switch/add/switch, focus return and invalid slot input. |
| Local CSP fixtures | All six desktop/mobile loads at 0, 100 and 10,000 rendered the labelled population. Both fir LODs decoded, seven model/buffer/texture requests succeeded, and the fixture pages produced zero CSP, page, console or request errors. At 100 ornaments the test exercised orbit, zoom, front/side/rear/close/reset, selection, panel exclusion and changing reduced-motion preferences. |

The desktop probe cleared all four positive controls at 0, 100, 10,000 and on the live reduced-motion route. It rejected each of six deliberately broken local exports or responses, covering a corrupted synthetic label, an uninitialized scene, a mismatched rendered count, missing textures, enabled writes and a CSP that disabled the decoder. The animated camera check resets to Front after the orbit gesture and verifies each preset at its destination. The initial checker could sample the transition too early after orbiting near the requested preset.

The Foundry run used `FOUNDRY_FUZZ_SEED=0x4063bad35d3dfa15286352b633ee007c9ce023becd3fb07ba26619aae31c8b5c` and `IMD_SEPOLIA_FORK_RPC_URL=https://rpc.sepolia.ethpandaops.io`. The first full run received a null historical RPC value during fork setup. The repeat using the same commit, seed and endpoint passed all 100 tests, including the seven fork cases. The judging and preflight suites received native solc and Foundry's emitted deployed runtime. The mock wallet cases used simulated receipts or rejection. All actual Sepolia activity during this repair consisted of reads.

From the built checkout, run the four Node suites together. Set `JUDGING_TEST_SOLC` to the native Solidity 0.8.30 executable and `V2_TEST_RUNTIME` to a file containing the hex string from the Foundry artifact's `deployedBytecode.object`.

```sh
node --test tools/v2-preflight/guard.test.mjs tools/sepolia-snapshot/snapshot.test.mjs \
  web/tools/judging/core.test.mjs web/tools/hosted-check/adapter.test.mjs
cd web
npm test
node tests/e2e/review-fixture.mjs
node tests/e2e/run.mjs ../test/scratch/live flows
node tests/e2e/csp-export.mjs --fixtures-only
node tests/e2e/csp-export.mjs --fixtures-only --measure
```

V2 remains undeployed. Both tools pin 13,394 bytes of Solidity runtime with 32-byte immutable words at offsets 1481, 3511 and 10902. The normalized runtime Keccak-256 is `0x20d7044eaf7bfe59bbe24fe638629678bacf078e34ec888e57541dc14845c7c5`. [Compiler inputs and pin reproduction](../docs/v2/MIGRATION.md)

A separate live, read-only predeployment guard run reconciled the pinned V1 baseline through finalized Sepolia block 12,295,634, including the 1,623-header suffix and 34,885 receipts selected by the bloom audit. Its only blockers were the missing explicit owner terms and the exact published judging policy bytes. It returned `launchAuthorized: false`. [Preflight output](preflight.json)

At finalized Sepolia block 12,295,429, hash `0x0cff2f84da2cc031fe8537245bbca15b1b499b19e0e91fc986e4e69b9931132d`, V1 returned owner and fee beneficiary `0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9`, closed sales, an unset failure rule and zero records, wishes, treasury, claimable credit and balance. The website dispatch gate also closes purchases and wish submissions independently. Legacy records, refunds and claims remain bound to the existing address. The Rules and Account panels distinguish current gift refunds, contingent contributions and reserved liabilities. [Deployed V1](https://sepolia.etherscan.io/address/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f#code) · [Read source](https://ethereum-sepolia-rpc.publicnode.com)

## Camera and mobile layout

I inspected front, rear, side and close captures on both viewports. The phone overview shows the gold star above the foliage and the trunk base and gifts above the panel. Side and rear show the populated canopy, the paths and the lanterns. Close shows the layered needles, woody branches, fairy lights and ornament details. Reset restored the overview after orbit and zoom. At 390 × 844 the closed primary action ends at about y = 834 CSS pixels. [Camera views of the tested export](camera-views.png)

## Animated fixture performance

Three independent runs per population and profile used fresh Chromium 159.0.8154.6 contexts. The page remained visible with animation enabled. Each run warmed up for two seconds and collected foreground animation-frame intervals for at least 30 seconds. The rows list the three separate measurements. P95 is the nearest-rank 95th percentile. The drawing buffers were 1440 × 900 on desktop (device pixel ratio 1) and 585 × 1266 on the 390 × 844 touch profile (browser DPR 3, effective DPR 1.5).

Device class was x64 Linux headless Chromium using ANGLE Vulkan SwiftShader (Subzero), a software renderer. Real phone and hardware-GPU desktop performance are pending. Frame times on this renderer are visibly slow, especially at full population. All 18 runs retained both decoded LODs, the requested population and a live WebGL context, with zero CSP, page, console or request errors. [Raw frame intervals and per-run renderer statistics](frame-times.json)

| Profile | Synthetic ornaments | Frame intervals per run | Median ms per run | P95 ms per run | Initial draw calls / triangles |
|---|---:|---|---|---|---|
| Desktop | 0 | 53 / 54 / 56 | 533.3 / 533.3 / 533.2 | 1066.6 / 1049.9 / 1049.9 | 126 / 100,780 |
| Desktop | 100 | 55 / 54 / 55 | 533.3 / 533.3 / 533.3 | 1066.5 / 1066.7 / 1066.6 | 133 / 103,700 |
| Desktop | 10,000 | 45 / 44 / 41 | 666.7 / 683.2 / 683.3 | 1349.9 / 1349.9 / 1366.6 | 133 / 392,204 |
| Mobile | 0 | 114 / 113 / 113 | 250 / 250 / 250 | 516.6 / 516.6 / 516.7 | 150 / 98,060 |
| Mobile | 100 | 112 / 111 / 113 | 250 / 250 / 250 | 516.6 / 516.7 / 516.6 | 157 / 100,980 |
| Mobile | 10,000 | 70 / 72 / 71 | 400 / 400 / 400 | 800 / 800 / 800 | 157 / 389,484 |

## Hosting and operational responsibility

The HTTPS comparison fetched every expected path. Four of 26 matched the repair, covering the ABI, slot file, favicon and shared bundler runtime. The old HTML and manifest returned HTTP 200. The served manifest SHA-256 was `6fd4dee4ad45adcd8630edd89214173f740e89da47ab3da3623d859e154c6c2e`. Its CID was `bafybeihrr76wpv4kekksr2ducquuewkgm3g3ujr6ye7bozzb5mdziwhc2u`. The repaired notices, model descriptors, buffers and WebP textures returned HTTP 404. [Hosted manifest](https://imd-christmas-tree-hang-an-ornam.imd.site/imd-deployment.json)

The final revision's hosted browser probe opened ten HTTPS pages across desktop and phone profiles. It visited the default route, each of the three fixture query strings and the reduced-motion default route. All ten returned HTTP 200. Each recorded six blocked blob texture requests under `connect-src` and six GLTFLoader texture errors. The query strings displayed no synthetic fixture label. The failed decoded-model check prevented the probe from qualifying hosted scene interactions. Repaired-site HTTPS interaction and physical-device acceptance remain pending. [Per-path comparison and hosted browser results](host-check.json)

A free `POST /requests/check` for `job.continue` with website import, content review and `ipfs: true` returned the blocker “this job is still running; continue it when it has finished”. IMD documents this operation as a paid continuation by the original project payer. The unsigned `POST /sites/publish` request for the existing label and the local archive CID returned HTTP 400, `invalid_request` (“Invalid input: expected string, received undefined”). The documented request needs a paired-device identity and signature. The public member resolver answered HTTP 404 with `member_sites_closed`. This job had no authorized publisher for an alternative IMD name. [IMD publication and continuation documentation](https://imd.fun/docs/llms.txt) · [Member resolver](https://api.imd.fun/ens)

Once the project can continue, the hosting operator can use the completed source delivery, import the contents of `dist/`, run site content review and publish with `ipfs: true`. The operator records the returned name and CID, compares the HTTPS bytes with `web/scripts/verify-host.mjs`, and runs the hosted browser probe against that URL. This work concerns website hosting only. Any future entry opening requires separate owner approval of the terms, a verified V1 launch and a reviewed website release. [Hosting instructions](../README.md#hosting-the-repair) · [Owner checklist](../docs/contracts.md)
