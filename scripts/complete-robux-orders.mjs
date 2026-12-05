const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK_URL;
const RAW_CODES = process.env.INPUT_ORDER_CODES || "";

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
        `• **Giá trị:** **${Number(o.price).toLocaleString("vi-VN")} đ** • Trạng thái: **Hoàn thành**`,
      inline: false
    };
  });

  const res = await fetch(DISCORD_WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Khang Hy Robux Agent",
      embeds: [
        {
          title: `🎀 Hoàn Thành ${orders.length} Đơn Mua Robux`,
          color: 16738740,
          fields,
          footer: { text: "Khang Hy Roblox Store" },
          timestamp: new Date().toISOString()
        }
      ]
    })
  });

  if (!res.ok) {
    console.error("Lỗi gửi Discord Webhook:", await res.text());
  }
}

async function run() {
  const codes = RAW_CODES
    .split(/[\s,]+/)
    .map((s) => s.replace(/^#/, "").trim())
    .filter(Boolean);

  if (!codes.length) {
    console.log("Bạn chưa dán mã đơn Robux nào.");
    return;
  }

  const completed = [];

  for (const raw of codes) {
    // Chuẩn hóa nếu bạn chỉ gõ 6 số cuối (VD: 492815 -> KH-492815)
    const normalizedCode = /^KH-/i.test(raw) ? raw.toUpperCase() : `KH-${raw}`;

    const findRes = await fetch(
      `${SUPABASE_URL}/rest/v1/orders?order_code=ilike.${encodeURIComponent(normalizedCode)}&select=*`,
      {
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`
        }
      }
    );

    if (!findRes.ok) {
      console.error(`Lỗi truy vấn mã ${normalizedCode}:`, await findRes.text());
      continue;
    }

    const rows = await findRes.json();
    const target = Array.isArray(rows) ? rows[0] : null;

    if (!target) {
      console.log(`Không tìm thấy đơn Robux có mã: ${normalizedCode}`);
      continue;
    }

    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${target.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        Prefer: "return=representation"
      },
      body: JSON.stringify({ status: "Hoàn thành" })
    });

    if (patchRes.ok) {
      const updated = await patchRes.json();
      if (updated?.[0]) completed.push(updated[0]);
      console.log(`Đã cập nhật đơn #${target.order_code} (${target.rbx_name}) -> Hoàn thành`);
    } else {
      console.error(`Lỗi cập nhật đơn #${target.order_code}:`, await patchRes.text());
    }
  }

  await sendDiscordReport(completed);
}

run();
