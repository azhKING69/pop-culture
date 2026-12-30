import type { MediaItem, MediaType } from "@/types/media";

/**
 * Clean abstraction layer for external catalog / metadata providers.
 * When you're ready to plug in TMDB, OMDb, Trakt, or a Postgres backend,
 * implement this interface and register it in `getProvider()`.
 */
export interface ProviderSearchResult {
  externalId: string;
  provider: "tmdb" | "omdb" | "manual";
  title: string;
  year: number;
  type: MediaType;
  director?: string;
  posterUrl?: string;
  overview?: string;
  rating?: number;
}

export interface MetadataProvider {
  id: "local" | "tmdb" | "omdb";
  label: string;
  configured: boolean;
  search(query: string, type?: MediaType): Promise<ProviderSearchResult[]>;
  fetchDetails(externalId: string, type: MediaType): Promise<Partial<MediaItem> | null>;
}

export const localProvider: MetadataProvider = {
  id: "local",
  label: "Local Archive",
  configured: true,
  async search() {
    // Local search runs synchronously inside ArchiveContext for instant UX.
    return [];
  },
  async fetchDetails() {
    return null;
  },
};

export function createPlaceholderRemoteProvider(
  id: "tmdb" | "omdb",
  apiKey?: string
): MetadataProvider {
  return {
    id,
    label: id === "tmdb" ? "TMDB Catalog API" : "OMDb API",
    configured: Boolean(apiKey && apiKey.trim().length > 0),
    async search() {
      // Integration point: wire server route `/api/providers/[provider]/search`
      return [];
    },
    async fetchDetails() {
      // Integration point: wire server route `/api/providers/[provider]/details`
      return null;
    },
  };
}
