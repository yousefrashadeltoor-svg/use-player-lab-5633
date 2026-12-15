import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { folders, linkedDirectories, mediaFiles } from "@/db/schema";
import { ensureSystemDefaults, generateId, getDefaultFolderIdForCategory } from "@/lib/vault";
import { detectCategory, getExtension, sanitizeFileName, stripExtension } from "@/lib/utils";
import { serializeMediaFile } from "@/lib/media-serializers";

const itemSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  originalName: z.string().min(1).max(300),
  mimeType: z.string().max(200).optional(),
  sizeBytes: z.number().nonnegative().optional(),
  storageMode: z.enum(["opfs", "local-handle", "stream"]),
  opfsPath: z.string().max(500).optional().nullable(),
  localRelativePath: z.string().max(1000).optional().nullable(),
  streamUrl: z.string().max(2000).optional().nullable(),
  linkedDirId: z.string().max(100).optional().nullable(),
  folderId: z.string().max(100).optional().nullable(),
  durationSec: z.number().nonnegative().optional(),
  width: z.number().int().positive().optional().nullable(),
  height: z.number().int().positive().optional().nullable(),
  artist: z.string().max(200).optional(),
  album: z.string().max(200).optional(),
  genre: z.string().max(200).optional(),
  year: z.number().int().optional().nullable(),
  coverUrl: z.string().max(1000).optional().nullable(),
});

const payloadSchema = z.object({
  items: z.array(itemSchema).min(1).max(500),
  linkedDirectory: z
    .object({
      id: z.string().min(1).max(100),
      name: z.string().min(1).max(200),
      permissionMode: z.enum(["read", "readwrite"]).default("readwrite"),
    })
    .optional(),
});

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const raw = await req.json();
    const parsed = payloadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid registration payload", details: parsed.error.flatten() }, { status: 400 });
    }

    let linkedFolderId: string | null = null;
    if (parsed.data.linkedDirectory) {
      const ld = parsed.data.linkedDirectory;
      linkedFolderId = `fld_${ld.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 16)}`;
      await db
        .insert(folders)
        .values({
          id: linkedFolderId,
          name: sanitizeFileName(ld.name),
          description: "مجلد مرتبط مباشرة من الجهاز (قراءة في مكانه بدون نسخ)",
          sourceType: "local-handle",
          localDirName: ld.name,
          color: "#10b981",
          icon: "hard-drive",
        })
        .onConflictDoNothing();

      await db
        .insert(linkedDirectories)
        .values({
          id: ld.id,
          name: sanitizeFileName(ld.name),
          folderId: linkedFolderId,
          permissionMode: ld.permissionMode,
          fileCount: parsed.data.items.length,
        })
        .onConflictDoUpdate({
          target: linkedDirectories.id,
          set: {
            fileCount: parsed.data.items.length,
            lastScannedAt: new Date(),
          },
        });
    }

    const created = [];
    for (const item of parsed.data.items) {
      const originalName = sanitizeFileName(item.originalName);
      const ext = getExtension(originalName);
      const mimeType = item.mimeType || (item.storageMode === "stream" ? "application/x-mpegURL" : "application/octet-stream");
      const category = item.storageMode === "stream" && ext === "m3u8" ? "video" : detectCategory(originalName, mimeType);
      const id = generateId("med");
      const folderId = item.folderId || linkedFolderId || getDefaultFolderIdForCategory(category);

      const [row] = await db
        .insert(mediaFiles)
        .values({
          id,
          title: item.title?.trim() || stripExtension(originalName),
          originalName,
          mimeType,
          extension: ext,
          category,
          sizeBytes: Math.round(item.sizeBytes || 0),
          storageMode: item.storageMode,
          opfsPath: item.opfsPath ?? null,
          localRelativePath: item.localRelativePath ?? null,
          streamUrl: item.streamUrl ?? null,
          linkedDirId: item.linkedDirId ?? parsed.data.linkedDirectory?.id ?? null,
          folderId,
          durationSec: item.durationSec || 0,
          width: item.width ?? null,
          height: item.height ?? null,
          artist: item.artist ?? "",
          album: item.album ?? "",
          genre: item.genre ?? "",
          year: item.year ?? null,
          coverUrl: item.coverUrl ?? null,
        })
        .returning();

      created.push(serializeMediaFile(row));
    }

    return NextResponse.json({ ok: true, items: created, linkedFolderId }, { status: 201 });
  } catch (error) {
    console.error("POST /api/media/register error:", error);
    return NextResponse.json({ error: "Failed to register files" }, { status: 500 });
  }
}
