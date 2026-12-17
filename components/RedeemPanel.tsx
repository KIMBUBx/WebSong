"use client";

import React, { useState, useEffect } from "react";
import { Gift, Phone, Sparkles, CheckCircle2, XCircle, Loader2, FlaskConical, Zap } from "lucide-react";

interface RedeemPanelProps {
  defaultPhone: string;
  onRedeemed: () => void;
}

const MOCK_SCENARIOS = [
  { value: "", label: "รับซองจริง (Live TrueMoney)" },
  { value: "SUCCESS", label: "จำลอง: รับซองสำเร็จ (฿100)" },
  { value: "VOUCHER_EXPIRED", label: "จำลอง: ซองหมดอายุ" },
  { value: "VOUCHER_NOT_FOUND", label: "จำลอง: ไม่พบซอง" },
  { value: "ALREADY_REDEEMED", label: "จำลอง: ซองหมดแล้ว" },
  { value: "INVALID_VOUCHER", label: "จำลอง: รูปแบบซองผิด" },
];

export default function RedeemPanel({ defaultPhone, onRedeemed }: RedeemPanelProps) {
  const [voucherUrl, setVoucherUrl] = useState("");
  const [phoneNumber, setPhoneNumber] = useState(defaultPhone);
  const [mockScenario, setMockScenario] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    if (defaultPhone && !phoneNumber) {
      setPhoneNumber(defaultPhone);
    }
  }, [defaultPhone, phoneNumber]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!voucherUrl.trim() && !mockScenario) return;
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch("/api/vouchers/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucherUrl: voucherUrl.trim(),
          phoneNumber: phoneNumber.trim(),
          mockScenario: mockScenario || undefined,
        }),
      });
      const json = await res.json();
      setResult({ httpStatus: res.status, ...json });
      if (res.ok && json.success) {
        setVoucherUrl("");
      }
      onRedeemed();
    } catch (err: any) {
      setResult({
        success: false,
        error: { code: "NETWORK_ERROR", message_th: err?.message || "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" },
      });
    } finally {
      setLoading(false);
    }
  }

  function fillPingTest() {
    setMockScenario("");
    setVoucherUrl(`TEST_PING_${Date.now()}`);
  }

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl backdrop-blur">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-500/20">
            <Gift className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">รับซองของขวัญ TrueMoney Angpao</h2>
            <p className="text-xs text-slate-400">
              รองรับทั้งลิงก์เต็ม <code className="text-orange-300">gift.truemoney.com/campaign/?v=...</code> และรหัส Hash
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fillPingTest}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-orange-500/50 hover:text-orange-300"
        >
          <Zap className="h-3.5 w-3.5 text-amber-400" />
          ทดสอบ Ping
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="mb-1.5 block text-xs font-medium text-slate-300">ลิงก์ซองของขวัญหรือรหัส Hash</label>
            <input
              type="text"
              value={voucherUrl}
              onChange={(e) => setVoucherUrl(e.target.value)}
              placeholder="https://gift.truemoney.com/campaign/?v=0195..."
              className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-medium text-slate-300">เบอร์รับเงิน TrueMoney (10 หลัก)</label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder={defaultPhone || "0812345678"}
                className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-300">
              <FlaskConical className="h-3.5 w-3.5 text-sky-400" />
              โหมดทดสอบ / จริง
            </label>
            <select
              value={mockScenario}
              onChange={(e) => setMockScenario(e.target.value)}
              className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2.5 text-sm text-white outline-none transition focus:border-orange-500"
            >
              {MOCK_SCENARIOS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-400">
            Engine: <span className="text-slate-300">External Proxy → Python curl_cffi → Native curl → Node fetch</span>
          </div>
          <button
            type="submit"
            disabled={loading || (!voucherUrl.trim() && !mockScenario)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-orange-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {loading ? "กำลังตรวจสอบซอง..." : mockScenario ? "รัน Sandbox ทดสอบ" : "รับซองและบันทึกลงฐานข้อมูล"}
          </button>
        </div>
      </form>

      {result && (
        <div
          className={`mt-5 rounded-xl border p-4 ${
            result.success
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
              : "border-rose-500/30 bg-rose-500/10 text-rose-100"
          }`}
        >
          <div className="flex items-start gap-3">
            {result.success ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  {result.success ? result.data?.message_th : result.error?.message_th}
                </span>
                {result.execution_time_ms && (
                  <span className="rounded-md bg-black/30 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                    {result.execution_time_ms} ms
                  </span>
                )}
              </div>
              {result.success && result.data && (
                <div className="flex flex-wrap gap-4 pt-1 text-xs text-emerald-200/90">
                  <span>
                    ยอดเงิน: <strong className="text-base text-white">฿{Number(result.data.amount).toLocaleString()}</strong>
                  </span>
                  <span>ผู้ส่ง: {result.data.owner_name_masked}</span>
                  <span>เบอร์รับ: {result.data.redeemed_to_phone}</span>
                  <span>Transport: {result.data.transport_used}</span>
                  <span className="font-mono">Hash: {result.data.voucher_hash}</span>
                </div>
              )}
              {!result.success && result.error && (
                <div className="flex flex-wrap gap-3 text-xs text-rose-200/80">
                  <span className="font-mono">Code: {result.error.code}</span>
                  {result.error.transport_used && <span>Transport: {result.error.transport_used}</span>}
                  {result.error.message_en && <span>({result.error.message_en})</span>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
