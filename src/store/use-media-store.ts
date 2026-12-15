"use client";

import { create } from "zustand";
import { toast } from "sonner";
import { usePrefs } from "@/store/use-prefs";
import { isFileProtocol, offlineGetBlob } from "@/lib/offline-store";
import { THEMES } from "@/lib/themes";
import { runLocalCommand } from "@/lib/ai/local-assistant";
import type {
  AiClientAction,
  AiCorpusStats,
  AiMessageRecord,
  AppTab,
  BookmarkRecord,
  FloatingWindowState,
  FolderItem,
  LinkedDirectoryRecord,
  MediaFileItem,
  PlaybackStateRecord,
  PlaylistItemRecord,
  RepeatMode,
} from "@/lib/types";
import { detectCategory, EQ_PRESETS, getMediaStreamUrl } from "@/lib/utils";
import {
  deleteFileFromOpfs,
  getOpfsObjectUrl,
  isOpfsSupported,
  requestPersistentStorage,
  saveFileToOpfs,
} from "@/lib/opfs-storage";
import {
  extractClientThumbnail,
  getLocalFileObjectUrl,
  isFileSystemAccessSupported,
  pickLocalDirectory,
  registerDirectoryHandle,
  scanDirectoryRecursive,
} from "@/lib/local-fs";
import { audioDsp } from "@/lib/audio-engine";

export interface HistoryRecord {
  id: string;
  mediaFileId: string;
  playedAt: string;
  listenedSec: number;
  completed: boolean;
}

const DEFAULT_PLAYBACK: PlaybackStateRecord = {
  activeMediaId: null,
  activeVideoId: null,
  activeDocId: null,
  queueIds: [],
  currentPositionSec: 0,
  isPlaying: false,
  volume: 0.85,
  isMuted: false,
  volumeBoost: 100,
  playbackRate: 1.0,
  repeatMode: "off",
  abStartSec: null,
  abEndSec: null,
  shuffle: false,
  sleepTimerEndsAt: null,
  sleepTimerMode: "none",
  sleepTimerDurationMin: 0,
  crossfadeSec: 0,
  eqEnabled: true,
  eqPreset: "normal",
  eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bassBoost: 0,
  trebleBoost: 0,
  reverbLevel: 0,
  virtualizer: 0,
  balance: 0,
  edgeLighting: true,
  brightness: 100,
  videoAspect: "fit",
  videoRotation: 0,
  videoMirror: false,
  subtitleSize: 18,
  subtitleOffset: 0,
  activeTab: "home",
  openWindows: [],
  playerBgUrl: "/images/player-bg.jpg",
  polarBgUrl: "/images/polar-bg.png",
  userName: "يوسف",
  language: "ar",
  gesturesEnabled: true,
  updatedAt: new Date().toISOString(),
};

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPatch: Partial<PlaybackStateRecord> = {};
let syncChannel: BroadcastChannel | null = null;

function getSyncChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!syncChannel) {
    syncChannel = new BroadcastChannel("musicbox_os_sync");
  }
  return syncChannel;
}

function schedulePersist(patch: Partial<PlaybackStateRecord>, immediate = false) {
  pendingPatch = { ...pendingPatch, ...patch };
  const flush = () => {
    const body = pendingPatch;
    pendingPatch = {};
    fetch("/api/playback-state", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => {});
  };
  if (persistTimer) clearTimeout(persistTimer);
  if (immediate) {
    flush();
  } else {
    persistTimer = setTimeout(flush, 350);
  }
}

interface MediaStoreState {
  initialized: boolean;
  isLoading: boolean;
  isImporting: boolean;
  importStatusText: string;
  importProgress: ImportProgress;
  cancelImport: () => void;
  media: MediaFileItem[];
  folders: FolderItem[];
  playlists: PlaylistItemRecord[];
  bookmarks: BookmarkRecord[];
  linkedDirectories: LinkedDirectoryRecord[];
  history: HistoryRecord[];
  vaultUsage: { totalBytes: number; fileCount: number; coverBytes: number };
  playback: PlaybackStateRecord;

  // Live audio/video player runtime refs & state
  liveTimeSec: number;
  liveDurationSec: number;
  activeAudioUrl: string | null;
  playVideoAsAudio: boolean;
  resolvedUrls: Record<string, string>;
  seekRequestSec: number | null;

  // Navigation & modals
  selectedFolderId: string | null;
  selectedPlaylistId: string | null;
  selectedArtist: string | null;
  selectedAlbum: string | null;
  lightboxMediaId: string | null;
  editingMedia: MediaFileItem | null;
  searchQuery: string;
  commandPaletteOpen: boolean;
  importModalOpen: boolean;
  sleepTimerModalOpen: boolean;
  sidebarOpen: boolean;
  duplicateGroups: string[][];

  // AI Agent
  aiMessages: AiMessageRecord[];
  aiStats: AiCorpusStats | null;
  aiLoading: boolean;
  lastMatchedFiles: Array<{ id: string; title: string; category: string; artist: string; coverUrl: string | null }>;

  // Actions
  loadLibrary: (preserveRuntime?: boolean) => Promise<void>;
  loadAiHistory: () => Promise<void>;
  updatePlayback: (patch: Partial<PlaybackStateRecord>, immediate?: boolean) => void;
  setActiveTab: (tab: AppTab) => void;
  setLiveTime: (timeSec: number, durationSec?: number) => void;
  requestSeek: (sec: number) => void;
  clearSeekRequest: () => void;

  resolveMediaUrl: (item: MediaFileItem) => Promise<string | null>;
  playAudio: (item: MediaFileItem, customQueueIds?: string[], asVideoAudio?: boolean) => Promise<void>;
  openMedia: (item: MediaFileItem) => Promise<void>;
  togglePlayPause: () => void;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  setSleepTimer: (mode: "none" | "duration" | "end_of_track", minutes?: number) => void;
  applyEqPreset: (presetKey: string) => void;

  // Floating taskbar windows
  toggleWindow: (type: FloatingWindowState["type"], title: string) => void;
  closeWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  moveWindow: (id: string, x: number, y: number) => void;

  // CRUD
  importFiles: (files: File[], mode: "vault" | "opfs", folderId?: string | null) => Promise<number>;
  addStreamUrl: (title: string, url: string, category: "video" | "audio") => Promise<void>;
  linkDeviceFolder: (existingId?: string) => Promise<number>;
  updateMedia: (id: string, patch: Record<string, unknown>) => Promise<MediaFileItem | null>;
  uploadMediaCover: (id: string, file: File) => Promise<string | null>;
  uploadMediaSubtitle: (id: string, file: File) => Promise<string | null>;
  deleteMedia: (id: string, permanent?: boolean) => Promise<void>;
  restoreMedia: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  toggleFavorite: (item: MediaFileItem) => Promise<void>;

