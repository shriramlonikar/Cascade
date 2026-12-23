import { it, expect } from "vitest";
import { discover } from "./discovery";
function source(path: string, text: string) {
  return Object.assign(new File([text], path.split("/").pop()!), {
    webkitRelativePath: "Example/" + path,
  });
}
it("keeps source and ignored files out of the graph", async () => {
  const { g } = await discover([
    source(
      "package.json",
      JSON.stringify({ dependencies: { express: "1", react: "1" } }),
    ),
    source("db.ts", "import mongoose from 'mongoose'; // private"),
    source("node_modules/lib/index.js", "import redis from 'redis'"),
    source(".env", "import stripe from 'stripe'"),
  ]);
  expect(g.nodes.map((n) => n.name)).toEqual(["React", "Express", "MongoDB"]);
  expect(g.edges).toHaveLength(2);
  expect(JSON.stringify(g)).not.toContain("private");
});
it("requires evidence", async () => {
  await expect(discover([])).rejects.toThrow("No supported");
});
