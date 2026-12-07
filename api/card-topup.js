import crypto from "crypto";

export const config = {
  runtime: "nodejs"
};

const DEFAULT_CARD_RATES = {
  VIETTEL: 0.8,
  MOBIFONE: 0.78,
  VINAPHONE: 0.79,
  ZING: 0.82,
  GARENA: 0.8
};

function getCardRates() {
  const raw = String(process.env.CARD_RATES_JSON || "").trim();
  if (!raw) return DEFAULT_CARD_RATES;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed ? parsed : DEFAULT_CARD_RATES;
  } catch {
    return DEFAULT_CARD_RATES;
  }
}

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
    return res
      .status(400)
      .json({ ok: false, error: "Vui lòng nhập đầy đủ thông tin thẻ!" });
  }

  const partnerId = String(process.env.CARD_PARTNER_ID || "").trim();
  const partnerKey = String(process.env.CARD_PARTNER_KEY || "").trim();
  const cardGatewayUrl = String(process.env.CARD_GATEWAY_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const supabaseUrl = String(process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!partnerId || !partnerKey || !cardGatewayUrl || !supabaseUrl || !serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Thiếu biến môi trường cấu hình gạch thẻ hoặc Supabase trên Vercel."
    });
  }

  try {
    const requestId = `CARD_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
    const sign = crypto
      .createHash("md5")
      .update(`${partnerKey}${cleanCode}${cleanSerial}`)
      .digest("hex");

    const cardRates = getCardRates();
    const rate = Number(cardRates[cleanTelco] ?? 0.78);
    const expectedReceive = Math.floor(cleanAmount * rate);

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

    if (gwData.status !== 99 && gwData.status !== 1) {
      return res.status(400).json({
        ok: false,
        error: gwData.message || "Thẻ không hợp lệ hoặc đã được sử dụng!"
      });
    }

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
      message:
        "Đã gửi thẻ lên hệ thống! Tiền sẽ tự động cộng sau 5–15 giây nếu thẻ đúng."
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Lỗi kết nối cổng gạch thẻ."
    });
  }
}
