import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDatabaseReady, formatDbErrorMessage } from "@/lib/ensureDb";

export async function GET(req: Request) {
  try {
    await ensureDatabaseReady();
    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
    const search = (url.searchParams.get("search") || "").trim();
    const status = (url.searchParams.get("status") || "").trim().toUpperCase();
    const source = (url.searchParams.get("source") || "").trim().toUpperCase();
    const includeMock = url.searchParams.get("includeMock") !== "false";

    const where: any = {};
    if (status === "SUCCESS" || status === "FAILED" || status === "PENDING") {
      where.status = status;
    }
    if (source === "WEB" || source === "API_V1") {
      where.source = source;
    }
    if (!includeMock) {
      where.isMock = false;
    }
    if (search) {
      where.OR = [
        { voucherHash: { contains: search } },
        { targetPhone: { contains: search } },
        { ownerName: { contains: search } },
        { code: { contains: search } },
        { requestId: { contains: search } },
      ];
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      total,
      items,
      successAgg,
      todaySuccessAgg,
      failedCount,
      realSuccessCount,
      transportGroups,
    ] = await Promise.all([
      prisma.voucherRedemption.count({ where }),
      prisma.voucherRedemption.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          apiClient: {
            select: { id: true, name: true },
          },
        },
      }),
      prisma.voucherRedemption.aggregate({
        where: { status: "SUCCESS", isMock: false },
        _sum: { amount: true },
        _count: { id: true },
        _avg: { executionTimeMs: true },
      }),
      prisma.voucherRedemption.aggregate({
        where: { status: "SUCCESS", isMock: false, createdAt: { gte: startOfToday } },
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.voucherRedemption.count({
        where: { status: "FAILED", isMock: false },
      }),
      prisma.voucherRedemption.count({
        where: { status: "SUCCESS", isMock: false },
      }),
      prisma.voucherRedemption.groupBy({
        by: ["transportUsed"],
        _count: { id: true },
      }),
    ]);

    const totalRealAttempts = realSuccessCount + failedCount;
    const successRate =
      totalRealAttempts > 0 ? Math.round((realSuccessCount / totalRealAttempts) * 1000) / 10 : 0;

    return NextResponse.json({
      success: true,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      stats: {
        totalAmount: Math.round((successAgg._sum.amount || 0) * 100) / 100,
        todayAmount: Math.round((todaySuccessAgg._sum.amount || 0) * 100) / 100,
        todaySuccessCount: todaySuccessAgg._count.id || 0,
        successCount: realSuccessCount,
        failedCount,
        successRate,
        avgExecutionMs: Math.round(successAgg._avg.executionTimeMs || 0),
        transports: transportGroups.map((g) => ({
          name: g.transportUsed,
          count: g._count.id,
        })),
      },
    });
  } catch (err) {
    console.error("GET /api/vouchers Error:", err);
    const formatted = formatDbErrorMessage(err, "ไม่สามารถโหลดข้อมูลฐานข้อมูลซองได้");
    return NextResponse.json({ success: false, code: formatted.code, error: formatted.message }, { status: formatted.status });
  }
}
