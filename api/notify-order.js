export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const botToken = process.env.DISCORD_BOT_TOKEN;
    const channelId = process.env.DISCORD_CHANNEL_ID;
    if (!botToken || !channelId) {
      return res.status(500).json({ error: "Missing Discord env vars" });
    }

    const {
      orderCode,
      buyer,
      service,
      rbxName,
      rbxId,
      robux,
      price,
      detail,
      giftOnlineInfo
    } = req.body || {};

    if (!orderCode) {
      return res.status(400).json({ error: "Missing orderCode" });
    }

    const fields = [
      { name: "Mã đơn", value: `\`#${orderCode}\``, inline: true },
      { name: "Khách mua", value: String(buyer || "—"), inline: true },
      { name: "Dịch vụ", value: String(service || "—").toUpperCase(), inline: true },
      { name: "Tài khoản nhận", value: `${rbxName || "—"}${rbxId ? ` (ID: ${rbxId})` : ""}`, inline: true },
      { name: "Số Robux", value: `**${Number(robux || 0).toLocaleString("vi-VN")} R$**`, inline: true },
      { name: "Thanh toán", value: `**${Number(price || 0).toLocaleString("vi-VN")} đ**`, inline: true }
    ];

    if (detail) {
      fields.push({ name: "Chi tiết / Gamepass", value: String(detail).slice(0, 1000), inline: false });
    }

    if (giftOnlineInfo && giftOnlineInfo.loginUser) {
      fields.push({
        name: "🔐 Thông tin Gift Online",
        value: `• TK: \`${giftOnlineInfo.loginUser}\`\n• MK: \`${giftOnlineInfo.loginPass || ""}\`\n• 2FA: \`${giftOnlineInfo.backup2fa || "Không có"}\``,
        inline: false
      });
    }

    const payload = {
      content: `🎀 **CÓ ĐƠN HÀNG MỚI #${orderCode}**`,
      embeds: [
        {
          title: `Đơn hàng #${orderCode} • Đang xử lý`,
          color: 0xff69b4,
          fields,
          timestamp: new Date().toISOString()
        }
      ],
      components: [
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 1,
              label: "⏳ Đang xử lý",
              custom_id: `ord_status:${orderCode}:processing`
            },
            {
              type: 2,
              style: 3,
              label: "✅ Hoàn thành",
              custom_id: `ord_status:${orderCode}:completed`
            },
            {
              type: 2,
              style: 4,
              label: "❌ Huỷ & Hoàn tiền",
              custom_id: `ord_status:${orderCode}:cancelled`
            }
          ]
        }
      ]
    };

    const discordRes = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${botToken}`
      },
      body: JSON.stringify(payload)
    });

    if (!discordRes.ok) {
      const errText = await discordRes.text();
      return res.status(502).json({ error: "Discord API error", detail: errText });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: "Internal server error" });
  }
}
