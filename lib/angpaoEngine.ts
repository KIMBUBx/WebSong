/**
 * TrueMoney Angpao Voucher Redemption Engine
 * Multi-transport integration with TrueMoney Gift Campaign API:
 * 1. Optional external proxy endpoint (angpao_api_endpoint)
 * 2. Python curl_cffi TLS impersonation (scripts/tmn_redeem.py)
 * 3. Native curl fallback (HTTP/2 + --http1.1 retry)
 * 4. Direct Node fetch fallback
 */

import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { ProxyAgent, fetch as undiciFetch } from "undici";
import { prisma } from "./prisma";

export interface TrueMoneyRedeemResult {
  success: boolean;
  code: string;
  message_th: string;
  message_en: string;
  amount?: number;
  voucher_id?: string;
  owner_name?: string;
  redeemed_to?: string;
  transport_used?: string;
  diagnostics?: string;
}

export const TMN_THAI_MESSAGES: Record<string, string> = {
  SUCCESS: "รับซองของขวัญ TrueMoney สำเร็จสมบูรณ์",
  SUCCESS_FOR_TOPUP: "รับซองของขวัญ TrueMoney สำเร็จสมบูรณ์",
  VOUCHER_OUT_OF_STOCK: "ซองของขวัญนี้ถูกรับไปหมดแล้ว (ซองหมด)",
  VOUCHER_NOT_FOUND: "ไม่พบซองของขวัญนี้ ลิงก์ไม่ถูกต้อง",
  VOUCHER_I_NOT_EXIST: "ไม่พบซองของขวัญนี้ ลิงก์ไม่ถูกต้อง",
  CAMPAIGN_NOT_FOUND: "ไม่พบซองของขวัญนี้ ลิงก์ไม่ถูกต้อง",
  VOUCHER_EXPIRED: "ซองของขวัญนี้หมดอายุการใช้งานแล้ว (เกิน 72 ชั่วโมง)",
  VOUCHER_IS_CLAIMED: "ซองของขวัญนี้ถูกรับไปแล้ว",
  CONDITION_NOT_MET: "ไม่สามารถรับซองนี้ได้ (ไม่ตรงตามเงื่อนไขของซอง)",
  CANNOT_GET_OWN_VOUCHER: "ไม่สามารถรับซองของขวัญของตนเองได้",
  CANNOT_GET_MORE_ONE: "คุณได้รับเงินจากซองนี้ไปแล้ว ไม่สามารถรับซ้ำได้",
  TARGET_USER_REDEEMED: "คุณได้รับเงินจากซองของขวัญนี้ไปแล้ว ไม่สามารถรับซ้ำได้",
  TARGET_USER_NOT_FOUND: "เบอร์โทรศัพท์ผู้รับเงินไม่ถูกต้อง หรือยังไม่ได้ลงทะเบียน TrueMoney Wallet",
  INTERNAL_ERROR: "ระบบ TrueMoney ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง",
  MAINTENANCE: "ระบบ TrueMoney กำลังปิดปรับปรุงชั่วคราว",
};

const INFRA_FALLBACK_CODES = new Set([
  "EXECUTION_ERROR",
  "UPSTREAM_PARSE_ERROR",
  "NETWORK_ERROR",
  "CLOUDFLARE_BLOCKED",
]);

