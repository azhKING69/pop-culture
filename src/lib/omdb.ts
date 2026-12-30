import fs from "fs/promises";
import path from "path";
import { normalizeGenres, type MediaType, type SeasonItem } from "@/types/media";

const OMDB_BASE = "https://www.omdbapi.com/";
const POSTERS_DIR = path.join(process.cwd(), "public", "posters");

export interface OmdbSearchHit {
  imdbID: string;
  title: string;
  year: string;
  type: MediaType;
  poster: string | null;
}

function getApiKey(): string {
  const key = process.env.OMDB_API_KEY;
  if (!key) throw new Error("OMDB_API_KEY is not configured in .env.local");
  return key;
}

/**
 * Download an image URL once and save it into `public/posters/{imdbID}.jpg`
 * so posters load instantaneously offline and never break.
 */
export async function cachePosterLocally(
  imdbID: string,
  posterUrl: string | undefined
): Promise<string | undefined> {
  if (!posterUrl || posterUrl === "N/A" || !/^https?:\/\//i.test(posterUrl)) {
    return undefined;
  }
  const safeId = imdbID.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return posterUrl;

  // On Vercel serverless, filesystem is read-only — prefer TMDB CDN or original URL
  if (process.env.VERCEL) {
    const tmdbKey = process.env.TMDB_API_KEY;
    if (tmdbKey && /^tt\d+$/i.test(safeId)) {
      try {
        const findRes = await fetch(
          `https://api.tmdb.org/3/find/${safeId}?api_key=${encodeURIComponent(tmdbKey)}&external_source=imdb_id`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (findRes.ok) {
          const findData = await findRes.json();
          const hit = findData.movie_results?.[0] || findData.tv_results?.[0];
          if (hit?.poster_path) {
            return `https://image.tmdb.org/t/p/w500${hit.poster_path}`;
          }
        }
      } catch {
        // Fall back to original URL
      }
    }
    return posterUrl;
  }

  const filePath = path.join(POSTERS_DIR, `${safeId}.jpg`);
  const publicUrl = `/posters/${safeId}.jpg`;

  try {
    await fs.access(filePath);
    return publicUrl;
  } catch {
    // Not cached yet — download it.
  }

  try {
    await fs.mkdir(POSTERS_DIR, { recursive: true });
    let downloadUrl = posterUrl;

    // Prefer TMDB's true 2:3 vertical w500 key-art poster when TMDB_API_KEY is configured
    const tmdbKey = process.env.TMDB_API_KEY;
    if (tmdbKey && /^tt\d+$/i.test(safeId)) {
      try {
        const findRes = await fetch(
          `https://api.tmdb.org/3/find/${safeId}?api_key=${encodeURIComponent(tmdbKey)}&external_source=imdb_id`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (findRes.ok) {
          const findData = await findRes.json();
          const hit = findData.movie_results?.[0] || findData.tv_results?.[0];
          if (hit?.poster_path) {
            downloadUrl = `https://image.tmdb.org/t/p/w500${hit.poster_path}`;
          }
        }
      } catch {
        // Fall back to original OMDb URL (unmodified, never break Amazon CR params)
      }
    }

    const res = await fetch(downloadUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return posterUrl;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1000) return posterUrl;
    await fs.writeFile(filePath, buf);
    return publicUrl;
  } catch {
    return posterUrl;
  }
}

export async function searchOmdb(
  query: string,
  type?: MediaType
): Promise<OmdbSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({
    apikey: getApiKey(),
    s: q,
  });
  if (type === "movie" || type === "series") {
    params.set("type", type);
  }
  const res = await fetch(`${OMDB_BASE}?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = await res.json();
  if (data.Response !== "True" || !Array.isArray(data.Search)) return [];

  return data.Search.filter(
    (item: { Type?: string }) => item.Type === "movie" || item.Type === "series"
  ).map((item: { imdbID: string; Title: string; Year: string; Type: MediaType; Poster?: string }) => ({
    imdbID: item.imdbID,
    title: item.Title,
    year: item.Year,
    type: item.Type,
    poster: item.Poster && item.Poster !== "N/A" ? item.Poster : null,
  }));
}

function parseYearRange(raw: string | undefined): { year: number; endYear?: number } {
  if (!raw) return { year: new Date().getFullYear() };
  const parts = raw.split(/[–-]/).map((p) => parseInt(p.trim(), 10));
  const year = !Number.isNaN(parts[0]) && parts[0] > 1800 ? parts[0] : new Date().getFullYear();
  const endYear = parts[1] && !Number.isNaN(parts[1]) && parts[1] > 1800 ? parts[1] : undefined;
  return { year, endYear };
}

function parseRuntime(raw: string | undefined, type: MediaType): number {
  if (!raw || raw === "N/A") return type === "series" ? 50 : 115;
  const n = parseInt(raw.replace(/[^0-9]/g, ""), 10);
  return !Number.isNaN(n) && n > 0 ? n : type === "series" ? 50 : 115;
}

async function fetchSeriesSeasons(
  imdbID: string,
  totalSeasons: number,
  startYear: number,
  avgRuntime: number
): Promise<SeasonItem[] | undefined> {
  if (!totalSeasons || totalSeasons <= 0) return undefined;
  const count = Math.min(totalSeasons, 12);
  const key = getApiKey();
  const seasons: SeasonItem[] = [];

  for (let s = 1; s <= count; s++) {
    try {
      const res = await fetch(
        `${OMDB_BASE}?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(imdbID)}&Season=${s}`,
        { cache: "no-store", signal: AbortSignal.timeout(8000) }
      );
      if (!res.ok) continue;
      const data = await res.json();
      if (data.Response === "True" && Array.isArray(data.Episodes) && data.Episodes.length > 0) {
        seasons.push({
          number: s,
          title: `Season ${s}`,
          year: startYear + s - 1,
          episodes: data.Episodes.map((ep: { Episode?: string; Title?: string }, idx: number) => ({
            number: parseInt(ep.Episode || String(idx + 1), 10) || idx + 1,
            title: ep.Title || `Episode ${idx + 1}`,
            runtimeMinutes: avgRuntime,
            watched: false,
          })),
        });
      }
    } catch {
      // Skip failing season gracefully
    }
  }
  return seasons.length > 0 ? seasons : undefined;
}

export interface OmdbDetailsPayload {
  externalId: string;
  title: string;
  type: MediaType;
  year: number;
  endYear?: number;
  runtimeMinutes: number;
  genres: string[];
  director: string;
  cast: string[];
  country: string;
  language: string;
  synopsis: string;
  awards: string[];
  communityRating: number;
  posterUrl?: string;
  seasons?: SeasonItem[];
  totalSeasons?: number;
}

export async function fetchOmdbDetails(
  lookup: { id?: string; title?: string; year?: number; type?: MediaType },
  options: { includeEpisodes?: boolean } = {}
): Promise<OmdbDetailsPayload | null> {
  const params = new URLSearchParams({
    apikey: getApiKey(),
    plot: "full",
  });
  if (lookup.id) {
    params.set("i", lookup.id);
  } else if (lookup.title) {
    params.set("t", lookup.title);
    if (lookup.year) params.set("y", String(lookup.year));
    if (lookup.type) params.set("type", lookup.type);
  } else {
    return null;
  }

  const res = await fetch(`${OMDB_BASE}?${params.toString()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (data.Response !== "True") return null;

  const mediaType: MediaType = data.Type === "series" ? "series" : "movie";
  const { year, endYear } = parseYearRange(data.Year);
  const runtimeMinutes = parseRuntime(data.Runtime, mediaType);

  const rawDirector =
    mediaType === "series"
      ? data.Writer && data.Writer !== "N/A"
        ? data.Writer
        : data.Director
      : data.Director && data.Director !== "N/A"
      ? data.Director
      : data.Writer;

  const genres =
    data.Genre && data.Genre !== "N/A"
      ? normalizeGenres(data.Genre.split(",").map((g: string) => g.trim()))
      : ["Drama"];

  const cast =
    data.Actors && data.Actors !== "N/A"
      ? data.Actors.split(",").map((a: string) => a.trim()).filter(Boolean)
      : [];

  const awards =
    data.Awards && data.Awards !== "N/A" ? [data.Awards] : [];

  const ratingNum = parseFloat(data.imdbRating);
  const communityRating = !Number.isNaN(ratingNum) ? ratingNum : 0;

  const posterUrl = await cachePosterLocally(data.imdbID, data.Poster);
  const totalSeasons =
    mediaType === "series" && data.totalSeasons && data.totalSeasons !== "N/A"
      ? parseInt(data.totalSeasons, 10) || undefined
      : undefined;

  let seasons: SeasonItem[] | undefined;
  if (mediaType === "series" && options.includeEpisodes && totalSeasons) {
    seasons = await fetchSeriesSeasons(data.imdbID, totalSeasons, year, runtimeMinutes);
  }

  return {
    externalId: data.imdbID,
    title: data.Title,
    type: mediaType,
    year,
    endYear,
    runtimeMinutes,
    genres,
    director: rawDirector && rawDirector !== "N/A" ? rawDirector : "Unknown",
    cast,
    country: data.Country && data.Country !== "N/A" ? data.Country : "—",
    language: data.Language && data.Language !== "N/A" ? data.Language : "English",
    synopsis: data.Plot && data.Plot !== "N/A" ? data.Plot : "",
    awards,
    communityRating,
    posterUrl,
    seasons,
    totalSeasons,
  };
}
