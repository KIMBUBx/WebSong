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

  const jsFullFlow = `const API_URL = "${origin}";
const API_KEY = "${displayKey}"; // นำ Key เปล่าที่สร้างมาใส่ตรงนี้

// 1) เชื่อมเบอร์รับเงิน และชื่อร้านเข้ากับ API Key ด้วยโค้ดของคุณเอง
await fetch(\`\${API_URL}/api/v1/account\`, {
  method: "PATCH",
  headers: {
    "Authorization": \`Bearer \${API_KEY}\`,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    name: "ร้านของฉัน",
    phone_number: "0812345678" // เบอร์ TrueMoney 10 หลัก
  })
});

// 2) รับซอง TrueMoney (ไม่ต้องส่ง phone_number ซ้ำก็ได้ ระบบจะใช้เบอร์ที่เชื่อมไว้ให้อัตโนมัติ)
const res = await fetch(\`\${API_URL}/api/v1/angpao/redeem\`, {
  method: "POST",
  headers: {
    "Authorization": \`Bearer \${API_KEY}\`,
    "Content-Type": "application/json",
    "Idempotency-Key": "tx-" + Date.now()
  },
  body: JSON.stringify({
    voucher_url: "https://gift.truemoney.com/campaign/?v=0195xxxxxxxxxxxxxx"
  })
});
const result = await res.json();
console.log(result);`;

  const pyFullFlow = `import requests

API_URL = "${origin}"
API_KEY = "${displayKey}"
HEADERS = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}

# 1) เชื่อมเบอร์รับเงิน และชื่อร้านเข้ากับ API Key
requests.patch(
    f"{API_URL}/api/v1/account",
    headers=HEADERS,
    json={"name": "My Shop Bot", "phone_number": "0812345678"},
    timeout=10,
)

# 2) ยิงรับซองและบันทึกเข้าฐานข้อมูลเว็บอัตโนมัติ
resp = requests.post(
    f"{API_URL}/api/v1/angpao/redeem",
    headers=HEADERS,
    json={"voucher_url": "https://gift.truemoney.com/campaign/?v=0195xxxxxxxxxxxxxx"},
    timeout=15,
)
print(resp.json())`;

  const curlBind = `# ขั้นที่ 1: เชื่อมเบอร์และชื่อกับ API Key
curl -X PATCH "${origin}/api/v1/account" \\
  -H "Authorization: Bearer ${displayKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "My Shop", "phone_number": "0812345678"}'

# ขั้นที่ 2: ยิงซองเข้า API (ถ้ายังไม่เชื่อมเบอร์ จะได้ code: PHONE_NOT_LINKED)
curl -X POST "${origin}/api/v1/angpao/redeem" \\
  -H "Authorization: Bearer ${displayKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"voucher_url": "https://gift.truemoney.com/campaign/?v=0195xxxxxxxxxxxxxx"}'`;

  const endpoints = [
    {
      method: "PATCH",
      path: "/api/v1/account",
      desc: "เชื่อมเบอร์ TrueMoney (phone_number), ชื่อ (name) และ webhook_url เข้ากับ API Key ด้วยโค้ด",
    },
    {
      method: "GET",
      path: "/api/v1/account",
      desc: "เช็กสถานะ API Key, เบอร์ที่เชื่อมไว้ (phone_linked), โควต้า และ Rate Limit",
    },
    {
      method: "POST",
      path: "/api/v1/angpao/redeem",
      desc: "รับซอง TrueMoney (ถ้ายังไม่เชื่อมเบอร์จะตีกลับ PHONE_NOT_LINKED), บันทึกลงฐานข้อมูล และส่ง Webhook",
    },
    {
      method: "GET",
      path: "/api/v1/logs?page=1&limit=20&status=SUCCESS",
      desc: "ดึงประวัติรายการรับซองทั้งหมดของ API Key นี้",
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
              สร้าง API Key เปล่า → เชื่อมเบอร์/ชื่อในโค้ดหรือหน้าเว็บ → ยิงซองเข้ามาที่เว็บฐานข้อมูล
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {endpoints.map((ep) => (
            <div
              key={`${ep.method}-${ep.path}`}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs"
            >
              <span
                className={`rounded-md px-2 py-0.5 font-mono font-semibold ${
                  ep.method === "POST"
                    ? "bg-orange-500/20 text-orange-300"
                    : ep.method === "PATCH"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-sky-500/20 text-sky-300"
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

      {/* Unlinked phone error example */}
      <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-5 text-xs text-rose-100">
        <div className="font-semibold text-rose-300">กรณี API Key ยังไม่ได้เชื่อมเบอร์รับเงิน</div>
        <p className="mt-1 text-rose-100/85">
          หากยิงซองเข้ามาด้วย API Key ที่ยังไม่ได้เชื่อมเบอร์ ระบบจะตีกลับ HTTP <code>400</code> พร้อมข้อความแจ้งเตือนและบันทึกลงฐานข้อมูลทันที:
        </p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-3 font-mono text-[11px] text-rose-200">
{`{
  "success": false,
  "error": {
    "code": "PHONE_NOT_LINKED",
    "message_th": "API Key นี้ยังไม่ได้เชื่อมเบอร์รับเงิน TrueMoney กรุณาเชื่อมเบอร์กับ API ก่อนใช้งาน (ผ่านหน้าเว็บ หรือ PATCH /api/v1/account)",
    "message_en": "This API Key is not linked to a TrueMoney phone number yet."
  }
}`}
        </pre>
      </div>

      {/* Code examples */}
      {[
        { id: "js", title: "Node.js / Fetch (เชื่อมเบอร์ + รับซองครบวงจร)", code: jsFullFlow },
        { id: "py", title: "Python (เชื่อมเบอร์ + รับซองครบวงจร)", code: pyFullFlow },
        { id: "curl", title: "cURL", code: curlBind },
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
