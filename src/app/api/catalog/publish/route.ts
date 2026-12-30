import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { CATALOG_CHUNK_SIZE, sanitizeCatalogPayload } from "@/lib/catalog-sanitize";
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
      mode?: "verify" | "publish";
      password?: string;
      items?: MediaItem[];
      lists?: CustomList[];
      userLists?: CustomList[];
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

    if (!db) {
      return NextResponse.json(
        {
          error:
            "FIREBASE_SERVICE_ACCOUNT_KEY is not configured yet. Add it in Vercel & .env.local to publish live.",
        },
        { status: 500 }
      );
    }

    const { items, lists, editorLists } = sanitizeCatalogPayload(
      body.items || [],
      body.lists || [],
      body.userLists || []
    );
    if (items.length === 0) {
      return NextResponse.json(
        { error: "Cannot publish an empty archive." },
        { status: 400 }
      );
    }

    const col = db.collection("catalog");
    const metaSnap = await col.doc("meta").get();
    const prevVersion = metaSnap.exists
      ? Number((metaSnap.data() as { version?: number }).version) || CATALOG_VERSION
      : CATALOG_VERSION;
    const prevChunks = metaSnap.exists
      ? Math.max(0, Number((metaSnap.data() as { chunkCount?: number }).chunkCount) || 0)
      : 0;

    const nextVersion = Math.max(prevVersion, CATALOG_VERSION) + 1;
    const now = new Date().toISOString();

    const chunks: MediaItem[][] = [];
    for (let i = 0; i < items.length; i += CATALOG_CHUNK_SIZE) {
      chunks.push(items.slice(i, i + CATALOG_CHUNK_SIZE));
    }

    const batch = db.batch();
    chunks.forEach((chunk, idx) => {
      batch.set(col.doc(`items_${idx}`), { items: chunk, version: nextVersion });
    });

    for (let idx = chunks.length; idx < prevChunks; idx++) {
      batch.delete(col.doc(`items_${idx}`));
    }

    batch.set(col.doc("franchises"), { lists, version: nextVersion });
    batch.set(col.doc("editors"), { lists: editorLists, version: nextVersion });
    batch.set(col.doc("meta"), {
      version: nextVersion,
      chunkCount: chunks.length,
      itemCount: items.length,
      franchiseCount: lists.length,
      editorListCount: editorLists.length,
      updatedAt: now,
    });

    await batch.commit();

    return NextResponse.json({
      ok: true,
      version: nextVersion,
      itemCount: items.length,
      franchiseCount: lists.length,
      editorListCount: editorLists.length,
      editorLists,
      updatedAt: now,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Publish failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
