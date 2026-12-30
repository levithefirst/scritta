# Scritta
"Public Settlement, Private Books". Settle circular debts without exposing who owed whom.
Live app: https://scritta.vercel.app | Demo video (1:51): https://youtu.be/_-EvT781iE8 | Judges page: https://scritta.vercel.app/judges
Built for the BNB Chain Privacy Hackathon, Zama: Confidential Onchain Finance track. Live on BSC Testnet (Chain 97).
## Judging Quick Start (about 2 minutes, no wallet needed)
1. Open the live app and click "Run the 4-company demo". SEE: 4 companies, 8 hidden obligations, 120,000 owed in total.
2. Watch the clearing step. SEE: 105,000 cancelled (87.5% saved) and only 15,000 settled net in confidential cUSDC.
3. Click "See what a competitor sees on BscScan" or open the BscScan links. SEE: only encrypted handles, 0 obligation amounts visible.
4. Click "Try a fake debt". SEE: the contract refuses an obligation the other side never confirmed.
5. Open /judges. SEE: Proof Line, Why Zama matrix, confidentiality matrix, gas and latency, the ScrittaNetting library.

**Status:** the contracts are live on BSC Testnet at [`0x5925...8656`](https://testnet.bscscan.com/address/0x5925ea24eeea5132418286bf679dc37d17738656) and passed the
[Day-1 gate](docs/day1-gate.md). The web app is live at [scritta.vercel.app](https://scritta.vercel.app).

**Public links:** [source code](https://github.com/levithefirst/scritta), [verified contract on Sourcify, exact creation and runtime match](https://repo.sourcify.dev/97/0x5925ea24eeea5132418286bf679dc37d17738656), [HackQuest project](https://www.hackquest.io/projects/Scritta), [launch post on X](https://x.com/levithefirst/status/2137157022785081766), [demo video](https://youtu.be/_-EvT781iE8).

**Attack it yourself:** [Try a fake debt](https://scritta.vercel.app/#fake-debt) asks the live contract to accept a debt the other side never confirmed. It refuses.
More attacks and their answers are in the [threat model](#threat-model).

**Pre-existing work: none of our own.** All code was written for this hackathon, starting 24 Dec 2026. [Packages and contracts we build on](#pre-existing-work).

**Proof Line:** 4 companies enter 8 encrypted obligations totaling 120,000 cUSDC on BSC Testnet; FHE
cancels 105,000 cUSDC in circular debt (87.5% saved) and settles 15,000 cUSDC net with 0 bilateral
amounts leaked on BscScan. [Netting](https://testnet.bscscan.com/tx/0xb597ce24f7be03a70ad159813f595b2dd8e2b001251fab2ee17e9f98e424babd), [settlement](https://testnet.bscscan.com/tx/0x1fe73eb139d685a607bc582eecf19331a0d2a35a0309ed2b2b4ed5e0e6c6cca9),
[receipt](https://testnet.bscscan.com/tx/0x86a93b292df01e8ab848fe6c7d0946219a29dced9ec940dd914f86424ce79907), [refused fake debt](https://testnet.bscscan.com/tx/0xc288701dbd6580d0bbd0184b83aeb03f073044ed4b6dcb1ec0cd07ac06f2710c).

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

## Screenshots

Real pages, with the numbers from the live contract. The notes were added afterwards.

![Start page with the clearing receipt](docs/screenshots/demo.png)

![What a competitor sees on BscScan](docs/screenshots/competitor.png)

![A fake debt is refused](docs/screenshots/fake-debt.png)

![The workspace of a real cycle](docs/screenshots/workspace.png)

## What it does

Businesses, DAOs and trading desks often owe each other in a loop. Each keeps cash ready for debts
that mostly cancel out. On a public chain, fixing that means showing everyone your suppliers and amounts.

With Scritta, each pair of companies records what they owe each other as encrypted amounts, and both
sides must agree. The contract adds up everyone's position while the numbers stay encrypted, cancels
the circular debt, and moves only the small leftover in confidential cUSDC.

The demo case: 4 companies, 8 obligations, 120,000 cUSDC owed in total. 105,000 cancels (87.5%) and 15,000 settles.

## ScrittaNetting, the reusable part

[`ScrittaNetting.sol`](contracts/src/ScrittaNetting.sol) is a Solidity library for confidential
multilateral clearing between up to 20 parties. Import it into any contract that needs circular debt
netting on encrypted books:

```solidity
using ScrittaNetting for ScrittaNetting.Book;
ScrittaNetting.Book private book;

book.addParticipant(company);
uint256 id = book.propose(msg.sender, counterparty, iOwe, theyOwe); // euint64, both directions
book.confirm(id, msg.sender, iOwe, theyOwe);                        // the other side, its own numbers
book.resolveMatches(ids, results, kmsProof);                        // refuses every mismatch
book.close();
book.step(20);                                                      // repeat until book.netted
// book.netPayables[i] and book.netReceivables[i] are now encrypted nets, readable by party i
```

[`ScrittaClearing.sol`](contracts/src/ScrittaClearing.sol) builds full cycles on it: joining, deadlines,
deposits, all-or-nothing settlement in cUSDC, a participation bond, a scoped auditor view, a one-bit proof that a net
stayed under a limit, and a timeout exit that needs no operator.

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

## Verify a cycle yourself

```sh
pnpm run setup
pnpm verify-cycle 1
```

Cycle 1 is the recorded demo, and cycle 6 was played through the page by our browser test. Needs no wallet. It reads BSC Testnet, checks that no private handle is publicly decryptable, matches
the `PublicDecryptionVerified` events against the stored totals, asks Zama's relayer to decrypt the
totals again, and has the on-chain KMSVerifier check the fresh signatures. It prints `VERIFY OK`, or
prints `VERIFY FAILED` and exits with code 1 if any check fails.

## Run it from zero

Needs Node 22, pnpm and [Foundry](https://getfoundry.sh).

```sh
pnpm run setup                       # installs the contract dependencies
pnpm test                            # unit, permission and limit tests on Zama's local FHEVM stack
pnpm check-stack                     # live relayer, InputVerifier and KMS check, no key needed
cd contracts && SCRITTA_FORK=1 forge test --match-path "test/fork/*"   # real tokens on a testnet and a mainnet fork
```

Live scenario: copy `.env.example` to `.env.testnet`, add a funded throwaway BSC Testnet key, then

```sh
cd contracts && forge build && node script/live-gate.mjs
```

It deploys, plays the demo cycle and writes `docs/live-gate.json`. `node script/exit-proofs.mjs` then plays the refused, the
expired and the bonded refused cycle, `node script/open-fake-debt.mjs` opens the standing fake debt, and `node script/scale-run.mjs` runs eight companies. To rehearse without funds:

```sh
cd contracts && anvil &
SCRITTA_PREPARE_ANVIL=1 forge test --match-contract PrepareAnvil
node script/live-gate.mjs --local
node script/exit-proofs.mjs --local
```

Behind an HTTPS proxy, prefix node and pnpm commands with `NODE_USE_ENV_PROXY=1`.

## The web app

```sh
pnpm run setup:web
pnpm web                             # builds and serves http://localhost:4173
```

- `/` runs the demo, a 4-company calculator, the receipt downloads, the competitor view and the fake debt check without a wallet.
- `/app` is the workspace for a real cycle: join with a bond, file, zero-pad, confirm, net, deposit, settle, prove a limit to an auditor, or exit. The opener can seal the totals. A step that is under way survives a reload. Testing
  alone, your wallet can create practice companies whose keys stay in your browser.
- `/?cycle=1#receipt` opens the live receipt of one cycle. "Copy receipt link" on the receipt copies that address. Cycles 1, 6 and 7 have a public receipt.
- `/judges` renders [JUDGES.md](JUDGES.md).

It is a static site plus one small function without secrets, `web/api/rpc.ts`, which passes reads and signed transactions
on to public BSC Testnet nodes. `pnpm web` runs it too. Hosts must send the headers in `web/vercel.json`:
two let the browser encrypt with several threads, the others are a content security policy and its helpers.
`pnpm web` sends the same ones.

`web/e2e/workspace.cjs` plays a whole live cycle through the page. It needs Playwright and a funded testnet key. `web/e2e/sandbox.cjs` checks the calculator on the home page and needs only Playwright.
`web/e2e/receipt-link.cjs` checks the receipt links and the seal toggle, without sending a transaction.
`node web/e2e/rpc.mjs` checks the function against made-up nodes.

## Threat model

| Threat | Answer |
| --- | --- |
| A company invents a debt | It cannot confirm its own claim, and an unconfirmed entry never counts |
| The two sides state different numbers | One encrypted comparison covers both directions. A mismatch is worth zero and is refused |
| Someone forges a decryption result | Every opened bit and total needs KMS signatures, checked on-chain |
| Huge amounts wrap an encrypted sum | Each amount is capped at 2^55 units inside the encrypted check |
| A net debtor is short of funds | One encrypted check covers everyone. If it fails, the whole cycle is refused and all deposits can be withdrawn. Who was short stays secret, unless the group chose a bond |
| The operator closes early to shut someone out | It cannot. Books close early only when every invited company is ready, otherwise after the deadline |
| The operator disappears or stalls | After each deadline anyone can move the cycle on. After the exit time each company takes back its own deposit, without operator, relayer or KMS. [Done live](https://testnet.bscscan.com/tx/0xd52968541afbffc6aa8e492520c3ecea44765c8aa566a0395081126ae236d481) |
| Two of 4 companies pool their numbers | With public totals they can work out what the other two owe each other. Open the cycle with "Seal the three totals" on (`revealTotals = false`) |
| Pair-slot griefing: a company files junk for a pair, so the real entry has no slot | The other side rejects it in one transaction and files its own. One company can file at most 64 times per cycle. A stubborn griefer can still waste time. The bond does not punish that, but invitations do: leave the griefer out of the next cycle |
| Wrap-boundary trace: a public wrap of 5,000 right before a deposit shows the net | The contract cannot prevent this. The workspace warns about it. Use a cUSDC balance that was wrapped earlier and is larger |
| An auditor view leaks or is no longer wanted | It covers one net in one cycle and cannot be taken back. Use a threshold proof by default. If the exact number is needed, grant it to an address used only for that audit |
| The operator rushes the funding check so that someone loses its bond | In a bonded cycle, only deposits made after the nets were known count for an early check. Otherwise the check waits for the deadline |
| Zama's key network goes silent after a refusal | After one day every bond goes back, and deposits never depended on it |
| An underfunded member blocks a cycle | In a cycle with a bond, the short company loses its bond to the others. Without one, a refused cycle costs the others gas and time |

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

## Pre-existing work

- All code in this repository was written for this hackathon, starting 24 Dec 2026. No code comes from an earlier project.
- Third-party packages: Zama's `@fhevm/solidity`, `@fhevm/forge` and `@zama-fhe/sdk`, plus `viem`, `forge-std`, `react`, `vite`, `marked`, Phosphor icons, and the Inter and Source Serif 4 fonts.
- Third-party contracts used on BSC Testnet: Zama's FHEVM stack and cUSDCMock.

## What we do not claim

- No mainnet deployment, no real funds and no external audit.
- cUSDCMock is a test token without value.
- We do not hide which companies take part. Confidentiality also relies on Zama's coprocessors and KMS nodes working as documented.
- One outside tester has used it so far, on one phone. See [Outside Tester Verification](#outside-tester-verification).

## License

MIT
