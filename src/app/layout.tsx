import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Sans_Arabic, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: "USE PLAYER — مشغل الوسائط والمستندات الذكي | Joseph MR",
  description:
    "USE PLAYER: مشغل وسائط ومستندات محلي بالكامل — موسيقى، فيديو، صور، PDF، قوائم تشغيل، معادل صوت، ثيمات، مساعد ذكي محلي وعمل دون إنترنت. Developed by Joseph MR.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "USE PLAYER" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#141414",
};

const bootScript = `
(function () {
  try {
    // 1) Apply the stored theme before first paint (no flash).
    var raw = localStorage.getItem("use-player-prefs");
    if (raw) {
      var p = JSON.parse(raw);
      var s = p.state || p;
      if (s && s.themeId) {
        document.documentElement.setAttribute("data-theme", s.themeId);
        if (s.density) document.documentElement.setAttribute("data-density", s.density);
        if (s.animationLevel) document.documentElement.setAttribute("data-motion", s.animationLevel);
        document.documentElement.setAttribute("data-grain", s.showGrain === false ? "off" : "on");
      }
    }
  } catch (e) {}

  try {
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      window.__upInstallPrompt = e;
    });
  } catch (e) {}

  try {
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {});
      });
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`dark ${ibmArabic.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="bg-[#141414] text-[#f5f5f5] font-sans antialiased selection:bg-sky-500/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
