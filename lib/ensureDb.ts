import { prisma } from "./prisma";
import { isPostgresUrl, isVercelWithoutPersistentDb, resolveDatabaseUrl } from "./dbConfig";

export class DatabaseSetupError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

let ensurePromise: Promise<void> | null = null;

async function createPostgresTablesIfMissing(): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS "SystemSetting" (
      "key" TEXT NOT NULL PRIMARY KEY,
      "value" TEXT NOT NULL,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE TABLE IF NOT EXISTS "api_clients" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "api_key" TEXT NOT NULL UNIQUE,
      "api_key_hash" TEXT NOT NULL UNIQUE,
      "target_phone" TEXT,
      "webhook_url" TEXT,
      "webhook_secret" TEXT,
      "allowed_ips" TEXT NOT NULL DEFAULT '[]',
      "rate_limit_per_min" INTEGER NOT NULL DEFAULT 60,
      "quota_limit" INTEGER,
      "quota_used" INTEGER NOT NULL DEFAULT 0,
      "total_requests" INTEGER NOT NULL DEFAULT 0,
      "is_active" BOOLEAN NOT NULL DEFAULT true,
      "expires_at" TIMESTAMP(3),
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE TABLE IF NOT EXISTS "voucher_redemptions" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "request_id" TEXT NOT NULL UNIQUE,
      "voucher_hash" TEXT NOT NULL,
      "voucher_url" TEXT NOT NULL,
      "target_phone" TEXT NOT NULL,
      "status" TEXT NOT NULL,
      "code" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "currency" TEXT NOT NULL DEFAULT 'THB',
      "owner_name" TEXT,
      "message_th" TEXT NOT NULL,
      "message_en" TEXT NOT NULL,
      "transport_used" TEXT NOT NULL DEFAULT 'unknown',
      "execution_time_ms" INTEGER NOT NULL DEFAULT 0,
      "source" TEXT NOT NULL DEFAULT 'WEB',
      "api_key_id" TEXT REFERENCES "api_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE,
      "ip_address" TEXT,
      "is_mock" BOOLEAN NOT NULL DEFAULT false,
      "raw_response" TEXT,
      "redeemed_at" TIMESTAMP(3),
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_voucher_hash_idx" ON "voucher_redemptions"("voucher_hash");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_target_phone_idx" ON "voucher_redemptions"("target_phone");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_status_created_at_idx" ON "voucher_redemptions"("status", "created_at");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_api_key_id_created_at_idx" ON "voucher_redemptions"("api_key_id", "created_at");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_created_at_idx" ON "voucher_redemptions"("created_at");`,
    `CREATE TABLE IF NOT EXISTS "idempotency_keys" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "key" TEXT NOT NULL,
      "api_key_id" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PROCESSING',
      "response_status" INTEGER,
      "response_body" TEXT,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "expires_at" TIMESTAMP(3) NOT NULL
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_keys_api_key_id_key_key" ON "idempotency_keys"("api_key_id", "key");`,
    `CREATE INDEX IF NOT EXISTS "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");`,
    `CREATE TABLE IF NOT EXISTS "webhook_deliveries" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "api_key_id" TEXT NOT NULL,
      "event_type" TEXT NOT NULL,
      "target_url" TEXT NOT NULL,
      "payload" TEXT NOT NULL,
      "response_status" INTEGER,
      "response_body" TEXT,
      "attempt_count" INTEGER NOT NULL DEFAULT 0,
      "next_retry_at" TIMESTAMP(3),
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE INDEX IF NOT EXISTS "webhook_deliveries_api_key_id_created_at_idx" ON "webhook_deliveries"("api_key_id", "created_at");`,
    `CREATE INDEX IF NOT EXISTS "webhook_deliveries_status_next_retry_at_idx" ON "webhook_deliveries"("status", "next_retry_at");`,
  ];

  for (const sql of statements) {
    await prisma.$executeRawUnsafe(sql);
  }
}

