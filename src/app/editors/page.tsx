"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Heart, Search, Sparkles, X } from "lucide-react";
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

function EditorsListsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { editorLists, getById } = useArchive();
  const listParam = searchParams.get("list");
  const [selectedListId, setSelectedListId] = useState<string | null>(listParam);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const restoredScrollRef = useRef<string | null>(null);

  useEffect(() => {
    setSelectedListId(listParam);
    setSearchQuery("");
    setMobileSearchOpen(false);
    if (typeof window !== "undefined") {
      recordRouteVisit(window.location.pathname + window.location.search);
    }
  }, [listParam]);

  useEffect(() => {
    if (!selectedListId) return;
    return registerBackHandler(() => goUp(router, "/editors"));
  }, [selectedListId, router]);

  const scrollKey = selectedListId ? `/editors?list=${selectedListId}` : "/editors";

  useEffect(() => {
    if (editorLists.length === 0 || restoredScrollRef.current === scrollKey) return;
    const targetY = consumeScroll(scrollKey);
    restoredScrollRef.current = scrollKey;
    if (targetY !== null && targetY > 0) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToY(targetY);
        });
      });
    }
  }, [editorLists.length, scrollKey]);

  const activeList = selectedListId
    ? editorLists.find((l) => l.id === selectedListId) || null
    : null;

  if (activeList) {
    const isFavorites = activeList.id === "favorites" || Boolean(activeList.locked);
    const listItems = activeList.itemIds
      .map((id) => getById(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || b.year - a.year);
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
            onClick={() => goUp(router, "/editors")}
            aria-label="Back to Editor's"
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f] sm:h-auto sm:w-auto sm:justify-start"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Editor&apos;s</span>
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
            <span className="bg-[#eae1c9] px-2.5 py-1 font-ticket text-[10px] font-bold uppercase tracking-[0.1em] text-[#5c4b3f]">
              Read-only
            </span>
          </div>
        </div>

        {/* Mobile: compact inline header (saves ~110px) */}
        <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-[#5c4b3f]/40 pb-2.5 sm:hidden">
          <h1 className="flex min-w-0 items-center gap-2 font-display text-[24px] font-extrabold leading-tight text-[#bf574f]">
            {isFavorites && <Heart className="h-5 w-5 shrink-0 fill-[#bf574f] text-[#bf574f]" />}
            <span className="truncate">{activeList.name}</span>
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
              {trimmedSearch
                ? `${visibleItems.length} of ${listItems.length} titles`
                : `${listItems.length} ${listItems.length === 1 ? "title" : "titles"}`}
              {activeList.subtitle ? ` · ${activeList.subtitle}` : ""}
            </p>
            <h1 className="mt-1 flex items-center gap-3 font-display text-4xl font-extrabold text-[#bf574f]">
              {isFavorites && <Heart className="h-8 w-8 shrink-0 fill-[#bf574f] text-[#bf574f]" />}
              <span className="truncate">{activeList.name}</span>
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

        {listItems.length === 0 ? (
          <div className="retro-card px-6 py-16 text-center">
            <p className="font-display text-2xl font-bold text-[#342821]">
              Nothing in this list yet
            </p>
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
                  href={`/title/${it.slug}?from=editors&list=${encodeURIComponent(activeList.id)}`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-up sm:space-y-8">
      <div className="flex flex-row items-center justify-between gap-2 border-b border-dashed border-[#5c4b3f]/45 pb-3 sm:items-end sm:gap-4 sm:pb-5">
        <h1 className="font-display text-[26px] font-extrabold leading-none text-[#bf574f] sm:text-5xl">
          Editor&apos;s
        </h1>
        <Link
          href="/my-lists"
          aria-label="Back to My Lists"
          title="Back to My Lists"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 border border-[#342821] bg-[#342821] text-xs font-bold text-[#eae1c9] transition-colors hover:bg-[#5c4b3f] sm:h-10 sm:w-auto sm:px-3.5"
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">My Lists</span>
        </Link>
      </div>

      {editorLists.length === 0 ? (
        <div className="retro-card px-6 py-16 text-center">
          <p className="font-display text-2xl font-bold text-[#342821]">
            No Editor&apos;s lists published yet
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
          {editorLists.map((list) => {
            const isFavorites = list.id === "favorites" || Boolean(list.locked);
            const allEntries = list.itemIds
              .map((id) => getById(id))
              .filter((x): x is NonNullable<typeof x> => Boolean(x))
              .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || b.year - a.year);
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
                  saveScroll("/editors");
                  router.push(`/editors?list=${encodeURIComponent(list.id)}`, { scroll: true });
                }}
                className="group flex h-full flex-col text-left"
              >
                <div
                  className={`ribbon-pill max-w-full self-start text-xs font-bold text-[#f6f0df] ${
                    isFavorites ? "bg-[#342821]" : "bg-[#bf574f]"
                  }`}
                >
                  {isFavorites && (
                    <Heart className="h-3 w-3 shrink-0 fill-[#bf574f] text-[#bf574f]" />
                  )}
                  <span className="truncate">{list.name}</span>
                </div>

                <div className="retro-card mt-1.5 flex w-full flex-1 flex-col p-2.5 transition-all duration-200 group-hover:-translate-y-1 group-hover:border-[#bf574f]/65 sm:mt-2 sm:p-3.5">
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
                      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#eae1c9] px-3 text-center">
                        {isFavorites && (
                          <Heart className="h-6 w-6 text-[#bf574f]/50" />
                        )}
                        <span className="font-ticket text-[11px] text-[#7d6b5c]">
                          Empty list
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-1 flex-col border-t border-dashed border-[#5c4b3f]/25 pt-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="truncate text-[#3f7d7e]">
                        {isFavorites ? "Editor's Picks" : list.subtitle || "Editor's List"}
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
      )}
    </div>
  );
}

export default function EditorsListsPage() {
  return (
    <Suspense fallback={null}>
      <EditorsListsContent />
    </Suspense>
  );
}
