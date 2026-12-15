import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db } from "@/db";
import { folders, playlists, playbackState } from "@/db/schema";
import { eq } from "drizzle-orm";

export const STORAGE_ROOT = path.resolve(process.cwd(), "storage");
export const VAULT_DIR = path.join(STORAGE_ROOT, "vault");
export const COVERS_DIR = path.join(STORAGE_ROOT, "covers");
export const SUBTITLES_DIR = path.join(STORAGE_ROOT, "subtitles");

export function ensureStorageDirs() {
  for (const dir of [STORAGE_ROOT, VAULT_DIR, COVERS_DIR, SUBTITLES_DIR]) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
}

export function resolveSafePath(baseDir: string, fileName: string): string {
  const safeBase = path.basename(fileName);
  const full = path.resolve(baseDir, safeBase);
  if (!full.startsWith(path.resolve(baseDir) + path.sep)) {
    throw new Error("Invalid file path");
  }
  return full;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function generateId(prefix = "id"): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function getDefaultFolderIdForCategory(category: string): string {
  switch (category) {
    case "audio":
      return "fld_music";
    case "video":
      return "fld_videos";
    case "image":
      return "fld_images";
    case "document":
      return "fld_documents";
    default:
      return "fld_documents";
  }
}

const DEFAULT_FOLDERS = [
  {
    id: "fld_music",
    name: "الموسيقى",
    description: "مكتبة المقاطع الصوتية والأغاني",
    color: "#38bdf8",
    icon: "music",
    categoryHint: "audio",
    isSystem: true,
    isPinned: true,
    sortOrder: 1,
  },
  {
    id: "fld_videos",
    name: "الفيديوهات",
    description: "مكتبة الأفلام والمقاطع المرئية",
    color: "#a855f7",
    icon: "video",
    categoryHint: "video",
    isSystem: true,
    isPinned: true,
    sortOrder: 2,
  },
  {
    id: "fld_images",
    name: "الصور",
    description: "معرض الصور والأغلفة واللقطات",
    color: "#10b981",
    icon: "image",
    categoryHint: "image",
    isSystem: true,
    isPinned: true,
    sortOrder: 3,
  },
  {
    id: "fld_documents",
    name: "المستندات",
    description: "ملفات PDF و Word و Excel والنصوص والأكواد",
    color: "#f59e0b",
    icon: "file-text",
    categoryHint: "document",
    isSystem: true,
    isPinned: true,
    sortOrder: 4,
  },
];

const DEFAULT_SMART_PLAYLISTS = [
  {
    id: "pl_favorites",
    name: "المفضلة",
    description: "جميع الملفات والمقاطع المفضلة لديك",
    isSmart: true,
    smartRule: "favorites",
    sortOrder: 1,
  },
  {
    id: "pl_most_played",
    name: "الأكثر تشغيلاً",
    description: "المقاطع الأكثر استماعاً ومشاهدة",
    isSmart: true,
    smartRule: "most_played",
    sortOrder: 2,
  },
  {
    id: "pl_recent_added",
    name: "المضافة مؤخراً",
    description: "أحدث الملفات المستوردة أو المربوطة",
    isSmart: true,
    smartRule: "recent_added",
    sortOrder: 3,
  },
  {
    id: "pl_recent_played",
    name: "المشغّلة مؤخراً",
    description: "سجل آخر ما تم تشغيله",
    isSmart: true,
    smartRule: "recent_played",
    sortOrder: 4,
  },
];

const globalSeed = globalThis as typeof globalThis & { __systemDefaultsSeeded?: boolean };

export async function ensureSystemDefaults() {
  ensureStorageDirs();
  if (globalSeed.__systemDefaultsSeeded) return;

  for (const f of DEFAULT_FOLDERS) {
    await db
      .insert(folders)
      .values({
        ...f,
        parentId: null,
        sourceType: "vault",
      })
      .onConflictDoNothing();
  }

  for (const pl of DEFAULT_SMART_PLAYLISTS) {
    await db.insert(playlists).values(pl).onConflictDoNothing();
  }

  const existingState = await db
    .select({ id: playbackState.id })
    .from(playbackState)
    .where(eq(playbackState.id, "default"))
    .limit(1);

  if (existingState.length === 0) {
    await db.insert(playbackState).values({ id: "default" }).onConflictDoNothing();
  }

  globalSeed.__systemDefaultsSeeded = true;
}

export function getVaultDiskUsage(): { totalBytes: number; fileCount: number; coverBytes: number } {
  ensureStorageDirs();
  let totalBytes = 0;
  let fileCount = 0;
  let coverBytes = 0;

  for (const name of fs.readdirSync(/*turbopackIgnore: true*/ VAULT_DIR)) {
    const p = path.join(VAULT_DIR, name);
    const st = fs.statSync(/*turbopackIgnore: true*/ p);
    if (st.isFile()) {
      totalBytes += st.size;
      fileCount++;
    }
  }
  for (const name of fs.readdirSync(/*turbopackIgnore: true*/ COVERS_DIR)) {
    const p = path.join(COVERS_DIR, name);
    const st = fs.statSync(/*turbopackIgnore: true*/ p);
    if (st.isFile()) coverBytes += st.size;
  }
  return { totalBytes, fileCount, coverBytes };
}
