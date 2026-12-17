"use client";

import React, { useState } from "react";
import { Key, Plus, Copy, Check, Trash2, Power, RotateCcw, Send, Webhook } from "lucide-react";
import { ApiClientRecord, WebhookDeliveryRecord } from "@/lib/types";

interface ApiKeysPanelProps {
  clients: ApiClientRecord[];
  webhooks: WebhookDeliveryRecord[];
  masterApiKey: string;
  onRefresh: () => void;
}

export default function ApiKeysPanel({ clients, webhooks, masterApiKey, onRefresh }: ApiKeysPanelProps) {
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

  function copyText(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setMsg(null);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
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
    if (!confirm("ต้องการลบ API Key นี้ใช่หรือไม่?")) return;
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
      {/* Master Key Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">Master API Key</div>
            <div className="mt-1 font-mono text-sm text-white">{masterApiKey || "ยังไม่ได้ตั้งค่า"}</div>
            <p className="mt-1 text-xs text-amber-200/80">
              ใช้เข้าถึงทุก Endpoint ของ `/api/v1/*` แบบไม่จำกัดโควต้า (สามารถแก้ไขได้ที่แท็บตั้งค่า)
            </p>
          </div>
          {masterApiKey && (
            <button
              type="button"
              onClick={() => copyText("master", masterApiKey)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/20 px-4 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
            >
              {copiedId === "master" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedId === "master" ? "คัดลอกแล้ว" : "คัดลอก Master Key"}
            </button>
          )}
        </div>
      </div>

      {/* Create Key Form */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-2.5">
          <Key className="h-5 w-5 text-orange-400" />
          <h3 className="text-base font-semibold text-white">สร้าง Client API Key ใหม่</h3>
        </div>

        <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-300">ชื่อโปรเจกต์ / ลูกค้า *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น Bot Discord ร้าน A"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-300">เบอร์รับซองประจำ Key (ไม่บังคับ)</label>
            <input
              type="tel"
              value={targetPhone}
              onChange={(e) => setTargetPhone(e.target.value)}
              placeholder="เว้นว่าง = ใช้เบอร์หลักระบบ"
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
          <div className="flex items-center justify-between md:col-span-3">
            {msg ? (
              <span className={`text-xs ${msg.type === "ok" ? "text-emerald-400" : "text-rose-400"}`}>{msg.text}</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? "กำลังสร้าง..." : "สร้าง API Key"}
            </button>
          </div>
        </form>
      </div>

      {/* Client List */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl">
        <h3 className="mb-4 text-base font-semibold text-white">รายการ API Keys ({clients.length})</h3>
        <div className="space-y-3">
          {clients.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-sm text-slate-500">
              ยังไม่มี Client API Key — สามารถสร้างด้านบน หรือใช้ Master API Key ได้ทันที
            </div>
          ) : (
            clients.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{c.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        c.isActive ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {c.isActive ? "ACTIVE" : "SUSPENDED"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs text-orange-300">
                    <span>{c.apiKey}</span>
                    <button
                      type="button"
                      onClick={() => copyText(c.id, c.apiKey)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title="คัดลอก Key"
                    >
                      {copiedId === c.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                    <span>เบอร์รับ: {c.targetPhone || "ใช้ค่าเริ่มต้นระบบ"}</span>
                    <span>
                      โควต้า: {c.quotaLimit === null ? "ไม่จำกัด" : `${c.quotaUsed} / ${c.quotaLimit}`} (รวม {c.totalRequests} ครั้ง)
                    </span>
                    <span>Rate: {c.rateLimitPerMin}/min</span>
                    {c.webhookUrl && <span className="text-sky-400">Webhook: {c.webhookUrl}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {c.quotaLimit !== null && (
                    <button
                      type="button"
                      onClick={() => resetQuota(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                      title="รีเซ็ตโควต้า"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      รีเซ็ตโควต้า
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
            ))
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
