import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";

const POSTERS_DIR = path.join(process.cwd(), "public", "posters");

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "");
  if (!safeName || !safeName.endsWith(".jpg")) {
    return new NextResponse("Not found", { status: 404 });
  }

  // On Vercel, redirect straight to the static edge CDN file (zero disk reads)
  if (process.env.VERCEL) {
    return NextResponse.redirect(new URL(`/posters/${safeName}`, req.url), 308);
  }

  try {
    const filePath = path.join(POSTERS_DIR, safeName);
    const data = await fs.readFile(filePath);
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
