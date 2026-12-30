import { NextRequest, NextResponse } from "next/server";
import { fetchOmdbDetails } from "@/lib/omdb";
import type { MediaType } from "@/types/media";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || undefined;
  const title = req.nextUrl.searchParams.get("title") || undefined;
  const yearParam = req.nextUrl.searchParams.get("year");
  const year = yearParam ? parseInt(yearParam, 10) : undefined;
  const rawType = req.nextUrl.searchParams.get("type");
  const type: MediaType | undefined =
    rawType === "movie" || rawType === "series" ? rawType : undefined;
  const includeEpisodes = req.nextUrl.searchParams.get("episodes") === "1";

  try {
    const details = await fetchOmdbDetails(
      { id, title, year, type },
      { includeEpisodes }
    );
    if (!details) {
      return NextResponse.json({ error: "Title not found on OMDb" }, { status: 404 });
    }
    return NextResponse.json({ details });
  } catch (err) {
    const message = err instanceof Error ? err.message : "OMDb details failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
