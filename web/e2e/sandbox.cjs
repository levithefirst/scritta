// Checks the "Try your own 4-company loop" calculator in a real browser. No wallet, no key, no network needed.
//
//   npm run build && npm run preview          in one terminal
//   node e2e/sandbox.cjs [url]                needs Playwright
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const url = process.argv[2] ?? "http://localhost:4173";
const RULE = "Use whole numbers 0 or higher.";
const BAD = ["-500", "1.5", "1e3", "<script>alert(1)</script>", "abc", "1,5", "1 000", "$20", "+5"];
const GOOD = { "0": "0", "007": "7", "28000": "28,000", "28,000": "28,000", " 42 ": "42", "999999999": "999,999,999", "": "0" };
const PRESETS = { "DAO treasury ring": "245,000", "Market-maker netting": "3,125,000", "Agency loop": "71,000" };

async function check(browser, width, theme) {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
  if (theme === "dark") await page.addInitScript(() => localStorage.setItem("scritta-theme", "dark"));
  const errors = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  const cell = page.locator(".books input").first();
  const note = page.locator("#try-problem");
  const owed = page.locator(".sandbox-result dd").first();
  const press = (name) => page.locator("#try").getByRole("button", { name }).click();
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");

  for (const text of BAD) {
    await press("Agency loop");
    await cell.click();
    await cell.press("ControlOrMeta+a");
    await page.keyboard.insertText(text); // arrives in one piece, like a paste
    await cell.blur();
    assert.equal(await cell.inputValue(), text, "the entry stays as typed");
    assert.ok((await note.innerText()).startsWith(RULE), text);
    assert.equal(await cell.getAttribute("aria-invalid"), "true");
    assert.equal(await owed.innerText(), "71,000", "a bad entry changes no result");
    await fits();
  }
  await cell.fill("1000000000");
  assert.match(await note.innerText(), /^Use 999,999,999 or less\./);
  for (const [text, shown] of Object.entries(GOOD)) {
    await cell.fill(text);
    assert.equal(await note.count(), 0, `${text} is fine`);
    await cell.blur();
    assert.equal(await cell.inputValue(), shown);
  }
  await cell.focus();
  await page.keyboard.type("12345"); // focus selects the old amount, so typing replaces it
  await cell.blur();
  assert.equal(await cell.inputValue(), "12,345");

  for (const [name, total] of Object.entries(PRESETS)) {
    await cell.fill("-1");
    await press(name);
    assert.equal(await note.count(), 0);
    assert.equal(await owed.innerText(), total);
  }
  await cell.fill("-1");
  await press("Clear all");
  assert.equal(await note.count(), 0);
  assert.equal(await owed.innerText(), "0");
  for (const input of await page.locator(".books input").all()) await input.fill("999999999");
  assert.equal(await owed.innerText(), "11,999,999,988");
  await page.locator("#try-title").click(); // leaves the last cell
  assert.ok(await page.locator(".books input").evaluateAll((all) => all.every((input) => input.value === "999,999,999" && input.scrollWidth <= input.clientWidth)), "the largest amount is never cut off");
  await fits();
  assert.deepEqual(errors, []);
  console.log(`ok ${width} px ${theme}`);
}

(async () => {
  const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" };
  const browser = await chromium.launch({ proxy });
  try {
    await Promise.all([[390, "dark"], [390, "light"], [1280, "dark"], [1280, "light"]].map((size) => check(browser, ...size)));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
