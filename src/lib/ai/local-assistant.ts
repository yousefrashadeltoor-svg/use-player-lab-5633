/**
 * USE PLAYER — Local assistant engine (offline-capable)
 * ---------------------------------------------------------------------------
 * Runs entirely in the browser: no server, no cloud, no network. It is used
 * automatically whenever the server-side engine is unreachable (offline,
 * single-file build, or a backend error), so the assistant is never "dead".
 *
 * It understands Arabic (Fusha), Egyptian dialect, English and mixed text,
 * including common typos, filler words and anaphora ("دي", "اللي فات"...).
 */
import type { AiClientAction, MediaFileItem, PlaylistItemRecord } from "@/lib/types";

const AR_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

const FILLERS = new Set([
  "بقولك", "بقولك", "بص", "بصلي", "يعني", "يعم", "يسطا", "يا", "أه", "اه", "أيوة", "ايوه", "آه", "اهلا",
  "تمام", "لو سمحت", "ممكن", "اريد", "عايز", "عاوز", "ابغى", "ابي", "دوس", "لو", "دلوقتي", "الحين",
  "الآن", "الان", "دلوق", "كده", "كدا", "خالص", "برضو", "برضه", "فاهمني", "فاهم", "شوف", "روح",
  "the", "a", "an", "to", "of", "in", "on", "at", "for", "with", "please", "pls", "hey", "can", "you",
  "please", "just", "now", "PLS",
]);

const AR_STOP = new Set([
  "في", "من", "الى", "على", "عن", "مع", "هو", "هي", "هذا", "هذه", "دي", "ده", "اللي", "التي", "الذي",
  "يا", "لو", "سمحت", "فضلك", "ممكن", "اريد", "عايز", "الان", "دلوقتي", "فورا", "شكرا", "قم", "ب",
  "شغّل", "شغل", "تشغيل",
]);

/** Normalizes any input into comparable tokens. */
export function normalize(raw: string): string {
  let s = raw.toLowerCase();
  s = s.replace(/[٠-٩۰-۹]/g, (ch) => AR_DIGITS[ch] ?? ch);
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, ""); // tashkeel + tatweel
  s = s.replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
  s = s.replace(/[^\p{L}\p{N}\s.:+-]/gu, " ");
  return s.replace(/\s+/g, " ").trim();
}

function tokens(raw: string): string[] {
  return normalize(raw)
    .split(" ")
    .filter((w) => w.length > 1 && !FILLERS.has(w) && !AR_STOP.has(w));
}

/** Crude but effective singular/plural & prefix folding for Arabic. */
function stem(w: string): string {
  let x = w;
  if (x.startsWith("ال") && x.length > 4) x = x.slice(2);
  if (x.endsWith("ات") && x.length > 4) x = x.slice(0, -2);
  else if (x.endsWith("ون") && x.length > 4) x = x.slice(0, -2);
  else if (x.endsWith("ين") && x.length > 4) x = x.slice(0, -2);
  else if (x.endsWith("ه") && x.length > 4) x = x.slice(0, -1);
  else if (x.endsWith("س") && x.length > 4) x = x.slice(0, -1);
  return x;
}

export interface LocalAiContext {
  media: MediaFileItem[];
  playlists: PlaylistItemRecord[];
  lastMatched: Array<{ id: string; title: string; category: string; artist: string; coverUrl: string | null }>;
  lastIntent: string | null;
  language: "ar" | "en";
}

export interface LocalAiResult {
  reply: string;
  actions: AiClientAction[];
  intent: string;
  confidence: number;
  matchedFiles: Array<{ id: string; title: string; category: string; artist: string; coverUrl: string | null }>;
  thinking: string[];
}

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

