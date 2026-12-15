"use client";

/**
 * USE PLAYER — Navigation Drawer
 * Every page of the app lives here as an icon + label tile. The drawer is
 * hidden by default (the bottom dock only keeps media controls) and springs
 * open with a staggered, blurred entrance.
 */
import React, { useMemo, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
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
  Snowflake,
  Languages,
  Palette,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useMediaStore } from "@/store/use-media-store";
import { usePrefs } from "@/store/use-prefs";
import { t } from "@/lib/i18n";
import { THEMES } from "@/lib/themes";
import { SnowflakeIcon } from "@/components/icons/snowflake-icon";
import type { AppTab } from "@/lib/types";

interface NavItem {
  id: AppTab;
  label: string;
  icon: LucideIcon;
  badge?: string;
  hint?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export interface NavDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function NavDrawer({ open, onClose }: NavDrawerProps) {
  const {
    playback,
    setActiveTab,
    media,
    aiStats,
    setImportModalOpen,
    linkDeviceFolder,
    setCommandPaletteOpen,
    playlists,
    folders,
  } = useMediaStore();
  const { themeId, set } = usePrefs();
  const isAr = playback.language === "ar";
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);

  const lang = playback.language;
  const trashCount = media.filter((m) => m.isTrashed).length;
  const activeCount = media.filter((m) => !m.isTrashed).length;
  const audioCount = media.filter((m) => !m.isTrashed && m.category === "audio").length;
  const videoCount = media.filter((m) => !m.isTrashed && m.category === "video").length;
  const imageCount = media.filter((m) => !m.isTrashed && m.category === "image").length;
  const docCount = media.filter((m) => !m.isTrashed && m.category === "document").length;

  const groups: NavGroup[] = useMemo(
    () => [
      {
        title: isAr ? "الاستكشاف" : "Discover",
        items: [
          { id: "home", label: t(lang, "home"), icon: Home, hint: isAr ? "لوحة البداية" : "Dashboard" },
          { id: "player", label: t(lang, "player"), icon: Music2, hint: `${audioCount}` },
          { id: "ai", label: t(lang, "ai"), icon: SnowflakeIcon as unknown as LucideIcon, badge: aiStats ? `${aiStats.sizeMB}M` : undefined, hint: isAr ? "المساعد الذكي" : "Smart assistant" },
        ],
      },
      {
        title: isAr ? "المكتبة الموسيقية" : "Music Library",
        items: [
          { id: "songs", label: t(lang, "songs"), icon: Music, hint: `${audioCount}` },
          { id: "artists", label: t(lang, "artists"), icon: UserRound },
          { id: "albums", label: t(lang, "albums"), icon: Disc3 },
          { id: "playlists", label: t(lang, "playlists"), icon: ListMusic, hint: `${playlists.length}` },
          { id: "equalizer", label: t(lang, "equalizer"), icon: Sliders },
        ],
      },
      {
        title: isAr ? "الوسائط والملفات" : "Media & Files",
        items: [
          { id: "folders", label: t(lang, "folders"), icon: Folder, hint: `${folders.length}` },
          { id: "videos", label: t(lang, "videos"), icon: Film, hint: `${videoCount}` },
          { id: "images", label: t(lang, "images"), icon: ImageIcon, hint: `${imageCount}` },
          { id: "documents", label: t(lang, "documents"), icon: FileText, hint: `${docCount}` },
          { id: "favorites", label: t(lang, "favorites"), icon: Star },
        ],
      },
      {
        title: isAr ? "النظام" : "System",
        items: [
          { id: "storage", label: t(lang, "storage"), icon: HardDrive, hint: isAr ? "المساحة والصلاحيات" : "Space & access" },
          { id: "trash", label: t(lang, "trash"), icon: Trash2, badge: trashCount > 0 ? `${trashCount}` : undefined },
          { id: "settings", label: isAr ? "الإعدادات" : "Settings", icon: Settings, hint: isAr ? "كل إعدادات التطبيق" : "All app settings" },
        ],
      },
    ],
    [isAr, lang, aiStats, audioCount, videoCount, imageCount, docCount, trashCount, playlists.length, folders.length]
  );

  const quickActions = [
    {
      id: "import",
      label: isAr ? "استيراد ملفات" : "Import files",
      icon: Upload,
      onClick: () => setImportModalOpen(true),
    },
    {
      id: "link",
      label: isAr ? "ربط مجلد جهاز" : "Link device folder",
      icon: FolderOpen,
      onClick: () => void linkDeviceFolder(),
    },
    {
      id: "search",
      label: isAr ? "بحث شامل" : "Global search",
      icon: Search,
      onClick: () => setCommandPaletteOpen(true),
      kbd: "Ctrl K",
    },
    {
      id: "theme",
      label: isAr ? "تبديل الثيم" : "Switch theme",
      icon: Palette,
      onClick: () => {
        const idx = THEMES.findIndex((x) => x.id === themeId);
        const next = THEMES[(idx + 1) % THEMES.length];
        set("themeId", next.id);
      },
    },
    {
      id: "lang",
      label: isAr ? "English" : "العربية",
      icon: Languages,
      onClick: () =>
        useMediaStore.getState().updatePlayback({ language: isAr ? "en" : "ar" }, true),
    },
  ];

