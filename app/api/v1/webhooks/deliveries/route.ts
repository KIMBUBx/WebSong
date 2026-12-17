import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeGatewayRequest } from "@/lib/apiAuth";
import { processDueWebhookDeliveries } from "@/lib/webhookQueue";

export async function GET(req: Request) {
  const startTime = Date.now();
  const requestId = `whd_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    const authCheck = await authorizeGatewayRequest(req, requestId, startTime);
    if (!authCheck.authorized) {
      return authCheck.response;
    }

    const rlHeaders = authCheck.rateLimitHeaders || {};
    await processDueWebhookDeliveries(false);

    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
    const statusFilter = (url.searchParams.get("status") || "").trim().toUpperCase();

    const where: any = {};
    if (authCheck.clientId) {
      where.apiKeyId = authCheck.clientId;
    } else if (authCheck.isMaster) {
      const keyFilter = (url.searchParams.get("api_key_id") || "").trim();
      if (keyFilter) where.apiKeyId = keyFilter;
    }

    if (statusFilter === "PENDING" || statusFilter === "SUCCESS" || statusFilter === "FAILED") {
      where.status = statusFilter;
    }

    const [total, items] = await Promise.all([
      prisma.webhookDelivery.count({ where }),
      prisma.webhookDelivery.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          apiKeyId: true,
          eventType: true,
          targetUrl: true,
          responseStatus: true,
          responseBody: true,
          attemptCount: true,
          nextRetryAt: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Math.max(5, Date.now() - startTime),
        data: {
          items,
          pagination: {
            page,
            limit,
            total,
            total_pages: Math.ceil(total / limit),
          },
        },
      },
      { headers: rlHeaders }
    );
  } catch (err) {
    console.error("v1 Webhook Deliveries Error:", err);
    return NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "INTERNAL_ERROR",
          message_th: "ไม่สามารถดึงประวัติการส่ง Webhook ได้",
          message_en: "Failed to fetch webhook deliveries.",
        },
      },
      { status: 500 }
    );
  }
}
