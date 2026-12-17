import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
const resolvedDbUrl = (
  process.env.DATABASE_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.NEON_DATABASE_URL ||
  process.env.SUPABASE_DB_URL ||
  ""
).trim();

const directPushUrl = (
  process.env.DIRECT_URL ||
  process.env.POSTGRES_URL_NON_POOLING ||
  resolvedDbUrl
).trim();

const isPostgres =
  resolvedDbUrl.toLowerCase().startsWith("postgres://") ||
  resolvedDbUrl.toLowerCase().startsWith("postgresql://");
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
