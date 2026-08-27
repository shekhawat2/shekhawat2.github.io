import fs from "fs";
import path from "path";
import Link from "next/link";
import importantData from "@/lib/pensionImportantData.json";
import amendmentsData from "@/lib/pensionAmendmentsData.json";
import { extractCachedPdfPagesText, getFileMtimeSignature } from "@/lib/pdf-text-cache";

type AmendmentEntry = { heading: string; summary: string; order: string; date: string };
const amendments = amendmentsData as Record<string, AmendmentEntry>;

const pensionFilesCache = new Map<string, { signature: string; files: PensionFile[] }>();
const pensionCircularCache = new Map<string, PensionCircular>();

type PensionFile = {
  fileName: string;
  href: string;
  title: string;
};

type PensionCircular = {
  fileName: string;
  href: string;
  title: string;
  date: string;
  order: string;
  summary: string;
  shortInfo: string;
  year: number;
};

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
  if (!/^\d{8}$/.test(prefix)) return "";
  return `${prefix.slice(6, 8)}-${prefix.slice(4, 6)}-${prefix.slice(0, 4)}`;
}

function isMainPensionRule(fileName: string): boolean {
  return /pensionrules\.pdf$/i.test(fileName);
}

function sortPensionFiles(fileNames: string[]): string[] {
  return [...fileNames].sort((a, b) => {
    const aMain = isMainPensionRule(a);
    const bMain = isMainPensionRule(b);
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

function toShortInfo(value: string): string {
  const cleaned = cleanExtractedText(value);
  return cleaned;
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

function buildCircularData(fileName: string): PensionCircular {
  const href = `/files/rules/pension-rules/${encodeURIComponent(fileName)}`;
  const fallbackTitle = toReadableTitle(fileName);

  // Use static curated data if available
  const static_ = amendments[fileName];
  if (static_) {
    const cacheKey = `static:${fileName}`;
    const cached = pensionCircularCache.get(cacheKey);
    if (cached) return cached;

    const year = parseYear(static_.date, fileName);
    const circular = {
      fileName,
      href,
      title: fallbackTitle,
      date: static_.date,
      order: static_.order,
      summary: static_.heading,
      shortInfo: toShortInfo(static_.summary),
      year,
    };

    pensionCircularCache.set(cacheKey, circular);
    return circular;
  }

  // Fallback: auto-extract from PDF
  const absoluteFilePath = path.join(process.cwd(), "public/files/rules/pension-rules", fileName);
  const cacheKey = `${fileName}:${getFileMtimeSignature(absoluteFilePath)}`;
  const cached = pensionCircularCache.get(cacheKey);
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
  const date = dateFromPrefix || dateFromText || dateFromName;

  const orderFromText =
    firstTwoPagesText.match(/(F\.?[- ]?RULES[- ]?\d+|No\.\s*F\.[^\n]{0,160})/i)?.[1] ?? "";
  const orderFromName = fileName.match(/(F[-.]?RULES[- ]?\d+|\d{4,6})/i)?.[1] ?? "";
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
  const shortInfo = toShortInfo(firstUsefulLine || subjectLine || fallbackTitle);
  const year = parseYear(date, fileName);

  const circular = {
    fileName,
    href,
    title: fallbackTitle,
    date,
    order,
    summary,
    shortInfo,
    year,
  };

  pensionCircularCache.set(cacheKey, circular);
  return circular;
}

function getPensionFiles(): PensionFile[] {
  const pensionRulesDirectory = path.join(process.cwd(), "public/files/rules/pension-rules");

  if (!fs.existsSync(pensionRulesDirectory)) {
    return [];
  }

  const fileNames = fs
    .readdirSync(pensionRulesDirectory)
    .filter((file) => file.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));

  const signature = fileNames
    .map((fileName) => `${fileName}:${getFileMtimeSignature(path.join(pensionRulesDirectory, fileName))}`)
    .join("|");

  const cached = pensionFilesCache.get(pensionRulesDirectory);
  if (cached && cached.signature === signature) {
    return cached.files;
  }

  const files = fileNames.map((fileName) => ({
    fileName,
    href: `/files/rules/pension-rules/${encodeURIComponent(fileName)}`,
    title: toReadableTitle(fileName),
  }));

  pensionFilesCache.set(pensionRulesDirectory, { signature, files });
  return files;
}

function getPensionCirculars(): PensionCircular[] {
  const sortedFileNames = sortPensionFiles(getPensionFiles().map((file) => file.fileName));

  return sortedFileNames
    .map((fileName) => ({ fileName }))
    .map((file) => buildCircularData(file.fileName))
    .sort((a, b) => {
      const aMain = isMainPensionRule(a.fileName);
      const bMain = isMainPensionRule(b.fileName);
      if (aMain && !bMain) return -1;
      if (!aMain && bMain) return 1;

      if (a.year !== b.year) return b.year - a.year;
      const dateCompare = getDatePrefix(b.fileName).localeCompare(getDatePrefix(a.fileName));
      if (dateCompare !== 0) return dateCompare;
      return a.fileName.localeCompare(b.fileName, "en", { sensitivity: "base" });
    });
}

function groupByYear(circulars: PensionCircular[]): Record<string, PensionCircular[]> {
  return circulars.reduce<Record<string, PensionCircular[]>>((acc, item) => {
    const key = item.year > 0 ? String(item.year) : "Undated";
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

export default function PensionRulesPage() {
  const pensionCirculars = getPensionCirculars();
  const mainRule = pensionCirculars.find((item) => isMainPensionRule(item.fileName));
  const amendmentCirculars = pensionCirculars.filter((item) => !isMainPensionRule(item.fileName));
  const amendmentUptoDate = mainRule
    ? (extractPagesText(
        path.join(process.cwd(), "public/files/rules/pension-rules", mainRule.fileName),
        1,
        1
      ).match(/AMENDED\s+UPTO\s+([^\n\r)]+)/i)?.[1] || "").trim() || "-"
    : "-";
  const latestCirculars = amendmentCirculars.slice(0, 5);
  const circularsByYear = groupByYear(amendmentCirculars);
  const mostMentionedTopic = [...importantData.highlights].sort((a, b) => b.totalMatches - a.totalMatches)[0];
  const newestYear = amendmentCirculars.find((item) => item.year > 0)?.year ?? "-";
  const years = Object.keys(circularsByYear).sort((a, b) => {
    if (a === "Undated") return 1;
    if (b === "Undated") return -1;
    return Number(b) - Number(a);
  });

  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl sm:text-4xl max-[1024px]:landscape:text-3xl font-extrabold mb-2 text-blue-800 dark:text-blue-300">
        राजस्थान पेंशन नियम
      </h1>
      <h2 className="text-xl sm:text-2xl max-[1024px]:landscape:text-xl font-bold mb-3 text-slate-700 dark:text-slate-200">
        Rajasthan Pension Rules
      </h2>
      <p className="mb-8 text-base sm:text-lg max-[1024px]:landscape:text-base leading-7">
        इस पेज पर पेंशन नियमों से संबंधित उपलब्ध PDF आदेश और परिपत्र एक ही जगह दिए गए हैं।
        नीचे सूची से आप किसी भी दस्तावेज को सीधे देख या डाउनलोड कर सकते हैं।
      </p>

      <section className="mb-8 rounded-xl border border-sky-200 dark:border-sky-900 bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950/40 dark:to-slate-900 p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg max-[1024px]:landscape:text-base font-bold text-sky-900 dark:text-sky-200">
              Pension and Gratuity Calculator
            </h3>
            <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm text-slate-700 dark:text-slate-300 mt-1">
              Gratuity के साथ-साथ अनुमानित मासिक Pension/Family Pension की गणना करने के लिए कैलकुलेटर खोलें।
            </p>
          </div>
          <Link
            href="/articles/gratuity-and-pension-calculator"
            className="inline-flex items-center justify-center px-4 py-2 rounded-md text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 whitespace-nowrap"
          >
            Open Calculator
          </Link>
        </div>
      </section>

      <section className="mb-8 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50 to-lime-50 dark:from-emerald-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-emerald-900 dark:text-emerald-200 mb-3">
          मुख्य पेंशन प्रावधान (Core Pension Rules)
        </h3>
        <ul className="space-y-2 text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7">
          <li>
            राजस्थान सिविल सेवा (पेंशन) नियम, 1996 के अंतर्गत पेंशन, पारिवारिक पेंशन, ग्रेच्युटी,
            कम्यूटेशन और क्वालिफाइंग सर्विस की मूल संरचना निर्धारित है।
          </li>
          <li>
            प्री-01.09.2006 पेंशनर्स के लिए संशोधित आदेशों में कंसोलिडेशन फार्मूला (Existing Pension
            + Dearness Pension + Dearness Relief + Fitment Weightage) लागू किया गया है।
          </li>
          <li>
            न्यूनतम बेसिक पेंशन सामान्यत: संबंधित स्तर के न्यूनतम वेतन का 50% तथा न्यूनतम पारिवारिक
            पेंशन 30% के सिद्धांत पर निर्धारित की जाती है (प्रासंगिक संशोधन आदेशों के अधीन)।
          </li>
          <li>
            समय-समय पर जारी आदेशों में संशोधन मुख्य रूप से: ग्रेच्युटी, कम्यूटेशन, फैमिली पेंशन,
            डिजिटल/लाइफ सर्टिफिकेट, और एक्स-ग्रेशिया प्रावधानों से संबंधित हैं।
          </li>
        </ul>
      </section>

      {mainRule ? (
        <section className="mb-8 rounded-xl border border-cyan-200 dark:border-cyan-900 bg-gradient-to-br from-cyan-50 to-blue-50 dark:from-cyan-950/40 dark:to-slate-900 p-4 sm:p-6">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-cyan-900 dark:text-cyan-200 mb-3">
            मुख्य पेंशन नियम डाउनलोड करें
          </h3>
          <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm text-slate-700 dark:text-slate-300 mb-4">
            Rajasthan Civil Services (Pension) Rules - मुख्य संहिता
          </p>
          <div className="flex flex-col gap-2 border border-cyan-200 dark:border-cyan-800 rounded-lg px-3 sm:px-4 py-3 bg-white/90 dark:bg-slate-900/60">
            <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
              {mainRule.summary || mainRule.title}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p>
                  <strong>Amendment Upto Date:</strong> {amendmentUptoDate}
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
                    {item.summary || item.title}
                  </p>
                  <p className="text-[11px] sm:text-xs max-[1024px]:landscape:text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    <strong>Date:</strong> {item.date || "-"} | <strong>Order:</strong> {item.order || "-"}
                  </p>
                </li>
              ))}
            </ul>
          </div>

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
                <strong>Full PDF scan files:</strong> {importantData.totalFilesScanned}
              </li>
              <li>
                <strong>Indexed important topics:</strong> {importantData.highlights.length}
              </li>
              <li>
                <strong>Most referenced topic:</strong> {mostMentionedTopic?.title || "-"}
                {mostMentionedTopic ? ` (${mostMentionedTopic.totalMatches})` : ""}
              </li>
            </ul>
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
              <li>
                <strong>Full pension qualifying service:</strong> 25 वर्ष (पहले 28 वर्ष) - प्रभावी 01-04-2023.
              </li>
              <li>
                <strong>Minimum pension reference:</strong> 7th PC revision framework में न्यूनतम पेंशन ₹8,850 और family pension base 30% (subject to latest specific order conditions).
              </li>
              <li>
                <strong>Death gratuity ceiling:</strong> ₹25,00,000 (01-04-2024 से).
              </li>
              <li>
                <strong>Family pension on death in service:</strong> 01-04-2024 या बाद के मामलों में अधिकतम 10 वर्ष (पूर्व मामलों में 7 वर्ष/age condition).
              </li>
              <li>
                <strong>Additional age-based pension allowance:</strong> age 70 पर 5%, age 75 पर 10% (Rule 54B amendments).
              </li>
              <li>
                <strong>Income limits (latest available):</strong> सामान्य dependent cases में ₹12,500 तक; specially-abled child clause में ₹8,850 + DR threshold reference.
              </li>
            </ul>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300 leading-6">
            <li>
              सेवा रिकॉर्ड, जन्मतिथि, spouse details और nomination समय पर अपडेट रखें, ताकि PPO जारी होने में delay न हो।
            </li>
            <li>
              retirement से पहले no-dues (advance, govt accommodation, recovery) clear रखें, वरना gratuity/arrears अटक सकते हैं।
            </li>
            <li>
              family pension claims के लिए eligibility documents (marital status, income proof, disability certificate जहां लागू हो) तैयार रखें।
            </li>
            <li>
              DR/DP, minimum pension और revision orders अलग-अलग dates से लागू होते हैं; हमेशा latest FD order date के अनुसार claim verify करें।
            </li>
            <li>
              80+ age benefits / additional pension के मामलों में date-of-birth proof सही होना जरूरी है; mismatch होने पर payment delay होता है।
            </li>
            <li>
              pension revision या arrear mismatch दिखे तो Treasury/Bank entry, PPO annotation और sanction order number cross-check करें।
            </li>
            <li>
              digital life certificate (Jeevan Pramaan/SSO based) समय पर submit करें; non-submission से pension temporarily stop हो सकती है।
            </li>
            <li>
              pending disciplinary/judicial proceedings की स्थिति में provisional pension rules लागू हो सकते हैं; ऐसे cases में order conditions ध्यान से पढ़ें।
            </li>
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
                      {item.summary || item.title}
                    </p>
                    <div className={`rounded-md border px-2.5 py-2 text-xs sm:text-sm max-[1024px]:landscape:text-xs ${theme.infoBox}`}>
                      <strong>मुख्य बिंदु:</strong> {item.shortInfo || item.summary || item.title}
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
          )})}
        </div>
      </section>

      <section className="mb-8 rounded-xl border border-amber-200 dark:border-amber-900 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-slate-900 p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-amber-900 dark:text-amber-200">
            Important Data (Read from Full PDFs)
          </h3>
          <span className="text-xs sm:text-sm max-[1024px]:landscape:text-xs font-medium px-2 py-1 rounded-md border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 w-fit">
            Files scanned: {importantData.totalFilesScanned}
          </span>
        </div>

        <ul className="space-y-4">
          {importantData.highlights.map((topic) => (
            <li
              key={topic.key}
              className="border border-slate-200 dark:border-slate-700 rounded-lg p-3 sm:p-4 bg-white/90 dark:bg-slate-900/60"
            >
              <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                {topic.title} ({topic.totalMatches})
              </p>
              <ul className="space-y-2">
                {topic.samples.map((sample, index) => (
                  <li key={`${sample.file}-${index}`} className="text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-medium">{sample.file}:</span> {sample.snippet}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

    </article>
  );
}