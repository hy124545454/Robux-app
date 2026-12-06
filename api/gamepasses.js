function extractPlaceId(input) {
  const str = String(input || "").trim();
  if (/^\d{5,20}$/.test(str)) return str;
  const m = str.match(/roblox\.com\/games\/(\d{5,20})/i);
  return m ? m[1] : null;
}

async function placeIdToUniverseId(placeId) {
  const r = await fetch(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, {
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  if (!r.ok) return null;
  const d = await r.json().catch(() => ({}));
  return d.universeId || null;
}

async function fetchUniverseDetails(universeIds) {
  if (!universeIds.length) return [];
  const idsParam = universeIds.join(",");
  const [gRes, tRes] = await Promise.all([
    fetch(`https://games.roblox.com/v1/games?universeIds=${idsParam}`),
    fetch(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${idsParam}&size=150x150&format=Png&isCircular=false`)
  ]);
  const gData = gRes.ok ? await gRes.json().catch(() => ({ data: [] })) : { data: [] };
  const tData = tRes.ok ? await tRes.json().catch(() => ({ data: [] })) : { data: [] };

  const thumbMap = new Map();
  for (const item of (tData.data || [])) {
    if (item.targetId && item.imageUrl) thumbMap.set(String(item.targetId), item.imageUrl);
  }

  return (gData.data || []).map(g => ({
    universeId: g.id,
    placeId: g.rootPlaceId,
    name: g.name,
    creatorName: g.creator?.name || "Roblox",
    thumbnailUrl: thumbMap.get(String(g.id)) || ""
  }));
}

async function searchGamesByName(query) {
  // Thử omni-search trước
  try {
    const url = `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(query)}&pageType=games&sessionId=${Date.now()}`;
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (r.ok) {
      const d = await r.json().catch(() => ({}));
      const universeIds = [];
      const seen = new Set();
      const walk = (obj) => {
        if (!obj || typeof obj !== "object") return;
        if (Array.isArray(obj)) { obj.forEach(walk); return; }
        const uid = obj.universeId ?? obj.contentId;
        if (typeof uid === "number" && uid > 0 && !seen.has(uid)) {
          seen.add(uid);
          universeIds.push(uid);
        }
        Object.values(obj).forEach(walk);
      };
      walk(d);
      if (universeIds.length) {
        return fetchUniverseDetails(universeIds.slice(0, 10));
      }
    }
  } catch {}

  // Fallback sang games/list nếu omni-search bị hạn chế
  try {
    const r2 = await fetch(`https://games.roblox.com/v1/games/list?keyword=${encodeURIComponent(query)}&maxRows=10`);
    if (r2.ok) {
      const d2 = await r2.json().catch(() => ({}));
      const uids = (d2.games || []).map(g => g.universeId).filter(Boolean);
      if (uids.length) return fetchUniverseDetails(uids);
    }
  } catch {}

  return [];
}

async function fetchGamepassesByUniverse(universeId) {
  const passes = [];
  const seenIds = new Set();

  // Nguồn 1: API mới apis.roblox.com/game-passes/v1/universes/{universeId}/game-passes
  try {
    let pageToken = "";
    for (let page = 0; page < 4; page++) {
      const u1 = `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?passView=Full&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
      const r1 = await fetch(u1, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!r1.ok) break;
      const d1 = await r1.json().catch(() => ({}));
      const list1 = d1.gamePasses || d1.data || [];
      for (const p of list1) {
        const pid = Number(p.id || p.gamePassId);
        if (!pid || seenIds.has(pid)) continue;
        seenIds.add(pid);
        passes.push({
          id: pid,
          name: p.name || p.displayName || `Gamepass #${pid}`,
          price: typeof p.price === "number" ? p.price : null,
          isForSale: p.isForSale !== false
        });
      }
      pageToken = d1.nextPageToken || d1.nextPageCursor || "";
      if (!pageToken) break;
    }
  } catch {}

  // Nguồn 2 (Fallback): API games.roblox.com/v1/games/{universeId}/game-passes
  if (!passes.length) {
    try {
      let cursor = "";
      for (let page = 0; page < 4; page++) {
        const u2 = `https://games.roblox.com/v1/games/${universeId}/game-passes?limit=100&sortOrder=Asc${cursor ? `&pageCursor=${encodeURIComponent(cursor)}` : ""}`;
        const r2 = await fetch(u2, { headers: { "User-Agent": "Mozilla/5.0" } });
        if (!r2.ok) break;
        const d2 = await r2.json().catch(() => ({}));
        for (const p of (d2.data || [])) {
          const pid = Number(p.id);
          if (!pid || seenIds.has(pid)) continue;
          seenIds.add(pid);
          passes.push({
            id: pid,
            name: p.name || `Gamepass #${pid}`,
            price: typeof p.price === "number" ? p.price : null,
            isForSale: Boolean(p.isForSale)
          });
        }
        cursor = d2.nextPageCursor || "";
        if (!cursor) break;
      }
    } catch {}
  }

  // Nguồn 3 (Fallback): Catalog Search theo Creator / Universe nếu 2 nguồn trên bị chặn
  if (!passes.length) {
    try {
      const gInfo = await fetchUniverseDetails([universeId]);
      const creatorName = gInfo[0]?.creatorName;
      if (creatorName) {
        const u3 = `https://catalog.roblox.com/v1/search/items/details?Category=34&CreatorName=${encodeURIComponent(creatorName)}&Limit=30`;
        const r3 = await fetch(u3, { headers: { "User-Agent": "Mozilla/5.0" } });
        if (r3.ok) {
          const d3 = await r3.json().catch(() => ({}));
          for (const item of (d3.data || [])) {
            const pid = Number(item.id);
            if (!pid || seenIds.has(pid)) continue;
            seenIds.add(pid);
            passes.push({
              id: pid,
              name: item.name || `Gamepass #${pid}`,
              price: typeof item.price === "number" ? item.price : null,
              isForSale: typeof item.price === "number"
            });
          }
        }
      }
    } catch {}
  }

        }
      }
    } catch {}
  }

  const passIds = passes.map(p => p.id).filter(Boolean);
  const iconMap = new Map();
  if (passIds.length) {
    try {
      const iRes = await fetch(
        `https://thumbnails.roblox.com/v1/game-passes?gamePassIds=${passIds.slice(0, 50).join(",")}&size=150x150&format=Png&isCircular=false`,
        { headers: { "User-Agent": "Mozilla/5.0" } }
      );
      if (iRes.ok) {
        const iData = await iRes.json().catch(() => ({ data: [] }));
        for (const item of (iData.data || [])) {
          if (item.targetId && item.imageUrl) {
            iconMap.set(Number(item.targetId), item.imageUrl);
          }
        }
      }
    } catch {}
  }

  return passes.map(p => ({
    ...p,
    iconUrl: iconMap.get(Number(p.id)) || ""
  }));
}

export default async function handler(req, res) {

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const query = String(req.query.q || req.query.placeId || req.query.universeId || "").trim();
    if (!query) {
      return res.status(400).json({ error: "Missing query" });
    }

    if (req.query.universeId) {
      const uid = Number(req.query.universeId);
      const [games, gamepasses] = await Promise.all([
        fetchUniverseDetails([uid]),
        fetchGamepassesByUniverse(uid)
      ]);
      return res.status(200).json({
        mode: "passes",
        game: games[0] || { universeId: uid },
        gamepasses
      });
    }

    const extractedPlaceId = extractPlaceId(query);
    if (extractedPlaceId) {
      const universeId = await placeIdToUniverseId(extractedPlaceId);
      if (!universeId) {
        return res.status(404).json({ error: "Place not found" });
      }
      const [games, gamepasses] = await Promise.all([
        fetchUniverseDetails([universeId]),
        fetchGamepassesByUniverse(universeId)
      ]);
      return res.status(200).json({
        mode: "passes",
        game: games[0] || { universeId, placeId: extractedPlaceId },
        gamepasses
      });
    }

    const games = await searchGamesByName(query);
    return res.status(200).json({
      mode: "search",
      games
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to scan Roblox gamepasses" });
  }
}
