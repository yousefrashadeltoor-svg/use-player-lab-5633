import fs from "node:fs";
import Fuse from "fuse.js";
import { db } from "@/db";
import {
  aiMessages,
  folders,
  mediaFiles,
  playbackState,
  playlistItems,
  playlists,
} from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import type { AiClientAction, AppTab, MediaFileItem } from "@/lib/types";
import { classifyCommand, normalizeText, type NlpClassification } from "./polar-engine";
import {
  ensureSystemDefaults,
  generateId,
  getDefaultFolderIdForCategory,
  getVaultDiskUsage,
  resolveSafePath,
  VAULT_DIR,
} from "@/lib/vault";
import { serializeMediaFile } from "@/lib/media-serializers";
import { EQ_PRESETS, formatBytes, formatDuration, sanitizeFileName } from "@/lib/utils";

export interface AiExecutionResult {
  reply: string;
  classification: NlpClassification;
  actions: AiClientAction[];
  matchedFiles?: Array<{ id: string; title: string; category: string; artist: string; coverUrl: string | null }>;
}

function extractQuotedStrings(raw: string): string[] {
  const matches = [...raw.matchAll(/["'«»“”]([^"'«»“”]{1,180})["'«»“”]/g)];
  return matches.map((m) => m[1].trim()).filter(Boolean);
}