const REPLIES: Record<string, string[]> = {
  play_any: ["تمام، شغّلتلك حاجة من المكتبة.", "يلا نشغّل حاجة — اختارتلك واحدة.", "شغلتلك أول حاجة لقيتها.", "أهي، راحت شغالة."],
  play_found: ["تمام، شغّلت «{t}».", "يلا، «{t}» شغالة دلوقتي.", "نفّذت: «{t}».", "تمام — «{t}» اشتغلت."],
  pause: ["وقفت التشغيل.", "تمام، وقّفنا.", "إيقاف مؤقت."],
  resume: ["كمّلنا التشغيل.", "رجّعنا نكمل.", "تمام، كمّل."],
  next: ["روّحت للالتالي.", "التالي يا باشا.", "انتقلت للملف اللي بعده."],
  prev: ["رجعت للسابق.", "السابق دلوقتي.", "انتقلت للملف اللي قبله."],
  seek: ["تمام، {d} في الملف الشغال.", "عدّلت الزمن {d}.", "تمام — {d}."],
  volume: ["عدّلت مستوى الصوت لـ {v}%.", "الصوت بقى {v}%.", "ضبطت الصوت على {v}%."],
  shuffle: ["فعّلت التشغيل العشوائي.", "عشوائي مفعّل دلوقتي."],
  repeat: ["فعّلت التكرار ({m}).", "التكرار بقى {m}."],
  playlist_create: ["عملتلك قائمة «{n}».", "تمام، القائمة «{n}» جاهزة."],
  playlist_add: ["ضفت الملف لقائمة التشغيل.", "تمام، اتضاف."],
  playlist_remove: ["شِلت الملف من القائمة من غير ما أحذفه.", "تمام، اتشال من القائمة."],
  restore: ["رجّعت «{t}» من المحذوفات.", "تمام، «{t}» رجعت تاني."],
  rename: ["غيّرت الاسم لـ «{t}».", "تمام، الاسم بقى «{t}»."],
  tab: ["فتحتلك صفحة {t}.", "تمام، رحت على {t}."],
  theme: ["بدّلت الثيم لـ {t}.", "تمام، المظهر بقى {t}."],
  sleep: ["ضبطت مؤقت النوم.", "تمام، المؤتش شغّال."],
  cancel: ["إلغينا العملية.", "تمام، معملناش حاجة."],
  help: ["أقدر أشغّل ملفات، أعمل قوائم، أغيّر الأسماء، أرجّع المحذوفات، أو أفتح أي صفحة — قولّي اللي عايزه.", "اطلب مني: «شغل أغنية لـ فلان»، «اعمل قائمة»، «رجع المحذوف»، «افتح الإعدادات»."],
  unknown: ["ملقتش أمر واضح — ممكن تعيد الصياغة؟", "مش فاهم قصدك بالظبط، جرّب بكلمة أبسط."],
};

function tpl(s: string, vars: Record<string, string>): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

interface IntentDef {
  intent: string;
  test: RegExp;
}

const INTENTS: IntentDef[] = [
  { intent: "cancel", test: /(ابطال|الغاء|امسح الاوامر|متعملش|متعملاش|لا قصدي|cancel|stop it|never ?mind)/ },
  { intent: "restore", test: /(رجع|استرجع|ارجع|رد|restor|bring back|undo)/ },
  { intent: "next", test: /(التالي|اللي بعده|البعده|next)/ },
  { intent: "prev", test: /(السابق|اللي قبله|prev|back)/ },
  { intent: "pause", test: /(وقف|قفل الصوت|إيقاف|ايقاف|pause|stop)/ },
  { intent: "resume", test: /(كممل|كمّل|شغّل تاني|شغل تاني|resume|continue|play again)/ },
  { intent: "seek", test: /(رجع|قدّم|قدم|ثانية|ثواني|دقيقة|seek|forward|rewind|\+ ?\d+|- ?\d+)/ },
  { intent: "volume", test: /(صوت|volume|اعلى|اعلي|اقل|اخفض|ارفع)/ },
  { intent: "shuffle", test: /(عشوائي|عشوائ|shuffle|random)/ },
  { intent: "repeat", test: /(تكرار|كرر|repeat)/ },
  { intent: "playlist_create", test: /(عمل قائمة|اعمل قائمة|انشئ قائمة|create playlist|new playlist|قائمة جديدة)/ },
  { intent: "playlist_add", test: /(ضيف|أضف|حط في القائمة|add to)/ },
  { intent: "playlist_remove", test: /(شيل|ازيل|امسح من القائمة|remove from)/ },
  { intent: "rename", test: /(غير الاسم|غيّر الاسم|سمّي|سمى|rename|edit the name)/ },
  { intent: "theme", test: /(ثيم|شكل المظهر|theme|غيّر المظهر|غير المظهر)/ },
  { intent: "sleep", test: /(مؤقت النوم|نايم|nm sleep|sleep timer)/ },
  { intent: "tab", test: /(افتح|روح|وديني|اذهب|open|go to|show me)/ },
  { intent: "play", test: /(شغل|شغّل|تشغيل|اعزف|استمع|play|put on|listen)/ },
];

