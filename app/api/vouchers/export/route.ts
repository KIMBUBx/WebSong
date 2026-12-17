import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function escapeCsv(value: unknown): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const format = (url.searchParams.get("format") || "csv").toLowerCase();
    const status = (url.searchParams.get("status") || "").trim().toUpperCase();
    const search = (url.searchParams.get("search") || "").trim();

    const where: any = {};
    if (status === "SUCCESS" || status === "FAILED" || status === "PENDING") {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { voucherHash: { contains: search } },
        { targetPhone: { contains: search } },
        { ownerName: { contains: search } },
        { code: { contains: search } },
      ];
    }

    const rows = await prisma.voucherRedemption.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    if (format === "json") {
      return new NextResponse(JSON.stringify(rows, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="vouchers-export-${Date.now()}.json"`,
        },
      });
    }

    const headers = [
      "ID",
      "Request ID",
      "Voucher Hash",
      "Target Phone",
      "Status",
      "Code",
      "Amount (THB)",
      "Owner Name",
      "Transport",
      "Source",
      "Is Mock",
      "Exec (ms)",
      "Message TH",
      "Created At",
    ];
    const lines = [headers.join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.id,
          r.requestId,
          r.voucherHash,
          r.targetPhone,
          r.status,
          r.code,
          r.amount.toFixed(2),
          r.ownerName || "",
          r.transportUsed,
          r.source,
          r.isMock ? "YES" : "NO",
          r.executionTimeMs,
          r.messageTh,
          r.createdAt.toISOString(),
        ]
          .map(escapeCsv)
          .join(",")
      );
    }

    const bom = "\uFEFF";
    return new NextResponse(bom + lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="vouchers-export-${Date.now()}.csv"`,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "ส่งออกข้อมูลไม่สำเร็จ" }, { status: 500 });
  }
}
