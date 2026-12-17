import crypto from "crypto";
import { NextResponse } from "next/server";
import { ApiClient } from "@prisma/client";
import { prisma } from "./prisma";
import { checkSlidingRateLimit, buildRateLimitHeaders, RateLimitCheckResult } from "./rateLimit";

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim()).digest("hex");
}

export function extractGatewayClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  const xff = req.headers.get("x-forwarded-for");
  const xri = req.headers.get("x-real-ip");
  const raw = cf ? cf.trim() : xff ? xff.split(",")[0].trim() : (xri || "").trim();
  return raw.replace(/^::ffff:/i, "");
}

function ipv4ToInt(ip: string): number | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((p) => p < 0 || p > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function isIpAllowedForClient(clientIp: string, allowedIpsJson?: string | null): boolean {
  let allowedIps: string[] = [];
  if (allowedIpsJson) {
    try {
      const parsed = JSON.parse(allowedIpsJson);
      if (Array.isArray(parsed)) allowedIps = parsed;
    } catch {}
  }
  if (allowedIps.length === 0) return true;
  const cleanedRules = allowedIps.map((s) => String(s || "").trim()).filter(Boolean);
  if (cleanedRules.length === 0) return true;

  const cleanClientIp = (clientIp || "").trim().replace(/^::ffff:/i, "");
  if (!cleanClientIp) return false;
  const clientV4 = ipv4ToInt(cleanClientIp);

  for (const rule of cleanedRules) {
    if (rule === "*") return true;
    const cleanRule = rule.replace(/^::ffff:/i, "");
    if (cleanRule === cleanClientIp) return true;
    if (cleanRule.includes("/") && clientV4 !== null) {
      const [netStr, prefixStr] = cleanRule.split("/");
      const netV4 = ipv4ToInt(netStr.trim());
      const prefix = parseInt(prefixStr, 10);
      if (netV4 !== null && Number.isFinite(prefix) && prefix >= 0 && prefix <= 32) {
        const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
        if ((clientV4 & mask) === (netV4 & mask)) return true;
      }
    }
  }
  return false;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      host.startsWith("100.64.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function buildClientQuotaSnapshot(client?: ApiClient | null): Record<string, any> | undefined {
  if (!client) return undefined;
  if (client.quotaLimit === null || client.quotaLimit === undefined) {
    return {
      type: "UNLIMITED",
      description: "ไม่จำกัดจำนวนครั้ง (Unlimited)",
      total_requests_all_time: client.totalRequests,
    };
  }
  const remaining = Math.max(0, client.quotaLimit - client.quotaUsed);
  return {
    type: "TOTAL_PACKAGE",
    description: "โควต้ารวมตาม API Key",
    limit: client.quotaLimit,
    used: client.quotaUsed,
    remaining,
    total_requests_all_time: client.totalRequests,
  };
}

export async function authorizeGatewayRequest(
  req: Request,
  requestId: string,
  startTime: number,
  options: { allowDemoPing?: boolean; skipRateLimit?: boolean } = {}
): Promise<
  | {
      authorized: true;
      clientId?: string;
      client?: ApiClient;
      isMaster?: boolean;
      rateLimitHeaders?: Record<string, string>;
    }
  | { authorized: false; response: NextResponse }
> {
  const authHeader = req.headers.get("authorization") || req.headers.get("x-api-key") || "";
  const apiKey = authHeader.replace(/^Bearer\s+/i, "").trim();
  const clientIpForLimit = extractGatewayClientIp(req) || "unknown";

  const rateLimitedResponse = (rl: RateLimitCheckResult) =>
    NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message_th: `ยิงคำขอถี่เกินกำหนด (${rl.limit} ครั้ง/นาที) กรุณารออีก ${rl.retryAfterSec} วินาที`,
          message_en: `Rate limit exceeded (${rl.limit} requests/min). Retry after ${rl.retryAfterSec}s.`,
        },
      },
      { status: 429, headers: buildRateLimitHeaders(rl) }
    );

  if (!apiKey) {
    if (options.allowDemoPing) {
      const demoRl = !options.skipRateLimit
        ? checkSlidingRateLimit(`demo:ip:${clientIpForLimit}`, 60, 60_000)
        : null;
      if (demoRl && !demoRl.allowed) {
        return { authorized: false, response: rateLimitedResponse(demoRl) };
      }
      return { authorized: true, rateLimitHeaders: buildRateLimitHeaders(demoRl) };
    }
    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "MISSING_API_KEY",
            message_th: "กรุณาระบุ API Key ใน Header (Authorization: Bearer <YOUR_API_KEY> หรือ X-API-Key)",
            message_en: "API Key is required in Authorization Bearer or X-API-Key header.",
          },
        },
        { status: 401 }
      ),
    };
  }

  // Check Master API Key (DB setting or .env)
  const masterSetting = await prisma.systemSetting.findUnique({ where: { key: "master_api_key" } });
  const masterKey = (masterSetting?.value || process.env.MASTER_API_KEY || "").trim();
  if (masterKey && apiKey === masterKey) {
    const masterRl = !options.skipRateLimit
      ? checkSlidingRateLimit(`master:${hashApiKey(apiKey).slice(0, 12)}`, 600, 60_000)
      : null;
    if (masterRl && !masterRl.allowed) {
      return { authorized: false, response: rateLimitedResponse(masterRl) };
    }
    return { authorized: true, isMaster: true, rateLimitHeaders: buildRateLimitHeaders(masterRl) };
  }

  // Check ApiClient in DB
  const keyHash = hashApiKey(apiKey);
  const client = await prisma.apiClient.findFirst({
    where: {
      OR: [{ apiKeyHash: keyHash }, { apiKey }],
    },
  });

  if (client) {
    if (!client.isActive) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            success: false,
            request_id: requestId,
            timestamp: new Date().toISOString(),
            execution_time_ms: Date.now() - startTime,
            error: {
              code: "API_KEY_SUSPENDED",
              message_th: "API Key นี้ถูกปิดใช้งานชั่วคราว",
              message_en: "This API Key is currently inactive.",
            },
          },
          { status: 403 }
        ),
      };
    }

    if (client.expiresAt && Date.now() > client.expiresAt.getTime()) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            success: false,
            request_id: requestId,
            timestamp: new Date().toISOString(),
            execution_time_ms: Date.now() - startTime,
            error: {
              code: "API_KEY_EXPIRED",
              message_th: "API Key ของคุณหมดอายุการใช้งานแล้ว",
              message_en: "This API Key has expired.",
            },
          },
          { status: 403 }
        ),
      };
    }

    if (!isIpAllowedForClient(clientIpForLimit, client.allowedIps)) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            success: false,
            request_id: requestId,
            timestamp: new Date().toISOString(),
            execution_time_ms: Date.now() - startTime,
            error: {
              code: "IP_NOT_ALLOWED",
              message_th: `IP ต้นทาง (${clientIpForLimit}) ไม่ได้รับอนุญาตในรายการ Allowed IPs`,
              message_en: `Client IP (${clientIpForLimit}) is not authorized for this API Key.`,
            },
          },
          { status: 403 }
        ),
      };
    }

    const rpm = Math.max(1, client.rateLimitPerMin || 60);
    const clientRl = !options.skipRateLimit
      ? checkSlidingRateLimit(`client:${client.id}`, rpm, 60_000)
      : null;
    if (clientRl && !clientRl.allowed) {
      return { authorized: false, response: rateLimitedResponse(clientRl) };
    }

    if (
      !options.allowDemoPing &&
      client.quotaLimit !== null &&
      client.quotaLimit > 0 &&
      client.quotaUsed >= client.quotaLimit
    ) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            success: false,
            request_id: requestId,
            timestamp: new Date().toISOString(),
            execution_time_ms: Date.now() - startTime,
            error: {
              code: "QUOTA_EXCEEDED",
              message_th: `โควต้าของ API Key นี้หมดแล้ว (${client.quotaUsed} / ${client.quotaLimit})`,
              message_en: `API Key quota exceeded (${client.quotaUsed}/${client.quotaLimit}).`,
            },
          },
          { status: 429 }
        ),
      };
    }

    return {
      authorized: true,
      clientId: client.id,
      client,
      rateLimitHeaders: buildRateLimitHeaders(clientRl),
    };
  }

  return {
    authorized: false,
    response: NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "INVALID_API_KEY",
          message_th: "API Key ไม่ถูกต้องหรือไม่มีอยู่ในระบบ",
          message_en: "Invalid API Key.",
        },
      },
      { status: 401 }
    ),
  };
}
