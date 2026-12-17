import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeGatewayRequest } from "@/lib/apiAuth";
import { ensureDatabaseReady } from "@/lib/ensureDb";

export async function GET(req: Request) {
  const startTime = Date.now();
  const requestId = `logs_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  try {
    await ensureDatabaseReady();
    const authCheck = await authorizeGatewayRequest(req, requestId, startTime);
    if (!authCheck.authorized) {
      return authCheck.response;
    }

    const rlHeaders = authCheck.rateLimitHeaders || {};
    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
    const statusFilter = (url.searchParams.get("status") || "").trim().toUpperCase();
    const voucherHashSearch = (url.searchParams.get("voucher_hash") || "").trim();

    const where: any = {};
    if (authCheck.clientId) {
      where.apiKeyId = authCheck.clientId;
    } else if (authCheck.isMaster) {
      const keyFilter = (url.searchParams.get("api_key_id") || "").trim();
      if (keyFilter) where.apiKeyId = keyFilter;
    }

    if (statusFilter === "SUCCESS" || statusFilter === "FAILED") {
      where.status = statusFilter;
    }
    if (voucherHashSearch) {
      where.voucherHash = { contains: voucherHashSearch };
    }

    const [total, items] = await Promise.all([
      prisma.voucherRedemption.count({ where }),
      prisma.voucherRedemption.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          requestId: true,
          voucherHash: true,
          targetPhone: true,
          status: true,
          code: true,
          amount: true,
          currency: true,
          ownerName: true,
          messageTh: true,
          transportUsed: true,
          executionTimeMs: true,
          source: true,
          ipAddress: true,
          redeemedAt: true,
          createdAt: true,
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
    console.error("API Logs Fetch Error:", err);
    return NextResponse.json(
      {
        success: false,
        request_id: requestId,
        timestamp: new Date().toISOString(),
        execution_time_ms: Date.now() - startTime,
        error: {
          code: "INTERNAL_ERROR",
          message_th: "ไม่สามารถดึงประวัติการรับซองได้",
          message_en: "Failed to fetch voucher redemption logs.",
        },
      },
      { status: 500 }
    );
  }
}
