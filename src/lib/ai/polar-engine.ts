import fs from "node:fs";
import path from "node:path";
import type { AiCorpusStats } from "@/lib/types";

interface CorpusEntry {
  i: string; // intent
  d: string; // domain
  l: "ar" | "en" | "fr";
  p: string; // phrase
  c: string; // canonical
  t: 0 | 1; // isTypo
  w: number; // weight
  a?: string; // direct knowledge answer
  norm: string;
  tokens: string[];
}

interface CorpusMeta {
  version: string;
  sizeBytes: number;
  sizeMB: number;
  totalCommands: number;
  totalIntents: number;
  knowledgeAnswers: Record<string, { ar: string; en: string }>;
  intentCatalog: Array<{
    intent: string;
    domain: string;
    descAr: string;
    descEn: string;
    count: number;
  }>;
}

interface LoadedIndex {
  meta: CorpusMeta;
  exactMap: Map<string, CorpusEntry>;
  entries: CorpusEntry[];
  tokenToIntents: Map<string, Map<string, number>>;
  tokenVocab: string[];
  tokenDocFreq: Map<string, number>;
  loadTimeMs: number;
  sizeBytes: number;
}

export interface NlpClassification {
  intent: string;
  confidence: number;
  matchedPattern: string;
  canonical: string;
  typoCorrected: string | null;
  detectedLang: "ar" | "en";
  directAnswer?: string;
  latencyMs: number;
  corpusStats: AiCorpusStats;
}

const ARABIC_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

const STOP_WORDS = new Set([
  "في", "من", "الى", "على", "عن", "مع", "هو", "هي", "هذا", "هذه", "دي", "ده", "اللي", "التي", "الذي",
  "يا", "لو", "سمحت", "فضلك", "ممكن", "اريد", "عايز", "ابي", "بدي", "ياريت", "تقدر", "بولار", "مساعد",
  "الان", "دلوقتي", "الحين", "فورا", "حالا", "بسرعه", "شكرا", "قم", "بـ",
  "the", "a", "an", "to", "of", "in", "on", "at", "for", "with", "me", "my", "is", "are", "it", "this",
  "please", "pls", "plz", "can", "you", "could", "i", "want", "hey", "polar", "now", "right", "quickly",
  "thanks", "thank", "ahead", "and",
]);

export function normalizeText(raw: string): string {
  let s = raw.toLowerCase();
  // Convert Arabic-Indic numerals to ASCII
  s = s.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGITS[ch] ?? ch);
  // Strip Arabic diacritics (tashkeel) and tatweel
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
  // Normalize Arabic letter variants
  s = s
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ؤئ]/g, "ء");
  // Collapse 3+ repeated characters (e.g., شغلللل -> شغل)
  s = s.replace(/(.)\1{2,}/g, "$1");
  // Strip punctuation except quotes handled earlier, %, ., :
  s = s.replace(/[^\p{L}\p{N}\s%.:-]/gu, " ");
  return s.replace(/\s+/g, " ").trim();
}

