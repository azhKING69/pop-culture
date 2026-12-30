import type { CustomList, DiaryEntry, MediaItem, UserSettings } from "@/types/media";
import catalogSeed from "@/lib/catalog-seed.json";

export const CATALOG_VERSION: number = catalogSeed.catalogVersion;

export const DEFAULT_SETTINGS: UserSettings = {
  displayName: "Curator",
  archiveTitle: "pop-culture",
  defaultSort: "year",
  showCommunityRatings: true,
  enableFilmGrain: false,
  activeProvider: "local",
  tmdbApiKey: "",
  omdbApiKey: "",
};

export const SEED_ITEMS: MediaItem[] = catalogSeed.items as MediaItem[];

export const SEED_DIARY: DiaryEntry[] = [];

export const SEED_LISTS: CustomList[] = catalogSeed.lists as CustomList[];
