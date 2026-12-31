"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Lock, Upload, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import {
  buildEditorListsSnapshot,
  itemContentSignature,
  listsContentSignature,
  sanitizeCatalogItem,
} from "@/lib/catalog-sanitize";
import type { ArchiveSnapshot, CustomList, MediaItem } from "@/types/media";

interface AdminPublishModalProps {
  open: boolean;
  onClose: () => void;
}

interface RemoteCatalogState {
  version: number;
  items: MediaItem[];
  lists: CustomList[];
  editorLists: CustomList[];
}

interface ComputedDiff {
  remoteVersion: number;
  addedMovies: string[];
  addedSeries: string[];
  editedTitles: string[];
  removedMovies: string[];
  removedSeries: string[];
  upsertedItems: MediaItem[];
  removedItemIds: string[];
  addedFranchises: string[];
  removedFranchises: string[];
  updatedFranchises: number;
  listsChanged: boolean;
  editorsChanged: boolean;
  nextEditorLists: CustomList[];
}

function itemMatchKey(it: MediaItem): string {
  if (it.externalId) return `ext:${it.externalId}`;
  return `${it.type}:${it.title.trim().toLowerCase()}:${it.year}`;
}

function computeCatalogDiff(
  remote: RemoteCatalogState,
  localItems: MediaItem[],
  localLists: CustomList[],
  localUserLists: CustomList[]
): ComputedDiff {
  const remoteByKey = new Map<string, MediaItem>();
  for (const it of remote.items) remoteByKey.set(itemMatchKey(it), it);

  const localKeys = new Set<string>();
  const addedMovies: string[] = [];
  const addedSeries: string[] = [];
  const editedTitles: string[] = [];
  const upsertedItems: MediaItem[] = [];

  for (const it of localItems) {
    const key = itemMatchKey(it);
    localKeys.add(key);
    const prev = remoteByKey.get(key);
    if (!prev) {
      if (it.type === "movie") addedMovies.push(it.title);
      else addedSeries.push(it.title);
      upsertedItems.push(sanitizeCatalogItem(it));
    } else if (itemContentSignature(it) !== itemContentSignature(prev)) {
      editedTitles.push(it.title);
      upsertedItems.push(sanitizeCatalogItem(it));
    }
  }

  const removedMovies: string[] = [];
  const removedSeries: string[] = [];
  const removedItemIds: string[] = [];
  for (const it of remote.items) {
    if (!localKeys.has(itemMatchKey(it))) {
      if (it.type === "movie") removedMovies.push(it.title);
      else removedSeries.push(it.title);
      removedItemIds.push(it.id);
    }
  }

  const remoteListMap = new Map(remote.lists.map((l) => [l.id, l]));
  const localListIds = new Set(localLists.map((l) => l.id));
  const addedFranchises: string[] = [];
  let updatedFranchises = 0;

  for (const l of localLists) {
    const prev = remoteListMap.get(l.id);
    if (!prev) {
      addedFranchises.push(l.name);
    } else if (listsContentSignature([prev]) !== listsContentSignature([l])) {
      updatedFranchises += 1;
    }
  }

  const removedFranchises: string[] = [];
  for (const l of remote.lists) {
    if (!localListIds.has(l.id)) {
      removedFranchises.push(l.name);
    }
  }

  const listsChanged =
    addedFranchises.length > 0 ||
    removedFranchises.length > 0 ||
    updatedFranchises > 0;

  const validLocalItemIds = new Set(localItems.map((i) => i.id));
  const nextEditorLists = buildEditorListsSnapshot(
    localItems,
    localUserLists,
    validLocalItemIds
  );

  const editorsChanged =
    listsContentSignature(remote.editorLists) !==
    listsContentSignature(nextEditorLists);

  return {
    remoteVersion: remote.version,
    addedMovies,
    addedSeries,
    editedTitles,
    removedMovies,
    removedSeries,
    upsertedItems,
    removedItemIds,
    addedFranchises,
    removedFranchises,
    updatedFranchises,
    listsChanged,
    editorsChanged,
    nextEditorLists,
  };
}

