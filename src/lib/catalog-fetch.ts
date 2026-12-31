import type { CustomList, MediaItem } from "@/types/media";

export interface RemoteCatalogPayload {
  configured: boolean;
  exists: boolean;
  version: number;
  chunkCount: number;
  items: MediaItem[];
  lists: CustomList[];
  editorLists: CustomList[];
}

export interface RemoteCatalogMeta {
  configured?: boolean;
  exists?: boolean;
  version?: number;
  chunkCount?: number;
  removedIds?: string[];
}

/**
 * Fetches the full remote Firestore catalog safely via small parallel chunks
 * so responses always stay far under Vercel's 4.5 MB serverless limit even
 * with 5,000–50,000+ movies.
 */
export async function fetchRemoteCatalogChunked(
  prefetchedMeta?: RemoteCatalogMeta
): Promise<RemoteCatalogPayload | null> {
  let meta: RemoteCatalogMeta | undefined = prefetchedMeta;
  if (!meta) {
    const metaRes = await fetch("/api/catalog/latest?meta=1", { cache: "no-store" });
    if (!metaRes.ok) return null;
    meta = (await metaRes.json()) as RemoteCatalogMeta;
  }
  if (!meta.configured) return null;
  if (!meta.exists) {
    return {
      configured: true,
      exists: false,
      version: Number(meta.version) || 0,
      chunkCount: 0,
      items: [],
      lists: [],
      editorLists: [],
    };
  }

  const version = Number(meta.version) || 0;
  const chunkCount = Math.max(0, Number(meta.chunkCount) || 0);
  const vQuery = version > 0 ? `&v=${version}` : "";

  const extrasPromise = fetch(`/api/catalog/latest?extras=1${vQuery}`).then(
    async (r) => {
      if (!r.ok) return { lists: [] as CustomList[], editorLists: [] as CustomList[] };
      return (await r.json()) as { lists?: CustomList[]; editorLists?: CustomList[] };
    }
  );

  // Fetch chunks in parallel batches of 6 so mobile browsers stay snappy
  const items: MediaItem[] = [];
  const batchSize = 6;
  for (let start = 0; start < chunkCount; start += batchSize) {
    const indices = Array.from(
      { length: Math.min(batchSize, chunkCount - start) },
      (_, k) => start + k
    );
    const batchResults = await Promise.all(
      indices.map(async (idx) => {
        const res = await fetch(`/api/catalog/latest?chunk=${idx}${vQuery}`);
        if (!res.ok) throw new Error(`Failed loading catalog chunk ${idx}`);
        const data = (await res.json()) as { items?: MediaItem[] };
        return Array.isArray(data.items) ? data.items : [];
      })
    );
    for (const chunkItems of batchResults) {
      items.push(...chunkItems);
    }
  }

  const extras = await extrasPromise;
  return {
    configured: true,
    exists: true,
    version,
    chunkCount,
    items,
    lists: Array.isArray(extras.lists) ? extras.lists : [],
    editorLists: Array.isArray(extras.editorLists) ? extras.editorLists : [],
  };
}
