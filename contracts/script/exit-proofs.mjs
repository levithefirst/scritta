// Proves both ways out on a live contract, with real transactions:
//
//   refused   one debtor deposits too little, the contract refuses the cycle, deposits go back
//   expired   the operator opens a cycle and vanishes, the deadlines pass, a company leaves alone
//
//   node script/exit-proofs.mjs [--local]     needs a finished live-gate run and the same key
//
// Writes docs/exit-proofs.json. Company B is the one that gets its money back in both runs.
import { readFileSync, writeFileSync } from "node:fs";
import { encodeFunctionData } from "viem";
import { abi, companies, createRunner, deployer, eventArgs, expect, NAMES, PHASE, USDC } from "./runner.mjs";
import { assertTestnet, LOCAL, publicClient, sdkFor, timed, tokenAbi } from "./stack.mjs";

const folder = new URL(LOCAL ? "../cache/" : "../../docs/", import.meta.url);
const { clearing, token } = JSON.parse(readFileSync(new URL("live-gate.json", folder)));
const record = { chainId: LOCAL ? 31337 : 97, clearing, startedAt: new Date().toISOString(), transactions: [], checks: {}, latency: {} };
const call = (functionName, args) => ({ to: clearing, data: encodeFunctionData({ abi, functionName, args }) });
const read = (functionName, args) => publicClient.readContract({ address: clearing, abi, functionName, args });
// In both runs A owes C 100 and B owes C 200. The other pairs file nothing.
const DEBTS = [[0, 100n], [1, 200n]];
const WINDOWS = LOCAL ? [180, 60, 20] : [420, 60, 20]; // seconds for submitting, funding and the exit delay of the expired run

