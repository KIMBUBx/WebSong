import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeThaiMobile } from "@/lib/angpaoEngine";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const data: Record<string, any> = {};

    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
    }
    if (typeof body.name === "string" && body.name.trim()) {
      data.name = body.name.trim();
    }
    if (body.targetPhone !== undefined) {
      const raw = String(body.targetPhone || "").trim();
      if (!raw) {
        data.targetPhone = null;
      } else {
        const clean = normalizeThaiMobile(raw);
        if (clean.length !== 10) {
          return NextResponse.json(
            { success: false, error: "เบอร์รับซองต้องเป็นตัวเลข 10 หลัก (เช่น 0812345678)" },
            { status: 400 }
          );
        }
        data.targetPhone = clean;
      }
    }
    if (body.webhookUrl !== undefined) {
      data.webhookUrl = String(body.webhookUrl || "").trim() || null;
    }
    if (body.resetQuota === true) {
      data.quotaUsed = 0;
    }

    const updated = await prisma.apiClient.update({
      where: { id },
      data,
    });
    return NextResponse.json({ success: true, client: updated });
  } catch {
    return NextResponse.json({ success: false, error: "อัปเดต API Key ไม่สำเร็จ" }, { status: 404 });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await prisma.apiClient.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: "ไม่พบ API Key ที่ต้องการลบ" }, { status: 404 });
  }
}
