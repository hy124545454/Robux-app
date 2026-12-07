// api/reset-password.js
export const config = {
  runtime: "nodejs"
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const { username, recoveryHash, newPasswordHash } = req.body || {};
  const cleanUser = String(username || "").trim();
  const cleanRecHash = String(recoveryHash || "").trim();
  const cleanNewHash = String(newPasswordHash || "").trim();

  if (!cleanUser || !cleanRecHash || !cleanNewHash) {
    return res.status(400).json({ ok: false, error: "Vui lòng nhập đầy đủ thông tin!" });
  }

  const supabaseUrl = String(process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trên Vercel."
    });
  }

  try {
    const findRes = await fetch(
      `${supabaseUrl}/rest/v1/users?username=ilike.${encodeURIComponent(
        cleanUser
      )}&select=id,username,recovery_hash&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`
        }
      }
    );
    const rows = await findRes.json().catch(() => []);
    const userRow = Array.isArray(rows) ? rows[0] : null;

    if (!userRow) {
      return res.status(404).json({ ok: false, error: "Không tìm thấy tên tài khoản này!" });
    }

    if (!userRow.recovery_hash) {
      return res.status(400).json({
        ok: false,
        error: "Tài khoản này chưa cài Mã khôi phục. Vui lòng liên hệ Admin để được cấp lại!"
      });
    }

    if (userRow.recovery_hash !== cleanRecHash) {
      return res.status(403).json({ ok: false, error: "Mã khôi phục không chính xác!" });
    }

    const patchRes = await fetch(`${supabaseUrl}/rest/v1/users?id=eq.${userRow.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        password_hash: cleanNewHash
      })
    });

    if (!patchRes.ok) {
      return res.status(500).json({ ok: false, error: "Cập nhật mật khẩu thất bại." });
    }

    return res.status(200).json({
      ok: true,
      username: userRow.username,
      message: "Đặt lại mật khẩu thành công! Hãy đăng nhập bằng mật khẩu mới."
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Lỗi hệ thống khi đặt lại mật khẩu."
    });
  }
}
