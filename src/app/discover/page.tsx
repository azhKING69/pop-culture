"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Dices, Grid3X3, Heart, List, Plus, Search, Sparkles, Star, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { WatchStatus } from "@/types/media";
import { formatRuntime, getDecade } from "@/lib/format";
import {
  clearNavState,
  consumeScroll,
  readNavState,
  replaceUrlQuietly,
  saveLastArchiveUrl,
  saveNavState,
  saveScroll,
} from "@/lib/nav-state";
import { MediaCard } from "@/components/MediaCard";
import { RetroSelect } from "@/components/RetroSelect";
import { PickForMeModal } from "@/components/PickForMeModal";

type SortKey = "rating" | "year" | "title" | "added" | "runtime";

const PROVIDERS_CACHE_KEY = "popculture_providers_in_v1";
const SHARED_PROVIDERS_CACHE_KEY = "popculture_shared_providers_in_v1";
const PROVIDERS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SHARED_PROVIDERS_TTL_MS = 6 * 60 * 60 * 1000;
const PAGE_SIZE = 50;
const DISCOVER_STATE_KEY = "discover";
const VALID_STATUSES: ReadonlySet<string> = new Set([
  "all",
  "archive",
  "watchlist",
  "watching",
  "completed",
  "on_hold",
  "dropped",
]);
const VALID_SORTS: ReadonlySet<string> = new Set(["rating", "year", "title", "added", "runtime"]);

interface CachedProviderEntry {
  names: string[];
  updatedAt: number;
}

interface DiscoverSavedState {
  url: string;
  visibleCount: number;
}

function normalizeProviderName(raw: string): string {
  const name = raw.trim();
  if (
    name === "Amazon Prime Video with Ads" ||
    name === "Amazon Prime Video Free with Ads"
  ) {
    return "Amazon Prime Video";
  }
  return name;
}

function splitLanguages(raw: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;/]+/)) {
    let label = part.trim();
    if (!label) continue;
    const lower = label.toLowerCase();
    if (lower === "unknown" || lower === "no language" || lower === "n/a") continue;
    if (lower === "bangla") label = "Bengali";
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(label);
    }
  }
  return out;
}

