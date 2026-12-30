import { NextRequest, NextResponse } from "next/server";

const TMDB_BASE = "https://api.tmdb.org/3";
const LOGO_BASE = "https://image.tmdb.org/t/p/w92";

export interface WatchProviderItem {
  id: number;
  name: string;
  logo: string;
}

export async function GET(req: NextRequest) {
  const key = process.env.TMDB_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "TMDB_API_KEY missing" }, { status: 500 });
  }

  const rawType = req.nextUrl.searchParams.get("type");
  const endpoint: "tv" | "movie" = rawType === "series" ? "tv" : "movie";
  const externalId = req.nextUrl.searchParams.get("externalId") || "";
  const title = req.nextUrl.searchParams.get("title") || "";
  const year = req.nextUrl.searchParams.get("year") || "";

  let tmdbId: number | null = null;

  try {
    // 1. Direct match from stored tmdb id (`tmdb_tv_123` / `tmdb_movie_456`)
    const directMatch = externalId.match(/^tmdb_(?:tv|movie)_(\d+)$/);
    if (directMatch) {
      tmdbId = parseInt(directMatch[1], 10);
    }

    // 2. Match via IMDb ID (`tt...`)
    if (!tmdbId && /^tt\d+$/i.test(externalId)) {
      const findRes = await fetch(
        `${TMDB_BASE}/find/${externalId}?api_key=${encodeURIComponent(key)}&external_source=imdb_id`,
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

    // 3. Fallback search by title (+ optional year)
    if (!tmdbId && title.trim()) {
      const searchParams = new URLSearchParams({
        api_key: key,
        query: title.trim(),
      });
      if (year && /^\d{4}$/.test(year)) {
        searchParams.set(endpoint === "tv" ? "first_air_date_year" : "year", year);
      }
      const sRes = await fetch(
        `${TMDB_BASE}/search/${endpoint}?${searchParams.toString()}`,
        { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) }
      );
      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.results?.[0]?.id) tmdbId = sData.results[0].id;
      }
    }

    if (!tmdbId) {
      return NextResponse.json({
        region: "IN",
        stream: [],
        rent: [],
        buy: [],
        link: null,
      });
    }

    const wpRes = await fetch(
      `${TMDB_BASE}/${endpoint}/${tmdbId}/watch/providers?api_key=${encodeURIComponent(key)}`,
      { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) }
    );
    if (!wpRes.ok) {
      return NextResponse.json({ region: "IN", stream: [], rent: [], buy: [], link: null });
    }
    const wpData = await wpRes.json();
    const inData = wpData.results?.IN;

    const mapList = (arr: Array<{ provider_id: number; provider_name: string; logo_path?: string }> | undefined): WatchProviderItem[] =>
      Array.isArray(arr)
        ? arr
            .filter((p) => p.logo_path)
            .map((p) => ({
              id: p.provider_id,
              name: p.provider_name,
              logo: `${LOGO_BASE}${p.logo_path}`,
            }))
        : [];

    return NextResponse.json({
      region: "IN",
      stream: mapList(inData?.flatrate),
      rent: mapList(inData?.rent),
      buy: mapList(inData?.buy),
      free: mapList(inData?.free || inData?.ads),
      link: inData?.link || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch providers";
    return NextResponse.json({ error: message, stream: [], rent: [], buy: [] }, { status: 500 });
  }
}
