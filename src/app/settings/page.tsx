"use client";

import React, { useRef, useState } from "react";
import { Download, RotateCcw, Save, Upload } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { ArchiveSnapshot } from "@/types/media";

export default function SettingsPage() {
  const {
    items,
    diary,
    lists,
    settings,
    updateSettings,
    exportJson,
    importJson,
    importCsv,
    resetArchive,
    notify,
  } = useArchive();

  const [displayName, setDisplayName] = useState(settings.displayName);
  const [archiveTitle, setArchiveTitle] = useState(settings.archiveTitle);
  const [showCommunityRatings, setShowCommunityRatings] = useState(settings.showCommunityRatings);
  const [csvSummary, setCsvSummary] = useState<string | null>(null);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const handleSaveIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      displayName: displayName.trim() || "Curator",
      archiveTitle: archiveTitle.trim().toLowerCase() || "pop-culture",
      showCommunityRatings,
    });
  };

  const handleJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importJson(JSON.parse(text) as ArchiveSnapshot);
    } catch {
      notify("Could not read JSON file", "crimson");
    } finally {
      e.target.value = "";
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importCsv(text);
      setCsvSummary(
        `Detected ${result.formatDetected.toUpperCase()} CSV — imported ${result.items.length} titles (${result.skipped} skipped).`
      );
    } catch {
      notify("Could not parse CSV file", "crimson");
    } finally {
      e.target.value = "";
    }
  };

  const inputClass =
    "w-full border border-[#5c4b3f]/35 bg-[#eae1c9] px-3 py-2 text-sm text-[#342821] focus:border-[#bf574f] focus:outline-none";

  return (
    <div className="space-y-8 animate-fade-up">
      <div className="border-b border-dashed border-[#5c4b3f]/45 pb-5">
        <h1 className="font-display text-4xl font-extrabold text-[#bf574f] sm:text-5xl">
          Settings &amp; Import
        </h1>
      </div>

      <form onSubmit={handleSaveIdentity} className="retro-card space-y-4 p-6">
        <h2 className="font-display text-2xl font-extrabold text-[#3f7d7e]">Site Info</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Site Name</span>
            <input value={archiveTitle} onChange={(e) => setArchiveTitle(e.target.value)} className={inputClass} />
          </label>
          <label className="space-y-1">
            <span className="font-ticket text-[10px] font-bold uppercase text-[#5c4b3f]">Your Name</span>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={inputClass} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#342821]">
          <input
            type="checkbox"
            checked={showCommunityRatings}
            onChange={(e) => setShowCommunityRatings(e.target.checked)}
            className="accent-[#bf574f]"
          />
          Show reference ratings on unrated posters
        </label>
        <button type="submit" className="ribbon-btn ribbon-btn-red">
          <Save className="h-3.5 w-3.5" /> Save Settings
        </button>
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="retro-card space-y-4 p-6">
          <h2 className="font-display text-2xl font-extrabold text-[#bf574f]">JSON Backup</h2>
          <p className="text-sm text-[#5c4b3f]">
            Storing <strong>{items.length}</strong> titles, <strong>{diary.length}</strong> diary logs, and{" "}
            <strong>{lists.length}</strong> franchises locally.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={exportJson} className="ribbon-btn ribbon-btn-teal">
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
            <input ref={jsonInputRef} type="file" accept=".json,application/json" onChange={handleJsonUpload} className="hidden" />
            <button type="button" onClick={() => jsonInputRef.current?.click()} className="inline-flex h-10 items-center gap-1.5 border border-[#5c4b3f]/40 bg-[#eae1c9] px-4 text-xs font-bold text-[#342821] hover:border-[#bf574f]">
              <Upload className="h-3.5 w-3.5" /> Restore JSON
            </button>
          </div>
        </section>

        <section className="retro-card space-y-4 p-6">
          <h2 className="font-display text-2xl font-extrabold text-[#3f7d7e]">CSV Import</h2>
          <p className="text-sm text-[#5c4b3f]">
            Import your IMDb or Letterboxd CSV export. Letterboxd 5-star scores auto-convert to 10-point scale.
          </p>
          <input ref={csvInputRef} type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="hidden" />
          <button type="button" onClick={() => csvInputRef.current?.click()} className="ribbon-btn ribbon-btn-red">
            <Upload className="h-3.5 w-3.5" /> Upload CSV
          </button>
          {csvSummary && (
            <p className="bg-[#3f7d7e] px-3 py-2 text-xs font-semibold text-[#f6f0df]">
              {csvSummary}
            </p>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-dashed border-[#bf574f] bg-[#f6f0df] p-5">
        <h3 className="font-display text-lg font-bold text-[#bf574f]">Reset</h3>
        <button
          type="button"
          onClick={() => {
            if (window.confirm("Reset all local data back to defaults?")) resetArchive();
          }}
          className="inline-flex h-10 items-center gap-1.5 bg-[#bf574f] px-4 text-xs font-bold text-[#f6f0df]"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Data
        </button>
      </div>
    </div>
  );
}
