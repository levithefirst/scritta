# Scritta
"Public Settlement, Private Books". Settle what you owe each other without showing who owed whom.
Live app: https://scritta.vercel.app | Demo video (up to 3 min): not recorded yet | Judges page: https://scritta.vercel.app/judges
Built for the BNB Chain Privacy Hackathon, Zama: Confidential Onchain Finance track. Live on BSC Testnet (Chain 97).
## Judging Quick Start (about 2 minutes, no wallet needed)
1. Open the live app and click "Run the 4-company demo". SEE: 4 companies, 8 hidden obligations, 120,000 owed in total.
2. Watch the clearing step. SEE: 105,000 cancelled (87.5% saved) and only 15,000 settled net in confidential cUSDC.
3. Click "See what a competitor sees on BscScan" or open the BscScan links. SEE: only encrypted handles, 0 obligation amounts visible.
4. Click "Try a fake debt". SEE: the contract refuses an obligation the other side never confirmed.
5. Open /judges. SEE: Proof Line, Why Zama matrix, confidentiality matrix, gas and latency, the ScrittaNetting library.

**Status:** the contracts are live on BSC Testnet at [`0xab99...a8b4`](https://testnet.bscscan.com/address/0xab99de2fd60394d339bb42d9df7c14b9da07a8b4) and passed the
[Day-1 gate](docs/day1-gate.md). The web app is live at [scritta.vercel.app](https://scritta.vercel.app).

**Proof Line:** 4 companies enter 8 encrypted obligations totaling 120,000 cUSDC on BSC Testnet; FHE
cancels 105,000 cUSDC in circular debt (87.5% saved) and settles 15,000 cUSDC net with 0 bilateral
amounts leaked on BscScan. [Netting](https://testnet.bscscan.com/tx/0x767a9818776c30480d9f825642315b77645863630ad4ebc8f9ca824705cff246), [settlement](https://testnet.bscscan.com/tx/0xa3532de35547a387be642cc958b252854e08ecd8c951003686b95893318ae755),
[receipt](https://testnet.bscscan.com/tx/0x2d3bed14a2af15c2867f3a3978601b3dd1118fd00c423cbd789cfc4f8e6be8b0), [refused fake debt](https://testnet.bscscan.com/tx/0x541b88fffaa5ff87cc8be28eaab1f7b582a12274f70a0722c22f748ff8693242).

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
deposits, all-or-nothing settlement in cUSDC, a scoped auditor view, and a timeout exit that needs no operator.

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

## Verify a cycle yourself

```sh
pnpm run setup
pnpm verify-cycle 1
```

Cycle 1 is the recorded live run. Needs no wallet. It reads BSC Testnet, checks that no private handle is publicly decryptable, matches
the `PublicDecryptionVerified` events against the stored totals, asks Zama's relayer to decrypt the
totals again, and has the on-chain KMSVerifier check the fresh signatures. It prints `VERIFY OK`, or
prints `VERIFY FAILED` and exits with code 1 if any check fails.

## Run it from zero

Needs Node 22, pnpm and [Foundry](https://getfoundry.sh).

```sh
pnpm run setup                       # installs the contract dependencies
pnpm test                            # unit, permission and limit tests on Zama's local FHEVM stack
pnpm check-stack                     # live relayer, InputVerifier and KMS check, no key needed
cd contracts && SCRITTA_FORK=1 forge test --match-contract LiveTokenForkTest   # real cUSDCMock on a fork
```

Live scenario: copy `.env.example` to `.env.testnet`, add a funded throwaway BSC Testnet key, then

```sh
cd contracts && forge build && node script/live-gate.mjs
```

It deploys, plays the demo cycle and writes `docs/live-gate.json`. `node script/exit-proofs.mjs` then plays the refused
and the expired cycle, and `node script/open-fake-debt.mjs` opens the standing fake debt. To rehearse without funds:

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

- `/` runs the demo, the competitor view and the fake debt check without a wallet.
- `/app` is the workspace for a real cycle: join, file, zero-pad, confirm, net, grant an auditor, deposit, settle, or exit. A step that is under way survives a reload. Testing
  alone, your wallet can create practice companies whose keys stay in your browser.
- `/judges` renders [JUDGES.md](JUDGES.md).

It is a static site with no server and no secret in it. Hosts must send the headers in `web/vercel.json`:
two let the browser encrypt with several threads, the others are a content security policy and its helpers.
`pnpm web` sends the same ones.

`web/e2e/workspace.cjs` plays a whole live cycle through the page. It needs Playwright and a funded testnet key.

## Threat model

| Threat | Answer |
| --- | --- |
| A company invents a debt | It cannot confirm its own claim, and an unconfirmed entry never counts |
| The two sides state different numbers | One encrypted comparison covers both directions. A mismatch is worth zero and is refused |
| Someone forges a decryption result | Every opened bit and total needs KMS signatures, checked on-chain |
| Huge amounts wrap an encrypted sum | Each amount is capped at 2^55 units inside the encrypted check |
| A net debtor is short of funds | One encrypted check covers everyone. If it fails, the whole cycle is refused and all deposits can be withdrawn. Nobody learns who was short |
| The operator closes early to shut someone out | It cannot. Books close early only when every invited company is ready, otherwise after the deadline |
| The operator disappears or stalls | After each deadline anyone can move the cycle on. After the exit time each company takes back its own deposit, without operator, relayer or KMS. [Done live](https://testnet.bscscan.com/tx/0xff666f490750e96e72046624076bd479b1ed0e225cc1637cfe5004b15e2e0f14) |
| Two of 4 companies pool their numbers | With public totals they can work out what the other two owe each other. Open the cycle with `revealTotals` off |
| Pair-slot griefing: a company files junk for a pair, so the real entry has no slot | The other side rejects it in one transaction and files its own. One company can file at most 64 times per cycle. A stubborn griefer can still waste time, which the bond above would price |
| Wrap-boundary trace: a public wrap of 5,000 right before a deposit shows the net | The contract cannot prevent this. The workspace warns about it. Use a cUSDC balance that was wrapped earlier and is larger |
| An auditor view leaks or is no longer wanted | It covers one net in one cycle and cannot be taken back. Grant it to an address used only for that audit |
| An underfunded member blocks a cycle | Accepted for now. Cycles are invite-only, and a refused cycle costs only gas and time. The bond above would price this too |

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

## Pre-existing work

- All code in this repository was written for this hackathon, starting 24 Dec 2026. No code comes from an earlier project.
- Third-party packages: Zama's `@fhevm/solidity`, `@fhevm/forge` and `@zama-fhe/sdk`, plus `viem`, `forge-std`, `react`, `vite`, `marked`, Phosphor icons, and the Inter and Source Serif 4 fonts.
- Third-party contracts used on BSC Testnet: Zama's FHEVM stack and cUSDCMock.

## What we do not claim

- No mainnet deployment, no real funds and no external audit.
- cUSDCMock is a test token without value.
- We do not hide which companies take part. Confidentiality also relies on Zama's coprocessors and KMS nodes working as documented.
- No outside tester has used it yet.

## License

MIT
