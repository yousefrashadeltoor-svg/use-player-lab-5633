/**
 * USE PLAYER — Theme & Color System
 * ---------------------------------------------------------------------------
 * Every theme is a *real* design system: tokens, geometry, motion and a
 * structural signature. Themes are applied as CSS custom properties on
 * <html data-theme="..."> and mapped over the app surfaces in globals.css,
 * so the whole UI (player, cards, folders, modals, drawers) restyles at once.
 *
 * The default theme `obsidian` reproduces the original USE PLAYER design
 * exactly — adding themes never replaces it.
 */

export interface ThemeTokens {
  bg: string;
  bgDeep: string;
  surface: string;
  surfaceAlt: string;
  panel: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentAlt: string;
  accentText: string;
  danger: string;
  success: string;
  radiusSm: string;
  radius: string;
  radiusLg: string;
  borderW: string;
  shadow: string;
  glow: string;
  fontBody: string;
  fontDisplay: string;
  letterSpacing: string;
  /** Structural signature (used by components for theme-specific shapes) */
  headerStyle: "glass" | "solid" | "metal" | "paper";
  cardStyle: "flat" | "raised" | "outline" | "gradient" | "inset";
  playerStyle: "bar" | "console" | "turntable" | "rack";
  surfaceNoise: number; // 0..1 grain overlay opacity
  blur: number; // backdrop blur px
}

export interface ThemeDef {
  id: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  /** Short tag shown on the preview card */
  tagAr: string;
  tagEn: string;
  tokens: ThemeTokens;
}

const body = "Segoe UI, system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
const display = "'Segoe UI', system-ui, -apple-system, 'Trebuchet MS', sans-serif";

