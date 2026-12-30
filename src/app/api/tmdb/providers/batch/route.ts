import { NextRequest, NextResponse } from "next/server";

const TMDB_BASE = "https://api.tmdb.org/3";

interface BatchItemInput {
  id: string;
  type: "movie" | "series";
  title: string;
  year: number;
  externalId?: string;
}

async function resolveStreamProviders(
  item: BatchItemInput,
  key: string
): Promise<string[]> {
  const endpoint: "tv" | "movie" = item.type === "series" ? "tv" : "movie";
  const ext = item.externalId || "";
  let tmdbId: number | null = null;

  try {
    const directMatch = ext.match(/^tmdb_(?:tv|movie)_(\d+)$/);
    if (directMatch) {
      tmdbId = parseInt(directMatch[1], 10);
    }

    if (!tmdbId && /^tt\d+$/i.test(ext)) {
      const findRes = await fetch(
        `${TMDB_BASE}/find/${ext}?api_key=${encodeURIComponent(key)}&external_source=imdb_id`,
        { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) }
      );
      if (findRes.ok) {
        const findData = await findRes.json();
        const hit =
          endpoint === "tv"
            ? findData.tv_results?.[0] || findData.movie_results?.[0]
            : findData.movie_results?.[0] || findData.tv_results?.[0];
        if (hit?.id) tmdbId = hit.id;
      }
    }

    if (!tmdbId && item.title.trim()) {
      const sp = new URLSearchParams({ api_key: key, query: item.title.trim() });
      if (item.year) {
        sp.set(endpoint === "tv" ? "first_air_date_year" : "year", String(item.year));
      }
      const sRes = await fetch(`${TMDB_BASE}/search/${endpoint}?${sp.toString()}`, {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(7000),
      });
      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.results?.[0]?.id) tmdbId = sData.results[0].id;
      }
    }

    if (!tmdbId) return [];

    const wpRes = await fetch(
      `${TMDB_BASE}/${endpoint}/${tmdbId}/watch/providers?api_key=${encodeURIComponent(key)}`,
      { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) }
    );
    if (!wpRes.ok) return [];
    const wpData = await wpRes.json();
    const inData = wpData.results?.IN;
    const raw = [
      ...(Array.isArray(inData?.flatrate) ? inData.flatrate : []),
      ...(Array.isArray(inData?.free) ? inData.free : []),
      ...(Array.isArray(inData?.ads) ? inData.ads : []),
    ];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const p of raw) {
      const name = typeof p?.provider_name === "string" ? p.provider_name.trim() : "";
      if (name && !seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
    return names;
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  const key = process.env.TMDB_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "TMDB_API_KEY missing" }, { status: 500 });
  }

  try {
    const body = (await req.json()) as { items?: BatchItemInput[] };
    const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
    const results: Record<string, string[]> = {};

    // Fetch in small parallel batches so TMDB stays happy & fast
    const chunkSize = 8;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const settled = await Promise.all(
        chunk.map(async (it) => ({
          id: it.id,
          names: await resolveStreamProviders(it, key),
        }))
      );
      for (const entry of settled) {
        results[entry.id] = entry.names;
      }
    }

    return NextResponse.json({ region: "IN", providers: results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load providers";
    return NextResponse.json({ error: message, providers: {} }, { status: 500 });
  }
}
