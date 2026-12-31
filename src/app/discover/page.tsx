"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Grid3X3, Heart, List, Plus, Search, Star, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { WatchStatus } from "@/types/media";
import { formatRuntime, getDecade } from "@/lib/format";
import { MediaCard } from "@/components/MediaCard";
import { RetroSelect } from "@/components/RetroSelect";

type SortKey = "rating" | "year" | "title" | "added" | "runtime";

const PROVIDERS_CACHE_KEY = "popculture_providers_in_v1";
const SHARED_PROVIDERS_CACHE_KEY = "popculture_shared_providers_in_v1";
const PROVIDERS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SHARED_PROVIDERS_TTL_MS = 6 * 60 * 60 * 1000;
const PAGE_SIZE = 50;

interface CachedProviderEntry {
  names: string[];
  updatedAt: number;
}

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { items, settings, toggleFavorite, setAddModalOpen } = useArchive();

  const typeParam = searchParams.get("type");
  const initialType: "movie" | "series" =
    typeParam === "movie" || typeParam === "series" ? typeParam : "movie";

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"movie" | "series">(initialType);
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [providerMap, setProviderMap] = useState<Record<string, string[]>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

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
            overlay[id] = hit.names;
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
          decoded[id] = idxs.map((i) => dict[i]).filter(Boolean);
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
  const [statusFilter, setStatusFilter] = useState<"all" | WatchStatus>("all");
  const [genreFilter, setGenreFilter] = useState<string>("all");
  const [decadeFilter, setDecadeFilter] = useState<string>("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("year");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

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
        if (providerFilter !== "all") {
          const list = providerMap[it.id] || [];
          if (!list.includes(providerFilter)) return false;
        }
        if (favoritesOnly && !it.favorite) return false;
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
    providerFilter,
    providerMap,
    favoritesOnly,
    sortBy,
  ]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, typeFilter, statusFilter, genreFilter, decadeFilter, providerFilter, favoritesOnly, sortBy]);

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
    setProviderFilter("all");
    setFavoritesOnly(false);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-dashed border-[#5c4b3f]/45 pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-4xl font-extrabold text-[#bf574f] sm:text-5xl">
            Archive
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex h-10 border border-[#5c4b3f]/30 bg-[#f6f0df]">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`flex h-full w-10 items-center justify-center transition-colors ${
                viewMode === "grid" ? "bg-[#3f7d7e] text-[#f6f0df]" : "text-[#5c4b3f] hover:text-[#bf574f]"
              }`}
              aria-label="Grid view"
            >
              <Grid3X3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex h-full w-10 items-center justify-center transition-colors ${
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
            className="ribbon-btn ribbon-btn-red"
          >
            <Plus className="h-3.5 w-3.5" /> Add Title
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="retro-card space-y-3.5 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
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
                  router.replace(`/discover?type=${t}`, { scroll: false });
                }}
                className={`ribbon-pill ${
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

        <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-dashed border-[#5c4b3f]/25 pt-3.5">
          <RetroSelect
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as "all" | WatchStatus)}
            className="w-[148px]"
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

          <RetroSelect
            value={genreFilter}
            onChange={setGenreFilter}
            className="w-[148px]"
            ariaLabel="Filter by genre"
            options={[
              { value: "all", label: "All Genres" },
              ...allGenres.map((g) => ({ value: g, label: g })),
            ]}
          />

          <RetroSelect
            value={decadeFilter}
            onChange={setDecadeFilter}
            className="w-[148px]"
            ariaLabel="Filter by decade"
            options={[
              { value: "all", label: "All Decades" },
              ...allDecades.map((d) => ({ value: d, label: d })),
            ]}
          />

          <RetroSelect
            value={providerFilter}
            onChange={setProviderFilter}
            className="w-[172px]"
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
            onClick={() => setFavoritesOnly((f) => !f)}
            className={`inline-flex h-9 items-center justify-center gap-1.5 px-4 text-xs font-bold leading-none transition-colors ${
              favoritesOnly
                ? "border border-[#bf574f] bg-[#bf574f] text-[#f6f0df]"
                : "border border-[#5c4b3f]/32 bg-[#eae1c9] text-[#5c4b3f] hover:border-[#bf574f] hover:text-[#bf574f]"
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${favoritesOnly ? "fill-current" : ""}`} />
            <span>Favorites</span>
          </button>

          {(query ||
            statusFilter !== "all" ||
            genreFilter !== "all" ||
            decadeFilter !== "all" ||
            providerFilter !== "all" ||
            favoritesOnly) && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 items-center px-2 text-xs font-bold text-[#bf574f] underline underline-offset-4 hover:text-[#9c423b]"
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
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {visibleItems.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                showStatus
                href={`/title/${item.slug}?from=archive&type=${typeFilter}`}
              />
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
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead className="bg-[#3f7d7e] text-[#f6f0df]">
                <tr className="font-ticket text-[10px] uppercase tracking-[0.14em]">
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Year</th>
                  <th className="px-4 py-3">Director / Creator</th>
                  <th className="px-4 py-3">Runtime</th>
                  <th className="px-4 py-3 text-right">Rating</th>
                  <th className="px-4 py-3 text-right">Fav</th>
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
                      onClick={() =>
                        router.push(`/title/${item.slug}?from=archive&type=${typeFilter}`)
                      }
                      className="group cursor-pointer transition-colors hover:bg-[#eae1c9]/65"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/title/${item.slug}?from=archive&type=${typeFilter}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-display text-base font-bold text-[#342821] group-hover:text-[#bf574f]"
                        >
                          {item.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-ticket text-[11px] uppercase text-[#5c4b3f]">
                        {item.type}
                      </td>
                      <td className="px-4 py-3 font-ticket text-xs text-[#5c4b3f]">{item.year}</td>
                      <td className="px-4 py-3 text-xs text-[#5c4b3f]">{item.director}</td>
                      <td className="px-4 py-3 font-ticket text-xs text-[#5c4b3f]">
                        {item.type === "series"
                          ? `${item.seasons?.length || 1}S`
                          : formatRuntime(item.runtimeMinutes)}
                      </td>
                      <td className="px-4 py-3 text-right font-ticket text-xs font-bold text-[#342821]">
                        {shownRating ? (
                          <span className="inline-flex items-center gap-1">
                            <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                            {shownRating}
                          </span>
                        ) : (
                          <span className="text-[#9e8e7e]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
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
