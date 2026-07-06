import fs from "fs";
import path from "path";
import { extractCachedPdfPagesText, getFileMtimeSignature } from "@/lib/pdf-text-cache";
import { macpData } from "@/lib/macp-summaries";

type MacpCircular = {
  fileName: string;
  href: string;
  title: string;
  date: string;
  order: string;
  summary: string;
  year: number;
};

const circularCache = new Map<string, MacpCircular>();
const ruleFilesCache = new Map<string, { signature: string; fileNames: string[] }>();

const yearThemes = [
  {
    heading: "text-teal-700 dark:text-teal-300",
    card: "border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/20",
    info: "bg-teal-100/80 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200",
    view: "bg-teal-600 hover:bg-teal-700",
    download: "text-teal-700 dark:text-teal-300 border-teal-600 dark:border-teal-500 hover:bg-teal-50 dark:hover:bg-teal-900/40",
  },
  {
    heading: "text-emerald-700 dark:text-emerald-300",
    card: "border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20",
    info: "bg-emerald-100/80 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200",
    view: "bg-emerald-600 hover:bg-emerald-700",
    download: "text-emerald-700 dark:text-emerald-300 border-emerald-600 dark:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/40",
  },
  {
    heading: "text-amber-700 dark:text-amber-300",
    card: "border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20",
    info: "bg-amber-100/80 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200",
    view: "bg-amber-600 hover:bg-amber-700",
    download: "text-amber-700 dark:text-amber-300 border-amber-600 dark:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/40",
  },
];

function getYearTheme(index: number) {
  return yearThemes[index % yearThemes.length];
}

function toReadableTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, "");
  const withoutPrefix = withoutExt.replace(/^\d{8}_/, "");

  return withoutPrefix.replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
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

  return `${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}-${parts[3]}`;
}

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cleanExtractedText(value: string): string {
  return normalizeSpace(
    value
      .replace(/\f/g, " ")
      .replace(/^[^A-Za-z0-9\u0900-\u097F]*/, "")
      .replace(/^subject\s*[:.-]?\s*/i, "")
      .replace(/^विषय\s*[:.-]?\s*/i, "")
  );
}

function isReadableText(value: string): boolean {
  const text = value.trim();
  if (!text || text.length < 12) return false;

  const alpha = (text.match(/[A-Za-z\u0900-\u097F]/g) || []).length;
  return alpha / text.length >= 0.35;
}

function extractPagesText(absoluteFilePath: string, from: number, to: number): string {
  return extractCachedPdfPagesText(absoluteFilePath, from, to);
}

function parseYear(date: string, fileName: string): number {
  const fromDate = date.match(/(19|20)\d{2}/g);
  if (fromDate?.length) return Number(fromDate[fromDate.length - 1]);

  const fromName = fileName.match(/(19|20)\d{2}/g);
  if (fromName?.length) return Number(fromName[fromName.length - 1]);

  return 0;
}

function buildCircularData(fileName: string): MacpCircular {
  const href = `/files/rules/macp-rules/${encodeURIComponent(fileName)}`;
  const fallbackTitle = toReadableTitle(fileName);
  const absoluteFilePath = path.join(process.cwd(), "public/files/rules/macp-rules", fileName);
  const cacheKey = `${fileName}:${getFileMtimeSignature(absoluteFilePath)}`;

  const cached = circularCache.get(cacheKey);
  if (cached) return cached;

  const firstPageText = extractPagesText(absoluteFilePath, 1, 1);
  const firstTwoPagesText = extractPagesText(absoluteFilePath, 1, 2) || firstPageText;
  const lines = firstTwoPagesText
    .split(/\r?\n/)
    .map((line) => cleanExtractedText(line))
    .filter(Boolean);

  const dateFromText = firstPageText.match(/\b([0-3]?\d[./-][01]?\d[./-](?:19|20)?\d{2})\b/i)?.[1] ?? "";
  const date = normalizeDisplayDate(formatDatePrefix(getDatePrefix(fileName)) || dateFromText);

  const orderLine =
    lines.find((line) => /^\s*(No\.|Order\s+No|Notification\s+No|क्रमांक|संख्या|आदेश\s*नं\.?)/i.test(line)) ||
    firstTwoPagesText.match(/(No\.?\s*[A-Za-z0-9().\/-]{3,200})/i)?.[1] ||
    firstTwoPagesText.match(/(क्रमांक[:\s-]*[^\n]{3,200})/i)?.[1] ||
    "";

  const order = cleanExtractedText(orderLine);

  const subjectIndex = lines.findIndex((line) => /^(विषय|subject|आदेश)\s*[:.-]?/i.test(line));
  let summaryText = "";
  if (subjectIndex >= 0) {
    summaryText = lines.slice(subjectIndex, subjectIndex + 3).join(" ");
  } else {
    const candidate = lines.find((line) => isReadableText(line) && line.length > 30);
    summaryText = candidate || lines.find((line) => line.length > 20) || fallbackTitle;
  }

  // Use curated summary if available, fallback to OCR extraction
  const curatedSummary = macpData[fileName]?.summary;
  const summary = curatedSummary || cleanExtractedText(summaryText).slice(0, 350);

  const title = isReadableText(lines[subjectIndex] || "") ? (lines[subjectIndex] || fallbackTitle) : fallbackTitle;

  const circular = {
    fileName,
    href,
    title: cleanExtractedText(title),
    date,
    order,
    summary: isReadableText(summary) ? summary : fallbackTitle,
    year: parseYear(date, fileName),
  };

  circularCache.set(cacheKey, circular);
  return circular;
}

function getRuleFiles(): string[] {
  const rulesDirectory = path.join(process.cwd(), "public/files/rules/macp-rules");

  if (!fs.existsSync(rulesDirectory)) return [];

  const fileNames = fs
    .readdirSync(rulesDirectory)
    .filter((file) => file.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));

  const signature = fileNames
    .map((fileName) => `${fileName}:${getFileMtimeSignature(path.join(rulesDirectory, fileName))}`)
    .join("|");

  const cached = ruleFilesCache.get(rulesDirectory);
  if (cached && cached.signature === signature) return cached.fileNames;

  ruleFilesCache.set(rulesDirectory, { signature, fileNames });
  return fileNames;
}

function getCirculars(): MacpCircular[] {
  return getRuleFiles()
    .map((fileName) => buildCircularData(fileName))
    .sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return getDatePrefix(b.fileName).localeCompare(getDatePrefix(a.fileName));
    });
}

// static human‑written excerpt paragraphs are in src/lib/macp-excerpts.ts

// summaries are stored without leading 'मुख्य बिंदु' token; render directly

