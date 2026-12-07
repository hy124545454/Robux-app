import crypto from "node:crypto";

export const config = {
  api: {
    bodyParser: false
  }
};

async function getRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

function verifyDiscordSignature(rawBody, signatureHex, timestamp, publicKeyHex) {
  try {
    if (!signatureHex || !timestamp || !publicKeyHex) return false;
    const message = Buffer.concat([Buffer.from(timestamp, "utf8"), rawBody]);
    const signature = Buffer.from(String(signatureHex), "hex");
    const publicKey = crypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        Buffer.from(String(publicKeyHex).trim(), "hex")
      ]),
      format: "der",
      type: "spki"
    });
    return crypto.verify(null, message, publicKey, signature);
  } catch {
    return false;
  }
}

async function sendCompletedNotification(orderCode, rpcData, fallbackEmbed) {
  const webhookUrl = String(process.env.DISCORD_COMPLETED_WEBHOOK_URL || "").trim();
  const completedChannelId = String(process.env.DISCORD_COMPLETED_CHANNEL_ID || "").trim();
  const botToken = String(process.env.DISCORD_BOT_TOKEN || "").trim();

  const buyer = String(rpcData?.buyer || "—");
  const robux = Number(rpcData?.robux || 0);
  const price = Number(rpcData?.price || 0);

  const fieldsList = Array.isArray(fallbackEmbed?.fields) ? fallbackEmbed.fields : [];
  const svcRaw = fieldsList.find(f => f.name === "Dịch vụ")?.value || "ROBUX";
  const svcClean = String(svcRaw).replace(/`/g, "").toUpperCase();
  const rbxRaw = fieldsList.find(f => f.name === "Tài khoản nhận")?.value || "—";

  const embedPayload = {
    embeds: [
      {
        description: [
          `🎀 **Hoàn Thành 1 Đơn Mua Robux**`,
          `✅ Đơn **#${orderCode}** • **${robux.toLocaleString("vi-VN")} R$** (${svcClean})`,
          `• Khách web: \`${buyer}\``,
          `• Nick Roblox: \`${rbxRaw}\``,
          `• Giá trị: **${price.toLocaleString("vi-VN")} đ** • Trạng thái: **Hoàn thành**`
        ].join("\n"),
        color: 0xff69b4,
        footer: {
          text: "Khang Hy Roblox Store"
        },
        timestamp: new Date().toISOString()
      }
    ]
  };

  if (webhookUrl) {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(embedPayload)
    }).catch(() => {});
    return;
  }

  if (!completedChannelId || !botToken) return;

  await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(completedChannelId)}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${botToken}`
    },
    body: JSON.stringify(embedPayload)
  }).catch(() => {});
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawBody = await getRawBody(req);
  const signature = req.headers["x-signature-ed25519"];
  const timestamp = req.headers["x-signature-timestamp"];
  const publicKey = process.env.DISCORD_PUBLIC_KEY;

  if (!verifyDiscordSignature(rawBody, signature, timestamp, publicKey)) {
    return res.status(401).send("Invalid request signature");
  }

  let interaction;
  try {
    interaction = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ error: "Invalid JSON body" });
  }

  if (interaction.type === 1) {
    return res.status(200).json({ type: 1 });
  }

  // =========================================================
  // XỬ LÝ SLASH COMMAND /rep (TRẢ LỜI KHÁCH HÀNG TRÊN WEB)
  // =========================================================
  if (interaction.type === 2 && interaction.data?.name === "rep") {
    const adminDiscordId = String(process.env.DISCORD_ADMIN_USER_ID || "").trim();
    const callerId = String(interaction.member?.user?.id || interaction.user?.id || "").trim();

    if (adminDiscordId && callerId !== adminDiscordId) {
      return res.status(200).json({
        type: 4,
        data: {
          content: "❌ Bạn không có quyền sử dụng lệnh trả lời khách hàng.",
          flags: 64
        }
      });
    }

    const options = Array.isArray(interaction.data.options) ? interaction.data.options : [];
    const threadId = String(options.find(o => o.name === "thread")?.value || "").trim();
    const replyText = String(options.find(o => o.name === "noidung")?.value || "").trim();

    if (!threadId || !replyText) {
      return res.status(200).json({
        type: 4,
        data: {
          content: "⚠️ Thiếu mã phòng (`thread`) hoặc nội dung trả lời (`noidung`).",
          flags: 64
        }
      });
    }

    const supabaseUrl = String(process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co").trim();
    const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!serviceKey) {
      return res.status(200).json({
        type: 4,
        data: {
          content: "❌ Thiếu SUPABASE_SERVICE_ROLE_KEY trên Vercel.",
          flags: 64
        }
      });
    }

    try {
      const nowIso = new Date().toISOString();

      // 1. Lưu tin nhắn của Admin vào bảng support_messages
      const insertRes = await fetch(`${supabaseUrl}/rest/v1/support_messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          thread_id: threadId,
          sender_role: "admin",
          sender_name: "Admin Khang Hy",
          message: replyText
        })
      });

      if (!insertRes.ok) {
        const errTxt = await insertRes.text().catch(() => "");
        return res.status(200).json({
          type: 4,
          data: {
            content: `❌ Lỗi gửi tin nhắn lên web (${insertRes.status}): ${errTxt}`,
            flags: 64
          }
        });
      }

      // 2. Tự động cập nhật trạng thái "Đã xem" (seen_at) cho tin nhắn của khách
      await fetch(
        `${supabaseUrl}/rest/v1/support_messages?thread_id=eq.${encodeURIComponent(threadId)}&sender_role=eq.user&seen_at=is.null`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            Prefer: "return=minimal"
          },
          body: JSON.stringify({ seen_at: nowIso })
        }
      ).catch(() => {});

      return res.status(200).json({
        type: 4,
        data: {
          content: `✅ Đã gửi tới phòng \`${threadId}\`:\n> ${replyText}`
        }
      });
    } catch (err) {
      return res.status(200).json({
        type: 4,
        data: {
          content: `❌ Lỗi kết nối: ${err.message || "Unknown error"}`,
          flags: 64
        }
      });
    }
  }

  // =========================================================
  // XỬ LÝ NÚT BẤM DUYỆT ĐƠN HÀNG (GIỮ NGUYÊN)
  // =========================================================
  if (interaction.type === 3) {
    const customId = String(interaction.data?.custom_id || "");
    const parts = customId.split(":");
    if (parts[0] !== "ord_status" || parts.length < 3) {
      return res.status(200).json({
        type: 4,
        data: { content: "⚠️ Nút không hợp lệ.", flags: 64 }
      });
    }

    const orderCode = parts[1];
    const actionKey = parts[2];
    const statusMap = {
      processing: { label: "Đang xử lý", color: 0xfbbf24, icon: "⏳" },
      completed: { label: "Hoàn thành", color: 0x34d399, icon: "✅" },
      cancelled: { label: "Đã huỷ", color: 0xfb7185, icon: "❌" }
    };
    const chosen = statusMap[actionKey];
    if (!chosen) {
      return res.status(200).json({
        type: 4,
        data: { content: "⚠️ Trạng thái không hỗ trợ.", flags: 64 }
      });
    }

    const supabaseUrl = String(process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co").trim();
    const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!serviceKey) {
      return res.status(200).json({
        type: 4,
        data: { content: "❌ Thiếu SUPABASE_SERVICE_ROLE_KEY trên Vercel.", flags: 64 }
      });
    }

    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/admin_update_order_status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      },
      body: JSON.stringify({
        p_order_code: orderCode,
        p_new_status: chosen.label
      })
    });

    const rpcData = await rpcRes.json().catch(() => ({}));
    if (!rpcRes.ok || !rpcData?.ok) {
      return res.status(200).json({
        type: 4,
        data: {
          content: `❌ Lỗi cập nhật đơn **#${orderCode}**: ${rpcData?.error || "Không thể kết nối Supabase"}`,
          flags: 64
        }
      });
    }

    const oldEmbed = interaction.message?.embeds?.[0] || {};
    if (actionKey === "completed") {
      await sendCompletedNotification(orderCode, rpcData, oldEmbed);
    }

    const adminName = interaction.member?.user?.username || interaction.user?.username || "Admin";
    const updatedEmbed = {
      ...oldEmbed,
      title: `Đơn hàng #${orderCode} • ${chosen.icon} ${chosen.label}`,
      color: chosen.color,
      footer: {
        text: `Cập nhật bởi ${adminName} • ${chosen.label}`
      },
      timestamp: new Date().toISOString()
    };

    return res.status(200).json({
      type: 7,
      data: {
        content: `🎀 **ĐƠN HÀNG #${orderCode}** → **${chosen.icon} ${chosen.label.toUpperCase()}**${chosen.label === "Đã huỷ" ? " *(Đã tự động hoàn tiền cho khách)*" : ""}`,
        embeds: [updatedEmbed],
        components: interaction.message?.components || []
      }
    });
  }

  return res.status(200).json({ type: 1 });
}
