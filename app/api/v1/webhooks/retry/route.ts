import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeGatewayRequest } from "@/lib/apiAuth";
import { attemptWebhookDelivery } from "@/lib/webhookQueue";

export async function POST(req: Request) {
  const startTime = Date.now();
  const requestId = `whr_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    const authCheck = await authorizeGatewayRequest(req, requestId, startTime);
    if (!authCheck.authorized) {
      return authCheck.response;
    }

    const rlHeaders = authCheck.rateLimitHeaders || {};
    const body = await req.json().catch(() => ({}));
    const deliveryId = String(body.delivery_id || body.deliveryId || body.id || "").trim();

    if (!deliveryId) {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "MISSING_DELIVERY_ID",
            message_th: "กรุณาระบุ delivery_id ที่ต้องการส่งซ้ำ",
            message_en: "delivery_id is required.",
          },
        },
        { status: 400, headers: rlHeaders }
      );
    }

    const existing = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId } });
    if (!existing || (!authCheck.isMaster && existing.apiKeyId !== authCheck.clientId)) {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "DELIVERY_NOT_FOUND",
            message_th: "ไม่พบรายการ Webhook Delivery นี้",
            message_en: "Webhook delivery record not found.",
          },
        },
        { status: 404, headers: rlHeaders }
      );
    }

    const secret = String(authCheck.client?.webhookSecret || authCheck.client?.apiKey || "");
    const updated = await attemptWebhookDelivery(existing.id, secret || undefined, {
      isManualRetry: true,
    });

    if (!updated) {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "RETRY_FAILED",
            message_th: "ไม่สามารถลองส่ง Webhook ซ้ำได้",
            message_en: "Failed to retry webhook delivery.",
          },
        },
        { status: 500, headers: rlHeaders }
      );
    }

    return NextResponse.json(
      {
        success: updated.status === "SUCCESS",
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Math.max(5, Date.now() - startTime),
        data: {
          id: updated.id,
          api_key_id: updated.apiKeyId,
          event_type: updated.eventType,
          target_url: updated.targetUrl,
          response_status: updated.responseStatus,
          response_body: updated.responseBody,
          attempt_count: updated.attemptCount,
          next_retry_at: updated.nextRetryAt,
          status: updated.status,
          updated_at: updated.updatedAt,
        },
      },
      { headers: rlHeaders }
    );
  } catch (err) {
    console.error("v1 Webhook Retry Error:", err);
    return NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "INTERNAL_ERROR",
          message_th: "เกิดข้อผิดพลาดในการส่ง Webhook ซ้ำ",
          message_en: "Internal error retrying webhook delivery.",
        },
      },
      { status: 500 }
    );
  }
}
