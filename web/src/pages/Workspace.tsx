import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { getAddress, isAddress, parseEther, parseEventLogs, type Address } from "viem";
import { AsyncNote, Mark, Origin, Tx, useAsync } from "../components/ui";
import { addPractice, callClearing, connectWallet, getTestMoney, loadPractice, sendGas, type Account } from "../lib/accounts";
import { abi, CLEARING, CUSDC, ENTRY_STATUS, parseUsdc, PHASES, publicClient, read, short, tokenAbi, usdc, ZERO, type Cycle, type Entry, type Position } from "../lib/chain";
import { fhe, useKeyState } from "../lib/preload";

const PHASE = { Open: 1, Netting: 2, Funding: 3, FundingCheck: 4, Settling: 5, Settled: 6, Refused: 7, Expired: 8 };
const STATUS = { Proposed: 1, AwaitingMatch: 2, Confirmed: 3 };
const TRACK: [string, number[]][] = [["Enter", [1]], ["Net", [2]], ["Deposit", [3]], ["Check", [4]], ["Settle", [5]]];
const TEST_MONEY = 100_000_000_000n; // 100,000 cUSDC
const PRACTICE_GAS = parseEther("0.0015");

interface CycleState {
  id: bigint;
  cycle: Cycle;
  entries: Entry[];
  positions: Record<Address, Position>;
}

interface AccountState {
  gas: bigint;
  hasMoney: boolean;
  allowed: boolean;
}

async function loadCycle(id: bigint): Promise<CycleState> {
  const cycle = await read<Cycle>("getCycle", [id]);
  if (cycle.phase === 0) throw new Error(`Cycle ${id} does not exist.`);
  const [entries, positions] = await Promise.all([
    Promise.all(Array.from({ length: Number(cycle.entryCount) }, (_, i) => read<Entry>("getEntry", [id, BigInt(i)]))),
    Promise.all(cycle.participants.map(async (p) => [p, await read<Position>("getPosition", [id, p])] as const)),
  ]);
  return { id, cycle, entries, positions: Object.fromEntries(positions) };
}

async function loadAccount(address: Address): Promise<AccountState> {
  const [gas, balance, allowed] = await Promise.all([
    publicClient.getBalance({ address }),
    publicClient.readContract({ address: CUSDC, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [address] }),
    publicClient.readContract({ address: CUSDC, abi: tokenAbi, functionName: "isOperator", args: [address, CLEARING] }),
  ]);
  return { gas, hasMoney: balance !== ZERO, allowed };
}

type Action = (say: (note: string) => void) => Promise<string>;
type Go = (note: string, action: Action) => void;

