"use client";

/**
 * USE PLAYER — persistent user preferences (localStorage backed).
 * Kept separate from the server-synced playback state so settings are always
 * available instantly, including offline / single-file builds.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_MIX_ID, DEFAULT_THEME_ID, applyThemeTokens } from "@/lib/themes";

export type Density = "compact" | "cozy" | "comfortable";
export type ImportTarget = "vault" | "opfs";
export type AnimationLevel = "full" | "reduced" | "off";

export interface PrefsState {
  // Appearance
  themeId: string;
  mixId: string;
  accentOverride: string | null;
  density: Density;
  animationLevel: AnimationLevel;
  showGrain: boolean;
  showVisualizer: boolean;
  coverBlurBackground: boolean;
  spinningDisc: boolean;
  // Playback
  backgroundPlayback: boolean;
  mediaSessionControls: boolean;
  wakeLock: boolean;
  resumeOnLaunch: boolean;
  defaultVolume: number;
  // Video
  doubleTapSeek: boolean;
  swipeSeek: boolean;
  volumeSwipe: boolean;
  brightnessSwipe: boolean;
  controlsBarSwipe: boolean;
  showEndVideoStrip: boolean;
  // Documents & OCR
  pdfTextLayer: boolean;
  pdfNightByDefault: boolean;
  pdfScrollContinuous: boolean;
  ocrEnabled: boolean;
  ocrLang: "ara+eng" | "ara" | "eng";
  // AI
  aiThinking: boolean;
  aiAutoExecute: boolean;
  aiShowConfidence: boolean;
  // Import / storage
  defaultImportTarget: ImportTarget;
  importConcurrency: number;
  verifyChecksums: boolean;
  // Library
  defaultSort: "recent" | "title" | "artist" | "size" | "duration";
  // Diagnostics
  errorLog: Array<{ code: string; at: number; op: string; msg: string; ref: string }>;
  // Actions
  set: <K extends keyof PrefsState>(key: K, value: PrefsState[K]) => void;
  toggle: (key: keyof PrefsState) => void;
  pushError: (op: string, msg: string) => string;
  clearErrors: () => void;
  resetAll: () => void;
  apply: () => void;
}

/** Stable, human friendly error codes: 6 digits, prefixed by operation family. */
const OP_PREFIX: Record<string, string> = {
  import: "10",
  storage: "20",
  playback: "30",
  document: "40",
  ai: "50",
  export: "60",
  link: "70",
  permission: "80",
  unknown: "90",
};

function family(op: string): string {
  const key = Object.keys(OP_PREFIX).find((k) => op.toLowerCase().includes(k));
  return OP_PREFIX[key ?? "unknown"];
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set, get) => ({
      themeId: DEFAULT_THEME_ID,
      mixId: DEFAULT_MIX_ID,
      accentOverride: null,
      density: "cozy",
      animationLevel: "full",
      showGrain: true,
      showVisualizer: true,
      coverBlurBackground: true,
      spinningDisc: true,

      backgroundPlayback: true,
      mediaSessionControls: true,
      wakeLock: false,
      resumeOnLaunch: true,
      defaultVolume: 0.85,

      doubleTapSeek: true,
      swipeSeek: true,
      volumeSwipe: true,
      brightnessSwipe: true,
      controlsBarSwipe: true,
      showEndVideoStrip: true,

      pdfTextLayer: true,
      pdfNightByDefault: false,
      pdfScrollContinuous: false,
      ocrEnabled: true,
      ocrLang: "ara+eng",

      aiThinking: true,
      aiAutoExecute: false,
      aiShowConfidence: true,

      defaultImportTarget: "vault",
      importConcurrency: 4,
      verifyChecksums: false,

      defaultSort: "recent",

      errorLog: [],

      set: (key, value) => {
        set({ [key]: value } as Partial<PrefsState>);
        if (key === "themeId" || key === "mixId" || key === "accentOverride") get().apply();
        if (key === "animationLevel") get().apply();
      },
      toggle: (key) => {
        const cur = get()[key];
        set({ [key]: !cur } as Partial<PrefsState>);
      },
      pushError: (op, msg) => {
        const n = Math.floor(100000 + Math.random() * 899999);
        const code = `${family(op)}${String(n).slice(2)}`;
        const ref = `UP-${Date.now().toString(36).toUpperCase()}`;
        const entry = { code, at: Date.now(), op, msg: msg.slice(0, 300), ref };
        const log = [entry, ...(get().errorLog || [])].slice(0, 60);
        set({ errorLog: log });
        try {
          localStorage.setItem("up_last_error", JSON.stringify(entry));
        } catch {
          /* ignore quota */
        }
        return code;
      },
      clearErrors: () => set({ errorLog: [] }),
      resetAll: () => {
        const defaults: Partial<PrefsState> = {
          themeId: DEFAULT_THEME_ID,
          mixId: DEFAULT_MIX_ID,
          accentOverride: null,
          density: "cozy",
          animationLevel: "full",
          showGrain: true,
          showVisualizer: true,
          coverBlurBackground: true,
          spinningDisc: true,
          backgroundPlayback: true,
          mediaSessionControls: true,
          wakeLock: false,
          resumeOnLaunch: true,
          defaultVolume: 0.85,
          doubleTapSeek: true,
          swipeSeek: true,
          volumeSwipe: true,
          brightnessSwipe: true,
          controlsBarSwipe: true,
          showEndVideoStrip: true,
          pdfTextLayer: true,
          pdfNightByDefault: false,
          pdfScrollContinuous: false,
          ocrEnabled: true,
          ocrLang: "ara+eng",
          aiThinking: true,
          aiAutoExecute: false,
          aiShowConfidence: true,
          defaultImportTarget: "vault",
          importConcurrency: 4,
          verifyChecksums: false,
          defaultSort: "recent",
          errorLog: [],
        };
        set(defaults as PrefsState);
        get().apply();
      },
      apply: () => {
        const s = get();
        applyThemeTokens(s.themeId, s.mixId, s.accentOverride);
        if (typeof document !== "undefined") {
          document.documentElement.dataset.density = s.density;
          document.documentElement.dataset.motion = s.animationLevel;
          document.documentElement.dataset.grain = s.showGrain ? "on" : "off";
        }
      },
    }),
    {
      name: "use-player-prefs",
      version: 3,
      partialize: (s) => {
        const { set, toggle, pushError, clearErrors, resetAll, apply, ...rest } = s;
        void set;
        void toggle;
        void pushError;
        void clearErrors;
        void resetAll;
        void apply;
        return rest;
      },
    }
  )
);

/** Applies stored preferences as soon as the module hydrates in the browser. */
if (typeof window !== "undefined") {
  const boot = () => {
    try {
      usePrefs.getState().apply();
    } catch {
      /* ignore */
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
}
