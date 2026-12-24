# Scritta for judges

Settle what you owe each other without showing who owed whom.

**Status:** the live run on BSC Testnet is pending, so rows marked PENDING have no transaction yet.
They will be filled only from recorded transactions.

## Criteria to evidence

The five criteria are quoted from
[Zama's Season 6 post](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).

| Zama criterion | Our answer | Files | Live transaction | Screenshot |
| --- | --- | --- | --- | --- |
| **Use case:** Would the application break if the data were public? | Yes. Companies that do not trust each other will not post their books in the open, and without FHE someone has to see all of them to net them | [ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) `step`, `netPosition` | PENDING | PENDING |
| **Confidentiality design:** What stays encrypted, and who can decrypt it? | Amounts and direction stay encrypted. Only the two sides read an entry, only a company reads its own net | [Matrix](README.md#confidentiality-matrix), [permission tests](contracts/test/ScrittaClearing.t.sol) `PermissionsTest` | PENDING | PENDING |
| **Functionality:** Does it work end-to-end on BNB Smart Chain testnet? | Pending the live run | [live-gate.mjs](contracts/script/live-gate.mjs), [day1-gate.md](docs/day1-gate.md) | PENDING | PENDING |
| **UX:** Does it make working with encrypted state feel simple? | Pending the web app | PENDING | PENDING | PENDING |
| **Mainnet readiness:** Is the code clean, well-tested, and documented? | Unit, fuzz, permission, limit and fork tests, no owner, no upgrade path, timeout exit | [tests](contracts/test), [threat model](README.md#threat-model) | PENDING | PENDING |

## Check the proof yourself

`pnpm run setup && pnpm verify-cycle <id>` needs no wallet. It re-checks a settled cycle against BSC
Testnet, Zama's relayer and the on-chain KMSVerifier, prints `VERIFY OK`, and exits with code 1 if
anything fails. The cycle id will be listed here after the live run.

## Why Zama?

| Need | What FHE gives | Where |
| --- | --- | --- |
| Compare two secret claims | `FHE.eq` on both directions, one public bit | `ScrittaNetting.confirm` |
| Add up books nobody may see | `FHE.add` per company | `ScrittaNetting.step` |
| Find who owes on balance, secretly | `FHE.lt`, `FHE.sub`, `FHE.select` | `ScrittaNetting.netPosition` |
| Check funds without showing balances | `FHE.le` per company, joined into one bit | `ScrittaClearing.requestSettlement` |
| Pay without showing the amount | ERC-7984 confidential transfers | `ScrittaClearing.settle` |

Swap test: take FHE away and the contract cannot add the entries up unless someone reads them all.

## Pre-existing work, limits and claims

See [Pre-existing work](README.md#pre-existing-work) and
[What we do not claim](README.md#what-we-do-not-claim). Our own scoring is in [docs/self-score.md](docs/self-score.md).
