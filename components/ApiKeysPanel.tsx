"use client";

import React, { useState } from "react";
import {
  Key,
  Plus,
  Copy,
  Check,
  Trash2,
  Power,
  RotateCcw,
  Send,
  Webhook,
  Phone,
  Link2,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Zap,
  Save,
  X,
} from "lucide-react";
import { ApiClientRecord, WebhookDeliveryRecord } from "@/lib/types";

interface ApiKeysPanelProps {
  clients: ApiClientRecord[];
  webhooks: WebhookDeliveryRecord[];
  masterApiKey: string;
  onRefresh: () => void;
}

export default function ApiKeysPanel({ clients, webhooks, masterApiKey, onRefresh }: ApiKeysPanelProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [name, setName] = useState("");
  const [targetPhone, setTargetPhone] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [rateLimitPerMin, setRateLimitPerMin] = useState("60");
  const [quotaLimit, setQuotaLimit] = useState("");
  const [allowedIps, setAllowedIps] = useState("");
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Inline bind/edit state per API key card
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editWebhook, setEditWebhook] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Quick API test output per key
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; json: any } | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  function copyText(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  async function handleCreateBlank() {
    setCreating(true);
    setMsg(null);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setMsg({
          type: "ok",
          text: `สร้าง API Key เปล่า "${json.client.name}" สำเร็จ! นำ Key ไปเชื่อมเบอร์/ชื่อในโค้ดหรือกด "เชื่อมเบอร์" ด้านล่างได้เลย`,
        });
        onRefresh();
      } else {
        setMsg({ type: "err", text: json.error || "สร้างไม่สำเร็จ" });
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateCustom(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setMsg(null);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          targetPhone: targetPhone.trim() || undefined,
          webhookUrl: webhookUrl.trim() || undefined,
          rateLimitPerMin: Number(rateLimitPerMin) || 60,
          quotaLimit: quotaLimit.trim() ? Number(quotaLimit) : null,
          allowedIps: allowedIps.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setName("");
        setTargetPhone("");
        setWebhookUrl("");
        setQuotaLimit("");
        setAllowedIps("");
        setMsg({ type: "ok", text: `สร้าง API Key "${json.client.name}" สำเร็จ` });
        onRefresh();
      } else {
        setMsg({ type: "err", text: json.error || "สร้างไม่สำเร็จ" });
      }
    } finally {
      setCreating(false);
    }
  }

  function startEdit(c: ApiClientRecord) {
    setEditingId(c.id);
    setEditName(c.name);
    setEditPhone(c.targetPhone || "");
    setEditWebhook(c.webhookUrl || "");
  }

  async function saveEdit(id: string) {
    setSavingEdit(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          targetPhone: editPhone.trim(),
          webhookUrl: editWebhook.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setEditingId(null);
        setMsg({
          type: "ok",
          text: json.client.targetPhone
            ? `เชื่อมเบอร์ ${json.client.targetPhone} กับ "${json.client.name}" เรียบร้อยแล้ว`
            : `อัปเดตข้อมูล "${json.client.name}" เรียบร้อยแล้ว`,
        });
        onRefresh();
      } else {
        setMsg({ type: "err", text: json.error || "บันทึกไม่สำเร็จ" });
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function testApiKeyRedeemCheck(c: ApiClientRecord) {
    setTestingId(c.id);
    try {
      // Send a dummy voucher URL without phone_number so we verify the exact phone-link check & response format
      const res = await fetch("/api/v1/angpao/redeem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${c.apiKey}`,
          ...(c.targetPhone ? { "X-Mock-Scenario": "SUCCESS" } : {}),
        },
        body: JSON.stringify({
          voucher_url: "https://gift.truemoney.com/campaign/?v=019500000000000000",
        }),
      });
      const json = await res.json();
      setTestResult({ id: c.id, ok: res.ok && json.success, json });
      onRefresh();
    } finally {
      setTestingId(null);
    }
  }

  async function toggleActive(c: ApiClientRecord) {
    await fetch(`/api/keys/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    onRefresh();
  }

  async function resetQuota(c: ApiClientRecord) {
    await fetch(`/api/keys/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetQuota: true }),
    });
    onRefresh();
  }

  async function deleteKey(id: string) {
    if (!confirm("ต้องการลบ API Key นี้ใช่หรือไม่? (ประวัติซองเดิมจะยังถูกเก็บไว้ในฐานข้อมูล)")) return;
    await fetch(`/api/keys/${id}`, { method: "DELETE" });
    onRefresh();
  }

  async function retryWebhook(deliveryId: string) {
    setRetryingId(deliveryId);
    try {
      await fetch("/api/v1/webhooks/retry", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${masterApiKey}`,
        },
        body: JSON.stringify({ delivery_id: deliveryId }),
      });
      onRefresh();
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1-Click Blank API Key Generator */}
      <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-br from-orange-500/10 via-slate-900/90 to-slate-900 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-500/20">
              <Key className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">สร้าง API รับซองเปล่า (ไม่ต้องกรอกข้อมูล)</h3>
              <p className="mt-0.5 text-xs text-slate-300">
                กดสร้างได้ทันทีเพื่อรับ API Key เปล่า แล้วนำไปเขียนโค้ดเชื่อมเบอร์และชื่อเองผ่าน{" "}
                <code className="rounded bg-slate-950 px-1.5 py-0.5 text-orange-300">PATCH /api/v1/account</code>{" "}
                หรือกดเชื่อมเบอร์ที่การ์ดด้านล่าง
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={handleCreateBlank}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-orange-500/25 transition hover:brightness-110 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? "กำลังสร้าง..." : "สร้าง API เปล่าทันที"}
            </button>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-slate-600"
            >
              กำหนดค่าล่วงหน้า
              {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {msg && (
          <div
            className={`mt-4 rounded-xl border px-4 py-2.5 text-xs ${
              msg.type === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {msg.text}
          </div>
        )}

        {showAdvanced && (
          <form onSubmit={handleCreateCustom} className="mt-5 grid gap-4 border-t border-slate-800 pt-5 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">ชื่อโปรเจกต์ / ชื่อ API (ไม่บังคับ)</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เว้นว่าง = ตั้งชื่ออัตโนมัติ"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">เบอร์รับซอง TrueMoney (ไม่บังคับ)</label>
              <input
                type="tel"
                value={targetPhone}
                onChange={(e) => setTargetPhone(e.target.value)}
                placeholder="0812345678 (เว้นว่าง = ยังไม่เชื่อม)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Webhook URL (ไม่บังคับ)</label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://example.com/webhook/angpao"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Rate Limit (ครั้ง/นาที)</label>
              <input
                type="number"
                min={1}
                max={2000}
                value={rateLimitPerMin}
                onChange={(e) => setRateLimitPerMin(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">จำกัดโควต้า (เว้นว่าง = ไม่จำกัด)</label>
              <input
                type="number"
                min={1}
                value={quotaLimit}
                onChange={(e) => setQuotaLimit(e.target.value)}
                placeholder="Unlimited"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Allowed IPs (คั่นด้วยจุลภาค)</label>
              <input
                type="text"
                value={allowedIps}
                onChange={(e) => setAllowedIps(e.target.value)}
                placeholder="เว้นว่าง = อนุญาตทุก IP"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
              />
            </div>
            <div className="flex justify-end md:col-span-3">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <Plus className="h-4 w-4" />
                สร้างตามค่าที่กรอก
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Master Key Banner */}
      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">Master API Key (Admin)</div>
            <div className="mt-0.5 font-mono text-xs text-white">{masterApiKey || "ยังไม่ได้ตั้งค่า"}</div>
          </div>
          {masterApiKey && (
            <button
              type="button"
              onClick={() => copyText("master", masterApiKey)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/25"
            >
              {copiedId === "master" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === "master" ? "คัดลอกแล้ว" : "คัดลอก Master Key"}
            </button>
          )}
        </div>
      </div>

      {/* Client List */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl">
        <h3 className="mb-4 text-base font-semibold text-white">รายการ API Keys ({clients.length})</h3>
        <div className="space-y-3">
          {clients.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-500">
              ยังไม่มี Client API Key — กดปุ่ม &quot;สร้าง API เปล่าทันที&quot; ด้านบนได้เลย
            </div>
          ) : (
            clients.map((c) => {
              const isPhoneLinked = Boolean(c.targetPhone && c.targetPhone.length === 10);
              const isEditing = editingId === c.id;

              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 transition hover:border-slate-700"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{c.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            c.isActive ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {c.isActive ? "ACTIVE" : "SUSPENDED"}
                        </span>
                        {isPhoneLinked ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            เชื่อมเบอร์แล้ว: {c.targetPhone}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
                            ยังไม่ได้เชื่อมเบอร์ (จะแจ้งเตือนเมื่อยิงซอง)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-orange-300">
                        <span>{c.apiKey}</span>
                        <button
                          type="button"
                          onClick={() => copyText(c.id, c.apiKey)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                          title="คัดลอก API Key"
                        >
                          {copiedId === c.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                        <span>
                          โควต้า: {c.quotaLimit === null ? "ไม่จำกัด" : `${c.quotaUsed} / ${c.quotaLimit}`} (เรียกใช้{" "}
                          {c.totalRequests} ครั้ง)
                        </span>
                        <span>Rate: {c.rateLimitPerMin}/min</span>
                        {c.webhookUrl && <span className="text-sky-400">Webhook: {c.webhookUrl}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : startEdit(c))}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-medium text-orange-200 hover:bg-orange-500/25"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        {isPhoneLinked ? "แก้ไขเบอร์/ชื่อ" : "เชื่อมเบอร์/ชื่อ"}
                      </button>
                      <button
                        type="button"
                        disabled={testingId === c.id}
                        onClick={() => testApiKeyRedeemCheck(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                        title="ทดสอบส่งคำขอเข้า /api/v1/angpao/redeem"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        {testingId === c.id ? "กำลังทดสอบ..." : "ทดสอบยิง API"}
                      </button>
                      {c.quotaLimit !== null && (
                        <button
                          type="button"
                          onClick={() => resetQuota(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          รีเซ็ต
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleActive(c)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                          c.isActive
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                        {c.isActive ? "ระงับ" : "เปิดใช้"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteKey(c.id)}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                        title="ลบ Key"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Bind Phone & Name Form */}
                  {isEditing && (
                    <div className="mt-4 grid gap-3 rounded-xl border border-slate-800 bg-slate-900/90 p-4 md:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-400">ชื่อ API / ร้านค้า</label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-orange-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-400">เบอร์ TrueMoney (10 หลัก)</label>
                        <div className="relative">
                          <Phone className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                          <input
                            type="tel"
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            placeholder="0812345678"
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-orange-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-400">Webhook URL (ไม่บังคับ)</label>
                        <input
                          type="url"
                          value={editWebhook}
                          onChange={(e) => setEditWebhook(e.target.value)}
                          placeholder="https://..."
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-orange-500"
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => saveEdit(c.id)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingEdit ? "กำลังบันทึก..." : "บันทึก"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Quick Test Output */}
                  {testResult && testResult.id === c.id && (
                    <div
                      className={`mt-3 rounded-xl border p-3 text-xs ${
                        testResult.ok
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-100"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-semibold">
                          ผลการทดสอบยิงเข้า /api/v1/angpao/redeem ({testResult.ok ? "SUCCESS (Mock)" : testResult.json?.error?.code})
                        </span>
                        <button
                          type="button"
                          onClick={() => setTestResult(null)}
                          className="text-slate-400 hover:text-white"
                        >
                          ปิด
                        </button>
                      </div>
                      <pre className="overflow-x-auto rounded-lg bg-black/40 p-2 font-mono text-[11px]">
                        {JSON.stringify(testResult.json, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Webhook Deliveries */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-2.5">
          <Webhook className="h-5 w-5 text-sky-400" />
          <h3 className="text-base font-semibold text-white">ประวัติการส่ง Outbound Webhook ({webhooks.length})</h3>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">เวลา</th>
                <th className="px-4 py-2.5">Event</th>
                <th className="px-4 py-2.5">Target URL</th>
                <th className="px-4 py-2.5">สถานะ</th>
                <th className="px-4 py-2.5">Attempts</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {webhooks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    ยังไม่มีรายการส่ง Webhook
                  </td>
                </tr>
              ) : (
                webhooks.map((w) => (
                  <tr key={w.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-300">
                      {new Date(w.createdAt).toLocaleString("th-TH")}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-sky-300">{w.eventType}</td>
                    <td className="max-w-[240px] truncate px-4 py-2.5 font-mono text-slate-300">{w.targetUrl}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                          w.status === "SUCCESS"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : w.status === "PENDING"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {w.status} {w.responseStatus ? `(${w.responseStatus})` : ""}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{w.attemptCount}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={retryingId === w.id}
                        onClick={() => retryWebhook(w.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:border-sky-500/50"
                      >
                        <Send className="h-3 w-3" />
                        ส่งซ้ำ
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
