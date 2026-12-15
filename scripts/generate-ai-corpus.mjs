import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "data");
const CORPUS_PATH = path.join(OUT_DIR, "polar-ai-corpus.ndjson");
const META_PATH = path.join(OUT_DIR, "polar-ai-meta.json");

fs.mkdirSync(OUT_DIR, { recursive: true });

// Deterministic PRNG so the corpus is 100% reproducible
let seed = 20260519;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

const AR_KEYBOARD_NEIGHBORS = {
  ا: ["ل", "ت", "أ", "إ", "آ"],
  أ: ["ا", "إ", "ل"],
  إ: ["ا", "أ", "ل"],
  ب: ["ي", "ل", "ت", "ن"],
  ت: ["ن", "ا", "ب", "ط", "ث"],
  ث: ["ت", "س", "ص", "ق"],
  ج: ["ح", "خ", "د", "ه"],
  ح: ["خ", "ج", "ه", "ع"],
  خ: ["ح", "ه", "ج", "غ"],
  د: ["ذ", "ج", "ز", "ض"],
  ذ: ["د", "ز", "ظ"],
  ر: ["ز", "و", "لا"],
  ز: ["ر", "ذ", "س", "ظ"],
  س: ["ش", "ص", "ي", "ث", "ز"],
  ش: ["س", "ص", "ي"],
  ص: ["س", "ض", "ث"],
  ض: ["ص", "ظ", "د", "ط"],
  ط: ["ت", "ظ", "ك"],
  ظ: ["ض", "ذ", "ز", "ط"],
  ع: ["غ", "ه", "ح"],
  غ: ["ع", "ف", "خ"],
  ف: ["ق", "غ", "ب"],
  ق: ["ف", "ك", "ث", "غ"],
  ك: ["م", "ط", "ق"],
  ل: ["ا", "ب", "ي", "ن"],
  م: ["ن", "ك", "ه"],
  ن: ["م", "ت", "ب", "ل"],
  ه: ["ع", "خ", "ة", "ح"],
  ة: ["ه", "ت"],
  و: ["ر", "ؤ", "ى"],
  ي: ["ب", "س", "ى", "ل", "ئ"],
  ى: ["ي", "ا"],
};

const EN_KEYBOARD_NEIGHBORS = {
  a: ["s", "q", "e"],
  b: ["v", "n", "g"],
  c: ["x", "v", "s", "k"],
  d: ["s", "f", "e"],
  e: ["w", "r", "d", "a"],
  f: ["d", "g", "v"],
  g: ["f", "h", "b"],
  h: ["g", "j", "n"],
  i: ["u", "o", "k", "e"],
  j: ["h", "k", "m"],
  k: ["j", "l", "c"],
  l: ["k", "o", "i"],
  m: ["n", "k", "j"],
  n: ["b", "m", "h"],
  o: ["i", "p", "u", "a"],
  p: ["o", "l", "b"],
  r: ["e", "t", "f"],
  s: ["a", "d", "z", "c"],
  t: ["r", "y", "g", "d"],
  u: ["y", "i", "o"],
  v: ["c", "b", "f"],
  w: ["q", "e", "s"],
  y: ["t", "u", "i"],
  z: ["x", "s"],
};

function mutateWord(word, mode, isAr) {
  if (!word || word.length < 3) return word;
  const chars = [...word];
  const map = isAr ? AR_KEYBOARD_NEIGHBORS : EN_KEYBOARD_NEIGHBORS;
  if (mode === 0) {
    // Adjacent transposition
    const idx = Math.min(chars.length - 2, Math.max(1, Math.floor(rand() * (chars.length - 1))));
    [chars[idx], chars[idx + 1]] = [chars[idx + 1], chars[idx]];
    return chars.join("");
  }
  if (mode === 1) {
    // Phonetic / keyboard substitution
    const candidates = chars
      .map((c, i) => ({ c, i, alts: map[c.toLowerCase()] }))
      .filter((x) => x.alts && x.alts.length > 0);
    if (candidates.length === 0) return word;
    const pick = candidates[Math.floor(rand() * candidates.length)];
    chars[pick.i] = pick.alts[Math.floor(rand() * pick.alts.length)];
    return chars.join("");
  }
  if (mode === 2) {
    // Duplicate character (fast typing)
    const idx = Math.floor(rand() * chars.length);
    chars.splice(idx, 0, chars[idx]);
    return chars.join("");
  }
  if (mode === 3 && chars.length >= 4) {
    // Drop a character
    const idx = Math.min(chars.length - 2, Math.max(1, Math.floor(rand() * (chars.length - 1))));
    chars.splice(idx, 1);
    return chars.join("");
  }
  return word;
}

function mutatePhrase(phrase, isAr) {
  const words = phrase.split(" ");
  const targetIdx = words.findIndex((w) => w.length >= 3 && !w.startsWith("{"));
  if (targetIdx === -1) return phrase;
  const copy = [...words];
  const mode = Math.floor(rand() * 4);
  const wordIndices = words
    .map((w, i) => (w.length >= 3 && !w.startsWith("{") ? i : -1))
    .filter((i) => i >= 0);
  const chosen = wordIndices[Math.floor(rand() * wordIndices.length)];
  copy[chosen] = mutateWord(copy[chosen], mode, isAr);
  return copy.join(" ");
}

const AR_PREFIXES = [
  "",
  "لو سمحت ",
  "من فضلك ",
  "ممكن ",
  "أريد ",
  "عايز ",
  "أبي ",
  "بدي ",
  "ياريت ",
  "تقدر ",
  "يا بولار ",
  "يا مساعد ",
  "بسرعة ",
  "الآن ",
  "قم بـ ",
];

const AR_SUFFIXES = [
  "",
  " الآن",
  " لو سمحت",
  " من فضلك",
  " فوراً",
  " دلوقتي",
  " الحين",
  " بسرعة",
  " حالاً",
  " شكراً",
];

const EN_PREFIXES = [
  "",
  "please ",
  "can you ",
  "could you ",
  "i want to ",
  "hey polar ",
  "quickly ",
  "go ahead and ",
  "pls ",
  "plz ",
];

const EN_SUFFIXES = [
  "",
  " now",
  " please",
  " right now",
  " immediately",
  " for me",
  " pls",
  " thanks",
];

const AR_MEDIA_NOUNS = [
  "الملف",
  "ملف",
  "الأغنية",
  "اغنية",
  "المقطع",
  "مقطع",
  "التراك",
  "الفيديو",
  "فيديو",
  "الصورة",
  "صورة",
  "المستند",
  "مستند",
  "الوثيقة",
  "الصوت",
  "الموسيقى",
  "البي دي اف",
  "العنصر",
];

const EN_MEDIA_NOUNS = [
  "file",
  "the file",
  "song",
  "track",
  "audio",
  "music",
  "video",
  "clip",
  "image",
  "photo",
  "picture",
  "document",
  "doc",
  "pdf",
  "item",
  "media",
];

