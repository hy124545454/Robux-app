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
  if (!threadId || !message) {
    return res.status(400).json({ ok: false, error: "Thiếu dữ liệu" });
  }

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
            title: `💬 Tin nhắn mới từ ${String(senderName || "Khách")}`,
            description: String(message).slice(0, 2000),
            color: 0xff69b4,
            fields: [
              { name: "Mã phòng (thread)", value: `\`${String(threadId)}\``, inline: true },
              { name: "Cách trả lời", value: `Gõ lệnh \`/rep\` chọn thread \`${String(threadId)}\``, inline: false }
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
