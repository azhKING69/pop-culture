import { NextRequest, NextResponse } from "next/server";
import { fetchTmdbDetails } from "@/lib/tmdb";
import type { MediaType } from "@/types/media";

export async function GET(req: NextRequest) {
  const idParam = req.nextUrl.searchParams.get("id");
  const rawType = req.nextUrl.searchParams.get("type");
  const tmdbId = idParam ? parseInt(idParam, 10) : NaN;
  const type: MediaType = rawType === "series" ? "series" : "movie";

  if (Number.isNaN(tmdbId)) {
    return NextResponse.json({ error: "Missing TMDB id" }, { status: 400 });
  }

  try {
    const details = await fetchTmdbDetails(tmdbId, type, type === "series");
    if (!details) {
      return NextResponse.json({ error: "Not found on TMDB" }, { status: 404 });
    }
    return NextResponse.json({ details });
  } catch (err) {
    const message = err instanceof Error ? err.message : "TMDB details failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