// Rich catalog of 62 distinct local AI intents with Arabic (MSA + dialects), English, and Franco-Arab patterns
const INTENTS = [
  {
    intent: "rename_file",
    domain: "files",
    descAr: "إعادة تسمية أي ملف (موسيقى، فيديو، صورة، مستند)",
    descEn: "Rename any media or document file",
    slots: ["target", "newValue"],
    arVerbs: [
      "غير اسم",
      "تغيير اسم",
      "عدل اسم",
      "تعديل اسم",
      "اعد تسمية",
      "اعادة تسمية",
      "إعادة تسمية",
      "سمي",
      "سمّي",
      "بدل اسم",
      "تبديل اسم",
      "خلي اسم",
      "اجعل اسم",
      "حول اسم",
      "غير عنوان",
      "عدل عنوان",
      "حدث اسم",
    ],
    arObjects: AR_MEDIA_NOUNS,
    enVerbs: [
      "rename",
      "change name of",
      "change the name of",
      "edit name of",
      "update name of",
      "retitle",
      "change title of",
      "set name of",
      "call",
      "modify name of",
    ],
    enObjects: EN_MEDIA_NOUNS,
    franco: [
      "ghayar esm el malaf",
      "3adel esm el oghnya",
      "samy el file",
      "ghayr esm el video",
      "badel esm el sora",
      "taghyeer esm",
      "e3adet tasmya",
    ],
  },
  {
    intent: "delete_file",
    domain: "files",
    descAr: "نقل ملف إلى سلة المحذوفات (حذف آمن قابل للاسترجاع)",
    descEn: "Move a file to trash safely",
    slots: ["target"],
    arVerbs: [
      "احذف",
      "حذف",
      "امسح",
      "مسح",
      "شيل",
      "ازل",
      "إزالة",
      "ازالة",
      "ارمي",
      "تخلص من",
      "انقل للسلة",
      "ودي للسلة",
      "حط في المحذوفات",
      "الغي",
    ],
    arObjects: AR_MEDIA_NOUNS,
    enVerbs: [
      "delete",
      "remove",
      "trash",
      "erase",
      "discard",
      "move to trash",
      "throw away",
      "drop",
      "get rid of",
      "del",
      "rm",
    ],
    enObjects: EN_MEDIA_NOUNS,
    franco: [
      "emse7 el malaf",
      "e7zef el oghnya",
      "sheel el video",
      "emsh el sora",
      "hazf el file",
      "mas7 el malaf",
    ],
  },
  {
    intent: "permanent_delete",
    domain: "files",
    descAr: "حذف ملف نهائياً بدون إمكانية الاسترجاع",
    descEn: "Permanently delete a file",
    slots: ["target"],
    arVerbs: [
      "احذف نهائيا",
      "احذف نهائياً",
      "امسح نهائيا",
      "امسح بالكامل",
      "حذف نهائي",
      "ازالة نهائية",
      "احذف للابد",
      "تدمير",
      "احذف من السلة",
      "امسح من الجذور",
    ],
    arObjects: AR_MEDIA_NOUNS.slice(0, 10),
    enVerbs: [
      "permanently delete",
      "delete forever",
      "purge",
      "wipe",
      "hard delete",
      "destroy",
      "remove permanently",
      "erase forever",
    ],
    enObjects: EN_MEDIA_NOUNS.slice(0, 10),
    franco: ["emse7 neha2y", "e7zef neha2yan", "hazf neha2i"],
  },
  {
    intent: "restore_file",
    domain: "files",
    descAr: "استرجاع ملف من سلة المحذوفات",
    descEn: "Restore a file from trash",
    slots: ["target"],
    arVerbs: [
      "استرجع",
      "استرجاع",
      "رجع",
      "رجّع",
      "استعد",
      "استعادة",
      "تراجع عن حذف",
      "رد",
      "طلع من السلة",
      "اخرج من المحذوفات",
      "استرد",
      "ارجع",
    ],
    arObjects: [...AR_MEDIA_NOUNS.slice(0, 12), "المحذوف", "آخر ملف محذوف", "من السلة"],
    enVerbs: [
      "restore",
      "recover",
      "undelete",
      "bring back",
      "untrash",
      "retrieve from trash",
      "undo delete",
      "rescue",
    ],
    enObjects: [...EN_MEDIA_NOUNS.slice(0, 10), "deleted file", "from trash", "last deleted"],
    franco: ["raga3 el malaf", "estarge3 el oghnya", "estarja3", "rga3 mn el salla"],
  },
  {
    intent: "empty_trash",
    domain: "files",
    descAr: "إفراغ سلة المحذوفات بالكامل",
    descEn: "Empty the trash bin completely",
    slots: [],
    arVerbs: [
      "افرغ",
      "تفريغ",
      "افراغ",
      "فضي",
      "فضّي",
      "نظف",
      "تنظيف",
      "امسح كل",
      "احذف كل",
    ],
    arObjects: ["سلة المحذوفات", "السلة", "المحذوفات", "سلة المهملات", "الملفات المحذوفة", "التراش"],
    enVerbs: ["empty", "clear", "purge", "clean", "wipe", "flush", "delete all in"],
    enObjects: ["trash", "the trash", "recycle bin", "bin", "deleted files", "trash folder"],
    franco: ["fady el salla", "emse7 el ma7zofat", "tafreegh el salla"],
  },
  {
    intent: "move_file",
    domain: "files",
    descAr: "نقل ملف إلى مجلد آخر",
    descEn: "Move a file to another folder",
    slots: ["target", "destination"],
    arVerbs: [
      "انقل",
      "نقل",
      "حرك",
      "تحريك",
      "ودي",
      "ودّي",
      "حط",
      "ضع",
      "حول",
      "تحويل مكان",
      "غير مكان",
      "غير مجلد",
      "انقل مكان",
    ],
    arObjects: AR_MEDIA_NOUNS,
    enVerbs: [
      "move",
      "relocate",
      "transfer",
      "put",
      "shift",
      "place",
      "change folder of",
      "send",
      "mv",
    ],
    enObjects: EN_MEDIA_NOUNS,
    franco: ["en2el el malaf", "wady el oghnya", "7ot el video", "na2l el file", "ghayar makan"],
  },
  {
    intent: "change_cover",
    domain: "metadata",
    descAr: "تغيير صورة الغلاف أو الصورة المصغرة لملف أو ألبوم",
    descEn: "Change cover art or thumbnail of a file",
    slots: ["target", "cover"],
    arVerbs: [
      "غير غلاف",
      "تغيير غلاف",
      "عدل غلاف",
      "تعديل غلاف",
      "غير صورة",
      "تغيير صورة",
      "ضع غلاف",
      "حط غلاف",
      "حط صورة",
      "بدل غلاف",
      "حدث غلاف",
      "عين غلاف",
      "تعيين غلاف",
      "غير كفر",
      "غير الكفر",
      "غير الصورة المصغرة",
      "اضف غلاف",
    ],
    arObjects: ["الأغنية", "الملف", "المقطع", "الفيديو", "الألبوم", "التراك", "المستند", "قائمة التشغيل", ""],
    enVerbs: [
      "change cover of",
      "change cover art",
      "set cover of",
      "update cover",
      "replace cover",
      "change thumbnail of",
      "set thumbnail",
      "change artwork",
      "set album art",
      "edit cover of",
      "assign cover to",
    ],
    enObjects: ["song", "track", "file", "video", "album", "playlist", "media", ""],
    franco: ["ghayar gholaf", "ghayar cover", "7ot sora lel oghnya", "3adel el cover"],
  },
  {
    intent: "remove_cover",
    domain: "metadata",
    descAr: "إزالة صورة الغلاف من ملف",
    descEn: "Remove cover art from a file",
    slots: ["target"],
    arVerbs: ["احذف غلاف", "ازل غلاف", "امسح غلاف", "شيل غلاف", "شيل الكفر", "احذف صورة غلاف", "ازالة الغلاف"],
    arObjects: ["الأغنية", "الملف", "الفيديو", "المقطع", "التراك", ""],
    enVerbs: ["remove cover", "delete cover", "clear cover", "remove thumbnail", "strip artwork"],
    enObjects: ["of song", "of file", "from track", "from video", ""],
    franco: ["sheel el cover", "emse7 el gholaf"],
  },
  {
    intent: "edit_artist",
    domain: "metadata",
    descAr: "تعديل اسم الفنان أو المطرب لملف صوتي أو فيديو",
    descEn: "Edit the artist name of a track",
    slots: ["target", "newValue"],
    arVerbs: [
      "غير الفنان",
      "غير اسم الفنان",
      "عدل الفنان",
      "تعديل الفنان",
      "غير المطرب",
      "غير المغني",
      "خلي الفنان",
      "عين الفنان",
      "اضف فنان",
      "حدث الفنان",
      "ضع اسم الفنان",
    ],
    arObjects: ["للأغنية", "للملف", "للمقطع", "للتراك", "في", ""],
    enVerbs: [
      "change artist of",
      "set artist of",
      "edit artist",
      "update artist",
      "modify artist",
      "set singer of",
      "rename artist of",
    ],
    enObjects: ["song", "track", "file", "audio", ""],
    franco: ["ghayar el fanan", "3adel el motreb", "set fanan"],
  },
  {
    intent: "edit_album",
    domain: "metadata",
    descAr: "تعديل اسم الألبوم لملف صوتي",
    descEn: "Edit the album name of a track",
    slots: ["target", "newValue"],
    arVerbs: [
      "غير الالبوم",
      "غير الألبوم",
      "عدل الالبوم",
      "تعديل الألبوم",
      "غير اسم الألبوم",
      "عين الألبوم",
      "خلي الالبوم",
      "اضف الى البوم",
      "حدث الألبوم",
    ],
    arObjects: ["للأغنية", "للملف", "للتراك", "للمقطع", ""],
    enVerbs: ["change album of", "set album of", "edit album", "update album", "modify album", "assign album"],
    enObjects: ["song", "track", "file", ""],
    franco: ["ghayar el album", "3adel el albom"],
  },
  {
    intent: "edit_genre",
    domain: "metadata",
    descAr: "تعديل النوع الموسيقي أو التصنيف لملف",
    descEn: "Edit the genre of a media file",
    slots: ["target", "newValue"],
    arVerbs: [
      "غير النوع",
      "عدل النوع",
      "تغيير التصنيف",
      "غير تصنيف",
      "غير النوع الموسيقي",
      "عين النوع",
      "صنف",
      "خلي نوع",
    ],
    arObjects: ["الأغنية", "الملف", "التراك", "الفيديو", "الموسيقى", ""],
    enVerbs: ["change genre of", "set genre", "edit genre", "update genre", "classify", "set category of"],
    enObjects: ["song", "track", "file", "video", ""],
    franco: ["ghayar el no3", "3adel el tasneef"],
  },
  {
    intent: "edit_year",
    domain: "metadata",
    descAr: "تعديل سنة الإصدار لملف",
    descEn: "Edit the release year of a file",
    slots: ["target", "newValue"],
    arVerbs: ["غير سنة", "عدل السنة", "تغيير سنة الإصدار", "عين سنة", "خلي السنة", "حدث سنة"],
    arObjects: ["الأغنية", "الملف", "الألبوم", "الفيديو", ""],
    enVerbs: ["change year of", "set year", "edit year", "update release year"],
    enObjects: ["song", "track", "file", "album", ""],
    franco: ["ghayar el sana", "3adel sanat el esdar"],
  },
  {
    intent: "edit_lyrics",
    domain: "metadata",
    descAr: "إضافة أو تعديل كلمات الأغنية (Lyrics / LRC)",
    descEn: "Add or edit track lyrics",
    slots: ["target", "newValue"],
    arVerbs: ["اضف كلمات", "عدل كلمات", "غير كلمات", "احفظ كلمات", "ضع كلمات", "اكتب كلمات", "تعديل الكلمات", "اعرض كلمات"],
    arObjects: ["الأغنية", "المقطع", "التراك", "الموسيقى", "الأغنية الحالية", ""],
    enVerbs: ["add lyrics to", "edit lyrics of", "set lyrics", "update lyrics", "show lyrics", "open lyrics"],
    enObjects: ["song", "track", "current song", ""],
    franco: ["3adel el kalemat", "def lyrics", "wariny el kalemat"],
  },
  {
    intent: "add_tag",
    domain: "metadata",
    descAr: "إضافة وسم (Tag) إلى ملف لتسهيل البحث والتنظيم",
    descEn: "Add a tag to a file",
    slots: ["target", "newValue"],
    arVerbs: ["اضف وسم", "أضف تاج", "حط وسم", "ضع علامة", "وسم", "اضف هاشتاج", "اربط بوسم", "اضف تصنيف"],
    arObjects: ["للملف", "للأغنية", "للفيديو", "للصورة", "للمستند", "على", ""],
    enVerbs: ["add tag", "tag", "label", "add label to", "attach tag to"],
    enObjects: ["file", "song", "video", "image", "document", ""],
    franco: ["def tag", "7ot wasm"],
  },
  {
    intent: "toggle_favorite",
    domain: "files",
    descAr: "إضافة أو إزالة ملف من المفضلة",
    descEn: "Add or remove a file from favorites",
    slots: ["target"],
    arVerbs: [
      "اضف للمفضلة",
      "أضف إلى المفضلة",
      "حط في المفضلة",
      "فضل",
      "اعجبني",
      "نجم",
      "ضع نجمة على",
      "احفظ في المفضلة",
      "شيل من المفضلة",
      "ازل من المفضلة",
      "مفضلة",
      "لايك",
    ],
    arObjects: [...AR_MEDIA_NOUNS.slice(0, 12), "الحالي", "الأغنية الحالية", ""],
    enVerbs: [
      "favorite",
      "add to favorites",
      "star",
      "like",
      "heart",
      "bookmark to favorites",
      "unfavorite",
      "remove from favorites",
      "mark as favorite",
    ],
    enObjects: [...EN_MEDIA_NOUNS.slice(0, 10), "this song", "current track", ""],
    franco: ["7ot fel mofadala", "def lel favorites", "3mel like", "sheel mn el mofadala"],
  },
  {
    intent: "file_info",
    domain: "files",
    descAr: "عرض التفاصيل والمعلومات الكاملة لأي ملف",
    descEn: "Show full metadata and details of a file",
    slots: ["target"],
    arVerbs: [
      "معلومات",
      "تفاصيل",
      "خصائص",
      "اعرض معلومات",
      "وريني تفاصيل",
      "بيانات",
      "ما هو حجم",
      "كم حجم",
      "كم مدة",
      "افحص",
      "اظهر بيانات",
      "مواصفات",
    ],
    arObjects: AR_MEDIA_NOUNS,
    enVerbs: [
      "info about",
      "details of",
      "properties of",
      "metadata of",
      "inspect",
      "show info for",
      "what is the size of",
      "tell me about",
      "check details of",
    ],
    enObjects: EN_MEDIA_NOUNS,
    franco: ["ma3lomat el malaf", "tafaseel el oghnya", "kam 7agm el video"],
  },
  {
    intent: "summarize_doc",
    domain: "documents",
    descAr: "قراءة وتلخيص محتوى ملف نصي أو مستند محلياً",
    descEn: "Read and summarize a text document locally",
    slots: ["target"],
    arVerbs: ["لخص", "تلخيص", "اقرأ", "قراءة", "اعرض محتوى", "ما محتوى", "حلل نص", "استخرج ملخص", "وريني محتوى"],
    arObjects: ["المستند", "الملف", "الوثيقة", "النص", "المقال", "ملف التكست", "الملف النصي", ""],
    enVerbs: ["summarize", "summary of", "read content of", "preview text of", "analyze document", "extract text from"],
    enObjects: ["document", "file", "text", "doc", "note", "markdown", ""],
    franco: ["lakhas el mostanad", "e2ra el malaf", "talkhees"],
  },
  {
    intent: "batch_organize_type",
    domain: "automation",
    descAr: "تنظيم وترتيب جميع الملفات تلقائياً داخل مجلداتها حسب النوع",
    descEn: "Auto-organize all files into folders by media type",
    slots: [],
    arVerbs: [
      "نظم",
      "رتب",
      "تنظيم",
      "ترتيب",
      "صنف",
      "تصنيف",
      "افرز",
      "فرز",
      "وزع",
      "تنظيم تلقائي",
      "رتب تلقائياً",
      "نظف ورتب",
    ],
    arObjects: ["كل الملفات", "جميع الملفات", "الملفات حسب النوع", "المكتبة", "ملفاتي", "المجلدات تلقائياً", "الميديا"],
    enVerbs: ["organize", "auto organize", "sort", "categorize", "tidy up", "arrange", "group"],
    enObjects: ["all files", "files by type", "my library", "everything", "media into folders", "files automatically"],
    franco: ["rateb el malafat", "nazzam el maktaba", "farz el files"],
  },
  {
    intent: "batch_organize_artist",
    domain: "automation",
    descAr: "إنشاء مجلدات وتنظيم الأغاني تلقائياً حسب اسم الفنان",
    descEn: "Auto-organize music into folders by artist",
    slots: [],
    arVerbs: ["رتب الأغاني", "نظم الموسيقى", "وزع الأغاني", "افرز الأغاني", "صنف الموسيقى", "جمع الأغاني"],
    arObjects: ["حسب الفنان", "حسب المطرب", "في مجلدات للفنانين", "حسب المغني", "بالفنان"],
    enVerbs: ["organize music", "sort songs", "group tracks", "arrange audio"],
    enObjects: ["by artist", "into artist folders", "by singer", "per artist"],
    franco: ["rateb el aghany 7asab el fanan", "nazzam bel fanan"],
  },
  {
    intent: "find_duplicates",
    domain: "automation",
    descAr: "البحث عن الملفات المكررة في المكتبة",
    descEn: "Scan and find duplicate files in the library",
    slots: [],
    arVerbs: [
      "ابحث عن",
      "اوجد",
      "اكتشف",
      "اعرض",
      "افحص",
      "كشف",
      "وريني",
      "هل يوجد",
      "طلع",
    ],
    arObjects: ["الملفات المكررة", "المكررات", "ملفات مكررة", "أغاني مكررة", "صور مكررة", "التكرارات", "النسخ المكررة"],
    enVerbs: ["find", "detect", "scan for", "show", "check for", "locate", "search"],
    enObjects: ["duplicates", "duplicate files", "duplicate songs", "duplicate photos", "repeated files", "copies"],
    franco: ["dawar 3ala el mokararat", "malafat mokarara", "find mokarar"],
  },
  {
    intent: "create_folder",
    domain: "folders",
    descAr: "إنشاء مجلد جديد",
    descEn: "Create a new folder",
    slots: ["newValue"],
    arVerbs: [
      "انشئ مجلد",
      "أنشئ مجلد",
      "اعمل مجلد",
      "سوي مجلد",
      "إنشاء مجلد",
      "اضف مجلد",
      "مجلد جديد",
      "اعمل فولدر",
      "انشئ فولدر",
      "فولدر جديد",
      "افتح مجلد جديد",
    ],
    arObjects: ["باسم", "جديد باسم", "اسمه", "جديد", ""],
    enVerbs: ["create folder", "new folder", "make folder", "add folder", "mkdir", "create directory", "make a new folder"],
    enObjects: ["called", "named", "with name", ""],
    franco: ["e3mel folder gedeed", "anshe2 mogalad", "sawy folder"],
  },
  {
    intent: "rename_folder",
    domain: "folders",
    descAr: "إعادة تسمية مجلد موجود",
    descEn: "Rename an existing folder",
    slots: ["target", "newValue"],
    arVerbs: ["غير اسم مجلد", "غير اسم المجلد", "عدل اسم مجلد", "اعد تسمية مجلد", "تغيير اسم فولدر", "سمي المجلد"],
    arObjects: ["الى", "باسم", ""],
    enVerbs: ["rename folder", "change folder name", "edit folder name", "rename directory"],
    enObjects: ["to", "as", ""],
    franco: ["ghayar esm el folder", "3adel esm el mogalad"],
  },
  {
    intent: "delete_folder",
    domain: "folders",
    descAr: "حذف مجلد من المكتبة",
    descEn: "Delete a folder",
    slots: ["target"],
    arVerbs: ["احذف مجلد", "احذف المجلد", "امسح مجلد", "امسح فولدر", "شيل مجلد", "ازل المجلد", "حذف مجلد"],
    arObjects: ["", "بالكامل"],
    enVerbs: ["delete folder", "remove folder", "erase folder", "rmdir", "drop folder", "delete directory"],
    enObjects: [""],
    franco: ["emse7 el folder", "e7zef el mogalad"],
  },
  {
    intent: "list_folders",
    domain: "folders",
    descAr: "عرض قائمة جميع المجلدات وعدد الملفات بداخلها",
    descEn: "List all folders and their file counts",
    slots: [],
    arVerbs: ["اعرض المجلدات", "قائمة المجلدات", "ما هي المجلدات", "كم مجلد", "وريني المجلدات", "اظهر الفولدرات", "عرض كل المجلدات"],
    arObjects: ["عندي", "في المكتبة", "الموجودة", ""],
    enVerbs: ["list folders", "show folders", "all folders", "how many folders", "display directories", "view folders"],
    enObjects: ["in library", ""],
    franco: ["wariny el folders", "e3red el mogaladat"],
  },
  {
    intent: "link_device_folder",
    domain: "storage",
    descAr: "ربط مجلد محلي من الجهاز مباشرة بدون نسخ (File System Access API)",
    descEn: "Link a local device folder directly in-place",
    slots: [],
    arVerbs: [
      "اربط مجلد",
      "ربط مجلد",
      "افتح مجلد من الجهاز",
      "اضف مجلد من الكمبيوتر",
      "وصل مجلد",
      "اقرأ مجلد محلي",
      "ربط مجلد خارجي",
      "استعراض ملفات الجهاز",
      "صلاحية الوصول للملفات",
    ],
    arObjects: ["من الجهاز", "محلي", "بدون نسخ", "مباشرة", ""],
    enVerbs: ["link folder", "mount folder", "connect local folder", "open device folder", "attach directory", "grant folder access"],
    enObjects: ["from device", "in place", "without copying", ""],
    franco: ["erbot folder mn el gehaz", "efta7 mogalad ma7aly"],
  },
  {
    intent: "import_files",
    domain: "storage",
    descAr: "فتح نافذة استيراد ورفع ملفات جديدة إلى المكتبة",
    descEn: "Open file import dialog",
    slots: [],
    arVerbs: ["استورد", "استيراد", "ارفع", "رفع", "اضف ملفات", "أضف ملفات", "حمل ملفات", "ادخل ملفات", "جيب ملفات"],
    arObjects: ["ملفات", "أغاني", "فيديوهات", "صور", "مستندات", "ملف جديد", "موسيقى", ""],
    enVerbs: ["import", "upload", "add files", "bring in", "load files", "add new"],
    enObjects: ["files", "songs", "videos", "images", "documents", "media", "music", ""],
    franco: ["erfa3 malafat", "def files", "import aghany"],
  },
  {
    intent: "create_playlist",
    domain: "playlists",
    descAr: "إنشاء قائمة تشغيل جديدة",
    descEn: "Create a new playlist",
    slots: ["newValue"],
    arVerbs: [
      "انشئ قائمة تشغيل",
      "أنشئ قائمة",
      "اعمل قائمة تشغيل",
      "اعمل بلاي ليست",
      "سوي قائمة تشغيل",
      "قائمة تشغيل جديدة",
      "بلايليست جديدة",
      "اضف قائمة تشغيل",
      "انشئ بلايليست",
      "كون قائمة",
    ],
    arObjects: ["باسم", "اسمها", "جديدة باسم", "جديدة", ""],
    enVerbs: ["create playlist", "new playlist", "make playlist", "add playlist", "build playlist", "create a new playlist"],
    enObjects: ["called", "named", ""],
    franco: ["e3mel playlist", "anshe2 qaymet tashgheel", "sawy playlist gedeeda"],
  },
  {
    intent: "rename_playlist",
    domain: "playlists",
    descAr: "إعادة تسمية قائمة تشغيل",
    descEn: "Rename a playlist",
    slots: ["target", "newValue"],
    arVerbs: ["غير اسم قائمة", "غير اسم القائمة", "عدل اسم قائمة التشغيل", "غير اسم بلاي ليست", "اعد تسمية قائمة"],
    arObjects: ["التشغيل", "الى", ""],
    enVerbs: ["rename playlist", "change playlist name", "edit playlist name"],
    enObjects: ["to", ""],
    franco: ["ghayar esm el playlist", "3adel esm el qayma"],
  },
  {
    intent: "delete_playlist",
    domain: "playlists",
    descAr: "حذف قائمة تشغيل",
    descEn: "Delete a playlist",
    slots: ["target"],
    arVerbs: ["احذف قائمة", "احذف قائمة التشغيل", "امسح قائمة", "احذف بلاي ليست", "شيل البلاي ليست", "ازل قائمة"],
    arObjects: ["التشغيل", ""],
    enVerbs: ["delete playlist", "remove playlist", "erase playlist", "drop playlist"],
    enObjects: [""],
    franco: ["emse7 el playlist", "e7zef el qayma"],
  },
  {
    intent: "add_to_playlist",
    domain: "playlists",
    descAr: "إضافة أغنية أو فيديو إلى قائمة تشغيل",
    descEn: "Add a track or video to a playlist",
    slots: ["target", "destination"],
    arVerbs: [
      "اضف الى قائمة",
      "أضف إلى قائمة التشغيل",
      "حط في قائمة",
      "حط في بلاي ليست",
      "ضيف لقائمة",
      "اضف للبلايليست",
      "ادخل في قائمة",
      "ضع في قائمة",
    ],
    arObjects: ["الأغنية", "الملف", "المقطع", "الفيديو", "التراك", "الأغنية الحالية", ""],
    enVerbs: ["add to playlist", "put in playlist", "insert into playlist", "save to playlist", "append to playlist"],
    enObjects: ["song", "track", "file", "video", "current song", ""],
    franco: ["def lel playlist", "7ot el oghnya fel qayma"],
  },
  {
    intent: "remove_from_playlist",
    domain: "playlists",
    descAr: "إزالة عنصر من قائمة تشغيل",
    descEn: "Remove a track from a playlist",
    slots: ["target", "destination"],
    arVerbs: ["احذف من قائمة", "ازل من قائمة التشغيل", "شيل من البلاي ليست", "اخرج من قائمة", "امسح من قائمة"],
    arObjects: ["الأغنية", "الملف", "المقطع", "التراك", ""],
    enVerbs: ["remove from playlist", "delete from playlist", "take out of playlist"],
    enObjects: ["song", "track", "file", ""],
    franco: ["sheel mn el playlist", "emse7 mn el qayma"],
  },
  {
    intent: "play_playlist",
    domain: "playlists",
    descAr: "تشغيل قائمة تشغيل معينة",
    descEn: "Play a specific playlist",
    slots: ["target"],
    arVerbs: ["شغل قائمة", "شغل قائمة التشغيل", "شغل بلاي ليست", "افتح وشغل قائمة", "تشغيل قائمة", "شغل البلايليست"],
    arObjects: ["المفضلة", "الأكثر تشغيلاً", "المضافة مؤخراً", "التشغيل", ""],
    enVerbs: ["play playlist", "start playlist", "run playlist", "listen to playlist"],
    enObjects: ["favorites", "most played", "recent", ""],
    franco: ["shaghal el playlist", "shaghal qayma"],
  },
  {
    intent: "list_playlists",
    domain: "playlists",
    descAr: "عرض جميع قوائم التشغيل المتوفرة",
    descEn: "List all available playlists",
    slots: [],
    arVerbs: ["اعرض قوائم التشغيل", "ما هي قوائم التشغيل", "وريني البلاي ليست", "كم قائمة تشغيل", "قوائمي", "اظهر القوائم"],
    arObjects: ["عندي", "الموجودة", ""],
    enVerbs: ["list playlists", "show playlists", "my playlists", "all playlists", "how many playlists"],
    enObjects: [""],
    franco: ["wariny el playlists", "e3red el qawayem"],
  },
  {
    intent: "play_media",
    domain: "playback",
    descAr: "تشغيل أو فتح أغنية أو فيديو أو صورة أو مستند",
    descEn: "Play or open a song, video, image, or document",
    slots: ["target"],
    arVerbs: [
      "شغل",
      "شغّل",
      "تشغيل",
      "افتح",
      "فتح",
      "اعرض",
      "اسمعني",
      "سمعني",
      "خليني اسمع",
      "ابدا تشغيل",
      "ابدأ",
      "عرض",
      "وريني",
    ],
    arObjects: AR_MEDIA_NOUNS,
    enVerbs: ["play", "open", "start", "launch", "run", "listen to", "watch", "view", "put on"],
    enObjects: EN_MEDIA_NOUNS,
    franco: ["shaghal el oghnya", "shaghal el video", "efta7 el malaf", "sama3ny", "shghl"],
  },
  {
    intent: "pause_media",
    domain: "playback",
    descAr: "إيقاف التشغيل مؤقتاً",
    descEn: "Pause current playback",
    slots: [],
    arVerbs: ["اوقف", "أوقف", "وقف", "وقّف", "ايقاف مؤقت", "إيقاف مؤقت", "اسكت", "توقف", "بوز", "اطفي الصوت", "وقف التشغيل"],
    arObjects: ["الأغنية", "الموسيقى", "الفيديو", "التشغيل", "المشغل", "الصوت", "المقطع", "مؤقتاً", ""],
    enVerbs: ["pause", "hold", "freeze", "stop playing", "pause playback", "halt"],
    enObjects: ["music", "song", "video", "playback", "player", "audio", "track", ""],
    franco: ["wa2af el oghnya", "wa2af", "pause el video", "awqef"],
  },
  {
    intent: "resume_media",
    domain: "playback",
    descAr: "استئناف ومتابعة التشغيل",
    descEn: "Resume current playback",
    slots: [],
    arVerbs: ["استأنف", "كمل", "كمّل", "تابع", "واصل", "ارجع شغل", "اكمل", "إكمال", "متابعة", "استئناف"],
    arObjects: ["التشغيل", "الأغنية", "الموسيقى", "الفيديو", "المقطع", "من حيث توقفنا", ""],
    enVerbs: ["resume", "continue", "unpause", "keep playing", "carry on", "play again"],
    enObjects: ["playback", "music", "song", "video", "track", ""],
    franco: ["kamel el oghnya", "kamel tashgheel", "tabe3"],
  },
  {
    intent: "next_track",
    domain: "playback",
    descAr: "الانتقال إلى المقطع التالي في قائمة الانتظار",
    descEn: "Skip to the next track",
    slots: [],
    arVerbs: ["التالي", "اللي بعده", "اللي بعدها", "تخطى", "تخطي", "اعدي", "عدي", "شغل اللي بعده", "انتقل للتالي", "اقلب", "نكست", "البعده"],
    arObjects: ["الأغنية", "المقطع", "الفيديو", "التراك", "الأغنية التالية", ""],
    enVerbs: ["next", "skip", "next track", "next song", "next video", "play next", "go next", "forward track", "skip this"],
    enObjects: ["song", "track", "video", "one", ""],
    franco: ["elly ba3do", "next oghnya", "3ady el oghnya", "el taly", "e2leb"],
  },
  {
    intent: "prev_track",
    domain: "playback",
    descAr: "الرجوع إلى المقطع السابق",
    descEn: "Go back to the previous track",
    slots: [],
    arVerbs: ["السابق", "اللي قبله", "اللي قبلها", "ارجع للي قبله", "رجع للسابق", "شغل السابق", "الأغنية السابقة", "القبله", "باك"],
    arObjects: ["الأغنية", "المقطع", "الفيديو", "التراك", ""],
    enVerbs: ["previous", "prev", "go back", "last song", "previous track", "play previous", "back one", "prior track"],
    enObjects: ["song", "track", "video", ""],
    franco: ["elly 2ablo", "erga3 lel sabe2", "prev oghnya"],
  },
  {
    intent: "seek_forward",
    domain: "playback",
    descAr: "تقديم التشغيل للأمام بعدد من الثواني أو الدقائق",
    descEn: "Seek forward by seconds or minutes",
    slots: ["seconds"],
    arVerbs: ["قدم", "قدّم", "تقديم", "مشي لقدام", "جري", "جرّي", "اقفز للأمام", "تقدم", "زود وقت", "عدي"],
    arObjects: ["10 ثواني", "15 ثانية", "30 ثانية", "دقيقة", "شوية", "للأمام", "قدام", "الفيديو", "الأغنية", ""],
    enVerbs: ["seek forward", "fast forward", "skip forward", "jump ahead", "advance", "forward by", "go ahead"],
    enObjects: ["10 seconds", "15 seconds", "30 seconds", "1 minute", "a bit", ""],
    franco: ["2adem 10 sawany", "gary el video", "qadem shwaya"],
  },
  {
    intent: "seek_backward",
    domain: "playback",
    descAr: "إرجاع التشغيل للخلف بعدد من الثواني أو الدقائق",
    descEn: "Rewind playback by seconds or minutes",
    slots: ["seconds"],
    arVerbs: ["رجع", "رجّع", "ارجع للخلف", "ترجيع", "إرجاع", "اعادة", "رجع لورا", "تراجع", "اقفز للخلف"],
    arObjects: ["10 ثواني", "15 ثانية", "30 ثانية", "دقيقة", "شوية", "للخلف", "لورا", "من البداية", ""],
    enVerbs: ["rewind", "seek backward", "skip back", "go back", "jump back", "back by", "replay last"],
    enObjects: ["10 seconds", "15 seconds", "30 seconds", "1 minute", "a bit", ""],
    franco: ["raga3 10 sawany", "erga3 lewara", "raga3 shwaya"],
  },
  {
    intent: "set_volume",
    domain: "audio",
    descAr: "ضبط مستوى الصوت إلى نسبة محددة (0% - 100%)",
    descEn: "Set audio volume to a specific percentage",
    slots: ["value"],
    arVerbs: ["اضبط الصوت", "خلي الصوت", "اجعل الصوت", "حط الصوت", "غير الصوت", "مستوى الصوت", "درجة الصوت", "الصوت على", "ظبط الصوت"],
    arObjects: ["على 50%", "على 80%", "على 100%", "على 30%", "على 20%", "على 70%", "النصف", "عالآخر", "للأقصى", ""],
    enVerbs: ["set volume to", "volume to", "change volume to", "make volume", "adjust volume to", "put volume at", "vol"],
    enObjects: ["50%", "80%", "100%", "30%", "25%", "75%", "max", "half", ""],
    franco: ["khaly el sot", "ezbot el sot", "volume 50"],
  },
  {
    intent: "volume_up",
    domain: "audio",
    descAr: "رفع مستوى الصوت",
    descEn: "Increase the volume",
    slots: [],
    arVerbs: ["علي الصوت", "علّي الصوت", "ارفع الصوت", "زود الصوت", "زيادة الصوت", "رفع الصوت", "اعلى", "قوي الصوت", "اعلي الصوت"],
    arObjects: ["شوية", "قليلاً", "أكثر", "كتير", "عالآخر", ""],
    enVerbs: ["volume up", "turn up", "increase volume", "raise volume", "louder", "make it louder", "boost sound"],
    enObjects: ["the volume", "a bit", "more", ""],
    franco: ["3aly el sot", "erfa3 el sot", "zawed el sot"],
  },
  {
    intent: "volume_down",
    domain: "audio",
    descAr: "خفض مستوى الصوت",
    descEn: "Decrease the volume",
    slots: [],
    arVerbs: ["وطي الصوت", "وطّي الصوت", "اخفض الصوت", "خفض الصوت", "قلل الصوت", "نزل الصوت", "هدي الصوت", "تخفيض الصوت"],
    arObjects: ["شوية", "قليلاً", "أكثر", "كتير", ""],
    enVerbs: ["volume down", "turn down", "decrease volume", "lower volume", "quieter", "make it quieter", "softer"],
    enObjects: ["the volume", "a bit", "more", ""],
    franco: ["waty el sot", "2alel el sot", "nazel el sot"],
  },
  {
    intent: "mute_audio",
    domain: "audio",
    descAr: "كتم أو إلغاء كتم الصوت",
    descEn: "Mute or unmute audio",
    slots: [],
    arVerbs: ["اكتم الصوت", "كتم الصوت", "صامت", "ميوت", "اسكت الصوت", "اقفل الصوت", "الغي الكتم", "افتح الصوت", "رجع الصوت"],
    arObjects: ["الآن", "مؤقتاً", ""],
    enVerbs: ["mute", "silence", "mute audio", "mute sound", "unmute", "turn off sound", "turn on sound"],
    enObjects: ["player", "audio", "video", ""],
    franco: ["ektem el sot", "katm el sot", "e3mel mute", "fok el katm"],
  },
  {
    intent: "set_volume_boost",
    domain: "audio",
    descAr: "تضخيم الصوت حتى 200% (Volume Booster)",
    descEn: "Boost audio loudness up to 200%",
    slots: ["value"],
    arVerbs: ["ضخم الصوت", "تضخيم الصوت", "مضخم الصوت", "بوست الصوت", "فوليوم بوست", "ارفع الصوت لـ 200", "عزز الصوت", "تقوية الصوت"],
    arObjects: ["150%", "200%", "125%", "180%", "لأقصى حد", ""],
    enVerbs: ["volume boost", "boost volume to", "amplify audio", "set booster to", "max loudness", "extra volume"],
    enObjects: ["150%", "200%", "125%", "180%", ""],
    franco: ["dakham el sot", "boost el sot 200"],
  },
  {
    intent: "set_speed",
    domain: "playback",
    descAr: "تغيير سرعة التشغيل (0.25x إلى 3x)",
    descEn: "Change playback speed",
    slots: ["value"],
    arVerbs: ["غير السرعة", "اضبط السرعة", "سرع", "سرّع", "بطئ", "بطّئ", "تبطيء", "تسريع", "سرعة التشغيل", "خلي السرعة"],
    arObjects: ["1.5", "2x", "1.25", "0.75", "0.5", "عادية", "طبيعية", "الفيديو", "الأغنية", ""],
    enVerbs: ["set speed to", "change speed", "playback speed", "speed up", "slow down", "play at", "faster", "slower"],
    enObjects: ["1.5x", "2x", "1.25x", "0.75x", "0.5x", "normal", "1x", ""],
    franco: ["sara3 el video", "bata2 el oghnya", "khaly el sor3a 2x"],
  },
  {
    intent: "set_repeat",
    domain: "playback",
    descAr: "تغيير وضع التكرار الدائم (إيقاف / الكل / مقطع واحد / A-B)",
    descEn: "Set persistent repeat mode (off / all / one / A-B)",
    slots: ["mode"],
    arVerbs: [
      "كرر",
      "كرّر",
      "تكرار",
      "فعل التكرار",
      "شغل التكرار",
      "الغي التكرار",
      "وقف التكرار",
      "اعد",
      "إعادة",
      "لوب",
      "وضع التكرار",
      "خليها تعيد",
    ],
    arObjects: [
      "الأغنية",
      "المقطع",
      "مقطع واحد",
      "الكل",
      "القائمة",
      "جميع الأغاني",
      "دائماً",
      "موقوف",
      "الفيديو",
      "بشكل دائم",
      "",
    ],
    enVerbs: ["repeat", "loop", "enable repeat", "turn on repeat", "turn off repeat", "disable repeat", "set repeat to"],
    enObjects: ["one", "this song", "all", "playlist", "queue", "off", "forever", "single", "track", ""],
    franco: ["karar el oghnya", "shaghal el tekrar", "wa2af el tekrar", "loop el oghnya"],
  },
  {
    intent: "toggle_shuffle",
    domain: "playback",
    descAr: "تفعيل أو إيقاف التشغيل العشوائي (Shuffle)",
    descEn: "Toggle shuffle playback mode",
    slots: [],
    arVerbs: [
      "عشوائي",
      "تشغيل عشوائي",
      "شغل عشوائي",
      "فعل العشوائي",
      "الغي العشوائي",
      "وقف العشوائي",
      "اخلط",
      "خلط",
      "شافل",
      "خربط القائمة",
    ],
    arObjects: ["الأغاني", "القائمة", "الموسيقى", "التشغيل", ""],
    enVerbs: ["shuffle", "turn on shuffle", "enable shuffle", "disable shuffle", "turn off shuffle", "randomize", "mix up"],
    enObjects: ["queue", "playlist", "songs", "tracks", "music", ""],
    franco: ["shaghal 3ashwa2y", "e3mel shuffle", "ekhlet el aghany"],
  },
  {
    intent: "set_sleep_timer",
    domain: "timer",
    descAr: "ضبط مؤقت النوم الدائم (يعمل حتى بعد إغلاق المتصفح أو الجهاز)",
    descEn: "Set persistent sleep timer",
    slots: ["minutes"],
    arVerbs: [
      "مؤقت النوم",
      "مؤقت التشغيل",
      "اضبط مؤقت",
      "حط مؤقت",
      "اعمل تايمر",
      "شغل التايمر",
      "اطفي بعد",
      "وقف بعد",
      "اقفل بعد",
      "اوقف التشغيل بعد",
      "تايمر نوم",
      "مؤقت ايقاف",
      "ظبط منبه ايقاف",
    ],
    arObjects: [
      "5 دقائق",
      "10 دقائق",
      "15 دقيقة",
      "20 دقيقة",
      "30 دقيقة",
      "نص ساعة",
      "نصف ساعة",
      "45 دقيقة",
      "ساعة",
      "60 دقيقة",
      "ساعة ونصف",
      "نهاية الأغنية",
      "بعد الأغنية دي",
      "",
    ],
    enVerbs: [
      "sleep timer",
      "set sleep timer",
      "set timer for",
      "stop playing in",
      "stop after",
      "turn off in",
      "pause after",
      "auto stop in",
      "shutdown timer",
    ],
    enObjects: [
      "5 minutes",
      "10 minutes",
      "15 minutes",
      "20 minutes",
      "30 minutes",
      "45 minutes",
      "1 hour",
      "60 minutes",
      "end of track",
      "this song",
      "",
    ],
    franco: ["mo2aket el nom", "e3mel timer", "etfy ba3d 30 d2e2a", "wa2af ba3d nos sa3a"],
  },
  {
    intent: "cancel_sleep_timer",
    domain: "timer",
    descAr: "إلغاء مؤقت النوم النشط",
    descEn: "Cancel the active sleep timer",
    slots: [],
    arVerbs: ["الغي المؤقت", "إلغاء مؤقت النوم", "وقف التايمر", "احذف المؤقت", "اطفي المؤقت", "شيل التايمر", "الغاء التايمر"],
    arObjects: ["النوم", "التشغيل", "الآن", ""],
    enVerbs: ["cancel sleep timer", "stop timer", "turn off timer", "clear sleep timer", "disable timer", "remove timer"],
    enObjects: [""],
    franco: ["elghy el timer", "wa2af el mo2aket"],
  },
  {
    intent: "check_sleep_timer",
    domain: "timer",
    descAr: "معرفة الوقت المتبقي في مؤقت النوم",
    descEn: "Check remaining sleep timer duration",
    slots: [],
    arVerbs: ["كم باقي على المؤقت", "حالة المؤقت", "فاضل كام على التايمر", "متى يقف التشغيل", "الوقت المتبقي في المؤقت", "هل المؤقت شغال"],
    arObjects: ["", "النوم"],
    enVerbs: ["check sleep timer", "how much time left on timer", "timer status", "remaining timer", "when will music stop"],
    enObjects: [""],
    franco: ["kam ba2y fel timer", "fadel ad eh 3ala el mo2aket"],
  },
  {
    intent: "set_eq_preset",
    domain: "audio",
    descAr: "تغيير وضع المعادل الصوتي (Equalizer Preset)",
    descEn: "Change equalizer preset",
    slots: ["preset"],
    arVerbs: [
      "غير المعادل",
      "اضبط المعادل",
      "وضع المعادل",
      "المعادل على",
      "اكولايزر",
      "شغل وضع صوت",
      "خلي الصوت",
      "تأثير الصوت",
      "حول المعادل",
    ],
    arObjects: [
      "عادي",
      "بوب",
      "روك",
      "جاز",
      "كلاسيك",
      "دانس",
      "هيب هوب",
      "ميتال",
      "فولك",
      "بيس عميق",
      "صوتي",
      "فلات",
      "مسطح",
      "الكترونيك",
    ],
    enVerbs: ["set equalizer to", "set eq to", "eq preset", "change equalizer", "equalizer mode", "sound preset"],
    enObjects: [
      "normal",
      "flat",
      "pop",
      "rock",
      "jazz",
      "classical",
      "dance",
      "hip hop",
      "heavy metal",
      "folk",
      "vocal",
      "deep bass",
    ],
    franco: ["ghayar el equalizer", "khaly el eq bass", "shaghal eq rock"],
  },
  {
    intent: "set_bass",
    domain: "audio",
    descAr: "تعديل قوة البيس (Bass Boost)",
    descEn: "Adjust bass boost level",
    slots: ["value"],
    arVerbs: ["زود البيس", "علي البيس", "قوي البيس", "قلل البيس", "اضبط البيس", "بيس بوست", "تعزيز البيس", "خلي البيس"],
    arObjects: ["على 80", "على 100", "على 50", "عالآخر", "صفر", "شوية", ""],
    enVerbs: ["set bass to", "boost bass", "increase bass", "more bass", "less bass", "bass boost", "turn up bass"],
    enObjects: ["50%", "80%", "100%", "max", "off", ""],
    franco: ["zawed el bass", "3aly el base", "bass boost"],
  },
  {
    intent: "set_reverb",
    domain: "audio",
    descAr: "ضبط تأثير الصدى (Reverb) والصوت المحيطي ثلاثي الأبعاد",
    descEn: "Adjust reverb and 3D surround virtualizer",
    slots: ["value"],
    arVerbs: ["اضبط الصدى", "زود الصدى", "شغل الصدى", "ريفيرب", "صوت محيطي", "صوت ثلاثي الابعاد", "3d صوت", "قلل الصدى", "الغي الصدى"],
    arObjects: ["50%", "80%", "خفيف", "قوي", "0%", ""],
    enVerbs: ["set reverb to", "add reverb", "echo effect", "enable 3d sound", "virtualizer", "surround sound", "disable reverb"],
    enObjects: ["50%", "80%", "off", "max", ""],
    franco: ["shaghal el sada", "zawed el reverb", "sot 3d"],
  },
  {
    intent: "set_brightness",
    domain: "video",
    descAr: "تعديل مستوى إضاءة وسطوع الفيديو/الشاشة",
    descEn: "Adjust video player brightness",
    slots: ["value"],
    arVerbs: [
      "علي الاضاءة",
      "وطي الاضاءة",
      "ارفع السطوع",
      "اخفض السطوع",
      "اضبط الإضاءة",
      "غير الإضاءة",
      "زود السطوع",
      "قلل الإضاءة",
      "خلي الإضاءة",
      "سطوع الفيديو",
    ],
    arObjects: ["على 100%", "على 50%", "على 130%", "على 70%", "شوية", "للأقصى", ""],
    enVerbs: ["set brightness to", "increase brightness", "decrease brightness", "brighter", "dimmer", "adjust brightness"],
    enObjects: ["100%", "50%", "80%", "130%", "max", "low", ""],
    franco: ["3aly el eda2a", "waty el eda2a", "ezbot el soto3"],
  },
  {
    intent: "set_aspect_ratio",
    domain: "video",
    descAr: "تغيير نسبة أبعاد الفيديو (Fit, Fill, Stretch, 16:9, 4:3, 21:9)",
    descEn: "Change video aspect ratio",
    slots: ["mode"],
    arVerbs: ["غير ابعاد الفيديو", "نسبة الأبعاد", "ملء الشاشة", "تمديد الفيديو", "ضبط شاشة الفيديو", "ملاءمة الشاشة", "وضع العرض"],
    arObjects: ["16:9", "4:3", "21:9", "ملء", "ملاءمة", "تمديد", "كامل", ""],
    enVerbs: ["aspect ratio", "set aspect to", "fit video", "fill screen", "stretch video", "change video ratio"],
    enObjects: ["16:9", "4:3", "21:9", "fit", "fill", "stretch", ""],
    franco: ["ghayar ab3ad el video", "emla el shasha"],
  },
  {
    intent: "rotate_video",
    domain: "video",
    descAr: "تدوير الفيديو 90 درجة",
    descEn: "Rotate video orientation",
    slots: [],
    arVerbs: ["دور الفيديو", "تدوير الفيديو", "لف الفيديو", "اقلب الفيديو", "تدوير الشاشة", "اعكس الفيديو"],
    arObjects: ["90 درجة", "180 درجة", "يمين", "يسار", ""],
    enVerbs: ["rotate video", "turn video", "flip video", "rotate screen", "spin video"],
    enObjects: ["90 degrees", "180 degrees", "right", "left", ""],
    franco: ["lef el video", "dawar el video", "e2leb el shasha"],
  },
  {
    intent: "toggle_pip",
    domain: "video",
    descAr: "تفعيل وضع صورة داخل صورة أو النافذة العائمة (PiP / Floating Window)",
    descEn: "Toggle floating window or Picture-in-Picture",
    slots: [],
    arVerbs: ["نافذة عائمة", "صورة داخل صورة", "صغر الفيديو", "شغل في نافذة منبثقة", "مشغل عائم", "نافذة صغيرة", "افتح نافذة عائمة", "فلوتنج"],
    arObjects: ["للفيديو", "للموسيقى", "للمعادل", "للذكاء", ""],
    enVerbs: ["picture in picture", "pip", "floating window", "popup player", "mini player", "float video", "pop out"],
    enObjects: ["video", "music", "player", ""],
    franco: ["nafeza 3a2ema", "sagher el video", "floating player"],
  },
  {
    intent: "toggle_edge_lighting",
    domain: "audio",
    descAr: "تفعيل أو إيقاف إضاءة الحواف التفاعلية (Galaxy Edge Lighting)",
    descEn: "Toggle Galaxy Music style edge lighting",
    slots: [],
    arVerbs: ["شغل اضاءة الحواف", "الغي اضاءة الحواف", "إضاءة الحواف", "توهج الحواف", "اضاءة جالاكسي", "إيدج لايتنج", "المؤثرات الضوئية"],
    arObjects: ["للمشغل", ""],
    enVerbs: ["edge lighting", "toggle edge lighting", "enable edge glow", "disable edge glow", "galaxy lighting"],
    enObjects: [""],
    franco: ["shaghal eda2et el 7awaf", "edge lighting"],
  },
  {
    intent: "navigate_tab",
    domain: "navigation",
    descAr: "الانتقال إلى أي صفحة أو تبويب داخل التطبيق",
    descEn: "Navigate to any tab or section of the app",
    slots: ["tab"],
    arVerbs: [
      "اذهب الى",
      "روح على",
      "افتح صفحة",
      "افتح تبويب",
      "انتقل الى",
      "وديني على",
      "اعرض صفحة",
      "ادخل على",
      "افتح قسم",
    ],
    arObjects: [
      "الرئيسية",
      "المشغل",
      "الموسيقى",
      "الأغاني",
      "الفنانين",
      "الألبومات",
      "قوائم التشغيل",
      "المجلدات",
      "الفيديوهات",
      "الفيديو",
      "الصور",
      "المعرض",
      "المستندات",
      "المفضلة",
      "السجل",
      "المعادل",
      "التخزين",
      "سلة المحذوفات",
      "الإعدادات",
      "الذكاء الاصطناعي",
    ],
    enVerbs: ["go to", "open tab", "navigate to", "switch to", "show page", "take me to", "open section"],
    enObjects: [
      "home",
      "player",
      "music",
      "songs",
      "artists",
      "albums",
      "playlists",
      "folders",
      "videos",
      "images",
      "gallery",
      "documents",
      "favorites",
      "history",
      "equalizer",
      "storage",
      "trash",
      "settings",
      "ai",
    ],
    franco: ["ro7 3ala el mogaladat", "efta7 el fananeen", "ro7 el albomat", "efta7 el sowar", "ro7 el mostanadat"],
  },
  {
    intent: "search_media",
    domain: "search",
    descAr: "البحث الذكي عن أي ملف أو فنان أو ألبوم أو نوع",
    descEn: "Fuzzy search across all files, artists, albums, and tags",
    slots: ["query"],
    arVerbs: [
      "ابحث عن",
      "دور على",
      "دوّر على",
      "بحث عن",
      "اوجد",
      "فين",
      "وين",
      "اين",
      "أين",
      "جيبلي",
      "طلع لي",
      "اعرض نتائج",
    ],
    arObjects: ["أغنية", "فيديو", "صورة", "مستند", "ملف", "فنان", "ألبوم", "مجلد", "كلمة", ""],
    enVerbs: ["search", "search for", "find", "look for", "where is", "locate", "query", "lookup"],
    enObjects: ["song", "video", "image", "document", "file", "artist", "album", "folder", ""],
    franco: ["dawar 3ala", "eb7as 3an", "feen el oghnya", "ween el video"],
  },
  {
    intent: "library_stats",
    domain: "analytics",
    descAr: "عرض إحصائيات وتحليل كامل لمكتبة الملفات",
    descEn: "Show complete library statistics and analytics",
    slots: [],
    arVerbs: [
      "احصائيات",
      "إحصائيات",
      "كم عدد",
      "كم عندي",
      "تحليل",
      "ملخص",
      "تقرير",
      "اعرض احصائيات",
      "حالة",
      "كم ملف",
      "كم أغنية",
      "كم فيديو",
      "كم صورة",
    ],
    arObjects: ["المكتبة", "الملفات", "ملفاتي", "الأغاني", "الفيديوهات", "الصور", "المستندات", "التخزين", "الفنانين", "الألبومات", ""],
    enVerbs: ["stats", "statistics", "how many", "count", "analytics", "summary of", "overview of", "report on"],
    enObjects: ["library", "files", "songs", "videos", "images", "documents", "artists", "albums", "media", ""],
    franco: ["kam malaf 3andy", "e7sa2eyat el maktaba", "kam oghnya"],
  },
  {
    intent: "storage_status",
    domain: "storage",
    descAr: "عرض حالة التخزين الدائم OPFS والخزنة والمساحة المستخدمة",
    descEn: "Show OPFS, Persistent Storage, and Vault space status",
    slots: [],
    arVerbs: ["حالة التخزين", "مساحة التخزين", "المساحة المستخدمة", "المساحة المتبقية", "التخزين الدائم", "حجم المكتبة", "حالة opfs", "افحص التخزين"],
    arObjects: ["الآن", "في التطبيق", "الكلية", ""],
    enVerbs: ["storage status", "storage usage", "how much space", "disk space", "opfs status", "persistent storage", "library size"],
    enObjects: ["used", "left", "available", ""],
    franco: ["masa7et el takhzeen", "7agm el maktaba", "7alet el storage"],
  },
  {
    intent: "switch_language",
    domain: "system",
    descAr: "تبديل لغة التطبيق بين العربية والإنجليزية",
    descEn: "Switch app language between Arabic and English",
    slots: ["lang"],
    arVerbs: ["غير اللغة", "حول اللغة", "بدل اللغة", "لغة التطبيق", "خلي اللغة"],
    arObjects: ["للعربية", "عربي", "للإنجليزية", "انجليزي", "english", "arabic", ""],
    enVerbs: ["change language to", "switch language to", "set language", "speak"],
    enObjects: ["arabic", "english", "ar", "en", ""],
    franco: ["ghayar el logha", "7awel 3araby", "7awel english"],
  },
  {
    intent: "clear_chat",
    domain: "system",
    descAr: "مسح سجل المحادثة مع الذكاء الاصطناعي",
    descEn: "Clear AI chat history",
    slots: [],
    arVerbs: ["امسح المحادثة", "احذف الشات", "نظف المحادثة", "محادثة جديدة", "مسح السجل", "امسح الرسائل", "ابدأ من جديد"],
    arObjects: ["معك", "الحالية", "كلها", ""],
    enVerbs: ["clear chat", "delete conversation", "new chat", "reset chat", "wipe messages", "clear history"],
    enObjects: [""],
    franco: ["emse7 el chat", "emse7 el mo7adsa", "chat gedeed"],
  },
  {
    intent: "help_capabilities",
    domain: "system",
    descAr: "عرض قائمة كل قدرات وأوامر المساعد الذكي المحلي",
    descEn: "Show all local AI agent capabilities and command examples",
    slots: [],
    arVerbs: [
      "مساعدة",
      "ساعدني",
      "ماذا تستطيع ان تفعل",
      "تقدر تعمل ايه",
      "وش تقدر تسوي",
      "شو فيك تعمل",
      "ما هي قدراتك",
      "ما هي اوامرك",
      "قائمة الاوامر",
      "كيف استخدمك",
      "مزاياك",
      "امكانياتك",
      "اشرح لي",
    ],
    arObjects: ["بالتفصيل", "هنا", "في التطبيق", ""],
    enVerbs: [
      "help",
      "help me",
      "what can you do",
      "your capabilities",
      "list commands",
      "show commands",
      "how to use you",
      "features",
      "guide",
    ],
    enObjects: ["please", ""],
    franco: ["te2dar te3mel eh", "mosa3da", "sa3edny", "eh el awamer"],
  },
  {
    intent: "greeting",
    domain: "conversation",
    descAr: "التحية والترحيب والمحادثة الودية",
    descEn: "Greetings and friendly conversation",
    slots: [],
    arVerbs: [
      "مرحبا",
      "مرحباً",
      "أهلا",
      "اهلين",
      "السلام عليكم",
      "صباح الخير",
      "مساء الخير",
      "ازيك",
      "كيف حالك",
      "شلونك",
      "هلا",
      "هاي",
      "يا هلا",
      "عامل ايه",
      "شكرا",
      "شكراً لك",
      "ممتاز",
      "رائع",
      "برافو",
      "يعطيك العافية",
    ],
    arObjects: ["يا بولار", "يا صديقي", "يا مساعد", ""],
    enVerbs: [
      "hello",
      "hi",
      "hey",
      "good morning",
      "good evening",
      "how are you",
      "whats up",
      "thank you",
      "thanks",
      "awesome",
      "great job",
      "nice",
    ],
    enObjects: ["polar", "assistant", "there", ""],
    franco: ["mar7aba", "ahlan", "ezayak", "salam 3alekom", "shokran", "3amel eh"],
  },
];

