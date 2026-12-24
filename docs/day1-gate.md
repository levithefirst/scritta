# Day-1 gate

Status: **NOT PASSED YET.** The live transactions wait for a funded testnet key. Nothing below is
claimed as a live result unless it says so.

| Check | Live on Chain 97 | Rehearsed |
| --- | --- | --- |
| (a) Dual-sign pair entries, fake debt and mismatch refused | PENDING | PASS on a local node |
| (b) FHE netting: 120,000 gross, 105,000 cancelled, 15,000 net | PENDING | PASS on a local node |
| (c) Confidential settlement in cUSDCMock | PENDING | PASS on a fork with the real cUSDCMock |
| (d) Each company decrypts only its own net | PENDING | PASS on a local node |

"Rehearsed" uses Zama's cleartext test stack, which checks permissions and proofs but does no real FHE.

## Live stack check (24 Dec 2026, no gas needed)

`node script/check-stack.mjs` against BSC Testnet:

| Check | Result | Seconds |
| --- | --- | --- |
| Chain ID is 97, bytecode at all 10 Zama addresses | PASS | 0.36 |
| Relayer encrypts, the live InputVerifier accepts the proof for its sender and refuses it for another | PASS | 11.43 |
| KMS public decryption with signatures, on a handle already public on-chain | PASS | 3.54 |

## HCU and gas

Live caps read from `HCULimit`: 20,000,000 HCU per transaction, 5,000,000 depth. The numbers below
come from `test/Limits.t.sol` on the local stack with those caps enforced. Gas is a local figure.

| Participants | Step | Worst HCU | Worst depth | Worst gas |
| --- | --- | --- | --- | --- |
| 4, all 6 pairs | netting, one transaction | 6,370,192 | 1,351,000 | 2,911,465 |
| 4 | settle, one transaction | 3,408,128 | 1,788,000 | 1,774,244 |
| 10, all 45 pairs | netting, 3 batches of 20 steps | 12,960,000 | 1,999,000 | 5,304,547 |
| 20, all 190 pairs | netting, 11 batches of 20 steps | 15,520,384 | 2,916,000 | 6,329,505 |
| 20, hub and ring | netting, 3 batches of 20 steps | 15,530,544 | 3,133,000 | 7,002,319 |
| 20 | funding check, one transaction | 3,455,000 | 274,000 | 1,158,830 |
| 10 or 20 | settle, batches of 5 | 4,260,160 | 2,154,000 | 2,167,730 |

## Findings

- `@fhevm/solidity` 0.13.4 has no BSC Testnet entry in `ZamaConfig`. Version 0.14.9 has one and is used here.
- `@zama-fhe/relayer-sdk` is no longer maintained since 6 Nov 2026. Its successor `@zama-fhe/sdk` has a `bscTestnet` preset and is used here.
- Zama's docs confirm that 0x84c5... is the Wrappers Registry and 0xF468... is the USDC mock.
- The 8 obligations fit in 6 pair entries. Each entry holds both directions, so BscScan shows neither the amounts nor who owes whom.