async function main() {
  await assertTestnet();
  const { send, patiently, fundGas } = await createRunner(record);
  await fundGas();
  const sdks = companies.map(sdkFor);
  const publicSdk = sdkFor(deployer);
  const encrypt = (who, amounts) => patiently(`encrypt inputs of ${NAMES[who]}`, () => sdks[who].encrypt({
    values: amounts.map((amount) => ({ type: "euint64", value: amount * USDC })),
    contractAddress: clearing,
    userAddress: companies[who].address,
  }));
  // Encrypted before the short cycle opens: two answers per debt, and each company's deposits.
  const [a, b, c, d] = await Promise.all([
    encrypt(0, [100n, 0n, 40n, 100n]), encrypt(1, [200n, 0n, 200n, 200n]), encrypt(2, [0n, 100n, 0n, 200n, 0n, 0n]), encrypt(3, [0n, 0n]),
  ]);
  const of = (input, i) => [input.encryptedValues[i], input.inputProof];
  const pair = (input, i) => [input.encryptedValues[i], input.encryptedValues[i + 1], input.inputProof];
  const balanceOfB = async (label) => {
    const handle = await publicClient.readContract({ address: token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [companies[1].address] });
    return patiently(label, async () => BigInt((await sdks[1].decryption.decryptValues([{ encryptedValue: handle, contractAddress: token }]))[handle]));
  };

  // Opens a cycle and brings it to funding. `driver` sends the steps that need no particular company.
  async function toFunding(tag, windows, driver) {
    const opened = await send(`${tag}: operator opens the cycle`, deployer, call("openCycle", [companies.map((x) => x.address), ...windows]));
    const { cycleId } = eventArgs(opened, "CycleOpened");
    await Promise.all(companies.map((x, i) => send(`${tag}: ${NAMES[i]} joins`, x, call("join", [cycleId]))));
    const ids = await Promise.all(DEBTS.map(async ([who]) =>
      eventArgs(await send(`${tag}: ${NAMES[who]} files its debt to C`, companies[who], call("submitPair", [cycleId, companies[2].address, ...pair([a, b][who], 0)])), "PairProposed").entryId));
    await Promise.all(DEBTS.map(([who], i) => send(`${tag}: C confirms its pair with ${NAMES[who]}`, companies[2], call("confirmPair", [cycleId, ids[i], ...pair(c, who * 2)]))));
    const handles = await Promise.all(ids.map(async (id) => (await read("getEntry", [cycleId, id])).matched));
    const opened2 = await patiently(`${tag}: KMS opens the match bits`, () => publicSdk.decryption.decryptPublicValues(handles));
    const results = handles.map((handle) => Boolean(opened2.clearValues[handle]));
    expect(results.every(Boolean), "both entries match");
    await send(`${tag}: open the match bits`, driver, call("resolveMatches", [cycleId, ids, results, opened2.decryptionProof]));
    await Promise.all(companies.map((x, i) => send(`${tag}: ${NAMES[i]} signals ready`, x, call("signalReady", [cycleId]))));
    await send(`${tag}: close submissions`, driver, call("closeSubmissions", [cycleId]));
    await send(`${tag}: netting`, driver, call("computeNetting", [cycleId, 20]));
    return cycleId;
  }

  async function refused() {
    const id = await toFunding("refused", [3600, 3600, 3600], deployer);
    const start = await balanceOfB("refused: B's balance at the start");
    await Promise.all([a, b, c, d].map((input, i) => send(`refused: ${NAMES[i]} deposits`, companies[i], call("deposit", [id, ...of(input, [2, 2, 4, 0][i])]))));
    const during = await balanceOfB("refused: B's balance after its deposit");
    await send("refused: compute the funding bit", deployer, call("requestSettlement", [id]));
    const { funded } = await read("getCycle", [id]);
    const bit = await patiently("refused: KMS opens the funding bit", () => publicSdk.decryption.decryptPublicValues([funded]));
    expect(Boolean(bit.clearValues[funded]) === false, "the cycle is short of funds");
    const receipt = await send("CycleRefused: the underfunded cycle is refused", deployer, call("finalizeFunding", [id, false, bit.decryptionProof]));
    expect(eventArgs(receipt, "CycleRefused"), "CycleRefused was emitted");
    await send("refund: B takes its deposit back", companies[1], call("withdrawDeposit", [id]));
    await send("refund: A takes its deposit back", companies[0], call("withdrawDeposit", [id]));
    const end = await balanceOfB("refused: B's balance after the refund");
    expect(start - during === 200n * USDC && end === start, `B went ${start} ${during} ${end}`);
    expect((await read("getCycle", [id])).phase === PHASE.Refused, "phase is Refused");
    record.refusedCycle = Number(id);
    record.checks.refused = "A deposited 40 of the 100 it owed. The contract refused the cycle without saying who was short, and B got its full 200 back";
  }

  async function expired() {
    // After opening the cycle the operator does nothing. Company B drives every open step.
    // Its balance is read first, because a slow decryption could outlast the funding window.
    const start = await balanceOfB("expired: B's balance at the start");
    const id = await toFunding("expired", WINDOWS, companies[1]);
    await send("expired: B deposits, nobody else does", companies[1], call("deposit", [id, ...of(b, 3)]));
    const { exitTime } = await read("getCycle", [id]);
    if (LOCAL) {
      await publicClient.request({ method: "evm_setNextBlockTimestamp", params: [Number(exitTime)] });
      await publicClient.request({ method: "evm_mine", params: [] });
    }
    while ((await publicClient.getBlock()).timestamp < BigInt(exitTime)) await new Promise((resolve) => setTimeout(resolve, 1500));
    const receipt = await send("CycleExpired: B leaves with its deposit, without the operator", companies[1], call("withdrawDeposit", [id]));
    expect(eventArgs(receipt, "CycleExpired") && eventArgs(receipt, "DepositWithdrawn"), "CycleExpired and DepositWithdrawn were emitted");
    const end = await balanceOfB("expired: B's balance after the exit");
    expect(end === start, `B went ${start} ${end}`);
    expect((await read("getCycle", [id])).phase === PHASE.Expired, "phase is Expired");
    record.expiredCycle = Number(id);
    record.checks.expired = "the operator only opened the cycle. After the exit time B took its full 200 back in one transaction";
  }

  // One after the other, because both compare B's token balance.
  await refused();
  await expired();
  for (const sdk of [...sdks, publicSdk]) sdk.terminate();
}

const { seconds } = await timed(() => main().catch((error) => { record.error = error.message; }));
record.totalSeconds = seconds;
record.totalGas = record.transactions.reduce((sum, t) => sum + t.gasUsed, 0);
writeFileSync(new URL(record.error ? "exit-proofs.failed.json" : "exit-proofs.json", folder), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ checks: record.checks, totalGas: record.totalGas, totalSeconds: seconds, error: record.error }, null, 2));
process.exit(record.error ? 1 : 0);
