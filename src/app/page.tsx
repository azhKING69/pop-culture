"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { getSeriesProgress } from "@/lib/format";
import { resolvePosterUrl } from "@/lib/poster-url";
import { CinemaPoster } from "@/components/CinemaPoster";
import { AdminPublishModal } from "@/components/AdminPublishModal";

export default function HomePage() {
  const { items, lists, editorLists, toggleEpisode, setStatus } = useArchive();
  const [activeWatchIdx, setActiveWatchIdx] = useState(0);
  const [swipeDir, setSwipeDir] = useState<1 | -1 | 0>(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const secretClicksRef = useRef<{ count: number; lastAt: number }>({
    count: 0,
    lastAt: 0,
  });
  const pointerStartX = useRef<number | null>(null);
  const didSwipe = useRef(false);

  const handleSecretHeadingClick = () => {
    const now = Date.now();
    if (now - secretClicksRef.current.lastAt > 1500) {
      secretClicksRef.current = { count: 1, lastAt: now };
    } else {
      secretClicksRef.current.count += 1;
      secretClicksRef.current.lastAt = now;
    }
    if (secretClicksRef.current.count >= 3) {
      secretClicksRef.current = { count: 0, lastAt: 0 };
      setAdminOpen(true);
    }
  };

  const watchingNow = useMemo(
    () => items.filter((i) => i.status === "watching"),
    [items]
  );

  const curatedIds = useMemo(() => {
    const set = new Set<string>();
    for (const l of [...lists, ...editorLists]) {
      for (const id of l.itemIds || []) set.add(id);
    }
    return set;
  }, [lists, editorLists]);

  // Curated 50-poster mix: critically acclaimed English classics + standout latest hits (no obscure 1-vote noise)
  const topFifty = useMemo(() => {
    const isEnglish = (lang: string) => (lang || "").toLowerCase().includes("english");
    const isImdb = (ext?: string) => Boolean(ext && /^tt\d+$/.test(ext));
    const isHandCuratedSeries = (it: (typeof items)[number]) =>
      it.type === "series" &&
      Boolean(it.posterUrl) &&
      !it.backdropUrl &&
      isImdb(it.externalId) &&
      (it.synopsis || "").length >= 80 &&
      it.communityRating >= 8.0 &&
      it.communityRating <= 9.6;

    const isEligible = (it: (typeof items)[number]) => {
      if (!it.posterUrl || !it.director || it.director === "Unknown") return false;
      if ((it.synopsis || "").length < 60) return false;
      if (it.year > 2026) return false;
      if (it.year === 2026 && !curatedIds.has(it.id)) return false;

      // Always welcome our hand-curated classic series (Breaking Bad, Chernobyl, Sopranos, etc.)
      if (isHandCuratedSeries(it)) return true;

      if (it.communityRating < 7.6 || it.communityRating > 9.1) return false;
      if (!it.backdropUrl || (it.cast || []).length < 5) return false;

      // Mainly English, curated franchises/editor's, or universally acclaimed IMDb landmarks
      return (
        curatedIds.has(it.id) ||
        isEnglish(it.language) ||
        (isImdb(it.externalId) && it.communityRating >= 8.4 && Boolean(it.tagline))
      );
    };

    const score = (it: (typeof items)[number]) => {
      let s = it.communityRating * 10;
      if (curatedIds.has(it.id)) s += 3;
      if (isEnglish(it.language)) s += 3.5;
      if (isImdb(it.externalId)) s += 1.5;
      if (it.tagline && it.tagline.length > 5) s += 1;
      if (isHandCuratedSeries(it)) s += 2;
      if (it.genres.includes("Animation") && !curatedIds.has(it.id)) s -= 4;
      if (it.genres.includes("Documentary")) s -= 6;
      if (it.genres.includes("Musical") && !curatedIds.has(it.id)) s -= 4;
      return s;
    };

    const pool = items.filter(isEligible);
    const picked: (typeof items)[number][] = [];
    const used = new Set<string>();
    const take = (arr: (typeof items)[number][], limit: number) => {
      for (const it of arr) {
        if (picked.length >= 50 || limit <= 0) break;
        if (used.has(it.id)) continue;
        used.add(it.id);
        picked.push(it);
        limit -= 1;
      }
    };

    take(pool.filter((i) => i.type === "movie" && i.year < 2023).sort((a, b) => score(b) - score(a)), 22);
    take(pool.filter((i) => i.type === "series" && i.year < 2023).sort((a, b) => score(b) - score(a)), 14);
    take(pool.filter((i) => i.type === "movie" && i.year >= 2023).sort((a, b) => score(b) - score(a)), 9);
    take(pool.filter((i) => i.type === "series" && i.year >= 2023).sort((a, b) => score(b) - score(a)), 5);

    // Top up cleanly if any bucket ran short
    if (picked.length < 50) {
      take([...pool].sort((a, b) => score(b) - score(a)), 50 - picked.length);
    }
    return picked;
  }, [items, curatedIds]);

  const [shuffledIds, setShuffledIds] = useState<string[]>([]);
  const [reelDelaySec, setReelDelaySec] = useState<number>(0);
  const itemIdsKey = useMemo(
    () =>
      topFifty
        .map((i) => i.id)
        .sort()
        .join("|"),
    [topFifty]
  );

  // Persist the filmstrip order for the session so returning to Home keeps the exact same reel
  useEffect(() => {
    if (topFifty.length === 0) return;
    const ORDER_KEY = "popculture_home_reel_order_v1";
    const KEY_HASH = "popculture_home_reel_key_v1";
    try {
      const savedKey = window.sessionStorage.getItem(KEY_HASH);
      const savedRaw = window.sessionStorage.getItem(ORDER_KEY);
      if (savedKey === itemIdsKey && savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (Array.isArray(parsed) && parsed.length === topFifty.length) {
          setShuffledIds(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    const ids = topFifty.map((i) => i.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledIds(ids);
    try {
      window.sessionStorage.setItem(KEY_HASH, itemIdsKey);
      window.sessionStorage.setItem(ORDER_KEY, JSON.stringify(ids));
    } catch {
      // ignore storage errors
    }
  }, [itemIdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seamless infinite 35mm filmstrip loop of top 50 highest-rated titles (session-consistent order)
  const reelItems = useMemo(() => {
    const map = new Map(topFifty.map((it) => [it.id, it]));
    const ordered =
      shuffledIds.length > 0
        ? shuffledIds
            .map((id) => map.get(id))
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
        : topFifty;
    const base = ordered.length > 0 ? ordered : topFifty;
    return [...base, ...base];
  }, [topFifty, shuffledIds]);

  const reelDurationSec = Math.max(40, Math.round((reelItems.length / 2) * 4.5));

  // Resume the 35mm filmstrip at the exact frame offset where the user left
  useEffect(() => {
    const START_KEY = "popculture_home_reel_start_v1";
    try {
      let startMs = Number(window.sessionStorage.getItem(START_KEY));
      if (!Number.isFinite(startMs) || startMs <= 0) {
        startMs = Date.now();
        window.sessionStorage.setItem(START_KEY, String(startMs));
      }
      const elapsedSec = ((Date.now() - startMs) / 1000) % reelDurationSec;
      setReelDelaySec(-elapsedSec);
    } catch {
      setReelDelaySec(0);
    }
  }, [reelDurationSec]);

  // Restore last active Continue Watching show when returning to Home
  const restoredActiveRef = useRef(false);
  useEffect(() => {
    if (watchingNow.length === 0) return;
    if (restoredActiveRef.current) return;
    restoredActiveRef.current = true;
    try {
      const savedId = window.sessionStorage.getItem("popculture_home_active_id_v1");
      if (!savedId) return;
      const foundIdx = watchingNow.findIndex((it) => it.id === savedId);
      if (foundIdx !== -1) setActiveWatchIdx(foundIdx);
    } catch {
      // ignore
    }
  }, [watchingNow]);

  const safeIdx =
    watchingNow.length > 0 ? activeWatchIdx % watchingNow.length : 0;

  const goPrev = () => {
    if (watchingNow.length <= 1) return;
    const nextIdx = (activeWatchIdx - 1 + watchingNow.length) % watchingNow.length;
    setSwipeDir(-1);
    setActiveWatchIdx(nextIdx);
    try {
      window.sessionStorage.setItem("popculture_home_active_id_v1", watchingNow[nextIdx].id);
    } catch {
      // ignore
    }
  };

  const goNext = () => {
    if (watchingNow.length <= 1) return;
    const nextIdx = (activeWatchIdx + 1) % watchingNow.length;
    setSwipeDir(1);
    setActiveWatchIdx(nextIdx);
    try {
      window.sessionStorage.setItem("popculture_home_active_id_v1", watchingNow[nextIdx].id);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (watchingNow.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [watchingNow.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (watchingNow.length <= 1) return;
    pointerStartX.current = e.clientX;
    didSwipe.current = false;
    setIsDragging(true);
    setDragX(0);
  };

  const handleDeckPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartX.current === null || watchingNow.length <= 1) return;
    const dx = e.clientX - pointerStartX.current;
    if (Math.abs(dx) > 6) didSwipe.current = true;
    // Gentle resistance curve so dragging feels tactile & weighted
    const clamped = Math.max(-110, Math.min(110, dx));
    setDragX(clamped);
  };

  const finishDeckPointer = (clientX: number | null) => {
    if (pointerStartX.current === null) return;
    const dx = clientX !== null ? clientX - pointerStartX.current : dragX;
    pointerStartX.current = null;
    setIsDragging(false);
    setDragX(0);
    if (watchingNow.length <= 1) return;
    if (Math.abs(dx) > 40) {
      didSwipe.current = true;
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const handleDeckPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    finishDeckPointer(e.clientX);
  };
  const activeShow = watchingNow[safeIdx];

  const getCircularOffset = (idx: number, active: number, total: number) => {
    if (total <= 1) return 0;
    let diff = idx - active;
    if (diff > total / 2) diff -= total;
    if (diff < -total / 2) diff += total;
    if (total === 2 && diff === -1) return 1;
    return diff;
  };

  const progress = activeShow ? getSeriesProgress(activeShow) : null;

  return (
    <div className="flex h-full flex-col overflow-hidden animate-fade-up sm:h-auto sm:min-h-[calc(100svh-73px)] sm:overflow-visible lg:min-h-[calc(100vh-73px)]">
      {/* 1. 35mm Celluloid Filmstrip Marquee */}
      <div className="filmstrip-wrapper relative z-10 w-full shrink-0 overflow-hidden bg-[#241b16]">
        <div className="filmstrip-sprockets" />
        <div
          className="filmstrip-track gap-2.5 py-2 sm:gap-3.5 sm:py-3"
          style={{
            animationDuration: `${reelDurationSec}s`,
            animationDelay: `${reelDelaySec}s`,
          }}
        >
          {reelItems.map((item, idx) => {
            const isActive = activeShow?.id === item.id;
            return (
              <Link
                key={`${item.id}-${idx}`}
                href={`/title/${item.slug}?from=home`}
                className={`group relative w-[clamp(88px,15.5dvh,136px)] shrink-0 overflow-hidden transition-all duration-200 hover:scale-105 sm:w-[clamp(96px,15dvh,126px)] ${
                  isActive ? "ring-2 ring-[#eae1c9]" : "opacity-90 hover:opacity-100"
                }`}
                title={item.title}
              >
                <div className="aspect-[2/3] w-full overflow-hidden bg-[#342821]">
                  {item.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={resolvePosterUrl(item.posterUrl)}
                      alt={item.title}
                      className="h-full w-full object-cover object-center"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-2 text-center font-display text-[10px] font-bold text-[#eae1c9]">
                      {item.title}
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
        <div className="filmstrip-sprockets" />
      </div>

      {/* 2. Terracotta Stage — CONTINUE WATCHING (fills remaining desktop viewport cleanly) */}
      <section className="band-red relative flex flex-1 flex-col justify-center overflow-hidden">
        {activeShow && (
          <div
            key={`num-${safeIdx}`}
            aria-hidden="true"
            className="cw-num-in pointer-events-none absolute -top-2 right-1 select-none font-brand text-[128px] font-black leading-none text-[#342821]/[0.1] sm:-right-4 sm:-top-8 sm:text-[240px] lg:text-[290px]"
          >
            {String(safeIdx + 1).padStart(2, "0")}
          </div>
        )}

        <div className="relative z-10 mx-auto w-full max-w-[1280px] px-3.5 py-2.5 sm:px-6 sm:py-6 lg:px-8 lg:py-6">
          <div className="mb-1.5 flex items-center gap-3 sm:mb-5 sm:gap-4">
            <div className="retro-rule-line-light" />
            <span
              onClick={handleSecretHeadingClick}
              className="select-none font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[#f6f0df] sm:text-sm"
            >
              Continue Watching
            </span>
            <div className="retro-rule-line-light" />
          </div>

          {activeShow && progress ? (
            <div className="grid grid-cols-1 items-center gap-3 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
              {/* Left — Fixed 50% Active Show Info */}
              <div
                key={`info-${activeShow.id}`}
                className={`min-w-0 space-y-1.5 sm:space-y-4 lg:pr-4 ${
                  swipeDir === 1
                    ? "cw-text-next"
                    : swipeDir === -1
                    ? "cw-text-prev"
                    : ""
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
                  <span className="bg-[#241b16] px-2 py-0.5 font-ticket text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#eae1c9] sm:px-2.5 sm:py-1 sm:text-[10px] sm:tracking-[0.16em]">
                    {activeShow.type === "series" ? "Series" : "Movie"} · {activeShow.year}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-[#eae1c9] px-2 py-0.5 font-ticket text-[10px] font-bold text-[#342821] sm:px-2.5 sm:py-1 sm:text-[11px]">
                    <Star className="h-2.5 w-2.5 fill-[#bf574f] text-[#bf574f] sm:h-3 sm:w-3" />
                    {activeShow.communityRating.toFixed(1)}
                  </span>
                  {watchingNow.length > 1 && (
                    <span className="font-ticket text-[10px] font-semibold text-[#f6f0df]/85 sm:text-[11px]">
                      {String(safeIdx + 1).padStart(2, "0")} / {String(watchingNow.length).padStart(2, "0")}
                    </span>
                  )}
                </div>

                <h1 className="line-clamp-2 break-words font-brand text-[20px] font-black uppercase leading-[1.03] tracking-[-0.01em] text-[#f6f0df] sm:line-clamp-none sm:text-4xl lg:text-[42px] xl:text-[46px]">
                  {activeShow.title}
                </h1>

                {/* Episode Progress Bar */}
                {activeShow.type === "series" && (
                  <div className="max-w-md space-y-1 pt-0.5 sm:space-y-1.5 sm:pt-1">
                    <div className="flex items-center justify-between font-ticket text-[11px] font-bold text-[#f6f0df] sm:text-xs">
                      <span>
                        {progress.watched} / {progress.total} episodes watched
                      </span>
                      <span>{progress.percent}%</span>
                    </div>
                    <div className="h-2 w-full bg-[#241b16]/55 sm:h-2.5">
                      <div
                        className="h-full bg-[#eae1c9] transition-all duration-300"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                    {progress.nextEpisode && (
                      <p className="truncate text-[11px] font-semibold text-[#f6f0df]/90 sm:text-xs">
                        Up next: S{progress.nextEpisode.season}E{progress.nextEpisode.episode}
                        {progress.nextEpisode.title ? ` — ${progress.nextEpisode.title}` : ""}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5 sm:gap-3 sm:pt-2">
                  {progress.nextEpisode && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleEpisode(
                          activeShow.id,
                          progress.nextEpisode!.season,
                          progress.nextEpisode!.episode
                        )
                      }
                      className="ribbon-btn ribbon-btn-teal"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Tick S{progress.nextEpisode.season}E{progress.nextEpisode.episode}
                    </button>
                  )}

                  <Link
                    href={`/title/${activeShow.slug}?from=home`}
                    className="ribbon-btn ribbon-btn-cream"
                  >
                    Open Details <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setStatus(activeShow.id, "completed")}
                    title="Mark Finished"
                    aria-label="Mark finished"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[#f6f0df]/45 bg-[#241b16]/25 text-[#f6f0df] transition-colors hover:border-[#eae1c9] hover:bg-[#241b16] hover:text-[#eae1c9] sm:h-10 sm:w-10"
                  >
                    <CheckCircle2 className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                  </button>
                </div>
              </div>

              {/* Right — True Layered Physical Card-Stack Carousel */}
              <div
                onPointerDown={handleDeckPointerDown}
                onPointerMove={handleDeckPointerMove}
                onPointerUp={handleDeckPointerUp}
                onPointerCancel={() => finishDeckPointer(null)}
                onPointerLeave={() => {
                  if (isDragging) finishDeckPointer(null);
                }}
                onDragStart={(e) => e.preventDefault()}
                className={`relative flex min-w-0 select-none items-center justify-center gap-1.5 sm:gap-3 ${
                  watchingNow.length > 1 ? "cursor-grab active:cursor-grabbing" : ""
                }`}
                style={{ touchAction: "pan-y" }}
              >
                {watchingNow.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goPrev();
                    }}
                    aria-label="Previous title"
                    className="z-40 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#241b16]/80 text-[#eae1c9] shadow-md transition-all hover:scale-105 hover:bg-[#241b16] sm:flex"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                )}

                <div className="relative flex h-[clamp(165px,27dvh,230px)] w-full max-w-[330px] items-center justify-center sm:h-[clamp(260px,42dvh,360px)] sm:max-w-[460px] xl:h-[clamp(290px,44dvh,390px)] xl:max-w-[500px]">
                  {watchingNow.map((show, idx) => {
                    const offset = getCircularOffset(idx, safeIdx, watchingNow.length);
                    const p = Math.max(-1, Math.min(1, dragX / 120));
                    const absP = Math.abs(p);

                    // Base resting slot transform
                    let xPct = 0;
                    let yPx = 0;
                    let scale = 1;
                    let rot = 0;
                    let opacity = 1;
                    let zIndex = 30;

                    if (offset === 0) {
                      // Center top card — sinks & tucks behind as you drag
                      xPct = p * 72;
                      yPx = absP * 14;
                      scale = 1 - absP * 0.32;
                      rot = p * 8;
                      opacity = 1 - absP * 0.16;
                      zIndex = absP > 0.48 ? 20 : 30;
                    } else if (offset === -1) {
                      // Left fanned card — rises up onto center when dragging right (p > 0)
                      const t = Math.max(0, p);
                      xPct = -72 * (1 - t);
                      yPx = 14 * (1 - t);
                      scale = 0.68 + t * 0.32;
                      rot = -8 * (1 - t);
                      opacity = 0.84 + t * 0.16;
                      zIndex = t > 0.48 ? 30 : 15;
                    } else if (offset === 1) {
                      // Right fanned card — rises up onto center when dragging left (p < 0)
                      const t = Math.max(0, -p);
                      xPct = 72 * (1 - t);
                      yPx = 14 * (1 - t);
                      scale = 0.68 + t * 0.32;
                      rot = 8 * (1 - t);
                      opacity = 0.84 + t * 0.16;
                      zIndex = t > 0.48 ? 30 : 15;
                    } else {
                      // Queued deeper cards tucked silently behind the deck
                      xPct = offset < 0 ? -42 : 42;
                      yPx = 22;
                      scale = 0.56;
                      rot = offset < 0 ? -10 : 10;
                      opacity = 0;
                      zIndex = 5;
                    }

                    const isVisible = Math.abs(offset) <= 1;
                    const transitionStyle = isDragging
                      ? "none"
                      : "transform 0.52s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.42s cubic-bezier(0.22, 1, 0.36, 1)";

                    return (
                      <div
                        key={show.id}
                        style={{
                          transform: `translate3d(${xPct}%, ${yPx}px, 0) scale(${scale}) rotate(${rot}deg)`,
                          opacity,
                          zIndex,
                          transition: transitionStyle,
                          pointerEvents: isVisible ? "auto" : "none",
                        }}
                        className="absolute w-[clamp(106px,17dvh,144px)] will-change-transform sm:w-[clamp(168px,26dvh,224px)] xl:w-[clamp(186px,28dvh,244px)]"
                      >
                        {offset === 0 ? (
                          <Link
                            href={`/title/${show.slug}?from=home`}
                            onClick={(e) => {
                              if (didSwipe.current) {
                                e.preventDefault();
                                didSwipe.current = false;
                              }
                            }}
                            className="block transition-transform duration-200 hover:scale-[1.02]"
                          >
                            <CinemaPoster item={show} size="md" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (didSwipe.current) return;
                              if (offset < 0) goPrev();
                              else goNext();
                            }}
                            title={show.title}
                            aria-label={`Switch to ${show.title}`}
                            className="block w-full text-left"
                          >
                            <CinemaPoster item={show} size="sm" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {watchingNow.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    aria-label="Next title"
                    className="z-40 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#241b16]/80 text-[#eae1c9] shadow-md transition-all hover:scale-105 hover:bg-[#241b16] sm:flex"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-3 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
              <div className="min-w-0 space-y-2 sm:space-y-4 lg:pr-4">
                <h1 className="font-brand text-[19px] font-black uppercase leading-[1.04] text-[#f6f0df] sm:text-4xl lg:text-5xl">
                  Nothing Playing Yet
                </h1>
                <p className="max-w-lg text-[12px] leading-snug text-[#f6f0df]/90 sm:text-[15px] sm:leading-relaxed">
                  Pick a show from the filmstrip above or visit your Watchlist to mark what you&apos;re watching.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5 sm:gap-3 sm:pt-2">
                  <Link href="/discover" className="ribbon-btn ribbon-btn-cream">
                    Open Archive <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link href="/watchlist" className="ribbon-btn ribbon-btn-ink">
                    Open Watchlist <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="flex items-center justify-center sm:gap-5">
                {items.slice(0, 3).map((show, i) => (
                  <Link
                    key={show.id}
                    href={`/title/${show.slug}?from=home`}
                    className={`shrink-0 transition-transform duration-200 hover:-translate-y-1.5 ${
                      i === 1
                        ? "relative z-10 w-[clamp(108px,17dvh,154px)] sm:w-[clamp(176px,27dvh,248px)] lg:w-[clamp(192px,29dvh,268px)]"
                        : i === 0
                        ? "relative z-0 -mr-6 mt-4 w-[clamp(66px,10.5dvh,92px)] -rotate-6 opacity-90 sm:mr-0 sm:mt-0 sm:w-[clamp(112px,17dvh,150px)] sm:rotate-0 sm:opacity-92 lg:w-[clamp(124px,19dvh,168px)]"
                        : "relative z-0 -ml-6 mt-4 w-[clamp(66px,10.5dvh,92px)] rotate-6 opacity-90 sm:ml-0 sm:mt-0 sm:w-[clamp(112px,17dvh,150px)] sm:rotate-0 sm:opacity-92 lg:w-[clamp(124px,19dvh,168px)]"
                    }`}
                  >
                    <CinemaPoster item={show} size={i === 1 ? "md" : "sm"} />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <AdminPublishModal open={adminOpen} onClose={() => setAdminOpen(false)} />
    </div>
  );
}
