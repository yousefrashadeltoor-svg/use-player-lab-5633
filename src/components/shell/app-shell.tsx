"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Toaster } from "sonner";
import {
  Disc3,
  FileText,
  Film,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  Image as ImageIcon,
  ListMusic,
  Menu,
  Music,
  Music2,
  Search,
  Settings,
  Sliders,
  Star,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { useMediaStore } from "@/store/use-media-store";
import { t } from "@/lib/i18n";
import type { AppTab } from "@/lib/types";
import { SnowflakeIcon } from "@/components/icons/snowflake-icon";
import { FullpageLoader } from "@/components/folders-ui/fullpage-loader";
import { GlobalAudioEngine } from "./global-audio-engine";
import { TaskbarDock } from "./taskbar-dock";
import { FloatingWindowsLayer } from "./floating-windows";
import { AppModals } from "@/components/modals/app-modals";
import { ImageLightbox } from "@/components/gallery/image-lightbox";
import { MusicPlayerUI } from "@/components/music-player/music-player-ui";
import { PolarAiView } from "@/components/polar/polar-ai-view";
import { EqualizerStudio } from "@/components/equalizer/equalizer-studio";
import { SettingsCenter } from "@/components/settings/settings-center";
import { NavDrawer } from "@/components/shell/nav-drawer";
import { ImportProgressWindow } from "@/components/shell/import-progress";
import { usePrefs } from "@/store/use-prefs";
import { installOfflineFetch } from "@/lib/offline-store";

installOfflineFetch();
import {
  AlbumsView,
  ArtistsView,
  FoldersView,
  HomeView,
  PlaylistsView,
  SongsView,
} from "@/components/views/library-views";
import {
  DocumentsView,
  FavoritesHistoryView,
  ImagesView,
  StorageSettingsView,
  TrashView,
  VideosView,
} from "@/components/views/media-extra-views";

export function AppShell() {
  const {
    isLoading,
    loadLibrary,
    loadAiHistory,
    playback,
    setActiveTab,
    sidebarOpen,
    setSidebarOpen,
    setCommandPaletteOpen,
    setImportModalOpen,
    linkDeviceFolder,
    media,
    aiStats,
    isImporting,
    importStatusText,
    importFiles,
    selectedFolderId,
  } = useMediaStore();

  const [windowDragOver, setWindowDragOver] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const prefs = usePrefs();

  // Apply the selected theme / colour mix / motion level as early as possible.
  useEffect(() => {
    prefs.apply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.themeId, prefs.mixId, prefs.accentOverride, prefs.animationLevel, prefs.density, prefs.showGrain]);

  const lang = playback.language;
  const isAr = lang === "ar";

  useEffect(() => {
    void loadLibrary(false);
    void loadAiHistory();
  }, [loadLibrary, loadAiHistory]);

  // Sync HTML dir & lang attributes seamlessly
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? "rtl" : "ltr";
  }, [lang, isAr]);

  const activeCount = media.filter((m) => !m.isTrashed).length;
  const trashCount = media.filter((m) => m.isTrashed).length;

  const navGroups: Array<{
    title: string;
    items: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number | string }>;
  }> = [
    {
      title: isAr ? "الاستكشاف" : "Discover",
      items: [
        { id: "home", label: t(lang, "home"), icon: Home },
        { id: "player", label: t(lang, "player"), icon: Music2 },
        { id: "ai", label: t(lang, "ai"), icon: SnowflakeIcon, badge: aiStats ? `${aiStats.sizeMB}M` : "AI" },
      ],
    },
    {
      title: isAr ? "المكتبة الموسيقية" : "Music Library",
      items: [
        { id: "songs", label: t(lang, "songs"), icon: Music },
        { id: "artists", label: t(lang, "artists"), icon: UserRound },
        { id: "albums", label: t(lang, "albums"), icon: Disc3 },
        { id: "playlists", label: t(lang, "playlists"), icon: ListMusic },
        { id: "equalizer", label: t(lang, "equalizer"), icon: Sliders },
      ],
    },
    {
      title: isAr ? "الوسائط والملفات" : "Media & Files",
      items: [
        { id: "folders", label: t(lang, "folders"), icon: Folder },
        { id: "videos", label: t(lang, "videos"), icon: Film },
        { id: "images", label: t(lang, "images"), icon: ImageIcon },
        { id: "documents", label: t(lang, "documents"), icon: FileText },
        { id: "favorites", label: t(lang, "favorites"), icon: Star },
      ],
    },
    {
      title: isAr ? "النظام" : "System",
      items: [
        { id: "storage", label: t(lang, "storage"), icon: HardDrive },
        { id: "trash", label: t(lang, "trash"), icon: Trash2, badge: trashCount > 0 ? trashCount : undefined },
        { id: "settings", label: isAr ? "الإعدادات" : "Settings", icon: Settings },
      ],
    },
  ];

  const renderView = () => {
    switch (playback.activeTab) {
      case "home":
        return <HomeView />;
      case "player":
        return <MusicPlayerUI />;
      case "songs":
        return <SongsView />;
      case "artists":
        return <ArtistsView />;
      case "albums":
        return <AlbumsView />;
      case "playlists":
        return <PlaylistsView />;
      case "folders":
        return <FoldersView />;
      case "videos":
        return <VideosView />;
      case "images":
        return <ImagesView />;
      case "documents":
        return <DocumentsView />;
      case "favorites":
        return <FavoritesHistoryView />;
      case "equalizer":
        return <EqualizerStudio />;
      case "ai":
        return <PolarAiView />;
      case "storage":
        return <StorageSettingsView />;
      case "trash":
        return <TrashView />;
      case "settings":
        return <SettingsCenter />;
      default:
        return <HomeView />;
    }
  };

  if (isLoading) {
    return <FullpageLoader />;
  }

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-screen bg-[#141414] text-[#f5f5f5] flex flex-col overflow-x-hidden"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          setWindowDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setWindowDragOver(false);
      }}
      onDrop={(e) => {
        setWindowDragOver(false);
        if (e.dataTransfer?.files?.length) {
          e.preventDefault();
          void importFiles(Array.from(e.dataTransfer.files), "vault", playback.activeTab === "folders" ? selectedFolderId : null);
        }
      }}
    >
      <AnimatePresence>
        {windowDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-[160] flex items-center justify-center bg-black/70 backdrop-blur-md p-6"
          >
            <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-sky-400 bg-sky-500/10 px-10 py-12 text-center">
              <Upload className="h-10 w-10 text-sky-300" />
              <p className="text-base font-bold text-white">
                {isAr ? "أفلت الملفات هنا لاستيرادها فوراً" : "Drop files anywhere to import instantly"}
              </p>
              <p className="text-xs text-white/65">
                {isAr ? "موسيقى · فيديو · صور · PDF · Word · Excel · أكواد" : "Music · Video · Photos · PDF · DOCX · XLSX · Code"}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Toaster
        position="top-center"
        theme="dark"
        toastOptions={{
          style: {
            background: "#1b1b1e",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#ffffff",
            borderRadius: "14px",
          },
        }}
      />

      <GlobalAudioEngine />

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar (styled after Folders UI obsidian palette) */}
        <aside className="hidden lg:flex w-[248px] shrink-0 flex-col border-e border-white/[0.07] bg-[#17171a] pb-24">
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-white/[0.06]">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-black shadow-lg">
              <Music2 className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white tracking-tight truncate">MusicBox OS</p>
              <p className="text-[10px] text-white/45 truncate">
                {activeCount} {isAr ? "ملف · بدون IndexedDB" : "files · OPFS + Vault"}
              </p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-5">
            {navGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-white/35">
                  {group.title}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = playback.activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`relative flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                        active ? "text-white" : "text-white/60 hover:bg-white/[0.04] hover:text-white/90"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-active-pill"
                          transition={{ type: "spring", stiffness: 360, damping: 30 }}
                          className="absolute inset-0 rounded-xl bg-white/[0.09] border border-white/[0.08]"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                        <Icon className={`h-4 w-4 shrink-0 ${active ? "text-sky-400" : "text-white/50"}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className="relative z-10 shrink-0 rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[9.5px] font-mono text-sky-300">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        {/* Mobile / Tablet Drawer Sidebar */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-xs lg:hidden"
            >
              <motion.aside
                initial={{ x: isAr ? 280 : -280 }}
                animate={{ x: 0 }}
                exit={{ x: isAr ? 280 : -280 }}
                transition={{ type: "spring", stiffness: 320, damping: 30 }}
                onClick={(e) => e.stopPropagation()}
                className="flex h-full w-[268px] flex-col bg-[#17171a] border-e border-white/10 pb-20"
              >
                <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
                  <span className="text-sm font-bold text-white flex items-center gap-2">
                    <Music2 className="h-4 w-4 text-sky-400" />
                    MusicBox OS
                  </span>
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    className="rounded-lg p-1.5 text-white/65 hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <nav className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-4">
                  {navGroups.map((group) => (
                    <div key={group.title} className="space-y-1">
                      <p className="px-2.5 text-[10px] font-semibold uppercase text-white/35">{group.title}</p>
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = playback.activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveTab(item.id)}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium ${
                              active ? "bg-white/12 text-white" : "text-white/65 hover:bg-white/5"
                            }`}
                          >
                            <Icon className={`h-4 w-4 ${active ? "text-sky-400" : "text-white/50"}`} />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </nav>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Glass Header */}
          <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#141414]/80 px-4 sm:px-6 py-3 backdrop-blur-xl">
            <div className="flex items-center gap-2.5 flex-1 min-w-0 max-w-xl">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden rounded-xl border border-white/10 bg-white/5 p-2 text-white/80 hover:bg-white/10"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className="flex flex-1 items-center justify-between gap-2 rounded-full border border-white/10 bg-white/[0.045] px-3.5 py-2 text-xs text-white/50 hover:border-white/20 hover:bg-white/[0.07] transition-colors min-w-0"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Search className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t(lang, "searchPlaceholder")}</span>
                </span>
                <kbd className="hidden sm:inline-block rounded-md border border-white/10 bg-black/40 px-1.5 py-0.5 text-[10px] font-mono text-white/55 shrink-0">
                  Ctrl+K
                </kbd>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void linkDeviceFolder()}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/10 transition-colors"
              >
                <FolderOpen className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden md:inline">{t(lang, "linkFolder")}</span>
              </button>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-white/90 transition-transform active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t(lang, "importFiles")}</span>
              </button>
            </div>
          </header>

          {/* Active Import Progress Banner */}
          <AnimatePresence>
            {isImporting && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="mx-4 sm:mx-6 mt-3 flex items-center gap-2.5 rounded-xl border border-sky-400/30 bg-sky-500/15 px-4 py-2 text-xs text-sky-200"
              >
                <SnowflakeIcon className="h-4 w-4 animate-spin text-sky-400 shrink-0" />
                <span className="truncate">{importStatusText}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Animated Route/Tab Surface */}
          <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-28 max-w-[1440px] w-full mx-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={playback.activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {renderView()}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      <FloatingWindowsLayer />
      <TaskbarDock onOpenMenu={() => setNavOpen(true)} />
      <NavDrawer open={navOpen} onClose={() => setNavOpen(false)} />
      <ImportProgressWindow />
      <ImageLightbox />
      <AppModals />
    </div>
  );
}
