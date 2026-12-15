"use client";

/**
 * USE PLAYER — Settings Center
 * One organized home for every setting in the app: searchable sections,
 * live previews for every visual choice, an app-info page (hosting link,
 * real file statistics, technology stack) and the dangerous-settings zone.
 */
import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  Accessibility,
  Bot,
  Brush,
  Check,
  ClipboardCopy,
  Cpu,
  Database,
  Download,
  FileText,
  Film,
  Gauge,
  Globe,
  Info,
  Keyboard,
  Layers,
  ListMusic,
  MonitorPlay,
  Music2,
  Palette,
  Play,
  RefreshCw,
  Search,
  Server,
  Shield,
  Sparkles,
  SunMoon,
  Trash2,
  Upload,
  WifiOff,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useMediaStore } from "@/store/use-media-store";
import { usePrefs, type Density, type AnimationLevel, type ImportTarget } from "@/store/use-prefs";
import { COLOR_MIXES, THEMES, getMix, getTheme } from "@/lib/themes";
import { formatBytes } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { isOpfsSupported } from "@/lib/opfs-storage";
import { isFileSystemAccessSupported } from "@/lib/local-fs";
import { StorageBrowser } from "./storage-browser";

/* ------------------------------------------------------------------ atoms */

function Row({
  label,
  desc,
  children,
}: {
  label: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-1 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-white/90">{label}</p>
        {desc && <p className="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-white/45">{desc}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${on ? "border-transparent" : "border-white/15 bg-white/10"}`}
      style={on ? { background: "var(--up-accent)" } : undefined}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 600, damping: 34 }}
        className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow ${on ? "start-0.5" : "start-[22px]"}`}
      />
    </button>
  );
}

