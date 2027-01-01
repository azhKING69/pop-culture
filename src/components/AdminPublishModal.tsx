"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Upload,
  X,
} from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import {
  buildEditorListsSnapshot,
  itemContentSignature,
  listsContentSignature,
  sanitizeCatalogItem,
} from "@/lib/catalog-sanitize";
import { buildEditorProfileSnapshot, hashEditorProfile } from "@/lib/editor-profile";
import { fetchRemoteCatalogChunked } from "@/lib/catalog-fetch";
import { ModalPortal } from "@/components/ModalPortal";
import type {
  ArchiveSnapshot,
  CustomList,
  EditorProfileMeta,
  EditorProfileSnapshot,
  MediaItem,
} from "@/types/media";

const EDITOR_PROFILE_VERSION_KEY = "popculture_editor_profile_version_v1";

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

function readLocalProfileVersion(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(EDITOR_PROFILE_VERSION_KEY);
    if (!raw) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeLocalProfileVersion(version: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EDITOR_PROFILE_VERSION_KEY, String(version));
  } catch {
    // ignore
  }
}

function readShareHandle(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const v = window.localStorage.getItem("popculture_share_handle_v1");
    return v !== null ? v : undefined;
  } catch {
    return undefined;
  }
}

function formatUpdatedShort(iso: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function AdminPublishModal({ open, onClose }: AdminPublishModalProps) {
  const {
    items,
    lists,
    userLists,
    diary,
    favoriteArtists,
    settings,
    catalogVersion,
    setCatalogVersion,
    setEditorLists,
    applyEditorProfile,
    notify,
  } = useArchive();
  const [password, setPassword] = useState("");
  const [verifiedPassword, setVerifiedPassword] = useState<string | null>(null);
  const [firestoreConfigured, setFirestoreConfigured] = useState(true);
  const [profileMeta, setProfileMeta] = useState<EditorProfileMeta | null>(null);
  const [cloudProfileHash, setCloudProfileHash] = useState<string | null>(null);
  const [localProfileVersion, setLocalProfileVersion] = useState<number | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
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
    setProfileMeta(null);
    setCloudProfileHash(null);
    setLocalProfileVersion(readLocalProfileVersion());
    setLoadingDiff(false);
    setLoadingProfile(false);
    setSavingProfile(false);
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

  const fetchLiveCatalog = async (
    overrideItems?: MediaItem[],
    overrideLists?: CustomList[],
    overrideUserLists?: CustomList[]
  ): Promise<RemoteCatalogState | null> => {
    setLoadingDiff(true);
    try {
      const data = await fetchRemoteCatalogChunked();
      if (!data || !data.configured) return null;
      const state: RemoteCatalogState = {
        version: data.exists ? Number(data.version) || 0 : 0,
        items: data.exists ? data.items : [],
        lists: data.exists ? data.lists : [],
        editorLists: data.exists ? data.editorLists : [],
      };
      setRemote(state);
      setDiff(
        computeCatalogDiff(
          state,
          overrideItems ?? items,
          overrideLists ?? lists,
          overrideUserLists ?? userLists
        )
      );
      return state;
    } catch {
      setError("Could not load live catalog to compute diff.");
      return null;
    } finally {
      setLoadingDiff(false);
    }
  };

  const localProfileHash = useMemo(() => {
    if (!open || !verifiedPassword) return null;
    const snap = buildEditorProfileSnapshot({
      items,
      userLists,
      diary,
      favoriteArtists,
      settings,
      shareHandle: readShareHandle(),
      catalogVersion,
      version: 0,
    });
    return hashEditorProfile(snap);
  }, [open, verifiedPassword, items, userLists, diary, favoriteArtists, settings, catalogVersion]);

  if (!open) return null;

  const cloudExists = Boolean(profileMeta?.exists);
  const cloudVersion = profileMeta?.version || 0;
  const profileLoaded = !cloudExists || localProfileVersion !== null;
  const profileOutdated =
    cloudExists &&
    localProfileVersion !== null &&
    localProfileVersion < cloudVersion;
  const canWrite = profileLoaded && !profileOutdated;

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
      if (data.profileMeta) {
        setProfileMeta(data.profileMeta as EditorProfileMeta);
      }
      if (typeof data.profileHash === "string" || data.profileHash === null) {
        setCloudProfileHash(data.profileHash);
      }
      if (isConfigured) {
        void fetchLiveCatalog();
      }
    } catch {
      setError("Network error while verifying.");
    } finally {
      setVerifying(false);
    }
  };

  const handleLoadProfile = async () => {
    if (!verifiedPassword) return;
    if (cloudExists) {
      const summary = `${profileMeta?.listCount ?? 0} lists · ${profileMeta?.favoriteCount ?? 0} favorites · ${profileMeta?.diaryCount ?? 0} diary · ${profileMeta?.artistCount ?? 0} artists`;
      const ok = window.confirm(
        `Replace this browser's personal data with your Cloud Editor Profile (v${cloudVersion})?\n\n${summary}`
      );
      if (!ok) return;
    }
    setLoadingProfile(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch("/api/catalog/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "load_profile", password: verifiedPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not load Editor's Profile.");
        return;
      }
      if (!data.exists || !data.profile) {
        setError("No cloud Editor Profile exists yet. Save or Publish once to create it.");
        return;
      }
      const profile = data.profile as EditorProfileSnapshot;
      applyEditorProfile(profile);
      const ver = Number(profile.version) || 1;
      writeLocalProfileVersion(ver);
      setLocalProfileVersion(ver);
      if (data.profileMeta) setProfileMeta(data.profileMeta as EditorProfileMeta);
      if (typeof data.profileHash === "string") {
        setCloudProfileHash(data.profileHash);
      } else {
        setCloudProfileHash(hashEditorProfile(profile));
      }

      // Refresh diff cleanly with the newly loaded user lists/favorites
      if (remote) {
        const syncedItems = items.map((it) => {
          const st = (profile.itemStates || []).find((s) => s.id === it.id);
          return st ? { ...it, favorite: Boolean(st.favorite) } : { ...it, favorite: false };
        });
        setDiff(computeCatalogDiff(remote, syncedItems, lists, profile.userLists || []));
      }

      const msg = `Editor's Profile v${ver} loaded`;
      setSuccessMsg(msg);
      notify(msg, "emerald");
    } catch {
      setError("Network error while loading profile.");
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleSaveProfileOnly = async () => {
    if (!verifiedPassword || !canWrite) return;
    setSavingProfile(true);
    setError("");
    setSuccessMsg("");
    try {
      const snapshot = buildEditorProfileSnapshot({
        items,
        userLists,
        diary,
        favoriteArtists,
        settings,
        shareHandle: readShareHandle(),
        catalogVersion,
        version: (profileMeta?.version || 0) + 1,
      });

      const validLocalIds = new Set(items.map((i) => i.id));
      const nextEditorLists = buildEditorListsSnapshot(items, userLists, validLocalIds);

      const res = await fetch("/api/catalog/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "save_profile",
          password: verifiedPassword,
          editorProfile: snapshot,
          editorLists: nextEditorLists,
          baseProfileVersion: localProfileVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.profileMeta) setProfileMeta(data.profileMeta as EditorProfileMeta);
        setError(data.error || "Could not save profile.");
        return;
      }

      const newVer = Number(data.profileVersion) || (profileMeta?.version || 0) + 1;
      writeLocalProfileVersion(newVer);
      setLocalProfileVersion(newVer);
      if (data.profileMeta) setProfileMeta(data.profileMeta as EditorProfileMeta);
      if (typeof data.profileHash === "string") {
        setCloudProfileHash(data.profileHash);
      } else {
        setCloudProfileHash(hashEditorProfile(snapshot));
      }
      if (Array.isArray(data.editorLists)) {
        setEditorLists(data.editorLists);
        if (remote) {
          const nextRemote = { ...remote, editorLists: data.editorLists };
          setRemote(nextRemote);
          setDiff(computeCatalogDiff(nextRemote, items, lists, userLists));
        }
      }

      const msg = `Profile saved (v${newVer})`;
      setSuccessMsg(msg);
      notify(msg, "emerald");
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const publishDiff = async (
    payloadItems: MediaItem[],
    payloadLists: CustomList[],
    payloadUserLists: CustomList[],
    profileOverride?: EditorProfileSnapshot
  ) => {
    if (!verifiedPassword || !canWrite) return;
    setPublishing(true);
    setError("");
    setSuccessMsg("");
    try {
      const baseRemote = remote ?? (await fetchLiveCatalog(payloadItems, payloadLists, payloadUserLists));
      if (!baseRemote) {
        setError("Could not compare with live catalog. Please retry.");
        return;
      }

      const d = computeCatalogDiff(baseRemote, payloadItems, payloadLists, payloadUserLists);
      const nextProfile =
        profileOverride ??
        buildEditorProfileSnapshot({
          items: payloadItems,
          userLists: payloadUserLists,
          diary,
          favoriteArtists,
          settings,
          shareHandle: readShareHandle(),
          catalogVersion: baseRemote.version,
          version: (profileMeta?.version || 0) + 1,
        });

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
          editorProfile: nextProfile,
          baseProfileVersion: localProfileVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.profileMeta) setProfileMeta(data.profileMeta as EditorProfileMeta);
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
      if (data.profileMeta) {
        const pm = data.profileMeta as EditorProfileMeta;
        setProfileMeta(pm);
        writeLocalProfileVersion(pm.version);
        setLocalProfileVersion(pm.version);
      }
      if (typeof data.profileHash === "string") {
        setCloudProfileHash(data.profileHash);
      } else {
        setCloudProfileHash(hashEditorProfile(nextProfile));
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
      parts.push("profile saved");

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
      const snapshotProfile = buildEditorProfileSnapshot({
        items: parsed.items,
        userLists: Array.isArray(parsed.userLists) ? parsed.userLists : [],
        diary: Array.isArray(parsed.diary) ? parsed.diary : [],
        favoriteArtists: Array.isArray(parsed.favoriteArtists) ? parsed.favoriteArtists : [],
        settings: parsed.settings,
        shareHandle: readShareHandle(),
        catalogVersion: Number(parsed.catalogVersion) || catalogVersion,
        version: (profileMeta?.version || 0) + 1,
      });
      await publishDiff(
        parsed.items,
        Array.isArray(parsed.lists) ? parsed.lists : [],
        Array.isArray(parsed.userLists) ? parsed.userLists : [],
        snapshotProfile
      );
    } catch {
      setError("Could not read JSON file.");
    } finally {
      e.target.value = "";
    }
  };

  const profileDirty =
    !cloudExists ||
    (cloudProfileHash !== null &&
      localProfileHash !== null &&
      localProfileHash !== cloudProfileHash);

  const changed = hasAnyDiff(diff);
  const previewAddedTitles = diff ? [...diff.addedMovies, ...diff.addedSeries] : [];
  const busy = publishing || loadingProfile || savingProfile;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[80] flex items-center justify-center bg-[#342821]/65 p-3 backdrop-blur-[2px] sm:p-4"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-h-[88dvh] w-full max-w-md overflow-y-auto border-2 border-[#342821] bg-[#eae1c9] shadow-2xl"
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

          <div className="space-y-3.5 p-4 sm:p-5">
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
              <div className="space-y-3.5">
                {!firestoreConfigured && (
                  <div className="border border-[#bf574f] bg-[#bf574f]/10 p-3 text-xs text-[#342821]">
                    <strong>One env var left:</strong> add{" "}
                    <code className="font-ticket font-bold">FIREBASE_SERVICE_ACCOUNT_KEY</code>{" "}
                    in Vercel Environment Variables, then redeploy.
                  </div>
                )}

                {/* Cloud Editor Profile status */}
                <div
                  className={`space-y-1 border p-3 text-xs ${
                    profileOutdated
                      ? "border-[#bf574f] bg-[#bf574f]/10 text-[#342821]"
                      : profileLoaded
                      ? "border-[#3f7d7e]/45 bg-[#3f7d7e]/10 text-[#244e4f]"
                      : "border-[#5c4b3f]/35 bg-[#f6f0df] text-[#5c4b3f]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-ticket text-[10px] font-bold uppercase tracking-[0.08em]">
                    <span className="inline-flex items-center gap-1.5">
                      {profileOutdated ? (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-[#bf574f]" />
                          Cloud profile newer (v{cloudVersion})
                        </>
                      ) : cloudExists && localProfileVersion !== null ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#3f7d7e]" />
                          Profile loaded (v{localProfileVersion})
                        </>
                      ) : cloudExists ? (
                        <>
                          <Lock className="h-3 w-3" />
                          Load profile to unlock publishing
                        </>
                      ) : (
                        "First-time setup — save to create cloud profile"
                      )}
                    </span>
                    {profileMeta?.updatedAt && (
                      <span className="font-normal opacity-75">
                        {formatUpdatedShort(profileMeta.updatedAt)}
                      </span>
                    )}
                  </div>
                  {cloudExists && profileMeta && (
                    <p className="font-ticket text-[10px] opacity-85">
                      Cloud: {profileMeta.listCount} lists · {profileMeta.favoriteCount} favs ·{" "}
                      {profileMeta.diaryCount} diary · {profileMeta.artistCount} artists
                    </p>
                  )}
                </div>

                {/* Local counts & Catalog diff */}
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
                          Catalog in sync with live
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

                {/* Clean 3-row action layout */}
                <div className="space-y-2">
                  {/* Row 1: Load Editor's Profile (or Reload when already loaded) */}
                  <button
                    type="button"
                    disabled={busy || !firestoreConfigured || !cloudExists}
                    onClick={handleLoadProfile}
                    className={`flex h-10 w-full items-center justify-center gap-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      canWrite && cloudExists
                        ? "border border-[#3f7d7e] bg-[#f6f0df] text-[#3f7d7e] hover:bg-[#3f7d7e] hover:text-[#f6f0df]"
                        : "ribbon-btn ribbon-btn-teal"
                    }`}
                  >
                    {loadingProfile ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading Profile...
                      </>
                    ) : canWrite && cloudExists ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" /> Reload Editor&apos;s Profile
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" /> Load Editor&apos;s Profile
                      </>
                    )}
                  </button>

                  {/* Row 2: Save Profile | Publish Changes (side by side) */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy || !firestoreConfigured || !canWrite || !profileDirty}
                      onClick={handleSaveProfileOnly}
                      className="flex h-10 items-center justify-center gap-1.5 border border-[#342821]/40 bg-[#f6f0df] text-xs font-bold text-[#342821] transition-colors hover:border-[#3f7d7e] hover:text-[#3f7d7e] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {savingProfile ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                        </>
                      ) : (
                        <>
                          <Save className="h-3.5 w-3.5" /> Save Profile
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={busy || loadingDiff || !firestoreConfigured || !canWrite || !changed}
                      onClick={() => publishDiff(items, lists, userLists)}
                      className="ribbon-btn ribbon-btn-red w-full justify-center disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {publishing ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Syncing...
                        </>
                      ) : (
                        "Publish Changes"
                      )}
                    </button>
                  </div>

                  {/* Row 3: Upload Exported JSON */}
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busy || loadingDiff || !firestoreConfigured || !canWrite}
                    onClick={() => fileRef.current?.click()}
                    className="flex h-9 w-full items-center justify-center gap-2 border border-[#5c4b3f]/35 bg-[#f6f0df] text-xs font-bold text-[#5c4b3f] hover:border-[#3f7d7e] hover:text-[#342821] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Upload className="h-3.5 w-3.5" /> Upload Exported JSON
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