// Rich technical & media Q&A knowledge entries to enrich conversational intelligence
const KNOWLEDGE_QA = [
  {
    intent: "knowledge_storage",
    domain: "knowledge",
    qAr: [
      "ما هو opfs",
      "ايه هو opfs",
      "كيف يتم تخزين الملفات",
      "هل تستخدم indexeddb",
      "ما الفرق بين opfs و indexeddb",
      "كيف يعمل التخزين الدائم",
      "هل تبقى ملفاتي بعد اغلاق الجهاز",
      "كيف اربط مجلد بدون نسخ",
      "ما هي تقنية persistent storage",
      "ما هي تقنية file system access",
    ],
    qEn: [
      "what is opfs",
      "how are files stored",
      "do you use indexeddb",
      "difference between opfs and indexeddb",
      "how does persistent storage work",
      "do files stay after restart",
      "how to link folder without copying",
    ],
    answerAr:
      "يعتمد التطبيق على معمارية تخزين ثلاثية احترافية بدون IndexedDB: (1) قاعدة بيانات PostgreSQL + خزنة ملفات حقيقية تدعم البث الفوري HTTP Range، (2) نظام الملفات الخاص بالمتصفح OPFS (Origin Private File System) مع Persistent Storage لسرعة وأمان وثبات عالٍ، (3) واجهة File System Access API لقراءة وتشغيل وتعديل مجلدات جهازك في مكانها مباشرة بدون نسخها!",
    answerEn:
      "This app uses a 3-tier persistent architecture without IndexedDB: (1) PostgreSQL + Server Media Vault with HTTP Range streaming, (2) Origin Private File System (OPFS) + Persistent Storage API for high-speed native client storage, and (3) File System Access API for direct in-place folder access without copying files.",
  },
  {
    intent: "knowledge_gestures",
    domain: "knowledge",
    qAr: [
      "ما هي ايماءات التشغيل",
      "كيف اتحكم في الصوت والاضاءة بالسحب",
      "كيف تعمل حركات الفيديو",
      "ما هي اختصارات لوحة المفاتيح",
      "كيف اسرع الفيديو بالضغط",
      "شرح الايماءات",
    ],
    qEn: [
      "what are the playback gestures",
      "how to control volume with swipe",
      "how to control brightness with swipe",
      "keyboard shortcuts",
      "how do video gestures work",
    ],
    answerAr:
      "إيماءات المشغل الاحترافية: السحب لأعلى/أسفل في الجهة اليمنى للتحكم في الصوت (حتى 200%)، وفي الجهة اليسرى للتحكم في الإضاءة، والسحب يميناً/يساراً للتقديم والترجيع السلس، والنقر المزدوج يميناً/يساراً للقفز ±10 ثوانٍ، والضغط المطول للتسريع 2x، بالإضافة إلى اختصارات لوحة المفاتيح (Space للتشغيل/الإيقاف، الأسهم للتقديم/الصوت، M للكتم، F لملء الشاشة، Ctrl+K للبحث السريع).",
    answerEn:
      "Player gestures: Swipe up/down on the right for Volume (up to 200%), swipe up/down on the left for Brightness, swipe horizontally to Seek, double-tap left/right for ±10s, press & hold for 2x speed. Keyboard shortcuts: Space (Play/Pause), Arrows (Seek/Volume), M (Mute), F (Fullscreen), Ctrl+K (Command Palette).",
  },
  {
    intent: "knowledge_formats",
    domain: "knowledge",
    qAr: [
      "ما هي الصيغ المدعومة",
      "اي ملفات يدعمها التطبيق",
      "هل يدعم pdf و word و excel",
      "هل يشغل mkv و flac و mp4",
      "ما هي صيغ الفيديو والموسيقى والمستندات",
    ],
    qEn: [
      "what formats are supported",
      "supported file types",
      "does it support pdf docx xlsx",
      "does it play flac mkv mp4",
    ],
    answerAr:
      "يدعم التطبيق جميع صيغ الوسائط والمستندات الاحترافية: الصوت (MP3, FLAC, WAV, AAC, M4A, OGG, OPUS, WEBM)، الفيديو (MP4, WEBM, MOV, MKV, OGV, 3GP, HLS M3U8 + ترجمات SRT/VTT)، الصور (JPG, PNG, WEBP, GIF, SVG, AVIF, BMP مع بيانات EXIF)، والمستندات (PDF عبر PDF.js، Word DOCX عبر Mammoth، Excel XLSX/CSV عبر SheetJS، Markdown، JSON، TXT، وملفات الأكواد البرمجية).",
    answerEn:
      "Supported formats: Audio (MP3, FLAC, WAV, AAC, M4A, OGG, OPUS, WEBM), Video (MP4, WEBM, MOV, MKV, OGV, 3GP, HLS M3U8 + SRT/VTT subtitles), Images (JPG, PNG, WEBP, GIF, SVG, AVIF, BMP with EXIF), and Documents (PDF via PDF.js, DOCX via Mammoth, XLSX/CSV via SheetJS, Markdown, JSON, TXT, and source code).",
  },
];

