const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK_URL;

if (!SERVICE_KEY) {
  console.error("Thiếu SUPABASE_SERVICE_ROLE_KEY trong GitHub Secrets!");
  process.exit(1);
}

async function sendDiscordReport(orders) {
  if (!DISCORD_WEBHOOK || !orders.length) return;

  const fields = orders.slice(0, 15).map((o) => {
    const code = o.order_code || `KH-${String(o.id).slice(-6)}`;
    return {
      name: `✅ Đơn #${code} • ${Number(o.robux).toLocaleString("vi-VN")} R$ (${String(o.service || "plus").toUpperCase()})`,
      value:
        `• **Khách web:** \`${o.buyer}\`\n` +
        `• **Nick Roblox:** \`${o.rbx_name}\` (ID: \`${o.rbx_id || "N/A"}\`)\n` +
        `• **Thanh toán:** **${Number(o.price).toLocaleString("vi-VN")} đ** • Trạng thái: **Hoàn thành**`,
      inline: false
    };
  });

  const payload = {
    username: "Khang Hy Robux Agent",
    embeds: [
      {
        title: `🎀 Đã Duyệt Tự Động ${orders.length} Đơn Hàng Mới`,
        color: 16738740,
        fields,
        footer: { text: "Hệ thống tự động Khang Hy Roblox" },
        timestamp: new Date().toISOString()
      }
    ]
  };

  const res = await fetch(DISCORD_WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    console.error("Lỗi gửi Discord Webhook:", await res.text());
  }
}

async function runFulfillAgent() {
  // 1. Lấy tất cả đơn đang ở trạng thái "Đang xử lý"
  const getRes = await fetch(
    `${SUPABASE_URL}/rest/v1/orders?status=eq.${encodeURIComponent("Đang xử lý")}&order=id.asc&select=*`,
    {
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`
      }
    }
  );

  if (!getRes.ok) {
    console.error("Lỗi đọc bảng orders:", await getRes.text());
    process.exit(1);
  }

  const pendingOrders = await getRes.json();
  if (!Array.isArray(pendingOrders) || pendingOrders.length === 0) {
    console.log("Không có đơn hàng nào đang chờ xử lý.");
    return;
  }

  // 2. Đổi trạng thái các đơn này sang "Hoàn thành"
  const ids = pendingOrders.map((o) => o.id).join(",");
  const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/orders?id=in.(${ids})`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      Prefer: "return=representation"
    },
    body: JSON.stringify({ status: "Hoàn thành" })
  });

  if (!patchRes.ok) {
    console.error("Lỗi cập nhật trạng thái đơn:", await patchRes.text());
    process.exit(1);
  }

  const updatedOrders = await patchRes.json();
  console.log(`Đã duyệt hoàn thành ${updatedOrders.length} đơn hàng.`);

  // 3. Bắn thông báo chi tiết về Discord
  await sendDiscordReport(updatedOrders);
}

runFulfillAgent();
