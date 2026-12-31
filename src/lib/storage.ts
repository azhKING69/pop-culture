import {
  normalizeGenres,
  type ArchiveSnapshot,
  type CustomList,
  type DiaryEntry,
  type FavoriteArtist,
  type MediaItem,
  type PosterMotif,
  type PosterTheme,
  type UserSettings,
} from "@/types/media";
import { getNextCatalogNo, slugify } from "@/lib/format";
import {
  CATALOG_VERSION,
  DEFAULT_SETTINGS,
  SEED_DIARY,
  SEED_ITEMS,
  SEED_LISTS,
} from "@/lib/seed-data";
import { idbReadSnapshot, idbWriteSnapshot } from "@/lib/idb";

const STORAGE_KEY = "popculture_archive_v4";
export const ARCHIVE_VERSION = 4;
export const FAVORITES_LIST_ID = "favorites";

export function makeFavoritesList(): CustomList {
  const now = new Date().toISOString();
  return {
    id: FAVORITES_LIST_ID,
    slug: "favorites",
    name: "Favorites",
    subtitle: "Pinned",
    description: "",
    itemIds: [],
    locked: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function ensureFavoritesList(lists: CustomList[]): CustomList[] {
  const custom = lists.filter((l) => l.id !== FAVORITES_LIST_ID);
  const existing = lists.find((l) => l.id === FAVORITES_LIST_ID);
  const fav: CustomList = existing
    ? { ...existing, name: "Favorites", slug: "favorites", locked: true }
    : makeFavoritesList();
  return [fav, ...custom];
}

export const RETRO_POSTER_PALETTES: PosterTheme[] = [
  {
    bgFrom: "#431018",
    bgVia: "#73202b",
    bgTo: "#18080a",
    accent: "#e5c176",
    secondary: "#b8453c",
    ink: "#f6eddc",
    motif: "lantern",
  },
  {
    bgFrom: "#101f29",
    bgVia: "#214050",
    bgTo: "#0b141a",
    accent: "#dfc27e",
    secondary: "#659b99",
    ink: "#f3ece0",
    motif: "horizon",
  },
  {
    bgFrom: "#1a2015",
    bgVia: "#36442d",
    bgTo: "#0d110b",
    accent: "#e2c886",
    secondary: "#8c693e",
    ink: "#f4ede0",
    motif: "spiral",
  },
  {
    bgFrom: "#271b11",
    bgVia: "#5d3f22",
    bgTo: "#140e09",
    accent: "#eccf8a",
    secondary: "#9b4d32",
    ink: "#f6efe0",
    motif: "fedora",
  },
  {
    bgFrom: "#151226",
    bgVia: "#31234a",
    bgTo: "#0b0914",
    accent: "#e4be73",
    secondary: "#9d445d",
    ink: "#f5eee0",
    motif: "eclipse",
  },
];

export function pickPosterTheme(seedText: string, motifOverride?: PosterMotif): PosterTheme {
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  const base = RETRO_POSTER_PALETTES[hash % RETRO_POSTER_PALETTES.length];
  return motifOverride ? { ...base, motif: motifOverride } : { ...base };
}

const OLD_PLACEHOLDER_LISTS = new Map<string, string>([
  ["crime-and-power", "Crime & Power"],
  ["westeros-saga", "Westeros"],
  ["comic-universe", "Heroes & Antiheroes"],
  ["mind-benders", "Mind-Benders & Thrillers"],
]);

function itemNaturalKey(item: MediaItem): string {
  return `${item.type}:${item.title.trim().toLowerCase()}:${item.year}`;
}

export function mergeCatalogUpdate(
  existingItems: MediaItem[],
  existingLists: CustomList[],
  incomingItems: MediaItem[] = SEED_ITEMS,
  incomingLists: CustomList[] = SEED_LISTS
): { items: MediaItem[]; lists: CustomList[]; addedItems: number; addedLists: number } {
  const mergedItems = [...existingItems];
  const byExternalId = new Map<string, string>();
  const byNaturalKey = new Map<string, string>();

  for (const it of existingItems) {
    if (it.externalId) byExternalId.set(it.externalId, it.id);
    byNaturalKey.set(itemNaturalKey(it), it.id);
  }

  const seedIdToActualId = new Map<string, string>();
  let addedItems = 0;

  for (const seed of incomingItems) {
    const matchId =
      (seed.externalId && byExternalId.get(seed.externalId)) ||
      byNaturalKey.get(itemNaturalKey(seed));
    if (matchId) {
      seedIdToActualId.set(seed.id, matchId);
    } else {
      mergedItems.push(seed);
      seedIdToActualId.set(seed.id, seed.id);
      if (seed.externalId) byExternalId.set(seed.externalId, seed.id);
      byNaturalKey.set(itemNaturalKey(seed), seed.id);
      addedItems += 1;
    }
  }

  const cleanedLists = existingLists.filter((l) => {
    const oldName = OLD_PLACEHOLDER_LISTS.get(l.id);
    return !(oldName && l.name === oldName);
  });

  const mergedLists = [...cleanedLists];
  const listIndexById = new Map<string, number>();
  const existingListNames = new Set<string>();
  mergedLists.forEach((l, idx) => {
    listIndexById.set(l.id, idx);
    existingListNames.add(l.name.trim().toLowerCase());
  });

  let addedLists = 0;
  for (const seedList of incomingLists) {
    const mappedIds = Array.from(
      new Set(seedList.itemIds.map((id) => seedIdToActualId.get(id) || id))
    );
    const existingIdx = listIndexById.get(seedList.id);
    if (existingIdx !== undefined) {
      const current = mergedLists[existingIdx];
      const combined = Array.from(new Set([...current.itemIds, ...mappedIds]));
      if (combined.length !== current.itemIds.length) {
        mergedLists[existingIdx] = { ...current, itemIds: combined };
      }
      continue;
    }
    const lowerName = seedList.name.trim().toLowerCase();
    if (existingListNames.has(lowerName)) {
      continue;
    }
    listIndexById.set(seedList.id, mergedLists.length);
    existingListNames.add(lowerName);
    mergedLists.push({
      ...seedList,
      itemIds: mappedIds,
    });
    addedLists += 1;
  }

  return { items: mergedItems, lists: mergedLists, addedItems, addedLists };
}

function createEmptySeedSnapshot(): ArchiveSnapshot {
  return {
    version: ARCHIVE_VERSION,
    catalogVersion: CATALOG_VERSION,
    exportedAt: new Date().toISOString(),
    items: SEED_ITEMS,
    diary: SEED_DIARY,
    lists: SEED_LISTS,
    userLists: [makeFavoritesList()],
    editorLists: [],
    favoriteArtists: [],
    settings: DEFAULT_SETTINGS,
  };
}

function normalizeSnapshot(parsed: Partial<ArchiveSnapshot>): {
  snapshot: ArchiveSnapshot;
  didUpgradeCatalog: boolean;
} {
  const mergedSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
  if (!mergedSettings.archiveTitle || mergedSettings.archiveTitle === "MATINÉE") {
    mergedSettings.archiveTitle = "pop-culture";
  }
  const baseItems: MediaItem[] = Array.isArray(parsed.items)
    ? parsed.items.map((it) => ({ ...it, genres: normalizeGenres(it.genres || []) }))
    : SEED_ITEMS;
  const baseLists: CustomList[] = Array.isArray(parsed.lists)
    ? parsed.lists
    : SEED_LISTS;
  const parsedCatalogVersion = parsed.catalogVersion ?? 1;

  const didUpgradeCatalog = parsedCatalogVersion < CATALOG_VERSION;
  const synced = didUpgradeCatalog
    ? mergeCatalogUpdate(baseItems, baseLists)
    : { items: baseItems, lists: baseLists };

  return {
    didUpgradeCatalog,
    snapshot: {
      version: ARCHIVE_VERSION,
      catalogVersion: Math.max(parsedCatalogVersion, CATALOG_VERSION),
      exportedAt: parsed.exportedAt || new Date().toISOString(),
      items: synced.items,
      diary: Array.isArray(parsed.diary) ? parsed.diary : SEED_DIARY,
      lists: synced.lists,
      userLists: ensureFavoritesList(Array.isArray(parsed.userLists) ? parsed.userLists : []),
      editorLists: Array.isArray(parsed.editorLists) ? parsed.editorLists : [],
      favoriteArtists: Array.isArray(parsed.favoriteArtists) ? parsed.favoriteArtists : [],
      settings: mergedSettings,
    },
  };
}

export async function loadArchiveAsync(): Promise<ArchiveSnapshot> {
  if (typeof window === "undefined") {
    return createEmptySeedSnapshot();
  }

  // 1. Primary: read from IndexedDB (hundreds of MBs, fast async structured storage)
  try {
    const idbData = await idbReadSnapshot();
    if (idbData && Array.isArray(idbData.items)) {
      const { snapshot, didUpgradeCatalog } = normalizeSnapshot(idbData);
      if (didUpgradeCatalog) {
        void idbWriteSnapshot(snapshot);
      }
      return snapshot;
    }
  } catch {
    // Fall through to localStorage migration/fallback
  }

  // 2. One-time automatic migration from legacy localStorage into IndexedDB
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ArchiveSnapshot>;
      const { snapshot } = normalizeSnapshot(parsed);
      await idbWriteSnapshot(snapshot);
      return snapshot;
    }
  } catch {
    // Fall through to fresh seed snapshot
  }

  // 3. Brand-new visitor: seed once directly into IndexedDB
  const initial = createEmptySeedSnapshot();
  const wrote = await idbWriteSnapshot(initial);
  if (!wrote) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    } catch {
      // Ignore quota errors
    }
  }
  return initial;
}

