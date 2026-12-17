export function isPostgresUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.startsWith("postgres://") || lower.startsWith("postgresql://");
}

export function resolveDatabaseUrl(): string {
  const priorityKeys = [
    "DATABASE_URL",
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "NEON_DATABASE_URL",
    "SUPABASE_DB_URL",
  ];
  for (const key of priorityKeys) {
    const val = (process.env[key] || "").trim();
    if (val) return val;
  }

  for (const [key, val] of Object.entries(process.env)) {
    if (typeof val === "string" && isPostgresUrl(val.trim()) && /(DATABASE_URL|POSTGRES.*URL)/i.test(key)) {
      return val.trim();
    }
  }
  return "";
}

export function isVercelRuntime(): boolean {
  return process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
}

export function isVercelWithoutPersistentDb(): boolean {
  if (!isVercelRuntime()) return false;
  const url = resolveDatabaseUrl();
  return !isPostgresUrl(url);
}
