"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Lock, Upload, X } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { ArchiveSnapshot, CustomList, MediaItem } from "@/types/media";

interface AdminPublishModalProps {
  open: boolean;
  onClose: () => void;
}

interface CatalogDiff {
  remoteVersion: number;
  addedMovies: string[];
  removedMovies: string[];
  addedSeries: string[];
  removedSeries: string[];
  addedFranchises: string[];
  removedFranchises: string[];
  updatedFranchises: number;
  editorsChanged: boolean;
}

function itemMatchKey(it: MediaItem): string {
  if (it.externalId) return `ext:${it.externalId}`;
  return `${it.type}:${it.title.trim().toLowerCase()}:${it.year}`;
}

function serializeListsSignature(lists: CustomList[]): string {
  return JSON.stringify(
    lists
      .map((l) => ({
        id: l.id,
        name: l.name,
        subtitle: l.subtitle || "",
        description: l.description || "",
        itemIds: [...(l.itemIds || [])].sort(),
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  );
}

function computeDiff(
  remoteVersion: number,
  remoteItems: MediaItem[],
  remoteLists: CustomList[],
  remoteEditors: CustomList[],
  localItems: MediaItem[],
  localLists: CustomList[],
  localUserLists: CustomList[]
): CatalogDiff {
  const remoteItemKeys = new Set(remoteItems.map(itemMatchKey));
  const localItemKeys = new Set(localItems.map(itemMatchKey));

  const addedMovies: string[] = [];
  const addedSeries: string[] = [];
  for (const it of localItems) {
    if (!remoteItemKeys.has(itemMatchKey(it))) {
      if (it.type === "movie") addedMovies.push(it.title);
      else addedSeries.push(it.title);
    }
  }

  const removedMovies: string[] = [];
  const removedSeries: string[] = [];
  for (const it of remoteItems) {
    if (!localItemKeys.has(itemMatchKey(it))) {
      if (it.type === "movie") removedMovies.push(it.title);
      else removedSeries.push(it.title);
    }
  }

  const remoteListMap = new Map(remoteLists.map((l) => [l.id, l]));
  const localListIds = new Set(localLists.map((l) => l.id));

  const addedFranchises: string[] = [];
  let updatedFranchises = 0;
  for (const l of localLists) {
    const prev = remoteListMap.get(l.id);
    if (!prev) {
      addedFranchises.push(l.name);
    } else if (
      prev.name !== l.name ||
      (prev.subtitle || "") !== (l.subtitle || "") ||
      (prev.description || "") !== (l.description || "") ||
      JSON.stringify([...(prev.itemIds || [])].sort()) !==
        JSON.stringify([...(l.itemIds || [])].sort())
    ) {
      updatedFranchises += 1;
    }
  }

  const removedFranchises: string[] = [];
  for (const l of remoteLists) {
    if (!localListIds.has(l.id)) {
      removedFranchises.push(l.name);
    }
  }

  const favoriteIds = localItems.filter((it) => it.favorite).map((it) => it.id);
  const localFav = localUserLists.find((l) => l.id === "favorites");
  const normalizedLocalEditors: CustomList[] = [
    ...(favoriteIds.length > 0 || localFav
      ? [
          {
            id: "favorites",
            slug: "favorites",
            name: "Favorites",
            subtitle: "Editor's Picks",
            description: localFav?.description || "",
            itemIds: Array.from(new Set([...(localFav?.itemIds || []), ...favoriteIds])),
            createdAt: "",
            updatedAt: "",
          },
        ]
      : []),
    ...localUserLists
      .filter((l) => l.id !== "favorites")
      .map((l) => ({
        ...l,
        subtitle: l.subtitle || "",
        description: l.description || "",
      })),
  ];

  const editorsChanged =
    serializeListsSignature(remoteEditors) !==
    serializeListsSignature(normalizedLocalEditors);

  return {
    remoteVersion,
    addedMovies,
    removedMovies,
    addedSeries,
    removedSeries,
    addedFranchises,
    removedFranchises,
    updatedFranchises,
    editorsChanged,
  };
}

export function AdminPublishModal({ open, onClose }: AdminPublishModalProps) {
  const { items, lists, userLists, setCatalogVersion, setEditorLists, notify } = useArchive();
  const [password, setPassword] = useState("");
  const [verifiedPassword, setVerifiedPassword] = useState<string | null>(null);
  const [firestoreConfigured, setFirestoreConfigured] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [diff, setDiff] = useState<CatalogDiff | null>(null);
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

  const fetchLiveDiff = async () => {
    setLoadingDiff(true);
    try {
      const res = await fetch("/api/catalog/latest", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured?: boolean;
        exists?: boolean;
        version?: number;
        items?: MediaItem[];
        lists?: CustomList[];
        editorLists?: CustomList[];
      };
      if (!data.configured || !data.exists) return;
      setDiff(
        computeDiff(
          Number(data.version) || 0,
          Array.isArray(data.items) ? data.items : [],
          Array.isArray(data.lists) ? data.lists : [],
          Array.isArray(data.editorLists) ? data.editorLists : [],
          items,
          lists,
          userLists
        )
      );
    } catch {
      // Non-fatal — user can still publish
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
        void fetchLiveDiff();
      }
    } catch {
      setError("Network error while verifying.");
    } finally {
      setVerifying(false);
    }
  };

  const publishPayload = async (
    payloadItems: ArchiveSnapshot["items"],
    payloadLists: ArchiveSnapshot["lists"],
    payloadUserLists: ArchiveSnapshot["userLists"] = []
  ) => {
    if (!verifiedPassword) return;
    setPublishing(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch("/api/catalog/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "publish",
          password: verifiedPassword,
          items: payloadItems,
          lists: payloadLists,
          userLists: payloadUserLists,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Publish failed.");
        return;
      }
      if (data.version) {
        setCatalogVersion(Number(data.version));
      }
      if (Array.isArray(data.editorLists)) {
        setEditorLists(data.editorLists);
      }
      const msg = `Published ${data.itemCount} titles, ${data.franchiseCount} franchises & ${data.editorListCount ?? 0} Editor's lists (v${data.version})`;
      setSuccessMsg(msg);
      setDiff({
        remoteVersion: Number(data.version) || 0,
        addedMovies: [],
        removedMovies: [],
        addedSeries: [],
        removedSeries: [],
        addedFranchises: [],
        removedFranchises: [],
        updatedFranchises: 0,
        editorsChanged: false,
      });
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
      await publishPayload(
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

  const hasChanges =
    diff &&
    (diff.addedMovies.length > 0 ||
      diff.removedMovies.length > 0 ||
      diff.addedSeries.length > 0 ||
      diff.removedSeries.length > 0 ||
      diff.addedFranchises.length > 0 ||
      diff.removedFranchises.length > 0 ||
      diff.updatedFranchises > 0 ||
      diff.editorsChanged);

  const previewAddedTitles = diff
    ? [...diff.addedMovies, ...diff.addedSeries]
    : [];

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
                  {userLists.length === 1 ? "list" : "lists"} (read-only under{" "}
                  <strong className="text-[#342821]">Editor&apos;s</strong>).
                </p>

                {loadingDiff ? (
                  <div className="flex items-center gap-1.5 border-t border-dashed border-[#5c4b3f]/25 pt-2 font-ticket text-[10px] text-[#7d6b5c]">
                    <Loader2 className="h-3 w-3 animate-spin text-[#3f7d7e]" />
                    Comparing with live catalog...
                  </div>
                ) : diff ? (
                  <div className="space-y-1.5 border-t border-dashed border-[#5c4b3f]/25 pt-2">
                    <div className="flex items-center justify-between font-ticket text-[10px] uppercase tracking-[0.06em] text-[#7d6b5c]">
                      <span>Changes vs live (v{diff.remoteVersion})</span>
                    </div>

                    {!hasChanges ? (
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
                  disabled={publishing || !firestoreConfigured}
                  onClick={() => publishPayload(items, lists, userLists)}
                  className="ribbon-btn ribbon-btn-red w-full disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {publishing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Publishing...
                    </>
                  ) : (
                    "Publish Archive, Franchises & Editor's"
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
                  disabled={publishing || !firestoreConfigured}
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
