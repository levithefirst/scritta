import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { formatEther, getAddress, isAddress, parseEther, parseEventLogs, zeroAddress, type Address, type Hex } from "viem";
import { InFlight } from "../components/InFlight";
import { AsyncNote, CopyReceiptLink, Origin, Tx, useAsync } from "../components/ui";
import { addPractice, callClearing, connectWallet, getTestMoney, loadPractice, sendGas, type Account } from "../lib/accounts";
import { abi, CLEARING, CUSDC, ENTRY_STATUS, parseUsdc, PHASES, publicClient, read, short, tokenAbi, usdc, ZERO, type Bond, type Cycle, type Entry, type Position } from "../lib/chain";
import { fhe, useKeyState } from "../lib/preload";
import { loadStep, saveStep, withProof, type Saved, type Sealed, type Stage, type Step } from "../lib/progress";

const PHASE = { Open: 1, Netting: 2, Funding: 3, FundingCheck: 4, Settling: 5, Settled: 6, Refused: 7, Expired: 8 };
const STATUS = { Proposed: 1, AwaitingMatch: 2, Confirmed: 3 };
const TRACK: [string, number[]][] = [["Enter", [1]], ["Net", [2]], ["Deposit", [3]], ["Check", [4]], ["Settle", [5]]];
const TEST_MONEY = 100_000_000_000n; // 100,000 cUSDC
const PRACTICE_GAS = parseEther("0.0015");
const BOND = "0.0001"; // tBNB, a suggestion that anyone can change
const PRACTICE_COMPANIES = 3; // with your own wallet that makes the smallest cycle, 4 companies
const CYCLE_NUMBER = /^[1-9]\d{0,17}$/;

interface CycleState {
  id: bigint;
  cycle: Cycle;
  entries: Entry[];
  positions: Record<Address, Position>;
  ready: Address[];
  bonds: Record<Address, Bond>; // empty in a cycle without a bond
}

interface AccountState {
  gas: bigint;
  hasMoney: boolean;
  allowed: boolean;
}

async function readBond(id: bigint, company: Address): Promise<Bond> {
  const [bonded, isShort, covered] = await read<[boolean, boolean, Hex]>("getBond", [id, company]);
  return { bonded, short: isShort, covered };
}

async function loadCycle(id: bigint): Promise<CycleState> {
  const cycle = await read<Cycle>("getCycle", [id]);
  if (cycle.phase === 0) throw new Error(`Cycle ${id} does not exist.`);
  const [entries, positions, ready, bonds] = await Promise.all([
    Promise.all(Array.from({ length: Number(cycle.entryCount) }, (_, i) => read<Entry>("getEntry", [id, BigInt(i)]))),
    Promise.all(cycle.participants.map(async (p) => [p, await read<Position>("getPosition", [id, p])] as const)),
    Promise.all(cycle.participants.map(async (p) => ((await read<boolean>("isReady", [id, p])) ? [p] : []))),
    Promise.all((cycle.bond > 0n ? cycle.participants : []).map(async (p) => [p, await readBond(id, p)] as const)),
  ]);
  return { id, cycle, entries, positions: Object.fromEntries(positions), ready: ready.flat(), bonds: Object.fromEntries(bonds) };
}

async function loadAccount(address: Address): Promise<AccountState> {
  const [gas, balance, allowed] = await Promise.all([
    publicClient.getBalance({ address }),
    publicClient.readContract({ address: CUSDC, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [address] }),
    publicClient.readContract({ address: CUSDC, abi: tokenAbi, functionName: "isOperator", args: [address, CLEARING] }),
  ]);
  return { gas, hasMoney: balance !== ZERO, allowed };
}

type Say = (note: string, stage?: Stage) => void;
type Action = (say: Say) => Promise<string>;
/** A step passed along is remembered, so it survives a slow network or a reload. */
type Go = (note: string, action: Action, step?: Step & { sealed?: Sealed; since?: number; stage?: Stage }) => void;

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
  const [sealTotals, setSealTotals] = useState(false);
  const [bond, setBond] = useState(BOND);
  const [problem, setProblem] = useState("");
  const practice = accounts.map((a) => a.address).join("\n");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const list = (text || practice).split(/[\s,;]+/).filter(Boolean);
    const wrong = list.find((item) => !isAddress(item));
    if (wrong) return setProblem(`${wrong} is not an address.`);
    const invited = [...new Set(list.map((item) => getAddress(item)))];
    if (invited.length < 4 || invited.length > 20) return setProblem("Invite 4 to 20 different companies.");
    setProblem("");
    const wei = parseBond(bond);
    if (wei === undefined) return setProblem("Enter the bond as a plain number of tBNB up to 1, for example 0.0001, or 0 for none.");
    go("Opening the cycle", async () => {
      const receipt = await callClearing(me, "openCycle", [invited, 86_400, 86_400, 86_400, !sealTotals, wei]);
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
      <h3>Public or sealed totals</h3>
      <label className="check" htmlFor="seal-totals">
        <input id="seal-totals" type="checkbox" checked={sealTotals} aria-describedby="seal-hint" onChange={(e) => setSealTotals(e.target.checked)} />
        <span>Seal the three totals (<code>revealTotals = false</code>)</span>
      </label>
      <p id="seal-hint" className="muted small-text">{sealTotals
        ? "Sealed: the totals stay encrypted for good. Nobody can open them, not even the companies, so there will be no public receipt. This cannot be changed later."
        : "Off: after settlement everyone sees the group's total owed, cancelled and settled, with a public receipt. In a group of 4, two companies that share their numbers could subtract them and learn what the other two owe each other. Seal the totals if that matters to you."}</p>
      <div className="field">
        <label htmlFor="bond">Bond every company posts when it joins (tBNB)</label>
        <input id="bond" inputMode="decimal" autoComplete="off" value={bond} aria-describedby="bond-hint" onChange={(e) => setBond(e.target.value)} />
      </div>
      <p id="bond-hint" className="muted small-text">Everyone gets it back when the cycle settles or expires. If a company deposits too little, the cycle is refused and only that company loses its bond, to the others. That also makes public which company was short, never by how much. Enter 0 for no bond.</p>
      {problem && <p className="note failed" role="alert">{problem}</p>}
      <div><button className="button primary" disabled={busy}>Open a cycle</button></div>
    </form>
  );
}

