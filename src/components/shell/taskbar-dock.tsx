"use client";

/**
 * USE PLAYER — Media dock
 * The bottom bar is now media-only: it morphs between audio, video and image
 * control clusters depending on what the user is doing. Everything else
 * (pages, import, search, settings…) lives in the animated side drawer and
 * is reached through the menu button.
 */
import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronFirst,
  ChevronLast,
  Clock,
  Maximize2,
  Menu,
  Pause,
  Play,
  RotateCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  Rewind,
  FastForward,
  Images,
  Sparkles,
  Subtitles,
  X,
} from "lucide-react";
import { useMediaStore } from "@/store/use-media-store";
import { formatDuration } from "@/lib/utils";

type Mode = "audio" | "video" | "image";

interface VideoState {
  paused: boolean;
  current: number;
  duration: number;
  muted: boolean;
}

export function TaskbarDock({ onOpenMenu }: { onOpenMenu: () => void }) {
  const {
    media,
    playback,
    liveTimeSec,
    liveDurationSec,
    lightboxMediaId,
    setLightboxMediaId,
    togglePlayPause,
    playNext,
    playPrev,
    cycleRepeatMode,
    toggleShuffle,
    updatePlayback,
    setSleepTimerModalOpen,
  } = useMediaStore();

  const isAr = playback.language === "ar";
  const activeTrack = media.find((m) => !m.isTrashed && m.id === playback.activeMediaId) || null;
  const duration = liveDurationSec || activeTrack?.durationSec || 0;
  const pct = duration > 0 ? Math.min(100, (liveTimeSec / duration) * 100) : 0;

  const [clockText, setClockText] = useState("");
  const [timerSec, setTimerSec] = useState<number | null>(null);
  const [video, setVideo] = useState<VideoState>({ paused: true, current: 0, duration: 0, muted: false });
  const [slideshow, setSlideshow] = useState(false);

  const images = media.filter((m) => !m.isTrashed && m.category === "image");
  const imageIndex = images.findIndex((m) => m.id === lightboxMediaId);

  const mode: Mode = lightboxMediaId ? "image" : playback.activeTab === "videos" || playback.activeVideoId ? "video" : "audio";

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClockText(
        now.toLocaleTimeString(isAr ? "ar-EG" : "en-US", { hour: "2-digit", minute: "2-digit" })
      );
      if (playback.sleepTimerMode === "duration" && playback.sleepTimerEndsAt) {
        setTimerSec(Math.max(0, Math.ceil((playback.sleepTimerEndsAt - Date.now()) / 1000)));
      } else {
        setTimerSec(null);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isAr, playback.sleepTimerMode, playback.sleepTimerEndsAt]);

  // Video player state mirror (dispatched by ProVideoPlayer)
  useEffect(() => {
    const onState = (e: Event) => {
      const d = (e as CustomEvent<VideoState>).detail;
      if (d) setVideo(d);
    };
    window.addEventListener("up:video-state", onState as EventListener);
    return () => window.removeEventListener("up:video-state", onState as EventListener);
  }, []);

  const videoCmd = (cmd: string, value?: number) =>
    window.dispatchEvent(new CustomEvent("up:video-command", { detail: { cmd, value } }));

  const imageCmd = (cmd: string) =>
    window.dispatchEvent(new CustomEvent("up:image-command", { detail: { cmd } }));

  const gotoImage = (delta: number) => {
    if (images.length === 0) return;
    const next = (imageIndex + delta + images.length) % images.length;
    setLightboxMediaId(images[next].id);
  };

  const iconBtn =
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95";
  const iconBtnActive =
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition active:scale-95";

  return (
    <footer className="fixed inset-x-0 bottom-0 z-[70] pointer-events-none px-2 sm:px-4 pb-2.5 sm:pb-3">
      <div
        className="pointer-events-auto relative mx-auto max-w-5xl overflow-hidden rounded-2xl border border-white/14 bg-[#161619]/88 backdrop-blur-2xl shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
        dir="ltr"
      >
        {/* live audio progress line */}
        {mode === "audio" && activeTrack && (
          <div className="absolute inset-x-0 top-0 h-[2px] bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-white transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        {mode === "video" && video.duration > 0 && (
          <div className="absolute inset-x-0 top-0 h-[2px] bg-white/10">
            <div
              className="h-full transition-all duration-150"
              style={{ width: `${Math.min(100, (video.current / video.duration) * 100)}%`, background: "var(--up-gradient)" }}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-2.5 py-2 sm:px-3">
          {/* ---- context chip (left) ---- */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-[220px]">
            {mode === "audio" && (
              <button
                type="button"
                onClick={() => useMediaStore.getState().setActiveTab("player")}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1 text-start transition hover:bg-white/5"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/12 bg-black/50">
                  {activeTrack?.coverUrl ? (
                    <img src={activeTrack.coverUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-white/60" />
                  )}
                </div>
                <div className="hidden min-w-0 sm:block">
                  <p className="truncate text-xs font-semibold leading-tight text-white">
                    {activeTrack?.title ?? (isAr ? "لا يوجد تشغيل" : "Nothing playing")}
                  </p>
                  <p className="truncate text-[10px] leading-tight text-white/55">
                    {activeTrack
                      ? `${activeTrack.artist || (isAr ? "مقطع صوتي" : "Audio")} · ${formatDuration(liveTimeSec)}`
                      : isAr
                      ? "اختر ملفًا من المكتبة"
                      : "Pick a file from the library"}
                  </p>
                </div>
              </button>
            )}

            {mode === "video" && (
              <div className="flex min-w-0 items-center gap-2 rounded-xl p-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-black/50 text-emerald-300">
                  <Subtitles className="h-4 w-4" />
                </span>
                <div className="hidden min-w-0 sm:block">
                  <p className="text-[10px] uppercase tracking-wider text-white/45">
                    {isAr ? "تحكم الفيديو" : "Video controls"}
                  </p>
                  <p className="truncate font-mono text-[11px] text-white/80 tabular-nums">
                    {formatDuration(Math.floor(video.current))} / {formatDuration(Math.floor(video.duration))}
                  </p>
                </div>
              </div>
            )}

            {mode === "image" && (
              <div className="flex min-w-0 items-center gap-2 rounded-xl p-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-black/50 text-fuchsia-300">
                  <Images className="h-4 w-4" />
                </span>
                <div className="hidden min-w-0 sm:block">
                  <p className="text-[10px] uppercase tracking-wider text-white/45">
                    {isAr ? "تحكم الصور" : "Image controls"}
                  </p>
                  <p className="truncate text-[11px] text-white/80 tabular-nums">
                    {imageIndex >= 0 ? `${imageIndex + 1} / ${images.length}` : `${images.length} ${isAr ? "صورة" : "images"}`}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* ---- primary transport cluster (mode aware) ---- */}
          <div className="flex shrink-0 items-center gap-1 rounded-2xl border border-white/[0.07] bg-black/25 px-1.5 py-1">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -6, filter: "blur(4px)" }}
                transition={{ duration: 0.16 }}
                className="flex items-center gap-1"
              >
                {mode === "audio" && (
                  <>
                    <button
                      type="button"
                      onClick={cycleRepeatMode}
                      title={isAr ? `التكرار: ${playback.repeatMode}` : `Repeat: ${playback.repeatMode}`}
                      className={`${iconBtn} hidden sm:flex ${playback.repeatMode !== "off" ? "text-sky-400" : ""}`}
                    >
                      {playback.repeatMode === "one" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
                    </button>
                    <button type="button" onClick={() => void playPrev()} className={`${iconBtn} hidden sm:flex`} aria-label="Previous">
                      <SkipBack className="h-4 w-4" fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow transition hover:scale-105 active:scale-95"
                      aria-label="Play or pause"
                    >
                      {playback.isPlaying ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="h-4 w-4 translate-x-px" fill="currentColor" />}
                    </button>
                    <button type="button" onClick={() => void playNext()} className={`${iconBtn} hidden sm:flex`} aria-label="Next">
                      <SkipForward className="h-4 w-4" fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleShuffle}
                      title={isAr ? "تشغيل عشوائي" : "Shuffle"}
                      className={`${iconBtn} hidden md:flex ${playback.shuffle ? "text-sky-400" : ""}`}
                    >
                      <Shuffle className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSleepTimerModalOpen(true)}
                      title={isAr ? "مؤقت النوم" : "Sleep timer"}
                      className={`${iconBtn} ${timerSec !== null || playback.sleepTimerMode !== "none" ? "text-amber-300" : ""}`}
                    >
                      <Clock className="h-4 w-4" />
                    </button>
                    {timerSec !== null && (
                      <span className="hidden px-1 font-mono text-[10.5px] tabular-nums text-amber-200 sm:inline">
                        {formatDuration(timerSec)}
                      </span>
                    )}
                    <div className="mx-1 hidden h-5 w-px bg-white/10 md:block" />
                    <button
                      type="button"
                      onClick={() => updatePlayback({ isMuted: !playback.isMuted }, true)}
                      className={`${iconBtn} hidden md:flex`}
                      aria-label="Mute"
                    >
                      {playback.isMuted || playback.volume === 0 ? (
                        <VolumeX className="h-4 w-4 text-red-300" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((playback.isMuted ? 0 : playback.volume) * 100)}
                      onChange={(e) => updatePlayback({ volume: Number(e.target.value) / 100, isMuted: false }, true)}
                      aria-label="Volume"
                      className="studio-range hidden h-1.5 w-20 cursor-pointer appearance-none rounded-full bg-white/15 lg:block"
                      style={{ accentColor: "var(--up-accent)" }}
                    />
                  </>
                )}

                {mode === "video" && (
                  <>
                    <button type="button" onClick={() => videoCmd("seek", -10)} className={iconBtn} title="-10s">
                      <Rewind className="h-4 w-4" fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      onClick={() => videoCmd("toggle")}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow transition hover:scale-105 active:scale-95"
                      aria-label="Play or pause video"
                    >
                      {video.paused ? <Play className="h-4 w-4 translate-x-px" fill="currentColor" /> : <Pause className="h-4 w-4" fill="currentColor" />}
                    </button>
                    <button type="button" onClick={() => videoCmd("seek", 10)} className={iconBtn} title="+10s">
                      <FastForward className="h-4 w-4" fill="currentColor" />
                    </button>
                    <div className="mx-1 h-5 w-px bg-white/10" />
                    <button
                      type="button"
                      onClick={() => videoCmd("mute")}
                      className={iconBtn}
                      title={isAr ? "صوت الفيديو فقط" : "Video volume only"}
                    >
                      {video.muted ? <VolumeX className="h-4 w-4 text-red-300" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <button type="button" onClick={() => videoCmd("subtitles")} className={`${iconBtn} hidden sm:flex`} title="Subtitles">
                      <Subtitles className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => videoCmd("fullscreen")} className={iconBtn} title="Fullscreen">
                      <Maximize2 className="h-4 w-4" />
                    </button>
                  </>
                )}

                {mode === "image" && (
                  <>
                    <button type="button" onClick={() => gotoImage(-1)} className={iconBtn} aria-label="Previous image">
                      <ChevronFirst className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => imageCmd("zoom-out")}
                      className={`${iconBtn} hidden sm:flex`}
                      title="Zoom out"
                    >
                      <ZoomOut className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => imageCmd("zoom-in")}
                      className={`${iconBtn} hidden sm:flex`}
                      title="Zoom in"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => imageCmd("rotate")} className={iconBtn} title="Rotate">
                      <RotateCw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSlideshow((s) => !s);
                        imageCmd("slideshow");
                      }}
                      className={`${iconBtn} ${slideshow ? "text-fuchsia-300" : ""} hidden sm:flex`}
                      title="Slideshow"
                    >
                      <Play className="h-3.5 w-3.5" fill="currentColor" />
                    </button>
                    <button type="button" onClick={() => gotoImage(1)} className={iconBtn} aria-label="Next image">
                      <ChevronLast className="h-4 w-4" />
                    </button>
                    <div className="mx-1 h-5 w-px bg-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setSlideshow(false);
                        setLightboxMediaId(null);
                      }}
                      className={iconBtn}
                      title="Close"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* ---- menu + clock (right) ---- */}
          <div className="flex flex-1 items-center justify-end gap-1.5 sm:flex-1">
            <motion.button
              type="button"
              onClick={onOpenMenu}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              title={isAr ? "القائمة الجانبية" : "Side menu"}
              aria-label="Open side menu"
              className="group relative flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 text-white/85 transition hover:bg-white/[0.12]"
            >
              <span className="relative flex h-4 w-4 flex-col justify-between">
                <motion.span layout className="block h-[2px] w-4 rounded-full bg-current" />
                <motion.span layout className="block h-[2px] w-3 rounded-full bg-current" />
                <motion.span layout className="block h-[2px] w-4 rounded-full bg-current" />
              </span>
              <span className="hidden text-[11px] font-semibold md:inline">{isAr ? "القائمة" : "Menu"}</span>
              <Sparkles className="h-3 w-3 opacity-0 transition group-hover:opacity-100" style={{ color: "var(--up-accent)" }} />
            </motion.button>

            <button
              type="button"
              onClick={onOpenMenu}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-white/85 transition hover:bg-white/[0.12]"
              aria-label="Settings"
              title={isAr ? "الإعدادات" : "Settings"}
              data-settings-trigger
            >
              <span className="text-[13px] font-black leading-none">⚙</span>
            </button>

            {clockText && (
              <span className="hidden px-1 font-mono text-[11px] tabular-nums text-white/50 sm:inline-block">
                {clockText}
              </span>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
