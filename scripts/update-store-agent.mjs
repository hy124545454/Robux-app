const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_KEY) {
  console.error("Thiếu SUPABASE_SERVICE_ROLE_KEY trong GitHub Secrets!");
  process.exit(1);
}

async function runAgent() {
  // 1. Lấy cấu hình hiện tại từ Supabase
  const getRes = await fetch(`${SUPABASE_URL}/rest/v1/store_config?id=eq.1&select=*`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`
    }
  });
  const rows = await getRes.json();
  const current = rows?.[0] || {
    stock_public: 8364,
    max_instant: 3718,
    rate_factor: 7.9,
    price_per_robux: 262,
    min_order: 10
  };

  // 2. Lấy số liệu mới từ biến môi trường (khi bạn bấm chạy tay) hoặc nguồn ngoài nếu có
  const stockPublic = process.env.INPUT_STOCK ? Number(process.env.INPUT_STOCK) : current.stock_public;
  const maxInstant = process.env.INPUT_MAX ? Number(process.env.INPUT_MAX) : Math.min(current.max_instant, stockPublic);
  const rateFactor = process.env.INPUT_RATE ? Number(process.env.INPUT_RATE) : current.rate_factor;
  const pricePerRobux = process.env.INPUT_PRICE
    ? Number(process.env.INPUT_PRICE)
    : Math.round((1000 / rateFactor) * 2.07);

  // 3. Ghi đè lên Supabase
  const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/store_config?id=eq.1`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      Prefer: "return=representation"
    },
    body: JSON.stringify({
      stock_public: stockPublic,
      max_instant: maxInstant,
      rate_factor: rateFactor,
      price_per_robux: pricePerRobux,
      updated_at: new Date().toISOString()
    })
  });

  if (!patchRes.ok) {
    console.error("Lỗi cập nhật Supabase:", await patchRes.text());
    process.exit(1);
  }

  console.log("Agent đã cập nhật thành công:", await patchRes.json());
}

runAgent();
