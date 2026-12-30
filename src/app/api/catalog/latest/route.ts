import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { CATALOG_VERSION } from "@/lib/seed-data";
import type { CustomList, MediaItem } from "@/types/media";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const metaOnly = req.nextUrl.searchParams.get("meta") === "1";
  const db = getAdminDb();

  if (!db) {
    return NextResponse.json(
      {
        configured: false,
        version: CATALOG_VERSION,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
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
      updatedAt?: string;
    };

    const version = Number(meta.version) || CATALOG_VERSION;

    if (metaOnly) {
      return NextResponse.json(
        {
          configured: true,
          exists: true,
          version,
          itemCount: meta.itemCount ?? 0,
          franchiseCount: meta.franchiseCount ?? 0,
          editorListCount: meta.editorListCount ?? 0,
          updatedAt: meta.updatedAt || null,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const chunkCount = Math.max(0, Number(meta.chunkCount) || 0);
    const col = db.collection("catalog");
    const [franchisesSnap, editorsSnap, ...chunkSnaps] = await Promise.all([
      col.doc("franchises").get(),
      col.doc("editors").get(),
      ...Array.from({ length: chunkCount }, (_, i) => col.doc(`items_${i}`).get()),
    ]);

    const items: MediaItem[] = [];
    for (const snap of chunkSnaps) {
      const data = snap.data() as { items?: MediaItem[] } | undefined;
      if (Array.isArray(data?.items)) {
        items.push(...data.items);
      }
    }

    const franchisesData = franchisesSnap.data() as { lists?: CustomList[] } | undefined;
    const lists = Array.isArray(franchisesData?.lists) ? franchisesData.lists : [];

    const editorsData = editorsSnap.data() as { lists?: CustomList[] } | undefined;
    const editorLists = Array.isArray(editorsData?.lists) ? editorsData.lists : [];

    return NextResponse.json(
      {
        configured: true,
        exists: true,
        version,
        updatedAt: meta.updatedAt || null,
        items,
        lists,
        editorLists,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read catalog";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
