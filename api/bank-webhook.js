export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const expectedKey = process.env.SEPAY_WEBHOOK_KEY || process.env.BANK_WEBHOOK_KEY;
  if (expectedKey) {
    const authHeader = String(req.headers.authorization || "");
    const apiKeyHeader = String(req.headers["x-api-key"] || "");
    const token = authHeader.replace(/^Bearer\s+/i, "").replace(/^Apikey\s+/i, "").trim() || apiKeyHeader.trim();
    if (token !== expectedKey) {
      return res.status(401).json({ error: "Unauthorized webhook" });
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceKey) {
    return res.status(500).json({ error: "Missing SUPABASE_SERVICE_ROLE_KEY" });
  }

  const body = req.body || {};

  // SePay: chỉ xử lý giao dịch tiền vào
  if (body.transferType && String(body.transferType).toLowerCase() !== "in") {
    return res.status(200).json({ ok: true, ignored: "not_incoming" });
  }

  const amount = Math.floor(Number(body.transferAmount ?? body.amount ?? 0));
  const content = String(body.content ?? body.description ?? "");
  const txRef = String(body.id ?? body.referenceCode ?? `${Date.now()}_${amount}`);

  if (amount < 1000) {
    return res.status(200).json({ ok: false, reason: "amount_too_small" });
  }

  // Tách username từ nội dung CK dạng "NAP <username>" hoặc "<username>"
  const napMatch = content.match(/\bNAP[\s._-]*([a-zA-Z0-9_]{4,30})\b/i);
  const fallbackMatch = content.match(/\b([a-zA-Z][a-zA-Z0-9_]{3,29})\b/);
  const username = (napMatch?.[1] || fallbackMatch?.[1] || "").trim();

  if (!username) {
    return res.status(200).json({ ok: false, reason: "username_not_found", content });
  }

  try {
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/process_bank_topup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": serviceKey,
        "Authorization": `Bearer ${serviceKey}`
      },
      body: JSON.stringify({
        p_username: username,
        p_amount: amount,
        p_tx_ref: txRef,
        p_detail: `SePay #${txRef} • ${content.slice(0, 80)}`
      })
    });

    const data = await rpcRes.json().catch(() => ({}));
    return res.status(rpcRes.ok ? 200 : 500).json(data);
  } catch (err) {
    return res.status(500).json({ error: "RPC failed" });
  }
}
