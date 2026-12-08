# Final packaging and hosting check

The tested release is commit `088f7b992808927660cb79ce69d3001ceac7b126`, based directly on `0b83ddae633bdfdcd413ae390e0a53fd99580899`. The repaired export is ready to host. IMD reports `host: false` and `site: null` for this job. [Tested revision](verified.bundle) · [IMD job](https://api.imd.fun/jobs/7907705e-0dab-4b8b-ae67-61274323b8b3)

## Release identity

The TypeScript and Vite production build, asset verification and manifest generation produced **26 files totaling 3,547,495 bytes**. Every SHA-256 matched the submitted export. A second clean installation from a primed npm cache also built it offline. The submission includes the browser runtime, models, textures, slots and notices as ordinary files. The npm archives and duplicate CAR were removed from the upload. The protected manifests retain the inherited unused Basis encoder declaration. [Export manifest](../dist/imd-deployment.json) · [Build guide](../web/README.md)

| Item | Value |
|---|---|
| Manifest SHA-256 | `321dda1f28ca8507aa1cfce630839277a65a732a19e969c0434424c285801962` |
| Local UnixFS root CID | `bafybeidou4rdo3nazdfsy5gv3p2u5tu27gew3zazip75o5t2hcobedsuiy` |
| Slot file SHA-256 | `e8b16598b7864600bfb8335ce697cf065409d7954572bcf8b4aa48b835aadec7` |

Packing the rebuilt site with ipfs-car 3.1.0 and unpacking it reproduced all 26 release files. The dependency-free export verifier also rejected each of three damaged copies with an extra, missing or altered notice file.

A Git bundle containing the entire tested change from the stated baseline measured 2,104,646 bytes. All 204 files in the tested tree matched the submission by Git blob hash. Including the two post-test evidence files, the changed files occupy 5.34 MiB or less before compression, within the 8 MiB upload limit.

## Checks on the tested revision

| Check | Result |
|---|---|
| Foundry with solc 0.8.30 | Clean build and formatting passed. All 100 tests passed in 11 suites under the requested fuzz seed. Seven used the V1 Sepolia fork pinned to block 12,293,923. |
| Judging, V2 preflight, snapshot and hosted-probe tool suites | All 82 passed with native solc and Foundry’s emitted V2 runtime. Both identity checks exercised valid and altered inputs. |
| Frontend unit tests | All 68 passed, including slot visibility, ambiguity, support-foot position and frog LOD. |
| Wallet, account and receipt mock | All 26 passed. The fixture simulated open and closed actions, account and chain changes, legacy refunds and claims, rejected signatures and pending receipt recovery after reload. |
| Browser smoke with public reads | All 26 passed, including layout at 320 and 390 CSS pixels, network switching and closed-entry controls. The wallet was simulated. |
| Local browser under hosted CSP | All six synthetic populations and profiles passed. Both tree LODs decoded and seven same-origin model resources loaded on each page. The 100-ornament interaction cases exercised orbit, zoom, side, rear, close, front, reset, slot choice, panel exclusion and reduced-motion changes. Each page had zero errors. |

A separate root-level offline Foundry run passed 93 tests and skipped the seven RPC-dependent fork tests. Both Foundry runs used fuzz seed `0x4063bad35d3dfa15286352b633ee007c9ce023becd3fb07ba26619aae31c8b5c`.

The fork transactions and mock receipts ran locally. Fresh, read-only calls pinned to finalized Sepolia block **12,295,813**, hash `0x3078d2bf612ff8a7cf156d696ebb8190109022ef0b4400e1a950706f7760618d`, returned the requested owner and fee beneficiary, closed entries, zero ornaments, zero wishes and zero gift treasury, claimable liabilities and balance. V2 remains undeployed. V1 activation requires owner approval of the settings and a separate reviewed site release. [Sepolia V1](https://sepolia.etherscan.io/address/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f) · [Owner checklist](../README.md#after-launch)

## Animated performance

Chromium 159.0.8154.6 used ANGLE Vulkan SwiftShader software rendering on x64 Linux. Each row used a fresh foreground context, two seconds of warmup and at least 30 seconds of animation. Desktop used 1440 × 900 CSS pixels at DPR 1. The touch profile used 390 × 844 at browser DPR 3 and drawing-buffer DPR 1.5.

| Profile | Synthetic ornaments | Frame intervals | Median ms | P95 ms |
|---|---:|---:|---:|---:|
| Desktop | 0 | 54 | 533.3 | 1066.7 |
| Desktop | 100 | 57 | 533.3 | 1050.0 |
| Desktop | 10,000 | 42 | 683.2 | 1349.8 |
| Mobile | 0 | 113 | 250.0 | 516.6 |
| Mobile | 100 | 112 | 250.0 | 533.2 |
| Mobile | 10,000 | 69 | 400.0 | 816.6 |

Physical phone and hardware-GPU measurements remain pending. The prior 18 samples of the same export and the front, rear, side and close captures remain available. [Prior frame intervals](frame-times.json) · [Camera views](camera-views.png)

## HTTPS publication

The existing hostname still serves the original manifest and CID. Only **4 of 26** files matched the repair. The model descriptors, buffers, WebP textures and notices returned HTTP 404. On both desktop and mobile, the default page, three fixture URLs and reduced-motion page returned HTTP 200. Each recorded six blocked blob texture loads under CSP. The repaired interactions could therefore be verified only on the local production export. [Existing site](https://imd-christmas-tree-hang-an-ornam.imd.site/) · [Served manifest](https://imd-christmas-tree-hang-an-ornam.imd.site/imd-deployment.json)

IMD’s free continuation check returned “this job is still running; continue it when it has finished”. The member resolver returned `member_sites_closed`. Publication requires a hosting-enabled job from the project payer, with site import and content review. The site operator can submit the delivered `dist/`, record the returned URL and CID, and repeat the HTTPS byte comparison and hosted browser checks. [IMD hosting procedure](https://imd.fun/docs/api/#continue) · [Publication commands](../README.md#hosting-the-repair)
