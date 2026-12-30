import fs from "fs/promises";
import path from "path";
import { normalizeGenres, type MediaType, type SeasonItem } from "@/types/media";

const TMDB_BASE = "https://api.tmdb.org/3";
const TMDB_IMG_W500 = "https://image.tmdb.org/t/p/w500";
const POSTERS_DIR = path.join(process.cwd(), "public", "posters");

export interface TmdbSearchHit {
  tmdbId: number;
  title: string;
  year: string;
  type: MediaType;
  poster: string | null;
}

function getTmdbKey(): string {
  const key = process.env.TMDB_API_KEY;
  if (!key) throw new Error("TMDB_API_KEY is not configured in .env.local");
  return key;
}

async function cacheTmdbPoster(
  fileKey: string,
  posterPath: string | null | undefined
): Promise<string | undefined> {
  if (!posterPath) return undefined;
  const cdnUrl = `${TMDB_IMG_W500}${posterPath}`;

  // On Vercel serverless, filesystem is read-only/ephemeral — serve fast TMDB CDN directly
  if (process.env.VERCEL) {
    return cdnUrl;
  }

  const safeKey = fileKey.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeKey) return cdnUrl;

  const filename = `${safeKey}.jpg`;
  const filePath = path.join(POSTERS_DIR, filename);
  // Served via /api/poster/[filename] locally so runtime-downloaded posters load immediately
  const serveUrl = `/api/poster/${filename}`;

  try {
    await fs.access(filePath);
    return serveUrl;
  } catch {
    // Download from TMDB once
  }

  try {
    await fs.mkdir(POSTERS_DIR, { recursive: true });
    const res = await fetch(cdnUrl, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return cdnUrl;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1000) return cdnUrl;
    await fs.writeFile(filePath, buf);
    return serveUrl;
  } catch {
    return cdnUrl;
  }
}

