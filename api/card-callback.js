import crypto from "crypto";

export const config = {
  runtime: "nodejs"
};

export default async function handler(req, res) {
  // Hỗ trợ cả GET (theo cấu hình ảnh) lẫn POST
  const data = req.method === "POST" ? (req.body || {}) : (req.query || {});

  const partnerKey = String(process.env.CARD_PARTNER_KEY || "").trim();
  const supabaseUrl = String(
    process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co"
  ).trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!partnerKey || !serviceKey) {
    return res.status(500).json({ ok: false, error: "Thiếu cấu hình env trên Vercel" });
  }

  const status = Number(data.status || 0);
  const requestId = String(data.request_id || "").trim();
  const callbackSign = String(data.callback_sign || "").trim();
  const receivedAmount = Number(data.amount || data.value || 0);

  // Xác thực chữ ký từ cổng gạch thẻ: md5(partner_key + code + serial)
  if (partnerKey && data.code && data.serial && callbackSign) {
    const expectedSign = crypto
      .createHash("md5")
      .update(`${partnerKey}${data.code}${data.serial}`)
      .digest("hex");
    if (expectedSign !== callbackSign) {
      return res.status(403).json({ ok: false, error: "Sai chữ ký callback_sign" });
    }
  }

  try {
    // Tìm bản ghi nạp thẻ theo requestId trong bảng topups
    const findRes = await fetch(
      `${supabaseUrl}/rest/v1/topups?detail=ilike.*${encodeURIComponent(requestId)}*&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`
        }
      }
    );
    const rows = await findRes.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;

    if (!row) {
      return res.status(200).json({ ok: true, message: "Không tìm thấy request_id tương ứng" });
    }

    // Tránh cộng trùng nếu callback gọi lại nhiều lần
    if (row.status === "Thành công") {
      return res.status(200).json({ ok: true, message: "Đơn này đã cộng tiền trước đó" });
    }

    if (status === 1) {
      const creditAmount = receivedAmount > 0 ? Math.floor(receivedAmount) : Math.floor(Number(row.amount || 0));

      // Cập nhật trạng thái nạp thành Thành công
      await fetch(`${supabaseUrl}/rest/v1/topups?id=eq.${row.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          amount: creditAmount,
          status: "Thành công"
        })
      });

      // Cộng số dư cho user trên bảng users
      const uRes = await fetch(
        `${supabaseUrl}/rest/v1/users?username=ilike.${encodeURIComponent(row.username)}&limit=1`,
        {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`
          }
        }
      );
      const uRows = await uRes.json().catch(() => []);
      const uRow = Array.isArray(uRows) ? uRows[0] : null;

      if (uRow) {
        const newBal = Math.max(0, Number(uRow.balance || 0)) + creditAmount;
        await fetch(`${supabaseUrl}/rest/v1/users?id=eq.${uRow.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            Prefer: "return=minimal"
          },
          body: JSON.stringify({ balance: newBal })
        });
      }

      return res.status(200).json({ ok: true, message: "Đã cộng tiền thành công" });
    } else {
      // Thẻ lỗi / sai mệnh giá
      await fetch(`${supabaseUrl}/rest/v1/topups?id=eq.${row.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          status: data.message || "Thẻ thất bại"
        })
      });

      return res.status(200).json({ ok: true, message: "Đã cập nhật trạng thái thẻ thất bại" });
    }
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Lỗi xử lý callback" });
  }
}
