import fs from "fs";
import path from "path";
import Link from "next/link";
import serviceRulesData from "@/lib/rajasthanServiceRulesData.json";
import { extractCachedPdfPagesText, getFileMtimeSignature } from "@/lib/pdf-text-cache";

type RuleCircular = {
  fileName: string;
  href: string;
  title: string;
  date: string;
  order: string;
  summary: string;
  shortInfo: string;
  year: number;
};

type RuleDataEntry = {
  heading: string;
  summary: string;
  order: string;
  date: string;
};

const staticRulesData = serviceRulesData as Record<string, RuleDataEntry>;

const ruleFilesCache = new Map<string, { signature: string; fileNames: string[] }>();
const ruleCircularCache = new Map<string, RuleCircular>();

type YearTheme = {
  heading: string;
  card: string;
  infoBox: string;
  viewBtn: string;
  downloadBtn: string;
};

const yearThemes: YearTheme[] = [
  {
    heading: "text-blue-700 dark:text-blue-300",
    card: "border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20",
    infoBox:
      "bg-blue-100/70 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200",
    viewBtn: "bg-blue-600 hover:bg-blue-700",
    downloadBtn:
      "text-blue-700 dark:text-blue-300 border-blue-600 dark:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/40",
  },
  {
    heading: "text-emerald-700 dark:text-emerald-300",
    card: "border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20",
    infoBox:
      "bg-emerald-100/70 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200",
    viewBtn: "bg-emerald-600 hover:bg-emerald-700",
    downloadBtn:
      "text-emerald-700 dark:text-emerald-300 border-emerald-600 dark:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/40",
  },
  {
    heading: "text-purple-700 dark:text-purple-300",
    card: "border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20",
    infoBox:
      "bg-purple-100/70 dark:bg-purple-950/50 border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-200",
    viewBtn: "bg-purple-600 hover:bg-purple-700",
    downloadBtn:
      "text-purple-700 dark:text-purple-300 border-purple-600 dark:border-purple-500 hover:bg-purple-50 dark:hover:bg-purple-900/40",
  },
  {
    heading: "text-amber-700 dark:text-amber-300",
    card: "border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20",
    infoBox:
      "bg-amber-100/70 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200",
    viewBtn: "bg-amber-600 hover:bg-amber-700",
    downloadBtn:
      "text-amber-700 dark:text-amber-300 border-amber-600 dark:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/40",
  },
  {
    heading: "text-rose-700 dark:text-rose-300",
    card: "border-rose-200 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20",
    infoBox:
      "bg-rose-100/70 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200",
    viewBtn: "bg-rose-600 hover:bg-rose-700",
    downloadBtn:
      "text-rose-700 dark:text-rose-300 border-rose-600 dark:border-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/40",
  },
  {
    heading: "text-cyan-700 dark:text-cyan-300",
    card: "border-cyan-200 dark:border-cyan-800 bg-cyan-50/40 dark:bg-cyan-950/20",
    infoBox:
      "bg-cyan-100/70 dark:bg-cyan-950/50 border-cyan-200 dark:border-cyan-800 text-cyan-900 dark:text-cyan-200",
    viewBtn: "bg-cyan-600 hover:bg-cyan-700",
    downloadBtn:
      "text-cyan-700 dark:text-cyan-300 border-cyan-600 dark:border-cyan-500 hover:bg-cyan-50 dark:hover:bg-cyan-900/40",
  },
];

function getYearTheme(year: string, index: number): YearTheme {
  if (year === "Undated") {
    return {
      heading: "text-slate-700 dark:text-slate-300",
      card: "border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900/50",
      infoBox:
        "bg-slate-100/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200",
      viewBtn: "bg-slate-700 hover:bg-slate-800",
      downloadBtn:
        "text-slate-700 dark:text-slate-300 border-slate-500 dark:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800/60",
    };
  }

  return yearThemes[index % yearThemes.length];
}

function toReadableTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, "");
  const withoutPrefix = withoutExt.replace(/^\d{8}_/, "");

  return withoutPrefix
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getDatePrefix(fileName: string): string {
  return fileName.match(/^(\d{8})_/)?.[1] ?? "00000000";
}

