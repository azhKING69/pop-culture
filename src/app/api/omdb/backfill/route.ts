import { NextRequest, NextResponse } from "next/server";
import { fetchOmdbDetails } from "@/lib/omdb";
import type { MediaType } from "@/types/media";

interface BackfillRequestItem {
  id: string;
  title: string;
  year?: number;
  type?: MediaType;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { items?: BackfillRequestItem[] };
    const targets = Array.isArray(body.items) ? body.items : [];
    const results: Record<string, Awaited<ReturnType<typeof fetchOmdbDetails>>> = {};

    for (const target of targets) {
      let detail = await fetchOmdbDetails({
        title: target.title,
        year: target.year,
        type: target.type,
      });
      // Fallback without year if exact year mismatch
      if (!detail) {
        detail = await fetchOmdbDetails({
          title: target.title,
          type: target.type,
        });
      }
      if (detail) {
        results[target.id] = detail;
      }
    }

    return NextResponse.json({
      matched: Object.keys(results).length,
      total: targets.length,
      results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Backfill failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
