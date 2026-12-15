"use client";

/**
 * Direct in-place Local Device File System Access API manager.
 * Reads, previews, plays, and edits files straight from the user's device folder
 * WITHOUT copying them into cookies or IndexedDB.
 */

export interface ScannedLocalFile {
  file: File;
  relativePath: string;
  handle: FileSystemFileHandle;
}

// In-memory session handle registry (zero IndexedDB)
const directoryHandles = new Map<string, FileSystemDirectoryHandle>();
const fileHandlesByPath = new Map<string, FileSystemFileHandle>();
const localBlobUrls = new Map<string, string>();

type FsPermissionDescriptor = { mode?: "read" | "readwrite" };
type ExtendedHandle = FileSystemDirectoryHandle & {
  queryPermission?: (desc?: FsPermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (desc?: FsPermissionDescriptor) => Promise<PermissionState>;
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
};

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

export async function pickLocalDirectory(
  mode: "read" | "readwrite" = "readwrite",
  id?: string
): Promise<FileSystemDirectoryHandle | null> {
  if (!isFileSystemAccessSupported()) return null;
  try {
    const picker = (window as unknown as {
      showDirectoryPicker: (opts?: { mode?: "read" | "readwrite"; id?: string; startIn?: string }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    const handle = await picker({ mode, id: id ? id.slice(0, 32) : undefined });
    return handle;
  } catch {
    return null;
  }
}

export function registerDirectoryHandle(linkedDirId: string, handle: FileSystemDirectoryHandle) {
  directoryHandles.set(linkedDirId, handle);
}

export function isDirectoryHandleActive(linkedDirId: string): boolean {
  return directoryHandles.has(linkedDirId);
}

export function getActiveLinkedDirIds(): string[] {
  return Array.from(directoryHandles.keys());
}

export async function ensureHandlePermission(
  handle: FileSystemDirectoryHandle,
  mode: "read" | "readwrite" = "read"
): Promise<boolean> {
  const ext = handle as ExtendedHandle;
  if (!ext.queryPermission) return true;
  const current = await ext.queryPermission({ mode });
  if (current === "granted") return true;
  if (ext.requestPermission) {
    const res = await ext.requestPermission({ mode });
    return res === "granted";
  }
  return false;
}

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "$RECYCLE.BIN", "System Volume Information", "__MACOSX"]);

export async function scanDirectoryRecursive(
  dirHandle: FileSystemDirectoryHandle,
  linkedDirId: string,
  prefix = "",
  maxFiles = 500,
  acc: ScannedLocalFile[] = []
): Promise<ScannedLocalFile[]> {
  const ext = dirHandle as ExtendedHandle;
  if (!ext.entries) return acc;

  for await (const [name, handle] of ext.entries()) {
    if (acc.length >= maxFiles) break;
    if (name.startsWith(".")) continue;
    const relPath = prefix ? `${prefix}/${name}` : name;

    if (handle.kind === "file") {
      try {
        const fh = handle as FileSystemFileHandle;
        const file = await fh.getFile();
        fileHandlesByPath.set(`${linkedDirId}::${relPath}`, fh);
        acc.push({ file, relativePath: relPath, handle: fh });
      } catch {
        // skip unreadable system file
      }
    } else if (handle.kind === "directory" && !SKIP_DIRS.has(name)) {
      await scanDirectoryRecursive(handle as FileSystemDirectoryHandle, linkedDirId, relPath, maxFiles, acc);
    }
  }

  return acc;
}

async function resolveFileHandle(linkedDirId: string, relativePath: string): Promise<FileSystemFileHandle | null> {
  const key = `${linkedDirId}::${relativePath}`;
  const cached = fileHandlesByPath.get(key);
  if (cached) return cached;

  const root = directoryHandles.get(linkedDirId);
  if (!root) return null;

  try {
    const parts = relativePath.split("/").filter(Boolean);
    let curr: FileSystemDirectoryHandle = root;
    for (let i = 0; i < parts.length - 1; i++) {
      curr = await curr.getDirectoryHandle(parts[i], { create: false });
    }
    const fh = await curr.getFileHandle(parts[parts.length - 1], { create: false });
    fileHandlesByPath.set(key, fh);
    return fh;
  } catch {
    return null;
  }
}

export async function getLocalFileObjectUrl(linkedDirId: string, relativePath: string): Promise<string | null> {
  const key = `${linkedDirId}::${relativePath}`;
  const cachedUrl = localBlobUrls.get(key);
  if (cachedUrl) return cachedUrl;

  const fh = await resolveFileHandle(linkedDirId, relativePath);
  if (!fh) return null;
  try {
    const file = await fh.getFile();
    const url = URL.createObjectURL(file);
    localBlobUrls.set(key, url);
    return url;
  } catch {
    return null;
  }
}

export async function getLocalFileBlob(linkedDirId: string, relativePath: string): Promise<File | null> {
  const fh = await resolveFileHandle(linkedDirId, relativePath);
  if (!fh) return null;
  try {
    return await fh.getFile();
  } catch {
    return null;
  }
}

/**
 * Generates a lightweight thumbnail JPEG data URL for an image or video File
 * purely in-browser so local-handle & OPFS files display real thumbnails in the 3D Folders UI!
 */
export async function extractClientThumbnail(file: File, category: string): Promise<{
  thumbnailBlob?: Blob;
  width?: number;
  height?: number;
  durationSec?: number;
}> {
  if (typeof document === "undefined") return {};

  if (category === "image") {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const maxDim = 480;
        const scale = Math.min(1, maxDim / Math.max(w, h, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(url);
              resolve({ thumbnailBlob: blob ?? undefined, width: w, height: h });
            },
            "image/jpeg",
            0.82
          );
        } else {
          URL.revokeObjectURL(url);
          resolve({ width: w, height: h });
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({});
      };
      img.src = url;
    });
  }

  if (category === "video") {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      video.playsInline = true;
      let done = false;
      const finish = (res: { thumbnailBlob?: Blob; width?: number; height?: number; durationSec?: number }) => {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        video.src = "";
        resolve(res);
      };
      const timer = setTimeout(() => finish({}), 5000);
      video.onloadedmetadata = () => {
        const target = Math.min(2, (video.duration || 0) * 0.2);
        try {
          video.currentTime = target;
        } catch {
          clearTimeout(timer);
          finish({ width: video.videoWidth, height: video.videoHeight, durationSec: video.duration || 0 });
        }
      };
      video.onseeked = () => {
        clearTimeout(timer);
        const w = video.videoWidth || 640;
        const h = video.videoHeight || 360;
        const scale = Math.min(1, 520 / Math.max(w, h, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              finish({
                thumbnailBlob: blob ?? undefined,
                width: video.videoWidth,
                height: video.videoHeight,
                durationSec: Number.isFinite(video.duration) ? video.duration : 0,
              });
            },
            "image/jpeg",
            0.8
          );
        } else {
          finish({ width: w, height: h, durationSec: Number.isFinite(video.duration) ? video.duration : 0 });
        }
      };
      video.onerror = () => {
        clearTimeout(timer);
        finish({});
      };
      video.src = url;
    });
  }

  return {};
}
