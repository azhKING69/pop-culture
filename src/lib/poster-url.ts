/**
 * Resolves poster URLs for fastest delivery:
 * - On Vercel (edge CDN): always serve static posters directly from `/posters/`
 *   with zero serverless function overhead.
 * - Locally: route `/posters/` through `/api/poster/` so posters downloaded at
 *   runtime load immediately without restarting `next start`.
 */
export function resolvePosterUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (process.env.NEXT_PUBLIC_VERCEL_ENV) {
    return url.startsWith("/api/poster/")
      ? url.replace("/api/poster/", "/posters/")
      : url;
  }
  return url.startsWith("/posters/")
    ? url.replace("/posters/", "/api/poster/")
    : url;
}
