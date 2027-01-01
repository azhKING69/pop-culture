"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Heart, Loader2, Plus, Sparkles, Star } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import { slugify, splitPeople } from "@/lib/format";
import {
  consumeScroll,
  getLastArchiveUrl,
  getSearchReturnUrl,
  goUp,
  readNavState,
  registerBackHandler,
  replaceUrlQuietly,
  saveLastPersonUrl,
  saveNavState,
  saveScroll,
  scrollToY,
} from "@/lib/nav-state";
import { MediaCard } from "@/components/MediaCard";
import { RetroSelect } from "@/components/RetroSelect";
import type { MediaItem } from "@/types/media";

interface PersonProfile {
  tmdbId: number;
  name: string;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  gender?: number;
  knownForDepartment: string | null;
  profileUrl?: string;
}

interface PersonCreditItem {
  tmdbId: number;
  externalId: string;
  title: string;
  type: "movie" | "series";
  year: number;
  role: "directed" | "acted";
  creditLabel: string;
  posterUrl?: string;
  communityRating: number;
}

const PAGE_SIZE = 50;

function PersonContent() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    items,
    peopleIndex,
    addMedia,
    notify,
    isFavoriteArtist,
    toggleFavoriteArtist,
    updateFavoriteArtist,
  } = useArchive();

  const personSlug = decodeURIComponent(params.slug || "");
  const nameParam = searchParams.get("name");
  const fromParam = searchParams.get("from");
  const backSlug = searchParams.get("back");

  const indexEntry = useMemo(
    () => peopleIndex.find((p) => p.slug === personSlug) || null,
    [peopleIndex, personSlug]
  );

  const displayName =
    nameParam ||
    indexEntry?.name ||
    personSlug
      .split("-")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
      .join(" ");

  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [bioExpanded, setBioExpanded] = useState(false);

  // Credits toggle: default = In Archive (0 extra TMDB credits payload!)
  const rawRole = searchParams.get("role");
  const rawType = searchParams.get("type");
  const rawSort = searchParams.get("sort");
  const [useFullTmdb, setUseFullTmdb] = useState(searchParams.get("tmdb") === "1");
  const [tmdbCredits, setTmdbCredits] = useState<PersonCreditItem[] | null>(null);
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [addingKey, setAddingKey] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<"all" | "directed" | "acted">(
    rawRole === "directed" || rawRole === "acted" ? rawRole : "all"
  );
  const [typeFilter, setTypeFilter] = useState<"all" | "movie" | "series">(
    rawType === "movie" || rawType === "series" ? rawType : "all"
  );
  const [sortBy, setSortBy] = useState<"year" | "rating" | "title">(
    rawSort === "rating" || rawSort === "title" ? rawSort : "year"
  );
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const skipNextResetRef = useRef(true);
  const restoredScrollRef = useRef(false);
  const didMountSyncRef = useRef(false);

  const currentPersonUrl = useMemo(() => {
    const sp = new URLSearchParams();
    if (nameParam) sp.set("name", nameParam);
    if (fromParam) sp.set("from", fromParam);
    if (backSlug) sp.set("back", backSlug);
    if (roleFilter !== "all") sp.set("role", roleFilter);
    if (typeFilter !== "all") sp.set("type", typeFilter);
    if (sortBy !== "year") sp.set("sort", sortBy);
    if (useFullTmdb) sp.set("tmdb", "1");
    const qs = sp.toString();
    return `/person/${encodeURIComponent(personSlug)}${qs ? `?${qs}` : ""}`;
  }, [personSlug, nameParam, fromParam, backSlug, roleFilter, typeFilter, sortBy, useFullTmdb]);

  const personStateKey = `person:${personSlug}`;

  useEffect(() => {
    if (!didMountSyncRef.current) {
      didMountSyncRef.current = true;
      const saved = readNavState<{ url: string; visibleCount: number }>(personStateKey);
      if (saved && saved.url === currentPersonUrl && saved.visibleCount > PAGE_SIZE) {
        setVisibleCount(saved.visibleCount);
      } else {
        saveNavState<{ url: string; visibleCount: number }>(personStateKey, {
          url: currentPersonUrl,
          visibleCount,
        });
      }
      replaceUrlQuietly(currentPersonUrl);
      saveLastPersonUrl(personSlug, currentPersonUrl);
      return;
    }
    replaceUrlQuietly(currentPersonUrl);
    saveLastPersonUrl(personSlug, currentPersonUrl);
    saveNavState<{ url: string; visibleCount: number }>(personStateKey, {
      url: currentPersonUrl,
      visibleCount,
    });
  }, [currentPersonUrl, personSlug, personStateKey, visibleCount]);

  // Fetch light person profile (portrait + bio only — no credits payload)
  useEffect(() => {
    if (!displayName) return;
    let cancelled = false;
    setLoadingProfile(true);
    fetch(`/api/tmdb/person?name=${encodeURIComponent(displayName)}&credits=0`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { found?: boolean; person?: PersonProfile } | null) => {
        if (cancelled) return;
        if (data?.found && data.person) {
          setProfile(data.person);
          if (isFavoriteArtist(personSlug)) {
            updateFavoriteArtist(personSlug, {
              name: data.person.name || displayName,
              tmdbId: data.person.tmdbId,
              gender: typeof data.person.gender === "number" ? data.person.gender : undefined,
              knownForDepartment: data.person.knownForDepartment || undefined,
              ...(data.person.profileUrl ? { profileUrl: data.person.profileUrl } : {}),
            });
          }
        } else {
          setProfile(null);
        }
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [displayName, personSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch full TMDB credits ONLY when the user flips the slider ON
  useEffect(() => {
    if (!useFullTmdb || tmdbCredits !== null || !displayName) return;
    let cancelled = false;
    setLoadingCredits(true);
    const idQuery = profile?.tmdbId ? `&id=${profile.tmdbId}` : "";
    fetch(`/api/tmdb/person?name=${encodeURIComponent(displayName)}${idQuery}&credits=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { found?: boolean; person?: PersonProfile; credits?: PersonCreditItem[] } | null) => {
        if (cancelled) return;
        if (data?.person && !profile) setProfile(data.person);
        setTmdbCredits(Array.isArray(data?.credits) ? data!.credits! : []);
      })
      .catch(() => {
        if (!cancelled) setTmdbCredits([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCredits(false);
      });
    return () => {
      cancelled = true;
    };
  }, [useFullTmdb, tmdbCredits, displayName, profile]);

  // Match all titles in the user's Archive instantly
  const archiveMatches = useMemo(() => {
    const seen = new Map<string, { item: MediaItem; directed: boolean; acted: boolean }>();
    for (const it of items) {
      const dirs = splitPeople(it.director).map((d) => slugify(d));
      const acts = (it.cast || []).map((c) => slugify(c));
      const isDir = dirs.includes(personSlug);
      const isAct = acts.includes(personSlug);
      if (isDir || isAct) {
        seen.set(it.id, { item: it, directed: isDir, acted: isAct });
      }
    }
    return Array.from(seen.values());
  }, [items, personSlug]);

  // Lookup map to highlight which full-TMDB credits are already in the Archive
  const archiveByTmdbOrKey = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const it of items) {
      if (it.externalId) map.set(it.externalId, it);
      const m = String(it.id || "").match(/-(\d+)$/);
      if (m && it.sourceProvider === "tmdb") {
        map.set(`tmdb_${it.type === "series" ? "tv" : "movie"}_${m[1]}`, it);
      }
      map.set(`${it.type}:${slugify(it.title)}:${it.year}`, it);
    }
    return map;
  }, [items]);

  const counts = useMemo(() => {
    const directed = archiveMatches.filter((m) => m.directed).length;
    const acted = archiveMatches.filter((m) => m.acted).length;
    const watched = archiveMatches.filter((m) => m.item.status === "completed").length;
    const rated = archiveMatches.filter((m) => m.item.communityRating > 0);
    const avg =
      rated.length > 0
        ? rated.reduce((s, m) => s + m.item.communityRating, 0) / rated.length
        : 0;
    return {
      total: archiveMatches.length,
      directed,
      acted,
      watched,
      avgRating: avg,
      watchPct: archiveMatches.length > 0 ? Math.round((watched / archiveMatches.length) * 100) : 0,
    };
  }, [archiveMatches]);

  const filteredArchive = useMemo(() => {
    return archiveMatches
      .filter((m) => {
        if (roleFilter === "directed" && !m.directed) return false;
        if (roleFilter === "acted" && !m.acted) return false;
        if (typeFilter !== "all" && m.item.type !== typeFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "rating") return b.item.communityRating - a.item.communityRating;
        if (sortBy === "title") return a.item.title.localeCompare(b.item.title);
        return b.item.year - a.item.year || b.item.communityRating - a.item.communityRating;
      });
  }, [archiveMatches, roleFilter, typeFilter, sortBy]);

  const filteredTmdb = useMemo(() => {
    if (!tmdbCredits) return [];
    const dedup = new Map<string, PersonCreditItem>();
    for (const c of tmdbCredits) {
      if (roleFilter !== "all" && c.role !== roleFilter) continue;
      if (typeFilter !== "all" && c.type !== typeFilter) continue;
      const k = `${c.type}:${c.tmdbId}`;
      if (!dedup.has(k)) dedup.set(k, c);
    }
    return Array.from(dedup.values()).sort((a, b) => {
      if (sortBy === "rating") return b.communityRating - a.communityRating;
      if (sortBy === "title") return a.title.localeCompare(b.title);
      return (b.year || 0) - (a.year || 0) || b.communityRating - a.communityRating;
    });
  }, [tmdbCredits, roleFilter, typeFilter, sortBy]);

  useEffect(() => {
    if (skipNextResetRef.current) {
      skipNextResetRef.current = false;
      return;
    }
    setVisibleCount(PAGE_SIZE);
  }, [roleFilter, typeFilter, sortBy, useFullTmdb, personSlug]);

  useEffect(() => {
    if (restoredScrollRef.current || items.length === 0) return;
    if (useFullTmdb && loadingCredits) return;
    const targetY = consumeScroll(currentPersonUrl);
    if (targetY !== null && targetY > 0) {
      restoredScrollRef.current = true;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToY(targetY);
        });
      });
    } else if (items.length > 0) {
      restoredScrollRef.current = true;
    }
  }, [items.length, useFullTmdb, loadingCredits, currentPersonUrl]);

  const handleAddCredit = async (c: PersonCreditItem) => {
    const k = `${c.type}:${c.tmdbId}`;
    setAddingKey(k);
    try {
      const res = await fetch(`/api/tmdb/details?id=${c.tmdbId}&type=${c.type}`);
      const data = await res.json();
      if (!res.ok || !data.details) {
        notify("Could not load details from TMDB", "crimson");
        return;
      }
      const d = data.details;
      addMedia({
        title: d.title,
        originalTitle: d.originalTitle,
        type: d.type,
        year: d.year,
        endYear: d.endYear,
        runtimeMinutes: d.runtimeMinutes,
        genres: d.genres,
        director: d.director,
        cast: d.cast,
        country: d.country,
        language: d.language,
        tagline: d.tagline,
        synopsis: d.synopsis,
        posterUrl: d.posterUrl,
        backdropUrl: d.backdropUrl,
        communityRating: d.communityRating,
        externalId: d.externalId,
        sourceProvider: "tmdb",
        seasons: d.seasons,
        status: "archive",
      });
    } catch {
      notify("Network error adding title", "crimson");
    } finally {
      setAddingKey(null);
    }
  };

  const isFav = isFavoriteArtist(personSlug);
  const shownName = profile?.name || displayName;
  const roleLabel =
    counts.directed > 0 && counts.acted > 0
      ? "Director · Actor"
      : counts.directed > 0
      ? "Director / Creator"
      : counts.acted > 0
      ? "Actor"
      : profile?.knownForDepartment || "Artist";

  const [savedArchiveHref, setSavedArchiveHref] = useState("/discover");
  const [savedSearchHref, setSavedSearchHref] = useState("/");

  useEffect(() => {
    setSavedArchiveHref(getLastArchiveUrl("/discover"));
    setSavedSearchHref(getSearchReturnUrl("/"));
  }, []);

  const artistRoleParam = searchParams.get("artistRole");
  const backHref =
    fromParam === "title" && backSlug
      ? `/title/${backSlug}`
      : fromParam === "my-lists"
      ? artistRoleParam === "actors" || artistRoleParam === "actresses" || artistRoleParam === "directors"
        ? `/my-lists?list=artists&role=${artistRoleParam}`
        : "/my-lists?list=artists"
      : fromParam === "search"
      ? savedSearchHref
      : savedArchiveHref;
  const backLabel =
    fromParam === "title"
      ? "Back to Title"
      : fromParam === "my-lists"
      ? "Back to Artists"
      : fromParam === "search"
      ? "Back"
      : "Back to Archive";

  useEffect(() => {
    return registerBackHandler(() => goUp(router, backHref));
  }, [backHref, router]);

  const initials = shownName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  const activeListLen = useFullTmdb ? filteredTmdb.length : filteredArchive.length;
  const remaining = Math.max(0, activeListLen - visibleCount);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={backHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            goUp(router, backHref);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f]"
        >
          <ArrowLeft className="h-4 w-4" /> {backLabel}
        </Link>
      </div>

      {/* Header Card */}
      <section className="retro-card grid grid-cols-1 gap-4 p-4 sm:gap-6 sm:p-7 md:grid-cols-[190px_1fr]">
        <div className="mx-auto w-[216px] shrink-0 sm:w-[190px] md:mx-0 md:w-full">
          <div className="bg-[#f6f0df] p-[7px] shadow-[0_10px_24px_-12px_rgba(42,30,22,0.42)]">
            <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#342821]">
              {profile?.profileUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.profileUrl}
                  alt={shownName}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-3 text-center">
                  {loadingProfile ? (
                    <Loader2 className="h-6 w-6 animate-spin text-[#eae1c9]/70" />
                  ) : (
                    <span className="font-display text-4xl font-extrabold text-[#eae1c9]">
                      {initials || "?"}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-[#342821] px-2.5 py-0.5 font-ticket text-[10px] font-bold uppercase tracking-[0.12em] text-[#eae1c9]">
                  {roleLabel}
                </span>
                {profile?.birthday && (
                  <span className="font-ticket text-[11px] text-[#7d6b5c]">
                    b. {profile.birthday.slice(0, 4)}
                    {profile.deathday ? ` – ${profile.deathday.slice(0, 4)}` : ""}
                    {profile.placeOfBirth ? ` · ${profile.placeOfBirth}` : ""}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  toggleFavoriteArtist({
                    slug: personSlug,
                    name: shownName,
                    role: roleLabel,
                    gender: typeof profile?.gender === "number" ? profile.gender : undefined,
                    knownForDepartment: profile?.knownForDepartment || undefined,
                    profileUrl: profile?.profileUrl,
                    tmdbId: profile?.tmdbId,
                  })
                }
                className={`inline-flex h-9 items-center gap-1.5 px-4 text-xs font-bold transition-colors ${
                  isFav
                    ? "bg-[#bf574f] text-[#f6f0df] hover:bg-[#9c423b]"
                    : "border border-[#5c4b3f]/35 bg-[#eae1c9] text-[#342821] hover:border-[#bf574f] hover:text-[#bf574f]"
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${isFav ? "fill-current" : ""}`} />
                {isFav ? "In Artists" : "Favorite Artist"}
              </button>
            </div>

            <h1 className="font-display text-2xl font-extrabold text-[#bf574f] sm:text-5xl">
              {shownName}
            </h1>

            {profile?.biography && (
              <div className="max-w-3xl space-y-1">
                <p
                  className={`text-sm leading-relaxed text-[#342821]/90 ${
                    bioExpanded ? "" : "line-clamp-3"
                  }`}
                >
                  {profile.biography}
                </p>
                {profile.biography.length > 260 && (
                  <button
                    type="button"
                    onClick={() => setBioExpanded((e) => !e)}
                    className="font-ticket text-[10px] font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f]"
                  >
                    {bioExpanded ? "Show less" : "Read more"}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Personal Archive Mini-Stats */}
          <div className="grid grid-cols-2 gap-4 border-t border-dashed border-[#5c4b3f]/30 pt-4 sm:grid-cols-4">
            <div>
              <span className="block font-ticket text-[9px] uppercase tracking-[0.12em] text-[#7d6b5c]">
                In Archive
              </span>
              <span className="font-display text-2xl font-extrabold text-[#342821]">
                {counts.total}
              </span>
            </div>
            <div>
              <span className="block font-ticket text-[9px] uppercase tracking-[0.12em] text-[#7d6b5c]">
                Watched
              </span>
              <span className="font-display text-2xl font-extrabold text-[#3f7d7e]">
                {counts.watched}
                <span className="ml-1 font-ticket text-xs font-semibold text-[#7d6b5c]">
                  ({counts.watchPct}%)
                </span>
              </span>
            </div>
            <div>
              <span className="block font-ticket text-[9px] uppercase tracking-[0.12em] text-[#7d6b5c]">
                Avg TMDB
              </span>
              <span className="inline-flex items-center gap-1 font-display text-2xl font-extrabold text-[#bf574f]">
                {counts.avgRating > 0 ? counts.avgRating.toFixed(1) : "—"}
              </span>
            </div>
            <div className="flex flex-col justify-center">
              <span className="mb-1.5 flex justify-between font-ticket text-[9px] uppercase text-[#7d6b5c]">
                <span>Progress</span>
                <span>
                  {counts.watched}/{counts.total}
                </span>
              </span>
              <div className="h-2 w-full bg-[#ded2b4]">
                <div
                  className="h-full bg-[#3f7d7e] transition-all duration-300"
                  style={{ width: `${counts.watchPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Controls Bar */}
      <div className="retro-card flex flex-row items-center justify-between gap-2 p-2.5 sm:flex-wrap sm:gap-3 sm:p-4">
        <div className="flex flex-nowrap items-center gap-1 sm:flex-wrap sm:gap-2">
          {([
            ["all", "All"],
            ["directed", "Directed"],
            ["acted", "Acted In"],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setRoleFilter(val)}
              className={`ribbon-pill whitespace-nowrap max-sm:!h-7 max-sm:!pl-2 max-sm:!pr-3.5 max-sm:!text-[10px] ${
                roleFilter === val
                  ? "bg-[#342821] text-[#f6f0df]"
                  : "bg-[#62a5a6] text-[#f6f0df] hover:bg-[#3f7d7e]"
              }`}
            >
              {label}
            </button>
          ))}

          <div className="mx-1 hidden h-5 w-px bg-[#5c4b3f]/25 sm:block" />

          {([
            ["all", "All Types"],
            ["movie", "Movies"],
            ["series", "Series"],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTypeFilter(val)}
              className={`ribbon-pill max-sm:!hidden sm:inline-flex ${
                typeFilter === val
                  ? "bg-[#bf574f] text-[#f6f0df]"
                  : "bg-[#eae1c9] text-[#5c4b3f] hover:bg-[#dcd0b2]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 flex-nowrap items-center justify-end gap-2 sm:flex-wrap sm:gap-3">
          <div className="hidden sm:block">
            <RetroSelect
              value={sortBy}
              onChange={(v) => setSortBy(v as "year" | "rating" | "title")}
              className="w-[172px]"
              ariaLabel="Sort filmography"
              options={[
                { value: "year", label: "Sort: Release Year" },
                { value: "rating", label: "Sort: Highest Rated" },
                { value: "title", label: "Sort: A – Z" },
              ]}
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={useFullTmdb}
            onClick={() => setUseFullTmdb((v) => !v)}
            className="flex shrink-0 items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.03em] text-[#5c4b3f] sm:gap-2 sm:text-[11px] sm:tracking-[0.06em]"
          >
            <span className={!useFullTmdb ? "text-[#342821]" : "opacity-55"}>
              Archive
            </span>
            <span
              className={`relative inline-flex h-[18px] w-8 items-center rounded-full transition-colors sm:h-6 sm:w-11 ${
                useFullTmdb ? "bg-[#3f7d7e]" : "bg-[#342821]"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-[#f6f0df] transition-transform sm:h-4 sm:w-4 ${
                  useFullTmdb ? "translate-x-[17px] sm:translate-x-6" : "translate-x-0.5 sm:translate-x-1"
                }`}
              />
            </span>
            <span
              className={`inline-flex items-center gap-0.5 sm:gap-1 ${
                useFullTmdb ? "text-[#3f7d7e]" : "opacity-55"
              }`}
            >
              <Sparkles className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
              <span className="hidden sm:inline">Full </span>TMDB
            </span>
          </button>
        </div>
      </div>

      {/* Results Grid */}
      {!useFullTmdb ? (
        filteredArchive.length === 0 ? (
          <div className="retro-card px-6 py-14 text-center">
            <p className="font-display text-2xl font-bold text-[#342821]">
              No matching titles in your Archive
            </p>
            <button
              type="button"
              onClick={() => setUseFullTmdb(true)}
              className="ribbon-btn ribbon-btn-teal mt-4"
            >
              <Sparkles className="h-3.5 w-3.5" /> Check Full TMDB Filmography
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
              {filteredArchive.slice(0, visibleCount).map((m) => (
                <div
                  key={m.item.id}
                  onClickCapture={() => {
                    saveScroll(currentPersonUrl);
                    saveLastPersonUrl(personSlug, currentPersonUrl);
                    saveNavState(personStateKey, { url: currentPersonUrl, visibleCount });
                  }}
                >
                  <MediaCard
                    item={m.item}
                    showStatus
                    href={`/title/${m.item.slug}?from=person&person=${encodeURIComponent(personSlug)}&name=${encodeURIComponent(shownName)}`}
                  />
                </div>
              ))}
            </div>
            {remaining > 0 && (
              <div className="flex flex-col items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="ribbon-btn ribbon-btn-teal"
                >
                  Show {Math.min(PAGE_SIZE, remaining)} More ({remaining} remaining)
                </button>
                <p className="font-ticket text-[10px] text-[#7d6b5c]">
                  Showing {Math.min(visibleCount, filteredArchive.length)} of {filteredArchive.length}
                </p>
              </div>
            )}
          </div>
        )
      ) : loadingCredits ? (
        <div className="retro-card flex items-center justify-center gap-2 px-6 py-16 text-sm text-[#5c4b3f]">
          <Loader2 className="h-4 w-4 animate-spin text-[#3f7d7e]" />
          Loading full TMDB filmography...
        </div>
      ) : filteredTmdb.length === 0 ? (
        <div className="retro-card px-6 py-14 text-center">
          <p className="font-display text-2xl font-bold text-[#342821]">
            No matching TMDB credits found
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredTmdb.slice(0, visibleCount).map((c) => {
              const existing =
                archiveByTmdbOrKey.get(c.externalId) ||
                archiveByTmdbOrKey.get(`${c.type}:${slugify(c.title)}:${c.year}`);
              if (existing) {
                return (
                  <div
                    key={`${c.type}:${c.tmdbId}`}
                    onClickCapture={() => {
                      saveScroll(currentPersonUrl);
                      saveLastPersonUrl(personSlug, currentPersonUrl);
                      saveNavState(personStateKey, { url: currentPersonUrl, visibleCount });
                    }}
                  >
                    <MediaCard
                      item={existing}
                      showStatus
                      href={`/title/${existing.slug}?from=person&person=${encodeURIComponent(personSlug)}&name=${encodeURIComponent(shownName)}`}
                    />
                  </div>
                );
              }
              const k = `${c.type}:${c.tmdbId}`;
              return (
                <div key={k} className="group flex flex-col">
                  <div className="relative bg-[#f6f0df] p-[7px] shadow-[0_10px_24px_-12px_rgba(42,30,22,0.36)]">
                    <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#2b221c]">
                      {c.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={c.posterUrl}
                          alt={c.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover object-center opacity-90"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center p-3 text-center font-display text-sm font-bold text-[#eae1c9]">
                          {c.title}
                        </div>
                      )}
                      {c.communityRating > 0 && (
                        <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 bg-[#f6f0df] px-1.5 py-0.5 shadow-sm">
                          <Star className="h-2.5 w-2.5 fill-[#bf574f] text-[#bf574f]" />
                          <span className="font-ticket text-[10px] font-bold text-[#342821]">
                            {c.communityRating.toFixed(1)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-display text-[14px] font-bold text-[#342821]">
                        {c.title}
                      </span>
                      <span className="shrink-0 font-ticket text-[10px] text-[#7d6b5c]">
                        {c.year || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-[#5c4b3f]">
                        {c.creditLabel}
                      </span>
                      <button
                        type="button"
                        disabled={addingKey !== null}
                        onClick={() => handleAddCredit(c)}
                        className="inline-flex shrink-0 items-center gap-1 bg-[#3f7d7e] px-2 py-0.5 font-ticket text-[9px] font-bold uppercase text-[#f6f0df] hover:bg-[#2e5d5e] disabled:opacity-50"
                      >
                        {addingKey === k ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Plus className="h-2.5 w-2.5" />
                        )}
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {remaining > 0 && (
            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="ribbon-btn ribbon-btn-teal"
              >
                Show {Math.min(PAGE_SIZE, remaining)} More ({remaining} remaining)
              </button>
              <p className="font-ticket text-[10px] text-[#7d6b5c]">
                Showing {Math.min(visibleCount, filteredTmdb.length)} of {filteredTmdb.length}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function PersonPage() {
  return (
    <Suspense fallback={null}>
      <PersonContent />
    </Suspense>
  );
}
