import type { CustomList, MediaItem } from "@/types/media";

/**
 * Strips all personal user data so published catalog entries always start
 * completely clean (Archive only, no ratings/favorites/progress/notes).
 */
export function sanitizeCatalogPayload(
  rawItems: MediaItem[],
  rawLists: CustomList[]
): { items: MediaItem[]; lists: CustomList[] } {
  const items: MediaItem[] = (Array.isArray(rawItems) ? rawItems : []).map((it) => {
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

    return {
      ...it,
      posterUrl,
      status: "archive",
      userRating: null,
      favorite: false,
      rewatchCount: 0,
      watchedDate: null,
      review: "",
      personalNotes: "",
      ...(cleanSeasons ? { seasons: cleanSeasons } : {}),
    };
  });

  const itemIdSet = new Set(items.map((i) => i.id));
  const lists: CustomList[] = (Array.isArray(rawLists) ? rawLists : []).map((l) => ({
    id: l.id,
    slug: l.slug,
    name: l.name,
    subtitle: l.subtitle || "",
    description: l.description || "",
    itemIds: Array.from(
      new Set((Array.isArray(l.itemIds) ? l.itemIds : []).filter((id) => itemIdSet.has(id)))
    ),
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  }));

  return { items, lists };
}

export const CATALOG_CHUNK_SIZE = 150;