// Extra scenario entity templates to create massive, realistic, high-coverage command patterns (>6 MB!)
const AR_SCENARIO_TARGETS = [
  "الأغنية الحالية",
  "الفيديو الحالي",
  "آخر ملف",
  "أول ملف",
  "الملف المحدد",
  "مقطع الصوت",
  "ملف البي دي اف",
  "صورة الغلاف",
  "التسجيل الصوتي",
  "المستند النصي",
  "ملف الوورد",
  "ملف الاكسل",
  "الألبوم الحالي",
  "الموسيقى الهادئة",
  "فيديو الرحلة",
  "صورة الخلفية",
  "قائمة الصباح",
  "مجلد العمل",
  "ملف المشروع",
  "تراك رقم 1",
  "تراك رقم 2",
  "المقطع المفضل",
  "البودكاست",
  "المحاضرة",
  "التقرير",
  "الكتاب",
  "الكليب",
  "النغمة",
];

const EN_SCENARIO_TARGETS = [
  "current song",
  "current video",
  "last file",
  "first track",
  "selected file",
  "audio recording",
  "pdf document",
  "cover photo",
  "word doc",
  "excel sheet",
  "current album",
  "podcast episode",
  "lecture video",
  "project report",
  "ebook file",
  "music clip",
  "ringtone",
  "voice memo",
];

