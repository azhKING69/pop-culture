"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { getSeriesProgress } from "@/lib/format";
import { resolvePosterUrl } from "@/lib/poster-url";
import { CinemaPoster } from "@/components/CinemaPoster";
import { AdminPublishModal } from "@/components/AdminPublishModal";

export default function HomePage() {
  const { items, toggleEpisode, setStatus } = useArchive();
  const [activeWatchIdx, setActiveWatchIdx] = useState(0);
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

  const topFifty = useMemo(
    () =>
      [...items]
        .sort(
          (a, b) =>
            (b.userRating ?? b.communityRating) -
            (a.userRating ?? a.communityRating)
        )
        .slice(0, 50),
    [items]
  );

  const [shuffledIds, setShuffledIds] = useState<string[]>([]);
  const itemIdsKey = useMemo(
    () =>
      topFifty
        .map((i) => i.id)
        .sort()
        .join("|"),
    [topFifty]
  );

  useEffect(() => {
    const ids = topFifty.map((i) => i.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledIds(ids);
  }, [itemIdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seamless infinite 35mm filmstrip loop of top 50 highest-rated titles (shuffled)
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

  const safeIdx =
    watchingNow.length > 0 ? activeWatchIdx % watchingNow.length : 0;

  const goPrev = () => {
    if (watchingNow.length <= 1) return;
    setActiveWatchIdx((i) => (i - 1 + watchingNow.length) % watchingNow.length);
  };

  const goNext = () => {
    if (watchingNow.length <= 1) return;
    setActiveWatchIdx((i) => (i + 1) % watchingNow.length);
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
    pointerStartX.current = e.clientX;
    didSwipe.current = false;
  };

  const handleDeckPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartX.current === null || watchingNow.length <= 1) return;
    const dx = e.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(dx) > 40) {
      didSwipe.current = true;
      if (dx < 0) goNext();
      else goPrev();
    }
  };
  const activeShow = watchingNow[safeIdx];
  const prevShow =
    watchingNow.length > 2
      ? watchingNow[(safeIdx - 1 + watchingNow.length) % watchingNow.length]
      : null;
  const nextShow =
    watchingNow.length > 1
      ? watchingNow[(safeIdx + 1) % watchingNow.length]
      : null;

  const progress = activeShow ? getSeriesProgress(activeShow) : null;

  return (
    <div className="flex min-h-[calc(100vh-105px)] flex-col animate-fade-up">
      {/* 1. 35mm Celluloid Filmstrip Marquee */}
      <div className="filmstrip-wrapper relative z-10 w-full shrink-0 overflow-hidden bg-[#241b16]">
        <div className="filmstrip-sprockets" />
        <div
          className="filmstrip-track gap-3.5 py-3"
          style={{
            animationDuration: `${Math.max(40, Math.round((reelItems.length / 2) * 4.5))}s`,
          }}
        >
          {reelItems.map((item, idx) => {
            const isActive = activeShow?.id === item.id;
            return (
              <Link
                key={`${item.id}-${idx}`}
                href={`/title/${item.slug}`}
                className={`group relative w-[108px] shrink-0 overflow-hidden transition-all duration-200 hover:scale-105 sm:w-[118px] lg:w-[126px] ${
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
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-8 select-none font-brand text-[180px] font-black leading-none text-[#342821]/[0.1] sm:text-[240px] lg:text-[290px]"
          >
            {String(safeIdx + 1).padStart(2, "0")}
          </div>
        )}

        <div className="relative z-10 mx-auto w-full max-w-[1280px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          <div className="mb-5 flex items-center gap-4">
            <div className="retro-rule-line-light" />
            <span
              onClick={handleSecretHeadingClick}
              className="select-none font-display text-sm font-bold uppercase tracking-[0.08em] text-[#f6f0df]"
            >
              Continue Watching
            </span>
            <div className="retro-rule-line-light" />
          </div>

          {activeShow && progress ? (
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
              {/* Left — Fixed 50% Active Show Info */}
              <div className="min-w-0 space-y-4 lg:pr-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="bg-[#241b16] px-2.5 py-1 font-ticket text-[10px] font-bold uppercase tracking-[0.16em] text-[#eae1c9]">
                    {activeShow.type === "series" ? "Series" : "Movie"} · {activeShow.year}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-[#eae1c9] px-2.5 py-1 font-ticket text-[11px] font-bold text-[#342821]">
                    <Star className="h-3 w-3 fill-[#bf574f] text-[#bf574f]" />
                    {(activeShow.userRating ?? activeShow.communityRating).toFixed(1)}
                  </span>
                  {watchingNow.length > 1 && (
                    <span className="font-ticket text-[11px] font-semibold text-[#f6f0df]/85">
                      {String(safeIdx + 1).padStart(2, "0")} / {String(watchingNow.length).padStart(2, "0")}
                    </span>
                  )}
                </div>

                <h1 className="break-words font-brand text-3xl font-black uppercase leading-[1.03] tracking-[-0.01em] text-[#f6f0df] sm:text-4xl lg:text-[42px] xl:text-[46px]">
                  {activeShow.title}
                </h1>

                {/* Episode Progress Bar */}
                {activeShow.type === "series" && (
                  <div className="max-w-md space-y-1.5 pt-1">
                    <div className="flex items-center justify-between font-ticket text-xs font-bold text-[#f6f0df]">
                      <span>
                        {progress.watched} / {progress.total} episodes watched
                      </span>
                      <span>{progress.percent}%</span>
                    </div>
                    <div className="h-2.5 w-full bg-[#241b16]/55">
                      <div
                        className="h-full bg-[#eae1c9] transition-all duration-300"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                    {progress.nextEpisode && (
                      <p className="text-xs font-semibold text-[#f6f0df]/90">
                        Up next: S{progress.nextEpisode.season}E{progress.nextEpisode.episode}
                        {progress.nextEpisode.title ? ` — ${progress.nextEpisode.title}` : ""}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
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
                    href={`/title/${activeShow.slug}`}
                    className="ribbon-btn ribbon-btn-cream"
                  >
                    Open Details <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setStatus(activeShow.id, "completed")}
                    className="text-xs font-bold uppercase tracking-[0.08em] text-[#f6f0df] underline underline-offset-4 hover:text-[#241b16]"
                  >
                    Mark Finished
                  </button>
                </div>
              </div>

              {/* Right — Looped Swipeable Poster Deck */}
              <div
                onPointerDown={handleDeckPointerDown}
                onPointerUp={handleDeckPointerUp}
                onPointerCancel={() => {
                  pointerStartX.current = null;
                }}
                onDragStart={(e) => e.preventDefault()}
                className={`relative flex min-w-0 select-none items-center justify-center gap-2 sm:gap-3 ${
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
                    className="z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#241b16]/80 text-[#eae1c9] shadow-md transition-all hover:scale-105 hover:bg-[#241b16]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                )}

                <div className="flex items-center justify-center gap-3">
                  {prevShow && (
                    <button
                      type="button"
                      onClick={() => {
                        if (didSwipe.current) return;
                        goPrev();
                      }}
                      className="hidden w-[112px] shrink-0 -rotate-3 opacity-85 transition-all duration-200 hover:scale-105 hover:rotate-0 hover:opacity-100 sm:block lg:w-[122px] xl:w-[136px]"
                      title={prevShow.title}
                    >
                      <CinemaPoster item={prevShow} size="sm" />
                    </button>
                  )}

                  <Link
                    href={`/title/${activeShow.slug}`}
                    onClick={(e) => {
                      if (didSwipe.current) {
                        e.preventDefault();
                        didSwipe.current = false;
                      }
                    }}
                    className="w-[205px] shrink-0 transition-transform duration-300 hover:scale-[1.03] sm:w-[228px] xl:w-[248px]"
                  >
                    <CinemaPoster item={activeShow} size="md" />
                  </Link>

                  {nextShow && (
                    <button
                      type="button"
                      onClick={() => {
                        if (didSwipe.current) return;
                        goNext();
                      }}
                      className="hidden w-[112px] shrink-0 rotate-3 opacity-85 transition-all duration-200 hover:scale-105 hover:rotate-0 hover:opacity-100 sm:block lg:w-[122px] xl:w-[136px]"
                      title={nextShow.title}
                    >
                      <CinemaPoster item={nextShow} size="sm" />
                    </button>
                  )}
                </div>

                {watchingNow.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    aria-label="Next title"
                    className="z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#241b16]/80 text-[#eae1c9] shadow-md transition-all hover:scale-105 hover:bg-[#241b16]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
              <div className="min-w-0 space-y-4 lg:pr-4">
                <h1 className="font-brand text-3xl font-black uppercase leading-[1.04] text-[#f6f0df] sm:text-5xl">
                  Nothing Playing Yet
                </h1>
                <p className="max-w-lg text-sm leading-relaxed text-[#f6f0df]/90 sm:text-[15px]">
                  Pick a show from the filmstrip above or visit your Watchlist to mark what you&apos;re watching.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link href="/discover" className="ribbon-btn ribbon-btn-cream">
                    Open Archive <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link href="/watchlist" className="ribbon-btn ribbon-btn-ink">
                    Open Watchlist <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="flex items-center justify-center gap-4 sm:gap-5">
                {items.slice(0, 3).map((show, i) => (
                  <Link
                    key={show.id}
                    href={`/title/${show.slug}`}
                    className={`shrink-0 transition-transform duration-200 hover:-translate-y-1.5 ${
                      i === 1
                        ? "w-[220px] sm:w-[248px] lg:w-[268px]"
                        : "hidden w-[150px] opacity-92 sm:block lg:w-[168px]"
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