  createFolder: (name: string, parentId?: string | null, color?: string) => Promise<void>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;

  createPlaylist: (name: string, description?: string) => Promise<void>;
  renamePlaylist: (id: string, name: string) => Promise<void>;
  deletePlaylist: (id: string) => Promise<void>;
  addToPlaylist: (playlistId: string, mediaId: string) => Promise<void>;
  removeFromPlaylist: (playlistId: string, mediaId: string) => Promise<void>;

  addBookmark: (mediaFileId: string, label: string, timestampSec?: number, pageNumber?: number | null) => Promise<void>;
  deleteBookmark: (id: string) => Promise<void>;

  runLibraryAction: (action: "organize_by_type" | "organize_by_artist" | "find_duplicates") => Promise<void>;

  // AI
  sendAiMessage: (message: string, attachedCoverUrl?: string | null) => Promise<void>;
  clearAiChat: () => Promise<void>;
  executeAiActions: (actions: AiClientAction[]) => Promise<void>;

  // Simple UI setters
  setSelectedFolderId: (id: string | null) => void;
  setSelectedPlaylistId: (id: string | null) => void;
  setSelectedArtist: (name: string | null) => void;
  setSelectedAlbum: (name: string | null) => void;
  setLightboxMediaId: (id: string | null) => void;
  setEditingMedia: (item: MediaFileItem | null) => void;
  setSearchQuery: (q: string) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setImportModalOpen: (open: boolean) => void;
  setSleepTimerModalOpen: (open: boolean) => void;
  setSidebarOpen: (open: boolean) => void;
}

export interface ImportProgress {
  active: boolean;
  phase: "preparing" | "reading" | "uploading" | "registering" | "processing" | "done" | "cancelled" | "error";
  totalFiles: number;
  doneFiles: number;
  totalBytes: number;
  doneBytes: number;
  currentName: string;
  speedBps: number;
  etaSec: number | null;
  startedAt: number;
  cancelRequested: boolean;
  message: string;
}

const EMPTY_PROGRESS: ImportProgress = {
  active: false,
  phase: "preparing",
  totalFiles: 0,
  doneFiles: 0,
  totalBytes: 0,
  doneBytes: 0,
  currentName: "",
  speedBps: 0,
  etaSec: null,
  startedAt: 0,
  cancelRequested: false,
  message: "",
};