function hasAnyDiff(d: ComputedDiff | null): boolean {
  if (!d) return false;
  return (
    d.upsertedItems.length > 0 ||
    d.removedItemIds.length > 0 ||
    d.listsChanged ||
    d.editorsChanged
  );
}

export function AdminPublishModal({ open, onClose }: AdminPublishModalProps) {
  const { items, lists, userLists, setCatalogVersion, setEditorLists, notify } = useArchive();
  const [password, setPassword] = useState("");
  const [verifiedPassword, setVerifiedPassword] = useState<string | null>(null);
  const [firestoreConfigured, setFirestoreConfigured] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [remote, setRemote] = useState<RemoteCatalogState | null>(null);
  const [diff, setDiff] = useState<ComputedDiff | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPassword("");
    setVerifiedPassword(null);
    setFirestoreConfigured(true);
    setLoadingDiff(false);
    setRemote(null);
    setDiff(null);
    setError("");
    setSuccessMsg("");
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const fetchLiveCatalog = async (): Promise<RemoteCatalogState | null> => {
    setLoadingDiff(true);
    try {
      const res = await fetch("/api/catalog/latest", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        configured?: boolean;
        exists?: boolean;
        version?: number;
        items?: MediaItem[];
        lists?: CustomList[];
        editorLists?: CustomList[];
      };
      if (!data.configured) return null;
      const state: RemoteCatalogState = {
        version: data.exists ? Number(data.version) || 0 : 0,
        items: data.exists && Array.isArray(data.items) ? data.items : [],
        lists: data.exists && Array.isArray(data.lists) ? data.lists : [],
        editorLists:
          data.exists && Array.isArray(data.editorLists) ? data.editorLists : [],
      };
      setRemote(state);
      setDiff(computeCatalogDiff(state, items, lists, userLists));
      return state;
    } catch {
      setError("Could not load live catalog to compute diff.");
      return null;
    } finally {
      setLoadingDiff(false);
    }
  };

  if (!open) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;
    setVerifying(true);
    setError("");
    try {
      const res = await fetch("/api/catalog/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "verify", password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Wrong password.");
        return;
      }
      const isConfigured = Boolean(data.firestoreConfigured);
      setVerifiedPassword(password);
      setFirestoreConfigured(isConfigured);
      if (isConfigured) {
        void fetchLiveCatalog();
      }
    } catch {
      setError("Network error while verifying.");
    } finally {
      setVerifying(false);
    }
  };

  const publishDiff = async (
    payloadItems: MediaItem[],
    payloadLists: CustomList[],
    payloadUserLists: CustomList[]
  ) => {
    if (!verifiedPassword) return;
    setPublishing(true);
    setError("");
    setSuccessMsg("");
    try {
      const baseRemote = remote ?? (await fetchLiveCatalog());
      if (!baseRemote) {
        setError("Could not compare with live catalog. Please retry.");
        return;
      }

      const d = computeCatalogDiff(baseRemote, payloadItems, payloadLists, payloadUserLists);
      if (!hasAnyDiff(d)) {
        setDiff(d);
        setSuccessMsg("Already in sync — nothing new to upload.");
        return;
      }

      const res = await fetch("/api/catalog/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "publish_diff",
          password: verifiedPassword,
          upsertedItems: d.upsertedItems,
          removedItemIds: d.removedItemIds,
          lists: d.listsChanged ? payloadLists : null,
          editorLists: d.editorsChanged ? d.nextEditorLists : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Publish failed.");
        return;
      }
      if (data.unchanged) {
        setSuccessMsg("Already in sync — nothing new to upload.");
        return;
      }

      const newVer = Number(data.version) || baseRemote.version + 1;
      setCatalogVersion(newVer);
      if (Array.isArray(data.editorLists)) {
        setEditorLists(data.editorLists);
      }

      const nextRemote: RemoteCatalogState = {
        version: newVer,
        items: payloadItems.map(sanitizeCatalogItem),
        lists: payloadLists,
        editorLists: Array.isArray(data.editorLists)
          ? data.editorLists
          : d.nextEditorLists,
      };
      setRemote(nextRemote);
      setDiff(computeCatalogDiff(nextRemote, payloadItems, payloadLists, payloadUserLists));

      const parts: string[] = [];
      if (d.upsertedItems.length > 0) parts.push(`${d.upsertedItems.length} item(s) synced`);
      if (d.removedItemIds.length > 0) parts.push(`${d.removedItemIds.length} removed`);
      if (d.listsChanged) parts.push("franchises updated");
      if (d.editorsChanged) parts.push("Editor's updated");

      const msg = `Synced v${newVer} · ${parts.join(", ")} (${data.writtenDocs} DB writes)`;
      setSuccessMsg(msg);
      notify(msg, "emerald");
    } catch {
      setError("Network error while publishing.");
    } finally {
      setPublishing(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setSuccessMsg("");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<ArchiveSnapshot>;
      if (!Array.isArray(parsed.items)) {
        setError("Invalid backup JSON — missing items array.");
        return;
      }
      await publishDiff(
        parsed.items,
        Array.isArray(parsed.lists) ? parsed.lists : [],
        Array.isArray(parsed.userLists) ? parsed.userLists : []
      );
    } catch {
      setError("Could not read JSON file.");
    } finally {
      e.target.value = "";
    }
  };

  const changed = hasAnyDiff(diff);
  const previewAddedTitles = diff ? [...diff.addedMovies, ...diff.addedSeries] : [];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#342821]/65 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-dashed border-[#5c4b3f]/45 bg-[#342821] px-5 py-3.5 text-[#f6f0df]">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#eae1c9]" />
            <h2 className="font-display text-lg font-extrabold">Publish Catalog</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#eae1c9] hover:text-[#bf574f]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {!verifiedPassword ? (
            <form onSubmit={handleVerify} className="space-y-3">
              <label className="block space-y-1">
                <span className="block font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">
                  Password
                </span>
                <input
                  ref={inputRef}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="h-10 w-full border border-[#5c4b3f]/35 bg-[#f6f0df] px-3 text-sm text-[#342821] focus:border-[#3f7d7e] focus:outline-none"
                />
              </label>

              {error && (
                <p className="bg-[#bf574f] px-3 py-1.5 text-xs font-semibold text-[#f6f0df]">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-[#5c4b3f]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifying || !password.trim()}
                  className="ribbon-btn ribbon-btn-teal disabled:opacity-50"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking
                    </>
                  ) : (
                    "Unlock"
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {!firestoreConfigured && (
                <div className="border border-[#bf574f] bg-[#bf574f]/10 p-3 text-xs text-[#342821]">
                  <strong>One env var left:</strong> add{" "}
                  <code className="font-ticket font-bold">FIREBASE_SERVICE_ACCOUNT_KEY</code>{" "}
                  in Vercel Environment Variables, then redeploy.
                </div>
              )}

              <div className="space-y-2.5 border border-[#5c4b3f]/25 bg-[#f6f0df] p-3 text-xs text-[#5c4b3f]">
                <p>
                  This browser holds <strong className="text-[#342821]">{items.length}</strong>{" "}
                  titles, <strong className="text-[#342821]">{lists.length}</strong> franchises, and{" "}
                  <strong className="text-[#342821]">{userLists.length}</strong>{" "}
                  {userLists.length === 1 ? "list" : "lists"}.
                </p>

                {loadingDiff ? (
                  <div className="flex items-center gap-1.5 border-t border-dashed border-[#5c4b3f]/25 pt-2 font-ticket text-[10px] text-[#7d6b5c]">
                    <Loader2 className="h-3 w-3 animate-spin text-[#3f7d7e]" />
                    Computing diff vs live catalog...
                  </div>
                ) : diff ? (
                  <div className="space-y-1.5 border-t border-dashed border-[#5c4b3f]/25 pt-2">
                    <div className="font-ticket text-[10px] uppercase tracking-[0.06em] text-[#7d6b5c]">
                      Diff-only upload vs live (v{diff.remoteVersion})
                    </div>

                    {!changed ? (
                      <p className="font-ticket text-[11px] font-semibold text-[#3f7d7e]">
                        Already in sync with live catalog
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-1.5 font-ticket text-[10px] font-bold">
                          {diff.addedMovies.length > 0 && (
                            <span className="bg-[#3f7d7e] px-2 py-0.5 text-[#f6f0df]">
                              +{diff.addedMovies.length}{" "}
                              {diff.addedMovies.length === 1 ? "movie" : "movies"}
                            </span>
                          )}
                          {diff.addedSeries.length > 0 && (
                            <span className="bg-[#3f7d7e] px-2 py-0.5 text-[#f6f0df]">
                              +{diff.addedSeries.length} series
                            </span>
                          )}
                          {diff.editedTitles.length > 0 && (
                            <span className="bg-[#342821] px-2 py-0.5 text-[#eae1c9]">
                              ~{diff.editedTitles.length} edited
                            </span>
                          )}
                          {diff.addedFranchises.length > 0 && (
                            <span className="bg-[#3f7d7e] px-2 py-0.5 text-[#f6f0df]">
                              +{diff.addedFranchises.length}{" "}
                              {diff.addedFranchises.length === 1 ? "franchise" : "franchises"}
                            </span>
                          )}
                          {diff.updatedFranchises > 0 && (
                            <span className="bg-[#342821] px-2 py-0.5 text-[#eae1c9]">
                              ~{diff.updatedFranchises}{" "}
                              {diff.updatedFranchises === 1 ? "franchise" : "franchises"} edited
                            </span>
                          )}
                          {diff.editorsChanged && (
                            <span className="bg-[#342821] px-2 py-0.5 text-[#eae1c9]">
                              Editor&apos;s updated
                              {remote && diff.nextEditorLists.length !== remote.editorLists.length
                                ? ` (${remote.editorLists.length} → ${diff.nextEditorLists.length})`
                                : ""}
                            </span>
                          )}
                          {diff.removedMovies.length > 0 && (
                            <span className="bg-[#bf574f] px-2 py-0.5 text-[#f6f0df]">
                              -{diff.removedMovies.length}{" "}
                              {diff.removedMovies.length === 1 ? "movie" : "movies"}
                            </span>
                          )}
                          {diff.removedSeries.length > 0 && (
                            <span className="bg-[#bf574f] px-2 py-0.5 text-[#f6f0df]">
                              -{diff.removedSeries.length} series
                            </span>
                          )}
                          {diff.removedFranchises.length > 0 && (
                            <span className="bg-[#bf574f] px-2 py-0.5 text-[#f6f0df]">
                              -{diff.removedFranchises.length}{" "}
                              {diff.removedFranchises.length === 1 ? "franchise" : "franchises"}
                            </span>
                          )}
                        </div>

                        {previewAddedTitles.length > 0 && (
                          <p className="truncate font-ticket text-[10px] text-[#5c4b3f]">
                            New: {previewAddedTitles.slice(0, 5).join(", ")}
                            {previewAddedTitles.length > 5
                              ? ` +${previewAddedTitles.length - 5} more`
                              : ""}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                ) : null}
              </div>

              {error && (
                <p className="bg-[#bf574f] px-3 py-1.5 text-xs font-semibold text-[#f6f0df]">
                  {error}
                </p>
              )}

              {successMsg && (
                <div className="flex items-center gap-2 bg-[#3f7d7e] px-3 py-2 text-xs font-bold text-[#f6f0df]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={publishing || loadingDiff || !firestoreConfigured || !changed}
                  onClick={() => publishDiff(items, lists, userLists)}
                  className="ribbon-btn ribbon-btn-red w-full disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {publishing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Syncing Changes...
                    </>
                  ) : changed ? (
                    "Publish Changes"
                  ) : (
                    "Nothing New to Publish"
                  )}
                </button>

                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={publishing || loadingDiff || !firestoreConfigured}
                  onClick={() => fileRef.current?.click()}
                  className="flex h-10 w-full items-center justify-center gap-2 border border-[#5c4b3f]/40 bg-[#f6f0df] text-xs font-bold text-[#342821] hover:border-[#3f7d7e] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Upload className="h-3.5 w-3.5" /> Or Upload Exported JSON
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
