"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Check, Eye, EyeOff, Film, Loader2, Plus, Search, Sparkles, Tv, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { CORE_GENRES, type MediaType, type SeasonItem, type WatchStatus } from "@/types/media";
import { StarRating } from "@/components/StarRating";
import { RetroSelect } from "@/components/RetroSelect";

interface SearchHit {
  tmdbId: number;
  title: string;
  year: string;
  type: MediaType;
  poster: string | null;
}

export function AddMediaModal() {
  const router = useRouter();
  const { items, addModalOpen, setAddModalOpen, addMedia, notify } = useArchive();
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Manual fields hidden by default — toggled with the small eye icon
  const [showManual, setShowManual] = useState(false);

  // Live TMDB search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
  const [visibleCount, setVisibleCount] = useState(6);
  const [searchPage, setSearchPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [autofillingId, setAutofillingId] = useState<number | null>(null);
  const [quickAddingKey, setQuickAddingKey] = useState<string | null>(null);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(new Set());

  // Form fields
  const [type, setType] = useState<MediaType>("movie");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [endYear, setEndYear] = useState<number | undefined>(undefined);
  const [runtimeMinutes, setRuntimeMinutes] = useState("120");
  const [director, setDirector] = useState("");
  const [castText, setCastText] = useState("");
  const [country, setCountry] = useState("");
  const [language, setLanguage] = useState("English");
  const [genres, setGenres] = useState<string[]>(["Drama"]);
  const [synopsis, setSynopsis] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [communityRating, setCommunityRating] = useState<number | undefined>(undefined);
  const [awards, setAwards] = useState<string[]>([]);
  const [externalId, setExternalId] = useState<string | undefined>(undefined);
  const [fetchedSeasons, setFetchedSeasons] = useState<SeasonItem[] | undefined>(undefined);
  const [status, setStatus] = useState<WatchStatus>("archive");
  const [userRating, setUserRating] = useState<number | null>(null);
  const [seasonCount, setSeasonCount] = useState("1");
  const [episodesPerSeason, setEpisodesPerSeason] = useState("8");
  const [error, setError] = useState("");

  // Auto-focus TMDB search input & reset status to Archive on open
  useEffect(() => {
    if (!addModalOpen) return;
    setShowManual(false);
    setStatus("archive");
    setError("");
    setAddedKeys(new Set());
    setQuickAddingKey(null);
    window.setTimeout(() => searchInputRef.current?.focus(), 40);
  }, [addModalOpen]);

  // Close Add modal cleanly on Esc
  useEffect(() => {
    if (!addModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAddModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addModalOpen, setAddModalOpen]);

  // Debounced live search on TMDB via our server API route
  useEffect(() => {
    if (!addModalOpen) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setVisibleCount(6);
      setSearchPage(1);
      setTotalPages(1);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      setVisibleCount(6);
      setSearchPage(1);
      try {
        const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}&page=1`);
        const data = await res.json();
        if (!res.ok) {
          setSearchError(data.error || "Search failed — check TMDB API key.");
          setSearchResults([]);
          setTotalPages(1);
        } else {
          setSearchResults(Array.isArray(data.results) ? data.results : []);
          setSearchPage(Number(data.page) || 1);
          setTotalPages(Number(data.totalPages) || 1);
        }
        setHasSearched(true);
      } catch {
        setSearchError("Could not reach TMDB search API.");
        setSearchResults([]);
        setTotalPages(1);
        setHasSearched(true);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery, addModalOpen]);

  if (!addModalOpen) return null;

  const handlePickSearchHit = async (hit: SearchHit) => {
    setAutofillingId(hit.tmdbId);
    try {
      const res = await fetch(
        `/api/tmdb/details?id=${encodeURIComponent(String(hit.tmdbId))}&type=${hit.type}`
      );
      const data = await res.json();
      if (!res.ok || !data.details) {
        notify("Could not fetch full details from TMDB", "crimson");
        return;
      }
      const d = data.details;
      setType(d.type);
      setTitle(d.title);
      setYear(String(d.year));
      setEndYear(d.endYear);
      setRuntimeMinutes(String(d.runtimeMinutes));
      setDirector(d.director || "");
      setCastText((d.cast || []).join(", "));
      setCountry(d.country || "");
      setLanguage(d.language || "English");
      setGenres(d.genres?.length ? d.genres : ["Drama"]);
      setSynopsis(d.synopsis || "");
      setPosterUrl(d.posterUrl || "");
      setCommunityRating(d.communityRating || undefined);
      setAwards(d.awards || []);
      setExternalId(d.externalId);
      if (d.seasons?.length) {
        setFetchedSeasons(d.seasons);
        setSeasonCount(String(d.seasons.length));
        setEpisodesPerSeason(String(d.seasons[0].episodes.length || 8));
      } else if (d.totalSeasons) {
        setFetchedSeasons(undefined);
        setSeasonCount(String(d.totalSeasons));
      }
      setSearchQuery("");
      setSearchResults([]);
      setHasSearched(false);
      setError("");
      notify(`Loaded "${d.title}"`, "emerald");
    } catch {
      notify("Network error while fetching details", "crimson");
    } finally {
      setAutofillingId(null);
    }
  };

  const handleQuickAddHit = async (hit: SearchHit) => {
    const key = `${hit.type}-${hit.tmdbId}`;
    setQuickAddingKey(key);
    try {
      const res = await fetch(
        `/api/tmdb/details?id=${encodeURIComponent(String(hit.tmdbId))}&type=${hit.type}`
      );
      const data = await res.json();
      if (!res.ok || !data.details) {
        notify("Could not fetch full details from TMDB", "crimson");
        return;
      }
      const d = data.details;
      addMedia({
        title: d.title,
        originalTitle: d.originalTitle,
        type: d.type,
        year: d.year,
        endYear: d.endYear,
        runtimeMinutes: d.runtimeMinutes,
        genres: d.genres?.length ? d.genres : ["Drama"],
        director: d.director || "",
        cast: d.cast || [],
        country: d.country || "—",
        language: d.language || "English",
        tagline: d.tagline || "",
        synopsis: d.synopsis || "",
        awards: d.awards || [],
        posterUrl: d.posterUrl || undefined,
        backdropUrl: d.backdropUrl || undefined,
        communityRating: d.communityRating || undefined,
        externalId: d.externalId,
        sourceProvider: "tmdb",
        seasons: d.seasons,
        status: "archive",
      });
      setAddedKeys((prev) => new Set(prev).add(key));
    } catch {
      notify("Network error while adding title", "crimson");
    } finally {
      setQuickAddingKey(null);
    }
  };

  const toggleGenre = (g: string) => {
    setGenres((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g].slice(0, 5)
    );
  };

  const handleLoadMore = async () => {
    const nextCount = visibleCount + 6;
    if (nextCount <= searchResults.length || searchPage >= totalPages) {
      setVisibleCount(nextCount);
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setLoadingMore(true);
    try {
      const nextPage = searchPage + 1;
      const res = await fetch(
        `/api/tmdb/search?q=${encodeURIComponent(q)}&page=${nextPage}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.results)) {
        setSearchResults((prev) => {
          const seen = new Set(prev.map((h) => `${h.type}-${h.tmdbId}`));
          const appended = (data.results as SearchHit[]).filter(
            (h) => !seen.has(`${h.type}-${h.tmdbId}`)
          );
          return [...prev, ...appended];
        });
        setSearchPage(Number(data.page) || nextPage);
        setTotalPages(Number(data.totalPages) || nextPage);
      }
      setVisibleCount(nextCount);
    } finally {
      setLoadingMore(false);
    }
  };

  const reset = () => {
    setSearchQuery("");
    setSearchResults([]);
    setVisibleCount(6);
    setSearchPage(1);
    setTotalPages(1);
    setHasSearched(false);
    setSearchError(null);
    setTitle("");
    setDirector("");
    setCastText("");
    setCountry("");
    setSynopsis("");
    setPosterUrl("");
    setCommunityRating(undefined);
    setAwards([]);
    setExternalId(undefined);
    setFetchedSeasons(undefined);
    setEndYear(undefined);
    setUserRating(null);
    setGenres(["Drama"]);
    setStatus("archive");
    setError("");
    setShowManual(false);
    setAddedKeys(new Set());
    setQuickAddingKey(null);
  };

  const saveWithStatus = (targetStatus: WatchStatus) => {
    if (!title.trim()) {
      setError("Search and pick a title above, or tap the eye icon to enter manually.");
      return;
    }
    const created = addMedia({
      title,
      type,
      year: parseInt(year, 10) || new Date().getFullYear(),
      endYear,
      runtimeMinutes: parseInt(runtimeMinutes, 10) || (type === "series" ? 48 : 115),
      director: director || "Unknown",
      cast: castText
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
      country: country || "—",
      language: language || "English",
      genres: genres.length ? genres : ["Drama"],
      synopsis,
      awards,
      posterUrl: posterUrl || undefined,
      communityRating,
      externalId,
      sourceProvider: externalId ? "tmdb" : "manual",
      status: targetStatus,
      userRating,
      seasons: type === "series" ? fetchedSeasons : undefined,
      seasonCount: type === "series" ? parseInt(seasonCount, 10) || 1 : undefined,
      episodesPerSeason:
        type === "series" ? parseInt(episodesPerSeason, 10) || 8 : undefined,
    });
    reset();
    setAddModalOpen(false);
    router.push(`/title/${created.slug}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveWithStatus(status);
  };

  const inputClass =
    "w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm text-[#342821] placeholder-[#948374] focus:border-[#bf574f] focus:outline-none";

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-[#342821]/60 px-4 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+3.5rem)] backdrop-blur-[2px] sm:p-4"
      onClick={() => setAddModalOpen(false)}
    >
      <div
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden border-2 border-[#342821] bg-[#eae1c9] shadow-2xl sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with subtle Eye toggle for manual entry */}
        <div className="flex shrink-0 items-center justify-between border-b border-dashed border-[#5c4b3f]/45 bg-[#bf574f] px-4 py-3 text-[#f6f0df] sm:px-6 sm:py-4">
          <h2 className="font-display text-lg font-extrabold sm:text-2xl">Add Movie or Series</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowManual((s) => !s)}
              title={showManual ? "Hide manual fields" : "Show manual fields"}
              aria-label={showManual ? "Hide manual fields" : "Show manual fields"}
              className={`flex h-8 w-8 items-center justify-center transition-colors ${
                showManual
                  ? "bg-[#342821] text-[#eae1c9]"
                  : "text-[#f6f0df]/85 hover:bg-[#9c423b] hover:text-white"
              }`}
            >
              {showManual ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="flex h-8 w-8 items-center justify-center text-[#f6f0df] hover:text-[#342821]"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Default Primary: Live Auto-Fill Search Bar (TMDB) */}
          <div className="border-2 border-dashed border-[#3f7d7e] bg-[#f6f0df] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-ticket text-[10px] font-bold uppercase tracking-[0.12em] text-[#3f7d7e]">
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Fill from TMDB
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type a movie or series name..."
                className="h-10 w-full border border-[#5c4b3f]/30 bg-[#eae1c9] pl-9 pr-9 text-sm text-[#342821] placeholder-[#7d6b5c] focus:border-[#3f7d7e] focus:outline-none"
              />
              {searching && (
                <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#3f7d7e]" />
              )}
            </div>

            {searchError && (
              <p className="mt-2 bg-[#bf574f] px-3 py-1.5 text-xs font-semibold text-[#f6f0df]">
                {searchError}
              </p>
            )}

            {!searching && !searchError && hasSearched && searchResults.length === 0 && searchQuery.trim().length >= 2 && (
              <p className="mt-2 text-xs font-medium text-[#7d6b5c]">
                No matches for &ldquo;{searchQuery.trim()}&rdquo; — check the spelling or tap the eye icon to enter manually.
              </p>
            )}

            {searchResults.length > 0 && (
              <div className="mt-2.5 divide-y divide-dashed divide-[#5c4b3f]/25 border border-[#5c4b3f]/25 bg-[#eae1c9]">
                {searchResults.slice(0, visibleCount).map((hit) => {
                  const hitKey = `${hit.type}-${hit.tmdbId}`;
                  const isAdded =
                    addedKeys.has(hitKey) ||
                    items.some(
                      (it) =>
                        it.type === hit.type &&
                        it.title.toLowerCase() === hit.title.toLowerCase() &&
                        String(it.year) === String(hit.year)
                    );
                  const isAdding = quickAddingKey === hitKey;
                  const isViewing = autofillingId === hit.tmdbId;
                  return (
                    <div
                      key={hitKey}
                      className={`flex w-full items-center gap-3 p-2 transition-colors ${
                        isAdded
                          ? "border-l-[3px] border-l-[#3f7d7e] bg-[#62a5a6]/18"
                          : "hover:bg-[#f6f0df]"
                      }`}
                    >
                      <div className="h-14 w-10 shrink-0 overflow-hidden border border-[#f6f0df] bg-[#342821] shadow-sm">
                        {hit.poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={hit.poster}
                            alt={hit.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[8px] text-[#eae1c9]">
                            No img
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-display text-sm font-bold text-[#342821]">
                          {hit.title}
                        </div>
                        <div className="font-ticket text-[10px] uppercase text-[#5c4b3f]">
                          {hit.type} · {hit.year}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePickSearchHit(hit)}
                          disabled={autofillingId !== null || isAdding}
                          className="inline-flex h-7 items-center gap-1 bg-[#3f7d7e] px-2.5 text-[10px] font-bold text-[#f6f0df] transition-colors hover:bg-[#2e5d5e] disabled:opacity-60"
                        >
                          {isViewing ? "Loading..." : "View"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAddHit(hit)}
                          disabled={isAdded || isAdding || isViewing}
                          className={`inline-flex h-7 items-center gap-1 px-2.5 text-[10px] font-bold transition-colors ${
                            isAdded
                              ? "bg-[#3f7d7e]/20 text-[#265051]"
                              : "bg-[#bf574f] text-[#f6f0df] hover:bg-[#9c423b] disabled:opacity-60"
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="h-3 w-3" /> Added
                            </>
                          ) : isAdding ? (
                            "Adding..."
                          ) : (
                            <>
                              <Plus className="h-3 w-3" /> Add
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {error && <p className="text-xs font-semibold text-[#bf574f]">{error}</p>}

          {/* Loaded Title Preview Card (clean, fast confirmation) */}
          {title && !showManual && (
            <div className="space-y-4 border border-[#5c4b3f]/25 bg-[#f6f0df] p-4">
              <div className="flex items-start gap-4">
                {posterUrl && (
                  <div className="w-20 shrink-0 bg-[#eae1c9] p-1 shadow-md">
                    <div className="aspect-[2/3] w-full overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={posterUrl} alt={title} className="h-full w-full object-cover" />
                    </div>
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-extrabold text-[#342821]">
                      {title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setTitle("");
                        setPosterUrl("");
                        setExternalId(undefined);
                      }}
                      className="text-xs font-bold text-[#bf574f] hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <p className="font-ticket text-[11px] uppercase text-[#5c4b3f]">
                    {type} · {year}
                    {communityRating ? ` · ★ ${communityRating.toFixed(1)}` : ""}
                    {fetchedSeasons ? ` · ${fetchedSeasons.length} seasons` : ""}
                  </p>
                  {director && (
                    <p className="text-xs text-[#5c4b3f]">{director}</p>
                  )}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {genres.map((g) => (
                      <span
                        key={g}
                        className="bg-[#62a5a6] px-2 py-0.5 font-ticket text-[9px] font-bold uppercase text-[#f6f0df]"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Quick personal fields */}
              <div className="grid grid-cols-1 gap-3 border-t border-dashed border-[#5c4b3f]/30 pt-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                    Save To
                  </span>
                  <RetroSelect
                    value={status}
                    onChange={(v) => setStatus(v as WatchStatus)}
                    variant="cream"
                    className="w-full"
                    options={[
                      { value: "archive", label: "In Archive" },
                      { value: "watchlist", label: "Watchlist" },
                      { value: "watching", label: "Watching" },
                      { value: "completed", label: "Completed" },
                      { value: "on_hold", label: "On Hold" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                    Your Rating (optional)
                  </span>
                  <StarRating value={userRating} onChange={setUserRating} size="sm" />
                </div>
              </div>
            </div>
          )}

          {/* Hidden Manual Fields (revealed via the Eye icon) */}
          {showManual && (
            <div className="space-y-4 border-t border-dashed border-[#5c4b3f]/40 pt-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setType("movie");
                    setRuntimeMinutes("120");
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-[0.1em] ${
                    type === "movie"
                      ? "bg-[#3f7d7e] text-[#f6f0df]"
                      : "border border-[#5c4b3f]/25 bg-[#f6f0df] text-[#5c4b3f]"
                  }`}
                >
                  <Film className="h-4 w-4" />
                  Movie
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType("series");
                    setRuntimeMinutes("48");
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-[0.1em] ${
                    type === "series"
                      ? "bg-[#3f7d7e] text-[#f6f0df]"
                      : "border border-[#5c4b3f]/25 bg-[#f6f0df] text-[#5c4b3f]"
                  }`}
                >
                  <Tv className="h-4 w-4" />
                  Series
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c4b3f]">
                    Title *
                  </span>
                  <input
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setError("");
                    }}
                    placeholder="Enter title manually..."
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c4b3f]">
                    {type === "series" ? "Creator / Showrunner" : "Director"}
                  </span>
                  <input
                    value={director}
                    onChange={(e) => setDirector(e.target.value)}
                    placeholder="Director or creator name"
                    className={inputClass}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Year</span>
                  <input type="number" value={year} onChange={(e) => setYear(e.target.value)} className={inputClass} />
                </label>
                <label className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                    {type === "series" ? "Ep. Mins" : "Runtime"}
                  </span>
                  <input type="number" value={runtimeMinutes} onChange={(e) => setRuntimeMinutes(e.target.value)} className={inputClass} />
                </label>
                <div className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Status</span>
                  <RetroSelect
                    value={status}
                    onChange={(v) => setStatus(v as WatchStatus)}
                    variant="paper"
                    className="w-full"
                    options={[
                      { value: "archive", label: "In Archive" },
                      { value: "watchlist", label: "Watchlist" },
                      { value: "watching", label: "Watching" },
                      { value: "completed", label: "Completed" },
                      { value: "on_hold", label: "On Hold" },
                      { value: "dropped", label: "Dropped" },
                    ]}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Genres</span>
                <div className="flex flex-wrap gap-1.5">
                  {CORE_GENRES.map((g) => {
                    const active = genres.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleGenre(g)}
                        className={`ribbon-pill ${
                          active
                            ? "bg-[#bf574f] text-[#f6f0df]"
                            : "bg-[#f6f0df] text-[#5c4b3f] hover:bg-[#dcd0b2]"
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Your Rating</span>
                <StarRating value={userRating} onChange={setUserRating} />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Country</span>
                  <input value={country} onChange={(e) => setCountry(e.target.value)} className={inputClass} />
                </label>
                <label className="space-y-1">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Language</span>
                  <input value={language} onChange={(e) => setLanguage(e.target.value)} className={inputClass} />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Cast</span>
                  <input value={castText} onChange={(e) => setCastText(e.target.value)} className={inputClass} />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Poster Image URL</span>
                  <input value={posterUrl} onChange={(e) => setPosterUrl(e.target.value)} placeholder="Auto-filled from TMDB or paste URL..." className={inputClass} />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Synopsis</span>
                  <textarea rows={3} value={synopsis} onChange={(e) => setSynopsis(e.target.value)} className={inputClass} />
                </label>
              </div>
            </div>
          )}

          {/* Footer Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#5c4b3f]/40 pt-4">
            <div>
              {searchResults.length > 0 &&
                (visibleCount < searchResults.length || searchPage < totalPages) && (
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="inline-flex h-9 items-center gap-1.5 border border-[#3f7d7e] bg-[#f6f0df] px-3.5 text-xs font-bold uppercase tracking-[0.06em] text-[#3f7d7e] transition-colors hover:bg-[#3f7d7e] hover:text-[#f6f0df] disabled:opacity-60"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading...
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" /> Show 6 More
                      </>
                    )}
                  </button>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-3 py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#5c4b3f] hover:text-[#342821] sm:px-4"
              >
                Cancel
              </button>
              {title.trim() && (
                <button
                  type="button"
                  onClick={() => saveWithStatus("watchlist")}
                  className="inline-flex h-9 items-center gap-1.5 bg-[#3f7d7e] px-3 text-xs font-bold text-[#f6f0df] transition-colors hover:bg-[#2e5d5e] sm:h-10 sm:px-3.5"
                >
                  <Bookmark className="h-3.5 w-3.5" /> + Watchlist
                </button>
              )}
              <button
                type="submit"
                disabled={!title.trim()}
                className="ribbon-btn ribbon-btn-red disabled:cursor-not-allowed disabled:opacity-45"
              >
                Save to Archive
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
