export default async function handler(req, res) {
  // Nếu mở trực tiếp trên trình duyệt (GET mà không có tham số giao dịch) -> báo trạng thái hoạt động
  const query = req.query || {};
  const hasGetPayload =
    query.transferAmount || query.amount || query.content || query.description;

  if (req.method === "GET" && !hasGetPayload) {
    return res.status(200).json({
      ok: true,
      status: "bank-webhook is active",
      accepts: ["POST", "GET"]
    });
  }

  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const body = req.method === "POST" ? req.body || {} : query;

  const expectedKey = String(
    process.env.SEPAY_WEBHOOK_KEY || process.env.BANK_WEBHOOK_KEY || ""
  ).trim();
  if (expectedKey) {
    const authHeader = String(req.headers.authorization || "");
    const apiKeyHeader = String(req.headers["x-api-key"] || "");
    const token =
      authHeader.replace(/^(Bearer|Apikey)\s+/i, "").trim() ||
      apiKeyHeader.trim() ||
      String(query.token || query.apikey || "").trim();

    if (token !== expectedKey) {
      return res.status(401).json({ ok: false, error: "Unauthorized webhook" });
    }
  }

  const supabaseUrl = String(
    process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co"
  ).trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!serviceKey) {
    return res
      .status(500)
      .json({ ok: false, error: "Missing SUPABASE_SERVICE_ROLE_KEY" });
  }

  if (body.transferType && String(body.transferType).toLowerCase() !== "in") {
    return res.status(200).json({ ok: true, ignored: "not_incoming" });
  }

  const amount = Math.floor(Number(body.transferAmount ?? body.amount ?? 0));
  const content = String(body.content ?? body.description ?? "").trim();
  const rawTxId = body.id ?? body.referenceCode ?? body.code;
  const txRef = rawTxId ? String(rawTxId).trim() : `tx_${Date.now()}_${amount}`;

  if (amount < 1000) {
    return res
      .status(200)
      .json({ ok: false, reason: "amount_too_small", amount });
  }

  // Tách username từ nội dung CK dạng "NAP <username>"
  const napMatch = content.match(/\bNAP[\s._:-]*([a-zA-Z0-9_.-]{3,30})\b/i);
  let username = (napMatch?.[1] || "").trim();

  if (!username) {
    const stopWords = new Set([
      "NAP",
      "CHUYEN",
      "TIEN",
      "MB",
      "VCB",
      "TCB",
      "ACB",
      "IBFT",
      "FT",
      "QR"
    ]);
    const tokens = content.match(/[a-zA-Z0-9_]{4,30}/g) || [];
    username =
      tokens.find(t => !stopWords.has(t.toUpperCase()) && /[a-zA-Z]/.test(t)) ||
      "";
  }

  if (!username || username.toUpperCase() === "KHACH") {
    return res.status(200).json({
      ok: false,
      reason: "username_not_found_or_guest",
      content
    });
  }

  try {
    const rpcRes = await fetch(
      `${supabaseUrl}/rest/v1/rpc/process_bank_topup`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`
        },
        body: JSON.stringify({
          p_username: username,
          p_amount: amount,
          p_tx_ref: txRef,
          p_detail: `SePay #${txRef} • ${content.slice(0, 80)}`
        })
      }
    );

    const data = await rpcRes.json().catch(() => ({}));
    if (!rpcRes.ok) {
      return res.status(500).json({
        ok: false,
        reason: "rpc_error",
        status: rpcRes.status,
        detail: data
      });
    }

    return res.status(200).json({
      ok: true,
      username,
      amount,
      txRef,
      result: data
    });
  } catch (err) {
    return res
      .status(500)
      .json({ ok: false, error: "RPC failed", message: err.message });
  }
}
