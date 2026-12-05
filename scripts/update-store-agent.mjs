import { chromium } from "playwright";

const SUPABASE_URL = "https://mfpuhxgkysnuzsgzkixp.supabase.co";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TARGET_URL = "https://lunarblx.com/robux-plus";

if (!SERVICE_KEY) {
  console.error("Thiếu SUPABASE_SERVICE_ROLE_KEY!");
  process.exit(1);
}

async function scrapeSource() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    });

    await page.goto(TARGET_URL, { waitUntil: "networkidle", timeout: 45000 });
    // Chờ thêm 3 giây để các số liệu client-side tải xong
    await page.waitForTimeout(3000);

    const bodyText = await page.evaluate(() => document.body.innerText);

    // Bóc tách theo nhãn chữ hiển thị trên giao diện
    const stockMatch = bodyText.match(/Tổng Robux trong kho\s*([\d.,]+)\s*R\$/i);
    const maxMatch = bodyText.match(/Robux tối đa mỗi giao dịch\s*([\d.,]+)\s*R\$/i);
    const rateMatch = bodyText.match(/Rate đang chọn\s*([\d.,]+)/i);
    const priceMatch = bodyText.match(/([\d.,]+)\s*đ\s*\/\s*R\$/i);

    const toNum = (str) => (str ? Number(str.replace(/\./g, "").replace(",", ".")) : null);

    return {
      stockPublic: toNum(stockMatch?.[1]),
      maxInstant: toNum(maxMatch?.[1]),
      rateFactor: rateMatch ? Number(rateMatch[1].replace(",", ".")) : null,
      pricePerRobux: toNum(priceMatch?.[1])
    };
  } finally {
    await browser.close();
  }
}

async function runAgent() {
  const scraped = await scrapeSource();
  console.log("Dữ liệu đọc được từ trang:", scraped);

  if (!scraped.stockPublic && !scraped.rateFactor) {
    console.error("Không đọc được số liệu (có thể bị Cloudflare/chống bot chặn hoặc đổi giao diện).");
    process.exit(1);
  }

  const payload = { updated_at: new Date().toISOString() };
  if (scraped.stockPublic !== null) payload.stock_public = Math.round(scraped.stockPublic);
  if (scraped.maxInstant !== null) payload.max_instant = Math.round(scraped.maxInstant);
  if (scraped.rateFactor !== null) payload.rate_factor = scraped.rateFactor;
  if (scraped.pricePerRobux !== null) payload.price_per_robux = Math.round(scraped.pricePerRobux);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/store_config?id=eq.1`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      Prefer: "return=representation"
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    console.error("Lỗi ghi Supabase:", await res.text());
    process.exit(1);
  }

  console.log("Đã đồng bộ thành công lên Supabase:", await res.json());
}

runAgent();
