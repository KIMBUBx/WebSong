"use client";

import React, { useState, useEffect } from "react";
import { Settings, Save, CheckCircle2, AlertCircle } from "lucide-react";
import { SystemSettingsState } from "@/lib/types";

interface SettingsPanelProps {
  settings: SystemSettingsState;
  onSaved: () => void;
}

export default function SettingsPanel({ settings, onSaved }: SettingsPanelProps) {
  const [form, setForm] = useState<SystemSettingsState>(settings);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback({ ok: true, text: "บันทึกการตั้งค่าเรียบร้อยแล้ว" });
        onSaved();
      } else {
        setFeedback({ ok: false, text: json.error || "บันทึกไม่สำเร็จ" });
      }
    } catch {
      setFeedback({ ok: false, text: "เกิดข้อผิดพลาดในการเชื่อมต่อ" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl">
      <div className="mb-5 flex items-center gap-2.5">
        <Settings className="h-5 w-5 text-orange-400" />
        <div>
          <h3 className="text-base font-semibold text-white">ตั้งค่าระบบรับซอง TrueMoney</h3>
          <p className="text-xs text-slate-400">กำหนดเบอร์รับซองหลัก, Master API Key, Proxy และ Webhook แจ้งเตือน</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              เบอร์ TrueMoney Wallet หลัก (10 หลัก)
            </label>
            <input
              type="tel"
              value={form.truemoney_phone}
              onChange={(e) => setForm({ ...form, truemoney_phone: e.target.value })}
              placeholder="0812345678"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">ใช้เป็นค่าเริ่มต้นเมื่อไม่ได้ระบุเบอร์ในคำขอ API หรือหน้าเว็บ</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Master API Key</label>
            <input
              type="text"
              value={form.master_api_key}
              onChange={(e) => setForm({ ...form, master_api_key: e.target.value })}
              placeholder="angpao_master_..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">ใช้เข้าถึง Gateway `/api/v1/*` ทุก Endpoint แบบ Admin</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              External Angpao Proxy Endpoint (ไม่บังคับ)
            </label>
            <input
              type="url"
              value={form.angpao_api_endpoint}
              onChange={(e) => setForm({ ...form, angpao_api_endpoint: e.target.value })}
              placeholder="https://your-relay.example.com/redeem"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">หากระบุ ระบบจะส่งต่อไปที่ Gateway นี้เป็นลำดับแรก</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Upstream HTTP/SOCKS5 Proxy สำหรับ TrueMoney (ไม่บังคับ)
            </label>
            <input
              type="text"
              value={form.tmn_proxy_url}
              onChange={(e) => setForm({ ...form, tmn_proxy_url: e.target.value })}
              placeholder="http://user:pass@ip:port หรือ socks5://..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">แนะนำใช้ Thai Residential Proxy หาก IP เซิร์ฟเวอร์ติด Cloudflare</p>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Discord Webhook แจ้งเตือนเมื่อรับซองสำเร็จ (ไม่บังคับ)
            </label>
            <input
              type="url"
              value={form.discord_webhook_url}
              onChange={(e) => setForm({ ...form, discord_webhook_url: e.target.value })}
              placeholder="https://discord.com/api/webhooks/..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-orange-500"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs text-slate-200">
          <input
            type="checkbox"
            checked={form.prevent_duplicate_redeem !== "false"}
            onChange={(e) => setForm({ ...form, prevent_duplicate_redeem: e.target.checked ? "true" : "false" })}
            className="h-4 w-4 accent-orange-500"
          />
          <div>
            <div className="font-medium text-white">เปิดใช้งาน Database Anti-Replay Guard</div>
            <div className="text-slate-400">บล็อกซองที่เคยรับสำเร็จและบันทึกไว้ในฐานข้อมูลแล้วทันที ก่อนยิงไปที่ TrueMoney</div>
          </div>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          {feedback ? (
            <div
              className={`inline-flex items-center gap-1.5 text-xs ${
                feedback.ok ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {feedback.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
              {feedback.text}
            </div>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-orange-500/20 hover:brightness-110 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
          </button>
        </div>
      </form>
    </div>
  );
}
