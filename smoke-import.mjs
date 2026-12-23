import { chromium } from "playwright-core";
import { mkdtemp, mkdir, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const root = await mkdtemp(join(tmpdir(), "cascade-fixture-"));
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [dir, lib] of [
    ["cart", "mongoose"],
    ["billing", "pg"],
  ]) {
    await mkdir(join(root, dir));
    await writeFile(
      join(root, dir, "package.json"),
      '{"dependencies":{"stripe":"1"}}',
    );
    await writeFile(
      join(root, dir, "app.ts"),
      "import 'express';require('" + lib + "');throw Error('secret-marker')",
    );
  }
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  const posts = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") posts.push(r.postData());
  });
  await page.goto("http://127.0.0.1:5173");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Import");
  await page.locator("input[webkitdirectory]").setInputFiles(root);
  await page
    .getByText("Confirm architecture")
    .waitFor({ timeout: 12000 })
    .catch(async (e) => {
      console.log((await page.locator("body").innerText()).slice(-500));
      throw e;
    });
  assert.equal(posts.length, 0);
  assert.equal(await page.locator(".react-flow__node").count(), 4);
  for (const name of ["Advisor", "Investigate"])
    assert.ok(
      await page.getByRole("button", { name, exact: true }).isDisabled(),
    );
  await click("Confirm architecture");
  await click("Analyze all");
  await page.getByText("Failure analysis", { exact: true }).waitFor();
  assert.equal(posts.length, 1);
  assert.doesNotMatch(posts[0], /secret-marker|stripe|app\.ts/);
  assert.equal(JSON.parse(posts[0]).edges.length, 2);
  await page.locator(".modal button").first().click();
  await click("Advisor");
  await page.getByText(/of 4 affected/).waitFor();
  await page.locator(".modal button").first().click();
  await click("Investigate");
  await click("Start investigation");
  await page.getByText("Submit diagnosis").waitFor();
  assert.equal(await page.locator("select[name=service] option").count(), 5);
  assert.deepEqual(JSON.parse(posts[1]), JSON.parse(posts[0]));
  console.log(
    "PASS: two services, four nodes, two edges, zero upload before review, graph-only analysis",
  );
} finally {
  await browser.close();
  for (const dir of ["cart", "billing"]) {
    for (const file of ["app.ts", "package.json"])
      await unlink(join(root, dir, file)).catch(() => {});
    await rmdir(join(root, dir)).catch(() => {});
  }
  await rmdir(root);
}
