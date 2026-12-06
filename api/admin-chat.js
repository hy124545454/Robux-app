module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const expectedPin = String(process.env.ADMIN_CHAT_PIN || "220410").trim();
  const { pin, action, threadId, message } = req.body || {};

  if (!pin || String(pin).trim() !== expectedPin) {
    return res.status(401).json({ ok: false, error: "Sai mã PIN Admin" });
  }

  if (action === "verify_pin") {
    return res.status(200).json({ ok: true });
  }

  const supabaseUrl = String(
    process.env.SUPABASE_URL || "https://mfpuhxgkysnuzsgzkixp.supabase.co"
  ).trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên Vercel"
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

      const sbRes = await fetch(`${supabaseUrl}/rest/v1/support_messages`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify({
          thread_id: cleanThread,
          sender_role: "admin",
          sender_name: "Admin Khang Hy",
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