function detectIntent(text: string): string {
  const n = normalize(text);
  for (const d of INTENTS) if (d.test.test(n) || d.test.test(text)) return d.intent;
  return "unknown";
}

function filterByQuery(media: MediaFileItem[], q: string): MediaFileItem[] {
  const qTok = tokens(q).map(stem);
  if (qTok.length === 0) return [];
  const scored: Array<{ m: MediaFileItem; score: number }> = [];
  for (const m of media) {
    if (m.isTrashed) continue;
    const hay = [m.title, m.originalName, m.artist, m.album, m.genre].filter(Boolean).join(" ");
    const hayTok = tokens(hay).map(stem);
    let score = 0;
    for (const t of qTok) {
      if (hayTok.some((h) => h === t)) score += 3;
      else if (hayTok.some((h) => h.startsWith(t) || t.startsWith(h))) score += 2;
      else if (hay.includes(t)) score += 1;
    }
    if (score > 0) scored.push({ m, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.m);
}

function categoryFromQuery(text: string): MediaFileItem["category"] | null {
  const n = normalize(text);
  if (/(فيديو|مقطع|فيلم|video|clip|movie)/.test(n)) return "video";
  if (/(صوره|صورة|صور|image|photo|picture)/.test(n)) return "image";
  if (/(كتاب|مستند|pdf|document|docx)/.test(n)) return "document";
  if (/(اغنيه|اغنية|اغاني|موسيق|صوت|song|music|audio|track)/.test(n)) return "audio";
  return null;
}

function firstNumber(text: string): number | null {
  const m = normalize(text).match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function toView(media: MediaFileItem[]) {
  return media.map((m) => ({ id: m.id, title: m.title, category: m.category, artist: m.artist, coverUrl: m.coverUrl }));
}

export function runLocalCommand(message: string, ctx: LocalAiContext): LocalAiResult {
  const started = performance.now();
  const thinking: string[] = [];
  const lang = ctx.language;
  const isAr = lang === "ar";
  const text = message.trim();
  const intent = detectIntent(text);
  thinking.push(isAr ? `تحليل النص: ${tokens(text).length} كلمة مفيدة` : `Parsed ${tokens(text).length} useful tokens`);
  thinking.push(isAr ? `النية المكتشفة: ${intent}` : `Detected intent: ${intent}`);

  const actions: AiClientAction[] = [];
  let matched: MediaFileItem[] = [];
  let confidence = 0.45;
  let reply = "";

  const live = ctx.media.filter((m) => !m.isTrashed);
  const cat = categoryFromQuery(text);

  // --- ambiguity resolution: "الأول", "التاني", "اللي مدته أطول" ---
  const ordinal = normalize(text).match(/( الاول | التاني | الثاني | الثالث | الاولى | الثانيه )/);
  const wantsChoice = /(الاول|التاني|الثاني|التالت|التالته|التالته|اللي بعده|اللي قبله|غيره|مش ده|مش هو)/.test(normalize(text));
  if (wantsChoice && ctx.lastMatched.length > 0) {
    let idx = 0;
    const n = normalize(text);
    if (/(التاني|الثاني|2)/.test(n)) idx = 1;
    if (/(التالت|الثالث|3)/.test(n)) idx = 2;
    if (/(الرابع|4)/.test(n)) idx = 3;
    const chosen = ctx.lastMatched[Math.min(idx, ctx.lastMatched.length - 1)];
    const target = live.find((m) => m.id === chosen.id);
    if (target) {
      actions.push({ type: "PLAY_FILE", payload: { id: target.id } } as AiClientAction);
      reply = tpl(pick(REPLIES.play_found), { t: target.title });
      confidence = 0.95;
      thinking.push(isAr ? `اختيار من ${ctx.lastMatched.length} خيارات → ${target.title}` : `Picked from ${ctx.lastMatched.length} options → ${target.title}`);
      return { reply, actions, intent: "play", confidence, matchedFiles: ctx.lastMatched, thinking };
    }
  }

  switch (intent) {
    case "play": {
      const query = text
        .replace(/(شغل|شغّل|تشغيل|اعزف|استمع|play|put on|listen to|any|اي|أي|كل|algo)/g, " ")
        .trim();
      const wantsAny = /(أي أغنية|اي اغنية|أي حاجة|اي حاجة|any thing|anything|something|random)/.test(normalize(text));

      let pool = filterByQuery(live, query);
      if (cat) pool = pool.filter((m) => m.category === cat);
      if (query === "" || wantsAny) {
        pool = live.filter((m) => (cat ? m.category === cat : m.category === "audio"));
      }

      if (pool.length === 0) {
        reply = isAr
          ? "ملقتش ملف مطابق في المكتبة. جرّب اسم أقصر أو استورد الملف الأول."
          : "No matching file in the library. Try a shorter name or import it first.";
        confidence = 0.5;
        thinking.push(isAr ? "لا نتائج بعد التصفية" : "No results after filtering");
        break;
      }

      if (pool.length === 1) {
        const target = pool[0];
        actions.push({ type: target.category === "document" ? "OPEN_FILE" : "PLAY_FILE", payload: { id: target.id } } as AiClientAction);
        reply = tpl(pick(REPLIES.play_found), { t: target.title });
        confidence = 0.93;
        thinking.push(isAr ? `مطابقة دقيقة واحدة → ${target.title}` : `Single exact match → ${target.title}`);
        matched = pool;
        break;
      }

      matched = pool.slice(0, 6);
      const top = pool[0];
      const second = pool[1];
      confidence = 0.72;
      thinking.push(isAr ? `${pool.length} مرشح — عرض الخيارات للمستخدم` : `${pool.length} candidates — asking the user to choose`);
      reply = isAr
        ? `لقيت ${pool.length} ملف مطابق. أيهم تحب؟\n1) ${top.title}${top.artist ? ` — ${top.artist}` : ""}\n2) ${second.title}${second.artist ? ` — ${second.artist}` : ""}${pool[2] ? `\n3) ${pool[2].title}` : ""}\n\nقولّي «الأول» أو «التاني» أو اذكر اسم أدق.`
        : `Found ${pool.length} matches. Which one?\n1) ${top.title}${top.artist ? ` — ${top.artist}` : ""}\n2) ${second.title}${second.artist ? ` — ${second.artist}` : ""}${pool[2] ? `\n3) ${pool[2].title}` : ""}\n\nSay "first", "second" or give a more precise name.`;
      break;
    }

    case "pause":
      actions.push({ type: "PAUSE", payload: {} } as AiClientAction);
      reply = pick(REPLIES.pause);
      confidence = 0.95;
      break;

    case "resume":
      actions.push({ type: "RESUME", payload: {} } as AiClientAction);
      reply = pick(REPLIES.resume);
      confidence = 0.95;
      break;

    case "next":
      actions.push({ type: "NEXT", payload: {} } as AiClientAction);
      reply = pick(REPLIES.next);
      confidence = 0.95;
      break;

    case "prev": {
      // "رجع أ" → restore a recently deleted file instead of seeking backwards
      const nameQ = text.replace(/(رجع|ارجع|استرجع|رد)/g, " ").trim();
      const candidates = filterByQuery(
        ctx.media.filter((m) => m.isTrashed),
        nameQ
      );
      if (nameQ && candidates.length > 0) {
        const target = candidates[0];
        actions.push({ type: "RESTORE_FILE", payload: { id: target.id } } as AiClientAction);
        reply = tpl(pick(REPLIES.restore), { t: target.title });
        confidence = 0.9;
        thinking.push(isAr ? `السياق: ملف محذوف → استعادة بدل الرجوع الزمني` : "Context: deleted file → restore instead of seek-back");
        matched = [target];
        break;
      }
      const num = firstNumber(text);
      if (num && /(ثانيه|ثانية|ثواني|d|s)/.test(normalize(text))) {
        actions.push({ type: "SEEK_DELTA", payload: { deltaSec: -num } } as AiClientAction);
        reply = tpl(pick(REPLIES.seek), { d: `-${num}s` });
        confidence = 0.9;
        break;
      }
      actions.push({ type: "PREV", payload: {} } as AiClientAction);
      reply = pick(REPLIES.prev);
      confidence = 0.9;
      break;
    }

    case "seek": {
      const num = firstNumber(text) ?? 10;
      const backward = /(رجع|ارجع|rewind|-)/.test(normalize(text)) && !/(قدّم|قدم|forward|\+)/.test(normalize(text));
      const delta = backward ? -num : num;
      actions.push({ type: "SEEK_DELTA", payload: { deltaSec: delta } } as AiClientAction);
      reply = tpl(pick(REPLIES.seek), { d: `${delta > 0 ? "+" : ""}${delta}s` });
      confidence = 0.9;
      break;
    }

    case "volume": {
      const num = firstNumber(text);
      if (num !== null) {
        const v = Math.max(0, Math.min(100, num > 1 ? num : Math.round(num * 100)));
        actions.push({ type: "SET_VOLUME", payload: { volume: v / 100 } } as AiClientAction);
        reply = tpl(pick(REPLIES.volume), { v: String(v) });
        confidence = 0.92;
      } else if (/(اكمل|اعلي|اعلي|زود|ارفع|up|louder)/.test(normalize(text))) {
        actions.push({ type: "VOLUME_DELTA", payload: { delta: 0.1 } } as AiClientAction);
        reply = isAr ? "رفعت الصوت شوية." : "Volume up.";
        confidence = 0.85;
      } else {
        actions.push({ type: "VOLUME_DELTA", payload: { delta: -0.1 } } as AiClientAction);
        reply = isAr ? "خفّفت الصوت شوية." : "Volume down.";
        confidence = 0.85;
      }
      break;
    }

    case "shuffle":
      actions.push({ type: "TOGGLE_SHUFFLE", payload: { shuffle: true } } as AiClientAction);
      reply = pick(REPLIES.shuffle);
      confidence = 0.93;
      break;

    case "repeat": {
      const mode = /(واحده|واحدة|current|one)/.test(normalize(text)) ? "one" : "all";
      actions.push({ type: "SET_REPEAT", payload: { mode } } as AiClientAction);
      reply = tpl(pick(REPLIES.repeat), { m: mode === "one" ? (isAr ? "واحد" : "one") : isAr ? "الكل" : "all" });
      confidence = 0.9;
      break;
    }

    case "playlist_create": {
      const nMatch = text.match(/(?:قائمة|playlist)\s+(?:اسمها|اسمها|called|named)?\s*([^\n]{1,40})/i);
      const name = (nMatch?.[1] || (isAr ? "قائمة جديدة" : "New playlist")).trim();
      actions.push({ type: "CREATE_PLAYLIST", payload: { name } } as AiClientAction);
      reply = tpl(pick(REPLIES.playlist_create), { n: name });
      confidence = 0.9;
      break;
    }

    case "playlist_add": {
      const target = filterByQuery(live, text.replace(/(ضيف|أضف|حط|add)/g, " "))[0];
      const pl = ctx.playlists[0];
      if (target && pl) {
        actions.push({ type: "ADD_TO_PLAYLIST", payload: { playlistId: pl.id, mediaId: target.id } } as AiClientAction);
        reply = `${pick(REPLIES.playlist_add)} (${target.title} → ${pl.name})`;
        confidence = 0.88;
        matched = [target];
      } else {
        reply = isAr ? "محتاج اسم ملف وقائمة تشغيل واضحة." : "I need a file name and a playlist.";
        confidence = 0.5;
      }
      break;
    }

    case "playlist_remove": {
      const target = filterByQuery(live, text.replace(/(شيل|ازيل|امسح|remove)/g, " "))[0];
      const pl = ctx.playlists[0];
      if (target && pl) {
        actions.push({ type: "REMOVE_FROM_PLAYLIST", payload: { playlistId: pl.id, mediaId: target.id } } as AiClientAction);
        reply = pick(REPLIES.playlist_remove);
        confidence = 0.88;
        matched = [target];
      } else {
        reply = isAr ? "قلّي إيه اللي أشيله ومن أنهي قائمة." : "Tell me what to remove and from which playlist.";
        confidence = 0.5;
      }
      break;
    }

    case "restore": {
      const q = text.replace(/(رجع|ارجع|استرجع|رد|restor)/g, " ").trim();
      const trash = ctx.media.filter((m) => m.isTrashed);
      const target = q ? filterByQuery(trash, q)[0] : trash[trash.length - 1];
      if (target) {
        actions.push({ type: "RESTORE_FILE", payload: { id: target.id } } as AiClientAction);
        reply = tpl(pick(REPLIES.restore), { t: target.title });
        confidence = 0.92;
        matched = [target];
        thinking.push(isAr ? "السياق يشير لمحذوف → استعادة" : "Context indicates a deleted file → restore");
      } else {
        reply = isAr ? "مفيش ملفات محذوفة دلوقتي." : "Nothing in the trash right now.";
        confidence = 0.7;
      }
      break;
    }

    case "rename": {
      const parts = text.split(/(?:الى|إلى|to)\s+/i);
      const from = (parts[0] || "").replace(/(غير الاسم|غيّر الاسم|سم|rename|edit)/g, " ").trim();
      const to = (parts[1] || "").trim();
      const target = filterByQuery(live, from)[0];
      if (target && to) {
        actions.push({ type: "RENAME_MEDIA", payload: { id: target.id, title: to } } as AiClientAction);
        reply = tpl(pick(REPLIES.rename), { t: to });
        confidence = 0.9;
        matched = [target];
      } else {
        reply = isAr ? "صياغة مناسبة: «غيّر اسم X إلى Y»." : "Try: \"rename X to Y\".";
        confidence = 0.5;
      }
      break;
    }

    case "theme": {
      const themeName = text.replace(/(ثيم|theme|غير المظهر|غيّر المظهر)/g, " ").trim() || "aurora";
      actions.push({ type: "SET_THEME", payload: { theme: themeName } } as AiClientAction);
      reply = tpl(pick(REPLIES.theme), { t: themeName });
      confidence = 0.85;
      break;
    }

    case "sleep": {
      const mins = firstNumber(text) ?? 30;
      actions.push({ type: "SET_SLEEP_TIMER", payload: { mode: "duration", minutes: mins, endsAt: Date.now() + mins * 60000 } } as AiClientAction);
      reply = isAr ? `ضبطت مؤقت النوم على ${mins} دقيقة.` : `Sleep timer set to ${mins} minutes.`;
      confidence = 0.9;
      break;
    }

    case "tab": {
      const map: Array<[RegExp, string, string]> = [
        [/(الاعدادات|الإعدادات|settings)/, "settings", "الإعدادات"],
        [/(المكتبه|المكتبة|library|home|الرئيسيه|الرئيسية)/, "home", "الرئيسية"],
        [/(الاغاني|الأغاني|songs|المزيكا)/, "songs", "الأغاني"],
        [/(قوائم التشغيل|playlists)/, "playlists", "قوائم التشغيل"],
        [/(الفيديو|videos)/, "videos", "الفيديو"],
        [/(الصور|images)/, "images", "الصور"],
        [/(المستندات|documents|pdf)/, "documents", "المستندات"],
        [/(التخزين|storage)/, "storage", "التخزين"],
        [/(المساعد|الذكاء|assistant|ai)/, "ai", "المساعد"],
        [/(المعادل|equalizer)/, "equalizer", "المعادل"],
        [/(المحذوفات|trash)/, "trash", "المحذوفات"],
      ];
      const hit = map.find(([re]) => re.test(normalize(text)));
      if (hit) {
        actions.push({ type: "NAVIGATE_TAB", payload: { tab: hit[1] } } as AiClientAction);
        reply = tpl(pick(REPLIES.tab), { t: hit[2] });
        confidence = 0.92;
      } else {
        reply = isAr ? "أي صفحة بالظبط؟ (الإعدادات، الأغاني، الفيديو، الصور...)" : "Which page? (Settings, Songs, Videos, Images...)";
        confidence = 0.55;
      }
      break;
    }

    case "cancel":
      reply = pick(REPLIES.cancel);
      confidence = 0.9;
      actions.push({ type: "NONE", payload: {} } as AiClientAction);
      break;

    default: {
      // Greeting / help / error-code explanation fallbacks
      if (/\d{6}/.test(text)) {
        const code = text.match(/\d{6}/)![0];
        reply = isAr
          ? `رقم الخطأ ${code} مسجّل في سجل التشخيص (صفحة الإعدادات ← تشخيص الأخطاء). افتح السجل لعرض العملية والمرحلة والسبب التقني المسجّل، ويمكنك نسخ الرقم وإرساله لي هنا للشرح التفصيلي.`
          : `Error ${code} is recorded in the diagnostics log (Settings → Diagnostics). Open the log to see the operation, phase and recorded technical cause; you can also copy the code and paste it here for a full explanation.`;
        confidence = 0.8;
        thinking.push(isAr ? "تم التعرف على رقم خطأ مكوّن من 6 أرقام" : "Recognised a 6-digit error code");
        break;
      }
      if (/(هلا|مرحبا|السلام|صباح|مساء|hello|hi|hey)/.test(normalize(text))) {
        reply = isAr
          ? `أهلاً${ctx.lastMatched.length ? " — شوف آخر ملفات لقيتها في الأعلى" : ""}! اطلب مني تشغيل أغنية، عمل قائمة، أو فتح أي صفحة.`
          : "Hi! Ask me to play a song, build a playlist, or open any page.";
        confidence = 0.8;
        break;
      }
      // last resort: maybe the user named a file directly
      const guess = filterByQuery(live, text);
      if (guess.length > 0) {
        const target = guess[0];
        actions.push({ type: "PLAY_FILE", payload: { id: target.id } } as AiClientAction);
        reply = tpl(pick(REPLIES.play_found), { t: target.title });
        confidence = guess.length === 1 ? 0.8 : 0.65;
        matched = guess.slice(0, 6);
        thinking.push(isAr ? "لا نيّنة واضحة → تفسير كطلب تشغيل بالاسم" : "No clear intent → interpreted as a play-by-name request");
        break;
      }
      reply = pick(REPLIES.unknown);
      confidence = 0.35;
      actions.push({ type: "NONE", payload: {} } as AiClientAction);
    }
  }

  thinking.push(isAr ? `الثقة ${(confidence * 100).toFixed(0)}% · زمن ${(performance.now() - started).toFixed(1)}ms` : `Confidence ${(confidence * 100).toFixed(0)}% · ${(performance.now() - started).toFixed(1)}ms`);
  return { reply, actions, intent, confidence, matchedFiles: toView(matched), thinking };
}
