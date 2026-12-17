export async function sendDiscordVoucherNotify(params: {
  webhookUrl: string;
  voucherHash: string;
  amount: number;
  ownerName: string;
  targetPhone: string;
  source: string;
  transport: string;
}): Promise<void> {
  const url = (params.webhookUrl || "").trim();
  if (!url.startsWith("http")) return;

  const maskedPhone =
    params.targetPhone.length === 10
      ? `${params.targetPhone.slice(0, 3)}-xxx-${params.targetPhone.slice(6)}`
      : params.targetPhone;

  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [
          {
            title: "🧧 รับซองของขวัญ TrueMoney สำเร็จ",
            color: 0x10b981,
            fields: [
              { name: "จำนวนเงิน", value: `\`฿${params.amount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}\``, inline: true },
              { name: "ผู้ส่งซอง", value: params.ownerName || "ไม่ระบุ", inline: true },
              { name: "เบอร์รับเงิน", value: `\`${maskedPhone}\``, inline: true },
              { name: "รหัสซอง (Hash)", value: `\`${params.voucherHash}\``, inline: false },
              { name: "ช่องทาง", value: `${params.source} (${params.transport})`, inline: true },
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {}
}
