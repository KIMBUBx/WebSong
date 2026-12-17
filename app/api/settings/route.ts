import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeThaiMobile } from "@/lib/angpaoEngine";

const SETTING_KEYS = [
  "truemoney_phone",
  "master_api_key",
  "angpao_api_endpoint",
  "tmn_proxy_url",
  "discord_webhook_url",
  "prevent_duplicate_redeem",
] as const;

export async function GET() {
  try {
    const rows = await prisma.systemSetting.findMany();
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = r.value;
    }
    return NextResponse.json({
      success: true,
      settings: {
        truemoney_phone: map.truemoney_phone ?? (process.env.TRUEMONEY_PHONE || ""),
        master_api_key: map.master_api_key ?? (process.env.MASTER_API_KEY || "angpao_master_change_me_2026"),
        angpao_api_endpoint: map.angpao_api_endpoint ?? "",
        tmn_proxy_url: map.tmn_proxy_url ?? (process.env.TMN_UPSTREAM_PROXY || ""),
        discord_webhook_url: map.discord_webhook_url ?? "",
        prevent_duplicate_redeem: map.prevent_duplicate_redeem ?? "true",
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "ไม่สามารถโหลดการตั้งค่าได้" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));

    if (body.truemoney_phone !== undefined && String(body.truemoney_phone).trim() !== "") {
      const cleanPhone = normalizeThaiMobile(String(body.truemoney_phone));
      if (cleanPhone.length !== 10) {
        return NextResponse.json(
          { success: false, error: "เบอร์รับซอง TrueMoney ต้องเป็นตัวเลข 10 หลัก (เช่น 0812345678)" },
          { status: 400 }
        );
      }
      body.truemoney_phone = cleanPhone;
    }

    for (const key of SETTING_KEYS) {
      if (body[key] !== undefined) {
        const val = String(body[key] ?? "").trim();
        await prisma.systemSetting.upsert({
          where: { key },
          update: { value: val },
          create: { key, value: val },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: "บันทึกการตั้งค่าไม่สำเร็จ" }, { status: 500 });
  }
}
