export const config = {
  runtime: "nodejs"
};

function extractNumber(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  const containers = [obj, obj.data, obj.result, obj.payload].filter(Boolean);

  for (const box of containers) {
    for (const key of keys) {
      if (box[key] !== undefined && box[key] !== null && box[key] !== "") {
        const num = Number(String(box[key]).replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(num)) return num;
      }
    }
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const lunarToken = String(process.env.LUNAR_API_TOKEN || "").trim();
  const lunarEndpoint = String(
    process.env.LUNAR_STOCK_ENDPOINT || "https://lunarblx.com/api/stock"
  ).trim();
  const supabaseUrl = String(
    process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co"
  ).trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!lunarToken) {
    return res.status(500).json({ error: "Thiếu biến môi trường LUNAR_API_TOKEN trên Vercel." });
  }
  if (!serviceKey) {
    return res.status(500).json({ error: "Thiếu biến môi trường SUPABASE_SERVICE_ROLE_KEY trên Vercel." });
  }

  try {
    const upstreamRes = await fetch(lunarEndpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; KhangHyStockSync/1.0)",
        "x-api-key": lunarToken,
        Authorization: `Bearer ${lunarToken}`
      }
    });

    const rawText = await upstreamRes.text();
    let upstreamJson = {};
    try {
      upstreamJson = JSON.parse(rawText);
    } catch {
      upstreamJson = { raw: rawText.slice(0, 300) };
    }

    if (!upstreamRes.ok) {
      return res.status(upstreamRes.status).json({
        ok: false,
        error: `Lỗi khi gọi endpoint stock (${upstreamRes.status})`,
        detail: upstreamJson
      });
    }

    const parsedStock = extractNumber(upstreamJson, [
      "stock",
      "stock_public",
      "robux_stock",
      "available_robux",
      "availableStock",
      "balance",
      "robux"
    ]);

    const parsedRate = extractNumber(upstreamJson, [
      "rate",
      "rate_factor",
      "price_rate",
      "multiplier",
      "ratio"
    ]);

    if (parsedStock === null && parsedRate === null) {
      return res.status(422).json({
        ok: false,
        error: "Không tìm thấy trường stock hoặc rate hợp lệ trong dữ liệu trả về.",
        received: upstreamJson
      });
    }

    const patchPayload = {
      updated_at: new Date().toISOString()
    };
    if (parsedStock !== null) {
      patchPayload.stock_public = Math.max(0, Math.round(parsedStock));
    }
    if (parsedRate !== null && parsedRate > 0) {
      patchPayload.rate_factor = parsedRate;
    }

    // Cập nhật hàng cấu hình đang hoạt động trong store_config (ưu tiên id = 1 hoặc bản ghi đầu tiên)
    const patchRes = await fetch(`${supabaseUrl}/rest/v1/store_config?id=eq.1`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: "return=representation"
      },
      body: JSON.stringify(patchPayload)
    });

    const updatedRows = await patchRes.json().catch(() => []);
    if (!patchRes.ok) {
      return res.status(500).json({
        ok: false,
        error: "Cập nhật store_config trên Supabase thất bại.",
        detail: updatedRows
      });
    }

    return res.status(200).json({
      ok: true,
      synced_at: patchPayload.updated_at,
      stock_public: patchPayload.stock_public ?? null,
      rate_factor: patchPayload.rate_factor ?? null,
      updated: Array.isArray(updatedRows) ? updatedRows[0] : updatedRows
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Lỗi không xác định khi đồng bộ stock."
    });
  }
}