/** Wei, or undefined when the text is not a plain amount up to 1 tBNB. */
function parseBond(text: string): bigint | undefined {
  const clean = text.trim();
  if (clean === "") return 0n;
  if (!/^\d(\.\d{1,18})?$/.test(clean)) return undefined;
  const wei = parseEther(clean);
  return wei <= parseEther("1") ? wei : undefined;
}

const netText = ([pays, receives]: [bigint, bigint], pay: string, receive: string) =>
  pays > 0n ? `${pay} ${usdc(pays)}` : receives > 0n ? `${receive} ${usdc(receives)}` : `${pay} nothing`;

export function Workspace() {
  const keyState = useKeyState();
  const [wallet, setWallet] = useState<Account>();
  const [practice, setPractice] = useState<Account[]>(loadPractice);
  const [active, setActive] = useState<Address>();
  const [cycleId, setCycleId] = useState<bigint | undefined>(() => {
    const id = new URLSearchParams(location.search).get("cycle");
    return id && CYCLE_NUMBER.test(id) ? BigInt(id) : undefined;
  });
  const [state, setState] = useState<CycleState>();
  const [loadProblem, setLoadProblem] = useState("");
  const [idProblem, setIdProblem] = useState("");
  const [saved, setSaved] = useState<Saved | undefined>(loadStep);
  const [auditor, setAuditor] = useState("");
  const [granting, setGranting] = useState<Address>(); // waits for a second, explicit yes
  const [auditorProblem, setAuditorProblem] = useState("");
  const [cap, setCap] = useState("");
  const [capProblem, setCapProblem] = useState("");
  const [proven, setProven] = useState<Record<string, [bigint, boolean][]>>({});
  const [padding, setPadding] = useState(true);
  const [tries, setTries] = useState(1);
  const [audited, setAudited] = useState<Address | "">("");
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

  const keep = (step: Saved | undefined) => { setSaved(step); saveStep(step); };
  const go: Go = (note, action, step) => {
    if (step) keep({ since: Date.now(), stage: 0, ...step });
    setTries(1);
    void job.run(note, async (say) => {
      const hash = await action((text, stage) => {
        say(text);
        const current = loadStep();
        if (step && current && stage !== undefined && current.stage !== stage) keep({ ...current, stage });
      });
      if (step) keep(undefined);
      await refresh();
      return hash;
    });
  };

  /** Opens public values. It asks again by itself while Zama's network is not done, and counts the tries. */
  const openPublic = async (handles: Hex[]) => {
    setTries(1);
    return (await fhe()).decryptPublic(handles, setTries);
  };

  const showCycle = (id: bigint | undefined) => {
    setGranting(undefined);
    setAuditorProblem("");
    setCapProblem("");
    setCycleId(id);
    setState(undefined);
    setLoadProblem("");
    setIdProblem("");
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
    go("Creating practice companies", async (say) => {
      const all = practice.length >= PRACTICE_COMPANIES ? practice : addPractice(PRACTICE_COMPANIES - practice.length);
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
  const ready = state?.id === cycleId ? state?.ready ?? [] : [];
  const live = new Set(mine.filter(({ entry }) => entry.status >= STATUS.Proposed && entry.status <= STATUS.Confirmed).flatMap(({ entry }) => [entry.low, entry.high]));
  const waitingForMe = mine.some(({ entry }) => entry.status === STATUS.Proposed && entry.proposer !== me?.address);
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

  // The ciphertext is saved before it is sent, so a reload does not have to encrypt again.
  const seal = async (amounts: bigint[], say: Say): Promise<Sealed> => {
    say(encryptNote, 0);
    const sealed = await (await fhe()).encryptAmounts(me!.wallet, me!.ethereum, amounts);
    const current = loadStep();
    if (current && current.kind !== "pad") keep({ ...current, sealed });
    say("Encrypted. Sending the transaction to BSC Testnet", 1);
    return sealed;
  };
  const step = (kind: Step["kind"], more: Partial<Step> = {}) => ({ kind, cycle: String(cycleId), account: me!.address, ...more });

  const openMatches = async (ids: number[], say: Say) => {
    say("Zama's network is checking that both sides match. This can take up to 160 seconds.", 2);
    const matches = await Promise.all(ids.map(async (id) => (await read<Entry>("getEntry", [cycleId, BigInt(id)])).matched));
    return withProof(matches, () => openPublic(matches), async (values, proof) => {
      say("Recording the signed result", 1);
      return (await callClearing(me!, "resolveMatches", [cycleId, ids.map(BigInt), values.map(Boolean), proof])).transactionHash;
    });
  };

  // Each of these looks at the chain first, so running one again never does a thing twice.
  const fileEntry = (other: Address, amounts: () => Promise<bigint[]> | bigint[], sealed?: Sealed): Action => async (say) => {
    const now = await loadCycle(cycleId!);
    const exists = now.entries.some((e) => e.status >= STATUS.Proposed && e.status <= STATUS.Confirmed && [e.low, e.high].includes(other) && [e.low, e.high].includes(me!.address));
    if (exists) return "";
    const { handles, proof } = sealed ?? await seal(await amounts(), say);
    say("Sending the transaction to BSC Testnet", 1);
    return (await callClearing(me!, "submitPair", [cycleId, other, handles[0], handles[1], proof])).transactionHash;
  };
  const confirmEntry = (id: number, amounts: () => bigint[], sealed?: Sealed): Action => async (say) => {
    const { status } = await read<Entry>("getEntry", [cycleId, BigInt(id)]);
    if (status === STATUS.Proposed) {
      const { handles, proof } = sealed ?? await seal(amounts(), say);
      say("Sending the transaction to BSC Testnet", 1);
      await callClearing(me!, "confirmPair", [cycleId, BigInt(id), handles[0], handles[1], proof]);
    } else if (status !== STATUS.AwaitingMatch) return "";
    return openMatches([id], say);
  };
  const deposit = (amount: () => bigint, sealed?: Sealed): Action => async (say) => {
    if ((await read<Position>("getPosition", [cycleId, me!.address])).deposited !== ZERO) return "";
    const { handles, proof } = sealed ?? await seal([amount()], say);
    say("Sending the transaction to BSC Testnet", 1);
    return (await callClearing(me!, "deposit", [cycleId, handles[0], proof])).transactionHash;
  };

  /**
   * Files an encrypted zero with every company that has no entry with this one, and confirms the
   * zeros others filed. A claim that is not zero is left for the person to answer. Every zero gets
   * its own proof, because a shared proof would show which entries belong together.
   */
  const zeroPad: Action = async (say) => {
    const now = await loadCycle(cycleId!);
    const own = now.entries.map((entry, id) => ({ entry, id })).filter(({ entry: e }) => (e.low === me!.address || e.high === me!.address) && e.status >= STATUS.Proposed && e.status <= STATUS.Confirmed);
    const claims = own.filter(({ entry }) => entry.status === STATUS.Proposed && entry.proposer !== me!.address);
    let hash = "";
    if (claims.length > 0) {
      say("Reading the entries that wait for you. Sign the read permit if your wallet asks.", 0);
      const values = await (await fhe()).decryptOwn(me!.wallet, me!.ethereum, claims.flatMap(({ entry }) => [entry.lowOwes, entry.highOwes]), CLEARING);
      const zeros = claims.filter((_, i) => values[2 * i] === 0n && values[2 * i + 1] === 0n);
      for (const [i, { id }] of zeros.entries()) {
        const { handles, proof } = await seal([0n, 0n], (_, stage) => say(`Confirming zero ${i + 1} of ${zeros.length}`, stage));
        hash = (await callClearing(me!, "confirmPair", [cycleId, BigInt(id), handles[0], handles[1], proof])).transactionHash;
      }
    }
    const met = new Set(own.flatMap(({ entry }) => [entry.low, entry.high]));
    const missing = now.cycle.participants.filter((p) => p !== me!.address && !met.has(p));
    for (const [i, other] of missing.entries()) {
      const { handles, proof } = await seal([0n, 0n], (_, stage) => say(`Filing zero ${i + 1} of ${missing.length}`, stage));
      hash = (await callClearing(me!, "submitPair", [cycleId, other, handles[0], handles[1], proof])).transactionHash;
    }
    const open = (await loadCycle(cycleId!)).entries.flatMap((e, id) => (e.status === STATUS.AwaitingMatch && (e.low === me!.address || e.high === me!.address) ? [id] : []));
    return open.length > 0 ? openMatches(open, say) : hash;
  };

  const reveal = () => go("Decrypting your own net. Sign the read permit if your wallet asks, then allow up to 40 seconds.", async () => {
    const values = await (await fhe()).decryptOwn(me!.wallet, me!.ethereum, [position!.netPayable, position!.netReceivable], CLEARING);
    setNets((all) => ({ ...all, [netKey]: [values[0]!, values[1]!] }));
    return "";
  });

  const readAsAuditor = (company: Address) => go("Decrypting the net you were granted. Sign the read permit if your wallet asks.", async () => {
    const { netPayable, netReceivable } = state!.positions[company]!;
    const values = await (await fhe()).decryptOwn(me!.wallet, me!.ethereum, [netPayable, netReceivable], CLEARING);
    setNets((all) => ({ ...all, [`${cycleId}-${company}-audit-${me!.address}`]: [values[0]!, values[1]!] }));
    return "";
  });

  /** Zeros for the pairs that owe nothing, then "ready", unless someone still has to answer an entry. */
  const finishFiling: Action = async (say) => {
    let hash = padding ? await zeroPad(say) : "";
    const now = await loadCycle(cycleId!);
    const unanswered = now.entries.some((e) => (e.low === me!.address || e.high === me!.address) && (e.status === STATUS.Proposed || e.status === STATUS.AwaitingMatch));
    if (now.cycle.phase !== PHASE.Open || now.ready.includes(me!.address) || (padding && unanswered)) return hash;
    say("Signalling that you are ready", 1);
    hash = (await callClearing(me!, "signalReady", [cycleId])).transactionHash;
    return hash;
  };

  /** One public bit: this company's net payable was at most the limit. The net itself stays encrypted. */
  const proveCap = (limit: bigint): Action => async (say) => {
    const ask = () => read<[Hex, boolean, boolean]>("getNetProof", [cycleId, me!.address, limit]);
    let hash = "";
    let [bit, opened, result] = await ask();
    if (bit === ZERO) {
      say("Asking the contract to compare your encrypted net with the limit", 1);
      hash = (await callClearing(me!, "proveNetAtMost", [cycleId, limit])).transactionHash;
      [bit, opened, result] = await ask();
    }
    if (!opened) {
      say("Zama's network is opening the one-bit answer. This can take up to 160 seconds.", 2);
      hash = await withProof([bit], () => openPublic([bit]), async ([value], proof) => {
        result = Boolean(value);
        say("Recording the signed answer", 3);
        return (await callClearing(me!, "finalizeNetProof", [cycleId, me!.address, limit, result, proof])).transactionHash;
      });
    }
    setProven((all) => ({ ...all, [netKey]: [...(all[netKey] ?? []).filter(([known]) => known !== limit), [limit, result]] }));
    return hash;
  };

  // Every step reads the phase again, so a stopped run continues where it left off.
  const advance: Action = async (say) => {
    let hash = "";
    for (let guard = 0; guard < 40; guard++) {
      const { cycle: c } = await loadCycle(cycleId!);
      if (c.phase === PHASE.Open) {
        say("Closing submissions", 1);
        hash = (await callClearing(me!, "closeSubmissions", [cycleId])).transactionHash;
      } else if (c.phase === PHASE.Netting) {
        say("Cancelling circular debt on encrypted amounts", 1);
        hash = (await callClearing(me!, "computeNetting", [cycleId, 20n])).transactionHash;
        if ((await loadCycle(cycleId!)).cycle.phase === PHASE.Funding) return hash;
      } else if (c.phase === PHASE.Funding) {
        say("Checking on encrypted balances that every deposit is enough", 1);
        hash = (await callClearing(me!, "requestSettlement", [cycleId])).transactionHash;
      } else if (c.phase === PHASE.FundingCheck) {
        say("Zama's network is opening the one-bit funding result. This can take up to 160 seconds.", 2);
        hash = await withProof([c.funded], () => openPublic([c.funded]), async (values, proof) => {
          say("Recording the signed result", 1);
          return (await callClearing(me!, "finalizeFunding", [cycleId, Boolean(values[0]), proof])).transactionHash;
        });
      } else if (c.phase === PHASE.Settling) {
        const { positions } = await loadCycle(cycleId!);
        const from = c.participants.findIndex((p) => !positions[p]!.paid);
        const to = Math.min(from + 5, c.participants.length);
        say("Settling the net in confidential cUSDC", 3);
        hash = (await callClearing(me!, "settle", [cycleId, BigInt(from), BigInt(to)])).transactionHash;
      } else if (c.phase === PHASE.Settled && c.revealTotals && !c.totalsVerified) {
        say("Zama's network is opening the three totals for the receipt. This can take up to 160 seconds.", 2);
        const totals = [c.gross, c.cancelled, c.net] as Hex[];
        hash = await withProof(totals, () => openPublic(totals), async (values, proof) => {
          say("Recording the receipt", 3);
          return (await callClearing(me!, "verifyReceipt", [cycleId, ...values, proof])).transactionHash;
        });
      } else if (c.phase === PHASE.Refused && c.bond > 0n && !c.shortfallKnown && Date.now() / 1000 < c.bondRelease) {
        say("Zama's network is opening one bit per company: did it deposit enough. This can take up to 160 seconds.", 2);
        const covered = (await Promise.all(c.participants.map((p) => readBond(cycleId!, p)))).map((bond) => bond.covered);
        hash = await withProof(covered, () => openPublic(covered), async (values, proof) => {
          say("Recording the signed result", 3);
          return (await callClearing(me!, "resolveShortfall", [cycleId, values.map(Boolean), proof])).transactionHash;
        });
      } else {
        return hash;
      }
    }
    throw new Error("The cycle did not move on. Reload the page and continue.");
  };

  const blocked = !saved ? ""
    : String(cycleId) !== saved.cycle ? `This step belongs to cycle ${saved.cycle}. Open that cycle to continue.`
    : !accounts.some((a) => a.address === saved.account) ? `This step belongs to ${short(saved.account)}. Connect that wallet to continue.`
    : me?.address !== saved.account ? `Switch to ${nameOf(saved.account)} to continue.`
    : ["file", "confirm", "deposit"].includes(saved.kind) && !saved.sealed && saved.stage === 0
      ? "The page closed before your amounts were encrypted. They were never stored, so forget this step and enter them again." : "";
  const continueStep = () => {
    if (!saved) return;
    const gone = () => { throw new Error("Enter your amounts again."); };
    const action = saved.kind === "file" ? fileEntry(saved.other!, gone, saved.sealed)
      : saved.kind === "confirm" ? confirmEntry(saved.entry!, gone, saved.sealed)
      : saved.kind === "match" ? (say: Say) => openMatches([saved.entry!], say)
      : saved.kind === "deposit" ? deposit(gone, saved.sealed)
      : saved.kind === "pad" ? finishFiling
      : saved.kind === "prove" ? proveCap(BigInt(saved.cap!)) : advance;
    go("Continuing", action, saved);
  };

  const deadlineOver = Boolean(cycle && now > (cycle.phase === PHASE.Funding ? cycle.fundDeadline : cycle.submitDeadline));
  const allReady = Boolean(cycle && cycle.readyCount === cycle.invitedCount);
  const amReady = Boolean(me && ready.includes(me.address));
  const toPad = padding && (free.length > 0 || waitingForMe);
  const unanswered = mine.filter(({ entry }) => entry.status === STATUS.Proposed && entry.proposer === me?.address).length;
  const pendingMatch = entries.some((entry) => entry.status === STATUS.AwaitingMatch);
  let nextStep: ReactNode = null;
  if (cycle && me) {
    if (cycle.phase === PHASE.Open || cycle.phase === PHASE.Netting) {
      nextStep = (
        <>
          <p>Anyone can close the books once all invited companies are ready, or after the deadline. Nobody can close them earlier, not even the operator.</p>
          <div className="row">
            {joined && cycle.phase === PHASE.Open && !deadlineOver && !amReady && <button type="button" className="button" disabled={busy || pendingMatch} onClick={() => go("Preparing", finishFiling, step("pad"))}>{toPad ? "Zero-pad and finish" : "I have nothing left to file"}</button>}
            <button type="button" className="button primary" disabled={busy || (cycle.phase === PHASE.Open && !allReady && !deadlineOver) || pendingMatch || cycle.participants.length < 4} onClick={() => go("Starting", advance, step("advance"))}>Close and compute the net</button>
          </div>
          {pendingMatch && <p className="muted small-text">A match check is still pending.</p>}
          {joined && unanswered > 0 && <p className="muted small-text">{unanswered} of your {unanswered === 1 ? "entries waits" : "entries wait"} for the other side. Finish after they answer, because every answer clears your signal.</p>}
        </>
      );
    } else if (cycle.phase === PHASE.Funding || cycle.phase === PHASE.FundingCheck || cycle.phase === PHASE.Settling || (cycle.phase === PHASE.Settled && cycle.revealTotals && !cycle.totalsVerified)) {
      nextStep = (
        <>
          <p>{waiting.length > 0 && cycle.phase === PHASE.Funding ? `Waiting for ${waiting.length} encrypted ${waiting.length === 1 ? "deposit" : "deposits"}.` : "All deposits are in. Check the funds and settle."}</p>
          <div><button type="button" className="button primary" disabled={busy || (cycle.phase === PHASE.Funding && !deadlineOver && (!isOperator || waiting.length > 0))} onClick={() => go("Starting", advance, step("advance"))}>{cycle.phase === PHASE.Settled ? "Publish the receipt totals" : "Settle the net"}</button></div>
        </>
      );
    } else if (cycle.phase === PHASE.Refused && cycle.bond > 0n && !cycle.shortfallKnown && now < cycle.bondRelease) {
      nextStep = (
        <>
          <p>The bonds wait for one answer: which company deposited too little. If nobody asks, every bond goes back after {new Date(cycle.bondRelease * 1000).toLocaleString()}.</p>
          <div><button type="button" className="button primary" disabled={busy} onClick={() => go("Starting", advance, step("advance"))}>Find out who was short</button></div>
        </>
      );
    }
  }
  const bond = me && state?.id === cycleId ? state?.bonds[me.address] : undefined;
  const canTakeBond = Boolean(cycle && bond?.bonded && (cycle.phase === PHASE.Settled || cycle.phase === PHASE.Expired
    || (cycle.phase === PHASE.Refused && (cycle.shortfallKnown ? !bond.short : now >= cycle.bondRelease))
    || (cycle.phase < PHASE.Settling && now > cycle.exitTime)));
  const canExit = Boolean(cycle && deposited && !position?.paid && (cycle.phase === PHASE.Refused || cycle.phase === PHASE.Expired || (now > cycle.exitTime && cycle.phase < PHASE.Settling)));

  return (
    <div className="workspace">
      <header className="page-head"><h1>Workspace</h1><p className="lead">Enter what you owe, confirm what others owe, settle the difference. Your amounts are encrypted in this browser.</p></header>
      {saved && <InFlight step={saved} running={busy} tries={tries} blocked={blocked} onContinue={continueStep} onForget={() => keep(undefined)} />}
      <div aria-live="polite">
        <AsyncNote state={job.state} retry={job.retry} clock={!saved} />
        {job.state.status === "done" && job.state.value && <p className="note good"><span>Done.</span> <Tx hash={job.state.value}>See the transaction</Tx></p>}
      </div>

      <div className="columns">
        <section className="card" aria-labelledby="who">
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
          {wallet && practice.length < PRACTICE_COMPANIES && (
            <>
              <p className="small-text">Testing alone? Practice companies are throwaway keys kept in this browser. They need 0.0045 tBNB from your wallet for gas.</p>
              <div><button type="button" className="button" disabled={busy} onClick={createPractice}>Add {PRACTICE_COMPANIES} practice companies</button></div>
            </>
          )}
          {me && funds && (
            <dl className="lines facts">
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
          <p className="small-text aside-note">Wrapping USDC into cUSDC shows the amount to everyone. Do not wrap the exact sum you are about to deposit. Keep a larger cUSDC balance that you wrapped earlier.</p>
        </section>

        <div className="sheets">
          {!cycle && (
            <section className="card" aria-labelledby="cycle-title">
              <h2 id="cycle-title">Clearing cycle</h2>
              {me ? <OpenCycle me={me} accounts={accounts} busy={busy} go={go} onOpened={showCycle} /> : <p>Connect a wallet to open a cycle, or enter a cycle number to look at one. Whoever opens a cycle can seal its three totals, so that they never become public.</p>}
              <form className="form" noValidate onSubmit={(e) => {
                e.preventDefault();
                const id = (new FormData(e.currentTarget).get("id") as string).trim();
                if (CYCLE_NUMBER.test(id)) return showCycle(BigInt(id));
                showCycle(undefined); // also clears what an earlier number reported
                setIdProblem("Enter a whole cycle number, for example 1.");
              }}>
                <div className="field"><label htmlFor="cycle-id">Or go to a cycle by its number</label><input id="cycle-id" name="id" inputMode="numeric" autoComplete="off" aria-invalid={Boolean(idProblem)} aria-describedby={idProblem ? "cycle-id-problem" : undefined} onChange={() => setIdProblem("")} /></div>
                {idProblem && <p id="cycle-id-problem" className="note failed" role="alert">{idProblem}</p>}
                <div><button className="button">Show the cycle</button></div>
              </form>
              <div className="settled-links"><span className="muted small-text">Settled cycles anyone can read:</span>{[1n, 6n, 7n].map((id) => <button type="button" className="button small" key={String(id)} onClick={() => showCycle(id)}>Cycle {String(id)}</button>)}</div>
              {cycleId !== undefined && <p role="status">{loadProblem || `Reading cycle ${cycleId}`}</p>}
            </section>
          )}

          {cycle && (
            <>
              <section className="card" aria-labelledby="cycle-title">
                <div className="card-head"><h2 id="cycle-title">Cycle {String(cycleId)}: {PHASES[cycle.phase]}</h2><button type="button" className="button small" disabled={busy} onClick={() => showCycle(undefined)}>Change</button></div>
                {cycle.phase <= PHASE.Settled && (
                  <ol className="phase-track">
                    {TRACK.map(([name, phases]) => <li key={name} className={cycle.phase > phases[0]! ? "done" : cycle.phase === phases[0] ? "now" : ""}>{name}</li>)}
                  </ol>
                )}
                <dl className="lines facts">
                  <div><dt>Companies joined</dt><dd>{cycle.participants.length}</dd></div>
                  <div><dt>Entries confirmed</dt><dd>{String(cycle.confirmedCount)} of {String(cycle.entryCount)}</dd></div>
                  {cycle.phase === PHASE.Open && <div><dt>Ready to close</dt><dd>{cycle.readyCount} of {cycle.invitedCount}</dd></div>}
                  <div><dt>Totals after settlement</dt><dd>{cycle.revealTotals ? "public" : "sealed for good"}</dd></div>
                  <div><dt>Bond per company</dt><dd>{cycle.bond > 0n ? `${formatEther(cycle.bond)} tBNB` : "none"}</dd></div>
                  {cycle.phase === PHASE.Open && <div><dt>Open until</dt><dd>{new Date(cycle.submitDeadline * 1000).toLocaleString()}</dd></div>}
                </dl>
                {cycle.phase === PHASE.Settled && !cycle.revealTotals && <p>The net is settled. The totals of this cycle stay encrypted for good.</p>}
                {cycle.phase === PHASE.Refused && <p>The deposits did not cover every debt, so nothing was settled. Every company can take its deposit back.</p>}
                {cycle.phase === PHASE.Refused && bond?.short && <p>This company deposited too little, so its bond was split among the others.</p>}
                {me && !joined && cycle.phase === PHASE.Open && <div><button type="button" className="button primary" disabled={busy} onClick={() => go("Joining", async () => (await callClearing(me, "join", [cycleId], cycle.bond)).transactionHash)}>Join this cycle</button></div>}
                {nextStep}
                {canExit && <div><button type="button" className="button" disabled={busy} onClick={() => go("Returning your deposit", async () => (await callClearing(me!, "withdrawDeposit", [cycleId])).transactionHash)}>Take my deposit back</button></div>}
                {canTakeBond && <div><button type="button" className="button" disabled={busy} onClick={() => go("Returning your bond", async () => (await callClearing(me!, "withdrawBond", [cycleId])).transactionHash)}>Take my bond back</button></div>}
              </section>

              {cycle.totalsVerified && (
                <section className="card receipt" aria-labelledby="receipt-title">
                  <div className="card-head"><h2 id="receipt-title">Clearing receipt</h2><Origin kind="Live" /></div>
                  <dl className="lines slip">
                    <div><dt>Owed in total</dt><dd>{usdc(cycle.grossTotal)}</dd></div>
                    <div><dt>Cancelled</dt><dd>{usdc(cycle.cancelledTotal)}</dd></div>
                    <div className="total"><dt>Settled in cUSDC</dt><dd>{usdc(cycle.netTotal)}</dd></div>
                  </dl>
                  <div className="row"><CopyReceiptLink cycleId={cycleId!} /></div>
                </section>
              )}

              {joined && hasNet && (
                <section className="card" aria-labelledby="net-title">
                  <h2 id="net-title">Your net</h2>
                  {net ? (
                    <p className="net-value">{netText(net, "You pay", "You receive")}</p>
                  ) : (
                    <><p>Only this company can decrypt it.</p><div><button type="button" className="button primary" disabled={busy} onClick={reveal}>Reveal my net</button></div></>
                  )}
                  {cycle.phase === PHASE.Funding && !deposited && net && (
                    <>
                      <p className="small-text">Every company deposits, even when it owes nothing. That way a deposit does not show who is in debt.</p>
                      <div><button type="button" className="button primary" disabled={busy || !funds?.allowed} onClick={() => go(encryptNote, deposit(() => net[0]), step("deposit"))}>{net[0] > 0n ? `Deposit ${usdc(net[0])} cUSDC` : "Deposit an encrypted zero"}</button></div>
                      {!funds?.allowed && <p className="small-text">Get test cUSDC first.</p>}
                    </>
                  )}
                  {deposited && cycle.phase === PHASE.Funding && <p className="small-text">Your deposit is in.</p>}
                </section>
              )}

              {joined && cycle.phase === PHASE.Settled && (
                <section className="card" aria-labelledby="cap-title">
                  <div className="card-head"><h2 id="cap-title">Show an auditor a limit, not your net</h2><span className="recommended">Recommended</span></div>
                  <p>Start here for an auditor, a bank or a partner. It proves that you had to pay at most a sum you choose in this cycle. One signed bit becomes public, yes or no. Your exact net stays encrypted.</p>
                  <form className="form" noValidate onSubmit={(e) => {
                    e.preventDefault();
                    const limit = cap.trim() ? parseUsdc(cap) : undefined;
                    if (limit === undefined) return setCapProblem("Enter the limit as a plain number, for example 1000.");
                    if (net && net[0] > limit) return setCapProblem("Your net is above this limit, so the public answer would be no. Choose a higher limit.");
                    setCapProblem("");
                    go("Preparing the proof", proveCap(limit), step("prove", { cap: String(limit) }));
                  }}>
                    <div className="field"><label htmlFor="cap">I paid at most (cUSDC)</label><input id="cap" inputMode="decimal" autoComplete="off" value={cap} aria-invalid={Boolean(capProblem)} aria-describedby="cap-hint" onChange={(e) => { setCap(e.target.value); setCapProblem(""); }} /></div>
                    <p id="cap-hint" className="small-text">The limit is public, and so is a no. Pick one round number well above your net, because several limits together would narrow it down.</p>
                    {capProblem && <p className="note failed" role="alert">{capProblem}</p>}
                    <div><button className="button primary" disabled={busy}>Prove this limit</button></div>
                  </form>
                  {(proven[netKey] ?? []).map(([limit, holds]) => (
                    <p key={String(limit)} className="proven"><strong>{holds ? "Proven" : "Not true"}:</strong> net payable at most {usdc(limit)} cUSDC in cycle {String(cycleId)}, signed by Zama's network and recorded on-chain.</p>
                  ))}
                </section>
              )}

              {me && cycle.phase >= PHASE.Funding && state!.positions[cycle.participants[0]!]?.netPayable !== ZERO && (
                <section className="card" aria-labelledby="auditor-title">
                  <h2 id="auditor-title">{joined ? "Exception: open your exact net" : "Auditor view"}</h2>
                  {joined ? (
                    <form className="form" noValidate onSubmit={(e) => {
                      e.preventDefault();
                      const to = auditor.trim();
                      const valid = isAddress(to) && getAddress(to) !== zeroAddress;
                      setAuditorProblem(valid ? "" : "Enter the auditor's address, 0x followed by 40 characters.");
                      setGranting(valid ? getAddress(to) : undefined);
                    }}>
                      <p>{cycle.phase === PHASE.Settled ? "Prove a limit instead if you can: see the card above." : "Most auditors only need a limit. Once the cycle has settled, you can prove one here without opening your net."} Use this only when an auditor must have the exact number.</p>
                      <p>Let one auditor read one number: your own net in cycle {String(cycleId)}. They see no entry, no gross sum, no other company and no other cycle.</p>
                      <div className="field"><label htmlFor="auditor">Auditor's address</label><input id="auditor" value={auditor} autoComplete="off" spellCheck={false} placeholder="0x..." aria-invalid={Boolean(auditorProblem)} aria-describedby={auditorProblem ? "auditor-problem" : undefined} onChange={(e) => { setAuditor(e.target.value); setGranting(undefined); setAuditorProblem(""); }} /></div>
                      {auditorProblem && <p id="auditor-problem" className="note failed" role="alert">{auditorProblem}</p>}
                      {granting ? (
                        <div className="warning" role="alert">
                          <strong>This access is permanent</strong>
                          <p><code>{short(granting, 8, 6)}</code> will be able to read your net in cycle {String(cycleId)} for good. Zama's permissions have no removal: you, Scritta and Zama cannot take it back later.</p>
                          <div className="row">
                            <button type="button" className="button primary" disabled={busy} onClick={() => {
                              const to = granting;
                              setGranting(undefined);
                              go("Granting the auditor view", async () => (await callClearing(me, "grantAuditorView", [cycleId, to])).transactionHash);
                            }}>Grant permanent access</button>
                            <button type="button" className="button" onClick={() => setGranting(undefined)}>Cancel</button>
                          </div>
                        </div>
                      ) : <div><button className="button" disabled={busy}>Grant the auditor view</button></div>}
                    </form>
                  ) : (
                    <form className="form" onSubmit={(e) => { e.preventDefault(); if (audited) readAsAuditor(audited); }}>
                      <p>If a company granted you its auditor view, you can read its net here.</p>
                      <div className="field">
                        <label htmlFor="audited">Company</label>
                        <select id="audited" value={audited} onChange={(e) => setAudited(e.target.value as Address)}>
                          <option value="">Choose</option>
                          {cycle.participants.map((p) => <option key={p} value={p}>{nameOf(p)}</option>)}
                        </select>
                      </div>
                      <div><button className="button" disabled={busy || !audited}>Read its net</button></div>
                      {audited && nets[`${cycleId}-${audited}-audit-${me.address}`] && <p className="net-value">{netText(nets[`${cycleId}-${audited}-audit-${me.address}`]!, "It pays", "It receives")}</p>}
                    </form>
                  )}
                </section>
              )}

              {joined && (
                <section className="card" aria-labelledby="entries-title">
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
                              <PairForm others={[]} fixed={other} nameOf={nameOf} busy={busy} submitLabel="Confirm with my numbers" onSubmit={(_, iOwe, theyOwe) => go(encryptNote, confirmEntry(id, () => [iOwe, theyOwe]), step("confirm", { entry: id }))} />
                              <div><button type="button" className="button small" disabled={busy} onClick={() => go("Rejecting the entry", async () => (await callClearing(me!, "rejectPair", [cycleId, BigInt(id)])).transactionHash)}>Reject this entry</button></div>
                            </>
                          )}
                          {entry.status === STATUS.AwaitingMatch && <div><button type="button" className="button small" disabled={busy} onClick={() => go("Starting the match check", (say) => openMatches([id], say), step("match", { entry: id }))}>Finish the match check</button></div>}
                        </li>
                      );
                    })}
                  </ul>
                  {cycle.phase === PHASE.Open && !deadlineOver && (free.length > 0 || waitingForMe) && (
                    <div className="form">
                      <h3>Hide who you trade with</h3>
                      <label className="check" htmlFor="zero-pad">
                        <input id="zero-pad" type="checkbox" checked={padding} onChange={(e) => setPadding(e.target.checked)} />
                        <span>Zero-pad all pairs</span>
                      </label>
                      <p className="small-text">{padding
                        ? "Anyone can see which pairs filed an entry. When you finish, an encrypted zero is filed with every company you have no entry with, and the zeros others filed with you are confirmed. Claims that are not zero stay for you to answer. File your real entries around the same time, because a burst of transactions can be recognised."
                        : "Off: everyone can see which companies you filed an entry with, and which you did not. The amounts stay hidden."}</p>
                    </div>
                  )}
                  {cycle.phase === PHASE.Open && free.length > 0 && !deadlineOver && (
                    <>
                      <h3>File what you and another company owe each other</h3>
                      <PairForm key={`${netKey}-${mine.length}`} others={free} nameOf={nameOf} busy={busy} submitLabel="Encrypt and file" onSubmit={(other, iOwe, theyOwe) => go(encryptNote, fileEntry(other, () => [iOwe, theyOwe]), step("file", { other }))} />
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