function extractPair(raw: string, verbStripRe: RegExp): { source: string; target: string } {
  const quoted = extractQuotedStrings(raw);
  if (quoted.length >= 2) {
    return { source: quoted[0], target: quoted[1] };
  }
  const cleaned = raw
    .replace(/^(?:لو سمحت|من فضلك|ممكن|أريد|اريد|عايز|أبي|ابي|بدي|ياريت|تقدر|يا بولار|يا مساعد|please|can you|could you|i want to|hey polar)\s+/i, "")
    .replace(verbStripRe, "")
    .replace(/\s+(?:الآن|الان|لو سمحت|من فضلك|فوراً|فورا|دلوقتي|الحين|please|now|pls)$/i, "")
    .trim();

  const sepMatch = cleaned.split(/\s+(?:إلى|الى|لـ|ل|بـ|باسم|اسمه|اسمها|في مجلد|إلى مجلد|الى مجلد|في قائمة|لقائمة|إلى قائمة|بصورة|بغلاف|to|as|into|with|=>|->)\s+/i);
  if (sepMatch.length >= 2) {
    const source = sepMatch[0].replace(/^["'«»]|["'«»]$/g, "").trim();
    const target = sepMatch.slice(1).join(" ").replace(/^["'«»]|["'«»]$/g, "").trim();
    return { source, target };
  }
  return { source: quoted[0] || cleaned, target: "" };
}

function extractSingleTarget(raw: string, stripRe: RegExp): string {
  const quoted = extractQuotedStrings(raw);
  if (quoted.length >= 1) return quoted[0];
  return raw
    .replace(/^(?:لو سمحت|من فضلك|ممكن|أريد|اريد|عايز|أبي|ابي|بدي|ياريت|تقدر|يا بولار|يا مساعد|please|can you|could you|i want to|hey polar)\s+/i, "")
    .replace(stripRe, "")
    .replace(/\s+(?:الآن|الان|لو سمحت|من فضلك|فوراً|فورا|دلوقتي|الحين|please|now|pls)$/i, "")
    .replace(/^["'«»]|["'«»]$/g, "")
    .trim();
}

function extractNumber(raw: string): number | null {
  const norm = normalizeText(raw);
  if (/نص(?:ف)?\s*ساع/.test(norm) || /half\s*(?:an\s*)?hour/.test(norm)) return 30;
  if (/ساع(?:ه|ة)\s*ونص/.test(norm)) return 90;
  if (/ربع\s*ساع/.test(norm) || /quarter\s*hour/.test(norm)) return 15;
  if (/ساعتين|2\s*hours?/.test(norm)) return 120;
  if (/(?:^|\s)(?:ساعه|ساعة|an hour|one hour)(?:\s|$)/.test(norm)) return 60;
  const m = norm.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (/ساع|hour|hr/.test(norm) && num <= 24) return num * 60;
  return num;
}

function findBestMedia(
  query: string,
  items: MediaFileItem[],
  activeMediaId?: string | null
): MediaFileItem | null {
  const q = query.trim();
  const normQ = normalizeText(q);
  if (!q || /^(?:الحالي|الحاليه|الاغنيه الحاليه|الفيديو الحالي|الملف الحالي|هذا|هذه|دي|ده|current|this|this song|current track|current file)$/.test(normQ)) {
    if (activeMediaId) {
      const found = items.find((m) => m.id === activeMediaId);
      if (found) return found;
    }
    return null;
  }
  if (/^(?:اخر ملف|اخر اغنيه|الاخير|last file|latest)$/.test(normQ)) {
    return items[0] ?? null;
  }

  // Exact or substring match first
  const exact = items.find(
    (m) =>
      normalizeText(m.title) === normQ ||
      normalizeText(m.originalName) === normQ
  );
  if (exact) return exact;

  const sub = items.find(
    (m) =>
      normalizeText(m.title).includes(normQ) ||
      normalizeText(m.originalName).includes(normQ)
  );
  if (sub) return sub;

  // Fuzzy match using Fuse.js (handles typos in user file names!)
  const fuse = new Fuse(items, {
    keys: [
      { name: "title", weight: 0.6 },
      { name: "originalName", weight: 0.4 },
      { name: "artist", weight: 0.25 },
      { name: "album", weight: 0.2 },
    ],
    threshold: 0.48,
    includeScore: true,
  });
  const res = fuse.search(q);
  return res[0]?.item ?? null;
}

function findBestFolder(query: string, allFolders: Array<typeof folders.$inferSelect>) {
  const normQ = normalizeText(query.replace(/^(?:مجلد|المجلد|فولدر|الفولدر|folder)\s+/i, ""));
  if (!normQ) return null;
  const exact = allFolders.find((f) => normalizeText(f.name) === normQ);
  if (exact) return exact;
  const sub = allFolders.find((f) => normalizeText(f.name).includes(normQ));
  if (sub) return sub;
  const fuse = new Fuse(allFolders, { keys: ["name"], threshold: 0.48 });
  return fuse.search(query)[0]?.item ?? null;
}

function findBestPlaylist(query: string, allPlaylists: Array<typeof playlists.$inferSelect>) {
  const normQ = normalizeText(
    query.replace(/^(?:قائمه|القائمه|قائمه التشغيل|بلاي\s*ليست|بلايليست|playlist)\s+/i, "")
  );
  if (!normQ) return null;
  const exact = allPlaylists.find((p) => normalizeText(p.name) === normQ);
  if (exact) return exact;
  const sub = allPlaylists.find((p) => normalizeText(p.name).includes(normQ));
  if (sub) return sub;
  const fuse = new Fuse(allPlaylists, { keys: ["name"], threshold: 0.48 });
  return fuse.search(query)[0]?.item ?? null;
}

function detectTabFromText(raw: string): AppTab | null {
  const n = normalizeText(raw);
  const map: Array<[RegExp, AppTab]> = [
    [/رئيسيه|home|hub/, "home"],
    [/مشغل|musicbox|player|now playing/, "player"],
    [/فنان|مطرب|مغني|artist/, "artists"],
    [/البوم|album/, "albums"],
    [/قوائم|قوايم|بلاي|playlist/, "playlists"],
    [/مجلد|فولدر|folder/, "folders"],
    [/فيديو|افلام|video|clip/, "videos"],
    [/صور|معرض|image|photo|gallery|time machine/, "images"],
    [/مستند|وثائق|وثايق|ملفات نصيه|pdf|doc|document/, "documents"],
    [/مفضله|سجل|favorite|history/, "favorites"],
    [/معادل|اكولايزر|equalizer|\beq\b/, "equalizer"],
    [/تخزين|مساحه|صلاحيات|opfs|storage|setting|اعدادات/, "storage"],
    [/سله|محذوفات|مهملات|trash|bin/, "trash"],
    [/ذكاء|بولار|\bai\b|polar/, "ai"],
    [/اغاني|موسيقي|صوتيات|song|music|track/, "songs"],
  ];
  for (const [re, tab] of map) {
    if (re.test(n)) return tab;
  }
  return null;
}

function detectEqPresetFromText(raw: string): string | null {
  const n = normalizeText(raw);
  const pairs: Array<[RegExp, string]> = [
    [/بيس عميق|deep bass|bass/, "deep_bass"],
    [/هيب هوب|hip\s*hop|rap|راب/, "hiphop"],
    [/ميتال|heavy metal|metal/, "metal"],
    [/كلاسيك|classical/, "classical"],
    [/دانس|الكترونيك|dance|edm/, "dance"],
    [/جاز|jazz/, "jazz"],
    [/روك|rock/, "rock"],
    [/بوب|pop/, "pop"],
    [/فولك|folk/, "folk"],
    [/صوتي|بودكاست|vocal|voice|podcast/, "vocal"],
    [/مسطح|فلات|flat/, "flat"],
    [/عادي|طبيعي|افتراضي|normal|default/, "normal"],
  ];
  for (const [re, key] of pairs) {
    if (re.test(n)) return key;
  }
  return null;
}

export async function executePolarCommand(
  rawInput: string,
  attachedCoverUrl?: string | null
): Promise<AiExecutionResult> {
  await ensureSystemDefaults();

  const classification = classifyCommand(rawInput);
  const isAr = classification.detectedLang === "ar";
  const actions: AiClientAction[] = [];

  const [mediaRows, folderRows, playlistRows, stateRows] = await Promise.all([
    db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt)),
    db.select().from(folders).orderBy(asc(folders.sortOrder), desc(folders.createdAt)),
    db.select().from(playlists).orderBy(asc(playlists.sortOrder), desc(playlists.createdAt)),
    db.select().from(playbackState).where(eq(playbackState.id, "default")).limit(1),
  ]);

  const allMedia = mediaRows.map(serializeMediaFile);
  const activeMedia = allMedia.filter((m) => !m.isTrashed);
  const trashedMedia = allMedia.filter((m) => m.isTrashed);
  const state = stateRows[0];

  const msg = (ar: string, en: string) => (isAr ? ar : en);

  if (classification.directAnswer) {
    return {
      reply: classification.directAnswer,
      classification,
      actions,
    };
  }

  switch (classification.intent) {
    case "greeting": {
      const name = state?.userName || (isAr ? "صديقي" : "friend");
      return {
        reply: msg(
          `أهلاً بك يا ${name}! أنا Polar.ai — وكيلك الذكي المحلي بالكامل (مزوّد بـ ${classification.corpusStats.totalCommands.toLocaleString()} أمر بقاعدة معرفة ${classification.corpusStats.sizeMB} MB). يمكنني تعديل أسماء وأغلفة وبيانات أي ملف، النقل والحذف والاسترجاع، إنشاء المجلدات وقوائم التشغيل، ضبط مؤقت النوم والمعادل الصوتي، وتنظيم مكتبتك تلقائياً. كيف أساعدك؟`,
          `Hello ${name}! I'm Polar.ai — your 100% local AI agent powered by ${classification.corpusStats.totalCommands.toLocaleString()} commands (${classification.corpusStats.sizeMB} MB knowledge base). I can rename/move/delete/restore files, change covers and metadata, manage folders & playlists, control playback, sleep timer, and EQ. How can I help?`
        ),
        classification,
        actions,
      };
    }

    case "help_capabilities": {
      return {
        reply: msg(
          `إليك أبرز قدراتي المحلية (${classification.corpusStats.totalCommands.toLocaleString()} أمر · ${classification.corpusStats.sizeMB} MB مع تصحيح تلقائي للأخطاء الإملائية واللهجات):\n` +
            `• **تعديل الملفات**: «غير اسم "القديم" إلى "الجديد"» · «غير غلاف "الأغنية" بصورة "الغلاف"» · «عدل الفنان "الأغنية" إلى "الاسم"»\n` +
            `• **النقل والحذف الآمن**: «انقل "الملف" إلى مجلد "العمل"» · «احذف "الملف"» · «استرجع "الملف"» · «افرغ سلة المحذوفات»\n` +
            `• **التنظيم الذكي**: «رتب كل الملفات حسب النوع» · «رتب الأغاني حسب الفنان» · «ابحث عن الملفات المكررة»\n` +
            `• **المجلدات والقوائم**: «أنشئ مجلد "دراسة"» · «أنشئ قائمة تشغيل "هادئ"» · «أضف "الأغنية" إلى قائمة "هادئ"»\n` +
            `• **التشغيل والمؤقت الدائم**: «شغل "الأغنية"» · «مؤقت نوم 30 دقيقة» · «كرر الأغنية» · «عشوائي» · «السرعة 1.5x»\n` +
            `• **الصوت والفيديو**: «المعادل بيس عميق» · «ضخم الصوت 180%» · «الإضاءة 120%» · «نافذة عائمة» · «دور الفيديو»\n` +
            `• **المستندات والإحصائيات**: «لخص "المستند"» · «إحصائيات المكتبة» · «حالة التخزين» · «اربط مجلد من الجهاز»`,
          `Here are my local capabilities (${classification.corpusStats.totalCommands.toLocaleString()} commands · ${classification.corpusStats.sizeMB} MB with fuzzy typo correction):\n` +
            `• **File Editing**: rename "old" to "new" · change cover of "song" to "photo" · set artist of "song" to "name"\n` +
            `• **Move & Safe Trash**: move "file" to "folder" · delete "file" · restore "file" · empty trash\n` +
            `• **Smart Automation**: organize all files by type · organize music by artist · find duplicates\n` +
            `• **Folders & Playlists**: create folder "Work" · create playlist "Chill" · add "song" to playlist "Chill"\n` +
            `• **Playback & Persistent Timer**: play "song" · sleep timer 30 minutes · repeat one · shuffle · speed 1.5x\n` +
            `• **Audio & Video**: set eq to deep bass · boost volume 180% · brightness 120% · floating window · rotate video`
        ),
        classification,
        actions,
      };
    }

    case "rename_file": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:غير|غبر|تغيير|تغير|عدل|تعديل|اعد تسميه|إعادة تسمية|اعاده تسميه|سمي|سمّي|بدل|خلي|اجعل|rename|retitle|change name of|change the name of|edit name of|change title of)\s*(?:اسم|اسسم|اسن|عنوان|name of|title of)?\s*(?:الملف|ملف|الأغنية|الاغنيه|اغنية|الفيديو|فيديو|الصورة|صورة|المستند|مستند|المقطع|التراك|file|song|track|video|image|doc)?\s*/i
      );
      if (!target) {
        return {
          reply: msg(
            `لإعادة تسمية ملف، اكتب مثلاً: غير اسم "الاسم القديم" إلى "الاسم الجديد"`,
            `To rename a file, type e.g.: rename "old name" to "new name"`
          ),
          classification,
          actions,
        };
      }
      const file = findBestMedia(source, activeMedia, state?.activeMediaId);
      if (!file) {
        return {
          reply: msg(
            `لم أجد ملفاً يطابق «${source}» في مكتبتك. تأكد من استيراد الملف أو اكتب جزءاً من اسمه.`,
            `Couldn't find a file matching "${source}" in your library.`
          ),
          classification,
          actions,
        };
      }
      const cleanNew = sanitizeFileName(target);
      await db
        .update(mediaFiles)
        .set({ title: cleanNew, updatedAt: new Date() })
        .where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تمت إعادة تسمية «${file.title}» إلى «${cleanNew}» بنجاح.`,
          `Renamed "${file.title}" to "${cleanNew}" successfully.`
        ),
        classification,
        actions,
        matchedFiles: [{ id: file.id, title: cleanNew, category: file.category, artist: file.artist, coverUrl: file.coverUrl }],
      };
    }

    case "delete_file": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:احذف|احدف|حذف|امسح|مسح|شيل|ازل|إزالة|ازاله|ارمي|تخلص من|delete|remove|trash|erase|del)\s*(?:الملف|ملف|الأغنية|الاغنيه|اغنية|الفيديو|فيديو|الصورة|صورة|المستند|مستند|المقطع|التراك|file|song|track|video|image|doc)?\s*/i
      );
      const file = findBestMedia(target, activeMedia, state?.activeMediaId);
      if (!file) {
        return {
          reply: msg(
            `لم أعثر على ملف باسم «${target || "..."}» لحذفه. مثال: احذف "اسم الملف".`,
            `Could not find "${target || "..."}" to delete. Example: delete "file name".`
          ),
          classification,
          actions,
        };
      }
      await db
        .update(mediaFiles)
        .set({ isTrashed: true, trashedAt: new Date(), updatedAt: new Date() })
        .where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تم نقل «${file.title}» إلى سلة المحذوفات بأمان. يمكنك استرجاعه في أي وقت بقول: استرجع "${file.title}".`,
          `Moved "${file.title}" to Trash. Restore anytime with: restore "${file.title}".`
        ),
        classification,
        actions,
      };
    }

    case "permanent_delete": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:احذف نهائيا|احذف نهائياً|امسح نهائيا|امسح بالكامل|حذف نهائي|permanently delete|delete forever|purge|hard delete)\s*(?:الملف|ملف|الأغنية|الفيديو|الصورة|المستند|file|song|video)?\s*/i
      );
      const file = findBestMedia(target, [...trashedMedia, ...activeMedia]);
      if (!file) {
        return {
          reply: msg(`لم أجد ملفاً باسم «${target}» لحذفه نهائياً.`, `Couldn't find "${target}" to permanently delete.`),
          classification,
          actions,
        };
      }
      if (file.vaultFileName) {
        try {
          const p = resolveSafePath(VAULT_DIR, file.vaultFileName);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
      await db.delete(mediaFiles).where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تم حذف «${file.title}» نهائياً من النظام.`, `Permanently deleted "${file.title}".`),
        classification,
        actions,
      };
    }

    case "restore_file": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:استرجع|استرجاع|رجع|استعد|استعادة|تراجع عن حذف|طلع من السلة|استرد|restore|recover|undelete|untrash|undo delete)\s*(?:الملف|ملف|الأغنية|الفيديو|الصورة|المستند|file|song|video)?\s*/i
      );
      if (trashedMedia.length === 0) {
        return {
          reply: msg("سلة المحذوفات فارغة حالياً.", "The trash bin is currently empty."),
          classification,
          actions,
        };
      }
      const file = target ? findBestMedia(target, trashedMedia) ?? trashedMedia[0] : trashedMedia[0];
      await db
        .update(mediaFiles)
        .set({ isTrashed: false, trashedAt: null, updatedAt: new Date() })
        .where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تم استرجاع «${file.title}» بنجاح إلى المكتبة.`, `Restored "${file.title}" back to your library.`),
        classification,
        actions,
      };
    }

    case "empty_trash": {
      if (trashedMedia.length === 0) {
        return {
          reply: msg("سلة المحذوفات فارغة بالفعل.", "Trash is already empty."),
          classification,
          actions,
        };
      }
      for (const f of trashedMedia) {
        if (f.vaultFileName) {
          try {
            const p = resolveSafePath(VAULT_DIR, f.vaultFileName);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {
            // ignore
          }
        }
      }
      await db.delete(mediaFiles).where(eq(mediaFiles.isTrashed, true));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تم إفراغ سلة المحذوفات وحذف ${trashedMedia.length} ملف نهائياً.`,
          `Emptied trash and permanently removed ${trashedMedia.length} file(s).`
        ),
        classification,
        actions,
      };
    }

    case "move_file": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:انقل|انغل|نقل|حرك|تحريك|ودي|حول مكان|غير مكان|غير مجلد|move|relocate|transfer|mv)\s*(?:الملف|ملف|الأغنية|الفيديو|الصورة|المستند|file|song|video|image|doc)?\s*/i
      );
      const file = findBestMedia(source, activeMedia, state?.activeMediaId);
      if (!file) {
        return {
          reply: msg(
            `لم أعثر على الملف «${source}». مثال: انقل "اسم الملف" إلى مجلد "الموسيقى".`,
            `Couldn't find file "${source}". Example: move "file name" to "Music".`
          ),
          classification,
          actions,
        };
      }
      if (!target) {
        return {
          reply: msg(
            `إلى أي مجلد تريد نقل «${file.title}»؟ مثال: انقل "${file.title}" إلى مجلد "اسم المجلد".`,
            `Which folder should I move "${file.title}" to?`
          ),
          classification,
          actions,
        };
      }
      let folder = findBestFolder(target, folderRows);
      if (!folder) {
        // Automatically create the requested folder for seamless intelligence!
        const newId = generateId("fld");
        const cleanFolder = sanitizeFileName(target.replace(/^(?:مجلد|فولدر|folder)\s+/i, ""));
        const [created] = await db
          .insert(folders)
          .values({ id: newId, name: cleanFolder, sourceType: "vault", color: "#38bdf8" })
          .returning();
        folder = created;
      }
      await db
        .update(mediaFiles)
        .set({ folderId: folder.id, updatedAt: new Date() })
        .where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تم نقل «${file.title}» إلى مجلد «${folder.name}» بنجاح.`,
          `Moved "${file.title}" to folder "${folder.name}".`
        ),
        classification,
        actions,
      };
    }

    case "change_cover": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:غير|تغيير|عدل|تعديل|ضع|حط|بدل|حدث|عين|اضف|change|set|update|replace|edit)\s*(?:صورة|صوره)?\s*(?:غلاف|الغلاف|كفر|الكفر|الصورة المصغرة|cover of|cover art of|cover|thumbnail of|artwork of)\s*(?:الأغنية|الملف|الفيديو|المقطع|song|file|track|video)?\s*/i
      );
      const file = findBestMedia(source, activeMedia, state?.activeMediaId);
      if (!file) {
        return {
          reply: msg(
            `لم أجد الملف المطلوب تغيير غلافه. مثال: غير غلاف "اسم الأغنية" إلى "اسم الصورة" أو أرفق صورة من زر الصورة.`,
            `Couldn't find the target file. Example: change cover of "song" to "image name".`
          ),
          classification,
          actions,
        };
      }
      let newCover: string | null = attachedCoverUrl ?? null;
      if (!newCover && target) {
        const images = activeMedia.filter((m) => m.category === "image" || Boolean(m.coverUrl));
        const imgMatch = findBestMedia(target, images);
        if (imgMatch?.coverUrl) {
          newCover = imgMatch.coverUrl;
        }
      }
      if (!newCover) {
        return {
          reply: msg(
            `حددت الملف «${file.title}». يرجى ذكر اسم صورة موجودة في مكتبتك (مثال: غير غلاف "${file.title}" بصورة "اسم الصورة") أو إرفاق صورة عبر أيقونة الغلاف في مربع الكتابة.`,
            `Found "${file.title}". Please specify an image from your library or attach a cover image.`
          ),
          classification,
          actions,
        };
      }
      await db
        .update(mediaFiles)
        .set({ coverUrl: newCover, updatedAt: new Date() })
        .where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تم تحديث صورة الغلاف لـ «${file.title}» بنجاح!`, `Updated cover art for "${file.title}"!`),
        classification,
        actions,
        matchedFiles: [{ id: file.id, title: file.title, category: file.category, artist: file.artist, coverUrl: newCover }],
      };
    }

    case "remove_cover": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:احذف|ازل|امسح|شيل|remove|delete|clear)\s*(?:صورة)?\s*(?:غلاف|الغلاف|كفر|الكفر|cover of|cover|thumbnail of)\s*/i
      );
      const file = findBestMedia(target, activeMedia, state?.activeMediaId);
      if (!file) {
        return { reply: msg(`لم أجد الملف «${target}».`, `File "${target}" not found.`), classification, actions };
      }
      await db.update(mediaFiles).set({ coverUrl: null, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تمت إزالة الغلاف من «${file.title}».`, `Removed cover art from "${file.title}".`),
        classification,
        actions,
      };
    }

    case "edit_artist":
    case "edit_album":
    case "edit_genre":
    case "edit_year":
    case "edit_lyrics":
    case "add_tag": {
      const fieldLabelAr: Record<string, string> = {
        edit_artist: "الفنان",
        edit_album: "الألبوم",
        edit_genre: "النوع",
        edit_year: "السنة",
        edit_lyrics: "الكلمات",
        add_tag: "الوسم",
      };
      const { source, target } = extractPair(
        rawInput,
        /^(?:غير|عدل|تعديل|عين|خلي|حدث|اضف|حط|ضع|change|set|edit|update|add)\s*(?:اسم)?\s*(?:فنان|الفنان|مطرب|المطرب|مغني|المغني|البوم|الالبوم|الألبوم|نوع|النوع|تصنيف|التصنيف|سنه|السنه|السنة|كلمات|الكلمات|وسم|تاج|artist|album|genre|year|lyrics|tag)\s*(?:لـ|ل|للأغنية|للملف|of|to|for)?\s*/i
      );
      const file = findBestMedia(source, activeMedia, state?.activeMediaId);
      if (!file || !target) {
        return {
          reply: msg(
            `مثال للتنفيذ: عدل ${fieldLabelAr[classification.intent]} "اسم الملف" إلى "القيمة الجديدة"`,
            `Example: set ${classification.intent.replace("edit_", "")} of "file name" to "new value"`
          ),
          classification,
          actions,
        };
      }
      if (classification.intent === "edit_artist") {
        await db.update(mediaFiles).set({ artist: target, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
      } else if (classification.intent === "edit_album") {
        await db.update(mediaFiles).set({ album: target, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
      } else if (classification.intent === "edit_genre") {
        await db.update(mediaFiles).set({ genre: target, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
      } else if (classification.intent === "edit_year") {
        const y = parseInt(target, 10);
        if (!Number.isNaN(y) && y >= 1900 && y <= 2100) {
          await db.update(mediaFiles).set({ year: y, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
        }
      } else if (classification.intent === "edit_lyrics") {
        await db.update(mediaFiles).set({ lyrics: target, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
      } else if (classification.intent === "add_tag") {
        const nextTags = Array.from(new Set([...file.tags, target.trim()]));
        await db
          .update(mediaFiles)
          .set({ tagsJson: JSON.stringify(nextTags), updatedAt: new Date() })
          .where(eq(mediaFiles.id, file.id));
      }
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تم تحديث ${fieldLabelAr[classification.intent]} للملف «${file.title}» إلى «${target}».`,
          `Updated ${classification.intent.replace("edit_", "").replace("add_", "")} of "${file.title}" to "${target}".`
        ),
        classification,
        actions,
      };
    }

    case "toggle_favorite": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:اضف للمفضلة|أضف إلى المفضلة|حط في المفضلة|فضل|اعجبني|نجم|ضع نجمة على|شيل من المفضلة|ازل من المفضلة|favorite|add to favorites|unfavorite|remove from favorites|star|like)\s*/i
      );
      const file = findBestMedia(target, activeMedia, state?.activeMediaId);
      if (!file) {
        actions.push({ type: "NAVIGATE_TAB", payload: { tab: "favorites" } });
        return {
          reply: msg(`تم فتح قسم المفضلة (${activeMedia.filter((m) => m.isFavorite).length} ملف).`, `Opened Favorites (${activeMedia.filter((m) => m.isFavorite).length} files).`),
          classification,
          actions,
        };
      }
      const forceRemove = /(?:شيل|ازل|احذف|unfavorite|remove)/i.test(rawInput);
      const nextFav = forceRemove ? false : !file.isFavorite;
      await db.update(mediaFiles).set({ isFavorite: nextFav, updatedAt: new Date() }).where(eq(mediaFiles.id, file.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: nextFav
          ? msg(`تمت إضافة «${file.title}» إلى المفضلة ★`, `Added "${file.title}" to Favorites ★`)
          : msg(`تمت إزالة «${file.title}» من المفضلة.`, `Removed "${file.title}" from Favorites.`),
        classification,
        actions,
      };
    }

    case "file_info": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:معلومات|تفاصيل|خصائص|مواصفات|كم حجم|ما هو حجم|كم مدة|افحص|info about|details of|properties of|metadata of|inspect)\s*(?:الملف|ملف|الأغنية|الفيديو|الصورة|المستند|file|song|video)?\s*/i
      );
      const file = findBestMedia(target, activeMedia, state?.activeMediaId);
      if (!file) {
        return { reply: msg(`لم أجد ملفاً يطابق «${target}».`, `No file matched "${target}".`), classification, actions };
      }
      const folderName = folderRows.find((f) => f.id === file.folderId)?.name || "—";
      const lines = isAr
        ? [
            `**${file.title}** (${file.extension.toUpperCase() || file.category})`,
            `• الاسم الأصلي: ${file.originalName}`,
            `• النوع: ${file.category} · التخزين: ${file.storageMode}`,
            `• الحجم: ${formatBytes(file.sizeBytes)}${file.durationSec ? ` · المدة: ${formatDuration(file.durationSec)}` : ""}`,
            file.artist ? `• الفنان: ${file.artist}${file.album ? ` · الألبوم: ${file.album}` : ""}` : "",
            file.width && file.height ? `• الأبعاد: ${file.width}×${file.height}` : "",
            `• المجلد: ${folderName} · مرات التشغيل: ${file.playCount}`,
          ].filter(Boolean)
        : [
            `**${file.title}** (${file.extension.toUpperCase() || file.category})`,
            `• Original: ${file.originalName}`,
            `• Category: ${file.category} · Storage: ${file.storageMode}`,
            `• Size: ${formatBytes(file.sizeBytes)}${file.durationSec ? ` · Duration: ${formatDuration(file.durationSec)}` : ""}`,
            file.artist ? `• Artist: ${file.artist}${file.album ? ` · Album: ${file.album}` : ""}` : "",
            `• Folder: ${folderName} · Plays: ${file.playCount}`,
          ].filter(Boolean);
      return {
        reply: lines.join("\n"),
        classification,
        actions,
        matchedFiles: [{ id: file.id, title: file.title, category: file.category, artist: file.artist, coverUrl: file.coverUrl }],
      };
    }

    case "summarize_doc": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:لخص|تلخيص|اقرأ|قراءة|اعرض محتوى|ما محتوى|حلل نص|summarize|summary of|read content of)\s*(?:المستند|الملف|الوثيقة|document|file)?\s*/i
      );
      const docs = activeMedia.filter((m) => m.category === "document");
      const file = findBestMedia(target, docs.length ? docs : activeMedia, state?.activeDocId);
      if (!file) {
        return {
          reply: msg("لم أجد مستنداً مطابقاً في المكتبة.", "No matching document found in your library."),
          classification,
          actions,
        };
      }
      const textExts = new Set(["txt", "md", "markdown", "json", "csv", "xml", "yaml", "yml", "js", "ts", "tsx", "py", "html", "css", "sql", "log", "lrc", "srt", "vtt"]);
      if (file.storageMode === "vault" && file.vaultFileName && textExts.has(file.extension)) {
        try {
          const p = resolveSafePath(VAULT_DIR, file.vaultFileName);
          const content = fs.readFileSync(p, "utf8");
          const lines = content.split(/\r?\n/);
          const words = content.trim().split(/\s+/).filter(Boolean);
          const excerpt = content.slice(0, 650).trim();
          actions.push({ type: "OPEN_FILE", payload: { id: file.id } });
          return {
            reply: msg(
              `ملخص محلي للمستند **${file.title}** (${lines.length} سطر · ${words.length} كلمة · ${formatBytes(file.sizeBytes)}):\n\n${excerpt}${content.length > 650 ? "..." : ""}`,
              `Local summary of **${file.title}** (${lines.length} lines · ${words.length} words · ${formatBytes(file.sizeBytes)}):\n\n${excerpt}${content.length > 650 ? "..." : ""}`
            ),
            classification,
            actions,
          };
        } catch {
          // fallback
        }
      }
      actions.push({ type: "OPEN_FILE", payload: { id: file.id } });
      return {
        reply: msg(
          `تم فتح المستند «${file.title}» (${file.extension.toUpperCase()} · ${formatBytes(file.sizeBytes)}) في عارض المستندات المتقدم.`,
          `Opened "${file.title}" (${file.extension.toUpperCase()} · ${formatBytes(file.sizeBytes)}) in the Document Viewer.`
        ),
        classification,
        actions,
      };
    }

    case "batch_organize_type": {
      let moved = 0;
      for (const file of activeMedia) {
        const targetFolderId = getDefaultFolderIdForCategory(file.category);
        if (file.folderId !== targetFolderId) {
          await db
            .update(mediaFiles)
            .set({ folderId: targetFolderId, updatedAt: new Date() })
            .where(eq(mediaFiles.id, file.id));
          moved++;
        }
      }
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تم تنظيم المكتبة تلقائياً حسب النوع! تم نقل وترتيب ${moved} ملف داخل مجلداتها الرئيسية (الموسيقى، الفيديوهات، الصور، المستندات).`,
          `Auto-organized your library by type! Moved ${moved} file(s) into their default folders.`
        ),
        classification,
        actions,
      };
    }

    case "batch_organize_artist": {
      const songs = activeMedia.filter((m) => m.category === "audio" && m.artist.trim().length > 0);
      if (songs.length === 0) {
        return {
          reply: msg("لا توجد مقاطع صوتية تحتوي على اسم فنان لتنظيمها بعد.", "No audio files with artist metadata found yet."),
          classification,
          actions,
        };
      }
      let createdFolders = 0;
      let moved = 0;
      const byName = new Map(folderRows.map((f) => [f.name.toLowerCase(), f.id]));
      for (const s of songs) {
        const artistName = s.artist.trim();
        let fid = byName.get(artistName.toLowerCase());
        if (!fid) {
          fid = generateId("fld");
          await db.insert(folders).values({
            id: fid,
            name: artistName,
            parentId: "fld_music",
            categoryHint: "audio",
            color: "#38bdf8",
            sourceType: "vault",
          });
          byName.set(artistName.toLowerCase(), fid);
          createdFolders++;
        }
        if (s.folderId !== fid) {
          await db.update(mediaFiles).set({ folderId: fid, updatedAt: new Date() }).where(eq(mediaFiles.id, s.id));
          moved++;
        }
      }
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(
          `تم تنظيم ${moved} أغنية حسب الفنان وإنشاء ${createdFolders} مجلد جديد داخل الموسيقى.`,
          `Organized ${moved} song(s) by artist and created ${createdFolders} new folder(s).`
        ),
        classification,
        actions,
      };
    }

    case "find_duplicates": {
      const groups = new Map<string, MediaFileItem[]>();
      for (const f of activeMedia) {
        const key = f.checksum || `${f.originalName.toLowerCase()}::${f.sizeBytes}`;
        const arr = groups.get(key) || [];
        arr.push(f);
        groups.set(key, arr);
      }
      const dupes = Array.from(groups.values()).filter((g) => g.length > 1);
      if (dupes.length === 0) {
        return {
          reply: msg("رائع! لا توجد أي ملفات مكررة في مكتبتك حالياً.", "Great! No duplicate files found in your library."),
          classification,
          actions,
        };
      }
      const summary = dupes
        .slice(0, 8)
        .map((g) => `• «${g[0].title}» (${g.length} نسخ · ${formatBytes(g[0].sizeBytes)})`)
        .join("\n");
      return {
        reply: msg(
          `تم العثور على ${dupes.length} مجموعة من الملفات المكررة:\n${summary}`,
          `Found ${dupes.length} duplicate file group(s):\n${summary}`
        ),
        classification,
        actions,
      };
    }

    case "create_folder": {
      const name = extractSingleTarget(
        rawInput,
        /^(?:انشئ|أنشئ|انشاء|إنشاء|اعمل|سوي|اضف|create|make|new|mkdir)\s*(?:مجلد|فولدر|folder|directory)\s*(?:جديد|new)?\s*(?:باسم|اسمه|called|named)?\s*/i
      );
      if (!name) {
        return {
          reply: msg(`اكتب اسم المجلد الجديد، مثال: أنشئ مجلد "مشاريعي"`, `Please provide a folder name, e.g.: create folder "Projects"`),
          classification,
          actions,
        };
      }
      const clean = sanitizeFileName(name);
      const id = generateId("fld");
      await db.insert(folders).values({ id, name: clean, sourceType: "vault", color: "#38bdf8" });
      actions.push({ type: "REFRESH_LIBRARY" }, { type: "NAVIGATE_TAB", payload: { tab: "folders" } });
      return {
        reply: msg(`تم إنشاء المجلد الجديد «${clean}» بنجاح.`, `Created folder "${clean}" successfully.`),
        classification,
        actions,
      };
    }

    case "rename_folder": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:غير|تغيير|عدل|تعديل|اعد تسميه|سمي|rename|change)\s*(?:اسم)?\s*(?:مجلد|المجلد|فولدر|الفولدر|folder|directory)\s*/i
      );
      const fld = findBestFolder(source, folderRows);
      if (!fld || !target) {
        return {
          reply: msg(`مثال: غير اسم مجلد "القديم" إلى "الجديد"`, `Example: rename folder "Old" to "New"`),
          classification,
          actions,
        };
      }
      const clean = sanitizeFileName(target);
      await db.update(folders).set({ name: clean, updatedAt: new Date() }).where(eq(folders.id, fld.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تمت إعادة تسمية المجلد «${fld.name}» إلى «${clean}».`, `Renamed folder "${fld.name}" to "${clean}".`),
        classification,
        actions,
      };
    }

    case "delete_folder": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:احذف|حذف|امسح|مسح|شيل|ازل|delete|remove|rmdir)\s*(?:مجلد|المجلد|فولدر|الفولدر|folder|directory)\s*/i
      );
      const fld = findBestFolder(target, folderRows);
      if (!fld) {
        return { reply: msg(`لم أجد مجلداً باسم «${target}».`, `Folder "${target}" not found.`), classification, actions };
      }
      if (fld.isSystem) {
        return {
          reply: msg(`المجلد «${fld.name}» مجلد أساسي للنظام ولا يمكن حذفه (يمكنك إعادة تسميته).`, `"${fld.name}" is a core system folder and cannot be deleted.`),
          classification,
          actions,
        };
      }
      await db.delete(folders).where(eq(folders.id, fld.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تم حذف المجلد «${fld.name}» مع الحفاظ على ملفاته داخل المكتبة.`, `Deleted folder "${fld.name}" (files remain safe in library).`),
        classification,
        actions,
      };
    }

    case "list_folders": {
      const list = folderRows
        .map((f) => {
          const count = activeMedia.filter((m) => m.folderId === f.id).length;
          return `• ${f.name} (${count})`;
        })
        .join("\n");
      actions.push({ type: "NAVIGATE_TAB", payload: { tab: "folders" } });
      return {
        reply: msg(`لديك ${folderRows.length} مجلدات:\n${list}`, `You have ${folderRows.length} folder(s):\n${list}`),
        classification,
        actions,
      };
    }

    case "link_device_folder": {
      actions.push({ type: "OPEN_FOLDER_PICKER" });
      return {
        reply: msg(
          "تم فتح نافذة ربط مجلد من الجهاز مباشرة (File System Access API) لقراءة وتشغيل ملفاتك في مكانها بدون نسخها.",
          "Opened the local device folder picker (File System Access API) for direct in-place access."
        ),
        classification,
        actions,
      };
    }

    case "import_files": {
      actions.push({ type: "OPEN_IMPORT" });
      return {
        reply: msg("تم فتح نافذة استيراد الملفات (موسيقى، فيديو، صور، مستندات).", "Opened the media & document import dialog."),
        classification,
        actions,
      };
    }

    case "create_playlist": {
      const name = extractSingleTarget(
        rawInput,
        /^(?:انشئ|أنشئ|انشاء|اعمل|سوي|اضف|كون|create|make|new|build)\s*(?:قائمة تشغيل|قائمه تشغيل|قائمة|قائمه|بلاي\s*ليست|بلايليست|playlist)\s*(?:جديدة|new)?\s*(?:باسم|اسمها|called|named)?\s*/i
      );
      if (!name) {
        return {
          reply: msg(`اكتب اسم قائمة التشغيل، مثال: أنشئ قائمة تشغيل "هادئ"`, `Provide a playlist name, e.g.: create playlist "Chill"`),
          classification,
          actions,
        };
      }
      const clean = sanitizeFileName(name);
      await db.insert(playlists).values({ id: generateId("pl"), name: clean, isSmart: false });
      actions.push({ type: "REFRESH_LIBRARY" }, { type: "NAVIGATE_TAB", payload: { tab: "playlists" } });
      return {
        reply: msg(`تم إنشاء قائمة التشغيل «${clean}» بنجاح.`, `Created playlist "${clean}".`),
        classification,
        actions,
      };
    }

    case "rename_playlist": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:غير|عدل|اعد تسميه|rename|change)\s*(?:اسم)?\s*(?:قائمة التشغيل|قائمه التشغيل|قائمة|بلاي\s*ليست|playlist)\s*/i
      );
      const pl = findBestPlaylist(source, playlistRows);
      if (!pl || !target) {
        return { reply: msg(`مثال: غير اسم قائمة "القديم" إلى "الجديد"`, `Example: rename playlist "Old" to "New"`), classification, actions };
      }
      const clean = sanitizeFileName(target);
      await db.update(playlists).set({ name: clean, updatedAt: new Date() }).where(eq(playlists.id, pl.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return { reply: msg(`تم تغيير اسم القائمة إلى «${clean}».`, `Renamed playlist to "${clean}".`), classification, actions };
    }

    case "delete_playlist": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:احذف|امسح|شيل|ازل|delete|remove)\s*(?:قائمة التشغيل|قائمه التشغيل|قائمة|بلاي\s*ليست|playlist)\s*/i
      );
      const pl = findBestPlaylist(target, playlistRows);
      if (!pl) return { reply: msg(`لم أجد القائمة «${target}».`, `Playlist "${target}" not found.`), classification, actions };
      if (pl.isSmart) {
        return { reply: msg(`القائمة «${pl.name}» قائمة ذكية أساسية ولا يمكن حذفها.`, `"${pl.name}" is a smart playlist and cannot be deleted.`), classification, actions };
      }
      await db.delete(playlists).where(eq(playlists.id, pl.id));
      actions.push({ type: "REFRESH_LIBRARY" });
      return { reply: msg(`تم حذف قائمة التشغيل «${pl.name}».`, `Deleted playlist "${pl.name}".`), classification, actions };
    }

    case "add_to_playlist": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:اضف|أضف|ضيف|حط|ضع|ادخل|add|put|save)\s*(?:الأغنية|الملف|المقطع|الفيديو|song|track|file)?\s*/i
      );
      const file = findBestMedia(source, activeMedia, state?.activeMediaId);
      if (!file) {
        return { reply: msg(`لم أجد الملف «${source}». مثال: أضف "الأغنية" إلى قائمة "الصباح"`, `Couldn't find "${source}".`), classification, actions };
      }
      let pl = findBestPlaylist(target, playlistRows.filter((p) => !p.isSmart));
      if (!pl && target) {
        const clean = sanitizeFileName(target.replace(/^(?:قائمة|قائمه|بلاي\s*ليست|playlist)\s*/i, ""));
        const [created] = await db.insert(playlists).values({ id: generateId("pl"), name: clean, isSmart: false }).returning();
        pl = created;
      }
      if (!pl) {
        return { reply: msg(`حدد اسم قائمة التشغيل المطلوبة.`, `Please specify the playlist name.`), classification, actions };
      }
      const existing = await db.select().from(playlistItems).where(eq(playlistItems.playlistId, pl.id));
      if (!existing.some((x) => x.mediaFileId === file.id)) {
        await db.insert(playlistItems).values({
          id: generateId("pli"),
          playlistId: pl.id,
          mediaFileId: file.id,
          position: existing.length,
        });
      }
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تمت إضافة «${file.title}» إلى قائمة «${pl.name}».`, `Added "${file.title}" to playlist "${pl.name}".`),
        classification,
        actions,
      };
    }

    case "remove_from_playlist": {
      const { source, target } = extractPair(
        rawInput,
        /^(?:احذف|ازل|شيل|امسح|remove|delete)\s*(?:الأغنية|الملف|song|track|file)?\s*/i
      );
      const file = findBestMedia(source, activeMedia, state?.activeMediaId);
      const pl = findBestPlaylist(target, playlistRows);
      if (!file || !pl) {
        return { reply: msg(`مثال: احذف "اسم الأغنية" من قائمة "اسم القائمة"`, `Example: remove "song" from playlist "name"`), classification, actions };
      }
      const rows = await db.select().from(playlistItems).where(eq(playlistItems.playlistId, pl.id));
      for (const r of rows) {
        if (r.mediaFileId === file.id) {
          await db.delete(playlistItems).where(eq(playlistItems.id, r.id));
        }
      }
      actions.push({ type: "REFRESH_LIBRARY" });
      return {
        reply: msg(`تمت إزالة «${file.title}» من قائمة «${pl.name}».`, `Removed "${file.title}" from "${pl.name}".`),
        classification,
        actions,
      };
    }

    case "play_playlist": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:شغل|تشغيل|play|start)\s*(?:قائمة التشغيل|قائمه التشغيل|قائمة|بلاي\s*ليست|playlist)\s*/i
      );
      const pl = findBestPlaylist(target, playlistRows);
      if (!pl) {
        actions.push({ type: "NAVIGATE_TAB", payload: { tab: "playlists" } });
        return { reply: msg(`لم أجد القائمة «${target}». تم فتح قوائم التشغيل.`, `Playlist "${target}" not found.`), classification, actions };
      }
      actions.push({ type: "PLAY_QUEUE", payload: { playlistId: pl.id } });
      return { reply: msg(`جارٍ تشغيل قائمة «${pl.name}»...`, `Playing playlist "${pl.name}"...`), classification, actions };
    }

    case "list_playlists": {
      const list = playlistRows.map((p) => `• ${p.name}${p.isSmart ? " (ذكية)" : ""}`).join("\n");
      actions.push({ type: "NAVIGATE_TAB", payload: { tab: "playlists" } });
      return { reply: msg(`قوائم التشغيل المتوفرة (${playlistRows.length}):\n${list}`, `Available playlists (${playlistRows.length}):\n${list}`), classification, actions };
    }

    case "play_media": {
      const target = extractSingleTarget(
        rawInput,
        /^(?:شغل|شغّل|تشغيل|افتح|فتح|اسمعني|سمعني|خليني اسمع|ابدأ تشغيل|play|open|watch|listen to|view)\s*(?:الأغنية|اغنية|الملف|ملف|الفيديو|فيديو|الصورة|صورة|المستند|مستند|المقطع|التراك|song|file|track|video|image|doc)?\s*/i
      );
      if (!target) {
        const firstAudio = activeMedia.find((m) => m.category === "audio");
        if (firstAudio) {
          actions.push({ type: "PLAY_FILE", payload: { id: firstAudio.id } });
          return { reply: msg(`جارٍ تشغيل «${firstAudio.title}».`, `Playing "${firstAudio.title}".`), classification, actions };
        }
        return { reply: msg("لا توجد ملفات في المكتبة بعد. استورد ملفاتك للبدء!", "Your library is empty. Import files to start!"), classification, actions };
      }
      const file = findBestMedia(target, activeMedia);
      if (!file) {
        // Check if user meant navigating to a tab (e.g. "افتح المجلدات")
        const tab = detectTabFromText(rawInput);
        if (tab) {
          actions.push({ type: "NAVIGATE_TAB", payload: { tab } });
          return { reply: msg(`تم الانتقال إلى قسم ${tab}.`, `Navigated to ${tab}.`), classification, actions };
        }
        return { reply: msg(`لم أجد ملفاً باسم «${target}» في مكتبتك.`, `Couldn't find "${target}" in your library.`), classification, actions };
      }
      actions.push({ type: file.category === "audio" ? "PLAY_FILE" : "OPEN_FILE", payload: { id: file.id } });
      return {
        reply: msg(`تم فتح وتشغيل «${file.title}».`, `Opening "${file.title}".`),
        classification,
        actions,
        matchedFiles: [{ id: file.id, title: file.title, category: file.category, artist: file.artist, coverUrl: file.coverUrl }],
      };
    }

    case "pause_media":
      actions.push({ type: "PAUSE" });
      return { reply: msg("تم إيقاف التشغيل مؤقتاً.", "Playback paused."), classification, actions };

    case "resume_media":
      actions.push({ type: "RESUME" });
      return { reply: msg("تم استئناف التشغيل.", "Playback resumed."), classification, actions };

    case "next_track":
      actions.push({ type: "NEXT" });
      return { reply: msg("تم الانتقال إلى المقطع التالي.", "Skipped to the next track."), classification, actions };

    case "prev_track":
      actions.push({ type: "PREV" });
      return { reply: msg("تم الرجوع إلى المقطع السابق.", "Returned to the previous track."), classification, actions };

    case "seek_forward": {
      const n = extractNumber(rawInput) ?? 15;
      const secs = /دقيق|min/i.test(rawInput) ? n * 60 : n;
      actions.push({ type: "SEEK_DELTA", payload: { deltaSec: secs } });
      return { reply: msg(`تم تقديم التشغيل بمقدار ${secs} ثانية.`, `Seeked forward ${secs} seconds.`), classification, actions };
    }

    case "seek_backward": {
      const n = extractNumber(rawInput) ?? 15;
      const secs = /دقيق|min/i.test(rawInput) ? n * 60 : n;
      actions.push({ type: "SEEK_DELTA", payload: { deltaSec: -secs } });
      return { reply: msg(`تم إرجاع التشغيل بمقدار ${secs} ثانية.`, `Rewound ${secs} seconds.`), classification, actions };
    }

    case "set_volume": {
      let val = extractNumber(rawInput);
      if (val === null) {
        if (/نص|half/i.test(rawInput)) val = 50;
        else if (/اقصي|أقصى|عالآخر|max|full/i.test(rawInput)) val = 100;
        else val = 70;
      }
      const pct = Math.max(0, Math.min(100, Math.round(val)));
      await db.update(playbackState).set({ volume: pct / 100, isMuted: pct === 0, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_VOLUME", payload: { volume: pct / 100 } });
      return { reply: msg(`تم ضبط مستوى الصوت على ${pct}%.`, `Volume set to ${pct}%.`), classification, actions };
    }

    case "volume_up":
      actions.push({ type: "VOLUME_DELTA", payload: { delta: 0.15 } });
      return { reply: msg("تم رفع مستوى الصوت.", "Volume increased."), classification, actions };

    case "volume_down":
      actions.push({ type: "VOLUME_DELTA", payload: { delta: -0.15 } });
      return { reply: msg("تم خفض مستوى الصوت.", "Volume decreased."), classification, actions };

    case "mute_audio":
      actions.push({ type: "TOGGLE_MUTE" });
      return { reply: msg("تم تبديل حالة كتم الصوت.", "Toggled audio mute."), classification, actions };

    case "set_volume_boost": {
      const val = Math.max(100, Math.min(200, Math.round(extractNumber(rawInput) ?? 150)));
      await db.update(playbackState).set({ volumeBoost: val, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_VOLUME_BOOST", payload: { boost: val } });
      return { reply: msg(`تم ضبط مضخم الصوت على ${val}%.`, `Volume booster set to ${val}%.`), classification, actions };
    }

    case "set_speed": {
      let spd = extractNumber(rawInput);
      if (spd === null) {
        if (/عادي|طبيعي|normal/i.test(rawInput)) spd = 1;
        else if (/بطئ|تبطيء|slow/i.test(rawInput)) spd = 0.75;
        else spd = 1.5;
      }
      spd = Math.max(0.25, Math.min(3, spd));
      await db.update(playbackState).set({ playbackRate: spd, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_SPEED", payload: { rate: spd } });
      return { reply: msg(`تم ضبط سرعة التشغيل على ${spd}x.`, `Playback speed set to ${spd}x.`), classification, actions };
    }

    case "set_repeat": {
      const n = normalizeText(rawInput);
      let mode: "off" | "all" | "one" = "all";
      if (/الغي|وقف|اطفي|موقوف|بدون|off|disable|turn off|none/.test(n)) mode = "off";
      else if (/واحد|الاغنيه|المقطع|الحالي|الفيديو|one|single|this/.test(n)) mode = "one";
      await db.update(playbackState).set({ repeatMode: mode, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_REPEAT", payload: { mode } });
      const labels = { off: msg("متوقف", "Off"), all: msg("تكرار الكل", "Repeat All"), one: msg("تكرار المقطع الحالي", "Repeat One") };
      return { reply: msg(`تم حفظ وضع التكرار الدائم: ${labels[mode]}.`, `Persistent repeat mode set to: ${labels[mode]}.`), classification, actions };
    }

    case "toggle_shuffle": {
      const next = !(state?.shuffle ?? false);
      await db.update(playbackState).set({ shuffle: next, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "TOGGLE_SHUFFLE", payload: { shuffle: next } });
      return {
        reply: next ? msg("تم تفعيل التشغيل العشوائي الدائم.", "Shuffle mode enabled.") : msg("تم إيقاف التشغيل العشوائي.", "Shuffle mode disabled."),
        classification,
        actions,
      };
    }

    case "set_sleep_timer": {
      if (/نهايه|نهاية|end of track|this song|بعد الاغنيه/i.test(normalizeText(rawInput))) {
        await db
          .update(playbackState)
          .set({ sleepTimerMode: "end_of_track", sleepTimerEndsAt: null, sleepTimerDurationMin: 0, updatedAt: new Date() })
          .where(eq(playbackState.id, "default"));
        actions.push({ type: "SET_SLEEP_TIMER", payload: { mode: "end_of_track", minutes: 0 } });
        return {
          reply: msg("تم ضبط مؤقت النوم لإيقاف التشغيل تلقائياً عند نهاية المقطع الحالي.", "Sleep timer set to stop at the end of the current track."),
          classification,
          actions,
        };
      }
      const minutes = Math.max(1, Math.min(720, Math.round(extractNumber(rawInput) ?? 30)));
      const endsAt = Date.now() + minutes * 60 * 1000;
      await db
        .update(playbackState)
        .set({ sleepTimerMode: "duration", sleepTimerEndsAt: endsAt, sleepTimerDurationMin: minutes, updatedAt: new Date() })
        .where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_SLEEP_TIMER", payload: { mode: "duration", minutes, endsAt } });
      return {
        reply: msg(
          `تم ضبط مؤقت النوم الدائم على ${minutes} دقيقة (محفوظ في قاعدة البيانات وسيبقى فعالاً حتى بعد إغلاق المتصفح أو الجهاز).`,
          `Persistent sleep timer set for ${minutes} minute(s) — saved across restarts.`
        ),
        classification,
        actions,
      };
    }

    case "cancel_sleep_timer": {
      await db
        .update(playbackState)
        .set({ sleepTimerMode: "none", sleepTimerEndsAt: null, sleepTimerDurationMin: 0, updatedAt: new Date() })
        .where(eq(playbackState.id, "default"));
      actions.push({ type: "CANCEL_SLEEP_TIMER" });
      return { reply: msg("تم إلغاء مؤقت النوم.", "Sleep timer cancelled."), classification, actions };
    }

    case "check_sleep_timer": {
      if (state?.sleepTimerMode === "end_of_track") {
        return { reply: msg("مؤقت النوم مضبوط على: التوقف بنهاية المقطع الحالي.", "Sleep timer is set to end of current track."), classification, actions };
      }
      if (state?.sleepTimerEndsAt && Number(state.sleepTimerEndsAt) > Date.now()) {
        const remSec = Math.ceil((Number(state.sleepTimerEndsAt) - Date.now()) / 1000);
        return {
          reply: msg(`الوقت المتبقي في مؤقت النوم: ${formatDuration(remSec)}.`, `Remaining sleep timer: ${formatDuration(remSec)}.`),
          classification,
          actions,
        };
      }
      return { reply: msg("لا يوجد مؤقت نوم نشط حالياً.", "No active sleep timer."), classification, actions };
    }

    case "set_eq_preset": {
      const preset = detectEqPresetFromText(rawInput);
      if (!preset) {
        actions.push({ type: "NAVIGATE_TAB", payload: { tab: "equalizer" } });
        return { reply: msg("تم فتح استوديو المعادل الصوتي (10 نطاقات).", "Opened 10-band Equalizer Studio."), classification, actions };
      }
      const pData = EQ_PRESETS[preset];
      await db
        .update(playbackState)
        .set({ eqEnabled: true, eqPreset: preset, eqBandsJson: JSON.stringify(pData.bands), updatedAt: new Date() })
        .where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_EQ_PRESET", payload: { preset, bands: pData.bands } });
      return {
        reply: msg(`تم تفعيل وضع المعادل الصوتي: ${pData.labelAr}.`, `Equalizer preset switched to: ${pData.labelEn}.`),
        classification,
        actions,
      };
    }

    case "set_bass": {
      let val = extractNumber(rawInput);
      if (val === null) val = /قلل|صفر|off|less/i.test(rawInput) ? 0 : 75;
      val = Math.max(0, Math.min(100, Math.round(val)));
      await db.update(playbackState).set({ bassBoost: val, eqEnabled: true, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_BASS", payload: { value: val } });
      return { reply: msg(`تم ضبط تعزيز البيس (Bass Boost) على ${val}%.`, `Bass boost set to ${val}%.`), classification, actions };
    }

    case "set_reverb": {
      let val = extractNumber(rawInput);
      if (val === null) val = /الغي|قلل|off|disable/i.test(rawInput) ? 0 : 45;
      val = Math.max(0, Math.min(100, Math.round(val)));
      await db.update(playbackState).set({ reverbLevel: val, virtualizer: Math.min(100, val + 15), eqEnabled: true, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_REVERB", payload: { value: val } });
      return { reply: msg(`تم ضبط الصدى والصوت المحيطي ثلاثي الأبعاد على ${val}%.`, `Reverb & 3D surround set to ${val}%.`), classification, actions };
    }

    case "set_brightness": {
      let val = extractNumber(rawInput);
      if (val === null) {
        if (/وطي|اخفض|قلل|dimmer|decrease|low/i.test(rawInput)) val = Math.max(20, (state?.brightness ?? 100) - 20);
        else if (/علي|ارفع|زود|brighter|increase|max/i.test(rawInput)) val = Math.min(180, (state?.brightness ?? 100) + 20);
        else val = 100;
      }
      val = Math.max(20, Math.min(180, Math.round(val)));
      await db.update(playbackState).set({ brightness: val, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_BRIGHTNESS", payload: { brightness: val } });
      return { reply: msg(`تم ضبط الإضاءة على ${val}%.`, `Brightness set to ${val}%.`), classification, actions };
    }

    case "set_aspect_ratio": {
      const n = rawInput.toLowerCase();
      let aspect = "fit";
      if (n.includes("16:9")) aspect = "16:9";
      else if (n.includes("4:3")) aspect = "4:3";
      else if (n.includes("21:9")) aspect = "21:9";
      else if (/تمديد|stretch/.test(n)) aspect = "stretch";
      else if (/ملء|fill/.test(n)) aspect = "fill";
      await db.update(playbackState).set({ videoAspect: aspect, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SET_ASPECT", payload: { aspect } });
      return { reply: msg(`تم تغيير نسبة أبعاد الفيديو إلى ${aspect}.`, `Video aspect ratio set to ${aspect}.`), classification, actions };
    }

    case "rotate_video":
      actions.push({ type: "ROTATE_VIDEO" });
      return { reply: msg("تم تدوير الفيديو 90 درجة.", "Rotated video by 90°."), classification, actions };

    case "toggle_pip":
      actions.push({ type: "TOGGLE_PIP" });
      return { reply: msg("تم تفعيل/تبديل النافذة العائمة (Floating Window).", "Toggled floating player window."), classification, actions };

    case "toggle_edge_lighting": {
      const next = !(state?.edgeLighting ?? true);
      await db.update(playbackState).set({ edgeLighting: next, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "TOGGLE_EDGE_LIGHTING", payload: { enabled: next } });
      return {
        reply: next ? msg("تم تفعيل إضاءة الحواف التفاعلية (Galaxy Edge Lighting).", "Enabled Galaxy Edge Lighting.") : msg("تم إيقاف إضاءة الحواف.", "Disabled Edge Lighting."),
        classification,
        actions,
      };
    }

    case "navigate_tab": {
      const tab = detectTabFromText(rawInput) ?? "home";
      actions.push({ type: "NAVIGATE_TAB", payload: { tab } });
      return { reply: msg(`تم الانتقال إلى قسم «${tab}».`, `Switched to "${tab}".`), classification, actions };
    }

    case "library_stats": {
      const audio = activeMedia.filter((m) => m.category === "audio");
      const video = activeMedia.filter((m) => m.category === "video");
      const image = activeMedia.filter((m) => m.category === "image");
      const doc = activeMedia.filter((m) => m.category === "document");
      const totalSize = activeMedia.reduce((a, b) => a + b.sizeBytes, 0);
      const totalDur = activeMedia.reduce((a, b) => a + b.durationSec, 0);
      const artists = new Set(audio.map((m) => m.artist.trim()).filter(Boolean));
      const albums = new Set(audio.map((m) => m.album.trim()).filter(Boolean));
      return {
        reply: msg(
          `إحصائيات مكتبتك الكاملة:\n` +
            `• إجمالي الملفات: **${activeMedia.length}** (${formatBytes(totalSize)})\n` +
            `• الموسيقى: ${audio.length} (${artists.size} فنان · ${albums.size} ألبوم)\n` +
            `• الفيديوهات: ${video.length} · الصور: ${image.length} · المستندات: ${doc.length}\n` +
            `• المجلدات: ${folderRows.length} · قوائم التشغيل: ${playlistRows.length}\n` +
            `• إجمالي مدة الوسائط: ${formatDuration(totalDur)} · في سلة المحذوفات: ${trashedMedia.length}`,
          `Library Statistics:\n` +
            `• Total Files: **${activeMedia.length}** (${formatBytes(totalSize)})\n` +
            `• Audio: ${audio.length} (${artists.size} artists · ${albums.size} albums)\n` +
            `• Videos: ${video.length} · Images: ${image.length} · Documents: ${doc.length}\n` +
            `• Folders: ${folderRows.length} · Playlists: ${playlistRows.length}\n` +
            `• Total Duration: ${formatDuration(totalDur)} · Trash: ${trashedMedia.length}`
        ),
        classification,
        actions,
      };
    }

    case "storage_status": {
      const disk = getVaultDiskUsage();
      const opfsCount = activeMedia.filter((m) => m.storageMode === "opfs").length;
      const localCount = activeMedia.filter((m) => m.storageMode === "local-handle").length;
      actions.push({ type: "NAVIGATE_TAB", payload: { tab: "storage" } });
      return {
        reply: msg(
          `حالة التخزين الدائم (بدون IndexedDB):\n` +
            `• الخزنة الدائمة (Vault + PostgreSQL): ${disk.fileCount} ملف (${formatBytes(disk.totalBytes)}) + أغلفة (${formatBytes(disk.coverBytes)})\n` +
            `• ملفات OPFS المحلية: ${opfsCount} ملف\n` +
            `• ملفات مربوطة مباشرة من الجهاز (بدون نسخ): ${localCount} ملف`,
          `Persistent Storage Status (Zero IndexedDB):\n` +
            `• Server Vault + PostgreSQL: ${disk.fileCount} file(s) (${formatBytes(disk.totalBytes)})\n` +
            `• OPFS Native Files: ${opfsCount}\n` +
            `• Direct In-Place Linked Files: ${localCount}`
        ),
        classification,
        actions,
      };
    }

    case "switch_language": {
      const lang = /انجليز|english|\ben\b/i.test(rawInput) ? "en" : /عرب|arabic|\bar\b/i.test(rawInput) ? "ar" : state?.language === "ar" ? "en" : "ar";
      await db.update(playbackState).set({ language: lang, updatedAt: new Date() }).where(eq(playbackState.id, "default"));
      actions.push({ type: "SWITCH_LANGUAGE", payload: { language: lang } });
      return {
        reply: lang === "ar" ? "تم تحويل لغة الواجهة إلى العربية." : "Switched interface language to English.",
        classification,
        actions,
      };
    }

    case "clear_chat": {
      await db.delete(aiMessages);
      actions.push({ type: "CLEAR_CHAT" });
      return {
        reply: msg("تم مسح سجل المحادثة وبدء جلسة جديدة.", "Chat history cleared."),
        classification,
        actions,
      };
    }

    case "search_media":
    default: {
      const query = extractSingleTarget(
        rawInput,
        /^(?:ابحث عن|دور على|دور علي|بحث عن|اوجد|فين|وين|اين|أين|جيبلي|طلع لي|search for|search|look for|where is|locate|find)\s*(?:أغنية|فيديو|صورة|مستند|ملف|فنان|ألبوم|song|video|image|doc|file)?\s*/i
      );
      if (!query || activeMedia.length === 0) {
        return {
          reply: activeMedia.length === 0
            ? msg(
                "مكتبتك فارغة حالياً! اضغط «استيراد ملفات» أو «ربط مجلد من الجهاز» لأبدأ في إدارة وتشغيل وتنظيم ملفاتك فوراً. يمكنك أيضاً كتابة «مساعدة» لرؤية جميع أوامري.",
                "Your library is currently empty! Click 'Import Files' or 'Link Device Folder' to get started, or type 'help' to see all commands."
              )
            : msg(
                "لم أفهم الأمر بدقة — اكتب «مساعدة» لعرض كل الأوامر، أو جرب مثلاً: «غير اسم الملف»، «مؤقت نوم 20 دقيقة»، «إحصائيات المكتبة».",
                "I didn't quite catch that — type 'help' for all commands, or try 'library stats' or 'sleep timer 20 minutes'."
              ),
          classification,
          actions,
        };
      }
      const fuse = new Fuse(activeMedia, {
        keys: ["title", "originalName", "artist", "album", "genre", "extension", "tags"],
        threshold: 0.45,
      });
      const hits = fuse.search(query).slice(0, 8).map((r) => r.item);
      if (hits.length === 0) {
        return {
          reply: msg(
            `لم أجد نتائج تطابق «${query}» في مكتبتك (${activeMedia.length} ملف). جرب كتابة «مساعدة» لاستعراض أوامر الذكاء المحلي.`,
            `No files matched "${query}" in your library (${activeMedia.length} files). Type "help" to see all commands.`
          ),
          classification,
          actions,
        };
      }
      return {
        reply: msg(
          `وجدت ${hits.length} نتيجة مطابقة لـ «${query}» (اضغط على أي ملف لفتحه أو تشغيله):`,
          `Found ${hits.length} result(s) matching "${query}":`
        ),
        classification,
        actions,
        matchedFiles: hits.map((h) => ({
          id: h.id,
          title: h.title,
          category: h.category,
          artist: h.artist,
          coverUrl: h.coverUrl,
        })),
      };
    }
  }
}
