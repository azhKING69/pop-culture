import type { CustomList, MediaItem } from "@/types/media";

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Strips all personal user data from a single media item so published catalog
 * entries always stay clean (Archive only, no ratings/favorites/progress/notes).
 */
export function sanitizeCatalogItem(it: MediaItem): MediaItem {
  let posterUrl = it.posterUrl || undefined;
  if (posterUrl && posterUrl.startsWith("/api/poster/")) {
    posterUrl = posterUrl.replace("/api/poster/", "/posters/");
  }

  const cleanSeasons = Array.isArray(it.seasons)
    ? it.seasons.map((s) => ({
        ...s,
        episodes: Array.isArray(s.episodes)
          ? s.episodes.map((ep) => ({
              number: ep.number,
              title: ep.title,
              runtimeMinutes: ep.runtimeMinutes,
              watched: false,
            }))
          : [],
      }))
    : undefined;

  const base: MediaItem = {
    ...it,
    status: "archive",
    userRating: null,
    favorite: false,
    rewatchCount: 0,
    watchedDate: null,
    review: "",
    personalNotes: "",
  };

  if (posterUrl) {
    base.posterUrl = posterUrl;
  } else {
    delete base.posterUrl;
  }

  if (cleanSeasons) {
    base.seasons = cleanSeasons;
  } else {
    delete base.seasons;
  }

  return stripUndefinedDeep(base);
}

export function sanitizeListArray(
  arr: CustomList[],
  validItemIds: Set<string>
): CustomList[] {
  return (Array.isArray(arr) ? arr : []).map((l) => ({
    id: l.id,
    slug: l.slug,
    name: l.name,
    subtitle: l.subtitle || "",
    description: l.description || "",
    ...(l.locked ? { locked: true } : {}),
    itemIds: Array.from(
      new Set((Array.isArray(l.itemIds) ? l.itemIds : []).filter((id) => validItemIds.has(id)))
    ),
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  }));
}

export function buildEditorListsSnapshot(
  rawItems: MediaItem[],
  rawUserLists: CustomList[],
  validItemIds: Set<string>
): CustomList[] {
  const favoriteIds = (Array.isArray(rawItems) ? rawItems : [])
    .filter((it) => it.favorite)
    .map((it) => it.id);
  const rawEditors = Array.isArray(rawUserLists) ? rawUserLists : [];
  const favSource = rawEditors.find((l) => l.id === "favorites");
  const customEditors = rawEditors.filter((l) => l.id !== "favorites");
  const now = new Date().toISOString();

  const mergedFavIds = Array.from(
    new Set(
      [...(favSource?.itemIds || []), ...favoriteIds].filter((id) =>
        validItemIds.has(id)
      )
    )
  );

  return [
    ...(mergedFavIds.length > 0 || favSource
      ? [
          {
            id: "favorites",
            slug: "favorites",
            name: "Favorites",
            subtitle: "Editor's Picks",
            description: favSource?.description || "",
            locked: true,
            itemIds: mergedFavIds,
            createdAt: favSource?.createdAt || now,
            updatedAt: now,
          },
        ]
      : []),
    ...sanitizeListArray(customEditors, validItemIds),
  ];
}

export function itemContentSignature(it: MediaItem): string {
  const clean = sanitizeCatalogItem(it);
  return JSON.stringify({
    id: clean.id,
    slug: clean.slug,
    title: clean.title,
    originalTitle: clean.originalTitle || "",
    type: clean.type,
    year: clean.year,
    endYear: clean.endYear || null,
    runtimeMinutes: clean.runtimeMinutes,
    genres: clean.genres,
    director: clean.director,
    cast: clean.cast,
    country: clean.country,
    language: clean.language,
    tagline: clean.tagline,
    synopsis: clean.synopsis,
    awards: clean.awards,
    tags: clean.tags,
    communityRating: clean.communityRating,
    posterUrl: clean.posterUrl || "",
    backdropUrl: clean.backdropUrl || "",
    externalId: clean.externalId || "",
    seasons: clean.seasons || null,
  });
}

export function listsContentSignature(lists: CustomList[]): string {
  // Preserve array order so Editor's list reordering is detected as a publishable diff.
  return JSON.stringify(
    lists.map((l) => ({
      id: l.id,
      name: l.name,
      subtitle: l.subtitle || "",
      description: l.description || "",
      itemIds: [...(l.itemIds || [])].sort(),
    }))
  );
}

export const CATALOG_CHUNK_SIZE = 150;
