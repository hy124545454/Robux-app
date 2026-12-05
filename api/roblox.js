export default async function handler(req, res) {
  const username = String(req.query.username || "").trim();
  if (!username) {
    return res.status(400).json({ error: "Missing username" });
  }

  try {
    const uRes = await fetch("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: false })
    });

    if (!uRes.ok) {
      return res.status(uRes.status).json({ error: "Roblox lookup failed" });
    }

    const uData = await uRes.json();
    const userObj = uData?.data?.[0];

    if (!userObj?.id) {
      return res.status(404).json({ error: "User not found" });
    }

    const userId = userObj.id;
    const [detailRes, thumbRes, folRes] = await Promise.all([
      fetch(`https://users.roblox.com/v1/users/${userId}`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(`https://friends.roblox.com/v1/users/${userId}/followers/count`).then(r => (r.ok ? r.json() : {})).catch(() => ({ count: 0 }))
    ]);

    return res.status(200).json({
      id: userId,
      name: userObj.name,
      displayName: userObj.displayName || userObj.name,
      avatarUrl: thumbRes?.data?.[0]?.imageUrl || "",
      created: detailRes?.created || null,
      isBanned: Boolean(detailRes?.isBanned),
      followers: Number(folRes?.count || 0)
    });
  } catch (err) {
    return res.status(502).json({ error: "Roblox API unreachable" });
  }
}
