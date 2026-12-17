"use client";

import React, { useState, useEffect } from "react";
import { BookOpen, Copy, Check } from "lucide-react";

interface ApiDocsPanelProps {
  masterApiKey: string;
}

export default function ApiDocsPanel({ masterApiKey }: ApiDocsPanelProps) {
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const displayKey = masterApiKey || "YOUR_API_KEY";

  function copyBlock(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1600);
  }

  const curlRedeem = `curl -X POST "${origin}/api/v1/angpao/redeem" \\
  -H "Authorization: Bearer ${displayKey}" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order-10001" \\
  -d '{
    "voucher_url": "https://gift.truemoney.com/campaign/?v=0195xxxxxxxxxxxxxx",
    "phone_number": "0812345678"
  }'`;

  const jsRedeem = `const res = await fetch("${origin}/api/v1/angpao/redeem", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ${displayKey}",
    "Content-Type": "application/json",
    "Idempotency-Key": "tx-" + Date.now()
  },
  body: JSON.stringify({
    voucher_url: "https://gift.truemoney.com/campaign/?v=0195xxxxxxxxxxxxxx",
    phone_number: "0812345678" // ไม่ระบุได้หากตั้งเบอร์หลักไว้ใน Settings
  })
});
const data = await res.json();
console.log(data);`;

  const pyRedeem = `import requests

resp = requests.post(
    "${origin}/api/v1/angpao/redeem",
    headers={
        "Authorization": "Bearer ${displayKey}",
        "Content-Type": "application/json",
    },
    json={
        "voucher_url": "https://gift.truemoney.com/campaign/?v=0195xxxxxxxxxxxxxx",
        "phone_number": "0812345678",
    },
    timeout=15,
)
print(resp.json())`;

  const endpoints = [
    {
      method: "POST",
      path: "/api/v1/angpao/redeem",
      desc: "รับซอง TrueMoney Angpao, ตรวจสอบซ้ำด้วย Idempotency-Key, บันทึกลงฐานข้อมูล และส่ง Webhook (angpao.redeemed)",
    },
    {
      method: "GET",
      path: "/api/v1/account",
      desc: "ตรวจสอบสถานะ API Key, โควต้าคงเหลือ, Rate Limit และ Webhook",
    },
    {
      method: "GET",
      path: "/api/v1/logs?page=1&limit=20&status=SUCCESS",
      desc: "ดึงประวัติรายการรับซองทั้งหมดของ API Key นี้แบบแบ่งหน้า",
    },
    {
      method: "GET",
      path: "/api/v1/webhooks/deliveries",
      desc: "ดูสถานะการจัดส่ง Outbound Webhook ทั้งหมด",
    },
    {
      method: "POST",
      path: "/api/v1/webhooks/retry",
      desc: 'สั่งส่ง Webhook ซ้ำด้วย { "delivery_id": "..." }',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-2.5">
          <BookOpen className="h-5 w-5 text-orange-400" />
          <div>
            <h3 className="text-base font-semibold text-white">คู่มือเชื่อมต่อ API รับซอง (v1 Gateway)</h3>
            <p className="text-xs text-slate-400">
              โครงสร้าง Request/Response รองรับมาตรฐานเดียวกับระบบเดิม + เชื่อมฐานข้อมูลรับซองโดยตรง
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {endpoints.map((ep) => (
            <div
              key={ep.path}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs"
            >
              <span
                className={`rounded-md px-2 py-0.5 font-mono font-semibold ${
                  ep.method === "POST" ? "bg-orange-500/20 text-orange-300" : "bg-sky-500/20 text-sky-300"
                }`}
              >
                {ep.method}
              </span>
              <code className="font-mono text-white">{ep.path}</code>
              <span className="text-slate-400">— {ep.desc}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Sandbox headers note */}
      <div className="rounded-2xl border border-sky-500/25 bg-sky-500/10 p-5 text-xs text-sky-100">
        <div className="font-semibold text-sky-300">Sandbox & Mock Headers (ทดสอบโดยไม่เสียโควต้า / ไม่ยิง TrueMoney จริง)</div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sky-100/85">
          <li>
            ส่ง <code>voucher_url: &quot;TEST_PING_1&quot;</code> เพื่อทดสอบการเชื่อมต่อและ Latency
          </li>
          <li>
            หรือส่ง Header <code>X-Mock-Scenario</code> เป็น <code>SUCCESS</code>, <code>VOUCHER_EXPIRED</code>,{" "}
            <code>VOUCHER_NOT_FOUND</code>, <code>ALREADY_REDEEMED</code>, <code>INVALID_VOUCHER</code>
          </li>
        </ul>
      </div>

      {/* Code examples */}
      {[
        { id: "curl", title: "cURL", code: curlRedeem },
        { id: "js", title: "Node.js / Fetch", code: jsRedeem },
        { id: "py", title: "Python (requests)", code: pyRedeem },
      ].map((block) => (
        <div key={block.id} className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">{block.title}</span>
            <button
              type="button"
              onClick={() => copyBlock(block.id, block.code)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
            >
              {copiedKey === block.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === block.id ? "คัดลอกแล้ว" : "คัดลอก"}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
            {block.code}
          </pre>
        </div>
      ))}
    </div>
  );
}
