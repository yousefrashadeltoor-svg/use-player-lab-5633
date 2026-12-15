/**
 * USE PLAYER — Offline local data layer
 * ---------------------------------------------------------------------------
 * Powers the standalone `USE PLAYER.html` build (and any host without the
 * PostgreSQL backend): every API call is answered from IndexedDB, so the
 * library, playlists, folders, settings and file bytes all live on-device.
 *
 * Nothing is intercepted on a normal http(s) deployment — the real backend
 * keeps serving. The shim only activates for file:// (or an explicit flag).
 */
import { detectCategory } from "@/lib/utils";
import type { MediaFileItem } from "@/lib/types";

const DB_NAME = "use-player-offline";
const DB_VERSION = 1;
const FILES = "files";
const META = "meta";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

export function isFileProtocol(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as Window & { __UP_FORCE_OFFLINE?: boolean };
  return w.location.protocol === "file:" || w.__UP_FORCE_OFFLINE === true;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function baseRecord(partial: Partial<MediaFileItem> & { originalName: string }): MediaFileItem {
  const name = partial.originalName;
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const now = new Date().toISOString();
  return {
    id: partial.id || makeId("m"),
    title: partial.title || name.replace(/\.[^.]+$/, ""),
    originalName: name,
    mimeType: partial.mimeType || "application/octet-stream",
    extension: ext,
    category: partial.category || detectCategory(name, partial.mimeType || ""),
    sizeBytes: partial.sizeBytes ?? 0,
    storageMode: partial.storageMode || "vault",
    vaultFileName: partial.vaultFileName ?? null,
    opfsPath: partial.opfsPath ?? null,
    localRelativePath: partial.localRelativePath ?? null,
    streamUrl: partial.streamUrl ?? null,
    linkedDirId: partial.linkedDirId ?? null,
    coverUrl: partial.coverUrl ?? null,
    subtitleUrl: partial.subtitleUrl ?? null,
    durationSec: partial.durationSec ?? 0,
    width: partial.width ?? null,
    height: partial.height ?? null,
    artist: partial.artist || "",
    album: partial.album || "",
    albumArtist: partial.albumArtist || "",
    genre: partial.genre || "",
    year: partial.year ?? null,
    trackNumber: partial.trackNumber ?? null,
    bitrate: partial.bitrate ?? null,
    sampleRate: partial.sampleRate ?? null,
    lyrics: partial.lyrics || "",
    tags: partial.tags || [],
    exif: partial.exif || {},
    dominantColor: partial.dominantColor || "#1a1a1a",
    isFavorite: partial.isFavorite ?? false,
    isTrashed: partial.isTrashed ?? false,
    trashedAt: partial.trashedAt ?? null,
    playCount: partial.playCount ?? 0,
    lastPlayedAt: partial.lastPlayedAt ?? null,
    lastPositionSec: partial.lastPositionSec ?? 0,
    folderId: partial.folderId ?? null,
    checksum: partial.checksum ?? null,
    createdAt: partial.createdAt || now,
    updatedAt: partial.updatedAt || now,
  };
}

export interface OfflineFileRow {
  id: string;
  record: MediaFileItem;
  blob?: Blob;
  cover?: Blob;
}

/* ------------------------------------------------------------------ writes */

export async function offlinePutFiles(rows: OfflineFileRow[]): Promise<MediaFileItem[]> {
  const out: MediaFileItem[] = [];
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(FILES, "readwrite");
    const store = t.objectStore(FILES);
    for (const row of rows) {
      const rec = baseRecord(row.record);
      store.put({ id: rec.id, record: rec, blob: row.blob, cover: row.cover });
      out.push(rec);
    }
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
  return out;
}

export async function offlinePatchMedia(id: string, patch: Partial<MediaFileItem>): Promise<void> {
  const existing = await tx<OfflineFileRow | undefined>(FILES, "readonly", (s) => s.get(id) as IDBRequest<OfflineFileRow | undefined>);
  if (!existing) return;
  const record = { ...existing.record, ...patch, updatedAt: new Date().toISOString() };
  await tx(FILES, "readwrite", (s) => s.put({ ...existing, record }));
}

export async function offlinePutMeta(key: string, value: unknown): Promise<void> {
  await tx(META, "readwrite", (s) => s.put({ key, value }));
}

export async function offlineGetMeta<T>(key: string): Promise<T | null> {
  const row = await tx<{ key: string; value: T } | undefined>(META, "readonly", (s) => s.get(key));
  return row ? row.value : null;
}

/* ------------------------------------------------------------------- reads */

export async function offlineAllFiles(): Promise<OfflineFileRow[]> {
  try {
    return (await tx<OfflineFileRow[]>(FILES, "readonly", (s) => s.getAll() as IDBRequest<OfflineFileRow[]>)) || [];
  } catch {
    return [];
  }
}

export async function offlineGetBlob(id: string): Promise<Blob | null> {
  const row = await tx<OfflineFileRow | undefined>(FILES, "readonly", (s) => s.get(id) as IDBRequest<OfflineFileRow | undefined>);
  return row?.blob ?? null;
}

export async function offlineGetCover(id: string): Promise<Blob | null> {
  const row = await tx<OfflineFileRow | undefined>(FILES, "readonly", (s) => s.get(id) as IDBRequest<OfflineFileRow | undefined>);
  return row?.cover ?? null;
}

export async function offlineDelete(id: string): Promise<void> {
  await tx(FILES, "readwrite", (s) => s.delete(id));
}

export async function offlineStats() {
  const rows = await offlineAllFiles();
  const bytes = rows.reduce((n, r) => n + (r.blob?.size || r.record.sizeBytes || 0), 0);
  return { count: rows.length, bytes };
}

/* ---------------------------------------------------------- fetch interceptor */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseUploadUrl(url: string): { id: string; kind: "stream" | "cover" | "patch" | "delete" } | null {
  const m = url.match(/\/api\/media\/([^/?]+)\/(stream|cover)/);
  if (m) return { id: decodeURIComponent(m[1]), kind: m[2] as "stream" | "cover" };
  const p = url.match(/\/api\/media\/([^/?]+)$/);
  if (p) return { id: decodeURIComponent(p[1]), kind: "patch" };
  return null;
}

let installed = false;

export function installOfflineFetch(): void {
  if (installed || typeof window === "undefined") return;
  if (!isFileProtocol()) return;
  installed = true;

  const original = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl, window.location.href);
    const path = url.pathname;
    const method = (init?.method || (typeof input !== "string" && !(input instanceof URL) ? input.method : "GET") || "GET").toUpperCase();

    if (!path.startsWith("/api/")) return original(input as RequestInfo, init);

    try {
      /* ---- library ---- */
      if (path === "/api/library" && method === "GET") {
        const rows = await offlineAllFiles();
        const [folders, playlists, bookmarks, playbackState, history] = await Promise.all([
          offlineGetMeta("folders"),
          offlineGetMeta("playlists"),
          offlineGetMeta("bookmarks"),
          offlineGetMeta("playback"),
          offlineGetMeta("history"),
        ]);
        const usage = await offlineStats();
        return json({
          media: rows.map((r) => ({ ...r.record, coverUrl: r.cover ? `/api/media/${r.id}/cover` : r.record.coverUrl })),
          folders: folders || [],
          playlists: playlists || [],
          bookmarks: bookmarks || [],
          linkedDirectories: [],
          history: history || [],
          playbackState,
          vaultUsage: { totalBytes: usage.bytes, fileCount: usage.count, coverBytes: 0 },
        });
      }

      /* ---- register (import without blobs: OPFS/local records) ---- */
      if (path === "/api/media/register" && method === "POST") {
        const body = JSON.parse(String(init?.body || "{}")) as { items?: Array<Partial<MediaFileItem>> };
        const items = (body.items || []).map((i) => baseRecord({ ...(i as Partial<MediaFileItem>), originalName: i.originalName || "file" }));
        await offlinePutFiles(items.map((record) => ({ id: record.id, record })));
        return json({ items });
      }

      /* ---- upload (multipart with real bytes) ---- */
      if (path === "/api/media/upload" && method === "POST") {
        const fd = init?.body instanceof FormData ? init.body : new FormData();
        const files = fd.getAll("files") as File[];
        const folderId = (fd.get("folderId") as string) || null;
        const created: MediaFileItem[] = [];
        for (const f of files) {
          const record = baseRecord({
            originalName: f.name,
            mimeType: f.type || "application/octet-stream",
            sizeBytes: f.size,
            storageMode: "vault",
            folderId,
            category: detectCategory(f.name, f.type),
          });
          created.push(record);
        }
        const rows = await offlinePutFiles(created.map((record, i) => ({ id: record.id, record, blob: files[i] })));
        return json({ items: rows });
      }

      /* ---- single media ops ---- */
      const mediaOp = parseUploadUrl(path);
      if (mediaOp && mediaOp.kind === "stream" && method === "GET") {
        const blob = await offlineGetBlob(mediaOp.id);
        if (!blob) return json({ error: "not found" }, 404);
        return new Response(blob, { headers: { "Content-Type": blob.type || "application/octet-stream" } });
      }
      if (mediaOp && mediaOp.kind === "cover") {
        if (method === "GET") {
          const cover = await offlineGetCover(mediaOp.id);
          if (!cover) return json({ error: "no cover" }, 404);
          return new Response(cover, { headers: { "Content-Type": cover.type || "image/jpeg" } });
        }
        if (method === "POST") {
          const fd = init?.body instanceof FormData ? init.body : new FormData();
          const cover = fd.get("file") as File | null;
          const existing = await tx<OfflineFileRow | undefined>(FILES, "readonly", (s) => s.get(mediaOp.id) as IDBRequest<OfflineFileRow | undefined>);
          if (existing && cover) {
            await tx(FILES, "readwrite", (s) => s.put({ ...existing, cover }));
          }
          return json({ ok: true });
        }
      }
      if (mediaOp && mediaOp.kind === "patch" && method === "PATCH") {
        await offlinePatchMedia(mediaOp.id, JSON.parse(String(init?.body || "{}")));
        return json({ ok: true });
      }
      if (mediaOp && mediaOp.kind === "patch" && method === "DELETE") {
        const url2 = url.searchParams.get("permanent");
        if (url2 === "1" || url.searchParams.get("permanent") === "true") await offlineDelete(mediaOp.id);
        else await offlinePatchMedia(mediaOp.id, { isTrashed: true, trashedAt: new Date().toISOString() });
        return json({ ok: true });
      }

      /* ---- folders / playlists / bookmarks / playback ---- */
      const coll = path.match(/^\/api\/(folders|playlists|bookmarks|playback-state)(\/|$)/);
      if (coll) {
        const key = coll[1];
        if (method === "GET") return json((await offlineGetMeta(key)) || (key === "playback-state" ? null : []));
        if (method === "POST" || method === "PUT") {
          const body = JSON.parse(String(init?.body || "{}"));
          if (key === "playback-state") {
            await offlinePutMeta("playback", body.state ?? body);
            return json({ ok: true });
          }
          const list: any[] = (await offlineGetMeta<any[]>(key)) || [];
          const id = makeId(key.slice(0, 2));
          const record = { id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...body };
          list.push(record);
          await offlinePutMeta(key, list);
          return json(record);
        }
      }
      if (/^\/api\/(folders|playlists|bookmarks)\/[^/]+$/.test(path) && method === "PATCH") {
        const key = path.split("/")[2];
        const id = path.split("/")[3];
        const list: any[] = (await offlineGetMeta<any[]>(key)) || [];
        const idx = list.findIndex((x) => x.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...JSON.parse(String(init?.body || "{}")) };
        await offlinePutMeta(key, list);
        return json(list[idx] || { ok: true });
      }
      if (/^\/api\/(folders|playlists|bookmarks)\/[^/]+$/.test(path) && method === "DELETE") {
        const key = path.split("/")[2];
        const id = path.split("/")[3];
        const list: any[] = (await offlineGetMeta<any[]>(key)) || [];
        await offlinePutMeta(key, list.filter((x) => x.id !== id));
        return json({ ok: true });
      }

      /* ---- AI: history only (answers come from the local engine) ---- */
      if (path === "/api/ai/chat" && method === "GET") {
        const messages = (await offlineGetMeta<any[]>("aiMessages")) || [];
        return json({
          messages,
          stats: { version: "local", sizeBytes: 0, sizeMB: 0, totalCommands: 0, totalIntents: 0, loaded: false, loadTimeMs: 0 },
        });
      }
      if (path === "/api/ai/chat" && method === "DELETE") {
        await offlinePutMeta("aiMessages", []);
        return json({ ok: true });
      }

      /* ---- health ---- */
      if (path === "/api/health") return json({ ok: true, offline: true, mode: "local-html" });

      return json({ error: "Offline build: endpoint not available locally", path }, 404);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "offline error" }, 500);
    }
  };
}