export function tokenize(norm: string): string[] {
  return norm
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

/**
 * Fast bounded Damerau-Levenshtein distance for typo correction on Arabic & English words.
 */
export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

// High-precision structural regex rules for compound commands carrying custom user file names
const PRIORITY_PATTERNS: Array<{ intent: string; re: RegExp; canonical: string }> = [
  {
    intent: "rename_folder",
    re: /(?:غير|تغيير|عدل|تعديل|اعد تسميه|اعاده تسميه|سمي|rename|change)\s+(?:اسم\s+)?(?:مجلد|المجلد|فولدر|الفولدر|folder|directory)\b/i,
    canonical: "تغيير اسم مجلد",
  },
  {
    intent: "rename_playlist",
    re: /(?:غير|تغيير|عدل|تعديل|اعد تسميه|rename|change)\s+(?:اسم\s+)?(?:قائمه|قائمة|القائمه|القائمة|بلاي\s*ليست|بلايليست|playlist)\b/i,
    canonical: "تغيير اسم قائمة تشغيل",
  },
  {
    intent: "delete_folder",
    re: /(?:احذف|حذف|امسح|مسح|شيل|ازل|delete|remove|rmdir)\s+(?:مجلد|المجلد|فولدر|الفولدر|folder|directory)\b/i,
    canonical: "حذف مجلد",
  },
  {
    intent: "delete_playlist",
    re: /(?:احذف|حذف|امسح|مسح|شيل|ازل|delete|remove)\s+(?:قائمه|القائمه|بلاي\s*ليست|بلايليست|playlist)\b/i,
    canonical: "حذف قائمة تشغيل",
  },
  {
    intent: "create_folder",
    re: /(?:انشئ|انشاء|اعمل|سوي|اضف|create|make|new|mkdir)\s+(?:مجلد|فولدر|folder|directory)|(?:مجلد|فولدر|folder)\s+(?:جديد|new)/i,
    canonical: "إنشاء مجلد جديد",
  },
  {
    intent: "create_playlist",
    re: /(?:انشئ|انشاء|اعمل|سوي|اضف|كون|create|make|new|build)\s+(?:قائمه|بلاي\s*ليست|بلايليست|playlist)|(?:قائمه تشغيل|بلايليست)\s+جديده/i,
    canonical: "إنشاء قائمة تشغيل",
  },
  {
    intent: "add_to_playlist",
    re: /(?:اضف|ضيف|حط|ضع|ادخل|add|put|save|insert).+(?:قائمه|بلاي\s*ليست|بلايليست|playlist)/i,
    canonical: "إضافة إلى قائمة تشغيل",
  },
  {
    intent: "remove_from_playlist",
    re: /(?:احذف|ازل|شيل|امسح|اخرج|remove|delete).+(?:من قائمه|من القائمه|من البلاي|من بلاي|from playlist)/i,
    canonical: "إزالة من قائمة تشغيل",
  },
  {
    intent: "play_playlist",
    re: /(?:شغل|تشغيل|play|start)\s+(?:قائمه|القائمه|بلاي\s*ليست|بلايليست|playlist)/i,
    canonical: "تشغيل قائمة تشغيل",
  },
  {
    intent: "remove_cover",
    re: /(?:احذف|ازل|امسح|شيل|remove|delete|clear)\s+(?:صوره\s+)?(?:غلاف|الغلاف|كفر|الكفر|cover|thumbnail|artwork)/i,
    canonical: "إزالة الغلاف",
  },
  {
    intent: "change_cover",
    re: /(?:غير|تغيير|عدل|تعديل|ضع|حط|بدل|حدث|عين|اضف|change|set|update|replace|edit)\s+(?:صوره\s+)?(?:غلاف|الغلاف|كفر|الكفر|الصوره المصغره|cover|thumbnail|artwork|album art)/i,
    canonical: "تغيير غلاف الملف",
  },
  {
    intent: "edit_artist",
    re: /(?:غير|عدل|تعديل|عين|خلي|حدث|اضف|change|set|edit|update)\s+(?:اسم\s+)?(?:فنان|الفنان|مطرب|المطرب|مغني|المغني|artist|singer)/i,
    canonical: "تعديل اسم الفنان",
  },
  {
    intent: "edit_album",
    re: /(?:غير|عدل|تعديل|عين|خلي|حدث|change|set|edit|update)\s+(?:اسم\s+)?(?:البوم|الالبوم|album)/i,
    canonical: "تعديل الألبوم",
  },
  {
    intent: "edit_genre",
    re: /(?:غير|عدل|تعديل|عين|خلي|صنف|change|set|edit|update)\s+(?:النوع|نوع|التصنيف|تصنيف|genre)/i,
    canonical: "تعديل النوع الموسيقي",
  },
  {
    intent: "edit_year",
    re: /(?:غير|عدل|تعديل|عين|خلي|change|set|edit|update)\s+(?:سنه|السنه|year|release year)/i,
    canonical: "تعديل سنة الإصدار",
  },
  {
    intent: "edit_lyrics",
    re: /(?:اضف|عدل|غير|احفظ|ضع|اكتب|add|edit|set|update)\s+(?:كلمات|الكلمات|lyrics)/i,
    canonical: "تعديل كلمات الأغنية",
  },
  {
    intent: "add_tag",
    re: /(?:اضف|حط|ضع|اربط|add|attach)\s+(?:وسم|تاج|هاشتاج|علامه|tag|label)/i,
    canonical: "إضافة وسم",
  },
  {
    intent: "rename_file",
    re: /(?:غير|غبر|تغيير|تغير|عدل|تعديل|اعد تسميه|اعاده تسميه|سمي|بدل|خلي|اجعل|rename|retitle|change name|edit name|change title)\s+(?:اسم|اسسم|اسن|عنوان|name|title)?/i,
    canonical: "إعادة تسمية ملف",
  },
  {
    intent: "empty_trash",
    re: /(?:افرغ|تفريغ|افراغ|فضي|نظف|تنظيف|امسح كل|احذف كل|empty|clear|purge|wipe)\s+(?:سله|السله|المحذوفات|المهملات|التراش|trash|bin|recycle)/i,
    canonical: "إفراغ سلة المحذوفات",
  },
  {
    intent: "permanent_delete",
    re: /(?:احذف|امسح|حذف|ازاله)\s+(?:نهائيا|نهائي|بالكامل|للابد|من الجذور)|(?:permanently delete|delete forever|purge|hard delete)/i,
    canonical: "حذف نهائي",
  },
  {
    intent: "restore_file",
    re: /(?:استرجع|استرجاع|استعد|استعادة|استعاده|تراجع عن حذف|طلع من السله|اخرج من المحذوفات|استرد|restore|recover|undelete|untrash|undo delete)/i,
    canonical: "استرجاع ملف من السلة",
  },
  {
    intent: "clear_chat",
    re: /(?:امسح|احذف|نظف|clear|reset|delete)\s+(?:المحادثه|الشات|الرسائل|chat|conversation|messages)/i,
    canonical: "مسح المحادثة",
  },
  {
    intent: "cancel_sleep_timer",
    re: /(?:الغي|الغاء|وقف|احذف|اطفي|شيل|cancel|stop|clear|disable|turn off)\s+(?:المؤقت|مؤقت|التايمر|تايمر|الموقت|sleep timer|timer)/i,
    canonical: "إلغاء مؤقت النوم",
  },
  {
    intent: "check_sleep_timer",
    re: /(?:كم باقي|فاضل كام|حاله المؤقت|الوقت المتبقي|متي يقف|هل المؤقت|check sleep timer|timer status|how much time left)/i,
    canonical: "حالة مؤقت النوم",
  },
  {
    intent: "set_sleep_timer",
    re: /(?:مؤقت|موقت|تايمر|sleep timer|set timer|اطفي بعد|وقف بعد|اقفل بعد|اوقف التشغيل بعد|stop (?:playing )?(?:in|after)|turn off in)/i,
    canonical: "ضبط مؤقت النوم",
  },
  {
    intent: "move_file",
    re: /(?:انقل|انغل|نقل|حرك|تحريك|ودي|حول مكان|غير مكان|غير مجلد|move|relocate|transfer|mv)\s+/i,
    canonical: "نقل ملف إلى مجلد",
  },
  {
    intent: "delete_file",
    re: /(?:^|\s)(?:احذف|احدف|حذف|امسح|مسح|شيل|ازل|ازاله|ارمي|تخلص من|delete|remove|trash|erase|del)\s+/i,
    canonical: "حذف ملف",
  },
  {
    intent: "toggle_favorite",
    re: /(?:مفضله|المفضله|نجمه|اعجبني|لايك|favorite|favorites|unfavorite|star|heart)/i,
    canonical: "تبديل حالة المفضلة",
  },
  {
    intent: "batch_organize_artist",
    re: /(?:رتب|نظم|وزع|افرز|صنف|جمع|organize|sort|group).+(?:الفنان|المطرب|المغني|artist|singer)/i,
    canonical: "تنظيم الأغاني حسب الفنان",
  },
  {
    intent: "batch_organize_type",
    re: /(?:نظم|رتب|تنظيم|ترتيب|افرز|فرز|تنظيم تلقائي|auto organize|organize|tidy up)\s+(?:كل|جميع|الملفات|المكتبه|ملفاتي|المجلدات|all files|files|library|my library)/i,
    canonical: "تنظيم الملفات تلقائياً حسب النوع",
  },
  {
    intent: "find_duplicates",
    re: /(?:المكرره|المكررات|مكرره|التكرارات|duplicate|duplicates|repeated files)/i,
    canonical: "فحص الملفات المكررة",
  },
  {
    intent: "summarize_doc",
    re: /(?:لخص|تلخيص|ملخص|اقرا|اعرض محتوي|ما محتوي|حلل نص|summarize|summary of|read content)/i,
    canonical: "قراءة وتلخيص مستند",
  },
  {
    intent: "set_volume_boost",
    re: /(?:ضخم الصوت|تضخيم الصوت|مضخم الصوت|بوست الصوت|فوليوم بوست|volume boost|boost volume|amplify)/i,
    canonical: "تضخيم الصوت",
  },
  {
    intent: "set_eq_preset",
    re: /(?:المعادل|معادل|اكولايزر|ايكولايزر|equalizer|\beq\b)/i,
    canonical: "تغيير وضع المعادل الصوتي",
  },
  {
    intent: "set_bass",
    re: /(?:البيس|بيس|bass)/i,
    canonical: "تعديل البيس",
  },
  {
    intent: "set_reverb",
    re: /(?:الصدى|الصدي|ريفيرب|محيطي|ثلاثي الابعاد|reverb|virtualizer|surround|3d sound)/i,
    canonical: "تعديل الصدى والصوت المحيطي",
  },
  {
    intent: "set_brightness",
    re: /(?:الاضاءه|اضاءه|السطوع|سطوع|brightness|brighter|dimmer)/i,
    canonical: "ضبط الإضاءة",
  },
  {
    intent: "set_speed",
    re: /(?:السرعه|سرعه|سرع|بطئ|بطي|تسريع|تبطيء|speed|faster|slower|\b\d(?:\.\d+)?x\b)/i,
    canonical: "تغيير سرعة التشغيل",
  },
  {
    intent: "set_repeat",
    re: /(?:كرر|تكرار|التكرار|لوب|خليها تعيد|repeat|loop)/i,
    canonical: "تغيير وضع التكرار",
  },
  {
    intent: "toggle_shuffle",
    re: /(?:عشوائي|عشوايي|العشوائي|اخلط|خلط|شافل|shuffle|randomize)/i,
    canonical: "تبديل التشغيل العشوائي",
  },
  {
    intent: "mute_audio",
    re: /(?:اكتم|كتم|صامت|ميوت|الغي الكتم|\bmute\b|\bunmute\b|silence)/i,
    canonical: "كتم/إلغاء كتم الصوت",
  },
  {
    intent: "volume_up",
    re: /(?:علي الصوت|ارفع الصوت|زود الصوت|زياده الصوت|رفع الصوت|قوي الصوت|اعلي الصوت|volume up|turn up|louder|increase volume)/i,
    canonical: "رفع الصوت",
  },
  {
    intent: "volume_down",
    re: /(?:وطي الصوت|اخفض الصوت|خفض الصوت|قلل الصوت|نزل الصوت|هدي الصوت|volume down|turn down|quieter|lower volume|decrease volume)/i,
    canonical: "خفض الصوت",
  },
  {
    intent: "set_volume",
    re: /(?:اضبط الصوت|خلي الصوت|اجعل الصوت|حط الصوت|غير الصوت|مستوي الصوت|ظبط الصوت|الصوت\s*(?:علي)?\s*\d+|set volume|volume\s*(?:to)?\s*\d+)/i,
    canonical: "ضبط مستوى الصوت",
  },
  {
    intent: "link_device_folder",
    re: /(?:اربط مجلد|ربط مجلد|مجلد من الجهاز|مجلد محلي|بدون نسخ|صلاحيه الوصول|link folder|mount folder|local folder|device folder)/i,
    canonical: "ربط مجلد من الجهاز",
  },
  {
    intent: "import_files",
    re: /(?:استورد|استيراد|ارفع|رفع ملف|اضف ملفات|حمل ملفات|import|upload|add files)/i,
    canonical: "استيراد ملفات",
  },
  {
    intent: "toggle_pip",
    re: /(?:نافذه عائمه|صوره داخل صوره|صغر الفيديو|مشغل عائم|فلوتنج|picture in picture|\bpip\b|floating window|popup player)/i,
    canonical: "تفعيل النافذة العائمة",
  },
  {
    intent: "toggle_edge_lighting",
    re: /(?:اضاءه الحواف|توهج الحواف|اضاءه جالاكسي|ايدج لايتنج|edge lighting|edge glow)/i,
    canonical: "تبديل إضاءة الحواف",
  },
  {
    intent: "rotate_video",
    re: /(?:دور الفيديو|تدوير الفيديو|لف الفيديو|اقلب الفيديو|rotate video|flip video)/i,
    canonical: "تدوير الفيديو",
  },
  {
    intent: "set_aspect_ratio",
    re: /(?:ابعاد الفيديو|نسبه الابعاد|تمديد الفيديو|aspect ratio|16:9|4:3|21:9)/i,
    canonical: "تغيير نسبة أبعاد الفيديو",
  },
  {
    intent: "switch_language",
    re: /(?:غير اللغه|حول اللغه|بدل اللغه|خلي اللغه|change language|switch language|set language)/i,
    canonical: "تبديل اللغة",
  },
  {
    intent: "navigate_tab",
    re: /(?:اذهب الي|روح علي|روح ل|افتح صفحه|افتح تبويب|انتقل الي|وديني|ادخل علي|افتح قسم|go to|open tab|navigate to|switch to|take me to)\s+/i,
    canonical: "الانتقال إلى صفحة",
  },
  {
    intent: "file_info",
    re: /(?:معلومات|تفاصيل|خصائص|مواصفات|كم حجم|ما هو حجم|كم مده|افحص|info about|details of|properties of|metadata of|inspect)\s+/i,
    canonical: "عرض معلومات الملف",
  },
  {
    intent: "storage_status",
    re: /(?:حاله التخزين|مساحه التخزين|المساحه المستخدمه|المساحه المتبقيه|حجم المكتبه|حاله opfs|storage status|storage usage|disk space|opfs status)/i,
    canonical: "حالة التخزين",
  },
  {
    intent: "library_stats",
    re: /(?:احصائيات|كم عدد|كم عندي|كم ملف|كم اغنيه|كم فيديو|كم صوره|كم مستند|تقرير المكتبه|تحليل المكتبه|statistics|\bstats\b|how many)/i,
    canonical: "إحصائيات المكتبة",
  },
  {
    intent: "search_media",
    re: /(?:ابحث عن|دور علي|بحث عن|اوجد|فين|وين|اين|جيبلي|طلع لي|search for|search|look for|where is|locate|find)\s+/i,
    canonical: "البحث عن ملف",
  },
  {
    intent: "seek_forward",
    re: /(?:قدم|تقديم|مشي لقدام|جري|اقفز للامام|seek forward|fast forward|skip forward|jump ahead)/i,
    canonical: "تقديم التشغيل",
  },
  {
    intent: "seek_backward",
    re: /(?:رجع|ارجع للخلف|ترجيع|ارجاع|رجع لورا|rewind|seek backward|skip back|jump back)/i,
    canonical: "إرجاع التشغيل",
  },
  {
    intent: "next_track",
    re: /^(?:التالي|اللي بعده|اللي بعدها|تخطي|عدي|اقلب|نكست|next|skip|next track|next song|play next)/i,
    canonical: "المقطع التالي",
  },
  {
    intent: "prev_track",
    re: /^(?:السابق|اللي قبله|اللي قبلها|ارجع للي قبله|شغل السابق|previous|prev|previous track|last song|play previous)/i,
    canonical: "المقطع السابق",
  },
  {
    intent: "pause_media",
    re: /^(?:اوقف|وقف|ايقاف مؤقت|اسكت|توقف|بوز|pause|hold|stop playing)/i,
    canonical: "إيقاف مؤقت",
  },
  {
    intent: "resume_media",
    re: /^(?:استانف|كمل|تابع|واصل|ارجع شغل|اكمل|استئناف|resume|continue|unpause|keep playing)/i,
    canonical: "استئناف التشغيل",
  },
  {
    intent: "play_media",
    re: /^(?:شغل|تشغيل|افتح|فتح|اسمعني|سمعني|خليني اسمع|ابدا تشغيل|play|open|watch|listen to)\s+/i,
    canonical: "تشغيل أو فتح ملف",
  },
];

const globalAi = globalThis as typeof globalThis & { __polarAiIndex?: LoadedIndex };

export function getPolarIndex(): LoadedIndex {
  if (globalAi.__polarAiIndex) return globalAi.__polarAiIndex;

  const t0 = performance.now();
  const dataDir = path.resolve(process.cwd(), "data");
  const corpusPath = path.join(dataDir, "polar-ai-corpus.ndjson");
  const metaPath = path.join(dataDir, "polar-ai-meta.json");

  let meta: CorpusMeta = {
    version: "Polar-Local-4.5-Pro",
    sizeBytes: 0,
    sizeMB: 0,
    totalCommands: 0,
    totalIntents: 0,
    knowledgeAnswers: {},
    intentCatalog: [],
  };

  if (fs.existsSync(metaPath)) {
    meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as CorpusMeta;
  }

  const exactMap = new Map<string, CorpusEntry>();
  const entries: CorpusEntry[] = [];
  const tokenToIntents = new Map<string, Map<string, number>>();
  const tokenDocFreq = new Map<string, number>();
  let sizeBytes = 0;

  if (fs.existsSync(corpusPath)) {
    sizeBytes = fs.statSync(corpusPath).size;
    const raw = fs.readFileSync(corpusPath, "utf8");
    const lines = raw.split("\n");

    for (const line of lines) {
      if (!line.trim()) continue;
      let parsed: {
        i: string;
        d: string;
        l: "ar" | "en" | "fr";
        p: string;
        c: string;
        t: 0 | 1;
        w: number;
        a?: string;
      };
      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }

      const norm = normalizeText(parsed.p);
      const tokens = tokenize(norm).filter((tk) => !STOP_WORDS.has(tk));
      const entry: CorpusEntry = { ...parsed, norm, tokens };
      entries.push(entry);

      const prev = exactMap.get(norm);
      if (!prev || entry.w > prev.w) {
        exactMap.set(norm, entry);
      }

      const uniqueToks = new Set(tokens);
      for (const tk of uniqueToks) {
        if (tk.length < 2) continue;
        tokenDocFreq.set(tk, (tokenDocFreq.get(tk) || 0) + 1);
        let im = tokenToIntents.get(tk);
        if (!im) {
          im = new Map<string, number>();
          tokenToIntents.set(tk, im);
        }
        im.set(entry.i, (im.get(entry.i) || 0) + entry.w);
      }
    }
  }

  // Keep frequently meaningful vocabulary tokens for fast fuzzy typo correction
  const tokenVocab = Array.from(tokenDocFreq.entries())
    .filter(([tk, df]) => tk.length >= 3 && df >= 3 && !/^\d+$/.test(tk))
    .map(([tk]) => tk);

  const loadTimeMs = Math.round(performance.now() - t0);
  const index: LoadedIndex = {
    meta,
    exactMap,
    entries,
    tokenToIntents,
    tokenVocab,
    tokenDocFreq,
    loadTimeMs,
    sizeBytes,
  };

  globalAi.__polarAiIndex = index;
  return index;
}

