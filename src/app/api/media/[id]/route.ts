import fs from "node:fs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { mediaFiles, playbackHistory } from "@/db/schema";
import { eq } from "drizzle-orm";
import { generateId, resolveSafePath, VAULT_DIR } from "@/lib/vault";
import { serializeMediaFile } from "@/lib/media-serializers";
import { sanitizeFileName } from "@/lib/utils";

const patchSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  artist: z.string().max(200).optional(),
  album: z.string().max(200).optional(),
  albumArtist: z.string().max(200).optional(),
  genre: z.string().max(200).optional(),
  year: z.number().int().min(1800).max(2100).nullable().optional(),
  trackNumber: z.number().int().min(0).max(9999).nullable().optional(),
  lyrics: z.string().max(50000).optional(),
  tags: z.array(z.string().max(60)).max(50).optional(),
  exif: z.record(z.string(), z.unknown()).optional(),
  folderId: z.string().max(100).nullable().optional(),
  coverUrl: z.string().max(1000).nullable().optional(),
  subtitleUrl: z.string().max(1000).nullable().optional(),
  dominantColor: z.string().max(32).optional(),
  isFavorite: z.boolean().optional(),
  isTrashed: z.boolean().optional(),
  durationSec: z.number().nonnegative().optional(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  lastPositionSec: z.number().nonnegative().optional(),
  incrementPlay: z.boolean().optional(),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
  if (rows.length === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ item: serializeMediaFile(rows[0]) });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const existing = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
    if (existing.length === 0) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const current = existing[0];
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload", details: parsed.error.flatten() }, { status: 400 });
    }

    const d = parsed.data;
    const updates: Partial<typeof mediaFiles.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (d.title !== undefined) updates.title = sanitizeFileName(d.title);
    if (d.artist !== undefined) updates.artist = d.artist.trim();
    if (d.album !== undefined) updates.album = d.album.trim();
    if (d.albumArtist !== undefined) updates.albumArtist = d.albumArtist.trim();
    if (d.genre !== undefined) updates.genre = d.genre.trim();
    if (d.year !== undefined) updates.year = d.year;
    if (d.trackNumber !== undefined) updates.trackNumber = d.trackNumber;
    if (d.lyrics !== undefined) updates.lyrics = d.lyrics;
    if (d.tags !== undefined) updates.tagsJson = JSON.stringify(d.tags);
    if (d.exif !== undefined) updates.exifJson = JSON.stringify(d.exif);
    if (d.folderId !== undefined) updates.folderId = d.folderId;
    if (d.coverUrl !== undefined) updates.coverUrl = d.coverUrl;
    if (d.subtitleUrl !== undefined) updates.subtitleUrl = d.subtitleUrl;
    if (d.dominantColor !== undefined) updates.dominantColor = d.dominantColor;
    if (d.isFavorite !== undefined) updates.isFavorite = d.isFavorite;
    if (d.isTrashed !== undefined) {
      updates.isTrashed = d.isTrashed;
      updates.trashedAt = d.isTrashed ? new Date() : null;
    }
    if (d.durationSec !== undefined && d.durationSec > 0) updates.durationSec = d.durationSec;
    if (d.width !== undefined) updates.width = d.width;
    if (d.height !== undefined) updates.height = d.height;
    if (d.lastPositionSec !== undefined) updates.lastPositionSec = d.lastPositionSec;

    if (d.incrementPlay) {
      updates.playCount = (current.playCount || 0) + 1;
      updates.lastPlayedAt = new Date();
      await db.insert(playbackHistory).values({
        id: generateId("his"),
        mediaFileId: id,
        playedAt: new Date(),
      });
    }

    const [updated] = await db.update(mediaFiles).set(updates).where(eq(mediaFiles.id, id)).returning();
    return NextResponse.json({ ok: true, item: serializeMediaFile(updated) });
  } catch (error) {
    console.error("PATCH /api/media/[id] error:", error);
    return NextResponse.json({ error: "Failed to update file" }, { status: 500 });
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const permanent = url.searchParams.get("permanent") === "true";

    const existing = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
    if (existing.length === 0) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const row = existing[0];

    if (permanent || row.isTrashed) {
      if (row.vaultFileName) {
        try {
          const full = resolveSafePath(VAULT_DIR, row.vaultFileName);
          if (fs.existsSync(full)) fs.unlinkSync(full);
        } catch {
          // ignore
        }
      }
      await db.delete(mediaFiles).where(eq(mediaFiles.id, id));
      return NextResponse.json({ ok: true, deleted: true, permanent: true });
    }

    const [updated] = await db
      .update(mediaFiles)
      .set({ isTrashed: true, trashedAt: new Date(), updatedAt: new Date() })
      .where(eq(mediaFiles.id, id))
      .returning();

    return NextResponse.json({ ok: true, item: serializeMediaFile(updated), permanent: false });
  } catch (error) {
    console.error("DELETE /api/media/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete file" }, { status: 500 });
  }
}
