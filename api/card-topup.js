import crypto from "crypto";

export const config = {
  runtime: "nodejs"
};

// Mức thực nhận sau chiết khấu (VD: 0.80 = nhận 80% giá trị thẻ)
const CARD_RATES = {
  VIETTEL: 0.80,
  MOBIFONE: 0.78,
  VINAPHONE: 0.79,
  ZING: 0.82,
  GARENA: 0.80
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const { username, telco, amount, serial, code } = req.body || {};
  const cleanUser = String(username || "").trim();
  const cleanTelco = String(telco || "").trim().toUpperCase();
  const cleanAmount = Number(amount || 0);
  const cleanSerial = String(serial || "").trim();
  const cleanCode = String(code || "").trim();

  if (!cleanUser || !cleanTelco || !cleanAmount || !cleanSerial || !cleanCode) {
    return res.status(400).json({ ok: false, error: "Vui lòng nhập đầy đủ thông tin thẻ!" });
  }

  const partnerId = String(process.env.CARD_PARTNER_ID || "").trim();
  const partnerKey = String(process.env.CARD_PARTNER_KEY || "").trim();
  const cardGatewayUrl = String(
    process.env.CARD_GATEWAY_URL || "https://thesieure.com/chargingws/v2"
  ).trim();
  const supabaseUrl = String(
    process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co"
  ).trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!partnerId || !partnerKey || !serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Hệ thống chưa cấu hình biến môi trường gạch thẻ (CARD_PARTNER_ID / CARD_PARTNER_KEY)."
    });
  }

  try {
    const requestId = `CARD_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
    // Chuẩn chữ ký MD5 phổ biến của các cổng gạch thẻ TSR/Doithe1s: md5(partner_key + code + serial)
    const sign = crypto
      .createHash("md5")
      .update(`${partnerKey}${cleanCode}${cleanSerial}`)
      .digest("hex");

    const rate = CARD_RATES[cleanTelco] || 0.78;
    const expectedReceive = Math.floor(cleanAmount * rate);

    // 1. Gửi thẻ sang cổng gạch thẻ
    const gwRes = await fetch(cardGatewayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        telco: cleanTelco,
        code: cleanCode,
        serial: cleanSerial,
        amount: cleanAmount,
        request_id: requestId,
        partner_id: partnerId,
        sign,
        command: "charging"
      })
    });

    const gwData = await gwRes.json().catch(() => ({}));

    // Status 99 = Thẻ chờ xử lý, Status 1 = Thành công ngay
    if (gwData.status !== 99 && gwData.status !== 1) {
      return res.status(400).json({
        ok: false,
        error: gwData.message || "Thẻ không hợp lệ hoặc đã được sử dụng!"
      });
    }

    // 2. Lưu lịch sử giao dịch vào bảng topups (hoặc bảng card_requests trên Supabase)
    await fetch(`${supabaseUrl}/rest/v1/topups`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        username: cleanUser,
        amount: expectedReceive,
        status: gwData.status === 1 ? "Thành công" : "Đang xử lý",
        detail: `Thẻ ${cleanTelco} ${cleanAmount.toLocaleString("vi-VN")}đ • Seri: ${cleanSerial} (${requestId})`
      })
    }).catch(() => {});

    return res.status(200).json({
      ok: true,
      requestId,
      expectedReceive,
      message: "Đã gửi thẻ lên hệ thống! Tiền sẽ tự động cộng sau 5–15 giây nếu thẻ đúng."
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Lỗi kết nối cổng gạch thẻ."
    });
  }
}