export async function searchTmdb(
  query: string,
  page = 1
): Promise<{ results: TmdbSearchHit[]; page: number; totalPages: number }> {
  const q = query.trim();
  if (q.length < 2) return { results: [], page: 1, totalPages: 1 };
  const safePage = Math.max(1, Math.min(10, Math.floor(page) || 1));
  const params = new URLSearchParams({
    api_key: getTmdbKey(),
    query: q,
    include_adult: "false",
    page: String(safePage),
  });
  const res = await fetch(`${TMDB_BASE}/search/multi?${params.toString()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return { results: [], page: safePage, totalPages: safePage };
  const data = await res.json();
  if (!Array.isArray(data.results)) {
    return { results: [], page: safePage, totalPages: safePage };
  }

  const results = data.results
    .filter((r: { media_type?: string }) => r.media_type === "movie" || r.media_type === "tv")
    .map(
      (r: {
        id: number;
        media_type: "movie" | "tv";
        title?: string;
        name?: string;
        release_date?: string;
        first_air_date?: string;
        poster_path?: string | null;
      }) => {
        const type: MediaType = r.media_type === "tv" ? "series" : "movie";
        const dateStr = r.release_date || r.first_air_date || "";
        return {
          tmdbId: r.id,
          title: r.title || r.name || "Untitled",
          year: dateStr ? dateStr.slice(0, 4) : "—",
          type,
          poster: r.poster_path ? `${TMDB_IMG_W500}${r.poster_path}` : null,
        };
      }
    );

  return {
    results,
    page: Number(data.page) || safePage,
    totalPages: Number(data.total_pages) || safePage,
  };
}

export interface TmdbDetailsPayload {
  externalId: string;
  title: string;
  originalTitle?: string;
  type: MediaType;
  year: number;
  endYear?: number;
  runtimeMinutes: number;
  genres: string[];
  director: string;
  cast: string[];
  country: string;
  language: string;
  tagline: string;
  synopsis: string;
  communityRating: number;
  posterUrl?: string;
  backdropUrl?: string;
  seasons?: SeasonItem[];
  totalSeasons?: number;
}

export async function fetchTmdbDetails(
  tmdbId: number,
  type: MediaType,
  includeEpisodes = true
): Promise<TmdbDetailsPayload | null> {
  const key = getTmdbKey();
  const endpoint = type === "series" ? "tv" : "movie";
  const res = await fetch(
    `${TMDB_BASE}/${endpoint}/${tmdbId}?api_key=${encodeURIComponent(key)}&append_to_response=credits,external_ids`,
    { cache: "no-store", signal: AbortSignal.timeout(10000) }
  );
  if (!res.ok) return null;
  const d = await res.json();

  const imdbId: string | undefined = d.external_ids?.imdb_id || d.imdb_id || undefined;
  const fileKey = imdbId || `tmdb_${endpoint}_${tmdbId}`;
  const posterUrl = await cacheTmdbPoster(fileKey, d.poster_path);

  const rawDate: string = d.release_date || d.first_air_date || "";
  const year = rawDate ? parseInt(rawDate.slice(0, 4), 10) : new Date().getFullYear();
  const endYear =
    type === "series" && d.status === "Ended" && d.last_air_date
      ? parseInt(String(d.last_air_date).slice(0, 4), 10) || undefined
      : undefined;

  const runtimeMinutes =
    type === "movie"
      ? Number(d.runtime) || 115
      : Array.isArray(d.episode_run_time) && d.episode_run_time[0]
      ? Number(d.episode_run_time[0])
      : 50;

  const rawGenres: string[] = Array.isArray(d.genres)
    ? d.genres.map((g: { name: string }) => g.name)
    : [];
  const genres = normalizeGenres(rawGenres);

  let director = "Unknown";
  if (type === "series") {
    if (Array.isArray(d.created_by) && d.created_by.length > 0) {
      director = d.created_by.map((c: { name: string }) => c.name).slice(0, 3).join(", ");
    }
  } else if (Array.isArray(d.credits?.crew)) {
    const dirs = d.credits.crew
      .filter((c: { job?: string }) => c.job === "Director")
      .map((c: { name: string }) => c.name);
    if (dirs.length > 0) director = dirs.slice(0, 2).join(", ");
  }

  const cast: string[] = Array.isArray(d.credits?.cast)
    ? d.credits.cast.slice(0, 6).map((c: { name: string }) => c.name)
    : [];

  const country =
    Array.isArray(d.production_countries) && d.production_countries.length > 0
      ? d.production_countries.map((c: { name: string }) => c.name).slice(0, 2).join(", ")
      : "—";

  const language =
    Array.isArray(d.spoken_languages) && d.spoken_languages.length > 0
      ? d.spoken_languages[0].english_name || d.spoken_languages[0].name || "English"
      : "English";

  const communityRating =
    typeof d.vote_average === "number" && d.vote_average > 0
      ? Math.round(d.vote_average * 10) / 10
      : 0;

  // Real season + episode lists from TMDB (zero OMDb quota used!)
  let seasons: SeasonItem[] | undefined;
  if (type === "series" && includeEpisodes && Array.isArray(d.seasons)) {
    const realSeasons = d.seasons.filter((s: { season_number: number }) => s.season_number > 0).slice(0, 12);
    const fetched: SeasonItem[] = [];
    for (const s of realSeasons) {
      try {
        const sRes = await fetch(
          `${TMDB_BASE}/tv/${tmdbId}/season/${s.season_number}?api_key=${encodeURIComponent(key)}`,
          { cache: "no-store", signal: AbortSignal.timeout(7000) }
        );
        if (!sRes.ok) continue;
        const sData = await sRes.json();
        if (Array.isArray(sData.episodes) && sData.episodes.length > 0) {
          fetched.push({
            number: s.season_number,
            title: s.name || `Season ${s.season_number}`,
            year: s.air_date ? parseInt(String(s.air_date).slice(0, 4), 10) || year : year,
            episodes: sData.episodes.map(
              (ep: { episode_number: number; name?: string; runtime?: number }) => ({
                number: ep.episode_number,
                title: ep.name || `Episode ${ep.episode_number}`,
                runtimeMinutes: ep.runtime || runtimeMinutes,
                watched: false,
              })
            ),
          });
        }
      } catch {
        // Fallback to count if season call fails
      }
    }
    if (fetched.length > 0) seasons = fetched;
  }

  return {
    externalId: fileKey,
    title: d.title || d.name || "Untitled",
    originalTitle:
      d.original_title && d.original_title !== d.title
        ? d.original_title
        : d.original_name && d.original_name !== d.name
        ? d.original_name
        : undefined,
    type,
    year,
    endYear,
    runtimeMinutes,
    genres,
    director,
    cast,
    country,
    language,
    tagline: d.tagline || "",
    synopsis: d.overview || "",
    communityRating,
    posterUrl,
    backdropUrl: d.backdrop_path ? `https://image.tmdb.org/t/p/w1280${d.backdrop_path}` : undefined,
    seasons,
    totalSeasons: d.number_of_seasons || undefined,
  };
}
