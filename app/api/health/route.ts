import { NextResponse } from "next/server";
import { ensureDatabaseReady, formatDbErrorMessage } from "@/lib/ensureDb";
import { isPostgresUrl, isVercelRuntime, isVercelWithoutPersistentDb, resolveDatabaseUrl } from "@/lib/dbConfig";

export async function GET() {
  const dbUrl = resolveDatabaseUrl();
  const isVercel = isVercelRuntime();
  const isPostgres = isPostgresUrl(dbUrl);

  if (isVercelWithoutPersistentDb()) {
    return NextResponse.json(
      {
        ok: false,
        isVercel,
        provider: "none",
        persistentDbConfigured: false,
        code: "NO_PERSISTENT_DATABASE",
        error:
          "ยังไม่ได้เชื่อมต่อฐานข้อมูล PostgreSQL บน Vercel — กรุณาเพิ่ม DATABASE_URL (Neon / Supabase / Vercel Postgres) ใน Settings → Environment Variables แล้ว Redeploy",
      },
      { status: 503 }
    );
  }

  try {
    await ensureDatabaseReady();
    return NextResponse.json({
      ok: true,
      isVercel,
      provider: isPostgres ? "postgresql" : "sqlite",
      persistentDbConfigured: true,
    });
  } catch (err) {
    const formatted = formatDbErrorMessage(err, "ไม่สามารถเชื่อมต่อฐานข้อมูลได้");
    return NextResponse.json(
      {
        ok: false,
        isVercel,
        provider: isPostgres ? "postgresql" : "sqlite",
        persistentDbConfigured: isPostgres || !isVercel,
        code: formatted.code,
        error: formatted.message,
      },
      { status: formatted.status }
    );
  }
}
