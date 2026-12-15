import fs from "node:fs";
import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  bookmarks,
  folders,
  linkedDirectories,
  mediaFiles,
  playbackHistory,
  playbackState,
  playlistItems,
  playlists,
} from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import {
  ensureSystemDefaults,
  generateId,
  getDefaultFolderIdForCategory,
  getVaultDiskUsage,
  resolveSafePath,
  VAULT_DIR,
} from "@/lib/vault";
import {
  serializeFolder,
  serializeMediaFile,
  serializePlaybackState,
  serializePlaylist,
} from "@/lib/media-serializers";

export async function GET() {
  try {
    await ensureSystemDefaults();

    const [
      mediaRows,
      folderRows,
      playlistRows,
      plItemRows,
      bookmarkRows,
      linkedRows,
      stateRows,
      historyRows,
    ] = await Promise.all([
      db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt)),
      db.select().from(folders).orderBy(asc(folders.sortOrder), desc(folders.createdAt)),
      db.select().from(playlists).orderBy(asc(playlists.sortOrder), desc(playlists.createdAt)),
      db.select().from(playlistItems).orderBy(asc(playlistItems.position), asc(playlistItems.addedAt)),
      db.select().from(bookmarks).orderBy(desc(bookmarks.createdAt)),
      db.select().from(linkedDirectories).orderBy(desc(linkedDirectories.createdAt)),
      db.select().from(playbackState).where(eq(playbackState.id, "default")).limit(1),
      db.select().from(playbackHistory).orderBy(desc(playbackHistory.playedAt)).limit(60),
    ]);

    const media = mediaRows.map(serializeMediaFile);
    const serializedFolders = folderRows.map((f) => serializeFolder(f, media));

    const plItemMap = new Map<string, string[]>();
    for (const row of plItemRows) {
      const list = plItemMap.get(row.playlistId) || [];
      list.push(row.mediaFileId);
      plItemMap.set(row.playlistId, list);
    }

    const serializedPlaylists = playlistRows.map((p) =>
      serializePlaylist(p, plItemMap.get(p.id) || [], media)
    );

    const state = stateRows[0] ? serializePlaybackState(stateRows[0]) : null;

    return NextResponse.json({
      media,
      folders: serializedFolders,
      playlists: serializedPlaylists,
      bookmarks: bookmarkRows.map((b) => ({
        id: b.id,
        mediaFileId: b.mediaFileId,
        label: b.label,
        timestampSec: Number(b.timestampSec || 0),
        endTimestampSec: b.endTimestampSec !== null ? Number(b.endTimestampSec) : null,
        pageNumber: b.pageNumber ?? null,
        note: b.note ?? "",
        createdAt: b.createdAt.toISOString(),
      })),
      linkedDirectories: linkedRows.map((d) => ({
        id: d.id,
        name: d.name,
        folderId: d.folderId ?? null,
        permissionMode: d.permissionMode,
        fileCount: d.fileCount,
        lastScannedAt: d.lastScannedAt.toISOString(),
        autoSync: Boolean(d.autoSync),
        createdAt: d.createdAt.toISOString(),
      })),
      playbackState: state,
      history: historyRows.map((h) => ({
        id: h.id,
        mediaFileId: h.mediaFileId,
        playedAt: h.playedAt.toISOString(),
        listenedSec: Number(h.listenedSec || 0),
        completed: Boolean(h.completed),
      })),
      vaultUsage: getVaultDiskUsage(),
    });
  } catch (error) {
    console.error("GET /api/library error:", error);
    return NextResponse.json({ error: "Failed to load library" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const body = (await req.json()) as { action?: string };
    const action = body.action;

    if (action === "organize_by_type") {
      const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.isTrashed, false));
      let moved = 0;
      for (const r of rows) {
        const target = getDefaultFolderIdForCategory(r.category);
        if (r.folderId !== target) {
          await db.update(mediaFiles).set({ folderId: target, updatedAt: new Date() }).where(eq(mediaFiles.id, r.id));
          moved++;
        }
      }
      return NextResponse.json({ ok: true, moved });
    }

    if (action === "organize_by_artist") {
      const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.isTrashed, false));
      const folderRows = await db.select().from(folders);
      const byName = new Map(folderRows.map((f) => [f.name.toLowerCase(), f.id]));
      let moved = 0;
      let created = 0;
      for (const r of rows) {
        if (r.category !== "audio" || !r.artist?.trim()) continue;
        const name = r.artist.trim();
        let fid = byName.get(name.toLowerCase());
        if (!fid) {
          fid = generateId("fld");
          await db.insert(folders).values({
            id: fid,
            name,
            parentId: "fld_music",
            categoryHint: "audio",
            color: "#38bdf8",
            sourceType: "vault",
          });
          byName.set(name.toLowerCase(), fid);
          created++;
        }
        if (r.folderId !== fid) {
          await db.update(mediaFiles).set({ folderId: fid, updatedAt: new Date() }).where(eq(mediaFiles.id, r.id));
          moved++;
        }
      }
      return NextResponse.json({ ok: true, moved, created });
    }

    if (action === "empty_trash") {
      const trashed = await db.select().from(mediaFiles).where(eq(mediaFiles.isTrashed, true));
      for (const f of trashed) {
        if (f.vaultFileName) {
          try {
            const p = resolveSafePath(VAULT_DIR, f.vaultFileName);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {
            // ignore
          }
        }
      }
      await db.delete(mediaFiles).where(eq(mediaFiles.isTrashed, true));
      return NextResponse.json({ ok: true, deleted: trashed.length });
    }

    if (action === "find_duplicates") {
      const rows = await db.select().from(mediaFiles).where(eq(mediaFiles.isTrashed, false));
      const map = new Map<string, string[]>();
      for (const r of rows) {
        const key = r.checksum || `${r.originalName.toLowerCase()}::${r.sizeBytes}`;
        const list = map.get(key) || [];
        list.push(r.id);
        map.set(key, list);
      }
      const groups = Array.from(map.values()).filter((g) => g.length > 1);
      return NextResponse.json({ ok: true, groups });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/library error:", error);
    return NextResponse.json({ error: "Library action failed" }, { status: 500 });
  }
}
