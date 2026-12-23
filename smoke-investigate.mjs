import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(7000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:5173");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Import");
  await p.locator('input[accept=".json"]').setInputFiles("docs/example.json");
  await p.locator('.react-flow__node[data-id="db"]').click();
  await click("Advisor");
  await p.getByText("2 of 2 affected", { exact: true }).waitFor();
  await p.locator(".modal button").first().click();
  await click("Inject failure");
  await click("View advice");
  await p.getByText(/Whole incident/).waitFor();
  await p.locator(".modal button").first().click();
  await click("Restore all");
  await click("Investigate");
  const response = p.waitForResponse((r) => r.url().endsWith("/api/cases"));
  await click("Start investigation");
  const view = await (await response).json();
  assert.deepEqual(Object.keys(view).sort(), [
    "expires",
    "id",
    "observations",
    "symptom",
  ]);
  const log = view.observations.find((n) => n.id === "db").log;
  const kind = {
    Process: "crash",
    Requests: "latency",
    No: "timeout",
    CPU: "cpu",
  }[log.split(" ")[0]];
  assert.ok(kind);
  await click("Hint (0/3)");
  await p.getByText("Hint (1/3)").waitFor();
  await p.selectOption("select[name=service]", "db");
  await p.selectOption("select[name=kind]", kind);
  await click("Submit diagnosis");
  await p.getByText(/Correct diagnosis.*90\/100/).waitFor();
  await p.getByText("2 of 2 affected", { exact: true }).waitFor();
  await click("New case");
  await p.getByText("Hint (0/3)").waitFor();
  await click("Canvas");
  await p.locator('.react-flow__node[data-id="db"]').waitFor();
  assert.equal(await p.locator(".react-flow__node").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: JSON import, preview, incident advice, hints, diagnosis, retry and canvas return",
  );
} finally {
  await browser.close();
}