function Choice<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
            value === o.value ? "text-black shadow" : "text-white/60 hover:bg-white/10 hover:text-white"
          }`}
          style={value === o.value ? { background: "var(--up-accent)" } : undefined}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  suffix = "",
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  suffix?: string;
}) {
  return (
    <div className="flex w-52 items-center gap-2" dir="ltr">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-range h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15"
        style={{ accentColor: "var(--up-accent)" }}
      />
      <span className="w-12 shrink-0 text-end text-[11px] font-mono tabular-nums text-white/60">
        {value}
        {suffix}
      </span>
    </div>
  );
}

function SectionCard({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
      <h3 className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/60">
        <Icon className="h-4 w-4" style={{ color: "var(--up-accent)" }} />
        {title}
      </h3>
      <div className="divide-y divide-white/[0.05]">{children}</div>
    </section>
  );
}

/* --------------------------------------------------- live theme preview */

export function ThemePreviewCard({
  id,
  active,
  onSelect,
}: {
  id: string;
  active: boolean;
  onSelect: () => void;
}) {
  const theme = getTheme(id);
  const tk = theme.tokens;
  const isAr = useMediaStore((s) => s.playback.language) === "ar";
  const name = isAr ? theme.nameAr : theme.nameEn;
  const desc = isAr ? theme.descAr : theme.descEn;

  return (
    <motion.button
      type="button"
      onClick={onSelect}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.98 }}
      className={`group relative overflow-hidden rounded-2xl border p-3 text-start transition ${
        active ? "border-white/40" : "border-white/[0.09] hover:border-white/25"
      }`}
      style={{ background: tk.bg, boxShadow: active ? tk.glow : tk.shadow }}
    >
      {/* live mini player rendered with the theme's own tokens */}
      <div
        className="mb-2.5 overflow-hidden rounded-xl border p-2.5"
        style={{ background: tk.surface, borderColor: tk.border, fontFamily: tk.fontBody }}
      >
        <div className="mb-2 flex items-center gap-2">
          <div
            className="h-8 w-8 shrink-0 rounded-full"
            style={{
              background: `conic-gradient(from 210deg, ${tk.accent}, ${tk.accentAlt}, ${tk.bgDeep}, ${tk.accent})`,
              boxShadow: `0 0 0 2px ${tk.bgDeep} inset`,
            }}
          />
          <div className="min-w-0 flex-1">
            <div className="h-2 w-3/4 rounded-full" style={{ background: tk.text, opacity: 0.9 }} />
            <div className="mt-1.5 h-1.5 w-1/2 rounded-full" style={{ background: tk.muted }} />
          </div>
          <div className="flex h-6 w-6 items-center justify-center rounded-full" style={{ background: tk.accent }}>
            <Play className="h-2.5 w-2.5" style={{ color: tk.accentText }} fill="currentColor" />
          </div>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full" style={{ background: "rgba(128,128,128,0.28)" }}>
          <div className="h-full w-2/3 rounded-full" style={{ background: `linear-gradient(90deg, ${tk.accent}, ${tk.accentAlt})` }} />
        </div>
        <div className="mt-2 flex gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-4 flex-1 rounded" style={{ background: tk.surfaceAlt, border: `1px solid ${tk.border}` }} />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold" style={{ color: tk.text }}>
            {name}
          </p>
          <p className="line-clamp-2 text-[10px] leading-snug" style={{ color: tk.muted }}>
            {desc}
          </p>
        </div>
        {active && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-black" style={{ background: tk.accent }}>
            <Check className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
      <span
        className="absolute end-2 top-2 rounded-full px-1.5 py-0.5 text-[9px] font-bold"
        style={{ background: tk.accent, color: tk.accentText }}
      >
        {isAr ? theme.tagAr : theme.tagEn}
      </span>
    </motion.button>
  );
}

function MixPreviewCard({ id, active, onSelect }: { id: string; active: boolean; onSelect: () => void }) {
  const mix = getMix(id);
  const isAr = useMediaStore((s) => s.playback.language) === "ar";
  return (
    <motion.button
      type="button"
      onClick={onSelect}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.98 }}
      className={`overflow-hidden rounded-xl border p-2.5 text-start ${active ? "border-white/40" : "border-white/[0.09] hover:border-white/25"}`}
      style={{ background: "rgba(0,0,0,0.35)", boxShadow: active ? `0 0 0 2px ${mix.accent}55` : undefined }}
    >
      <div className="mb-2 h-9 w-full rounded-lg" style={{ background: mix.gradient }} />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-semibold text-white/85">{isAr ? mix.nameAr : mix.nameEn}</span>
        <div className="flex gap-1">
          {mix.swatch.slice(0, 3).map((c) => (
            <span key={c} className="h-3 w-3 rounded-full border border-white/20" style={{ background: c }} />
          ))}
        </div>
      </div>
    </motion.button>
  );
}

/* ------------------------------------------------------------- sections */

type SectionId =
  | "general"
  | "appearance"
  | "music"
  | "video"
  | "images"
  | "documents"
  | "ocr"
  | "ai"
  | "background"
  | "playlists"
  | "import"
  | "offline"
  | "performance"
  | "accessibility"
  | "privacy"
  | "diagnostics"
  | "danger"
  | "about";

const TECH_STACK = [
  { name: "Next.js", ver: "16.4.6", role: "App Router + API routes", url: "https://nextjs.org", license: "MIT" },
  { name: "React", ver: "19.2.6", role: "UI runtime", url: "https://react.dev", license: "MIT" },
  { name: "TypeScript", ver: "5.9.3", role: "Type safety", url: "https://www.typescriptlang.org", license: "Apache-2.0" },
  { name: "Tailwind CSS", ver: "4.1.17", role: "Styling system", url: "https://tailwindcss.com", license: "MIT" },
  { name: "Zustand", ver: "5.1.0", role: "State management", url: "https://zustand.docs.pmnd.rs", license: "MIT" },
  { name: "Framer Motion", ver: "15.0.2", role: "Animations & gestures", url: "https://motion.dev", license: "MIT" },
  { name: "PDF.js", ver: "6.5.438", role: "PDF rendering engine", url: "https://mozilla.github.io/pdf.js", license: "Apache-2.0" },
  { name: "Mammoth", ver: "1.13.1", role: "DOCX → HTML", url: "https://mammoth.js.org", license: "BSD-2-Clause" },
  { name: "SheetJS (xlsx)", ver: "0.18.5", role: "Spreadsheet reader", url: "https://sheetjs.com", license: "Apache-2.0" },
  { name: "highlight.js", ver: "11.12.0", role: "Source code highlighting", url: "https://highlightjs.org", license: "BSD-3-Clause" },
  { name: "marked", ver: "18.4.1", role: "Markdown renderer", url: "https://marked.js.org", license: "MIT" },
  { name: "DOMPurify", ver: "3.5.1", role: "HTML sanitizing", url: "https://github.com/cure53/DOMPurify", license: "MPL-2.0" },
  { name: "hls.js", ver: "1.7.5", role: "HLS / adaptive streaming", url: "https://github.com/video-dev/hls.js", license: "Apache-2.0" },
  { name: "wavesurfer.js", ver: "8.1.1", role: "Waveforms & trimming", url: "https://wavesurfer-js.org", license: "BSD-3-Clause" },
  { name: "Fuse.js", ver: "7.5.0", role: "Fuzzy search", url: "https://fusejs.io", license: "Apache-2.0" },
  { name: "lucide-react", ver: "1.89.0", role: "Icon set", url: "https://lucide.dev", license: "ISC" },
  { name: "Sonner", ver: "2.0.8", role: "Toasts", url: "https://sonner.emilkowal.ski", license: "MIT" },
  { name: "Drizzle ORM", ver: "0.45.2", role: "PostgreSQL access layer", url: "https://orm.drizzle.team", license: "Apache-2.0" },
  { name: "PostgreSQL (pg)", ver: "8.20.0", role: "Library & metadata store", url: "https://www.postgresql.org", license: "PostgreSQL" },
  { name: "Zod", ver: "4.6.7", role: "Input validation", url: "https://zod.dev", license: "MIT" },
  { name: "music-metadata", ver: "13.2.0", role: "Audio tag parsing", url: "https://github.com/Borewit/music-metadata", license: "MIT" },
  { name: "exifr", ver: "7.1.3", role: "EXIF metadata", url: "https://github.com/MikeKovarik/exifr", license: "MIT" },
  { name: "File System Access API", ver: "living standard", role: "Direct device file access", url: "https://wicg.github.io/file-system-access/", license: "W3C" },
  { name: "OPFS", ver: "living standard", role: "Native persistent file store", url: "https://w3c.github.io/file-system-api/", license: "W3C" },
  { name: "Media Session API", ver: "living standard", role: "Lock-screen controls", url: "https://w3c.github.io/mediaseession/", license: "W3C" },
];

export function SettingsCenter() {
  const prefs = usePrefs();
  const { playback, updatePlayback, media, playlists, folders } = useMediaStore();
  const isAr = playback.language === "ar";
  const [active, setActive] = useState<SectionId>("general");
  const [query, setQuery] = useState("");

  const stats = useMemo(() => {
    const by = { audio: 0, video: 0, image: 0, document: 0, other: 0 };
    let bytes = 0;
    for (const m of media) {
      by[m.category] = (by[m.category] ?? 0) + 1;
      bytes += m.sizeBytes || 0;
    }
    return { by, bytes };
  }, [media]);

  const sections: Array<{ id: SectionId; label: string; icon: LucideIcon; keywords: string[] }> = [
    { id: "general", label: isAr ? "عام" : "General", icon: Sparkles, keywords: ["عام", "language", "لغة", "density", "كثافة"] },
    { id: "appearance", label: isAr ? "المظهر والثيمات" : "Themes", icon: Palette, keywords: ["ثيم", "theme", "ألوان", "colors", "مظهر"] },
    { id: "music", label: isAr ? "الموسيقى" : "Music", icon: Music2, keywords: ["موسيقى", "صوت", "volume", "repeat"] },
    { id: "video", label: isAr ? "الفيديو والإيماءات" : "Video & gestures", icon: Film, keywords: ["فيديو", "إيماءات", "gestures", "seek"] },
    { id: "images", label: isAr ? "الصور والفلاتر" : "Images & filters", icon: Brush, keywords: ["صور", "فلاتر", "filters"] },
    { id: "documents", label: isAr ? "المستندات و PDF" : "Documents & PDF", icon: FileText, keywords: ["pdf", "مستندات", "zoom", "تكبير"] },
    { id: "ocr", label: "OCR", icon: Search, keywords: ["ocr", "نص", "استخراج"] },
    { id: "ai", label: isAr ? "المساعد الذكي" : "AI assistant", icon: Bot, keywords: ["ai", "مساعد", "ذكاء"] },
    { id: "background", label: isAr ? "التشغيل في الخلفية" : "Background play", icon: MonitorPlay, keywords: ["خلفية", "background", "media session"] },
    { id: "playlists", label: isAr ? "قوائم التشغيل" : "Playlists", icon: ListMusic, keywords: ["قوائم", "playlists"] },
    { id: "import", label: isAr ? "الاستيراد والتخزين" : "Import & storage", icon: Upload, keywords: ["استيراد", "import", "تخزين", "opfs"] },
    { id: "offline", label: isAr ? "العمل دون إنترنت" : "Offline (PWA)", icon: WifiOff, keywords: ["offline", "بلا إنترنت", "pwa"] },
    { id: "performance", label: isAr ? "الأداء والذاكرة" : "Performance", icon: Gauge, keywords: ["أداء", "performance", "ذاكرة"] },
    { id: "accessibility", label: isAr ? "اللغة والوصول" : "Language & a11y", icon: Accessibility, keywords: ["وصول", "accessibility", "حركة"] },
    { id: "privacy", label: isAr ? "الخصوصية والنسخ الاحتياطي" : "Privacy & backup", icon: Shield, keywords: ["خصوصية", "privacy", "نسخ"] },
    { id: "diagnostics", label: isAr ? "تشخيص الأخطاء" : "Diagnostics", icon: Cpu, keywords: ["أخطاء", "diagnostics", "خطأ"] },
    { id: "danger", label: isAr ? "الإعدادات الخطيرة" : "Danger zone", icon: Trash2, keywords: ["خطيرة", "danger", "حذف", "تخزين مخزن"] },
    { id: "about", label: isAr ? "حول التطبيق" : "About", icon: Info, keywords: ["حول", "about", " تقنيات", "technology"] },
  ];

  const visible = query.trim()
    ? sections.filter((s) =>
        `${s.label} ${s.keywords.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase())
      )
    : sections;

  const host = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";

  const renderSection = () => {
    switch (active) {
      /* ------------------------------------------------------------ general */
      case "general":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الهوية واللغة" : "Identity & language"} icon={Globe}>
              <Row label={isAr ? "اسم التطبيق" : "App name"} desc="USE PLAYER">
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-xs font-bold">USE PLAYER</span>
              </Row>
              <Row label={isAr ? "المطور" : "Developer"} desc="Joseph MR">
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-xs font-bold">Joseph MR</span>
              </Row>
              <Row label={isAr ? "لغة الواجهة" : "Interface language"} desc={isAr ? "يغيّر اتجاه الواجهة تلقائيًا" : "Switches direction automatically"}>
                <Choice
                  value={playback.language}
                  onChange={(v) => updatePlayback({ language: v }, true)}
                  options={[
                    { value: "ar", label: "العربية" },
                    { value: "en", label: "English" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "كثافة العرض" : "Display density"} desc={isAr ? "حجم المسافات بين العناصر" : "Spacing between elements"}>
                <Choice<Density>
                  value={prefs.density}
                  onChange={(v) => prefs.set("density", v)}
                  options={[
                    { value: "compact", label: isAr ? "مضغوط" : "Compact" },
                    { value: "cozy", label: isAr ? "متوسط" : "Cozy" },
                    { value: "comfortable", label: isAr ? "مريح" : "Comfort" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "مستوى الحركة" : "Motion level"} desc={isAr ? "تقليل الأنيميشن يحسّن الأداء ويقلل الإجهاد" : "Lower motion improves performance"}>
                <Choice<AnimationLevel>
                  value={prefs.animationLevel}
                  onChange={(v) => prefs.set("animationLevel", v)}
                  options={[
                    { value: "full", label: isAr ? "كاملة" : "Full" },
                    { value: "reduced", label: isAr ? "مخفّضة" : "Reduced" },
                    { value: "off", label: isAr ? "موقوفة" : "Off" },
                  ]}
                />
              </Row>
            </SectionCard>

            <SectionCard title={isAr ? "إحصاءات المكتبة" : "Library statistics"} icon={Database}>
              <div className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { k: isAr ? "صوتيات" : "Audio", v: stats.by.audio },
                  { k: isAr ? "فيديو" : "Video", v: stats.by.video },
                  { k: isAr ? "صور" : "Images", v: stats.by.image },
                  { k: isAr ? "مستندات" : "Docs", v: stats.by.document },
                  { k: isAr ? "قوائم" : "Playlists", v: playlists.length },
                  { k: isAr ? "مجلدات" : "Folders", v: folders.length },
                ].map((s) => (
                  <div key={s.k} className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center">
                    <p className="text-lg font-black tabular-nums" style={{ color: "var(--up-accent)" }}>{s.v}</p>
                    <p className="text-[10px] uppercase tracking-wide text-white/45">{s.k}</p>
                  </div>
                ))}
              </div>
              <Row label={isAr ? "إجمالي الحجم" : "Total size"} desc={`${media.length} ${isAr ? "ملف" : "files"}`}>
                <span className="text-sm font-bold tabular-nums">{formatBytes(stats.bytes)}</span>
              </Row>
            </SectionCard>
          </div>
        );

      /* -------------------------------------------------------- appearance */
      case "appearance":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الثيمات (معاينة حية قبل التطبيق)" : "Themes (live preview before applying)" } icon={SunMoon}>
              <div className="grid grid-cols-2 gap-3 py-3 md:grid-cols-3 xl:grid-cols-4">
                {THEMES.map((th) => (
                  <ThemePreviewCard
                    key={th.id}
                    id={th.id}
                    active={prefs.themeId === th.id}
                    onSelect={() => {
                      prefs.set("themeId", th.id);
                      toast.success(isAr ? `تم تطبيق ثيم ${th.nameAr}` : `Theme applied: ${th.nameEn}`);
                    }}
                  />
                ))}
              </div>
            </SectionCard>

            <SectionCard title={isAr ? "مجموعات الألوان" : "Colour mixes"} icon={Palette}>
              <div className="grid grid-cols-3 gap-2 py-3 sm:grid-cols-4 lg:grid-cols-6">
                {COLOR_MIXES.map((m) => (
                  <MixPreviewCard
                    key={m.id}
                    id={m.id}
                    active={prefs.mixId === m.id && !prefs.accentOverride}
                    onSelect={() => {
                      prefs.set("mixId", m.id);
                      prefs.set("accentOverride", null);
                    }}
                  />
                ))}
              </div>
              <Row label={isAr ? "لون مخصص" : "Custom accent"} desc={isAr ? "يطبق فوق أي ثيم ومجموعة ألوان" : "Applied over any theme and mix"}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={prefs.accentOverride ?? getMix(prefs.mixId).accent}
                    onChange={(e) => prefs.set("accentOverride", e.target.value)}
                    className="h-8 w-12 cursor-pointer rounded border border-white/15 bg-transparent"
                    aria-label="accent color"
                  />
                  <button
                    type="button"
                    onClick={() => prefs.set("accentOverride", null)}
                    className="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] hover:bg-white/10"
                  >
                    {isAr ? "إلغاء" : "Reset"}
                  </button>
                </div>
              </Row>
            </SectionCard>

            <SectionCard title={isAr ? "الخلفيات والمؤثرات" : "Backgrounds & effects"} icon={Layers}>
              <Row label={isAr ? "حبيبات الخلفية (Grain)" : "Surface grain"} desc={isAr ? "طبقة نسيج خفيفة تعطي عمقًا للثيمات" : "A subtle texture layer adds depth"}>
                <Toggle on={prefs.showGrain} onChange={(v) => prefs.set("showGrain", v)} label="grain" />
              </Row>
              <Row label={isAr ? "الخلفية المتحركة من الغلاف" : "Animated cover background"}>
                <Toggle on={prefs.coverBlurBackground} onChange={(v) => prefs.set("coverBlurBackground", v)} label="cover bg" />
              </Row>
              <Row label={isAr ? "الأسطوانة الدوارة" : "Spinning disc"} desc={isAr ? "دوران غلاف الأغنية أثناء التشغيل ويتوقف عند الإيقاف" : "Cover spins while playing"}>
                <Toggle on={prefs.spinningDisc} onChange={(v) => prefs.set("spinningDisc", v)} label="disc" />
              </Row>
              <Row label={isAr ? "المؤثرات الصوتية البصرية" : "Audio visualizer"} desc={isAr ? "موجات وأطياف تفاعلية مع الصوت" : "Reactive waves & spectrum"}>
                <Toggle on={prefs.showVisualizer} onChange={(v) => prefs.set("showVisualizer", v)} label="viz" />
              </Row>
            </SectionCard>
          </div>
        );

      /* ------------------------------------------------------------- music */
      case "music":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الصوت" : "Audio"} icon={Music2}>
              <Row label={isAr ? "مستوى الصوت الافتراضي" : "Default volume"}>
                <Slider value={Math.round(prefs.defaultVolume * 100)} min={0} max={100} suffix="%" onChange={(v) => prefs.set("defaultVolume", v / 100)} />
              </Row>
              <Row label={isAr ? "الصوت المكتوم" : "Muted"}>
                <Toggle on={playback.isMuted} onChange={(v) => updatePlayback({ isMuted: v }, true)} label="mute" />
              </Row>
              <Row label={isAr ? "وضع التكرار" : "Repeat mode"}>
                <Choice
                  value={playback.repeatMode}
                  onChange={(v) => updatePlayback({ repeatMode: v }, true)}
                  options={[
                    { value: "off", label: isAr ? "إيقاف" : "Off" },
                    { value: "all", label: isAr ? "الكل" : "All" },
                    { value: "one", label: isAr ? "واحد" : "One" },
                    { value: "ab", label: "A-B" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "التشغيل العشوائي" : "Shuffle"}>
                <Toggle on={playback.shuffle} onChange={(v) => updatePlayback({ shuffle: v }, true)} label="shuffle" />
              </Row>
              <Row label={isAr ? "سرعة التشغيل" : "Playback speed"} desc={`${playback.playbackRate.toFixed(2)}x`}>
                <Slider value={Math.round(playback.playbackRate * 100)} min={50} max={200} step={5} suffix="%" onChange={(v) => updatePlayback({ playbackRate: v / 100 }, true)} />
              </Row>
              <Row label={isAr ? "التلاشي بين المقاطع" : "Crossfade"} desc={`${playback.crossfadeSec}s`}>
                <Slider value={playback.crossfadeSec} min={0} max={12} suffix="s" onChange={(v) => updatePlayback({ crossfadeSec: v }, true)} />
              </Row>
            </SectionCard>
            <SectionCard title={isAr ? "المعادل الصوتي" : "Equalizer"} icon={Zap}>
              <Row label={isAr ? "تفعيل المعادل" : "Enable EQ"}>
                <Toggle on={playback.eqEnabled} onChange={(v) => updatePlayback({ eqEnabled: v }, true)} label="eq" />
              </Row>
              <Row label={isAr ? "تعزيز الجهير" : "Bass boost"}>
                <Slider value={playback.bassBoost} min={0} max={100} onChange={(v) => updatePlayback({ bassBoost: v }, true)} />
              </Row>
              <Row label={isAr ? "تعزيز الحاد" : "Treble boost"}>
                <Slider value={playback.trebleBoost} min={0} max={100} onChange={(v) => updatePlayback({ trebleBoost: v }, true)} />
              </Row>
            </SectionCard>
          </div>
        );

      /* ------------------------------------------------------------- video */
      case "video":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الإيماءات (تعمل داخل وخارج ملء الشاشة)" : "Gestures (work in and out of fullscreen)"} icon={Film}>
              <Row label={isAr ? "تفعيل الإيماءات" : "Enable gestures"}>
                <Toggle on={playback.gesturesEnabled} onChange={(v) => updatePlayback({ gesturesEnabled: v }, true)} label="gestures" />
              </Row>
              <Row label={isAr ? "ضغط مزدوج: تقديم/تأخير 10 ثوانٍ" : "Double tap: seek ±10s"}>
                <Toggle on={prefs.doubleTapSeek} onChange={(v) => prefs.set("doubleTapSeek", v)} label="dtap" />
              </Row>
              <Row label={isAr ? "سحب أفقي للتقديم الزمني" : "Horizontal drag to scrub"}>
                <Toggle on={prefs.swipeSeek} onChange={(v) => prefs.set("swipeSeek", v)} label="swipe seek" />
              </Row>
              <Row label={isAr ? "سحب رأسي يمينًا = الصوت" : "Right-edge vertical drag = volume"} desc={isAr ? "يؤثر على الفيديو فقط ولا يمس الموسيقى" : "Affects the video only, never the music"}>
                <Toggle on={prefs.volumeSwipe} onChange={(v) => prefs.set("volumeSwipe", v)} label="vol swipe" />
              </Row>
              <Row label={isAr ? "سحب رأسي يسارًا = السطوع" : "Left-edge vertical drag = brightness"}>
                <Toggle on={prefs.brightnessSwipe} onChange={(v) => prefs.set("brightnessSwipe", v)} label="bright swipe" />
              </Row>
              <Row label={isAr ? "سحب من المنتصف لإظهار/إخفاء الشريط" : "Center swipe toggles the controls bar"}>
                <Toggle on={prefs.controlsBarSwipe} onChange={(v) => prefs.set("controlsBarSwipe", v)} label="bar swipe" />
              </Row>
              <Row label={isAr ? "شريط الفيديوهات عند الاقتراب من النهاية" : "Up-next video strip near the end"}>
                <Toggle on={prefs.showEndVideoStrip} onChange={(v) => prefs.set("showEndVideoStrip", v)} label="upnext" />
              </Row>
            </SectionCard>
            <SectionCard title={isAr ? "العرض" : "Display"} icon={MonitorPlay}>
              <Row label={isAr ? "نسبة العرض" : "Aspect ratio"}>
                <Choice
                  value={playback.videoAspect}
                  onChange={(v) => updatePlayback({ videoAspect: v }, true)}
                  options={[
                    { value: "fit", label: isAr ? "ملاءمة" : "Fit" },
                    { value: "fill", label: isAr ? "ملء" : "Fill" },
                    { value: "stretch", label: isAr ? "تمديد" : "Stretch" },
                    { value: "16:9", label: "16:9" },
                    { value: "4:3", label: "4:3" },
                    { value: "21:9", label: "21:9" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "تدوير" : "Rotation"} desc={`${playback.videoRotation}°`}>
                <Slider value={playback.videoRotation} min={0} max={270} step={90} suffix="°" onChange={(v) => updatePlayback({ videoRotation: v }, true)} />
              </Row>
              <Row label={isAr ? "عكس المرآة" : "Mirror"}>
                <Toggle on={playback.videoMirror} onChange={(v) => updatePlayback({ videoMirror: v }, true)} label="mirror" />
              </Row>
            </SectionCard>
          </div>
        );

      case "images":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الصور والفلاتر" : "Images & filters"} icon={Brush}>
              <Row label={isAr ? "عرض الفلاتر كمعاينات حية" : "Live filter thumbnails"} desc={isAr ? "كل فلتر يُعرض كمعاينة حقيقية فوق اسمه" : "Every filter shows a real preview above its name"}>
                <Toggle on={true} onChange={() => toast.info(isAr ? "الفلاتر تعرض معاينات حية دائمًا" : "Filter previews are always live")} label="filters" />
              </Row>
              <Row label={isAr ? "جودة العرض الأصلية" : "Native quality"} desc={isAr ? "لا ضغط ولا تخفيض دقة إطلاقًا" : "No compression, no downscaling, ever"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">100%</span>
              </Row>
              <Row label={isAr ? "الشريط السفلي يعرض أدوات الصور" : "Dock shows image controls"} desc={isAr ? "عند فتح صورة تتحول أزرار الشريط السفلي لأدواتها" : "Opening an image swaps the dock to image tools"}>
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-semibold">{isAr ? "تلقائي" : "Automatic"}</span>
              </Row>
            </SectionCard>
          </div>
        );

      /* --------------------------------------------------------- documents */
      case "documents":
        return (
          <div className="space-y-4">
            <SectionCard title="PDF" icon={FileText}>
              <Row label={isAr ? "طبقة النص القابلة للتحديد" : "Selectable text layer"} desc={isAr ? "تحافظ على هندسة المستند وتجعل النص قابلًا للتحديد والنسخ والبحث" : "Keeps document geometry and makes text selectable, copyable and searchable"}>
                <Toggle on={prefs.pdfTextLayer} onChange={(v) => prefs.set("pdfTextLayer", v)} label="textlayer" />
              </Row>
              <Row label={isAr ? "وضع القراءة الليلي افتراضيًا" : "Night reading by default"}>
                <Toggle on={prefs.pdfNightByDefault} onChange={(v) => prefs.set("pdfNightByDefault", v)} label="night" />
              </Row>
              <Row label={isAr ? "التمرير المستمر بين الصفحات" : "Continuous page scrolling"}>
                <Toggle on={prefs.pdfScrollContinuous} onChange={(v) => prefs.set("pdfScrollContinuous", v)} label="continuous" />
              </Row>
              <Row label={isAr ? "دقة الرسم" : "Render resolution"} desc={isAr ? "تعتمد على دقة الشاشة لضمان حدة النص" : "Device-pixel-ratio aware for crisp text"}>
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-bold">DPR ×2</span>
              </Row>
            </SectionCard>
            <SectionCard title={isAr ? "OCR (استخراج النص من الصور والمستندات الممسوحة)" : "OCR (text from images & scans)"} icon={Search}>
              <Row label={isAr ? "تفعيل OCR" : "Enable OCR"}>
                <Toggle on={prefs.ocrEnabled} onChange={(v) => prefs.set("ocrEnabled", v)} label="ocr" />
              </Row>
              <Row label={isAr ? "لغات التعرف" : "Recognition languages"}>
                <Choice
                  value={prefs.ocrLang}
                  onChange={(v) => prefs.set("ocrLang", v)}
                  options={[
                    { value: "ara+eng", label: isAr ? "عربي + إنجليزي" : "Arabic + English" },
                    { value: "ara", label: isAr ? "عربي" : "Arabic" },
                    { value: "eng", label: "English" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "معالجة محلية بالكامل" : "Fully local processing"} desc={isAr ? "لا يُرفع أي مستند أو صورة إلى الإنترنت" : "No document or image ever leaves the device"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">{isAr ? "محلي" : "Local"}</span>
              </Row>
            </SectionCard>
          </div>
        );

      /* ------------------------------------------------------------------ ai */
      case "ai":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "سلوك المساعد" : "Assistant behaviour"} icon={Bot}>
              <Row label={isAr ? "وضع Thinking (تحليل عميق)" : "Thinking mode (deep analysis)"} desc={isAr ? "يقسّم الأوامر المركبة ويراجع السياق ويوثق خطوات التنفيذ" : "Decomposes compound orders, reviews context and reports each step"}>
                <Toggle on={prefs.aiThinking} onChange={(v) => prefs.set("aiThinking", v)} label="thinking" />
              </Row>
              <Row label={isAr ? "تنفيذ الأوامر البسيطة تلقائيًا" : "Auto-execute simple commands"} desc={isAr ? "العمليات الحساسة تبقى بطلب تأكيد دائمًا" : "Sensitive operations always ask for confirmation"}>
                <Toggle on={prefs.aiAutoExecute} onChange={(v) => prefs.set("aiAutoExecute", v)} label="auto" />
              </Row>
              <Row label={isAr ? "إظهار درجة الثقة والمطابقة" : "Show confidence & match"}>
                <Toggle on={prefs.aiShowConfidence} onChange={(v) => prefs.set("aiShowConfidence", v)} label="conf" />
              </Row>
              <Row label={isAr ? "قواعد الفهم متاحة دون إنترنت" : "Understanding rules available offline"} desc={isAr ? "محرك الفهم المحلي يعمل دائمًا حتى بدون خادم" : "The local understanding engine always runs, even without a server"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">{isAr ? "دائماً" : "Always"}</span>
              </Row>
            </SectionCard>
          </div>
        );

      /* --------------------------------------------------------- background */
      case "background":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "التشغيل في الخلفية" : "Background playback"} icon={MonitorPlay}>
              <Row label={isAr ? "استمرار الصوت عند تصغير النافذة" : "Keep audio when the tab is hidden"}>
                <Toggle on={prefs.backgroundPlayback} onChange={(v) => prefs.set("backgroundPlayback", v)} label="bgplay" />
              </Row>
              <Row label={isAr ? "أزرار شاشة القفل والإشعارات" : "Lock screen & notification controls"} desc={isAr ? "Media Session API: الغلاف والاسم وأزرار التحكم" : "Media Session API: artwork, title and transport controls"}>
                <Toggle on={prefs.mediaSessionControls} onChange={(v) => prefs.set("mediaSessionControls", v)} label="ms" />
              </Row>
              <Row label={isAr ? "استعادة آخر موضع تشغيل" : "Resume last position"}>
                <Toggle on={prefs.resumeOnLaunch} onChange={(v) => prefs.set("resumeOnLaunch", v)} label="resume" />
              </Row>
              <Row label={isAr ? "منع إطفاء الشاشة (Wake Lock)" : "Keep screen awake (Wake Lock)"}>
                <Toggle on={prefs.wakeLock} onChange={(v) => prefs.set("wakeLock", v)} label="wake" />
              </Row>
            </SectionCard>
          </div>
        );

      case "playlists":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "قوائم التشغيل" : "Playlists"} icon={ListMusic}>
              <Row label={isAr ? "عدد القوائم" : "Playlists"}>
                <span className="text-sm font-bold tabular-nums">{playlists.length}</span>
              </Row>
              <Row label={isAr ? "الفرز الافتراضي" : "Default sort"}>
                <Choice
                  value={prefs.defaultSort}
                  onChange={(v) => prefs.set("defaultSort", v)}
                  options={[
                    { value: "recent", label: isAr ? "الأحدث" : "Recent" },
                    { value: "title", label: isAr ? "الاسم" : "Title" },
                    { value: "artist", label: isAr ? "الفنان" : "Artist" },
                    { value: "size", label: isAr ? "الحجم" : "Size" },
                    { value: "duration", label: isAr ? "المدة" : "Duration" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "ترتيب السحب والإفلات" : "Drag & drop reordering"} desc={isAr ? "يعمل بالماوس واللمس" : "Works with mouse and touch"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">{isAr ? "مفعّل" : "On"}</span>
              </Row>
            </SectionCard>
          </div>
        );

      /* ------------------------------------------------------------- import */
      case "import":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "وجهة الاستيراد الافتراضية" : "Default import destination"} icon={Upload}>
              <div className="grid gap-2 py-3 sm:grid-cols-3">
                {[
                  { id: "vault", title: isAr ? "خزنة التطبيق" : "App vault", desc: isAr ? "نسخة داخل قاعدة بيانات وملفات الخادم — تتحمل آلاف الملفات" : "Server-side copy — handles thousands of files" },
                  { id: "opfs", title: isAr ? "تخزين المتصفح الدائم (OPFS)" : "Native persistent (OPFS)", desc: isAr ? "ملفاتك داخل المتصفح نفسه — لا تحتاج إنترنت" : "Files live inside the browser — no server needed" },
                  { id: "stream", title: isAr ? "بدون نسخ (بث)" : "Stream (no copy)", desc: isAr ? "الملف يُشغَّل من مكانه دون استيراد" : "Played in place, nothing is copied" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => prefs.set("defaultImportTarget", (m.id === "opfs" ? "opfs" : "vault") as ImportTarget)}
                    className={`rounded-xl border p-3 text-start transition ${
                      prefs.defaultImportTarget === m.id ? "border-white/40 bg-white/[0.08]" : "border-white/[0.09] bg-black/25 hover:border-white/20"
                    }`}
                  >
                    <p className="text-xs font-bold text-white">{m.title}</p>
                    <p className="mt-1 text-[10.5px] leading-snug text-white/50">{m.desc}</p>
                  </button>
                ))}
              </div>
              <Row label={isAr ? "التوازي أثناء النقل" : "Transfer parallelism"} desc={isAr ? "عدد الملفات المعالجة في نفس اللحظة — يسرّع الاستيراد دون إجهاد الذاكرة" : "Files processed at once — faster imports without stressing memory"}>
                <Slider value={prefs.importConcurrency} min={1} max={12} onChange={(v) => prefs.set("importConcurrency", v)} />
              </Row>
              <Row label={isAr ? "التحقق من السلامة (Checksum)" : "Verify integrity (checksum)"} desc={isAr ? "يخدم ميزة اكتشاف الملفات المكررة" : "Powers duplicate detection"}>
                <Toggle on={prefs.verifyChecksums} onChange={(v) => prefs.set("verifyChecksums", v)} label="checksum" />
              </Row>
              <Row label={isAr ? "شريط تقدم حقيقي" : "Real progress window"} desc={isAr ? "نسبة فعلية من البايتات المنقولة + السرعة + الوقت المتبقي + أسماء الملفات + إلغاء" : "Byte-accurate percentage + speed + ETA + file names + cancel"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">{isAr ? "مفعّل" : "On"}</span>
              </Row>
            </SectionCard>
            <SectionCard title={isAr ? "قدرات البيئة الحالية" : "Current environment capabilities"} icon={Server}>
              <Row label="OPFS">{isOpfsSupported() ? <span className="text-emerald-300">✔</span> : <span className="text-red-300">✘</span>}</Row>
              <Row label="File System Access API">{isFileSystemAccessSupported() ? <span className="text-emerald-300">✔</span> : <span className="text-red-300">✘</span>}</Row>
              <Row label="Persistent Storage">
                <span className="text-xs text-white/60">{typeof navigator !== "undefined" && typeof navigator.storage?.persisted === "function" ? "available" : "n/a"}</span>
              </Row>
            </SectionCard>
          </div>
        );

      /* ------------------------------------------------------------- offline */
      case "offline":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "العمل دون إنترنت" : "Offline first"} icon={WifiOff}>
              <Row label={isAr ? "جاهزية التطبيق للعمل دون إنترنت" : "Offline readiness"} desc={isAr ? "المكتبة والإعدادات والثيمات وقوائم التشغيل محفوظة محليًا" : "Library, settings, themes and playlists are stored locally"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                  {isAr ? "محلي دائماً" : "Always local"}
                </span>
              </Row>
              <Row label={isAr ? "تثبيت التطبيق من الموقع" : "Install from site"} desc={isAr ? "استخدم زر التثبيت في المتصفح أو زر التثبيت داخل التطبيق" : "Use the browser install prompt or the in-app install button"}>
                <button
                  type="button"
                  onClick={() => {
                    const ev = window as unknown as { __upInstallPrompt?: BeforeInstallPromptEvent };
                    if (ev.__upInstallPrompt) void ev.__upInstallPrompt.prompt();
                    else toast.info(isAr ? "التثبيت متاح من قائمة المتصفح" : "Install from the browser menu");
                  }}
                  className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-black"
                  style={{ background: "var(--up-accent)" }}
                >
                  {isAr ? "تثبيت" : "Install"}
                </button>
              </Row>
              <Row label={isAr ? "حالة الاتصال" : "Connectivity"}>
                <span className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${typeof navigator !== "undefined" && navigator.onLine ? "bg-emerald-500/15 text-emerald-200" : "bg-amber-500/15 text-amber-200"}`}>
                  {typeof navigator !== "undefined" && navigator.onLine ? (isAr ? "متصل" : "Online") : (isAr ? "غير متصل" : "Offline")}
                </span>
              </Row>
              <Row label={isAr ? "النسخة المحلية المستقلة" : "Standalone local build"} desc="USE PLAYER.html">
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-bold">USE PLAYER.html</span>
              </Row>
            </SectionCard>
          </div>
        );

      case "performance":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الأداء واستهلاك الذاكرة" : "Performance & memory"} icon={Gauge}>
              <Row label={isAr ? "المعالجة التدريجية للملفات الكبيرة" : "Incremental processing for large files"} desc={isAr ? "قراءة على دفعات بدل تحميل الملف كاملًا في الذاكرة" : "Chunked reads instead of loading whole files into memory"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">{isAr ? "مفعّل" : "On"}</span>
              </Row>
              <Row label={isAr ? "تحرير Blob URLs فور انتهاء الحاجة" : "Revoke object URLs when done"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">{isAr ? "مفعّل" : "On"}</span>
              </Row>
              <Row label={isAr ? "الذاكرة المستخدمة تقريبًا" : "Approximate JS heap"} desc={typeof performance !== "undefined" && (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory ? formatBytes((performance as Performance & { memory?: { usedJSHeapSize: number } }).memory!.usedJSHeapSize) : isAr ? "غير متاح في هذا المتصفح" : "Not exposed by this browser"}>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] hover:bg-white/10"
                >
                  <RefreshCw className="h-3 w-3" /> {isAr ? "تحديث" : "Refresh"}
                </button>
              </Row>
            </SectionCard>
          </div>
        );

      case "accessibility":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "اللغة والاتجاه" : "Language & direction"} icon={Globe}>
              <Row label={isAr ? "العربية (RTL)" : "Arabic (RTL)"}>
                <Toggle on={playback.language === "ar"} onChange={(v) => updatePlayback({ language: v ? "ar" : "en" }, true)} label="rtl" />
              </Row>
              <Row label={isAr ? "تقليل الحركة" : "Reduce motion"} desc={isAr ? "يحترم إعداد نظامك أيضًا تلقائيًا" : "Also honours your OS setting automatically"}>
                <Choice<AnimationLevel>
                  value={prefs.animationLevel}
                  onChange={(v) => prefs.set("animationLevel", v)}
                  options={[
                    { value: "full", label: isAr ? "عادي" : "Normal" },
                    { value: "reduced", label: isAr ? "مخفّض" : "Reduced" },
                    { value: "off", label: isAr ? "موقوف" : "Off" },
                  ]}
                />
              </Row>
              <Row label={isAr ? "التنقل بلوحة المفاتيح" : "Keyboard navigation"} desc="Ctrl+K · Space · ← → · Esc">
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-bold">✔</span>
              </Row>
              <Row label={isAr ? "حلقات تركيز واضحة" : "Visible focus rings"}>
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-bold">✔</span>
              </Row>
            </SectionCard>
          </div>
        );

      case "privacy":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "الخصوصية" : "Privacy"} icon={Shield}>
              <Row label={isAr ? "لا يغادر ملفاتك جهازك" : "Your files never leave the device"} desc={isAr ? "كل المعالجة (OCR، الفلاتر، الفهم اللغوي) محلية" : "All processing (OCR, filters, language understanding) is local"}>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">100%</span>
              </Row>
              <Row label={isAr ? "سجل الأخطاء بدون محتوى ملفات" : "Error log without file contents"}>
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-bold">{prefs.errorLog.length}</span>
              </Row>
            </SectionCard>
            <SectionCard title={isAr ? "النسخ الاحتياطي والاستعادة" : "Backup & restore"} icon={Download}>
              <Row label={isAr ? "تصدير بيانات التطبيق" : "Export app data"} desc={isAr ? "المجلدات وقوائم التشغيل والإعدادات كملف JSON" : "Folders, playlists and settings as one JSON file"}>
                <button
                  type="button"
                  onClick={() => {
                    const payload = {
                      app: "USE PLAYER",
                      version: "1.0.0",
                      exportedAt: new Date().toISOString(),
                      settings: usePrefs.getState(),
                      playlists,
                      folders,
                      media: media.map((m) => ({ id: m.id, title: m.title, artist: m.artist, album: m.album, category: m.category })),
                    };
                    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(blob);
                    a.download = `use-player-backup-${Date.now()}.json`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
                    toast.success(isAr ? "تم تصدير النسخة الاحتياطية" : "Backup exported");
                  }}
                  className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-black"
                  style={{ background: "var(--up-accent)" }}
                >
                  {isAr ? "تصدير" : "Export"}
                </button>
              </Row>
            </SectionCard>
          </div>
        );

      case "diagnostics":
        return (
          <div className="space-y-4">
            <SectionCard title={isAr ? "تشخيص الأخطاء" : "Diagnostics"} icon={Cpu}>
              <Row label={isAr ? "سجل الأخطاء" : "Error log"} desc={isAr ? "كل خطأ يأخذ رقمًا واضحًا مثل 104203 مع رقم مرجعي للحادثة" : "Every failure gets a clear code like 104203 plus an incident reference"}>
                <span className="rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-bold tabular-nums">{prefs.errorLog.length}</span>
              </Row>
              <Row label={isAr ? "نسخ آخر رقم خطأ" : "Copy last error code"}>
                <button
                  type="button"
                  onClick={() => {
                    const last = prefs.errorLog[0];
                    if (!last) return toast.info(isAr ? "لا توجد أخطاء" : "No errors recorded");
                    void navigator.clipboard?.writeText(`${last.code} (${last.ref})`);
                    toast.success(isAr ? "تم نسخ الرقم" : "Copied");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] hover:bg-white/10"
                >
                  <ClipboardCopy className="h-3 w-3" /> {isAr ? "نسخ" : "Copy"}
                </button>
              </Row>
              <Row label={isAr ? "شرح الخطأ بالمساعد" : "Explain with the assistant"} desc={isAr ? "يرسل الرقم وسجل التشخيص للمساعد ليشرح ما حدث ولماذا" : "Sends the code and diagnostics to the assistant"}>
                <button
                  type="button"
                  onClick={() => {
                    const last = prefs.errorLog[0];
                    useMediaStore.getState().setActiveTab("ai");
                    setTimeout(() => {
                      void useMediaStore.getState().sendAiMessage(
                        last
                          ? isAr
                            ? `اشرح الخطأ ${last.code} بالتفصيل`
                            : `Explain error ${last.code} in detail`
                          : isAr
                          ? "اشرح حالات الأخطاء في التطبيق"
                          : "Explain the app error codes"
                      );
                    }, 350);
                  }}
                  className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-black"
                  style={{ background: "var(--up-accent)" }}
                >
                  {isAr ? "اشرح الخطأ" : "Explain"}
                </button>
              </Row>
            </SectionCard>
          </div>
        );

      case "danger":
        return <StorageBrowser />;

      /* -------------------------------------------------------------- about */
      case "about":
        return (
          <div className="space-y-4">
            <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-white/[0.06] to-transparent p-6">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl text-black shadow-xl" style={{ background: "var(--up-gradient)" }}>
                  <Play className="h-8 w-8" fill="currentColor" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-2xl font-black tracking-tight">USE PLAYER</h2>
                  <p className="text-sm text-white/60">{isAr ? "المطوّر" : "Developed by"} <span className="font-bold text-white">Joseph MR</span></p>
                  <p className="mt-1 text-[11px] text-white/40">v1.0.0 · {isAr ? "مشغّل وسائط متكامل يعمل محليًا" : "Complete local-first media player"}</p>
                </div>
              </div>

              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/45">
                    <Server className="h-3.5 w-3.5" /> {isAr ? "رابط التطبيق الحالي" : "Current app URL"}
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={host}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full truncate rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-[11px] text-white/80"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(host);
                        toast.success(isAr ? "تم نسخ الرابط" : "Link copied");
                      }}
                      className="shrink-0 rounded-lg border border-white/12 bg-white/5 p-2 hover:bg-white/10"
                      aria-label="copy"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/45">
                    <Database className="h-3.5 w-3.5" /> {isAr ? "إحصاء الملفات" : "File statistics"}
                  </p>
                  <ul className="space-y-0.5 text-[11.5px] text-white/70">
                    <li className="flex justify-between"><span>{isAr ? "صوتيات" : "Audio"}</span><b className="tabular-nums">{stats.by.audio}</b></li>
                    <li className="flex justify-between"><span>{isAr ? "فيديو" : "Video"}</span><b className="tabular-nums">{stats.by.video}</b></li>
                    <li className="flex justify-between"><span>{isAr ? "صور" : "Images"}</span><b className="tabular-nums">{stats.by.image}</b></li>
                    <li className="flex justify-between"><span>{isAr ? "مستندات" : "Documents"}</span><b className="tabular-nums">{stats.by.document}</b></li>
                    <li className="flex justify-between border-t border-white/[0.07] pt-0.5"><span>{isAr ? "الحجم" : "Size"}</span><b>{formatBytes(stats.bytes)}</b></li>
                  </ul>
                </div>
              </div>
            </section>

            <SectionCard title={isAr ? "التقنيات المستخدمة فعليًا" : "Technologies actually used"} icon={Layers}>
              <div className="grid gap-2 py-3 sm:grid-cols-2 lg:grid-cols-3">
                {TECH_STACK.map((tech) => (
                  <a
                    key={tech.name}
                    href={tech.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="group rounded-xl border border-white/[0.07] bg-black/25 p-3 transition hover:border-white/25 hover:bg-white/[0.06]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[13px] font-bold text-white group-hover:text-white">{tech.name}</p>
                      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] text-white/60">{tech.ver}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-white/55">{tech.role}</p>
                    <p className="mt-1 text-[10px] text-white/35">{tech.license}</p>
                  </a>
                ))}
              </div>
            </SectionCard>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-white">
            <Sparkles className="h-5 w-5" style={{ color: "var(--up-accent)" }} />
            {isAr ? "مركز الإعدادات" : "Settings center"}
          </h1>
          <p className="mt-1 text-xs text-white/50">
            {isAr
              ? "كل إعدادات التطبيق منظمة في مكان واحد — ابحث، عاين، طبّق."
              : "Every app setting in one organized place — search, preview, apply."}
          </p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isAr ? "ابحث في الإعدادات..." : "Search settings..."}
            className="w-full rounded-full border border-white/12 bg-white/[0.05] py-2 ps-9 pe-3 text-xs text-white placeholder:text-white/40 focus:border-white/30 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        {/* Section rail */}
        <nav className="flex gap-1.5 overflow-x-auto pb-1 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:flex-col lg:overflow-y-auto lg:pb-0 scrollbar-thin">
          {visible.map((s) => {
            const Icon = s.icon;
            const isActive = active === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActive(s.id)}
                className={`relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                  isActive ? "text-white" : "text-white/55 hover:bg-white/[0.05] hover:text-white/90"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="settings-active"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl border border-white/15 bg-white/[0.1]"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" style={isActive ? { color: "var(--up-accent)" } : undefined} />
                <span className="relative z-10 whitespace-nowrap">{s.label}</span>
                {s.id === "danger" && (
                  <span className="relative z-10 ms-auto h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
                )}
              </button>
            );
          })}
          {visible.length === 0 && (
            <p className="px-3 py-4 text-xs text-white/45">{isAr ? "لا نتائج مطابقة." : "No matching settings."}</p>
          )}
        </nav>

        {/* Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="min-w-0"
          >
            {renderSection()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
