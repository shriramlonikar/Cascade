import { it, expect } from "vitest";
import { discover } from "./discovery";
function source(path: string, text: string) {
  return Object.assign(new File([text], path.split("/").pop()!), {
    webkitRelativePath: "Example/" + path,
  });
}
it(
  "keeps source and ignored files out of the graph",
  { timeout: 20000 },
  async () => {
    const { g } = await discover([
      source(
        "package.json",
        JSON.stringify({ dependencies: { express: "1", react: "1" } }),
      ),
      source(
        "db.ts",
        "import 'express'; import 'react'; import mongoose from 'mongoose'; // private",
      ),
      source("node_modules/lib/index.js", "import redis from 'redis'"),
      source(".env", "import stripe from 'stripe'"),
    ]);
    expect(g.nodes.map((n) => n.name)).toEqual(["React", "Express", "MongoDB"]);
    expect(g.edges).toHaveLength(2);
    expect(JSON.stringify(g)).not.toContain("private");
  },
);
it("requires evidence", async () => {
  await expect(discover([])).rejects.toThrow("No supported");
});

it("isolates nested packages with repeated names, stable IDs and separate edges", async () => {
  const manifest = JSON.stringify({
    name: "api",
    scripts: { start: "node server.js" },
  });
  const files = [
    source(
      "package.json",
      JSON.stringify({ workspaces: ["apps/*"], dependencies: { redis: "1" } }),
    ),
    source("apps/web/package.json", "{}"),
    source("apps/web/main.tsx", "import {createRoot} from 'react-dom/client'"),
    source("apps/backend/package.json", manifest),
    source(
      "apps/backend/src/api.js",
      "const app=require('express')();require('mongoose')",
    ),
    source("apps/backend/jobs/package.json", manifest),
    source(
      "apps/backend/jobs/index.mts",
      "import 'express';await import('pg')",
    ),
  ];
  const { g, found } = await discover(files);
  expect(g.nodes).toHaveLength(5);
  const name = (id: string) => g.nodes.find((n) => n.id === id)?.name;
  expect(g.edges.map((e) => [name(e.source), name(e.target)])).toEqual([
    ["apps/backend · Express", "apps/backend · MongoDB"],
    ["apps/backend/jobs · Express", "apps/backend/jobs · PostgreSQL"],
  ]);
  expect(found.get("apps/backend · Express")).toContain("src/api.js");
  expect(
    found.get("apps/backend/jobs · Express → apps/backend/jobs · PostgreSQL"),
  ).toContain("assumed required");
  expect((await discover(files.reverse())).g).toEqual(g);
});
it("excludes declared-only dependencies, comments, strings, type-only imports and tests", async () => {
  const { g, found } = await discover([
    source("package.json", '{"dependencies":{"stripe":"1"}}'),
    source(
      "index.ts",
      `// import "redis"
 /* require('mongoose') */
 import type {Pool} from "pg"
 import {type Client} from "openai"
 const example="require('cloudinary')"
 import express from "express"
 `,
    ),
    source("server.test.ts", "import 'mongodb'"),
    source(".cache/app.js", "import 'redis'"),
  ]);
  expect(g.nodes.map((n) => n.name)).toEqual(["Express"]);
  expect(found.get("stripe")).toContain("Declared only");
});
it("never executes source and keeps raw text out of evidence", async () => {
  const { g, found } = await discover([
    source(
      "index.js",
      "throw Error('private-literal');require('express'); require('redis')",
    ),
  ]);
  expect(g.edges[0].optional).toBe(true);
  expect(JSON.stringify([g, ...found])).not.toContain("private-literal");
});
it("skips ignored files before reading", async () => {
  const excluded = source("node_modules/dep/index.js", "");
  excluded.text = () => {
    throw Error("read ignored file");
  };
  await expect(discover([excluded])).rejects.toThrow("No supported");
});
it("rejects manifest-only graphs", async () => {
  await expect(
    discover([source("package.json", '{"dependencies":{"express":"1"}}')]),
  ).rejects.toThrow("No supported");
});
it("uses startup evidence and preserves malformed package boundaries", async () => {
  const { g } = await discover([
    source("server.js", "import 'express'"),
    source("worker/package.json", "{"),
    source("worker/app.js", "require('redis');app.listen(80)"),
  ]);
  expect(g.nodes.map((n) => n.name)).toEqual([
    "Express",
    "worker · Node.js",
    "worker · Redis",
  ]);
  expect(g.edges).toEqual([{ source: "n1", target: "n2", optional: true }]);
});
it("rejects oversize graphs clearly", async () => {
  const files = Array.from({ length: 51 }, (_, i) => [
    source(i + "/package.json", "{}"),
    source(i + "/index.js", "require('react')"),
  ]).flat();
  await expect(discover(files)).rejects.toThrow("50 services");
});

