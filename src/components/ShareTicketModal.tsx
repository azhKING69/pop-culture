"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  Copy,
  Download,
  Edit3,
  Loader2,
  Search,
  Share,
  Sparkles,
  X,
} from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { DiaryEntry, MediaItem } from "@/types/media";
import { resolvePosterUrl } from "@/lib/poster-url";
import { renderDiaryEntryTicket, renderRecapStoryCard } from "@/lib/share-cards";
import { ModalPortal } from "@/components/ModalPortal";

const HANDLE_STORAGE_KEY = "popculture_share_handle_v1";
const CUSTOM_IDS_STORAGE_KEY = "popculture_share_custom_top4_v1";
const CUSTOM_HEADING_STORAGE_KEY = "popculture_share_custom_heading_v1";

interface ShareTicketModalProps {
  open: boolean;
  onClose: () => void;
  /** Pass an entry + item for a single-entry ticket, or omit both for a Top 4 Story recap */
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const swapInputRef = useRef<HTMLInputElement>(null);
  const renderSeqRef = useRef(0);

  const attachCanvas = useCallback((node: HTMLCanvasElement | null) => {
    canvasRef.current = node;
    setCanvasEl(node);
  }, []);

  const isSingle = Boolean(entry && item);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const d of diary) {
      if (d.watchedDate?.length >= 4) set.add(d.watchedDate.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [diary]);

  const [handle, setHandle] = useState("");
  const [customHeading, setCustomHeading] = useState("");
  const [recapSource, setRecapSource] = useState<"diary" | "favorites" | "custom">("diary");
  const [recapYear, setRecapYear] = useState<string>("all");
  const [customIds, setCustomIds] = useState<string[]>([]);
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [swapQuery, setSwapQuery] = useState("");
  const [rendering, setRendering] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mobileEditOpen, setMobileEditOpen] = useState(false);

  // Load saved preferences on open
  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setEditingSlot(null);
    setSwapQuery("");
    setMobileEditOpen(false);
    try {
      const savedHandle = window.localStorage.getItem(HANDLE_STORAGE_KEY);
      if (savedHandle !== null) setHandle(savedHandle);
      const savedHeading = window.localStorage.getItem(CUSTOM_HEADING_STORAGE_KEY);
      if (savedHeading !== null) setCustomHeading(savedHeading);
      const rawIds = window.localStorage.getItem(CUSTOM_IDS_STORAGE_KEY);
      if (rawIds) {
        const parsed = JSON.parse(rawIds);
        if (Array.isArray(parsed)) {
          setCustomIds(parsed.filter((x): x is string => typeof x === "string").slice(0, 4));
        }
      }
    } catch {
      // ignore
    }
    if (!isSingle) {
      setRecapYear(availableYears[0] || "all");
      setRecapSource(diary.length >= 2 ? "diary" : "favorites");
    }
  }, [open, isSingle, availableYears, diary.length]);

  useEffect(() => {
    if (editingSlot !== null) {
      window.setTimeout(() => swapInputRef.current?.focus(), 30);
    }
  }, [editingSlot]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (editingSlot !== null) {
          setEditingSlot(null);
          setSwapQuery("");
        } else if (mobileEditOpen) {
          setMobileEditOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose, editingSlot, mobileEditOpen]);

  const saveHandle = (val: string) => {
    setHandle(val);
    try {
      window.localStorage.setItem(HANDLE_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const saveCustomHeading = (val: string) => {
    setCustomHeading(val);
    try {
      window.localStorage.setItem(CUSTOM_HEADING_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const persistCustomIds = (ids: string[]) => {
    const clean = ids.slice(0, 4);
    setCustomIds(clean);
    try {
      window.localStorage.setItem(CUSTOM_IDS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
  };

  // Auto-computed Diary & Favorites lists
  const autoDiaryData = useMemo(() => {
    const ratingsById = new Map<string, number | null>();
    const filteredDiary =
      recapYear === "all"
        ? diary
        : diary.filter((d) => d.watchedDate.startsWith(recapYear));

    const rewatchCount = filteredDiary.filter((d) => d.rewatch).length;
    let movieCount = 0;
    let seriesCount = 0;
    const bestByMedia = new Map<string, { item: MediaItem; score: number; rating: number | null; date: string }>();

    for (const d of filteredDiary) {
      const media = getById(d.mediaId);
      if (!media) continue;
      if (media.type === "series") seriesCount += 1;
      else movieCount += 1;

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

    const statParts: string[] = [];
    if (movieCount > 0) {
      statParts.push(`${movieCount} ${movieCount === 1 ? "MOVIE" : "MOVIES"}`);
    }
    if (seriesCount > 0) {
      statParts.push(`${seriesCount} ${seriesCount === 1 ? "SERIES" : "SERIES"}`);
    }
    if (statParts.length === 0) {
      statParts.push("0 MOVIES");
    }
    if (rewatchCount > 0) {
      statParts.push(`${rewatchCount} ${rewatchCount === 1 ? "REWATCH" : "REWATCHES"}`);
    }

    return {
      defaultHeading: recapYear === "all" ? "MY TOP FOUR" : `${recapYear} IN FILM`,
      subLabel: "SCREENING DIARY RECAP",
      statLine: statParts.join(" · "),
      items: top,
      ratingsById,
    };
  }, [recapYear, diary, items, getById]);

  const autoFavoritesData = useMemo(() => {
    const ratingsById = new Map<string, number | null>();
    const favs = items
      .filter((it) => it.favorite)
      .sort((a, b) => (b.userRating || b.communityRating) - (a.userRating || a.communityRating));
    const pool =
      favs.length > 0
        ? favs
        : [...items].sort((a, b) => b.communityRating - a.communityRating);
    for (const it of pool) ratingsById.set(it.id, it.userRating);
    return {
      defaultHeading: "MY TOP FOUR",
      subLabel: favs.length > 0 ? "FAVORITE PICKS" : "TOP ARCHIVE PICKS",
      statLine: `${favs.length > 0 ? favs.length : items.length} TITLES CURATED`,
      items: pool.slice(0, 4),
      ratingsById,
    };
  }, [items]);

  // Active Story card payload
  const recapData = useMemo(() => {
    let base = autoDiaryData;
    if (recapSource === "favorites") {
      base = autoFavoritesData;
    } else if (recapSource === "custom") {
      const resolved = customIds
        .map((id) => getById(id))
        .filter((x): x is MediaItem => Boolean(x));
      const filled =
        resolved.length >= 4
          ? resolved.slice(0, 4)
          : [
              ...resolved,
              ...autoFavoritesData.items.filter((x) => !resolved.some((r) => r.id === x.id)),
            ].slice(0, 4);
      const ratingsById = new Map<string, number | null>();
      for (const it of filled) ratingsById.set(it.id, it.userRating);
      base = {
        defaultHeading: "MY TOP FOUR",
        subLabel: "PERSONAL SELECTION",
        statLine: `${filled.length} PICKS CURATED`,
        items: filled,
        ratingsById,
      };
    }

    const finalHeading = customHeading.trim() || base.defaultHeading;
    return {
      heading: finalHeading,
      subLabel: base.subLabel,
      statLine: base.statLine,
      items: base.items,
      ratingsById: base.ratingsById,
    };
  }, [recapSource, autoDiaryData, autoFavoritesData, customIds, getById, customHeading]);

  const ensureCustomFromCurrent = (): string[] => {
    if (recapSource === "custom" && customIds.length === 4) return [...customIds];
    const seed = recapData.items.map((it) => it.id).slice(0, 4);
    persistCustomIds(seed);
    setRecapSource("custom");
    return seed;
  };

  const handleSelectSource = (src: "diary" | "favorites" | "custom") => {
    setEditingSlot(null);
    setSwapQuery("");
    if (src === "custom" && customIds.length === 0) {
      persistCustomIds(recapData.items.map((it) => it.id).slice(0, 4));
    }
    setRecapSource(src);
  };

  const moveSlot = (index: number, delta: -1 | 1) => {
    const next = ensureCustomFromCurrent();
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    persistCustomIds(next);
  };

  const replaceSlot = (index: number, newId: string) => {
    const next = ensureCustomFromCurrent();
    const existingIdx = next.indexOf(newId);
    if (existingIdx !== -1 && existingIdx !== index) {
      [next[index], next[existingIdx]] = [next[existingIdx], next[index]];
    } else {
      next[index] = newId;
    }
    persistCustomIds(next);
    setEditingSlot(null);
    setSwapQuery("");
  };

  const swapResults = useMemo(() => {
    if (editingSlot === null) return [];
    const q = swapQuery.trim().toLowerCase();
    return items
      .filter((it) => {
        if (!q) return Boolean(it.posterUrl);
        return `${it.title} ${it.director} ${it.year}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.communityRating - a.communityRating)
      .slice(0, 12);
  }, [editingSlot, swapQuery, items]);

  // Re-render canvas offscreen with a sequence token so fast edits or initial localStorage hydration
  // can never overlap two async draws (e.g. "pop-culture" + "@handle") on the same canvas.
  // Depends on `canvasEl` so mounting inside <ModalPortal> always triggers an immediate draw.
  useEffect(() => {
    if (!open || !canvasEl) return;
    const seq = ++renderSeqRef.current;
    setRendering(true);

    const run = async () => {
      const offscreen = document.createElement("canvas");
      if (isSingle && entry && item) {
        await renderDiaryEntryTicket(offscreen, entry, item, handle);
      } else {
        await renderRecapStoryCard(offscreen, {
          ...recapData,
          handle,
        });
      }
      if (seq !== renderSeqRef.current) return;
      canvasEl.width = offscreen.width;
      canvasEl.height = offscreen.height;
      const ctx = canvasEl.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        ctx.drawImage(offscreen, 0, 0);
      }
    };

    run()
      .catch(() => {})
      .finally(() => {
        if (seq === renderSeqRef.current) setRendering(false);
      });
  }, [open, canvasEl, isSingle, entry, item, handle, recapData]);

  if (!open) return null;

  const downloadFilename =
    isSingle && item
      ? `pop-culture-${item.slug}.png`
      : `pop-culture-${recapSource === "favorites" ? "top4" : recapSource === "custom" ? "custom" : recapYear}-story.png`;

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

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) throw new Error("no blob");
      const file = new File([blob], downloadFilename, { type: "image/png" });
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({ files: [file] });
        return;
      }
      await handleCopy();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      await handleCopy();
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-[#241b16]/70 p-2.5 backdrop-blur-[3px] sm:p-4"
        onClick={onClose}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Card"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-[820px] flex-col overflow-hidden border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 bg-[#f6f0df] px-4 py-2.5 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[#bf574f] sm:h-4 sm:w-4" />
            <span className="font-brand text-[11px] font-black uppercase tracking-[0.08em] text-[#342821] sm:text-xs">
              {isSingle ? "Share Screening Ticket" : "Share Story Card"}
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

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pt-3 sm:grid sm:grid-cols-[1fr_280px] sm:gap-6 sm:p-6">
          {/* Live PNG Canvas Preview */}
          <div className="relative flex shrink-0 items-center justify-center bg-[#dfd4b7] p-2 sm:p-4">
            <canvas
              ref={attachCanvas}
              className={`${
                mobileEditOpen ? "max-h-[34vh]" : "max-h-[62vh]"
              } w-auto max-w-full shadow-[0_14px_28px_-12px_rgba(36,27,22,0.45)] sm:max-h-[66vh] sm:shadow-[0_18px_36px_-14px_rgba(36,27,22,0.45)] ${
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
          <div className="flex min-h-0 shrink-0 flex-col justify-between gap-3 sm:gap-0 sm:space-y-4">
            <div className={`${mobileEditOpen ? "block" : "hidden"} space-y-3 sm:block sm:space-y-4`}>
              {!isSingle && (
                <>
                  {/* Source Tabs: Diary · Favorites · Custom */}
                  <div className="space-y-1.5">
                    <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
                      Source
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {([
                        ["diary", "Diary"],
                        ["favorites", "Favorites"],
                        ["custom", "Custom"],
                      ] as const).map(([src, label]) => (
                        <button
                          key={src}
                          type="button"
                          onClick={() => handleSelectSource(src)}
                          className={`py-2 text-xs font-bold transition-colors ${
                            recapSource === src
                              ? "bg-[#342821] text-[#eae1c9]"
                              : "border border-[#5c4b3f]/30 bg-[#f6f0df] text-[#342821] hover:border-[#bf574f]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Year Selector (only in Diary mode) */}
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

                  {/* 4-Slot Editor (works in any mode; auto-switches to Custom on change) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
                        Slots
                      </span>
                      {editingSlot !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSlot(null);
                            setSwapQuery("");
                          }}
                          className="font-ticket text-[10px] font-bold text-[#bf574f] hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                    </div>

                    {editingSlot === null ? (
                      <div className="space-y-1 sm:space-y-1.5">
                        {recapData.items.map((it, idx) => {
                          const thumb = resolvePosterUrl(it.posterUrl);
                          return (
                            <div
                              key={`${it.id}-${idx}`}
                              className="flex items-center gap-1.5 border border-[#5c4b3f]/25 bg-[#f6f0df] p-1 sm:gap-2 sm:p-1.5"
                            >
                              <span className="w-4 shrink-0 text-center font-ticket text-[10px] font-bold text-[#9e8e7e]">
                                {idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSlot(idx);
                                  setSwapQuery("");
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-[#bf574f]"
                              >
                                <div className="h-7 w-5 shrink-0 overflow-hidden bg-[#342821] sm:h-9 sm:w-6">
                                  {thumb && (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumb}
                                      alt={it.title}
                                      className="h-full w-full object-cover"
                                    />
                                  )}
                                </div>
                                <span className="truncate text-xs font-bold text-[#342821]">
                                  {it.title}
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveSlot(idx, -1)}
                                  aria-label="Move up"
                                  className="p-1 text-[#7d6b5c] hover:text-[#342821] disabled:opacity-25"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === recapData.items.length - 1}
                                  onClick={() => moveSlot(idx, 1)}
                                  aria-label="Move down"
                                  className="p-1 text-[#7d6b5c] hover:text-[#342821] disabled:opacity-25"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSlot(idx);
                                    setSwapQuery("");
                                  }}
                                  aria-label={`Swap slot ${idx + 1}`}
                                  title="Swap title"
                                  className="p-1 text-[#3f7d7e] hover:text-[#bf574f]"
                                >
                                  <ArrowLeftRight className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7d6b5c]" />
                          <input
                            ref={swapInputRef}
                            value={swapQuery}
                            onChange={(e) => setSwapQuery(e.target.value)}
                            placeholder={`Pick slot ${editingSlot + 1}...`}
                            className="h-8 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] pl-8 pr-2 text-xs text-[#342821] placeholder-[#9e8e7e] focus:border-[#bf574f] focus:outline-none"
                          />
                        </div>
                        <div className="max-h-[168px] space-y-1 overflow-y-auto pr-0.5">
                          {swapResults.map((cand) => {
                            const thumb = resolvePosterUrl(cand.posterUrl);
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => replaceSlot(editingSlot, cand.id)}
                                className="flex w-full items-center gap-2 border border-[#5c4b3f]/20 bg-[#f6f0df] p-1.5 text-left hover:border-[#bf574f]"
                              >
                                <div className="h-8 w-5 shrink-0 overflow-hidden bg-[#342821]">
                                  {thumb && (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumb}
                                      alt={cand.title}
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                    />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[11px] font-bold text-[#342821]">
                                    {cand.title}
                                  </div>
                                  <div className="font-ticket text-[9px] text-[#7d6b5c]">
                                    {cand.year} · {cand.type}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                          {swapResults.length === 0 && (
                            <p className="py-3 text-center text-[11px] text-[#7d6b5c]">
                              No matching titles.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Editable Heading & Handle (side-by-side on mobile, stacked on desktop) */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-1 sm:gap-4">
                    <label className="block space-y-1 sm:space-y-1.5">
                      <span className="font-ticket text-[9px] font-bold uppercase tracking-[0.08em] text-[#5c4b3f] sm:text-[10px] sm:tracking-[0.1em]">
                        Heading
                      </span>
                      <input
                        value={customHeading}
                        onChange={(e) => saveCustomHeading(e.target.value)}
                        placeholder={
                          recapSource === "diary" && recapYear !== "all"
                            ? `${recapYear} IN FILM`
                            : "MY TOP FOUR"
                        }
                        className="h-8 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] px-2 font-ticket text-[11px] text-[#342821] placeholder-[#9e8e7e] focus:border-[#bf574f] focus:outline-none sm:h-9 sm:px-3 sm:text-xs"
                      />
                    </label>

                    <label className="block space-y-1 sm:space-y-1.5">
                      <span className="font-ticket text-[9px] font-bold uppercase tracking-[0.08em] text-[#5c4b3f] sm:text-[10px] sm:tracking-[0.1em]">
                        Handle
                      </span>
                      <input
                        value={handle}
                        onChange={(e) => saveHandle(e.target.value)}
                        placeholder="@yourhandle"
                        className="h-8 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] px-2 font-ticket text-[11px] text-[#342821] placeholder-[#9e8e7e] focus:border-[#bf574f] focus:outline-none sm:h-9 sm:px-3 sm:text-xs"
                      />
                    </label>
                  </div>
                </>
              )}

              {isSingle && (
                <label className="block space-y-1 sm:space-y-1.5">
                  <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
                    Your Handle (Optional)
                  </span>
                  <input
                    value={handle}
                    onChange={(e) => saveHandle(e.target.value)}
                    placeholder="@yourhandle"
                    className="h-9 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] px-3 font-ticket text-xs text-[#342821] placeholder-[#9e8e7e] focus:border-[#bf574f] focus:outline-none"
                  />
                </label>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-dashed border-[#5c4b3f]/35 pt-3 pb-4 sm:block sm:space-y-2 sm:pt-4 sm:pb-0">
              <button
                type="button"
                onClick={handleDownload}
                className="ribbon-btn ribbon-btn-red flex-1 justify-center sm:w-full"
              >
                <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Download
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                className="flex h-9 flex-1 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#3f7d7e] hover:text-[#3f7d7e] sm:hidden"
              >
                <Share className="h-3.5 w-3.5" /> Share
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="hidden h-10 w-full items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#3f7d7e] hover:text-[#3f7d7e] sm:flex"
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
              <button
                type="button"
                onClick={() => setMobileEditOpen((v) => !v)}
                aria-label={mobileEditOpen ? "Hide edit options" : "Edit card"}
                aria-expanded={mobileEditOpen}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center border transition-colors sm:hidden ${
                  mobileEditOpen
                    ? "border-[#342821] bg-[#342821] text-[#eae1c9]"
                    : "border-[#5c4b3f]/35 bg-[#f6f0df] text-[#342821] hover:border-[#bf574f] hover:text-[#bf574f]"
                }`}
              >
                <Edit3 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
