"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  STATUS_META,
  type ArchiveSnapshot,
  type CustomList,
  type DiaryEntry,
  type EditorProfileSnapshot,
  type FavoriteArtist,
  type MediaItem,
  type SeasonItem,
  type UserSettings,
  type WatchStatus,
} from "@/types/media";
import { buildEmptySeasons, getNextCatalogNo, slugify, splitPeople } from "@/lib/format";
import {
  CATALOG_VERSION,
  DEFAULT_SETTINGS,
  SEED_DIARY,
  SEED_ITEMS,
  SEED_LISTS,
} from "@/lib/seed-data";
import { fetchRemoteCatalogChunked, type RemoteCatalogMeta } from "@/lib/catalog-fetch";
import { applyEditorProfileToItems } from "@/lib/editor-profile";
import {
  ARCHIVE_VERSION,
  FAVORITES_LIST_ID,
  ensureFavoritesList,
  exportArchiveJson,
  importMediaFromCsv,
  loadArchiveAsync,
  makeFavoritesList,
  mergeCatalogUpdate,
  pickPosterTheme,
  saveArchiveAsync,
  type CsvImportResult,
} from "@/lib/storage";

export interface ToastMessage {
  id: string;
  text: string;
  tone?: "brass" | "crimson" | "emerald";
}

export interface AddMediaInput {
  title: string;
  originalTitle?: string;
  type: "movie" | "series";
  year: number;
  endYear?: number;
  runtimeMinutes: number;
  genres: string[];
  director: string;
  cast?: string[];
  country?: string;
  language?: string;
  tagline?: string;
  synopsis?: string;
  awards?: string[];
  tags?: string[];
  status: WatchStatus;
  userRating?: number | null;
  communityRating?: number;
  favorite?: boolean;
  posterUrl?: string;
  backdropUrl?: string;
  seasonCount?: number;
  episodesPerSeason?: number;
  seasons?: SeasonItem[];
  externalId?: string;
  sourceProvider?: MediaItem["sourceProvider"];
}

export interface PersonIndexEntry {
  slug: string;
  name: string;
  directedCount: number;
  actedCount: number;
  totalCount: number;
}

interface ArchiveContextValue {
  hydrated: boolean;
  catalogVersion: number;
  items: MediaItem[];
  diary: DiaryEntry[];
  lists: CustomList[];
  userLists: CustomList[];
  editorLists: CustomList[];
  favoriteArtists: FavoriteArtist[];
  peopleIndex: PersonIndexEntry[];
  settings: UserSettings;
  toasts: ToastMessage[];
  commandOpen: boolean;
  addModalOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  setAddModalOpen: (open: boolean) => void;
  notify: (text: string, tone?: ToastMessage["tone"]) => void;

  // Media CRUD
  addMedia: (input: AddMediaInput) => MediaItem;
  updateMedia: (id: string, patch: Partial<MediaItem>) => void;
  bulkMergeDetails: (patches: Record<string, Partial<MediaItem>>) => number;
  deleteMedia: (id: string) => void;
  toggleFavorite: (id: string) => void;
  setRating: (id: string, rating: number | null) => void;
  setStatus: (id: string, status: WatchStatus) => void;
  incrementRewatch: (id: string, delta: number) => void;

  // Series episode tracking
  toggleEpisode: (mediaId: string, seasonNumber: number, episodeNumber: number) => void;
  markSeasonWatched: (mediaId: string, seasonNumber: number, watched: boolean) => void;
  addSeason: (mediaId: string, season: SeasonItem) => void;

  // Diary CRUD
  addDiaryEntry: (entry: Omit<DiaryEntry, "id" | "createdAt">) => DiaryEntry;
  deleteDiaryEntry: (id: string) => void;

  // Lists CRUD (Franchises)
  createList: (name: string, subtitle: string, description: string, itemIds?: string[]) => CustomList;
  updateList: (id: string, patch: Partial<CustomList>) => void;
  deleteList: (id: string) => void;
  toggleItemInList: (listId: string, mediaId: string) => void;

  // My Lists CRUD (Favorites is permanent & synced with item.favorite)
  createUserList: (name: string, subtitle: string, description: string, itemIds?: string[]) => CustomList;
  updateUserList: (id: string, patch: Partial<CustomList>) => void;
  deleteUserList: (id: string) => void;
  reorderUserLists: (orderedCustomIds: string[]) => void;
  toggleItemInUserList: (listId: string, mediaId: string) => void;

  // Favorite Artists (directors, creators, actors)
  toggleFavoriteArtist: (artist: Omit<FavoriteArtist, "addedAt">) => void;
  updateFavoriteArtist: (slug: string, patch: Partial<FavoriteArtist>) => void;
  isFavoriteArtist: (slugOrName: string) => boolean;

