// Checks the receipt links on the home page and the seal toggle in the workspace. Reads only, sends nothing.
//   node web/e2e/receipt-link.cjs [http://localhost:4173]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const URL_ = process.argv[2] ?? "http://localhost:4173";
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" };
const ACCOUNT = "0xdE4deE4411C7A9F8350875596Fd7e480912E6dE1";

(async () => {
  const browser = await chromium.launch({ proxy: proxy || undefined });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] });
  const visit = async (path) => {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.errors = [];
    page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
    page.on("pageerror", (e) => page.errors.push(e.message));
    await page.goto(URL_ + path);
    return page;
  };
  const receipt = async (path, net, id) => {
    const page = await visit(path);
    await page.waitForSelector("#receipt-title");
    assert.match(await page.innerText("#receipt .figure"), new RegExp(`^${net}\\b`));
    await page.waitForTimeout(600);
    assert.ok(await page.locator("#receipt-title").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }) || !path.includes("#"), `${path} scrolls to the receipt`);
    await page.getByRole("button", { name: "Copy receipt link" }).click();
    await page.getByRole("button", { name: "Link copied" }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${URL_}/?cycle=${id}#receipt`);
    assert.deepEqual(page.errors, []);
    console.log(`ok ${path}`);
    return page;
  };
  try {
    await receipt("/", "15,000", 1);
    await receipt("/?cycle=1#receipt", "15,000", 1);
    await receipt("/?cycle=7#receipt", "700", 7);
    const six = await receipt("/?cycle=6#receipt", "100", 6);
    await six.getByRole("button", { name: "Run the 4-company demo" }).click();
    await six.waitForFunction(() => document.querySelector("#receipt .figure")?.textContent.startsWith("15,000"));
    console.log("ok the demo brings back its own receipt");
    const none = await visit("/?cycle=4#receipt");
    await none.getByText("Cycle 4 has no public receipt").waitFor();
    await none.getByRole("button", { name: "Show the demo receipt" }).click();
    await none.waitForSelector("#receipt-title");
    console.log("ok a cycle without a receipt says so");

    await context.addInitScript((account) => {
      window.ethereum = { on() {}, removeListener() {}, request: async ({ method }) => ({ eth_requestAccounts: [account], eth_accounts: [account], eth_chainId: "0x61" })[method] ?? null };
    }, ACCOUNT);
    const app = await visit("/app");
    await app.getByRole("button", { name: "Connect a wallet" }).click();
    const seal = app.getByLabel("Seal the three totals");
    assert.equal(await seal.isChecked(), false);
    await app.getByText("Off: after settlement everyone sees").waitFor();
    await seal.check();
    await app.getByText("Sealed: the totals stay encrypted for good").waitFor();
    console.log("ok seal toggle");
  } catch (error) {
    console.log(`FAIL ${error.message}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