function PairForm({ others, nameOf, submitLabel, fixed, busy, onSubmit }: {
  others: Address[];
  nameOf: (a: Address) => string;
  submitLabel: string;
  fixed?: Address;
  busy: boolean;
  onSubmit: (other: Address, iOwe: bigint, theyOwe: bigint) => void;
}) {
  const [other, setOther] = useState<Address | "">(fixed ?? "");
  const [iOwe, setIOwe] = useState("");
  const [theyOwe, setTheyOwe] = useState("");
  const [problem, setProblem] = useState("");
  const id = fixed ?? "new";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const [a, b] = [parseUsdc(iOwe), parseUsdc(theyOwe)];
    if (!other) return setProblem("Choose a company.");
    if (a === undefined || b === undefined) return setProblem("Enter amounts as plain numbers, for example 1250 or 1250.50.");
    setProblem("");
    onSubmit(other, a, b);
  };
  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="pair-fields">
        <div className="field">
          <label htmlFor={`other-${id}`}>Company</label>
          <select id={`other-${id}`} value={other} disabled={Boolean(fixed)} onChange={(e) => setOther(e.target.value as Address)}>
            <option value="">Choose</option>
            {(fixed ? [fixed] : others).map((address) => <option key={address} value={address}>{nameOf(address)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`iowe-${id}`}>I owe them (cUSDC)</label>
          <input id={`iowe-${id}`} inputMode="decimal" autoComplete="off" placeholder="0" value={iOwe} onChange={(e) => setIOwe(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`theyowe-${id}`}>They owe me (cUSDC)</label>
          <input id={`theyowe-${id}`} inputMode="decimal" autoComplete="off" placeholder="0" value={theyOwe} onChange={(e) => setTheyOwe(e.target.value)} />
        </div>
      </div>
      {problem && <p className="note failed" role="alert">{problem}</p>}
      <div><button className="button primary" disabled={busy}>{submitLabel}</button></div>
    </form>
  );
}

function OpenCycle({ me, accounts, busy, go, onOpened }: { me: Account; accounts: Account[]; busy: boolean; go: Go; onOpened: (id: bigint) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const practice = accounts.map((a) => a.address).join("\n");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const list = (text || practice).split(/[\s,;]+/).filter(Boolean);
    const wrong = list.find((item) => !isAddress(item));
    if (wrong) return setProblem(`${wrong} is not an address.`);
    const invited = [...new Set(list.map((item) => getAddress(item)))];
    if (invited.length < 3 || invited.length > 20) return setProblem("Invite 3 to 20 different companies.");
    setProblem("");
    go("Opening the cycle", async () => {
      const receipt = await callClearing(me, "openCycle", [invited, 86_400, 86_400, 86_400]);
      const [event] = parseEventLogs({ abi, logs: receipt.logs, eventName: "CycleOpened" }) as unknown as { args: { cycleId: bigint } }[];
      onOpened(event!.args.cycleId);
      return receipt.transactionHash;
    });
  };
  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="invited">Companies to invite, one address per line</label>
        <textarea id="invited" spellCheck={false} value={text || practice} onChange={(e) => setText(e.target.value)} />
      </div>
      <p className="muted small-text">Use 4 or more when you can. With 3, one company can work out the total between the other two from the public totals.</p>
      {problem && <p className="note failed" role="alert">{problem}</p>}
      <div><button className="button primary" disabled={busy}>Open a cycle</button></div>
    </form>
  );
}