export const THEMES: ThemeDef[] = [
  {
    id: "obsidian",
    nameAr: "أوبسيديان (الأساسي)",
    nameEn: "Obsidian (Default)",
    descAr: "التصميم الأصلي للتطبيق: أسود فحمي، لمسات سماوية، زجاج خفيف ووضوح كامل.",
    descEn: "The original USE PLAYER design: charcoal black, sky accents, light glass.",
    tagAr: "الأصلي",
    tagEn: "Original",
    tokens: {
      bg: "#141414",
      bgDeep: "#0d0d0d",
      surface: "#17171a",
      surfaceAlt: "#1d1d21",
      panel: "#1a1a1a",
      text: "#f5f5f5",
      muted: "rgba(255,255,255,0.55)",
      border: "rgba(255,255,255,0.09)",
      accent: "#38bdf8",
      accentAlt: "#818cf8",
      accentText: "#041018",
      danger: "#f87171",
      success: "#34d399",
      radiusSm: "8px",
      radius: "12px",
      radiusLg: "18px",
      borderW: "1px",
      shadow: "0 18px 50px rgba(0,0,0,0.55)",
      glow: "0 0 0 1px rgba(56,189,248,0.25), 0 8px 30px rgba(56,189,248,0.18)",
      fontBody: body,
      fontDisplay: display,
      letterSpacing: "0px",
      headerStyle: "glass",
      cardStyle: "flat",
      playerStyle: "bar",
      surfaceNoise: 0.02,
      blur: 18,
    },
  },
  {
    id: "aurora",
    nameAr: "أورورا",
    nameEn: "Aurora",
    descAr: "خلفيات متدرجة هادئة مستوحاة من الشفق القطبي مع توهجات ناعمة.",
    descEn: "Soft aurora gradients with gentle glows and deep indigo depths.",
    tagAr: "متدرج",
    tagEn: "Gradient",
    tokens: {
      bg: "#0b1020",
      bgDeep: "#070a15",
      surface: "#111834",
      surfaceAlt: "#16204a",
      panel: "#131b3b",
      text: "#eef2ff",
      muted: "rgba(226,232,240,0.62)",
      border: "rgba(148,163,255,0.16)",
      accent: "#7dd3fc",
      accentAlt: "#c084fc",
      accentText: "#06121f",
      danger: "#fb7185",
      success: "#4ade80",
      radiusSm: "10px",
      radius: "16px",
      radiusLg: "24px",
      borderW: "1px",
      shadow: "0 22px 60px rgba(2,6,23,0.7)",
      glow: "0 0 0 1px rgba(125,211,252,0.3), 0 10px 40px rgba(129,140,248,0.35)",
      fontBody: body,
      fontDisplay: display,
      letterSpacing: "0.2px",
      headerStyle: "glass",
      cardStyle: "gradient",
      playerStyle: "bar",
      surfaceNoise: 0.03,
      blur: 22,
    },
  },
  {
    id: "glass",
    nameAr: "زجاجي",
    nameEn: "Glass",
    descAr: "طبقات زجاجية ضبابية فوق خلفية ملوّنة، حواف ناعمة وانعكاسات.",
    descEn: "Frosted glass layers over a coloured backdrop, soft edges, reflections.",
    tagAr: "شفاف",
    tagEn: "Frosted",
    tokens: {
      bg: "#10141f",
      bgDeep: "#0a0d15",
      surface: "rgba(255,255,255,0.07)",
      surfaceAlt: "rgba(255,255,255,0.11)",
      panel: "rgba(255,255,255,0.06)",
      text: "#f8fafc",
      muted: "rgba(248,250,252,0.66)",
      border: "rgba(255,255,255,0.18)",
      accent: "#67e8f9",
      accentAlt: "#a78bfa",
      accentText: "#06222b",
      danger: "#fca5a5",
      success: "#6ee7b7",
      radiusSm: "12px",
      radius: "20px",
      radiusLg: "28px",
      borderW: "1px",
      shadow: "0 24px 60px rgba(0,0,0,0.45)",
      glow: "0 0 0 1px rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.22)",
      fontBody: body,
      fontDisplay: display,
      letterSpacing: "0.2px",
      headerStyle: "glass",
      cardStyle: "raised",
      playerStyle: "bar",
      surfaceNoise: 0.05,
      blur: 28,
    },
  },
  {
    id: "studio",
    nameAr: "استوديو (راك)",
    nameEn: "Studio Rack",
    descAr: "مظهر وحدة استوديو احترافية: معدن داكن، براغي، إضاءة أمبر ومؤشرات.",
    descEn: "Pro-audio rack unit: dark metal, screws, amber LEDs and meters.",
    tagAr: "احترافي",
    tagEn: "Pro",
    tokens: {
      bg: "#171614",
      bgDeep: "#0e0d0c",
      surface: "#23211d",
      surfaceAlt: "#2b2823",
      panel: "#201e1a",
      text: "#f4f1ea",
      muted: "rgba(244,241,234,0.6)",
      border: "rgba(255,226,170,0.16)",
      accent: "#f59e0b",
      accentAlt: "#facc15",
      accentText: "#1b1204",
      danger: "#ef4444",
      success: "#22c55e",
      radiusSm: "4px",
      radius: "8px",
      radiusLg: "12px",
      borderW: "2px",
      shadow: "0 20px 40px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.06)",
      glow: "0 0 18px rgba(245,158,11,0.35)",
      fontBody: "'IBM Plex Sans', " + body,
      fontDisplay: "'IBM Plex Sans', " + display,
      letterSpacing: "0.4px",
      headerStyle: "metal",
      cardStyle: "inset",
      playerStyle: "rack",
      surfaceNoise: 0.07,
      blur: 8,
    },
  },
  {
    id: "vinyl",
    nameAr: "فينيل (أسطوانة)",
    nameEn: "Vinyl",
    descAr: "روح الأسطوانات: بني دافئ، ورق قديم، ودوّامة أسطوانة دوّارة.",
    descEn: "Record-shop warmth: aged paper, walnut brown, spinning disc.",
    tagAr: "كلاسيكي",
    tagEn: "Classic",
    tokens: {
      bg: "#1a1410",
      bgDeep: "#120e0b",
      surface: "#241b15",
      surfaceAlt: "#2e231b",
      panel: "#251d16",
      text: "#f6ece1",
      muted: "rgba(246,236,225,0.62)",
      border: "rgba(255,214,170,0.15)",
      accent: "#eab308",
      accentAlt: "#fb923c",
      accentText: "#221703",
      danger: "#ef4444",
      success: "#84cc16",
      radiusSm: "6px",
      radius: "14px",
      radiusLg: "22px",
      borderW: "1px",
      shadow: "0 20px 46px rgba(0,0,0,0.6)",
      glow: "0 0 0 1px rgba(234,179,8,0.28), 0 10px 30px rgba(234,179,8,0.16)",
      fontBody: "'Georgia', 'Times New Roman', serif",
      fontDisplay: "'Georgia', 'Times New Roman', serif",
      letterSpacing: "0.1px",
      headerStyle: "solid",
      cardStyle: "raised",
      playerStyle: "turntable",
      surfaceNoise: 0.06,
      blur: 10,
    },
  },
  {
    id: "neon",
    nameAr: "نيون سايبر",
    nameEn: "Neon Cyber",
    descAr: "أسود عميق مع خطوط نيون سماوية/بنكية وتوهج كهربائي.",
    descEn: "Near-black with cyan/magenta neon rails and electric bloom.",
    tagAr: "مستقبلية",
    tagEn: "Future",
    tokens: {
      bg: "#05060a",
      bgDeep: "#020306",
      surface: "#0b0e16",
      surfaceAlt: "#111624",
      panel: "#0a0d15",
      text: "#e6f7ff",
      muted: "rgba(230,247,255,0.6)",
      border: "rgba(0,229,255,0.22)",
      accent: "#00e5ff",
      accentAlt: "#ff2fd6",
      accentText: "#001417",
      danger: "#ff4d6d",
      success: "#39ff88",
      radiusSm: "2px",
      radius: "6px",
      radiusLg: "10px",
      borderW: "1px",
      shadow: "0 0 0 1px rgba(0,229,255,0.12), 0 18px 50px rgba(0,0,0,0.8)",
      glow: "0 0 22px rgba(0,229,255,0.45)",
      fontBody: "'JetBrains Mono', 'SFMono-Regular', Consolas, " + body,
      fontDisplay: "'JetBrains Mono', 'SFMono-Regular', Consolas, " + display,
      letterSpacing: "0.3px",
      headerStyle: "solid",
      cardStyle: "outline",
      playerStyle: "console",
      surfaceNoise: 0.04,
      blur: 12,
    },
  },
  {
    id: "crimson",
    nameAr: "قرمزي درامي",
    nameEn: "Crimson",
    descAr: "أسود مائل للأحمر مع قرمزي حاد وإضاءة مسرحية.",
    descEn: "Red-tinted black with a sharp crimson key light and stage drama.",
    tagAr: "درامي",
    tagEn: "Dramatic",
    tokens: {
      bg: "#12090b",
      bgDeep: "#0a0507",
      surface: "#1b0f12",
      surfaceAlt: "#25151a",
      panel: "#1a0e11",
      text: "#fdeef0",
      muted: "rgba(253,238,240,0.6)",
      border: "rgba(255,90,110,0.2)",
      accent: "#ff4d6d",
      accentAlt: "#ff9f68",
      accentText: "#220407",
      danger: "#ff2d55",
      success: "#4ade80",
      radiusSm: "8px",
      radius: "14px",
      radiusLg: "20px",
      borderW: "1px",
      shadow: "0 22px 55px rgba(0,0,0,0.7)",
      glow: "0 0 26px rgba(255,77,109,0.35)",
      fontBody: body,
      fontDisplay: display,
      letterSpacing: "0.2px",
      headerStyle: "glass",
      cardStyle: "raised",
      playerStyle: "bar",
      surfaceNoise: 0.05,
      blur: 20,
    },
  },
  {
    id: "mint",
    nameAr: "منت نعناعي",
    nameEn: "Mint",
    descAr: "أخضر نعناعي منعش على خلفية داكنة مائلة للرمادي الأخضر.",
    descEn: "Fresh mint green on a cool green-grey dark canvas.",
    tagAr: "طبيعي",
    tagEn: "Fresh",
    tokens: {
      bg: "#0c1310",
      bgDeep: "#070d0b",
      surface: "#121b17",
      surfaceAlt: "#17241e",
      panel: "#111a16",
      text: "#eefaf5",
      muted: "rgba(238,250,245,0.6)",
      border: "rgba(52,211,153,0.18)",
      accent: "#34d399",
      accentAlt: "#38bdf8",
      accentText: "#03231a",
      danger: "#f87171",
      success: "#34d399",
      radiusSm: "10px",
      radius: "16px",
      radiusLg: "24px",
      borderW: "1px",
      shadow: "0 20px 50px rgba(0,0,0,0.6)",
      glow: "0 0 24px rgba(52,211,153,0.3)",
      fontBody: body,
      fontDisplay: display,
      letterSpacing: "0.1px",
      headerStyle: "glass",
      cardStyle: "flat",
      playerStyle: "bar",
      surfaceNoise: 0.03,
      blur: 18,
    },
  },
  {
    id: "paper",
    nameAr: "ورق فاتح",
    nameEn: "Paper Light",
    descAr: "وضع فاتح هادئ للقراءة الطويلة: ورق دافئ وحبر داكن.",
    descEn: "Calm light mode for long reading: warm paper and dark ink.",
    tagAr: "فاتح",
    tagEn: "Light",
    tokens: {
      bg: "#f6f3ee",
      bgDeep: "#ece8e1",
      surface: "#ffffff",
      surfaceAlt: "#f1ede6",
      panel: "#ffffff",
      text: "#1c1a17",
      muted: "rgba(28,26,23,0.6)",
      border: "rgba(28,26,23,0.14)",
      accent: "#0f766e",
      accentAlt: "#b45309",
      accentText: "#ffffff",
      danger: "#dc2626",
      success: "#16a34a",
      radiusSm: "8px",
      radius: "14px",
      radiusLg: "22px",
      borderW: "1px",
      shadow: "0 14px 40px rgba(28,26,23,0.14)",
      glow: "0 0 0 3px rgba(15,118,110,0.16)",
      fontBody: body,
      fontDisplay: display,
      letterSpacing: "0px",
      headerStyle: "paper",
      cardStyle: "raised",
      playerStyle: "bar",
      surfaceNoise: 0.04,
      blur: 12,
    },
  },
  {
    id: "crt",
    nameAr: "كريت (فلوسفور)",
    nameEn: "CRT Phosphor",
    descAr: "شاشة قديمة خضراء مع خطوط مسح وتوهج فلوري.",
    descEn: "Old green-phosphor terminal with scanlines and fluorescent bloom.",
    tagAr: "ريترو",
    tagEn: "Retro",
    tokens: {
      bg: "#050a06",
      bgDeep: "#020503",
      surface: "#0a120c",
      surfaceAlt: "#0e1a11",
      panel: "#08100a",
      text: "#b6ffcf",
      muted: "rgba(182,255,207,0.6)",
      border: "rgba(74,222,128,0.24)",
      accent: "#4ade80",
      accentAlt: "#a3e635",
      accentText: "#02130a",
      danger: "#ff6b6b",
      success: "#4ade80",
      radiusSm: "0px",
      radius: "4px",
      radiusLg: "8px",
      borderW: "1px",
      shadow: "0 0 0 1px rgba(74,222,128,0.14), 0 14px 40px rgba(0,0,0,0.75)",
      glow: "0 0 20px rgba(74,222,128,0.35)",
      fontBody: "'JetBrains Mono', 'Courier New', monospace",
      fontDisplay: "'JetBrains Mono', 'Courier New', monospace",
      letterSpacing: "0.4px",
      headerStyle: "solid",
      cardStyle: "outline",
      playerStyle: "console",
      surfaceNoise: 0.08,
      blur: 6,
    },
  },
  {
    id: "royal",
    nameAr: "ملكي فاخر",
    nameEn: "Royal",
    descAr: "بنفسجي ملكي وذهبي على خلفية داكنة مع تفاصيل أنيقة.",
    descEn: "Royal purple and gold on deep dark with elegant detailing.",
    tagAr: "فاخر",
    tagEn: "Luxury",
    tokens: {
      bg: "#100b1a",
      bgDeep: "#0a0711",
      surface: "#191029",
      surfaceAlt: "#221639",
      panel: "#170f26",
      text: "#f7f2ff",
      muted: "rgba(247,242,255,0.62)",
      border: "rgba(217,180,255,0.18)",
      accent: "#c084fc",
      accentAlt: "#f0c674",
      accentText: "#1a0b2e",
      danger: "#fb7185",
      success: "#5eead4",
      radiusSm: "10px",
      radius: "16px",
      radiusLg: "26px",
      borderW: "1px",
      shadow: "0 24px 60px rgba(0,0,0,0.66)",
      glow: "0 0 26px rgba(192,132,252,0.32)",
      fontBody: "'Georgia', " + body,
      fontDisplay: "'Georgia', " + display,
      letterSpacing: "0.3px",
      headerStyle: "glass",
      cardStyle: "gradient",
      playerStyle: "bar",
      surfaceNoise: 0.05,
      blur: 22,
    },
  },
];

