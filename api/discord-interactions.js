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
    const signature = Buffer.from(signatureHex, "hex");
    const publicKey = crypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        Buffer.from(publicKeyHex, "hex")
      ]),
      format: "der",
      type: "spki"
    });
    return crypto.verify(null, message, publicKey, signature);
  } catch {
    return false;
  }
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

  const interaction = JSON.parse(rawBody.toString("utf8"));

  // Discord PING xác minh endpoint
  if (interaction.type === 1) {
    return res.status(200).json({ type: 1 });
  }

  // Bấm nút cập nhật trạng thái đơn hàng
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

    const supabaseUrl = process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co";
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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
    const updatedEmbed = {
      ...oldEmbed,
      title: `Đơn hàng #${orderCode} • ${chosen.icon} ${chosen.label}`,
      color: chosen.color,
      footer: {
        text: `Cập nhật bởi ${interaction.member?.user?.username || interaction.user?.username || "Admin"} • ${chosen.label}`
      },
      timestamp: new Date().toISOString()
    };

    // Cập nhật lại chính tin nhắn Embed đó trên Discord (type: 7)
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
