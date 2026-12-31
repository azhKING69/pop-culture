"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Heart,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { MediaType, SeasonItem, WatchStatus } from "@/types/media";
import { saveLastArchiveUrl, saveScroll, saveSearchReturnUrl } from "@/lib/nav-state";

interface TmdbHit {
  tmdbId: number;
  title: string;
  year: string;
  type: MediaType;
  poster: string | null;
}

interface TmdbDetails {
  title: string;
  originalTitle?: string;
  type: MediaType;
  year: number;
  endYear?: number;
  runtimeMinutes: number;
  genres: string[];
  director: string;
  cast: string[];
  country: string;
  language: string;
  tagline?: string;
  synopsis: string;
  awards?: string[];
  posterUrl?: string;
  backdropUrl?: string;
  communityRating?: number;
  externalId?: string;
  seasons?: SeasonItem[];
}

export function CommandPalette() {
  const router = useRouter();
  const {
    commandOpen,
    setCommandOpen,
    setAddModalOpen,
    items,
    lists,
    peopleIndex,
    isFavoriteArtist,
    addMedia,
    notify,
  } = useArchive();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"archive" | "tmdb">("archive");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // TMDB search state
  const [tmdbResults, setTmdbResults] = useState<TmdbHit[]>([]);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [tmdbError, setTmdbError] = useState<string | null>(null);
  const [tmdbHasSearched, setTmdbHasSearched] = useState(false);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const [viewingKey, setViewingKey] = useState<string | null>(null);
  const [tmdbPreview, setTmdbPreview] = useState<TmdbDetails | null>(null);

  useEffect(() => {
    if (commandOpen) {
      setQuery("");
      setSource("archive");
      setActiveIndex(0);
      setTmdbResults([]);
      setTmdbError(null);
      setTmdbHasSearched(false);
      setAddingKey(null);
      setViewingKey(null);
      setTmdbPreview(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [commandOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, source]);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [commandOpen, setCommandOpen]);

  // Live debounced TMDB search when switched to TMDB mode
  useEffect(() => {
    if (!commandOpen || source !== "tmdb") return;
    const q = query.trim();
    if (q.length < 2) {
      setTmdbResults([]);
      setTmdbError(null);
      setTmdbHasSearched(false);
      setTmdbSearching(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setTmdbSearching(true);
      setTmdbError(null);
      try {
        const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) {
          setTmdbError(data.error || "Could not search TMDB");
          setTmdbResults([]);
        } else {
          setTmdbResults(Array.isArray(data.results) ? data.results : []);
        }
        setTmdbHasSearched(true);
      } catch {
        setTmdbError("Network error searching TMDB");
        setTmdbResults([]);
        setTmdbHasSearched(true);
      } finally {
        setTmdbSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [commandOpen, source, query]);

  const matchedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 6);
    return items
      .filter((it) =>
        [
          it.title,
          it.originalTitle || "",
          it.director,
          it.year.toString(),
          ...it.genres,
          ...it.tags,
          ...it.cast,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);
  }, [items, query]);

  const matchedPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return peopleIndex
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 3);
  }, [peopleIndex, query]);

  const matchedLists = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return lists.filter((l) =>
      `${l.name} ${l.subtitle} ${l.description}`.toLowerCase().includes(q)
    );
  }, [lists, query]);

  const allResults = useMemo(() => {
    if (source !== "archive") return [];
    const res: Array<{ key: string; href: string }> = [];
    for (const p of matchedPeople) {
      res.push({
        key: `person:${p.slug}`,
        href: `/person/${p.slug}?name=${encodeURIComponent(p.name)}&from=search`,
      });
    }
    for (const it of matchedItems) {
      res.push({ key: `item:${it.id}`, href: `/title/${it.slug}?from=search` });
    }
    for (const l of matchedLists) {
      res.push({ key: `list:${l.id}`, href: `/lists?list=${encodeURIComponent(l.id)}` });
    }
    return res;
  }, [source, matchedItems, matchedPeople, matchedLists]);

  useEffect(() => {
    if (!commandOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        if (tmdbPreview) {
          setTmdbPreview(null);
        } else {
          setCommandOpen(false);
        }
        return;
      }
      if (source !== "archive" || allResults.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % allResults.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + allResults.length) % allResults.length);
      } else if (e.key === "Enter") {
        const chosen = allResults[activeIndex] || allResults[0];
        if (chosen) {
          e.preventDefault();
          const current = window.location.pathname + window.location.search;
          saveSearchReturnUrl(current);
          saveScroll(current);
          if (current.startsWith("/discover")) saveLastArchiveUrl(current);
          setCommandOpen(false);
          router.push(chosen.href);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [commandOpen, setCommandOpen, source, allResults, activeIndex, router, tmdbPreview]);

  if (!commandOpen) return null;

  const go = (href: string, preserveReturn = false) => {
    if (preserveReturn) {
      const current = window.location.pathname + window.location.search;
      saveSearchReturnUrl(current);
      saveScroll(current);
      if (current.startsWith("/discover")) saveLastArchiveUrl(current);
    }
    setCommandOpen(false);
    router.push(href);
  };

  const findExisting = (hit: TmdbHit) =>
    items.find(
      (it) =>
        (it.externalId && String(it.externalId) === String(hit.tmdbId) && it.type === hit.type) ||
        (it.type === hit.type &&
          it.title.toLowerCase() === hit.title.toLowerCase() &&
          String(it.year) === String(hit.year))
    );

  const fetchDetails = async (hit: TmdbHit): Promise<TmdbDetails | null> => {
    const res = await fetch(
      `/api/tmdb/details?id=${encodeURIComponent(String(hit.tmdbId))}&type=${hit.type}`
    );
    const data = await res.json();
    if (!res.ok || !data.details) {
      notify("Could not load details from TMDB", "crimson");
      return null;
    }
    return data.details as TmdbDetails;
  };

  const createFromDetails = (d: TmdbDetails, targetStatus: WatchStatus) =>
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
      status: targetStatus,
    });

  const handleViewTmdbHit = async (hit: TmdbHit) => {
    const key = `${hit.type}-${hit.tmdbId}`;
    setViewingKey(key);
    try {
      const details = await fetchDetails(hit);
      if (details) setTmdbPreview(details);
    } catch {
      notify("Network error loading TMDB details", "crimson");
    } finally {
      setViewingKey(null);
    }
  };

  const handleQuickAddTmdbHit = async (hit: TmdbHit) => {
    const key = `${hit.type}-${hit.tmdbId}`;
    setAddingKey(key);
    try {
      const details = await fetchDetails(hit);
      if (details) createFromDetails(details, "archive");
    } catch {
      notify("Network error adding from TMDB", "crimson");
    } finally {
      setAddingKey(null);
    }
  };

  const handleSavePreview = (targetStatus: WatchStatus) => {
    if (!tmdbPreview) return;
    const created = createFromDetails(tmdbPreview, targetStatus);
    setTmdbPreview(null);
    go(`/title/${created.slug}?from=search`, true);
  };

  let rowCursor = 0;

  return (
    <div
      className="modal-backdrop-enter fixed inset-0 z-[60] flex items-start justify-center bg-[#342821]/55 px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+3.5rem)] backdrop-blur-[2px] sm:pt-[10vh] sm:pb-[10vh]"
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="modal-panel-enter flex max-h-full w-full max-w-xl flex-col overflow-hidden border-2 border-[#342821] bg-[#f6f0df] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-dashed border-[#5c4b3f]/45 bg-[#eae1c9] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#bf574f]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (tmdbPreview) setTmdbPreview(null);
            }}
            placeholder={
              source === "tmdb"
                ? "Search TMDB for any movie or series..."
                : "Search movies, series, directors, genres, years..."
            }
            className="w-full bg-transparent text-sm text-[#342821] placeholder-[#7d6b5c] focus:outline-none"
          />
          {source === "tmdb" && tmdbSearching && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#3f7d7e]" />
          )}
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            aria-label="Close search"
            className="p-1 text-[#5c4b3f] hover:text-[#bf574f]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* ARCHIVE ⇄ TMDB Toggle Strip */}
        <div className="flex shrink-0 items-center justify-between border-b border-dashed border-[#5c4b3f]/30 bg-[#f6f0df] px-4 py-2">
          <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#7d6b5c]">
            {source === "tmdb" ? "Searching TMDB" : "Searching Archive"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={source === "tmdb"}
            onClick={() => {
              setTmdbPreview(null);
              setSource((s) => (s === "archive" ? "tmdb" : "archive"));
              window.setTimeout(() => inputRef.current?.focus(), 20);
            }}
            className="flex shrink-0 items-center gap-2 font-ticket text-[10px] font-bold uppercase tracking-[0.06em] text-[#5c4b3f]"
          >
            <span className={source === "archive" ? "text-[#342821]" : "opacity-50"}>
              Archive
            </span>
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                source === "tmdb" ? "bg-[#3f7d7e]" : "bg-[#342821]"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#f6f0df] transition-transform ${
                  source === "tmdb" ? "translate-x-[18px]" : "translate-x-0.5"
                }`}
              />
            </span>
            <span
              className={`inline-flex items-center gap-1 ${
                source === "tmdb" ? "text-[#3f7d7e]" : "opacity-50"
              }`}
            >
              <Sparkles className="h-3 w-3" /> TMDB
            </span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-4">
          {source === "archive" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setCommandOpen(false);
                  setAddModalOpen(true);
                }}
                className="mb-3 flex w-full items-center justify-between bg-[#bf574f] px-3 py-2 text-left text-xs font-bold text-[#f6f0df] hover:bg-[#9c423b]"
              >
                <span className="flex items-center gap-2">
                  <Plus className="h-3.5 w-3.5" />
                  Add new movie or series
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              {matchedPeople.length > 0 && (
                <div className="mb-3">
                  <div className="px-2 py-1 font-ticket text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7d6b5c]">
                    People
                  </div>
                  {matchedPeople.map((p) => {
                    const idx = rowCursor++;
                    const isActive = idx === activeIndex;
                    const roleText =
                      p.directedCount > 0 && p.actedCount > 0
                        ? "Director · Actor"
                        : p.directedCount > 0
                        ? "Director / Creator"
                        : "Actor";
                    const fav = isFavoriteArtist(p.slug);
                    return (
                      <button
                        key={p.slug}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() =>
                          go(`/person/${p.slug}?name=${encodeURIComponent(p.name)}&from=search`, true)
                        }
                        className={`flex w-full items-center justify-between gap-3 px-2 py-2 text-left transition-colors ${
                          isActive ? "bg-[#eae1c9]" : "hover:bg-[#eae1c9]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-display text-sm font-bold text-[#342821]">
                              {p.name}
                            </span>
                            {fav && (
                              <Heart className="h-3 w-3 shrink-0 fill-[#bf574f] text-[#bf574f]" />
                            )}
                          </div>
                          <p className="truncate font-ticket text-[10px] text-[#7d6b5c]">
                            {roleText}
                          </p>
                        </div>
                        <span className="shrink-0 font-ticket text-[10px] text-[#5c4b3f]">
                          {p.totalCount} {p.totalCount === 1 ? "title" : "titles"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {matchedItems.length > 0 && (
                <div className="mb-3">
                  <div className="px-2 py-1 font-ticket text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7d6b5c]">
                    {query ? "Matching Titles" : "Recent Archive"}
                  </div>
                  {matchedItems.map((it) => {
                    const idx = rowCursor++;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => go(`/title/${it.slug}?from=search`, true)}
                        className={`flex w-full items-center justify-between gap-3 px-2 py-2 text-left transition-colors ${
                          isActive ? "bg-[#eae1c9]" : "hover:bg-[#eae1c9]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate font-display text-sm font-bold text-[#342821]">
                              {it.title}
                            </span>
                            <span className="shrink-0 whitespace-nowrap font-ticket text-[10px] text-[#7d6b5c]">
                              {it.year} · {it.type === "series" ? "Series" : "Movie"}
                            </span>
                          </div>
                          <p className="truncate text-xs text-[#5c4b3f]">{it.director}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1 font-ticket text-xs font-bold text-[#bf574f]">
                          {it.communityRating > 0 ? (
                            <>
                              <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                              {it.communityRating.toFixed(1)}
                            </>
                          ) : (
                            <span className="text-[#9e8e7e]">—</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {matchedLists.length > 0 && (
                <div>
                  <div className="px-2 py-1 font-ticket text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7d6b5c]">
                    Franchises
                  </div>
                  {matchedLists.map((l) => {
                    const idx = rowCursor++;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => go(`/lists?list=${encodeURIComponent(l.id)}`)}
                        className={`flex w-full items-center justify-between px-2 py-2 text-left transition-colors ${
                          isActive ? "bg-[#eae1c9]" : "hover:bg-[#eae1c9]"
                        }`}
                      >
                        <span className="font-display text-sm font-bold text-[#342821]">
                          {l.name}
                        </span>
                        <span className="font-ticket text-[10px] text-[#7d6b5c]">
                          {l.itemIds.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {query.trim().length >= 2 &&
                matchedPeople.length === 0 &&
                matchedItems.length === 0 &&
                matchedLists.length === 0 && (
                  <div className="px-2 py-6 text-center">
                    <p className="text-xs text-[#7d6b5c]">
                      No matches in your Archive for &ldquo;{query.trim()}&rdquo;.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSource("tmdb")}
                      className="mt-3 inline-flex h-8 items-center gap-1.5 bg-[#3f7d7e] px-3 text-xs font-bold text-[#f6f0df] hover:bg-[#2e5d5e]"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Search TMDB Instead
                    </button>
                  </div>
                )}
            </>
          ) : tmdbPreview ? (
            /* TMDB Inline Detail Preview (after clicking View) */
            <div className="space-y-3 p-1">
              <button
                type="button"
                onClick={() => setTmdbPreview(null)}
                className="inline-flex items-center gap-1 font-ticket text-[11px] font-bold uppercase tracking-[0.06em] text-[#5c4b3f] hover:text-[#bf574f]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to results
              </button>

              <div className="flex gap-3 border border-[#5c4b3f]/25 bg-[#eae1c9] p-3">
                <div className="w-20 shrink-0 bg-[#f6f0df] p-1 shadow-sm">
                  <div className="aspect-[2/3] w-full overflow-hidden bg-[#342821]">
                    {tmdbPreview.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={tmdbPreview.posterUrl}
                        alt={tmdbPreview.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[9px] text-[#eae1c9]">
                        No img
                      </div>
                    )}
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="font-display text-lg font-extrabold leading-tight text-[#342821]">
                    {tmdbPreview.title}
                  </h3>
                  <p className="font-ticket text-[10px] uppercase text-[#5c4b3f]">
                    {tmdbPreview.type} · {tmdbPreview.year}
                    {tmdbPreview.communityRating
                      ? ` · ★ ${tmdbPreview.communityRating.toFixed(1)}`
                      : ""}
                    {tmdbPreview.seasons ? ` · ${tmdbPreview.seasons.length} seasons` : ""}
                  </p>
                  {tmdbPreview.director && (
                    <p className="text-xs text-[#5c4b3f]">{tmdbPreview.director}</p>
                  )}
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {(tmdbPreview.genres || []).slice(0, 4).map((g) => (
                      <span
                        key={g}
                        className="bg-[#62a5a6] px-1.5 py-0.5 font-ticket text-[9px] font-bold uppercase text-[#f6f0df]"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {tmdbPreview.synopsis && (
                <p className="px-1 text-xs leading-relaxed text-[#5c4b3f]">
                  {tmdbPreview.synopsis}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-dashed border-[#5c4b3f]/30 pt-3">
                <button
                  type="button"
                  onClick={() => handleSavePreview("watchlist")}
                  className="inline-flex h-9 items-center gap-1.5 bg-[#3f7d7e] px-3.5 text-xs font-bold text-[#f6f0df] transition-colors hover:bg-[#2e5d5e]"
                >
                  <Bookmark className="h-3.5 w-3.5" /> + Watchlist
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePreview("archive")}
                  className="ribbon-btn ribbon-btn-red"
                >
                  <Plus className="h-3.5 w-3.5" /> Add to Archive
                </button>
              </div>
            </div>
          ) : (
            /* TMDB Live Results List */
            <div className="space-y-2">
              {query.trim().length < 2 && (
                <p className="py-8 text-center text-xs text-[#7d6b5c]">
                  Type at least 2 characters to search TMDB.
                </p>
              )}

              {tmdbError && (
                <p className="bg-[#bf574f] px-3 py-2 text-xs font-semibold text-[#f6f0df]">
                  {tmdbError}
                </p>
              )}

              {!tmdbSearching &&
                !tmdbError &&
                tmdbHasSearched &&
                tmdbResults.length === 0 &&
                query.trim().length >= 2 && (
                  <p className="py-8 text-center text-xs text-[#7d6b5c]">
                    No TMDB matches for &ldquo;{query.trim()}&rdquo;.
                  </p>
                )}

              {tmdbResults.length > 0 && (
                <div className="divide-y divide-dashed divide-[#5c4b3f]/25 border border-[#5c4b3f]/25 bg-[#eae1c9]">
                  {tmdbResults.slice(0, 12).map((hit) => {
                    const key = `${hit.type}-${hit.tmdbId}`;
                    const existing = findExisting(hit);
                    const isAdding = addingKey === key;
                    const isViewing = viewingKey === key;
                    return (
                      <div key={key} className="flex items-center gap-2.5 p-2">
                        <div className="h-12 w-8 shrink-0 overflow-hidden border border-[#f6f0df] bg-[#342821] shadow-sm">
                          {hit.poster ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={hit.poster}
                              alt={hit.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-[7px] text-[#eae1c9]">
                              No img
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-sm font-bold text-[#342821]">
                            {hit.title}
                          </div>
                          <div className="font-ticket text-[10px] uppercase text-[#5c4b3f]">
                            {hit.type} · {hit.year || "—"}
                          </div>
                        </div>
                        {existing ? (
                          <button
                            type="button"
                            onClick={() => go(`/title/${existing.slug}?from=search`, true)}
                            className="inline-flex h-7 shrink-0 items-center bg-[#342821] px-2.5 text-[10px] font-bold text-[#f6f0df] hover:bg-[#5c4b3f]"
                          >
                            Open
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleViewTmdbHit(hit)}
                              disabled={viewingKey !== null || isAdding}
                              className="inline-flex h-7 items-center bg-[#3f7d7e] px-2.5 text-[10px] font-bold text-[#f6f0df] hover:bg-[#2e5d5e] disabled:opacity-60"
                            >
                              {isViewing ? "..." : "View"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAddTmdbHit(hit)}
                              disabled={isAdding || viewingKey !== null}
                              className="inline-flex h-7 items-center bg-[#bf574f] px-2.5 text-[10px] font-bold text-[#f6f0df] hover:bg-[#9c423b] disabled:opacity-60"
                            >
                              {isAdding ? "..." : "+ Add"}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
