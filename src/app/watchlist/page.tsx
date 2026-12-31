"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Bookmark, Check, CheckCircle2, Dices, Film, Loader2, Play, Plus, Search, Sparkles, Star, Trash2, Tv, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { STATUS_META, type MediaType, type WatchStatus } from "@/types/media";
import { formatRuntime, getSeriesProgress } from "@/lib/format";
import { resolvePosterUrl } from "@/lib/poster-url";
import { consumeScroll, replaceUrlQuietly, saveScroll, scrollToY } from "@/lib/nav-state";
import { CinemaPoster } from "@/components/CinemaPoster";
import { RetroSelect } from "@/components/RetroSelect";
import { PickForMeModal } from "@/components/PickForMeModal";
import { ModalPortal } from "@/components/ModalPortal";

const TABS: WatchStatus[] = ["watchlist", "watching", "completed", "on_hold", "dropped"];

interface TmdbHit {
  tmdbId: number;
  title: string;
  year: string;
  type: MediaType;
  poster: string | null;
}

function WatchlistContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { items, setStatus, toggleEpisode, addMedia, notify } = useArchive();
  const tabParam = searchParams.get("tab") as WatchStatus | null;
  const typeParam = searchParams.get("type");
  const initialTab: WatchStatus =
    tabParam && TABS.includes(tabParam) ? tabParam : "watchlist";
  const initialType: "all" | MediaType =
    typeParam === "movie" || typeParam === "series" ? typeParam : "all";
  const [activeTab, setActiveTab] = useState<WatchStatus>(initialTab);
  const [typeFilter, setTypeFilter] = useState<"all" | MediaType>(initialType);
  const restoredScrollRef = useRef<string | null>(null);

  const currentUrl =
    typeFilter === "all"
      ? `/watchlist?tab=${activeTab}`
      : `/watchlist?tab=${activeTab}&type=${typeFilter}`;

  useEffect(() => {
    replaceUrlQuietly(currentUrl);
  }, [currentUrl]);

  useEffect(() => {
    if (tabParam && TABS.includes(tabParam) && tabParam !== activeTab) {
      setActiveTab(tabParam);
    }
  }, [tabParam]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (items.length === 0 || restoredScrollRef.current === currentUrl) return;
    const targetY = consumeScroll(currentUrl);
    restoredScrollRef.current = currentUrl;
    if (targetY !== null && targetY > 0) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToY(targetY);
        });
      });
    }
  }, [items.length, currentUrl]);

  // Watchlist-specific Add Modal (default: From Archive, slider toggle -> Search TMDB)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickForMeOpen, setPickForMeOpen] = useState(false);
  const [useTmdb, setUseTmdb] = useState(false);
  const [query, setQuery] = useState("");
  const [tmdbHits, setTmdbHits] = useState<TmdbHit[]>([]);
  const [searchingTmdb, setSearchingTmdb] = useState(false);
  const [addingTmdbId, setAddingTmdbId] = useState<number | null>(null);
  const [hasSearchedTmdb, setHasSearchedTmdb] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    setUseTmdb(false);
    setQuery("");
    setTmdbHits([]);
    setHasSearchedTmdb(false);
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, [pickerOpen]);

  // Close picker on Esc
  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        setPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pickerOpen]);

  // Debounced TMDB search only when slider is toggled ON
  useEffect(() => {
    if (!pickerOpen || !useTmdb) {
      setTmdbHits([]);
      setSearchingTmdb(false);
      setHasSearchedTmdb(false);
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      setTmdbHits([]);
      setSearchingTmdb(false);
      setHasSearchedTmdb(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingTmdb(true);
      try {
        const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setTmdbHits(Array.isArray(data.results) ? data.results.slice(0, 8) : []);
        setHasSearchedTmdb(true);
      } catch {
        setTmdbHits([]);
        setHasSearchedTmdb(true);
      } finally {
        setSearchingTmdb(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [pickerOpen, useTmdb, query]);

  const counts = useMemo(() => {
    const map: Record<WatchStatus, number> = {
      archive: 0,
      watchlist: 0,
      watching: 0,
      completed: 0,
      on_hold: 0,
      dropped: 0,
    };
    items.forEach((it) => {
      map[it.status] += 1;
    });
    return map;
  }, [items]);

  const typeCountsInTab = useMemo(() => {
    let movie = 0;
    let series = 0;
    items.forEach((it) => {
      if (it.status !== activeTab) return;
      if (it.type === "movie") movie += 1;
      else series += 1;
    });
    return { movie, series };
  }, [items, activeTab]);

  const tabItems = useMemo(() => {
    return items
      .filter(
        (it) =>
          it.status === activeTab && (typeFilter === "all" || it.type === typeFilter)
      )
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === "series" ? -1 : 1;
        return b.communityRating - a.communityRating;
      });
  }, [items, activeTab, typeFilter]);

  const archiveCandidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (it.status === activeTab) return false;
      if (!q) return true;
      return `${it.title} ${it.year} ${it.director} ${it.genres.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, activeTab, query]);

  const handleAddFromArchive = (id: string, title: string, type: MediaType) => {
    setStatus(id, activeTab);
    if (typeFilter !== "all") setTypeFilter(type);
    notify(`Added "${title}" to ${STATUS_META[activeTab].label}`, "emerald");
  };

  const handleAddFromTmdb = async (hit: TmdbHit) => {
    setAddingTmdbId(hit.tmdbId);
    try {
      const res = await fetch(
        `/api/tmdb/details?id=${encodeURIComponent(String(hit.tmdbId))}&type=${hit.type}`
      );
      const data = await res.json();
      if (!res.ok || !data.details) {
        notify("Could not load details from TMDB", "crimson");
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
        genres: d.genres,
        director: d.director,
        cast: d.cast,
        country: d.country,
        language: d.language,
        tagline: d.tagline,
        synopsis: d.synopsis,
        posterUrl: d.posterUrl,
        backdropUrl: d.backdropUrl,
        communityRating: d.communityRating,
        externalId: d.externalId,
        sourceProvider: "tmdb",
        seasons: d.seasons,
        status: activeTab,
      });
      if (typeFilter !== "all") setTypeFilter(d.type);
      setPickerOpen(false);
    } catch {
      notify("Network error adding from TMDB", "crimson");
    } finally {
      setAddingTmdbId(null);
    }
  };

  return (
    <div className="space-y-4 animate-fade-up sm:space-y-6">
      <div className="flex flex-row items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/45 pb-3 sm:items-end sm:gap-4 sm:pb-5">
        <h1 className="font-display text-[26px] font-extrabold leading-none text-[#bf574f] sm:text-5xl">
          Watchlist
        </h1>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={tabItems.length === 0}
            onClick={() => setPickForMeOpen(true)}
            aria-label="Pick for Me"
            title="Pick for Me"
            className="inline-flex h-9 w-9 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#bf574f] hover:text-[#bf574f] disabled:cursor-not-allowed disabled:opacity-45 sm:h-10 sm:w-auto sm:px-3.5"
          >
            <Dices className="h-4 w-4" />
            <span className="hidden sm:inline">Pick for Me</span>
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label={`Add to ${STATUS_META[activeTab].label}`}
            title={`Add to ${STATUS_META[activeTab].label}`}
            className="ribbon-btn ribbon-btn-red ribbon-icon-mobile"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Add to {STATUS_META[activeTab].label}</span>
          </button>
        </div>
      </div>

      {/* Ribbon Tabs */}
      <div className="flex flex-row items-center justify-between gap-2 sm:flex-wrap sm:gap-3">
        <div className="flex flex-nowrap items-center gap-1.5 sm:flex-wrap sm:gap-2">
          {TABS.map((status) => {
            const active = activeTab === status;
            const mobileHidden = status === "on_hold" || status === "dropped";
            const MobileIcon =
              status === "watchlist"
                ? Bookmark
                : status === "watching"
                ? Play
                : Check;
            return (
              <button
                key={status}
                type="button"
                aria-label={`${STATUS_META[status].label} (${counts[status]})`}
                title={`${STATUS_META[status].label} (${counts[status]})`}
                onClick={() => {
                  setActiveTab(status);
                  router.replace(`/watchlist?tab=${status}`, { scroll: false });
                }}
                className={`ribbon-pill shrink-0 whitespace-nowrap max-sm:!h-7 max-sm:!gap-1 max-sm:!pl-2 max-sm:!pr-3.5 max-sm:!text-[10.5px] ${
                  mobileHidden ? "max-sm:!hidden" : ""
                } ${
                  active
                    ? "bg-[#342821] text-[#f6f0df]"
                    : "bg-[#62a5a6] text-[#f6f0df] hover:bg-[#3f7d7e]"
                }`}
              >
                <MobileIcon className="h-3 w-3 shrink-0 sm:hidden" />
                <span className="font-ticket tabular-nums sm:hidden">{counts[status]}</span>
                <span className="hidden sm:inline">
                  {STATUS_META[status].label} ({counts[status]})
                </span>
              </button>
            );
          })}
        </div>

        {/* Desktop: 3 ribbon pills (unchanged) */}
        <div className="hidden gap-2 sm:flex">
          {(["all", "movie", "series"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`ribbon-pill shrink-0 whitespace-nowrap ${
                typeFilter === t
                  ? "bg-[#342821] text-[#f6f0df]"
                  : "bg-[#62a5a6] text-[#f6f0df] hover:bg-[#3f7d7e]"
              }`}
            >
              {t === "all"
                ? `All (${typeCountsInTab.movie + typeCountsInTab.series})`
                : t === "movie"
                ? `Movies (${typeCountsInTab.movie})`
                : `Series (${typeCountsInTab.series})`}
            </button>
          ))}
        </div>

        {/* Mobile: compact 3-position slider (Series · All · Movies, default All) */}
        <div
          role="group"
          aria-label="Filter type"
          className="relative grid h-7 w-[114px] shrink-0 grid-cols-3 items-center rounded-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-0.5 sm:hidden"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-full bg-[#342821] transition-transform duration-200 ${
              typeFilter === "series"
                ? "translate-x-0"
                : typeFilter === "all"
                ? "translate-x-full"
                : "translate-x-[200%]"
            }`}
          />
          {([
            ["series", `Series (${typeCountsInTab.series})`],
            ["all", `All (${typeCountsInTab.movie + typeCountsInTab.series})`],
            ["movie", `Movies (${typeCountsInTab.movie})`],
          ] as const).map(([val, label]) => {
            const active = typeFilter === val;
            return (
              <button
                key={val}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => setTypeFilter(val)}
                className={`relative z-10 flex h-full items-center justify-center rounded-full font-ticket text-[9.5px] font-bold transition-colors ${
                  active ? "text-[#f6f0df]" : "text-[#5c4b3f]"
                }`}
              >
                {val === "series" ? (
                  <Tv className="h-3 w-3" />
                ) : val === "movie" ? (
                  <Film className="h-3 w-3" />
                ) : (
                  "All"
                )}
              </button>
            );
          })}
        </div>
      </div>

      {tabItems.length === 0 ? (
        <div className="retro-card px-6 py-16 text-center">
          <p className="font-display text-2xl font-bold text-[#342821]">
            {typeFilter === "all"
              ? `Nothing in ${STATUS_META[activeTab].label}`
              : `No ${typeFilter === "movie" ? "movies" : "series"} in ${STATUS_META[activeTab].label}`}
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="ribbon-btn ribbon-btn-teal mt-4"
          >
            <Plus className="h-3.5 w-3.5" /> Add from Archive
          </button>
        </div>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {tabItems.map((item) => {
            const progress = item.type === "series" ? getSeriesProgress(item) : null;
            const hasBookmark = Boolean(progress?.nextEpisode && activeTab === "watching");
            return (
              <div
                key={item.id}
                onClick={() => {
                  saveScroll(currentUrl);
                  router.push(
                    `/title/${item.slug}?from=watchlist&tab=${activeTab}${
                      typeFilter !== "all" ? `&type=${typeFilter}` : ""
                    }`
                  );
                }}
                className={`retro-card relative flex cursor-pointer flex-col gap-2.5 p-3 transition-all hover:border-[#bf574f]/65 sm:flex-row sm:items-center sm:gap-4 sm:p-4 ${
                  hasBookmark ? "sm:pr-[68px]" : ""
                }`}
              >
                {hasBookmark && progress?.nextEpisode && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute -top-px right-2.5 z-10 drop-shadow-[0_4px_6px_rgba(42,30,22,0.22)] sm:right-4"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        toggleEpisode(
                          item.id,
                          progress.nextEpisode!.season,
                          progress.nextEpisode!.episode
                        )
                      }
                      title={`Mark S${progress.nextEpisode.season}E${progress.nextEpisode.episode} watched`}
                      aria-label={`Mark S${progress.nextEpisode.season}E${progress.nextEpisode.episode} of ${item.title} watched`}
                      className="bookmark-flag"
                    >
                      <Check className="h-3 w-3 shrink-0" />
                      <span
                        className="font-ticket text-[10px] font-bold uppercase leading-none tracking-[0.14em]"
                        style={{ writingMode: "vertical-rl", textOrientation: "upright" }}
                      >
                        S{progress.nextEpisode.season}E{progress.nextEpisode.episode}
                      </span>
                    </button>
                  </div>
                )}

                <div
                  className={`flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-4 ${
                    hasBookmark ? "pr-11 sm:pr-0" : ""
                  }`}
                >
                  <Link
                    href={`/title/${item.slug}?from=watchlist&tab=${activeTab}${
                      typeFilter !== "all" ? `&type=${typeFilter}` : ""
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      saveScroll(currentUrl);
                    }}
                    className="w-[58px] shrink-0 sm:w-[74px]"
                  >
                    <CinemaPoster item={item} size="sm" showCatalogNo={false} />
                  </Link>

                  <div
                    className={`min-w-0 flex-1 ${
                      item.type === "movie"
                        ? "flex flex-col justify-between gap-2 self-stretch sm:block sm:space-y-1 sm:self-auto"
                        : "space-y-1"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <Link
                          href={`/title/${item.slug}?from=watchlist&tab=${activeTab}${
                            typeFilter !== "all" ? `&type=${typeFilter}` : ""
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            saveScroll(currentUrl);
                          }}
                          className="font-display text-base font-extrabold leading-tight text-[#342821] hover:text-[#bf574f] sm:text-xl"
                        >
                          {item.title}
                        </Link>
                        <span className="font-ticket text-[11px] text-[#7d6b5c] sm:text-xs">({item.year})</span>
                        <span className="bg-[#eae1c9] px-1.5 py-0.5 font-ticket text-[9px] font-bold uppercase text-[#5c4b3f]">
                          {item.type}
                        </span>
                        {item.type === "movie" && activeTab === "watchlist" && (
                          <span className="inline-flex items-center gap-0.5 font-ticket text-[11px] font-bold text-[#bf574f] sm:hidden">
                            {item.communityRating > 0 ? (
                              <>
                                <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                                {item.communityRating.toFixed(1)}
                              </>
                            ) : (
                              <span className="text-[#9e8e7e]">—</span>
                            )}
                          </span>
                        )}
                      </div>

                      <p className="line-clamp-2 text-[11px] text-[#5c4b3f] sm:line-clamp-none sm:text-xs">
                        {item.director} · {item.genres.join(" / ")} ·{" "}
                        {item.type === "series"
                          ? `${progress?.total || 0} episodes`
                          : formatRuntime(item.runtimeMinutes)}
                      </p>

                      {item.personalNotes && (
                        <p className="line-clamp-1 text-[11px] italic text-[#7d6b5c] sm:line-clamp-none sm:text-xs">
                          {item.personalNotes}
                        </p>
                      )}

                      {progress && item.type === "series" && (
                        <div className="max-w-sm pt-1">
                          <div className="flex items-center justify-between font-ticket text-[10px] font-semibold text-[#5c4b3f]">
                            <span>
                              {progress.watched}/{progress.total} episodes
                            </span>
                            <span>{progress.percent}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-[#ded2b4] sm:h-2">
                            <div
                              className="h-full bg-[#3f7d7e]"
                              style={{ width: `${progress.percent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Mobile inline actions for Movies (removes dead white space beside poster) */}
                    {item.type === "movie" && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex flex-nowrap items-center justify-between gap-1.5 pt-0.5 sm:hidden"
                      >
                        {activeTab !== "watchlist" && (
                          <div className="flex shrink-0 items-center gap-1 font-ticket text-[11px] font-bold text-[#bf574f]">
                            {item.communityRating > 0 ? (
                              <>
                                <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                                <span>{item.communityRating.toFixed(1)}</span>
                              </>
                            ) : (
                              <span className="text-[#9e8e7e]">—</span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-nowrap items-center gap-1.5">
                          {activeTab === "watchlist" && (
                            <button
                              type="button"
                              onClick={() => setStatus(item.id, "watching")}
                              className="inline-flex h-8 shrink-0 items-center gap-1 bg-[#3f7d7e] px-2 text-[10px] font-bold uppercase text-[#f6f0df]"
                            >
                              <Play className="h-3 w-3" /> Start
                            </button>
                          )}

                          {activeTab !== "completed" && (
                            <button
                              type="button"
                              onClick={() => setStatus(item.id, "completed")}
                              className="inline-flex h-8 shrink-0 items-center gap-1 bg-[#342821] px-2 text-[10px] font-bold uppercase text-[#f6f0df]"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Done
                            </button>
                          )}

                          <RetroSelect
                            value={item.status}
                            onChange={(v) => setStatus(item.id, v as WatchStatus)}
                            size="sm"
                            className={
                              activeTab === "completed"
                                ? "w-[112px] shrink-0"
                                : "w-[96px] shrink-0"
                            }
                            ariaLabel={`Status for ${item.title}`}
                            options={[
                              { value: "archive", label: "In Archive" },
                              ...TABS.map((s) => ({
                                value: s,
                                label: STATUS_META[s].label,
                              })),
                            ]}
                          />

                          <button
                            type="button"
                            onClick={() => {
                              setStatus(item.id, "archive");
                              notify(
                                `Removed "${item.title}" from ${STATUS_META[activeTab].label}`,
                                "brass"
                              );
                            }}
                            title={`Remove from ${STATUS_META[activeTab].label}`}
                            aria-label={`Remove ${item.title} from ${STATUS_META[activeTab].label}`}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[#bf574f]/75 text-[#bf574f] transition-colors hover:bg-[#bf574f] hover:text-[#f6f0df]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`shrink-0 flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#5c4b3f]/20 pt-2 sm:flex sm:flex-col sm:items-end sm:border-t-0 sm:pt-0 ${
                    item.type === "movie" ? "hidden" : "flex"
                  }`}
                >
                  <div className="flex items-center gap-1 font-ticket text-[11px] font-bold text-[#bf574f] sm:text-xs">
                    {item.communityRating > 0 ? (
                      <>
                        <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f] sm:h-3.5 sm:w-3.5" />
                        <span>{item.communityRating.toFixed(1)}</span>
                      </>
                    ) : (
                      <span className="text-[#9e8e7e]">—</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeTab === "watchlist" && (
                      <button
                        type="button"
                        onClick={() => setStatus(item.id, "watching")}
                        className="inline-flex h-8 items-center gap-1 bg-[#3f7d7e] px-2.5 text-[10px] font-bold uppercase text-[#f6f0df] sm:h-9 sm:px-3"
                      >
                        <Play className="h-3 w-3" /> Start
                      </button>
                    )}

                    {activeTab !== "completed" && (
                      <button
                        type="button"
                        onClick={() => setStatus(item.id, "completed")}
                        className="inline-flex h-8 items-center gap-1 bg-[#342821] px-2.5 text-[10px] font-bold uppercase text-[#f6f0df] sm:h-9 sm:px-3"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Done
                      </button>
                    )}

                    <RetroSelect
                      value={item.status}
                      onChange={(v) => setStatus(item.id, v as WatchStatus)}
                      size="sm"
                      className="w-[112px] sm:w-[126px] sm:[&_button]:!h-9 sm:[&_button]:!text-xs"
                      ariaLabel={`Status for ${item.title}`}
                      options={[
                        { value: "archive", label: "In Archive" },
                        ...TABS.map((s) => ({
                          value: s,
                          label: STATUS_META[s].label,
                        })),
                      ]}
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setStatus(item.id, "archive");
                        notify(
                          `Removed "${item.title}" from ${STATUS_META[activeTab].label}`,
                          "brass"
                        );
                      }}
                      title={`Remove from ${STATUS_META[activeTab].label}`}
                      aria-label={`Remove ${item.title} from ${STATUS_META[activeTab].label}`}
                      className="inline-flex h-8 w-8 items-center justify-center border border-[#bf574f]/75 text-[#bf574f] transition-colors hover:bg-[#bf574f] hover:text-[#f6f0df] sm:h-9 sm:w-9"
                    >
                      <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Watchlist Add Modal: Default = From Archive, Slider Toggle -> Search TMDB */}
      {pickerOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#342821]/60 p-3 backdrop-blur-[2px] sm:p-4"
            onClick={() => setPickerOpen(false)}
          >
            <div
              className="flex max-h-[84dvh] w-full max-w-xl flex-col overflow-hidden border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-dashed border-[#5c4b3f]/45 bg-[#bf574f] px-4 py-3 text-[#f6f0df] sm:px-6 sm:py-4">
                <h2 className="font-display text-lg font-extrabold sm:text-2xl">
                  Add to {STATUS_META[activeTab].label}
                </h2>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1 text-[#f6f0df] hover:text-[#342821]"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              {/* Source Slider Switch: Archive (default) vs TMDB */}
              <div className="flex items-center justify-between gap-3 border border-[#5c4b3f]/25 bg-[#f6f0df] px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#342821]">
                  {useTmdb ? (
                    <>
                      <Sparkles className="h-3.5 w-3.5 text-[#3f7d7e]" />
                      <span>Searching TMDB</span>
                    </>
                  ) : (
                    <span>Picking from your Archive</span>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={useTmdb}
                  onClick={() => {
                    setUseTmdb((v) => !v);
                    setTmdbHits([]);
                    setHasSearchedTmdb(false);
                    window.setTimeout(() => inputRef.current?.focus(), 20);
                  }}
                  className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.06em] text-[#5c4b3f]"
                >
                  <span className={!useTmdb ? "text-[#342821]" : "opacity-55"}>Archive</span>
                  <span
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      useTmdb ? "bg-[#3f7d7e]" : "bg-[#342821]"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-[#f6f0df] transition-transform ${
                        useTmdb ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </span>
                  <span className={useTmdb ? "text-[#3f7d7e]" : "opacity-55"}>TMDB</span>
                </button>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    useTmdb
                      ? "Search TMDB for any movie or series..."
                      : "Search your archive..."
                  }
                  className="h-10 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] pl-9 pr-9 text-sm text-[#342821] placeholder-[#7d6b5c] focus:border-[#3f7d7e] focus:outline-none"
                />
                {searchingTmdb && (
                  <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#3f7d7e]" />
                )}
              </div>

              {/* List of Results */}
              {!useTmdb ? (
                <div className="max-h-[360px] space-y-2 overflow-y-auto pr-0.5">
                  {archiveCandidates.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#7d6b5c]">
                      No matching titles in your archive. Flip the switch above to search TMDB!
                    </p>
                  ) : (
                    <>
                      {archiveCandidates.slice(0, 30).map((it) => {
                        const thumb = resolvePosterUrl(it.posterUrl);
                        return (
                          <div
                            key={it.id}
                            className="flex items-center gap-3 border border-[#5c4b3f]/20 bg-[#f6f0df] p-2"
                          >
                            <div className="h-14 w-10 shrink-0 overflow-hidden bg-[#342821]">
                              {thumb && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={thumb}
                                  alt={it.title}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-display text-sm font-bold text-[#342821]">
                                {it.title}
                              </div>
                              <div className="font-ticket text-[10px] uppercase text-[#7d6b5c]">
                                {it.type} · {it.year} · Currently: {STATUS_META[it.status].shortLabel}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddFromArchive(it.id, it.title, it.type)}
                              className="ribbon-pill shrink-0 bg-[#3f7d7e] text-[#f6f0df] hover:bg-[#2e5d5e]"
                            >
                              <Plus className="h-3 w-3" /> Add
                            </button>
                          </div>
                        );
                      })}
                      {archiveCandidates.length > 30 && (
                        <p className="py-2 text-center font-ticket text-[10px] text-[#7d6b5c]">
                          Showing first 30 of {archiveCandidates.length} — type to narrow down
                        </p>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="max-h-[360px] space-y-2 overflow-y-auto pr-0.5">
                  {query.trim().length < 2 ? (
                    <p className="py-8 text-center text-xs text-[#7d6b5c]">
                      Start typing a movie or series name to search TMDB...
                    </p>
                  ) : !searchingTmdb && hasSearchedTmdb && tmdbHits.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#7d6b5c]">
                      No TMDB matches for &ldquo;{query.trim()}&rdquo;.
                    </p>
                  ) : (
                    tmdbHits.map((hit) => (
                      <div
                        key={`${hit.type}-${hit.tmdbId}`}
                        className="flex items-center gap-3 border border-[#5c4b3f]/20 bg-[#f6f0df] p-2"
                      >
                        <div className="h-14 w-10 shrink-0 overflow-hidden bg-[#342821]">
                          {hit.poster && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={hit.poster} alt={hit.title} className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-sm font-bold text-[#342821]">
                            {hit.title}
                          </div>
                          <div className="font-ticket text-[10px] uppercase text-[#7d6b5c]">
                            {hit.type} · {hit.year}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={addingTmdbId !== null}
                          onClick={() => handleAddFromTmdb(hit)}
                          className="ribbon-pill shrink-0 bg-[#bf574f] text-[#f6f0df] hover:bg-[#9c423b] disabled:opacity-60"
                        >
                          {addingTmdbId === hit.tmdbId ? "Adding..." : "Add"}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      <PickForMeModal
        open={pickForMeOpen}
        onClose={() => setPickForMeOpen(false)}
        candidates={tabItems}
        sourceLabel={STATUS_META[activeTab].label}
        filterSummary={
          typeFilter === "all"
            ? []
            : [typeFilter === "movie" ? "Movies" : "Series"]
        }
        detailHrefBuilder={(it) =>
          `/title/${it.slug}?from=watchlist&tab=${activeTab}${
            typeFilter !== "all" ? `&type=${typeFilter}` : ""
          }`
        }
        onBeforeNavigate={() => saveScroll(currentUrl)}
        defaultUnwatchedOnly={activeTab !== "completed"}
        allowEditorsToggle
      />
    </div>
  );
}

export default function WatchlistPage() {
  return (
    <Suspense fallback={null}>
      <WatchlistContent />
    </Suspense>
  );
}
