# Scritta for judges

Settle what you owe each other without showing who owed whom.

Contracts live on BSC Testnet (Chain 97) at [`0xb325...1c6f`](https://testnet.bscscan.com/address/0xb3255465e4a4fdb13e2eed8fdd087a4850a51c6f). [Day-1 gate passed](docs/day1-gate.md).
Live app: [scritta.vercel.app](https://scritta.vercel.app). Judges page: [scritta.vercel.app/judges](https://scritta.vercel.app/judges).

## Judging Quick Start

About 2 minutes, no wallet needed.

| Time | Do | See |
| --- | --- | --- |
| 0:00 | Open the [start page](/) and click "Run the 4-company demo" | 4 companies, 8 hidden obligations, 120,000 owed in total, then 105,000 cancelled (87.5% saved) and 15,000 settled |
| 0:30 | Click "Ask Zama to check the totals" on the receipt | Zama's key network decrypts the three totals again, live |
| 0:50 | Click "Inspect as competitor" | Your browser downloads the transactions and finds 0 obligation amounts |
| 1:20 | Click "Try a fake debt" | The live contract refuses a debt the other side never confirmed |
| 1:40 | Come back here | The evidence for each criterion |

## Proof Line

4 companies enter 8 encrypted obligations totaling 120,000 cUSDC on BSC Testnet; FHE cancels 105,000
cUSDC in circular debt (87.5% saved) and settles 15,000 cUSDC net with 0 bilateral amounts leaked on BscScan.

## Criteria to evidence

The five criteria are quoted from
[Zama's Season 6 post](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).

| Zama criterion | Our answer | Files | Live transaction | Screenshot |
| --- | --- | --- | --- | --- |
| **Use case:** Would the application break if the data were public? | Yes. Companies that do not trust each other will not post their books in the open, and without FHE someone has to see all of them to net them | [ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) `step`, `netPosition` | [netting on encrypted books](https://testnet.bscscan.com/tx/0xaf8bbe7d4995248d87cec6c56d08bda31ce126aa5cfaa0dc43ada5e628953b7e) | [demo](docs/screenshots/demo.png) |
| **Confidentiality design:** What stays encrypted, and who can decrypt it? | Amounts and direction stay encrypted. Only the two sides read an entry, only a company reads its own net | [Matrix](README.md#confidentiality-matrix), [permission tests](contracts/test/ScrittaClearing.t.sol) `PermissionsTest` | [an entry](https://testnet.bscscan.com/tx/0x44628146a9c2d7570458d032b7a662bc1ded97691e9dcd9f2e41c599801f96ff) and [settlement](https://testnet.bscscan.com/tx/0x1268ca5967f1753d837ceba772ea3011ba3996ffe5026ae514f933b29463c9a3), handles only | [competitor view](docs/screenshots/competitor.png) |
| **Functionality:** Does it work end-to-end on BNB Smart Chain testnet? | Yes. The full cycle ran live: 120,000 gross, 105,000 cancelled, 15,000 settled | [live-gate.mjs](contracts/script/live-gate.mjs), [day1-gate.md](docs/day1-gate.md) | [receipt](https://testnet.bscscan.com/tx/0xea4fe398fe874650295171269779e2c0b6b419a24d62b0f852bf6569c272aa5b), and all 55 transactions in the gate report | [fake debt refused](docs/screenshots/fake-debt.png) |
| **UX:** Does it make working with encrypted state feel simple? | One-click demo without a wallet, the 4.5 MB encryption key loads in the background, every wait shows a text and a clock, every slow read has a retry button | [Home.tsx](web/src/pages/Home.tsx), [Workspace.tsx](web/src/pages/Workspace.tsx), [preload.ts](web/src/lib/preload.ts), [retry.ts](web/src/lib/retry.ts) | [receipt of a cycle played through the page](https://testnet.bscscan.com/tx/0xfff4a7fd364a49fdbf7cec8a634d6c7d09bbc6d014f459a6af4ca33af61ac5dc) | [phone](docs/screenshots/start-phone.png), [workspace](docs/screenshots/workspace-phone.png) |
| **Mainnet readiness:** Is the code clean, well-tested, and documented? | Unit, fuzz, permission, limit and fork tests, no owner, no upgrade path, timeout exit | [tests](contracts/test), [threat model](README.md#threat-model) | [deployment](https://testnet.bscscan.com/tx/0x29d0ed607c2df6069a33dcb67d55320d8702044abd2f97d42a9d36ad5d49a1a9) | none, see the tests |

## Proof table

Recorded means a real past transaction on BSC Testnet. Live means your browser or terminal repeats it now.

| Claim | Label | Proof |
| --- | --- | --- |
| Both sides must confirm | Recorded | [confirmation](https://testnet.bscscan.com/tx/0x302dbb040d5c3022b8bf4af418e7f46633e75a6515987f066bf490634ed6c411), [6 match results with KMS proof](https://testnet.bscscan.com/tx/0x935d1d92492af04596e2d6ce5bab987b5d95b1ab8d5f2068fcaf0c325c465073) |
| A company cannot confirm its own claim | Recorded and live | [reverted transaction](https://testnet.bscscan.com/tx/0xd284410b2d36818ed6e649334d56fc454a526c708868159de9d709e5576e4d2d), or "Try a fake debt" on the start page |
| Different numbers are refused | Recorded | [mismatch refused with KMS proof](https://testnet.bscscan.com/tx/0x4640c84512f446d3f559ef13965e4b98d7c9bc1d8d3a6202e36d849dab51600c) |
| Netting runs on encrypted books | Recorded | [netting transaction](https://testnet.bscscan.com/tx/0xaf8bbe7d4995248d87cec6c56d08bda31ce126aa5cfaa0dc43ada5e628953b7e) |
| Only the net moves, confidentially | Recorded | [settlement transaction](https://testnet.bscscan.com/tx/0x1268ca5967f1753d837ceba772ea3011ba3996ffe5026ae514f933b29463c9a3) |
| The totals are right | Recorded and live | [receipt with KMS proof](https://testnet.bscscan.com/tx/0xea4fe398fe874650295171269779e2c0b6b419a24d62b0f852bf6569c272aa5b), or `pnpm verify-cycle 1` |
| No obligation amount is on-chain in the clear | Recorded and live | [leak scan](docs/day1-gate.md), or "Inspect as competitor" on the start page |

## Check the proof yourself

```sh
pnpm run setup
pnpm verify-cycle 1
```

Needs no wallet. It checks a settled cycle against BSC Testnet, Zama's relayer and the on-chain
KMSVerifier, prints `VERIFY OK`, and exits with code 1 if anything fails.

## Why Zama?

| Need | What FHE gives | Where |
| --- | --- | --- |
| Compare two secret claims | `FHE.eq` on both directions, one public bit | `ScrittaNetting.confirm` |
| Add up books nobody may see | `FHE.add` per company | `ScrittaNetting.step` |
| Find who owes on balance, secretly | `FHE.lt`, `FHE.sub`, `FHE.select` | `ScrittaNetting.netPosition` |
| Check funds without showing balances | `FHE.le` per company, joined into one bit | `ScrittaClearing.requestSettlement` |
| Pay without showing the amount | ERC-7984 confidential transfers | `ScrittaClearing.settle` |

Swap test: take FHE away and the contract cannot add the entries up unless someone reads them all.

## Confidentiality matrix

| Data | On-chain form | Who can read it |
| --- | --- | --- |
| Amounts between two companies | Encrypted | Those two companies |
| Direction, who owes whom | Encrypted: every entry holds two ciphertexts, one per direction, and zero looks like any amount | Those two companies |
| A company's total payable, total receivable and net | Encrypted | That company |
| Who pays and who receives at settlement | Encrypted: every company deposits, and every company gets one transfer | Each company sees its own |
| Clearing deposits and payouts | Encrypted | That company |
| Gross, cancelled and net totals of the cycle | Encrypted until settlement, then public with a KMS proof | Everyone, after settlement |
| Which companies were invited and joined | Public | Everyone |
| Which pairs filed an entry, who filed first, and when | Public | Everyone |
| Whether the two sides of an entry agreed, and whether the cycle was funded | Public, one bit each | Everyone |

Two limits to know about:

- A pair that files an entry is visible as a pair. When every pair files, with encrypted zeros where
  nothing is owed, this says nothing about who trades with whom. The demo does that with all 6 pairs.
- The public totals help insiders in very small cycles. With 3 companies, one company can subtract its
  own books from the gross total and learn the sum between the other two. Use 4 or more.

## Gas and latency

Measured on BSC Testnet on 24 Dec 2026. All 55 transactions are in the [gate report](docs/day1-gate.md).

| Step | Gas | Time |
| --- | --- | --- |
| File a pair entry | 555,679 | 1 to 2 s |
| Confirm a pair entry | 741,138 | up to 4.4 s |
| Net 4 companies | 2,762,172 | 1.2 s |
| Settle 4 companies | 1,714,530 | 2.8 s |
| Encrypt one company's inputs on a server | none | 24.2 to 25.8 s |
| Decrypt your own net | none | 11.3 to 15.6 s |
| Public result with KMS proof | none | 2.5 to 7.3 s |

In a desktop-class Chromium browser, one full cycle through the workspace page took 218 s with 3
companies: 9 to 14 s to encrypt and file, 17 to 19 s to confirm including the KMS check, 5 to 8 s to
decrypt your own net. In an earlier run Zama's network was slow: one KMS check took over 100 s and a
private read passed the 40 s limit. The page then shows an error with a retry button, which picks up the
request that is still running.

## Public run record

The counter at the top of this page is read from the contract. "Refused" counts entries that were
rejected, did not match, or were never confirmed.

| Cycle | What | Result |
| --- | --- | --- |
| 1 | [Day-1 gate](docs/day1-gate.md), 4 companies | 120,000 owed, 105,000 cancelled, 15,000 settled, 2 refused |
| 2 | Standing fake debt, open until 23 Jan 2027 | [Claim](https://testnet.bscscan.com/tx/0x8d0ef8c8658c065e891d7a3bc3d27ff7c6aad789faf773c6441f46f51e5fb3cf) never confirmed |
| 3 | UI test, stopped by that slow spell | Never settled. It can expire from 27 Dec 2026 |
| 4 | UI test, 3 companies, played through the web page | [750 owed, 650 cancelled, 100 settled](https://testnet.bscscan.com/tx/0xfff4a7fd364a49fdbf7cec8a634d6c7d09bbc6d014f459a6af4ca33af61ac5dc) |

## ScrittaNetting, the reusable library

[ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) gives any contract confidential multilateral
clearing for up to 20 parties. [How to use it](README.md#scrittanetting-the-reusable-part).

## If the operator disappears

After each deadline anyone can move the cycle on. After the exit time every company takes back its own
deposit with one transaction, without the operator, Zama's relayer or the KMS.

## Pre-existing work

- All code in this repository was written for this hackathon, starting 24 Dec 2026. No code comes from an earlier project.
- Third-party packages: Zama's `@fhevm/solidity`, `@fhevm/forge` and `@zama-fhe/sdk`, plus `viem` and `forge-std`.
- Third-party contracts used on BSC Testnet: Zama's FHEVM stack and cUSDCMock.

## What we do not claim

- No mainnet deployment, no real funds and no external audit.
- cUSDCMock is a test token without value.
- We do not hide which companies take part. Confidentiality also relies on Zama's coprocessors and KMS nodes working as documented.
- No outside tester has used it yet.

Our own scoring is in [docs/self-score.md](docs/self-score.md).
