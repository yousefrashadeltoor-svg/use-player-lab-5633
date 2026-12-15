"use client";

/**
 * USE PLAYER — Storage Browser (Danger Zone)
 * A real inspector for everything the app (and the browser) stores:
 *   • OPFS files + folders        • IndexedDB databases / stores / records
 *   • Cache Storage               • LocalStorage & SessionStorage
 *   • Cookies                     • Persistent-storage + file-access grants
 * Nothing here is simulated: every listing comes from the live browser API and
 * every delete action really deletes.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Cookie,
  Database,
  FileStack,
  FolderTree,
  HardDrive,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useMediaStore } from "@/store/use-media-store";
import { usePrefs } from "@/store/use-prefs";
import { formatBytes } from "@/lib/utils";
import { isOpfsSupported, listOpfsFiles } from "@/lib/opfs-storage";

interface IdbDatabaseInfo {
  name: string;
  stores: Array<{ name: string; count: number; sampleKeys: string[] }>;
}
interface CacheInfo {
  name: string;
  entries: number;
  sample: string[];
}
interface KvInfo {
  name: string;
  key: string;
  size: number;
}
interface CookieInfo {
  name: string;
  value: string;
}
interface PermissionRow {
  id: string;
  label: string;
  state: string;
  action?: "renew" | "revoke";
}

async function listIdb(): Promise<IdbDatabaseInfo[]> {
  const dbs = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
  const out: IdbDatabaseInfo[] = [];
  for (const d of dbs) {
    if (!d.name) continue;
    try {
      const db: IDBDatabase = await new Promise((resolve, reject) => {
        const req = indexedDB.open(d.name!);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error("blocked"));
      });
      const stores: IdbDatabaseInfo["stores"] = [];
      for (const sName of Array.from(db.objectStoreNames)) {
        const tx = db.transaction(sName, "readonly");
        const store = tx.objectStore(sName);
        const count = await new Promise<number>((res) => {
          const r = store.count();
          r.onsuccess = () => res(r.result);
          r.onerror = () => res(0);
        });
        const keys = await new Promise<string[]>((res) => {
          const r = store.getAllKeys(0, 5);
          r.onsuccess = () => res((r.result || []).map((k) => String(k).slice(0, 60)));
          r.onerror = () => res([]);
        });
        stores.push({ name: sName, count, sampleKeys: keys });
      }
      db.close();
      out.push({ name: d.name, stores });
    } catch {
      out.push({ name: d.name, stores: [] });
    }
  }
  return out;
}

async function listCaches(): Promise<CacheInfo[]> {
  if (!("caches" in window)) return [];
  const keys = await caches.keys();
  const out: CacheInfo[] = [];
  for (const k of keys) {
    try {
      const c = await caches.open(k);
      const reqs = await c.keys();
      out.push({
        name: k,
        entries: reqs.length,
        sample: reqs.slice(0, 5).map((r) => r.url.replace(location.origin, "").slice(0, 80)),
      });
    } catch {
      /* ignore */
    }
  }
  return out;
}

function listKv(storage: Storage, name: string): KvInfo[] {
  const out: KvInfo[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key) continue;
      const value = storage.getItem(key) ?? "";
      out.push({ name, key, size: new Blob([value]).size });
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => b.size - a.size);
}

function listCookies(): CookieInfo[] {
  if (!document.cookie) return [];
  return document.cookie.split("; ").filter(Boolean).map((pair) => {
    const idx = pair.indexOf("=");
    return { name: pair.slice(0, idx), value: decodeURIComponent(pair.slice(idx + 1)).slice(0, 80) };
  });
}

async function walkOpfs(dir: FileSystemDirectoryHandle, prefix: string, depth: number, out: Array<{ path: string; size: number; kind: string }>) {
  if (depth > 4 || out.length > 400) return;
  // @ts-expect-error - async iterator is available in Chromium/Firefox
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === "directory") {
      await walkOpfs(handle as FileSystemDirectoryHandle, `${prefix}${name}/`, depth + 1, out);
    } else {
      let size = 0;
      try {
        const file = await (handle as FileSystemFileHandle).getFile();
        size = file.size;
      } catch {
        size = -1;
      }
      out.push({ path: `${prefix}${name}`, size, kind: "file" });
    }
  }
}

