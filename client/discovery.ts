import { graph, type Graph } from "../shared/graph";
export const demo = graph.parse({
  name: "Commerce platform",
  nodes: [
    ["web", "Storefront", "Frontend", 220, 0],
    ["api", "API Gateway", "Gateway", 220, 114],
    ["auth", "Auth Service", "Service", 0, 232],
    ["orders", "Order Service", "Service", 440, 232],
    ["redis", "Redis", "Cache", 0, 356],
    ["pay", "Payments", "External", 220, 356],
    ["stock", "Inventory", "Service", 440, 356],
    ["db", "MongoDB", "Database", 440, 476],
  ].map(([id, name, type, x, y]) => ({ id, name, type, x, y })),
  edges: [
    ["web", "api"],
    ["api", "auth"],
    ["api", "orders"],
    ["auth", "redis", true],
    ["orders", "pay"],
    ["orders", "stock"],
    ["stock", "db"],
  ].map(([source, target, optional]) => ({ source, target, optional })),
});

export async function discover(files: File[]) {
  const found = new Map<string, string>();
  const rules = [
    ["react", "React", "Frontend"],
    ["express", "Express", "Service"],
    ["mongoose", "MongoDB", "Database"],
    ["mongodb", "MongoDB", "Database"],
    ["redis", "Redis", "Cache"],
    ["ioredis", "Redis", "Cache"],
    ["pg", "PostgreSQL", "Database"],
    ["stripe", "Stripe", "External"],
    ["cloudinary", "Cloudinary", "External"],
    ["openai", "OpenAI", "External"],
    ["@aws-sdk/client-s3", "Amazon S3", "External"],
  ];
  let bytes = 0;
  for (const file of files) {
    const path = file.webkitRelativePath || file.name;
    if (
      path
        .split("/")
        .some(
          (p) =>
            p.startsWith(".") ||
            ["node_modules", "dist", "coverage", "build", "vendor"].includes(p),
        )
    )
      continue;
    if (
      !/^(package\.json|[\w.-]+\.[cm]?[jt]sx?)$/.test(file.name) ||
      file.size > 300000
    )
      continue;
    if ((bytes += file.size) > 12000000)
      throw Error("Select a smaller project (12 MB source limit).");
    const body = await file.text();
    const manifest = file.name === "package.json";
    const deps = manifest ? JSON.parse(body).dependencies : null;
    for (const [pkg, name] of rules) {
      const imported = new RegExp(
        "(?:from\\s*|(?:require|import)\\s*\\(\\s*|import\\s*)['\"]" +
          pkg +
          "['\"]",
      ).test(body);
      if (manifest ? Object.hasOwn(deps || {}, pkg) : imported) {
        if (!found.has(name) || imported)
          found.set(
            name,
            pkg +
              " · " +
              (manifest ? "dependency" : "import") +
              " in " +
              file.name,
          );
      }
    }
  }
  if (!found.size)
    throw Error("No supported JS dependencies found. Try Cascade JSON.");
  const nodes: Graph["nodes"] = [];
  for (const [, name, type] of rules)
    if (found.has(name) && !nodes.some((n) => n.name === name))
      nodes.push({ id: "n" + nodes.length, name, type });
  const server = nodes.find((n) => n.name === "Express");
  const edges = server
    ? nodes
        .filter((n) => n !== server)
        .map((n) => ({
          source: n.name === "React" ? n.id : server.id,
          target: n.name === "React" ? server.id : n.id,
          optional: n.type === "Cache" || n.type === "External",
        }))
    : [];
  return {
    g: graph.parse({
      name:
        files[0].webkitRelativePath?.split("/")[0] || "Imported application",
      nodes,
      edges,
    }),
    found,
  };
}
