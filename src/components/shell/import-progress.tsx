"use client";

/**
 * USE PLAYER — Import progress window
 * Shows real, byte-accurate transfer progress: percentage, files done/total,
 * bytes, throughput, ETA, current file name, phase and a working cancel button.
 */
import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, Loader2, StopCircle, X, Zap } from "lucide-react";
import { useMediaStore } from "@/store/use-media-store";
import { formatBytes } from "@/lib/utils";

const PHASE_LABEL: Record<string, { ar: string; en: string }> = {
  preparing: { ar: "تجهيز", en: "Preparing" },
  reading: { ar: "قراءة وكتابة محلية", en: "Reading & writing" },
  uploading: { ar: "رفع إلى الخزنة", en: "Uploading" },
  registering: { ar: "تسجيل في المكتبة", en: "Registering" },
  processing: { ar: "المعاينات والبيانات", en: "Previews & metadata" },
  done: { ar: "اكتمل", en: "Done" },
  cancelled: { ar: "أُلغي", en: "Cancelled" },
  error: { ar: "فشل", en: "Failed" },
};

function Ring({ pct }: { pct: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 72 72" className="h-[72px] w-[72px] shrink-0 -rotate-90">
      <circle cx="36" cy="36" r={r} fill="none" strokeWidth="7" stroke="rgba(255,255,255,0.12)" />
      <circle
        cx="36"
        cy="36"
        r={r}
        fill="none"
        strokeWidth="7"
        strokeLinecap="round"
        stroke="var(--up-accent)"
        strokeDasharray={c}
        strokeDashoffset={c - (c * Math.min(100, pct)) / 100}
        style={{ transition: "stroke-dashoffset 180ms linear" }}
      />
    </svg>
  );
}

export function ImportProgressWindow() {
  const { importProgress, cancelImport, setImportModalOpen, playback } = useMediaStore();
  const isAr = playback.language === "ar";
  const p = importProgress;
  const [visible, setVisible] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const lastCount = useRef(0);

  const finished = !p.active && (p.phase === "done" || p.phase === "cancelled" || p.phase === "error");

  useEffect(() => {
    if (p.active) {
      setVisible(true);
      lastCount.current = 0;
      setRecent([]);
    } else if (finished) {
      setVisible(true);
      const t = setTimeout(() => setVisible(false), 7000);
      return () => clearTimeout(t);
    } else {
      setVisible(false);
    }
  }, [p.active, finished, p.phase]);

  useEffect(() => {
    if (p.doneFiles > lastCount.current && p.currentName) {
      lastCount.current = p.doneFiles;
      setRecent((r) => [p.currentName, ...r].slice(0, 4));
    }
  }, [p.doneFiles, p.currentName]);

  const pct =
    p.totalBytes > 0
      ? Math.round((p.doneBytes / p.totalBytes) * 100)
      : p.totalFiles > 0
      ? Math.round((p.doneFiles / p.totalFiles) * 100)
      : 0;

  const phase = PHASE_LABEL[p.phase] ?? PHASE_LABEL.preparing;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
          className="fixed bottom-24 start-3 z-[150] w-[min(94vw,360px)] overflow-hidden rounded-2xl border border-white/15 bg-[#161619]/95 shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
          role="status"
          aria-live="polite"
        >
          {/* header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              {p.active ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: "var(--up-accent)" }} />
              ) : p.phase === "done" ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Zap className="h-3.5 w-3.5 text-amber-400" />
              )}
              {isAr ? "تقدم الاستيراد" : "Import progress"}
            </div>
            <button
              type="button"
              onClick={() => setVisible(false)}
              className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
              aria-label="hide"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* body */}
          <div className="flex gap-3.5 px-3.5 py-3.5">
            <div className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center">
              <Ring pct={pct} />
              <span className="absolute text-sm font-black tabular-nums text-white">{pct}%</span>
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate text-[11.5px] font-semibold text-white/90" dir="auto" title={p.currentName}>
                {p.currentName || (isAr ? phase.ar : phase.en)}
              </p>
              <p className="text-[10.5px] text-white/50">
                <span style={{ color: "var(--up-accent)" }}>{isAr ? phase.ar : phase.en}</span>
                {p.message ? ` · ${p.message}` : ""}
              </p>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10.5px] tabular-nums text-white/65">
                <span>
                  {isAr ? "الملفات" : "Files"}{" "}
                  <b className="text-white">
                    {p.doneFiles}/{p.totalFiles}
                  </b>
                </span>
                <span className="text-end">
                  <b className="text-white">{formatBytes(p.doneBytes)}</b> / {formatBytes(p.totalBytes)}
                </span>
                <span>
                  {isAr ? "السرعة" : "Speed"} <b className="text-white">{formatBytes(p.speedBps)}/s</b>
                </span>
                <span className="text-end">
                  {isAr ? "المتبقي" : "ETA"}{" "}
                  <b className="text-white">
                    {p.etaSec !== null && p.etaSec > 0
                      ? p.etaSec > 90
                        ? `${Math.ceil(p.etaSec / 60)}m`
                        : `${Math.ceil(p.etaSec)}s`
                      : "—"}
                  </b>
                </span>
              </div>

              {/* bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{ width: `${pct}%`, background: "var(--up-gradient)" }}
                />
              </div>

              {recent.length > 0 && (
                <ul className="space-y-0.5 pt-0.5 text-[10px] text-white/45">
                  {recent.map((n, i) => (
                    <li key={`${n}-${i}`} className="truncate" dir="auto" style={{ opacity: 1 - i * 0.2 }}>
                      ✓ {n}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* actions */}
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] px-3.5 py-2.5">
            <span className="text-[10px] text-white/40">
              {p.active ? (isAr ? "يمكنك الإلغاء في أي لحظة" : "You can cancel anytime") : isAr ? "تمت العملية" : "Operation finished"}
            </span>
            <div className="flex gap-1.5">
              {p.active ? (
                <button
                  type="button"
                  onClick={cancelImport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/20"
                >
                  <StopCircle className="h-3.5 w-3.5" />
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
              ) : (
                <>
                  {p.phase === "error" && (
                    <button
                      type="button"
                      onClick={() => setImportModalOpen(true)}
                      className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-black"
                      style={{ background: "var(--up-accent)" }}
                    >
                      {isAr ? "إعادة المحاولة" : "Retry"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setVisible(false)}
                    className="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] text-white/80 hover:bg-white/10"
                  >
                    {isAr ? "إغلاق" : "Close"}
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
