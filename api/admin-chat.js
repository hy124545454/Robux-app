const failedAttempts = new Map();
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000; // Khóa 5 phút nếu nhập sai PIN 5 lần

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const expectedPin = String(process.env.ADMIN_CHAT_PIN || "").trim();
  if (!expectedPin) {
    return res.status(500).json({
      ok: false,
      error: "Thiếu ADMIN_CHAT_PIN trên Vercel"
    });
  }

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
    .split(",")[0]
    .trim();

  const record = failedAttempts.get(ip);
  const now = Date.now();
  if (record && record.lockedUntil && now < record.lockedUntil) {
    return res.status(429).json({
      ok: false,
      error: "Nhập sai PIN quá nhiều lần, thử lại sau ít phút"
    });
  }

  const { pin, action, threadId, message } = req.body || {};

  if (!pin || String(pin).trim() !== expectedPin) {
    const count = (record?.count || 0) + 1;
    failedAttempts.set(ip, {
      count,
      lockedUntil: count >= MAX_FAILS ? now + LOCK_MS : 0
    });
    return res.status(401).json({ ok: false, error: "Sai mã PIN Admin" });
  }

  // Nhập đúng PIN -> xóa bộ đếm sai
  failedAttempts.delete(ip);

  if (action === "verify_pin") {
    return res.status(200).json({ ok: true });
  }

  const supabaseUrl = String(process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trên Vercel"
    });
  }

  const headers = {
    "Content-Type": "application/json",
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`
  };

  try {
    if (action === "list") {
      const sbRes = await fetch(
        `${supabaseUrl}/rest/v1/support_messages?select=*&order=created_at.asc`,
        { headers, cache: "no-store" }
      );
      if (!sbRes.ok) {
        const err = await sbRes.text().catch(() => "");
        return res.status(sbRes.status).json({
          ok: false,
          error: `Supabase ${sbRes.status}: ${err}`
        });
      }
      const messages = await sbRes.json();
      return res.status(200).json({ ok: true, messages });
    }

    if (action === "seen") {
      const cleanThread = String(threadId || "").trim();
      if (!cleanThread) {
        return res.status(400).json({ ok: false, error: "Thiếu threadId" });
      }

      await fetch(
        `${supabaseUrl}/rest/v1/support_messages?thread_id=eq.${encodeURIComponent(
          cleanThread
        )}&sender_role=eq.user&seen_at=is.null`,
        {
          method: "PATCH",
          headers: { ...headers, Prefer: "return=minimal" },
          body: JSON.stringify({ seen_at: new Date().toISOString() })
        }
      );
      return res.status(200).json({ ok: true });
    }

    if (action === "reply") {
      const cleanThread = String(threadId || "").trim();
      const cleanMsg = String(message || "").trim();
      if (!cleanThread || !cleanMsg) {
        return res.status(400).json({
          ok: false,
          error: "Thiếu threadId hoặc message"
        });
      }
      if (cleanMsg.length > 2000) {
        return res.status(400).json({
          ok: false,
          error: "Tin nhắn quá dài"
        });
      }

      const senderName = String(process.env.ADMIN_DISPLAY_NAME || "Admin").trim();

      const sbRes = await fetch(`${supabaseUrl}/rest/v1/support_messages`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify({
          thread_id: cleanThread,
          sender_role: "admin",
          sender_name: senderName,
          message: cleanMsg
        })
      });

      if (!sbRes.ok) {
        const err = await sbRes.text().catch(() => "");
        return res.status(sbRes.status).json({
          ok: false,
          error: `Supabase ${sbRes.status}: ${err}`
        });
      }

      await fetch(
        `${supabaseUrl}/rest/v1/support_messages?thread_id=eq.${encodeURIComponent(
          cleanThread
        )}&sender_role=eq.user&seen_at=is.null`,
        {
          method: "PATCH",
          headers: { ...headers, Prefer: "return=minimal" },
          body: JSON.stringify({ seen_at: new Date().toISOString() })
        }
      ).catch(() => {});

      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: "Action không hợp lệ" });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
