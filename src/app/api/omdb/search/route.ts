import { NextRequest, NextResponse } from "next/server";
import { searchOmdb } from "@/lib/omdb";
import type { MediaType } from "@/types/media";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") || "";
  const rawType = req.nextUrl.searchParams.get("type");
  const type: MediaType | undefined =
    rawType === "movie" || rawType === "series" ? rawType : undefined;

  if (q.trim().length < 2) {
    return NextResponse.json({ results: [] });
  }

  try {
    const results = await searchOmdb(q, type);
    return NextResponse.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : "OMDb search failed";
    return NextResponse.json({ error: message, results: [] }, { status: 500 });
  }
}
