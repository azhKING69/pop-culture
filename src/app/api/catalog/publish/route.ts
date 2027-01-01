import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  CATALOG_CHUNK_SIZE,
  sanitizeCatalogItem,
  sanitizeListArray,
} from "@/lib/catalog-sanitize";
import { hashEditorProfile, summarizeEditorProfile } from "@/lib/editor-profile";
import { CATALOG_VERSION } from "@/lib/seed-data";
import type { CustomList, EditorProfileSnapshot, MediaItem } from "@/types/media";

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
      mode?: "verify" | "load_profile" | "save_profile" | "publish_diff";
      password?: string;
      upsertedItems?: MediaItem[];
      removedItemIds?: string[];
      lists?: CustomList[] | null;
      editorLists?: CustomList[] | null;
      editorProfile?: EditorProfileSnapshot | null;
      baseProfileVersion?: number | null;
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
      if (!db) {
        return NextResponse.json({
          ok: true,
          firestoreConfigured: false,
          profileMeta: summarizeEditorProfile(null),
        });
      }
      const profileSnap = await db.collection("catalog").doc("editor_profile").get();
      const profileData = profileSnap.exists
        ? (profileSnap.data() as EditorProfileSnapshot)
        : null;
      return NextResponse.json({
        ok: true,
        firestoreConfigured: true,
        profileMeta: summarizeEditorProfile(profileData),
        profileHash: hashEditorProfile(profileData),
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

    const col = db.collection("catalog");

    // Password-protected pull of the Editor's private profile (diary, ratings, lists, artists, progress)
    if (body.mode === "load_profile") {
      const profileSnap = await col.doc("editor_profile").get();
      if (!profileSnap.exists) {
        return NextResponse.json({
          ok: true,
          exists: false,
          profile: null,
          profileMeta: summarizeEditorProfile(null),
        });
      }
      const profile = profileSnap.data() as EditorProfileSnapshot;
      return NextResponse.json({
        ok: true,
        exists: true,
        profile,
        profileMeta: summarizeEditorProfile(profile),
        profileHash: hashEditorProfile(profile),
      });
    }

    // Password-protected save of ONLY the Editor's private profile (with optimistic version check)
    if (body.mode === "save_profile") {
      const incoming = body.editorProfile;
      if (!incoming || !Array.isArray(incoming.itemStates)) {
        return NextResponse.json({ error: "Missing editor profile payload." }, { status: 400 });
      }
      const profileSnap = await col.doc("editor_profile").get();
      const existing = profileSnap.exists
        ? (profileSnap.data() as EditorProfileSnapshot)
        : null;
      const currentVersion = Number(existing?.version) || 0;
      const baseVersion =
        typeof body.baseProfileVersion === "number" ? body.baseProfileVersion : null;

      if (existing && baseVersion !== null && baseVersion < currentVersion) {
        return NextResponse.json(
          {
            error: `Cloud profile is newer (v${currentVersion} vs your v${baseVersion}). Reload Editor's Profile first.`,
            conflict: true,
            profileMeta: summarizeEditorProfile(existing),
          },
          { status: 409 }
        );
      }

      const now = new Date().toISOString();
      const nextProfileVersion = currentVersion + 1;
      const savedProfile: EditorProfileSnapshot = {
        ...incoming,
        version: nextProfileVersion,
        updatedAt: now,
      };

      const batch = db.batch();
      let writtenDocs = 0;

      batch.set(col.doc("editor_profile"), savedProfile);
      writtenDocs += 1;

      let savedEditorLists: CustomList[] | undefined;
      if (Array.isArray(body.editorLists)) {
        const metaSnap = await col.doc("meta").get();
        const metaData = metaSnap.exists ? (metaSnap.data() as Record<string, unknown>) : {};
        savedEditorLists = body.editorLists;
        batch.set(col.doc("editors"), {
          lists: savedEditorLists,
          version: Number(metaData.version) || CATALOG_VERSION,
        });
        batch.set(
          col.doc("meta"),
          {
            ...metaData,
            editorListCount: savedEditorLists.length,
            updatedAt: now,
          },
          { merge: true }
        );
        writtenDocs += 2;
      }

      await batch.commit();

      return NextResponse.json({
        ok: true,
        profileVersion: nextProfileVersion,
        profileMeta: summarizeEditorProfile(savedProfile),
        profileHash: hashEditorProfile(savedProfile),
        ...(savedEditorLists ? { editorLists: savedEditorLists } : {}),
        writtenDocs,
        updatedAt: now,
      });
    }

    if (body.mode !== "publish_diff") {
      return NextResponse.json(
        { error: "Only diff-only publishing (mode: publish_diff) is supported." },
        { status: 400 }
      );
    }

    const upsertedRaw = Array.isArray(body.upsertedItems) ? body.upsertedItems : [];
    const removedIds = new Set(
      Array.isArray(body.removedItemIds) ? body.removedItemIds : []
    );
    const hasListsUpdate = Array.isArray(body.lists);
    const hasEditorsUpdate = Array.isArray(body.editorLists);
    const incomingProfile = body.editorProfile || null;

    if (
      upsertedRaw.length === 0 &&
      removedIds.size === 0 &&
      !hasListsUpdate &&
      !hasEditorsUpdate &&
      !incomingProfile
    ) {
      return NextResponse.json({
        ok: true,
        unchanged: true,
        writtenDocs: 0,
      });
    }

    // Optimistic version check against cloud editor_profile
    const profileSnap = await col.doc("editor_profile").get();
    const existingProfile = profileSnap.exists
      ? (profileSnap.data() as EditorProfileSnapshot)
      : null;
    const currentProfileVersion = Number(existingProfile?.version) || 0;
    const baseProfileVersion =
      typeof body.baseProfileVersion === "number" ? body.baseProfileVersion : null;

    if (
      existingProfile &&
      (baseProfileVersion === null || baseProfileVersion < currentProfileVersion)
    ) {
      return NextResponse.json(
        {
          error:
            baseProfileVersion === null
              ? "Load Editor's Profile first before publishing."
              : `Cloud profile is newer (v${currentProfileVersion} vs your v${baseProfileVersion}). Reload Editor's Profile first.`,
          conflict: true,
          profileMeta: summarizeEditorProfile(existingProfile),
        },
        { status: 409 }
      );
    }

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

    let savedProfileMeta = summarizeEditorProfile(existingProfile);
    let savedProfileHash = hashEditorProfile(existingProfile);
    if (incomingProfile) {
      const nextProfileVersion = currentProfileVersion + 1;
      const savedProfile: EditorProfileSnapshot = {
        ...incomingProfile,
        version: nextProfileVersion,
        catalogVersion: nextVersion,
        updatedAt: now,
      };
      batch.set(col.doc("editor_profile"), savedProfile);
      savedProfileMeta = summarizeEditorProfile(savedProfile);
      savedProfileHash = hashEditorProfile(savedProfile);
      writtenDocs += 1;
    }

    await batch.commit();

    return NextResponse.json({
      ok: true,
      version: nextVersion,
      itemCount: finalItems.length,
      franchiseCount: finalFranchiseCount,
      editorListCount: finalEditorCount,
      ...(savedEditorLists ? { editorLists: savedEditorLists } : {}),
      profileMeta: savedProfileMeta,
      profileHash: savedProfileHash,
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
