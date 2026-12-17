import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractTrueMoneyVoucherHash } from "@/lib/angpaoEngine";
import {
  authorizeGatewayRequest,
  buildClientQuotaSnapshot,
  hashApiKey,
  isSafePublicHttpUrl,
  extractGatewayClientIp,
} from "@/lib/apiAuth";
import {
  acquireIdempotencySlot,
  completeIdempotencySlot,
  releaseIdempotencySlot,
} from "@/lib/idempotency";
import { enqueueAndDispatchWebhook, processDueWebhookDeliveries } from "@/lib/webhookQueue";
import { parseMockAngpaoScenarioHeader, buildMockAngpaoScenarioResponse } from "@/lib/mockAngpao";
import { executeAndRecordRedemption, resolveTargetPhone } from "@/lib/voucherService";

export async function POST(req: Request) {
  const startTime = Date.now();
  const requestId = `tmn_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  let heldSlot: { apiKeyId: string; scopedKey: string; isExplicit: boolean } | null = null;
  let rateLimitHeaders: Record<string, string> = {};

  try {
    processDueWebhookDeliveries(false).catch(() => {});

    const apiKeyHeader = (req.headers.get("authorization") || req.headers.get("x-api-key") || "")
      .replace(/^Bearer\s+/i, "")
      .trim();
    const mockScenario = parseMockAngpaoScenarioHeader(req.headers.get("x-mock-scenario"));
    const explicitIdemKey = (
      req.headers.get("idempotency-key") ||
      req.headers.get("x-idempotency-key") ||
      ""
    ).trim();

    const body = await req.json().catch(() => ({}));
    const rawVoucherInput = String(body.voucher_url ?? body.voucherUrl ?? "").trim();
    const rawPhoneInput = body.phone_number ?? body.phoneNumber ?? body.phone ?? "";

    const hash = extractTrueMoneyVoucherHash(rawVoucherInput) || rawVoucherInput;
    const isPing = Boolean(hash && String(hash).startsWith("TEST_PING_"));

    const authCheck = await authorizeGatewayRequest(req, requestId, startTime, {
      allowDemoPing: isPing || Boolean(mockScenario),
    });
    if (!authCheck.authorized) {
      return authCheck.response;
    }
    rateLimitHeaders = authCheck.rateLimitHeaders || {};

    if (mockScenario) {
      const mockQuota = buildClientQuotaSnapshot(authCheck.client);
      const targetPhone = await resolveTargetPhone(rawPhoneInput, authCheck.client?.targetPhone);
      const mockOut = buildMockAngpaoScenarioResponse({
        scenario: mockScenario,
        requestId,
        startTime,
        quotaInfo: mockQuota,
        targetPhone: targetPhone || "0812345678",
      });
      return NextResponse.json(mockOut.body, { status: mockOut.status, headers: rateLimitHeaders });
    }

    if (!rawVoucherInput) {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "MISSING_VOUCHER_URL",
            message_th: "กรุณาส่งลิงก์ซองของขวัญ TrueMoney ที่ถูกต้อง",
            message_en: "Please provide a valid TrueMoney gift voucher link or hash.",
          },
        },
        { status: 400, headers: rateLimitHeaders }
      );
    }

    const targetPhone = await resolveTargetPhone(
      typeof rawPhoneInput === "string" ? rawPhoneInput : "",
      authCheck.client?.targetPhone
    );

    if (!isPing && (!targetPhone || targetPhone.length !== 10)) {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "MISSING_TARGET_PHONE",
            message_th: "ยังไม่ได้ตั้งค่าเบอร์รับซอง TrueMoney กรุณาระบุ phone_number หรือตั้งค่าเบอร์เริ่มต้นในระบบ",
            message_en: "Target TrueMoney phone number is not configured.",
          },
        },
        { status: 400, headers: rateLimitHeaders }
      );
    }

    if (isPing) {
      return NextResponse.json(
        {
          success: true,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Math.max(10, Date.now() - startTime),
          data: {
            voucher_hash: hash,
            status: "SUCCESS",
            message_th: "ทดสอบการเชื่อมต่อระบบ API รับซอง TrueMoney สำเร็จสมบูรณ์",
            message_en: "TrueMoney voucher API ping test successful.",
            amount: 100.0,
            currency: "THB",
            owner_name_masked: "ผู้ทดสอบระบบ",
            redeemed_to_phone: targetPhone || "0812345678",
            redeemed_at: new Date().toISOString(),
            verified_by: "TrueMoney Angpao Database Engine",
          },
        },
        { headers: rateLimitHeaders }
      );
    }

    const idemClientId =
      authCheck.client?.id ||
      (authCheck.isMaster ? "MASTER" : hashApiKey(apiKeyHeader || "anon").slice(0, 24));
    const voucherDigest = crypto
      .createHash("sha256")
      .update(`angpao:${hash.trim()}:${targetPhone.trim()}`)
      .digest("hex");

    const slot = await acquireIdempotencySlot({
      apiKeyId: idemClientId,
      rawKey: explicitIdemKey ? `tmn:${explicitIdemKey}` : voucherDigest,
      isFallbackHash: !explicitIdemKey,
    });
    if (slot.state === "REPLAY") {
      return new NextResponse(slot.responseBody, {
        status: slot.responseStatus,
        headers: {
          "Content-Type": "application/json",
          "X-Idempotent-Replay": "true",
          ...rateLimitHeaders,
        },
      });
    }
    if (slot.state === "PROCESSING") {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Date.now() - startTime,
          error: {
            code: "PROCESSING",
            message_th: "ระบบกำลังตรวจสอบซองของขวัญนี้อยู่ กรุณารอสักครู่",
            message_en: "This voucher redemption request is currently processing.",
          },
        },
        { status: 409, headers: rateLimitHeaders }
      );
    }
    heldSlot = { apiKeyId: idemClientId, scopedKey: slot.scopedKey, isExplicit: Boolean(explicitIdemKey) };

    const respondWithIdempotency = async (payloadObj: any, statusCode: number) => {
      const serialized = JSON.stringify(payloadObj);
      if (heldSlot) {
        if (heldSlot.isExplicit) {
          await completeIdempotencySlot({
            apiKeyId: heldSlot.apiKeyId,
            scopedKey: heldSlot.scopedKey,
            responseStatus: statusCode,
            responseBody: serialized,
          });
        } else {
          await releaseIdempotencySlot(heldSlot.apiKeyId, heldSlot.scopedKey);
        }
        heldSlot = null;
      }
      return new NextResponse(serialized, {
        status: statusCode,
        headers: { "Content-Type": "application/json", ...rateLimitHeaders },
      });
    };

    const clientIp = extractGatewayClientIp(req);
    const { result: tmnResult, voucherHash, isInfraError } = await executeAndRecordRedemption({
      requestId,
      voucherInput: rawVoucherInput,
      targetPhone,
      source: "API_V1",
      apiKeyId: authCheck.client?.id || null,
      ipAddress: clientIp || null,
      startTime,
    });

    const execMs = Math.max(10, Date.now() - startTime);

    let updatedClient = authCheck.client;
    if (authCheck.client && !isInfraError) {
      updatedClient = await prisma.apiClient.update({
        where: { id: authCheck.client.id },
        data: {
          quotaUsed: { increment: 1 },
          totalRequests: { increment: 1 },
        },
      });
    } else if (authCheck.client && isInfraError) {
      updatedClient = await prisma.apiClient.update({
        where: { id: authCheck.client.id },
        data: {
          totalRequests: { increment: 1 },
        },
      });
    }

    if (!tmnResult.success) {
      const httpStatus = isInfraError ? 503 : 400;
      return await respondWithIdempotency(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: execMs,
          error: {
            code: tmnResult.code,
            message_th: tmnResult.message_th,
            message_en: tmnResult.message_en,
          },
        },
        httpStatus
      );
    }

    const quotaInfo = buildClientQuotaSnapshot(updatedClient);
    const responseData = {
      voucher_hash: voucherHash,
      status: "SUCCESS",
      message_th: tmnResult.message_th,
      message_en: tmnResult.message_en,
      amount: tmnResult.amount || 0,
      currency: "THB",
      owner_name_masked: tmnResult.owner_name || "ผู้ส่งซองของขวัญ",
      redeemed_to_phone: tmnResult.redeemed_to || targetPhone,
      redeemed_at: new Date().toISOString(),
      transport_used: tmnResult.transport_used || "unknown",
      verified_by: "TrueMoney Angpao Database Engine",
      ...(quotaInfo ? { quota: quotaInfo } : {}),
    };

    if (updatedClient?.webhookUrl && isSafePublicHttpUrl(updatedClient.webhookUrl)) {
      const whPayload = JSON.stringify({
        event: "angpao.redeemed",
        request_id: requestId,
        timestamp: new Date().toISOString(),
        success: true,
        data: responseData,
      });
      await enqueueAndDispatchWebhook({
        apiKeyId: updatedClient.id,
        eventType: "angpao.redeemed",
        targetUrl: updatedClient.webhookUrl,
        payload: whPayload,
        secret: updatedClient.webhookSecret || updatedClient.apiKey,
        background: true,
      }).catch(() => {});
    }

    return await respondWithIdempotency(
      {
        success: true,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: execMs,
        ...(quotaInfo ? { quota: quotaInfo } : {}),
        data: responseData,
      },
      200
    );
  } catch (error: any) {
    if (heldSlot) {
      await releaseIdempotencySlot(heldSlot.apiKeyId, heldSlot.scopedKey);
    }
    console.error("API Angpao Redeem Error:", error);
    return NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "UPSTREAM_GATEWAY_ERROR",
          message_th: "ระบบช่องทางเชื่อมต่อ TrueMoney ไม่พร้อมให้บริการชั่วคราว",
          message_en: "TrueMoney gateway is temporarily unavailable.",
        },
      },
      { status: 500, headers: rateLimitHeaders }
    );
  }
}
