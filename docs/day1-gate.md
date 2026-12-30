# Day-1 gate

Status: **PASSED** live on BSC Testnet (Chain 97), 26 Dec 2026, 00:10 UTC.

Contract [`0x5925...8656`](https://testnet.bscscan.com/address/0x5925ea24eeea5132418286bf679dc37d17738656), cycle 1. One script run played all four companies from throwaway testnet keys.

| Check | Result | Evidence |
| --- | --- | --- |
| (a) Both sides must confirm | PASS | 6 pair entries (8 obligations) confirmed. A fake debt of 50,000: [self-confirmation reverted](https://testnet.bscscan.com/tx/0xc288701dbd6580d0bbd0184b83aeb03f073044ed4b6dcb1ec0cd07ac06f2710c), [B rejected it](https://testnet.bscscan.com/tx/0xdb39d205129443b41cae754f8d322072815a91932968e38e9c164136e570b5de). A different amount: [mismatch refused on a KMS proof](https://testnet.bscscan.com/tx/0x52c0a4f518fe7430595844c064c6da0eb5261347f42c621d327e5d77038aaea1) |
| (b) Netting on encrypted books | PASS | [One netting transaction](https://testnet.bscscan.com/tx/0xb597ce24f7be03a70ad159813f595b2dd8e2b001251fab2ee17e9f98e424babd), then [totals with KMS proof](https://testnet.bscscan.com/tx/0x86a93b292df01e8ab848fe6c7d0946219a29dced9ec940dd914f86424ce79907): 120,000 gross, 105,000 cancelled (87.5%), 15,000 net |
| (c) Confidential settlement in cUSDCMock | PASS | [One settlement transaction](https://testnet.bscscan.com/tx/0x1fe73eb139d685a607bc582eecf19331a0d2a35a0309ed2b2b4ed5e0e6c6cca9). C received 15,000, A paid 5,000, B paid 10,000, D moved 0 |
| (d) Each company reads only its own net | PASS | 4 of 4 decrypted their own net. A asking for C's net was refused by the SDK's permission check with `NotEntitledError` (off-chain, so no transaction) |
| Nobody closes early | PASS | [The operator's early close reverted](https://testnet.bscscan.com/tx/0x34bf921a9e373c79af3637b661105effef8d47c1c0c2297261f5f91708903fdc) with `TooEarly`. Submissions closed once all four companies had signalled ready |
| Auditor view | PASS | [A granted an auditor its own net](https://testnet.bscscan.com/tx/0xbe980beaf24fe60c0307e2db8ca391eaa966a61ee539a8fc1b452c9ee6fdac43). The auditor read 5,000 payable and was refused C's net, A's gross payables and the A-B entry |
| Participation bond | PASS | All four companies posted 0.0001 tBNB when they [joined](https://testnet.bscscan.com/tx/0x598c0455bb5a7387610ec99e4c426f20d262a437be2a6ec868f99c21d4278c22) and [got it back](https://testnet.bscscan.com/tx/0x1578bf4e29f5b352f72650ffe99f857fbfd2d31cbd19d616435941d2e802fbaa) after settlement |
| Threshold proof | PASS | [B asked for a proof that its net payable was at most 12,000](https://testnet.bscscan.com/tx/0x37141d360c8e4cd6ac984d023149d5b26830d3ef892ac904f32a60046c9b9e41), and [one bit was recorded with a KMS proof](https://testnet.bscscan.com/tx/0x0008c7f504ff6a3c639b03013a7d2ce906b7c8919b39bdedd2ee5015f2a23856). Opening the net itself was refused |
| Amounts visible on BscScan | PASS | 0 obligation amounts in 54 of 55 transactions, in calldata and logs. The one left out is the receipt, which publishes the 3 totals on purpose |

Checked again after the run: `pnpm verify-cycle 1` printed `VERIFY OK`, and a second RPC provider
returned the same status and gas for all 55 transactions. Raw record: [live-gate.json](live-gate.json).

**Why the start page says 44.** "See what a competitor sees on BscScan" repeats this scan in the browser, but only on the 44 transactions that clear debts.
It leaves out the receipt and 10 setup and operator transactions: the deployment, 4 gas top-ups, 4 token permissions and the operator's refused early close.
Those 10 are part of the 54 above. Both scans find 0 obligation amounts.

## Latency and cost

| Step | Measured |
| --- | --- |
| Encrypt one company's inputs, with proof | 19.4 to 21.4 s |
| A company decrypts its own net | 15.2 to 16.2 s |
| A company decrypts its token balance | 14.3 to 19.3 s |
| Public decryption with KMS proof | 2.5 to 15.1 s |
| Whole run | 178 s, 26,807,533 gas, 0.0023 tBNB at 0.1 gwei |

These times are from a server. A browser on a slow connection will take longer.

## Every transaction

| # | Transaction | Status | Gas | Seconds |
| --- | --- | --- | --- | --- |
| 1 | [deploy ScrittaClearing](https://testnet.bscscan.com/tx/0x43b6036fa87fe61c0bbcb11a16e006c4db988a5f5fea8356a8e593a041d9f933) | success | 5,154,781 | 2.1 |
| 2 | [gas for D](https://testnet.bscscan.com/tx/0x36ff4af6fe730873c8f9c3f7046cd8b23466e3f97f3a1e0b710ad616425bd8f0) | success | 21,000 | 1.69 |
| 3 | [gas for B](https://testnet.bscscan.com/tx/0x33b6b712fffc594e8f194147d4b0b50e850f00c2fd984e4a568af5146c9c8c4f) | success | 21,000 | 2.08 |
| 4 | [gas for A](https://testnet.bscscan.com/tx/0x6e864100a627e70a082c3dd4e853438a23b4c7d57724c84b33f3863931e43920) | success | 21,000 | 2.09 |
| 5 | [gas for C](https://testnet.bscscan.com/tx/0xd4a37ae61a9255fb6dac9efdcc9e00ea0cc4da16788cc7b6fc68f76f0cc65b89) | success | 21,000 | 1.87 |
| 6 | [A sets clearing as token operator](https://testnet.bscscan.com/tx/0xac3c0d80b5268df1920e4ed2067ce35b51efb96ce8faea8379eacf10d2bbce3a) | success | 51,210 | 1.86 |
| 7 | [B sets clearing as token operator](https://testnet.bscscan.com/tx/0x4287d963bf15a3703aac73b4dae67181da38b885e26b61cab91ea750ac55d856) | success | 51,210 | 1.96 |
| 8 | [C sets clearing as token operator](https://testnet.bscscan.com/tx/0xb2941783ef17110946664769266898446ae86cedd4ed16b4df389eef241f6b7c) | success | 51,210 | 1.97 |
| 9 | [D sets clearing as token operator](https://testnet.bscscan.com/tx/0xcc3a67721db848bf04743663004de3340799bf881e890ac166b55c41bc9b0e09) | success | 51,210 | 1.87 |
| 10 | [open cycle](https://testnet.bscscan.com/tx/0x2ba8a43e8cd09870543854bf56c893665d94780252b0caa7d5ce0fda6627b18e) | success | 211,253 | 1.11 |
| 11 | [D joins](https://testnet.bscscan.com/tx/0x9a6b8f3e94ebece8a201bd7a5ad1666d411649f9a58b259c94c6e856a461b40e) | success | 123,008 | 1.92 |
| 12 | [A joins](https://testnet.bscscan.com/tx/0x34a9fb545ce0e3d3d602cf4b7446e99684e3e516f7f854d68051d925be7ace9b) | success | 105,908 | 1.92 |
| 13 | [B joins](https://testnet.bscscan.com/tx/0x598c0455bb5a7387610ec99e4c426f20d262a437be2a6ec868f99c21d4278c22) | success | 105,908 | 1.92 |
| 14 | [C joins](https://testnet.bscscan.com/tx/0xcafc2088d8d1c0a4c874dcd58616bf8a9278b2142f530c11e8a73f8218150eb0) | success | 105,908 | 1.9 |
| 15 | [C files its pair with D](https://testnet.bscscan.com/tx/0x61cd2350cc9e2cf064405ac73c0f89b5b15cc020e2edb32a05cc1b718e4d66d5) | success | 598,757 | 1.12 |
| 16 | [A files a fake debt of B](https://testnet.bscscan.com/tx/0x213e260380b65d15a13b346221c3ad97d0dd353edb331428756da19269b61906) | success | 585,008 | 1.39 |
| 17 | [A tries to confirm its own claim](https://testnet.bscscan.com/tx/0xc288701dbd6580d0bbd0184b83aeb03f073044ed4b6dcb1ec0cd07ac06f2710c) | reverted | 281,786 | 1.91 |
| 18 | [D answers with a different amount](https://testnet.bscscan.com/tx/0xb9f136ad8fc7b672b4b8d5c1bdf501c853ce2f90703418f671895a2e432927aa) | success | 750,211 | 1.94 |
| 19 | [B rejects the fake debt](https://testnet.bscscan.com/tx/0xdb39d205129443b41cae754f8d322072815a91932968e38e9c164136e570b5de) | success | 73,299 | 1.11 |
| 20 | [open the disputed match bit with KMS proof](https://testnet.bscscan.com/tx/0x52c0a4f518fe7430595844c064c6da0eb5261347f42c621d327e5d77038aaea1) | success | 394,858 | 1.34 |
| 21 | [A files its pair with B](https://testnet.bscscan.com/tx/0xb0b662d9d036364b2d280ae4005ebe647c346c821bfcdfee02a8b4e949a220f8) | success | 567,896 | 1.1 |
| 22 | [C files its pair with D](https://testnet.bscscan.com/tx/0x95ab13c8d238441ca35020d5c08a8ffc9c6c77f5da39e3e33590ce020dc241df) | success | 445,157 | 1.66 |
| 23 | [B files its pair with C](https://testnet.bscscan.com/tx/0xcff21fd6adfa94e3740c829f6f1d1acf7a04e4bf8e2914edd9463932b0e48b5d) | success | 581,625 | 1.9 |
| 24 | [D files its pair with A](https://testnet.bscscan.com/tx/0x5ffa8cd6a1d27ac86ec3168dbfb5e908501c07b51825bda70eac79e39d446e89) | success | 585,008 | 1.64 |
| 25 | [A files its pair with C](https://testnet.bscscan.com/tx/0xd5b4437afc465a45a6f72e0e33beb918d7e4573d82a309cffb9c31aa588e6a48) | success | 567,908 | 1.66 |
| 26 | [B files its pair with D](https://testnet.bscscan.com/tx/0x6c13235ed6ac81fe69468fe4f25fe05f4533da47b57c750b5a26871acd46aec3) | success | 564,545 | 1.66 |
| 27 | [C confirms its pair with A](https://testnet.bscscan.com/tx/0xaf8e1c61eb3224171f5171b315cd6e77f7ca807e6266cce1b6e361747b2a9110) | success | 746,989 | 1.91 |
| 28 | [D confirms its pair with B](https://testnet.bscscan.com/tx/0x2fc544827288d624d1bbf7b2ae47ae9aca036454d6df606f76cddd042bf8a0ee) | success | 750,219 | 1.91 |
| 29 | [B confirms its pair with A](https://testnet.bscscan.com/tx/0x98fdb6f9f75cc2514bc4a3fd0eabf19dd9966bf60aaea8e5d45efd35f47f5f27) | success | 746,969 | 1.92 |
| 30 | [A confirms its pair with D](https://testnet.bscscan.com/tx/0x7882c0c1811b18f5d1c2c825f7bd07d01a7bb4599aeabd7e77522d22c11523bf) | success | 750,360 | 1.92 |
| 31 | [D confirms its pair with C](https://testnet.bscscan.com/tx/0x008d6371842efdbadd5a589b65c3fd9df7b63cdc6253ae06a64a149716d60ff8) | success | 750,211 | 1.92 |
| 32 | [C confirms its pair with B](https://testnet.bscscan.com/tx/0xf6dfdcdfd54cb0d8cf6b9ddaf3ea0c1a875a1fc3cba06e9b70db5ccc5bec0784) | success | 746,977 | 1.93 |
| 33 | [open 6 match bits with KMS proof](https://testnet.bscscan.com/tx/0xd6d20b5f5a0501479700a3ae2879ed390ab90578e00df3a54a43d59c58bfc8c4) | success | 457,333 | 2.18 |
| 34 | [operator tries to close early](https://testnet.bscscan.com/tx/0x34bf921a9e373c79af3637b661105effef8d47c1c0c2297261f5f91708903fdc) | reverted | 26,445 | 1.08 |
| 35 | [C signals ready](https://testnet.bscscan.com/tx/0x5757c249925e7c5b88ec00515f87e88f07ad1f84b8d12173572257cab475fe14) | success | 55,847 | 1.78 |
| 36 | [B signals ready](https://testnet.bscscan.com/tx/0xc3d80cc23f975c9b9da4530f17988a81e4208627e7a2eaf73a4d0299bb94a3f7) | success | 55,847 | 1.9 |
| 37 | [A signals ready](https://testnet.bscscan.com/tx/0xb10abbfd923b9fda812160fd6be4f8a77aff04c9e4c8dc48013a08183d3867fd) | success | 55,847 | 1.9 |
| 38 | [D signals ready](https://testnet.bscscan.com/tx/0xafe07cbde0df9a31364f19500fefc9190b285da690a9a48f033564c74acb901a) | success | 55,847 | 1.66 |
| 39 | [close submissions](https://testnet.bscscan.com/tx/0x212d461b1d02c2f319333b90aaff21decd4493f197b75c1a4627e258696454bc) | success | 37,819 | 1.09 |
| 40 | [netting batch of 100](https://testnet.bscscan.com/tx/0xb597ce24f7be03a70ad159813f595b2dd8e2b001251fab2ee17e9f98e424babd) | success | 2,761,628 | 1.96 |
| 41 | [A grants an auditor view of its own net](https://testnet.bscscan.com/tx/0xbe980beaf24fe60c0307e2db8ca391eaa966a61ee539a8fc1b452c9ee6fdac43) | success | 115,475 | 1.91 |
| 42 | [B deposits an encrypted amount](https://testnet.bscscan.com/tx/0x74d392be5a36bb120909aa179928fef0a8ed78d9b3a783d6e756e479cb966ebc) | success | 719,989 | 1.94 |
| 43 | [C deposits an encrypted amount](https://testnet.bscscan.com/tx/0x45187b8ef8388b6dc5318ee3dc7c7d1cc0f04f206dd573cbcd45d2d5f6d07547) | success | 720,001 | 1.93 |
| 44 | [A deposits an encrypted amount](https://testnet.bscscan.com/tx/0x9bdff0dbbfea344c12471836d6c2c10d6294c1388d30db902747efd78c6ed213) | success | 725,870 | 1.94 |
| 45 | [D deposits an encrypted amount](https://testnet.bscscan.com/tx/0x4863fdedaa3f6dceeb26a919e2781c803766e54b3d3535486ea938888a9b27e8) | success | 722,365 | 1.94 |
| 46 | [compute the funding bit](https://testnet.bscscan.com/tx/0xc471c9b6f75502cbcd0893e565b1fdb3a1272852e8fe557aeab246e77f10b936) | success | 529,203 | 2.16 |
| 47 | [open funding bit with KMS proof](https://testnet.bscscan.com/tx/0xfde9fc47bbe50d11f272c4ed1c53c9210b19017b0c5414998d99e3ef8eb197e2) | success | 369,740 | 1.35 |
| 48 | [settle all in cUSDC](https://testnet.bscscan.com/tx/0x1fe73eb139d685a607bc582eecf19331a0d2a35a0309ed2b2b4ed5e0e6c6cca9) | success | 1,714,890 | 1.16 |
| 49 | [verify receipt totals with KMS proof](https://testnet.bscscan.com/tx/0x86a93b292df01e8ab848fe6c7d0946219a29dced9ec940dd914f86424ce79907) | success | 401,273 | 2.19 |
| 50 | [B takes its bond back](https://testnet.bscscan.com/tx/0x1578bf4e29f5b352f72650ffe99f857fbfd2d31cbd19d616435941d2e802fbaa) | success | 35,412 | 1.1 |
| 51 | [C takes its bond back](https://testnet.bscscan.com/tx/0x3a0dafa35c125f78ffe9160de0f13d2b89a8672e58632888f310d4581d5ae7da) | success | 35,412 | 1.66 |
| 52 | [A takes its bond back](https://testnet.bscscan.com/tx/0x428ca6b6c5b98ab9d1783087617c4d98a77660abbb624cf642967d79945f0b25) | success | 35,412 | 1.9 |
| 53 | [D takes its bond back](https://testnet.bscscan.com/tx/0x4fc9439aeffc30ca63f1dec170c14783f552a02c678fd058d00004f46a53105f) | success | 35,412 | 2.42 |
| 54 | [B asks for a proof that its net was at most 12,000](https://testnet.bscscan.com/tx/0x37141d360c8e4cd6ac984d023149d5b26830d3ef892ac904f32a60046c9b9e41) | success | 168,341 | 1.88 |
| 55 | [record the threshold bit with KMS proof](https://testnet.bscscan.com/tx/0x0008c7f504ff6a3c639b03013a7d2ce906b7c8919b39bdedd2ee5015f2a23856) | success | 388,736 | 2.17 |

## Live stack check (24 Dec 2026, no gas needed)

`node script/check-stack.mjs` against BSC Testnet:

| Check | Result | Seconds |
| --- | --- | --- |
| Chain ID is 97, bytecode at all 10 Zama addresses | PASS | 0.36 |
| Relayer encrypts, the live InputVerifier accepts the proof for its sender and refuses it for another | PASS | 11.43 |
| KMS public decryption with signatures, on a handle already public on-chain | PASS | 3.54 |

## HCU and gas

Live caps read from `HCULimit`: 20,000,000 HCU per transaction, 5,000,000 depth. The numbers below
come from `test/Limits.t.sol` on the local stack with those caps enforced. Gas is a local figure: live netting for 4 companies used 2,761,628 and settlement 1,714,890.

| Participants | Step | Worst HCU | Worst depth | Worst gas |
| --- | --- | --- | --- | --- |
| 4, all 6 pairs | netting, one transaction | 6,370,192 | 1,351,000 | 2,910,921 |
| 4 | settle, one transaction | 3,408,128 | 1,788,000 | 1,774,684 |
| 8, all 28 pairs | netting, 2 batches of 20 steps | 12,578,320 | 1,675,000 | 5,127,856 |
| 10, all 45 pairs | netting, 3 batches of 20 steps | 12,960,000 | 1,999,000 | 5,303,005 |
| 20, all 190 pairs | netting, 11 batches of 20 steps | 15,520,384 | 2,916,000 | 6,327,661 |
| 20, hub and ring | netting, 3 batches of 20 steps | 15,530,544 | 3,133,000 | 7,000,213 |
| 20 | funding check, one transaction | 3,455,000 | 274,000 | 1,162,461 |
| 8, 10 or 20 | settle, batches of 5 | 4,260,160 | 2,154,000 | 2,168,158 |

## Findings

- `@fhevm/solidity` 0.13.4 has no BSC Testnet entry in `ZamaConfig`. Version 0.14.9 has one and is used here.
- `@zama-fhe/relayer-sdk` is no longer maintained since 6 Nov 2026. Its successor `@zama-fhe/sdk` has a `bscTestnet` preset and is used here.
- Zama's docs confirm that 0x84c5... is the Wrappers Registry and 0xF468... is the USDC mock.
- The 8 obligations fit in 6 pair entries. Each entry holds both directions, so BscScan shows neither the amounts nor who owes whom.
