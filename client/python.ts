/** Static FastAPI signals only. Keep file names, never source or database URLs. */
export function pythonEvidence() {
  return {
    prefixes: new Set<string>(),
    fastapi: "",
    postgres: "",
    driver: "",
    sqlite: "",
    engine: "",
    mongo: "",
    redis: "",
  };
}
export function inspectPython(
  owner: ReturnType<typeof pythonEvidence>,
  path: string,
  body: string,
) {
  if (!path.endsWith(".py")) {
    if (/^\s*["']?(?:psycopg2?(?:-binary)?|asyncpg)\b/im.test(body))
      owner.driver = path;
    return;
  }
  const code = body
    .replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, "")
    .replace(/^\s*#.*$/gm, "");
  if (
    /^(?:from\s+fastapi\s+import|import\s+fastapi\b)/m.test(code) &&
    /^\s*(?:\w+(?:\s*:\s*FastAPI)?\s*=|return)\s*(?:fastapi\.)?FastAPI\s*\(/m.test(
      code,
    )
  )
    owner.fastapi = path;
  for (const match of code.matchAll(
    /\b(?:APIRouter|include_router)\s*\([^)]*?\bprefix\s*=\s*["'](\/[\w/-]+)["']/g,
  ))
    owner.prefixes.add(match[1]);
  if (/^\s*\w+\s*=\s*(?:\w+\.)?create_(?:async_)?engine\s*\(/m.test(code))
    owner.engine = path;
  if (/["']postgres(?:ql)?(?:\+\w+)?:\/\//.test(code)) owner.postgres = path;
  if (/["']sqlite(?:\+\w+)?:\/\//.test(code)) owner.sqlite = path;
  if (
    /^(?:from|import)\s+(?:psycopg2?|asyncpg)\b/m.test(code) &&
    /\b(?:psycopg2?|asyncpg)\.connect\s*\(/.test(code)
  )
    owner.engine = owner.postgres = path;
  if (
    /^(?:from|import)\s+(?:pymongo|motor)\b/m.test(code) &&
    /\b(?:AsyncIOMotorClient|AsyncMongoClient|MongoClient)\s*\(/.test(code)
  )
    owner.mongo = path;
  if (
    /^(?:from|import)\s+redis\b/m.test(code) &&
    /\b(?:Redis\s*\(|(?:redis|Redis)\.from_url\s*\()/.test(code)
  )
    owner.redis = path;
}
