# Scritta
Settle what you owe each other without showing who owed whom.
Live app: https://scritta.vercel.app | Demo video (up to 3 min): not recorded yet | Judges page: https://scritta.vercel.app/judges
Built for the BNB Chain Privacy Hackathon, Zama: Confidential Onchain Finance track. Live on BSC Testnet (Chain 97).
## Judging Quick Start (about 2 minutes, no wallet needed)
1. Open the live app and click "Run the 4-company demo". SEE: 4 companies, 8 hidden obligations, 120,000 owed in total.
2. Watch the clearing step. SEE: 105,000 cancelled (87.5% saved) and only 15,000 settled net in confidential cUSDC.
3. Click "Inspect as competitor" or open the BscScan links. SEE: only encrypted handles, 0 obligation amounts visible.
4. Click "Try a fake debt". SEE: the contract refuses an obligation the other side never confirmed.
5. Open /judges. SEE: Proof Line, Why Zama matrix, confidentiality matrix, gas and latency, the ScrittaNetting library.

**Status:** the contracts are live on BSC Testnet at [`0xb325...1c6f`](https://testnet.bscscan.com/address/0xb3255465e4a4fdb13e2eed8fdd087a4850a51c6f) and passed the
[Day-1 gate](docs/day1-gate.md). The web app is live at [scritta.vercel.app](https://scritta.vercel.app).

**Proof Line:** 4 companies enter 8 encrypted obligations totaling 120,000 cUSDC on BSC Testnet; FHE
cancels 105,000 cUSDC in circular debt (87.5% saved) and settles 15,000 cUSDC net with 0 bilateral
amounts leaked on BscScan. [Netting](https://testnet.bscscan.com/tx/0xaf8bbe7d4995248d87cec6c56d08bda31ce126aa5cfaa0dc43ada5e628953b7e), [settlement](https://testnet.bscscan.com/tx/0x1268ca5967f1753d837ceba772ea3011ba3996ffe5026ae514f933b29463c9a3),
[receipt](https://testnet.bscscan.com/tx/0xea4fe398fe874650295171269779e2c0b6b419a24d62b0f852bf6569c272aa5b), [refused fake debt](https://testnet.bscscan.com/tx/0xd284410b2d36818ed6e649334d56fc454a526c708868159de9d709e5576e4d2d).

![The 4-company demo](docs/screenshots/demo.png)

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
deposits, all-or-nothing settlement in cUSDC, and a timeout exit that needs no operator.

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

It writes `docs/live-gate.json`. To rehearse it without funds:

```sh
cd contracts && anvil &
SCRITTA_PREPARE_ANVIL=1 forge test --match-contract PrepareAnvil
node script/live-gate.mjs --local
```

Behind an HTTPS proxy, prefix node and pnpm commands with `NODE_USE_ENV_PROXY=1`.

## The web app

```sh
pnpm run setup:web
pnpm web                             # builds and serves http://localhost:4173
```

- `/` runs the demo, the competitor view and the fake debt check without a wallet.
- `/app` is the workspace for a real cycle: join, file, confirm, net, deposit, settle, or exit. Testing
  alone, your wallet can create practice companies whose keys stay in your browser.
- `/judges` renders [JUDGES.md](JUDGES.md).

It is a static site with no server and no secret in it. Hosts must send the two headers in
`web/public/_headers`, which let the browser encrypt with several threads.

`web/e2e/workspace.cjs` plays a whole live cycle through the page. It needs Playwright and a funded testnet key.

## Threat model

| Threat | Answer |
| --- | --- |
| A company invents a debt | It cannot confirm its own claim, and an unconfirmed entry never counts |
| The two sides state different numbers | One encrypted comparison covers both directions. A mismatch is worth zero and is refused |
| Someone forges a decryption result | Every opened bit and total needs KMS signatures, checked on-chain |
| Huge amounts wrap an encrypted sum | Each amount is capped at 2^55 units inside the encrypted check |
| A net debtor is short of funds | One encrypted check covers everyone. If it fails, the whole cycle is refused and all deposits can be withdrawn. Nobody learns who was short |
| The operator disappears or stalls | After each deadline anyone can move the cycle on. After the exit time each company takes back its own deposit, without operator, relayer or KMS |
| An underfunded member blocks a cycle | Accepted for now. Cycles are invite-only, and a refused cycle costs only gas and time |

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
