const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK_URL;
const RAW_CODES = process.env.INPUT_TOPUP_CODES || "";

if (!SERVICE_KEY) {
  console.error("Thiếu SUPABASE_SERVICE_ROLE_KEY trong GitHub Secrets!");
  process.exit(1);
}

async function notifyDiscord(topups) {
  if (!DISCORD_WEBHOOK || !topups.length) return;

  const fields = topups.map((t) => ({
    name: `💳 Nạp Tiền Hoàn Thành • +${Number(t.amount).toLocaleString("vi-VN")} đ`,
    value:
      `• **Tài khoản:** \`${t.username}\`\n` +
      `• **Mã / Nội dung:** \`${t.topup_code || t.detail || t.id}\`\n` +
      `• **Trạng thái:** **Thành công**`,
    inline: false
  }));

  await fetch(DISCORD_WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Khang Hy Topup Agent",
      embeds: [
        {
          title: `✅ Đã Xác Nhận ${topups.length} Đơn Nạp Tiền`,
          color: 3447003,
          fields,
          timestamp: new Date().toISOString()
        }
      ]
    })
  });
}

async function run() {
  const codes = RAW_CODES
    .split(/[\s,]+/)
    .map((s) => s.replace(/^#/, "").trim())
    .filter(Boolean);

  if (!codes.length) {
    console.log("Bạn chưa dán mã đơn nạp nào cần duyệt.");
    return;
  }

  const approved = [];

  for (const code of codes) {
    // Tìm đơn nạp theo topup_code, detail hoặc id
    const searchUrl = /^\d+$/.test(code)
      ? `${SUPABASE_URL}/rest/v1/topups?or=(id.eq.${code},topup_code.ilike.*${encodeURIComponent(code)}*,detail.ilike.*${encodeURIComponent(code)}*)&select=*`
      : `${SUPABASE_URL}/rest/v1/topups?or=(topup_code.ilike.*${encodeURIComponent(code)}*,detail.ilike.*${encodeURIComponent(code)}*)&select=*`;

    const findRes = await fetch(searchUrl, {
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`
      }
    });

    const rows = await findRes.json();
    const target = Array.isArray(rows) ? rows[0] : null;

    if (!target) {
      console.log(`Không tìm thấy đơn nạp khớp mã: ${code}`);
      continue;
    }

    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/topups?id=eq.${target.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        Prefer: "return=representation"
      },
      body: JSON.stringify({ status: "Thành công" })
    });

    if (patchRes.ok) {
      const updated = await patchRes.json();
      if (updated?.[0]) approved.push(updated[0]);
      console.log(`Đã cập nhật đơn nạp id=${target.id} (${code}) -> Thành công`);
    }
  }

  await notifyDiscord(approved);
}

run();
