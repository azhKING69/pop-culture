import type { DiaryEntry, MediaItem } from "@/types/media";
import { resolvePosterUrl } from "@/lib/poster-url";

const COLORS = {
  cream: "#eae1c9",
  paper: "#f6f0df",
  red: "#bf574f",
  teal: "#3f7d7e",
  tealLight: "#62a5a6",
  ink: "#342821",
  inkDark: "#241b16",
  muted: "#5c4b3f",
  faint: "#8b7a6b",
};

const FONT_BRAND = `"Unbounded", "Bricolage Grotesque", sans-serif`;
const FONT_DISPLAY = `"Bricolage Grotesque", "DM Sans", sans-serif`;
const FONT_BODY = `"DM Sans", system-ui, sans-serif`;
const FONT_MONO = `"IBM Plex Mono", ui-monospace, monospace`;

function loadPosterImage(rawUrl?: string): Promise<HTMLImageElement | null> {
  if (!rawUrl) return Promise.resolve(null);
  const resolved = resolvePosterUrl(rawUrl) || rawUrl;
  // Append a distinct query param for cross-origin canvas loads so browsers never
  // reject a previously cached non-CORS <img> response from the same URL.
  const src = resolved.startsWith("http")
    ? `${resolved}${resolved.includes("?") ? "&" : "?"}pc_cors=1`
    : resolved;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = "";

  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = words[i];
      if (lines.length === maxLines - 1) {
        // Put remaining words on the last line and truncate with ellipsis if needed
        let last = line;
        for (let j = i + 1; j < words.length; j++) {
          const next = `${last} ${words[j]}`;
          if (ctx.measureText(next + "…").width <= maxWidth) {
            last = next;
          } else {
            last = last + "…";
            break;
          }
        }
        lines.push(last);
        return lines;
      }
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function drawDashedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color = "rgba(92,75,63,0.42)"
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawPolaroidPoster(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  title: string,
  x: number,
  y: number,
  w: number,
  h: number,
  pad: number
) {
  ctx.save();
  ctx.shadowColor = "rgba(36, 27, 22, 0.28)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  const ix = x + pad;
  const iy = y + pad;
  const iw = w - pad * 2;
  const ih = h - pad * 2;

  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(ix, iy, iw, ih);

  if (img) {
    drawCoverImage(ctx, img, ix, iy, iw, ih);
  } else {
    ctx.save();
    ctx.fillStyle = COLORS.red;
    ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = COLORS.paper;
    ctx.font = `800 ${Math.round(iw * 0.12)}px ${FONT_DISPLAY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = wrapText(ctx, title, iw - 28, 4);
    const lh = Math.round(iw * 0.14);
    const startY = iy + ih / 2 - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, ix + iw / 2, startY + idx * lh);
    });
    ctx.restore();
  }
}

function drawBrandWordmark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  size: number,
  light = false
) {
  ctx.save();
  ctx.font = `900 ${size}px ${FONT_BRAND}`;
  ctx.textBaseline = "alphabetic";
  const left = "pop-";
  const right = "culture";
  const lw = ctx.measureText(left).width;
  const rw = ctx.measureText(right).width;
  const startX = cx - (lw + rw) / 2;

  ctx.textAlign = "left";
  ctx.fillStyle = light ? COLORS.paper : COLORS.red;
  ctx.fillText(left, startX, y);
  ctx.fillStyle = light ? COLORS.cream : COLORS.teal;
  ctx.fillText(right, startX + lw, y);
  ctx.restore();
}

function formatTicketDate(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt
    .toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    })
    .toUpperCase();
}

/**
 * Generates a crisp 4:5 (1080x1350) vintage screening ticket PNG for a single diary entry.
 */
export async function renderDiaryEntryTicket(
  canvas: HTMLCanvasElement,
  entry: DiaryEntry,
  item: MediaItem,
  handle?: string
): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Outer warm cream background
  ctx.fillStyle = COLORS.cream;
  ctx.fillRect(0, 0, W, H);

  // Subtle top & bottom terracotta strips
  ctx.fillStyle = COLORS.red;
  ctx.fillRect(0, 0, W, 18);
  ctx.fillRect(0, H - 18, W, 18);

  // Inner ticket frame
  const mx = 68;
  const my = 66;
  const mw = W - mx * 2;
  const mh = H - my * 2;

  ctx.save();
  ctx.shadowColor = "rgba(36, 27, 22, 0.16)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(mx, my, mw, mh);
  ctx.restore();

  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(mx, my, mw, mh);

  // Header
  drawBrandWordmark(ctx, W / 2, my + 78, 42);

  ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.faint;
  ctx.textAlign = "center";
  const stubLabel = entry.rewatch
    ? `ADMIT ONE · REWATCH · ${(entry.format || "SCREENING").toUpperCase()}`
    : `ADMIT ONE · ${(entry.format || "SCREENING").toUpperCase()}`;
  ctx.fillText(stubLabel, W / 2, my + 114);

  drawDashedLine(ctx, mx + 44, mx + mw - 44, my + 146);

  // Centered 2:3 Polaroid poster
  const posterImg = await loadPosterImage(item.posterUrl);
  const pw = 420;
  const ph = 620;
  drawPolaroidPoster(ctx, posterImg, item.title, (W - pw) / 2, my + 186, pw, ph, 14);

  // Title
  let cursorY = my + 868;
  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.red;
  ctx.font = `800 50px ${FONT_DISPLAY}`;
  const titleLines = wrapText(ctx, item.title, mw - 120, 2);
  titleLines.forEach((ln) => {
    ctx.fillText(ln, W / 2, cursorY);
    cursorY += 56;
  });

  // Meta line
  ctx.font = `600 22px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.muted;
  const metaParts = [item.year ? String(item.year) : "", item.director.split(",")[0].trim()]
    .filter(Boolean)
    .join(" · ");
  ctx.fillText(metaParts, W / 2, cursorY + 4);
  cursorY += 48;

  // Rating pill (if user rated)
  const shownRating = entry.rating ?? item.userRating;
  if (shownRating !== null && shownRating > 0) {
    const ratingText = `★ ${shownRating} / 10`;
    ctx.font = `700 22px ${FONT_MONO}`;
    const rw = ctx.measureText(ratingText).width + 44;
    const rx = W / 2 - rw / 2;
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(rx, cursorY - 28, rw, 44);
    ctx.fillStyle = COLORS.cream;
    ctx.fillText(ratingText, W / 2, cursorY + 2);
    cursorY += 56;
  }

  // Note
  const noteText = (entry.note || "").trim();
  if (noteText && noteText !== "Watched." && !noteText.startsWith("Watched ")) {
    ctx.font = `500 24px ${FONT_BODY}`;
    ctx.fillStyle = COLORS.ink;
    const noteLines = wrapText(ctx, `“${noteText}”`, mw - 160, 2);
    noteLines.forEach((ln) => {
      ctx.fillText(ln, W / 2, cursorY + 8);
      cursorY += 32;
    });
  }

  // Perforated footer
  const footLineY = my + mh - 102;
  drawDashedLine(ctx, mx + 44, mx + mw - 44, footLineY);

  // Subtle side ticket notches
  ctx.fillStyle = COLORS.cream;
  ctx.beginPath();
  ctx.arc(mx, footLineY, 18, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx + mw, footLineY, 18, Math.PI / 2, -Math.PI / 2);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.faint;
  ctx.fillText(formatTicketDate(entry.watchedDate), mx + 52, footLineY + 62);

  const cleanHandle = (handle || "").trim();
  if (cleanHandle) {
    ctx.textAlign = "right";
    ctx.font = `700 20px ${FONT_MONO}`;
    ctx.fillStyle = COLORS.teal;
    ctx.fillText(cleanHandle.startsWith("@") ? cleanHandle : `@${cleanHandle}`, mx + mw - 52, footLineY + 62);
  }
}

export interface RecapCardOptions {
  heading: string;
  subLabel: string;
  statLine: string;
  items: MediaItem[];
  ratingsById?: Map<string, number | null>;
  handle?: string;
}

/**
 * Generates a crisp 9:16 (1080x1920) Instagram Story recap card PNG featuring a 2x2 Polaroid grid.
 */
export async function renderRecapStoryCard(
  canvas: HTMLCanvasElement,
  opts: RecapCardOptions
): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background cream
  ctx.fillStyle = COLORS.cream;
  ctx.fillRect(0, 0, W, H);

  // Top terracotta cinema header band
  ctx.fillStyle = COLORS.red;
  ctx.fillRect(0, 0, W, 330);

  drawBrandWordmark(ctx, W / 2, 130, 48, true);

  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.paper;
  const headingText = (opts.heading || "MY TOP FOUR").toUpperCase();
  let headingSize = 72;
  ctx.font = `900 ${headingSize}px ${FONT_BRAND}`;
  while (headingSize > 38 && ctx.measureText(headingText).width > W - 110) {
    headingSize -= 4;
    ctx.font = `900 ${headingSize}px ${FONT_BRAND}`;
  }
  ctx.fillText(headingText, W / 2, 232);

  ctx.font = `600 22px ${FONT_MONO}`;
  ctx.fillStyle = "rgba(246, 240, 223, 0.88)";
  ctx.fillText(opts.subLabel.toUpperCase(), W / 2, 286);

  // 2x2 Polaroid Poster Grid
  const picked = opts.items.slice(0, 4);
  const imgs = await Promise.all(picked.map((it) => loadPosterImage(it.posterUrl)));

  const cardW = 420;
  const cardH = 620;
  const gapX = 56;
  const gapY = 72;
  const gridW = cardW * 2 + gapX;
  const startX = (W - gridW) / 2;
  const startY = 408;

  picked.forEach((it, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    drawPolaroidPoster(ctx, imgs[idx], it.title, x, y, cardW, cardH - 58, 12);

    // Caption under each poster
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.ink;
    ctx.font = `700 22px ${FONT_DISPLAY}`;
    const maxTitleW = cardW - 76;
    const caption = wrapText(ctx, it.title, maxTitleW, 1)[0] || it.title;
    ctx.fillText(caption, x + 2, y + cardH - 18);

    const userR = opts.ratingsById?.get(it.id);
    const shownR = userR && userR > 0 ? userR : it.communityRating;
    if (shownR > 0) {
      ctx.textAlign = "right";
      ctx.fillStyle = COLORS.red;
      ctx.font = `700 20px ${FONT_MONO}`;
      ctx.fillText(`★${Number.isInteger(shownR) ? shownR : shownR.toFixed(1)}`, x + cardW - 2, y + cardH - 19);
    }
  });

  // Footer ticket strip
  const footY = H - 180;
  drawDashedLine(ctx, 84, W - 84, footY);

  ctx.textAlign = "center";
  ctx.font = `700 26px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(opts.statLine.toUpperCase(), W / 2, footY + 64);

  const cleanHandle = (opts.handle || "").trim();
  ctx.font = `600 22px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.teal;
  ctx.fillText(
    cleanHandle ? (cleanHandle.startsWith("@") ? cleanHandle : `@${cleanHandle}`) : "pop-culture",
    W / 2,
    footY + 112
  );
}
