import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  CATALOG_CHUNK_SIZE,
  sanitizeCatalogItem,
  sanitizeListArray,
} from "@/lib/catalog-sanitize";
import { CATALOG_VERSION } from "@/lib/seed-data";
import type { CustomList, MediaItem } from "@/types/media";

function verifyPassword(submitted: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !submitted) return false;
  const a = Buffer.from(submitted);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      mode?: "verify" | "publish_diff";
      password?: string;
      upsertedItems?: MediaItem[];
      removedItemIds?: string[];
      lists?: CustomList[] | null;
      editorLists?: CustomList[] | null;
    };

    const expected = process.env.ADMIN_PASSWORD;
    if (!expected) {
      return NextResponse.json(
        { error: "ADMIN_PASSWORD is not configured on the server." },
        { status: 500 }
      );
    }

    const password = typeof body.password === "string" ? body.password : "";
    if (!verifyPassword(password)) {
      await new Promise((r) => setTimeout(r, 600));
      return NextResponse.json({ error: "Wrong password." }, { status: 401 });
    }

    const db = getAdminDb();

    if (body.mode === "verify") {
      return NextResponse.json({
        ok: true,
        firestoreConfigured: Boolean(db),
      });
    }

    if (body.mode !== "publish_diff") {
      return NextResponse.json(
        { error: "Only diff-only publishing (mode: publish_diff) is supported." },
        { status: 400 }
      );
    }

    if (!db) {
      return NextResponse.json(
        {
          error:
            "FIREBASE_SERVICE_ACCOUNT_KEY is not configured yet. Add it in Vercel & .env.local to publish live.",
        },
        { status: 500 }
      );
    }

    const upsertedRaw = Array.isArray(body.upsertedItems) ? body.upsertedItems : [];
    const removedIds = new Set(
      Array.isArray(body.removedItemIds) ? body.removedItemIds : []
    );
    const hasListsUpdate = Array.isArray(body.lists);
    const hasEditorsUpdate = Array.isArray(body.editorLists);

    if (
      upsertedRaw.length === 0 &&
      removedIds.size === 0 &&
      !hasListsUpdate &&
      !hasEditorsUpdate
    ) {
      return NextResponse.json({
        ok: true,
        unchanged: true,
        writtenDocs: 0,
      });
    }

    const col = db.collection("catalog");
    const metaSnap = await col.doc("meta").get();
    const metaData = metaSnap.exists
      ? (metaSnap.data() as {
          version?: number;
          chunkCount?: number;
          itemCount?: number;
          franchiseCount?: number;
          editorListCount?: number;
          removedIds?: string[];
        })
      : {};

    const prevVersion = Number(metaData.version) || CATALOG_VERSION;
    const prevChunkCount = Math.max(0, Number(metaData.chunkCount) || 0);
    const mergedRemovedIds = Array.from(
      new Set([
        ...(Array.isArray(metaData.removedIds) ? metaData.removedIds : []),
        ...Array.from(removedIds),
      ])
    ).filter((id) => !upsertedRaw.some((it) => it.id === id));

    // Load existing chunks once to apply diff cleanly & write only changed chunks
    const existingChunkSnaps = await Promise.all(
      Array.from({ length: prevChunkCount }, (_, i) => col.doc(`items_${i}`).get())
    );
    const existingChunkJsons: string[] = existingChunkSnaps.map((s) =>
      JSON.stringify((s.data() as { items?: MediaItem[] } | undefined)?.items || [])
    );

    const itemMap = new Map<string, MediaItem>();
    for (const snap of existingChunkSnaps) {
      const arr = (snap.data() as { items?: MediaItem[] } | undefined)?.items;
      if (!Array.isArray(arr)) continue;
      for (const it of arr) {
        if (!removedIds.has(it.id)) {
          itemMap.set(it.id, it);
        }
      }
    }

    const sanitizedUpserts = upsertedRaw.map(sanitizeCatalogItem);
    for (const it of sanitizedUpserts) {
      // Remove any existing item that shares the same externalId under a different id
      if (it.externalId) {
        for (const [existingId, existingItem] of itemMap.entries()) {
          if (existingId !== it.id && existingItem.externalId === it.externalId) {
            itemMap.delete(existingId);
          }
        }
      }
      itemMap.set(it.id, it);
    }

    const finalItems = Array.from(itemMap.values());
    if (finalItems.length === 0) {
      return NextResponse.json(
        { error: "Cannot publish an empty archive." },
        { status: 400 }
      );
    }

    const validItemIds = new Set(finalItems.map((i) => i.id));
    const nextVersion = Math.max(prevVersion, CATALOG_VERSION) + 1;
    const now = new Date().toISOString();

    const batch = db.batch();
    let writtenDocs = 0;

    // Re-chunk and write ONLY chunks whose items actually changed
    const nextChunks: MediaItem[][] = [];
    for (let i = 0; i < finalItems.length; i += CATALOG_CHUNK_SIZE) {
      nextChunks.push(finalItems.slice(i, i + CATALOG_CHUNK_SIZE));
    }

    nextChunks.forEach((chunk, idx) => {
      const serialized = JSON.stringify(chunk);
      if (existingChunkJsons[idx] !== serialized) {
        batch.set(col.doc(`items_${idx}`), { items: chunk, version: nextVersion });
        writtenDocs += 1;
      }
    });

    for (let idx = nextChunks.length; idx < prevChunkCount; idx++) {
      batch.delete(col.doc(`items_${idx}`));
      writtenDocs += 1;
    }

    let finalFranchiseCount = Number(metaData.franchiseCount) || 0;
    if (hasListsUpdate) {
      const cleanLists = sanitizeListArray(body.lists as CustomList[], validItemIds);
      finalFranchiseCount = cleanLists.length;
      batch.set(col.doc("franchises"), { lists: cleanLists, version: nextVersion });
      writtenDocs += 1;
    }

    let finalEditorCount = Number(metaData.editorListCount) || 0;
    let savedEditorLists: CustomList[] | undefined;
    if (hasEditorsUpdate) {
      savedEditorLists = sanitizeListArray(body.editorLists as CustomList[], validItemIds);
      finalEditorCount = savedEditorLists.length;
      batch.set(col.doc("editors"), { lists: savedEditorLists, version: nextVersion });
      writtenDocs += 1;
    }

    batch.set(col.doc("meta"), {
      version: nextVersion,
      chunkCount: nextChunks.length,
      itemCount: finalItems.length,
      franchiseCount: finalFranchiseCount,
      editorListCount: finalEditorCount,
      ...(mergedRemovedIds.length > 0 ? { removedIds: mergedRemovedIds } : {}),
      updatedAt: now,
    });
    writtenDocs += 1;

    await batch.commit();

    return NextResponse.json({
      ok: true,
      version: nextVersion,
      itemCount: finalItems.length,
      franchiseCount: finalFranchiseCount,
      editorListCount: finalEditorCount,
      ...(savedEditorLists ? { editorLists: savedEditorLists } : {}),
      upsertedCount: sanitizedUpserts.length,
      removedCount: removedIds.size,
      writtenDocs,
      updatedAt: now,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Publish failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
