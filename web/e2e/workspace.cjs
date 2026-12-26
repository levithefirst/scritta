// Plays one full live cycle through the real page: a wallet and three practice companies on BSC Testnet.
// It also reloads the page in the middle of a KMS wait and continues from there.
//
//   npm run build && npm run preview          in one terminal
//   node e2e/workspace.cjs [url]              needs Playwright, and a funded key in ../.env.testnet
//
// The key stays in this Node process. The page only sees a wallet provider, like a real extension.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { createWalletClient, http } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { bscTestnet } = require("viem/chains");

const url = process.argv[2] ?? "http://localhost:4173";
const shots = process.env.SHOTS;
const RPC = "https://bsc-testnet-rpc.publicnode.com";
const raw = readFileSync(join(__dirname, "../../.env.testnet"), "utf8").match(/DEPLOYER_PRIVATE_KEY=["']?(?:0x)?([0-9a-f]{64})/i)[1];
const account = privateKeyToAccount(`0x${raw}`);
const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(RPC) });
const started = Date.now();
const log = (text) => console.log(`${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s ${text}`);

async function provider(_source, { method, params }) {
  if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.address];
  if (method === "eth_sendTransaction") {
    const { to, data, value, gas } = params[0];
    return wallet.sendTransaction({ to, data, value: value ? BigInt(value) : undefined, gas: gas ? BigInt(gas) : undefined });
  }
  if (method === "eth_signTypedData_v4") {
    const { domain, types, primaryType, message } = JSON.parse(params[1]);
    delete types.EIP712Domain;
    return account.signTypedData({ domain, types, primaryType, message });
  }
  if (method === "wallet_switchEthereumChain") return null;
  return wallet.request({ method, params });
}

