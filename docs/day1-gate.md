# Day-1 gate

Status: **PASSED** live on BSC Testnet (Chain 97), 25 Dec 2026, 22:27 UTC.

Contract [`0xab99...a8b4`](https://testnet.bscscan.com/address/0xab99de2fd60394d339bb42d9df7c14b9da07a8b4), cycle 1. One script run played all four companies from throwaway testnet keys.

| Check | Result | Evidence |
| --- | --- | --- |
| (a) Both sides must confirm | PASS | 6 pair entries (8 obligations) confirmed. A fake debt of 50,000: [self-confirmation reverted](https://testnet.bscscan.com/tx/0x541b88fffaa5ff87cc8be28eaab1f7b582a12274f70a0722c22f748ff8693242), [B rejected it](https://testnet.bscscan.com/tx/0xf6d953cdc4c4ed6a649f7dab224ab2c7bead3c2c523e43f19b2c30b16ae6da65). A different amount: [mismatch refused on a KMS proof](https://testnet.bscscan.com/tx/0xc014762a2189c0d3311a3ffb8e0330442b69152fd3e64412bb173e1d455b1039) |
| (b) Netting on encrypted books | PASS | [One netting transaction](https://testnet.bscscan.com/tx/0x767a9818776c30480d9f825642315b77645863630ad4ebc8f9ca824705cff246), then [totals with KMS proof](https://testnet.bscscan.com/tx/0x2d3bed14a2af15c2867f3a3978601b3dd1118fd00c423cbd789cfc4f8e6be8b0): 120,000 gross, 105,000 cancelled (87.5%), 15,000 net |
| (c) Confidential settlement in cUSDCMock | PASS | [One settlement transaction](https://testnet.bscscan.com/tx/0xa3532de35547a387be642cc958b252854e08ecd8c951003686b95893318ae755). C received 15,000, A paid 5,000, B paid 10,000, D moved 0 |
| (d) Each company reads only its own net | PASS | 4 of 4 decrypted their own net. A asking for C's net was refused by the SDK's permission check with `NotEntitledError` (off-chain, so no transaction) |
| Nobody closes early | PASS | [The operator's early close reverted](https://testnet.bscscan.com/tx/0xf68532f6f17e7ab373292c3b9ba5fa3befc3bdfb268cfde9b85895c6f5a3ff3c) with `TooEarly`. Submissions closed once all four companies had signalled ready |
| Auditor view | PASS | [A granted an auditor its own net](https://testnet.bscscan.com/tx/0x60802d457406416c0d03e170df1244590b28a1995f81e2ea279eedef2c4ed685). The auditor read 5,000 payable and was refused C's net, A's gross payables and the A-B entry |
| Amounts visible on BscScan | PASS | 0 obligation amounts found in the calldata and logs of the 48 transactions before the receipt. The receipt publishes the 3 totals on purpose |

Checked again after the run: `pnpm verify-cycle 1` printed `VERIFY OK`, and a second RPC provider
returned the same status and gas for all 49 transactions. Raw record: [live-gate.json](live-gate.json).

## Latency and cost

| Step | Measured |
| --- | --- |
| Encrypt one company's inputs, with proof | 19.5 to 20.8 s |
| A company decrypts its own net | 15.1 to 17.3 s |
| A company decrypts its token balance | 10.4 to 22.7 s |
| Public decryption with KMS proof | 2.5 to 12.8 s |
| Whole run | 156 s, 24,836,772 gas, 0.0025 tBNB at 0.1 gwei |

These times are from a server. A browser on a slow connection will take longer.

## Every transaction

| # | Transaction | Status | Gas | Seconds |
| --- | --- | --- | --- | --- |
| 1 | [deploy ScrittaClearing](https://testnet.bscscan.com/tx/0x4fc0088a409ecdb9f5eb0d81d0506c6d405cd1c577281db2ff135eb1cd0d1607) | success | 4,322,981 | 2.07 |
| 2 | [gas for D](https://testnet.bscscan.com/tx/0x7edd01a7753f988e0c67f8e1cf590b458dc91d67eccd3b33ae438bfa071825d8) | success | 21,000 | 1.9 |
| 3 | [gas for A](https://testnet.bscscan.com/tx/0xb9b4061615fc150f684d49dc9db17949971dda9e6f8ae9f315171160cdd78bbb) | success | 21,000 | 2.12 |
| 4 | [gas for C](https://testnet.bscscan.com/tx/0xbe7a61e6ee736e922b8af1d7057c13920cee22e810b74ea4286b8f67eabb1ea3) | success | 21,000 | 1.89 |
| 5 | [gas for B](https://testnet.bscscan.com/tx/0xddca6d75e04ceed8e5040a4ae84e7fb3ffc29fd050fc4743a4acc3cb753a491b) | success | 21,000 | 2.13 |
| 6 | [A sets clearing as token operator](https://testnet.bscscan.com/tx/0xab3368790d965ceb6fdc08c0f5754119d93527c8693ae2cc4fc4cfef37769a8b) | success | 51,210 | 1.13 |
| 7 | [D sets clearing as token operator](https://testnet.bscscan.com/tx/0x15ded0cb949e57715a2eed86fc87c851c8182753ed73cd63a6f78b27f99624cd) | success | 51,210 | 1.13 |
| 8 | [B sets clearing as token operator](https://testnet.bscscan.com/tx/0x4325ccdf5eae530a4c616611dbf429ed163903b3f72ae73f7d426931ecf688b6) | success | 51,210 | 1.13 |
| 9 | [C sets clearing as token operator](https://testnet.bscscan.com/tx/0xf73908ccc1777c1cc54e54cf68b2d13c9fea0a603c178ccb354519e88945d75b) | success | 51,210 | 1.14 |
| 10 | [open cycle](https://testnet.bscscan.com/tx/0x86416d1f0f6d5026dd6a2705d498a253237df69b7b4b532512a997c2867b8a02) | success | 188,304 | 1.91 |
| 11 | [A joins](https://testnet.bscscan.com/tx/0x0a7d2d74f89fff683a8a2a13f95f2092f5f241b64682d0bc9bfc7926f1c1101c) | success | 79,738 | 1.07 |
| 12 | [D joins](https://testnet.bscscan.com/tx/0x55864be4dd5d175fafce4569cb1ea21c11b06b13af2baad9eb431a23579bfc1b) | success | 79,738 | 1.09 |
| 13 | [B joins](https://testnet.bscscan.com/tx/0x859fbd2a6f09f459dc5dd5ccf2733282e6e19bbcc318a43e43a7e8367110d8d1) | success | 96,838 | 1.09 |
| 14 | [C joins](https://testnet.bscscan.com/tx/0xcdc2792cb1d8f29fb9daa93937ddb65b600ef15219b10a631c9ff4ebd4045b3d) | success | 79,738 | 1.09 |
| 15 | [C files its pair with D](https://testnet.bscscan.com/tx/0x637c0042911b6d122740be4c15d709c59246c7617c1dc341e8d21557b1dc4686) | success | 598,428 | 1.86 |
| 16 | [A files a fake debt of B](https://testnet.bscscan.com/tx/0x8fd332231f299a40d7943fb20900a9d91876eaaa5c090847f9e2c8d0db0da798) | success | 584,723 | 2.15 |
| 17 | [A tries to confirm its own claim](https://testnet.bscscan.com/tx/0x541b88fffaa5ff87cc8be28eaab1f7b582a12274f70a0722c22f748ff8693242) | reverted | 281,887 | 1.91 |
| 18 | [D answers with a different amount](https://testnet.bscscan.com/tx/0x24f8a421517eaefa98c5678806b82f0fea435b5102b1350ab7135db1190ad167) | success | 750,370 | 1.94 |
| 19 | [B rejects the fake debt](https://testnet.bscscan.com/tx/0xf6d953cdc4c4ed6a649f7dab224ab2c7bead3c2c523e43f19b2c30b16ae6da65) | success | 73,169 | 2.06 |
| 20 | [open the disputed match bit with KMS proof](https://testnet.bscscan.com/tx/0xc014762a2189c0d3311a3ffb8e0330442b69152fd3e64412bb173e1d455b1039) | success | 394,724 | 1.35 |
| 21 | [A files its pair with B](https://testnet.bscscan.com/tx/0x9a468080a0ff645463f8edb39041d806d1b8dfebc9e39577593e83ce1a70036c) | success | 567,623 | 1.11 |
| 22 | [A files its pair with C](https://testnet.bscscan.com/tx/0xc6e188055564c69ebf93b8a2459fcb886f377b61a3f28ac4fb0c1d34cabc01ff) | success | 567,615 | 0.99 |
| 23 | [C files its pair with D](https://testnet.bscscan.com/tx/0x454070ef095fccda8c7a928f2654f39022e78a3be6448411d39466d3900d5005) | success | 444,828 | 0.99 |
| 24 | [D files its pair with A](https://testnet.bscscan.com/tx/0x98a27def5d5701f9f6b74316870a241b97642b3fd761aa52f96e575c0b7340a4) | success | 584,747 | 1.67 |
| 25 | [B files its pair with D](https://testnet.bscscan.com/tx/0x4f55075dad8f8589ea39332c41b5af97b02d989eb1598e596786006e753588d3) | success | 564,256 | 1.64 |
| 26 | [B files its pair with C](https://testnet.bscscan.com/tx/0x3c6d81963d6ecb80ff4ae083ca9af427da140b0f003bdf075f7b1376df189d86) | success | 581,356 | 1.93 |
| 27 | [A confirms its pair with D](https://testnet.bscscan.com/tx/0x801d3aa74621e47c6c22a657c11ef71e0c5640316afe01a09bcf1f881dac6646) | success | 750,366 | 1.13 |
| 28 | [C confirms its pair with A](https://testnet.bscscan.com/tx/0x69f92689bcdec7880e5e016549194622ba151709d8cfbbd1bd469b08ece54f4e) | success | 747,112 | 1.12 |
| 29 | [B confirms its pair with A](https://testnet.bscscan.com/tx/0x3b95f5973cbc4b920dcc0daea2414564eb6d69a83c3731366b114dca9afa981d) | success | 746,995 | 1.13 |
| 30 | [C confirms its pair with B](https://testnet.bscscan.com/tx/0x40c20d371182bd84c13d6f8f3b82b0ed2d98d22508193b5eddd87ae2ec20139e) | success | 747,104 | 1.13 |
| 31 | [D confirms its pair with B](https://testnet.bscscan.com/tx/0x8c68058add45bb292a28a3604b43090193dbab187d0596c26898221a91efdb44) | success | 750,519 | 1.93 |
| 32 | [D confirms its pair with C](https://testnet.bscscan.com/tx/0xff57ace7f2bbf545677260a31a86a6073abfccd3e5397dcb460b20a14afb0982) | success | 750,370 | 1.95 |
| 33 | [open 6 match bits with KMS proof](https://testnet.bscscan.com/tx/0xae9c7de46d2fbd97d76df7e8bf5bc8c1a2700d00f25ea352c7ac19372573d34c) | success | 457,187 | 2.16 |
| 34 | [operator tries to close early](https://testnet.bscscan.com/tx/0xf68532f6f17e7ab373292c3b9ba5fa3befc3bdfb268cfde9b85895c6f5a3ff3c) | reverted | 26,446 | 1.9 |
| 35 | [B signals ready](https://testnet.bscscan.com/tx/0x72608ed7261b2db87c58ef4fcd11968c28bbfbd2a7afce5636f9dc00e41317c2) | success | 55,715 | 1.09 |
| 36 | [A signals ready](https://testnet.bscscan.com/tx/0xf2241db676d77b48a74a978d24bc350dfd255d6ae24f85748ade6fb215e12937) | success | 55,715 | 2.23 |
| 37 | [D signals ready](https://testnet.bscscan.com/tx/0x07a37528f10433c3a13d4d5c52048e8a04ccdebfbb1c53ba5c2a08b20d9c8ca8) | success | 55,715 | 2.04 |
| 38 | [C signals ready](https://testnet.bscscan.com/tx/0x826b4637629bc88856d91bb0e1e736985ad8efa3e1829069b47b13ceb8325331) | success | 55,715 | 2.43 |
| 39 | [close submissions](https://testnet.bscscan.com/tx/0xd1d8e5364b6e2c341e0d8356389374bcd6545ed8bcad51ebfbdf9bf49fcb8e64) | success | 37,820 | 1.13 |
| 40 | [netting batch of 100](https://testnet.bscscan.com/tx/0x767a9818776c30480d9f825642315b77645863630ad4ebc8f9ca824705cff246) | success | 2,761,501 | 1.16 |
| 41 | [A grants an auditor view of its own net](https://testnet.bscscan.com/tx/0x60802d457406416c0d03e170df1244590b28a1995f81e2ea279eedef2c4ed685) | success | 115,414 | 1.11 |
| 42 | [C deposits an encrypted amount](https://testnet.bscscan.com/tx/0x7a5d9f747ffc97cdb4b56ad2ed6b0b5380f2cd3a8da73ede12089c156be3c479) | success | 699,108 | 1.95 |
| 43 | [B deposits an encrypted amount](https://testnet.bscscan.com/tx/0x26f4d6af833ec8ecd596e4bc8fc8412d4ba11f55579a806177903c8d42da5f14) | success | 695,639 | 1.97 |
| 44 | [A deposits an encrypted amount](https://testnet.bscscan.com/tx/0x450f383bf9becb9098e5ca68b015e07be4639aaa695fdf49c3dcb36a9323f59b) | success | 697,991 | 1.97 |
| 45 | [D deposits an encrypted amount](https://testnet.bscscan.com/tx/0x57ac1460f81bd5c124e6507b6e22b1fd49a8c941d55850b375d82ffb1527ad6d) | success | 698,007 | 2.04 |
| 46 | [compute the funding bit](https://testnet.bscscan.com/tx/0x90db73f111676869a57a6ad9bebc2eb9e979f5b1579b9eee688caaa6b1d36c9c) | success | 316,595 | 1.36 |
| 47 | [open funding bit with KMS proof](https://testnet.bscscan.com/tx/0xf30f06a6084c0ab213bf6f9bb60f7cf1640bfb3408f01a78de9cac05071da8b3) | success | 369,713 | 1.36 |
| 48 | [settle all in cUSDC](https://testnet.bscscan.com/tx/0xa3532de35547a387be642cc958b252854e08ecd8c951003686b95893318ae755) | success | 1,714,975 | 2.47 |
| 49 | [verify receipt totals with KMS proof](https://testnet.bscscan.com/tx/0x2d3bed14a2af15c2867f3a3978601b3dd1118fd00c423cbd789cfc4f8e6be8b0) | success | 401,147 | 1.3 |

## Live stack check (24 Dec 2026, no gas needed)

`node script/check-stack.mjs` against BSC Testnet:

| Check | Result | Seconds |
| --- | --- | --- |
| Chain ID is 97, bytecode at all 10 Zama addresses | PASS | 0.36 |
| Relayer encrypts, the live InputVerifier accepts the proof for its sender and refuses it for another | PASS | 11.43 |
| KMS public decryption with signatures, on a handle already public on-chain | PASS | 3.54 |

## HCU and gas

Live caps read from `HCULimit`: 20,000,000 HCU per transaction, 5,000,000 depth. The numbers below
come from `test/Limits.t.sol` on the local stack with those caps enforced. Gas is a local figure: live netting for 4 companies used 2,761,501 and settlement 1,714,975.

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
