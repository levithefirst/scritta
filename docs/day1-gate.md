# Day-1 gate

Status: **NOT PASSED YET.** The live transactions wait for a funded testnet key. Nothing below is
claimed as a live result unless it says so.

| Check | Live on Chain 97 | Rehearsed |
| --- | --- | --- |
| (a) Dual-sign obligations, fake claim and mismatch refused | PENDING | PASS on a local node |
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
| 4 | netting, one transaction | 4,426,192 | 1,351,000 | 2,209,510 |
| 4 | settle, one transaction | 3,408,128 | 1,788,000 | 1,774,244 |
| 10 | netting, batches of 20 steps | 7,394,256 | 1,837,000 | 3,238,205 |
| 20 | netting, batches of 20 steps | 16,434,576 | 3,295,000 | 7,023,214 |
| 20 | funding check, one transaction | 3,455,000 | 274,000 | 1,158,830 |
| 10 or 20 | settle, batches of 5 | 4,260,160 | 2,154,000 | 2,167,213 |

## Findings

- `@fhevm/solidity` 0.13.4 has no BSC Testnet entry in `ZamaConfig`. Version 0.14.9 has one and is used here.
- `@zama-fhe/relayer-sdk` is no longer maintained since 6 Nov 2026. Its successor `@zama-fhe/sdk` has a `bscTestnet` preset and is used here.
- Zama's docs confirm that 0x84c5... is the Wrappers Registry and 0xF468... is the USDC mock.