function formatDatePrefix(prefix: string): string {
  if (!/^\d{8}$/.test(prefix) || prefix === "00000000") return "";
  const dd = Number(prefix.slice(6, 8));
  const mm = Number(prefix.slice(4, 6));
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return "";
  return `${prefix.slice(6, 8)}-${prefix.slice(4, 6)}-${prefix.slice(0, 4)}`;
}

function normalizeDisplayDate(value: string): string {
  const clean = value.trim();
  const parts = clean.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!parts) return clean;

  const dd = Number(parts[1]);
  const mm = Number(parts[2]);
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return "";
  return `${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}-${parts[3]}`;
}

function isReadableText(value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  if (text.length < 12) return false;

  const alpha = (text.match(/[A-Za-z\u0900-\u097F]/g) || []).length;
  const total = text.length;
  if (alpha / total < 0.35) return false;

  return true;
}

function withDateInHeading(heading: string, date: string): string {
  if (!date) return heading;
  if (heading.includes(date)) return heading;
  return `${heading} (${date})`;
}

function displayHeading(item: RuleCircular): string {
  const base = (item.summary || "").trim();
  const safeBase =
    !base || hasOcrNoise(base) || !isReadableText(base) ? item.title : base;
  return withDateInHeading(safeBase, item.date);
}

function hasOcrNoise(value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  const noisyChars = (text.match(/[|{}~^@]/g) || []).length;
  const total = text.length;
  if (noisyChars / total > 0.04) return true;
  if (/\b(?:fete|feat|fara|ware)\b/i.test(text)) return true;
  return false;
}

function getMukhyaBindu(item: RuleCircular): string {
  const primary = (item.shortInfo || "").trim();
  if (isReadableText(primary) && !hasOcrNoise(primary)) {
    return primary;
  }

  const fallbackParts: string[] = [];
  if (item.order) fallbackParts.push(`आदेश: ${item.order}`);
  if (item.date) fallbackParts.push(`दिनांक: ${item.date}`);

  if (fallbackParts.length > 0) {
    return fallbackParts.join(" | ");
  }

  return item.title;
}

function isMainServiceRule(fileName: string): boolean {
  return /rsrrules\.pdf$/i.test(fileName);
}

function sortRuleFiles(fileNames: string[]): string[] {
  return [...fileNames].sort((a, b) => {
    const aMain = isMainServiceRule(a);
    const bMain = isMainServiceRule(b);
    if (aMain && !bMain) return -1;
    if (!aMain && bMain) return 1;

    const dateCompare = getDatePrefix(b).localeCompare(getDatePrefix(a));
    if (dateCompare !== 0) return dateCompare;

    return a.localeCompare(b, "en", { sensitivity: "base" });
  });
}

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cleanExtractedText(value: string): string {
  return normalizeSpace(
    value
      .replace(/\f/g, " ")
      .replace(/^[^A-Za-z0-9\u0900-\u097F]*/, "")
      .replace(/^ject\s*[:.-]?\s*/i, "")
      .replace(/^subject\s*[:.-]?\s*/i, "")
  );
}

function parseYear(date: string, fileName: string): number {
  const parts = date.match(/(19|20)\d{2}/g);
  if (parts && parts.length) {
    return Number(parts[parts.length - 1]);
  }

  const fromName = fileName.match(/(19|20)\d{2}/g);
  if (fromName && fromName.length) {
    return Number(fromName[fromName.length - 1]);
  }

  return 0;
}

function extractPagesText(absoluteFilePath: string, from: number, to: number): string {
  return extractCachedPdfPagesText(absoluteFilePath, from, to);
}

