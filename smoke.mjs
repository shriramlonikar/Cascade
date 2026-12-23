import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(8500);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto("http://127.0.0.1:5173");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const created = p.waitForResponse((r) => r.url().endsWith("/api/run"));
  await click("Inject failure");
  const run = await (await created).json();
  assert.equal(run.persisted, true);
  await p.getByText("5 of 8 services affected").waitFor();
  await click("Restore all");
  const history = p.waitForResponse((r) => r.url().endsWith("/api/history"));
  await click("History");
  const latest = (await (await history).json())[0];
  assert.equal(latest._id, run._id);
  assert.deepEqual(latest.events, run.events);
  await p.locator(".modal .wide").first().click();
  await p.getByText("5 of 8 services affected").waitFor();
  await click("Restore all");
  await click("Analyze all");
  assert.equal(await p.locator(".modal .wide").count(), 8);
  console.log(
    "Chrome simulation, recovery, MongoDB replay and risk analysis passed",
  );
} finally {
  await browser.close();
}
