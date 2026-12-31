"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, Search, Share2, Star, Trash2, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { DiaryEntry, MediaItem } from "@/types/media";
import { formatMonthHeading } from "@/lib/format";
import { resolvePosterUrl } from "@/lib/poster-url";
import { consumeScroll, saveScroll, scrollToY } from "@/lib/nav-state";
import { CinemaPoster } from "@/components/CinemaPoster";
import { StarRating } from "@/components/StarRating";
import { RetroSelect } from "@/components/RetroSelect";
import { ShareTicketModal } from "@/components/ShareTicketModal";
import { ModalPortal } from "@/components/ModalPortal";

export default function DiaryPage() {
  const router = useRouter();
  const { items, diary, getById, addDiaryEntry, deleteDiaryEntry } = useArchive();
  const [composerOpen, setComposerOpen] = useState(false);
  const [shareStoryOpen, setShareStoryOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<{ entry: DiaryEntry; item: MediaItem } | null>(null);

  const [selectedMediaId, setSelectedMediaId] = useState("");
  const [titleQuery, setTitleQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [watchedDate, setWatchedDate] = useState(new Date().toISOString().slice(0, 10));
  const [rating, setRating] = useState<number | null>(null);
  const [rewatch, setRewatch] = useState(false);
  const [format, setFormat] = useState<"Theater" | "4K Blu-ray" | "35mm" | "Streaming" | "Home">("Home");
  const [episodeRange, setEpisodeRange] = useState("");
  const [note, setNote] = useState("");
  const restoredScrollRef = useRef(false);

  useEffect(() => {
    if (restoredScrollRef.current || diary.length === 0) return;
    const targetY = consumeScroll("/diary");
    restoredScrollRef.current = true;
    if (targetY !== null && targetY > 0) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToY(targetY);
        });
      });
    }
  }, [diary.length]);

  useEffect(() => {
    if (!composerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        setComposerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [composerOpen]);

  useEffect(() => {
    if (!composerOpen) return;
    if (!selectedMediaId) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [composerOpen, selectedMediaId]);

  const selectedItem = selectedMediaId ? getById(selectedMediaId) || null : null;

  const matchingTitles = useMemo(() => {
    const q = titleQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (!q) return true;
      return `${it.title} ${it.year} ${it.director} ${it.genres.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, titleQuery]);

  const grouped = useMemo(() => {
    const sorted = [...diary].sort((a, b) => b.watchedDate.localeCompare(a.watchedDate));
    const map = new Map<string, typeof sorted>();
    for (const entry of sorted) {
      const key = entry.watchedDate.slice(0, 7);
      const list = map.get(key) || [];
      list.push(entry);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [diary]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMediaId) return;
    addDiaryEntry({
      mediaId: selectedMediaId,
      watchedDate,
      rating,
      rewatch,
      format,
      episodeRange: episodeRange.trim() || undefined,
      note: note.trim() || "Watched.",
    });
    setSelectedMediaId("");
    setTitleQuery("");
    setNote("");
    setEpisodeRange("");
    setRewatch(false);
    setRating(null);
    setComposerOpen(false);
  };

  return (
    <div className="space-y-5 animate-fade-up sm:space-y-8">
      <div className="flex flex-row items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/45 pb-3 sm:items-end sm:gap-4 sm:pb-5">
        <h1 className="font-display text-[26px] font-extrabold leading-none text-[#bf574f] sm:text-5xl">
          Diary
        </h1>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setShareStoryOpen(true)}
            aria-label="Share Card"
            title="Share Card"
            className="inline-flex h-9 w-9 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#bf574f] hover:text-[#bf574f] sm:h-10 sm:w-auto sm:px-3.5"
          >
            <Share2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Share Card</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedMediaId("");
              setTitleQuery("");
              setComposerOpen(true);
            }}
            aria-label="Log Watch"
            title="Log Watch"
            className="ribbon-btn ribbon-btn-red ribbon-icon-mobile"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Log Watch</span>
          </button>
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="retro-card px-6 py-16 text-center">
          <p className="font-display text-2xl font-bold text-[#342821]">No diary entries yet</p>
        </div>
      ) : (
        <div className="space-y-6 sm:space-y-10">
          {grouped.map(([monthKey, entries]) => (
            <section key={monthKey} className="space-y-4">
              <div className="flex items-center gap-4">
                <h2 className="font-display text-2xl font-extrabold text-[#3f7d7e]">
                  {formatMonthHeading(monthKey)}
                </h2>
                <div className="retro-rule-line" />
                <span className="font-ticket text-xs font-semibold text-[#5c4b3f]">
                  {entries.length}
                </span>
              </div>

              <div className="space-y-3">
                {entries.map((entry) => {
                  const item = getById(entry.mediaId);
                  if (!item) return null;
                  const dt = new Date(`${entry.watchedDate}T12:00:00`);
                  return (
                    <div
                      key={entry.id}
                      onClick={() => {
                        saveScroll("/diary");
                        router.push(`/title/${item.slug}?from=diary`);
                      }}
                      className="retro-card group flex cursor-pointer flex-row items-center gap-2.5 p-2.5 transition-all hover:border-[#bf574f]/65 sm:gap-4 sm:p-4"
                    >
                      <div className="flex w-11 shrink-0 flex-col items-center justify-center bg-[#bf574f] px-1.5 py-2 text-center text-[#f6f0df] sm:w-20 sm:px-3">
                        <span className="font-ticket text-[9px] uppercase sm:text-[10px]">
                          {dt.toLocaleDateString("en-US", { month: "short" })}
                        </span>
                        <span className="font-display text-lg font-extrabold leading-none sm:text-2xl">
                          {String(dt.getDate()).padStart(2, "0")}
                        </span>
                      </div>

                      <Link
                        href={`/title/${item.slug}?from=diary`}
                        onClick={(e) => {
                          e.stopPropagation();
                          saveScroll("/diary");
                        }}
                        className="w-10 shrink-0 sm:w-12"
                      >
                        <CinemaPoster item={item} size="sm" showCatalogNo={false} />
                      </Link>

                      <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <Link
                            href={`/title/${item.slug}?from=diary`}
                            onClick={(e) => {
                              e.stopPropagation();
                              saveScroll("/diary");
                            }}
                            className="truncate font-display text-sm font-extrabold text-[#342821] hover:text-[#bf574f] sm:text-xl"
                          >
                            {item.title}
                          </Link>
                          <span className="hidden font-ticket text-xs text-[#7d6b5c] sm:inline">{item.year}</span>
                          {entry.episodeRange && (
                            <span className="bg-[#62a5a6] px-1.5 py-0.5 font-ticket text-[9px] font-bold text-[#f6f0df] sm:text-[10px]">
                              {entry.episodeRange}
                            </span>
                          )}
                          {entry.rewatch && (
                            <span className="inline-flex items-center gap-0.5 bg-[#342821] px-1.5 py-0.5 font-ticket text-[8px] font-bold uppercase text-[#eae1c9] sm:gap-1 sm:text-[9px]">
                              <RotateCcw className="h-2.5 w-2.5" /> Rewatch
                            </span>
                          )}
                        </div>
                        <p className="line-clamp-1 text-xs text-[#5c4b3f] sm:line-clamp-none sm:text-sm">{entry.note}</p>
                        <p className="truncate font-ticket text-[9px] text-[#7d6b5c] sm:text-[10px]">
                          {entry.format || "Watch"} · {item.director}
                        </p>
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3"
                      >
                        {entry.rating !== null && (
                          <span className="inline-flex items-center gap-1 bg-[#eae1c9] px-1.5 py-0.5 font-ticket text-[10px] font-bold text-[#bf574f] sm:px-2.5 sm:py-1 sm:text-xs">
                            <Star className="h-2.5 w-2.5 fill-[#bf574f] text-[#bf574f] sm:h-3 sm:w-3" />
                            {entry.rating}
                          </span>
                        )}
                        <div className="flex items-center gap-1 sm:gap-3">
                          <button
                            type="button"
                            onClick={() => setShareTarget({ entry, item })}
                            aria-label={`Share ticket for ${item.title}`}
                            title="Share ticket PNG"
                            className="p-1 text-[#7d6b5c] hover:text-[#3f7d7e]"
                          >
                            <Share2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteDiaryEntry(entry.id)}
                            aria-label="Delete entry"
                            className="p-1 text-[#9e8e7e] hover:text-[#bf574f]"
                          >
                            <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {composerOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#342821]/60 p-3 backdrop-blur-[2px] sm:p-4"
            onClick={() => setComposerOpen(false)}
          >
            <form
              onSubmit={handleSubmit}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[84dvh] w-full max-w-lg flex-col overflow-hidden border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-dashed border-[#5c4b3f]/45 bg-[#bf574f] px-4 py-3 text-[#f6f0df] sm:px-6 sm:py-4">
                <h2 className="font-display text-lg font-extrabold sm:text-2xl">Log a Watch</h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1 text-[#f6f0df] hover:text-[#342821]"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              {/* Search-style Title Picker */}
              <div className="space-y-2">
                <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                  Title
                </span>
                {selectedItem ? (
                  <div className="flex items-center gap-3 border border-[#3f7d7e]/50 bg-[#f6f0df] p-2">
                    <div className="h-14 w-10 shrink-0 overflow-hidden bg-[#342821]">
                      {selectedItem.posterUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolvePosterUrl(selectedItem.posterUrl)}
                          alt={selectedItem.title}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-sm font-bold text-[#342821]">
                        {selectedItem.title}
                      </div>
                      <div className="font-ticket text-[10px] uppercase text-[#7d6b5c]">
                        {selectedItem.type} · {selectedItem.year}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMediaId("");
                        setTitleQuery("");
                      }}
                      className="px-2.5 py-1 text-[11px] font-bold text-[#bf574f] hover:underline"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
                      <input
                        ref={searchInputRef}
                        value={titleQuery}
                        onChange={(e) => setTitleQuery(e.target.value)}
                        placeholder="Search your archive..."
                        className="h-10 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] pl-9 pr-8 text-sm text-[#342821] placeholder-[#7d6b5c] focus:border-[#3f7d7e] focus:outline-none"
                      />
                      {titleQuery && (
                        <button
                          type="button"
                          onClick={() => setTitleQuery("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7d6b5c] hover:text-[#bf574f]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="max-h-[210px] space-y-1.5 overflow-y-auto pr-0.5">
                      {matchingTitles.length === 0 ? (
                        <p className="py-5 text-center text-xs text-[#7d6b5c]">
                          No matching titles in your archive.
                        </p>
                      ) : (
                        <>
                          {matchingTitles.slice(0, 30).map((it) => {
                            const thumb = resolvePosterUrl(it.posterUrl);
                            return (
                              <div
                                key={it.id}
                                onClick={() => setSelectedMediaId(it.id)}
                                className="flex cursor-pointer items-center gap-3 border border-[#5c4b3f]/20 bg-[#f6f0df] p-2 transition-colors hover:border-[#3f7d7e]"
                              >
                                <div className="h-12 w-8 shrink-0 overflow-hidden bg-[#342821]">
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
                                    {it.type} · {it.year}
                                  </div>
                                </div>
                                <span className="ribbon-pill shrink-0 bg-[#3f7d7e] text-[#f6f0df]">
                                  Select
                                </span>
                              </div>
                            );
                          })}
                          {matchingTitles.length > 30 && (
                            <p className="py-2 text-center font-ticket text-[10px] text-[#7d6b5c]">
                              Showing first 30 of {matchingTitles.length} — type to narrow down
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="block font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Date</span>
                  <input
                    type="date"
                    value={watchedDate}
                    onChange={(e) => setWatchedDate(e.target.value)}
                    className="h-9 w-full border border-[#5c4b3f]/32 bg-[#f6f0df] px-2.5 font-ticket text-xs text-[#342821]"
                  />
                </label>
                <div className="space-y-1">
                  <span className="block font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Format</span>
                  <RetroSelect
                    value={format}
                    onChange={(v) =>
                      setFormat(v as "Theater" | "4K Blu-ray" | "35mm" | "Streaming" | "Home")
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

              <div className="space-y-1">
                <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Rating</span>
                <StarRating value={rating} onChange={setRating} />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#342821]">
                  <input
                    type="checkbox"
                    checked={rewatch}
                    onChange={(e) => setRewatch(e.target.checked)}
                    className="accent-[#bf574f]"
                  />
                  Rewatch
                </label>
                <input
                  value={episodeRange}
                  onChange={(e) => setEpisodeRange(e.target.value)}
                  placeholder="Episodes (optional)"
                  className="flex-1 border border-[#5c4b3f]/30 bg-[#f6f0df] px-2.5 py-1.5 text-xs text-[#342821]"
                />
              </div>

              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Your note..."
                className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-2.5 text-sm text-[#342821]"
              />

              <div className="flex justify-end gap-3 border-t border-dashed border-[#5c4b3f]/40 pt-4">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-[#5c4b3f]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedMediaId}
                  className="ribbon-btn ribbon-btn-red disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Save Entry
                </button>
              </div>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      <ShareTicketModal
        open={shareStoryOpen}
        onClose={() => setShareStoryOpen(false)}
      />

      <ShareTicketModal
        open={Boolean(shareTarget)}
        onClose={() => setShareTarget(null)}
        entry={shareTarget?.entry || null}
        item={shareTarget?.item || null}
      />
    </div>
  );
}
