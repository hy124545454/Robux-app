export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // 1. Kiểm tra khóa bảo mật Webhook (chống người lạ giả mạo tin nhắn ngân hàng)
  const expectedSecret = process.env.WEBHOOK_SECRET;
  const authHeader = req.headers["authorization"] || "";
  const tokenFromHeader = authHeader.replace(/^Apikey\s+/i, "").trim();
  const tokenFromQuery = req.query?.secret || "";

  if (expectedSecret && tokenFromHeader !== expectedSecret && tokenFromQuery !== expectedSecret) {
    return res.status(401).json({ error: "Unauthorized webhook" });
  }

  try {
    const body = req.body || {};

    // SePay gửi transferType === "in" khi tiền vào tài khoản
    if (body.transferType && body.transferType !== "in") {
      return res.status(200).json({ ok: true, ignored: "outgoing_transfer" });
    }

    const amount = Number(body.transferAmount || body.amount || 0);
    const content = String(body.content || body.description || "");
    const txId = String(body.id || body.referenceCode || `${Date.now()}_${amount}`);

    // Bóc tách cú pháp "NAP <username>" trong nội dung chuyển khoản
    const match = content.match(/NAP\s+([a-zA-Z0-9_.-]{3,32})/i);
    if (!match) {
      return res.status(200).json({ ok: true, ignored: "no_nap_syntax", content });
    }

    const username = match[1];
    const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
    const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!SERVICE_KEY) {
      return res.status(500).json({ error: "Missing SUPABASE_SERVICE_ROLE_KEY on Vercel" });
    }

    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/process_bank_topup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`
      },
      body: JSON.stringify({
        p_tx_id: `sepay_${txId}`,
        p_username: username,
        p_amount: amount,
        p_memo: content.slice(0, 120)
      })
    });

    const result = await rpcRes.json();
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
