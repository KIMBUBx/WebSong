import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashApiKey } from "@/lib/apiAuth";
import { normalizeThaiMobile } from "@/lib/angpaoEngine";
import { ensureDatabaseReady, formatDbErrorMessage } from "@/lib/ensureDb";

export async function GET() {
  try {
    await ensureDatabaseReady();
    const [clients, webhooks] = await Promise.all([
      prisma.apiClient.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          _count: { select: { redemptions: true } },
        },
      }),
      prisma.webhookDelivery.findMany({
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

    return NextResponse.json({
      success: true,
      clients,
      webhooks,
    });
  } catch (err) {
    console.error("GET /api/keys Error:", err);
    const formatted = formatDbErrorMessage(err, "ไม่สามารถโหลดรายการ API Key ได้");
    return NextResponse.json({ success: false, code: formatted.code, error: formatted.message }, { status: formatted.status });
  }
}

export async function POST(req: Request) {
  try {
    await ensureDatabaseReady();
    const body = await req.json().catch(() => ({}));
    let name = String(body?.name || "").trim();

    if (!name) {
      const existingCount = await prisma.apiClient.count();
      name = `API Key #${existingCount + 1}`;
    }

    const rawPhone = String(body?.targetPhone || body?.phone_number || "").trim();
    const cleanPhone = rawPhone ? normalizeThaiMobile(rawPhone) : null;
    if (cleanPhone && cleanPhone.length !== 10) {
      return NextResponse.json({ success: false, error: "เบอร์รับซองประจำ Key ต้องเป็นตัวเลข 10 หลัก" }, { status: 400 });
    }

    const webhookUrl = String(body?.webhookUrl || body?.webhook_url || "").trim() || null;
    const webhookSecret = String(body?.webhookSecret || body?.webhook_secret || "").trim() || null;
    const rateLimitPerMin = Math.min(2000, Math.max(1, parseInt(String(body?.rateLimitPerMin || "60"), 10) || 60));

    const quotaRaw = body?.quotaLimit;
    const quotaLimit =
      quotaRaw === null || quotaRaw === undefined || quotaRaw === "" || Number(quotaRaw) <= 0
        ? null
        : Math.floor(Number(quotaRaw));

    const allowedIpsInput = String(body?.allowedIps || "").trim();
    const allowedIpsArr = allowedIpsInput
      ? allowedIpsInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const apiKey = `angpao_live_${crypto.randomBytes(18).toString("hex")}`;
    const apiKeyHash = hashApiKey(apiKey);

    const created = await prisma.apiClient.create({
      data: {
        name,
        apiKey,
        apiKeyHash,
        targetPhone: cleanPhone,
        webhookUrl,
        webhookSecret,
        allowedIps: JSON.stringify(allowedIpsArr),
        rateLimitPerMin,
        quotaLimit,
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, client: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/keys Error:", err);
    const formatted = formatDbErrorMessage(err, "สร้าง API Key ไม่สำเร็จ");
    return NextResponse.json({ success: false, code: formatted.code, error: formatted.message }, { status: formatted.status });
  }
}
