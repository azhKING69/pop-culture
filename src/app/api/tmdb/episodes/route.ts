import { NextRequest, NextResponse } from "next/server";
import type { SeasonItem } from "@/types/media";

const TMDB_BASE = "https://api.tmdb.org/3";

function getTmdbKey(): string {
  const key = process.env.TMDB_API_KEY;
  if (!key) throw new Error("TMDB_API_KEY is not configured");
  return key;
}

async function resolveTvId(
  key: string,
  externalId: string,
  title: string,
  year: string
): Promise<number | null> {
  if (externalId.startsWith("tmdb_tv_")) {
    const parsed = parseInt(externalId.replace("tmdb_tv_", ""), 10);
    if (!Number.isNaN(parsed)) return parsed;
  }

  if (/^tt\d+$/.test(externalId)) {
    const res = await fetch(
      `${TMDB_BASE}/find/${externalId}?external_source=imdb_id&api_key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(9000) }
    );
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.tv_results) && data.tv_results.length > 0) {
        return Number(data.tv_results[0].id) || null;
      }
    }
  }

  if (!title.trim()) return null;
  const params = new URLSearchParams({
    api_key: key,
    query: title.trim(),
    include_adult: "false",
  });
  if (/^\d{4}$/.test(year)) params.set("first_air_date_year", year);

  const res = await fetch(`${TMDB_BASE}/search/tv?${params.toString()}`, {
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (Array.isArray(data.results) && data.results.length > 0) {
    return Number(data.results[0].id) || null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const externalId = (sp.get("externalId") || "").trim();
  const title = (sp.get("title") || "").trim();
  const year = (sp.get("year") || "").trim();

  try {
    const key = getTmdbKey();
    const tmdbId = await resolveTvId(key, externalId, title, year);
    if (!tmdbId) {
      return NextResponse.json({ seasons: [] }, { status: 200 });
    }

    const detailRes = await fetch(
      `${TMDB_BASE}/tv/${tmdbId}?api_key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!detailRes.ok) {
      return NextResponse.json({ seasons: [] }, { status: 200 });
    }
    const d = await detailRes.json();
    const fallbackYear = d.first_air_date
      ? parseInt(String(d.first_air_date).slice(0, 4), 10) || new Date().getFullYear()
      : new Date().getFullYear();
    const avgRuntime =
      Array.isArray(d.episode_run_time) && d.episode_run_time[0]
        ? Number(d.episode_run_time[0])
        : 45;

    const realSeasons: Array<{ season_number: number; name?: string; air_date?: string }> =
      Array.isArray(d.seasons)
        ? d.seasons.filter((s: { season_number: number }) => s.season_number > 0).slice(0, 20)
        : [];

    const fetched: SeasonItem[] = [];
    const batchSize = 5;
    for (let start = 0; start < realSeasons.length; start += batchSize) {
      const slice = realSeasons.slice(start, start + batchSize);
      const results = await Promise.all(
        slice.map(async (s) => {
          try {
            const sRes = await fetch(
              `${TMDB_BASE}/tv/${tmdbId}/season/${s.season_number}?api_key=${encodeURIComponent(key)}`,
              { signal: AbortSignal.timeout(8000) }
            );
            if (!sRes.ok) return null;
            const sData = await sRes.json();
            if (!Array.isArray(sData.episodes) || sData.episodes.length === 0) return null;
            return {
              number: s.season_number,
              title: s.name || `Season ${s.season_number}`,
              year: s.air_date
                ? parseInt(String(s.air_date).slice(0, 4), 10) || fallbackYear
                : fallbackYear,
              episodes: sData.episodes.map(
                (ep: { episode_number: number; name?: string; runtime?: number }) => ({
                  number: ep.episode_number,
                  title: ep.name || `Episode ${ep.episode_number}`,
                  runtimeMinutes: ep.runtime || avgRuntime,
                  watched: false,
                })
              ),
            } satisfies SeasonItem;
          } catch {
            return null;
          }
        })
      );
      for (const r of results) {
        if (r) fetched.push(r);
      }
    }

    return NextResponse.json(
      { tmdbId, seasons: fetched },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load episodes";
    return NextResponse.json({ error: message, seasons: [] }, { status: 500 });
  }
}
