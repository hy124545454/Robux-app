export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const expectedPin = String(process.env.ADMIN_CHAT_PIN || "220410").trim();
  const { pin } = req.body || {};

  if (!pin || String(pin).trim() !== expectedPin) {
    return res.status(401).json({ ok: false, error: "Sai mã PIN Admin" });
  }

  return res.status(200).json({ ok: true });
}
