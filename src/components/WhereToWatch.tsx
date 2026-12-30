"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, Loader2, Tv2 } from "lucide-react";
import type { MediaItem } from "@/types/media";

interface Provider {
  id: number;
  name: string;
  logo: string;
}

interface ProviderResponse {
  region: string;
  stream: Provider[];
  rent: Provider[];
  buy: Provider[];
  free?: Provider[];
  link: string | null;
}

export function WhereToWatch({ item }: { item: MediaItem }) {
  const [data, setData] = useState<ProviderResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({
      type: item.type,
      title: item.title,
      year: String(item.year),
    });
    if (item.externalId) params.set("externalId", item.externalId);

    fetch(`/api/tmdb/providers?${params.toString()}`)
      .then((r) => r.json())
      .then((json: ProviderResponse) => {
        if (!cancelled) {
          setData(json);
          try {
            const cacheKey = "popculture_providers_in_v1";
            const raw = window.localStorage.getItem(cacheKey);
            const cache = raw ? JSON.parse(raw) : {};
            const streamNames = Array.from(
              new Set([
                ...(json.stream || []).map((p) => p.name),
                ...(json.free || []).map((p) => p.name),
              ])
            );
            cache[item.id] = { names: streamNames, updatedAt: Date.now() };
            window.localStorage.setItem(cacheKey, JSON.stringify(cache));
          } catch {
            // ignore storage quota errors
          }
        }
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, item.type, item.title, item.year, item.externalId]);

  const hasAny =
    data &&
    (data.stream.length > 0 ||
      data.rent.length > 0 ||
      data.buy.length > 0 ||
      (data.free && data.free.length > 0));

  const renderGroup = (label: string, list: Provider[]) => (
    <div className="space-y-1.5">
      <span className="font-ticket text-[10px] font-bold uppercase tracking-[0.12em] text-[#5c4b3f]">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <div
            key={p.id}
            className="flex items-center gap-2 border border-[#5c4b3f]/25 bg-[#f6f0df] px-2.5 py-1.5"
            title={p.name}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.logo}
              alt={p.name}
              className="h-5 w-5 rounded-[4px] object-cover"
            />
            <span className="text-xs font-bold text-[#342821]">{p.name}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <section className="retro-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tv2 className="h-4 w-4 text-[#bf574f]" />
          <h2 className="font-display text-xl font-extrabold text-[#bf574f]">
            Where to Watch in India
          </h2>
        </div>
        {data?.link && (
          <a
            href={data.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-ticket text-[10px] font-bold uppercase tracking-[0.08em] text-[#3f7d7e] hover:text-[#bf574f] hover:underline"
          >
            TMDB / JustWatch <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[#7d6b5c]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3f7d7e]" />
          Checking streaming availability in India...
        </div>
      ) : hasAny && data ? (
        <div className="flex flex-wrap gap-6">
          {data.stream.length > 0 && renderGroup("Stream", data.stream)}
          {data.free && data.free.length > 0 && renderGroup("Free", data.free)}
          {data.rent.length > 0 && renderGroup("Rent", data.rent)}
          {data.buy.length > 0 && renderGroup("Buy", data.buy)}
        </div>
      ) : (
        <p className="text-xs text-[#7d6b5c]">
          No current streaming, rent, or buy listings found for India on TMDB / JustWatch.
        </p>
      )}
    </section>
  );
}