  // Settings & portability
  updateSettings: (patch: Partial<UserSettings>) => void;
  exportJson: () => void;
  importJson: (snapshot: ArchiveSnapshot) => boolean;
  importCsv: (csvText: string) => CsvImportResult;
  resetStats: () => void;
  resetArchive: () => void;
  applyEditorProfile: (profile: EditorProfileSnapshot) => void;
  setCatalogVersion: (version: number) => void;
  setEditorLists: (lists: CustomList[]) => void;

  // Lookups
  getBySlug: (slug: string) => MediaItem | undefined;
  getById: (id: string) => MediaItem | undefined;
}

function mediaMatchKey(item: {
  type: "movie" | "series";
  title: string;
  year: number;
  externalId?: string;
}): string {
  return `${item.type}:${item.title.trim().toLowerCase()}:${item.year}`;
}

function isSameMedia(
  a: { type: "movie" | "series"; title: string; year: number; externalId?: string },
  b: { type: "movie" | "series"; title: string; year: number; externalId?: string }
): boolean {
  if (a.externalId && b.externalId && a.externalId === b.externalId) return true;
  return mediaMatchKey(a) === mediaMatchKey(b);
}

function richnessScore(item: MediaItem): number {
  let score = 0;
  if (item.status !== "archive") score += 10;
  if (item.userRating !== null) score += 5;
  if (item.favorite) score += 3;
  if (item.review.trim()) score += 2;
  if (item.personalNotes.trim()) score += 2;
  if (item.rewatchCount > 0) score += 1;
  return score;
}

