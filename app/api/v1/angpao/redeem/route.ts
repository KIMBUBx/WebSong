import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  extractTrueMoneyVoucherHash,
  normalizeThaiMobile,
  buildVoucherUrl,
} from "@/lib/angpaoEngine";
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
import { ensureDatabaseReady } from "@/lib/ensureDb";

export async function POST(req: Request) {
  const startTime = Date.now();
  const requestId = `tmn_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  let heldSlot: { apiKeyId: string; scopedKey: string; isExplicit: boolean } | null = null;
  let rateLimitHeaders: Record<string, string> = {};

  try {
    await ensureDatabaseReady();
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
    const rawPhoneInput = String(body.phone_number ?? body.phoneNumber ?? body.phone ?? "").trim();

    const hash = extractTrueMoneyVoucherHash(rawVoucherInput) || rawVoucherInput;
    const isPing = Boolean(hash && String(hash).startsWith("TEST_PING_"));

    const authCheck = await authorizeGatewayRequest(req, requestId, startTime, {
      allowDemoPing: isPing || Boolean(mockScenario),
    });
    if (!authCheck.authorized) {
      return authCheck.response;
    }
    rateLimitHeaders = authCheck.rateLimitHeaders || {};
    const clientIp = extractGatewayClientIp(req);

    // Resolve recipient phone:
    // - For a Client API Key: use explicit body phone_number OR client's linked targetPhone ONLY (do NOT fall back to global phone).
    // - For Master Key / Demo Ping: allow fallback to global SystemSetting truemoney_phone.
    let targetPhone = "";
    if (authCheck.client) {
      targetPhone = normalizeThaiMobile(rawPhoneInput) || normalizeThaiMobile(authCheck.client.targetPhone || "");
    } else {
      targetPhone = await resolveTargetPhone(rawPhoneInput, null);
    }

    if (mockScenario) {
      const mockQuota = buildClientQuotaSnapshot(authCheck.client);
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

    // Ping check for API testers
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
            message_th: targetPhone
              ? "ทดสอบการเชื่อมต่อระบบ API รับซอง TrueMoney สำเร็จสมบูรณ์"
              : "เชื่อมต่อ API สำเร็จ (แต่ API Key นี้ยังไม่ได้เชื่อมเบอร์รับเงิน TrueMoney)",
            message_en: "TrueMoney voucher API ping test successful.",
            amount: 100.0,
            currency: "THB",
            owner_name_masked: "ผู้ทดสอบระบบ",
            phone_linked: Boolean(targetPhone && targetPhone.length === 10),
            redeemed_to_phone: targetPhone || null,
            redeemed_at: new Date().toISOString(),
            verified_by: "TrueMoney Angpao Database Engine",
          },
        },
        { headers: rateLimitHeaders }
      );
    }

    // Enforce linked phone check before contacting TrueMoney
    if (!targetPhone || targetPhone.length !== 10 || !targetPhone.startsWith("0")) {
      const errCode = targetPhone ? "INVALID_PHONE_NUMBER" : "PHONE_NOT_LINKED";
      const errTh = targetPhone
        ? "เบอร์โทรศัพท์สำหรับรับเงิน TrueMoney ไม่ถูกต้อง (ต้องเป็นตัวเลข 10 หลัก)"
        : "API Key นี้ยังไม่ได้เชื่อมเบอร์รับเงิน TrueMoney กรุณาเชื่อมเบอร์กับ API ก่อนใช้งาน (ผ่านหน้าเว็บ หรือ PATCH /api/v1/account)";
      const errEn = targetPhone
        ? "Invalid recipient phone number. Must be a 10-digit Thai mobile number."
        : "This API Key is not linked to a TrueMoney phone number yet. Bind a phone number via dashboard or PATCH /api/v1/account.";

      const execMs = Math.max(5, Date.now() - startTime);
      await prisma.voucherRedemption
        .create({
          data: {
            requestId,
            voucherHash: hash || rawVoucherInput.slice(0, 64),
            voucherUrl: /^[a-zA-Z0-9_-]+$/.test(hash) ? buildVoucherUrl(hash) : rawVoucherInput,
            targetPhone: targetPhone || "NOT_LINKED",
            status: "FAILED",
            code: errCode,
            amount: 0,
            messageTh: errTh,
            messageEn: errEn,
            transportUsed: "validation",
            executionTimeMs: execMs,
            source: "API_V1",
            apiKeyId: authCheck.client?.id || null,
            ipAddress: clientIp || null,
            isMock: false,
          },
        })
        .catch(() => {});

      if (authCheck.client) {
        await prisma.apiClient
          .update({
            where: { id: authCheck.client.id },
            data: { totalRequests: { increment: 1 } },
          })
          .catch(() => {});
      }

      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: execMs,
          error: {
            code: errCode,
            message_th: errTh,
            message_en: errEn,
          },
        },
        { status: 400, headers: rateLimitHeaders }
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