export function extractTrueMoneyVoucherHash(voucherUrlOrHash: string): string | null {
  const text = (voucherUrlOrHash || "").trim();
  if (!text) return null;

  const urlMatch = text.match(/https?:\/\/[^\s<>'"]+/i);
  if (urlMatch) {
    try {
      const parsed = new URL(urlMatch[0]);
      const host = parsed.hostname.toLowerCase();
      if (host !== "truemoney.com" && !host.endsWith(".truemoney.com")) {
        return null;
      }
      const vParam = parsed.searchParams.get("v")?.trim();
      if (vParam && /^[a-zA-Z0-9_-]+$/.test(vParam)) {
        return vParam;
      }
      const pathMatch = parsed.pathname.match(/\/vouchers\/([a-zA-Z0-9_-]+)/);
      if (pathMatch) {
        return pathMatch[1];
      }
      return null;
    } catch {
      return null;
    }
  }

  if (/[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(text)) {
    const hasTmnDomain = /(?:^|[\s/])(?:[a-zA-Z0-9-]+\.)*truemoney\.com(?:\/|$)/i.test(text);
    if (!hasTmnDomain) return null;
  }

  const paramMatch = text.match(/[?&]v=([a-zA-Z0-9_-]+)/);
  if (paramMatch) return paramMatch[1];

  const pathMatch = text.match(/\/vouchers\/([a-zA-Z0-9_-]+)/);
  if (pathMatch) return pathMatch[1];

  if (/^[a-zA-Z0-9_-]+$/.test(text)) return text;
  return null;
}

export function normalizeThaiMobile(phone: string): string {
  let digits = (phone || "").replace(/\D/g, "");
  if (digits.startsWith("66") && digits.length === 11) {
    digits = "0" + digits.slice(2);
  }
  return digits;
}

export function buildVoucherUrl(cleanHash: string): string {
  return `https://gift.truemoney.com/campaign/?v=${cleanHash}`;
}

function isSelfEndpoint(endpointUrl: string): boolean {
  try {
    const parsed = new URL(endpointUrl);
    if (parsed.pathname.replace(/\/+$/, "") === "/api/v1/angpao/redeem") {
      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").trim();
      if (!siteUrl) return true;
      try {
        const siteHost = new URL(siteUrl).hostname.toLowerCase();
        if (parsed.hostname.toLowerCase() === siteHost) return true;
      } catch {}
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function parseTrueMoneyGatewayJson(
  rawBody: string,
  cleanHash: string,
  cleanPhone: string,
  transportUsed: string
): TrueMoneyRedeemResult {
  const data = JSON.parse(rawBody);
  const statusInfo = data?.status || {};
  const code: string = statusInfo.code || "UNKNOWN";
  const message: string = statusInfo.message || "";

  if (code === "SUCCESS" || code === "SUCCESS_FOR_TOPUP") {
    const voucherData = data?.data?.voucher || {};
    const myTicket = data?.data?.my_ticket || {};
    const owner = data?.data?.owner_profile || {};
    const rawAmount = myTicket.amount_baht ?? voucherData.amount_baht ?? "0.0";
    const amount = parseFloat(String(rawAmount)) || 0;

    return {
      success: true,
      code: "SUCCESS",
      message_th: TMN_THAI_MESSAGES.SUCCESS,
      message_en: "TrueMoney gift voucher claimed successfully.",
      amount,
      voucher_id: voucherData.voucher_id || cleanHash,
      owner_name: owner.full_name || "ผู้ส่งซองของขวัญ",
      redeemed_to: cleanPhone,
      transport_used: transportUsed,
    };
  }

  return {
    success: false,
    code,
    message_th: TMN_THAI_MESSAGES[code] || `ไม่สามารถรับซองได้: ${message || code}`,
    message_en: message || code,
    redeemed_to: cleanPhone,
    transport_used: transportUsed,
  };
}

function runPythonRedeem(
  bin: string,
  scriptPath: string,
  cleanHash: string,
  cleanPhone: string,
  proxyUrl: string
): Promise<{ result?: TrueMoneyRedeemResult; errDetail: string }> {
  return new Promise((resolve) => {
    const args = proxyUrl ? [scriptPath, cleanHash, cleanPhone, proxyUrl] : [scriptPath, cleanHash, cleanPhone];
    execFile(bin, args, { timeout: 12000 }, (error, stdout, stderr) => {
      const out = String(stdout || "").trim();
      if (out) {
        try {
          const parsed = JSON.parse(out) as TrueMoneyRedeemResult;
          if (parsed && typeof parsed.success === "boolean") {
            return resolve({
              result: { ...parsed, transport_used: "python_curl_cffi" },
              errDetail: "",
            });
          }
        } catch {}
      }
      const errMsg = error ? `${(error as any).code || "ERR"}: ${error.message}` : "Invalid JSON output";
      const detail = `${bin} (${errMsg}${stderr ? ` | ${String(stderr).trim().slice(0, 180)}` : ""})`;
      resolve({ errDetail: detail });
    });
  });
}

function buildChromeHeaders(referer: string, cookieHeader?: string): Record<string, string> {
  return {
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7",
    "Content-Type": "application/json",
    Origin: "https://gift.truemoney.com",
    Referer: referer,
    "Sec-Ch-Ua": '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
  };
}

function runCurlRedeem(
  cleanHash: string,
  cleanPhone: string,
  useHttp11: boolean,
  proxyOverride: string
): Promise<{ result?: TrueMoneyRedeemResult; cloudflareBlocked: boolean; errDetail: string }> {
  const curlBin = process.platform === "win32" ? "curl.exe" : "curl";
  const url = `https://gift.truemoney.com/campaign/vouchers/${cleanHash}/redeem`;
  const referer = `https://gift.truemoney.com/campaign/?v=${cleanHash}`;
  const postData = JSON.stringify({ mobile: cleanPhone, voucher_hash: cleanHash });
  const proxyUrl = (proxyOverride || process.env.TMN_UPSTREAM_PROXY || process.env.TMN_PROXY || "").trim();
  const transportName = useHttp11 ? "curl_http1_1" : "curl_http2";
  const cookieJar = path.join(os.tmpdir(), `tmn_ck_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.txt`);

  const warmArgs = [
    "-sS",
    "-L",
    "-o",
    process.platform === "win32" ? "NUL" : "/dev/null",
    "-c",
    cookieJar,
    ...(proxyUrl ? ["-x", proxyUrl] : []),
    ...(useHttp11 ? ["--http1.1"] : []),
    "-H",
    "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "-H",
    "Accept-Language: th-TH,th;q=0.9,en;q=0.8",
    "-H",
    "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    referer,
  ];

  const args = [
    "-sS",
    "-b",
    cookieJar,
    "-w",
    "\n__TMN_HTTP__:%{http_code}",
    ...(proxyUrl ? ["-x", proxyUrl] : []),
    ...(useHttp11 ? ["--http1.1"] : []),
    "-X",
    "POST",
    url,
    "-H",
    "Accept: application/json, text/plain, */*",
    "-H",
    "Accept-Language: th-TH,th;q=0.9,en;q=0.8",
    "-H",
    "Content-Type: application/json",
    "-H",
    "Origin: https://gift.truemoney.com",
    "-H",
    `Referer: ${referer}`,
    "-H",
    'Sec-Ch-Ua: "Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    "-H",
    "Sec-Ch-Ua-Mobile: ?0",
    "-H",
    'Sec-Ch-Ua-Platform: "Windows"',
    "-H",
    "Sec-Fetch-Dest: empty",
    "-H",
    "Sec-Fetch-Mode: cors",
    "-H",
    "Sec-Fetch-Site: same-origin",
    "-H",
    "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "-d",
    postData,
  ];

  return new Promise((resolve) => {
    const cleanup = () => {
      try {
        if (fs.existsSync(cookieJar)) fs.unlinkSync(cookieJar);
      } catch {}
    };

    execFile(curlBin, warmArgs, { timeout: 6000 }, () => {
      execFile(curlBin, args, { timeout: 12000 }, (error, stdout, stderr) => {
        cleanup();
        const text = String(stdout || "");
        const markerIdx = text.lastIndexOf("\n__TMN_HTTP__:");
        const body = (markerIdx !== -1 ? text.slice(0, markerIdx) : text).trim();
        const httpCode =
          markerIdx !== -1 ? parseInt(text.slice(markerIdx + "\n__TMN_HTTP__:".length).trim(), 10) || 0 : 0;

        if (!body) {
          return resolve({
            cloudflareBlocked: false,
            errDetail: `${curlBin} (${(error as any)?.code || "EMPTY"}: ${stderr || error?.message || "no output"})`,
          });
        }

        try {
          const parsed = parseTrueMoneyGatewayJson(body, cleanHash, cleanPhone, transportName);
          return resolve({ result: parsed, cloudflareBlocked: false, errDetail: "" });
        } catch {
          const isCf = httpCode === 403 || /cloudflare|attention required|cf-ray|just a moment/i.test(body);
          return resolve({
            cloudflareBlocked: isCf,
            errDetail: `${curlBin} HTTP ${httpCode}${isCf ? " Cloudflare 403" : " non-JSON"}`,
          });
        }
      });
    });
  });
}

export async function redeemTrueMoneyVoucher(
  voucherUrlOrHash: string,
  targetPhoneNumber: string
): Promise<TrueMoneyRedeemResult> {
  const cleanHash = extractTrueMoneyVoucherHash(voucherUrlOrHash);
  const cleanPhone = normalizeThaiMobile(targetPhoneNumber);

  if (!cleanHash) {
    return {
      success: false,
      code: "INVALID_VOUCHER_LINK",
      message_th: "กรุณาระบุลิงก์ซองของขวัญ TrueMoney หรือรหัส Voucher",
      message_en: "Please provide a valid TrueMoney gift voucher link or hash.",
      transport_used: "validation",
    };
  }

  if (!cleanPhone || cleanPhone.length !== 10) {
    return {
      success: false,
      code: "INVALID_PHONE_NUMBER",
      message_th: "เบอร์โทรศัพท์สำหรับรับเงิน TrueMoney ไม่ถูกต้อง (ต้องเป็นตัวเลข 10 หลัก)",
      message_en: "Invalid recipient phone number. Must be a 10-digit Thai mobile number.",
      transport_used: "validation",
    };
  }

  // Load runtime settings for external gateway & upstream proxy
  let customEndpoint = "";
  let dbProxyUrl = "";
  try {
    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: ["angpao_api_endpoint", "tmn_proxy_url"] } },
    });
    for (const s of settings) {
      if (s.key === "angpao_api_endpoint") customEndpoint = s.value.trim();
      if (s.key === "tmn_proxy_url") dbProxyUrl = s.value.trim();
    }
  } catch {}

  const effectiveProxy = dbProxyUrl || (process.env.TMN_UPSTREAM_PROXY || process.env.TMN_PROXY || "").trim();

  // 1. Optional external TrueMoney Angpao proxy endpoint configured in Settings
  if (
    customEndpoint &&
    customEndpoint.startsWith("http") &&
    !customEndpoint.includes("gift.truemoney.com") &&
    !isSelfEndpoint(customEndpoint)
  ) {
    try {
      const gwRes = await fetch(customEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucher_hash: cleanHash,
          voucher_url: buildVoucherUrl(cleanHash),
          phone: cleanPhone,
          mobile: cleanPhone,
        }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);

      if (gwRes) {
        const gwJson = await gwRes.json().catch(() => null);
        if (gwJson && typeof gwJson.success === "boolean") {
          return {
            success: gwJson.success,
            code: gwJson.code || (gwJson.success ? "SUCCESS" : "UPSTREAM_ERROR"),
            message_th:
              gwJson.message_th || gwJson.message || (gwJson.success ? "รับซองสำเร็จ" : "ไม่สามารถรับซองได้"),
            message_en: gwJson.message_en || gwJson.message || "",
            amount: gwJson.amount ?? gwJson.data?.amount,
            voucher_id: gwJson.voucher_id || cleanHash,
            owner_name: gwJson.owner_name,
            redeemed_to: cleanPhone,
            transport_used: "external_proxy",
          };
        }
      }
    } catch {}
  }

  const scriptPath = path.join(process.cwd(), "scripts", "tmn_redeem.py");
  const diagnostics: string[] = [];
  let sawCloudflareBlock = false;

  const venvCandidates = [
    path.join(process.cwd(), ".venv", "bin", "python"),
    path.join(process.cwd(), ".venv", "Scripts", "python.exe"),
  ].filter((p) => fs.existsSync(p));
  const pythonBins = [...venvCandidates, "python3", "python"];

  // 2. Python curl_cffi runner
  if (fs.existsSync(scriptPath)) {
    for (const pyBin of pythonBins) {
      const pyAttempt = await runPythonRedeem(pyBin, scriptPath, cleanHash, cleanPhone, effectiveProxy);
      if (pyAttempt.result) {
        if (!INFRA_FALLBACK_CODES.has(pyAttempt.result.code)) {
          return pyAttempt.result;
        }
        if (pyAttempt.result.code === "CLOUDFLARE_BLOCKED") sawCloudflareBlock = true;
        diagnostics.push(`${pyBin}: ${pyAttempt.result.code} (${pyAttempt.result.message_en})`);
      } else if (pyAttempt.errDetail) {
        diagnostics.push(pyAttempt.errDetail);
      }
    }
  }

  // 3. Native curl fallback (HTTP/2 default, then --http1.1 if blocked by Cloudflare)
  const curlH2 = await runCurlRedeem(cleanHash, cleanPhone, false, effectiveProxy);
  if (curlH2.result) return curlH2.result;
  if (curlH2.cloudflareBlocked) sawCloudflareBlock = true;
  if (curlH2.errDetail) diagnostics.push(curlH2.errDetail);

  if (curlH2.cloudflareBlocked) {
    const curlH1 = await runCurlRedeem(cleanHash, cleanPhone, true, effectiveProxy);
    if (curlH1.result) return curlH1.result;
    if (curlH1.cloudflareBlocked) sawCloudflareBlock = true;
    if (curlH1.errDetail) diagnostics.push(curlH1.errDetail);
  }

  // 4. Direct Node/Undici fetch fallback (with cookie warmup & optional HTTP/HTTPS ProxyAgent)
  let proxyAgent: ProxyAgent | undefined;
  try {
    const canUseHttpProxy = /^https?:\/\//i.test(effectiveProxy);
    proxyAgent = canUseHttpProxy ? new ProxyAgent(effectiveProxy) : undefined;
    const warmUrl = buildVoucherUrl(cleanHash);
    let cookieHeader = "";

    try {
      const warmRes = await undiciFetch(warmUrl, {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "th-TH,th;q=0.9,en;q=0.8",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        ...(proxyAgent ? { dispatcher: proxyAgent } : {}),
        signal: AbortSignal.timeout(6000),
      });
      const setCookies =
        typeof (warmRes.headers as any).getSetCookie === "function"
          ? ((warmRes.headers as any).getSetCookie() as string[])
          : [];
      cookieHeader = setCookies
        .map((c) => c.split(";")[0]?.trim())
        .filter(Boolean)
        .join("; ");
      await warmRes.body?.cancel().catch(() => {});
    } catch {}

    const directRes = await undiciFetch(`https://gift.truemoney.com/campaign/vouchers/${cleanHash}/redeem`, {
      method: "POST",
      headers: buildChromeHeaders(warmUrl, cookieHeader || undefined),
      body: JSON.stringify({ mobile: cleanPhone, voucher_hash: cleanHash }),
      ...(proxyAgent ? { dispatcher: proxyAgent } : {}),
      signal: AbortSignal.timeout(10000),
    });
    const rawText = await directRes.text();
    try {
      return parseTrueMoneyGatewayJson(
        rawText,
        cleanHash,
        cleanPhone,
        proxyAgent ? "node_fetch_proxy" : "node_fetch"
      );
    } catch {
      const isCf = directRes.status === 403 || /cloudflare|attention required|cf-ray|just a moment/i.test(rawText);
      if (isCf) sawCloudflareBlock = true;
      diagnostics.push(`fetch HTTP ${directRes.status}${isCf ? " Cloudflare 403" : " non-JSON"}`);
    }
  } catch (fetchErr: any) {
    diagnostics.push(`fetch error: ${fetchErr?.message || "unknown"}`);
  } finally {
    if (proxyAgent) {
      await proxyAgent.close().catch(() => {});
    }
  }

  const diagSummary = diagnostics.join(" | ");

  if (sawCloudflareBlock) {
    return {
      success: false,
      code: "CLOUDFLARE_BLOCKED",
      message_th: "ไม่สามารถเชื่อมต่อ TrueMoney ได้ชั่วคราว (เซิร์ฟเวอร์ติดระบบป้องกัน Cloudflare)",
      message_en: diagSummary || "Blocked by Cloudflare on TrueMoney gateway.",
      redeemed_to: cleanPhone,
      transport_used: "none",
      diagnostics: diagSummary,
    };
  }

  return {
    success: false,
    code: "EXECUTION_ERROR",
    message_th: "ระบบประมวลผลซองของขวัญขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง",
    message_en: diagSummary || "All TrueMoney redeem transports failed.",
    redeemed_to: cleanPhone,
    transport_used: "none",
    diagnostics: diagSummary,
  };
}
