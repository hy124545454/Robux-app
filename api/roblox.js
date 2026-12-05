export default async function handler(req, res) {
  const username = String(req.query.username || "").trim();
  if (!username) {
    return res.status(400).json({ error: "Missing username" });
  }

  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json"
  };

  try {
    // 1. Lấy userId từ username
    const userRes = await fetch("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: false })
    });
    const userData = await userRes.json();
    const user = userData?.data?.[0];

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const userId = user.id;

    // 2. Lấy thông tin cơ bản & danh sách tất cả Experiences (cả Public lẫn Private)
    const [detailRes, avatarRes, followersRes, gamesRes] = await Promise.all([
      fetch(`https://users.roblox.com/v1/users/${userId}`, { headers }),
      fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=true`, { headers }),
      fetch(`https://friends.roblox.com/v1/users/${userId}/followers/count`, { headers }),
      fetch(`https://games.roblox.com/v2/users/${userId}/games?accessFilter=All&limit=25`, { headers })
    ]);

    const [detail, avatarData, followersData, gamesData] = await Promise.all([
      detailRes.json(),
      avatarRes.json(),
      followersRes.json(),
      gamesRes.json().catch(() => ({ data: [] }))
    ]);

    const universes = Array.isArray(gamesData?.data) ? gamesData.data : [];
    const gamepasses = [];
    const seenIds = new Set();

    // 3. Quét Gamepass qua từng Universe (bắt cả 2 định dạng trả về của Roblox)
    await Promise.all(
      universes.slice(0, 10).map(async (g) => {
        const urls = [
          `https://games.roblox.com/v1/games/${g.id}/game-passes?limit=100&sortOrder=Asc`,
          `https://apis.roblox.com/game-passes/v1/universes/${g.id}/game-passes?passView=Full`
        ];

        for (const url of urls) {
          try {
            const gpRes = await fetch(url, { headers });
            if (!gpRes.ok) continue;
            const gpData = await gpRes.json();
            const list = Array.isArray(gpData?.data)
              ? gpData.data
              : Array.isArray(gpData?.gamePasses)
              ? gpData.gamePasses
              : [];

            for (const gp of list) {
              const gpId = gp.id || gp.gamePassId;
              const rawPrice = gp.price ?? gp.priceInformation?.defaultPriceInRobux;
              if (gpId && rawPrice !== null && rawPrice !== undefined && !seenIds.has(gpId)) {
                seenIds.add(gpId);
                gamepasses.push({
                  id: gpId,
                  name: gp.name || gp.displayName || `Gamepass #${gpId}`,
                  price: Number(rawPrice),
                  gameName: g.name || "Experience",
                  url: `https://www.roblox.com/game-pass/${gpId}/`
                });
              }
            }
            if (list.length > 0) break;
          } catch (e) {}
        }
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
      universesCount: universes.length,
      gamepasses
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to fetch Roblox data" });
  }
}
