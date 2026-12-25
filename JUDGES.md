# Scritta for judges

"Public Settlement, Private Books". Settle what you owe each other without showing who owed whom.

Contracts live on BSC Testnet (Chain 97) at [`0xab99...a8b4`](https://testnet.bscscan.com/address/0xab99de2fd60394d339bb42d9df7c14b9da07a8b4). [Day-1 gate passed](docs/day1-gate.md).
Live app: [scritta.vercel.app](https://scritta.vercel.app). Judges page: [scritta.vercel.app/judges](https://scritta.vercel.app/judges).

## Judging Quick Start

About 2 minutes, no wallet needed.

| Time | Do | See |
| --- | --- | --- |
| 0:00 | Open the [start page](/) and click "Run the 4-company demo" | 4 companies, 8 hidden obligations, 120,000 owed in total, then 105,000 cancelled (87.5% saved) and 15,000 settled |
| 0:30 | Click "Ask Zama to check the totals" on the receipt | Zama's key network decrypts the three totals again, live |
| 0:50 | Click "See what a competitor sees on BscScan" | Your browser downloads the transactions and finds 0 obligation amounts |
| 1:20 | Click "Try a fake debt" | The live contract refuses a debt the other side never confirmed |
| 1:40 | Come back here | The evidence for each criterion |

## Proof Line

4 companies enter 8 encrypted obligations totaling 120,000 cUSDC on BSC Testnet; FHE cancels 105,000
cUSDC in circular debt (87.5% saved) and settles 15,000 cUSDC net with 0 bilateral amounts leaked on BscScan.

In the demo the group needs 87.5% less cash. That is one example, not a forecast. Netting between many
parties has a long record: CLS, which settles currency trades for large banks, says its netting
[cuts funding needs by over 96%](https://www.cls-group.com/products/settlement/clssettlement/). For small
firms, a [study of real data from the Sardex network](https://www.mdpi.com/1911-8074/13/12/295) in Sardinia found
about 25% less net debt from clearing alone, and 50% together with mutual credit. Both rely on an operator who can
read the books. Scritta does not.

## Screenshots

Real pages, with the numbers from the live contract. The notes were added afterwards.

![Start page with the clearing receipt](docs/screenshots/demo.png)

![What a competitor sees on BscScan](docs/screenshots/competitor.png)

![A fake debt is refused](docs/screenshots/fake-debt.png)

![The workspace of a real cycle](docs/screenshots/workspace.png)

## Criteria to evidence

The five criteria are quoted from
[Zama's Season 6 post](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).

| Zama criterion | Our answer | Files | Live transaction | Screenshot |
| --- | --- | --- | --- | --- |
| **Use case:** Would the application break if the data were public? | Yes. Companies that do not trust each other will not post their books in the open, and without FHE someone has to see all of them to net them | [ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) `step`, `netPosition` | [netting on encrypted books](https://testnet.bscscan.com/tx/0x767a9818776c30480d9f825642315b77645863630ad4ebc8f9ca824705cff246) | [demo](docs/screenshots/demo.png) |
| **Confidentiality design:** What stays encrypted, and who can decrypt it? | Amounts and direction stay encrypted. Only the two sides read an entry, only a company reads its own net | [Matrix](README.md#confidentiality-matrix), [permission tests](contracts/test/ScrittaClearing.t.sol) `PermissionsTest` | [an entry](https://testnet.bscscan.com/tx/0x9a468080a0ff645463f8edb39041d806d1b8dfebc9e39577593e83ce1a70036c) and [settlement](https://testnet.bscscan.com/tx/0xa3532de35547a387be642cc958b252854e08ecd8c951003686b95893318ae755), handles only | [competitor view](docs/screenshots/competitor.png) |
| **Functionality:** Does it work end-to-end on BNB Smart Chain testnet? | Yes. The full cycle ran live: 120,000 gross, 105,000 cancelled, 15,000 settled | [live-gate.mjs](contracts/script/live-gate.mjs), [day1-gate.md](docs/day1-gate.md) | [receipt](https://testnet.bscscan.com/tx/0x2d3bed14a2af15c2867f3a3978601b3dd1118fd00c423cbd789cfc4f8e6be8b0), and all 49 transactions in the gate report | [fake debt refused](docs/screenshots/fake-debt.png) |
| **UX:** Does it make working with encrypted state feel simple? | One-click demo without a wallet, the 4.5 MB encryption key loads in the background, every wait shows a text and a clock, every slow read has a retry button | [Home.tsx](web/src/pages/Home.tsx), [Workspace.tsx](web/src/pages/Workspace.tsx), [preload.ts](web/src/lib/preload.ts), [retry.ts](web/src/lib/retry.ts) | [receipt of a cycle played through the page](https://testnet.bscscan.com/tx/0x7707796f2b334a03bf07e3ffd0d1bfe81fd76a0c4d0028c3027025a7b6a6ed0f) | [phone](docs/screenshots/start-phone.png), [workspace](docs/screenshots/workspace.png) |
| **Mainnet readiness:** Is the code clean, well-tested, and documented? | 60 tests, 100% line coverage of both contracts, no owner, no upgrade path, both exits proven live | [tests](contracts/test), [threat model](README.md#threat-model) | [deployment](https://testnet.bscscan.com/tx/0x4fc0088a409ecdb9f5eb0d81d0506c6d405cd1c577281db2ff135eb1cd0d1607) | none, see the tests |

## Proof table

Recorded means a real past transaction on BSC Testnet. Live means your browser or terminal repeats it now.

| Claim | Label | Proof |
| --- | --- | --- |
| Both sides must confirm | Recorded | [confirmation](https://testnet.bscscan.com/tx/0x3b95f5973cbc4b920dcc0daea2414564eb6d69a83c3731366b114dca9afa981d), [6 match results with KMS proof](https://testnet.bscscan.com/tx/0xae9c7de46d2fbd97d76df7e8bf5bc8c1a2700d00f25ea352c7ac19372573d34c) |
| A company cannot confirm its own claim | Recorded and live | [reverted transaction](https://testnet.bscscan.com/tx/0x541b88fffaa5ff87cc8be28eaab1f7b582a12274f70a0722c22f748ff8693242), or "Try a fake debt" on the start page |
| Different numbers are refused | Recorded | [mismatch refused with KMS proof](https://testnet.bscscan.com/tx/0xc014762a2189c0d3311a3ffb8e0330442b69152fd3e64412bb173e1d455b1039) |
| Netting runs on encrypted books | Recorded | [netting transaction](https://testnet.bscscan.com/tx/0x767a9818776c30480d9f825642315b77645863630ad4ebc8f9ca824705cff246) |
| Only the net moves, confidentially | Recorded | [settlement transaction](https://testnet.bscscan.com/tx/0xa3532de35547a387be642cc958b252854e08ecd8c951003686b95893318ae755) |
| The totals are right | Recorded and live | [receipt with KMS proof](https://testnet.bscscan.com/tx/0x2d3bed14a2af15c2867f3a3978601b3dd1118fd00c423cbd789cfc4f8e6be8b0), or `pnpm verify-cycle 1` |
| The operator cannot close early | Recorded | [its attempt reverted](https://testnet.bscscan.com/tx/0xf68532f6f17e7ab373292c3b9ba5fa3befc3bdfb268cfde9b85895c6f5a3ff3c), [closed once all 4 were ready](https://testnet.bscscan.com/tx/0xd1d8e5364b6e2c341e0d8356389374bcd6545ed8bcad51ebfbdf9bf49fcb8e64) |
| An auditor sees one net and nothing else | Recorded | [A grants its own net](https://testnet.bscscan.com/tx/0x60802d457406416c0d03e170df1244590b28a1995f81e2ea279eedef2c4ed685). The auditor read it and was refused C's net, A's gross sum and a pair entry |
| A short cycle is refused and refunded | Recorded | [CycleRefused](https://testnet.bscscan.com/tx/0x9a41dbcfb27152cec8881520b11929635102692de446d1dade8c12a6a177bee5), [B's refund](https://testnet.bscscan.com/tx/0xa8414dbbe1e3d1a5cf0152a22f1bfc186dd98d3437787c7e657774544a825395) |
| You can leave when the operator is gone | Recorded | [CycleExpired and B's exit](https://testnet.bscscan.com/tx/0xff666f490750e96e72046624076bd479b1ed0e225cc1637cfe5004b15e2e0f14) |
| No obligation amount is on-chain in the clear | Recorded and live | [leak scan](docs/day1-gate.md), or "See what a competitor sees on BscScan" on the start page |

## Check the proof yourself

```sh
pnpm run setup
pnpm verify-cycle 1
```

Needs no wallet. It checks a settled cycle against BSC Testnet, Zama's relayer and the on-chain
KMSVerifier, prints `VERIFY OK`, and exits with code 1 if anything fails.

A KMS proof is a signed answer: Zama's key network decrypts one value that the contract made public, and the
contract checks the signatures before it believes the answer.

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
| A company's total payable and total receivable | Encrypted | That company |
| A company's net | Encrypted | That company, and an auditor it chose with `grantAuditorView` |
| Who pays and who receives at settlement | Encrypted: every company deposits, and every company gets one transfer | Each company sees its own |
| Clearing deposits and payouts | Encrypted | That company |
| Gross, cancelled and net totals, `revealTotals` on (the default) | Encrypted until settlement, then public with a KMS proof | Everyone, after settlement |
| Gross, cancelled and net totals, `revealTotals` off | Encrypted for good | Nobody, not even the companies |
| Which companies were invited, joined and signalled ready | Public | Everyone |
| Which pairs filed an entry, who filed first, and when | Public | Everyone |
| Whether the two sides of an entry agreed, and whether the cycle was funded | Public, one bit each | Everyone |
| Who granted an auditor view to whom | Public, without any amount | Everyone |
| Wrapping USDC into cUSDC, before Scritta is involved | Public amount | Everyone |

Four limits to know about:

- A pair that files an entry is visible as a pair. When every pair files, with encrypted zeros where
  nothing is owed, this says nothing about who trades with whom. The demo does that with all 6 pairs, and
  "Zero-pad all pairs" in the workspace does it in one click. A burst of transactions can still be
  recognised by its timing, so real entries should be filed around the same time.
- Public totals help insiders in small cycles. With 3 companies, one could subtract its own books and
  learn the sum between the other two, so the contract needs at least 4. With 4, two companies that share
  their numbers could still do it. A group that worries about this opens its cycle with `revealTotals` off.
  Then nobody gets the totals: giving them to the participants would hand them to the same two companies.
- Wrapping is the public door into cUSDC. Whoever wraps the exact sum it is about to deposit shows its
  net. Keep a larger cUSDC balance that was wrapped earlier.
- An auditor view is permanent, because Zama's permissions have no removal.

## Gas and latency

Measured on BSC Testnet on 25 Dec 2026. All 49 transactions are in the [gate report](docs/day1-gate.md).

| Step | Gas | Time |
| --- | --- | --- |
| File a pair entry | 567,623 | 1.1 s |
| Confirm a pair entry | 746,995 | 1.1 s |
| Net 4 companies | 2,761,501 | 1.2 s |
| Settle 4 companies | 1,714,975 | 2.5 s |
| Grant an auditor view | 115,414 | 1.1 s |
| Encrypt one company's inputs on a server | none | 19.5 to 20.8 s |
| Decrypt your own net | none | 15.1 to 17.3 s |
| Public result with KMS proof | none | 2.5 to 12.8 s |

Zama's testnet can be much slower than this. On 24 Dec 2026 its BSC Testnet queue fell more than 5 hours behind, for
every app we sampled, and it had caught up by the evening of 25 Dec. A cycle waits through
that without losing anything: the app keeps the step and continues it, and after the exit time deposits can be
withdrawn without Zama.

## Public run record

The counter at the top of this page is read from the contract. "Refused" counts entries that were
rejected, did not match, or were never confirmed.

| Cycle | What | Result |
| --- | --- | --- |
| 1 | [Day-1 gate](docs/day1-gate.md), 4 companies | 120,000 owed, 105,000 cancelled, 15,000 settled, 2 refused |
| 2 | Deposit too small, on purpose | [Refused](https://testnet.bscscan.com/tx/0x9a41dbcfb27152cec8881520b11929635102692de446d1dade8c12a6a177bee5), deposits returned |
| 3 | Operator gone, on purpose | [Expired](https://testnet.bscscan.com/tx/0xff666f490750e96e72046624076bd479b1ed0e225cc1637cfe5004b15e2e0f14), deposit returned |
| 4 | Standing fake debt, open until 2027-01-24 | [Claim](https://testnet.bscscan.com/tx/0xcddd0b858d006252bc9049f6a5fdf6f9c8c82318fa7ed3a994ce357b53a36955) never confirmed |
| 5 | Page test that stopped early (a mistake in our test script) | Left unsettled. Anyone with a deposit can take it back from 28 Dec 2026 |
| 6 | Played through the web page, 4 companies | 750 owed, 650 cancelled, 100 settled ([receipt](https://testnet.bscscan.com/tx/0x7707796f2b334a03bf07e3ffd0d1bfe81fd76a0c4d0028c3027025a7b6a6ed0f)) |

An earlier version of the contract, [`0xb325...1c6f`](https://testnet.bscscan.com/address/0xb3255465e4a4fdb13e2eed8fdd087a4850a51c6f), ran 4 cycles
on 24 Dec 2026. It let the operator close early and allowed 3 companies, so it was replaced.

## ScrittaNetting, the reusable library

[ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) gives any contract confidential multilateral
clearing for up to 20 parties. [How to use it](README.md#scrittanetting-the-reusable-part).

## If the operator disappears

After each deadline anyone can move the cycle on. After the exit time every company takes back its own
deposit with one transaction, without the operator, Zama's relayer or the KMS. We did it live: the operator
opened a cycle and then did nothing. [B deposited](https://testnet.bscscan.com/tx/0xb175b3471b010877fcc4b845545307525f5aa7d1f8d4677b5cb39645dc1e740e), waited, and
[left with its money](https://testnet.bscscan.com/tx/0xff666f490750e96e72046624076bd479b1ed0e225cc1637cfe5004b15e2e0f14).

## What's next: the road to production

The bond and the mainnet move are plans. The scale numbers are measured, and the checklist shows what is done and what is open.

**1. A participation bond against griefing.** Every company puts in the same flat amount when it joins, and
gets it back when the cycle settles or expires. The amount is equal for all, so it says nothing about
anyone's debts. If a cycle is refused, the contract opens one extra bit per company, funded or not, and
only a company that was short loses its bond to the others. This shows who was short, so the group
agrees to it when it opens the cycle. Today nobody learns that, and nobody pays for it.

**2. From BSC Testnet to BSC Mainnet.** Zama [plans mainnet for Q1 2027](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem).
The mainnet host addresses are in [Zama's registry](https://github.com/zama-ai/protocol-registry/blob/main/mainnet.json)
and in the `@fhevm/solidity` version we use. The constructor refuses every chain but testnets today, on purpose.

| Part | BSC Testnet (97), now | BSC Mainnet (56), 2027 |
| --- | --- | --- |
| Settlement token | cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78` | cUSDT or cUSDC. Not in Zama's registry for this chain on 24 Dec 2026, so there is no address to give yet |
| Token underneath | USDC mock `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, 6 decimals | USDT `0x55d398326f99059fF775485246999027B3197955` or USDC `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d`, both 18 decimals, so the wrapper's rate must be checked |
| Zama ACL | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` | `0xf54F39596A0CADd7b6f3611053e710CC334f5bc9` |
| FHEVM executor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` | `0x2bD8708Aab9DE5D65f52E351893878e4D6a0db25` |
| KMS verifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` | `0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F` |
| Scritta | `0xab99de2fd60394d339bb42d9df7c14b9da07a8b4` | Not deployed. Needs a new constructor rule and an audit first |

**3. Scale.** Measured by [Limits.t.sol](contracts/test/Limits.t.sol) on Zama's local stack with the live
caps enforced (20,000,000 HCU per transaction, 5,000,000 depth). HCU is Zama's unit for encrypted work.

| Companies, all pairs filing | Netting | Funding check | Settlement | Highest HCU in one transaction | Gas after filing |
| --- | --- | --- | --- | --- | --- |
| 4 companies, 6 pairs | 1 transaction, 2,910,794 gas | 339,605 gas | 1 transaction, 1,774,689 gas | 6,370,192 | 5,025,088 |
| 10 companies, 45 pairs | 3 transactions, 13,466,391 gas | 647,376 gas | 2 transactions, 4,199,848 gas | 12,960,000 | 18,313,615 |
| 20 companies, 190 pairs | 11 transactions, 49,385,868 gas | 1,158,797 gas | 4 transactions, 8,275,019 gas | 15,520,384 | 58,819,684 |

Filing costs each pair about 1.3 million gas more, both sides together. Past 20 companies a group splits into
several cycles.

**4. Security checklist.**

| Item | State |
| --- | --- |
| Unit, fuzz, permission and limit tests | Done: 58 local tests |
| Tests against the real cUSDCMock on a testnet fork | Done: 2 tests |
| Coverage by `forge coverage` | Done: 100% of lines in both contracts, all branches but 3 |
| [Slither](https://github.com/crytic/slither) | Run: 49 notes, none from a high-impact detector. Its reentrancy notes point at calls into Zama's own contracts, the rest at deadlines, loops and ignored return values |
| Source verified on BscScan | Open |
| Independent audit | Open, needed before any real money |
| Monitoring of Zama's relayer and KMS | Open. Slow spells happen on testnet, see the latency section |

The [threat model](README.md#threat-model) is in the README.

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
