import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { playlistItems, playlists } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { generateId } from "@/lib/vault";
import { sanitizeFileName } from "@/lib/utils";

const patchSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  description: z.string().max(400).optional(),
  coverUrl: z.string().max(1000).nullable().optional(),
  addMediaId: z.string().max(100).optional(),
  removeMediaId: z.string().max(100).optional(),
  reorderIds: z.array(z.string().max(100)).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const existing = await db.select().from(playlists).where(eq(playlists.id, id)).limit(1);
    if (existing.length === 0) return NextResponse.json({ error: "Playlist not found" }, { status: 404 });

    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    const d = parsed.data;

    if (d.name !== undefined || d.description !== undefined || d.coverUrl !== undefined) {
      const updates: Partial<typeof playlists.$inferInsert> = { updatedAt: new Date() };
      if (d.name !== undefined) updates.name = sanitizeFileName(d.name);
      if (d.description !== undefined) updates.description = d.description;
      if (d.coverUrl !== undefined) updates.coverUrl = d.coverUrl;
      await db.update(playlists).set(updates).where(eq(playlists.id, id));
    }

    if (d.addMediaId && !existing[0].isSmart) {
      const current = await db.select().from(playlistItems).where(eq(playlistItems.playlistId, id));
      if (!current.some((x) => x.mediaFileId === d.addMediaId)) {
        await db.insert(playlistItems).values({
          id: generateId("pli"),
          playlistId: id,
          mediaFileId: d.addMediaId,
          position: current.length,
        });
      }
    }

    if (d.removeMediaId && !existing[0].isSmart) {
      await db
        .delete(playlistItems)
        .where(and(eq(playlistItems.playlistId, id), eq(playlistItems.mediaFileId, d.removeMediaId)));
    }

    if (d.reorderIds && !existing[0].isSmart) {
      await db.delete(playlistItems).where(eq(playlistItems.playlistId, id));
      for (let i = 0; i < d.reorderIds.length; i++) {
        await db.insert(playlistItems).values({
          id: generateId("pli"),
          playlistId: id,
          mediaFileId: d.reorderIds[i],
          position: i,
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("PATCH /api/playlists/[id] error:", error);
    return NextResponse.json({ error: "Failed to update playlist" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const existing = await db.select().from(playlists).where(eq(playlists.id, id)).limit(1);
    if (existing.length === 0) return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
    if (existing[0].isSmart) {
      return NextResponse.json({ error: "Smart playlists cannot be deleted" }, { status: 400 });
    }
    await db.delete(playlists).where(eq(playlists.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/playlists/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete playlist" }, { status: 500 });
  }
}
