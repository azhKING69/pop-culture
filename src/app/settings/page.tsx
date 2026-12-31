"use client";

import React, { useRef } from "react";
import { Download, RotateCcw, Upload } from "lucide-react";
import { useArchive } from "@/context/ArchiveContext";
import type { ArchiveSnapshot } from "@/types/media";

export default function SettingsPage() {
  const { exportJson, importJson, resetArchive, notify } = useArchive();
  const jsonInputRef = useRef<HTMLInputElement>(null);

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

  return (
    <div className="flex min-h-[calc(100vh-150px)] flex-col animate-fade-up">
      <div className="space-y-5 sm:space-y-8">
        <div className="border-b border-dashed border-[#5c4b3f]/45 pb-3 sm:pb-5">
          <h1 className="font-display text-[26px] font-extrabold leading-none text-[#bf574f] sm:text-5xl">
            Settings
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
          <section className="retro-card flex flex-col justify-between space-y-3 p-4 sm:space-y-4 sm:p-6">
            <h2 className="font-display text-xl font-extrabold text-[#bf574f] sm:text-2xl">
              JSON Backup
            </h2>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={exportJson}
                className="ribbon-btn ribbon-btn-teal"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleJsonUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-1.5 border border-[#5c4b3f]/40 bg-[#eae1c9] px-4 text-xs font-bold text-[#342821] hover:border-[#bf574f]"
              >
                <Upload className="h-3.5 w-3.5" /> Restore JSON
              </button>
            </div>
          </section>

          <section className="flex flex-col justify-between space-y-3 border-2 border-dashed border-[#bf574f] bg-[#f6f0df] p-4 sm:space-y-4 sm:p-6">
            <h2 className="font-display text-xl font-extrabold text-[#bf574f] sm:text-2xl">
              Reset Personal Data
            </h2>
            <div>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Reset your personal Watchlist, Diary, My Lists, ratings, reviews, and episode progress? Archive, Franchises, and Editor's stay intact."
                    )
                  ) {
                    resetArchive();
                  }
                }}
                className="inline-flex h-10 items-center gap-1.5 bg-[#bf574f] px-4 text-xs font-bold text-[#f6f0df] hover:bg-[#9c423b]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Data
              </button>
            </div>
          </section>
        </div>
      </div>

      <div className="mt-auto flex flex-col items-center gap-2 pt-10 text-center">
        <a
          href="https://www.instagram.com/zizzyesque/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-brand text-xs font-bold leading-none tracking-[0.06em] text-[#bf574f] transition-opacity hover:opacity-75"
        >
          <span className="text-[13px] leading-none">©</span>
          <span>zizzyesque</span>
        </a>
        <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-normal text-[#7d6b5c]">
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="opacity-80 transition-opacity hover:opacity-100"
            aria-label="TMDB"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/tmdb-logo.svg" alt="TMDB" className="h-3.5 w-auto" />
          </a>
          <span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
        </div>
      </div>
    </div>
  );
}
