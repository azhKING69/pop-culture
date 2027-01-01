import type {
  CustomList,
  DiaryEntry,
  EditorProfileItemState,
  EditorProfileMeta,
  EditorProfileSnapshot,
  FavoriteArtist,
  MediaItem,
  UserSettings,
} from "@/types/media";
import { FAVORITES_LIST_ID, makeFavoritesList } from "@/lib/storage";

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
 * Extracts only the Editor's personal overlay (tiny ~14 KB doc instead of 12+ MB backup).
 * Always auto-derives `Favorites.itemIds` from items with `favorite === true`.
 */
export function buildEditorProfileSnapshot(params: {
  items: MediaItem[];
  userLists: CustomList[];
  diary: DiaryEntry[];
  favoriteArtists: FavoriteArtist[];
  settings?: UserSettings;
  shareHandle?: string;
  catalogVersion: number;
  version: number;
  updatedAt?: string;
}): EditorProfileSnapshot {
  const {
    items,
    userLists,
    diary,
    favoriteArtists,
    settings,
    shareHandle,
    catalogVersion,
    version,
    updatedAt = new Date().toISOString(),
  } = params;

  const validIds = new Set(items.map((i) => i.id));
  const favoriteIds: string[] = [];
  const itemStates: EditorProfileItemState[] = [];

  for (const it of items) {
    if (it.favorite) favoriteIds.push(it.id);

    const watchedEpisodes: string[] = [];
    if (Array.isArray(it.seasons)) {
      for (const s of it.seasons) {
        for (const ep of s.episodes || []) {
          if (ep.watched) watchedEpisodes.push(`${s.number}:${ep.number}`);
        }
      }
    }

    const hasPersonalData =
      (it.status && it.status !== "archive") ||
      Boolean(it.favorite) ||
      (typeof it.userRating === "number" && it.userRating > 0) ||
      (it.rewatchCount || 0) > 0 ||
      Boolean(it.watchedDate) ||
      Boolean(it.personalNotes && it.personalNotes.trim()) ||
      Boolean(it.review && it.review.trim()) ||
      (Array.isArray(it.tags) && it.tags.length > 0) ||
      watchedEpisodes.length > 0;

    if (!hasPersonalData) continue;

    const state: EditorProfileItemState = {
      id: it.id,
      status: it.status || "archive",
      ...(it.favorite ? { favorite: true } : {}),
      ...(typeof it.userRating === "number" && it.userRating > 0
        ? { userRating: it.userRating }
        : {}),
      ...((it.rewatchCount || 0) > 0 ? { rewatchCount: it.rewatchCount } : {}),
      ...(it.watchedDate ? { watchedDate: it.watchedDate } : {}),
      ...(it.personalNotes && it.personalNotes.trim()
        ? { personalNotes: it.personalNotes }
        : {}),
      ...(it.review && it.review.trim() ? { review: it.review } : {}),
      ...(Array.isArray(it.tags) && it.tags.length > 0 ? { tags: it.tags } : {}),
      ...(watchedEpisodes.length > 0 ? { watchedEpisodes } : {}),
    };
    itemStates.push(state);
  }

  const dedupFavIds = Array.from(new Set(favoriteIds));
  const existingFav = userLists.find((l) => l.id === FAVORITES_LIST_ID);
  const customLists = userLists
    .filter((l) => l.id !== FAVORITES_LIST_ID)
    .map((l) => ({
      ...l,
      itemIds: Array.from(
        new Set((l.itemIds || []).filter((id) => validIds.has(id)))
      ),
    }));

  const syncedUserLists: CustomList[] = [
    {
      ...(existingFav || makeFavoritesList()),
      id: FAVORITES_LIST_ID,
      slug: "favorites",
      name: "Favorites",
      subtitle: existingFav?.subtitle || "Pinned",
      description: existingFav?.description || "",
      locked: true,
      itemIds: dedupFavIds,
      createdAt: existingFav?.createdAt || updatedAt,
      updatedAt: existingFav?.updatedAt || updatedAt,
    },
    ...customLists,
  ];

  const cleanDiary = (Array.isArray(diary) ? diary : []).filter(
    (d) => d && d.id && d.mediaId
  );

  const cleanArtists = (Array.isArray(favoriteArtists) ? favoriteArtists : []).filter(
    (a) => a && a.slug && a.name
  );

  return stripUndefinedDeep({
    version,
    catalogVersion,
    updatedAt,
    userLists: syncedUserLists,
    diary: cleanDiary,
    favoriteArtists: cleanArtists,
    ...(settings ? { settings } : {}),
    ...(shareHandle !== undefined ? { shareHandle } : {}),
    itemStates,
  });
}

function canonicalizeValue(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  if (val && typeof val === "object") {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) sorted[k] = canonicalizeValue(v);
    }
    return sorted;
  }
  return val;
}

