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

const isPostgres =
  resolvedDbUrl.toLowerCase().startsWith("postgres://") ||
  resolvedDbUrl.toLowerCase().startsWith("postgresql://");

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
