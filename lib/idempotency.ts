import { prisma } from "./prisma";

export const IDEMPOTENCY_REPLAY_TTL_MS = 10 * 60 * 1000;
export const IDEMPOTENCY_FALLBACK_LOCK_TTL_MS = 15 * 1000;
export const IDEMPOTENCY_HEADER_LOCK_TTL_MS = 60 * 1000;

export type AcquireIdempotencyResult =
  | { state: "ACQUIRED"; scopedKey: string }
  | { state: "PROCESSING"; scopedKey: string }
  | { state: "REPLAY"; scopedKey: string; responseStatus: number; responseBody: string };

let pruneCounter = 0;

function getSafeErrorCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  return String((err as Record<string, unknown>).code || "");
}

export async function acquireIdempotencySlot(params: {
  apiKeyId: string;
  rawKey: string;
  isFallbackHash?: boolean;
}): Promise<AcquireIdempotencyResult> {
  const prefix = params.isFallbackHash ? "sha256" : "hdr";
  const scopedKey = `${prefix}:${params.rawKey.slice(0, 180)}`;
  const lockTtlMs = params.isFallbackHash ? IDEMPOTENCY_FALLBACK_LOCK_TTL_MS : IDEMPOTENCY_HEADER_LOCK_TTL_MS;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + lockTtlMs);

  if (++pruneCounter % 40 === 0) {
    prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lte: now } } }).catch(() => {});
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    await prisma.idempotencyKey
      .deleteMany({
        where: {
          apiKeyId: params.apiKeyId,
          key: scopedKey,
          expiresAt: { lte: new Date() },
        },
      })
      .catch(() => {});

    try {
      await prisma.idempotencyKey.create({
        data: {
          apiKeyId: params.apiKeyId,
          key: scopedKey,
          status: "PROCESSING",
          expiresAt,
        },
      });
      return { state: "ACQUIRED", scopedKey };
    } catch (err) {
      if (getSafeErrorCode(err) !== "P2002") {
        throw err;
      }

      const existing = await prisma.idempotencyKey.findUnique({
        where: {
          apiKeyId_key: {
            apiKeyId: params.apiKeyId,
            key: scopedKey,
          },
        },
      });

      if (!existing || existing.expiresAt <= new Date()) {
        continue;
      }

      if (existing.status === "COMPLETED" && existing.responseBody) {
        return {
          state: "REPLAY",
          scopedKey,
          responseStatus: existing.responseStatus ?? 200,
          responseBody: existing.responseBody,
        };
      }

      return { state: "PROCESSING", scopedKey };
    }
  }

  return { state: "PROCESSING", scopedKey };
}

export async function completeIdempotencySlot(params: {
  apiKeyId: string;
  scopedKey: string;
  responseStatus: number;
  responseBody: string;
  ttlMs?: number;
}): Promise<void> {
  const ttlMs = params.ttlMs ?? IDEMPOTENCY_REPLAY_TTL_MS;
  await prisma.idempotencyKey
    .updateMany({
      where: {
        apiKeyId: params.apiKeyId,
        key: params.scopedKey,
      },
      data: {
        status: "COMPLETED",
        responseStatus: params.responseStatus,
        responseBody: params.responseBody,
        expiresAt: new Date(Date.now() + ttlMs),
      },
    })
    .catch(() => {});
}

export async function releaseIdempotencySlot(apiKeyId: string, scopedKey: string): Promise<void> {
  await prisma.idempotencyKey
    .deleteMany({
      where: {
        apiKeyId,
        key: scopedKey,
      },
    })
    .catch(() => {});
}
