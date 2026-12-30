import { NextRequest, NextResponse } from "next/server";
import { searchTmdb } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") || "";
  const page = parseInt(req.nextUrl.searchParams.get("page") || "1", 10) || 1;
  if (q.trim().length < 2) {
    return NextResponse.json({ results: [], page: 1, totalPages: 1 });
  }
  try {
    const data = await searchTmdb(q, page);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "TMDB search failed";
    return NextResponse.json({ error: message, results: [], page: 1, totalPages: 1 }, { status: 500 });
  }
}
