import { NextResponse } from "next/server";
import { authorizeGatewayRequest, buildClientQuotaSnapshot } from "@/lib/apiAuth";

export async function GET(req: Request) {
  const startTime = Date.now();
  const requestId = `acct_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    const authCheck = await authorizeGatewayRequest(req, requestId, startTime);
    if (!authCheck.authorized) {
      return authCheck.response;
    }

    const rlHeaders = authCheck.rateLimitHeaders || {};
    const c = authCheck.client;

    if (!c) {
      return NextResponse.json(
        {
          success: true,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Math.max(5, Date.now() - startTime),
          data: {
            key_type: "MASTER",
            status: "ACTIVE",
            scopes: ["angpao:redeem", "logs:read", "webhooks:manage"],
          },
        },
        { headers: rlHeaders }
      );
    }

    return NextResponse.json(
      {
        success: true,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Math.max(5, Date.now() - startTime),
        data: {
          client_id: c.id,
          name: c.name,
          status: c.isActive ? "ACTIVE" : "SUSPENDED",
          expires_at: c.expiresAt,
          target_phone: c.targetPhone || null,
          rate_limit: {
            requests_per_minute: c.rateLimitPerMin,
          },
          quota: buildClientQuotaSnapshot(c),
          webhook: {
            enabled: Boolean(c.webhookUrl),
            url: c.webhookUrl || null,
            signed_hmac_sha256: true,
            events: ["angpao.redeemed"],
          },
        },
      },
      { headers: rlHeaders }
    );
  } catch {
    return NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "INTERNAL_ERROR",
          message_th: "ไม่สามารถดึงข้อมูลสถานะ API Key ได้",
          message_en: "Failed to fetch API account status.",
        },
      },
      { status: 500 }
    );
  }
}
