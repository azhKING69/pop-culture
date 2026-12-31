"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  Check,
  Dices,
  EyeOff,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tv2,
  X,
} from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { MediaItem } from "@/types/media";
import { formatRuntime, slugify } from "@/lib/format";
import { resolvePosterUrl } from "@/lib/poster-url";
import { CinemaPoster } from "@/components/CinemaPoster";
import { ModalPortal } from "@/components/ModalPortal";

interface PickForMeModalProps {
  open: boolean;
  onClose: () => void;
  candidates: MediaItem[];
  sourceLabel: string;
  filterSummary?: string[];
  providerMap?: Record<string, string[]>;
  detailHrefBuilder: (item: MediaItem) => string;
  onBeforeNavigate?: () => void;
  /** Default Unwatched toggle state (e.g., false when opened from Completed tab) */
  defaultUnwatchedOnly?: boolean;
  /** Whether to show Editor's Picks toggle */
  allowEditorsToggle?: boolean;
}

type Stage = "setup" | "spinning" | "revealed";

export function PickForMeModal({
  open,
  onClose,
  candidates,
  sourceLabel,
  filterSummary = [],
  providerMap = {},
  detailHrefBuilder,
  onBeforeNavigate,
  defaultUnwatchedOnly = true,
  allowEditorsToggle = true,
}: PickForMeModalProps) {
  const { editorLists, setStatus, settings } = useArchive();

  const [stage, setStage] = useState<Stage>("setup");
  const [unwatchedOnly, setUnwatchedOnly] = useState(defaultUnwatchedOnly);
  const [editorsOnly, setEditorsOnly] = useState(allowEditorsToggle);
  const [picked, setPicked] = useState<MediaItem | null>(null);
  const [flashItem, setFlashItem] = useState<MediaItem | null>(null);
  const [remainingCount, setRemainingCount] = useState(0);

  const shuffleBagRef = useRef<string[]>([]);
  const lastPickedIdRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  // Build Set of Editor's Favorites IDs (fallback to all editorLists if Favorites empty)
  const editorsIdSet = useMemo(() => {
    const favList = editorLists.find((l) => l.id === "favorites" || l.locked);
    if (favList && favList.itemIds.length > 0) {
      return new Set(favList.itemIds);
    }
    const all = new Set<string>();
    for (const l of editorLists) {
      for (const id of l.itemIds || []) all.add(id);
    }
    return all;
  }, [editorLists]);

  // Reset modal cleanly every time it opens
  useEffect(() => {
    if (!open) {
      clearTimers();
      return;
    }
    setStage("setup");
    setUnwatchedOnly(defaultUnwatchedOnly);
    setEditorsOnly(allowEditorsToggle && editorsIdSet.size > 0);
    setPicked(null);
    setFlashItem(null);
    shuffleBagRef.current = [];
    lastPickedIdRef.current = null;
    return () => clearTimers();
  }, [open, defaultUnwatchedOnly, allowEditorsToggle, editorsIdSet.size]);

  // Compute active candidate pool from toggles
  const unwatchedPool = useMemo(() => {
    if (!unwatchedOnly) return candidates;
    return candidates.filter((it) => it.status !== "completed");
  }, [candidates, unwatchedOnly]);

  const pool = useMemo(() => {
    if (!editorsOnly) return unwatchedPool;
    return unwatchedPool.filter((it) => editorsIdSet.has(it.id));
  }, [unwatchedPool, editorsOnly, editorsIdSet]);

  // Reset shuffle bag when pool composition changes
  const poolKey = useMemo(
    () => `${unwatchedOnly ? 1 : 0}|${editorsOnly ? 1 : 0}|${pool.length}|${pool[0]?.id || ""}`,
    [unwatchedOnly, editorsOnly, pool]
  );

  useEffect(() => {
    shuffleBagRef.current = [];
    setRemainingCount(pool.length);
  }, [poolKey, pool.length]);

  const drawNextItem = (): MediaItem | null => {
    if (pool.length === 0) return null;
    if (pool.length === 1) {
      setRemainingCount(1);
      lastPickedIdRef.current = pool[0].id;
      return pool[0];
    }

    const poolMap = new Map(pool.map((i) => [i.id, i]));
    let bag = shuffleBagRef.current.filter((id) => poolMap.has(id));
    if (bag.length === 0) {
      bag = pool.map((i) => i.id);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Avoid immediate repeat across bag refill
      if (bag.length > 1 && bag[bag.length - 1] === lastPickedIdRef.current) {
        [bag[bag.length - 1], bag[0]] = [bag[0], bag[bag.length - 1]];
      }
    }

    const nextId = bag.pop()!;
    shuffleBagRef.current = bag;
    lastPickedIdRef.current = nextId;
    setRemainingCount(bag.length);
    return poolMap.get(nextId) || pool[0];
  };

  const runPickAnimation = () => {
    if (pool.length === 0) return;
    clearTimers();
    const winner = drawNextItem();
    if (!winner) return;

    if (pool.length === 1) {
      setPicked(winner);
      setStage("revealed");
      return;
    }

    setStage("spinning");
    // Decelerating cinema reel steps (~760ms total)
    const delays = [55, 65, 75, 90, 110, 145, 195];
    let elapsed = 0;

    delays.forEach((delay, idx) => {
      const t = window.setTimeout(() => {
        const sample = pool[Math.floor(Math.random() * pool.length)];
        setFlashItem(idx === delays.length - 1 ? winner : sample);
      }, elapsed);
      timersRef.current.push(t);
      elapsed += delay;
    });

    const finalTimer = window.setTimeout(() => {
      setPicked(winner);
      setFlashItem(null);
      setStage("revealed");
    }, elapsed + 40);
    timersRef.current.push(finalTimer);
  };

  // Keyboard shortcuts (capture phase so Esc never triggers global back)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        return;
      }
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) {
        return;
      }
      if ((e.key === " " || e.key.toLowerCase() === "r") && stage !== "spinning") {
        if (pool.length > 0 && (stage === "setup" || pool.length > 1)) {
          e.preventDefault();
          runPickAnimation();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose, stage, pool.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const liveItem = stage === "revealed" ? picked : null;
  const shownStreams = liveItem ? (providerMap[liveItem.id] || []).slice(0, 4) : [];
  const inWatchlist = liveItem?.status === "watchlist";
  const inEditors = liveItem ? editorsIdSet.has(liveItem.id) : false;

  const baseChips = [sourceLabel, ...filterSummary];
  const contextChips = [
    ...baseChips,
    ...(unwatchedOnly ? ["Unwatched"] : []),
    ...(editorsOnly ? ["Editor's Picks"] : []),
  ];

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-[#241b16]/65 p-3 backdrop-blur-[3px] sm:p-4"
        onClick={onClose}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pick for Me"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] overflow-hidden border-2 border-[#342821] bg-[#f6f0df] shadow-[0_28px_60px_-16px_rgba(20,14,10,0.65)]"
      >
        {/* Ticket Header Strip */}
        <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 bg-[#eae1c9] px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center bg-[#bf574f] text-[#f6f0df]">
              <Dices className="h-3.5 w-3.5" />
            </span>
            <span className="font-brand text-xs font-black uppercase tracking-[0.1em] text-[#342821]">
              {stage === "revealed" ? "Tonight's Pick" : "Pick for Me"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {stage === "revealed" && (
              <button
                type="button"
                onClick={() => setStage("setup")}
                className="inline-flex items-center gap-1 px-2 py-1 font-ticket text-[10px] font-bold uppercase tracking-[0.06em] text-[#3f7d7e] transition-colors hover:text-[#bf574f]"
                title="Adjust pick toggles"
              >
                <SlidersHorizontal className="h-3 w-3" /> Options
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 text-[#5c4b3f] transition-colors hover:text-[#bf574f]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* STAGE 1: Pre-Reveal — 3 Sleek Buttons (Unwatched, Editor's Picks, Pick for Me) */}
        {stage === "setup" && (
          <div className="space-y-6 p-6 sm:p-8">
            <div className="space-y-2 text-center">
              <p className="font-ticket text-[10px] font-bold uppercase tracking-[0.14em] text-[#3f7d7e]">
                {baseChips.join(" · ")}
              </p>
              <h2 className="font-display text-3xl font-extrabold text-[#342821] sm:text-4xl">
                Ready for a screening?
              </h2>
              <p className="font-ticket text-xs text-[#7d6b5c]">
                {pool.length > 0 ? (
                  <>
                    <span className="font-bold text-[#bf574f]">{pool.length}</span>{" "}
                    {pool.length === 1 ? "title matches" : "titles match"} your selection
                  </>
                ) : (
                  <span className="text-[#bf574f]">
                    0 matches with these toggles
                    {editorsOnly && unwatchedPool.length > 0
                      ? ` · ${unwatchedPool.length} available if you turn off Editor's Picks`
                      : unwatchedOnly && candidates.length > 0
                      ? ` · ${candidates.length} available if you turn off Unwatched`
                      : ""}
                  </span>
                )}
              </p>
            </div>

            {/* 2 Toggle Pills */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                role="switch"
                aria-checked={unwatchedOnly}
                onClick={() => setUnwatchedOnly((v) => !v)}
                className={`flex items-center justify-between gap-3 border px-4 py-3.5 text-left transition-all ${
                  unwatchedOnly
                    ? "border-[#3f7d7e] bg-[#3f7d7e] text-[#f6f0df]"
                    : "border-[#5c4b3f]/30 bg-[#eae1c9] text-[#342821] hover:border-[#3f7d7e]"
                }`}
              >
                <span className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.06em]">
                  <EyeOff className="h-4 w-4 shrink-0" />
                  <span>Unwatched</span>
                </span>
                <span
                  className={`font-ticket text-[10px] font-bold uppercase ${
                    unwatchedOnly ? "text-[#f6f0df]" : "text-[#7d6b5c]"
                  }`}
                >
                  {unwatchedOnly ? "ON" : "OFF"}
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={editorsOnly}
                disabled={editorsIdSet.size === 0}
                onClick={() => setEditorsOnly((v) => !v)}
                className={`flex items-center justify-between gap-3 border px-4 py-3.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                  editorsOnly
                    ? "border-[#342821] bg-[#342821] text-[#eae1c9]"
                    : "border-[#5c4b3f]/30 bg-[#eae1c9] text-[#342821] hover:border-[#342821]"
                }`}
              >
                <span className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.06em]">
                  <Sparkles className={`h-4 w-4 shrink-0 ${editorsOnly ? "text-[#62a5a6]" : ""}`} />
                  <span>Editor&apos;s Picks</span>
                </span>
                <span
                  className={`font-ticket text-[10px] font-bold uppercase ${
                    editorsOnly ? "text-[#62a5a6]" : "text-[#7d6b5c]"
                  }`}
                >
                  {editorsOnly ? "ON" : "OFF"}
                </span>
              </button>
            </div>

            {/* Primary CTA: Pick for Me */}
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={pool.length === 0}
                onClick={runPickAnimation}
                className="ribbon-btn ribbon-btn-red px-8 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Dices className="h-4 w-4" />
                Pick for Me
              </button>
              <span className="font-ticket text-[10px] text-[#9e8e7e]">
                Press Space to spin · Esc to close
              </span>
            </div>
          </div>
        )}

        {/* STAGE 2: Decelerating Reel Shuffle Animation */}
        {stage === "spinning" && flashItem && (
          <div className="flex flex-col items-center justify-center gap-5 px-6 py-10">
            <div className="relative w-[176px] sm:w-[196px]">
              <div className="bg-[#eae1c9] p-[8px] shadow-[0_18px_36px_-14px_rgba(36,27,22,0.5)]">
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#241b16]">
                  {flashItem.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={flashItem.id}
                      src={resolvePosterUrl(flashItem.posterUrl)}
                      alt={flashItem.title}
                      className="h-full w-full object-cover object-center transition-opacity duration-75"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-4 text-center font-display text-lg font-extrabold text-[#eae1c9]">
                      {flashItem.title}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="space-y-1 text-center">
              <p className="font-ticket text-[10px] font-bold uppercase tracking-[0.18em] text-[#bf574f]">
                Rolling the reel...
              </p>
              <p className="max-w-xs truncate font-display text-xl font-extrabold text-[#342821]">
                {flashItem.title}
              </p>
            </div>
          </div>
        )}

        {/* STAGE 3: Revealed Vintage Screening Ticket */}
        {stage === "revealed" && liveItem && (
          <div className="animate-fade-up">
            <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[200px_1fr] sm:gap-6 sm:p-6">
              {/* Left: 2:3 Polaroid Poster */}
              <Link
                href={detailHrefBuilder(liveItem)}
                onClick={() => {
                  onBeforeNavigate?.();
                  onClose();
                }}
                className="mx-auto block w-[136px] shrink-0 transition-transform duration-200 hover:-translate-y-0.5 sm:mx-0 sm:w-full"
              >
                <CinemaPoster item={liveItem} size="md" />
              </Link>

              {/* Right: Sleek Editorial Details */}
              <div className="flex min-w-0 flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c4b3f]">
                      {liveItem.type === "series" ? "Series" : "Movie"} · {liveItem.year}
                      {liveItem.runtimeMinutes > 0 && liveItem.type === "movie"
                        ? ` · ${formatRuntime(liveItem.runtimeMinutes)}`
                        : ""}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {inEditors && (
                        <span className="inline-flex items-center gap-1 bg-[#342821] px-2 py-0.5 font-ticket text-[9px] font-bold uppercase text-[#eae1c9]">
                          <Sparkles className="h-2.5 w-2.5 text-[#62a5a6]" /> Editor&apos;s
                        </span>
                      )}
                      {settings.showCommunityRatings && liveItem.communityRating > 0 && (
                        <span className="inline-flex items-center gap-1 bg-[#eae1c9] px-2 py-0.5 font-ticket text-[11px] font-bold text-[#342821]">
                          <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                          {liveItem.communityRating.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <Link
                      href={detailHrefBuilder(liveItem)}
                      onClick={() => {
                        onBeforeNavigate?.();
                        onClose();
                      }}
                      className="block font-display text-2xl font-extrabold leading-tight text-[#bf574f] hover:underline sm:text-3xl"
                    >
                      {liveItem.title}
                    </Link>
                    {liveItem.director && liveItem.director !== "Unknown" && (
                      <Link
                        href={`/person/${slugify(liveItem.director.split(",")[0].trim())}?name=${encodeURIComponent(liveItem.director.split(",")[0].trim())}&from=search`}
                        onClick={() => {
                          onBeforeNavigate?.();
                          onClose();
                        }}
                        className="mt-0.5 inline-block text-xs font-bold text-[#342821] hover:text-[#3f7d7e]"
                      >
                        {liveItem.director}
                      </Link>
                    )}
                  </div>

                  {liveItem.genres.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {liveItem.genres.slice(0, 3).map((g) => (
                        <span
                          key={g}
                          className="bg-[#62a5a6] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[#f6f0df]"
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  )}

                  {liveItem.tagline && (
                    <p className="text-xs font-medium italic text-[#5c4b3f]">
                      &ldquo;{liveItem.tagline}&rdquo;
                    </p>
                  )}

                  {liveItem.synopsis && (
                    <p className="line-clamp-3 text-[13px] leading-relaxed text-[#342821]/90">
                      {liveItem.synopsis}
                    </p>
                  )}
                </div>

                {shownStreams.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Tv2 className="h-3.5 w-3.5 text-[#3f7d7e]" />
                    {shownStreams.map((p) => (
                      <span
                        key={p}
                        className="border border-[#5c4b3f]/25 bg-[#eae1c9] px-2 py-0.5 font-ticket text-[10px] font-bold text-[#342821]"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Perforated Bottom Action Bar */}
            <div className="space-y-3 border-t border-dashed border-[#5c4b3f]/40 bg-[#eae1c9]/75 px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2 font-ticket text-[10px] text-[#7d6b5c]">
                <span className="truncate">
                  {contextChips.join(" · ")}
                </span>
                {pool.length > 1 && (
                  <span className="shrink-0 font-bold text-[#5c4b3f]">
                    {remainingCount} left before repeat
                  </span>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  {pool.length > 1 && (
                    <button
                      type="button"
                      onClick={runPickAnimation}
                      className="inline-flex h-10 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] px-3.5 text-xs font-bold text-[#342821] transition-colors hover:border-[#bf574f] hover:text-[#bf574f]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Spin Again
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setStatus(
                        liveItem.id,
                        liveItem.status === "watchlist" ? "archive" : "watchlist"
                      )
                    }
                    className={`inline-flex h-10 items-center justify-center gap-1.5 px-3.5 text-xs font-bold transition-colors ${
                      inWatchlist
                        ? "bg-[#342821] text-[#eae1c9]"
                        : "border border-[#5c4b3f]/35 bg-[#f6f0df] text-[#342821] hover:border-[#3f7d7e] hover:text-[#3f7d7e]"
                    }`}
                  >
                    {inWatchlist ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Watchlisted
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" /> Watchlist
                      </>
                    )}
                  </button>
                </div>

                <Link
                  href={detailHrefBuilder(liveItem)}
                  onClick={() => {
                    onBeforeNavigate?.();
                    onClose();
                  }}
                  className="ribbon-btn ribbon-btn-red justify-center"
                >
                  Open Details <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