export function getCorpusStats(): AiCorpusStats {
  const idx = getPolarIndex();
  return {
    version: idx.meta.version,
    sizeBytes: idx.sizeBytes || idx.meta.sizeBytes,
    sizeMB: Number(((idx.sizeBytes || idx.meta.sizeBytes) / (1024 * 1024)).toFixed(2)),
    totalCommands: idx.entries.length || idx.meta.totalCommands,
    totalIntents: idx.meta.totalIntents,
    loaded: true,
    loadTimeMs: idx.loadTimeMs,
  };
}

export function detectLanguage(text: string): "ar" | "en" {
  const withoutQuotes = text.replace(/["'«»“”][^"'«»“”]*["'«»“”]/g, " ");
  const arChars = (withoutQuotes.match(/[\u0600-\u06FF]/g) || []).length;
  if (arChars >= 2) return "ar";
  const allAr = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const allEn = (withoutQuotes.match(/[a-zA-Z]/g) || []).length;
  return allAr >= allEn ? "ar" : "en";
}

export function classifyCommand(rawInput: string): NlpClassification {
  const t0 = performance.now();
  const idx = getPolarIndex();
  const detectedLang = detectLanguage(rawInput);
  const norm = normalizeText(rawInput);
  const stats = getCorpusStats();

  // 1. Exact lookup against the full >= 6 MB corpus (including built-in typo phrases & Franco-Arab!)
  const exact = idx.exactMap.get(norm);
  if (exact) {
    return {
      intent: exact.i,
      confidence: exact.t === 1 ? 0.94 : 0.99,
      matchedPattern: exact.p,
      canonical: exact.c,
      typoCorrected: exact.t === 1 ? exact.c : null,
      detectedLang: exact.l === "en" ? "en" : "ar",
      directAnswer: exact.a,
      latencyMs: Number((performance.now() - t0).toFixed(2)),
      corpusStats: stats,
    };
  }

  // 2. Strip polite prefixes for prefix-clean exact match
  const stripped = norm
    .replace(
      /^(?:لو سمحت|من فضلك|ممكن|اريد|عايز|ابي|بدي|ياريت|تقدر|يا بولار|يا مساعد|بسرعه|الان|قم ب|please|can you|could you|i want to|hey polar|quickly|pls|plz)\s+/i,
      ""
    )
    .replace(/\s+(?:الان|لو سمحت|من فضلك|فورا|دلوقتي|الحين|بسرعه|حالا|شكرا|now|please|right now|for me|pls|thanks)$/i, "")
    .trim();

  const exactStripped = idx.exactMap.get(stripped);
  if (exactStripped) {
    return {
      intent: exactStripped.i,
      confidence: exactStripped.t === 1 ? 0.92 : 0.97,
      matchedPattern: exactStripped.p,
      canonical: exactStripped.c,
      typoCorrected: exactStripped.t === 1 ? exactStripped.c : null,
      detectedLang: exactStripped.l === "en" ? "en" : "ar",
      directAnswer: exactStripped.a,
      latencyMs: Number((performance.now() - t0).toFixed(2)),
      corpusStats: stats,
    };
  }

  // 3. Structural priority patterns (handles commands containing arbitrary user file names!)
  // Special check: don't trigger rename_file if the phrase is really "غير اللغه" or "غير المعادل" or "غير الاضاءه" or "غير الصوت" or "غير السرعه" or "غير ابعاد" or "غير غلاف" or "غير الفنان"
  for (const rule of PRIORITY_PATTERNS) {
    if (rule.intent === "rename_file") {
      if (/(?:اللغه|المعادل|الاضاءه|السطوع|الصوت|السرعه|ابعاد|غلاف|كفر|فنان|البوم|نوع|سنه|كلمات|مكان|مجلد|قائمه|بلاي|language|equalizer|brightness|volume|speed|aspect|cover|artist|album|genre|year|lyrics|folder|playlist)/i.test(stripped)) {
        continue;
      }
      if (!/(?:اسم|اسسم|اسن|عنوان|تسميه|سمي|rename|retitle|name|title)/i.test(stripped)) {
        continue;
      }
    }
    if (rule.re.test(stripped)) {
      return {
        intent: rule.intent,
        confidence: 0.93,
        matchedPattern: rule.canonical,
        canonical: rule.canonical,
        typoCorrected: null,
        detectedLang,
        latencyMs: Number((performance.now() - t0).toFixed(2)),
        corpusStats: stats,
      };
    }
  }

  // 4. Corpus TF-IDF / IDF-weighted token scoring + Damerau-Levenshtein live typo correction
  const rawTokens = tokenize(stripped).filter((tk) => !STOP_WORDS.has(tk) && tk.length >= 2);
  const intentScores = new Map<string, number>();
  const corrections: string[] = [];
  const totalDocs = Math.max(1, idx.entries.length);

  for (const tk of rawTokens) {
    let matchedToken = tk;
    let weightFactor = 1.0;

    if (!idx.tokenToIntents.has(tk) && tk.length >= 3 && !/^\d+$/.test(tk)) {
      // Find closest vocabulary word via Damerau-Levenshtein (<=2 edits)
      let bestWord: string | null = null;
      let bestDist = tk.length >= 5 ? 2 : 1;
      let bestDf = 0;

      for (const vocabWord of idx.tokenVocab) {
        if (Math.abs(vocabWord.length - tk.length) > bestDist) continue;
        // Quick first-char proximity check for speed when vocab is large
        const d = damerauLevenshtein(tk, vocabWord, bestDist);
        if (d <= bestDist) {
          const df = idx.tokenDocFreq.get(vocabWord) || 0;
          if (d < bestDist || df > bestDf) {
            bestDist = d;
            bestDf = df;
            bestWord = vocabWord;
          }
        }
      }

      if (bestWord) {
        matchedToken = bestWord;
        weightFactor = bestDist === 1 ? 0.85 : 0.65;
        corrections.push(`${tk} → ${bestWord}`);
      }
    }

    const im = idx.tokenToIntents.get(matchedToken);
    if (!im) continue;
    const df = idx.tokenDocFreq.get(matchedToken) || 1;
    const idf = Math.log(1 + totalDocs / (df + 1));

    for (const [intent, count] of im.entries()) {
      const normalizedCount = count / Math.max(1, df);
      const score = normalizedCount * idf * weightFactor;
      intentScores.set(intent, (intentScores.get(intent) || 0) + score);
    }
  }

  let bestIntent = "search_media";
  let bestScore = 0;
  let secondScore = 0;

  for (const [intent, score] of intentScores.entries()) {
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestIntent = intent;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  if (bestScore < 0.35) {
    bestIntent = rawTokens.length > 0 ? "search_media" : "help_capabilities";
  }

  const confidence =
    bestScore <= 0
      ? 0.4
      : Math.min(0.95, Math.max(0.45, Number((0.55 + (bestScore - secondScore) / (bestScore + 1) * 0.4).toFixed(2))));

  const catalogItem = idx.meta.intentCatalog.find((c) => c.intent === bestIntent);
  const directAnswer = idx.meta.knowledgeAnswers[bestIntent]?.[detectedLang];

  return {
    intent: bestIntent,
    confidence,
    matchedPattern: catalogItem ? (detectedLang === "ar" ? catalogItem.descAr : catalogItem.descEn) : bestIntent,
    canonical: catalogItem ? (detectedLang === "ar" ? catalogItem.descAr : catalogItem.descEn) : bestIntent,
    typoCorrected: corrections.length > 0 ? corrections.join(", ") : null,
    detectedLang,
    directAnswer,
    latencyMs: Number((performance.now() - t0).toFixed(2)),
    corpusStats: stats,
  };
}
