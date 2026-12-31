import type { MediaItem, SeasonItem } from "@/types/media";

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

export function splitPeople(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "—" && s.toLowerCase() !== "unknown");
}

export function formatRuntime(minutes: number): string {
  if (!minutes || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatDateLong(isoDate: string | null | undefined): string {
  if (!isoDate) return "Unscheduled";
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMonthHeading(isoMonth: string): string {
  const [y, m] = isoMonth.split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(d.getTime())) return isoMonth;
  return d.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function getSeriesProgress(item: MediaItem): {
  watched: number;
  total: number;
  percent: number;
  nextEpisode: { season: number; episode: number; title: string } | null;
} {
  if (item.type !== "series" || !item.seasons || item.seasons.length === 0) {
    return {
      watched: item.status === "completed" ? 1 : 0,
      total: 1,
      percent: item.status === "completed" ? 100 : 0,
      nextEpisode: null,
    };
  }
  let watched = 0;
  let total = 0;
  let nextEpisode: { season: number; episode: number; title: string } | null = null;

  for (const season of item.seasons) {
    for (const ep of season.episodes) {
      total += 1;
      if (ep.watched) {
        watched += 1;
      } else if (!nextEpisode) {
        nextEpisode = { season: season.number, episode: ep.number, title: ep.title };
      }
    }
  }
  const percent = total > 0 ? Math.round((watched / total) * 100) : 0;
  return { watched, total, percent, nextEpisode };
}

export function getItemWatchedMinutes(item: MediaItem): number {
  const rewatchMult = Math.max(1, 1 + (item.rewatchCount || 0));
  if (item.type === "movie") {
    return item.status === "completed" ? item.runtimeMinutes * rewatchMult : 0;
  }
  if (!item.seasons || item.seasons.length === 0) {
    return item.status === "completed" ? item.runtimeMinutes * 8 * rewatchMult : 0;
  }
  let mins = 0;
  for (const s of item.seasons) {
    for (const ep of s.episodes) {
      if (ep.watched) mins += ep.runtimeMinutes || item.runtimeMinutes;
    }
  }
  return item.status === "completed" ? mins * rewatchMult : mins;
}

export function getNextCatalogNo(items: MediaItem[]): string {
  const max = items.reduce((acc, item) => {
    const n = parseInt(item.catalogNo, 10);
    return Number.isNaN(n) ? acc : Math.max(acc, n);
  }, 0);
  return String(max + 1).padStart(3, "0");
}

export function buildEmptySeasons(count: number, episodesPerSeason: number, startYear: number, avgRuntime: number): SeasonItem[] {
  return Array.from({ length: count }, (_, sIdx) => ({
    number: sIdx + 1,
    title: `Season ${sIdx + 1}`,
    year: startYear + sIdx,
    episodes: Array.from({ length: episodesPerSeason }, (_, eIdx) => ({
      number: eIdx + 1,
      title: `Episode ${eIdx + 1}`,
      runtimeMinutes: avgRuntime,
      watched: false,
    })),
  }));
}

export function formatMinutesToDaysHours(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  if (days > 0) return `${days}d ${remHrs}h`;
  return `${hrs}h`;
}

export function getDecade(year: number): string {
  return `${Math.floor(year / 10) * 10}s`;
}
