export function resolveDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.NEON_DATABASE_URL ||
    process.env.SUPABASE_DB_URL ||
    ""
  ).trim();
}

export function isPostgresUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.startsWith("postgres://") || lower.startsWith("postgresql://");
}

export function isVercelRuntime(): boolean {
  return process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
}

export function isVercelWithoutPersistentDb(): boolean {
  if (!isVercelRuntime()) return false;
  const url = resolveDatabaseUrl();
  return !isPostgresUrl(url);
}
