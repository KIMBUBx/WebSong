import crypto from "crypto";
import { prisma } from "./prisma";
import { isSafePublicHttpUrl } from "./apiAuth";

export const WEBHOOK_RETRY_DELAYS_MS = [
  1 * 60 * 1000,
  5 * 60 * 1000,
  15 * 60 * 1000,
  60 * 60 * 1000,
];

let lastDueSweepAt = 0;

function ensureBackgroundWebhookSweeper(): void {
  const g = globalThis as unknown as { __angpaoWebhookSweeperStarted?: boolean };
  if (g.__angpaoWebhookSweeperStarted) return;
  g.__angpaoWebhookSweeperStarted = true;
  const interval = setInterval(() => {
    processDueWebhookDeliveries(true).catch(() => {});
  }, 60_000);
  if (typeof (interval as any).unref === "function") {
    (interval as any).unref();
  }
}

async function resolveSigningSecretForClient(apiKeyId: string, fallbackSecret?: string): Promise<string> {
  if (fallbackSecret) return fallbackSecret;
  try {
    const client = await prisma.apiClient.findUnique({ where: { id: apiKeyId } });
    if (client) return String(client.webhookSecret || client.apiKey || "");
  } catch {}
  return "";
}

function scheduleInProcessRetry(deliveryId: string, delayMs: number): void {
  if (delayMs > 65 * 60 * 1000) return;
  const timer = setTimeout(() => {
    attemptWebhookDelivery(deliveryId).catch(() => {});
  }, delayMs);
  if (typeof (timer as any).unref === "function") {
    (timer as any).unref();
  }
}

export async function attemptWebhookDelivery(
  deliveryId: string,
  explicitSecret?: string,
  options: { isManualRetry?: boolean } = {}
) {
  ensureBackgroundWebhookSweeper();
  const row = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId } });
  if (!row) return null;
  if (row.status === "SUCCESS" && !options.isManualRetry) return row;

  const targetUrl = (row.targetUrl || "").trim();
  if (!targetUrl || !isSafePublicHttpUrl(targetUrl)) {
    return prisma.webhookDelivery.update({
      where: { id: row.id },
      data: {
        status: "FAILED",
        responseStatus: 400,
        responseBody: "Blocked or invalid target URL (SSRF policy)",
        nextRetryAt: null,
      },
    });
  }

  const secret = await resolveSigningSecretForClient(row.apiKeyId, explicitSecret);
  const unixTimestamp = String(Math.floor(Date.now() / 1000));
  const legacySig = secret ? crypto.createHmac("sha256", secret).update(row.payload).digest("hex") : "";
  const timestampedSig = secret
    ? crypto.createHmac("sha256", secret).update(`${unixTimestamp}.${row.payload}`).digest("hex")
    : "";
  const nextAttempt = row.attemptCount + 1;

  let httpStatus: number | null = null;
  let respBody = "";
  let succeeded = false;

  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: {
        "Content-Type": "application/json",
        "X-Angpao-Event": row.eventType,
        "X-Angpao-Delivery": row.id,
        "X-Angpao-Attempt": String(nextAttempt),
        "X-Angpao-Timestamp": unixTimestamp,
        ...(legacySig ? { "X-Angpao-Signature": `sha256=${legacySig}` } : {}),
        ...(timestampedSig ? { "X-Angpao-Signature-V2": `t=${unixTimestamp},v1=${timestampedSig}` } : {}),
      },
      body: row.payload,
    });
    httpStatus = res.status;
    respBody = (await res.text().catch(() => "")).slice(0, 2000);
    succeeded = res.status >= 200 && res.status < 300;
  } catch (err: any) {
    httpStatus = null;
    respBody = String(err?.message || "Network timeout / unreachable").slice(0, 2000);
    succeeded = false;
  }

  if (succeeded) {
    return prisma.webhookDelivery.update({
      where: { id: row.id },
      data: {
        status: "SUCCESS",
        responseStatus: httpStatus,
        responseBody: respBody || "OK",
        attemptCount: nextAttempt,
        nextRetryAt: null,
      },
    });
  }

  const retryDelayIdx = nextAttempt - 1;
  if (!options.isManualRetry && retryDelayIdx >= 0 && retryDelayIdx < WEBHOOK_RETRY_DELAYS_MS.length) {
    const delayMs = WEBHOOK_RETRY_DELAYS_MS[retryDelayIdx];
    const nextRetryAt = new Date(Date.now() + delayMs);
    const updated = await prisma.webhookDelivery.update({
      where: { id: row.id },
      data: {
        status: "PENDING",
        responseStatus: httpStatus,
        responseBody: respBody,
        attemptCount: nextAttempt,
        nextRetryAt,
      },
    });
    scheduleInProcessRetry(row.id, delayMs);
    return updated;
  }

  return prisma.webhookDelivery.update({
    where: { id: row.id },
    data: {
      status: options.isManualRetry && row.status === "PENDING" ? "PENDING" : "FAILED",
      responseStatus: httpStatus,
      responseBody: respBody,
      attemptCount: nextAttempt,
      nextRetryAt: options.isManualRetry ? row.nextRetryAt : null,
    },
  });
}

export async function enqueueAndDispatchWebhook(params: {
  apiKeyId: string;
  eventType: string;
  targetUrl: string;
  payload: string;
  secret?: string;
  background?: boolean;
}) {
  const targetUrl = (params.targetUrl || "").trim();
  if (!targetUrl || !isSafePublicHttpUrl(targetUrl)) return null;

  const row = await prisma.webhookDelivery.create({
    data: {
      apiKeyId: params.apiKeyId,
      eventType: params.eventType,
      targetUrl,
      payload: params.payload,
      status: "PENDING",
      attemptCount: 0,
    },
  });

  if (params.background) {
    attemptWebhookDelivery(row.id, params.secret).catch(() => {});
    return row;
  }

  return attemptWebhookDelivery(row.id, params.secret);
}

export async function processDueWebhookDeliveries(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - lastDueSweepAt < 30_000) return 0;
  lastDueSweepAt = now;

  try {
    const due = await prisma.webhookDelivery.findMany({
      where: {
        status: "PENDING",
        nextRetryAt: { lte: new Date() },
      },
      orderBy: { nextRetryAt: "asc" },
      take: 10,
    });

    for (const row of due) {
      await attemptWebhookDelivery(row.id).catch(() => {});
    }
    return due.length;
  } catch {
    return 0;
  }
}
