import fs from "fs";
import path from "path";
import { execSync } from "child_process";

function isPg(url) {
  const l = (url || "").toLowerCase();
  return l.startsWith("postgres://") || l.startsWith("postgresql://");
}

function resolveDbUrl() {
  const keys = [
    "DATABASE_URL",
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "NEON_DATABASE_URL",
    "SUPABASE_DB_URL",
  ];
  for (const k of keys) {
    const v = (process.env[k] || "").trim();
    if (v) return v;
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === "string" && isPg(v.trim()) && /(DATABASE_URL|POSTGRES.*URL)/i.test(k)) {
      return v.trim();
    }
  }
  return "";
}

const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
const resolvedDbUrl = resolveDbUrl();
const isPostgres = isPg(resolvedDbUrl);

const schemaContent = fs.readFileSync(schemaPath, "utf8");
if (isPostgres && schemaContent.includes('provider = "sqlite"')) {
  console.log("[prisma-sync] Detected PostgreSQL URL — switching schema provider to postgresql");
  fs.writeFileSync(schemaPath, schemaContent.replace('provider = "sqlite"', 'provider = "postgresql"'), "utf8");
}

execSync("npx prisma generate", {
  stdio: "inherit",
  env: {
    ...process.env,
    ...(resolvedDbUrl ? { DATABASE_URL: resolvedDbUrl } : {}),
  },
});
