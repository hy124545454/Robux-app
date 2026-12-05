export default async function handler(req, res) {
  try {
    const targetUrl = process.env.SOURCE_STOCK_API || "https://lunarblx.com/robux-plus";
    const r = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json,text/html,*/*"
      },
      cache: "no-store"
    });

    if (!r.ok) {
      return res.status(502).json({ error: "Upstream blocked or unavailable", status: r.status });
    }

    const contentType = r.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await r.json();
      return res.status(200).json(data);
    }

    const html = await r.text();
    return res.status(200).json({
      note: "Target returned HTML instead of JSON",
      length: html.length
    });
  } catch (err) {
    return res.status(500).json({ error: "Fetch failed" });
  }
}