const seen = new Set();
const stream = fs.createWriteStream(CORPUS_PATH, { encoding: "utf8" });
let totalEntries = 0;
let totalBytes = 0;
const intentCounts = {};

function writeEntry(entry) {
  const key = `${entry.i}|${entry.p}`;
  if (seen.has(key)) return;
  seen.add(key);
  const line = JSON.stringify(entry) + "\n";
  stream.write(line);
  totalEntries++;
  totalBytes += Buffer.byteLength(line, "utf8");
  intentCounts[entry.i] = (intentCounts[entry.i] || 0) + 1;
}

// 1. Core + prefix/suffix + typo combinations for all intents
for (const def of INTENTS) {
  // Arabic core & combinatorial forms
  for (const verb of def.arVerbs) {
    for (const obj of def.arObjects) {
      const base = obj ? `${verb} ${obj}`.replace(/\s+/g, " ").trim() : verb.trim();
      writeEntry({
        i: def.intent,
        d: def.domain,
        l: "ar",
        p: base,
        c: base,
        t: 0,
        s: def.slots,
        w: 1.0,
      });

      // Realistic typo variants on core phrases
      for (let k = 0; k < 2; k++) {
        const typo = mutatePhrase(base, true);
        if (typo !== base) {
          writeEntry({
            i: def.intent,
            d: def.domain,
            l: "ar",
            p: typo,
            c: base,
            t: 1,
            s: def.slots,
            w: 0.92,
          });
        }
      }

      // Diverse dialectal polite prefixes & suffixes
      for (let pStep = 0; pStep < 3; pStep++) {
        const pIdx = 1 + ((totalEntries + pStep * 5) % (AR_PREFIXES.length - 1));
        const pre = AR_PREFIXES[pIdx];
        const phr = `${pre}${base}`.replace(/\s+/g, " ").trim();
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "ar",
          p: phr,
          c: base,
          t: 0,
          s: def.slots,
          w: 0.96,
        });
      }

      const sIdx = 1 + (totalEntries % (AR_SUFFIXES.length - 1));
      const sufPhr = `${base}${AR_SUFFIXES[sIdx]}`.replace(/\s+/g, " ").trim();
      writeEntry({
        i: def.intent,
        d: def.domain,
        l: "ar",
        p: sufPhr,
        c: base,
        t: 0,
        s: def.slots,
        w: 0.95,
      });
    }
  }

  // Arabic scenario expansions for slot-bearing commands
  if (def.slots.length > 0 && def.slots.includes("target")) {
    for (const verb of def.arVerbs.slice(0, 8)) {
      for (const target of AR_SCENARIO_TARGETS) {
        const base = `${verb} ${target}`.trim();
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "ar",
          p: base,
          c: `${verb} {target}`,
          t: 0,
          s: def.slots,
          w: 0.95,
        });
        const typo = mutatePhrase(base, true);
        if (typo !== base) {
          writeEntry({
            i: def.intent,
            d: def.domain,
            l: "ar",
            p: typo,
            c: base,
            t: 1,
            s: def.slots,
            w: 0.88,
          });
        }
      }
    }
  }

  // English core & combinatorial forms
  for (const verb of def.enVerbs) {
    for (const obj of def.enObjects) {
      const base = obj ? `${verb} ${obj}`.replace(/\s+/g, " ").trim() : verb.trim();
      writeEntry({
        i: def.intent,
        d: def.domain,
        l: "en",
        p: base,
        c: base,
        t: 0,
        s: def.slots,
        w: 1.0,
      });

      for (let k = 0; k < 2; k++) {
        const typo = mutatePhrase(base, false);
        if (typo !== base) {
          writeEntry({
            i: def.intent,
            d: def.domain,
            l: "en",
            p: typo,
            c: base,
            t: 1,
            s: def.slots,
            w: 0.9,
          });
        }
      }

      for (let pStep = 0; pStep < 2; pStep++) {
        const pIdx = 1 + ((totalEntries + pStep * 4) % (EN_PREFIXES.length - 1));
        const phr = `${EN_PREFIXES[pIdx]}${base}`.replace(/\s+/g, " ").trim();
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "en",
          p: phr,
          c: base,
          t: 0,
          s: def.slots,
          w: 0.95,
        });
      }
    }
  }

  if (def.slots.length > 0 && def.slots.includes("target")) {
    for (const verb of def.enVerbs.slice(0, 6)) {
      for (const target of EN_SCENARIO_TARGETS) {
        const base = `${verb} ${target}`.trim();
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "en",
          p: base,
          c: `${verb} {target}`,
          t: 0,
          s: def.slots,
          w: 0.94,
        });
      }
    }
  }

  // Franco-Arab (Arabizi) transliterations + typos
  for (const fr of def.franco || []) {
    writeEntry({
      i: def.intent,
      d: def.domain,
      l: "fr",
      p: fr,
      c: def.arVerbs[0],
      t: 0,
      s: def.slots,
      w: 0.93,
    });
    for (let k = 0; k < 4; k++) {
      const typo = mutatePhrase(fr, false);
      if (typo !== fr) {
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "fr",
          p: typo,
          c: def.arVerbs[0],
          t: 1,
          s: def.slots,
          w: 0.87,
        });
      }
    }
  }
}