export async function saveArchiveAsync(
  items: MediaItem[],
  diary: DiaryEntry[],
  lists: CustomList[],
  settings: UserSettings,
  userLists: CustomList[] = [makeFavoritesList()],
  catalogVersion: number = CATALOG_VERSION,
  editorLists: CustomList[] = [],
  favoriteArtists: FavoriteArtist[] = []
): Promise<void> {
  if (typeof window === "undefined") return;
  const payload: ArchiveSnapshot = {
    version: ARCHIVE_VERSION,
    catalogVersion,
    exportedAt: new Date().toISOString(),
    items,
    diary,
    lists,
    userLists: ensureFavoritesList(userLists),
    editorLists,
    favoriteArtists,
    settings,
  };
  const ok = await idbWriteSnapshot(payload);
  if (!ok) {
    // Rare fallback if IndexedDB is blocked (e.g. strict private browsing)
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors gracefully
    }
  }
}

export function loadArchive(): ArchiveSnapshot {
  if (typeof window === "undefined") return createEmptySeedSnapshot();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptySeedSnapshot();
    return normalizeSnapshot(JSON.parse(raw) as Partial<ArchiveSnapshot>).snapshot;
  } catch {
    return createEmptySeedSnapshot();
  }
}

export function saveArchive(
  items: MediaItem[],
  diary: DiaryEntry[],
  lists: CustomList[],
  settings: UserSettings,
  userLists: CustomList[] = [makeFavoritesList()],
  catalogVersion: number = CATALOG_VERSION,
  editorLists: CustomList[] = [],
  favoriteArtists: FavoriteArtist[] = []
): void {
  void saveArchiveAsync(items, diary, lists, settings, userLists, catalogVersion, editorLists, favoriteArtists);
}

