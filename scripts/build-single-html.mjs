/**
 * USE PLAYER — single-file build
 * ---------------------------------------------------------------------------
 * Produces `USE PLAYER.html`: a fully self-contained, offline-capable build of
 * the real app (all JS, CSS, fonts, icons and the PDF worker inlined).
 *
 *   node scripts/build-single-html.mjs
 *
 * The server API directory is temporarily set aside so Next can emit a static
 * export, then restored — the deployed source keeps its full backend.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(root, "src", "app", "api");
const stashDir = path.join(root, "src", "_api_stash");
const outDir = path.join(root, "out");

function log(...args) {
  console.log("[single-html]", ...args);
}

/* ------------------------------------------------------------- 1. build */
if (fs.existsSync(stashDir)) fs.renameSync(stashDir, apiDir); // recover from a previous crash
const stashed = fs.existsSync(apiDir);
if (stashed) {
  log("temporarily removing server API routes for static export…");
  fs.renameSync(apiDir, stashDir);
}

let buildOk = false;
try {
  execSync("npx next build", {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, SINGLE_FILE: "1" },
  });
  buildOk = true;
} catch (err) {
  console.error("[single-html] build failed:", err.message);
} finally {
  if (stashed && fs.existsSync(stashDir)) {
    fs.renameSync(stashDir, apiDir);
    log("server API routes restored");
  }
}
if (!buildOk) process.exit(1);

/* ------------------------------------------------------- 2. inline assets */
const read = (p) => fs.readFileSync(p, "utf8");
const exists = (p) => fs.existsSync(p);

function inlineCss(css) {
  // embed local font files referenced by next/font as data URIs
  return css.replace(/url\((["']?)\/_next\/static\/media\/([^)"']+)\1\)/g, (m, q, file) => {
    const fp = path.join(outDir, "_next", "static", "media", file);
    if (!exists(fp)) return m;
    const ext = path.extname(file).toLowerCase();
    const mime =
      ext === ".woff2" ? "font/woff2" : ext === ".woff" ? "font/woff" : ext === ".ttf" ? "font/ttf" : "application/octet-stream";
    return `url(data:${mime};base64,${fs.readFileSync(fp).toString("base64")})`;
  });
}

function inlineHtml(html) {
  // stylesheets
  html = html.replace(/<link[^>]+rel="stylesheet"[^>]*>/g, (tag) => {
    const href = tag.match(/href="([^"]+)"/)?.[1];
    if (!href) return tag;
    const rel = href.replace(/^\/?_next\//, "_next/");
    const fp = path.join(outDir, rel.replace(/^\.\//, ""));
    if (!exists(fp)) return "";
    return `<style>${inlineCss(read(fp))}</style>`;
  });

  // preload / prefetch of scripts & fonts no longer needed once inlined
  html = html.replace(/<link[^>]+rel="preload"[^>]*>/g, (tag) => {
    const href = tag.match(/href="([^"]+)"/)?.[1] || "";
    if (!href.includes("/_next/")) return tag;
    return "";
  });
  html = html.replace(/<link[^>]+rel="prefetch"[^>]*>/g, "");

  // scripts
  html = html.replace(/<script([^>]*)src="([^"]+)"([^>]*)><\/script>/g, (tag, pre, src, post) => {
    const rel = src.replace(/^\/?_next\//, "_next/").replace(/^\.\//, "");
    const fp = path.join(outDir, rel);
    if (!exists(fp)) return "";
    const code = read(fp).replace(/<\/script/gi, "<\\/script");
    const attrs = `${pre} ${post}`.replace(/\s+/g, " ");
    return `<script${attrs}>${code}</script>`;
  });

  // any remaining /_next/ references (RSC payloads, images)
  html = html.replace(/(["'(])\/_next\//g, "$1./_next/");
  return html;
}

let html = read(path.join(outDir, "index.html"));
html = inlineHtml(html);

/* ------------------------------------------------- 3. inline PDF worker */
const workerFile = path.join(outDir, "pdf.worker.min.mjs");
if (exists(workerFile)) {
  const worker = fs.readFileSync(workerFile, "utf8").replace(/<\/script/gi, "<\\/script");
  html = html.replace("</head>", `<script id="up-pdf-worker" type="text/plain">${worker}</script></head>`);
  log("inlined pdf.worker.min.mjs");
}

/* ------------------------------------------- 4. offline bootstrap (local) */
const bootstrap = `
<script>
(function(){
  try{
    var raw=localStorage.getItem('use-player-prefs');
    if(raw){var p=JSON.parse(raw);var s=p.state||p;
      if(s&&s.themeId){document.documentElement.setAttribute('data-theme',s.themeId);}
    }
  }catch(e){}
})();
</script>`;
html = html.replace("</head>", `${bootstrap}</head>`);

/* ------------------------------------------------------------ 5. write */
const target = path.join(root, "USE PLAYER.html");
fs.writeFileSync(target, html, "utf8");
fs.writeFileSync(path.join(outDir, "USE PLAYER.html"), html, "utf8");

const size = fs.statSync(target).size;
log(`done → ${target} (${(size / 1024 / 1024).toFixed(2)} MB)`);
