import fs from "node:fs";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { mediaFiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { COVERS_DIR, ensureStorageDirs, resolveSafePath, SUBTITLES_DIR } from "@/lib/vault";
import { getExtension, srtToVtt } from "@/lib/utils";
import { serializeMediaFile } from "@/lib/media-serializers";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    ensureStorageDirs();
    const { id } = await context.params;
    const url = new URL(req.url);
    const kind = url.searchParams.get("kind") || "cover";

    const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id)).limit(1);
    if (rows.length === 0) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (kind === "subtitle") {
      const text = await file.text();
      const vtt = srtToVtt(text);
      const subName = `${id}_${Date.now()}.vtt`;
      fs.writeFileSync(resolveSafePath(SUBTITLES_DIR, subName), vtt, "utf8");
      const subtitleUrl = `/api/subtitles/${subName}`;
      const [updated] = await db
        .update(mediaFiles)
        .set({ subtitleUrl, updatedAt: new Date() })
        .where(eq(mediaFiles.id, id))
        .returning();
      return NextResponse.json({ ok: true, subtitleUrl, item: serializeMediaFile(updated) });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const rawExt = getExtension(file.name);
    const ext = ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(rawExt) ? rawExt : "jpg";
    const coverName = `${id}_${Date.now()}.${ext}`;
    fs.writeFileSync(resolveSafePath(COVERS_DIR, coverName), buf);
    const coverUrl = `/api/covers/${coverName}`;

    const [updated] = await db
      .update(mediaFiles)
      .set({ coverUrl, updatedAt: new Date() })
      .where(eq(mediaFiles.id, id))
      .returning();

    return NextResponse.json({ ok: true, coverUrl, item: serializeMediaFile(updated) });
  } catch (error) {
    console.error("POST /api/media/[id]/cover error:", error);
    return NextResponse.json({ error: "Failed to save asset" }, { status: 500 });
  }
}
