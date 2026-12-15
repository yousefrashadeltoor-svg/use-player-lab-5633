import fs from "node:fs";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { mediaFiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { computeSha256, resolveSafePath, VAULT_DIR } from "@/lib/vault";

const MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  flac: "audio/flac",
  ogg: "audio/ogg",
  opus: "audio/opus",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  ogv: "video/ogg",
  m3u8: "application/vnd.apple.mpegurl",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
  html: "text/html; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
    if (rows.length === 0) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const row = rows[0];
    if (!row.vaultFileName) {
      return NextResponse.json({ error: "File stored client-side (OPFS or local handle)" }, { status: 404 });
    }

    const filePath = resolveSafePath(VAULT_DIR, row.vaultFileName);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "Vault file missing on disk" }, { status: 404 });
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const contentType =
      (row.mimeType && row.mimeType !== "application/octet-stream" ? row.mimeType : null) ||
      MIME_BY_EXT[row.extension.toLowerCase()] ||
      "application/octet-stream";

    const url = new URL(req.url);
    const isDownload = url.searchParams.get("download") === "1";
    const range = req.headers.get("range");

    const commonHeaders: Record<string, string> = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    };

    if (isDownload) {
      const encodedName = encodeURIComponent(row.originalName);
      commonHeaders["Content-Disposition"] = `attachment; filename*=UTF-8''${encodedName}`;
    }

    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
        if (start >= total || end < start) {
          return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
        }
        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(filePath, { start, end });
        const webStream = new ReadableStream({
          start(controller) {
            nodeStream.on("data", (chunk) => controller.enqueue(chunk));
            nodeStream.on("end", () => controller.close());
            nodeStream.on("error", (err) => controller.error(err));
          },
          cancel() {
            nodeStream.destroy();
          },
        });
        return new Response(webStream, {
          status: 206,
          headers: {
            ...commonHeaders,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(chunkSize),
          },
        });
      }
    }

    const nodeStream = fs.createReadStream(filePath);
    const webStream = new ReadableStream({
      start(controller) {
        nodeStream.on("data", (chunk) => controller.enqueue(chunk));
        nodeStream.on("end", () => controller.close());
        nodeStream.on("error", (err) => controller.error(err));
      },
      cancel() {
        nodeStream.destroy();
      },
    });

    return new Response(webStream, {
      status: 200,
      headers: {
        ...commonHeaders,
        "Content-Length": String(total),
      },
    });
  } catch (error) {
    console.error("GET /api/media/[id]/stream error:", error);
    return NextResponse.json({ error: "Stream error" }, { status: 500 });
  }
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
    if (rows.length === 0 || !rows[0].vaultFileName) {
      return NextResponse.json({ error: "File not editable on vault" }, { status: 404 });
    }
    const { content } = (await req.json()) as { content: string };
    if (typeof content !== "string") {
      return NextResponse.json({ error: "Invalid content" }, { status: 400 });
    }
    const buffer = Buffer.from(content, "utf8");
    const filePath = resolveSafePath(VAULT_DIR, rows[0].vaultFileName);
    fs.writeFileSync(filePath, buffer);
    await db
      .update(mediaFiles)
      .set({
        sizeBytes: buffer.length,
        checksum: computeSha256(buffer),
        updatedAt: new Date(),
      })
      .where(eq(mediaFiles.id, id));
    return NextResponse.json({ ok: true, sizeBytes: buffer.length });
  } catch (error) {
    console.error("PUT /api/media/[id]/stream error:", error);
    return NextResponse.json({ error: "Failed to save file" }, { status: 500 });
  }
}