  const go = (id: AppTab) => {
    setActiveTab(id);
    onClose();
  };

  const side = isAr ? { left: 0 } : { right: 0 };
  const outX = isAr ? -360 : 360;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="nav-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[190] bg-black/65 backdrop-blur-[3px]"
        >
          <motion.aside
            key="nav-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "القائمة الجانبية" : "Navigation menu"}
            initial={{ x: reduce ? 0 : outX, opacity: 0, filter: "blur(8px)" }}
            animate={{ x: 0, opacity: 1, filter: "blur(0px)" }}
            exit={{ x: reduce ? 0 : outX, opacity: 0, filter: "blur(8px)" }}
            transition={{ type: "spring", stiffness: 420, damping: 38, mass: 0.8, opacity: { duration: 0.16 } }}
            style={side}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-y-0 flex w-[min(92vw,372px)] flex-col overflow-hidden border-e border-white/10 bg-[#141414]/95 shadow-[0_0_80px_rgba(0,0,0,0.8)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-black shadow-lg" style={{ background: "var(--up-gradient)" }}>
                  <Music2 className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">USE PLAYER</p>
                  <p className="text-[10px] text-white/45 truncate">
                    {activeCount} {isAr ? "ملف" : "files"} · {playlists.length} {isAr ? "قائمة" : "playlists"}
                  </p>
                </div>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label={isAr ? "إغلاق القائمة" : "Close menu"}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-white/70 transition hover:bg-white/12 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 py-4 space-y-5 scrollbar-thin">
              {groups.map((group, gi) => (
                <motion.div
                  key={group.title}
                  initial={reduce ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 + gi * 0.05, type: "spring", stiffness: 380, damping: 32 }}
                  className="space-y-2"
                >
                  <p className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/35">
                    {group.title}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = playback.activeTab === item.id;
                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          onClick={() => go(item.id)}
                          whileHover={reduce ? undefined : { y: -3, scale: 1.03 }}
                          whileTap={{ scale: 0.94 }}
                          transition={{ type: "spring", stiffness: 500, damping: 26 }}
                          className={`group relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-center transition-colors ${
                            active
                              ? "border-white/20 bg-white/[0.12]"
                              : "border-white/[0.07] bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.07]"
                          }`}
                        >
                          <span
                            className="flex h-9 w-9 items-center justify-center rounded-xl transition-all"
                            style={{
                              background: active ? "var(--up-gradient)" : "rgba(255,255,255,0.06)",
                              boxShadow: active ? "var(--up-glow)" : "none",
                            }}
                          >
                            <Icon className={`h-4.5 w-4.5 ${active ? "text-white" : "text-white/70 group-hover:text-white"}`} />
                          </span>
                          <span className="w-full truncate text-[11px] font-medium leading-tight text-white/85">
                            {item.label}
                          </span>
                          {item.hint && (
                            <span className="absolute end-1.5 top-1.5 text-[9px] font-mono text-white/35">{item.hint}</span>
                          )}
                          {item.badge && (
                            <span className="absolute end-1.5 top-1.5 rounded-full px-1.5 py-px text-[9px] font-bold text-black" style={{ background: "var(--up-accent)" }}>
                              {item.badge}
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </motion.div>
              ))}

              {/* Quick actions */}
              <motion.div
                initial={reduce ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.28, type: "spring", stiffness: 380, damping: 32 }}
                className="space-y-2"
              >
                <p className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/35">
                  {isAr ? "إجراءات سريعة" : "Quick actions"}
                </p>
                <div className="space-y-1.5">
                  {quickActions.map((a) => {
                    const Icon = a.icon;
                    return (
                      <motion.button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          a.onClick();
                          if (a.id !== "theme" && a.id !== "lang") onClose();
                        }}
                        whileHover={reduce ? undefined : { x: 4 }}
                        whileTap={{ scale: 0.98 }}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-start transition-colors hover:border-white/15 hover:bg-white/[0.07]"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/75">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="flex-1 truncate text-xs font-medium text-white/85">{a.label}</span>
                        {"kbd" in a && a.kbd && (
                          <kbd className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-[9px] font-mono text-white/50">
                            {a.kbd}
                          </kbd>
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>

              <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-[11px] text-white/55">
                <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--up-accent)" }} />
                <span className="flex-1">
                  {isAr
                    ? "كل الصفحات والأدوات في هذا الدرج — الشريط السفلي مخصص لتحكم الوسائط فقط."
                    : "All pages & tools live in this drawer — the dock stays media-only."}
                </span>
                <Snowflake className="h-3.5 w-3.5 shrink-0 text-white/30" />
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-white/[0.07] px-4 py-3">
              <button
                type="button"
                onClick={() => go("settings")}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-black transition hover:opacity-90 active:scale-[0.98]"
                style={{ background: "var(--up-gradient)", color: "var(--up-accent-text)" }}
              >
                <Settings className="h-4 w-4" />
                {isAr ? "فتح مركز الإعدادات" : "Open settings center"}
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
