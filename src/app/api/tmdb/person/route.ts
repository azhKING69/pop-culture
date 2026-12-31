import { NextRequest, NextResponse } from "next/server";

const TMDB_BASE = "https://api.tmdb.org/3";
const TMDB_PROFILE = "https://image.tmdb.org/t/p/w500";
const TMDB_POSTER = "https://image.tmdb.org/t/p/w500";

export interface PersonCreditItem {
  tmdbId: number;
  externalId: string;
  title: string;
  type: "movie" | "series";
  year: number;
  role: "directed" | "acted";
  creditLabel: string;
  posterUrl?: string;
  communityRating: number;
}

export async function GET(req: NextRequest) {
  const key = process.env.TMDB_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "TMDB_API_KEY is not configured" }, { status: 500 });
  }

  const sp = req.nextUrl.searchParams;
  const name = (sp.get("name") || "").trim();
  const idParam = sp.get("id");
  const includeCredits = sp.get("credits") === "1";

  if (!name && !idParam) {
    return NextResponse.json({ error: "Missing person name or id" }, { status: 400 });
  }

  try {
    let tmdbId: number | null = idParam ? parseInt(idParam, 10) : null;
    if (tmdbId !== null && Number.isNaN(tmdbId)) tmdbId = null;

    if (!tmdbId && name) {
      const sRes = await fetch(
        `${TMDB_BASE}/search/person?query=${encodeURIComponent(name)}&include_adult=false&api_key=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(9000) }
      );
      if (sRes.ok) {
        const sData = await sRes.json();
        const results = Array.isArray(sData.results) ? sData.results : [];
        const lower = name.toLowerCase();
        const exact = results.find(
          (r: { name?: string }) => (r.name || "").toLowerCase() === lower
        );
        const picked = exact || results[0];
        if (picked?.id) tmdbId = Number(picked.id);
      }
    }

    if (!tmdbId) {
      return NextResponse.json(
        { found: false },
        { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } }
      );
    }

    const append = includeCredits ? "&append_to_response=combined_credits" : "";
    const pRes = await fetch(
      `${TMDB_BASE}/person/${tmdbId}?api_key=${encodeURIComponent(key)}${append}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!pRes.ok) {
      return NextResponse.json({ found: false }, { status: 200 });
    }
    const p = await pRes.json();

    let credits: PersonCreditItem[] | undefined;
    if (includeCredits && p.combined_credits) {
      const outMap = new Map<string, PersonCreditItem>();

      // Crew credits (Director / Creator / Executive Producer for TV if creator missing)
      const crew = Array.isArray(p.combined_credits.crew) ? p.combined_credits.crew : [];
      for (const c of crew) {
        if (c.media_type !== "movie" && c.media_type !== "tv") continue;
        const job = String(c.job || "");
        const isDir = job === "Director" || (c.media_type === "tv" && (job === "Creator" || job === "Series Director"));
        if (!isDir) continue;
        const type: "movie" | "series" = c.media_type === "tv" ? "series" : "movie";
        const keyId = `dir:${type}:${c.id}`;
        if (outMap.has(keyId)) continue;
        const rawDate = c.release_date || c.first_air_date || "";
        const year = rawDate ? parseInt(String(rawDate).slice(0, 4), 10) || 0 : 0;
        outMap.set(keyId, {
          tmdbId: c.id,
          externalId: `tmdb_${c.media_type}_${c.id}`,
          title: c.title || c.name || "Untitled",
          type,
          year,
          role: "directed",
          creditLabel: job,
          posterUrl: c.poster_path ? `${TMDB_POSTER}${c.poster_path}` : undefined,
          communityRating:
            typeof c.vote_average === "number" && c.vote_average > 0
              ? Math.round(c.vote_average * 10) / 10
              : 0,
        });
      }

      // Cast credits (filter out talk shows/self noise only minimally)
      const cast = Array.isArray(p.combined_credits.cast) ? p.combined_credits.cast : [];
      for (const c of cast) {
        if (c.media_type !== "movie" && c.media_type !== "tv") continue;
        const type: "movie" | "series" = c.media_type === "tv" ? "series" : "movie";
        const keyId = `act:${type}:${c.id}`;
        if (outMap.has(keyId)) continue;
        const rawDate = c.release_date || c.first_air_date || "";
        const year = rawDate ? parseInt(String(rawDate).slice(0, 4), 10) || 0 : 0;
        outMap.set(keyId, {
          tmdbId: c.id,
          externalId: `tmdb_${c.media_type}_${c.id}`,
          title: c.title || c.name || "Untitled",
          type,
          year,
          role: "acted",
          creditLabel: c.character || "Cast",
          posterUrl: c.poster_path ? `${TMDB_POSTER}${c.poster_path}` : undefined,
          communityRating:
            typeof c.vote_average === "number" && c.vote_average > 0
              ? Math.round(c.vote_average * 10) / 10
              : 0,
        });
      }

      credits = Array.from(outMap.values()).sort(
        (a, b) => (b.year || 0) - (a.year || 0) || b.communityRating - a.communityRating
      );
    }

    return NextResponse.json(
      {
        found: true,
        person: {
          tmdbId: Number(p.id),
          name: p.name || name,
          biography: p.biography || "",
          birthday: p.birthday || null,
          deathday: p.deathday || null,
          placeOfBirth: p.place_of_birth || null,
          gender: typeof p.gender === "number" ? p.gender : 0,
          knownForDepartment: p.known_for_department || null,
          profileUrl: p.profile_path ? `${TMDB_PROFILE}${p.profile_path}` : undefined,
        },
        ...(credits ? { credits } : {}),
      },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load person";
    return NextResponse.json({ found: false, error: message }, { status: 500 });
  }
}