// 2. Knowledge Q&A + typo/prefix expansions
for (const qa of KNOWLEDGE_QA) {
  for (const q of qa.qAr) {
    writeEntry({
      i: qa.intent,
      d: qa.domain,
      l: "ar",
      p: q,
      c: q,
      t: 0,
      s: [],
      w: 1.0,
      a: qa.answerAr,
    });
    for (const pre of AR_PREFIXES.slice(1, 7)) {
      writeEntry({
        i: qa.intent,
        d: qa.domain,
        l: "ar",
        p: `${pre}${q}`.trim(),
        c: q,
        t: 0,
        s: [],
        w: 0.96,
        a: qa.answerAr,
      });
    }
    for (let k = 0; k < 5; k++) {
      const typo = mutatePhrase(q, true);
      writeEntry({
        i: qa.intent,
        d: qa.domain,
        l: "ar",
        p: typo,
        c: q,
        t: 1,
        s: [],
        w: 0.9,
        a: qa.answerAr,
      });
    }
  }
  for (const q of qa.qEn) {
    writeEntry({
      i: qa.intent,
      d: qa.domain,
      l: "en",
      p: q,
      c: q,
      t: 0,
      s: [],
      w: 1.0,
      a: qa.answerEn,
    });
    for (let k = 0; k < 4; k++) {
      const typo = mutatePhrase(q, false);
      writeEntry({
        i: qa.intent,
        d: qa.domain,
        l: "en",
        p: typo,
        c: q,
        t: 1,
        s: [],
        w: 0.9,
        a: qa.answerEn,
      });
    }
  }
}

