export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const token = process.env.DISCORD_BOT_TOKEN;
  const channelId = process.env.DISCORD_CSKH_CHANNEL_ID || process.env.DISCORD_CHANNEL_ID;

  if (!token || !channelId) {
    return res.status(500).json({ ok: false, error: "Thiếu DISCORD_BOT_TOKEN hoặc DISCORD_CSKH_CHANNEL_ID trên Vercel" });
  }

  const { threadId, senderName, message } = req.body || {};
  if (!threadId || !message) {
    return res.status(400).json({ ok: false, error: "Thiếu threadId hoặc message" });
  }

  try {
    const discordRes = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        embeds: [
          {
            title: `💬 Tin nhắn CSKH • ${String(senderName || "Khách")}`,
            description: String(message).slice(0, 2000),
            color: 0xff69b4,
            fields: [
              { name: "Mã phòng (Thread ID)", value: `\`${String(threadId)}\``, inline: false }
            ],
            footer: { text: "Reply trực tiếp tin nhắn này trên Discord để trả lời khách trên web" },
            timestamp: new Date().toISOString()
          }
        ]
      })
    });

    if (!discordRes.ok) {
      const errText = await discordRes.text().catch(() => "");
      return res.status(502).json({ ok: false, error: `Discord API lỗi ${discordRes.status}: ${errText}` });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || "Lỗi gửi Discord" });
  }
}
