import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:5173");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const type = p.getByLabel("Failure type", { exact: true });
  const link = p.locator("select[name=link]");
  const edge = p
    .locator('.react-flow__edge[data-id="orders:stock"] path')
    .first();
  const point = await edge.evaluate((el) => {
    const { x, y } = el
      .getPointAtLength(el.getTotalLength() / 2)
      .matrixTransform(el.getScreenCTM());
    return { x, y };
  });
  await p.mouse.click(point.x, point.y);
  assert.equal(await link.inputValue(), "orders:stock");
  await p.locator("aside").getByText("API Gateway", { exact: true }).click();
  assert.equal(await type.inputValue(), "crash");
  await type.selectOption("partition");
  assert.equal(await link.inputValue(), "");
  assert.equal(
    await p.getByRole("button", { name: "Inject failure" }).isDisabled(),
    true,
  );
  await link.selectOption("api:auth");
  assert.equal(
    await p.getByRole("button", { name: "Inject failure" }).isEnabled(),
    true,
  );
  await p.mouse.click(point.x, point.y);
  assert.equal(await link.inputValue(), "orders:stock");
  await link.selectOption("orders:pay");
  await p.mouse.click(point.x, point.y);
  assert.equal(await link.inputValue(), "orders:stock");
  const graph = {
    name: "Legacy",
    nodes: ["a", "b"].map((id) => ({ id, name: id, type: "Service" })),
    edges: [{ source: "a", target: "b", optional: false }],
  };
  const good = {
    graph,
    created: new Date().toISOString(),
    events: [
      { id: "b", level: 2, time: 0, cause: "" },
      { id: "a", time: 1, level: 2, cause: "b" },
    ],
    affected: 2,
    failed: 2,
  };
  const bad = {
    ...good,
    events: [{ id: "missing", time: 0, level: 2, cause: "" }],
    affected: 1,
    failed: 1,
  };
  await p.route("**/api/history", (r) => r.fulfill({ json: [bad, good] }));
  await click("History");
  await p.getByText(/Skipped 1 invalid record/).waitFor();
  assert.equal(await p.locator(".modal .wide").count(), 1);
  assert.equal(await p.locator(".react-flow__node").count(), 8);
  await p.locator(".modal .wide").click();
  await p.getByLabel("Replay time").press("End");
  await p.getByText("2 of 2 services affected").waitFor();
  assert.equal(await p.locator(".react-flow__node.s2").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS partition navigation, explicit selection, invalid history isolation and legacy replay",
  );
} finally {
  await browser.close();
}
