import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractTrueMoneyVoucherHash } from "@/lib/angpaoEngine";
import { extractGatewayClientIp } from "@/lib/apiAuth";
import { parseMockAngpaoScenarioHeader, buildMockAngpaoScenarioResponse } from "@/lib/mockAngpao";
import { executeAndRecordRedemption, resolveTargetPhone } from "@/lib/voucherService";
import { ensureDatabaseReady, formatDbErrorMessage } from "@/lib/ensureDb";

export async function POST(req: Request) {
  const startTime = Date.now();
  const requestId = `web_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    await ensureDatabaseReady();
    const body = await req.json().catch(() => ({}));
    const rawVoucher = String(body.voucherUrl ?? body.voucher_url ?? body.code ?? "").trim();
    const rawPhone = String(body.phoneNumber ?? body.phone_number ?? body.phone ?? "").trim();
    const mockScenarioHeader = parseMockAngpaoScenarioHeader(
      body.mockScenario || req.headers.get("x-mock-scenario")
    );

    if (!rawVoucher && !mockScenarioHeader) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "MISSING_VOUCHER_URL",
            message_th: "กรุณาระบุลิงก์ซองของขวัญ TrueMoney หรือรหัสซอง",
            message_en: "Please provide a TrueMoney gift voucher link or hash.",
          },
        },
        { status: 400 }
      );
    }

    const targetPhone = await resolveTargetPhone(rawPhone);
    const clientIp = extractGatewayClientIp(req);

    if (mockScenarioHeader) {
      const mockRes = buildMockAngpaoScenarioResponse({
        scenario: mockScenarioHeader,
        requestId,
        startTime,
        quotaInfo: null,
        targetPhone: targetPhone || "0812345678",
      });
      const mockBody = mockRes.body as any;
      const isOk = Boolean(mockBody.success);
      await prisma.voucherRedemption.create({
        data: {
          requestId,
          voucherHash: isOk ? mockBody.data.voucher_hash : `MOCK_${mockScenarioHeader}_${Date.now()}`,
          voucherUrl: rawVoucher || "https://gift.truemoney.com/campaign/?v=MOCK_SANDBOX",
          targetPhone: targetPhone || "0812345678",
          status: isOk ? "SUCCESS" : "FAILED",
          code: isOk ? "SUCCESS" : mockBody.error.code,
          amount: isOk ? mockBody.data.amount : 0,
          ownerName: isOk ? mockBody.data.owner_name_masked : null,
          messageTh: isOk ? mockBody.data.message_th : mockBody.error.message_th,
          messageEn: isOk ? mockBody.data.message_en : mockBody.error.message_en,
          transportUsed: "mock_sandbox",
          executionTimeMs: Math.max(5, Date.now() - startTime),
          source: "WEB",
          ipAddress: clientIp || null,
          isMock: true,
          rawResponse: JSON.stringify(mockBody),
          redeemedAt: isOk ? new Date() : null,
        },
      });
      return NextResponse.json(mockBody, { status: mockRes.status });
    }

    const hash = extractTrueMoneyVoucherHash(rawVoucher) || rawVoucher;
    if (hash.startsWith("TEST_PING_")) {
      const pingPhone = targetPhone || "0812345678";
      const rec = await prisma.voucherRedemption.create({
        data: {
          requestId,
          voucherHash: hash,
          voucherUrl: rawVoucher,
          targetPhone: pingPhone,
          status: "SUCCESS",
          code: "SUCCESS",
          amount: 100,
          ownerName: "ผู้ทดสอบระบบ",
          messageTh: "ทดสอบการเชื่อมต่อระบบรับซอง TrueMoney สำเร็จสมบูรณ์",
          messageEn: "TrueMoney voucher ping test successful.",
          transportUsed: "ping_test",
          executionTimeMs: Math.max(5, Date.now() - startTime),
          source: "WEB",
          ipAddress: clientIp || null,
          isMock: true,
          redeemedAt: new Date(),
        },
      });
      return NextResponse.json({
        success: true,
        request_id: requestId,
        record_id: rec.id,
        data: {
          voucher_hash: hash,
          amount: 100,
          owner_name_masked: "ผู้ทดสอบระบบ",
          redeemed_to_phone: pingPhone,
          transport_used: "ping_test",
          message_th: rec.messageTh,
        },
      });
    }

    if (!targetPhone || targetPhone.length !== 10) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "MISSING_TARGET_PHONE",
            message_th: "กรุณาระบุเบอร์ TrueMoney 10 หลัก หรือตั้งค่าเบอร์เริ่มต้นที่หน้าตั้งค่า",
            message_en: "Target 10-digit TrueMoney phone number is required.",
          },
        },
        { status: 400 }
      );
    }

    const { result, voucherHash, recordId, isInfraError } = await executeAndRecordRedemption({
      requestId,
      voucherInput: rawVoucher,
      targetPhone,
      source: "WEB",
      ipAddress: clientIp || null,
      startTime,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          request_id: requestId,
          record_id: recordId,
          execution_time_ms: Date.now() - startTime,
          error: {
            code: result.code,
            message_th: result.message_th,
            message_en: result.message_en,
            transport_used: result.transport_used,
          },
        },
        { status: isInfraError ? 503 : 400 }
      );
    }

    return NextResponse.json({
      success: true,
      request_id: requestId,
      record_id: recordId,
      execution_time_ms: Date.now() - startTime,
      data: {
        voucher_hash: voucherHash,
        amount: result.amount || 0,
        currency: "THB",
        owner_name_masked: result.owner_name || "ผู้ส่งซองของขวัญ",
        redeemed_to_phone: result.redeemed_to || targetPhone,
        transport_used: result.transport_used,
        message_th: result.message_th,
        message_en: result.message_en,
        redeemed_at: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.error("Web Voucher Redeem Error:", err);
    const formatted = formatDbErrorMessage(err, "เกิดข้อผิดพลาดในการประมวลผลรับซอง");
    return NextResponse.json(
      {
        success: false,
        error: {
          code: formatted.code,
          message_th: formatted.message,
          message_en: err?.message || "Internal error",
        },
      },
      { status: formatted.status }
    );
  }
}
