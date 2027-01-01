"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Edit3, Heart, Plus, Search, Sparkles, Trash2, Users, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { FAVORITES_LIST_ID } from "@/lib/storage";
import { resolvePosterUrl } from "@/lib/poster-url";
import {
  consumeScroll,
  goUp,
  recordRouteVisit,
  registerBackHandler,
  replaceUrlQuietly,
  saveScroll,
  scrollToY,
} from "@/lib/nav-state";
import type { FavoriteArtist } from "@/types/media";
import { CinemaPoster } from "@/components/CinemaPoster";
import { MediaCard } from "@/components/MediaCard";
import { ModalPortal } from "@/components/ModalPortal";

const ARTISTS_VIEW_ID = "__artists__";
type ArtistFlag = "all" | "actors" | "actresses" | "directors";

function getArtistBucket(artist: FavoriteArtist): Exclude<ArtistFlag, "all"> {
  const dept = (artist.knownForDepartment || "").toLowerCase();
  const role = (artist.role || "").toLowerCase();
  if (dept === "directing") return "directors";
  if (dept === "acting") return artist.gender === 1 ? "actresses" : "actors";
  // Fallback before TMDB metadata finishes loading
  if (role.includes("director") || role.includes("creator")) return "directors";
  return artist.gender === 1 ? "actresses" : "actors";
}

function getArtistRoleLabel(artist: FavoriteArtist): string {
  const bucket = getArtistBucket(artist);
  if (bucket === "directors") return "Director";
  if (bucket === "actresses") return "Actress";
  return "Actor";
}

function MyListsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    items,
    userLists,
    favoriteArtists,
    peopleIndex,
    toggleFavoriteArtist,
    updateFavoriteArtist,
    isFavoriteArtist,
    getById,
    createUserList,
    updateUserList,
    deleteUserList,
    reorderUserLists,
    toggleItemInUserList,
  } = useArchive();

  const listParam = searchParams.get("list");
  const roleParam = searchParams.get("role");
  const initialArtistFlag: ArtistFlag =
    roleParam === "actors" || roleParam === "actresses" || roleParam === "directors"
      ? roleParam
      : "all";
  const resolvedListParam =
    listParam === "artists" ? ARTISTS_VIEW_ID : listParam;
  const [selectedListId, setSelectedListId] = useState<string | null>(resolvedListParam);
  const [artistFlag, setArtistFlag] = useState<ArtistFlag>(initialArtistFlag);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const restoredScrollRef = useRef<string | null>(null);
  const enrichedArtistsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSelectedListId(resolvedListParam);
    if (typeof window !== "undefined") {
      recordRouteVisit(window.location.pathname + window.location.search);
    }
  }, [resolvedListParam]);

  // Keep selected Artists flag in URL so Back from a person page restores the exact flag.
  // Only replace once Next.js has committed `?list=artists` so we never overwrite `/my-lists` in history.
  useEffect(() => {
    if (selectedListId !== ARTISTS_VIEW_ID) return;
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("list") !== "artists") return;
    const url =
      artistFlag === "all"
        ? "/my-lists?list=artists"
        : `/my-lists?list=artists&role=${artistFlag}`;
    replaceUrlQuietly(url);
  }, [selectedListId, artistFlag]);

  // Register logical Escape target when inside Artists or any list detail view
  useEffect(() => {
    if (!selectedListId) return;
    return registerBackHandler(() => {
      setPickerOpen(false);
      setRemoveMode(false);
      setPickerQuery("");
      goUp(router, "/my-lists");
    });
  }, [selectedListId, router]);

  // Auto-enrich any saved artists missing TMDB gender / department (CDN-cached, saved once to IndexedDB)
  useEffect(() => {
    if (selectedListId !== ARTISTS_VIEW_ID) return;
    const missing = favoriteArtists.filter(
      (a) =>
        (typeof a.gender !== "number" || !a.knownForDepartment) &&
        !enrichedArtistsRef.current.has(a.slug)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    missing.forEach((a) => enrichedArtistsRef.current.add(a.slug));

    Promise.allSettled(
      missing.map(async (artist) => {
        const res = await fetch(
          `/api/tmdb/person?name=${encodeURIComponent(artist.name)}&credits=0`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          found?: boolean;
          person?: {
            tmdbId?: number;
            name?: string;
            gender?: number;
            knownForDepartment?: string | null;
            profileUrl?: string;
          };
        };
        if (cancelled || !data.found || !data.person) return;
        updateFavoriteArtist(artist.slug, {
          ...(data.person.tmdbId ? { tmdbId: data.person.tmdbId } : {}),
          ...(typeof data.person.gender === "number" ? { gender: data.person.gender } : {}),
          ...(data.person.knownForDepartment
            ? { knownForDepartment: data.person.knownForDepartment }
            : {}),
          ...(data.person.profileUrl ? { profileUrl: data.person.profileUrl } : {}),
        });
      })
    );

    return () => {
      cancelled = true;
    };
  }, [selectedListId, favoriteArtists, updateFavoriteArtist]);

  const artistCounts = useMemo(() => {
    const counts = { all: favoriteArtists.length, actors: 0, actresses: 0, directors: 0 };
    for (const a of favoriteArtists) {
      counts[getArtistBucket(a)] += 1;
    }
    return counts;
  }, [favoriteArtists]);

  const filteredFavoriteArtists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base =
      artistFlag === "all"
        ? favoriteArtists
        : favoriteArtists.filter((a) => getArtistBucket(a) === artistFlag);
    const matching = q
      ? base.filter((a) =>
          `${a.name} ${a.role || ""} ${getArtistRoleLabel(a)}`.toLowerCase().includes(q)
        )
      : base;
    return [...matching].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );
  }, [favoriteArtists, artistFlag, searchQuery]);

  const scrollKey =
    selectedListId === ARTISTS_VIEW_ID
      ? "/my-lists?list=artists"
      : selectedListId
      ? `/my-lists?list=${selectedListId}`
      : "/my-lists";

  useEffect(() => {
    if (userLists.length === 0 || restoredScrollRef.current === scrollKey) return;
    const targetY = consumeScroll(scrollKey);
    restoredScrollRef.current = scrollKey;
    if (targetY !== null && targetY > 0) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToY(targetY);
        });
      });
    }
  }, [userLists.length, scrollKey]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerFilter, setPickerFilter] = useState<"all" | "in" | "out">("all");

  // Clear filter search whenever user switches list or returns to overview
  useEffect(() => {
    setSearchQuery("");
    setMobileSearchOpen(false);
  }, [selectedListId]);

  // Press-and-hold drag-to-reorder state (custom lists only; Favorites #1 and Artists #2 stay pinned)
  type DragState = {
    id: string;
    overId: string;
    originLeft: number;
    originTop: number;
    originWidth: number;
    originHeight: number;
    dx: number;
    dy: number;
  };
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [holdId, setHoldId] = useState<string | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const holdTimerRef = useRef<number | null>(null);
  const pendingDragRef = useRef<{
    id: string;
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
  } | null>(null);
  const activeDragRef = useRef<{
    id: string;
    overId: string;
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    originWidth: number;
    originHeight: number;
    slotIds: string[];
    slotRects: DOMRect[];
  } | null>(null);
  const justDraggedRef = useRef(false);

  const customLists = useMemo(
    () => userLists.filter((l) => l.id !== FAVORITES_LIST_ID && !l.locked),
    [userLists]
  );
  const customListsRef = useRef(customLists);
  customListsRef.current = customLists;
  const reorderUserListsRef = useRef(reorderUserLists);
  reorderUserListsRef.current = reorderUserLists;

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const activateDrag = (
    id: string,
    pointerId: number,
    startX: number,
    startY: number,
    currentX: number,
    currentY: number
  ) => {
    const el = cardRefs.current.get(id);
    if (!el) return;
    const slotIds = customListsRef.current.map((l) => l.id);
    const slotRects = slotIds.map((sid) => {
      const node = cardRefs.current.get(sid);
      return node ? node.getBoundingClientRect() : new DOMRect();
    });
    const rect = el.getBoundingClientRect();
    activeDragRef.current = {
      id,
      overId: id,
      pointerId,
      startX,
      startY,
      originLeft: rect.left,
      originTop: rect.top,
      originWidth: rect.width,
      originHeight: rect.height,
      slotIds,
      slotRects,
    };
    justDraggedRef.current = true;
    setHoldId(null);
    setDragState({
      id,
      overId: id,
      originLeft: rect.left,
      originTop: rect.top,
      originWidth: rect.width,
      originHeight: rect.height,
      dx: currentX - startX,
      dy: currentY - startY,
    });
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(12);
      } catch {
        // ignore vibration permission errors
      }
    }
  };

  const finishDrag = (commit: boolean) => {
    clearHoldTimer();
    pendingDragRef.current = null;
    setHoldId(null);
    const active = activeDragRef.current;
    activeDragRef.current = null;
    setDragState(null);
    if (active && commit && active.id !== active.overId) {
      const fromIdx = active.slotIds.indexOf(active.id);
      const toIdx = active.slotIds.indexOf(active.overId);
      if (fromIdx !== -1 && toIdx !== -1) {
        const nextOrder = [...active.slotIds];
        const [moved] = nextOrder.splice(fromIdx, 1);
        nextOrder.splice(toIdx, 0, moved);
        reorderUserListsRef.current(nextOrder);
      }
    }
    window.setTimeout(() => {
      justDraggedRef.current = false;
    }, 60);
  };

  const handleFlagPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    listId: string
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (customLists.length < 2) return;
    clearHoldTimer();
    pendingDragRef.current = {
      id: listId,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
    };
    setHoldId(listId);
    const delay = e.pointerType === "touch" ? 220 : 180;
    holdTimerRef.current = window.setTimeout(() => {
      const pending = pendingDragRef.current;
      if (!pending || pending.id !== listId) return;
      pendingDragRef.current = null;
      activateDrag(
        pending.id,
        pending.pointerId,
        pending.startX,
        pending.startY,
        pending.startX,
        pending.startY
      );
    }, delay);
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (pending.pointerType === "touch") {
          // Finger scrolled before hold elapsed — cancel hold so native scroll stays smooth
          if (dist > 8) {
            clearHoldTimer();
            pendingDragRef.current = null;
            setHoldId(null);
          }
        } else if (dist > 5) {
          // Desktop mouse moved while holding — begin dragging immediately
          clearHoldTimer();
          pendingDragRef.current = null;
          activateDrag(
            pending.id,
            pending.pointerId,
            pending.startX,
            pending.startY,
            e.clientX,
            e.clientY
          );
        }
        return;
      }

      const active = activeDragRef.current;
      if (!active || e.pointerId !== active.pointerId) return;
      if (e.cancelable) e.preventDefault();

      // Determine target slot from captured start rects (avoids feedback oscillation)
      let hitId = active.overId;
      let bestDist = Infinity;
      for (let i = 0; i < active.slotRects.length; i++) {
        const r = active.slotRects[i];
        if (
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom
        ) {
          hitId = active.slotIds[i];
          bestDist = 0;
          break;
        }
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (d < bestDist) {
          bestDist = d;
          hitId = active.slotIds[i];
        }
      }
      active.overId = hitId;
      setDragState({
        id: active.id,
        overId: hitId,
        originLeft: active.originLeft,
        originTop: active.originTop,
        originWidth: active.originWidth,
        originHeight: active.originHeight,
        dx: e.clientX - active.startX,
        dy: e.clientY - active.startY,
      });
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pendingDragRef.current && e.pointerId === pendingDragRef.current.pointerId) {
        clearHoldTimer();
        pendingDragRef.current = null;
        setHoldId(null);
      }
      if (activeDragRef.current && e.pointerId === activeDragRef.current.pointerId) {
        finishDrag(true);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (pendingDragRef.current && e.pointerId === pendingDragRef.current.pointerId) {
        clearHoldTimer();
        pendingDragRef.current = null;
        setHoldId(null);
      }
      if (activeDragRef.current && e.pointerId === activeDragRef.current.pointerId) {
        finishDrag(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeDragRef.current) {
        e.stopImmediatePropagation();
        finishDrag(false);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearHoldTimer();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const displayCustomLists = useMemo(() => {
    if (!dragState || dragState.id === dragState.overId) return customLists;
    const fromIdx = customLists.findIndex((l) => l.id === dragState.id);
    const toIdx = customLists.findIndex((l) => l.id === dragState.overId);
    if (fromIdx === -1 || toIdx === -1) return customLists;
    const next = [...customLists];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    return next;
  }, [customLists, dragState]);

  const draggedList = useMemo(
    () => (dragState ? customLists.find((l) => l.id === dragState.id) || null : null),
    [customLists, dragState]
  );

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

  const activeList =
    selectedListId && selectedListId !== ARTISTS_VIEW_ID
      ? userLists.find((l) => l.id === selectedListId) || null
      : null;

  const artistPickerResults = useMemo(() => {
    if (selectedListId !== ARTISTS_VIEW_ID) return [];
    const q = pickerQuery.trim().toLowerCase();
    return peopleIndex.filter((p) => {
      const included = isFavoriteArtist(p.slug);
      if (pickerFilter === "in" && !included) return false;
      if (pickerFilter === "out" && included) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q);
    });
  }, [selectedListId, peopleIndex, pickerQuery, pickerFilter, isFavoriteArtist]);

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
    const created = createUserList(name, subtitle, description);
    setName("");
    setSubtitle("");
    setDescription("");
    setCreateOpen(false);
    router.push(`/my-lists?list=${encodeURIComponent(created.id)}`, { scroll: true });
  };

  const openEdit = () => {
    if (!activeList || activeList.locked) return;
    setName(activeList.name);
    setSubtitle(activeList.subtitle);
    setDescription(activeList.description);
    setEditOpen(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeList || activeList.locked || !name.trim()) return;
    updateUserList(activeList.id, {
      name: name.trim(),
      subtitle: subtitle.trim() || "Personal List",
      description: description.trim(),
    });
    setEditOpen(false);
  };

  if (selectedListId === ARTISTS_VIEW_ID) {
    return (
      <div className="space-y-4 animate-fade-up sm:space-y-6">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setPickerOpen(false);
              setRemoveMode(false);
              setPickerQuery("");
              goUp(router, "/my-lists");
            }}
            aria-label="Back to My Lists"
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f] sm:h-auto sm:w-auto sm:justify-start"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">My Lists</span>
          </button>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((o) => !o)}
              aria-label="Search"
              title="Search"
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
          </div>
        </div>

        {/* Mobile: compact inline header (saves ~110px) */}
        <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-[#5c4b3f]/40 pb-2.5 sm:hidden">
          <h1 className="flex min-w-0 items-center gap-2 font-display text-[24px] font-extrabold leading-tight text-[#bf574f]">
            <Users className="h-5 w-5 shrink-0 text-[#342821]" />
            <span className="truncate">Artists</span>
          </h1>
          <span className="shrink-0 font-ticket text-[10px] font-bold uppercase tracking-[0.08em] text-[#3f7d7e]">
            {searchQuery.trim()
              ? `${filteredFavoriteArtists.length} / ${artistCounts[artistFlag]}`
              : `${favoriteArtists.length} ${favoriteArtists.length === 1 ? "artist" : "artists"}`}
          </span>
        </div>

        {(mobileSearchOpen || searchQuery) && (
          <div className="relative sm:hidden">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search artists..."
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
        <div className="retro-card hidden border-l-4 border-l-[#342821] p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="font-ticket text-xs font-bold uppercase tracking-[0.12em] text-[#3f7d7e]">
              {searchQuery.trim()
                ? `${filteredFavoriteArtists.length} of ${artistCounts[artistFlag]} artists`
                : `${favoriteArtists.length} ${favoriteArtists.length === 1 ? "artist" : "artists"}`}
            </p>
            <h1 className="mt-1 flex items-center gap-3 font-display text-4xl font-extrabold text-[#bf574f]">
              <Users className="h-8 w-8 shrink-0 text-[#342821]" />
              <span className="truncate">Artists</span>
            </h1>
          </div>
          <div className="relative w-64 shrink-0 md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search artists..."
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

        {/* 3 Role Flags: Actors · Actresses · Directors (+ All) */}
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto sm:flex-wrap sm:gap-2">
          {([
            ["all", "All", artistCounts.all],
            ["actors", "Actors", artistCounts.actors],
            ["actresses", "Actresses", artistCounts.actresses],
            ["directors", "Directors", artistCounts.directors],
          ] as const).map(([key, label, count]) => {
            const active = artistFlag === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setArtistFlag(key)}
                className={`ribbon-pill shrink-0 whitespace-nowrap max-sm:!h-7 max-sm:!pl-2 max-sm:!pr-3.5 max-sm:!text-[10px] max-sm:!tracking-[0.01em] ${
                  active
                    ? "bg-[#342821] text-[#f6f0df]"
                    : "bg-[#62a5a6] text-[#f6f0df] hover:bg-[#3f7d7e]"
                }`}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>

        {pickerOpen && (
          <div className="retro-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
                <input
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search directors, creators, or actors..."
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
                  ["in", `In Artists (${favoriteArtists.length})`],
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
              {artistPickerResults.slice(0, 40).map((p) => {
                const included = isFavoriteArtist(p.slug);
                const roleLabel =
                  p.directedCount > 0 && p.actedCount > 0
                    ? "Director · Actor"
                    : p.directedCount > 0
                    ? "Director / Creator"
                    : "Actor";
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() =>
                      toggleFavoriteArtist({
                        slug: p.slug,
                        name: p.name,
                        role: roleLabel,
                      })
                    }
                    className={`flex items-center justify-between gap-3 border p-2.5 text-left transition-colors ${
                      included
                        ? "border-[#3f7d7e] bg-[#62a5a6]/20"
                        : "border-[#5c4b3f]/25 bg-[#eae1c9] hover:border-[#bf574f]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-sm font-bold text-[#342821]">
                        {p.name}
                      </div>
                      <div className="font-ticket text-[10px] text-[#7d6b5c]">
                        {roleLabel} · {p.totalCount} titles
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 font-ticket text-[10px] font-bold uppercase ${
                        included
                          ? "bg-[#bf574f] text-[#f6f0df]"
                          : "bg-[#3f7d7e] text-[#f6f0df]"
                      }`}
                    >
                      {included ? (
                        <>
                          <Check className="h-3 w-3" /> In
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" /> Add
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
              {artistPickerResults.length > 40 && (
                <p className="col-span-full py-2 text-center font-ticket text-[10px] text-[#7d6b5c]">
                  Showing first 40 of {artistPickerResults.length} — type to narrow down
                </p>
              )}
              {artistPickerResults.length === 0 && (
                <p className="col-span-full py-6 text-center text-xs text-[#7d6b5c]">
                  No matching artists.
                </p>
              )}
            </div>
          </div>
        )}

        {favoriteArtists.length === 0 ? (
          <div className="retro-card px-6 py-16 text-center">
            <p className="font-display text-2xl font-bold text-[#342821]">No artists yet</p>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="ribbon-btn ribbon-btn-teal mt-4"
            >
              <Plus className="h-3.5 w-3.5" /> Add Artists
            </button>
          </div>
        ) : filteredFavoriteArtists.length === 0 ? (
          <div className="retro-card px-6 py-14 text-center">
            <p className="font-display text-2xl font-bold text-[#342821]">
              {searchQuery.trim() ? "No matching artists" : `No ${artistFlag} yet`}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                if (!searchQuery.trim()) setArtistFlag("all");
              }}
              className="ribbon-btn ribbon-btn-teal mt-4"
            >
              {searchQuery.trim() ? "Clear Search" : "Show All Artists"}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
            {filteredFavoriteArtists.map((artist) => {
              const initials = artist.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || "")
                .join("");
              return (
                <div key={artist.slug} className="group relative flex flex-col">
                  <Link
                    href={`/person/${artist.slug}?name=${encodeURIComponent(artist.name)}&from=my-lists${artistFlag !== "all" ? `&artistRole=${artistFlag}` : ""}`}
                    onClick={() => saveScroll(scrollKey)}
                    className="block"
                  >
                    <div className="bg-[#f6f0df] p-[7px] shadow-[0_10px_24px_-12px_rgba(42,30,22,0.36)] transition-transform duration-200 group-hover:-translate-y-1">
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#342821]">
                        {artist.profileUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={artist.profileUrl}
                            alt={artist.name}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover object-top"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center font-display text-3xl font-extrabold text-[#eae1c9]">
                            {initials || "?"}
                          </div>
                        )}
                      </div>
                    </div>
                  </Link>
                  {removeMode && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleFavoriteArtist({ slug: artist.slug, name: artist.name })
                      }
                      aria-label={`Remove ${artist.name} from Artists`}
                      className="absolute right-3 top-3 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#bf574f] text-[#f6f0df] shadow-md transition-all hover:scale-110 hover:bg-[#9c423b]"
                    >
                      <X className="h-3.5 w-3.5 stroke-[2.5]" />
                    </button>
                  )}
                  <Link
                    href={`/person/${artist.slug}?name=${encodeURIComponent(artist.name)}&from=my-lists${artistFlag !== "all" ? `&artistRole=${artistFlag}` : ""}`}
                    onClick={() => saveScroll(scrollKey)}
                    className="mt-2.5 space-y-0.5"
                  >
                    <p className="truncate font-display text-[15px] font-bold text-[#342821] group-hover:text-[#bf574f]">
                      {artist.name}
                    </p>
                    <p className="truncate text-xs text-[#5c4b3f]">
                      {getArtistRoleLabel(artist)}
                    </p>
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (activeList) {
    const isFavorites = activeList.id === FAVORITES_LIST_ID || Boolean(activeList.locked);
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
            onClick={() => {
              setPickerOpen(false);
              setRemoveMode(false);
              setPickerQuery("");
              goUp(router, "/my-lists");
            }}
            aria-label="Back to My Lists"
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f] sm:h-auto sm:w-auto sm:justify-start"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">My Lists</span>
          </button>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((o) => !o)}
              aria-label="Search"
              title="Search"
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
            {!isFavorites && (
              <>
                <button
                  type="button"
                  onClick={openEdit}
                  aria-label="Edit list"
                  title="Edit"
                  className="inline-flex h-8 w-8 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] hover:border-[#bf574f] sm:h-10 sm:w-auto sm:px-3.5"
                >
                  <Edit3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete list "${activeList.name}"?`)) {
                      deleteUserList(activeList.id);
                      setSelectedListId(null);
                      router.replace("/my-lists", { scroll: false });
                    }
                  }}
                  aria-label="Delete list"
                  title="Delete"
                  className="inline-flex h-8 w-8 items-center justify-center gap-1.5 border border-[#bf574f] text-xs font-bold text-[#bf574f] hover:bg-[#bf574f] hover:text-[#f6f0df] sm:h-10 sm:w-auto sm:px-3.5"
                >
                  <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              </>
            )}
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
              {!isFavorites && activeList.subtitle ? ` · ${activeList.subtitle}` : ""}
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

        {pickerOpen && (
          <div className="retro-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7d6b5c]" />
                <input
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder={
                    isFavorites
                      ? "Search titles to favorite or unfavorite..."
                      : "Search titles to add or remove..."
                  }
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
                  ["in", `In List (${listItems.length})`],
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
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => toggleItemInUserList(activeList.id, it.id)}
                    className={`flex items-center gap-3 border p-2 text-left transition-colors ${
                      included
                        ? "border-[#3f7d7e] bg-[#62a5a6]/20"
                        : "border-[#5c4b3f]/25 bg-[#eae1c9] hover:border-[#bf574f]"
                    }`}
                  >
                    <div className="w-10 shrink-0">
                      <CinemaPoster item={it} size="sm" showCatalogNo={false} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-sm font-bold text-[#342821]">
                        {it.title}
                      </div>
                      <div className="font-ticket text-[10px] text-[#7d6b5c]">
                        {it.year} · {it.type === "series" ? "Series" : "Movie"}
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 font-ticket text-[10px] font-bold uppercase ${
                        included
                          ? "bg-[#bf574f] text-[#f6f0df]"
                          : "bg-[#3f7d7e] text-[#f6f0df]"
                      }`}
                    >
                      {included ? (
                        <>
                          <Check className="h-3 w-3" /> In
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" /> Add
                        </>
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
            <p className="font-display text-2xl font-bold text-[#342821]">
              {isFavorites ? "No favorites yet" : "This list is empty"}
            </p>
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
                  href={`/title/${it.slug}?from=my-lists&list=${encodeURIComponent(activeList.id)}`}
                  onRemove={
                    removeMode
                      ? () => toggleItemInUserList(activeList.id, it.id)
                      : undefined
                  }
                  removeLabel={`Remove ${it.title} from ${activeList.name}`}
                />
              </div>
            ))}
          </div>
        )}

        {editOpen && !isFavorites && (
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
                <h2 className="font-display text-2xl font-extrabold text-[#bf574f]">Edit List</h2>
                <button type="button" onClick={() => setEditOpen(false)}>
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
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-[#5c4b3f]"
                >
                  Cancel
                </button>
                <button type="submit" className="ribbon-btn ribbon-btn-red">
                  Save List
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
          My Lists
        </h1>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/editors"
            aria-label="Editor's Lists"
            title="Editor's Lists"
            className="inline-flex h-9 w-9 items-center justify-center gap-1.5 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#bf574f] hover:text-[#bf574f] sm:h-10 sm:w-auto sm:px-3.5"
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden sm:inline">Editor&apos;s</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setName("");
              setSubtitle("");
              setDescription("");
              setCreateOpen(true);
            }}
            aria-label="New List"
            title="New List"
            className="ribbon-btn ribbon-btn-red ribbon-icon-mobile shrink-0"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">New List</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
        {(() => {
          const stackStyles = [
            "left-0 top-0 z-30 w-[62%] shadow-[0_12px_24px_-8px_rgba(42,30,22,0.5)] group-hover:-translate-y-0.5",
            "left-[19%] top-3.5 z-20 w-[62%] shadow-[0_10px_20px_-8px_rgba(42,30,22,0.42)] group-hover:translate-x-0.5",
            "left-[38%] top-7 z-10 w-[62%] shadow-[0_8px_16px_-8px_rgba(42,30,22,0.36)] group-hover:translate-x-1",
          ];
          const favList =
            userLists.find((l) => l.id === FAVORITES_LIST_ID || Boolean(l.locked)) || null;
          const artistPreview = [...favoriteArtists]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
            .slice(0, 3);
          const artistRemaining = Math.max(0, favoriteArtists.length - 3);

          const renderListFace = (
            list: (typeof userLists)[number],
            options?: { draggable?: boolean; floating?: boolean; holding?: boolean }
          ) => {
            const isFavorites = list.id === FAVORITES_LIST_ID || Boolean(list.locked);
            const allEntries = list.itemIds
              .map((id) => getById(id))
              .filter((x): x is NonNullable<typeof x> => Boolean(x))
              .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || b.year - a.year);
            const preview = allEntries.slice(0, 3);
            const remaining = Math.max(0, allEntries.length - 3);
            const draggable = Boolean(options?.draggable);
            const floating = Boolean(options?.floating);
            const holding = Boolean(options?.holding);

            const openList = () => {
              if (floating || justDraggedRef.current) return;
              saveScroll("/my-lists");
              router.push(`/my-lists?list=${encodeURIComponent(list.id)}`, { scroll: true });
            };

            return (
              <div className={`group flex h-full flex-col text-left ${floating ? "pointer-events-none select-none" : ""}`}>
                <div
                  onPointerDown={draggable ? (e) => handleFlagPointerDown(e, list.id) : undefined}
                  onContextMenu={draggable ? (e) => e.preventDefault() : undefined}
                  onClick={openList}
                  title={draggable && customLists.length > 1 ? "Hold and drag to reorder" : undefined}
                  className={`ribbon-pill max-w-full self-start text-xs font-bold text-[#f6f0df] transition-transform duration-150 ${
                    isFavorites ? "bg-[#342821]" : "bg-[#bf574f]"
                  } ${
                    draggable && customLists.length > 1
                      ? "cursor-grab touch-pan-y select-none active:cursor-grabbing"
                      : "cursor-pointer"
                  } ${holding ? "scale-[1.04] shadow-md" : ""} ${
                    floating ? "shadow-lg ring-2 ring-[#342821]/25" : ""
                  }`}
                >
                  {isFavorites && (
                    <Heart className="h-3 w-3 shrink-0 fill-[#bf574f] text-[#bf574f]" />
                  )}
                  <span className="truncate">{list.name}</span>
                </div>

                <button
                  type="button"
                  onClick={openList}
                  className={`retro-card mt-1.5 flex w-full flex-1 flex-col p-2.5 text-left transition-all duration-200 sm:mt-2 sm:p-3.5 ${
                    floating
                      ? "border-[#bf574f] shadow-[0_22px_36px_-12px_rgba(42,30,22,0.5)]"
                      : "group-hover:-translate-y-1 group-hover:border-[#bf574f]/65"
                  }`}
                >
                  {/* Cascading 3-card stacked poster deck (latest release on top) */}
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
                                draggable={false}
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
                          {isFavorites ? "Heart titles to add" : "Empty list"}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Meta & Top 3 Titles */}
                  <div className="mt-3 flex flex-1 flex-col border-t border-dashed border-[#5c4b3f]/25 pt-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="truncate text-[#3f7d7e]">
                        {isFavorites ? "Auto-synced" : list.subtitle || "Personal List"}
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
                </button>
              </div>
            );
          };

          return (
            <>
              {/* Pinned #1: Favorites */}
              {favList && (
                <div key={favList.id} className="h-full">
                  {renderListFace(favList, { draggable: false })}
                </div>
              )}

              {/* Pinned #2: Artists */}
              <button
                type="button"
                onClick={() => {
                  if (justDraggedRef.current) return;
                  saveScroll("/my-lists");
                  router.push("/my-lists?list=artists", { scroll: true });
                }}
                className="group flex h-full flex-col text-left"
              >
                <div className="ribbon-pill max-w-full self-start bg-[#342821] text-xs font-bold text-[#f6f0df]">
                  <Users className="h-3 w-3 shrink-0 text-[#62a5a6]" />
                  <span className="truncate">Artists</span>
                </div>

                <div className="retro-card mt-1.5 flex w-full flex-1 flex-col p-2.5 transition-all duration-200 group-hover:-translate-y-1 group-hover:border-[#bf574f]/65 sm:mt-2 sm:p-3.5">
                  <div className="relative aspect-[1/1.06] w-full">
                    {artistPreview.length > 0 ? (
                      artistPreview.map((artist, idx) => {
                        const initials = artist.name
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((w) => w[0]?.toUpperCase() || "")
                          .join("");
                        return (
                          <div
                            key={artist.slug}
                            className={`absolute aspect-[2/3] overflow-hidden border-[4px] border-[#f6f0df] bg-[#342821] transition-transform duration-200 ${stackStyles[idx]}`}
                          >
                            {artist.profileUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={artist.profileUrl}
                                alt={artist.name}
                                loading="lazy"
                                decoding="async"
                                draggable={false}
                                className="h-full w-full object-cover object-top"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center p-2 text-center font-display text-lg font-extrabold text-[#eae1c9]">
                                {initials || "?"}
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#eae1c9] px-3 text-center">
                        <Users className="h-6 w-6 text-[#3f7d7e]/60" />
                        <span className="font-ticket text-[11px] text-[#7d6b5c]">
                          Favorite directors &amp; actors
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-1 flex-col border-t border-dashed border-[#5c4b3f]/25 pt-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="truncate text-[#3f7d7e]">People</span>
                      <span className="shrink-0 font-ticket text-[10px] text-[#7d6b5c]">
                        {favoriteArtists.length}{" "}
                        {favoriteArtists.length === 1 ? "artist" : "artists"}
                      </span>
                    </div>

                    {artistPreview.length > 0 && (
                      <ul className="mt-2 space-y-0.5 text-xs text-[#342821]">
                        {artistPreview.map((artist, idx) => (
                          <li key={artist.slug} className="flex items-baseline gap-1.5">
                            <span className="shrink-0 font-ticket text-[9px] text-[#9e8e7e]">
                              {idx + 1}.
                            </span>
                            <span className="truncate font-medium">{artist.name}</span>
                          </li>
                        ))}
                        {artistRemaining > 0 && (
                          <li className="pt-0.5 font-ticket text-[10px] text-[#7d6b5c]">
                            +{artistRemaining} more
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                </div>
              </button>

              {/* Draggable custom lists (#3+) */}
              {displayCustomLists.map((list) => {
                const isPlaceholder = dragState?.id === list.id;
                return (
                  <div
                    key={list.id}
                    ref={(node) => {
                      if (node) cardRefs.current.set(list.id, node);
                      else cardRefs.current.delete(list.id);
                    }}
                    className={`h-full transition-transform duration-150 ${
                      isPlaceholder ? "opacity-35" : ""
                    }`}
                  >
                    {isPlaceholder ? (
                      <div className="flex h-full flex-col">
                        <div className="ribbon-pill max-w-full self-start border border-dashed border-[#bf574f]/60 bg-[#bf574f]/15 text-xs font-bold text-[#bf574f]/60">
                          <span className="truncate">{list.name}</span>
                        </div>
                        <div className="mt-1.5 flex-1 border-2 border-dashed border-[#bf574f]/50 bg-[#eae1c9]/50 sm:mt-2" />
                      </div>
                    ) : (
                      renderListFace(list, {
                        draggable: true,
                        holding: holdId === list.id,
                      })
                    )}
                  </div>
                );
              })}

              {/* Floating drag ghost (glued 1:1 to pointer across desktop & mobile) */}
              {dragState && draggedList && (
                <ModalPortal>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none fixed z-[90]"
                    style={{
                      left: dragState.originLeft,
                      top: dragState.originTop,
                      width: dragState.originWidth,
                      height: dragState.originHeight,
                      transform: `translate3d(${dragState.dx}px, ${dragState.dy}px, 0) scale(1.03) rotate(-1.5deg)`,
                      willChange: "transform",
                    }}
                  >
                    {renderListFace(draggedList, { floating: true })}
                  </div>
                </ModalPortal>
              )}
            </>
          );
        })()}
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
              <h2 className="font-display text-2xl font-extrabold text-[#bf574f]">New List</h2>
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
              placeholder="Subtitle (optional)"
              className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] px-3 py-2 text-sm text-[#342821]"
            />
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)..."
              className="w-full border border-[#5c4b3f]/30 bg-[#f6f0df] p-2.5 text-sm text-[#342821]"
            />
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-xs font-bold text-[#5c4b3f]"
              >
                Cancel
              </button>
              <button type="submit" className="ribbon-btn ribbon-btn-red">
                Create List
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function MyListsPage() {
  return (
    <Suspense fallback={null}>
      <MyListsContent />
    </Suspense>
  );
}
