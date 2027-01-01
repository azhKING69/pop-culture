"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Edit3, Plus, Search, Trash2, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { resolvePosterUrl } from "@/lib/poster-url";
import {
  consumeScroll,
  goUp,
  recordRouteVisit,
  registerBackHandler,
  saveScroll,
  scrollToY,
} from "@/lib/nav-state";
import { MediaCard } from "@/components/MediaCard";
import { ModalPortal } from "@/components/ModalPortal";

function ListsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { items, lists, getById, createList, updateList, deleteList, toggleItemInList } = useArchive();
  const listParam = searchParams.get("list");
  const [selectedListId, setSelectedListId] = useState<string | null>(listParam);
  const restoredScrollRef = useRef<string | null>(null);

  useEffect(() => {
    setSelectedListId(listParam);
    if (typeof window !== "undefined") {
      recordRouteVisit(window.location.pathname + window.location.search);
    }
  }, [listParam]);

  useEffect(() => {
    if (!selectedListId) return;
    return registerBackHandler(() => {
      setPickerOpen(false);
      setRemoveMode(false);
      setPickerQuery("");
      goUp(router, "/lists");
    });
  }, [selectedListId, router]);

  const scrollKey = selectedListId ? `/lists?list=${selectedListId}` : "/lists";

  useEffect(() => {
    if (lists.length === 0 || restoredScrollRef.current === scrollKey) return;
    const targetY = consumeScroll(scrollKey);
    restoredScrollRef.current = scrollKey;
    if (targetY !== null && targetY > 0) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToY(targetY);
        });
      });
    }
  }, [lists.length, scrollKey]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerFilter, setPickerFilter] = useState<"all" | "in" | "out">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  useEffect(() => {
    setSearchQuery("");
    setMobileSearchOpen(false);
  }, [selectedListId]);

  const [name, setName] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!createOpen && !editOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        setCreateOpen(false);
        setEditOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [createOpen, editOpen]);

  const activeList = selectedListId
    ? lists.find((l) => l.id === selectedListId) || null
    : null;

  const activeItemIdSet = useMemo(
    () => new Set(activeList ? activeList.itemIds : []),
    [activeList]
  );

  const pickerItems = useMemo(() => {
    if (!activeList) return [];
    const q = pickerQuery.trim().toLowerCase();
    return items.filter((it) => {
      const included = activeItemIdSet.has(it.id);
      if (pickerFilter === "in" && !included) return false;
      if (pickerFilter === "out" && included) return false;
      if (!q) return true;
      return `${it.title} ${it.year} ${it.director} ${it.genres.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeList, activeItemIdSet, items, pickerQuery, pickerFilter]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const created = createList(name, subtitle, description);
    setName("");
    setSubtitle("");
    setDescription("");
    setCreateOpen(false);
    router.push(`/lists?list=${encodeURIComponent(created.id)}`, { scroll: true });
  };

  const openEdit = () => {
    if (!activeList) return;
    setName(activeList.name);
    setSubtitle(activeList.subtitle);
    setDescription(activeList.description);
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeList || !name.trim()) return;
    updateList(activeList.id, {
      name: name.trim(),
      subtitle: subtitle.trim() || "Franchise",
      description: description.trim(),
    });
    setEditOpen(false);
  };

  if (activeList) {
    const listItems = activeList.itemIds
      .map((id) => getById(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
    const trimmedSearch = searchQuery.trim().toLowerCase();
    const visibleItems = trimmedSearch
      ? listItems.filter((it) =>
          `${it.title} ${it.originalTitle || ""} ${it.year} ${it.director} ${it.genres.join(" ")}`
            .toLowerCase()
            .includes(trimmedSearch)
        )
      : listItems;

    return (
      <div className="space-y-4 animate-fade-up sm:space-y-6">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setPickerOpen(false);
              setRemoveMode(false);
              setPickerQuery("");
              goUp(router, "/lists");
            }}
            aria-label="Back to Franchises"
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f] sm:h-auto sm:w-auto sm:justify-start"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">All Franchises</span>
          </button>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((o) => !o)}
              aria-label="Search titles"
              title="Search titles"
              className={`inline-flex h-8 w-8 items-center justify-center border text-xs font-bold transition-colors sm:hidden ${
                mobileSearchOpen || searchQuery
                  ? "border-[#3f7d7e] bg-[#3f7d7e] text-[#f6f0df]"
                  : "border-[#5c4b3f]/35 bg-[#f6f0df] text-[#342821]"
              }`}
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPickerOpen((o) => !o);
                setRemoveMode(false);
              }}
              aria-label={pickerOpen ? "Done Adding" : "Add"}
              title={pickerOpen ? "Done Adding" : "Add"}
              className="ribbon-btn ribbon-btn-teal max-sm:!h-8 max-sm:!w-8 max-sm:!p-0 max-sm:[clip-path:none]"
            >
              {pickerOpen ? <Check className="h-4 w-4 sm:hidden" /> : <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
              <span className="hidden sm:inline">{pickerOpen ? "Done Adding" : "Add"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRemoveMode((m) => !m);
                setPickerOpen(false);
              }}
              aria-label={removeMode ? "Done removing" : "Remove"}
              title={removeMode ? "Done removing" : "Remove"}
              className={`inline-flex h-8 w-8 items-center justify-center gap-1.5 border text-xs font-bold transition-colors sm:h-10 sm:w-auto sm:px-3.5 ${
                removeMode
                  ? "border-[#bf574f] bg-[#bf574f] text-[#f6f0df]"
                  : "border-[#5c4b3f]/35 bg-[#f6f0df] text-[#342821] hover:border-[#bf574f] hover:text-[#bf574f]"
              }`}
            >
              <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">{removeMode ? "Done" : "Remove"}</span>
            </button>
            <button
              type="button"
              onClick={openEdit}
              aria-label="Edit franchise"
              title="Edit"
              className="inline-flex h-8 w-8 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] hover:border-[#bf574f] sm:h-10 sm:w-auto sm:px-3.5"
            >
              <Edit3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Delete franchise "${activeList.name}"?`)) {
                  deleteList(activeList.id);
                  setSelectedListId(null);
                  router.replace("/lists", { scroll: false });
                }
              }}
              aria-label="Delete franchise"
              title="Delete"
              className="inline-flex h-8 w-8 items-center justify-center gap-1.5 border border-[#bf574f] text-xs font-bold text-[#bf574f] hover:bg-[#bf574f] hover:text-[#f6f0df] sm:h-10 sm:w-auto sm:px-3.5"
            >
              <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>
        </div>

        {/* Mobile: compact inline header (saves ~110px) */}
        <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-[#5c4b3f]/40 pb-2.5 sm:hidden">
          <h1 className="min-w-0 truncate font-display text-[24px] font-extrabold leading-tight text-[#bf574f]">
            {activeList.name}
          </h1>
          <span className="shrink-0 font-ticket text-[10px] font-bold uppercase tracking-[0.08em] text-[#3f7d7e]">
            {trimmedSearch
              ? `${visibleItems.length} / ${listItems.length}`
              : `${listItems.length} ${listItems.length === 1 ? "title" : "titles"}`}
          </span>
        </div>

        {(mobileSearchOpen || searchQuery) && (
          <div className="relative sm:hidden">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles..."
              className="h-9 w-full border border-[#5c4b3f]/32 bg-[#f6f0df] pl-9 pr-8 text-base text-[#342821] placeholder-[#7d6b5c] focus:border-[#bf574f] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7d6b5c] hover:text-[#bf574f]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Desktop: banner header with inline search on right */}
        <div className="retro-card hidden border-l-4 border-l-[#bf574f] p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="font-ticket text-xs font-bold uppercase tracking-[0.12em] text-[#3f7d7e]">
              {activeList.subtitle} ·{" "}
              {trimmedSearch
                ? `${visibleItems.length} of ${listItems.length} titles`
                : `${listItems.length} ${listItems.length === 1 ? "title" : "titles"}`}
            </p>
            <h1 className="mt-1 truncate font-display text-4xl font-extrabold text-[#bf574f]">
              {activeList.name}
            </h1>
            {activeList.description && (
              <p className="mt-2 max-w-2xl text-sm text-[#5c4b3f]">{activeList.description}</p>
            )}
          </div>
          <div className="relative w-64 shrink-0 md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles..."
              className="h-10 w-full border border-[#5c4b3f]/30 bg-[#eae1c9]/70 pl-9 pr-8 text-xs font-medium text-[#342821] placeholder-[#7d6b5c] focus:border-[#bf574f] focus:bg-[#f6f0df] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7d6b5c] hover:text-[#bf574f]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {pickerOpen && (
          <div className="retro-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
                <input
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search titles to add or remove..."
                  className="h-9 w-full border border-[#5c4b3f]/32 bg-[#eae1c9] pl-9 pr-8 text-sm text-[#342821] placeholder-[#7d6b5c] focus:border-[#bf574f] focus:outline-none"
                />
                {pickerQuery && (
                  <button
                    type="button"
                    onClick={() => setPickerQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7d6b5c]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {([
                  ["all", "All"],
                  ["in", `In Franchise (${listItems.length})`],
                  ["out", "Not Added"],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPickerFilter(key)}
                    className={`ribbon-pill ${
                      pickerFilter === key
                        ? "bg-[#342821] text-[#f6f0df]"
                        : "bg-[#eae1c9] text-[#5c4b3f] hover:bg-[#dcd0b2]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid max-h-[380px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {pickerItems.slice(0, 40).map((it) => {
                const included = activeItemIdSet.has(it.id);
                const thumb = resolvePosterUrl(it.posterUrl);
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => toggleItemInList(activeList.id, it.id)}
                    className={`flex items-center gap-3 border p-2 text-left transition-colors ${
                      included
                        ? "border-[#3f7d7e] bg-[#3f7d7e] text-[#f6f0df]"
                        : "border-[#5c4b3f]/20 bg-[#eae1c9] text-[#342821] hover:border-[#bf574f]"
                    }`}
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
                      <div className="truncate font-display text-xs font-bold">
                        {it.title}
                      </div>
                      <div className={`font-ticket text-[10px] ${included ? "text-[#f6f0df]/80" : "text-[#7d6b5c]"}`}>
                        {it.year} · {it.type}
                      </div>
                    </div>
                    <span className="shrink-0 pr-1">
                      {included ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Plus className="h-4 w-4 opacity-70" />
                      )}
                    </span>
                  </button>
                );
              })}
              {pickerItems.length > 40 && (
                <p className="col-span-full py-2 text-center font-ticket text-[10px] text-[#7d6b5c]">
                  Showing first 40 of {pickerItems.length} — type to narrow down
                </p>
              )}
              {pickerItems.length === 0 && (
                <p className="col-span-full py-6 text-center text-xs text-[#7d6b5c]">
                  No matching titles.
                </p>
              )}
            </div>
          </div>
        )}

        {listItems.length === 0 ? (
          <div className="retro-card px-6 py-16 text-center">
            <p className="font-display text-2xl font-bold text-[#342821]">This franchise is empty</p>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="ribbon-btn ribbon-btn-teal mt-4"
            >
              <Plus className="h-3.5 w-3.5" /> Add Titles
            </button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="retro-card px-6 py-14 text-center">
            <p className="font-display text-2xl font-bold text-[#342821]">
              No matching titles
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="ribbon-btn ribbon-btn-teal mt-4"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
            {visibleItems.map((it) => (
              <div key={it.id} onClickCapture={() => saveScroll(scrollKey)}>
                <MediaCard
                  item={it}
                  showStatus
                  href={`/title/${it.slug}?from=lists&list=${encodeURIComponent(activeList.id)}`}
                  onRemove={
                    removeMode
                      ? () => toggleItemInList(activeList.id, it.id)
                      : undefined
                  }
                  removeLabel={`Remove ${it.title} from ${activeList.name}`}
                />
              </div>
            ))}
          </div>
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
                className="max-h-[84dvh] w-full max-w-md space-y-4 overflow-y-auto border-2 border-[#342821] bg-[#eae1c9] p-5 shadow-2xl sm:p-6"
              >
              <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 pb-3">
                <h2 className="font-display text-2xl font-extrabold text-[#bf574f]">Edit Franchise</h2>
                <button type="button" onClick={() => setEditOpen(false)}>
                  <X className="h-5 w-5 text-[#5c4b3f]" />
                </button>
              </div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Franchise Name *"
                className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm text-[#342821]"
              />
              <input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Subtitle"
                className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm text-[#342821]"
              />
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description..."
                className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-2.5 text-sm text-[#342821]"
              />
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 text-xs font-bold text-[#5c4b3f]">
                  Cancel
                </button>
                <button type="submit" className="ribbon-btn ribbon-btn-red">
                  Save Franchise
                </button>
              </div>
            </form>
          </div>
          </ModalPortal>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-up sm:space-y-8">
      <div className="flex flex-row items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/45 pb-3 sm:items-end sm:gap-4 sm:pb-5">
        <h1 className="font-display text-[26px] font-extrabold leading-none text-[#bf574f] sm:text-5xl">
          Franchises
        </h1>
        <button
          type="button"
          onClick={() => {
            setName("");
            setSubtitle("");
            setDescription("");
            setCreateOpen(true);
          }}
          aria-label="New Franchise"
          title="New Franchise"
          className="ribbon-btn ribbon-btn-red ribbon-icon-mobile shrink-0"
        >
          <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          <span className="hidden sm:inline">New Franchise</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
        {[...lists]
          .sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
          )
          .map((list) => {
          const allEntries = list.itemIds
            .map((id) => getById(id))
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
            .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
          const preview = allEntries.slice(0, 3);
          const remaining = Math.max(0, allEntries.length - 3);

          const stackStyles = [
            "left-0 top-0 z-30 w-[62%] shadow-[0_12px_24px_-8px_rgba(42,30,22,0.5)] group-hover:-translate-y-0.5",
            "left-[19%] top-3.5 z-20 w-[62%] shadow-[0_10px_20px_-8px_rgba(42,30,22,0.42)] group-hover:translate-x-0.5",
            "left-[38%] top-7 z-10 w-[62%] shadow-[0_8px_16px_-8px_rgba(42,30,22,0.36)] group-hover:translate-x-1",
          ];

          return (
            <button
              key={list.id}
              type="button"
              onClick={() => {
                saveScroll("/lists");
                router.push(`/lists?list=${encodeURIComponent(list.id)}`, { scroll: true });
              }}
              className="group flex h-full flex-col text-left"
            >
              <div className="ribbon-pill max-w-full self-start bg-[#bf574f] text-xs font-bold text-[#f6f0df]">
                <span className="truncate">{list.name}</span>
              </div>

              <div className="retro-card mt-1.5 flex w-full flex-1 flex-col p-2.5 transition-all duration-200 group-hover:-translate-y-1 group-hover:border-[#bf574f]/65 sm:mt-2 sm:p-3.5">
                {/* Cascading 3-card stacked poster deck (latest on top) */}
                <div className="relative aspect-[1/1.06] w-full">
                  {preview.length > 0 ? (
                    preview.map((it, idx) => {
                      const imgSrc = resolvePosterUrl(it.posterUrl);
                      return (
                        <div
                          key={it.id}
                          className={`absolute aspect-[2/3] overflow-hidden border-[4px] border-[#f6f0df] bg-[#342821] transition-transform duration-200 ${stackStyles[idx]}`}
                        >
                          {imgSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imgSrc}
                              alt={it.title}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover object-center"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-2 text-center font-display text-[10px] font-bold text-[#eae1c9]">
                              {it.title}
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex h-full items-center justify-center bg-[#eae1c9] px-3 text-center font-ticket text-[11px] text-[#7d6b5c]">
                      Empty franchise
                    </div>
                  )}
                </div>

                {/* Meta & Top 3 Titles */}
                <div className="mt-3 flex flex-1 flex-col border-t border-dashed border-[#5c4b3f]/25 pt-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="truncate text-[#3f7d7e]">
                      {list.subtitle || "Franchise"}
                    </span>
                    <span className="shrink-0 font-ticket text-[10px] text-[#7d6b5c]">
                      {allEntries.length} {allEntries.length === 1 ? "title" : "titles"}
                    </span>
                  </div>

                  {preview.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-[#342821]">
                      {preview.map((it, idx) => (
                        <li key={it.id} className="flex items-baseline gap-1.5">
                          <span className="shrink-0 font-ticket text-[9px] text-[#9e8e7e]">
                            {idx + 1}.
                          </span>
                          <span className="truncate font-medium">{it.title}</span>
                        </li>
                      ))}
                      {remaining > 0 && (
                        <li className="pt-0.5 font-ticket text-[10px] text-[#7d6b5c]">
                          +{remaining} more
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {createOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-[#342821]/60 p-3 backdrop-blur-[2px] sm:p-4"
            onClick={() => setCreateOpen(false)}
          >
            <form
              onSubmit={handleCreate}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[84dvh] w-full max-w-md space-y-4 overflow-y-auto border-2 border-[#342821] bg-[#eae1c9] p-5 shadow-2xl sm:p-6"
            >
            <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/40 pb-3">
              <h2 className="font-display text-2xl font-extrabold text-[#bf574f]">New Franchise</h2>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-5 w-5 text-[#5c4b3f]" />
              </button>
            </div>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="List Name *"
              className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm text-[#342821]"
            />
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Subtitle"
              className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm text-[#342821]"
            />
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description..."
              className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-2.5 text-sm text-[#342821]"
            />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-bold text-[#5c4b3f]">
                Cancel
              </button>
              <button type="submit" className="ribbon-btn ribbon-btn-red">
                Create Franchise
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function ListsPage() {
  return (
    <Suspense fallback={null}>
      <ListsContent />
    </Suspense>
  );
}
