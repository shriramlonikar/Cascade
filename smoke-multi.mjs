import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto("http://127.0.0.1:5173");
  async function checkLayout(selector) {
    const panels = p.locator(selector);
    await panels.first().waitFor();
    assert.ok(
      await panels.evaluateAll((elements) =>
        elements.every((panel) => {
          const children = Array.from(panel.children);
          return (
            panel.scrollWidth <= panel.clientWidth + 1 &&
            children.every(
              (child, index) =>
                !index ||
                child.getBoundingClientRect().top >=
                  children[index - 1].getBoundingClientRect().bottom - 1,
            )
          );
        }),
      ),
      "Panel content should stack without horizontal overflow",
    );
  }
  await p.locator('.react-flow__node[data-id="orders"]').click();
  await p.getByLabel("Failure type").selectOption("latency");
  await click("Add to scenario");
  for (const width of [1536, 1000, 390, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    await checkLayout("#scenario-panel");
    assert.ok(
      await p
        .locator("aside")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  await click("Import");
  await p.locator('input[accept=".json"]').setInputFiles("docs/example.json");
  const node = (id) => p.locator('.react-flow__node[data-id="' + id + '"]');
  await node("app").click();
  await p.getByLabel("Failure type").selectOption("latency");
  await click("Add to scenario");
  await node("db").click();
  await p.getByLabel("Auto-recover").check();
  await p.locator("[name=duration]").fill("5");
  await p.locator("[name=start]").fill("2");
  await click("Add to scenario");
  await checkLayout("#scenario-panel");
  const res = p.waitForResponse((r) => r.url().endsWith("/api/run"));
  await click("Run scenario");
  const run = await (await res).json();
  assert.equal(run.persisted, true, JSON.stringify(run.error));
  assert.equal(run.plan.length, 2);
  const slider = p.getByLabel("Replay time");
  async function check() {
    await slider.press("End");
    await p.locator('.react-flow__node.s1[data-id="app"]').waitFor();
    await slider.press("ArrowLeft");
    await p.locator('.react-flow__node.s2[data-id="app"]').waitFor();
    await p.getByText("Scenario replay").waitFor();
    await checkLayout("#scenario-panel");
    await click("View advice");
    await p.getByText("Recovery priority").waitFor();
    await checkLayout(".advice section");
    await p.locator(".modal button").first().click();
    await click("Restore all");
  }
  await check();
  await click("History");
  await p.locator(".modal .wide").first().click();
  await check();
  await click("Investigate");
  await click("Advanced · Two failures");
  await p.selectOption("[name=service]", "db");
  await p.selectOption("[name=kind]", "cpu");
  await p.selectOption("[name=service2]", "app");
  await p.selectOption("[name=kind2]", "crash");
  await click("Submit diagnosis");
  await p.getByText("Recovery priority").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: imported multi-failure setup, overlapping recovery, MongoDB replay, advice and advanced case",
  );
} finally {
  await browser.close();
}
