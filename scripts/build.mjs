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
const directPushUrl = (
  process.env.DIRECT_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  resolvedDbUrl
).trim();
const isPostgres = isPg(resolvedDbUrl);
const isVercel = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);

const originalSchema = fs.readFileSync(schemaPath, "utf8");
let modifiedForLocalBuild = false;

try {
  if (isPostgres && originalSchema.includes('provider = "sqlite"')) {
    console.log("[build] Detected PostgreSQL — switching Prisma provider to postgresql.");
    fs.writeFileSync(schemaPath, originalSchema.replace('provider = "sqlite"', 'provider = "postgresql"'), "utf8");
    if (!isVercel) {
      modifiedForLocalBuild = true;
    }
  }

  const buildEnv = {
    ...process.env,
    ...(resolvedDbUrl ? { DATABASE_URL: resolvedDbUrl } : {}),
  };

  console.log("[build] Running prisma generate...");
  execSync("npx prisma generate", { stdio: "inherit", env: buildEnv });

  if (isPostgres && isVercel) {
    console.log("[build] Syncing Prisma schema to PostgreSQL (prisma db push)...");
    try {
      execSync("npx prisma db push --skip-generate", {
        stdio: "inherit",
        env: {
          ...process.env,
          DATABASE_URL: directPushUrl || resolvedDbUrl,
        },
      });
    } catch (pushErr) {
      console.warn(
        "[build] Warning: prisma db push skipped/failed during build (runtime auto-bootstrap will create missing tables):",
        pushErr?.message || pushErr
      );
    }
  }

  console.log("[build] Running next build...");
  execSync("npx next build", { stdio: "inherit", env: buildEnv });
} finally {
  if (modifiedForLocalBuild) {
    fs.writeFileSync(schemaPath, originalSchema, "utf8");
  }
}