function groupByYear(circulars: MacpCircular[]): Record<string, MacpCircular[]> {
  return circulars.reduce<Record<string, MacpCircular[]>>((acc, item) => {
    const key = item.year > 0 ? String(item.year) : "Undated";
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

export default function MacpRulesPage() {
  const circulars = getCirculars();
  const circularsByYear = groupByYear(circulars);
  const years = Object.keys(circularsByYear).sort((a, b) => {
    if (a === "Undated") return 1;
    if (b === "Undated") return -1;
    return Number(b) - Number(a);
  });
  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl sm:text-4xl max-[1024px]:landscape:text-3xl font-extrabold mb-1 text-teal-800 dark:text-teal-300">
        एमएसीपी नियम
      </h1>
      <h2 className="text-xl sm:text-2xl max-[1024px]:landscape:text-xl font-bold mb-2 text-slate-700 dark:text-slate-200">
        Modified Assured Career Progression
      </h2>
      <p className="mb-6 text-base sm:text-lg max-[1024px]:landscape:text-base leading-6">
        इस पेज पर MACP से संबंधित उपलब्ध PDF आदेश और संशोधन एक ही जगह दिए गए हैं। प्रमुख तथ्य पृष्ठ के प्रासंगिक हिस्सों में inline संदर्भों के साथ रखे गए हैं — उदाहरण के लिए Fifth Amendment प्रभावी तिथि <strong>01.04.2023</strong> है (देखें <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline">20231006_12930.pdf</a>), और तीन वित्तीय उन्नयन 9/18/27‑वर्ष का विनिर्देश उसी आदेश में है।
      </p>

      <section className="mb-6 rounded-xl border border-cyan-200 dark:border-cyan-900 bg-gradient-to-br from-cyan-50 to-teal-50 dark:from-cyan-950/40 dark:to-slate-900 p-4 sm:p-6">
        <div className="space-y-6 text-sm sm:text-base leading-7 text-slate-700 dark:text-slate-300">
          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">परिचय और उद्देश्य</h3>
            <p>
              Modified Assured Career Progression (MACP) योजना राजस्थान सिविल सेवा (पुनरीक्षित वेतन) नियमों का एक महत्वपूर्ण अंग है। इसे <strong>01 अप्रैल 2023</strong> से प्रभावी किया गया। 
              यह योजना सभी योग्य सरकारी कर्मचारियों को <strong>तीन स्तरीय वित्तीय उन्नयन</strong> प्रदान करती है, 
              भले ही उन्हें पदोन्नति न मिले। यह एक न्यायसंगत और पारदर्शी प्रणाली है जो कार्यकाल के आधार पर आर्थिक लाभ सुनिश्चित करती है।
            </p>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">योग्यता और पात्रता</h3>
            <p className="mb-3 text-sm">
              <strong>कौन से कर्मचारी MACP के लिए पात्र हैं?</strong> <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ देखें</a>)</span>
            </p>
            <ul className="space-y-2 ml-4 text-sm">
              <li>✓ <strong>वर्ग IV (चतुर्थ श्रेणी)</strong> - सभी सरकारी कर्मचारी</li>
              <li>✓ <strong>मंत्रालयी कर्मचारी</strong> - मुख्यालय के सभी स्टाफ सदस्य</li>
              <li>✓ <strong>अधीनस्थ सेवा के कर्मचारी</strong> - Sub-ordinate Service में नियमित नियुक्ति वाले</li>
              <li>✓ <strong>राज्य सेवा के अधिकारी</strong> - Direct Recruitment या Promotion से आए अधिकारी</li>
              <li>✓ <strong>अलग-अलग (Isolated) पदों पर कार्यरत कर्मचारी</strong> - जहां कोई अन्य सेवा नहीं है</li>
            </ul>
            <p className="mt-3 text-sm italic text-slate-600 dark:text-slate-400">
              <strong>अपवाद (Exclusions):</strong>
            </p>
            <ul className="space-y-1 ml-4 text-sm">
              <li>✗ Pay Level <strong>L-20 से ऊपर</strong> के पद</li>
              <li>✗ <strong>राजस्थान मेडिकल और स्वास्थ्य सेवा</strong> के अधिकारी (जो DACP के लिए योग्य हैं)</li>
              <li>✗ <strong>राजस्थान मेडिकल शिक्षा सेवा</strong> के अधिकारी (DACP योग्य)</li>
              <li>✗ <strong>DACP (Dynamic Assured Career Progression)</strong> के लिए पात्र अधिकारी</li>
            </ul>
            <p className="mt-3 text-sm bg-amber-50 dark:bg-amber-950/30 p-2 rounded border border-amber-200 dark:border-amber-800">
              <strong>महत्वपूर्ण:</strong> MACP के लिए <strong>नियमित नियुक्ति (Regular Appointment)</strong> आवश्यक है। अस्थायी या संविदा कर्मचारी MACP के लिए पात्र नहीं हैं।
            </p>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">तीन स्तरीय वित्तीय उन्नयन की प्रणाली</h3>
            <p className="mb-3 text-sm">
              विवरण और संदर्भ ऊपर &ldquo;सार &mdash; प्रमुख तथ्य&rdquo; में दिए गए हैं; नीचे तालिका में संरचना और समय‑सीमाएँ संक्षेप में हैं।
            </p>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <table className="w-full text-sm">
                <thead className="font-bold text-cyan-900 dark:text-cyan-200">
                  <tr className="border-b">
                    <td className="py-2 pr-2">उन्नयन</td>
                    <td className="py-2 pr-2">सेवा अवधि</td>
                    <td className="py-2">विवरण</td>
                  </tr>
                </thead>
                <tbody className="text-slate-700 dark:text-slate-300">
                  <tr className="border-b">
                    <td className="py-2 pr-2 font-semibold">प्रथम MACP</td>
                    <td className="py-2 pr-2"><strong>9 वर्ष</strong> की नियमित सेवा पर</td>
                    <td className="py-2">पहली पदोन्नति के समान Pay Level</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-2 font-semibold">द्वितीय MACP</td>
                    <td className="py-2 pr-2"><strong>18 वर्ष</strong> की नियमित सेवा पर</td>
                    <td className="py-2">दूसरी पदोन्नति के समान Pay Level</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">तृतीय MACP</td>
                    <td className="py-2 pr-2"><strong>27 वर्ष</strong> की नियमित सेवा पर</td>
                    <td className="py-2">तीसरी पदोन्नति के समान Pay Level</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm italic text-slate-600 dark:text-slate-400">
              <strong>उदाहरण:</strong> मान लीजिए एक कर्मचारी Pay Level L-3 पर काम कर रहा है। 9 वर्ष पूरे होने पर, 
              यदि उसके पद की पहली पदोन्नति L-4 है, तो वह L-4 में जाएगा (बिना पदोन्नति के)।
            </p>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">सेवा अवधि की गणना (Service Counting)</h3>
            <p className="mb-3 text-sm">
              MACP के लिए सेवा की गणना <strong>नियमित नियुक्ति की तारीख से</strong> की जाती है: <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44</a>, <a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">विस्तृत स्पष्टता</a>)</span>
            </p>
            
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">सेवा में शामिल अवधि:</h4>
              <ul className="space-y-1 ml-4 text-sm">
                <li>✓ <strong>नियमित सेवा की पूरी अवधि</strong> - नियमित नियुक्ति से लेकर MACP की तारीख तक</li>
                <li>✓ <strong>साधारण छुट्टी (Ordinary Leave)</strong> - सभी प्रकार की छुट्टी</li>
                <li>✓ <strong>विशेष छुट्टी (Special Leave)</strong> - जैसे शिक्षा छुट्टी, आत्म-अध्ययन छुट्टी</li>
                <li>✓ <strong>मेडिकल छुट्टी (Medical Leave)</strong> - चिकित्सा प्रमाण के साथ</li>
                <li>✓ <strong>असाधारण छुट्टी (Extraordinary Leave)</strong> - <strong>सभी अवधि शामिल</strong>, चाहे मेडिकल प्रमाण हो या न हो <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(4)</a>)</span></li>
              </ul>
            </div>

            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-orange-200 dark:border-orange-800">
              <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">सेवा में शामिल नहीं:</h4>
              <ul className="space-y-1 ml-4 text-sm">
                <li>✗ <strong>प्रशिक्षण अवधि (Training Period)</strong> - नियुक्ति के बाद की प्रशिक्षण अवधि</li>
                <li>✗ <strong>विस्तारित परिवीक्षा अवधि (Extended Probation)</strong> - अगर परिवीक्षा बढ़ाई गई हो</li>
                <li>✗ <strong>अन्य सरकारी कार्य पर छुट्टी</strong> - Central Government या अन्य राज्य में सेवा पर भेजे जाने की अवधि (जब तक सेवा मायने रखती हो)</li>
              </ul>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">
              <strong>महत्वपूर्ण:</strong> सेवा गणना के लिए जिन सेवा नियमों को ध्यान में रखा जाता है वे हैं <strong>संबंधित भर्ती नियम (Recruitment Rules)</strong> जिनके तहत कर्मचारी की नियमित नियुक्ति हुई है।
            </p>

            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">अलग-अलग सेवाओं में स्थानांतरण (Transfer between Services):</h4>
            <ul className="space-y-2 ml-4 text-sm">
              <li><strong>एक ही सेवा में:</strong> सेवा गणना पहली नियुक्ति से शुरू रहती है</li>
              <li><strong>अधीनस्थ सेवा से राज्य सेवा में:</strong> कुल सेवा गणना <strong>पहली नियुक्ति से</strong> होती है। <strong>कुल तीन वित्तीय उन्नयन की सीमा दोनों सेवाओं में मिलाकर लागू होती है</strong> - अधीनस्थ में मिली पदोन्नति + राज्य में मिली पदोन्नति दोनों इसमें गिनती में आएंगी <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">10.03.2025 संशोधन</a>)</span></li>
              <li><strong>उदाहरण:</strong> किसी कर्मचारी ने अधीनस्थ सेवा में 6 वर्ष + राज्य सेवा में 3 वर्ष सेवा की है। कुल 9 वर्ष हो गए हैं तो प्रथम MACP देय होगा।</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">पहले से मिले लाभ और MACP का संबंध (Three Financial Upgradations Rule)</h3>
            <p className="mb-3 text-sm">
              एक कर्मचारी को <strong>अधिकतम तीन वित्तीय उन्नयन</strong> दिए जा सकते हैं। ये उन्नयन निम्न से आ सकते हैं: ACP, Selection Grade, Promotion, या MACP। यदि कर्मचारी को पहले ही कुछ लाभ मिल चुके हैं, तो MACP का लाभ अलग तरीके से दिया जाएगा: <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ</a>, <a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">विस्तृत स्पष्टता</a>)</span>
            </p>
            
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">तीन उन्नयन नियम (Three Upgradation Rule):</h4>
              <ul className="space-y-2 text-sm">
                <li><strong>कोई उन्नयन नहीं:</strong> सभी 3 MACP लाभ मिलेंगे (9, 18, 27 वर्ष में)</li>
                <li><strong>एक उन्नयन (1 ACP/Selection Grade/Promotion):</strong> दूसरा और तीसरा MACP (18 और 27 वर्ष में) मिलेंगे</li>
                <li><strong>दो उन्नयन (2 ACP + 1 Promotion, या कोई संयोजन):</strong> केवल तीसरा MACP (27 वर्ष में) मिलेगा</li>
                <li><strong>तीन या अधिक उन्नयन:</strong> <strong>MACP का कोई नया लाभ नहीं</strong>, लेकिन वेतन पुनर्निर्धारण देय हो सकता है</li>
              </ul>
            </div>

            <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 mb-3 border border-blue-200 dark:border-blue-800">
              <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-2 text-sm">वेतन पुनर्निर्धारण का अधिकार (Re-fixation Right):</h4>
              <p className="text-sm text-blue-900 dark:text-blue-200">
                यदि किसी ने पहले से 3 उन्नयन ले चुके हैं, तो उन्हें MACP का नया Pay Level नहीं मिलेगा, लेकिन वे <strong>अपने वर्तमान Pay Level से MACP के संबंधित Pay Level में स्थानांतरित हो सकते हैं</strong> यदि नया Pay Level अधिक है। उदाहरण: यदि कोई ACP-3 में L-18 पर है और MACP-3 का Pay Level L-19 है, तो L-19 में जा सकता है।
              </p>
            </div>

            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">उदाहरण - विभिन्न परिदृश्य:</h4>
              <ul className="space-y-2 text-sm">
                <li><strong>परिदृश्य 1:</strong> एक इंजीनियर को कोई पदोन्नति नहीं मिली। उसे दिनांक 04.04.2023 को प्रथम MACP मिलेगा L-12 में (नियम 44(5) अनुसार)। 18 वर्ष पर दूसरा और 27 वर्ष पर तीसरा MACP मिलेगा। <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 12-14</a>)</span></li>
                <li><strong>परिदृश्य 2:</strong> एक जूनियर इंजीनियर को 9 वर्ष पर ACP मिला (L-12 में)। उसे 18 वर्ष पर दूसरा MACP मिलेगा। यदि दूसरी पदोन्नति के लिए L-14 है, तो 18 वर्ष पर L-14 में जाएगा (यदि नियम 44(4) के तहत योग्य है)। <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 10</a>)</span></li>
                <li><strong>परिदृश्य 3:</strong> अगर कोई 2023 तक पहले ही 3 ACP ले चुका है, तो उसे MACP का नया लाभ नहीं, किंतु वेतन पुनर्निर्धारण हो सकता है।</li>
              </ul>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">वेतन का पुनर्निर्धारण (Pay Re-fixation)</h3>
            <p className="mb-3 text-sm">
              MACP में वेतन निर्धारण दो अलग-अलग परिस्थितियों में होता है, जिनके नियम अलग हैं। कृपया ध्यान दें:
            </p>

            {/* SCENARIO COMPARISON TABLE */}
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-4 border border-cyan-200 dark:border-cyan-800">
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b-2 border-cyan-300 dark:border-cyan-600">
                      <th className="p-2 text-left font-bold text-slate-800 dark:text-slate-200 w-1/3">परिदृश्य</th>
                      <th className="p-2 text-left font-bold text-slate-800 dark:text-slate-200">विवरण</th>
                      <th className="p-2 text-left font-bold text-slate-800 dark:text-slate-200 w-1/4">समान Cell मिले तो?</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-700 dark:text-slate-300">
                    <tr className="border-b border-cyan-100 dark:border-cyan-800">
                      <td className="p-2 font-semibold align-top">
                        <span className="bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200 px-2 py-0.5 rounded text-xs font-bold">परिदृश्य A</span>
                        <div className="mt-1 text-xs">नया MACP स्वीकृत</div>
                      </td>
                      <td className="p-2">
                        <p className="text-sm"><strong>नई MACP स्वीकृति</strong> — जब कोई कर्मचारी 01.04.2023 के <strong>बाद</strong> 9/18/27 वर्ष पूरे कर MACP का पात्र होता है और नए सिरे से MACP Pay Level दिया जाता है <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(2)(iii)</a>)</span></p>
                      </td>
                      <td className="p-2">
                        <p className="text-sm font-bold text-amber-700 dark:text-amber-300">❌ समान Cell होने पर भी <strong>अगले Cell</strong> पर जाएंगे (एक इंक्रीमेंट बढ़ाकर) — यह एक नया लाभ है</p>
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-semibold align-top">
                        <span className="bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 px-2 py-0.5 rounded text-xs font-bold">परिदृश्य B</span>
                        <div className="mt-1 text-xs">01.04.2023 — पुरानी ACP का MACP में रूपांतरण</div>
                      </td>
                      <td className="p-2">
                        <p className="text-sm"><strong>एकमुश्त पुनर्निर्धारण</strong> — 01.04.2023 को उन कर्मचारियों का ACP Pay Level से MACP Pay Level में वेतन पुनर्निर्धारण किया गया जिन्हें पहले ACP मिल चुका था <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q.4</a>, <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(2)(iii)</a>)</span></p>
                      </td>
                      <td className="p-2">
                        <p className="text-sm font-bold text-green-700 dark:text-green-300">✅ समान Cell मिले तो <strong>उसी Cell</strong> पर रखेंगे — यह केवल Pay Level का रूपांतरण है, नया लाभ नहीं</p>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* ============================================ */}
            {/* SCENARIO A: NEW MACP SANCTION (DETAILED)      */}
            {/* ============================================ */}
            <div className="bg-amber-50 dark:bg-amber-950/20 rounded-lg p-3 mb-3 border border-amber-200 dark:border-amber-800">
              <h4 className="font-bold text-amber-900 dark:text-amber-200 mb-2 text-sm sm:text-base">
                🆕 परिदृश्य (A) — नया MACP स्वीकृत होने पर वेतन निर्धारण
              </h4>
              <p className="text-sm text-amber-900 dark:text-amber-200 mb-2">
                यह नियम तब लागू होता है जब <strong>01.04.2023 के बाद</strong> किसी कर्मचारी को 9/18/27 वर्ष पूरे होने पर <strong>नया MACP</strong> स्वीकृत किया जाता है। 
                यह एक नया वित्तीय लाभ है, अतः वेतन में एक इंक्रीमेंट के बराबर वृद्धि होती है।
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
                स्रोत: <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Fifth Amendment - Rule 44(2)(iii)</a> (दृष्टांत सहित)
              </p>

              <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-amber-200 dark:border-amber-800">
                <div className="space-y-3">
                  <div className="border-l-4 border-amber-500 pl-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 1: वर्तमान वेतन की जांच</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      क्या <strong>वर्तमान वेतन MACP Pay Level के न्यूनतम Cell से कम</strong> है?
                    </p>
                  </div>
                  
                  <div className="ml-3 space-y-2">
                    <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 p-2 rounded">
                      <p className="font-semibold text-red-900 dark:text-red-200 text-sm">❌ यदि वर्तमान वेतन {'<'} न्यूनतम:</p>
                      <p className="text-sm text-red-900 dark:text-red-200 mt-1"><strong>MACP Pay Level के पहले Cell (न्यूनतम) पर निर्धारित।</strong></p>
                      <p className="text-sm text-red-800 dark:text-red-300 mt-1 italic">उदा. वर्तमान ₹50,000, MACP Min ₹56,000 → ₹56,000</p>
                    </div>
                    <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 p-2 rounded">
                      <p className="font-semibold text-green-900 dark:text-green-200 text-sm">✅ यदि {'>='} न्यूनतम → चरण 2 पर जाएं</p>
                    </div>
                  </div>

                  <div className="border-l-4 border-amber-500 pl-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 2: MACP Pay Level में वर्तमान Cell ढूंढें</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      MACP Pay Level में <strong>वर्तमान वेतन के समान Cell</strong> खोजें।
                    </p>
                  </div>
                  
                  <div className="ml-3">
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-2 rounded">
                      <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">⚠️ चाहे समान Cell मिले या न मिले — <strong>दोनों ही स्थिति में अगले Cell पर जाएंगे</strong></p>
                      <p className="text-sm text-amber-800 dark:text-amber-300 mt-1">
                        यह नया MACP लाभ है, इसलिए वेतन उस Cell से <strong>एक इंक्रीमेंट ऊपर</strong> निर्धारित होगा।
                      </p>
                    </div>
                  </div>

                  <div className="border-l-4 border-amber-500 pl-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 3: अगले ऊंचे Cell पर निर्धारण</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      MACP Pay Level में <strong>अगला उच्चतर Cell</strong> (अर्थात एक इंक्रीमेंट बढ़ाकर) वेतन निर्धारित करें।
                    </p>
                  </div>

                  <div className="ml-3">
                    <div className="bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800 p-2 rounded">
                      <p className="font-semibold text-indigo-900 dark:text-indigo-200 text-sm">✅ अंतिम परिणाम:</p>
                      <p className="text-sm text-indigo-900 dark:text-indigo-200 mt-1">
                        <strong>अगले उच्च Cell में वेतन निर्धारण।</strong> वेतन में कभी कमी नहीं होगी।
                      </p>
                      <p className="text-sm text-indigo-800 dark:text-indigo-300 mt-1 italic">
                        उदा. वर्तमान ₹58,000 (L-3), MACP L-4 में ₹58,000 Cell है → फिर भी अगला Cell ₹59,500 लेंगे
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ============================================ */}
            {/* SCENARIO B: 01.04.2023 TRANSITION (DETAILED)  */}
            {/* ============================================ */}
            <div className="bg-green-50 dark:bg-green-950/20 rounded-lg p-3 mb-3 border border-green-200 dark:border-green-800">
              <h4 className="font-bold text-green-900 dark:text-green-200 mb-2 text-sm sm:text-base">
                🔄 परिदृश्य (B) — पुरानी ACP का MACP में वेतन पुनर्निर्धारण (01.04.2023 / 01.09.2024)
              </h4>
              <p className="text-sm text-green-900 dark:text-green-200 mb-2">
                यह <strong>एकमुश्त पुनर्निर्धारण</strong> दो तिथियों पर लागू हुआ:
              </p>
              <ul className="text-sm text-green-800 dark:text-green-300 mb-2 ml-4 space-y-1">
                <li><strong>01.04.2023</strong> — सभी कर्मचारियों के लिए जिन्हें पहले ACP/Selection Grade मिल चुका था, उनके वेतन को MACP Pay Level में स्थानांतरित किया गया <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q.4</a>)</span></li>
                <li><strong>01.09.2024</strong> — चतुर्थ श्रेणी (Class IV) कर्मचारियों के पद का Pay Level L-4 से L-2 किया गया, अतः उनके अंतिम MACP Pay Level को इसी तिथि से संशोधित किया जाएगा <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250603_14479.pdf" className="underline text-blue-600 dark:text-blue-400">03.06.2025 Clarification</a>)</span></li>
              </ul>
              <p className="text-xs text-green-700 dark:text-green-400 mb-2">
                स्रोत: <a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q.4</a> — &ldquo;समान स्तर पर वेतन निर्धारित&rdquo;; <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(2)(iii) — दृष्टांत</a>
              </p>

              <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-green-200 dark:border-green-800">
                <div className="space-y-3">
                  <div className="border-l-4 border-green-500 pl-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 1: वर्तमान वेतन की जांच</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      क्या <strong>वर्तमान वेतन MACP Pay Level के न्यूनतम Cell से कम</strong> है?
                    </p>
                  </div>
                  
                  <div className="ml-3 space-y-2">
                    <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 p-2 rounded">
                      <p className="font-semibold text-red-900 dark:text-red-200 text-sm">❌ यदि वर्तमान वेतन {'<'} न्यूनतम:</p>
                      <p className="text-sm text-red-900 dark:text-red-200 mt-1"><strong>MACP Pay Level के पहले Cell (न्यूनतम) पर निर्धारित।</strong></p>
                      <p className="text-sm text-red-800 dark:text-red-300 mt-1 italic">उदा. ACP Level L-3 पर ₹50,000, MACP Level L-4 Min ₹56,000 → ₹56,000</p>
                    </div>
                    <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 p-2 rounded">
                      <p className="font-semibold text-green-900 dark:text-green-200 text-sm">✅ यदि {'>='} न्यूनतम → चरण 2 पर जाएं</p>
                    </div>
                  </div>

                  <div className="border-l-4 border-green-500 pl-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 2: समान Cell ढूंढें</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      MACP Pay Level में <strong>वर्तमान वेतन के बराबर Cell</strong> खोजें।
                    </p>
                  </div>

                  <div className="ml-3 space-y-2">
                    <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 p-2 rounded">
                      <p className="font-semibold text-blue-900 dark:text-blue-200 text-sm">✅ समान Cell मिले:</p>
                      <p className="text-sm text-blue-900 dark:text-blue-200 mt-1"><strong>उसी Cell पर वेतन रखेंगे — कोई वृद्धि नहीं।</strong></p>
                      <p className="text-sm text-blue-800 dark:text-blue-300 mt-1 italic">उदा. ACP Level L-3 पर ₹58,000, MACP Level L-4 में भी ₹58,000 Cell है → ₹58,000 पर ही रहेंगे</p>
                    </div>
                    
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-2 rounded">
                      <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">❌ समान Cell न मिले:</p>
                      <p className="text-sm text-amber-900 dark:text-amber-200 mt-1"><strong>अगले उच्च Cell पर वेतन निर्धारित।</strong></p>
                      <p className="text-sm text-amber-800 dark:text-amber-300 mt-1 italic">उदा. ACP Level L-3 पर ₹59,000, MACP L-4 में कोई ₹59,000 नहीं → अगला Cell ₹60,000</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* COMPARISON TABLE */}
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">
                📊 दोनों परिदृश्यों की तुलना — उदाहरण सहित
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border border-cyan-200 dark:border-cyan-700">
                  <thead className="bg-cyan-100 dark:bg-cyan-900 font-bold">
                    <tr>
                      <th className="p-2 border" rowSpan={2}>#</th>
                      <th className="p-2 border" rowSpan={2}>वर्तमान<br/>वेतन</th>
                      <th className="p-2 border" rowSpan={2}>MACP<br/>Pay Level</th>
                      <th className="p-2 border text-center" colSpan={2}>निर्धारित वेतन</th>
                    </tr>
                    <tr>
                      <th className="p-2 border text-amber-700 dark:text-amber-300">(A) नया MACP<br/>(समान Cell → अगला)</th>
                      <th className="p-2 border text-green-700 dark:text-green-300">(B) 01.04.2023 रूपांतरण<br/>(समान Cell → वही)</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-700 dark:text-slate-300">
                    <tr className="border-t">
                      <td className="p-2 border font-semibold text-center">1</td>
                      <td className="p-2 border text-right">₹50,000</td>
                      <td className="p-2 border">L-4 (₹56k–₹72k)</td>
                      <td className="p-2 border font-semibold text-amber-700 dark:text-amber-300 text-right">₹56,000</td>
                      <td className="p-2 border font-semibold text-green-700 dark:text-green-300 text-right">₹56,000</td>
                    </tr>
                    <tr className="border-t bg-cyan-50 dark:bg-cyan-950/20">
                      <td className="p-2 border font-semibold text-center">2</td>
                      <td className="p-2 border text-right">₹58,000</td>
                      <td className="p-2 border">L-4 (₹56k–₹72k)<br/>(समान Cell ₹58k मौजूद)</td>
                      <td className="p-2 border font-semibold text-amber-700 dark:text-amber-300 text-right">₹59,500 ⬆️<br/><span className="text-xs italic font-normal">समान Cell होने पर भी अगला</span></td>
                      <td className="p-2 border font-semibold text-green-700 dark:text-green-300 text-right">₹58,000 ➡️<br/><span className="text-xs italic font-normal">समान Cell → वही रखा</span></td>
                    </tr>
                    <tr className="border-t">
                      <td className="p-2 border font-semibold text-center">3</td>
                      <td className="p-2 border text-right">₹59,000</td>
                      <td className="p-2 border">L-4 (₹56k–₹72k)<br/>समान Cell नहीं</td>
                      <td className="p-2 border font-semibold text-amber-700 dark:text-amber-300 text-right">₹60,000</td>
                      <td className="p-2 border font-semibold text-green-700 dark:text-green-300 text-right">₹60,000</td>
                    </tr>
                    <tr className="border-t bg-cyan-50 dark:bg-cyan-950/20">
                      <td className="p-2 border font-semibold text-center">4</td>
                      <td className="p-2 border text-right">₹73,000</td>
                      <td className="p-2 border">L-4 (₹56k–₹72k)</td>
                      <td className="p-2 border font-semibold text-amber-700 dark:text-amber-300 text-right">₹73,000 (Rule 24 — No cut)</td>
                      <td className="p-2 border font-semibold text-green-700 dark:text-green-300 text-right">₹73,000 (Rule 24 — No cut)</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                <strong>नोट:</strong> उपरोक्त उदाहरण सिर्फ समझाने के लिए हैं। Pay Matrix में वास्तविक Cell मान Pay Commission के अनुसार निर्धारित होते हैं।
                स्रोत: <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Fifth Amendment दृष्टांत</a>, <a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q.4</a>
              </p>
            </div>

            {/* APAR SECTION */}
            <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 mb-3 border border-blue-200 dark:border-blue-800">
              <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-2 text-sm sm:text-base">संतोषजनक सेवा की आवश्यकता (APAR):</h4>
              <ul className="space-y-1 ml-4 text-sm sm:text-base text-blue-900 dark:text-blue-200">
                <li>• <strong>MACP के लिए:</strong> पिछले <strong>9 वर्षों</strong> के वार्षिक कार्य मूल्यांकन (APAR) देखे जाएंगे</li>
                <li>• <strong>ACP के लिए:</strong> पिछले <strong>7 वर्षों</strong> के APAR देखे जाएंगे</li>
                <li>• यदि वांछित अवधि के APAR उपलब्ध नहीं हैं, तो <strong>आगामी वर्षों के APAR</strong> देखे जा सकते हैं</li>
                <li>• जितने आगामी वर्षों के APAR पर संतोषजनक सेवा मानी जाए, <strong>उतने ही वर्षों के लिए देयता अवधि बढ़ाई जाएगी</strong></li>
              </ul>
              <p className="text-sm text-blue-900 dark:text-blue-200 mt-2"><strong>उदाहरण:</strong> यदि कोई कर्मचारी 9 वर्ष की सेवा पूर्ण करे किंतु 8 वर्ष का ही APAR उपलब्ध हो, तो अगले वर्ष का APAR मिलने तक MACP स्थगित रहेगी। जब 9 वर्ष का APAR पूर्ण हो जाएगा, तो MACP दी जाएगी (भले ही 10 वर्ष सेवा हो गई हो)। <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 25.03.2026</a>, <a href="/files/rules/macp-rules/20260505_14970.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 05.05.2026</a>)</span></p>
            </div>

            <div className="text-sm bg-blue-50 dark:bg-blue-950/30 p-3 rounded border border-blue-200 dark:border-blue-800 mb-3">
              <p className="font-bold"><strong>📌 महत्वपूर्ण नियम और स्पष्टता:</strong></p>
              <ul className="ml-3 mt-2 space-y-1 text-sm">
                <li>• <strong>वेतन में कमी नहीं:</strong> MACP के कारण कोई भी कर्मचारी वेतन में कमी नहीं ला सकता। नया वेतन हमेशा वर्तमान के बराबर या अधिक होगा। (Rule 24) <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 24</a>)</span></li>
                <li>• <strong>Pay Matrix Lookup:</strong> Pay Level L-4 में जाने के लिए L-4 की पूरी Pay Matrix से cells देखे जाएंगे, न कि केवल minimum/maximum</li>
                <li>• <strong>DA/HRA अलग से:</strong> Pay Fixation के बाद DA, HRA, और अन्य allowances अलग से लागू किए जाते हैं</li>
                <li>• <strong>Arrears (पिछली जमा):</strong> MACP स्वीकृति में देरी हुई हो तो arrears पूर्वव्यापी गणित होंगे</li>
              </ul>
            </div>

            {/* Post Pay Level Changes */}
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">Pay Level परिवर्तन के बाद वेतन समायोजन (Post Pay Level Changes):</h4>
            <p className="text-sm mb-2 text-slate-700 dark:text-slate-300">
              यदि MACP देने के <strong>बाद</strong> किसी पद का Pay Level बदल दिया जाए, तो:
            </p>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-green-200 dark:border-green-800">
              <ul className="space-y-2 ml-4 text-sm sm:text-base">
                <li>
                  <strong>एकाकी पद (Isolated Posts):</strong> MACP Pay Level को <strong>नए पद के Pay Level</strong> के अनुसार समायोजित किया जाएगा, किंतु <strong>पिछला वेतन बनाए रखा जाएगा</strong> (Rule 24 के अनुसार) <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">10.03.2025 — बिन्दु 1</a>)</span>
                </li>
                <li className="ml-2 italic">उदाहरण: अगर L-4 में MACP मिला और बाद में पद L-5 हो गया, तो L-5 में जाएंगे पर वेतन समायोजन होगा</li>
                <li>
                  <strong>सेवा के शुरुआती पद का Pay Level बदलना:</strong> नए निर्दिष्ट Pay Level के अनुसार MACP समायोजित होगा <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">10.03.2025 — बिन्दु 2</a>)</span>
                </li>
                <li>
                  <strong>पदोन्नति पद का Pay Level बदलना:</strong> MACP Pay Level को Rule 44(5) तालिका के अनुसार पुनः निर्धारित किया जाएगा <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">10.03.2025 — बिन्दु 3</a>)</span>
                </li>
              </ul>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              <strong>महत्वपूर्ण:</strong> संशोधन उसी दिनांक से प्रभावी होगा जिस दिनांक से पद का Pay Level संशोधित हुआ है (पूर्वव्यापी नहीं) <span className="text-xs">(<a href="/files/rules/macp-rules/20250603_14479.pdf" className="underline text-blue-600 dark:text-blue-400">03.06.2025 Clarification</a>)</span>
            </p>

            {/* Common Scenarios */}
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 mt-3 text-sm">सामान्य परिस्थितियां और परिदृश्य (Common Scenarios):</h4>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-cyan-200 dark:border-cyan-800">
              <ul className="space-y-3 ml-4 text-sm">
                <li>
                  <strong>1️⃣ समान समय पर पदोन्नति और MACP दोनों:</strong> 
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">पहले <strong>पदोन्नति Pay Level</strong> में वेतन निर्धारित होगा, फिर <strong>MACP Pay Level</strong> में परिदृश्य (A) के अनुसार (अगले Cell पर) वेतन निर्धारण करें। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 6</a>)</span></p>
                </li>
                <li>
                  <strong>2️⃣ MACP के बाद पदोन्नति मिलना:</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">पदोन्नति के Pay Level में वेतन <strong>फिर से नए सिरे से</strong> निर्धारित होगा। MACP से प्राप्त salary, पदोन्नति निर्धारण का आधार बन जाती है। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 7</a>)</span></p>
                </li>
                <li>
                  <strong>3️⃣ वर्तमान वेतन MACP Level के अधिकतम से अधिक है:</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">MACP का प्रभाव नहीं होगा। मौजूदा salary बनी रहती है (Rule 24)। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 4</a>)</span></p>
                </li>
                <li>
                  <strong>4️⃣ Mid-year में MACP की स्वीकृति:</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">MACP किसी भी समय दिया जा सकता है (9/18/27 वर्ष की शर्त पूरी हो)। Arrears पूर्वव्यापी गणित होंगे। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 25.03.2026</a>)</span></p>
                </li>
                <li>
                  <strong>5️⃣ ACP लेने वाले को MACP में स्थानांतरण (01.04.2023):</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">परिदृश्य (B) लागू — ACP के Pay Level से MACP के Pay Level में समान Cell पर (या अगले Cell पर यदि समान न हो) वेतन निर्धारण। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 8</a>)</span></p>
                </li>
                <li>
                  <strong>6️⃣ पहले ही 3 उन्नयन ले चुके कर्मचारी:</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">MACP का <strong>नया Pay Level नहीं</strong> देंगे, पर <strong>वेतन पुनर्निर्धारण</strong> हो सकता है यदि MACP का नया Pay Level अधिक हो। यह केवल Pay re-fixation है, नया स्तर नहीं। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250603_14479.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 14479</a>)</span></p>
                </li>
                <li>
                  <strong>7️⃣ 04.04.2023 से पहले सेवानिवृत्ति:</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">MACP का कोई लाभ नहीं मिलेगा। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q.1</a>, <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Fifth Amendment</a>)</span></p>
                </li>
                <li>
                  <strong>8️⃣ APAR (Performance Rating) उपलब्ध न हो:</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">यदि पिछले 9 वर्ष का पूरा APAR उपलब्ध नहीं है, तो आगामी वर्षों के APAR के आधार पर MACP की देयता समायोजित की जाएगी। <span className="text-xs text-slate-500 dark:text-slate-400">(<a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 25.03.2026</a>, <a href="/files/rules/macp-rules/20260505_14970.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 05.05.2026</a>)</span></p>
                </li>
              </ul>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 p-2 bg-slate-50 dark:bg-slate-900/50 rounded border border-slate-200 dark:border-slate-700">
              <strong>नोट:</strong> सभी वेतन निर्धारण <strong>Pay Matrix</strong> के अनुसार किया जाता है। Cell मान Pay Matrix में निर्दिष्ट होते हैं। वेतन निर्धारण के बाद <strong>भत्ते</strong> (DA, HRA, आदि) अलग से प्रभावित किए जाते हैं।
            </p>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">विकल्प प्रणाली (Option Selection)</h3>
            <p className="mb-3 text-sm">
              कर्मचारी को यह विकल्प दिया जाता है कि वह MACP ले या पुरानी ACP योजना में रहे: <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250604_14480.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 13(2) संशोधन</a>)</span>
            </p>
            
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">विकल्प के विकल्प:</h4>
              <ul className="space-y-2 ml-4 text-sm">
                <li><strong>विकल्प 1 - MACP लें:</strong> MACP योजना के तहत सभी लाभ प्राप्त करें। यह अपरिवर्तनीय है।</li>
                <li><strong>विकल्प 2 - ACP में रहें:</strong> यदि आप पहले से ACP योजना में थे, तो उसी में बने रह सकते हैं (यह विकल्प केवल उन्हीं के लिए है जिन्हें पहले ACP मिल रहा है)</li>
                <li><strong>कोई विकल्प न दें:</strong> <strong>स्वचालित रूप से MACP माना जाएगा</strong> (Default)</li>
              </ul>
            </div>

            <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3 mb-3 border border-amber-200 dark:border-amber-800">
              <h4 className="font-bold text-amber-900 dark:text-amber-200 mb-2 text-sm">विकल्प देने की अवधि और प्रक्रिया:</h4>
              <ul className="space-y-2 text-sm text-amber-900 dark:text-amber-200">
                <li><strong>विकल्प की अवधि:</strong> <strong>06.10.2023 से 05.01.2024</strong> तक (3 महीने) <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 3</a>)</span></li>
                <li><strong>विकल्प कैसे दें:</strong> <strong>लिखित रूप में</strong> (Written Format) अपने कार्यालयाध्यक्ष को</li>
                <li><strong>तीन महीने बाद:</strong> यदि विकल्प नहीं दिया तो <strong>स्वचालित रूप से MACP माना जाएगा</strong></li>
                <li><strong>स्वीकृति अधिकारी:</strong> नियुक्ति प्राधिकारी (Appointing Authority) MACP की स्वीकृति देने में सक्षम हैं <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 4</a>)</span></li>
                <li><strong>वेतन निर्धारण:</strong> नियुक्ति प्राधिकारी की स्वीकृति के बाद, संबंधित कार्यालयाध्यक्ष द्वारा वेतन निर्धारण किया जाएगा</li>
              </ul>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400">
              <strong>स्पष्टता:</strong> यदि आप पहले ACP योजना के तहत नहीं थे (अर्थात कोई पदोन्नति या ACP नहीं मिला था), तो आपको केवल MACP का विकल्प है, ACP का नहीं। इस स्थिति में विकल्प देना अनिवार्य नहीं है - डिफ़ॉल्ट रूप से MACP लागू होगा। <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ</a>)</span>
            </p>

            <div className="bg-cyan-50 dark:bg-cyan-950/30 rounded-lg p-3 mt-3 border border-cyan-200 dark:border-cyan-800">
              <p className="text-sm text-cyan-900 dark:text-cyan-200"><strong>📌 Boards, Corporations और Autonomous Bodies के लिए (04.06.2025 संशोधन):</strong></p>
              <p className="text-sm text-cyan-800 dark:text-cyan-300 mt-2">इन संस्थाओं में काम करने वाले कर्मचारियों को MACP/ACP का लाभ <strong>संशोधित नियमों के अनुसार</strong> दिया जाएगा। नियुक्ति प्राधिकारी (Appointing Authority) की <strong>पूर्व स्वीकृति (Approval)</strong> आवश्यक है। <a href="/files/rules/macp-rules/20250604_14480.pdf" className="underline text-blue-600 dark:text-blue-400">संबंधित आदेश देखें</a></p>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">विभिन्न सेवाओं के लिए विशेष नियम</h3>
            <p className="mb-3 text-sm">
              <strong>Direct Recruitment से जुड़े कर्मचारी (State Service):</strong>
            </p>
            <ul className="space-y-1 ml-4 text-sm">
              <li>• पहली पदोन्नति के Pay Level में 9 वर्ष में MACP मिलेगा</li>
              <li>• यदि पदोन्नति का Pay Level वर्तमान से 3 से अधिक Level ऊपर हो, तो अगले 3rd Level पर MACP दिया जाएगा</li>
              <li>• MACP L-20 तक सीमित है</li>
            </ul>
            <p className="mb-3 text-sm">
              सेवा‑गणना और संबंधित नियमों का संक्षेप ऊपर &lsquo;सार &mdash; प्रमुख तथ्य&rsquo; में है; मूल आदेश पढ़कर केस‑वाइज विवरण सुनिश्चित करें।
            </p>
            <ul className="space-y-2 ml-4 text-sm sm:text-base">
              <li>• <strong>सेवा गणना:</strong> पहली नियुक्ति (अधीनस्थ सेवा) से शुरू होगी, राज्य सेवा में आने के बाद से नहीं</li>
              <li>• <strong>कुल तीन उन्नयन:</strong> इसमें अधीनस्थ सेवा में मिली पदोन्नति + राज्य सेवा में मिली पदोन्नति दोनों शामिल होंगी</li>
              <li>• <strong>MACP की तारीख:</strong> पहली नियुक्ति से 9 वर्ष, 18 वर्ष, और 27 वर्ष पूरे होने पर, चाहे कर्मचारी किस भी सेवा में हों</li>
              <li>• <strong>MACP का Pay Level:</strong> प्रत्येक स्तर पर, उस समय कर्मचारी जिस सेवा में है उसी की पदोन्नति पद का Pay Level दिया जाएगा <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(3)(iv)-(v)</a>)</span></li>
              <li>• <strong>Pay Level तीन स्तर का नियम:</strong> यदि पदोन्नति के Post का Pay Level वर्तमान से 3 से अधिक ऊंचा हो तो MACP अगले 3rd Pay Level पर दिया जाएगा</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">महत्वपूर्ण तिथियां और कार्यप्रवाह</h3>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-cyan-200 dark:border-cyan-800 mb-3">
              <ul className="space-y-2 text-sm sm:text-base">
                <li><strong>लागू होने की तारीख:</strong> 01 अप्रैल 2023</li>
                <li><strong>सर्वप्रथम MACP की गणना:</strong> 01 अप्रैल 2023 को पहले वर्ष की सेवा गिनी जाएगी</li>
                <li><strong>विकल्प देने की अवधि:</strong> 06 अक्टूबर 2023 से 05 जनवरी 2024 (3 महीने)</li>
                <li><strong>नियुक्ति प्राधिकारी:</strong> विभागाध्यक्ष MACP स्वीकृति के लिए सक्षम होंगे</li>
                <li><strong>वेतन निर्धारण:</strong> नियुक्ति प्राधिकारी की स्वीकृति के बाद कार्यालयाध्यक्ष द्वारा किया जाएगा</li>
              </ul>
            </div>

            <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3 border border-purple-200 dark:border-purple-800">
              <p className="text-sm sm:text-base text-purple-900 dark:text-purple-200"><strong>📌 APAR (Annual Performance Appraisal Rating) की आवश्यकता (25.03.2026 स्पष्टता):</strong></p>
              <ul className="text-sm text-purple-800 dark:text-purple-300 mt-2 space-y-1 ml-3">
                <li>• <strong>MACP के लिए:</strong> पिछले <strong>9 वर्ष</strong> का APAR उपलब्ध होना आवश्यक है</li>
                <li>• <strong>ACP के लिए:</strong> पिछले <strong>7 वर्ष</strong> का APAR उपलब्ध होना आवश्यक है</li>
                <li>• <strong>अंतराल/अधूरा रिकॉर्ड:</strong> यदि पिछले 9 वर्ष का पूरा APAR उपलब्ध नहीं है (विशेषकर Mid-year Appointment के मामलों में), तो <strong>आगामी वर्षों के APAR के आधार पर</strong> MACP की देयता समायोजित की जाएगी</li>
                <li>• <strong>स्रोत:</strong> <a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">Comprehensive Clarification 14885 (25.03.2026)</a> - Rule 44(2)(b)</li>
              </ul>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">Pay Level Upgrade तालिका (जब कोई पदोन्नति पद न हो)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border border-cyan-200 dark:border-cyan-700">
                <thead className="bg-cyan-100 dark:bg-cyan-900 font-bold">
                  <tr>
                    <th className="p-2 border">वर्तमान Pay Level</th>
                    <th className="p-2 border">MACP में Pay Level</th>
                  </tr>
                </thead>
                <tbody className="text-slate-700 dark:text-slate-300">
                  {[
                    ['L-1', 'L-2'], ['L-2', 'L-3'], ['L-3', 'L-4'], ['L-4', 'L-5'],
                    ['L-5', 'L-8'], ['L-6', 'L-8'], ['L-7', 'L-8'], ['L-8', 'L-10'],
                    ['L-9', 'L-10'], ['L-10', 'L-12 (if promotion in State Service) / L-12 (others)'],
                  ].map(([curr, next], i) => (
                    <tr key={i} className="border-t">
                      <td className="p-2 border font-semibold">{curr}</td>
                      <td className="p-2 border">{next}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 border border-blue-200 dark:border-blue-800 mt-4">
            <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-2 text-sm">अंतिम सुझाव</h4>
            <ul className="space-y-1 text-sm text-blue-900 dark:text-blue-200">
              <li>• सभी निर्णय <strong>मूल PDF आदेशों</strong> (<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Fifth Amendment</a>, <a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">25.03.2026 Clarification</a>) के आधार पर लें</li>
              <li>• किसी भी संदेह के लिए अपने <strong>विभाग के HR/Establishment Officer</strong> से परामर्श लें</li>
              <li>• सभी संशोधन और स्पष्टताओं के लिए <strong>&ldquo;All MACP Orders by Year&rdquo;</strong> सेक्शन देखें</li>
            </ul>
          </div>

          <div className="bg-yellow-50 dark:bg-yellow-950/20 rounded-lg p-3 mb-4 border border-yellow-200 dark:border-yellow-800">
            <h4 className="font-bold text-yellow-900 dark:text-yellow-200 mb-2 text-sm">नवीन आदेश और स्पष्टीकरण (Recent Orders & Clarifications)</h4>
            <ul className="ml-3 space-y-2 text-sm">
              <li>
                <strong>01.07.2025 स्पष्टीकरण (20250701_14510):</strong>
                <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">केंद्र और विभागों द्वारा चतुर्थ श्रेणी पदों (Peon, Laboratory Servant, Chowkidar, Sweeper आदि) के कुछ पे-लेवलों का अनुचित तरीके से संशोधन पाया गया। आदेश स्पष्ट करते हैं कि केवल निर्दिष्ट पदों (जैसे Peon आदि) के पे-लेवल को L-4 → L-2 तक संशोधित किया गया है; अन्य समकक्ष पदों पर किए गए स्वतः संशोधन अनुचित हैं और ऐसे आदेशों को निरस्त कर वसूली हेतु कहा गया है। (<a href="/files/rules/macp-rules/20250701_14510.pdf" className="underline text-blue-600 dark:text-blue-400">Order 01.07.2025</a>)</p>
              </li>
              {/* 14.06.2025 correction removed per request */}
              <li>
                <strong>05.05.2026 स्पष्टीकरण (20260505_14970):</strong>
                <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">APAR उपलब्धता के संबंध में mid‑year नियुक्तियों और training अवधि के प्रमाणपत्रों को किस प्रकार गिना जाए — यह स्पष्ट किया गया है ताकि 9/18/27‑वर्षीय MACP की देयता का सही निर्धारण हो सके। (<a href="/files/rules/macp-rules/20260505_14970.pdf" className="underline text-blue-600 dark:text-blue-400">Clarification 05.05.2026</a>)</p>
              </li>
              <li>
                <strong>अन्य संशोधन:</strong>
                <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">पिछले संशोधनों और FAQ में दी गई अन्य महत्वपूर्ण स्पष्टताएँ एवं प्रक्रियाएँ &ldquo;All MACP Orders by Year&rdquo; सेक्शन में उपलब्ध हैं — कृपया संबंधित आदेश खोलकर संदर्भ देखें।</p>
              </li>
            </ul>
          </div>

        </div>
      </section>

      

      
      <section className="mb-6 rounded-xl border border-violet-200 dark:border-violet-900 bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-950/40 dark:to-slate-900 p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-violet-900 dark:text-violet-200">
            All MACP Orders by Year
          </h3>
          <span className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-medium px-2 py-1 rounded-md border border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-300 w-fit">
            Parsed circulars: {circulars.length}
          </span>
        </div>

        <div className="space-y-4">
          {years.map((year, yearIndex) => {
            const theme = getYearTheme(yearIndex);

            return (
              <div key={year}>
                <h4 className={`text-base sm:text-lg max-[1024px]:landscape:text-base font-bold mb-3 ${theme.heading}`}>
                  {year === "Undated" ? "Undated Circulars" : `वर्ष ${year}`}
                </h4>
                <ul className="space-y-2">
                  {circularsByYear[year].map((item) => (
                    <li key={item.fileName} className={`flex flex-col gap-1.5 border rounded-lg px-3 sm:px-4 py-2 ${theme.card}`}>
                      {(() => {
                        const curated = macpData[item.fileName]?.summary || item.summary;
                        const excerptParagraph = macpData[item.fileName]?.excerpt || "";

                        return (
                          <>
                            <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                              {item.title}
                            </p>
                            <div className={`rounded-md border px-2.5 py-1.5 text-xs sm:text-sm max-[1024px]:landscape:text-xs ${theme.info}`}>
                              <strong>मुख्य बिंदु:</strong> {curated}
                            </div>

                            {excerptParagraph ? (
                              <div className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                                <p><strong>उद्धरण और उदाहरण:</strong> {excerptParagraph}</p>
                              </div>
                            ) : null}

                            <div className="text-sm sm:text-base max-[1024px]:landscape:text-sm text-slate-600 dark:text-slate-300 space-y-1 mt-2">
                              <div className="flex flex-row items-end justify-between gap-2">
                                <div className="space-y-0.5">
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
                                    className={`px-3 py-1 text-white rounded-md text-xs sm:text-sm max-[1024px]:landscape:text-xs whitespace-nowrap ${theme.view}`}
                                  >
                                    View
                                  </a>
                                  <a
                                    href={item.href}
                                    download
                                    className={`px-3 py-1 border rounded-md text-xs sm:text-sm max-[1024px]:landscape:text-xs whitespace-nowrap ${theme.download}`}
                                  >
                                    Download
                                  </a>
                                </div>
                              </div>
                              <p className="break-all">
                                <strong>File:</strong> {item.fileName}
                              </p>
                            </div>
                          </>
                        );
                      })()}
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