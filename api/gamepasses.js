function extractPlaceId(input) {
  const str = String(input || "").trim();
  if (/^\d{5,20}$/.test(str)) return str;
  const m = str.match(/roblox\.com\/games\/(\d{5,20})/i);
  return m ? m[1] : null;
}

async function placeIdToUniverseId(placeId) {
  const r = await fetch(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`);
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
    creatorType: g.creator?.type || "",
    thumbnailUrl: thumbMap.get(String(g.id)) || ""
  }));
}

async function searchGamesByName(query) {
  const url = `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(query)}&pageType=games&sessionId=${Date.now()}`;
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  if (!r.ok) return [];
  const d = await r.json().catch(() => ({}));

  const universeIds = [];
  const seen = new Set();

  const walk = (obj) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      obj.forEach(walk);
      return;
    }
    const uid = obj.universeId ?? obj.contentId;
    if (typeof uid === "number" && uid > 0 && !seen.has(uid)) {
      seen.add(uid);
      universeIds.push(uid);
    }
    Object.values(obj).forEach(walk);
  };
  walk(d);

  const topIds = universeIds.slice(0, 10);
  return fetchUniverseDetails(topIds);
}

async function fetchGamepassesByUniverse(universeId) {
  const passes = [];
  let pageToken = "";
  for (let page = 0; page < 4; page++) {
    const u = `https://games.roblox.com/v1/games/${universeId}/game-passes?limit=100&sortOrder=Asc${pageToken ? `&pageCursor=${encodeURIComponent(pageToken)}` : ""}`;
    const r = await fetch(u);
    if (!r.ok) break;
    const d = await r.json().catch(() => ({}));
    for (const p of (d.data || [])) {
      passes.push({
        id: p.id,
        name: p.name || `Gamepass #${p.id}`,
        price: typeof p.price === "number" ? p.price : null,
        isForSale: Boolean(p.isForSale)
      });
    }
    if (!d.nextPageCursor) break;
    pageToken = d.nextPageCursor;
  }

  const passIds = passes.map(p => p.id).filter(Boolean);
  const iconMap = new Map();
  if (passIds.length) {
    try {
      const iRes = await fetch(`https://thumbnails.roblox.com/v1/game-passes?gamePassIds=${passIds.slice(0, 50).join(",")}&size=150x150&format=Png&isCircular=false`);
      if (iRes.ok) {
        const iData = await iRes.json().catch(() => ({ data: [] }));
        for (const item of (iData.data || [])) {
          if (item.targetId && item.imageUrl) iconMap.set(Number(item.targetId), item.imageUrl);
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
