export type MediaType = "movie" | "series";

/**
 * Canonical 20-genre taxonomy used across the entire app,
 * forms, filters, CSV imports, and future TMDB/OMDb imports.
 */
export const CORE_GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Crime",
  "Drama",
  "Fantasy",
  "Horror",
  "Mystery",
  "Romance",
  "Sci-Fi",
  "Thriller",
  "Animation",
  "Documentary",
  "Biography",
  "Historical",
  "War",
  "Western",
  "Musical",
  "Family",
  "Sports",
] as const;

export type CoreGenre = (typeof CORE_GENRES)[number];

const GENRE_ALIASES: Record<string, CoreGenre[]> = {
  "action & adventure": ["Action", "Adventure"],
  "sci-fi & fantasy": ["Sci-Fi", "Fantasy"],
  "science fiction": ["Sci-Fi"],
  "war & politics": ["War", "Drama"],
  history: ["Historical"],
  period: ["Historical"],
  biopic: ["Biography"],
  "dark comedy": ["Comedy"],
  "romantic comedy": ["Romance", "Comedy"],
  "neo-noir": ["Crime", "Thriller"],
  noir: ["Crime", "Thriller"],
  superhero: ["Action", "Fantasy"],
  music: ["Musical"],
  sport: ["Sports"],
  medical: ["Drama"],
  psychological: ["Thriller"],
};

export function normalizeGenres(raw: string[]): CoreGenre[] {
  const coreSet = new Set<string>(CORE_GENRES);
  const out: CoreGenre[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (coreSet.has(trimmed)) {
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed as CoreGenre);
      }
      continue;
    }
    const mapped = GENRE_ALIASES[trimmed.toLowerCase()];
    if (mapped) {
      for (const m of mapped) {
        if (!seen.has(m)) {
          seen.add(m);
          out.push(m);
        }
      }
    }
  }
  return out.length > 0 ? out : ["Drama"];
}

export type WatchStatus =
  | "archive"
  | "watchlist"
  | "watching"
  | "completed"
  | "on_hold"
  | "dropped";

export type PosterMotif =
  | "lantern"
  | "horizon"
  | "corridor"
  | "neon-rain"
  | "stairs"
  | "fedora"
  | "curtain"
  | "eclipse"
  | "waves"
  | "tower"
  | "spiral"
  | "projector"
  | "flame"
  | "flame-pair"
  | "compass"
  | "orbit"
  | "mask"
  | "clockwork";

export interface PosterTheme {
  bgFrom: string;
  bgVia?: string;
  bgTo: string;
  accent: string;
  secondary: string;
  ink: string;
  motif: PosterMotif;
}

export interface EpisodeItem {
  number: number;
  title: string;
  runtimeMinutes: number;
  watched: boolean;
  watchedDate?: string;
}

export interface SeasonItem {
  number: number;
  title: string;
  year: number;
  episodes: EpisodeItem[];
}