function buildDiscoverUrl(params: {
  type: "movie" | "series";
  q: string;
  status: "all" | WatchStatus;
  genre: string;
  decade: string;
  language: string;
  provider: string;
  fav: boolean;
  editors: boolean;
  sort: SortKey;
  view: "grid" | "table";
}): string {
  const sp = new URLSearchParams();
  sp.set("type", params.type);
  if (params.q.trim()) sp.set("q", params.q.trim());
  if (params.status !== "all") sp.set("status", params.status);
  if (params.genre !== "all") sp.set("genre", params.genre);
  if (params.decade !== "all") sp.set("decade", params.decade);
  if (params.language !== "all") sp.set("lang", params.language);
  if (params.provider !== "all") sp.set("provider", params.provider);
  if (params.fav) sp.set("fav", "1");
  if (params.editors) sp.set("editors", "1");
  if (params.sort !== "year") sp.set("sort", params.sort);
  if (params.view !== "grid") sp.set("view", params.view);
  return `/discover?${sp.toString()}`;
}

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { items, editorLists, settings, toggleFavorite, setAddModalOpen } = useArchive();

  const typeParam = searchParams.get("type");
  const initialType: "movie" | "series" =
    typeParam === "movie" || typeParam === "series" ? typeParam : "movie";
  const initialQ = searchParams.get("q") || "";
  const rawStatus = searchParams.get("status") || "all";
  const initialStatus: "all" | WatchStatus = VALID_STATUSES.has(rawStatus)
    ? (rawStatus as "all" | WatchStatus)
    : "all";
  const initialGenre = searchParams.get("genre") || "all";
  const initialDecade = searchParams.get("decade") || "all";
  const initialLanguage = searchParams.get("lang") || "all";
  const rawProvider = searchParams.get("provider") || "all";
  const initialProvider = rawProvider === "all" ? "all" : normalizeProviderName(rawProvider);
  const initialFav = searchParams.get("fav") === "1";
  const initialEditors = searchParams.get("editors") === "1";
  const rawSort = searchParams.get("sort") || "year";
  const initialSort: SortKey = VALID_SORTS.has(rawSort) ? (rawSort as SortKey) : "year";
  const initialView: "grid" | "table" = searchParams.get("view") === "table" ? "table" : "grid";

  const [query, setQuery] = useState(initialQ);
  const [typeFilter, setTypeFilter] = useState<"movie" | "series">(initialType);
  const [providerFilter, setProviderFilter] = useState<string>(initialProvider);
  const [providerMap, setProviderMap] = useState<Record<string, string[]>>({});
  const [statusFilter, setStatusFilter] = useState<"all" | WatchStatus>(initialStatus);
  const [genreFilter, setGenreFilter] = useState<string>(initialGenre);
  const [decadeFilter, setDecadeFilter] = useState<string>(initialDecade);
  const [languageFilter, setLanguageFilter] = useState<string>(initialLanguage);
  const [favoritesOnly, setFavoritesOnly] = useState(initialFav);
  const [editorsOnly, setEditorsOnly] = useState(initialEditors);
  const [sortBy, setSortBy] = useState<SortKey>(initialSort);
  const [viewMode, setViewMode] = useState<"grid" | "table">(initialView);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [pickOpen, setPickOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(Boolean(initialQ));
  const mobileSearchRef = useRef<HTMLInputElement>(null);
  const restoredScrollRef = useRef(false);
  const skipNextResetRef = useRef(true);
  const didMountSyncRef = useRef(false);

  const editorFavoriteIds = useMemo(() => {
    const favList = editorLists.find((l) => l.id === "favorites" || l.locked);
    if (favList && favList.itemIds.length > 0) return new Set(favList.itemIds);
    const all = new Set<string>();
    for (const l of editorLists) {
      for (const id of l.itemIds || []) all.add(id);
    }
    return all;
  }, [editorLists]);

  const currentUrl = useMemo(
    () =>
      buildDiscoverUrl({
        type: typeFilter,
        q: query,
        status: statusFilter,
        genre: genreFilter,
        decade: decadeFilter,
        language: languageFilter,
        provider: providerFilter,
        fav: favoritesOnly,
        editors: editorsOnly,
        sort: sortBy,
        view: viewMode,
      }),
    [typeFilter, query, statusFilter, genreFilter, decadeFilter, languageFilter, providerFilter, favoritesOnly, editorsOnly, sortBy, viewMode]
  );

  // Restore saved visibleCount on mount FIRST, then sync URL & nav state on subsequent changes
  useEffect(() => {
    if (!didMountSyncRef.current) {
      didMountSyncRef.current = true;
      const saved = readNavState<DiscoverSavedState>(DISCOVER_STATE_KEY);
      if (saved && saved.url === currentUrl && saved.visibleCount > PAGE_SIZE) {
        setVisibleCount(saved.visibleCount);
      } else {
        saveNavState<DiscoverSavedState>(DISCOVER_STATE_KEY, {
          url: currentUrl,
          visibleCount,
        });
      }
      replaceUrlQuietly(currentUrl);
      saveLastArchiveUrl(currentUrl);
      return;
    }
    replaceUrlQuietly(currentUrl);
    saveLastArchiveUrl(currentUrl);
    saveNavState<DiscoverSavedState>(DISCOVER_STATE_KEY, {
      url: currentUrl,
      visibleCount,
    });
  }, [currentUrl, visibleCount]);

  // Keep local state in sync when navbar links change ?type= directly
  useEffect(() => {
    if ((typeParam === "movie" || typeParam === "series") && typeParam !== typeFilter) {
      setTypeFilter(typeParam);
    }
  }, [typeParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load shared India streaming providers map once (CDN-cached, 0 TMDB calls per visitor)
  // and overlay any fresher per-browser entries cached from visiting detail pages.
  useEffect(() => {
    if (items.length === 0) return;
    let cancelled = false;

    const readLocalOverlay = (): Record<string, string[]> => {
      const overlay: Record<string, string[]> = {};
      try {
        const raw = window.localStorage.getItem(PROVIDERS_CACHE_KEY);
        if (!raw) return overlay;
        const cache = JSON.parse(raw) as Record<string, CachedProviderEntry>;
        const now = Date.now();
        for (const [id, hit] of Object.entries(cache)) {
          if (hit && Array.isArray(hit.names) && now - (hit.updatedAt || 0) < PROVIDERS_TTL_MS) {
            overlay[id] = Array.from(new Set(hit.names.map(normalizeProviderName).filter(Boolean)));
          }
        }
      } catch {
        // ignore storage errors
      }
      return overlay;
    };

    const decodeShared = (dict: string[], map: Record<string, number[]>): Record<string, string[]> => {
      const decoded: Record<string, string[]> = {};
      for (const [id, idxs] of Object.entries(map)) {
        if (Array.isArray(idxs)) {
          decoded[id] = Array.from(
            new Set(idxs.map((i) => dict[i]).filter(Boolean).map(normalizeProviderName))
          );
        }
      }
      return decoded;
    };

    const overlay = readLocalOverlay();
    let needsFetch = true;

    try {
      const rawShared = window.localStorage.getItem(SHARED_PROVIDERS_CACHE_KEY);
      if (rawShared) {
        const parsed = JSON.parse(rawShared) as {
          dict?: string[];
          map?: Record<string, number[]>;
          fetchedAt?: number;
        };
        if (Array.isArray(parsed.dict) && parsed.map) {
          setProviderMap({ ...decodeShared(parsed.dict, parsed.map), ...overlay });
          if (Date.now() - (parsed.fetchedAt || 0) < SHARED_PROVIDERS_TTL_MS) {
            needsFetch = false;
          }
        } else {
          setProviderMap(overlay);
        }
      } else {
        setProviderMap(overlay);
      }
    } catch {
      setProviderMap(overlay);
    }

    if (!needsFetch) return;

    fetch("/api/catalog/latest?providers=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { dict?: string[]; map?: Record<string, number[]> } | null) => {
        if (cancelled || !data || !Array.isArray(data.dict) || !data.map) return;
        const decoded = decodeShared(data.dict, data.map);
        setProviderMap({ ...decoded, ...readLocalOverlay() });
        try {
          window.localStorage.setItem(
            SHARED_PROVIDERS_CACHE_KEY,
            JSON.stringify({ dict: data.dict, map: data.map, fetchedAt: Date.now() })
          );
        } catch {
          // ignore quota errors
        }
      })
      .catch(() => {
        // leave local overlay intact on error
      });

    return () => {
      cancelled = true;
    };
  }, [items.length]);

  const allGenres = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => it.genres.forEach((g) => set.add(g)));
    return Array.from(set).sort();
  }, [items]);

  const allDecades = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => set.add(getDecade(it.year)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [items]);

  const allLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((it) => {
      if (it.type !== typeFilter) return;
      for (const lang of splitLanguages(it.language)) {
        counts.set(lang, (counts.get(lang) || 0) + 1);
      }
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }, [items, typeFilter]);

  const allProviders = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((it) => {
      if (it.type !== typeFilter) return;
      const list = providerMap[it.id] || [];
      for (const name of list) {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }, [items, typeFilter, providerMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((it) => {
        if (it.type !== typeFilter) return false;
        if (statusFilter !== "all" && it.status !== statusFilter) return false;
        if (genreFilter !== "all" && !it.genres.includes(genreFilter)) return false;
        if (decadeFilter !== "all" && getDecade(it.year) !== decadeFilter) return false;
        if (languageFilter !== "all") {
          const langs = splitLanguages(it.language);
          if (!langs.includes(languageFilter)) return false;
        }
        if (providerFilter !== "all") {
          const list = providerMap[it.id] || [];
          if (!list.includes(providerFilter)) return false;
        }
        if (favoritesOnly && !it.favorite) return false;
        if (editorsOnly && !editorFavoriteIds.has(it.id)) return false;
        if (q) {
          const hay = [
            it.title,
            it.director,
            it.country,
            it.language,
            it.year.toString(),
            ...it.genres,
            ...it.tags,
            ...it.cast,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case "rating":
            return b.communityRating - a.communityRating;
          case "year":
            return b.year - a.year;
          case "title":
            return a.title.localeCompare(b.title);
          case "runtime":
            return b.runtimeMinutes - a.runtimeMinutes;
          default:
            return b.createdAt.localeCompare(a.createdAt);
        }
      });
  }, [
    items,
    query,
    typeFilter,
    statusFilter,
    genreFilter,
    decadeFilter,
    languageFilter,
    providerFilter,
    providerMap,
    favoritesOnly,
    editorsOnly,
    editorFavoriteIds,
    sortBy,
  ]);

  useEffect(() => {
    if (skipNextResetRef.current) {
      skipNextResetRef.current = false;
      return;
    }
    setVisibleCount(PAGE_SIZE);
  }, [query, typeFilter, statusFilter, genreFilter, decadeFilter, languageFilter, providerFilter, favoritesOnly, editorsOnly, sortBy]);

  // Restore scroll position cleanly once filtered results are mounted
  useEffect(() => {
    if (restoredScrollRef.current || items.length === 0) return;
    const targetY = consumeScroll(currentUrl);
    if (targetY !== null && targetY > 0) {
      restoredScrollRef.current = true;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: targetY, behavior: "instant" as ScrollBehavior });
        });
      });
    } else if (items.length > 0) {
      restoredScrollRef.current = true;
    }
  }, [items.length, currentUrl]);

  const visibleItems = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );
  const remainingCount = Math.max(0, filtered.length - visibleItems.length);

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setGenreFilter("all");
    setDecadeFilter("all");
    setLanguageFilter("all");
    setProviderFilter("all");
    setFavoritesOnly(false);
    setEditorsOnly(false);
    setVisibleCount(PAGE_SIZE);
    clearNavState(DISCOVER_STATE_KEY);
  };

  const activeFilterSummary = useMemo(() => {
    const out: string[] = [];
    if (query.trim()) out.push(`"${query.trim()}"`);
    if (statusFilter !== "all") out.push(statusFilter);
    if (genreFilter !== "all") out.push(genreFilter);
    if (decadeFilter !== "all") out.push(decadeFilter);
    if (languageFilter !== "all") out.push(languageFilter);
    if (providerFilter !== "all") out.push(providerFilter);
    if (favoritesOnly) out.push("Favorites");
    if (editorsOnly) out.push("Editor's");
    return out;
  }, [query, statusFilter, genreFilter, decadeFilter, languageFilter, providerFilter, favoritesOnly, editorsOnly]);

  return (
    <div className="space-y-4 animate-fade-up sm:space-y-6">
      {/* Header */}
      <div className="flex flex-row items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/45 pb-3 sm:items-end sm:gap-4 sm:pb-5">
        <h1 className="font-display text-[26px] font-extrabold leading-none text-[#bf574f] sm:text-5xl">
          Archive
        </h1>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => setPickOpen(true)}
            aria-label="Pick for Me"
            title="Pick for Me"
            className="inline-flex h-9 w-9 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#bf574f] hover:text-[#bf574f] disabled:cursor-not-allowed disabled:opacity-45 sm:h-10 sm:w-auto sm:px-3.5"
          >
            <Dices className="h-4 w-4" />
            <span className="hidden sm:inline">Pick for Me</span>
          </button>
          <div className="flex h-9 border border-[#5c4b3f]/30 bg-[#f6f0df] sm:h-10">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`flex h-full w-9 items-center justify-center transition-colors sm:w-10 ${
                viewMode === "grid" ? "bg-[#3f7d7e] text-[#f6f0df]" : "text-[#5c4b3f] hover:text-[#bf574f]"
              }`}
              aria-label="Grid view"
            >
              <Grid3X3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex h-full w-9 items-center justify-center transition-colors sm:w-10 ${
                viewMode === "table" ? "bg-[#3f7d7e] text-[#f6f0df]" : "text-[#5c4b3f] hover:text-[#bf574f]"
              }`}
              aria-label="Table view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            aria-label="Add Title"
            title="Add Title"
            className="ribbon-btn ribbon-btn-red ribbon-icon-mobile"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Add Title</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="retro-card space-y-2.5 p-3 sm:space-y-3.5 sm:p-5">
        {/* Mobile Row 1: [Search Icon] [Sort] [Movies/Series Toggle] (expands Search when clicked) */}
        <div className="sm:hidden">
          {mobileSearchOpen ? (
            <div className="relative flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
                <input
                  ref={mobileSearchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search title, director, actor..."
                  className="h-9 w-full border border-[#bf574f] bg-[#eae1c9] pl-9 pr-8 text-xs text-[#342821] placeholder-[#7d6b5c] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7d6b5c] hover:text-[#bf574f]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                aria-label="Close search"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[#5c4b3f]/32 bg-[#eae1c9] text-[#5c4b3f]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen(true);
                  window.setTimeout(() => mobileSearchRef.current?.focus(), 30);
                }}
                aria-label="Search"
                title="Search"
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center border transition-colors ${
                  query
                    ? "border-[#bf574f] bg-[#bf574f] text-[#f6f0df]"
                    : "border-[#5c4b3f]/32 bg-[#eae1c9] text-[#342821]"
                }`}
              >
                <Search className="h-4 w-4" />
              </button>

              <RetroSelect
                value={sortBy}
                onChange={(v) => setSortBy(v as SortKey)}
                className="min-w-0 flex-1"
                ariaLabel="Sort titles"
                options={[
                  { value: "rating", label: "Sort: Highest Rated" },
                  { value: "year", label: "Sort: Release Year" },
                  { value: "title", label: "Sort: A – Z" },
                  { value: "runtime", label: "Sort: Runtime" },
                  { value: "added", label: "Sort: Recently Added" },
                ]}
              />

              <button
                type="button"
                onClick={() =>
                  setTypeFilter((t) => (t === "movie" ? "series" : "movie"))
                }
                className={`ribbon-pill h-9 shrink-0 px-3 text-[11px] font-bold transition-colors ${
                  typeFilter === "movie"
                    ? "bg-[#342821] text-[#f6f0df]"
                    : "bg-[#3f7d7e] text-[#f6f0df]"
                }`}
                aria-label="Toggle Movies or Series"
              >
                {typeFilter === "movie" ? "Movies" : "Series"}
              </button>
            </div>
          )}
        </div>

        {/* Desktop Row 1: untouched */}
        <div className="hidden gap-3 sm:flex sm:flex-col lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, director, actor, country, year..."
              className="h-9 w-full border border-[#5c4b3f]/32 bg-[#eae1c9] pl-9 pr-8 text-sm text-[#342821] placeholder-[#7d6b5c] focus:border-[#bf574f] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7d6b5c] hover:text-[#bf574f]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
            {(["movie", "series"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTypeFilter(t);
                }}
                className={`ribbon-pill shrink-0 ${
                  typeFilter === t
                    ? "bg-[#342821] text-[#f6f0df]"
                    : "bg-[#62a5a6] text-[#f6f0df] hover:bg-[#3f7d7e]"
                }`}
              >
                {t === "movie" ? "Movies" : "Series"}
              </button>
            ))}

            <RetroSelect
              value={sortBy}
              onChange={(v) => setSortBy(v as SortKey)}
              className="w-[186px]"
              ariaLabel="Sort titles"
              options={[
                { value: "rating", label: "Sort: Highest Rated" },
                { value: "year", label: "Sort: Release Year" },
                { value: "title", label: "Sort: A – Z" },
                { value: "runtime", label: "Sort: Runtime" },
                { value: "added", label: "Sort: Recently Added" },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-dashed border-[#5c4b3f]/25 pt-2.5 sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:pt-3.5">
          <div className="hidden sm:block">
            <RetroSelect
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as "all" | WatchStatus)}
              className="w-[136px]"
              ariaLabel="Filter by status"
              options={[
                { value: "all", label: "All Statuses" },
                { value: "archive", label: "In Archive" },
                { value: "watchlist", label: "Watchlist" },
                { value: "watching", label: "Watching" },
                { value: "completed", label: "Completed" },
                { value: "on_hold", label: "On Hold" },
                { value: "dropped", label: "Dropped" },
              ]}
            />
          </div>

          <RetroSelect
            value={genreFilter}
            onChange={setGenreFilter}
            className="w-full sm:w-[134px]"
            ariaLabel="Filter by genre"
            options={[
              { value: "all", label: "All Genres" },
              ...allGenres.map((g) => ({ value: g, label: g })),
            ]}
          />

          <div className="hidden sm:block">
            <RetroSelect
              value={decadeFilter}
              onChange={setDecadeFilter}
              className="w-[136px]"
              ariaLabel="Filter by decade"
              options={[
                { value: "all", label: "All Decades" },
                ...allDecades.map((d) => ({ value: d, label: d })),
              ]}
            />
          </div>

          <RetroSelect
            value={languageFilter}
            onChange={setLanguageFilter}
            className="w-full sm:w-[146px]"
            ariaLabel="Filter by language"
            options={[
              { value: "all", label: "All Languages" },
              ...allLanguages.map((l) => ({ value: l, label: l })),
            ]}
          />

          <div className="col-span-2 flex items-center gap-2 sm:contents">
            <RetroSelect
              value={providerFilter}
              onChange={setProviderFilter}
              className="min-w-0 flex-1 sm:w-[162px] sm:flex-none"
              ariaLabel="Filter by streaming platform"
              options={[
                {
                  value: "all",
                  label: "Watch Here",
                },
                ...allProviders.map((p) => ({ value: p, label: p })),
              ]}
            />

            <button
              type="button"
              onClick={() => setEditorsOnly((e) => !e)}
              className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 px-3 text-xs font-bold leading-none transition-colors sm:order-2 sm:w-auto sm:px-3.5 ${
                editorsOnly
                  ? "border border-[#342821] bg-[#342821] text-[#eae1c9]"
                  : "border border-[#5c4b3f]/32 bg-[#eae1c9] text-[#5c4b3f] hover:border-[#342821] hover:text-[#342821]"
              }`}
            >
              <Sparkles className={`h-3.5 w-3.5 ${editorsOnly ? "text-[#62a5a6]" : ""}`} />
              <span>Editor&apos;s</span>
            </button>

            <button
              type="button"
              onClick={() => setFavoritesOnly((f) => !f)}
              aria-label="Favorites"
              title="Favorites"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 text-xs font-bold leading-none transition-colors sm:order-1 sm:w-auto sm:px-3.5 ${
                favoritesOnly
                  ? "border border-[#bf574f] bg-[#bf574f] text-[#f6f0df]"
                  : "border border-[#5c4b3f]/32 bg-[#eae1c9] text-[#5c4b3f] hover:border-[#bf574f] hover:text-[#bf574f]"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${favoritesOnly ? "fill-current" : ""}`} />
              <span className="hidden sm:inline">Favorites</span>
            </button>
          </div>

          {(query ||
            statusFilter !== "all" ||
            genreFilter !== "all" ||
            decadeFilter !== "all" ||
            languageFilter !== "all" ||
            providerFilter !== "all" ||
            favoritesOnly ||
            editorsOnly) && (
            <button
              type="button"
              onClick={clearFilters}
              className="col-span-2 inline-flex h-8 items-center justify-center px-2 text-xs font-bold text-[#bf574f] underline underline-offset-4 hover:text-[#9c423b] sm:order-3 sm:col-span-1 sm:h-9"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="retro-card px-6 py-16 text-center">
          <p className="font-display text-2xl font-bold text-[#342821]">No matching titles</p>
          <p className="mt-2 text-sm text-[#5c4b3f]">
            Adjust your filters or add this title directly to your archive.
          </p>
          <button type="button" onClick={clearFilters} className="ribbon-btn ribbon-btn-red mt-5">
            Reset Filters
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                onClickCapture={() => {
                  saveScroll(currentUrl);
                  saveLastArchiveUrl(currentUrl);
                  saveNavState<DiscoverSavedState>(DISCOVER_STATE_KEY, {
                    url: currentUrl,
                    visibleCount,
                  });
                }}
              >
                <MediaCard
                  item={item}
                  showStatus
                  href={`/title/${item.slug}?from=archive&type=${typeFilter}`}
                />
              </div>
            ))}
          </div>
          {remainingCount > 0 && (
            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="ribbon-btn ribbon-btn-teal"
              >
                Show {Math.min(PAGE_SIZE, remainingCount)} More ({remainingCount} remaining)
              </button>
              <p className="font-ticket text-[10px] text-[#7d6b5c]">
                Showing {visibleItems.length} of {filtered.length}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="retro-card overflow-x-auto">
            <table className="w-full border-collapse text-left sm:min-w-[680px]">
              <thead className="bg-[#3f7d7e] text-[#f6f0df]">
                <tr className="font-ticket text-[10px] uppercase tracking-[0.12em] sm:tracking-[0.14em]">
                  <th className="px-3 py-2.5 sm:px-4 sm:py-3">Title</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Type</th>
                  <th className="w-16 px-2 py-2.5 text-center sm:w-auto sm:px-4 sm:py-3 sm:text-left">Year</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Director / Creator</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Runtime</th>
                  <th className="w-16 px-3 py-2.5 text-right sm:w-auto sm:px-4 sm:py-3">Rating</th>
                  <th className="hidden px-4 py-3 text-right sm:table-cell">Fav</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dashed divide-[#5c4b3f]/25 text-sm">
                {visibleItems.map((item) => {
                  const shownRating =
                    settings.showCommunityRatings && item.communityRating > 0
                      ? item.communityRating.toFixed(1)
                      : null;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => {
                        saveScroll(currentUrl);
                        saveLastArchiveUrl(currentUrl);
                        saveNavState<DiscoverSavedState>(DISCOVER_STATE_KEY, {
                          url: currentUrl,
                          visibleCount,
                        });
                        router.push(`/title/${item.slug}?from=archive&type=${typeFilter}`);
                      }}
                      className="group cursor-pointer transition-colors hover:bg-[#eae1c9]/65"
                    >
                      <td className="px-3 py-2.5 sm:px-4 sm:py-3">
                        <Link
                          href={`/title/${item.slug}?from=archive&type=${typeFilter}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            saveScroll(currentUrl);
                            saveLastArchiveUrl(currentUrl);
                            saveNavState<DiscoverSavedState>(DISCOVER_STATE_KEY, {
                              url: currentUrl,
                              visibleCount,
                            });
                          }}
                          className="font-display text-sm font-bold leading-snug text-[#342821] group-hover:text-[#bf574f] sm:text-base"
                        >
                          {item.title}
                        </Link>
                      </td>
                      <td className="hidden px-4 py-3 font-ticket text-[11px] uppercase text-[#5c4b3f] sm:table-cell">
                        {item.type}
                      </td>
                      <td className="px-2 py-2.5 text-center font-ticket text-[11px] text-[#5c4b3f] sm:px-4 sm:py-3 sm:text-left sm:text-xs">{item.year}</td>
                      <td className="hidden px-4 py-3 text-xs text-[#5c4b3f] sm:table-cell">{item.director}</td>
                      <td className="hidden px-4 py-3 font-ticket text-xs text-[#5c4b3f] sm:table-cell">
                        {item.type === "series"
                          ? `${item.seasons?.length || 1}S`
                          : formatRuntime(item.runtimeMinutes)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-ticket text-[11px] font-bold text-[#342821] sm:px-4 sm:py-3 sm:text-xs">
                        {shownRating ? (
                          <span className="inline-flex items-center gap-1">
                            <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                            {shownRating}
                          </span>
                        ) : (
                          <span className="text-[#9e8e7e]">—</span>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 text-right sm:table-cell">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(item.id);
                          }}
                          aria-label={item.favorite ? "Remove favorite" : "Add to favorites"}
                          className="p-1 text-[#7d6b5c] hover:text-[#bf574f]"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              item.favorite ? "fill-[#bf574f] text-[#bf574f]" : ""
                            }`}
                          />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {remainingCount > 0 && (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="ribbon-btn ribbon-btn-teal"
              >
                Show {Math.min(PAGE_SIZE, remainingCount)} More ({remainingCount} remaining)
              </button>
              <p className="font-ticket text-[10px] text-[#7d6b5c]">
                Showing {visibleItems.length} of {filtered.length}
              </p>
            </div>
          )}
        </div>
      )}

      <PickForMeModal
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        candidates={filtered}
        sourceLabel={typeFilter === "movie" ? "Movies" : "Series"}
        filterSummary={activeFilterSummary}
        providerMap={providerMap}
        detailHrefBuilder={(it) => `/title/${it.slug}?from=archive&type=${typeFilter}`}
        onBeforeNavigate={() => {
          saveScroll(currentUrl);
          saveLastArchiveUrl(currentUrl);
          saveNavState<DiscoverSavedState>(DISCOVER_STATE_KEY, {
            url: currentUrl,
            visibleCount,
          });
        }}
        defaultUnwatchedOnly={statusFilter !== "completed"}
        allowEditorsToggle={!editorsOnly}
      />
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={null}>
      <DiscoverContent />
    </Suspense>
  );
}
