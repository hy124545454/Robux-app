const rateMap = new Map();
const COOLDOWN_MS = 4000;

const ALLOWED_ORIGINS = [
  "https://khang-hy-robux-app-delta.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:5500"
];

function isAllowedRequest(req) {
  const origin = String(req.headers.origin || "").trim();
  const referer = String(req.headers.referer || "").trim();

  if (!origin && !referer) return true; // Cho phép gọi server-to-server nếu có
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (ALLOWED_ORIGINS.some((base) => referer.startsWith(base))) return true;
  return false;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  if (!isAllowedRequest(req)) {
    return res.status(403).json({ ok: false, error: "Forbidden origin" });
  }

  const token = String(process.env.DISCORD_BOT_TOKEN || "").trim();
  const body = req.body || {};

  // Phân biệt loại thông báo: có threadId là chat CSKH, ngược lại là báo đơn hàng
  const isChat = body.type === "chat" || Boolean(body.threadId);

  const channelId = isChat
    ? String(process.env.DISCORD_CSKH_CHANNEL_ID || process.env.DISCORD_CHANNEL_ID || "").trim()
    : String(process.env.DISCORD_CHANNEL_ID || "").trim();

  if (!token || !channelId) {
    return res.status(500).json({ ok: false, error: "Thiếu biến môi trường Discord" });
  }

  // ===== LUỒNG 1: THÔNG BÁO CHAT CSKH =====
  if (isChat) {
    const cleanThread = String(body.threadId || "").trim();
    const cleanMsg = String(body.message || "").trim();

    if (!cleanThread || !cleanMsg) {
      return res.status(400).json({ ok: false, error: "Thiếu dữ liệu chat" });
    }
    if (cleanMsg.length > 1500) {
      return res.status(400).json({ ok: false, error: "Tin nhắn quá dài" });
    }

    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
      .split(",")[0]
      .trim();
    const rateKey = `${ip}:${cleanThread}`;
    const now = Date.now();
    if (now - (rateMap.get(rateKey) || 0) < COOLDOWN_MS) {
      return res.status(429).json({ ok: false, error: "Gửi quá nhanh, vui lòng chờ vài giây" });
    }
    rateMap.set(rateKey, now);

    try {
      const discordRes = await fetch(
        `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bot ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            embeds: [
              {
                title: `💬 Tin nhắn mới từ ${String(body.senderName || "Khách").slice(0, 80)}`,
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
        }
      );

      if (!discordRes.ok) {
        const errText = await discordRes.text().catch(() => "");
        return res.status(502).json({ ok: false, error: `Discord lỗi ${discordRes.status}: ${errText}` });
      }
      return res.status(200).json({ ok: true });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // ===== LUỒNG 2: THÔNG BÁO ĐƠN HÀNG MỚI =====
  const { orderCode, buyer, service, rbxName, rbxId, robux, price, detail, giftOnlineInfo } = body;

  if (!orderCode || Number(price || 0) <= 0) {
    return res.status(400).json({ ok: false, error: "Dữ liệu đơn hàng không hợp lệ" });
  }

  const fields = [
    { name: "Mã đơn", value: `\`#${String(orderCode)}\``, inline: true },
    { name: "Khách mua", value: String(buyer || "Khách"), inline: true },
    { name: "Gói", value: String(service || "plus").toUpperCase(), inline: true },
    { name: "Acc Roblox nhận", value: `${String(rbxName || "—")}${rbxId ? ` (${rbxId})` : ""}`, inline: false },
    { name: "Số Robux", value: `${Number(robux || 0).toLocaleString("vi-VN")} R$`, inline: true },
    { name: "Thanh toán", value: `${Number(price || 0).toLocaleString("vi-VN")} đ`, inline: true },
    { name: "Chi tiết", value: String(detail || "—").slice(0, 1000), inline: false }
  ];

  if (giftOnlineInfo && giftOnlineInfo.loginUser) {
    fields.push({
      name: "🔐 Thông tin Gift Online",
      value: `TK: \`${giftOnlineInfo.loginUser}\` | MK: \`${giftOnlineInfo.loginPass || ""}\` | 2FA: \`${giftOnlineInfo.backup2fa || ""}\``,
      inline: false
    });
  }

  try {
    const discordRes = await fetch(
      `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bot ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          embeds: [
            {
              title: `🛍️ Đơn Hàng Mới #${String(orderCode)}`,
              color: 0x34d399,
              fields,
              timestamp: new Date().toISOString()
            }
          ]
        })
      }
    );

    if (!discordRes.ok) {
      const errText = await discordRes.text().catch(() => "");
      return res.status(502).json({ ok: false, error: `Discord lỗi ${discordRes.status}: ${errText}` });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
