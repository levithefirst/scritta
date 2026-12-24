# Scritta

Settle what you owe each other without showing who owed whom.

Work in progress for the BNB Chain Privacy Hackathon, Zama: Confidential Onchain Finance track.
BSC Testnet (Chain 97) only. Gate status: [docs/day1-gate.md](docs/day1-gate.md).

## Run it

Needs Node 22 and [Foundry](https://getfoundry.sh).

```sh
cd contracts
npm install
forge test                      # unit, permission and limit tests on Zama's local FHEVM stack
SCRITTA_FORK=1 forge test       # adds a full cycle with the real cUSDCMock on a testnet fork
node script/check-stack.mjs     # live relayer, InputVerifier and KMS check, no key needed
```

Live 4-company scenario: copy `.env.example` to `.env.testnet`, add a funded throwaway BSC Testnet
key, then run `forge build && node script/live-gate.mjs`. Results go to `docs/live-gate.json`.

Rehearse it first without funds:

```sh
anvil &
SCRITTA_PREPARE_ANVIL=1 forge test --match-contract PrepareAnvil
node script/live-gate.mjs --local
```

Behind an HTTPS proxy, prefix the node commands with `NODE_USE_ENV_PROXY=1`.

## License

MIT