export function StorageBrowser() {
  const { media, linkedDirectories, playback, deleteMedia } = useMediaStore();
  const { errorLog, clearErrors } = usePrefs();
  const isAr = playback.language === "ar";

  const [tab, setTab] = useState<"opfs" | "idb" | "cache" | "kv" | "cookies" | "perms">("opfs");
  const [opfsFiles, setOpfsFiles] = useState<Array<{ path: string; size: number; kind: string }>>([]);
  const [idb, setIdb] = useState<IdbDatabaseInfo[]>([]);
  const [cachesInfo, setCachesInfo] = useState<CacheInfo[]>([]);
  const [kv, setKv] = useState<KvInfo[]>([]);
  const [cookies, setCookies] = useState<CookieInfo[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const [o, i, c] = await Promise.all([
        (async () => {
          if (!isOpfsSupported()) return [] as Array<{ path: string; size: number; kind: string }>;
          const root = await navigator.storage.getDirectory();
          const acc: Array<{ path: string; size: number; kind: string }> = [];
          await walkOpfs(root, "", 0, acc);
          return acc;
        })(),
        listIdb(),
        listCaches(),
      ]);
      setOpfsFiles(o);
      setIdb(i);
      setCachesInfo(c);
      setKv([...listKv(localStorage, "localStorage"), ...listKv(sessionStorage, "sessionStorage")]);
      setCookies(listCookies());
      if (navigator.storage?.estimate) {
        const e = await navigator.storage.estimate();
        const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        setEstimate({ usage: e.usage ?? 0, quota: e.quota ?? 0, persisted });
      }
    } catch (err) {
      toast.error(isAr ? "تعذر فحص التخزين" : "Storage scan failed");
      console.warn(err);
    } finally {
      setBusy(false);
    }
  }, [isAr]);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media.length, linkedDirectories.length]);

  const byMode = useMemo(() => {
    const acc: Record<string, { count: number; bytes: number }> = {};
    for (const m of media) {
      const k = m.storageMode;
      acc[k] = acc[k] || { count: 0, bytes: 0 };
      acc[k].count += 1;
      acc[k].bytes += m.sizeBytes || 0;
    }
    return acc;
  }, [media]);

  const permissions = useMemo<PermissionRow[]>(() => {
    const rows: PermissionRow[] = [];
    rows.push({
      id: "persist",
      label: isAr ? "التخزين الدائم (Persistent Storage)" : "Persistent storage",
      state: estimate?.persisted ? (isAr ? "ممنوحة" : "Granted") : isAr ? "غير ممنوحة" : "Not granted",
      action: estimate?.persisted ? undefined : "renew",
    });
    for (const d of linkedDirectories) {
      const active = typeof window !== "undefined" && (window as unknown as { __upHandles?: Record<string, unknown> }).__upHandles?.[d.id];
      rows.push({
        id: d.id,
        label: `${isAr ? "مجلد مرتبط" : "Linked folder"}: ${d.name}`,
        state: active ? (isAr ? "متاح (الجهاز)" : "Available (device)") : isAr ? "منتهٍ — الملفات مخفية" : "Revoked — files hidden",
        action: active ? undefined : "renew",
      });
    }
    return rows;
  }, [linkedDirectories, estimate, isAr]);

  const tabs: Array<{ id: typeof tab; label: string; icon: React.ComponentType<{ className?: string }>; count: number }> = [
    { id: "opfs", label: "OPFS", icon: FolderTree, count: opfsFiles.length },
    { id: "idb", label: "IndexedDB", icon: Database, count: idb.length },
    { id: "cache", label: isAr ? "الذاكرة المؤقتة" : "Cache Storage", icon: FileStack, count: cachesInfo.length },
    { id: "kv", label: "Local/Session", icon: KeyRound, count: kv.length },
    { id: "cookies", label: isAr ? "الكوكيز" : "Cookies", icon: Cookie, count: cookies.length },
    { id: "perms", label: isAr ? "الصلاحيات" : "Permissions", icon: ShieldCheck, count: permissions.length },
  ];

  const Card = ({ title, children, danger }: { title: string; children: React.ReactNode; danger?: boolean }) => (
    <section className={`rounded-2xl border p-4 ${danger ? "border-red-500/30 bg-red-500/[0.05]" : "border-white/10 bg-white/[0.03]"}`}>
      <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/70">
        {danger && <AlertTriangle className="h-3.5 w-3.5 text-red-400" />}
        {title}
      </h3>
      {children}
    </section>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-white/55 max-w-2xl">
          {isAr
            ? "فحص حقيقي لجميع مخازن المتصفح المستخدمة من التطبيق. الحذف هنا يزيل البيانات فعليًا من جهازك ولا يمكن التراجع عنه."
            : "A live inspection of every browser store the app touches. Deleting here really removes the data from your device and cannot be undone."}
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-white/85 hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          {isAr ? "إعادة الفحص" : "Rescan"}
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { k: isAr ? "المستخدم" : "Used", v: formatBytes(estimate?.usage ?? 0) },
          { k: isAr ? "الحد" : "Quota", v: formatBytes(estimate?.quota ?? 0) },
          { k: "OPFS", v: `${opfsFiles.length} · ${formatBytes(opfsFiles.reduce((s, f) => s + Math.max(0, f.size), 0))}` },
          { k: "IndexedDB", v: `${idb.length} ${isAr ? "قاعدة" : "dbs"}` },
          { k: isAr ? "الكوكيز" : "Cookies", v: `${cookies.length}` },
          { k: isAr ? "ملفات المكتبة" : "Library files", v: `${media.length}` },
        ].map((s) => (
          <div key={s.k} className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-white/40">{s.k}</p>
            <p className="truncate text-sm font-bold text-white tabular-nums">{s.v}</p>
          </div>
        ))}
      </div>

      {/* Library files by storage backend */}
      <Card title={isAr ? "ملفات المكتبة حسب نوع التخزين" : "Library files by backend"}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(byMode).map(([mode, v]) => (
            <div key={mode} className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5">
              <div>
                <p className="text-xs font-semibold text-white">{mode}</p>
                <p className="text-[10px] text-white/45">{v.count} {isAr ? "ملف" : "files"}</p>
              </div>
              <span className="text-[11px] font-mono" style={{ color: "var(--up-accent)" }}>{formatBytes(v.bytes)}</span>
            </div>
          ))}
          {Object.keys(byMode).length === 0 && (
            <p className="text-xs text-white/45">{isAr ? "لا توجد ملفات بعد." : "No files yet."}</p>
          )}
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((tb) => {
          const Icon = tb.icon;
          const active = tab === tb.id;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active ? "border-transparent text-black" : "border-white/12 bg-white/5 text-white/70 hover:bg-white/10"
              }`}
              style={active ? { background: "var(--up-accent)", color: "var(--up-accent-text)" } : undefined}
            >
              <Icon className="h-3.5 w-3.5" />
              {tb.label}
              <span className="rounded-full bg-black/25 px-1.5 text-[10px] tabular-nums">{tb.count}</span>
            </button>
          );
        })}
      </div>

      {/* Panels */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        {tab === "opfs" && (
          <div className="space-y-2">
            {!isOpfsSupported() && (
              <p className="text-xs text-amber-300">{isAr ? "OPFS غير مدعوم في هذا المتصفح." : "OPFS is not supported in this browser."}</p>
            )}
            {opfsFiles.length === 0 && <p className="text-xs text-white/45">{isAr ? "لا توجد ملفات OPFS." : "No OPFS files."}</p>}
            {opfsFiles.map((f) => (
              <div key={f.path} className="flex items-center justify-between gap-3 rounded-lg bg-black/25 px-3 py-2 text-xs">
                <span className="truncate font-mono text-white/85" dir="ltr">{f.path}</span>
                <span className="flex items-center gap-3 shrink-0">
                  <span className="tabular-nums text-white/50">{f.size >= 0 ? formatBytes(f.size) : "?"}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const root = await navigator.storage.getDirectory();
                        const parts = f.path.split("/").filter(Boolean);
                        const fileName = parts.pop()!;
                        let dir = root;
                        for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: false });
                        await dir.removeEntry(fileName);
                        toast.success(isAr ? "تم حذف الملف من OPFS" : "Removed from OPFS");
                        void refresh();
                      } catch {
                        toast.error(isAr ? "تعذر الحذف" : "Delete failed");
                      }
                    }}
                    className="rounded p-1 text-red-300 hover:bg-red-500/20"
                    aria-label="delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
            {opfsFiles.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  if (!confirm(isAr ? "حذف كل ملفات OPFS؟" : "Delete ALL OPFS files?")) return;
                  try {
                    const root = await navigator.storage.getDirectory();
                    for await (const [name, h] of (root as unknown as { entries(): AsyncIterableIterator<[string, FileSystemHandle]> }).entries()) {
                      if (h.kind === "file") await root.removeEntry(name);
                      else await root.removeEntry(name, { recursive: true });
                    }
                    toast.success(isAr ? "تم تفريغ OPFS" : "OPFS cleared");
                    void refresh();
                  } catch {
                    toast.error(isAr ? "تعذر التفريغ" : "Clear failed");
                  }
                }}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isAr ? "تفريغ OPFS بالكامل" : "Clear all OPFS"}
              </button>
            )}
          </div>
        )}

        {tab === "idb" && (
          <div className="space-y-3">
            {idb.length === 0 && <p className="text-xs text-white/45">{isAr ? "لا توجد قواعد بيانات IndexedDB." : "No IndexedDB databases."}</p>}
            {idb.map((d) => (
              <div key={d.name} className="rounded-xl border border-white/[0.07] bg-black/25">
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === d.name ? null : d.name)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <span className="flex items-center gap-2 truncate font-mono text-white/90">
                    {expanded === d.name ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    {d.name}
                  </span>
                  <span className="flex items-center gap-2 text-white/50">
                    {d.stores.reduce((s, x) => s + x.count, 0)} {isAr ? "سجل" : "records"}
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!confirm(isAr ? `حذف قاعدة ${d.name}؟` : `Delete database ${d.name}?`)) return;
                        await new Promise<void>((res) => {
                          const r = indexedDB.deleteDatabase(d.name);
                          r.onsuccess = () => res();
                          r.onerror = () => res();
                          r.onblocked = () => res();
                        });
                        toast.success(isAr ? "تم الحذف" : "Deleted");
                        void refresh();
                      }}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).click()}
                      className="rounded p-1 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </span>
                  </span>
                </button>
                {expanded === d.name && (
                  <div className="border-t border-white/[0.06] px-3 py-2 space-y-1.5">
                    {d.stores.length === 0 && <p className="text-[11px] text-white/40">{isAr ? "لا توجد مخازن أو تعذّر الفتح." : "No stores (or cannot open)."}</p>}
                    {d.stores.map((s) => (
                      <div key={s.name} className="rounded-lg bg-white/[0.04] px-3 py-2 text-[11px]">
                        <p className="font-mono text-white/85">{s.name} · {s.count}</p>
                        <p className="truncate font-mono text-white/40" dir="ltr">{s.sampleKeys.join(" , ")}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "cache" && (
          <div className="space-y-2">
            {cachesInfo.length === 0 && <p className="text-xs text-white/45">{isAr ? "لا توجد ذاكرة مؤقتة." : "No caches."}</p>}
            {cachesInfo.map((c) => (
              <div key={c.name} className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate font-mono text-white/90">{c.name}</span>
                  <span className="flex items-center gap-3 text-white/50">
                    {c.entries} {isAr ? "طلب" : "requests"}
                    <button
                      type="button"
                      onClick={async () => {
                        await caches.delete(c.name);
                        toast.success(isAr ? "تم حذف الذاكرة المؤقتة" : "Cache deleted");
                        void refresh();
                      }}
                      className="rounded p-1 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </div>
                <p className="mt-1 truncate font-mono text-[10px] text-white/40" dir="ltr">{c.sample.join(" · ")}</p>
              </div>
            ))}
            {cachesInfo.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const keys = await caches.keys();
                  await Promise.all(keys.map((k) => caches.delete(k)));
                  toast.success(isAr ? "تم مسح كل الذاكرة المؤقتة" : "All caches cleared");
                  void refresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200"
              >
                <Trash2 className="h-3.5 w-3.5" /> {isAr ? "مسح كل الذاكرة المؤقتة" : "Clear all caches"}
              </button>
            )}
          </div>
        )}

        {tab === "kv" && (
          <div className="space-y-1.5">
            {kv.length === 0 && <p className="text-xs text-white/45">{isAr ? "لا توجد مفاتيح." : "No keys."}</p>}
            {kv.map((k) => (
              <div key={`${k.name}:${k.key}`} className="flex items-center justify-between gap-3 rounded-lg bg-black/25 px-3 py-2 text-xs">
                <span className="truncate">
                  <span className="me-2 rounded bg-white/10 px-1.5 py-px text-[9px] font-bold text-white/60">{k.name === "localStorage" ? "LS" : "SS"}</span>
                  <span className="font-mono text-white/85">{k.key}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="tabular-nums text-white/45">{formatBytes(k.size)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      (k.name === "localStorage" ? localStorage : sessionStorage).removeItem(k.key);
                      toast.success(isAr ? "تم الحذف" : "Deleted");
                      void refresh();
                    }}
                    className="rounded p-1 text-red-300 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
            {kv.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!confirm(isAr ? "مسح LocalStorage و SessionStorage بالكامل؟" : "Clear localStorage & sessionStorage?")) return;
                  localStorage.clear();
                  sessionStorage.clear();
                  toast.success(isAr ? "تم المسح" : "Cleared");
                  void refresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200"
              >
                <Trash2 className="h-3.5 w-3.5" /> {isAr ? "مسح الكل" : "Clear all"}
              </button>
            )}
          </div>
        )}

        {tab === "cookies" && (
          <div className="space-y-1.5">
            {cookies.length === 0 && <p className="text-xs text-white/45">{isAr ? "لا توجد كوكيز." : "No cookies."}</p>}
            {cookies.map((c) => (
              <div key={c.name} className="flex items-center justify-between gap-3 rounded-lg bg-black/25 px-3 py-2 text-xs">
                <span className="truncate font-mono text-white/85">{c.name}</span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="max-w-[180px] truncate font-mono text-white/45" dir="ltr">{c.value}</span>
                  <button
                    type="button"
                    onClick={() => {
                      document.cookie = `${c.name}=; Max-Age=0; path=/`;
                      void refresh();
                    }}
                    className="rounded p-1 text-red-300 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === "perms" && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {permissions.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white/90">{p.label}</p>
                    <p className={`text-[11px] ${p.action ? "text-amber-300" : "text-emerald-300"}`}>{p.state}</p>
                  </div>
                  {p.action && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (p.id === "persist") {
                          const ok = await navigator.storage?.persist?.();
                          toast[ok ? "success" : "info"](
                            ok ? (isAr ? "تم منح التخزين الدائم" : "Persistent storage granted") : (isAr ? "قرر المتصفح منحه لاحقًا" : "Browser will decide later")
                          );
                        } else {
                          useMediaStore.getState().linkDeviceFolder(p.id);
                        }
                        void refresh();
                      }}
                      className="shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-black"
                      style={{ background: "var(--up-accent)" }}
                    >
                      {isAr ? "تجديد" : "Renew"}
                    </button>
                  )}
                </div>
              ))}
            </div>

            <Card title={isAr ? "سياسة الوصول إلى ملفات الجهاز" : "Device file access policy"} danger>
              <p className="text-xs leading-relaxed text-white/60">
                {isAr
                  ? "تُحفظ صلاحيات مجلدات الجهاز داخل IndexedDB (الطريقة المعتمدة من المتصفح). عند سحب الصلاحية أو حذفها، تُخفى الملفات المرتبطة تلقائيًا من المكتبة والبحث وقوائم التشغيل، ولا تظهر إلا بعد إعادة الربط من هنا."
                  : "Device folder grants are persisted in IndexedDB (the browser-approved mechanism). When a grant is revoked or deleted, its files are automatically hidden from the library, search and playlists until you reconnect them here."}
              </p>
              <div className="mt-3 space-y-1.5">
                {linkedDirectories.length === 0 && (
                  <p className="text-xs text-white/45">{isAr ? "لا توجد مجلدات مرتبطة." : "No linked folders."}</p>
                )}
                {linkedDirectories.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 rounded-lg bg-black/25 px-3 py-2 text-xs">
                    <span className="truncate">{d.name} · {d.fileCount} {isAr ? "ملف" : "files"}</span>
                    <button
                      type="button"
                      onClick={() => void useMediaStore.getState().linkDeviceFolder(d.id)}
                      className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] hover:bg-white/10"
                    >
                      {isAr ? "إعادة الربط" : "Reconnect"}
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Error / diagnostics log */}
      <Card title={isAr ? "سجل الأخطاء (أرقام التشخيص)" : "Error log (diagnostic codes)"}>
        {errorLog.length === 0 ? (
          <p className="text-xs text-white/45">{isAr ? "لا توجد أخطاء مسجلة." : "No recorded errors."}</p>
        ) : (
          <div className="space-y-1.5">
            {errorLog.map((e) => (
              <div key={e.ref} className="flex items-start justify-between gap-3 rounded-lg bg-black/25 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="flex items-center gap-2">
                    <span className="font-mono font-bold" style={{ color: "var(--up-accent)" }}>{e.code}</span>
                    <span className="truncate text-white/60">{e.op}</span>
                    <span className="text-white/30">{new Date(e.at).toLocaleTimeString()}</span>
                  </p>
                  <p className="truncate text-[11px] text-white/45" dir="auto">{e.msg}</p>
                  <p className="text-[10px] font-mono text-white/30">REF {e.ref}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(`${e.code} (${e.ref})`)}
                  className="shrink-0 rounded border border-white/12 bg-white/5 px-2 py-1 text-[10px] hover:bg-white/10"
                >
                  {isAr ? "نسخ" : "Copy"}
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={clearErrors}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" /> {isAr ? "مسح السجل" : "Clear log"}
            </button>
          </div>
        )}
      </Card>

      {/* Danger zone */}
      <section className="rounded-2xl border border-red-500/35 bg-red-500/[0.06] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
          <AlertTriangle className="h-4 w-4" />
          {isAr ? "منطقة الإعدادات الخطيرة" : "Danger zone"}
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: isAr ? "حذف كل الملفات من المكتبة" : "Delete all library files",
              fn: async () => {
                if (!confirm(isAr ? "حذف كل الملفات نهائيًا؟ لا يمكن التراجع." : "Permanently delete every file? This cannot be undone.")) return;
                for (const m of media.filter((x) => !x.isTrashed)) await deleteMedia(m.id, true);
                toast.success(isAr ? "تم الحذف" : "Deleted");
              },
            },
            {
              label: isAr ? "تفريغ سلة المحذوفات" : "Empty trash",
              fn: async () => {
                await useMediaStore.getState().emptyTrash();
                toast.success(isAr ? "تم تفريغ السلة" : "Trash emptied");
              },
            },
            {
              label: isAr ? "مسح كل مفاتيح التطبيق" : "Clear all app keys",
              fn: () => {
                if (!confirm(isAr ? "مسح إعدادات التطبيق المحفوظة؟" : "Clear saved app settings?")) return;
                localStorage.clear();
                toast.success(isAr ? "تم — سيتم إعادة التحميل" : "Cleared — reloading");
                setTimeout(() => location.reload(), 600);
              },
            },
            {
              label: isAr ? "إعادة كل الإعدادات الافتراضية" : "Reset every setting",
              fn: () => {
                if (!confirm(isAr ? "إعادة ضبط الإعدادات كلها؟" : "Reset all settings?")) return;
                usePrefs.getState().resetAll();
                toast.success(isAr ? "تمت إعادة الضبط" : "Settings reset");
              },
            },
          ].map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => void a.fn()}
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-3 text-xs font-semibold text-red-100 transition hover:bg-red-500/20"
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-start gap-2 text-[11px] text-red-200/80">
          <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {isAr
            ? "الحذف هنا نهائي ويشمل البيانات المحفوظة في المتصفح. الملفات المرتبطة بجهازك لا تُمس إلا عند طلبك الصريح."
            : "Deletes here are permanent and cover browser-held data. Files linked to your device are never touched without your explicit request."}
        </div>
      </section>
    </div>
  );
}
