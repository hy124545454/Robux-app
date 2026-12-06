const rateMap = new Map();
const COOLDOWN_MS = 4000;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const token = String(process.env.DISCORD_BOT_TOKEN || "").trim();
  const channelId = String(process.env.DISCORD_CSKH_CHANNEL_ID || process.env.DISCORD_CHANNEL_ID || "").trim();

  if (!token || !channelId) {
    return res.status(500).json({ ok: false, error: "Thiếu biến môi trường Discord" });
  }

  const { threadId, senderName, message } = req.body || {};
  const cleanThread = String(threadId || "").trim();
  const cleanMsg = String(message || "").trim();

  if (!cleanThread || !cleanMsg) {
    return res.status(400).json({ ok: false, error: "Thiếu dữ liệu" });
  }

  if (cleanMsg.length > 1500) {
    return res.status(400).json({ ok: false, error: "Tin nhắn quá dài" });
  }

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const rateKey = `${ip}:${cleanThread}`;
  const now = Date.now();
  const lastSent = rateMap.get(rateKey) || 0;

  if (now - lastSent < COOLDOWN_MS) {
    return res.status(429).json({ ok: false, error: "Gửi quá nhanh, vui lòng chờ vài giây" });
  }
  rateMap.set(rateKey, now);

  try {
    const discordRes = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        embeds: [
          {
            title: `💬 Tin nhắn mới từ ${String(senderName || "Khách").slice(0, 80)}`,
            description: cleanMsg,
            color: 0xff69b4,
            fields: [
              { name: "Mã phòng (thread)", value: `\`${cleanThread}\``, inline: true },
              { name: "Cách trả lời", value: `Gõ lệnh \`/rep\` chọn thread \`${cleanThread}\``, inline: false }
            ],
            timestamp: new Date().toISOString()
          }
        ]
      })
    });

    if (!discordRes.ok) {
      const errText = await discordRes.text().catch(() => "");
      return res.status(502).json({ ok: false, error: `Discord lỗi ${discordRes.status}: ${errText}` });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
