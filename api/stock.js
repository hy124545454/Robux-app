export default async function handler(req, res) {
  try {
    const targetUrl = process.env.SOURCE_STOCK_API || "https://lunarblx.com/robux-plus";
    const r = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/json,*/*"
      },
      cache: "no-store"
    });

    if (!r.ok) {
      return res.status(502).json({ error: "Upstream error", status: r.status });
    }

    const text = await r.text();

    // 1. Nếu nguồn trả sẵn JSON
    if (text.trim().startsWith("{")) {
      return res.status(200).json(JSON.parse(text));
    }

    // 2. Bóc tách số liệu từ dữ liệu nhúng trong HTML (Next.js payload)
    // Xóa dấu gạch chéo ngược escape (\" -> ") để dễ quét
    const cleanText = text.replace(/\\"/g, '"');

    // Tìm các trường số phổ biến trong JSON của trang
    const stockMatch = cleanText.match(/"(?:stock|publicStock|totalStock|robuxStock)"\s*:\s*(\d+)/i);
    const maxMatch = cleanText.match(/"(?:maxInstant|maxAmount|maxRobux|maxOrder)"\s*:\s*(\d+)/i);
    const rateMatch = cleanText.match(/"(?:rate|currentRate|robuxRate)"\s*:\s*([0-9.]+)/i);
    const priceMatch = cleanText.match(/"(?:pricePerRobux|unitPrice|vndPerRobux|price)"\s*:\s*(\d+)/i);

    // Nếu tìm thấy dữ liệu khớp
    if (stockMatch || maxMatch || rateMatch) {
      const stockPublic = stockMatch ? Number(stockMatch[1]) : 8364;
      const maxInstant = maxMatch ? Number(maxMatch[1]) : 3718;
      const rateFactor = rateMatch ? Number(rateMatch[1]) : 7.9;
      // Nếu không có pricePerRobux trực tiếp thì tự tính tạm theo rate (VD: 1000 / rate * ~2.07)
      const pricePerRobux = priceMatch ? Number(priceMatch[1]) : Math.round((1000 / rateFactor) * 2.07);

      return res.status(200).json({
        source: "parsed_html",
        stockPublic,
        maxInstant,
        rateFactor,
        pricePerRobux,
        minOrder: 10
      });
    }

    // 3. Nếu tên biến bên trong HTML khác với dự đoán, trả về 1 đoạn trích chứa từ khóa "stock" hoặc "rate" để kiểm tra
    const snippetMatch = cleanText.match(/.{0,150}(?:stock|maxInstant|rate).{0,150}/i);
    return res.status(200).json({
      note: "Parsed HTML but field names differed",
      sampleFound: snippetMatch ? snippetMatch[0] : "No keyword matched"
    });

  } catch (err) {
    return res.status(500).json({ error: "Fetch failed", detail: err.message });
  }
}