const pyApp =
  "from fastapi import FastAPI, APIRouter\napp = FastAPI()\nrouter=APIRouter(prefix='/api/v1')";
const webFiles = [
  source("web/package.json", '{"dependencies":{"next":"1","react":"1"}}'),
  source("web/index.tsx", "import React from 'react'"),
  source(
    "web/next.config.ts",
    "export default { async rewrites(){return [{source:'/api/v1/:path*',destination:'http://localhost:8000/api/v1/:path*'}]} }",
  ),
];
it("connects a unique Next.js proxy to FastAPI and its PostgreSQL database", async () => {
  const files = [
    ...webFiles,
    source(
      "backend/pyproject.toml",
      'dependencies = [\n "psycopg[binary]>=3.2"\n]',
    ),
    source("backend/app/main.py", pyApp),
    source(
      "backend/core/db.py",
      "engine = create_engine(settings.database_url)",
    ),
    source("backend/.env", "SECRET=private"),
  ];
  const { g, found } = await discover(files);
  const names = g.nodes.map((n) => n.name);
  expect(names).toEqual([
    "FastAPI · backend",
    "PostgreSQL · backend",
    "Next.js · web",
  ]);
  expect(g.edges).toEqual([
    { source: "n0", target: "n1", optional: false },
    { source: "n2", target: "n0", optional: false },
  ]);
  expect(JSON.stringify([g, ...found])).not.toContain("private");
  expect((await discover(files.reverse())).g).toEqual(g);
});
it("detects standalone FastAPI without assuming declared drivers are used", async () => {
  const { g } = await discover([
    source("requirements.txt", "fastapi\npsycopg2-binary"),
    source("main.py", pyApp),
    source(".venv/tool.py", "engine = create_engine('postgresql://private')"),
  ]);
  expect(g.nodes.map((n) => n.name)).toEqual(["FastAPI"]);
});
it("keeps connection values private and recognizes SQLite, Redis and Mongo clients", async () => {
  const { g, found } = await discover([
    source("main.py", pyApp),
    source(
      "db.py",
      "import redis\nfrom pymongo import MongoClient\nclient=MongoClient('private')\ncache=redis.from_url('private')\nengine=create_engine('sqlite:///private')",
    ),
    source("requirements.txt", "psycopg"),
  ]);
  expect(g.nodes.map((n) => n.name)).toEqual([
    "FastAPI",
    "SQLite",
    "MongoDB",
    "Redis",
  ]);
  expect(g.edges.filter((e) => e.optional)).toHaveLength(1);
  expect(JSON.stringify([g, ...found])).not.toContain("private");
});
it("leaves ambiguous proxies unconnected", async () => {
  const { g } = await discover([
    ...webFiles,
    ...["a", "b"].flatMap((dir) => [
      source(dir + "/requirements.txt", "fastapi"),
      source(dir + "/main.py", pyApp),
    ]),
  ]);
  expect(g.nodes).toHaveLength(3);
  expect(g.edges).toHaveLength(0);
});
it("ignores FastAPI examples in docstrings and comments", async () => {
  await expect(
    discover([source("main.py", '"""' + pyApp + '"""\n# app=FastAPI()')]),
  ).rejects.toThrow("No supported");
});