function buildCircularData(fileName: string): RuleCircular {
  const href = `/files/rules/rajasthan-service-rules/${encodeURIComponent(fileName)}`;
  const fallbackTitle = toReadableTitle(fileName);

  const static_ = staticRulesData[fileName];
  if (static_) {
    const cacheKey = `static:${fileName}`;
    const cached = ruleCircularCache.get(cacheKey);
    if (cached) return cached;

    const date = normalizeDisplayDate(static_.date || "");
    const rawSummary = cleanExtractedText(static_.heading || fallbackTitle);
    const rawShortInfo = cleanExtractedText(static_.summary || rawSummary);
    const summary = /^\d+$/.test(rawSummary) || !isReadableText(rawSummary) ? fallbackTitle : rawSummary;
    const shortInfo =
      /^\d+$/.test(rawShortInfo) || !isReadableText(rawShortInfo) ? summary : rawShortInfo;
    const year = parseYear(date, fileName);

    const circular = {
      fileName,
      href,
      title: fallbackTitle,
      date,
      order: cleanExtractedText(static_.order || ""),
      summary,
      shortInfo,
      year,
    };

    ruleCircularCache.set(cacheKey, circular);
    return circular;
  }

  const absoluteFilePath = path.join(process.cwd(), "public/files/rules/rajasthan-service-rules", fileName);
  const cacheKey = `${fileName}:${getFileMtimeSignature(absoluteFilePath)}`;
  const cached = ruleCircularCache.get(cacheKey);
  if (cached) return cached;

  const firstPageText = extractPagesText(absoluteFilePath, 1, 1);
  const firstTwoPagesText = extractPagesText(absoluteFilePath, 1, 2) || firstPageText;
  const lines = firstTwoPagesText
    .split(/\r?\n/)
    .map((line) => cleanExtractedText(line))
    .filter(Boolean);

  const dateFromText = firstPageText.match(/\b([0-3]?\d[./-][01]?\d[./-](?:19|20)?\d{2})\b/i)?.[1] ?? "";
  const dateFromPrefix = formatDatePrefix(getDatePrefix(fileName));
  const dateFromName = fileName.match(/([0-3]?\d[.-][01]?\d[.-](?:19|20)?\d{2})/)?.[1] ?? "";
  const date = normalizeDisplayDate(dateFromPrefix || dateFromText || dateFromName);

  const orderFromText =
    firstTwoPagesText.match(/(F\.?[- ]?RULES[- ]?\d+|No\.\s*F\.[^\n]{0,160})/i)?.[1] ?? "";
  const orderFromName = fileName.match(/(F[-.]?RULES[- ]?\d+|F\d+\([^)]*\)|\d{4,6})/i)?.[1] ?? "";
  const order = cleanExtractedText(orderFromText || orderFromName);

  const subjectLine = lines.find((line) => /^(sub\.?|subject\.?)/i.test(line)) ?? "";
  const firstUsefulLine =
    lines.find((line) => {
      if (line.length < 18) return false;
      if (/government of rajasthan|finance department|rules division/i.test(line)) return false;
      if (/table of contents|http:\/\//i.test(line)) return false;
      return true;
    }) ?? "";

  const summary = cleanExtractedText(subjectLine || firstUsefulLine || fallbackTitle);
  const shortInfo = cleanExtractedText(firstUsefulLine || subjectLine || fallbackTitle);
  const year = parseYear(date, fileName);
  const safeSummary = isReadableText(summary) ? summary : fallbackTitle;
  const safeShortInfo = isReadableText(shortInfo) ? shortInfo : safeSummary;

  const circular = {
    fileName,
    href,
    title: fallbackTitle,
    date,
    order,
    summary: safeSummary,
    shortInfo: safeShortInfo,
    year,
  };

  ruleCircularCache.set(cacheKey, circular);
  return circular;
}

function getRuleFiles(): string[] {
  const rulesDirectory = path.join(process.cwd(), "public/files/rules/rajasthan-service-rules");

  if (!fs.existsSync(rulesDirectory)) {
    return [];
  }

  const fileNames = fs
    .readdirSync(rulesDirectory)
    .filter((file) => file.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));

  const signature = fileNames
    .map((fileName) => `${fileName}:${getFileMtimeSignature(path.join(rulesDirectory, fileName))}`)
    .join("|");

  const cached = ruleFilesCache.get(rulesDirectory);
  if (cached && cached.signature === signature) {
    return cached.fileNames;
  }

  ruleFilesCache.set(rulesDirectory, { signature, fileNames });
  return fileNames;
}

function getRuleCirculars(): RuleCircular[] {
  const sortedFileNames = sortRuleFiles(getRuleFiles());

  return sortedFileNames
    .map((fileName) => buildCircularData(fileName))
    .sort((a, b) => {
      const aMain = isMainServiceRule(a.fileName);
      const bMain = isMainServiceRule(b.fileName);
      if (aMain && !bMain) return -1;
      if (!aMain && bMain) return 1;

      if (a.year !== b.year) return b.year - a.year;
      const dateCompare = getDatePrefix(b.fileName).localeCompare(getDatePrefix(a.fileName));
      if (dateCompare !== 0) return dateCompare;
      return a.fileName.localeCompare(b.fileName, "en", { sensitivity: "base" });
    });
}

