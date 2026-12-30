import type { CustomList, MediaItem } from "@/types/media";

/**
 * Strips all personal user data so published catalog entries always start
 * completely clean (Archive only, no ratings/favorites/progress/notes),
 * while snapshotting the owner's `My Lists` (including `Favorites`) into
 * a separate read-only `editorLists` array for everyone to browse.
 */
export function sanitizeCatalogPayload(
  rawItems: MediaItem[],
  rawLists: CustomList[],
  rawUserLists: CustomList[] = []
): { items: MediaItem[]; lists: CustomList[]; editorLists: CustomList[] } {
  const sourceItems = Array.isArray(rawItems) ? rawItems : [];
  const favoriteIds = sourceItems.filter((it) => it.favorite).map((it) => it.id);

  const items: MediaItem[] = sourceItems.map((it) => {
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
  const cleanListArray = (arr: CustomList[]): CustomList[] =>
    (Array.isArray(arr) ? arr : []).map((l) => ({
      id: l.id,
      slug: l.slug,
      name: l.name,
      subtitle: l.subtitle || "",
      description: l.description || "",
      ...(l.locked ? { locked: true } : {}),
      itemIds: Array.from(
        new Set((Array.isArray(l.itemIds) ? l.itemIds : []).filter((id) => itemIdSet.has(id)))
      ),
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
    }));

  const lists = cleanListArray(rawLists);

  // Build Editor's lists snapshot (keep Favorites pinned first, populated with owner's favorites)
  const rawEditors = Array.isArray(rawUserLists) ? rawUserLists : [];
  const favSource = rawEditors.find((l) => l.id === "favorites");
  const customEditors = rawEditors.filter((l) => l.id !== "favorites");
  const now = new Date().toISOString();

  const mergedFavIds = Array.from(
    new Set([...(favSource?.itemIds || []), ...favoriteIds].filter((id) => itemIdSet.has(id)))
  );

  const editorLists: CustomList[] = [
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
    ...cleanListArray(customEditors),
  ];

  return { items, lists, editorLists };
}

export const CATALOG_CHUNK_SIZE = 150;
