# Scritta for judges

Settle what you owe each other without showing who owed whom.

**Status:** contracts live on BSC Testnet at [`0xb325...1c6f`](https://testnet.bscscan.com/address/0xb3255465e4a4fdb13e2eed8fdd087a4850a51c6f), [Day-1 gate passed](docs/day1-gate.md).
Rows marked PENDING wait for the web app.

## Criteria to evidence

The five criteria are quoted from
[Zama's Season 6 post](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).

| Zama criterion | Our answer | Files | Live transaction | Screenshot |
| --- | --- | --- | --- | --- |
| **Use case:** Would the application break if the data were public? | Yes. Companies that do not trust each other will not post their books in the open, and without FHE someone has to see all of them to net them | [ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) `step`, `netPosition` | [netting on encrypted books](https://testnet.bscscan.com/tx/0xaf8bbe7d4995248d87cec6c56d08bda31ce126aa5cfaa0dc43ada5e628953b7e) | PENDING |
| **Confidentiality design:** What stays encrypted, and who can decrypt it? | Amounts and direction stay encrypted. Only the two sides read an entry, only a company reads its own net | [Matrix](README.md#confidentiality-matrix), [permission tests](contracts/test/ScrittaClearing.t.sol) `PermissionsTest` | [an entry](https://testnet.bscscan.com/tx/0x44628146a9c2d7570458d032b7a662bc1ded97691e9dcd9f2e41c599801f96ff) and [settlement](https://testnet.bscscan.com/tx/0x1268ca5967f1753d837ceba772ea3011ba3996ffe5026ae514f933b29463c9a3), handles only | PENDING |
| **Functionality:** Does it work end-to-end on BNB Smart Chain testnet? | Yes. The full cycle ran live: 120,000 gross, 105,000 cancelled, 15,000 settled | [live-gate.mjs](contracts/script/live-gate.mjs), [day1-gate.md](docs/day1-gate.md) | [receipt](https://testnet.bscscan.com/tx/0xea4fe398fe874650295171269779e2c0b6b419a24d62b0f852bf6569c272aa5b), and all 55 transactions in the gate report | PENDING |
| **UX:** Does it make working with encrypted state feel simple? | Pending the web app | PENDING | PENDING | PENDING |
| **Mainnet readiness:** Is the code clean, well-tested, and documented? | Unit, fuzz, permission, limit and fork tests, no owner, no upgrade path, timeout exit | [tests](contracts/test), [threat model](README.md#threat-model) | [deployment](https://testnet.bscscan.com/tx/0x29d0ed607c2df6069a33dcb67d55320d8702044abd2f97d42a9d36ad5d49a1a9) | PENDING |

## Check the proof yourself

`pnpm run setup && pnpm verify-cycle 1` needs no wallet. It re-checks a settled cycle against BSC
Testnet, Zama's relayer and the on-chain KMSVerifier, prints `VERIFY OK`, and exits with code 1 if
anything fails. Cycle 1 is the recorded live run.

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
