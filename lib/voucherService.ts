import { prisma } from "./prisma";
import {
  redeemTrueMoneyVoucher,
  extractTrueMoneyVoucherHash,
  normalizeThaiMobile,
  buildVoucherUrl,
  TrueMoneyRedeemResult,
} from "./angpaoEngine";
import { sendDiscordVoucherNotify } from "./discordWebhook";

export async function getSystemSettingsMap(): Promise<Record<string, string>> {
  const rows = await prisma.systemSetting.findMany();
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export async function resolveTargetPhone(explicitPhone?: string | null, clientPhone?: string | null): Promise<string> {
  const explicit = normalizeThaiMobile(explicitPhone || "");
  if (explicit) return explicit;
  const fromClient = normalizeThaiMobile(clientPhone || "");
  if (fromClient) return fromClient;

  const setting = await prisma.systemSetting.findUnique({ where: { key: "truemoney_phone" } });
  const fromSetting = normalizeThaiMobile(setting?.value || process.env.TRUEMONEY_PHONE || "");
  return fromSetting;
}

export async function executeAndRecordRedemption(params: {
  requestId: string;
  voucherInput: string;
  targetPhone: string;
  source: "WEB" | "API_V1";
  apiKeyId?: string | null;
  ipAddress?: string | null;
  startTime: number;
}): Promise<{
  result: TrueMoneyRedeemResult;
  voucherHash: string;
  recordId: string;
  isInfraError: boolean;
  isDuplicateInDb: boolean;
}> {
  const cleanHash = extractTrueMoneyVoucherHash(params.voucherInput) || params.voucherInput.trim();
  const cleanPhone = normalizeThaiMobile(params.targetPhone);
  const voucherUrl = /^[a-zA-Z0-9_-]+$/.test(cleanHash) ? buildVoucherUrl(cleanHash) : params.voucherInput.trim();

  const settings = await getSystemSettingsMap();
  const preventDuplicate = settings.prevent_duplicate_redeem !== "false";

  if (preventDuplicate && cleanHash) {
    const existingSuccess = await prisma.voucherRedemption.findFirst({
      where: {
        voucherHash: cleanHash,
        status: "SUCCESS",
        isMock: false,
      },
    });
    if (existingSuccess) {
      const execMs = Math.max(5, Date.now() - params.startTime);
      const dupResult: TrueMoneyRedeemResult = {
        success: false,
        code: "VOUCHER_ALREADY_RECORDED",
        message_th: "ซองของขวัญนี้ถูกรับและบันทึกไว้ในฐานข้อมูลแล้ว (Anti-Replay Protection)",
        message_en: "This voucher has already been redeemed and recorded in the database.",
        redeemed_to: cleanPhone,
        transport_used: "database_guard",
      };
      const rec = await prisma.voucherRedemption.create({
        data: {
          requestId: params.requestId,
          voucherHash: cleanHash,
          voucherUrl,
          targetPhone: cleanPhone,
          status: "FAILED",
          code: dupResult.code,
          amount: 0,
          messageTh: dupResult.message_th,
          messageEn: dupResult.message_en,
          transportUsed: "database_guard",
          executionTimeMs: execMs,
          source: params.source,
          apiKeyId: params.apiKeyId || null,
          ipAddress: params.ipAddress || null,
          isMock: false,
          rawResponse: JSON.stringify(dupResult),
        },
      });
      return {
        result: dupResult,
        voucherHash: cleanHash,
        recordId: rec.id,
        isInfraError: false,
        isDuplicateInDb: true,
      };
    }
  }

  const tmnResult = await redeemTrueMoneyVoucher(params.voucherInput, cleanPhone);
  const execMs = Math.max(10, Date.now() - params.startTime);
  const isInfraError = [
    "EXECUTION_ERROR",
    "UPSTREAM_PARSE_ERROR",
    "NETWORK_ERROR",
    "CLOUDFLARE_BLOCKED",
  ].includes(tmnResult.code);

  const amount = tmnResult.success ? Number(tmnResult.amount || 0) : 0;
  const finalHash = tmnResult.voucher_id || cleanHash;

  const rec = await prisma.voucherRedemption.create({
    data: {
      requestId: params.requestId,
      voucherHash: finalHash,
      voucherUrl,
      targetPhone: tmnResult.redeemed_to || cleanPhone,
      status: tmnResult.success ? "SUCCESS" : "FAILED",
      code: tmnResult.code,
      amount,
      ownerName: tmnResult.owner_name || null,
      messageTh: tmnResult.message_th,
      messageEn: tmnResult.message_en,
      transportUsed: tmnResult.transport_used || "unknown",
      executionTimeMs: execMs,
      source: params.source,
      apiKeyId: params.apiKeyId || null,
      ipAddress: params.ipAddress || null,
      isMock: false,
      rawResponse: JSON.stringify(tmnResult),
      redeemedAt: tmnResult.success ? new Date() : null,
    },
  });

  if (tmnResult.success && settings.discord_webhook_url) {
    void sendDiscordVoucherNotify({
      webhookUrl: settings.discord_webhook_url,
      voucherHash: finalHash,
      amount,
      ownerName: tmnResult.owner_name || "ผู้ส่งซองของขวัญ",
      targetPhone: tmnResult.redeemed_to || cleanPhone,
      source: params.source,
      transport: tmnResult.transport_used || "unknown",
    });
  }

  return {
    result: tmnResult,
    voucherHash: finalHash,
    recordId: rec.id,
    isInfraError,
    isDuplicateInDb: false,
  };
}
