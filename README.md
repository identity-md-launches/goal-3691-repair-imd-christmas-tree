# IMD Christmas Tree

Explore the shared fir, its 10,000 ornament slots and the midnight courtyard in the interactive production export at `dist/`. The frontend binds legacy records, wishes, refunds and claims to Sepolia V1 at `0xFb0c33907d902e7cc49fad5ce36b2ebc95072d6f`. V2 is an undeployed source candidate. The owner and immutable fee beneficiary are `0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9`.

- Website, offline export verification and fixture tests are in [the website guide](web/README.md).
- Hosting and release verification are in [the delivery record](release/verification.md).
- Contract reference, owner checklist and ABI guide: [docs/contracts.md](docs/contracts.md)
- ABI: [deployments/abi/ImdChristmasTree.json](deployments/abi/ImdChristmasTree.json)
- What was changed for the launch and why: [ADAPTATION.md](docs/ADAPTATION.md)

## Build and test

Foundry with Solidity 0.8.30 (pinned in `foundry.toml`); `lib/forge-std` is vendored.

```sh
forge build --offline
forge test --offline
```

## Existing deployment

The original launch deployed `ImdChristmasTree` alone on Sepolia (chain 11155111) with one constructor
argument, `initialOwner`, which becomes both `owner()` and the immutable `feeBeneficiary()`.
The contract is deployed with sales closed: `buy` and `submitWish` revert until the owner
calls `launch()`.

## After launch

The published terms need an approved UTC deadline and settlement window, judge, ten ordered shares, refund rule and policy bytes, and the digest and version of the preserved slot data. This repair keeps buy and wish submissions disabled at dispatch. A future opening would require a separately approved website release. Only the owner can open sales on V1. Before `launch()` the owner sets, in any order: `setDeadline`,
`setJudge`, `setWinnerSharesBps`, `setSettlementWindow`, `setFailureRule(0)`,
`setJudgingPolicy` and `setSlotData`. `launch()` checks all of them again and freezes them for
good. The full checklist is in [docs/contracts.md](docs/contracts.md).

## Fixed values

| Constant | Value | Meaning |
|---|---|---|
| `SLOT_COUNT` | 10,000 | Ornament slots, IDs 0–9999. |
| `MAX_WISH_BYTES` | 280 | Longest wish, in UTF-8 bytes. |
| `MAX_DEADLINE_DELAY` | 366 days | Furthest ahead the entry deadline may be set. Chosen for the launch: long enough for a season announced a year ahead, short enough to refuse a millisecond timestamp. |
| `MAX_SETTLEMENT_WINDOW` | 365 days | Longest time the judge has to settle before timeout refunds open. Chosen for the launch so refunds are always reachable in bounded time. |

Prices by kind 1–7, in ETH: 0.001, 0.002, 0.003, 0.005, 0.008, 0.012, 0.020. Each payment
splits 60% gifts, 25% eligible referrer (else to gifts), 10% founder and 5% operations (both
to `feeBeneficiary`).


## Hosting the repair

The IMD site operator imports the contents of `dist/` into a hosting-enabled website job. IMD requires its site content check before pinning. For a continuation of the existing site the operator selects `ipfs: true`; a newly authorized site gets its own IMD name. The operator records the HTTPS URL and returned CID and compares every served file with the exact export.

```sh
node web/scripts/verify-host.mjs https://imd-christmas-tree-hang-an-ornam.imd.site/ dist
```

Run the hosted browser probe against the matching URL, including both viewport profiles, console and CSP evidence, and fixture interactions. Physical-device validation requires access to a phone or tablet. Hosting and V1 launch are independent operations. This job record has hosting disabled.

The protected web manifests retain their inherited encoder declaration. The active build omits the Basis plugin and ships external WebP textures. All browser dependencies are bundled in `dist/`. For an offline integrity check, run `node web/scripts/verify-export.mjs`.
