import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { folders, linkedDirectories, mediaFiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { sanitizeFileName } from "@/lib/utils";

const patchSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  description: z.string().max(400).optional(),
  color: z.string().max(32).optional(),
  isPinned: z.boolean().optional(),
  parentId: z.string().max(100).nullable().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid folder payload" }, { status: 400 });
    }
    const d = parsed.data;
    const updates: Partial<typeof folders.$inferInsert> = { updatedAt: new Date() };
    if (d.name !== undefined) updates.name = sanitizeFileName(d.name);
    if (d.description !== undefined) updates.description = d.description;
    if (d.color !== undefined) updates.color = d.color;
    if (d.isPinned !== undefined) updates.isPinned = d.isPinned;
    if (d.parentId !== undefined) updates.parentId = d.parentId;

    const [updated] = await db.update(folders).set(updates).where(eq(folders.id, id)).returning();
    if (!updated) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    return NextResponse.json({ ok: true, folder: updated });
  } catch (error) {
    console.error("PATCH /api/folders/[id] error:", error);
    return NextResponse.json({ error: "Failed to update folder" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const existing = await db.select().from(folders).where(eq(folders.id, id)).limit(1);
    if (existing.length === 0) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    if (existing[0].isSystem) {
      return NextResponse.json({ error: "System folders cannot be deleted" }, { status: 400 });
    }
    if (existing[0].sourceType === "local-handle") {
      await db.delete(mediaFiles).where(eq(mediaFiles.folderId, id));
      await db.delete(linkedDirectories).where(eq(linkedDirectories.folderId, id));
    }
    await db.delete(folders).where(eq(folders.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/folders/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete folder" }, { status: 500 });
  }
}
