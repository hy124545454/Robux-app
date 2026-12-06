export default async function handler(req, res) {
  const appId = String(process.env.DISCORD_APP_ID || "").trim();
  const botToken = String(process.env.DISCORD_BOT_TOKEN || "").trim();

  if (!appId || !botToken) {
    return res.status(400).json({
      ok: false,
      error: "Thiếu DISCORD_APP_ID hoặc DISCORD_BOT_TOKEN trên Vercel"
    });
  }

  const discordRes = await fetch(
    `https://discord.com/api/v10/applications/${encodeURIComponent(appId)}/commands`,
    {
      method: "POST",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: "rep",
        description: "Trả lời tin nhắn khách hàng trên web Khang Hy Roblox",
        options: [
          {
            name: "thread",
            description: "Mã phòng chat (VD: user_testacc1)",
            type: 3,
            required: true
          },
          {
            name: "noidung",
            description: "Nội dung trả lời khách",
            type: 3,
            required: true
          }
        ]
      })
    }
  );

  const data = await discordRes.json().catch(() => ({}));
  return res.status(discordRes.status).json(data);
}
