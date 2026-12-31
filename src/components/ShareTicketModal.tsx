"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Loader2, Sparkles, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { DiaryEntry, MediaItem } from "@/types/media";
import { renderDiaryEntryTicket, renderRecapStoryCard } from "@/lib/share-cards";

const HANDLE_STORAGE_KEY = "popculture_share_handle_v1";

interface ShareTicketModalProps {
  open: boolean;
  onClose: () => void;
  /** Pass an entry + item for a 4:5 single-entry ticket, or omit both for a 9:16 Top 4 Story recap */
  entry?: DiaryEntry | null;
  item?: MediaItem | null;
}

export function ShareTicketModal({
  open,
  onClose,
  entry,
  item,
}: ShareTicketModalProps) {
  const { items, diary, getById, notify } = useArchive();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const isSingle = Boolean(entry && item);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const d of diary) {
      if (d.watchedDate?.length >= 4) set.add(d.watchedDate.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [diary]);

  const [handle, setHandle] = useState("");
  const [recapSource, setRecapSource] = useState<"diary" | "favorites">("diary");
  const [recapYear, setRecapYear] = useState<string>("all");
  const [rendering, setRendering] = useState(false);
  const [copied, setCopied] = useState(false);

  // Load saved handle on open
  useEffect(() => {
    if (!open) return;
    setCopied(false);
    try {
      const saved = window.localStorage.getItem(HANDLE_STORAGE_KEY);
      if (saved !== null) setHandle(saved);
    } catch {
      // ignore
    }
    if (!isSingle) {
      setRecapYear(availableYears[0] || "all");
      setRecapSource(diary.length >= 2 ? "diary" : "favorites");
    }
  }, [open, isSingle, availableYears, diary.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const saveHandle = (val: string) => {
    setHandle(val);
    try {
      window.localStorage.setItem(HANDLE_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  // Compute Top 4 items + stats for 9:16 Story card
  const recapData = useMemo(() => {
    const ratingsById = new Map<string, number | null>();

    if (recapSource === "favorites") {
      const favs = items
        .filter((it) => it.favorite)
        .sort((a, b) => (b.userRating || b.communityRating) - (a.userRating || a.communityRating));
      const pool = favs.length > 0 ? favs : [...items].sort((a, b) => b.communityRating - a.communityRating);
      for (const it of pool) ratingsById.set(it.id, it.userRating);
      return {
        heading: "MY TOP FOUR",
        subLabel: favs.length > 0 ? "FAVORITE PICKS" : "TOP ARCHIVE PICKS",
        statLine: `${favs.length > 0 ? favs.length : items.length} TITLES CURATED`,
        items: pool.slice(0, 4),
        ratingsById,
      };
    }

    const filteredDiary =
      recapYear === "all"
        ? diary
        : diary.filter((d) => d.watchedDate.startsWith(recapYear));

    const rewatchCount = filteredDiary.filter((d) => d.rewatch).length;
    const bestByMedia = new Map<string, { item: MediaItem; score: number; rating: number | null; date: string }>();

    for (const d of filteredDiary) {
      const media = getById(d.mediaId);
      if (!media) continue;
      const r = d.rating ?? media.userRating;
      const score = (r ?? 0) * 10 + media.communityRating;
      const prev = bestByMedia.get(media.id);
      if (!prev || score > prev.score) {
        bestByMedia.set(media.id, { item: media, score, rating: r, date: d.watchedDate });
      }
      if (r && r > 0) ratingsById.set(media.id, r);
    }

    let top = Array.from(bestByMedia.values())
      .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
      .map((x) => x.item)
      .slice(0, 4);

    if (top.length < 4) {
      const used = new Set(top.map((i) => i.id));
      const fill = items
        .filter((it) => !used.has(it.id) && it.posterUrl)
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.communityRating - a.communityRating);
      top = [...top, ...fill.slice(0, 4 - top.length)];
    }

    const label = recapYear === "all" ? "MY TOP FOUR" : `${recapYear} IN FILM`;
    const statParts = [`${filteredDiary.length} LOGGED`];
    if (rewatchCount > 0) statParts.push(`${rewatchCount} ${rewatchCount === 1 ? "REWATCH" : "REWATCHES"}`);

    return {
      heading: label,
      subLabel: "SCREENING DIARY RECAP",
      statLine: statParts.join(" · "),
      items: top,
      ratingsById,
    };
  }, [recapSource, recapYear, diary, items, getById]);

  // Re-render canvas whenever preview inputs change
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);

    const run = async () => {
      if (!canvasRef.current) return;
      if (isSingle && entry && item) {
        await renderDiaryEntryTicket(canvasRef.current, entry, item, handle);
      } else {
        await renderRecapStoryCard(canvasRef.current, {
          ...recapData,
          handle,
        });
      }
    };

    run()
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, isSingle, entry, item, handle, recapData]);

  if (!open) return null;

  const downloadFilename = isSingle && item
    ? `pop-culture-${item.slug}.png`
    : `pop-culture-${recapSource === "favorites" ? "top4" : recapYear}-story.png`;

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      notify("PNG downloaded", "emerald");
    } catch {
      notify("Could not export image", "crimson");
    }
  };

  const handleCopy = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      handleDownload();
      return;
    }
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) throw new Error("no blob");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      notify("Copied image to clipboard", "emerald");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      handleDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#241b16]/70 p-4 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Card"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-[780px] flex-col overflow-hidden border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 bg-[#f6f0df] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#bf574f]" />
            <span className="font-brand text-xs font-black uppercase tracking-[0.08em] text-[#342821]">
              {isSingle ? "Share Screening Ticket (4:5)" : "Share Story Card (9:16)"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 text-[#5c4b3f] hover:text-[#bf574f]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto p-5 sm:grid-cols-[1fr_240px] sm:p-6">
          {/* Live PNG Canvas Preview */}
          <div className="relative flex items-center justify-center bg-[#dfd4b7] p-4">
            <canvas
              ref={canvasRef}
              className={`max-h-[62vh] w-auto max-w-full shadow-[0_18px_36px_-14px_rgba(36,27,22,0.45)] ${
                isSingle ? "aspect-[4/5]" : "aspect-[9/16]"
              }`}
            />
            {rendering && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#eae1c9]/55">
                <Loader2 className="h-6 w-6 animate-spin text-[#bf574f]" />
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              {!isSingle && (
                <>
                  <div className="space-y-1.5">
                    <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
                      Source
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["diary", "favorites"] as const).map((src) => (
                        <button
                          key={src}
                          type="button"
                          onClick={() => setRecapSource(src)}
                          className={`py-2 text-xs font-bold transition-colors ${
                            recapSource === src
                              ? "bg-[#342821] text-[#eae1c9]"
                              : "border border-[#5c4b3f]/30 bg-[#f6f0df] text-[#342821] hover:border-[#bf574f]"
                          }`}
                        >
                          {src === "diary" ? "Diary Top 4" : "Favorites"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {recapSource === "diary" && availableYears.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
                        Year
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRecapYear("all")}
                          className={`px-2.5 py-1.5 font-ticket text-[11px] font-bold ${
                            recapYear === "all"
                              ? "bg-[#3f7d7e] text-[#f6f0df]"
                              : "border border-[#5c4b3f]/30 bg-[#f6f0df] text-[#342821]"
                          }`}
                        >
                          All
                        </button>
                        {availableYears.map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setRecapYear(yr)}
                            className={`px-2.5 py-1.5 font-ticket text-[11px] font-bold ${
                              recapYear === yr
                                ? "bg-[#3f7d7e] text-[#f6f0df]"
                                : "border border-[#5c4b3f]/30 bg-[#f6f0df] text-[#342821]"
                            }`}
                          >
                            {yr}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <label className="block space-y-1.5">
                <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
                  Your Handle (Optional)
                </span>
                <input
                  value={handle}
                  onChange={(e) => saveHandle(e.target.value)}
                  placeholder="@zizzyesque"
                  className="h-9 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] px-3 font-ticket text-xs text-[#342821] placeholder-[#9e8e7e] focus:border-[#bf574f] focus:outline-none"
                />
              </label>

              <p className="text-xs leading-relaxed text-[#5c4b3f]">
                {isSingle
                  ? "Crisp 1080×1350 PNG — ready for Instagram posts, Stories, or X."
                  : "Crisp 1080×1920 Story PNG — sized natively for Instagram Stories."}
              </p>
            </div>

            <div className="space-y-2 border-t border-dashed border-[#5c4b3f]/35 pt-4">
              <button
                type="button"
                onClick={handleDownload}
                className="ribbon-btn ribbon-btn-red w-full justify-center"
              >
                <Download className="h-4 w-4" /> Download PNG
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-10 w-full items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#3f7d7e] hover:text-[#3f7d7e]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#3f7d7e]" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Image
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
