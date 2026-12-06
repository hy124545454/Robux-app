export default async function handler(req, res) {
  try {
    const botToken = String(process.env.DISCORD_BOT_TOKEN || "").trim();
    const channelId = String(process.env.DISCORD_CHANNEL_ID || "").trim();

    if (!botToken || !channelId) {
      return res.status(200).json({
        ok: false,
        reason: "THIẾU BIẾN MÔI TRƯỜNG TRÊN VERCEL (hoặc chưa Redeploy)",
        hasBotToken: Boolean(botToken),
        hasChannelId: Boolean(channelId)
      });
    }

    const body = req.method === "POST"
      ? (typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {}))
      : {
          orderCode: "TEST-999",
          buyer: "AdminTest",
          service: "plus",
          rbxName: "TestUser",
          robux: 100,
          price: 26200,
          detail: "Tin nhắn test từ trình duyệt"
        };

    const orderCode = String(body.orderCode || "").trim().slice(0, 40);
    if (!orderCode) {
      return res.status(400).json({ error: "Missing orderCode" });
    }

    const fields = [
      { name: "Mã đơn", value: `\`#${orderCode}\``, inline: true },
      { name: "Khách mua", value: String(body.buyer || "—").slice(0, 100), inline: true },
      { name: "Dịch vụ", value: String(body.service || "—").toUpperCase().slice(0, 40), inline: true },
      { name: "Tài khoản nhận", value: `${String(body.rbxName || "—")}${body.rbxId ? ` (ID: ${String(body.rbxId)})` : ""}`.slice(0, 200), inline: true },
      { name: "Số Robux", value: `**${(Number(body.robux) || 0).toLocaleString("vi-VN")} R$**`, inline: true },
      { name: "Thanh toán", value: `**${(Number(body.price) || 0).toLocaleString("vi-VN")} đ**`, inline: true }
    ];

    if (body.detail) {
      fields.push({ name: "Chi tiết / Gamepass", value: String(body.detail).trim().slice(0, 900), inline: false });
    }

    if (body.giftOnlineInfo && body.giftOnlineInfo.loginUser) {
      fields.push({
        name: "🔐 Thông tin Gift Online",
        value: `• TK: \`${String(body.giftOnlineInfo.loginUser).slice(0, 100)}\`\n• MK: \`${String(body.giftOnlineInfo.loginPass || "").slice(0, 100)}\`\n• 2FA: \`${String(body.giftOnlineInfo.backup2fa || "Không có").slice(0, 100)}\``,
        inline: false
      });
    }

    const discordRes = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${botToken}`
      },
      body: JSON.stringify({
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
              { type: 2, style: 1, label: "⏳ Đang xử lý", custom_id: `ord_status:${orderCode}:processing` },
              { type: 2, style: 3, label: "✅ Hoàn thành", custom_id: `ord_status:${orderCode}:completed` },
              { type: 2, style: 4, label: "❌ Huỷ & Hoàn tiền", custom_id: `ord_status:${orderCode}:cancelled` }
            ]
          }
        ]
      })
    });

    const discordText = await discordRes.text();
    if (!discordRes.ok) {
      return res.status(200).json({
        ok: false,
        reason: "DISCORD TỪ CHỐI GỬI TIN",
        discordStatus: discordRes.status,
        discordMessage: discordText
      });
    }

    return res.status(200).json({ ok: true, message: "ĐÃ GỬI TIN NHẮN THÀNH CÔNG!" });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      reason: "LỖI CODE RUNTIME",
      error: String(err?.message || err)
    });
  }
}