export interface ColorMix {
  id: string;
  nameAr: string;
  nameEn: string;
  accent: string;
  accentAlt: string;
  gradient: string;
  swatch: string[];
}

/** Standalone colour mixes — applied on top of any theme. */
export const COLOR_MIXES: ColorMix[] = [
  { id: "sky-indigo", nameAr: "سماء ونيلي", nameEn: "Sky & Indigo", accent: "#38bdf8", accentAlt: "#818cf8", gradient: "linear-gradient(135deg,#38bdf8,#818cf8)", swatch: ["#38bdf8", "#818cf8", "#0ea5e9", "#6366f1"] },
  { id: "sunset", nameAr: "غروب", nameEn: "Sunset", accent: "#fb7185", accentAlt: "#f59e0b", gradient: "linear-gradient(135deg,#fb7185,#f59e0b)", swatch: ["#fb7185", "#f59e0b", "#f43f5e", "#f97316"] },
  { id: "ocean", nameAr: "محيط", nameEn: "Ocean", accent: "#22d3ee", accentAlt: "#3b82f6", gradient: "linear-gradient(135deg,#22d3ee,#3b82f6)", swatch: ["#22d3ee", "#3b82f6", "#06b6d4", "#2563eb"] },
  { id: "forest", nameAr: "غابة", nameEn: "Forest", accent: "#34d399", accentAlt: "#a3e635", gradient: "linear-gradient(135deg,#34d399,#a3e635)", swatch: ["#34d399", "#a3e635", "#10b981", "#84cc16"] },
  { id: "gold", nameAr: "ذهبي", nameEn: "Gold", accent: "#fbbf24", accentAlt: "#f97316", gradient: "linear-gradient(135deg,#fbbf24,#f97316)", swatch: ["#fbbf24", "#f97316", "#f59e0b", "#ea580c"] },
  { id: "violet", nameAr: "بنفسجي", nameEn: "Violet", accent: "#a78bfa", accentAlt: "#ec4899", gradient: "linear-gradient(135deg,#a78bfa,#ec4899)", swatch: ["#a78bfa", "#ec4899", "#8b5cf6", "#db2777"] },
  { id: "mint-mix", nameAr: "نعناع وسماوي", nameEn: "Mint & Sky", accent: "#2dd4bf", accentAlt: "#38bdf8", gradient: "linear-gradient(135deg,#2dd4bf,#38bdf8)", swatch: ["#2dd4bf", "#38bdf8", "#14b8a6", "#0ea5e9"] },
  { id: "rose", nameAr: "وردي", nameEn: "Rose", accent: "#f472b6", accentAlt: "#c084fc", gradient: "linear-gradient(135deg,#f472b6,#c084fc)", swatch: ["#f472b6", "#c084fc", "#ec4899", "#a855f7"] },
  { id: "mono", nameAr: "أحادي", nameEn: "Monochrome", accent: "#e5e7eb", accentAlt: "#9ca3af", gradient: "linear-gradient(135deg,#e5e7eb,#9ca3af)", swatch: ["#e5e7eb", "#9ca3af", "#d1d5db", "#6b7280"] },
  { id: "fire", nameAr: "ناري", nameEn: "Fire", accent: "#ff6b35", accentAlt: "#ffd166", gradient: "linear-gradient(135deg,#ff6b35,#ffd166)", swatch: ["#ff6b35", "#ffd166", "#ef4444", "#facc15"] },
  { id: "arctic", nameAr: "قطبي", nameEn: "Arctic", accent: "#e0f2fe", accentAlt: "#a5f3fc", gradient: "linear-gradient(135deg,#e0f2fe,#a5f3fc)", swatch: ["#e0f2fe", "#a5f3fc", "#bae6fd", "#67e8f9"] },
  { id: "grape", nameAr: "عنب", nameEn: "Grape", accent: "#c084fc", accentAlt: "#818cf8", gradient: "linear-gradient(135deg,#c084fc,#818cf8)", swatch: ["#c084fc", "#818cf8", "#a855f7", "#6366f1"] },
];

