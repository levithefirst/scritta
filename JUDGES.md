# Scritta for judges

"Public Settlement, Private Books". Settle circular debts without exposing who owed whom.

Contracts live on BSC Testnet (Chain 97) at [`0x5925...8656`](https://testnet.bscscan.com/address/0x5925ea24eeea5132418286bf679dc37d17738656). [Day-1 gate passed](docs/day1-gate.md).
Live app: [scritta.vercel.app](https://scritta.vercel.app). Judges page: [scritta.vercel.app/judges](https://scritta.vercel.app/judges).
Demo video (1:51): https://youtu.be/_-EvT781iE8

Public links: [source code](https://github.com/levithefirst/scritta), [verified contract on Sourcify, exact creation and runtime match](https://repo.sourcify.dev/97/0x5925ea24eeea5132418286bf679dc37d17738656), [HackQuest project](https://www.hackquest.io/projects/Scritta), [launch post on X](https://x.com/levithefirst/status/2137157022785081766).

**Attack it yourself:** [Try a fake debt](https://scritta.vercel.app/#fake-debt) on the live contract.
**Pre-existing work: none of our own.** All code was written for this hackathon, starting 24 Dec 2026. [Packages and contracts we build on](#pre-existing-work).

## Judging Quick Start

About 2 minutes, no wallet needed.

| Time | Do | See |
| --- | --- | --- |
| 0:00 | Open the [start page](https://scritta.vercel.app/) and click "Run the 4-company demo" | 4 companies, 6 pairs (8 obligations) with hidden amounts, 120,000 owed in total, then 105,000 cancelled (87.5% saved) and 15,000 settled |
| 0:30 | Click "Ask Zama to check the totals" on [the receipt](https://scritta.vercel.app/?cycle=1#receipt) | Zama's key network decrypts the three totals again, live |
| 0:50 | Go to [the competitor check](https://scritta.vercel.app/#competitor) and click "See what a competitor sees on BscScan" | Your browser downloads the transactions and finds 0 obligation amounts in the 44 that clear debts |
| 1:20 | Go to [the fake debt](https://scritta.vercel.app/#fake-debt) and click "Try a fake debt" | The live contract refuses a debt the other side never confirmed |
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

Open books have a price on-chain. In March 2025 one trader's $521 million Bitcoin position on Hyperliquid was public,
with its size and the price that would wipe it out, and
[other traders teamed up in public to push the price there](https://decrypt.co/310220/crypto-traders-hunting-521-million-bitcoin-whale)
(Decrypt, 17 March 2025). A company that settles its debts on a public chain shows its partners, amounts and weak moments in the same way.

## Criteria to evidence

The five criteria are quoted from
[Zama's Season 6 post](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).

| Zama criterion | Our answer | Files | Live transaction | Screenshot |
| --- | --- | --- | --- | --- |
| **Use case:** Would the application break if the data were public? | Yes. Companies that do not trust each other will not post their books in the open, and without FHE someone has to see all of them to net them | [ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) `step`, `netPosition` | [netting on encrypted books](https://testnet.bscscan.com/tx/0xb597ce24f7be03a70ad159813f595b2dd8e2b001251fab2ee17e9f98e424babd) | [demo](docs/screenshots/demo.png) |
| **Confidentiality design:** What stays encrypted, and who can decrypt it? | Amounts and direction stay encrypted. Only the two sides read an entry, only a company reads its own net | [Matrix](README.md#confidentiality-matrix), [permission tests](contracts/test/ScrittaClearing.t.sol) `PermissionsTest` | [an entry](https://testnet.bscscan.com/tx/0xb0b662d9d036364b2d280ae4005ebe647c346c821bfcdfee02a8b4e949a220f8) and [settlement](https://testnet.bscscan.com/tx/0x1fe73eb139d685a607bc582eecf19331a0d2a35a0309ed2b2b4ed5e0e6c6cca9), handles only | [competitor view](docs/screenshots/competitor.png) |
| **Functionality:** Does it work end-to-end on BNB Smart Chain testnet? | Yes. The full cycle ran live: 120,000 gross, 105,000 cancelled, 15,000 settled | [live-gate.mjs](contracts/script/live-gate.mjs), [day1-gate.md](docs/day1-gate.md) | [receipt](https://testnet.bscscan.com/tx/0x86a93b292df01e8ab848fe6c7d0946219a29dced9ec940dd914f86424ce79907), and all 55 transactions in the gate report | [fake debt refused](docs/screenshots/fake-debt.png) |
| **UX:** Does it make working with encrypted state feel simple? | One-click demo without a wallet, the 4.5 MB encryption key loads in the background, a calculator for your own loop, receipts to download, and every wait shows its stage, a clock and who can see what, and tries again by itself | [Home.tsx](web/src/pages/Home.tsx), [Workspace.tsx](web/src/pages/Workspace.tsx), [preload.ts](web/src/lib/preload.ts), [retry.ts](web/src/lib/retry.ts) | [receipt of a cycle played through the page](https://testnet.bscscan.com/tx/0x75a00bc0e773cc6e59c07c0cf951656146ddde6845432da94791aa34ec7bd5a2) | [phone](docs/screenshots/start-phone.png), [workspace](docs/screenshots/workspace.png) |
| **Mainnet readiness:** Is the code clean, well-tested, and documented? | 82 tests (78 local + 4 fork), no owner, no upgrade path, a bond against griefing, a guarded mainnet switch, a [runbook](docs/runbook.md), and every exit proven live | [tests](contracts/test), [threat model](README.md#threat-model) | [deployment](https://testnet.bscscan.com/tx/0x43b6036fa87fe61c0bbcb11a16e006c4db988a5f5fea8356a8e593a041d9f933) | none, see the tests |

**Why a mismatch is public.** When two sides state different numbers, one bit says so, on purpose: it stops anyone from
blocking a cycle with a false claim, and it never says which number differed or by how much.

## Proof table

Recorded means a real past transaction on BSC Testnet. Live means your browser or terminal repeats it now.

| Claim | Label | Proof |
| --- | --- | --- |
| Both sides must confirm | Recorded | [confirmation](https://testnet.bscscan.com/tx/0x98fdb6f9f75cc2514bc4a3fd0eabf19dd9966bf60aaea8e5d45efd35f47f5f27), [6 match results with KMS proof](https://testnet.bscscan.com/tx/0xd6d20b5f5a0501479700a3ae2879ed390ab90578e00df3a54a43d59c58bfc8c4) |
| A company cannot confirm its own claim | Recorded and live | [reverted transaction](https://testnet.bscscan.com/tx/0xc288701dbd6580d0bbd0184b83aeb03f073044ed4b6dcb1ec0cd07ac06f2710c), or "Try a fake debt" on the start page |
| Different numbers are refused | Recorded | [mismatch refused with KMS proof](https://testnet.bscscan.com/tx/0x52c0a4f518fe7430595844c064c6da0eb5261347f42c621d327e5d77038aaea1) |
| Netting runs on encrypted books | Recorded | [netting transaction](https://testnet.bscscan.com/tx/0xb597ce24f7be03a70ad159813f595b2dd8e2b001251fab2ee17e9f98e424babd) |
| Only the net moves, confidentially | Recorded | [settlement transaction](https://testnet.bscscan.com/tx/0x1fe73eb139d685a607bc582eecf19331a0d2a35a0309ed2b2b4ed5e0e6c6cca9) |
| The totals are right | Recorded and live | [receipt with KMS proof](https://testnet.bscscan.com/tx/0x86a93b292df01e8ab848fe6c7d0946219a29dced9ec940dd914f86424ce79907), or `pnpm verify-cycle 1` |
| The operator cannot close early | Recorded | [its attempt reverted](https://testnet.bscscan.com/tx/0x34bf921a9e373c79af3637b661105effef8d47c1c0c2297261f5f91708903fdc), [closed once all 4 were ready](https://testnet.bscscan.com/tx/0x212d461b1d02c2f319333b90aaff21decd4493f197b75c1a4627e258696454bc) |
| An auditor sees one net and nothing else | Recorded | [A grants its own net](https://testnet.bscscan.com/tx/0xbe980beaf24fe60c0307e2db8ca391eaa966a61ee539a8fc1b452c9ee6fdac43). The auditor read it and was refused C's net, A's gross sum and a pair entry |
| A short cycle is refused and refunded | Recorded | [CycleRefused](https://testnet.bscscan.com/tx/0x292a393b8ee63f7b4b48c2d1c7b64e77976ea5e5bb6781ded3dc5559e539632b), [B's refund](https://testnet.bscscan.com/tx/0x090ca10a75a882dcf7a9b02b25311f80b39a638721c4c84c3bf9a79e0958da85) |
| You can leave when the operator is gone | Recorded | [CycleExpired and B's exit](https://testnet.bscscan.com/tx/0xd52968541afbffc6aa8e492520c3ecea44765c8aa566a0395081126ae236d481) |
| A company can prove a limit without its net | Recorded | [B asks about 12,000](https://testnet.bscscan.com/tx/0x37141d360c8e4cd6ac984d023149d5b26830d3ef892ac904f32a60046c9b9e41), [one bit recorded with KMS proof](https://testnet.bscscan.com/tx/0x0008c7f504ff6a3c639b03013a7d2ce906b7c8919b39bdedd2ee5015f2a23856). Its net stayed encrypted |
| Every company posts a bond and gets it back | Recorded | [B's bond returned after settlement](https://testnet.bscscan.com/tx/0x1578bf4e29f5b352f72650ffe99f857fbfd2d31cbd19d616435941d2e802fbaa), [after an expired cycle](https://testnet.bscscan.com/tx/0x082561ef2a6bd6bb4879c9a29d6319a3970241b8ef4462def237dda280c4d4eb) |
| Only a short company loses its bond | Recorded | [A was short](https://testnet.bscscan.com/tx/0x96730b9e3dc9c39c8bce22ae4d4f5765a6f31e8482d61b12c7ec945636d3d7fb), [A's try to take it back reverted](https://testnet.bscscan.com/tx/0x6f3dca246e0d5c9b715b3d7a63a77510504913b7c3e487aad09a5ddfb7c1afa5), [B got its bond and a third of A's](https://testnet.bscscan.com/tx/0x8b4c74e9956e1552551f9b6c0e153f215997518123fe0ab041ef294f21ca60ed) |
| Eight companies clear in batches | Recorded | [first netting batch](https://testnet.bscscan.com/tx/0xb8d6f47d665ae3b5d25cdc90ffe4d7c94d62fa1177ec998661dd31f5992880e7), [settlement](https://testnet.bscscan.com/tx/0xaa740498964777fbac26f032dcccd82c5ba17e81de5f424401470e3e2c466de3) |
| No obligation amount is on-chain in the clear | Recorded and live | [leak scan](docs/day1-gate.md), or "See what a competitor sees on BscScan" on the start page |

**How many transactions were scanned.** The live check on the start page and the gate note count differently, and both find 0 obligation amounts. The [Day-1 gate](docs/day1-gate.md) scanned 54 of
the 55 transactions of its run, all except the receipt. The start page scans the 44 that clear debts in cycle 1. It leaves out the receipt and 10 setup and operator
transactions: the deployment, 4 gas top-ups, 4 token permissions and the operator's refused early close.

## Check the proof yourself

```sh
pnpm run setup
pnpm verify-cycle 1
pnpm verify-cycle 6
```

Needs no wallet. It checks a settled cycle against BSC Testnet, Zama's relayer and the on-chain
KMSVerifier, prints `VERIFY OK`, and exits with code 1 if anything fails.

A KMS proof is a signed answer: Zama's key network decrypts one value that the contract made public, and the
contract checks the signatures before it believes the answer.

## Screenshots

Real pages, with the numbers from the live contract. The notes were added afterwards.

![Start page with the clearing receipt](docs/screenshots/demo.png)

![What a competitor sees on BscScan](docs/screenshots/competitor.png)

![A fake debt is refused](docs/screenshots/fake-debt.png)

![The workspace of a real cycle](docs/screenshots/workspace.png)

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
| A company's net in one cycle | Encrypted | That company, and an auditor it chose with `grantAuditorView`, for this one number of this one cycle |
| Who pays and who receives at settlement | Encrypted: every company deposits, and every company gets one transfer | Each company sees its own |
| Clearing deposits and payouts | Encrypted | That company |
| Gross, cancelled and net totals, `revealTotals` on (the default) | Encrypted until settlement, then public with a KMS proof | Everyone, after settlement |
| Gross, cancelled and net totals, `revealTotals` off | Encrypted for good | Nobody, not even the companies |
| Which companies were invited, joined and signalled ready | Public | Everyone |
| Which pairs filed an entry, who filed first, and when | Public | Everyone |
| Whether the two sides of an entry agreed, and whether the cycle was funded | Public, one bit each | Everyone |
| "My net payable was at most X", only if the company asks for it with `proveNetAtMost` | X and one bit are public, the net stays encrypted | Everyone |
| Which company deposited too little | Only in a refused cycle with a bond: public, one bit per company, never by how much | Everyone. Without a bond: nobody |
| The participation bond | Public, the same amount for every company | Everyone |
| Who granted an auditor view to whom | Public, without any amount | Everyone |
| Wrapping USDC into cUSDC, before Scritta is involved | Public amount | Everyone |

Six limits to know about:

- A pair that files an entry is visible as a pair. When every pair files, with encrypted zeros where
  nothing is owed, this says nothing about who trades with whom. The demo does that with all 6 pairs, and
  "Zero-pad all pairs" is on by default in the workspace. A burst of transactions can still be
  recognised by its timing, so real entries should be filed around the same time.
- Public totals help insiders in small cycles. With 3 companies, one could subtract its own books and
  learn the sum between the other two, so the contract needs at least 4. With 4, two companies that share
  their numbers could still do it. A group that worries about this opens its cycle with `revealTotals` off.
  Then nobody gets the totals: giving them to the participants would hand them to the same two companies.
- Wrapping is the public door into cUSDC. Whoever wraps the exact sum it is about to deposit shows its
  net. Keep a larger cUSDC balance that was wrapped earlier.
- `grantAuditorView` opens one number to one address: the granting company's own net in one cycle, once that cycle is
  netted. It never covers a pair entry, a gross sum, another company, or any past or future cycle. Zama's ACL has no
  way to revoke a permission, so the grant is permanent, and the workspace asks for a second, explicit yes.
- A threshold proof is public for good, also when the answer is no. Several limits narrow a net down, so prove one
  wide, round limit. Only the company itself can ask, only about itself, and only in a settled cycle.
- In a cycle with a bond, a refusal opens one bit per company: did it deposit enough. The group agrees to this when it
  opens the cycle. Without a bond, nobody learns who was short.

## Showing an auditor, and sealing the totals

**Show an auditor a limit first.** A company has two ways to prove its position. The workspace recommends the first.

| Way | What becomes known | To whom | When to use it |
| --- | --- | --- | --- |
| **Recommended: `proveNetAtMost`** | One signed bit: "my net payable was at most X", yes or no. The net stays encrypted | Everyone, because X and the answer are public | By default, once the cycle has settled. [Asked live](https://testnet.bscscan.com/tx/0x37141d360c8e4cd6ac984d023149d5b26830d3ef892ac904f32a60046c9b9e41), [answered live](https://testnet.bscscan.com/tx/0x0008c7f504ff6a3c639b03013a7d2ce906b7c8919b39bdedd2ee5015f2a23856) |
| Exception: `grantAuditorView` | The exact net of one cycle | One address, for good | Only when the auditor must have the exact number. [Granted live](https://testnet.bscscan.com/tx/0xbe980beaf24fe60c0307e2db8ca391eaa966a61ee539a8fc1b452c9ee6fdac43) |

**Seal the totals if your group prefers.** Whoever opens a cycle in the [workspace](https://scritta.vercel.app/app) finds "Seal the three totals" in the form. It sends
`revealTotals = false`: gross, cancelled and net stay encrypted for good, and the cycle has no public receipt. It is off by default, because the public
receipt is what outsiders can check. Turn it on in small groups, where two companies could combine public totals with their own books. Full cycles with sealed
totals pass in the [fork tests](contracts/test/fork/LiveToken.fork.t.sol) against the real cUSDCMock. Our live cycles all used public totals.

## Gas and latency

Measured on BSC Testnet on 26 Dec 2026. All 55 transactions are in the [gate report](docs/day1-gate.md).

| Step | Gas | Time |
| --- | --- | --- |
| File a pair entry | 567,896 | 1.1 s |
| Confirm a pair entry | 746,969 | 1.9 s |
| Net 4 companies | 2,761,628 | 2.0 s |
| Settle 4 companies | 1,714,890 | 1.2 s |
| Grant an auditor view | 115,475 | 1.9 s |
| Encrypt one company's inputs on a server | none | 19.4 to 21.4 s |
| Decrypt your own net | none | 15.2 to 16.2 s |
| Public result with KMS proof | none | 2.5 to 15.1 s |

Zama's testnet can be much slower than this. On 24 Dec 2026 its BSC Testnet queue fell more than 5 hours behind, for
every app we sampled, and it had caught up by the evening of 25 Dec. A cycle waits through
that without losing anything: the app keeps the step and continues it, and after the exit time deposits can be
withdrawn without Zama.

## Public run record

The run record at the top of the /judges page is read from the contract. "Refused" counts entries that were
rejected, did not match, or were never confirmed.

| Cycle | What | Result |
| --- | --- | --- |
| 1 | [Day-1 gate](docs/day1-gate.md), 4 companies | 120,000 owed, 105,000 cancelled, 15,000 settled, 2 refused |
| 2 | Deposit too small, on purpose | [Refused](https://testnet.bscscan.com/tx/0x292a393b8ee63f7b4b48c2d1c7b64e77976ea5e5bb6781ded3dc5559e539632b), deposits returned |
| 3 | Operator gone, on purpose | [Expired](https://testnet.bscscan.com/tx/0xd52968541afbffc6aa8e492520c3ecea44765c8aa566a0395081126ae236d481), deposit and bonds returned |
| 4 | Deposit too small in a cycle with a bond, on purpose | [A lost its bond](https://testnet.bscscan.com/tx/0x96730b9e3dc9c39c8bce22ae4d4f5765a6f31e8482d61b12c7ec945636d3d7fb), the others shared it |
| 5 | Standing fake debt, open until 2027-01-25 | [Claim](https://testnet.bscscan.com/tx/0x0e90d4d1060663532ae118648b5d9dae3d55b5c29b79f929715cc37b286633d4) never confirmed |
| 6 | Played through the web page, 4 companies, with a bond | 750 owed, 650 cancelled, 100 settled ([receipt](https://testnet.bscscan.com/tx/0x75a00bc0e773cc6e59c07c0cf951656146ddde6845432da94791aa34ec7bd5a2)), bonds returned, one limit [proven](https://testnet.bscscan.com/tx/0x52084294dfcff6da8b1d84933d50d933625e380802e9fee05524214fd90a4b51) |
| 7 | Eight companies, all 28 pairs, in batches | 8,700 owed, 8,000 cancelled, 700 settled ([receipt](https://testnet.bscscan.com/tx/0xd41c1132e125638aa39aadf173543d51a2d0e00cabebf66ccc34dc600d8f9fef)) |

The contract before this one, [`0xab99...a8b4`](https://testnet.bscscan.com/address/0xab99de2fd60394d339bb42d9df7c14b9da07a8b4), ran 6 cycles
on 25 Dec 2026 and was replaced on 26 Dec by the version with the bond and the threshold proof. Its cycle 5 was left unsettled by a mistake in our test
script. The deposit in it can be taken back from 28 Dec 2026, 22:43 UTC.

The first version, [`0xb325...1c6f`](https://testnet.bscscan.com/address/0xb3255465e4a4fdb13e2eed8fdd087a4850a51c6f), ran 4 cycles
on 24 Dec 2026. It let the operator close early and allowed 3 companies, so it was replaced.

## Outside Tester Verification

Osin (@Sele122 on GitHub), who is not part of this project, tested [scritta.vercel.app](https://scritta.vercel.app) on 26 Dec 2026 with an Android phone on 4G.

| Part | First test | Retest, 12:02 PM WAT, same phone on 4G |
| --- | --- | --- |
| 5-second test: what does it do? | PASS. "Cancels debts so that payments can be easier" | Not repeated |
| 4-company loop calculator | PASS | Not repeated |
| Live reads: the clearing receipt, "See what a competitor sees on BscScan" and "Try a fake debt" | FAIL. All 3 showed "HTTP request failed." The page called one third-party node directly and had no other way to the chain | PASS. All 3 load. "Yeah. They work fine now" |

**Fix shipped:** the page now asks its own address first, [`/api/rpc`](web/api/rpc.ts), which tries several BSC Testnet nodes in turn. If that
fails, the page calls [two public nodes](web/src/lib/chain.ts) directly. Batches are half as large, and a failed read says what to do next. The retest ran
after this fix (commit `cd70ee8`) was live. The tester agreed to be credited as Osin (@Sele122 on GitHub).

## ScrittaNetting, the reusable library

[ScrittaNetting.sol](contracts/src/ScrittaNetting.sol) gives any contract confidential multilateral
clearing for up to 20 parties. [How to use it](README.md#scrittanetting-the-reusable-part).

## If the operator disappears

After each deadline anyone can move the cycle on. After the exit time every company takes back its own
deposit with one transaction, without the operator, Zama's relayer or the KMS. We did it live: the operator
opened a cycle and then did nothing. [B deposited](https://testnet.bscscan.com/tx/0x0822b45c28112888d20cf64ae682827b7dc1c5e8b75d4c3ebb936ed1196f94be), waited, and
[left with its money](https://testnet.bscscan.com/tx/0xd52968541afbffc6aa8e492520c3ecea44765c8aa566a0395081126ae236d481).

## What's next: the road to production

The bond and the mainnet switch are built and tested. The source is [verified on Sourcify](https://repo.sourcify.dev/97/0x5925ea24eeea5132418286bf679dc37d17738656). The mainnet move itself and the audit are open.

**1. A participation bond against griefing. Built, and proven live.** Every company posts the same flat amount of BNB when it
[joins](https://testnet.bscscan.com/tx/0x34a9fb545ce0e3d3d602cf4b7446e99684e3e516f7f854d68051d925be7ace9b), and [gets it back](https://testnet.bscscan.com/tx/0x428ca6b6c5b98ab9d1783087617c4d98a77660abbb624cf642967d79945f0b25) when the cycle settles or
[expires](https://testnet.bscscan.com/tx/0x082561ef2a6bd6bb4879c9a29d6319a3970241b8ef4462def237dda280c4d4eb). The amount is equal for all, so it says nothing about
anyone's debts. If a cycle is refused, the contract opens one bit per company, funded or not, and
[only a company that was short loses its bond](https://testnet.bscscan.com/tx/0x96730b9e3dc9c39c8bce22ae4d4f5765a6f31e8482d61b12c7ec945636d3d7fb) to
[the others](https://testnet.bscscan.com/tx/0x8b4c74e9956e1552551f9b6c0e153f215997518123fe0ab041ef294f21ca60ed). If Zama's key network stays silent for a day, every bond goes back.
The group chooses the bond when it opens the cycle, and 0 switches it off.

**2. From BSC Testnet to BSC Mainnet.** Zama [plans mainnet for Q1 2027](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem).
The mainnet host addresses are in [Zama's registry](https://github.com/zama-ai/protocol-registry/blob/main/mainnet.json)
and in the `@fhevm/solidity` version we use. The constructor has a mainnet switch. The live contract was deployed with the
switch off. With it off, chain 56 is refused, and with it on, the constructor still checks the token: 18 decimals underneath,
6 decimals confidential, and a rate of exactly 1,000,000,000,000. Any other chain is always refused.
[Fork tests](contracts/test/fork/MainnetSwitch.fork.t.sol) read the real USDT and USDC on a local copy of BSC Mainnet. Nothing was sent to mainnet.

| Part | BSC Testnet (97), now | BSC Mainnet (56), 2027 |
| --- | --- | --- |
| Settlement token | cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78` | cUSDT or cUSDC. Not in Zama's registry for this chain on 24 Dec 2026, so there is no address to give yet |
| Token underneath | USDC mock `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, 6 decimals | USDT `0x55d398326f99059fF775485246999027B3197955` or USDC `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d`, both 18 decimals. The constructor checks the wrapper's rate |
| Zama ACL | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` | `0xf54F39596A0CADd7b6f3611053e710CC334f5bc9` |
| FHEVM executor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` | `0x2bD8708Aab9DE5D65f52E351893878e4D6a0db25` |
| KMS verifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` | `0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F` |
| Scritta | `0x5925ea24eeea5132418286bf679dc37d17738656` | Not deployed. The switch is ready, an audit comes first |

**3. Scale.** Eight companies with all 28 pairs [ran live on BSC Testnet](https://testnet.bscscan.com/tx/0xb8d6f47d665ae3b5d25cdc90ffe4d7c94d62fa1177ec998661dd31f5992880e7), netted in two `step()` batches of 20
([all transactions](docs/scale-run.json)). The run paused once, when our test wallet had no gas left, and the same cycle was continued.
The other rows are measured by [Limits.t.sol](contracts/test/Limits.t.sol) on Zama's local stack with the live
caps enforced (20,000,000 HCU per transaction, 5,000,000 depth). HCU is Zama's unit for encrypted work. A
transaction receipt does not contain it, so the HCU of the live row comes from the same batches in the local test.

| Companies, all pairs filing | Netting | Funding check | Settlement | Highest HCU in one transaction | Gas after filing |
| --- | --- | --- | --- | --- | --- |
| 4 companies, 6 pairs | 1 transaction, 2,910,921 gas | 342,117 gas | 1 transaction, 1,774,684 gas | 6,370,192 | 5,027,722 |
| **8 companies, 28 pairs, live on Chain 97** | 2 transactions, 8,558,122 gas | 505,592 gas | 2 transactions, 3,282,074 gas | 12,578,320 (local test) | 12,345,788 |
| 10 companies, 45 pairs | 3 transactions, 13,466,068 gas | 650,320 gas | 2 transactions, 4,199,826 gas | 12,960,000 | 18,316,214 |
| 20 companies, 190 pairs | 11 transactions, 49,383,614 gas | 1,162,461 gas | 4 transactions, 8,275,018 gas | 15,520,384 | 58,821,093 |

Filing costs each pair about 1.3 million gas more, both sides together. Past 20 companies a group splits into
several cycles.

**4. Security checklist.**

| Item | State |
| --- | --- |
| Unit, fuzz, permission and limit tests | Done: 78 local tests |
| Tests against the real cUSDCMock on a testnet fork | Done: 2 tests |
| Mainnet switch against the real 18-decimal USDT and USDC on a mainnet fork | Done: 2 tests, 82 tests in total (78 local + 4 fork) |
| Coverage by `forge coverage` | Done: 99.4% of lines and all branches in `ScrittaClearing`, all lines and 28 of 32 branches in `ScrittaNetting` |
| [Slither](https://github.com/crytic/slither) | Run: 55 notes, none from a high-impact detector. Its reentrancy notes point at calls into Zama's own contracts, the rest at deadlines, loops and ignored return values |
| Source verified | Done on Sourcify: [exact match of the creation code and the runtime code](https://repo.sourcify.dev/97/0x5925ea24eeea5132418286bf679dc37d17738656) |
| Contract size | 23,181 of 24,576 bytes, 1,395 left |
| Independent audit | Open, needed before any real money |
| Monitoring of Zama's relayer and KMS | [Runbook](docs/runbook.md) written: what to watch, how to spot a stall, how to leave without them. No alarm runs yet |

The [threat model](README.md#threat-model) is in the README.

## Pre-existing work

- All code in this repository was written for this hackathon, starting 24 Dec 2026. No code comes from an earlier project.
- Third-party packages: Zama's `@fhevm/solidity`, `@fhevm/forge` and `@zama-fhe/sdk`, plus `viem`, `forge-std`, `react`, `vite`, `marked`, Phosphor icons, and the Inter and Source Serif 4 fonts.
- Third-party contracts used on BSC Testnet: Zama's FHEVM stack and cUSDCMock.

## What we do not claim

- No mainnet deployment, no real funds and no external audit.
- cUSDCMock is a test token without value.
- We do not hide which companies take part. Confidentiality also relies on Zama's coprocessors and KMS nodes working as documented.
- One outside tester has used it so far, on one phone. See Outside Tester Verification above.

Our own scoring is in [docs/self-score.md](docs/self-score.md).
