const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_KEY) {
  console.error("Thiếu SUPABASE_SERVICE_ROLE_KEY trong GitHub Secrets!");
  process.exit(1);
}

async function runAgent() {
  // 1. Lấy dữ liệu hiện tại từ Supabase làm gốc (nếu bạn chỉ nhập 1 trong 2 ô thì ô kia tự giữ số cũ)
  const getRes = await fetch(`${SUPABASE_URL}/rest/v1/store_config?id=eq.1&select=*`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`
    }
  });

  if (!getRes.ok) {
    console.error("Lỗi đọc store_config:", await getRes.text());
    process.exit(1);
  }

  const rows = await getRes.json();
  const current = rows?.[0] || {
    stock_public: 8364,
    max_instant: 3718,
    rate_factor: 7.9,
    price_per_robux: 262
  };

  // 2. Lấy 2 thông số bạn nhập
  const stockPublic = process.env.INPUT_STOCK?.trim()
    ? Number(process.env.INPUT_STOCK)
    : Number(current.stock_public);

  const rateFactor = process.env.INPUT_RATE?.trim()
    ? Number(process.env.INPUT_RATE)
    : Number(current.rate_factor);

  // 3. Agent tự tính toán các thông số phụ:
  // - Đơn giá VNĐ / 1 R$ quy đổi tự động theo rate (mức chuẩn: rate 7.9 -> ~262đ/R$)
  const pricePerRobux = Math.round((1000 / rateFactor) * 2.07);
  // - Giới hạn tối đa mỗi đơn tự động lấy bằng ~45% tổng kho (và không bao giờ vượt quá tổng kho)
  const maxInstant = Math.min(stockPublic, Math.max(10, Math.round(stockPublic * 0.45)));

  // 4. Ghi đè lên Supabase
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