(async () => {
  const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" };
  const browser = await chromium.launch({ proxy });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" })).newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.TRACE) {
    page.on("response", (r) => r.url().includes("relayer") && log(`   ${r.request().method()} ${r.url().split("/v2/")[1]?.slice(0, 40)} ${r.status()} retry-after=${r.headers()["retry-after"] ?? "-"}`));
    page.on("requestfailed", (r) => log(`   failed ${r.url().slice(0, 80)} ${r.failure()?.errorText}`));
  }
  await page.exposeBinding("walletRequest", provider);
  await page.addInitScript(() => { window.ethereum = { request: (r) => window.walletRequest(r), on() {}, removeListener() {} }; });

  // Clicks a button and waits until the job it starts is over.
  const act = async (name, scope = page) => {
    const start = Date.now();
    await scope.getByRole("button", { name, exact: true }).first().click({ timeout: 40_000 });
    await page.waitForTimeout(300);
    await page.waitForFunction(() => !document.querySelector(".note.pending"), null, { timeout: 330_000 });
    const failed = page.locator(".workspace > div .note.failed");
    for (let tries = 0; tries < 4 && (await failed.count()) && /Nothing is lost/.test(await failed.first().innerText()); tries++) {
      log(`${name}: over the time budget, pressing Try again`);
      await failed.getByRole("button", { name: "Try again" }).click();
      await page.waitForTimeout(300);
      await page.waitForFunction(() => !document.querySelector(".note.pending"), null, { timeout: 330_000 });
    }
    if (await failed.count()) throw new Error(`${name}: ${await failed.first().innerText()}`);
    log(`${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  };
  const be = async (who) => { await page.locator(".account", { hasText: who }).click(); await page.waitForTimeout(1500); };
  const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
  const W = "Your wallet", P1 = "Practice company 1", P2 = "Practice company 2", P3 = "Practice company 3";
  const ALL = [W, P1, P2, P3];

  try {
    await page.goto(`${url}/app`);
    await shot("ws-0-start");
    await act("Connect a wallet");
    await act("Add 3 practice companies");
    for (const who of ALL) {
      await be(who);
      await page.waitForSelector("text=Deposits allowed");
      const money = page.getByRole("button", { name: "Get 100,000 test cUSDC" });
      if (await money.count()) await act("Get 100,000 test cUSDC");
    }
    await be(W);
    await act("Open a cycle");
    for (const who of ALL) { await be(who); await act("Join this cycle"); }

    // who files, with whom, I owe, they owe
    for (const [who, other, iOwe, theyOwe] of [[W, P1, "300", ""], [W, P2, "", "250"], [P1, P2, "200", "0"]]) {
      await be(who);
      const option = await page.locator("#other-new option", { hasText: other }).getAttribute("value");
      await page.selectOption("#other-new", option);
      await page.fill("#iowe-new", iOwe);
      await page.fill("#theyowe-new", theyOwe);
      if (who === P1) await shot("ws-1-file");
      await act("Encrypt and file");
    }
    for (const [who, other, iOwe, theyOwe] of [[P1, W, "0", "300"], [P2, W, "250", "0"], [P2, P1, "0", "200"]]) {
      await be(who);
      const entry = page.locator(".entries li", { hasText: other });
      await entry.locator("input").first().fill(iOwe);
      await entry.locator("input").nth(1).fill(theyOwe);
      await act("Confirm with my numbers", entry);
    }
    // P3 trades with nobody. Zero-padding is on by default, so finishing files its zeros, and the others
    // confirm them and signal ready in the same click. P3 signals last, when all its zeros are answered.
    for (const who of [P3, W, P1, P2]) { await be(who); await act("Zero-pad and finish"); }
    await shot("ws-1b-padded");
    await be(P3);
    await act("I have nothing left to file");
    await be(W);
    await act("Close and compute the net");
    for (const [who, expected] of [[W, "You pay 50"], [P1, "You receive 100"], [P2, "You pay 50"], [P3, "You pay nothing"]]) {
      await be(who);
      await act("Reveal my net");
      const net = await page.locator(".net-value").innerText();
      if (net !== expected) throw new Error(`${who}: "${net}", expected "${expected}"`);
      log(`${who}: ${net}`);
      if (who === W) await shot("ws-2-net");
      await act(expected === "You pay 50" ? "Deposit 50 cUSDC" : "Deposit an encrypted zero");
    }
    await be(W);
    await page.fill("#auditor", "0x000000000000000000000000000000000000dEaD");
    await page.getByRole("button", { name: "Grant the auditor view" }).click();
    await page.getByText("This access is permanent").waitFor();
    await shot("ws-2a-warning");
    await act("Grant permanent access");
    // Close the page while Zama's network is working, then continue.
    await page.getByRole("button", { name: "Settle the net" }).click();
    await page.waitForFunction(() => document.querySelector(".stage-track .now")?.textContent === "KMS proof", null, { timeout: 90_000 });
    await shot("ws-2b-kms");
    await page.reload();
    await act("Connect a wallet");
    await page.waitForSelector(".facts");
    await act("Continue");
    await page.waitForSelector(".receipt dl", { timeout: 20_000 });
    const totals = await page.locator(".receipt dd").allInnerTexts();
    if (totals.join() !== "750,650,100") throw new Error(`receipt shows ${totals}`);
    await shot("ws-3-receipt");
    log(`receipt ${totals.join(" / ")} at ${page.url()}`);
    for (const who of ALL) { await be(who); await act("Take my bond back"); }
    await be(W);
    await page.fill("#cap", "40"); // the net is 50, but it was not revealed after the reload
    await act("Reveal my net");
    await page.getByRole("button", { name: "Prove this limit" }).click();
    await page.getByText("Your net is above this limit").waitFor();
    await page.fill("#cap", "500");
    await act("Prove this limit");
    await page.getByText("net payable at most 500 cUSDC").waitFor();
    await shot("ws-4-limit");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 0) throw new Error(`page is ${overflow}px too wide`);
    if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
    log("PASS");
  } catch (error) {
    await shot("ws-failed");
    log(`FAIL ${error.message}`);
    console.log("console:", errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