export interface MediaItem {
  id: string;
  slug: string;
  catalogNo: string; // e.g., "001"
  title: string;
  originalTitle?: string;
  type: MediaType;
  year: number;
  endYear?: number;
  runtimeMinutes: number; // for movies: runtime; for series: average episode runtime
  genres: string[];
  director: string; // or creator / showrunner for series
  cast: string[];
  country: string;
  language: string;
  tagline: string;
  synopsis: string;
  awards: string[];
  tags: string[];
  status: WatchStatus;
  userRating: number | null; // 1–10 (half steps supported)
  communityRating: number; // reference rating (e.g., IMDb-like)
  favorite: boolean;
  rewatchCount: number;
  watchedDate: string | null; // YYYY-MM-DD
  review: string;
  personalNotes: string;
  posterUrl?: string;
  backdropUrl?: string;
  posterTheme: PosterTheme;
  seasons?: SeasonItem[];
  sourceProvider?: "manual" | "seed" | "tmdb" | "imdb_csv" | "letterboxd_csv";
  externalId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiaryEntry {
  id: string;
  mediaId: string;
  watchedDate: string; // YYYY-MM-DD
  rating: number | null;
  rewatch: boolean;
  note: string;
  seasonNumber?: number;
  episodeRange?: string; // e.g., "S1 · E1–E4"
  format?: "Theater" | "4K Blu-ray" | "35mm" | "Streaming" | "Home";
  createdAt: string;
}

export interface CustomList {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  itemIds: string[];
  curatorNote?: string;
  locked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  displayName: string;
  archiveTitle: string;
  defaultSort: "rating" | "year" | "title" | "added" | "runtime";
  showCommunityRatings: boolean;
  enableFilmGrain: boolean;
  // Extension placeholders for future backend / external API integrations
  activeProvider: "local" | "tmdb" | "omdb";
  tmdbApiKey?: string;
  omdbApiKey?: string;
}

export interface FavoriteArtist {
  slug: string;
  name: string;
  role?: string;
  gender?: number; // TMDB: 1 = female, 2 = male, 3 = non-binary, 0 = unknown
  knownForDepartment?: string; // TMDB: "Acting", "Directing", "Writing", etc.
  profileUrl?: string;
  tmdbId?: number;
  addedAt: string;
}

export interface ArchiveSnapshot {
  version: number;
  catalogVersion?: number;
  exportedAt: string;
  items: MediaItem[];
  diary: DiaryEntry[];
  lists: CustomList[];
  userLists?: CustomList[];
  editorLists?: CustomList[];
  favoriteArtists?: FavoriteArtist[];
  settings: UserSettings;
}

export interface EditorProfileItemState {
  id: string;
  status: WatchStatus;
  favorite?: boolean;
  userRating?: number | null;
  rewatchCount?: number;
  watchedDate?: string | null;
  personalNotes?: string;
  review?: string;
  tags?: string[];
  watchedEpisodes?: string[]; // "seasonNumber:episodeNumber"
}

export interface EditorProfileSnapshot {
  version: number;
  catalogVersion: number;
  updatedAt: string;
  userLists: CustomList[];
  diary: DiaryEntry[];
  favoriteArtists: FavoriteArtist[];
  settings?: UserSettings;
  shareHandle?: string;
  itemStates: EditorProfileItemState[];
}

export interface EditorProfileMeta {
  exists: boolean;
  version: number;
  catalogVersion: number;
  updatedAt: string | null;
  listCount: number;
  favoriteCount: number;
  diaryCount: number;
  artistCount: number;
  trackedCount: number;
}

export const STATUS_META: Record<
  WatchStatus,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  archive: {
    label: "In Archive",
    shortLabel: "Archive",
    color: "#5c4b3f",
    bg: "rgba(92, 75, 63, 0.12)",
    border: "rgba(92, 75, 63, 0.3)",
  },
  watchlist: {
    label: "Watchlist",
    shortLabel: "Queue",
    color: "#e6c98a",
    bg: "rgba(212, 175, 106, 0.12)",
    border: "rgba(212, 175, 106, 0.34)",
  },
  watching: {
    label: "Watching",
    shortLabel: "Now Playing",
    color: "#f2ead9",
    bg: "rgba(143, 45, 59, 0.28)",
    border: "rgba(182, 63, 79, 0.55)",
  },
  completed: {
    label: "Completed",
    shortLabel: "Screened",
    color: "#8cc5ae",
    bg: "rgba(60, 110, 92, 0.22)",
    border: "rgba(104, 168, 144, 0.4)",
  },
  on_hold: {
    label: "On Hold",
    shortLabel: "Intermission",
    color: "#c5b9a3",
    bg: "rgba(130, 118, 98, 0.16)",
    border: "rgba(197, 185, 163, 0.3)",
  },
  dropped: {
    label: "Dropped",
    shortLabel: "Walked Out",
    color: "#d4959c",
    bg: "rgba(110, 42, 48, 0.2)",
    border: "rgba(168, 82, 90, 0.32)",
  },
};
