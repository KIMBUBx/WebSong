import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
const dbUrl = (process.env.DATABASE_URL || "").trim();
const isPostgres = dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://");

let originalSchema = fs.readFileSync(schemaPath, "utf8");
let modifiedForBuild = false;

try {
  if (isPostgres && originalSchema.includes('provider = "sqlite"')) {
    console.log("[build] Detected PostgreSQL DATABASE_URL — switching Prisma provider to postgresql for build.");
    const pgSchema = originalSchema.replace('provider = "sqlite"', 'provider = "postgresql"');
    fs.writeFileSync(schemaPath, pgSchema, "utf8");
    modifiedForBuild = true;
  }

  console.log("[build] Running prisma generate...");
  execSync("npx prisma generate", { stdio: "inherit" });

  if (isPostgres && process.env.VERCEL === "1") {
    console.log("[build] Syncing Prisma schema to PostgreSQL (prisma db push)...");
    execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
  }

  console.log("[build] Running next build...");
  execSync("npx next build", { stdio: "inherit" });
} finally {
  if (modifiedForBuild) {
    // Keep working tree clean after build
    fs.writeFileSync(schemaPath, originalSchema, "utf8");
  }
}
