export default async function handler(req, res) {
  const username = String(req.query.username || "").trim();
  if (!username) {
    return res.status(400).json({ error: "Missing username" });
  }

  try {
    // 1. Lấy userId từ username
    const userRes = await fetch("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: false })
    });
    const userData = await userRes.json();
    const user = userData?.data?.[0];

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const userId = user.id;

    // 2. Lấy thông tin chi tiết, avatar, followers và danh sách Game công khai của user
    const [detailRes, avatarRes, followersRes, gamesRes] = await Promise.all([
      fetch(`https://users.roblox.com/v1/users/${userId}`),
      fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=true`),
      fetch(`https://friends.roblox.com/v1/users/${userId}/followers/count`),
      fetch(`https://games.roblox.com/v2/users/${userId}/games?accessFilter=Public&limit=10`)
    ]);

    const [detail, avatarData, followersData, gamesData] = await Promise.all([
      detailRes.json(),
      avatarRes.json(),
      followersRes.json(),
      gamesRes.json()
    ]);

    // 3. Quét tất cả Gamepass đang bán trong các Game công khai của user
    const universes = Array.isArray(gamesData?.data) ? gamesData.data : [];
    const gamepasses = [];

    await Promise.all(
      universes.slice(0, 6).map(async (g) => {
        try {
          const gpRes = await fetch(
            `https://games.roblox.com/v1/games/${g.id}/game-passes?limit=50&sortOrder=Asc`
          );
          if (!gpRes.ok) return;
          const gpData = await gpRes.json();
          const list = Array.isArray(gpData?.data) ? gpData.data : [];
          for (const gp of list) {
            if (gp.price !== null && gp.price !== undefined) {
              gamepasses.push({
                id: gp.id,
                name: gp.name,
                price: Number(gp.price),
                gameName: g.name,
                url: `https://www.roblox.com/game-pass/${gp.id}/`
              });
            }
          }
        } catch (e) {}
      })
    );

    return res.status(200).json({
      id: userId,
      name: detail.name || user.name,
      displayName: detail.displayName || user.displayName,
      created: detail.created,
      isBanned: Boolean(detail.isBanned),
      avatarUrl: avatarData?.data?.[0]?.imageUrl || "",
      followers: followersData?.count || 0,
      gamepasses
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to fetch Roblox data" });
  }
}
