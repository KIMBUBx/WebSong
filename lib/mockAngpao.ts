export type MockAngpaoScenario =
  | "SUCCESS"
  | "VOUCHER_EXPIRED"
  | "VOUCHER_NOT_FOUND"
  | "ALREADY_REDEEMED"
  | "INVALID_VOUCHER";

const VALID_ANGPAO_SCENARIOS = new Set<string>([
  "SUCCESS",
  "VOUCHER_EXPIRED",
  "VOUCHER_NOT_FOUND",
  "ALREADY_REDEEMED",
  "INVALID_VOUCHER",
]);

export function parseMockAngpaoScenarioHeader(raw: string | null): MockAngpaoScenario | null {
  if (!raw) return null;
  const normalized = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return VALID_ANGPAO_SCENARIOS.has(normalized) ? (normalized as MockAngpaoScenario) : null;
}

export function buildMockAngpaoScenarioResponse(params: {
  scenario: MockAngpaoScenario;
  requestId: string;
  startTime: number;
  quotaInfo: any;
  targetPhone?: string;
}): { status: number; body: Record<string, unknown> } {
  const { scenario, requestId, startTime, quotaInfo, targetPhone = "0812345678" } = params;
  const nowIso = new Date().toISOString();

  if (scenario === "SUCCESS") {
    const voucherRef = `MOCK_TMN_${Date.now()}`;
    return {
      status: 200,
      body: {
        success: true,
        mock: true,
        mock_scenario: scenario,
        request_id: requestId,
        timestamp: nowIso,
        execution_time_ms: Math.max(5, Date.now() - startTime),
        quota: quotaInfo,
        data: {
          voucher_hash: voucherRef,
          status: "SUCCESS",
          message_th: "[Sandbox Mock] รับเงินจากซองของขวัญ TrueMoney จำลองสำเร็จ (ไม่หักโควต้า)",
          message_en: "[Sandbox Mock] TrueMoney voucher redeemed successfully in mock mode (0 quota used).",
          amount: 100.0,
          currency: "THB",
          owner_name_masked: "ผู้ทดสอบ ระบบ",
          redeemed_to_phone: targetPhone,
          redeemed_at: nowIso,
          verified_by: "TrueMoney Angpao Engine (Mock Sandbox)",
          quota: quotaInfo,
        },
      },
    };
  }

  const errMap: Record<Exclude<MockAngpaoScenario, "SUCCESS">, { code: string; th: string; en: string }> = {
    VOUCHER_EXPIRED: {
      code: "VOUCHER_EXPIRED",
      th: "[Sandbox Mock] ซองของขวัญ TrueMoney หมดอายุแล้ว",
      en: "[Sandbox Mock] TrueMoney voucher has expired.",
    },
    VOUCHER_NOT_FOUND: {
      code: "VOUCHER_NOT_FOUND",
      th: "[Sandbox Mock] ไม่พบซองของขวัญ TrueMoney ที่ระบุ",
      en: "[Sandbox Mock] TrueMoney voucher not found.",
    },
    ALREADY_REDEEMED: {
      code: "VOUCHER_OUT_OF_STOCK",
      th: "[Sandbox Mock] ซองของขวัญนี้ถูกรับครบจำนวนแล้ว",
      en: "[Sandbox Mock] TrueMoney voucher has already been fully redeemed.",
    },
    INVALID_VOUCHER: {
      code: "INVALID_VOUCHER",
      th: "[Sandbox Mock] รูปแบบลิงก์หรือรหัสซองของขวัญไม่ถูกต้อง",
      en: "[Sandbox Mock] Invalid TrueMoney voucher format.",
    },
  };

  const info = errMap[scenario];
  return {
    status: 400,
    body: {
      success: false,
      mock: true,
      mock_scenario: scenario,
      request_id: requestId,
      timestamp: nowIso,
      execution_time_ms: Math.max(5, Date.now() - startTime),
      error: {
        code: info.code,
        message_th: info.th,
        message_en: info.en,
      },
    },
  };
}