function groupByYear(circulars: RuleCircular[]): Record<string, RuleCircular[]> {
  return circulars.reduce<Record<string, RuleCircular[]>>((acc, item) => {
    const key = item.year > 0 ? String(item.year) : "Undated";
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

export default function RajasthanServiceRulesPage() {
  const circulars = getRuleCirculars();
  const mainRule = circulars.find((item) => isMainServiceRule(item.fileName));
  const amendmentCirculars = circulars.filter((item) => !isMainServiceRule(item.fileName));
  const latestCirculars = amendmentCirculars.slice(0, 5);
  const importantFactFiles = [
    "20251013_14672.pdf",
    "20230726_12733.pdf",
    "20230313_14417.pdf",
    "20221901_10459.pdf",
    "20211012_10229.pdf",
  ];
  const importantFacts = importantFactFiles
    .map((fileName) => amendmentCirculars.find((item) => item.fileName === fileName))
    .filter((item): item is RuleCircular => Boolean(item));
  const circularsByYear = groupByYear(amendmentCirculars);
  const mostRecentOrder = latestCirculars[0];
  const newestYear = amendmentCirculars.find((item) => item.year > 0)?.year ?? "-";
  const latestSnapshot = [
    "2025 के आदेश में स्पष्ट किया गया कि विभागाध्यक्ष और उससे ऊपर के रिक्त पद 6 माह से अधिक खाली रहने पर भी अतिरिक्त कार्यभार भत्ता देय हो सकता है।",
    "2023 के स्पष्टीकरण के अनुसार विभाग या नियुक्ति प्राधिकारी के नियंत्रण वाले मंडलों, निगमों और स्वायत्त संस्थानों में पदस्थापना सामान्यतः प्रतिनियुक्ति नहीं मानी जाएगी।",
    "कार्य प्रभारित कार्मिकों के मामलों में ऊँचे वेतन स्तर का संरक्षण 2023 के आदेशों का मुख्य बिंदु है।",
    "अध्ययन अवकाश और असाधारण अवकाश के लिए पात्रता, आयु-सीमा और बंधपत्र की शर्तें 2022 संशोधन से अधिक स्पष्ट हुई हैं।",
    "पेंशन नियम 1996 के नियम 7(4) में 2021 संशोधन से अंतरिम पेंशन के साथ अंतरिम सेवानिवृत्ति उपादान का भी आधार बना।",
  ];
  const mustKnowPoints = [
    "सेवा पुस्तिका, जन्मतिथि, नियुक्ति आदेश, पदोन्नति आदेश और अवकाश प्रविष्टियाँ समय-समय पर अद्यतन रखें, क्योंकि अधिकांश सेवा-विषयक दावे इन्हीं रिकॉर्ड पर निर्भर करते हैं।",
    "प्रतिनियुक्ति, अतिरिक्त प्रभार, अध्ययन अवकाश, प्रतीक्षा पदस्थापन या विशेष वेतन जैसे मामलों में केवल सारांश पर नहीं, संबंधित मूल PDF आदेश की शर्तें अवश्य देखें।",
    "कार्य प्रभारित, संविदा से नियमितीकरण, या विभागीय सेवा नियमों में लाए गए कर्मचारियों के मामलों में वेतन संरक्षण और पदोन्नति आदेश अलग से सत्यापित करें।",
    "विभागाध्यक्ष श्रेणी, प्रशासनिक स्वीकृति शक्तियाँ और अवकाश स्वीकृति अधिकार समय-समय पर बदलते रहे हैं; पुरानी प्रविष्टियों पर भरोसा करने से पहले नवीनतम संशोधन देखें।",
    "अध्ययन अवकाश, असाधारण अवकाश, चुनाव ड्यूटी या चिकित्सा परिचर्या संबंधी मामलों में पात्रता शर्तें अलग-अलग नियमों में बंटी हुई हैं; संबंधित आदेश संख्या नोट करके ही कार्यवाही करें।",
    "यदि किसी आदेश में तिथि, आदेश संख्या या प्रभावी दिनांक विवादित लगे तो वर्षवार सूची से मूल PDF खोलकर अंतिम पंक्ति और प्रतिस्थापित नियम-पाठ अवश्य मिलान करें।",
  ];
  const years = Object.keys(circularsByYear).sort((a, b) => {
    if (a === "Undated") return 1;
    if (b === "Undated") return -1;
    return Number(b) - Number(a);
  });

  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl sm:text-4xl max-[1024px]:landscape:text-3xl font-extrabold mb-2 text-blue-800 dark:text-blue-300">
        राजस्थान सेवा नियम
      </h1>
      <h2 className="text-xl sm:text-2xl max-[1024px]:landscape:text-xl font-bold mb-3 text-slate-700 dark:text-slate-200">
        Rajasthan Service Rules
      </h2>
      <p className="mb-8 text-base sm:text-lg max-[1024px]:landscape:text-base leading-7">
        इस पेज पर Rajasthan Service Rules से संबंधित उपलब्ध PDF आदेश/परिपत्र एक ही जगह दिए गए हैं।
        नीचे सूची से आप किसी भी दस्तावेज को सीधे देख या डाउनलोड कर सकते हैं।
      </p>

      <section className="mb-8 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50 to-lime-50 dark:from-emerald-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-emerald-900 dark:text-emerald-200 mb-3">
          मुख्य सेवा प्रावधान (Core Service Rules)
        </h3>
        <ul className="space-y-2 text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7">
          <li>
            राजस्थान सेवा नियम, 1951 के अंतर्गत सेवा शर्तें, अवकाश, प्रतिनियुक्ति, वेतन संरक्षण, विभागाध्यक्ष शक्तियाँ, सेवा पुस्तिका और प्रशासनिक प्रक्रिया की मूल संरचना निर्धारित होती है।
          </li>
          <li>
            समय-समय पर जारी संशोधन आदेश मुख्य रूप से: पदस्थापन प्रतीक्षा, प्रतिनियुक्ति, अध्ययन अवकाश, असाधारण अवकाश, विभागाध्यक्ष सूची, अतिरिक्त कार्यभार, तथा वेतन संबंधी स्पष्टीकरणों से जुड़े हैं।
          </li>
          <li>
            प्रत्येक प्रविष्टि में आदेश संख्या, दिनांक और संक्षिप्त सार मूल PDF पाठ तथा OCR सत्यापन के बाद तैयार किए गए हैं, ताकि नवीनतम संशोधन जल्दी समझे जा सकें।
          </li>
          <li>
            आधिकारिक उपयोग से पहले किसी भी मामले में संबंधित मूल PDF आदेश की शर्तें अवश्य सत्यापित करें, क्योंकि कई आदेश पुराने नियम-पाठ को प्रतिस्थापित करते हैं।
          </li>
        </ul>
      </section>

      <section className="mb-8 rounded-xl border border-sky-200 dark:border-sky-900 bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950/40 dark:to-slate-900 p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg max-[1024px]:landscape:text-base font-bold text-sky-900 dark:text-sky-200">
              अध्यायवार अध्ययन (Chapter-wise)
            </h3>
            <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm text-slate-700 dark:text-slate-300 mt-1">
              RSR के अध्यायों को अलग-अलग सरल पेज में पढ़ने के लिए नीचे से शुरू करें।
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
          <h4 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-bold text-sky-900 dark:text-sky-200 mb-2">
            Chapter 1 Quick Summary
          </h4>
          <div className="flex items-start justify-between gap-4">
            <ul className="flex-1 space-y-1 text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300 leading-6">
              <li>
                Chapter I पूरे RSR की लागूता तय करता है और Rule 1 तथा Rule 2 इसका आधार हैं।
              </li>
              <li>
                Rule 1 नियमों का नाम और प्रभावी तिथि 01-04-1951 स्पष्ट करता है।
              </li>
              <li>
                Rule 2 में सामान्य लागूता के साथ deputation, High Court, RPSC, All India Services और work-charged categories के अपवाद बताए गए हैं।
              </li>
              <li>
                Chapter I में उपलब्ध परिवर्तन मुख्यतः footnote/clarification प्रकृति के हैं; 14-09-2007 का परिपत्र RSR पुस्तिका के वेब-अपलोड की सूचनात्मक सूचना है।
              </li>
            </ul>
            <div className="flex-shrink-0">
              <Link
                href="/articles/rajasthan-service-rules/chapter-1"
                className="inline-flex items-center justify-center px-4 py-2 rounded-md text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 whitespace-nowrap"
              >
                Open Chapter 1
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
          <h4 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-bold text-sky-900 dark:text-sky-200 mb-2">
            अध्याय 2 - त्वरित सारांश
          </h4>
          <div className="flex items-start justify-between gap-4">
            <ul className="flex-1 space-y-1 text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300 leading-6">
              <li>
                Chapter II में RSR में प्रयुक्त प्रमुख शब्दों की परिभाषाएं दी गई हैं; यही परिभाषाएं आगे के नियमों की व्याख्या तय करती हैं।
              </li>
              <li>
                Rule 7 एक umbrella rule है जो बताता है कि Chapter II की definitions पूरे RSR में किस अर्थ में पढ़ी जाएंगी।
              </li>
              <li>
                Age, Cadre, Competent Authority, Duty, Commuted Leave, Class categories जैसे शब्दों की परिभाषा सेवा-निर्णयों में सीधे लागू होती है।
              </li>
              <li>
                Chapter II से जुड़े संशोधन प्रायः परिभाषात्मक स्पष्टता, birth-date determination, cadre/classification, और duty/probation context को refine करते हैं।
              </li>
            </ul>
            <div className="flex-shrink-0">
              <Link
                href="/articles/rajasthan-service-rules/chapter-2"
                className="inline-flex items-center justify-center px-4 py-2 rounded-md text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 whitespace-nowrap"
              >
                Open Chapter 2
              </Link>
            </div>
          </div>
        </div>
      </section>

      {mainRule ? (
        <section className="mb-8 rounded-xl border border-cyan-200 dark:border-cyan-900 bg-gradient-to-br from-cyan-50 to-blue-50 dark:from-cyan-950/40 dark:to-slate-900 p-4 sm:p-6">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-cyan-900 dark:text-cyan-200 mb-3">
            मुख्य सेवा नियम डाउनलोड करें
          </h3>
          <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm text-slate-700 dark:text-slate-300 mb-4">
            Rajasthan Service Rules - मुख्य संहिता
          </p>
          <div className="flex flex-col gap-2 border border-cyan-200 dark:border-cyan-800 rounded-lg px-3 sm:px-4 py-3 bg-white/90 dark:bg-slate-900/60">
            <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
              {displayHeading(mainRule)}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p>
                  <strong>Amendment Upto Date:</strong> {mainRule.date || "-"}
                </p>
                <p>
                  <strong>Date:</strong> {mainRule.date || "-"}
                </p>
                <p className="break-all">
                  <strong>File:</strong> {mainRule.fileName}
                </p>
              </div>
              <div className="flex flex-shrink-0 gap-2 sm:gap-3">
                <a
                  href={mainRule.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-white bg-cyan-600 hover:bg-cyan-700 rounded-md text-xs sm:text-sm max-[1024px]:landscape:text-xs whitespace-nowrap"
                >
                  View
                </a>
                <a
                  href={mainRule.href}
                  download
                  className="px-3 py-1.5 text-cyan-700 dark:text-cyan-300 border border-cyan-600 dark:border-cyan-500 hover:bg-cyan-50 dark:hover:bg-cyan-900/40 rounded-md text-xs sm:text-sm max-[1024px]:landscape:text-xs whitespace-nowrap"
                >
                  Download
                </a>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <section className="mb-8 rounded-xl border border-violet-200 dark:border-violet-900 bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-950/40 dark:to-slate-900 p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-violet-900 dark:text-violet-200">
            Latest Updates + Important Facts
          </h3>
          <span className="text-xs sm:text-sm max-[1024px]:landscape:text-xs font-medium px-2 py-1 rounded-md border border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-300 w-fit">
            Latest {latestCirculars.length} orders
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
            <h4 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-bold text-violet-900 dark:text-violet-200 mb-3">
              नवीनतम नियम/आदेश
            </h4>
            <ul className="space-y-3">
              {latestCirculars.map((item) => (
                <li key={item.fileName} className="rounded-md border border-violet-100 dark:border-violet-900 bg-violet-50/70 dark:bg-violet-950/30 p-2.5">
                  <p className="text-xs sm:text-sm max-[1024px]:landscape:text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-violet-300 underline-offset-2 hover:text-violet-700 dark:hover:text-violet-300"
                    >
                      {displayHeading(item)}
                    </a>
                  </p>
                  <p className="text-[11px] sm:text-xs max-[1024px]:landscape:text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    <strong>Date:</strong> {item.date || "-"} | <strong>Order:</strong>{" "}
                    {item.order ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-violet-300 underline-offset-2 hover:text-violet-700 dark:hover:text-violet-300"
                      >
                        {item.order}
                      </a>
                    ) : (
                      "-"
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-fuchsia-200 dark:border-fuchsia-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
              <h4 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-bold text-fuchsia-900 dark:text-fuchsia-200 mb-3">
                महत्वपूर्ण तथ्य (Rules + Data)
              </h4>
              <ul className="space-y-2 text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300 leading-6">
                <li>
                  <strong>कुल संशोधन आदेश:</strong> {amendmentCirculars.length}
                </li>
                <li>
                  <strong>नवीनतम संशोधन वर्ष:</strong> {newestYear}
                </li>
                <li>
                  <strong>Full PDF files:</strong> {circulars.length}
                </li>
                <li>
                  <strong>Important linked facts:</strong> {importantFacts.length}
                </li>
                <li>
                  <strong>Most recent order:</strong> {mostRecentOrder?.date || "-"}
                  {mostRecentOrder ? ` (${mostRecentOrder.title})` : ""}
                </li>
                <li>
                  <strong>अदिनांकित फाइलें:</strong> {circularsByYear.Undated?.length || 0}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
          <h4 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-bold text-indigo-900 dark:text-indigo-200 mb-3">
            कर्मचारियों के लिए जरूरी Key Points (Must Know)
          </h4>
          <div className="mb-3 rounded-md border border-indigo-100 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 sm:p-3">
            <p className="text-xs sm:text-sm max-[1024px]:landscape:text-xs font-semibold text-indigo-900 dark:text-indigo-200 mb-1">
              Latest Rules Snapshot (नवीनतम उपलब्ध डेटा के आधार पर)
            </p>
            <ul className="space-y-1 text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300 leading-6">
              {latestSnapshot.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300 leading-6">
            {mustKnowPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mb-8 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-gradient-to-br from-indigo-50 to-sky-50 dark:from-indigo-950/40 dark:to-slate-900 p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-indigo-900 dark:text-indigo-200">
            वित्त विभाग संशोधन (Auto-read from PDFs)
          </h3>
          <span className="text-xs sm:text-sm max-[1024px]:landscape:text-xs font-medium px-2 py-1 rounded-md border border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-300 w-fit">
            Parsed circulars: {amendmentCirculars.length}
          </span>
        </div>

        <div className="space-y-6">
          {years.map((year, yearIndex) => {
            const theme = getYearTheme(year, yearIndex);

            return (
              <div key={year}>
                <h4 className={`text-base sm:text-lg max-[1024px]:landscape:text-base font-bold mb-3 ${theme.heading}`}>
                  {year === "Undated" ? "Undated Circulars" : `वर्ष ${year}`}
                </h4>
                <ul className="space-y-3">
                  {circularsByYear[year].map((item, index) => (
                    <li
                      key={`${item.fileName}-${index}`}
                      className={`flex flex-col gap-2 border rounded-lg px-3 sm:px-4 py-3 ${theme.card}`}
                    >
                      <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {displayHeading(item)}
                      </p>
                      <div className={`rounded-md border px-2.5 py-2 text-xs sm:text-sm max-[1024px]:landscape:text-xs ${theme.infoBox}`}>
                        <strong>मुख्य बिंदु:</strong> {getMukhyaBindu(item)}
                      </div>
                      <div className="text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        <div className="flex flex-row items-end justify-between gap-3">
                          <div className="space-y-1">
                            <p>
                              <strong>Order:</strong> {item.order || "-"}
                            </p>
                            <p>
                              <strong>Date:</strong> {item.date || "-"}
                            </p>
                          </div>
                          <div className="flex flex-shrink-0 gap-2 sm:gap-3">
                            <a
                              href={item.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-3 py-1.5 text-white rounded-md text-xs sm:text-sm max-[1024px]:landscape:text-xs whitespace-nowrap ${theme.viewBtn}`}
                            >
                              View
                            </a>
                            <a
                              href={item.href}
                              download
                              className={`px-3 py-1.5 border rounded-md text-xs sm:text-sm max-[1024px]:landscape:text-xs whitespace-nowrap ${theme.downloadBtn}`}
                            >
                              Download
                            </a>
                          </div>
                        </div>
                        <p className="break-all">
                          <strong>File:</strong> {item.fileName}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </article>
  );
}