export const DEFAULT_THEME_ID = "obsidian";
export const DEFAULT_MIX_ID = "sky-indigo";

export function getTheme(id: string | null | undefined): ThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function getMix(id: string | null | undefined): ColorMix {
  return COLOR_MIXES.find((m) => m.id === id) ?? COLOR_MIXES[0];
}

/** Writes the theme + colour mix tokens onto <html>. */
export function applyThemeTokens(themeId: string, mixId: string, accentOverride?: string | null) {
  if (typeof document === "undefined") return;
  const t = getTheme(themeId);
  const m = getMix(mixId);
  const accent = accentOverride || m.accent;
  const accentAlt = accentOverride ? m.accentAlt : t.tokens.accentAlt;
  const root = document.documentElement;
  root.dataset.theme = t.id;
  const set = (k: string, v: string | number) => root.style.setProperty(k, String(v));
  const tk = t.tokens;
  set("--up-bg", tk.bg);
  set("--up-bg-deep", tk.bgDeep);
  set("--up-surface", tk.surface);
  set("--up-surface-alt", tk.surfaceAlt);
  set("--up-panel", tk.panel);
  set("--up-text", tk.text);
  set("--up-muted", tk.muted);
  set("--up-border", tk.border);
  set("--up-accent", accent);
  set("--up-accent-alt", accentAlt);
  set("--up-accent-text", tk.accentText);
  set("--up-danger", tk.danger);
  set("--up-success", tk.success);
  set("--up-radius-sm", tk.radiusSm);
  set("--up-radius", tk.radius);
  set("--up-radius-lg", tk.radiusLg);
  set("--up-border-w", tk.borderW);
  set("--up-shadow", tk.shadow);
  set("--up-glow", tk.glow);
  set("--up-font", tk.fontBody);
  set("--up-font-display", tk.fontDisplay);
  set("--up-tracking", tk.letterSpacing);
  set("--up-gradient", m.gradient);
  set("--up-blur", `${tk.blur}px`);
  set("--up-noise", String(tk.surfaceNoise));
  root.style.setProperty("--up-header-style", tk.headerStyle);
  root.dataset.playerStyle = tk.playerStyle;
  root.dataset.cardStyle = tk.cardStyle;
}