// 3. Numeric command matrices (sleep timers 1..240 min, volumes 0..100, boosts 100..200, brightness 20..180, seeks 5..300s, speeds 0.25..3.0)
for (let m = 1; m <= 180; m++) {
  writeEntry({ i: "set_sleep_timer", d: "timer", l: "ar", p: `اطفي بعد ${m} دقيقة`, c: `مؤقت نوم ${m} دقيقة`, t: 0, s: ["minutes"], w: 0.98 });
  writeEntry({ i: "set_sleep_timer", d: "timer", l: "ar", p: `مؤقت نوم ${m} دقيقة`, c: `مؤقت نوم ${m} دقيقة`, t: 0, s: ["minutes"], w: 0.98 });
  writeEntry({ i: "set_sleep_timer", d: "timer", l: "en", p: `sleep timer ${m} minutes`, c: `sleep timer ${m} minutes`, t: 0, s: ["minutes"], w: 0.98 });
}
for (let v = 0; v <= 100; v++) {
  writeEntry({ i: "set_volume", d: "audio", l: "ar", p: `الصوت ${v}%`, c: `ضبط الصوت ${v}%`, t: 0, s: ["value"], w: 0.98 });
  writeEntry({ i: "set_volume", d: "audio", l: "ar", p: `خلي الصوت ${v}`, c: `ضبط الصوت ${v}%`, t: 0, s: ["value"], w: 0.98 });
  writeEntry({ i: "set_volume", d: "audio", l: "en", p: `set volume ${v}%`, c: `set volume ${v}%`, t: 0, s: ["value"], w: 0.98 });
}
for (let b = 20; b <= 180; b += 2) {
  writeEntry({ i: "set_brightness", d: "video", l: "ar", p: `الاضاءة ${b}%`, c: `ضبط الإضاءة ${b}%`, t: 0, s: ["value"], w: 0.98 });
  writeEntry({ i: "set_brightness", d: "video", l: "en", p: `brightness ${b}%`, c: `set brightness ${b}%`, t: 0, s: ["value"], w: 0.98 });
}
for (let s = 5; s <= 300; s += 5) {
  writeEntry({ i: "seek_forward", d: "playback", l: "ar", p: `قدم ${s} ثانية`, c: `تقديم ${s} ثانية`, t: 0, s: ["seconds"], w: 0.98 });
  writeEntry({ i: "seek_backward", d: "playback", l: "ar", p: `رجع ${s} ثانية`, c: `إرجاع ${s} ثانية`, t: 0, s: ["seconds"], w: 0.98 });
  writeEntry({ i: "seek_forward", d: "playback", l: "en", p: `skip forward ${s} seconds`, c: `seek forward ${s}s`, t: 0, s: ["seconds"], w: 0.98 });
  writeEntry({ i: "seek_backward", d: "playback", l: "en", p: `rewind ${s} seconds`, c: `seek backward ${s}s`, t: 0, s: ["seconds"], w: 0.98 });
}

