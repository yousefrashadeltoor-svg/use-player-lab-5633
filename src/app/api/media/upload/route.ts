import fs from "node:fs";
import { NextResponse } from "next/server";
import { parseBuffer } from "music-metadata";
import { db } from "@/db";
import { mediaFiles } from "@/db/schema";
import {
  COVERS_DIR,
  computeSha256,
  ensureSystemDefaults,
  generateId,
  getDefaultFolderIdForCategory,
  resolveSafePath,
  VAULT_DIR,
} from "@/lib/vault";
import { detectCategory, getExtension, sanitizeFileName, stripExtension } from "@/lib/utils";
import { serializeMediaFile } from "@/lib/media-serializers";

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const formData = await req.formData();
    const files = formData.getAll("files") as File[];
    const requestedFolderId = (formData.get("folderId") as string | null)?.trim() || null;

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No files uploaded" }, { status: 400 });
    }

    const createdItems = [];

    for (const file of files) {
      if (!(file instanceof File) || file.size === 0) continue;

      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const originalName = sanitizeFileName(file.name);
      const ext = getExtension(originalName);
      const mimeType = file.type || "application/octet-stream";
      const category = detectCategory(originalName, mimeType);
      const id = generateId("med");
      const vaultFileName = ext ? `${id}.${ext}` : id;
      const destPath = resolveSafePath(VAULT_DIR, vaultFileName);
      fs.writeFileSync(destPath, buffer);

      const checksum = computeSha256(buffer);
      let title = stripExtension(originalName);
      let artist = "";
      let album = "";
      let albumArtist = "";
      let genre = "";
      let year: number | null = null;
      let trackNumber: number | null = null;
      let durationSec = 0;
      let bitrate: number | null = null;
      let sampleRate: number | null = null;
      let lyrics = "";
      let coverUrl: string | null = null;

      // Extract real embedded audio metadata & album art using music-metadata
      if (category === "audio") {
        try {
          const meta = await parseBuffer(buffer, { mimeType, size: buffer.length });
          if (meta.common.title?.trim()) title = meta.common.title.trim();
          if (meta.common.artist?.trim()) artist = meta.common.artist.trim();
          if (meta.common.album?.trim()) album = meta.common.album.trim();
          if (meta.common.albumArtist?.trim()) albumArtist = meta.common.albumArtist.trim();
          if (meta.common.genres?.length) genre = meta.common.genres.join(", ");
          if (meta.common.year) year = meta.common.year;
          if (typeof (meta.common as { trackNumber?: number }).trackNumber === "number") {
            trackNumber = (meta.common as { trackNumber?: number }).trackNumber ?? null;
          }
          if (meta.format.duration && Number.isFinite(meta.format.duration)) {
            durationSec = meta.format.duration;
          }
          if (meta.format.bitrate) bitrate = Math.round(meta.format.bitrate);
          if (meta.format.sampleRate) sampleRate = Math.round(meta.format.sampleRate);
          if (meta.common.lyrics?.length) {
            const firstLyric = meta.common.lyrics[0];
            if (typeof firstLyric === "string") {
              lyrics = firstLyric;
            } else if (firstLyric?.text) {
              lyrics = firstLyric.text;
            }
          }
          const pic = meta.common.picture?.[0];
          if (pic?.data && pic.data.length > 0) {
            const picExt = pic.format?.includes("png") ? "png" : pic.format?.includes("webp") ? "webp" : "jpg";
            const coverFile = `${id}_cover.${picExt}`;
            fs.writeFileSync(resolveSafePath(COVERS_DIR, coverFile), Buffer.from(pic.data));
            coverUrl = `/api/covers/${coverFile}`;
          }
        } catch {
          // Non-fatal: continue with filename metadata
        }
      }

      if (category === "image") {
        coverUrl = `/api/media/${id}/stream`;
      }

      const folderId = requestedFolderId || getDefaultFolderIdForCategory(category);

      const [row] = await db
        .insert(mediaFiles)
        .values({
          id,
          title,
          originalName,
          mimeType,
          extension: ext,
          category,
          sizeBytes: buffer.length,
          storageMode: "vault",
          vaultFileName,
          coverUrl,
          durationSec,
          artist,
          album,
          albumArtist,
          genre,
          year,
          trackNumber,
          bitrate,
          sampleRate,
          lyrics,
          folderId,
          checksum,
        })
        .returning();

      createdItems.push(serializeMediaFile(row));
    }

    return NextResponse.json({ ok: true, items: createdItems, count: createdItems.length }, { status: 201 });
  } catch (error) {
    console.error("POST /api/media/upload error:", error);
    return NextResponse.json({ error: "Failed to upload files" }, { status: 500 });
  }
}