export function Workspace() {
  const keyState = useKeyState();
  const [wallet, setWallet] = useState<Account>();
  const [practice, setPractice] = useState<Account[]>(loadPractice);
  const [active, setActive] = useState<Address>();
  const [cycleId, setCycleId] = useState<bigint | undefined>(() => {
    const id = new URLSearchParams(location.search).get("cycle");
    return id && /^\d{1,18}$/.test(id) ? BigInt(id) : undefined;
  });
  const [state, setState] = useState<CycleState>();
  const [loadProblem, setLoadProblem] = useState("");
  const [funds, setFunds] = useState<AccountState>();
  const [nets, setNets] = useState<Record<string, [bigint, bigint]>>({});
  const job = useAsync<string>();
  const busy = job.state.status === "pending";

  const accounts = useMemo(() => [...(wallet ? [wallet] : []), ...practice], [wallet, practice]);
  const me = accounts.find((a) => a.address === active) ?? accounts[0];
  const nameOf = useCallback((address: Address) => {
    const known = accounts.find((a) => a.address === address);
    return known ? `${known.name} (${short(address)})` : short(address, 8, 6);
  }, [accounts]);

  const refresh = useCallback(async () => {
    await Promise.all([
      cycleId === undefined ? undefined : loadCycle(cycleId).then((next) => { setState(next); setLoadProblem(""); }, (error: Error) => setLoadProblem(error.message.split("\n")[0]!)),
      me ? loadAccount(me.address).then(setFunds, () => undefined) : undefined,
    ]);
  }, [cycleId, me]);

  useEffect(() => {
    setFunds(undefined);
    void refresh();
    const timer = setInterval(() => document.visibilityState === "visible" && void refresh(), 6000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const changed = () => { setWallet(undefined); setActive(undefined); };
    window.ethereum?.on?.("accountsChanged", changed);
    return () => window.ethereum?.removeListener?.("accountsChanged", changed);
  }, []);

  const go: Go = (note, action) => void job.run(note, async (say) => {
    const hash = await action(say);
    await refresh();
    return hash;
  });

  const showCycle = (id: bigint | undefined) => {
    setCycleId(id);
    setState(undefined);
    setLoadProblem("");
    history.replaceState(null, "", id === undefined ? "/app" : `/app?cycle=${id}`);
  };

  const connect = () => go("Waiting for your wallet", async () => {
    const account = await connectWallet();
    setWallet(account);
    setActive(account.address);
    return "";
  });

  const createPractice = () => {
    if (!wallet) return;
    go("Creating two practice companies", async (say) => {
      const all = practice.length >= 2 ? practice : addPractice(2 - practice.length);
      setPractice(all);
      let hash = "";
      for (const [i, account] of all.entries()) {
        if ((await publicClient.getBalance({ address: account.address })) >= PRACTICE_GAS / 2n) continue;
        say(`Sending 0.0015 tBNB for gas to practice company ${i + 1}`);
        hash = (await sendGas(wallet, account.address, PRACTICE_GAS)).transactionHash;
      }
      return hash;
    });
  };

  const cycle = state?.id === cycleId ? state?.cycle : undefined;
  const entries = state?.entries ?? [];
  const joined = Boolean(me && cycle?.participants.includes(me.address));
  const position = me && state?.positions[me.address];
  const mine = me ? entries.map((entry, id) => ({ entry, id })).filter(({ entry }) => entry.low === me.address || entry.high === me.address) : [];
  const live = new Set(mine.filter(({ entry }) => entry.status >= STATUS.Proposed && entry.status <= STATUS.Confirmed).flatMap(({ entry }) => [entry.low, entry.high]));
  const free = cycle?.participants.filter((p) => p !== me?.address && !live.has(p)) ?? [];
  const isOperator = Boolean(me && cycle?.operator === me.address);
  const now = Date.now() / 1000;
  const netKey = `${cycleId}-${me?.address}`;
  const net = nets[netKey];
  const hasNet = Boolean(position && position.netPayable !== ZERO);
  const deposited = Boolean(position && position.deposited !== ZERO);
  const waiting = cycle?.participants.filter((p) => state!.positions[p]?.deposited === ZERO) ?? [];
  const encryptNote = keyState === "ready"
    ? "Encrypting on your device. This usually takes 10 to 40 seconds."
    : "Loading Zama's encryption key first, then encrypting on your device. A slow connection may need a minute or two.";

  const sendAmounts = (amounts: bigint[], submit: (handles: string[], proof: string) => Promise<{ transactionHash: string }>): Action => async (say) => {
    const { handles, proof } = await (await fhe()).encryptAmounts(me!.wallet, me!.ethereum, amounts);
    say("Encrypted. Sending the transaction to BSC Testnet");
    return (await submit(handles, proof)).transactionHash;
  };

  const openMatch = async (id: number, say: (note: string) => void) => {
    say("Zama's network is checking that both sides match. This can take up to 160 seconds.");
    const { matched } = await read<Entry>("getEntry", [cycleId, BigInt(id)]);
    const { values, proof } = await (await fhe()).decryptPublic([matched]);
    say("Recording the signed result");
    return (await callClearing(me!, "resolveMatches", [cycleId, [BigInt(id)], [Boolean(values[0])], proof])).transactionHash;
  };

  const reveal = () => go("Decrypting your own net. Sign the read permit if your wallet asks, then allow up to 40 seconds.", async () => {
    const values = await (await fhe()).decryptOwn(me!.wallet, me!.ethereum, [position!.netPayable, position!.netReceivable], CLEARING);
    setNets((all) => ({ ...all, [netKey]: [values[0]!, values[1]!] }));
    return "";
  });

  // Every step reads the phase again, so a stopped run continues where it left off.
  const advance: Action = async (say) => {
    let hash = "";
    for (let guard = 0; guard < 40; guard++) {
      const { cycle: c } = await loadCycle(cycleId!);
      if (c.phase === PHASE.Open) {
        say("Closing submissions");
        hash = (await callClearing(me!, "closeSubmissions", [cycleId])).transactionHash;
      } else if (c.phase === PHASE.Netting) {
        say("Cancelling circular debt on encrypted amounts");
        hash = (await callClearing(me!, "computeNetting", [cycleId, 20n])).transactionHash;
        if ((await loadCycle(cycleId!)).cycle.phase === PHASE.Funding) return hash;
      } else if (c.phase === PHASE.Funding) {
        say("Checking on encrypted balances that every deposit is enough");
        hash = (await callClearing(me!, "requestSettlement", [cycleId])).transactionHash;
      } else if (c.phase === PHASE.FundingCheck) {
        say("Zama's network is opening the one-bit funding result. This can take up to 160 seconds.");
        const { values, proof } = await (await fhe()).decryptPublic([c.funded]);
        say("Recording the signed result");
        hash = (await callClearing(me!, "finalizeFunding", [cycleId, Boolean(values[0]), proof])).transactionHash;
      } else if (c.phase === PHASE.Settling) {
        const { positions } = await loadCycle(cycleId!);
        const from = c.participants.findIndex((p) => !positions[p]!.paid);
        const to = Math.min(from + 5, c.participants.length);
        say("Settling the net in confidential cUSDC");
        hash = (await callClearing(me!, "settle", [cycleId, BigInt(from), BigInt(to)])).transactionHash;
      } else if (c.phase === PHASE.Settled && !c.totalsVerified) {
        say("Zama's network is opening the three totals for the receipt. This can take up to 160 seconds.");
        const { values, proof } = await (await fhe()).decryptPublic([c.gross, c.cancelled, c.net]);
        say("Recording the receipt");
        hash = (await callClearing(me!, "verifyReceipt", [cycleId, ...values.map(BigInt), proof])).transactionHash;
      } else {
        return hash;
      }
    }
    throw new Error("The cycle did not move on. Reload the page and continue.");
  };

  const deadlineOver = Boolean(cycle && now > (cycle.phase === PHASE.Funding ? cycle.fundDeadline : cycle.submitDeadline));
  const mayAdvance = isOperator || deadlineOver;
  const pendingMatch = entries.some((entry) => entry.status === STATUS.AwaitingMatch);
  let nextStep: ReactNode = null;
  if (cycle && me) {
    if (cycle.phase === PHASE.Open || cycle.phase === PHASE.Netting) {
      nextStep = (
        <>
          <p>When everyone has filed and confirmed, {isOperator ? "you close" : "the operator closes"} submissions and the contract cancels the circular debt.</p>
          <div><button type="button" className="button primary" disabled={busy || (cycle.phase === PHASE.Open && !mayAdvance) || pendingMatch || cycle.participants.length < 3} onClick={() => go("Starting", advance)}>Close and compute the net</button></div>
          {pendingMatch && <p className="muted small-text">A match check is still pending.</p>}
        </>
      );
    } else if (cycle.phase === PHASE.Funding || cycle.phase === PHASE.FundingCheck || cycle.phase === PHASE.Settling || (cycle.phase === PHASE.Settled && !cycle.totalsVerified)) {
      nextStep = (
        <>
          <p>{waiting.length > 0 && cycle.phase === PHASE.Funding ? `Waiting for ${waiting.length} encrypted ${waiting.length === 1 ? "deposit" : "deposits"}.` : "All deposits are in. Check the funds and settle."}</p>
          <div><button type="button" className="button primary" disabled={busy || (cycle.phase === PHASE.Funding && !deadlineOver && (!isOperator || waiting.length > 0))} onClick={() => go("Starting", advance)}>{cycle.phase === PHASE.Settled ? "Publish the receipt totals" : "Settle the net"}</button></div>
        </>
      );
    }
  }
  const canExit = Boolean(cycle && deposited && !position?.paid && (cycle.phase === PHASE.Refused || cycle.phase === PHASE.Expired || (now > cycle.exitTime && cycle.phase < PHASE.Settling)));

  return (
    <div className="workspace">
      <h1>Workspace</h1>
      <div aria-live="polite">
        <AsyncNote state={job.state} retry={job.retry} />
        {job.state.status === "done" && job.state.value && <p className="note good"><span>Done.</span> <Tx hash={job.state.value}>See the transaction</Tx></p>}
      </div>

      <div className="columns">
        <section className="panel" aria-labelledby="who">
          <h2 id="who">Acting as</h2>
          {accounts.length > 0 && (
            <div className="accounts" role="group" aria-label="Accounts">
              {accounts.map((account) => (
                <button type="button" key={account.address} className="account" aria-pressed={account.address === me?.address} disabled={busy} onClick={() => setActive(account.address)}>
                  <span>{account.name}</span>
                  <code>{short(account.address)}</code>
                </button>
              ))}
            </div>
          )}
          {!wallet && <div><button type="button" className="button primary" disabled={busy} onClick={connect}>Connect a wallet</button></div>}
          {wallet && practice.length < 2 && (
            <>
              <p className="small-text">Testing alone? Practice companies are throwaway keys kept in this browser. They need 0.003 tBNB from your wallet for gas.</p>
              <div><button type="button" className="button" disabled={busy} onClick={createPractice}>Add 2 practice companies</button></div>
            </>
          )}
          {me && funds && (
            <dl className="facts">
              <div><dt>Gas</dt><dd>{(Number(funds.gas) / 1e18).toFixed(4)} tBNB</dd></div>
              <div><dt>cUSDC balance</dt><dd>{funds.hasMoney ? "encrypted" : "none yet"}</dd></div>
              <div><dt>Deposits allowed</dt><dd>{funds.allowed ? "yes" : "no"}</dd></div>
            </dl>
          )}
          {me && funds && funds.gas === 0n && !me.practice && (
            <p className="small-text">You need free test BNB. <a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer">Open the BNB Chain faucet</a></p>
          )}
          {me && funds && (!funds.hasMoney || !funds.allowed) && (
            <div><button type="button" className="button" disabled={busy || funds.gas === 0n} onClick={() => go("Getting test money", async (say) => { await getTestMoney(me, TEST_MONEY, say); return ""; })}>Get 100,000 test cUSDC</button></div>
          )}
        </section>

        <div className="workspace" style={{ paddingBlock: 0 }}>
          {!cycle && (
            <section className="panel" aria-labelledby="cycle-title">
              <h2 id="cycle-title">Clearing cycle</h2>
              {me ? <OpenCycle me={me} accounts={accounts} busy={busy} go={go} onOpened={showCycle} /> : <p>Connect a wallet to open a cycle, or enter a cycle number to look at one.</p>}
              <form className="form" onSubmit={(e) => { e.preventDefault(); const id = new FormData(e.currentTarget).get("id") as string; if (/^\d{1,18}$/.test(id)) showCycle(BigInt(id)); }}>
                <div className="field"><label htmlFor="cycle-id">Or go to a cycle by its number</label><input id="cycle-id" name="id" inputMode="numeric" autoComplete="off" /></div>
                <div><button className="button">Show the cycle</button></div>
              </form>
              {cycleId !== undefined && <p role="status">{loadProblem || `Reading cycle ${cycleId}`}</p>}
            </section>
          )}

          {cycle && (
            <>
              <section className="panel" aria-labelledby="cycle-title">
                <div className="receipt-head"><h2 id="cycle-title">Cycle {String(cycleId)}: {PHASES[cycle.phase]}</h2><button type="button" className="button small" disabled={busy} onClick={() => showCycle(undefined)}>Change</button></div>
                {cycle.phase <= PHASE.Settled && (
                  <ol className="phase-track">
                    {TRACK.map(([name, phases]) => <li key={name} className={cycle.phase > phases[0]! ? "done" : cycle.phase === phases[0] ? "now" : ""}>{name}</li>)}
                  </ol>
                )}
                <dl className="facts">
                  <div><dt>Companies joined</dt><dd>{cycle.participants.length}</dd></div>
                  <div><dt>Entries confirmed</dt><dd>{String(cycle.confirmedCount)} of {String(cycle.entryCount)}</dd></div>
                  {cycle.phase === PHASE.Open && <div><dt>Open until</dt><dd>{new Date(cycle.submitDeadline * 1000).toLocaleString()}</dd></div>}
                </dl>
                {cycle.phase === PHASE.Refused && <p>The deposits did not cover every debt, so nothing was settled. Every company can take its deposit back.</p>}
                {me && !joined && cycle.phase === PHASE.Open && <div><button type="button" className="button primary" disabled={busy} onClick={() => go("Joining", async () => (await callClearing(me, "join", [cycleId])).transactionHash)}>Join this cycle</button></div>}
                {nextStep}
                {canExit && <div><button type="button" className="button" disabled={busy} onClick={() => go("Returning your deposit", async () => (await callClearing(me!, "withdrawDeposit", [cycleId])).transactionHash)}>Take my deposit back</button></div>}
              </section>

              {cycle.totalsVerified && (
                <section className="receipt" aria-labelledby="receipt-title">
                  <div className="receipt-head"><div className="receipt-title"><Mark height={34} /><h2 id="receipt-title">Clearing receipt</h2></div><Origin kind="Live" /></div>
                  <dl>
                    <div><dt>Owed in total</dt><dd>{usdc(cycle.grossTotal)}</dd></div>
                    <div><dt>Cancelled</dt><dd>{usdc(cycle.cancelledTotal)}</dd></div>
                    <div className="total"><dt>Settled in cUSDC</dt><dd>{usdc(cycle.netTotal)}</dd></div>
                  </dl>
                </section>
              )}

              {joined && hasNet && (
                <section className="panel" aria-labelledby="net-title">
                  <h2 id="net-title">Your net</h2>
                  {net ? (
                    <p className="net-value">{net[0] > 0n ? `You pay ${usdc(net[0])}` : net[1] > 0n ? `You receive ${usdc(net[1])}` : "You pay nothing"}</p>
                  ) : (
                    <><p>Only this company can decrypt it.</p><div><button type="button" className="button primary" disabled={busy} onClick={reveal}>Reveal my net</button></div></>
                  )}
                  {cycle.phase === PHASE.Funding && !deposited && net && (
                    <>
                      <p className="small-text">Every company deposits, even when it owes nothing. That way a deposit does not show who is in debt.</p>
                      <div><button type="button" className="button primary" disabled={busy || !funds?.allowed} onClick={() => go(encryptNote, sendAmounts([net[0]], (handles, proof) => callClearing(me!, "deposit", [cycleId, handles[0], proof])))}>{net[0] > 0n ? `Deposit ${usdc(net[0])} cUSDC` : "Deposit an encrypted zero"}</button></div>
                      {!funds?.allowed && <p className="small-text">Get test cUSDC first.</p>}
                    </>
                  )}
                  {deposited && cycle.phase === PHASE.Funding && <p className="small-text">Your deposit is in.</p>}
                </section>
              )}

              {joined && (
                <section className="panel" aria-labelledby="entries-title">
                  <h2 id="entries-title">Your entries</h2>
                  {mine.length === 0 && <p className="muted">Nothing filed yet.</p>}
                  <ul className="entries">
                    {mine.map(({ entry, id }) => {
                      const other = entry.low === me!.address ? entry.high : entry.low;
                      const toConfirm = entry.status === STATUS.Proposed && entry.proposer !== me!.address && cycle.phase === PHASE.Open;
                      return (
                        <li key={id}>
                          <div className="entry-line"><strong>{nameOf(other)}</strong><span>{toConfirm ? "Waiting for you" : ENTRY_STATUS[entry.status]}</span></div>
                          {toConfirm && (
                            <>
                              <p className="small-text">Enter your own numbers. The contract compares them with theirs while both stay encrypted.</p>
                              <PairForm others={[]} fixed={other} nameOf={nameOf} busy={busy} submitLabel="Confirm with my numbers" onSubmit={(_, iOwe, theyOwe) => go(encryptNote, async (say) => {
                                // A retry after a slow match check must not answer the entry twice.
                                const { status } = await read<Entry>("getEntry", [cycleId, BigInt(id)]);
                                if (status === STATUS.Proposed) {
                                  await sendAmounts([iOwe, theyOwe], (handles, proof) => callClearing(me!, "confirmPair", [cycleId, BigInt(id), handles[0], handles[1], proof]))(say);
                                }
                                return openMatch(id, say);
                              })} />
                              <div><button type="button" className="button small" disabled={busy} onClick={() => go("Rejecting the entry", async () => (await callClearing(me!, "rejectPair", [cycleId, BigInt(id)])).transactionHash)}>Reject this entry</button></div>
                            </>
                          )}
                          {entry.status === STATUS.AwaitingMatch && <div><button type="button" className="button small" disabled={busy} onClick={() => go("Starting the match check", (say) => openMatch(id, say))}>Finish the match check</button></div>}
                        </li>
                      );
                    })}
                  </ul>
                  {cycle.phase === PHASE.Open && free.length > 0 && !deadlineOver && (
                    <>
                      <h3>File what you and another company owe each other</h3>
                      <PairForm key={`${netKey}-${mine.length}`} others={free} nameOf={nameOf} busy={busy} submitLabel="Encrypt and file" onSubmit={(other, iOwe, theyOwe) => go(encryptNote, sendAmounts([iOwe, theyOwe], (handles, proof) => callClearing(me!, "submitPair", [cycleId, other, handles[0], handles[1], proof])))} />
                    </>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