async function createSqliteTablesIfMissing(): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS "SystemSetting" (
      "key" TEXT NOT NULL PRIMARY KEY,
      "value" TEXT NOT NULL,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE TABLE IF NOT EXISTS "api_clients" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "api_key" TEXT NOT NULL,
      "api_key_hash" TEXT NOT NULL,
      "target_phone" TEXT,
      "webhook_url" TEXT,
      "webhook_secret" TEXT,
      "allowed_ips" TEXT NOT NULL DEFAULT '[]',
      "rate_limit_per_min" INTEGER NOT NULL DEFAULT 60,
      "quota_limit" INTEGER,
      "quota_used" INTEGER NOT NULL DEFAULT 0,
      "total_requests" INTEGER NOT NULL DEFAULT 0,
      "is_active" BOOLEAN NOT NULL DEFAULT true,
      "expires_at" DATETIME,
      "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "api_clients_api_key_key" ON "api_clients"("api_key");`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "api_clients_api_key_hash_key" ON "api_clients"("api_key_hash");`,
    `CREATE TABLE IF NOT EXISTS "voucher_redemptions" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "request_id" TEXT NOT NULL,
      "voucher_hash" TEXT NOT NULL,
      "voucher_url" TEXT NOT NULL,
      "target_phone" TEXT NOT NULL,
      "status" TEXT NOT NULL,
      "code" TEXT NOT NULL,
      "amount" REAL NOT NULL DEFAULT 0,
      "currency" TEXT NOT NULL DEFAULT 'THB',
      "owner_name" TEXT,
      "message_th" TEXT NOT NULL,
      "message_en" TEXT NOT NULL,
      "transport_used" TEXT NOT NULL DEFAULT 'unknown',
      "execution_time_ms" INTEGER NOT NULL DEFAULT 0,
      "source" TEXT NOT NULL DEFAULT 'WEB',
      "api_key_id" TEXT,
      "ip_address" TEXT,
      "is_mock" BOOLEAN NOT NULL DEFAULT false,
      "raw_response" TEXT,
      "redeemed_at" DATETIME,
      "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "voucher_redemptions_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_clients" ("id") ON DELETE SET NULL ON UPDATE CASCADE
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "voucher_redemptions_request_id_key" ON "voucher_redemptions"("request_id");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_voucher_hash_idx" ON "voucher_redemptions"("voucher_hash");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_target_phone_idx" ON "voucher_redemptions"("target_phone");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_status_created_at_idx" ON "voucher_redemptions"("status", "created_at");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_api_key_id_created_at_idx" ON "voucher_redemptions"("api_key_id", "created_at");`,
    `CREATE INDEX IF NOT EXISTS "voucher_redemptions_created_at_idx" ON "voucher_redemptions"("created_at");`,
    `CREATE TABLE IF NOT EXISTS "idempotency_keys" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "key" TEXT NOT NULL,
      "api_key_id" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PROCESSING',
      "response_status" INTEGER,
      "response_body" TEXT,
      "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "expires_at" DATETIME NOT NULL
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_keys_api_key_id_key_key" ON "idempotency_keys"("api_key_id", "key");`,
    `CREATE INDEX IF NOT EXISTS "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");`,
    `CREATE TABLE IF NOT EXISTS "webhook_deliveries" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "api_key_id" TEXT NOT NULL,
      "event_type" TEXT NOT NULL,
      "target_url" TEXT NOT NULL,
      "payload" TEXT NOT NULL,
      "response_status" INTEGER,
      "response_body" TEXT,
      "attempt_count" INTEGER NOT NULL DEFAULT 0,
      "next_retry_at" DATETIME,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE INDEX IF NOT EXISTS "webhook_deliveries_api_key_id_created_at_idx" ON "webhook_deliveries"("api_key_id", "created_at");`,
    `CREATE INDEX IF NOT EXISTS "webhook_deliveries_status_next_retry_at_idx" ON "webhook_deliveries"("status", "next_retry_at");`,
  ];

  for (const sql of statements) {
    await prisma.$executeRawUnsafe(sql);
  }
}

export async function ensureDatabaseReady(): Promise<void> {
  if (isVercelWithoutPersistentDb()) {
    throw new DatabaseSetupError(
      "NO_PERSISTENT_DATABASE",
      "ยังไม่ได้เชื่อมต่อฐานข้อมูล PostgreSQL บน Vercel — กรุณาเพิ่ม DATABASE_URL (Neon / Supabase / Vercel Postgres) ใน Vercel → Settings → Environment Variables แล้ว Redeploy เพื่อไม่ให้ข้อมูลหาย"
    );
  }

  if (ensurePromise) return ensurePromise;

  ensurePromise = (async () => {
    try {
      // Fast probe first: if table already exists, skip DDL
      await prisma.apiClient.count();
      return;
    } catch {
      const dbUrl = resolveDatabaseUrl();
      if (isPostgresUrl(dbUrl)) {
        await createPostgresTablesIfMissing();
      } else {
        await createSqliteTablesIfMissing();
      }
    }
  })().catch((err) => {
    ensurePromise = null;
    throw err;
  });

  return ensurePromise;
}

export function formatDbErrorMessage(err: unknown, fallbackMessage: string): {
  code: string;
  message: string;
  status: number;
} {
  if (err instanceof DatabaseSetupError) {
    return { code: err.code, message: err.message, status: 503 };
  }

  const raw = err instanceof Error ? err.message : String(err || "");
  const prismaCode = String((err as Record<string, unknown>)?.code || "");

  if (isVercelWithoutPersistentDb()) {
    return {
      code: "NO_PERSISTENT_DATABASE",
      message:
        "ยังไม่ได้เชื่อมต่อฐานข้อมูล PostgreSQL บน Vercel — กรุณาเพิ่ม DATABASE_URL (Neon / Supabase / Vercel Postgres) แล้ว Redeploy",
      status: 503,
    };
  }

  if (prismaCode === "P1001" || prismaCode === "P1000" || /can't reach database|authentication failed/i.test(raw)) {
    return {
      code: "DB_CONNECTION_ERROR",
      message: "ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาตรวจสอบ DATABASE_URL ใน Environment Variables",
      status: 503,
    };
  }

  if (/readonly database|unable to open database file/i.test(raw)) {
    return {
      code: "DB_READONLY",
      message: "ฐานข้อมูล SQLite ไม่สามารถเขียนบน Server นี้ได้ กรุณาเชื่อมต่อ PostgreSQL (DATABASE_URL)",
      status: 503,
    };
  }

  return {
    code: prismaCode || "DB_ERROR",
    message: `${fallbackMessage}${prismaCode ? ` (${prismaCode})` : ""}`,
    status: 500,
  };
}
