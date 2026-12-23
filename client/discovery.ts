import { pythonEvidence, inspectPython } from "./python";
import { graph, type Graph } from "../shared/graph";
export const demo = graph.parse({
  name: "Commerce platform",
  nodes: [
    ["web", "Storefront", "Frontend", 0, 150],
    ["api", "API Gateway", "Gateway", 244, 150],
    ["auth", "Auth Service", "Service", 488, 0],
    ["orders", "Order Service", "Service", 488, 242],
    ["redis", "Redis", "Cache", 732, 0],
    ["pay", "Payments", "External", 732, 165],
    ["stock", "Inventory", "Service", 732, 330],
    ["db", "MongoDB", "Database", 976, 330],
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

const rules = [
  ["react", "React", "Frontend"],
  ["react-dom", "React", "Frontend"],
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
] as const;

type Parser = typeof import("typescript");
function inspect(ts: Parser, path: string, body: string) {
  const file = ts.createSourceFile(path, body, ts.ScriptTarget.Latest);
  const imports = new Set<string>();
  const routes = new Set<string>();
  let listener = false;
  function visit(n: import("typescript").Node) {
    if (
      /next\.config\.[cm]?[jt]s$/.test(path) &&
      ts.isObjectLiteralExpression(n)
    ) {
      const fields = new Map<string, string>();
      for (const p of n.properties) {
        if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name)) continue;
        const v = p.initializer;
        if (ts.isStringLiteralLike(v)) fields.set(p.name.text, v.text);
        if (ts.isTemplateExpression(v))
          fields.set(p.name.text, v.templateSpans.at(-1)!.literal.text);
      }
      const prefix = fields.get("source")?.split("/:")[0];
      if (
        prefix &&
        prefix !== "/" &&
        fields.get("destination")?.includes(prefix)
      )
        routes.add(prefix);
    }
    if (ts.isImportDeclaration(n)) {
      const clause = n.importClause;
      const bindings = clause?.namedBindings;
      if (
        clause?.isTypeOnly ||
        (!clause?.name &&
          bindings &&
          ts.isNamedImports(bindings) &&
          bindings.elements.length &&
          bindings.elements.every((e) => e.isTypeOnly))
      )
        return;
      if (ts.isStringLiteral(n.moduleSpecifier))
        imports.add(n.moduleSpecifier.text);
    }
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "listen"
      )
        listener = true;
      if (
        (callee.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(callee) && callee.text === "require")) &&
        n.arguments.length &&
        ts.isStringLiteralLike(n.arguments[0])
      )
        imports.add(n.arguments[0].text);
    }
    ts.forEachChild(n, visit);
  }
  visit(file);
  return { imports, listener, routes };
}
function unit() {
  return {
    declared: new Set<string>(),
    refs: new Map<string, string>(),
    entry: "",
    routes: new Map<string, string>(),
    ...pythonEvidence(),
    next: false,
  };
}
const ignored = new Set([
  "node_modules",
  "dist",
  "coverage",
  "build",
  "vendor",
  "__tests__",
  "tests",
  "test",
  "out",
  "venv",
  "__pycache__",
  "storage",
  "site-packages",
]);
function parent(path: string) {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}
export async function discover(files: File[]) {
  const entries = new Map<string, File>();
  const packages = new Map([["", unit()]]);
  let bytes = 0;
  for (const file of files) {
    const parts = (file.webkitRelativePath || file.name)
      .replaceAll("\\", "/")
      .split("/");
    if (parts.length > 1) parts.shift();
    if (parts.some((p) => p.startsWith(".") || ignored.has(p.toLowerCase())))
      continue;
    const path = parts.join("/");
    if (
      ["package.json", "pyproject.toml", "requirements.txt"].includes(file.name)
    )
      packages.set(parent(path), unit());
    else if (
      !/\.(?:[cm]?[jt]sx?|py)$/i.test(file.name) ||
      /^(test_.*|.*_test|conftest)\.py$/i.test(file.name) ||
      /\.(test|spec|d)\.[cm]?[jt]sx?$/i.test(file.name)
    )
      continue;
    if (file.size > 300000) continue;
    if ((bytes += file.size) > 12000000)
      throw Error("Select a smaller project (12 MB source limit).");
    entries.set(path, file);
  }
  const found = new Map<string, string>();
  for (const path of [...entries.keys()].sort()) {
    const file = entries.get(path)!;
    let dir = parent(path);
    while (!packages.has(dir)) dir = parent(dir);
    const owner = packages.get(dir)!;
    const body = await file.text();
    if (
      file.name === "pyproject.toml" ||
      file.name === "requirements.txt" ||
      file.name.endsWith(".py")
    ) {
      inspectPython(owner, path, body);
      continue;
    }
    if (file.name === "package.json") {
      try {
        const manifest = JSON.parse(body.replace(/^\uFEFF/, ""));
        owner.next = !!manifest.dependencies?.next;
        for (const [pkg] of rules)
          if (Object.hasOwn(manifest.dependencies ?? {}, pkg))
            owner.declared.add(pkg);
        if (manifest.scripts?.start || manifest.scripts?.dev)
          owner.entry = path + " · start/dev script";
      } catch {
        found.set(path, "Invalid manifest · using source references only");
      }
      continue;
    }
    const { imports, listener, routes } = inspect(
      (await import("typescript")).default,
      path,
      body,
    );
    for (const route of routes) owner.routes.set(route, path);
    if (listener) owner.entry = path + " · listener";
    for (const [pkg] of rules)
      if (
        !owner.refs.has(pkg) &&
        [...imports].some((s) => s === pkg || s.startsWith(pkg + "/"))
      )
        owner.refs.set(pkg, path);
  }
  const nodes: Graph["nodes"] = [],
    edges: Graph["edges"] = [];
  function add(label: string, type: string, reason: string) {
    if (nodes.length >= 50)
      throw Error("More than 50 services detected. Select a smaller folder.");
    const id = "n" + nodes.length;
    const name = label.length <= 80 ? label : label.slice(0, 70) + "… " + id;
    nodes.push({ id, name, type });
    found.set(name, reason);
    return id;
  }
  function link(
    source: string,
    target: string,
    optional: boolean,
    reason = "Same package",
  ) {
    edges.push({ source, target, optional });
    const name = (id: string) => nodes.find((n) => n.id === id)!.name;
    found.set(
      name(source) + " → " + name(target),
      reason + " · assumed " + (optional ? "optional" : "required"),
    );
  }
  const clients = new Map<string, Map<string, string>>();
  const servers = new Map<string, Set<string>>();
  for (const dir of [...packages.keys()].sort()) {
    const {
      refs,
      declared,
      entry,
      fastapi,
      engine,
      postgres,
      driver,
      sqlite,
      mongo,
      redis,
      prefixes,
      routes,
      next,
    } = packages.get(dir)!;
    const prefix = dir ? dir + " · " : "";
    if (fastapi) {
      const service = add(
        "FastAPI" + (dir ? " · " + dir : ""),
        "Service",
        "FastAPI application in " + fastapi,
      );
      servers.set(service, prefixes);
      const dependency = (label: string, reason: string, cache = false) => {
        const db = add(
          label + (dir ? " · " + dir : ""),
          cache ? "Cache" : "Database",
          reason,
        );
        link(service, db, cache);
      };
      if (engine && (postgres || (!sqlite && driver)))
        dependency(
          "PostgreSQL",
          "Database client in " +
            engine +
            " · PostgreSQL evidence in " +
            (postgres || driver),
        );
      if (engine && sqlite)
        dependency(
          "SQLite",
          "Database client in " + engine + " · SQLite evidence in " + sqlite,
        );
      if (mongo) dependency("MongoDB", "MongoDB client in " + mongo);
      if (redis) dependency("Redis", "Redis client in " + redis, true);
    }
    for (const pkg of declared)
      if (!refs.has(pkg))
        found.set(
          prefix + pkg,
          "Declared only in package.json · no runtime import found",
        );
    const evidence = (pkg: string) =>
      pkg +
      " import in " +
      refs.get(pkg) +
      (declared.has(pkg) ? " · declared" : "");
    const react = refs.has("react")
      ? "react"
      : refs.has("react-dom")
        ? "react-dom"
        : "";
    const web = react
      ? add(
          next ? "Next.js" + (dir ? " · " + dir : "") : prefix + "React",
          "Frontend",
          evidence(react),
        )
      : undefined;
    if (web && next) clients.set(web, routes);
    let api = refs.has("express")
      ? add(prefix + "Express", "Service", evidence("express"))
      : undefined;
    const integrations = rules.filter(
      ([pkg, , type]) =>
        type !== "Frontend" && type !== "Service" && refs.has(pkg),
    );
    if (!api && !web && entry && integrations.length)
      api = add(prefix + "Node.js", "Service", entry);
    if (web && api) link(web, api, false);
    const consumer = api ?? web;
    const added = new Set<string>();
    for (const [pkg, name, type] of integrations) {
      if (added.has(name)) continue;
      added.add(name);
      const id = add(prefix + name, type, evidence(pkg));
      if (consumer) link(consumer, id, type === "Cache" || type === "External");
    }
  }
  for (const [web, routes] of clients) {
    for (const [prefix, path] of routes) {
      const matches = [...servers].filter(([, paths]) => paths.has(prefix));
      if (matches.length !== 1) {
        if (matches.length > 1)
          found.set(
            path + " · " + prefix,
            "Multiple matching FastAPI apps. Connect manually.",
          );
        continue;
      }
      const api = matches[0][0];
      if (!edges.some((e) => e.source === web && e.target === api))
        link(
          web,
          api,
          false,
          "Matching " + prefix + " proxy in " + path + " and FastAPI router",
        );
    }
  }
  if (
    servers.size === 1 &&
    nodes.every(
      (n) =>
        servers.has(n.id) ||
        clients.has(n.id) ||
        edges.some((e) => servers.has(e.source) && e.target === n.id),
    )
  ) {
    const api = [...servers.keys()][0];
    let inputs = 0,
      outputs = 0;
    for (const n of nodes) {
      n.x = clients.has(n.id) ? 0 : n.id === api ? 270 : 540;
      n.y = clients.has(n.id)
        ? inputs++ * 160
        : n.id === api
          ? 0
          : outputs++ * 160;
    }
  }
  if (!nodes.length)
    throw Error("No supported runtime imports found. Try Cascade JSON.");
  const name =
    files[0]?.webkitRelativePath?.split("/")[0]?.trim().slice(0, 80) ||
    "Imported application";
  return { g: graph.parse({ name, nodes, edges }), found };
}
