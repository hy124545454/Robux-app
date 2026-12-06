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

async function sendCompletedNotificationToChannel(orderCode, rpcData, fallbackEmbed) {
  const completedChannelId = String(process.env.DISCORD_COMPLETED_CHANNEL_ID || "").trim();
  const botToken = String(process.env.DISCORD_BOT_TOKEN || "").trim();
  if (!completedChannelId || !botToken) return;

  const buyer = rpcData?.buyer || "—";
  const robux = Number(rpcData?.robux || 0);
  const price = Number(rpcData?.price || 0);

  const fields = [
    { name: "Mã đơn", value: `\`#${orderCode}\``, inline: true },
    { name: "Khách mua", value: String(buyer), inline: true },
    { name: "Số Robux", value: `**${robux.toLocaleString("vi-VN")} R$**`, inline: true }
  ];

  if (price > 0) {
    fields.push({ name: "Giá trị đơn", value: `**${price.toLocaleString("vi-VN")} đ**`, inline: true });
  }

  if (Array.isArray(fallbackEmbed?.fields)) {
    const rbxField = fallbackEmbed.fields.find(f => f.name === "Tài khoản nhận");
    const svcField = fallbackEmbed.fields.find(f => f.name === "Dịch vụ");
    if (svcField?.value) fields.push({ name: "Dịch vụ", value: svcField.value, inline: true });
    if (rbxField?.value) fields.push({ name: "Tài khoản nhận", value: rbxField.value, inline: true });
  }

  await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(completedChannelId)}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${botToken}`
    },
    body: JSON.stringify({
      content: `✅ **ĐƠN HÀNG #${orderCode} ĐÃ HOÀN THÀNH!**`,
      embeds: [
        {
          title: `Hoàn thành đơn #${orderCode}`,
          description: `Đơn của **${buyer}** (**${robux.toLocaleString("vi-VN")} R$**) đã được xử lý hoàn tất.`,
          color: 0x34d399,
          fields,
          timestamp: new Date().toISOString()
        }
      ]
    })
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

  // Discord PING xác minh endpoint
  if (interaction.type === 1) {
    return res.status(200).json({ type: 1 });
  }

  // Bấm nút tương tác cập nhật trạng thái đơn hàng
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
      await sendCompletedNotificationToChannel(orderCode, rpcData, oldEmbed);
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