export const useMediaStore = create<MediaStoreState>((set, get) => ({
  initialized: false,
  isLoading: true,
  isImporting: false,
  importStatusText: "",
  importProgress: EMPTY_PROGRESS,
  media: [],
  folders: [],
  playlists: [],
  bookmarks: [],
  linkedDirectories: [],
  history: [],
  vaultUsage: { totalBytes: 0, fileCount: 0, coverBytes: 0 },
  playback: DEFAULT_PLAYBACK,

  liveTimeSec: 0,
  liveDurationSec: 0,
  activeAudioUrl: null,
  playVideoAsAudio: false,
  resolvedUrls: {},
  seekRequestSec: null,

  selectedFolderId: null,
  selectedPlaylistId: null,
  selectedArtist: null,
  selectedAlbum: null,
  lightboxMediaId: null,
  editingMedia: null,
  searchQuery: "",
  commandPaletteOpen: false,
  importModalOpen: false,
  sleepTimerModalOpen: false,
  sidebarOpen: false,
  duplicateGroups: [],

  aiMessages: [],
  aiStats: null,
  aiLoading: false,
  lastMatchedFiles: [],

  loadLibrary: async (preserveRuntime = false) => {
    try {
      const res = await fetch("/api/library", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to fetch library");
      const data = await res.json();

      const current = get();
      let nextPlayback: PlaybackStateRecord = data.playbackState || DEFAULT_PLAYBACK;

      if (preserveRuntime && current.initialized) {
        nextPlayback = {
          ...nextPlayback,
          activeTab: current.playback.activeTab,
          isPlaying: current.playback.isPlaying,
          currentPositionSec: current.liveTimeSec || nextPlayback.currentPositionSec,
          openWindows: current.playback.openWindows,
        };
      } else {
        // Check if persistent sleep timer expired while the browser or device was shut down!
        if (
          nextPlayback.sleepTimerMode === "duration" &&
          nextPlayback.sleepTimerEndsAt &&
          nextPlayback.sleepTimerEndsAt <= Date.now()
        ) {
          nextPlayback = {
            ...nextPlayback,
            isPlaying: false,
            sleepTimerMode: "none",
            sleepTimerEndsAt: null,
            sleepTimerDurationMin: 0,
          };
          schedulePersist(
            { isPlaying: false, sleepTimerMode: "none", sleepTimerEndsAt: null, sleepTimerDurationMin: 0 },
            true
          );
          setTimeout(() => {
            toast.info(
              nextPlayback.language === "ar"
                ? "انتهى مؤقت النوم أثناء إغلاق التطبيق وتم إيقاف التشغيل تلقائياً."
                : "Your sleep timer finished while away — playback stayed paused."
            );
          }, 500);
        } else {
          // On initial reload, keep paused until user presses play (autoplay policies), while restoring exact position & track!
          nextPlayback = { ...nextPlayback, isPlaying: false };
        }
      }

      set({
        media: data.media || [],
        folders: data.folders || [],
        playlists: data.playlists || [],
        bookmarks: data.bookmarks || [],
        linkedDirectories: data.linkedDirectories || [],
        history: data.history || [],
        vaultUsage: data.vaultUsage || { totalBytes: 0, fileCount: 0, coverBytes: 0 },
        playback: nextPlayback,
        liveTimeSec: preserveRuntime ? current.liveTimeSec : nextPlayback.currentPositionSec,
        initialized: true,
        isLoading: false,
      });

      audioDsp.applyParams({
        eqEnabled: nextPlayback.eqEnabled,
        eqBands: nextPlayback.eqBands,
        bassBoost: nextPlayback.bassBoost,
        trebleBoost: nextPlayback.trebleBoost,
        reverbLevel: nextPlayback.reverbLevel,
        virtualizer: nextPlayback.virtualizer,
        balance: nextPlayback.balance,
        volumeBoost: nextPlayback.volumeBoost,
      });

      // Restore active audio URL if available and not yet resolved
      if (!preserveRuntime && nextPlayback.activeMediaId) {
        const active = (data.media as MediaFileItem[]).find((m) => m.id === nextPlayback.activeMediaId && !m.isTrashed);
        if (active && (active.storageMode === "vault" || active.storageMode === "stream" || active.storageMode === "opfs")) {
          const url = await get().resolveMediaUrl(active);
          if (url) {
            set({ activeAudioUrl: url, liveDurationSec: active.durationSec || 0 });
          }
        }
      }
    } catch (e) {
      console.error("loadLibrary error:", e);
      set({ isLoading: false, initialized: true });
    }
  },

  loadAiHistory: async () => {
    try {
      const res = await fetch("/api/ai/chat", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      set({ aiMessages: data.messages || [], aiStats: data.stats || null });
    } catch {
      // ignore
    }
  },

  updatePlayback: (patch, immediate = false) => {
    set((state) => {
      const next = { ...state.playback, ...patch, updatedAt: new Date().toISOString() };
      audioDsp.applyParams({
        eqEnabled: next.eqEnabled,
        eqBands: next.eqBands,
        bassBoost: next.bassBoost,
        trebleBoost: next.trebleBoost,
        reverbLevel: next.reverbLevel,
        virtualizer: next.virtualizer,
        balance: next.balance,
        volumeBoost: next.volumeBoost,
      });
      return { playback: next };
    });
    schedulePersist(patch, immediate);
    getSyncChannel()?.postMessage({ type: "PLAYBACK_PATCH", patch });
  },

  setActiveTab: (tab) => {
    get().updatePlayback({ activeTab: tab }, false);
    set({ sidebarOpen: false });
  },

  setLiveTime: (timeSec, durationSec) => {
    set((s) => ({
      liveTimeSec: timeSec,
      liveDurationSec: durationSec !== undefined && Number.isFinite(durationSec) && durationSec > 0 ? durationSec : s.liveDurationSec,
    }));
  },

  requestSeek: (sec) => set({ seekRequestSec: Math.max(0, sec) }),
  clearSeekRequest: () => set({ seekRequestSec: null }),

  resolveMediaUrl: async (item) => {
    // Standalone / offline build: serve bytes straight from IndexedDB.
    if (isFileProtocol()) {
      const cachedOffline = get().resolvedUrls[item.id];
      if (cachedOffline) return cachedOffline;
      if (item.storageMode === "stream" && item.streamUrl) return item.streamUrl;
      const blob = await offlineGetBlob(item.id);
      if (blob) {
        const url = URL.createObjectURL(blob);
        set((s) => ({ resolvedUrls: { ...s.resolvedUrls, [item.id]: url } }));
        return url;
      }
      if (item.storageMode === "opfs") break_opfs: {
        const u = await getOpfsObjectUrl(item.opfsPath || "");
        if (u) {
          set((s) => ({ resolvedUrls: { ...s.resolvedUrls, [item.id]: u } }));
          return u;
        }
      }
      return null;
    }
    if (item.storageMode === "vault") {
      return getMediaStreamUrl(item.id);
    }
    if (item.storageMode === "stream") {
      return item.streamUrl || null;
    }
    const cached = get().resolvedUrls[item.id];
    if (cached) return cached;

    if (item.storageMode === "opfs" && item.opfsPath) {
      const url = await getOpfsObjectUrl(item.opfsPath);
      if (url) {
        set((s) => ({ resolvedUrls: { ...s.resolvedUrls, [item.id]: url } }));
        return url;
      }
      toast.error(get().playback.language === "ar" ? "تعذر العثور على الملف داخل OPFS" : "File missing in OPFS");
      return null;
    }

    if (item.storageMode === "local-handle" && item.linkedDirId && item.localRelativePath) {
      const url = await getLocalFileObjectUrl(item.linkedDirId, item.localRelativePath);
      if (url) {
        set((s) => ({ resolvedUrls: { ...s.resolvedUrls, [item.id]: url } }));
        return url;
      }
      toast.warning(
        get().playback.language === "ar"
          ? "هذا الملف مرتبط مباشرة من جهازك. اضغط «إعادة ربط المجلد» من قسم التخزين لمنح الإذن في هذه الجلسة."
          : "This file is linked in-place from your device. Reconnect the folder in Storage to restore session access."
      );
      return null;
    }
    return null;
  },

  playAudio: async (item, customQueueIds, asVideoAudio = false) => {
    const url = await get().resolveMediaUrl(item);
    if (!url) return;

    const allAudioIds = get()
      .media.filter((m) => !m.isTrashed && (m.category === "audio" || (asVideoAudio && m.id === item.id)))
      .map((m) => m.id);
    const queue = customQueueIds && customQueueIds.length > 0 ? customQueueIds : allAudioIds.includes(item.id) ? allAudioIds : [item.id, ...allAudioIds];

    set({
      activeAudioUrl: url,
      liveTimeSec: item.lastPositionSec > 2 && item.lastPositionSec < (item.durationSec || 999999) - 5 ? item.lastPositionSec : 0,
      liveDurationSec: item.durationSec || 0,
      playVideoAsAudio: asVideoAudio || item.category === "video",
    });

    get().updatePlayback(
      {
        activeMediaId: item.id,
        queueIds: queue,
        isPlaying: true,
        currentPositionSec: 0,
        abStartSec: null,
        abEndSec: null,
      },
      true
    );

    fetch(`/api/media/${encodeURIComponent(item.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ incrementPlay: true }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.item) {
          set((s) => ({ media: s.media.map((m) => (m.id === item.id ? d.item : m)) }));
        }
      })
      .catch(() => {});
  },

  openMedia: async (item) => {
    if (item.category === "audio") {
      await get().playAudio(item);
      get().setActiveTab("player");
      return;
    }
    if (item.category === "video") {
      const url = await get().resolveMediaUrl(item);
      if (!url) return;
      get().updatePlayback({ activeVideoId: item.id, isPlaying: false, activeTab: "videos" }, true);
      fetch(`/api/media/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incrementPlay: true }),
      }).catch(() => {});
      return;
    }
    if (item.category === "image") {
      set({ lightboxMediaId: item.id });
      return;
    }
    if (item.category === "document") {
      get().updatePlayback({ activeDocId: item.id, activeTab: "documents" }, true);
      return;
    }
    const url = await get().resolveMediaUrl(item);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  },

  togglePlayPause: () => {
    const s = get();
    if (!s.playback.activeMediaId) {
      const first = s.media.find((m) => !m.isTrashed && m.category === "audio");
      if (first) void s.playAudio(first);
      return;
    }
    s.updatePlayback({ isPlaying: !s.playback.isPlaying }, true);
  },

  playNext: async () => {
    const s = get();
    const activeItems = s.media.filter((m) => !m.isTrashed);
    const byId = new Map(activeItems.map((m) => [m.id, m]));
    const queue = (s.playback.queueIds.length ? s.playback.queueIds : activeItems.filter((m) => m.category === "audio").map((m) => m.id)).filter((id) =>
      byId.has(id)
    );
    if (queue.length === 0) return;

    let nextId: string;
    if (s.playback.shuffle && queue.length > 1) {
      const others = queue.filter((id) => id !== s.playback.activeMediaId);
      nextId = others[Math.floor(Math.random() * others.length)];
    } else {
      const idx = queue.indexOf(s.playback.activeMediaId || "");
      nextId = queue[(idx + 1) % queue.length];
    }
    const nextItem = byId.get(nextId);
    if (nextItem) await s.playAudio(nextItem, queue);
  },

  playPrev: async () => {
    const s = get();
    if (s.liveTimeSec > 4) {
      s.requestSeek(0);
      return;
    }
    const activeItems = s.media.filter((m) => !m.isTrashed);
    const byId = new Map(activeItems.map((m) => [m.id, m]));
    const queue = (s.playback.queueIds.length ? s.playback.queueIds : activeItems.filter((m) => m.category === "audio").map((m) => m.id)).filter((id) =>
      byId.has(id)
    );
    if (queue.length === 0) return;
    const idx = queue.indexOf(s.playback.activeMediaId || "");
    const prevId = queue[(idx - 1 + queue.length) % queue.length];
    const prevItem = byId.get(prevId);
    if (prevItem) await s.playAudio(prevItem, queue);
  },

  cycleRepeatMode: () => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const curr = get().playback.repeatMode;
    const next = curr === "ab" ? "off" : order[(order.indexOf(curr) + 1) % order.length];
    get().updatePlayback({ repeatMode: next, abStartSec: null, abEndSec: null }, true);
    const ar = get().playback.language === "ar";
    const label =
      next === "off"
        ? ar ? "التكرار: متوقف" : "Repeat: Off"
        : next === "all"
          ? ar ? "التكرار الدائم: جميع المقاطع" : "Repeat: All (Saved)"
          : ar ? "التكرار الدائم: المقطع الحالي" : "Repeat: One (Saved)";
    toast.success(label);
  },

  toggleShuffle: () => {
    const next = !get().playback.shuffle;
    get().updatePlayback({ shuffle: next }, true);
    const ar = get().playback.language === "ar";
    toast.success(next ? (ar ? "تم تفعيل التشغيل العشوائي" : "Shuffle On") : (ar ? "تم إيقاف التشغيل العشوائي" : "Shuffle Off"));
  },

  setSleepTimer: (mode, minutes = 30) => {
    const ar = get().playback.language === "ar";
    if (mode === "none") {
      get().updatePlayback({ sleepTimerMode: "none", sleepTimerEndsAt: null, sleepTimerDurationMin: 0 }, true);
      toast.info(ar ? "تم إلغاء مؤقت النوم" : "Sleep timer cancelled");
      return;
    }
    if (mode === "end_of_track") {
      get().updatePlayback({ sleepTimerMode: "end_of_track", sleepTimerEndsAt: null, sleepTimerDurationMin: 0 }, true);
      toast.success(ar ? "سيتوقف التشغيل عند نهاية المقطع الحالي" : "Will stop at end of current track");
      return;
    }
    const endsAt = Date.now() + minutes * 60 * 1000;
    get().updatePlayback({ sleepTimerMode: "duration", sleepTimerEndsAt: endsAt, sleepTimerDurationMin: minutes }, true);
    toast.success(
      ar
        ? `تم ضبط مؤقت النوم الدائم على ${minutes} دقيقة (يظل محفوظاً بعد الإغلاق)`
        : `Persistent sleep timer set for ${minutes} min`
    );
  },

  applyEqPreset: (presetKey) => {
    const preset = EQ_PRESETS[presetKey] || EQ_PRESETS.normal;
    get().updatePlayback({ eqEnabled: true, eqPreset: presetKey, eqBands: [...preset.bands] }, true);
  },

  toggleWindow: (type, title) => {
    const existing = get().playback.openWindows.find((w) => w.type === type);
    if (existing) {
      const next = get().playback.openWindows.map((w) =>
        w.id === existing.id ? { ...w, minimized: !w.minimized } : w
      );
      get().updatePlayback({ openWindows: next }, false);
      return;
    }
    const offset = get().playback.openWindows.length * 28;
    const newWin: FloatingWindowState = {
      id: `win_${type}`,
      type,
      title,
      minimized: false,
      x: 40 + offset,
      y: 84 + offset,
      width: type === "mini-video" ? 380 : 360,
      height: type === "mini-video" ? 240 : 420,
    };
    get().updatePlayback({ openWindows: [...get().playback.openWindows, newWin] }, false);
  },

  closeWindow: (id) => {
    get().updatePlayback({ openWindows: get().playback.openWindows.filter((w) => w.id !== id) }, false);
  },

  minimizeWindow: (id) => {
    get().updatePlayback(
      {
        openWindows: get().playback.openWindows.map((w) => (w.id === id ? { ...w, minimized: !w.minimized } : w)),
      },
      false
    );
  },

  moveWindow: (id, x, y) => {
    set((s) => ({
      playback: {
        ...s.playback,
        openWindows: s.playback.openWindows.map((w) => (w.id === id ? { ...w, x, y } : w)),
      },
    }));
  },

  cancelImport: () => {
    set((s) => ({ importProgress: { ...s.importProgress, cancelRequested: true, message: "Cancelling…" } }));
  },

  importFiles: async (files, mode, folderId = null) => {
    if (!files || files.length === 0) return 0;
    const ar = get().playback.language === "ar";
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const startedAt = Date.now();
    const concurrency = Math.max(1, Math.min(12, usePrefs.getState().importConcurrency || 4));

    set({
      isImporting: true,
      importStatusText: ar ? `جارٍ استيراد ${files.length} ملف...` : `Importing ${files.length} file(s)...`,
      importProgress: {
        ...EMPTY_PROGRESS,
        active: true,
        phase: "preparing",
        totalFiles: files.length,
        totalBytes,
        startedAt,
        message: ar ? "تجهيز الملفات" : "Preparing files",
      },
    });

    /** Byte-accurate progress report (speed + ETA derived from real work done). */
    const report = (patch: Partial<ImportProgress>) => {
      set((st) => {
        const p: ImportProgress = { ...st.importProgress, ...patch };
        const elapsed = Math.max(0.001, (Date.now() - p.startedAt) / 1000);
        p.speedBps = p.doneBytes / elapsed;
        const remaining = Math.max(0, p.totalBytes - p.doneBytes);
        p.etaSec = p.speedBps > 0 && p.phase !== "done" ? remaining / p.speedBps : null;
        const pct = p.totalBytes > 0 ? Math.round((p.doneBytes / p.totalBytes) * 100) : p.totalFiles ? Math.round((p.doneFiles / p.totalFiles) * 100) : 0;
        return {
          importProgress: p,
          importStatusText: ar
            ? `${pct}% · ${p.doneFiles}/${p.totalFiles} · ${p.currentName || p.message}`
            : `${pct}% · ${p.doneFiles}/${p.totalFiles} · ${p.currentName || p.message}`,
        };
      });
    };
    const isCancelled = () => get().importProgress.cancelRequested;
    const finish = (phase: ImportProgress["phase"]) => {
      set((st) => ({
        isImporting: false,
        importStatusText: "",
        importProgress: { ...st.importProgress, active: false, phase, currentName: "", etaSec: null },
      }));
    };

    try {
      if (mode === "opfs" && isOpfsSupported()) {
        await requestPersistentStorage();
        const payloadItems: Array<Record<string, unknown> | undefined> = new Array(files.length);
        const thumbMap = new Map<number, Blob>();
        const queue = files.map((f, i) => ({ f, i }));
        let doneFiles = 0;
        let doneBytes = 0;

        const worker = async () => {
          while (queue.length > 0) {
            if (isCancelled()) return;
            const job = queue.shift();
            if (!job) return;
            const { f, i } = job;
            report({ phase: "reading", currentName: f.name, doneFiles, doneBytes, message: ar ? "قراءة وكتابة" : "Read & write" });
            const cat = detectCategory(f.name, f.type);
            const key = `${Date.now()}_${i}_${f.name}`;
            const opfsPath = await saveFileToOpfs(key, f, "media");
            const meta = await extractClientThumbnail(f, cat);
            if (meta.thumbnailBlob) thumbMap.set(i, meta.thumbnailBlob);
            payloadItems[i] = {
              originalName: f.name,
              mimeType: f.type || "application/octet-stream",
              sizeBytes: f.size,
              storageMode: "opfs" as const,
              opfsPath,
              folderId,
              durationSec: meta.durationSec || 0,
              width: meta.width ?? null,
              height: meta.height ?? null,
            };
            doneFiles += 1;
            doneBytes += f.size;
            report({ currentName: f.name, doneFiles, doneBytes });
          }
        };

        await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, () => worker()));
        if (isCancelled()) {
          finish("cancelled");
          toast.info(ar ? "تم إلغاء الاستيراد" : "Import cancelled");
          return 0;
        }

        const items = payloadItems.filter(Boolean) as Array<Record<string, unknown>>;
        report({ phase: "registering", message: ar ? "تسجيل الملفات" : "Registering", currentName: "" });
        const res = await fetch("/api/media/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items }),
        });
        if (!res.ok) throw new Error("Failed to register OPFS files");
        const data = await res.json();
        const created: MediaFileItem[] = data.items || [];

        for (let i = 0; i < created.length; i++) {
          if (isCancelled()) break;
          const blob = thumbMap.get(i);
          report({
            phase: "processing",
            currentName: created[i]?.originalName || "",
            doneFiles: i + 1,
            message: ar ? "المعاينات" : "Thumbnails",
          });
          if (blob) {
            const fd = new FormData();
            fd.append("file", new File([blob], "thumb.jpg", { type: "image/jpeg" }));
            await fetch(`/api/media/${encodeURIComponent(created[i].id)}/cover`, { method: "POST", body: fd }).catch(() => {});
          }
        }

        await get().loadLibrary(true);
        if (isCancelled()) {
          finish("cancelled");
          toast.info(ar ? `تم حفظ ${created.length} ملف ثم أُلغيت العملية` : `Saved ${created.length} file(s), then cancelled`);
          return created.length;
        }
        report({ doneFiles: files.length, doneBytes: totalBytes, currentName: "" });
        finish("done");
        toast.success(ar ? `تم حفظ ${created.length} ملف في تخزين OPFS الدائم!` : `Saved ${created.length} file(s) to OPFS!`);
        return created.length;
      }

      // ---- Vault: real byte-level upload progress via XHR ----
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      if (folderId) fd.append("folderId", folderId);
      report({ phase: "uploading", message: ar ? "رفع إلى الخزنة" : "Uploading to vault", currentName: files[0]?.name || "" });

      const data = await new Promise<{ items?: MediaFileItem[] }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/media/upload");
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const idx = Math.min(files.length - 1, Math.floor((e.loaded / Math.max(1, e.total)) * files.length));
            report({ phase: "uploading", doneBytes: e.loaded, currentName: files[idx]?.name || "" });
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch (err) {
              reject(err);
            }
          } else {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        };
        xhr.onerror = () => reject(new Error("Upload failed"));
        xhr.onabort = () => reject(new Error("aborted"));
        if (isCancelled()) xhr.abort();
        else xhr.send(fd);
      });

      if (isCancelled()) {
        finish("cancelled");
        toast.info(ar ? "تم إلغاء الاستيراد" : "Import cancelled");
        return 0;
      }

      const created: MediaFileItem[] = data.items || [];

      // Auto-extract video thumbnails and image dimensions on client
      for (let i = 0; i < created.length; i++) {
        if (isCancelled()) break;
        const item = created[i];
        const origFile = files[i];
        report({
          phase: "processing",
          doneFiles: i + 1,
          doneBytes: totalBytes,
          currentName: item?.originalName || origFile?.name || "",
          message: ar ? "استخراج المعاينات" : "Extracting previews",
        });
        if (!origFile) continue;
        if (item.category === "video" || item.category === "image") {
          const meta = await extractClientThumbnail(origFile, item.category);
          if (meta.width || meta.durationSec) {
            await fetch(`/api/media/${encodeURIComponent(item.id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                width: meta.width ?? null,
                height: meta.height ?? null,
                durationSec: meta.durationSec || undefined,
              }),
            }).catch(() => {});
          }
          if (item.category === "video" && meta.thumbnailBlob) {
            const cfd = new FormData();
            cfd.append("file", new File([meta.thumbnailBlob], "thumb.jpg", { type: "image/jpeg" }));
            await fetch(`/api/media/${encodeURIComponent(item.id)}/cover`, { method: "POST", body: cfd }).catch(() => {});
          }
        }
      }

      await get().loadLibrary(true);
      if (isCancelled()) {
        finish("cancelled");
        return created.length;
      }
      report({ doneFiles: files.length, doneBytes: totalBytes, currentName: "" });
      finish("done");
      toast.success(ar ? `تم استيراد ${created.length} ملف بنجاح!` : `Imported ${created.length} file(s)!`);
      return created.length;
    } catch (e) {
      console.error("importFiles error:", e);
      const code = usePrefs.getState().pushError("import", e instanceof Error ? e.message : String(e));
      finish("error");
      toast.error(ar ? `فشل الاستيراد — رقم الخطأ ${code}` : `Import failed — error ${code}`);
      return 0;
    } finally {
      set({ isImporting: false, importStatusText: "" });
    }
  },

  addStreamUrl: async (title, url, category) => {
    const ar = get().playback.language === "ar";
    const ext = url.includes(".m3u8") ? "m3u8" : category === "video" ? "mp4" : "mp3";
    const res = await fetch("/api/media/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          {
            title: title.trim() || "Live Stream",
            originalName: `${title.trim() || "stream"}.${ext}`,
            mimeType: ext === "m3u8" ? "application/vnd.apple.mpegurl" : category === "video" ? "video/mp4" : "audio/mpeg",
            sizeBytes: 0,
            storageMode: "stream",
            streamUrl: url.trim(),
          },
        ],
      }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(ar ? "تمت إضافة رابط البث بنجاح" : "Stream URL added");
    } else {
      toast.error(ar ? "تعذر إضافة الرابط" : "Failed to add stream");
    }
  },

  linkDeviceFolder: async (existingId) => {
    const ar = get().playback.language === "ar";
    if (!isFileSystemAccessSupported()) {
      toast.info(
        ar
          ? "متصفحك الحالي لا يدعم File System Access API (يعمل على Chrome/Edge). يمكنك استخدام «استيراد ملفات» أو «OPFS»."
          : "File System Access API requires Chrome/Edge. Use Import Files or OPFS instead."
      );
      return 0;
    }
    const handle = await pickLocalDirectory("readwrite", existingId);
    if (!handle) return 0;

    const dirId = existingId || `ld_${handle.name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10)}_${Date.now().toString(36)}`;
    registerDirectoryHandle(dirId, handle);
    set({ isImporting: true, importStatusText: ar ? `جارٍ قراءة مجلد «${handle.name}» مباشرة بدون نسخ...` : `Scanning "${handle.name}" in-place...` });

    try {
      const scanned = await scanDirectoryRecursive(handle, dirId);
      if (existingId) {
        // Just reconnected existing linked folder!
        const existingMedia = get().media.filter((m) => m.linkedDirId === existingId);
        const nextResolved = { ...get().resolvedUrls };
        for (const m of existingMedia) {
          delete nextResolved[m.id];
        }
        set({ resolvedUrls: nextResolved });
        toast.success(ar ? `تمت إعادة ربط مجلد «${handle.name}» بنجاح (${scanned.length} ملف)` : `Reconnected "${handle.name}" (${scanned.length} files)`);
        return scanned.length;
      }

      if (scanned.length === 0) {
        toast.info(ar ? "المجلد فارغ أو لا يحتوي على ملفات قابلة للقراءة." : "Folder is empty.");
        return 0;
      }

      const items = scanned.map((s) => ({
        originalName: s.file.name,
        mimeType: s.file.type || "application/octet-stream",
        sizeBytes: s.file.size,
        storageMode: "local-handle" as const,
        localRelativePath: s.relativePath,
        linkedDirId: dirId,
      }));

      const res = await fetch("/api/media/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          linkedDirectory: { id: dirId, name: handle.name, permissionMode: "readwrite" },
          items,
        }),
      });
      if (!res.ok) throw new Error("Failed to register local folder");
      const data = await res.json();
      const created: MediaFileItem[] = data.items || [];

      // Generate lightweight preview thumbnails for first 12 image/video files so 3D folder shows real user covers!
      let thumbCount = 0;
      for (let i = 0; i < created.length && thumbCount < 12; i++) {
        const item = created[i];
        const sf = scanned[i];
        if (!sf) continue;
        if (item.category === "image" || item.category === "video") {
          thumbCount++;
          const meta = await extractClientThumbnail(sf.file, item.category);
          if (meta.thumbnailBlob) {
            const cfd = new FormData();
            cfd.append("file", new File([meta.thumbnailBlob], "thumb.jpg", { type: "image/jpeg" }));
            await fetch(`/api/media/${encodeURIComponent(item.id)}/cover`, { method: "POST", body: cfd }).catch(() => {});
          }
          if (meta.width || meta.durationSec) {
            await fetch(`/api/media/${encodeURIComponent(item.id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                width: meta.width ?? null,
                height: meta.height ?? null,
                durationSec: meta.durationSec || undefined,
              }),
            }).catch(() => {});
          }
        }
      }

      await get().loadLibrary(true);
      toast.success(
        ar
          ? `تم ربط «${handle.name}» مباشرة (${created.length} ملف بدون نسخ)!`
          : `Linked "${handle.name}" in-place (${created.length} files)!`
      );
      return created.length;
    } catch (e) {
      console.error("linkDeviceFolder error:", e);
      toast.error(ar ? "تعذر ربط المجلد" : "Failed to link folder");
      return 0;
    } finally {
      set({ isImporting: false, importStatusText: "" });
    }
  },

  updateMedia: async (id, patch) => {
    const res = await fetch(`/api/media/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = await res.json();
    await get().loadLibrary(true);
    return data.item ?? null;
  },

  uploadMediaCover: async (id, file) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/media/${encodeURIComponent(id)}/cover`, { method: "POST", body: fd });
    if (!res.ok) return null;
    const data = await res.json();
    await get().loadLibrary(true);
    toast.success(get().playback.language === "ar" ? "تم تحديث صورة الغلاف" : "Cover art updated");
    return data.coverUrl ?? null;
  },

  uploadMediaSubtitle: async (id, file) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/media/${encodeURIComponent(id)}/cover?kind=subtitle`, { method: "POST", body: fd });
    if (!res.ok) return null;
    const data = await res.json();
    await get().loadLibrary(true);
    toast.success(get().playback.language === "ar" ? "تم تحميل ملف الترجمة" : "Subtitle loaded");
    return data.subtitleUrl ?? null;
  },

  deleteMedia: async (id, permanent = false) => {
    const item = get().media.find((m) => m.id === id);
    if (permanent && item?.storageMode === "opfs" && item.opfsPath) {
      await deleteFileFromOpfs(item.opfsPath);
    }
    const res = await fetch(`/api/media/${encodeURIComponent(id)}${permanent ? "?permanent=true" : ""}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await get().loadLibrary(true);
      const ar = get().playback.language === "ar";
      toast.success(permanent ? (ar ? "تم حذف الملف نهائياً" : "Deleted permanently") : (ar ? "تم النقل إلى سلة المحذوفات" : "Moved to Trash"));
    }
  },

  restoreMedia: async (id) => {
    await get().updateMedia(id, { isTrashed: false });
    toast.success(get().playback.language === "ar" ? "تم استرجاع الملف" : "File restored");
  },

  emptyTrash: async () => {
    const trashedOpfs = get().media.filter((m) => m.isTrashed && m.storageMode === "opfs" && m.opfsPath);
    for (const m of trashedOpfs) {
      if (m.opfsPath) await deleteFileFromOpfs(m.opfsPath);
    }
    await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "empty_trash" }),
    });
    await get().loadLibrary(true);
    toast.success(get().playback.language === "ar" ? "تم إفراغ سلة المحذوفات" : "Trash emptied");
  },

  toggleFavorite: async (item) => {
    const next = !item.isFavorite;
    set((s) => ({
      media: s.media.map((m) => (m.id === item.id ? { ...m, isFavorite: next } : m)),
    }));
    await fetch(`/api/media/${encodeURIComponent(item.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite: next }),
    });
    await get().loadLibrary(true);
  },

  createFolder: async (name, parentId = null, color = "#38bdf8") => {
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, parentId, color }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? `تم إنشاء مجلد «${name}»` : `Created folder "${name}"`);
    }
  },

  renameFolder: async (id, name) => {
    const res = await fetch(`/api/folders/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تمت إعادة تسمية المجلد" : "Folder renamed");
    }
  },

  deleteFolder: async (id) => {
    const res = await fetch(`/api/folders/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      if (get().selectedFolderId === id) set({ selectedFolderId: null });
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تم حذف المجلد" : "Folder deleted");
    } else {
      toast.error(get().playback.language === "ar" ? "لا يمكن حذف مجلدات النظام الأساسية" : "Cannot delete system folder");
    }
  },

  createPlaylist: async (name, description = "") => {
    const res = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? `تم إنشاء قائمة «${name}»` : `Created playlist "${name}"`);
    }
  },

  renamePlaylist: async (id, name) => {
    const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تم تحديث اسم القائمة" : "Playlist renamed");
    }
  },

  deletePlaylist: async (id) => {
    const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      if (get().selectedPlaylistId === id) set({ selectedPlaylistId: null });
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تم حذف قائمة التشغيل" : "Playlist deleted");
    }
  },

  addToPlaylist: async (playlistId, mediaId) => {
    const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addMediaId: mediaId }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تمت الإضافة لقائمة التشغيل" : "Added to playlist");
    }
  },

  removeFromPlaylist: async (playlistId, mediaId) => {
    const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ removeMediaId: mediaId }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تمت الإزالة من القائمة" : "Removed from playlist");
    }
  },

  addBookmark: async (mediaFileId, label, timestampSec = 0, pageNumber = null) => {
    const res = await fetch("/api/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mediaFileId, label, timestampSec, pageNumber }),
    });
    if (res.ok) {
      await get().loadLibrary(true);
      toast.success(get().playback.language === "ar" ? "تم حفظ العلامة المرجعية" : "Bookmark saved");
    }
  },

  deleteBookmark: async (id) => {
    await fetch(`/api/bookmarks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await get().loadLibrary(true);
  },

  runLibraryAction: async (action) => {
    const ar = get().playback.language === "ar";
    const res = await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (action === "find_duplicates") {
      set({ duplicateGroups: data.groups || [] });
      toast.info(
        data.groups?.length
          ? ar ? `تم العثور على ${data.groups.length} مجموعة ملفات مكررة` : `Found ${data.groups.length} duplicate group(s)`
          : ar ? "لا توجد ملفات مكررة!" : "No duplicate files found!"
      );
      return;
    }
    await get().loadLibrary(true);
    toast.success(
      ar ? `تم التنظيم التلقائي بنجاح (تم نقل ${data.moved || 0} ملف)` : `Auto-organized (${data.moved || 0} moved)`
    );
  },

  sendAiMessage: async (message, attachedCoverUrl = null) => {
    if (!message.trim()) return;
    set({ aiLoading: true });
    const startedAt = Date.now();
    const ar = get().playback.language === "ar";
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim(), attachedCoverUrl }),
      });
      if (!res.ok) throw new Error("AI failed");
      const data = await res.json();
      const cleared = (data.actions as AiClientAction[]).some((a) => a.type === "CLEAR_CHAT");
      set((s) => ({
        aiMessages: cleared
          ? [data.assistantMessage]
          : [...s.aiMessages, ...(data.userMessage ? [data.userMessage] : []), data.assistantMessage],
        aiStats: data.stats || s.aiStats,
        lastMatchedFiles: data.matchedFiles || [],
      }));
      await get().executeAiActions(data.actions || []);
    } catch {
      // ---- Local fallback engine: the assistant keeps working offline ----
      try {
        const st = get();
        const lastIntent = st.aiMessages[st.aiMessages.length - 1]?.intent ?? null;
        const result = runLocalCommand(message.trim(), {
          media: st.media,
          playlists: st.playlists,
          lastMatched: st.lastMatchedFiles,
          lastIntent,
          language: st.playback.language,
        });
        const now = Date.now();
        const userMsg: AiMessageRecord = {
          id: `msg_${now}`,
          role: "user",
          content: message.trim(),
          intent: result.intent,
          confidence: null,
          matchedPattern: "local",
          typoCorrected: null,
          latencyMs: null,
          actions: [],
          createdAt: new Date(now).toISOString(),
        };
        const assistantMsg: AiMessageRecord = {
          id: `msg_${now + 1}`,
          role: "assistant",
          content: result.reply,
          intent: result.intent,
          confidence: result.confidence,
          matchedPattern: "local-engine",
          typoCorrected: null,
          latencyMs: Date.now() - startedAt,
          actions: result.actions,
          createdAt: new Date(now + 2).toISOString(),
        };
        set((s) => ({ aiMessages: [...s.aiMessages, userMsg, assistantMsg], lastMatchedFiles: result.matchedFiles }));
        await get().executeAiActions(result.actions);
        usePrefs.getState().pushError("ai-offline", `local engine · ${result.intent} · ${Math.round(result.confidence * 100)}%`);
        void ar;
      } catch (e) {
        toast.error(ar ? "تعذر تنفيذ الأمر" : "Could not execute the command");
        usePrefs.getState().pushError("ai", e instanceof Error ? e.message : String(e));
      }
    } finally {
      set({ aiLoading: false });
    }
  },

  clearAiChat: async () => {
    await fetch("/api/ai/chat", { method: "DELETE" });
    set({ aiMessages: [], lastMatchedFiles: [] });
  },

  executeAiActions: async (actions) => {
    for (const act of actions) {
      const s = get();
      const p = act.payload || {};
      switch (act.type) {
        case "REFRESH_LIBRARY":
          await s.loadLibrary(true);
          break;
        case "PLAY_FILE": {
          const item = s.media.find((m) => m.id === String(p.id));
          if (item) await s.playAudio(item);
          break;
        }
        case "OPEN_FILE": {
          const item = s.media.find((m) => m.id === String(p.id));
          if (item) await s.openMedia(item);
          break;
        }
        case "PLAY_QUEUE": {
          const pl = s.playlists.find((x) => x.id === String(p.playlistId));
          if (pl && pl.itemIds.length > 0) {
            const first = s.media.find((m) => m.id === pl.itemIds[0]);
            if (first) await s.playAudio(first, pl.itemIds);
          }
          break;
        }
        case "PAUSE":
          s.updatePlayback({ isPlaying: false }, true);
          break;
        case "RESUME":
          s.updatePlayback({ isPlaying: true }, true);
          break;
        case "NEXT":
          await s.playNext();
          break;
        case "PREV":
          await s.playPrev();
          break;
        case "SEEK_DELTA":
          s.requestSeek(Math.max(0, s.liveTimeSec + Number(p.deltaSec || 10)));
          break;
        case "SEEK_TO":
          s.requestSeek(Math.max(0, Number(p.sec || 0)));
          break;
        case "SET_VOLUME":
          s.updatePlayback({ volume: Number(p.volume ?? 0.8), isMuted: Number(p.volume) === 0 }, true);
          break;
        case "VOLUME_DELTA":
          s.updatePlayback({ volume: Math.max(0, Math.min(1, s.playback.volume + Number(p.delta || 0.1))), isMuted: false }, true);
          break;
        case "TOGGLE_MUTE":
          s.updatePlayback({ isMuted: !s.playback.isMuted }, true);
          break;
        case "SET_VOLUME_BOOST":
          s.updatePlayback({ volumeBoost: Number(p.boost || 150) }, true);
          break;
        case "SET_SPEED":
          s.updatePlayback({ playbackRate: Number(p.rate || 1) }, true);
          break;
        case "SET_REPEAT":
          s.updatePlayback({ repeatMode: (p.mode as RepeatMode) || "all" }, true);
          break;
        case "TOGGLE_SHUFFLE":
          s.updatePlayback({ shuffle: Boolean(p.shuffle) }, true);
          break;
        case "SET_SLEEP_TIMER":
          s.updatePlayback(
            {
              sleepTimerMode: (p.mode as "duration" | "end_of_track") || "duration",
              sleepTimerEndsAt: p.endsAt ? Number(p.endsAt) : null,
              sleepTimerDurationMin: Number(p.minutes || 0),
            },
            true
          );
          break;
        case "CANCEL_SLEEP_TIMER":
          s.updatePlayback({ sleepTimerMode: "none", sleepTimerEndsAt: null, sleepTimerDurationMin: 0 }, true);
          break;
        case "SET_EQ_PRESET":
          s.updatePlayback(
            { eqEnabled: true, eqPreset: String(p.preset || "normal"), eqBands: (p.bands as number[]) || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
            true
          );
          break;
        case "SET_BASS":
          s.updatePlayback({ eqEnabled: true, bassBoost: Number(p.value || 0) }, true);
          break;
        case "SET_REVERB":
          s.updatePlayback({ eqEnabled: true, reverbLevel: Number(p.value || 0), virtualizer: Math.min(100, Number(p.value || 0) + 15) }, true);
          break;
        case "SET_BRIGHTNESS":
          s.updatePlayback({ brightness: Number(p.brightness || 100) }, true);
          break;
        case "SET_ASPECT":
          s.updatePlayback({ videoAspect: (p.aspect as PlaybackStateRecord["videoAspect"]) || "fit" }, true);
          break;
        case "ROTATE_VIDEO":
          s.updatePlayback({ videoRotation: (s.playback.videoRotation + 90) % 360 }, true);
          break;
        case "TOGGLE_PIP":
          s.toggleWindow("mini-video", s.playback.language === "ar" ? "المشغل العائم" : "Floating Player");
          break;
        case "TOGGLE_EDGE_LIGHTING":
          s.updatePlayback({ edgeLighting: Boolean(p.enabled) }, true);
          break;
        case "NAVIGATE_TAB":
          if (p.tab) s.setActiveTab(p.tab as AppTab);
          break;
        case "OPEN_IMPORT":
          set({ importModalOpen: true });
          break;
        case "OPEN_FOLDER_PICKER":
          void s.linkDeviceFolder();
          break;
        case "SWITCH_LANGUAGE":
          s.updatePlayback({ language: p.language === "en" ? "en" : "ar" }, true);
          break;
        case "CLEAR_CHAT":
          break;
        case "SET_SEARCH":
          set({ searchQuery: String(p.query || "") });
          break;
        case "RESTORE_FILE":
          await s.restoreMedia(String(p.id || ""));
          break;
        case "CREATE_PLAYLIST":
          await s.createPlaylist(String(p.name || (s.playback.language === "ar" ? "قائمة جديدة" : "New playlist")));
          break;
        case "ADD_TO_PLAYLIST":
          await s.addToPlaylist(String(p.playlistId || ""), String(p.mediaId || ""));
          break;
        case "REMOVE_FROM_PLAYLIST":
          await s.removeFromPlaylist(String(p.playlistId || ""), String(p.mediaId || ""));
          break;
        case "RENAME_MEDIA":
          await s.updateMedia(String(p.id || ""), { title: String(p.title || "").slice(0, 160) });
          break;
        case "SET_THEME": {
          const q = String(p.theme || "").toLowerCase();
          const hit = THEMES.find((t) => t.id === q || t.nameEn.toLowerCase().includes(q) || t.nameAr.includes(String(p.theme)));
          if (hit) {
            usePrefs.getState().set("themeId", hit.id);
            toast.success(s.playback.language === "ar" ? `تم تطبيق ثيم ${hit.nameAr}` : `Theme applied: ${hit.nameEn}`);
          } else {
            toast.info(
              s.playback.language === "ar"
                ? `الثيم المتاح: ${THEMES.map((t) => t.id).join("، ")}`
                : `Available themes: ${THEMES.map((t) => t.id).join(", ")}`
            );
          }
          break;
        }
        case "NONE":
          break;
      }
    }
  },

  setSelectedFolderId: (id) => set({ selectedFolderId: id }),
  setSelectedPlaylistId: (id) => set({ selectedPlaylistId: id }),
  setSelectedArtist: (name) => set({ selectedArtist: name }),
  setSelectedAlbum: (name) => set({ selectedAlbum: name }),
  setLightboxMediaId: (id) => set({ lightboxMediaId: id }),
  setEditingMedia: (item) => set({ editingMedia: item }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setImportModalOpen: (open) => set({ importModalOpen: open }),
  setSleepTimerModalOpen: (open) => set({ sleepTimerModalOpen: open }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
}));
