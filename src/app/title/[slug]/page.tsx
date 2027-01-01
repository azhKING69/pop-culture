"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Edit3,
  Heart,
  Layers,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { STATUS_META, type WatchStatus } from "@/types/media";
import { formatDateLong, formatRuntime, getSeriesProgress, slugify, splitPeople } from "@/lib/format";
import {
  getLastArchiveUrl,
  getLastPersonUrl,
  getSearchReturnUrl,
  goUp,
  registerBackHandler,
} from "@/lib/nav-state";
import { CinemaPoster } from "@/components/CinemaPoster";
import { StarRating } from "@/components/StarRating";
import { StatusBadge } from "@/components/StatusBadge";
import { RetroSelect } from "@/components/RetroSelect";
import { ModalPortal } from "@/components/ModalPortal";
import { WhereToWatch } from "@/components/WhereToWatch";

export default function TitleDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromParam = searchParams.get("from");
  const tabParam = searchParams.get("tab") as WatchStatus | null;
  const typeParam = searchParams.get("type");
  const listParam = searchParams.get("list");
  const backSlugParam = searchParams.get("back");
  const personSlugParam = searchParams.get("person");
  const personNameParam = searchParams.get("name");

  const [savedArchiveHref, setSavedArchiveHref] = useState(
    typeParam === "movie" || typeParam === "series"
      ? `/discover?type=${typeParam}`
      : "/discover"
  );
  const [savedPersonHref, setSavedPersonHref] = useState(
    personSlugParam
      ? `/person/${personSlugParam}${personNameParam ? `?name=${encodeURIComponent(personNameParam)}` : ""}`
      : "/discover"
  );
  const [savedSearchReturnHref, setSavedSearchReturnHref] = useState("/");

  useEffect(() => {
    const fallbackArchive =
      typeParam === "movie" || typeParam === "series"
        ? `/discover?type=${typeParam}`
        : "/discover";
    setSavedArchiveHref(getLastArchiveUrl(fallbackArchive));
    if (personSlugParam) {
      const fallbackPerson = `/person/${personSlugParam}${
        personNameParam ? `?name=${encodeURIComponent(personNameParam)}` : ""
      }`;
      setSavedPersonHref(getLastPersonUrl(personSlugParam, fallbackPerson));
    }
    setSavedSearchReturnHref(getSearchReturnUrl("/"));
  }, [typeParam, personSlugParam, personNameParam]);

  const isFromWatchlist = fromParam === "watchlist";
  const watchlistTab: WatchStatus =
    tabParam && tabParam !== "archive" && STATUS_META[tabParam]
      ? tabParam
      : "watchlist";
  const watchlistBackHref =
    typeParam === "movie" || typeParam === "series"
      ? `/watchlist?tab=${watchlistTab}&type=${typeParam}`
      : `/watchlist?tab=${watchlistTab}`;

  const backHref = isFromWatchlist
    ? watchlistBackHref
    : fromParam === "diary"
    ? "/diary"
    : fromParam === "lists"
    ? listParam
      ? `/lists?list=${encodeURIComponent(listParam)}`
      : "/lists"
    : fromParam === "my-lists"
    ? listParam
      ? `/my-lists?list=${encodeURIComponent(listParam)}`
      : "/my-lists"
    : fromParam === "editors"
    ? listParam
      ? `/editors?list=${encodeURIComponent(listParam)}`
      : "/editors"
    : fromParam === "person" && personSlugParam
    ? savedPersonHref
    : fromParam === "title" && backSlugParam
    ? `/title/${backSlugParam}`
    : fromParam === "search"
    ? savedSearchReturnHref
    : fromParam === "home"
    ? "/"
    : savedArchiveHref;

  const backLabel = isFromWatchlist
    ? `Back to ${STATUS_META[watchlistTab].label}`
    : fromParam === "diary"
    ? "Back to Diary"
    : fromParam === "lists"
    ? listParam
      ? "Back to Franchise"
      : "Back to Franchises"
    : fromParam === "my-lists"
    ? listParam
      ? "Back to List"
      : "Back to My Lists"
    : fromParam === "editors"
    ? listParam
      ? "Back to List"
      : "Back to Editor's"
    : fromParam === "person"
    ? personNameParam
      ? `Back to ${personNameParam}`
      : "Back to Artist"
    : fromParam === "title"
    ? "Back to Previous Title"
    : fromParam === "search"
    ? "Back"
    : fromParam === "home"
    ? "Back to Home"
    : "Back to Archive";

  useEffect(() => {
    return registerBackHandler(() => goUp(router, backHref));
  }, [backHref, router]);
  const {
    getBySlug,
    items,
    lists,
    userLists,
    diary,
    setRating,
    setStatus,
    toggleFavorite,
    incrementRewatch,
    toggleEpisode,
    markSeasonWatched,
    addSeason,
    updateMedia,
    deleteMedia,
    toggleItemInList,
    toggleItemInUserList,
    addDiaryEntry,
    notify,
  } = useArchive();

  const item = getBySlug(params.slug);

  const [reviewDraft, setReviewDraft] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [listPickerOpen, setListPickerOpen] = useState(false);
  const [myListPickerOpen, setMyListPickerOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  const [logDate, setLogDate] = useState(new Date().toISOString().slice(0, 10));
  const [logFormat, setLogFormat] = useState<"Theater" | "4K Blu-ray" | "35mm" | "Streaming" | "Home">("Home");
  const [logRewatch, setLogRewatch] = useState(false);
  const [logNote, setLogNote] = useState("");
  const [logEpisodeRange, setLogEpisodeRange] = useState("");

  const [editTitle, setEditTitle] = useState("");
  const [editDirector, setEditDirector] = useState("");
  const [editYear, setEditYear] = useState("");
  const [editRuntime, setEditRuntime] = useState("");
  const [editSynopsis, setEditSynopsis] = useState("");
  const [editPosterUrl, setEditPosterUrl] = useState("");
  const [editTags, setEditTags] = useState("");
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const fetchedEpIdsRef = useRef<Set<string>>(new Set());

  // Close Log Watch / Edit modals on Escape before global Esc navigates back
  useEffect(() => {
    if (!logOpen && !editOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        if (logOpen) setLogOpen(false);
        if (editOpen) setEditOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [logOpen, editOpen]);

  // Lazy-load TMDB seasons & episodes on-demand for bulk-imported series
  useEffect(() => {
    if (!item || item.type !== "series") return;
    if (Array.isArray(item.seasons) && item.seasons.length > 0) return;
    if (fetchedEpIdsRef.current.has(item.id)) return;
    fetchedEpIdsRef.current.add(item.id);

    let cancelled = false;
    setLoadingEpisodes(true);
    const params = new URLSearchParams({
      title: item.title,
      year: String(item.year),
    });
    if (item.externalId) params.set("externalId", item.externalId);

    fetch(`/api/tmdb/episodes?${params.toString()}`)
      .then((r) => r.json())
      .then((data: { seasons?: typeof item.seasons }) => {
        if (!cancelled && Array.isArray(data.seasons) && data.seasons.length > 0) {
          updateMedia(item.id, { seasons: data.seasons });
        }
      })
      .catch(() => {
        // leave empty cleanly; user can still add seasons manually
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, updateMedia]);

  const itemDiary = useMemo(() => {
    if (!item) return [];
    return diary
      .filter((d) => d.mediaId === item.id)
      .sort((a, b) => b.watchedDate.localeCompare(a.watchedDate));
  }, [diary, item]);

  const itemFranchises = useMemo(() => {
    if (!item) return [];
    const byId = new Map(items.map((it) => [it.id, it]));
    return lists
      .filter((l) => l.itemIds.includes(item.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
      .map((l) => {
        const valid = l.itemIds
          .map((id) => byId.get(id))
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
        const watched = valid.filter((x) => x.status === "completed").length;
        return {
          list: l,
          watched,
          total: valid.length,
        };
      });
  }, [lists, items, item]);

  const related = useMemo(() => {
    if (!item) return [];
    const sameFranchiseIds = new Set<string>();
    for (const f of itemFranchises) {
      for (const id of f.list.itemIds) sameFranchiseIds.add(id);
    }

    const dirSet = new Set(
      splitPeople(item.director)
        .filter((d) => d && d !== "Unknown")
        .map((d) => d.toLowerCase())
    );
    const castSet = new Set((item.cast || []).map((c) => c.trim().toLowerCase()).filter(Boolean));
    const genreSet = new Set((item.genres || []).map((g) => g.toLowerCase()));
    const langTokens = new Set(
      (item.language || "")
        .toLowerCase()
        .split(/[,;/]+/)
        .map((s) => s.trim())
        .filter((s) => s && s !== "unknown" && s !== "no language")
    );

    const scored: Array<{ item: typeof item; score: number; reason: string }> = [];

    for (const other of items) {
      if (other.id === item.id) continue;
      if (sameFranchiseIds.has(other.id)) continue;
      if (!other.posterUrl || other.communityRating <= 0 || other.year > 2026) continue;

      const otherDirs = splitPeople(other.director).map((d) => d.toLowerCase());
      const sameDirector = dirSet.size > 0 && otherDirs.some((d) => dirSet.has(d));

      let sharedCastCount = 0;
      if (castSet.size > 0 && other.cast?.length) {
        for (const c of other.cast) {
          if (castSet.has(c.trim().toLowerCase())) sharedCastCount += 1;
        }
      }

      const sharedGenres: string[] = [];
      for (const g of other.genres || []) {
        if (genreSet.has(g.toLowerCase())) sharedGenres.push(g);
      }

      // Require at least one meaningful creative or genre connection
      if (!sameDirector && sharedCastCount === 0 && sharedGenres.length === 0) continue;

      let score = 0;
      if (sameDirector) score += 35;
      score += Math.min(24, sharedCastCount * 12);
      score += sharedGenres.length * 10;
      if (other.type === item.type) score += 8;

      const otherLangs = (other.language || "")
        .toLowerCase()
        .split(/[,;/]+/)
        .map((s) => s.trim());
      if (otherLangs.some((l) => langTokens.has(l))) score += 6;

      if (Math.abs(other.year - item.year) <= 10) score += 3;
      score += other.communityRating * 1.4;

      const reason = sameDirector
        ? "Same Director"
        : sharedCastCount >= 2
        ? "Shared Cast"
        : sharedGenres.slice(0, 2).join(" · ") || "Similar";

      scored.push({ item: other, score, reason });
    }

    return scored
      .sort((a, b) => b.score - a.score || b.item.communityRating - a.item.communityRating)
      .slice(0, 5);
  }, [items, item, itemFranchises]);

  if (!item) {
    return (
      <div className="retro-card px-6 py-20 text-center">
        <h1 className="font-display text-3xl font-bold text-[#342821]">Title Not Found</h1>
        <Link href="/discover" className="ribbon-btn ribbon-btn-red mt-6">
          Back to Archive
        </Link>
      </div>
    );
  }

  const progress = item.type === "series" ? getSeriesProgress(item) : null;
  const activeReview = reviewDraft ?? item.review;
  const activeNotes = notesDraft ?? item.personalNotes;

  const openEditModal = () => {
    setEditTitle(item.title);
    setEditDirector(item.director);
    setEditYear(String(item.year));
    setEditRuntime(String(item.runtimeMinutes));
    setEditSynopsis(item.synopsis);
    setEditPosterUrl(item.posterUrl || "");
    setEditTags(item.tags.join(", "));
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMedia(item.id, {
      title: editTitle.trim() || item.title,
      director: editDirector.trim() || item.director,
      year: parseInt(editYear, 10) || item.year,
      runtimeMinutes: parseInt(editRuntime, 10) || item.runtimeMinutes,
      synopsis: editSynopsis.trim(),
      posterUrl: editPosterUrl.trim() || undefined,
      tags: editTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditOpen(false);
    notify("Updated", "emerald");
  };

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addDiaryEntry({
      mediaId: item.id,
      watchedDate: logDate,
      rating: item.userRating,
      rewatch: logRewatch,
      note: logNote.trim() || `Watched ${item.title}.`,
      format: logFormat,
      episodeRange: logEpisodeRange.trim() || undefined,
    });
    setLogNote("");
    setLogEpisodeRange("");
    setLogRewatch(false);
    setLogOpen(false);
  };

  const handleAddSeason = () => {
    const nextNum = (item.seasons?.length || 0) + 1;
    addSeason(item.id, {
      number: nextNum,
      title: `Season ${nextNum}`,
      year: item.year + nextNum - 1,
      episodes: Array.from({ length: 8 }, (_, idx) => ({
        number: idx + 1,
        title: `Episode ${idx + 1}`,
        runtimeMinutes: item.runtimeMinutes || 48,
        watched: false,
      })),
    });
  };

  const handleDelete = () => {
    if (isFromWatchlist) {
      setStatus(item.id, "archive");
      notify(`Removed "${item.title}" from ${STATUS_META[watchlistTab].label}`, "brass");
      router.push(backHref);
      return;
    }
    if (window.confirm(`Remove "${item.title}" permanently from your Archive?`)) {
      deleteMedia(item.id);
      router.push(savedArchiveHref);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up sm:space-y-8">
      {/* Top Bar */}
      <div className="flex flex-row items-center justify-between gap-2 sm:gap-3">
        <Link
          href={backHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            goUp(router, backHref);
          }}
          className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#3f7d7e] hover:text-[#bf574f] sm:text-xs sm:tracking-[0.08em]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="truncate">{backLabel}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={openEditModal}
            aria-label="Edit"
            title="Edit"
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 border border-[#5c4b3f]/30 bg-[#f6f0df] text-xs font-bold text-[#342821] hover:border-[#bf574f] sm:h-auto sm:w-auto sm:px-3 sm:py-1.5"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Edit</span>
          </button>
          <button
            type="button"
            onClick={handleDelete}
            aria-label={isFromWatchlist ? `Remove from ${STATUS_META[watchlistTab].label}` : "Remove"}
            title={isFromWatchlist ? `Remove from ${STATUS_META[watchlistTab].label}` : "Remove"}
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 border border-[#bf574f] text-xs font-bold text-[#bf574f] hover:bg-[#bf574f] hover:text-[#f6f0df] sm:h-auto sm:w-auto sm:px-3 sm:py-1.5"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {isFromWatchlist ? `Remove from ${STATUS_META[watchlistTab].label}` : "Remove"}
            </span>
          </button>
        </div>
      </div>

      {/* Main Detail Card */}
      <section className="retro-card grid grid-cols-1 gap-5 p-4 sm:gap-8 sm:p-8 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3 sm:space-y-4">
          <div className="mx-auto max-w-[232px] sm:max-w-[240px] lg:max-w-none">
            <CinemaPoster item={item} size="lg" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => toggleFavorite(item.id)}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-bold ${
                item.favorite
                  ? "bg-[#bf574f] text-[#f6f0df]"
                  : "border border-[#5c4b3f]/30 bg-[#eae1c9] text-[#342821]"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${item.favorite ? "fill-current" : ""}`} />
              {item.favorite ? "Favorited" : "Favorite"}
            </button>
            <button
              type="button"
              onClick={() => setLogOpen(true)}
              className="flex items-center justify-center gap-1.5 bg-[#3f7d7e] py-2 text-xs font-bold text-[#f6f0df] hover:bg-[#2e5d5e]"
            >
              <BookOpen className="h-3.5 w-3.5" /> Log Watch
            </button>
          </div>

          <div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setListPickerOpen((o) => !o);
                  setMyListPickerOpen(false);
                }}
                className="flex w-full items-center justify-center gap-1.5 border border-[#5c4b3f]/30 bg-[#eae1c9] py-2 text-xs font-bold text-[#342821] hover:border-[#bf574f]"
              >
                <Layers className="h-3.5 w-3.5" /> Franchise
              </button>
              <button
                type="button"
                onClick={() => {
                  setMyListPickerOpen((o) => !o);
                  setListPickerOpen(false);
                }}
                className="flex w-full items-center justify-center gap-1.5 border border-[#5c4b3f]/30 bg-[#eae1c9] py-2 text-xs font-bold text-[#342821] hover:border-[#bf574f]"
              >
                <Plus className="h-3.5 w-3.5" /> My Lists
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4">
              <button
                type="button"
                onClick={() =>
                  setStatus(item.id, item.status === "watchlist" ? "archive" : "watchlist")
                }
                className={`flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold transition-colors ${
                  item.status === "watchlist"
                    ? "bg-[#342821] text-[#eae1c9]"
                    : "border border-[#5c4b3f]/30 bg-[#eae1c9] text-[#342821] hover:border-[#bf574f]"
                }`}
              >
                <Bookmark className={`h-3.5 w-3.5 ${item.status === "watchlist" ? "fill-current" : ""}`} />
                Watchlist
              </button>
              <button
                type="button"
                onClick={() =>
                  setStatus(item.id, item.status === "completed" ? "archive" : "completed")
                }
                className={`flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold transition-colors ${
                  item.status === "completed"
                    ? "bg-[#3f7d7e] text-[#f6f0df]"
                    : "border border-[#5c4b3f]/30 bg-[#eae1c9] text-[#342821] hover:border-[#bf574f]"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Completed
              </button>
            </div>

            {listPickerOpen && (
              <div className="mt-2 space-y-1 border border-[#5c4b3f]/25 bg-[#eae1c9] p-2">
                {lists.map((l) => {
                  const included = l.itemIds.includes(item.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => toggleItemInList(l.id, item.id)}
                      className="flex w-full items-center justify-between px-2 py-1.5 text-left text-xs font-semibold hover:bg-[#f6f0df]"
                    >
                      <span>{l.name}</span>
                      {included && <Check className="h-3.5 w-3.5 text-[#3f7d7e]" />}
                    </button>
                  );
                })}
              </div>
            )}
            {myListPickerOpen && (
              <div className="mt-2 space-y-1 border border-[#5c4b3f]/25 bg-[#eae1c9] p-2">
                {userLists.map((l) => {
                  const included = l.itemIds.includes(item.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => toggleItemInUserList(l.id, item.id)}
                      className="flex w-full items-center justify-between px-2 py-1.5 text-left text-xs font-semibold hover:bg-[#f6f0df]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {l.locked && <Heart className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />}
                        {l.name}
                      </span>
                      {included && <Check className="h-3.5 w-3.5 text-[#3f7d7e]" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={item.status} />
              <span className="font-ticket text-xs font-semibold uppercase text-[#5c4b3f]">
                {item.type === "series" ? "Series" : "Movie"} · {item.year}
                {item.endYear ? `–${item.endYear}` : ""}
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-extrabold text-[#bf574f] sm:text-5xl">
              {item.title}
            </h1>
            {item.originalTitle && (
              <p className="mt-1 text-sm font-medium text-[#7d6b5c]">{item.originalTitle}</p>
            )}
            {itemFranchises.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {itemFranchises.map(({ list, watched, total }) => (
                  <Link
                    key={list.id}
                    href={`/lists?list=${encodeURIComponent(list.id)}`}
                    className="group inline-flex items-center gap-1.5 border border-[#5c4b3f]/30 bg-[#eae1c9] px-2.5 py-1 text-xs font-semibold text-[#342821] transition-colors hover:border-[#bf574f] hover:text-[#bf574f]"
                  >
                    <Layers className="h-3 w-3 shrink-0 text-[#3f7d7e]" />
                    <span>
                      Part of <strong className="font-bold">{list.name}</strong>
                    </span>
                    <span className="font-ticket text-[10px] text-[#7d6b5c] group-hover:text-[#bf574f]/80">
                      · {watched}/{total} watched
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-2 border-y border-dashed border-[#5c4b3f]/35 py-3 text-[11px] sm:gap-x-6 sm:text-xs">
            <div>
              <span className="block font-ticket text-[9px] uppercase text-[#7d6b5c]">
                {item.type === "series" ? "Creator" : "Director"}
              </span>
              <span className="font-bold text-[#342821]">
                {splitPeople(item.director).length > 0
                  ? splitPeople(item.director).map((personName, idx) => (
                      <React.Fragment key={personName}>
                        {idx > 0 && ", "}
                        <Link
                          href={`/person/${slugify(personName)}?name=${encodeURIComponent(personName)}&from=title&back=${encodeURIComponent(item.slug)}`}
                          className="underline decoration-[#5c4b3f]/35 underline-offset-2 transition-colors hover:text-[#bf574f] hover:decoration-[#bf574f]"
                        >
                          {personName}
                        </Link>
                      </React.Fragment>
                    ))
                  : item.director}
              </span>
            </div>
            <div>
              <span className="block font-ticket text-[9px] uppercase text-[#7d6b5c]">
                {item.type === "series" ? "Avg Episode" : "Runtime"}
              </span>
              <span className="font-ticket font-bold text-[#342821]">{formatRuntime(item.runtimeMinutes)}</span>
            </div>
            <div>
              <span className="block font-ticket text-[9px] uppercase text-[#7d6b5c]">Country</span>
              <span className="font-bold text-[#342821]">{item.country}</span>
            </div>
            <div>
              <span className="block font-ticket text-[9px] uppercase text-[#7d6b5c]">Language</span>
              <span className="font-bold text-[#342821]">{item.language}</span>
            </div>
            <div>
              <span className="block font-ticket text-[9px] uppercase text-[#7d6b5c]">Ref. Rating</span>
              <span className="font-ticket font-bold text-[#bf574f]">
                {item.communityRating > 0 ? `${item.communityRating.toFixed(1)}/10` : "—"}
              </span>
            </div>
          </div>

          <p className="max-w-3xl text-[15px] leading-relaxed text-[#342821]">{item.synopsis}</p>

          <div className="flex flex-wrap gap-2">
            {item.genres.map((g) => (
              <span key={g} className="ribbon-pill bg-[#62a5a6] text-[#f6f0df]">
                {g}
              </span>
            ))}
          </div>

          {/* Interactive Controls */}
          <div className="grid grid-cols-1 gap-4 border border-dashed border-[#5c4b3f]/40 bg-[#eae1c9] p-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                Your Rating
              </span>
              <StarRating value={item.userRating} onChange={(r) => setRating(item.id, r)} size="lg" />
            </div>

            <div className="space-y-1">
              <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Status</span>
              <RetroSelect
                value={item.status}
                onChange={(v) => setStatus(item.id, v as WatchStatus)}
                variant="paper"
                className="w-full"
                ariaLabel="Watch status"
                options={(Object.keys(STATUS_META) as WatchStatus[]).map((s) => ({
                  value: s,
                  label: STATUS_META[s].label,
                }))}
              />
            </div>

            <div className="space-y-1">
              <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Rewatches</span>
              <div className="flex h-9 items-center justify-between border border-[#5c4b3f]/32 bg-[#f6f0df] px-3">
                <span className="inline-flex items-center gap-1.5 font-ticket text-sm font-bold text-[#342821]">
                  <RotateCcw className="h-3.5 w-3.5 text-[#bf574f]" />
                  {item.rewatchCount}×
                </span>
                <div className="flex gap-1">
                  <button type="button" onClick={() => incrementRewatch(item.id, -1)} className="border border-[#5c4b3f]/30 bg-[#eae1c9] p-1">
                    <Minus className="h-3 w-3" />
                  </button>
                  <button type="button" onClick={() => incrementRewatch(item.id, 1)} className="border border-[#5c4b3f]/30 bg-[#eae1c9] p-1">
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {item.cast.length > 0 && (
            <div>
              <p className="font-ticket text-[10px] font-bold uppercase text-[#7d6b5c]">Cast</p>
              <p className="mt-1 flex flex-wrap gap-x-1.5 gap-y-1 text-sm text-[#342821]">
                {item.cast.map((actor, idx) => (
                  <React.Fragment key={`${actor}-${idx}`}>
                    <Link
                      href={`/person/${slugify(actor)}?name=${encodeURIComponent(actor)}&from=title&back=${encodeURIComponent(item.slug)}`}
                      className="underline decoration-[#5c4b3f]/30 underline-offset-2 transition-colors hover:text-[#bf574f] hover:decoration-[#bf574f]"
                    >
                      {actor}
                    </Link>
                    {idx < item.cast.length - 1 && <span className="text-[#9e8e7e]">,</span>}
                  </React.Fragment>
                ))}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Where to Watch in India (TMDB / JustWatch) */}
      <WhereToWatch item={item} />

      {/* Series Episode Checklist */}
      {item.type === "series" && (
        <section className="retro-card space-y-5 p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-[#bf574f]">
                Seasons &amp; Episodes
              </h2>
              {progress && (
                <p className="font-ticket text-xs text-[#5c4b3f]">
                  {progress.watched} of {progress.total} watched ({progress.percent}%)
                </p>
              )}
            </div>
            <button type="button" onClick={handleAddSeason} className="ribbon-btn ribbon-btn-teal">
              <Plus className="h-3.5 w-3.5" /> Add Season
            </button>
          </div>

          <div className="space-y-4">
            {loadingEpisodes && (!item.seasons || item.seasons.length === 0) && (
              <div className="flex items-center gap-2 border border-dashed border-[#5c4b3f]/35 bg-[#eae1c9] px-4 py-5 text-xs text-[#5c4b3f]">
                <Loader2 className="h-4 w-4 animate-spin text-[#3f7d7e]" />
                <span>Loading seasons &amp; episodes from TMDB...</span>
              </div>
            )}
            {(item.seasons || []).map((season) => {
              const sWatched = season.episodes.filter((e) => e.watched).length;
              const sPct =
                season.episodes.length > 0
                  ? Math.round((sWatched / season.episodes.length) * 100)
                  : 0;
              const allDone = sWatched === season.episodes.length && season.episodes.length > 0;
              return (
                <div key={season.number} className="border border-dashed border-[#5c4b3f]/35 bg-[#eae1c9] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#342821]">
                        {season.title} <span className="font-ticket text-xs text-[#7d6b5c]">({season.year})</span>
                      </h3>
                      <p className="font-ticket text-[11px] text-[#5c4b3f]">
                        {sWatched}/{season.episodes.length} · {sPct}%
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => markSeasonWatched(item.id, season.number, !allDone)}
                      className="ribbon-pill bg-[#bf574f] text-[#f6f0df]"
                    >
                      {allDone ? "Unmark Season" : "Mark All Watched"}
                    </button>
                  </div>
                  <div className="mt-2 h-2 w-full bg-[#ded2b4]">
                    <div className="h-full bg-[#3f7d7e]" style={{ width: `${sPct}%` }} />
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {season.episodes.map((ep) => (
                      <button
                        key={ep.number}
                        type="button"
                        onClick={() => toggleEpisode(item.id, season.number, ep.number)}
                        className={`flex items-center gap-3 border px-3 py-2 text-left text-xs font-semibold ${
                          ep.watched
                            ? "border-[#3f7d7e] bg-[#3f7d7e] text-[#f6f0df]"
                            : "border-[#5c4b3f]/20 bg-[#f6f0df] text-[#342821] hover:border-[#bf574f]"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center border ${
                            ep.watched ? "border-[#f6f0df] bg-[#f6f0df] text-[#3f7d7e]" : "border-[#5c4b3f]/40"
                          }`}
                        >
                          {ep.watched && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <span className="truncate flex-1">
                          E{String(ep.number).padStart(2, "0")} · {ep.title}
                        </span>
                        <span className="font-ticket text-[10px] opacity-80">{ep.runtimeMinutes}m</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Review & Notes */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="retro-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-extrabold text-[#bf574f]">Review</h2>
            <button
              type="button"
              onClick={() => {
                updateMedia(item.id, { review: activeReview });
                setReviewDraft(null);
                notify("Review saved", "emerald");
              }}
              className="ribbon-pill bg-[#3f7d7e] text-[#f6f0df]"
            >
              <Save className="h-3 w-3" /> Save
            </button>
          </div>
          <textarea
            rows={4}
            value={activeReview}
            onChange={(e) => setReviewDraft(e.target.value)}
            placeholder="Write your review..."
            className="w-full border border-[#5c4b3f]/30 bg-[#eae1c9] p-3 text-sm text-[#342821] focus:border-[#bf574f] focus:outline-none"
          />
        </div>

        <div className="retro-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-extrabold text-[#bf574f]">Notes</h2>
            <button
              type="button"
              onClick={() => {
                updateMedia(item.id, { personalNotes: activeNotes });
                setNotesDraft(null);
                notify("Notes saved", "emerald");
              }}
              className="ribbon-pill bg-[#3f7d7e] text-[#f6f0df]"
            >
              <Save className="h-3 w-3" /> Save
            </button>
          </div>
          <textarea
            rows={4}
            value={activeNotes}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Personal notes, streaming info, reminders..."
            className="w-full border border-[#5c4b3f]/30 bg-[#eae1c9] p-3 text-sm text-[#342821] focus:border-[#bf574f] focus:outline-none"
          />
        </div>
      </section>

      {itemDiary.length > 0 && (
        <section className="retro-card space-y-3 p-5">
          <h2 className="font-display text-xl font-extrabold text-[#3f7d7e]">Watch History</h2>
          <div className="space-y-2">
            {itemDiary.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/25 py-2 text-xs">
                <div className="flex flex-wrap gap-3">
                  <span className="font-ticket font-bold text-[#bf574f]">{formatDateLong(d.watchedDate)}</span>
                  <span className="text-[#5c4b3f]">{d.format}</span>
                  <span className="text-[#342821]">{d.note}</span>
                </div>
                {d.rewatch && <span className="bg-[#342821] px-1.5 py-0.5 font-ticket text-[9px] font-bold uppercase text-[#eae1c9]">Rewatch</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section className="space-y-3 sm:space-y-4">
          <h2 className="font-display text-xl font-extrabold text-[#bf574f] sm:text-2xl">Related Titles</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
            {related.map(({ item: r, reason }, idx) => (
              <Link
                key={r.id}
                href={`/title/${r.slug}?from=title&back=${encodeURIComponent(item.slug)}`}
                className={`group space-y-2 ${idx === 4 ? "hidden lg:block" : ""}`}
              >
                <div className="relative transition-transform duration-200 group-hover:-translate-y-1">
                  <CinemaPoster item={r} size="md" />
                  {r.communityRating > 0 && (
                    <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-1 bg-[#f6f0df] px-1.5 py-0.5 shadow-sm">
                      <Star className="h-2.5 w-2.5 fill-[#bf574f] text-[#bf574f]" />
                      <span className="font-ticket text-[10px] font-bold text-[#342821]">
                        {r.communityRating.toFixed(1)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-display text-sm font-bold text-[#342821] group-hover:text-[#bf574f]">
                      {r.title}
                    </span>
                    <span className="shrink-0 font-ticket text-[10px] text-[#7d6b5c]">{r.year}</span>
                  </div>
                  <p className="truncate font-ticket text-[10px] text-[#7d6b5c]">{reason}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {logOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#342821]/60 p-3 backdrop-blur-[2px] sm:p-4"
            onClick={() => setLogOpen(false)}
          >
            <form
              onSubmit={handleLogSubmit}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[84dvh] w-full max-w-md space-y-4 overflow-y-auto border-2 border-[#342821] bg-[#eae1c9] p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 pb-2">
                <h3 className="font-display text-2xl font-extrabold text-[#bf574f]">Log Watch</h3>
                <button type="button" onClick={() => setLogOpen(false)}><X className="h-5 w-5" /></button>
              </div>
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="block font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                  Date
                </span>
                <input
                  type="date"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="h-9 w-full border border-[#5c4b3f]/32 bg-[#f6f0df] px-2.5 font-ticket text-xs text-[#342821]"
                />
              </label>
              <div className="space-y-1">
                <span className="block font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                  Format
                </span>
                <RetroSelect
                  value={logFormat}
                  onChange={(v) =>
                    setLogFormat(v as "Theater" | "4K Blu-ray" | "35mm" | "Streaming" | "Home")
                  }
                  variant="paper"
                  className="w-full"
                  ariaLabel="Watch format"
                  options={[
                    { value: "Theater", label: "Theater" },
                    { value: "35mm", label: "35mm" },
                    { value: "4K Blu-ray", label: "4K Blu-ray" },
                    { value: "Streaming", label: "Streaming" },
                    { value: "Home", label: "Home" },
                  ]}
                />
              </div>
            </div>
            {item.type === "series" && (
              <input value={logEpisodeRange} onChange={(e) => setLogEpisodeRange(e.target.value)} placeholder="Episodes (optional)" className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-xs" />
            )}
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={logRewatch} onChange={(e) => setLogRewatch(e.target.checked)} className="accent-[#bf574f]" />
              Rewatch
            </label>
            <textarea rows={3} value={logNote} onChange={(e) => setLogNote(e.target.value)} placeholder="Notes..." className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-2.5 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLogOpen(false)} className="px-4 py-2 text-xs font-bold">Cancel</button>
              <button type="submit" className="ribbon-btn ribbon-btn-red">Save</button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {editOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#342821]/60 p-3 backdrop-blur-[2px] sm:p-4"
            onClick={() => setEditOpen(false)}
          >
            <form
              onSubmit={handleSaveEdit}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[84dvh] w-full max-w-lg space-y-3 overflow-y-auto border-2 border-[#342821] bg-[#eae1c9] p-5 shadow-2xl sm:p-6"
            >
            <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 pb-2">
              <h3 className="font-display text-2xl font-extrabold text-[#bf574f]">Edit Title</h3>
              <button type="button" onClick={() => setEditOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Title" className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm" />
            <div className="grid grid-cols-3 gap-2">
              <input type="number" value={editYear} onChange={(e) => setEditYear(e.target.value)} className="border border-[#5c4b3f]/30 bg-[#f6f0df] px-2.5 py-2 font-ticket text-sm" />
              <input type="number" value={editRuntime} onChange={(e) => setEditRuntime(e.target.value)} className="border border-[#5c4b3f]/30 bg-[#f6f0df] px-2.5 py-2 font-ticket text-sm" />
              <input value={editDirector} onChange={(e) => setEditDirector(e.target.value)} className="border border-[#5c4b3f]/30 bg-[#f6f0df] px-2.5 py-2 text-sm" />
            </div>
            <input value={editPosterUrl} onChange={(e) => setEditPosterUrl(e.target.value)} placeholder="Poster Image URL (optional)" className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm" />
            <textarea rows={3} value={editSynopsis} onChange={(e) => setEditSynopsis(e.target.value)} className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-2.5 text-sm" />
            <input value={editTags} onChange={(e) => setEditTags(e.target.value)} placeholder="Tags (comma separated)" className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 text-xs font-bold">Cancel</button>
              <button type="submit" className="ribbon-btn ribbon-btn-red">Save</button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
