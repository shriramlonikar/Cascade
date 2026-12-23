import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(5500);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto("http://127.0.0.1:5173/");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const type = p.getByLabel("Failure type", { exact: true });
  const slider = p.getByLabel("Replay time");
  await p.locator('.react-flow__node[data-id="orders"]').click();
  for (const kind of [
    "crash",
    "latency",
    "timeout",
    "cpu",
    "rate",
    "partition",
  ]) {
    if (kind === "partition") {
      const path = p
        .locator('.react-flow__edge[data-id="orders:stock"] path')
        .first();
      const point = await path.evaluate((el) => {
        const { x, y } = el
          .getPointAtLength(el.getTotalLength() / 2)
          .matrixTransform(el.getScreenCTM());
        return { x, y };
      });
      await p.mouse.click(point.x, point.y);
      assert.equal(await type.inputValue(), kind);
    } else await type.selectOption(kind);
    await p.getByLabel("Auto-recover").check();
    const response = p.waitForResponse((r) => r.url().endsWith("/api/run"));
    await click("Inject failure");
    const result = await (await response).json();
    assert.equal(result.persisted, true, JSON.stringify(result.error));
    assert.equal(result.fault.kind, kind);
    await slider.press("End");
    await p.getByText("All services recovered.").waitFor();
    assert.equal(await p.locator(".react-flow__node.s0").count(), 8);
    await slider.press("Home");
    await click("Restore all");
    console.log(kind, "passed");
  }
  await click("History");
  await p.locator(".modal .wide").first().click();
  await p.getByText("Network partition", { exact: true }).waitFor();
  await slider.press("End");
  await p.getByText("All services recovered.").waitFor();
  console.log("Timed replay passed");
} finally {
  await b.close();
}
