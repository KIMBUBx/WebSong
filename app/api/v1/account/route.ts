import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeGatewayRequest, buildClientQuotaSnapshot, isSafePublicHttpUrl } from "@/lib/apiAuth";
import { normalizeThaiMobile } from "@/lib/angpaoEngine";
import { ensureDatabaseReady } from "@/lib/ensureDb";

export async function GET(req: Request) {
  const startTime = Date.now();
  const requestId = `acct_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    await ensureDatabaseReady();
    const authCheck = await authorizeGatewayRequest(req, requestId, startTime);
    if (!authCheck.authorized) {
      return authCheck.response;
    }

    const rlHeaders = authCheck.rateLimitHeaders || {};
    const c = authCheck.client;

    if (!c) {
      const phoneSetting = await prisma.systemSetting.findUnique({ where: { key: "truemoney_phone" } });
      const masterPhone = normalizeThaiMobile(phoneSetting?.value || process.env.TRUEMONEY_PHONE || "");
      return NextResponse.json(
        {
          success: true,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Math.max(5, Date.now() - startTime),
          data: {
            key_type: "MASTER",
            status: "ACTIVE",
            phone_linked: masterPhone.length === 10,
            target_phone: masterPhone.length === 10 ? masterPhone : null,
            scopes: ["angpao:redeem", "account:write", "logs:read", "webhooks:manage"],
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
          phone_linked: Boolean(c.targetPhone && c.targetPhone.length === 10),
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

async function handleBindUpdate(req: Request) {
  const startTime = Date.now();
  const requestId = `acct_upd_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    await ensureDatabaseReady();
    const authCheck = await authorizeGatewayRequest(req, requestId, startTime);
    if (!authCheck.authorized) {
      return authCheck.response;
    }

    const rlHeaders = authCheck.rateLimitHeaders || {};
    const body = await req.json().catch(() => ({}));

    const hasPhoneField =
      body.phone_number !== undefined ||
      body.target_phone !== undefined ||
      body.targetPhone !== undefined ||
      body.phone !== undefined;
    const rawPhone = String(
      body.phone_number ?? body.target_phone ?? body.targetPhone ?? body.phone ?? ""
    ).trim();

    let cleanPhone: string | null | undefined = undefined;
    if (hasPhoneField) {
      if (!rawPhone) {
        cleanPhone = null;
      } else {
        const normalized = normalizeThaiMobile(rawPhone);
        if (normalized.length !== 10 || !normalized.startsWith("0")) {
          return NextResponse.json(
            {
              success: false,
              request_id: requestId,
              timestamp: new Date().toISOString(),
              execution_time_ms: Date.now() - startTime,
              error: {
                code: "INVALID_PHONE_NUMBER",
                message_th: "เบอร์โทรศัพท์สำหรับรับเงิน TrueMoney ไม่ถูกต้อง (ต้องเป็นตัวเลข 10 หลัก เช่น 0812345678)",
                message_en: "Invalid recipient phone number. Must be a 10-digit Thai mobile number starting with 0.",
              },
            },
            { status: 400, headers: rlHeaders }
          );
        }
        cleanPhone = normalized;
      }
    }

    if (authCheck.isMaster && !authCheck.client) {
      if (cleanPhone !== undefined) {
        await prisma.systemSetting.upsert({
          where: { key: "truemoney_phone" },
          update: { value: cleanPhone || "" },
          create: { key: "truemoney_phone", value: cleanPhone || "" },
        });
      }
      return NextResponse.json(
        {
          success: true,
          request_id: requestId,
          timestamp: new Date().toISOString(),
          execution_time_ms: Math.max(5, Date.now() - startTime),
          data: {
            key_type: "MASTER",
            phone_linked: Boolean(cleanPhone),
            target_phone: cleanPhone ?? null,
            message_th: cleanPhone ? `เชื่อมเบอร์รับซอง ${cleanPhone} สำเร็จ` : "อัปเดตข้อมูลสำเร็จ",
          },
        },
        { headers: rlHeaders }
      );
    }

    const client = authCheck.client!;
    const updateData: Record<string, any> = {};

    if (cleanPhone !== undefined) {
      updateData.targetPhone = cleanPhone;
    }
    if (typeof body.name === "string" && body.name.trim()) {
      updateData.name = body.name.trim().slice(0, 120);
    }
    if (body.webhook_url !== undefined || body.webhookUrl !== undefined) {
      const wh = String(body.webhook_url ?? body.webhookUrl ?? "").trim();
      if (!wh) {
        updateData.webhookUrl = null;
      } else if (!isSafePublicHttpUrl(wh)) {
        return NextResponse.json(
          {
            success: false,
            request_id: requestId,
            timestamp: new Date().toISOString(),
            execution_time_ms: Date.now() - startTime,
            error: {
              code: "INVALID_WEBHOOK_URL",
              message_th: "Webhook URL ไม่ถูกต้องหรือไม่ปลอดภัย",
              message_en: "Invalid or unsafe webhook URL.",
            },
          },
          { status: 400, headers: rlHeaders }
        );
      } else {
        updateData.webhookUrl = wh;
      }
    }
    if (body.webhook_secret !== undefined || body.webhookSecret !== undefined) {
      updateData.webhookSecret = String(body.webhook_secret ?? body.webhookSecret ?? "").trim() || null;
    }

    const updated = await prisma.apiClient.update({
      where: { id: client.id },
      data: updateData,
    });

    return NextResponse.json(
      {
        success: true,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Math.max(5, Date.now() - startTime),
        data: {
          client_id: updated.id,
          name: updated.name,
          status: updated.isActive ? "ACTIVE" : "SUSPENDED",
          phone_linked: Boolean(updated.targetPhone && updated.targetPhone.length === 10),
          target_phone: updated.targetPhone || null,
          webhook_url: updated.webhookUrl || null,
          message_th: updated.targetPhone
            ? `เชื่อมข้อมูล API (${updated.name}) กับเบอร์ ${updated.targetPhone} เรียบร้อยแล้ว`
            : "อัปเดตข้อมูล API Key เรียบร้อยแล้ว",
          message_en: "API Key profile updated successfully.",
        },
      },
      { headers: rlHeaders }
    );
  } catch (err) {
    console.error("PATCH /api/v1/account Error:", err);
    return NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "INTERNAL_ERROR",
          message_th: "ไม่สามารถอัปเดตข้อมูล API Key ได้",
          message_en: "Failed to update API account.",
        },
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  return handleBindUpdate(req);
}

export async function PUT(req: Request) {
  return handleBindUpdate(req);
}

export async function POST(req: Request) {
  return handleBindUpdate(req);
}