function hash64Hex(str: string): string {
  // Pure-JS deterministic 64-bit hash (cyrb53 pair) so client & server match identically.
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Computes a tiny deterministic hash of the Editor's personal profile content,
 * ignoring volatile version/timestamp fields and preserving custom list order.
 */
export function hashEditorProfile(
  profile: EditorProfileSnapshot | null | undefined
): string | null {
  if (!profile) return null;

  const lists = (Array.isArray(profile.userLists) ? profile.userLists : []).map((l) => {
    const isFav = l.id === FAVORITES_LIST_ID || Boolean(l.locked);
    const ids = Array.isArray(l.itemIds) ? [...l.itemIds] : [];
    if (isFav) ids.sort();
    return {
      id: l.id,
      slug: l.slug || "",
      name: l.name || "",
      subtitle: l.subtitle || "",
      description: l.description || "",
      locked: Boolean(l.locked),
      itemIds: ids,
    };
  });

  const itemStates = (Array.isArray(profile.itemStates) ? profile.itemStates : [])
    .map((s) => ({
      id: s.id,
      status: s.status || "archive",
      favorite: Boolean(s.favorite),
      userRating: typeof s.userRating === "number" && s.userRating > 0 ? s.userRating : null,
      rewatchCount: s.rewatchCount || 0,
      watchedDate: s.watchedDate || null,
      personalNotes: s.personalNotes?.trim() || "",
      review: s.review?.trim() || "",
      tags: Array.isArray(s.tags) ? [...s.tags].sort() : [],
      watchedEpisodes: Array.isArray(s.watchedEpisodes) ? [...s.watchedEpisodes].sort() : [],
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const diary = (Array.isArray(profile.diary) ? profile.diary : [])
    .map((d) => canonicalizeValue(d))
    .sort((a, b) =>
      String((a as { id?: string }).id || "").localeCompare(
        String((b as { id?: string }).id || "")
      )
    );

  const favoriteArtists = (Array.isArray(profile.favoriteArtists) ? profile.favoriteArtists : [])
    .map((a) => ({
      slug: a.slug,
      name: a.name,
      role: a.role || "",
      tmdbId: a.tmdbId ?? null,
      gender: a.gender ?? null,
      knownForDepartment: a.knownForDepartment || "",
      profileUrl: a.profileUrl || "",
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  const payload = JSON.stringify({
    userLists: lists,
    itemStates,
    diary,
    favoriteArtists,
    settings: profile.settings ? canonicalizeValue(profile.settings) : null,
    shareHandle: profile.shareHandle || "",
  });

  return hash64Hex(payload);
}

/**
 * Computes lightweight summary metadata for UI lock/confirmation badges without
 * exposing private diary notes or ratings before authentication.
 */
export function summarizeEditorProfile(
  profile: EditorProfileSnapshot | null | undefined
): EditorProfileMeta {
  if (!profile) {
    return {
      exists: false,
      version: 0,
      catalogVersion: 0,
      updatedAt: null,
      listCount: 0,
      favoriteCount: 0,
      diaryCount: 0,
      artistCount: 0,
      trackedCount: 0,
    };
  }
  const favoriteCount = (profile.itemStates || []).filter((s) => s.favorite).length;
  return {
    exists: true,
    version: Number(profile.version) || 1,
    catalogVersion: Number(profile.catalogVersion) || 0,
    updatedAt: profile.updatedAt || null,
    listCount: Array.isArray(profile.userLists) ? profile.userLists.length : 0,
    favoriteCount,
    diaryCount: Array.isArray(profile.diary) ? profile.diary.length : 0,
    artistCount: Array.isArray(profile.favoriteArtists) ? profile.favoriteArtists.length : 0,
    trackedCount: Array.isArray(profile.itemStates) ? profile.itemStates.length : 0,
  };
}

/**
 * Applies an exact mirror (Option B) of the Editor's Profile onto a browser's local catalog.
 * Any item not present in `profile.itemStates` is cleanly reset to `archive` / no personal data.
 */
export function applyEditorProfileToItems(
  items: MediaItem[],
  profile: EditorProfileSnapshot
): MediaItem[] {
  const stateById = new Map((profile.itemStates || []).map((s) => [s.id, s]));
  const now = new Date().toISOString();

  return items.map((it) => {
    const st = stateById.get(it.id);
    if (!st) {
      const needsClear =
        it.status !== "archive" ||
        it.favorite ||
        (it.userRating !== null && it.userRating !== undefined) ||
        (it.rewatchCount || 0) > 0 ||
        Boolean(it.watchedDate) ||
        Boolean(it.personalNotes) ||
        Boolean(it.review) ||
        (it.seasons?.some((s) => s.episodes.some((ep) => ep.watched)) ?? false);

      if (!needsClear) return it;

      return {
        ...it,
        status: "archive",
        favorite: false,
        userRating: null,
        rewatchCount: 0,
        watchedDate: null,
        personalNotes: "",
        review: "",
        seasons: it.seasons?.map((s) => ({
          ...s,
          episodes: s.episodes.map((ep) => ({
            ...ep,
            watched: false,
            watchedDate: undefined,
          })),
        })),
        updatedAt: now,
      };
    }

    const watchedSet = new Set(st.watchedEpisodes || []);
    return {
      ...it,
      status: st.status || "archive",
      favorite: Boolean(st.favorite),
      userRating: typeof st.userRating === "number" && st.userRating > 0 ? st.userRating : null,
      rewatchCount: st.rewatchCount || 0,
      watchedDate: st.watchedDate || null,
      personalNotes: st.personalNotes || "",
      review: st.review || "",
      ...(Array.isArray(st.tags) && st.tags.length > 0 ? { tags: st.tags } : {}),
      seasons: it.seasons?.map((s) => ({
        ...s,
        episodes: s.episodes.map((ep) => ({
          ...ep,
          watched: watchedSet.has(`${s.number}:${ep.number}`),
        })),
      })),
      updatedAt: now,
    };
  });
}