// 4. If below 6.5 MB, enrich with multi-typo & conversational dialectal compound variations
const TARGET_BYTES = 6.8 * 1024 * 1024;
let pass = 0;
while (totalBytes < TARGET_BYTES && pass < 8) {
  pass++;
  for (const def of INTENTS) {
    if (totalBytes >= TARGET_BYTES) break;
    for (const verb of def.arVerbs) {
      for (const obj of def.arObjects) {
        if (totalBytes >= TARGET_BYTES) break;
        const base = obj ? `${verb} ${obj}`.replace(/\s+/g, " ").trim() : verb.trim();
        const pre = AR_PREFIXES[Math.floor(rand() * AR_PREFIXES.length)];
        const suf = AR_SUFFIXES[Math.floor(rand() * AR_SUFFIXES.length)];
        const compound = `${pre}${base}${suf}`.replace(/\s+/g, " ").trim();
        const noisy = pass % 2 === 0 ? mutatePhrase(compound, true) : mutatePhrase(mutatePhrase(compound, true), true);
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "ar",
          p: noisy,
          c: base,
          t: 1,
          s: def.slots,
          w: 0.86,
          h: def.descAr,
        });
      }
    }
    for (const verb of def.enVerbs) {
      for (const obj of def.enObjects) {
        if (totalBytes >= TARGET_BYTES) break;
        const base = obj ? `${verb} ${obj}`.replace(/\s+/g, " ").trim() : verb.trim();
        const pre = EN_PREFIXES[Math.floor(rand() * EN_PREFIXES.length)];
        const suf = EN_SUFFIXES[Math.floor(rand() * EN_SUFFIXES.length)];
        const compound = `${pre}${base}${suf}`.replace(/\s+/g, " ").trim();
        const noisy = mutatePhrase(compound, false);
        writeEntry({
          i: def.intent,
          d: def.domain,
          l: "en",
          p: noisy,
          c: base,
          t: 1,
          s: def.slots,
          w: 0.86,
          h: def.descEn,
        });
      }
    }
  }
}

stream.end(() => {
  const stats = fs.statSync(CORPUS_PATH);
  const meta = {
    version: "Polar-Local-4.5-Pro",
    generatedAt: new Date().toISOString(),
    filePath: "data/polar-ai-corpus.ndjson",
    sizeBytes: stats.size,
    sizeMB: Number((stats.size / (1024 * 1024)).toFixed(2)),
    totalCommands: totalEntries,
    totalIntents: Object.keys(intentCounts).length,
    languages: ["ar (MSA + Egyptian + Gulf + Levantine)", "en", "franco-arab"],
    intentCatalog: INTENTS.map((i) => ({
      intent: i.intent,
      domain: i.domain,
      descAr: i.descAr,
      descEn: i.descEn,
      slots: i.slots,
      count: intentCounts[i.intent] || 0,
    })),
    knowledgeAnswers: KNOWLEDGE_QA.reduce((acc, k) => {
      acc[k.intent] = { ar: k.answerAr, en: k.answerEn };
      return acc;
    }, {}),
  };
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2), "utf8");
  console.log(
    `Generated Polar.ai Local Corpus: ${meta.totalCommands.toLocaleString()} commands across ${meta.totalIntents} intents — ${meta.sizeMB} MB (${stats.size.toLocaleString()} bytes)`
  );
});
