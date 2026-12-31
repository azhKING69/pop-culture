import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { CATALOG_VERSION } from "@/lib/seed-data";
import type { CustomList, MediaItem } from "@/types/media";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const metaOnly = sp.get("meta") === "1";
  const chunkParam = sp.get("chunk");
  const extrasOnly = sp.get("extras") === "1";
  const providersOnly = sp.get("providers") === "1";
  const versionPin = sp.get("v");

  const db = getAdminDb();

  if (!db) {
    return NextResponse.json(
      { configured: false, version: CATALOG_VERSION },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // Immutable versioned chunks are cached at Vercel's edge CDN (bom1) so 100k+ visitors cost ~0 DB reads
  const chunkCacheHeader = versionPin
    ? "public, s-maxage=86400, stale-while-revalidate=604800"
    : "no-store";

  try {
    // 1. Single chunk fetch (stays ~200 KB — way below Vercel's 4.5 MB limit forever)
    if (chunkParam !== null) {
      const idx = parseInt(chunkParam, 10);
      if (Number.isNaN(idx) || idx < 0 || idx > 500) {
        return NextResponse.json({ error: "Invalid chunk index" }, { status: 400 });
      }
      const snap = await db.collection("catalog").doc(`items_${idx}`).get();
      const data = snap.data() as { items?: MediaItem[]; version?: number } | undefined;
      return NextResponse.json(
        {
          index: idx,
          version: Number(data?.version) || CATALOG_VERSION,
          items: Array.isArray(data?.items) ? data.items : [],
        },
        { headers: { "Cache-Control": chunkCacheHeader } }
      );
    }

    // 2. Franchises + Editor's fetch (separate small doc)
    if (extrasOnly) {
      const col = db.collection("catalog");
      const [franchisesSnap, editorsSnap] = await Promise.all([
        col.doc("franchises").get(),
        col.doc("editors").get(),
      ]);
      const franchisesData = franchisesSnap.data() as { lists?: CustomList[] } | undefined;
      const editorsData = editorsSnap.data() as { lists?: CustomList[] } | undefined;
      return NextResponse.json(
        {
          lists: Array.isArray(franchisesData?.lists) ? franchisesData.lists : [],
          editorLists: Array.isArray(editorsData?.lists) ? editorsData.lists : [],
        },
        { headers: { "Cache-Control": chunkCacheHeader } }
      );
    }

    // 2.5 Shared India Watch Providers compact map (served once from edge CDN — 0 TMDB traffic per visitor)
    if (providersOnly) {
      const snap = await db.collection("catalog").doc("providers_in").get();
      const data = snap.data() as {
        region?: string;
        dict?: string[];
        map?: Record<string, number[]>;
        updatedAt?: string;
      } | undefined;
      return NextResponse.json(
        {
          region: data?.region || "IN",
          dict: Array.isArray(data?.dict) ? data.dict : [],
          map: data?.map && typeof data.map === "object" ? data.map : {},
          updatedAt: data?.updatedAt || null,
        },
        { headers: { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400" } }
      );
    }

    // 3. Meta fetch (tiny ~123-byte read)
    const metaSnap = await db.collection("catalog").doc("meta").get();
    if (!metaSnap.exists) {
      return NextResponse.json(
        { configured: true, exists: false, version: CATALOG_VERSION },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const meta = metaSnap.data() as {
      version?: number;
      chunkCount?: number;
      itemCount?: number;
      franchiseCount?: number;
      editorListCount?: number;
      removedIds?: string[];
      updatedAt?: string;
    };

    const version = Number(meta.version) || CATALOG_VERSION;
    const chunkCount = Math.max(0, Number(meta.chunkCount) || 0);
    const removedIds = Array.isArray(meta.removedIds) ? meta.removedIds : [];

    if (metaOnly) {
      return NextResponse.json(
        {
          configured: true,
          exists: true,
          version,
          chunkCount,
          itemCount: meta.itemCount ?? 0,
          franchiseCount: meta.franchiseCount ?? 0,
          editorListCount: meta.editorListCount ?? 0,
          ...(removedIds.length > 0 ? { removedIds } : {}),
          updatedAt: meta.updatedAt || null,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // 4. Legacy full fetch (safe only when catalog fits well under Vercel's 4.5 MB limit)
    if (chunkCount > 12) {
      return NextResponse.json(
        {
          configured: true,
          exists: true,
          chunked: true,
          version,
          chunkCount,
          itemCount: meta.itemCount ?? 0,
          franchiseCount: meta.franchiseCount ?? 0,
          editorListCount: meta.editorListCount ?? 0,
          updatedAt: meta.updatedAt || null,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const col = db.collection("catalog");
    const [franchisesSnap, editorsSnap, ...chunkSnaps] = await Promise.all([
      col.doc("franchises").get(),
      col.doc("editors").get(),
      ...Array.from({ length: chunkCount }, (_, i) => col.doc(`items_${i}`).get()),
    ]);

    const items: MediaItem[] = [];
    for (const snap of chunkSnaps) {
      const data = snap.data() as { items?: MediaItem[] } | undefined;
      if (Array.isArray(data?.items)) items.push(...data.items);
    }

    const franchisesData = franchisesSnap.data() as { lists?: CustomList[] } | undefined;
    const editorsData = editorsSnap.data() as { lists?: CustomList[] } | undefined;

    return NextResponse.json(
      {
        configured: true,
        exists: true,
        version,
        chunkCount,
        updatedAt: meta.updatedAt || null,
        items,
        lists: Array.isArray(franchisesData?.lists) ? franchisesData.lists : [],
        editorLists: Array.isArray(editorsData?.lists) ? editorsData.lists : [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read catalog";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
