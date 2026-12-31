"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Heart, Plus, Search, Star, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { saveLastArchiveUrl, saveScroll, saveSearchReturnUrl } from "@/lib/nav-state";

const QUICK_ROUTES = [
  { href: "/", label: "Home" },
  { href: "/discover", label: "Archive" },
  { href: "/lists", label: "Franchises" },
  { href: "/editors", label: "Editor's" },
  { href: "/diary", label: "Diary" },
  { href: "/my-lists", label: "My Lists" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/settings", label: "Settings" },
];

export function CommandPalette() {
  const router = useRouter();
  const { commandOpen, setCommandOpen, setAddModalOpen, items, lists, peopleIndex, isFavoriteArtist } = useArchive();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandOpen) {
      setQuery("");
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [commandOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!commandOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCommandOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [commandOpen, setCommandOpen]);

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
  }, [matchedItems, matchedPeople, matchedLists]);

  useEffect(() => {
    if (!commandOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        setCommandOpen(false);
        return;
      }
      if (allResults.length === 0) return;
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
  }, [commandOpen, setCommandOpen, allResults, activeIndex, router]);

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

  let rowCursor = 0;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-[#342821]/55 px-4 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+3.5rem)] backdrop-blur-[2px] sm:pt-[10vh] sm:pb-[10vh]"
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden border-2 border-[#342821] bg-[#f6f0df] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-dashed border-[#5c4b3f]/45 bg-[#eae1c9] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#bf574f]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, series, directors, genres, years..."
            className="w-full bg-transparent text-sm text-[#342821] placeholder-[#7d6b5c] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="p-1 text-[#5c4b3f] hover:text-[#bf574f]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-4">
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
            <div className="mb-3">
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
                    <span className="font-display text-sm font-bold text-[#342821]">{l.name}</span>
                    <span className="font-ticket text-[10px] text-[#7d6b5c]">{l.itemIds.length}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <div className="px-2 py-1 font-ticket text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7d6b5c]">
              Pages
            </div>
            <div className="flex flex-wrap gap-1.5 px-1 pt-1">
              {QUICK_ROUTES.map(({ href, label }) => (
                <button
                  key={href}
                  type="button"
                  onClick={() => go(href)}
                  className="ribbon-pill bg-[#62a5a6] text-[#f6f0df] hover:bg-[#3f7d7e]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