export function exportArchiveJson(snapshot: ArchiveSnapshot): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `matinee-archive-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Robust RFC-4180-style CSV parser for IMDb and Letterboxd exports.
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export interface CsvImportResult {
  formatDetected: "imdb" | "letterboxd" | "generic";
  items: MediaItem[];
  skipped: number;
}

export function importMediaFromCsv(
  csvText: string,
  existingItems: MediaItem[]
): CsvImportResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { formatDetected: "generic", items: [], skipped: 0 };
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const isImdb = headers.includes("const") || headers.includes("title type") || headers.includes("your rating");
  const isLetterboxd = headers.includes("letterboxd uri") || headers.includes("watched date");
  const formatDetected = isImdb ? "imdb" : isLetterboxd ? "letterboxd" : "generic";

  const idx = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const titleCol = idx("title", "name");
  const yearCol = idx("year");
  const ratingCol = idx("your rating", "rating");
  const imdbRatingCol = idx("imdb rating");
  const typeCol = idx("title type", "type");
  const directorCol = idx("directors", "director");
  const genresCol = idx("genres", "genre");
  const runtimeCol = idx("runtime");
  const dateCol = idx("date rated", "watched date", "date");
  const reviewCol = idx("review", "notes");
  const constCol = idx("const");

  const existingKeys = new Set(
    existingItems.map((it) => `${it.title.toLowerCase()}__${it.year}`)
  );

  const imported: MediaItem[] = [];
  let skipped = 0;
  let runningItems = [...existingItems];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const title = titleCol >= 0 ? row[titleCol] : "";
    if (!title) {
      skipped += 1;
      continue;
    }
    const yearRaw = yearCol >= 0 ? parseInt(row[yearCol], 10) : 0;
    const year = Number.isNaN(yearRaw) || yearRaw < 1880 ? new Date().getFullYear() : yearRaw;

    const dedupeKey = `${title.toLowerCase()}__${year}`;
    if (existingKeys.has(dedupeKey)) {
      skipped += 1;
      continue;
    }

    const rawType = typeCol >= 0 ? (row[typeCol] || "").toLowerCase() : "";
    const type = rawType.includes("tv") || rawType.includes("series") ? "series" : "movie";

    let userRating: number | null = null;
    if (ratingCol >= 0 && row[ratingCol]) {
      const n = parseFloat(row[ratingCol]);
      if (!Number.isNaN(n) && n > 0) {
        // Letterboxd ratings are out of 5; convert to 10-point scale
        userRating = isLetterboxd && n <= 5 ? Math.round(n * 2 * 10) / 10 : Math.min(10, n);
      }
    }

    const communityRaw = imdbRatingCol >= 0 ? parseFloat(row[imdbRatingCol]) : NaN;
    const communityRating = !Number.isNaN(communityRaw) ? communityRaw : userRating ?? 7.5;

    const director = directorCol >= 0 && row[directorCol] ? row[directorCol] : "Unknown Director";
    const genres =
      genresCol >= 0 && row[genresCol]
        ? normalizeGenres(row[genresCol].split(",").slice(0, 6)).slice(0, 4)
        : ["Drama"];

    const runtimeRaw = runtimeCol >= 0 ? parseInt(row[runtimeCol], 10) : NaN;
    const runtimeMinutes = !Number.isNaN(runtimeRaw) && runtimeRaw > 0 ? runtimeRaw : type === "series" ? 48 : 110;

    const rawDate = dateCol >= 0 && row[dateCol] ? row[dateCol].slice(0, 10) : null;
    const watchedDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

    const now = new Date().toISOString();
    const baseSlug = slugify(`${title}-${year}`) || `title-${r}`;
    const newItem: MediaItem = {
      id: `${baseSlug}-${Date.now()}-${r}`,
      slug: baseSlug,
      catalogNo: getNextCatalogNo(runningItems),
      title,
      type,
      year,
      runtimeMinutes,
      genres,
      director,
      cast: [],
      country: "—",
      language: "—",
      tagline: "",
      synopsis: `Imported from ${formatDetected.toUpperCase()} CSV archive.`,
      awards: [],
      tags: ["Imported", formatDetected.toUpperCase()],
      status: watchedDate || userRating ? "completed" : "watchlist",
      userRating,
      communityRating,
      favorite: (userRating ?? 0) >= 9.5,
      rewatchCount: 0,
      watchedDate,
      review: reviewCol >= 0 ? row[reviewCol] || "" : "",
      personalNotes: "",
      posterTheme: pickPosterTheme(title),
      sourceProvider: isImdb ? "imdb_csv" : isLetterboxd ? "letterboxd_csv" : "manual",
      externalId: constCol >= 0 ? row[constCol] || undefined : undefined,
      createdAt: now,
      updatedAt: now,
    };

    imported.push(newItem);
    runningItems.push(newItem);
    existingKeys.add(dedupeKey);
  }

  return { formatDetected, items: imported, skipped };
}