function dedupeItems(rawItems: MediaItem[]): {
  items: MediaItem[];
  idRemap: Map<string, string>;
} {
  const kept: MediaItem[] = [];
  const idRemap = new Map<string, string>();
  const indexByExt = new Map<string, number>();
  const indexByKey = new Map<string, number>();

  for (const item of rawItems) {
    const natKey = mediaMatchKey(item);
    const existingIdx =
      (item.externalId !== undefined ? indexByExt.get(item.externalId) : undefined) ??
      indexByKey.get(natKey);

    if (existingIdx === undefined) {
      const newIdx = kept.length;
      kept.push(item);
      if (item.externalId) indexByExt.set(item.externalId, newIdx);
      indexByKey.set(natKey, newIdx);
      continue;
    }

    const existing = kept[existingIdx];
    if (richnessScore(item) > richnessScore(existing)) {
      idRemap.set(existing.id, item.id);
      kept[existingIdx] = item;
      if (item.externalId) indexByExt.set(item.externalId, existingIdx);
      indexByKey.set(natKey, existingIdx);
    } else {
      idRemap.set(item.id, existing.id);
    }
  }
  return { items: kept, idRemap };
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

export function ArchiveProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState<number>(CATALOG_VERSION);
  const [items, setItems] = useState<MediaItem[]>(SEED_ITEMS);
  const [diary, setDiary] = useState<DiaryEntry[]>(SEED_DIARY);
  const [lists, setLists] = useState<CustomList[]>(SEED_LISTS);
  const [userLists, setUserLists] = useState<CustomList[]>(() => [makeFavoritesList()]);
  const [editorLists, setEditorLists] = useState<CustomList[]>([]);
  const [favoriteArtists, setFavoriteArtists] = useState<FavoriteArtist[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Hydrate asynchronously from IndexedDB (with automatic one-time localStorage migration)
  const listsRef = useRef<CustomList[]>(lists);
  listsRef.current = lists;

  const catalogVersionRef = useRef<number>(catalogVersion);
  catalogVersionRef.current = catalogVersion;
  const itemsRef = useRef<MediaItem[]>(items);
  itemsRef.current = items;

  const pendingSaveRef = useRef<{
    items: MediaItem[];
    diary: DiaryEntry[];
    lists: CustomList[];
    settings: UserSettings;
    userLists: CustomList[];
    catalogVersion: number;
    editorLists: CustomList[];
    favoriteArtists: FavoriteArtist[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    loadArchiveAsync().then((snap) => {
      if (!active) return;
      const { items: deduped, idRemap } = dedupeItems(snap.items);
      setItems(deduped);
      setDiary(
        idRemap.size > 0
          ? snap.diary.map((d) => ({ ...d, mediaId: idRemap.get(d.mediaId) || d.mediaId }))
          : snap.diary
      );
      const nextLists =
        idRemap.size > 0
          ? snap.lists.map((l) => ({
              ...l,
              itemIds: Array.from(new Set(l.itemIds.map((id) => idRemap.get(id) || id))),
            }))
          : snap.lists;
      listsRef.current = nextLists;
      setLists(nextLists);
      const loadedUserLists = ensureFavoritesList(snap.userLists || []);
      setUserLists(
        idRemap.size > 0
          ? loadedUserLists.map((l) => ({
              ...l,
              itemIds: Array.from(new Set(l.itemIds.map((id) => idRemap.get(id) || id))),
            }))
          : loadedUserLists
      );
      setSettings(snap.settings);
      setEditorLists(Array.isArray(snap.editorLists) ? snap.editorLists : []);
      setFavoriteArtists(Array.isArray(snap.favoriteArtists) ? snap.favoriteArtists : []);
      setCatalogVersion(snap.catalogVersion ?? CATALOG_VERSION);
      catalogVersionRef.current = snap.catalogVersion ?? CATALOG_VERSION;
      itemsRef.current = deduped;
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Debounced persist to IndexedDB (coalesces rapid clicks + flushes on pagehide)
  useEffect(() => {
    if (!hydrated) return;
    const snap = { items, diary, lists, settings, userLists, catalogVersion, editorLists, favoriteArtists };
    pendingSaveRef.current = snap;
    const timer = window.setTimeout(() => {
      pendingSaveRef.current = null;
      void saveArchiveAsync(
        snap.items,
        snap.diary,
        snap.lists,
        snap.settings,
        snap.userLists,
        snap.catalogVersion,
        snap.editorLists,
        snap.favoriteArtists
      );
    }, 150);
    return () => window.clearTimeout(timer);
  }, [hydrated, items, diary, lists, settings, userLists, catalogVersion, editorLists, favoriteArtists]);

  useEffect(() => {
    const flush = () => {
      const snap = pendingSaveRef.current;
      if (!snap) return;
      pendingSaveRef.current = null;
      void saveArchiveAsync(
        snap.items,
        snap.diary,
        snap.lists,
        snap.settings,
        snap.userLists,
        snap.catalogVersion,
        snap.editorLists,
        snap.favoriteArtists
      );
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage["tone"] = "brass") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const addMedia = useCallback(
    (input: AddMediaInput): MediaItem => {
      const normalized = {
        type: input.type,
        title: input.title.trim(),
        year: input.year,
        externalId: input.externalId,
      };
      const existing = items.find((it) => isSameMedia(it, normalized));
      if (existing) {
        if (input.status !== "archive" && existing.status !== input.status) {
          const updated: MediaItem = {
            ...existing,
            status: input.status,
            watchedDate:
              input.status === "completed"
                ? existing.watchedDate || new Date().toISOString().slice(0, 10)
                : existing.watchedDate,
            updatedAt: new Date().toISOString(),
          };
          setItems((prev) => prev.map((it) => (it.id === existing.id ? updated : it)));
          notify(`Moved "${existing.title}" to ${STATUS_META[input.status].label}`, "emerald");
          return updated;
        }
        notify(`"${existing.title}" is already in your Archive`, "brass");
        return existing;
      }

      const now = new Date().toISOString();
      const baseSlug = slugify(input.title) || `feature-${Date.now()}`;
      const uniqueSlug = items.some((it) => it.slug === baseSlug)
        ? `${baseSlug}-${input.year}`
        : baseSlug;
      const newItem: MediaItem = {
        id: `${uniqueSlug}-${Date.now()}`,
        slug: uniqueSlug,
        catalogNo: getNextCatalogNo(items),
        title: input.title.trim(),
        originalTitle: input.originalTitle?.trim() || undefined,
        type: input.type,
        year: input.year,
        endYear: input.endYear,
        runtimeMinutes: input.runtimeMinutes || (input.type === "series" ? 48 : 110),
        genres: input.genres.length > 0 ? input.genres : ["Drama"],
        director: input.director.trim() || "Unknown",
        cast: input.cast || [],
        country: input.country?.trim() || "—",
        language: input.language?.trim() || "English",
        tagline: input.tagline?.trim() || "",
        synopsis:
          input.synopsis?.trim() || "Added to your personal cinema archive.",
        awards: input.awards || [],
        tags: input.tags || [],
        status: input.status,
        userRating: input.userRating ?? null,
        communityRating: input.communityRating ?? input.userRating ?? 7.8,
        favorite: Boolean(input.favorite),
        rewatchCount: 0,
        watchedDate: input.status === "completed" ? now.slice(0, 10) : null,
        review: "",
        personalNotes: "",
        posterUrl: input.posterUrl?.trim() || undefined,
        backdropUrl: input.backdropUrl?.trim() || undefined,
        posterTheme: pickPosterTheme(input.title),
        seasons:
          input.type === "series"
            ? input.seasons && input.seasons.length > 0
              ? input.seasons
              : buildEmptySeasons(
                  Math.max(1, input.seasonCount || 1),
                  Math.max(1, input.episodesPerSeason || 8),
                  input.year,
                  input.runtimeMinutes || 48
                )
            : undefined,
        sourceProvider: input.sourceProvider || "manual",
        externalId: input.externalId,
        createdAt: now,
        updatedAt: now,
      };
      setItems((prev) => {
        if (prev.some((it) => isSameMedia(it, newItem))) return prev;
        return [newItem, ...prev];
      });
      notify(`Added "${newItem.title}" to archive · Cat. No. ${newItem.catalogNo}`, "emerald");
      return newItem;
    },
    [items, notify]
  );

  const updateMedia = useCallback((id: string, patch: Partial<MediaItem>) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, ...patch, updatedAt: new Date().toISOString() } : it
      )
    );
  }, []);

  const bulkMergeDetails = useCallback(
    (patches: Record<string, Partial<MediaItem>>): number => {
      let updated = 0;
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((it) => {
          const p = patches[it.id];
          if (!p) return it;
          updated += 1;
          return {
            ...it,
            ...p,
            // Preserve user's personal tracking state
            status: it.status,
            userRating: it.userRating,
            favorite: it.favorite,
            review: it.review,
            personalNotes: it.personalNotes,
            rewatchCount: it.rewatchCount,
            watchedDate: it.watchedDate,
            updatedAt: now,
          };
        })
      );
      return updated;
    },
    []
  );

  const deleteMedia = useCallback(
    (id: string) => {
      const target = items.find((it) => it.id === id);
      setItems((prev) => prev.filter((it) => it.id !== id));
      setDiary((prev) => prev.filter((d) => d.mediaId !== id));
      setLists((prev) =>
        prev.map((l) => ({
          ...l,
          itemIds: l.itemIds.filter((itemId) => itemId !== id),
        }))
      );
      setUserLists((prev) =>
        prev.map((l) => ({
          ...l,
          itemIds: l.itemIds.filter((itemId) => itemId !== id),
        }))
      );
      if (target) notify(`Removed "${target.title}" from archive`, "crimson");
    },
    [items, notify]
  );

  const toggleFavorite = useCallback(
    (id: string) => {
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? { ...it, favorite: !it.favorite, updatedAt: new Date().toISOString() }
            : it
        )
      );
    },
    []
  );

  const setRating = useCallback(
    (id: string, rating: number | null) => {
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? { ...it, userRating: rating, updatedAt: new Date().toISOString() }
            : it
        )
      );
      if (rating !== null) {
        notify(`Rated ${rating.toFixed(rating % 1 === 0 ? 0 : 1)} / 10`, "brass");
      }
    },
    [notify]
  );

  const setStatus = useCallback(
    (id: string, status: WatchStatus) => {
      const today = new Date().toISOString().slice(0, 10);
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          return {
            ...it,
            status,
            watchedDate: status === "completed" ? it.watchedDate || today : it.watchedDate,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      const labelMap: Record<WatchStatus, string> = {
        archive: "Moved to Archive",
        watchlist: "Moved to Watchlist",
        watching: "Marked as Watching",
        completed: "Marked as Completed",
        on_hold: "Placed on Hold",
        dropped: "Marked as Dropped",
      };
      notify(labelMap[status], status === "completed" ? "emerald" : "brass");
    },
    [notify]
  );

  const incrementRewatch = useCallback((id: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              rewatchCount: Math.max(0, (it.rewatchCount || 0) + delta),
              updatedAt: new Date().toISOString(),
            }
          : it
      )
    );
  }, []);

  const toggleEpisode = useCallback(
    (mediaId: string, seasonNumber: number, episodeNumber: number) => {
      const today = new Date().toISOString().slice(0, 10);
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== mediaId || !it.seasons) return it;
          const nextSeasons = it.seasons.map((s) => {
            if (s.number !== seasonNumber) return s;
            return {
              ...s,
              episodes: s.episodes.map((ep) =>
                ep.number === episodeNumber
                  ? {
                      ...ep,
                      watched: !ep.watched,
                      watchedDate: !ep.watched ? today : undefined,
                    }
                  : ep
              ),
            };
          });
          const total = nextSeasons.reduce((acc, s) => acc + s.episodes.length, 0);
          const watched = nextSeasons.reduce(
            (acc, s) => acc + s.episodes.filter((e) => e.watched).length,
            0
          );
          const nextStatus: WatchStatus =
            watched === total && total > 0
              ? "completed"
              : watched > 0
              ? "watching"
              : it.status;
          return {
            ...it,
            seasons: nextSeasons,
            status: nextStatus,
            watchedDate: watched > 0 ? today : it.watchedDate,
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    []
  );

  const markSeasonWatched = useCallback(
    (mediaId: string, seasonNumber: number, watched: boolean) => {
      const today = new Date().toISOString().slice(0, 10);
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== mediaId || !it.seasons) return it;
          const nextSeasons = it.seasons.map((s) =>
            s.number === seasonNumber
              ? {
                  ...s,
                  episodes: s.episodes.map((ep) => ({
                    ...ep,
                    watched,
                    watchedDate: watched ? today : undefined,
                  })),
                }
              : s
          );
          const total = nextSeasons.reduce((acc, s) => acc + s.episodes.length, 0);
          const done = nextSeasons.reduce(
            (acc, s) => acc + s.episodes.filter((e) => e.watched).length,
            0
          );
          return {
            ...it,
            seasons: nextSeasons,
            status: done === total && total > 0 ? "completed" : done > 0 ? "watching" : it.status,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      notify(watched ? `Season ${seasonNumber} marked watched` : `Season ${seasonNumber} reset`, "brass");
    },
    [notify]
  );

  const addSeason = useCallback(
    (mediaId: string, season: SeasonItem) => {
      setItems((prev) =>
        prev.map((it) =>
          it.id === mediaId
            ? {
                ...it,
                seasons: [...(it.seasons || []), season],
                updatedAt: new Date().toISOString(),
              }
            : it
        )
      );
      notify(`Added Season ${season.number}`, "emerald");
    },
    [notify]
  );

  const addDiaryEntry = useCallback(
    (entry: Omit<DiaryEntry, "id" | "createdAt">): DiaryEntry => {
      const created: DiaryEntry = {
        ...entry,
        id: `diary-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setDiary((prev) => [created, ...prev]);
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== entry.mediaId) return it;
          return {
            ...it,
            watchedDate: entry.watchedDate,
            userRating: entry.rating !== null ? entry.rating : it.userRating,
            rewatchCount: entry.rewatch ? (it.rewatchCount || 0) + 1 : it.rewatchCount,
            status: it.type === "movie" ? "completed" : it.status,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      notify("Screening logged to diary", "emerald");
      return created;
    },
    [notify]
  );

  const deleteDiaryEntry = useCallback(
    (id: string) => {
      setDiary((prev) => prev.filter((d) => d.id !== id));
      notify("Diary entry removed", "crimson");
    },
    [notify]
  );

  const createList = useCallback(
    (name: string, subtitle: string, description: string, itemIds: string[] = []): CustomList => {
      const now = new Date().toISOString();
      const newList: CustomList = {
        id: `list-${Date.now()}`,
        slug: slugify(name) || `list-${Date.now()}`,
        name: name.trim(),
        subtitle: subtitle.trim() || "Personal Collection",
        description: description.trim(),
        itemIds,
        createdAt: now,
        updatedAt: now,
      };
      setLists((prev) => [newList, ...prev]);
      notify(`Created franchise "${newList.name}"`, "emerald");
      return newList;
    },
    [notify]
  );

  const updateList = useCallback((id: string, patch: Partial<CustomList>) => {
    setLists((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, ...patch, updatedAt: new Date().toISOString() } : l
      )
    );
  }, []);

  const deleteList = useCallback(
    (id: string) => {
      setLists((prev) => prev.filter((l) => l.id !== id));
      notify("Franchise removed", "crimson");
    },
    [notify]
  );

  const toggleItemInList = useCallback(
    (listId: string, mediaId: string) => {
      let added = false;
      setLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          const exists = l.itemIds.includes(mediaId);
          added = !exists;
          return {
            ...l,
            itemIds: exists
              ? l.itemIds.filter((id) => id !== mediaId)
              : [...l.itemIds, mediaId],
            updatedAt: new Date().toISOString(),
          };
        })
      );
      notify(added ? "Added to franchise" : "Removed from franchise", "brass");
    },
    [notify]
  );

  const createUserList = useCallback(
    (name: string, subtitle: string, description: string, itemIds: string[] = []): CustomList => {
      const now = new Date().toISOString();
      const newList: CustomList = {
        id: `mylist-${Date.now()}`,
        slug: slugify(name) || `mylist-${Date.now()}`,
        name: name.trim(),
        subtitle: subtitle.trim() || "Personal List",
        description: description.trim(),
        itemIds,
        createdAt: now,
        updatedAt: now,
      };
      setUserLists((prev) => ensureFavoritesList([...prev, newList]));
      notify(`Created list "${newList.name}"`, "emerald");
      return newList;
    },
    [notify]
  );

  const updateUserList = useCallback((id: string, patch: Partial<CustomList>) => {
    if (id === FAVORITES_LIST_ID) return;
    setUserLists((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, ...patch, updatedAt: new Date().toISOString() } : l
      )
    );
  }, []);

  const deleteUserList = useCallback(
    (id: string) => {
      if (id === FAVORITES_LIST_ID) {
        notify("Favorites cannot be deleted", "crimson");
        return;
      }
      setUserLists((prev) => ensureFavoritesList(prev.filter((l) => l.id !== id)));
      notify("List removed", "crimson");
    },
    [notify]
  );

  const reorderUserLists = useCallback(
    (orderedCustomIds: string[]) => {
      setUserLists((prev) => {
        const custom = prev.filter((l) => l.id !== FAVORITES_LIST_ID);
        const byIdMap = new Map(custom.map((l) => [l.id, l]));
        const reordered: CustomList[] = [];
        const seen = new Set<string>();
        for (const id of orderedCustomIds) {
          const found = byIdMap.get(id);
          if (found && !seen.has(id)) {
            reordered.push(found);
            seen.add(id);
          }
        }
        // Append any list not present in orderedCustomIds so nothing is ever lost
        for (const l of custom) {
          if (!seen.has(l.id)) reordered.push(l);
        }
        return ensureFavoritesList(reordered);
      });
    },
    []
  );

  const toggleItemInUserList = useCallback(
    (listId: string, mediaId: string) => {
      if (listId === FAVORITES_LIST_ID) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === mediaId
              ? { ...it, favorite: !it.favorite, updatedAt: new Date().toISOString() }
              : it
          )
        );
        return;
      }
      let added = false;
      setUserLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          const exists = l.itemIds.includes(mediaId);
          added = !exists;
          return {
            ...l,
            itemIds: exists
              ? l.itemIds.filter((id) => id !== mediaId)
              : [...l.itemIds, mediaId],
            updatedAt: new Date().toISOString(),
          };
        })
      );
      notify(added ? "Added to list" : "Removed from list", "brass");
    },
    [notify]
  );

  const toggleFavoriteArtist = useCallback(
    (artist: Omit<FavoriteArtist, "addedAt">) => {
      const slug = artist.slug || slugify(artist.name);
      if (!slug) return;
      let added = false;
      setFavoriteArtists((prev) => {
        const exists = prev.some((a) => a.slug === slug);
        if (exists) {
          return prev.filter((a) => a.slug !== slug);
        }
        added = true;
        return [{ ...artist, slug, addedAt: new Date().toISOString() }, ...prev];
      });
      notify(added ? `Added ${artist.name} to Artists` : `Removed ${artist.name} from Artists`, added ? "emerald" : "brass");
    },
    [notify]
  );

  const updateFavoriteArtist = useCallback((slug: string, patch: Partial<FavoriteArtist>) => {
    setFavoriteArtists((prev) =>
      prev.map((a) => (a.slug === slug ? { ...a, ...patch } : a))
    );
  }, []);

  const favoriteArtistSlugSet = useMemo(
    () => new Set(favoriteArtists.map((a) => a.slug)),
    [favoriteArtists]
  );

  const isFavoriteArtist = useCallback(
    (slugOrName: string) =>
      favoriteArtistSlugSet.has(slugOrName) || favoriteArtistSlugSet.has(slugify(slugOrName)),
    [favoriteArtistSlugSet]
  );

  const peopleIndex = useMemo<PersonIndexEntry[]>(() => {
    const map = new Map<string, { slug: string; name: string; directed: Set<string>; acted: Set<string> }>();
    const ensure = (rawName: string) => {
      const name = rawName.trim();
      const slug = slugify(name);
      if (!slug || !name) return null;
      let entry = map.get(slug);
      if (!entry) {
        entry = { slug, name, directed: new Set(), acted: new Set() };
        map.set(slug, entry);
      }
      return entry;
    };
    for (const it of items) {
      for (const dirName of splitPeople(it.director)) {
        const e = ensure(dirName);
        if (e) e.directed.add(it.id);
      }
      for (const actorName of it.cast || []) {
        const e = ensure(actorName);
        if (e) e.acted.add(it.id);
      }
    }
    const list: PersonIndexEntry[] = [];
    for (const e of map.values()) {
      const all = new Set([...e.directed, ...e.acted]);
      list.push({
        slug: e.slug,
        name: e.name,
        directedCount: e.directed.size,
        actedCount: e.acted.size,
        totalCount: all.size,
      });
    }
    return list.sort((a, b) => b.totalCount - a.totalCount || a.name.localeCompare(b.name));
  }, [items]);

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      notify("Preferences saved", "brass");
    },
    [notify]
  );

  // Silent background check for newer shared Firestore catalog
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;

    const syncRemote = async () => {
      try {
        const metaRes = await fetch("/api/catalog/latest?meta=1", {
          cache: "no-store",
        });
        if (!metaRes.ok) return;
        const meta = (await metaRes.json()) as RemoteCatalogMeta;
        if (
          cancelled ||
          !meta.configured ||
          !meta.exists ||
          !meta.version ||
          meta.version <= catalogVersionRef.current
        ) {
          return;
        }

        const full = await fetchRemoteCatalogChunked(meta);
        if (cancelled || !full || !full.exists || !full.version) return;

        const removedSet = new Set(Array.isArray(meta.removedIds) ? meta.removedIds : []);
        const filteredExisting =
          removedSet.size > 0
            ? itemsRef.current.filter((it) => !removedSet.has(it.id))
            : itemsRef.current;

        const merged = mergeCatalogUpdate(
          filteredExisting,
          listsRef.current,
          full.items,
          full.lists
        );
        const removedCount = itemsRef.current.length - filteredExisting.length;
        const addedCount = merged.addedItems;
        const addedFranchises = merged.addedLists;
        itemsRef.current = merged.items;
        listsRef.current = merged.lists;
        catalogVersionRef.current = full.version;
        setItems(merged.items);
        setLists(merged.lists);
        setEditorLists(full.editorLists);
        setCatalogVersion(full.version);
        if (removedSet.size > 0) {
          setDiary((prev) => prev.filter((d) => !removedSet.has(d.mediaId)));
          setUserLists((prev) =>
            prev.map((l) => ({
              ...l,
              itemIds: l.itemIds.filter((id) => !removedSet.has(id)),
            }))
          );
        }
        if (addedCount > 0 || addedFranchises > 0 || removedCount > 0) {
          const parts: string[] = [];
          if (addedCount > 0) parts.push(`+${addedCount} new ${addedCount === 1 ? "title" : "titles"}`);
          if (addedFranchises > 0)
            parts.push(`+${addedFranchises} ${addedFranchises === 1 ? "franchise" : "franchises"}`);
          if (removedCount > 0) parts.push(`-${removedCount} removed`);
          notify(`Catalog synced · ${parts.join(", ")}`, "emerald");
        }
      } catch {
        // Offline or server unavailable — keep using fast local cache
      }
    };

    syncRemote();
    return () => {
      cancelled = true;
    };
  }, [hydrated]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportJson = useCallback(() => {
    exportArchiveJson({
      version: ARCHIVE_VERSION,
      catalogVersion,
      exportedAt: new Date().toISOString(),
      items,
      diary,
      lists,
      userLists,
      favoriteArtists,
      settings,
    });
    notify("Archive exported as JSON", "emerald");
  }, [catalogVersion, items, diary, lists, userLists, favoriteArtists, settings, notify]);

  const importJson = useCallback(
    (snapshot: ArchiveSnapshot): boolean => {
      if (!snapshot || !Array.isArray(snapshot.items)) {
        notify("Invalid archive backup file", "crimson");
        return false;
      }
      setItems(snapshot.items);
      if (Array.isArray(snapshot.diary)) setDiary(snapshot.diary);
      if (Array.isArray(snapshot.lists)) setLists(snapshot.lists);
      if (Array.isArray(snapshot.userLists)) {
        setUserLists(ensureFavoritesList(snapshot.userLists));
      }
      if (Array.isArray(snapshot.favoriteArtists)) {
        setFavoriteArtists(snapshot.favoriteArtists);
      }
      if (snapshot.settings) setSettings({ ...DEFAULT_SETTINGS, ...snapshot.settings });
      notify(`Restored ${snapshot.items.length} titles from backup`, "emerald");
      return true;
    },
    [notify]
  );

  const importCsv = useCallback(
    (csvText: string): CsvImportResult => {
      const result = importMediaFromCsv(csvText, items);
      if (result.items.length > 0) {
        setItems((prev) => [...result.items, ...prev]);
        notify(
          `Imported ${result.items.length} titles from ${result.formatDetected.toUpperCase()} CSV`,
          "emerald"
        );
      } else {
        notify("No new titles found in CSV", "brass");
      }
      return result;
    },
    [items, notify]
  );

  const resetStats = useCallback(() => {
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        status: "archive",
        userRating: null,
        favorite: false,
        rewatchCount: 0,
        watchedDate: null,
        seasons: it.seasons?.map((s) => ({
          ...s,
          episodes: s.episodes.map((ep) => ({
            ...ep,
            watched: false,
            watchedDate: undefined,
          })),
        })),
        updatedAt: new Date().toISOString(),
      }))
    );
    setDiary([]);
    notify("Stats reset — all items kept cleanly in Archive", "emerald");
  }, [notify]);

  const resetArchive = useCallback(() => {
    const now = new Date().toISOString();
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        status: "archive",
        userRating: null,
        favorite: false,
        rewatchCount: 0,
        watchedDate: null,
        review: "",
        personalNotes: "",
        seasons: it.seasons?.map((s) => ({
          ...s,
          episodes: s.episodes.map((ep) => ({
            ...ep,
            watched: false,
            watchedDate: undefined,
          })),
        })),
        updatedAt: now,
      }))
    );
    setDiary([]);
    setUserLists([makeFavoritesList()]);
    setFavoriteArtists([]);
    setSettings(DEFAULT_SETTINGS);
    notify("Personal data cleared — Archive, Franchises & Editor's kept", "emerald");
  }, [notify]);

  const applyEditorProfile = useCallback(
    (profile: EditorProfileSnapshot) => {
      setItems((prev) => applyEditorProfileToItems(prev, profile));
      setDiary(Array.isArray(profile.diary) ? profile.diary : []);
      setUserLists(ensureFavoritesList(Array.isArray(profile.userLists) ? profile.userLists : []));
      setFavoriteArtists(Array.isArray(profile.favoriteArtists) ? profile.favoriteArtists : []);
      if (profile.settings) {
        setSettings((prev) => ({ ...prev, ...profile.settings }));
      }
      if (typeof profile.shareHandle === "string") {
        try {
          window.localStorage.setItem("popculture_share_handle_v1", profile.shareHandle);
        } catch {
          // ignore
        }
      }
    },
    []
  );

  const itemById = useMemo(
    () => new Map(items.map((it) => [it.id, it])),
    [items]
  );

  const itemBySlug = useMemo(
    () => new Map(items.map((it) => [it.slug, it])),
    [items]
  );

  const getBySlug = useCallback(
    (slug: string) => itemBySlug.get(slug) || itemById.get(slug),
    [itemBySlug, itemById]
  );

  const getById = useCallback(
    (id: string) => itemById.get(id),
    [itemById]
  );

  const syncedUserLists = useMemo<CustomList[]>(() => {
    const favoriteIds = items.filter((it) => it.favorite).map((it) => it.id);
    return ensureFavoritesList(userLists).map((l) =>
      l.id === FAVORITES_LIST_ID ? { ...l, itemIds: favoriteIds, locked: true } : l
    );
  }, [items, userLists]);

  const value = useMemo<ArchiveContextValue>(
    () => ({
      hydrated,
      catalogVersion,
      items,
      diary,
      lists,
      userLists: syncedUserLists,
      editorLists,
      favoriteArtists,
      peopleIndex,
      settings,
      toasts,
      commandOpen,
      addModalOpen,
      setCommandOpen,
      setAddModalOpen,
      notify,
      addMedia,
      updateMedia,
      bulkMergeDetails,
      deleteMedia,
      toggleFavorite,
      setRating,
      setStatus,
      incrementRewatch,
      toggleEpisode,
      markSeasonWatched,
      addSeason,
      addDiaryEntry,
      deleteDiaryEntry,
      createList,
      updateList,
      deleteList,
      toggleItemInList,
      createUserList,
      updateUserList,
      deleteUserList,
      reorderUserLists,
      toggleItemInUserList,
      toggleFavoriteArtist,
      updateFavoriteArtist,
      isFavoriteArtist,
      updateSettings,
      exportJson,
      importJson,
      importCsv,
      resetStats,
      resetArchive,
      applyEditorProfile,
      setCatalogVersion,
      setEditorLists,
      getBySlug,
      getById,
    }),
    [
      hydrated,
      catalogVersion,
      items,
      diary,
      lists,
      syncedUserLists,
      editorLists,
      favoriteArtists,
      peopleIndex,
      settings,
      toasts,
      commandOpen,
      addModalOpen,
      notify,
      addMedia,
      updateMedia,
      bulkMergeDetails,
      deleteMedia,
      toggleFavorite,
      setRating,
      setStatus,
      incrementRewatch,
      toggleEpisode,
      markSeasonWatched,
      addSeason,
      addDiaryEntry,
      deleteDiaryEntry,
      createList,
      updateList,
      deleteList,
      toggleItemInList,
      createUserList,
      updateUserList,
      deleteUserList,
      reorderUserLists,
      toggleItemInUserList,
      toggleFavoriteArtist,
      updateFavoriteArtist,
      isFavoriteArtist,
      updateSettings,
      exportJson,
      importJson,
      importCsv,
      resetStats,
      resetArchive,
      applyEditorProfile,
      getBySlug,
      getById,
    ]
  );

  return <ArchiveContext.Provider value={value}>{children}</ArchiveContext.Provider>;
}

export function useArchive(): ArchiveContextValue {
  const ctx = useContext(ArchiveContext);
  if (!ctx) throw new Error("useArchive must be used inside ArchiveProvider");
  return ctx;
}
