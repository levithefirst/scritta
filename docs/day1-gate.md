# Day-1 gate

Status: **PASSED** live on BSC Testnet (Chain 97), 24 Dec 2026, 08:52 UTC.

Contract [`0xb325...1c6f`](https://testnet.bscscan.com/address/0xb3255465e4a4fdb13e2eed8fdd087a4850a51c6f), cycle 1. One script run played all four companies from throwaway testnet keys.

| Check | Result | Evidence |
| --- | --- | --- |
| (a) Both sides must confirm | PASS | 6 pair entries (8 obligations) confirmed. A fake debt of 50,000: [self-confirmation reverted](https://testnet.bscscan.com/tx/0xd284410b2d36818ed6e649334d56fc454a526c708868159de9d709e5576e4d2d), [B rejected it](https://testnet.bscscan.com/tx/0x4dd02a78755175a49e68e38fe75a4c57be95d1a59c1bb4163d58e1454309ec7c). A different amount: [mismatch refused on a KMS proof](https://testnet.bscscan.com/tx/0x4640c84512f446d3f559ef13965e4b98d7c9bc1d8d3a6202e36d849dab51600c) |
| (b) Netting on encrypted books | PASS | [One netting transaction](https://testnet.bscscan.com/tx/0xaf8bbe7d4995248d87cec6c56d08bda31ce126aa5cfaa0dc43ada5e628953b7e), then [totals with KMS proof](https://testnet.bscscan.com/tx/0xea4fe398fe874650295171269779e2c0b6b419a24d62b0f852bf6569c272aa5b): 120,000 gross, 105,000 cancelled (87.5%), 15,000 net |
| (c) Confidential settlement in cUSDCMock | PASS | [One settlement transaction](https://testnet.bscscan.com/tx/0x1268ca5967f1753d837ceba772ea3011ba3996ffe5026ae514f933b29463c9a3). C received 15,000, A paid 5,000, B paid 10,000, D moved 0 |
| (d) Each company reads only its own net | PASS | 4 of 4 decrypted their own net. A asking for C's net was refused by the SDK's permission check with `NotEntitledError` (off-chain, so no transaction) |
| Amounts visible on BscScan | PASS | 0 obligation amounts found in the calldata and logs of the 54 transactions before the receipt. The receipt publishes the 3 totals on purpose |

Checked again after the run: `pnpm verify-cycle 1` printed `VERIFY OK`, and a second RPC provider
returned the same status and gas for all 55 transactions. Raw record: [live-gate.json](live-gate.json).

## Latency and cost

| Step | Measured |
| --- | --- |
| Encrypt one company's inputs, with proof | 24.2 to 25.8 s |
| A company decrypts its own net | 11.3 to 15.6 s |
| A company decrypts its token balance | 5.3 to 9.5 s |
| Public decryption with KMS proof | 2.5 to 7.3 s |
| Whole run | 130 s, 25,856,563 gas, 0.0059 tBNB at 0.1 gwei |

These times are from a server. A browser on a slow connection will take longer.

## Every transaction

| # | Transaction | Status | Gas | Seconds |
| --- | --- | --- | --- | --- |
| 1 | [deploy ScrittaClearing](https://testnet.bscscan.com/tx/0x29d0ed607c2df6069a33dcb67d55320d8702044abd2f97d42a9d36ad5d49a1a9) | success | 3,973,435 | 2.23 |
| 2 | [gas for B](https://testnet.bscscan.com/tx/0x7d9be82fb275864f77dda1343a2eda79bc304b674f3fa02fa7fab7e21e8206f0) | success | 21,000 | 1.66 |
| 3 | [gas for C](https://testnet.bscscan.com/tx/0xa3ea60c7b6766adcc003d30e228940c3c5c62002b43bb818602bb2ae85c1ef38) | success | 21,000 | 1.67 |
| 4 | [gas for A](https://testnet.bscscan.com/tx/0x9c6e7c264a8e95d5ab1cd4417957711ddc3e3f8bef350de340623d82b0010d60) | success | 21,000 | 1.91 |
| 5 | [gas for D](https://testnet.bscscan.com/tx/0x10e6204807e7634c26987c0c2e09f1065db76452b8160a3f8c879eaf167aa3ab) | success | 21,000 | 1.62 |
| 6 | [D mints test USDC](https://testnet.bscscan.com/tx/0x2d31d7c055854df234c7893cc3d1e4ecc956889a2abf5d68ef09fee5d55cf25c) | success | 52,587 | 1.99 |
| 7 | [C mints test USDC](https://testnet.bscscan.com/tx/0xfddb9706b403d5b71d338778c002e6b3674e3e3f534a8d4b0f0221bc579e99eb) | success | 52,587 | 1.99 |
| 8 | [B mints test USDC](https://testnet.bscscan.com/tx/0xe76a46170a63866d4ac665227e1b93973361e578be6a9a6a7da82b1fd110ab52) | success | 52,587 | 1.99 |
| 9 | [A mints test USDC](https://testnet.bscscan.com/tx/0x78523ad0329dcd9ba8dcbdf307d7ff65807edab83a2bf20f542e56d94454a5cb) | success | 52,587 | 1.99 |
| 10 | [B approves the wrapper](https://testnet.bscscan.com/tx/0x344dfcc3cba8de2fe4aedbe305560af437f39f98cff91e558c051587be24dddd) | success | 46,904 | 1.11 |
| 11 | [C approves the wrapper](https://testnet.bscscan.com/tx/0xc192420d1f1650f410405e075001143aa6c5eb2360ae9547cf0a28979dd69dd0) | success | 46,904 | 1.11 |
| 12 | [A approves the wrapper](https://testnet.bscscan.com/tx/0x4f323d9d67a2a0a3fb3ed265c92a314eec0641e247a4cbe03b31ee449b643173) | success | 46,904 | 1.1 |
| 13 | [D approves the wrapper](https://testnet.bscscan.com/tx/0xb745151ea3a2212d7e952e6d5d8366e343ffeb36028b1b98d497e42d8c8f3513) | success | 46,904 | 1.88 |
| 14 | [B wraps to cUSDC](https://testnet.bscscan.com/tx/0x42d61efc5751edb95ca3354731379c1472f893f81f69e7c971d81941d53b10ec) | success | 374,969 | 1.55 |
| 15 | [C wraps to cUSDC](https://testnet.bscscan.com/tx/0x6ec94ad486da4c2213b247e49f0cacc89fb2353d9724e107426edccec13e4b53) | success | 374,973 | 1.55 |
| 16 | [A wraps to cUSDC](https://testnet.bscscan.com/tx/0xe68e9bc3890bd958bce27411c130e1e88d0fc2c5e74fc66a7dda0f89384cf2e4) | success | 374,969 | 1.55 |
| 17 | [D wraps to cUSDC](https://testnet.bscscan.com/tx/0x04a9b373d006f9e71c46ee7d6cd75124ce4f2ff9f5ccab6645ca7430e5ce5d0f) | success | 374,973 | 1.56 |
| 18 | [A sets clearing as token operator](https://testnet.bscscan.com/tx/0x926adc9d9868bc42b192179aab01bd0096abfcf737fde6e52860376fac545e77) | success | 51,210 | 1.56 |
| 19 | [C sets clearing as token operator](https://testnet.bscscan.com/tx/0x5573d33e06767259f9ce1a6f108c6c2341ddaf9edce6f7020a9d62e52ed7ca24) | success | 51,210 | 1.57 |
| 20 | [B sets clearing as token operator](https://testnet.bscscan.com/tx/0xbe4cd6ab55c92bedd117e34a8b4d26b27b3779edd2b8e92a38f2830bdd9ae473) | success | 51,210 | 1.57 |
| 21 | [D sets clearing as token operator](https://testnet.bscscan.com/tx/0xe2544e390da049fdbc4e564f6d41590531a60bd435dd634a2e014c50af132219) | success | 51,210 | 1.54 |
| 22 | [open cycle](https://testnet.bscscan.com/tx/0x4fa29651766c4a08ef21a75603307b53265ac9be5afead41a39e20d1f5e159b1) | success | 187,886 | 1.94 |
| 23 | [C joins](https://testnet.bscscan.com/tx/0x855ebcd4e3e47a4fccab7184788ede42924e48d28247784b0f437b35ceb7a9c0) | success | 79,693 | 1.09 |
| 24 | [A joins](https://testnet.bscscan.com/tx/0xdf33d1e0b32382b50a3b7d209b74d626b90bf4283f74b27c0504ae85887cd364) | success | 96,793 | 1.09 |
| 25 | [B joins](https://testnet.bscscan.com/tx/0x6500d657f16489c00a734f7e66b687b65b72f1944aa37a6bc97779dca234cf6c) | success | 79,693 | 1.89 |
| 26 | [D joins](https://testnet.bscscan.com/tx/0xfd55f79f5aad15625db434ff2a58efbac2c5e9f8f85dff8d6d64e8d153ed2c9e) | success | 79,693 | 1.9 |
| 27 | [C files its pair with D](https://testnet.bscscan.com/tx/0xb3810dbf2c0263ff45268fbed0ecc3c622c4663ae0cbb0a1cbe1a6dbac971bb0) | success | 586,520 | 1.11 |
| 28 | [A files a fake debt of B](https://testnet.bscscan.com/tx/0x35cbae575d5fc842a8bc7e1335dac92360c3044ab02cbe2a37addfdf19281670) | success | 572,791 | 2.17 |
| 29 | [D answers with a different amount](https://testnet.bscscan.com/tx/0x0955f8101effab4b27563d66b7560c5dad598396ee1fbfcbba55b3928ae80b6e) | success | 744,537 | 1.57 |
| 30 | [A tries to confirm its own claim](https://testnet.bscscan.com/tx/0xd284410b2d36818ed6e649334d56fc454a526c708868159de9d709e5576e4d2d) | reverted | 281,758 | 2.35 |
| 31 | [B rejects the fake debt](https://testnet.bscscan.com/tx/0x4dd02a78755175a49e68e38fe75a4c57be95d1a59c1bb4163d58e1454309ec7c) | success | 61,267 | 1.9 |
| 32 | [open the disputed match bit with KMS proof](https://testnet.bscscan.com/tx/0x4640c84512f446d3f559ef13965e4b98d7c9bc1d8d3a6202e36d849dab51600c) | success | 382,683 | 1.92 |
| 33 | [A files its pair with B](https://testnet.bscscan.com/tx/0x44628146a9c2d7570458d032b7a662bc1ded97691e9dcd9f2e41c599801f96ff) | success | 555,679 | 1.1 |
| 34 | [A files its pair with C](https://testnet.bscscan.com/tx/0x884b59e7669aefc24bce9d5c0bb24b492f312ef0482fe56a62c3cf568176c1d8) | success | 555,691 | 1.03 |
| 35 | [B files its pair with C](https://testnet.bscscan.com/tx/0xe4526f54b7d2f3bb8a259d2d8fdb9d5fde2dd9c2574f50e272e2c984ee78c1ea) | success | 569,404 | 1.91 |
| 36 | [D files its pair with A](https://testnet.bscscan.com/tx/0xc0e1781f77bbd402c5fcff98dcbe2330d72b1c8b81923507f135435d61b37718) | success | 572,787 | 1.67 |
| 37 | [C files its pair with D](https://testnet.bscscan.com/tx/0xac6dc7db5db9d4f75068884ed446b001a80283546ed3198b88d75fe5403a50fc) | success | 432,920 | 1.61 |
| 38 | [B files its pair with D](https://testnet.bscscan.com/tx/0xf9c41459bdc5fab6a848e297e5a8ab6a16fbdf7f24d8f22b78bef4bd779f8970) | success | 552,284 | 1.66 |
| 39 | [B confirms its pair with A](https://testnet.bscscan.com/tx/0x302dbb040d5c3022b8bf4af418e7f46633e75a6515987f066bf490634ed6c411) | success | 741,138 | 4.35 |
| 40 | [C confirms its pair with A](https://testnet.bscscan.com/tx/0x112edef70d51cb98aed82a1f39da8253b09c6bb31f2c33ac718aafaf145b3cda) | success | 741,198 | 4.35 |
| 41 | [D confirms its pair with C](https://testnet.bscscan.com/tx/0xd38b3201cf94fd281d82546a24af715c791998e65c12710d3ba20c38b9e7cc06) | success | 744,537 | 4.35 |
| 42 | [A confirms its pair with D](https://testnet.bscscan.com/tx/0x77e79f43de70fcf510f13e8589041942ec748ef229abf2e221d498772fe9a705) | success | 744,428 | 4.36 |
| 43 | [C confirms its pair with B](https://testnet.bscscan.com/tx/0x1dc4833f2b05ec208e696b356d813923805743030942ad7b6e0d30ff9e43c54e) | success | 741,045 | 4.36 |
| 44 | [D confirms its pair with B](https://testnet.bscscan.com/tx/0x01ed9bf1674e9cb694df385d2fc0ef6c2b6ed45517f7bc76da07f81b563eff9c) | success | 744,545 | 4.38 |
| 45 | [open 6 match bits with KMS proof](https://testnet.bscscan.com/tx/0x935d1d92492af04596e2d6ce5bab987b5d95b1ab8d5f2068fcaf0c325c465073) | success | 457,199 | 2.22 |
| 46 | [close submissions](https://testnet.bscscan.com/tx/0xe30dbfb4cf6e9300a294f72973d059609a32769beae68a326019d9d1236a0243) | success | 35,592 | 1.08 |
| 47 | [netting batch of 100](https://testnet.bscscan.com/tx/0xaf8bbe7d4995248d87cec6c56d08bda31ce126aa5cfaa0dc43ada5e628953b7e) | success | 2,762,172 | 1.15 |
| 48 | [D deposits an encrypted amount](https://testnet.bscscan.com/tx/0xed3c546089c0934f6a443784e071ef2f96891119157030226ae20011a9b34740) | success | 697,990 | 3.28 |
| 49 | [A deposits an encrypted amount](https://testnet.bscscan.com/tx/0xd90b689440dff803c6b9592fb624e9605152cf73b326db90e6c4eeb2b5b1a758) | success | 698,014 | 3.55 |
| 50 | [B deposits an encrypted amount](https://testnet.bscscan.com/tx/0xfca08e34a2baacc8a9ed07a34a35060215a95a74f94e2a3e4b239e78c935b71e) | success | 699,119 | 3.54 |
| 51 | [C deposits an encrypted amount](https://testnet.bscscan.com/tx/0x90ebc2ced6b566ba9264a7d46ebdb96ba754a66541ebbeab3276d3e4cc6ce2ea) | success | 695,650 | 3.3 |
| 52 | [compute the funding bit](https://testnet.bscscan.com/tx/0x4fa0da2d91f0e2721f965e172c9e9be7a7470d98a5cf1d21e0d93ee996087b09) | success | 316,628 | 2.18 |
| 53 | [open funding bit with KMS proof](https://testnet.bscscan.com/tx/0x4e0b5583a2289a8ae8459207f9dc7a58f6733921272c58a9a0060f37b31ded6e) | success | 369,622 | 2.53 |
| 54 | [settle all in cUSDC](https://testnet.bscscan.com/tx/0x1268ca5967f1753d837ceba772ea3011ba3996ffe5026ae514f933b29463c9a3) | success | 1,714,530 | 2.81 |
| 55 | [verify receipt totals with KMS proof](https://testnet.bscscan.com/tx/0xea4fe398fe874650295171269779e2c0b6b419a24d62b0f852bf6569c272aa5b) | success | 400,954 | 1.44 |

## Live stack check (24 Dec 2026, no gas needed)

`node script/check-stack.mjs` against BSC Testnet:

| Check | Result | Seconds |
| --- | --- | --- |
| Chain ID is 97, bytecode at all 10 Zama addresses | PASS | 0.36 |
| Relayer encrypts, the live InputVerifier accepts the proof for its sender and refuses it for another | PASS | 11.43 |
| KMS public decryption with signatures, on a handle already public on-chain | PASS | 3.54 |

## HCU and gas

Live caps read from `HCULimit`: 20,000,000 HCU per transaction, 5,000,000 depth. The numbers below
come from `test/Limits.t.sol` on the local stack with those caps enforced. Gas is a local figure: live netting for 4 companies used 2,762,172 and settlement 1,714,530.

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
