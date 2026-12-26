# Runbook: Zama's relayer and KMS

Scritta depends on two services it does not run: Zama's **relayer** (takes encrypted inputs and hands out
decryptions) and Zama's **KMS** (the key network that signs every opened value). This page says what to watch,
how to tell that one of them is stuck, and how every company gets its money out without them.

State on 26 Dec 2026: the checks below work and were run by hand. No alarm runs on a timer yet.

## What depends on what

| Step | Needs the relayer | Needs the KMS | If it is missing |
| --- | --- | --- | --- |
| File, confirm, deposit | Yes, to register the encrypted input | No | Wait and try again. Nothing was sent |
| Open match bits, check funds, publish totals, prove a limit, find out who was short | Yes | Yes | The cycle waits in the same phase |
| Read your own net or balance | Yes | Yes | Wait. The value stays on-chain |
| Join, signal ready, close, net, request settlement, settle | No | No | Not affected |
| **Take a deposit back, take a bond back** | **No** | **No** | **Always possible after the deadlines below** |

## What to watch

| Signal | How | Healthy | Alarm |
| --- | --- | --- | --- |
| Full stack | `pnpm check-stack`, no key and no gas | Every line `PASS`, each under 30 s | Any `FAIL`, or two slow runs in a row |
| Fresh public decryption | Time from the transaction that makes a value public to the signed answer. The gate records it under `latency` in [live-gate.json](live-gate.json) | 2 to 20 s | Over 160 s, the limit at which the website stops and offers "Try again" |
| Cycles waiting for a proof | `getCycle(id).phase` stays at 4 (funding check), or `ShortfallCheckRequested` has no `BondForfeited` or `BondReturned` after it | Under 5 minutes | Over 15 minutes, warn the companies. Over half of the time left to `exitTime`, prepare the exit |
| Entries waiting for a match bit | `PairAnswered` without `PairConfirmed` or `PairRefused` for the same entry | Under 5 minutes | Over 15 minutes, or `submitDeadline` is less than an hour away |
| Zama's announcements | [Zama's status page](https://status.zama.org) and its community forum | No open incident | An incident that names BSC Testnet |

`pnpm check-stack` opens a value that was already public, so it can pass while fresh values are slow. That is why the
second row matters: it is the one that showed the slow spell of 24 Dec 2026, when Zama's queue for BSC Testnet was more than 5 hours behind.

## Is it the relayer, the KMS or us?

1. Run `pnpm check-stack`. If the chain check fails, the RPC node is the problem. Use another one.
2. If "relayer encrypts" fails, the **relayer** is down. New entries and deposits have to wait.
3. If encryption works but a fresh value does not open, the **KMS** or Zama's coprocessor is behind. Check whether other
   contracts on the chain get their answers, by looking at recent `PublicDecryptionVerified` events of other apps.
4. If other apps get answers and we do not, compare the handle with the one in our event. Then it is our bug.

## What to do in a stall

1. Do not open new cycles. Tell the companies of open cycles what is stuck and what their deadlines are.
2. Keep every step that was started. The website stores it and continues after a reload. A signed answer can be sent by anyone, later.
3. When Zama answers again, press "Continue", or call the next step. No step has to be done twice.
4. If the exit time comes first, every company leaves on its own, as below.

## How a company leaves without the relayer, the KMS or the operator

One transaction from its own wallet, in the workspace or directly on the contract:

| Situation | From when | Call |
| --- | --- | --- |
| The cycle never reached settlement | `getCycle(id).exitTime` | `withdrawDeposit(id)`, then `withdrawBond(id)` |
| The cycle was refused | At once | `withdrawDeposit(id)` |
| Refused with a bond, but nobody opened who was short | `getCycle(id).bondRelease`, one day after the refusal | `withdrawBond(id)`. Every company gets its full bond |
| The cycle settled | At once | `withdrawBond(id)`. The payout already arrived with the settlement |

Reading the balance afterwards needs the relayer and the KMS again. Moving the money does not.

Both exits ran live on BSC Testnet: [a company left an expired cycle](https://testnet.bscscan.com/tx/0xd52968541afbffc6aa8e492520c3ecea44765c8aa566a0395081126ae236d481)
and [took its bond back](https://testnet.bscscan.com/tx/0x082561ef2a6bd6bb4879c9a29d6319a3970241b8ef4462def237dda280c4d4eb), and [a refused cycle paid the deposits back](https://testnet.bscscan.com/tx/0x090ca10a75a882dcf7a9b02b25311f80b39a638721c4c84c3bf9a79e0958da85).
The one-day bond release was tested locally only, in [Bond.t.sol](../contracts/test/Bond.t.sol).

## Before mainnet

- Run the first two checks every 5 minutes from two places and send the result to a person on call.
- Alarm on the chain events above, with an own node or two RPC providers.
- Choose windows that survive a bad day: at least 24 hours for funding and 24 hours until the exit.
- Agree in writing who tells the companies, and within what time.
