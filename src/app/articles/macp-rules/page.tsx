import fs from "fs";
import path from "path";
import { extractCachedPdfPagesText, getFileMtimeSignature } from "@/lib/pdf-text-cache";
import { macpSummaries } from "@/lib/macp-summaries";

type MacpCircular = {
  fileName: string;
  href: string;
  title: string;
  date: string;
  order: string;
  summary: string;
  year: number;
};

const ruleFilesCache = new Map<string, { signature: string; fileNames: string[] }>();
const circularCache = new Map<string, MacpCircular>();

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
  const curatedSummary = macpSummaries[fileName];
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
  const newestYear = circulars.find((item) => item.year > 0)?.year ?? "-";
  const oldestYear = [...circulars].reverse().find((item) => item.year > 0)?.year ?? "-";

  const keyPoints = [
    "MACP से जुड़ी प्रत्येक प्रविष्टि में आदेश की तारीख, PDF लिंक और OCR से निकला संक्षिप्त विवरण एक साथ दिया गया है।",
    "जिन मामलों में आदेश स्पष्ट रूप से नियम संशोधित करता है, वहां मूल PDF खोलकर प्रभावी तारीख और लागू श्रेणी को जरूर मिलान करें।",
    "यदि किसी दस्तावेज में OCR थोड़ा धुंधला हो, तो तारीख-आधारित filename और पहली पंक्तियों के extracted text से cross-check करें।",
  ];

  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl sm:text-4xl max-[1024px]:landscape:text-3xl font-extrabold mb-1 text-teal-800 dark:text-teal-300">
        एमएसीपी नियम
      </h1>
      <h2 className="text-xl sm:text-2xl max-[1024px]:landscape:text-xl font-bold mb-2 text-slate-700 dark:text-slate-200">
        Modified Assured Career Progression
      </h2>
      <p className="mb-6 text-base sm:text-lg max-[1024px]:landscape:text-base leading-6">
        इस पेज पर MACP से संबंधित उपलब्ध PDF आदेश और संशोधन एक ही जगह दिए गए हैं।
        ऊपर की तारीख-prefixed filenames और नीचे के year-wise cards दोनों से किसी भी आदेश को जल्दी खोला जा सकता है।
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
              MACP के तहत कर्मचारी को <strong>तीन बार वेतन स्तर में वृद्धि</strong> मिलती है: <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Fifth Amendment</a>)</span>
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
                <li><strong>परिदृश्य 1:</strong> एक इंजीनियर को कोई पदोन्नति नहीं मिली। उसे दिनांक 04.04.2023 को प्रथम MACP मिलेगा L-12 में (नियम 44(5) अनुसार)। 18 वर्ष पर दूसरा और 27 वर्ष पर तीसरा MACP मिलेगा। <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 12-14</a>)</span></li>
                <li><strong>परिदृश्य 2:</strong> एक जूनियर इंजीनियर को 9 वर्ष पर ACP मिला (L-12 में)। उसे 18 वर्ष पर दूसरा MACP मिलेगा। यदि दूसरी पदोन्नति के लिए L-14 है, तो 18 वर्ष पर L-14 में जाएगा (यदि नियम 44(4) के तहत योग्य है)। <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 10</a>)</span></li>
                <li><strong>परिदृश्य 3:</strong> अगर कोई 2023 तक पहले ही 3 ACP ले चुका है, तो उसे MACP का नया लाभ नहीं, किंतु वेतन पुनर्निर्धारण हो सकता है।</li>
              </ul>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">वेतन का पुनर्निर्धारण (Pay Re-fixation)</h3>
            <p className="mb-3 text-sm">
              MACP लागू होने पर वेतन निर्धारण <strong>नियम 44(2)(iii)</strong> के अनुसार किया जाता है। यह प्रक्रिया संतोषजनक सेवा के साथ अनिवार्य है: <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(2)(iii)</a>, <a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">विस्तृत स्पष्टता 25.03.2026</a>)</span>
            </p>
            
            <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 mb-3 border border-blue-200 dark:border-blue-800">
              <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-2 text-xs sm:text-sm">संतोषजनक सेवा की आवश्यकता:</h4>
              <ul className="space-y-1 ml-4 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
                <li>• <strong>MACP के लिए:</strong> पिछले <strong>9 वर्षों</strong> के वार्षिक कार्य मूल्यांकन (APAR) देखे जाएंगे</li>
                <li>• <strong>ACP के लिए:</strong> पिछले <strong>7 वर्षों</strong> के APAR देखे जाएंगे</li>
                <li>• यदि वांछित अवधि के APAR उपलब्ध नहीं हैं, तो <strong>आगामी वर्षों के APAR</strong> देखे जा सकते हैं</li>
                <li>• जितने आगामी वर्षों के APAR पर संतोषजनक सेवा मानी जाए, <strong>उतने ही वर्षों के लिए देयता अवधि बढ़ाई जाएगी</strong></li>
              </ul>
              <p className="text-xs text-blue-900 dark:text-blue-200 mt-2"><strong>उदाहरण:</strong> यदि कोई कर्मचारी 9 वर्ष की सेवा पूर्ण करे किंतु 8 वर्ष का ही APAR उपलब्ध हो, तो अगले वर्ष का APAR मिलने तक MACP स्थगित रहेगी। जब 9 वर्ष का APAR पूर्ण हो जाएगा, तो MACP दी जाएगी (भले ही 10 वर्ष सेवा हो गई हो)। <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">विस्तृत स्पष्टता</a>)</span></p>
            </div>

            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">वेतन निर्धारण की मूल प्रक्रिया (Pay Fixation Methodology - Rule 44(2)(iii)):</h4>
            <p className="text-sm mb-2 text-slate-700 dark:text-slate-300">
              MACP स्वीकृत होने पर वेतन निर्धारण <strong>निर्णय क्रम</strong> के अनुसार किया जाता है। यह अनिवार्य रूप से संतोषजनक सेवा के साथ लागू होता है:
            </p>

            <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3 mb-3 border border-purple-200 dark:border-purple-800">
              <p className="text-sm font-bold text-purple-900 dark:text-purple-200 mb-2">🔄 त्वरित निर्णय प्रवाह (Quick Reference):</p>
              <div className="text-sm text-purple-800 dark:text-purple-300 space-y-1 ml-3">
                <p>1️⃣ क्या <strong>वर्तमान वेतन {'<'} MACP Level का minimum</strong>? → <strong>हाँ = Minimum पर निर्धारित करें</strong> ✅</p>
                <p>2️⃣ क्या <strong>MACP Level में current salary के बराबर कोई Cell</strong>? → <strong>हाँ = उसी Cell पर निर्धारित करें</strong> ✅</p>
                <p>3️⃣ अगर नहीं मिला → <strong>अगला उच्च Cell खोजें और वहाँ निर्धारित करें</strong> ✅</p>
              </div>
            </div>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <div className="space-y-3">
                <div className="border-l-4 border-cyan-500 pl-3">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 1: वर्तमान वेतन की जांच</p>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                    क्या <strong>वर्तमान वेतन MACP Pay Level के न्यूनतम Cell से कम</strong> है?
                  </p>
                </div>
                
                <div className="ml-3 space-y-2">
                  <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 p-2 rounded">
                    <p className="font-semibold text-red-900 dark:text-red-200 text-sm">❌ यदि वर्तमान वेतन {'<'} न्यूनतम:</p>
                    <p className="text-sm text-red-900 dark:text-red-200 mt-1"><strong>सीधे MACP Pay Level के पहले Cell (न्यूनतम) पर निर्धारित किया जाएगा।</strong> अन्य जांच नहीं होगी।</p>
                    <p className="text-sm text-red-800 dark:text-red-300 mt-1 italic">उदाहरण: वर्तमान ₹50,000, MACP का न्यूनतम ₹56,000 {' '}→{' '} ₹56,000 पर निर्धारित</p>
                  </div>
                  
                  <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 p-2 rounded">
                    <p className="font-semibold text-green-900 dark:text-green-200 text-sm">✅ यदि वर्तमान वेतन {'>='} न्यूनतम:</p>
                    <p className="text-sm text-green-900 dark:text-green-200 mt-1">अगले चरण पर जाएं...</p>
                  </div>
                </div>

                <div className="border-l-4 border-cyan-500 pl-3">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 2: समान Cell की खोज (यदि चरण 1 में न्यूनतम {'>='} वर्तमान वेतन)</p>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                    क्या <strong>MACP Pay Level में वर्तमान वेतन के बराबर कोई Cell</strong> है?
                  </p>
                </div>

                <div className="ml-3 space-y-2">
                  <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 p-2 rounded">
                    <p className="font-semibold text-blue-900 dark:text-blue-200 text-sm">✅ यदि समान Cell मिल जाए:</p>
                    <p className="text-sm text-blue-900 dark:text-blue-200 mt-1"><strong>उसी Cell पर वेतन निर्धारित किया जाएगा।</strong></p>
                    <p className="text-sm text-blue-800 dark:text-blue-300 mt-1 italic">उदाहरण: वर्तमान ₹58,000, MACP में भी ₹58,000 Cell है → ₹58,000 पर निर्धारित</p>
                  </div>
                  
                  <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-2 rounded">
                    <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">❌ यदि समान Cell न मिले:</p>
                    <p className="text-sm text-amber-900 dark:text-amber-200 mt-1">अगले चरण पर जाएं...</p>
                  </div>
                </div>

                <div className="border-l-4 border-cyan-500 pl-3">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">📍 चरण 3: अगले ऊंचे Cell की खोज (यदि समान Cell न मिला)</p>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                    <strong>MACP Pay Level में अगला तत्काल उच्च Cell खोजा जाता है।</strong> यह वह पहला Cell है जो वर्तमान वेतन से अधिक हो।
                  </p>
                </div>

                <div className="ml-3">
                  <div className="bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800 p-2 rounded">
                    <p className="font-semibold text-indigo-900 dark:text-indigo-200 text-sm">✅ परिणाम:</p>
                    <p className="text-sm text-indigo-900 dark:text-indigo-200 mt-1"><strong>अगले ऊंचे Cell पर वेतन निर्धारित किया जाएगा।</strong> वेतन में कभी कमी नहीं होगी।</p>
                    <p className="text-sm text-indigo-800 dark:text-indigo-300 mt-1 italic">उदाहरण: वर्तमान ₹58,000, MACP में समान न हो, अगला Cell ₹59,500 → ₹59,500 पर निर्धारित</p>
                  </div>
                </div>
              </div>
            </div>

            <p className="text-sm bg-blue-50 dark:bg-blue-950/30 p-3 rounded border border-blue-200 dark:border-blue-800 mb-3">
              <strong>📌 महत्वपूर्ण नियम:</strong> <strong>कोई भी कर्मचारी MACP के कारण वेतन में कमी नहीं ला सकता।</strong> नया वेतन हमेशा वर्तमान वेतन के बराबर या अधिक होगा। ऊपर दिए गए तीनों चरणों में से जो भी लागू हो, उसमें वेतन बढ़ेगा ही (या समान रहेगा)।
            </p>

            <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3 mb-3 border border-amber-200 dark:border-amber-800">
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200 mb-2">💡 महत्वपूर्ण स्पष्टता:</p>
              <ul className="text-sm text-amber-800 dark:text-amber-300 space-y-1 ml-3">
                <li><strong>• Pay Matrix lookup:</strong> Pay Level L-4 में जाने के लिए, L-4 की Pay Matrix तालिका से सभी Cells (salary के सभी स्तर) देखे जाएंगे</li>
                <li><strong>• समान Cell की तलाश:</strong> यदि MACP Level में वर्तमान salary के बराबर Cell नहीं है, तो फिर अगला ऊंचा Cell खोजा जाता है</li>
                <li><strong>• Arrears (पिछली जमा):</strong> यदि MACP की स्वीकृति में देरी हुई है, तो निर्धारित नई salary से arrears की गणना पूर्वव्यापी होती है</li>
                <li><strong>• DA/HRA अलग से:</strong> Pay Fixation के बाद DA, HRA, और अन्य allowances अलग से लागू किए जाते हैं</li>
              </ul>
            </div>

            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-cyan-200 dark:border-cyan-800">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">📊 विभिन्न स्थितियों के परिणाम (Scenario Outcomes):</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border border-cyan-200 dark:border-cyan-700">
                  <thead className="bg-cyan-100 dark:bg-cyan-900 font-bold">
                    <tr>
                      <th className="p-2 border">#</th>
                      <th className="p-2 border">वर्तमान Salary</th>
                      <th className="p-2 border">MACP Level का Min-Max</th>
                      <th className="p-2 border">परिणाम</th>
                      <th className="p-2 border">कारण</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-700 dark:text-slate-300">
                    <tr className="border-t">
                      <td className="p-2 border font-semibold">1</td>
                      <td className="p-2 border">₹50,000</td>
                      <td className="p-2 border">L-4: ₹56,000-₹72,000</td>
                      <td className="p-2 border text-green-700 dark:text-green-300">₹56,000</td>
                      <td className="p-2 border text-xs">Current {'<'} Min → Min पर फिक्स</td>
                    </tr>
                    <tr className="border-t">
                      <td className="p-2 border font-semibold">2</td>
                      <td className="p-2 border">₹58,000</td>
                      <td className="p-2 border">L-4: ₹56,000-₹72,000 (Cells: 56k, 58k, 60k, 62k...)</td>
                      <td className="p-2 border text-green-700 dark:text-green-300">₹58,000</td>
                      <td className="p-2 border text-xs">Exact match in L-4</td>
                    </tr>
                    <tr className="border-t">
                      <td className="p-2 border font-semibold">3</td>
                      <td className="p-2 border">₹59,000</td>
                      <td className="p-2 border">L-4: ₹56,000-₹72,000 (Cells: 56k, 58k, 60k, 62k...)</td>
                      <td className="p-2 border text-green-700 dark:text-green-300">₹60,000</td>
                      <td className="p-2 border text-xs">59k न हो, अगला 60k</td>
                    </tr>
                    <tr className="border-t">
                      <td className="p-2 border font-semibold">4</td>
                      <td className="p-2 border">₹72,000</td>
                      <td className="p-2 border">L-4: ₹56,000-₹72,000</td>
                      <td className="p-2 border text-green-700 dark:text-green-300">₹72,000</td>
                      <td className="p-2 border text-xs">Max level पर है</td>
                    </tr>
                    <tr className="border-t">
                      <td className="p-2 border font-semibold">5</td>
                      <td className="p-2 border">₹73,000</td>
                      <td className="p-2 border">L-4: ₹56,000-₹72,000</td>
                      <td className="p-2 border text-orange-700 dark:text-orange-300">₹73,000 (बनाए रखा)</td>
                      <td className="p-2 border text-xs">Rule 24: No salary cut</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-2"><strong>नोट:</strong> Pay Matrix में actual cells देश के pay commission के आधार पर तय होते हैं। ऊपर के उदाहरण सिर्फ illustration के लिए हैं।</p>
            </div>

            <div className="ml-4 text-sm space-y-2 bg-white/50 dark:bg-slate-900/50 p-3 rounded border border-cyan-200 dark:border-cyan-800 mb-3">
              <p><strong>📋 वास्तविक उदाहरण:</strong></p>
              <div className="ml-3 space-y-3">
                <div className="border-l-4 border-teal-500 pl-3">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">आधार डेटा:</p>
                  <ul className="ml-4 space-y-1 text-sm">
                    <li>• <strong>वर्तमान Pay Level:</strong> L-3</li>
                    <li>• <strong>वर्तमान मूल वेतन:</strong> ₹58,000</li>
                    <li>• <strong>MACP योग्यता:</strong> 9 वर्ष की सेवा पूर्ण</li>
                    <li>• <strong>MACP Pay Level:</strong> L-4 (पहली पदोन्नति के समान)</li>
                  </ul>
                </div>
                
                <div className="border-l-4 border-teal-500 pl-3">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">वेतन निर्धारण - निर्णय क्रम:</p>
                  <ul className="ml-4 space-y-2 text-sm">
                    <li>
                      <strong className="text-cyan-700 dark:text-cyan-300">1️⃣ चरण 1 जांच:</strong> क्या ₹58,000 {'<'} L-4 के न्यूनतम?
                      <p className="ml-3 text-teal-700 dark:text-teal-300">नहीं, ₹58,000 न्यूनतम से अधिक है → अगले चरण जाएं</p>
                    </li>
                    <li>
                      <strong className="text-cyan-700 dark:text-cyan-300">2️⃣ चरण 2 जांच:</strong> क्या L-4 में ₹58,000 का Cell है?
                      <p className="ml-3 text-teal-700 dark:text-teal-300">नहीं, ₹58,000 L-4 में नहीं है → अगले चरण जाएं</p>
                    </li>
                    <li>
                      <strong className="text-cyan-700 dark:text-cyan-300">3️⃣ चरण 3 जांच:</strong> L-4 में अगला ऊंचा Cell?
                      <p className="ml-3 text-teal-700 dark:text-teal-300">अगला Cell ₹59,500 है → यहाँ निर्धारित करें</p>
                    </li>
                  </ul>
                </div>

                <div className="border-l-4 border-green-500 pl-3 bg-green-50/50 dark:bg-green-950/30 p-2 rounded">
                  <p className="font-semibold text-green-800 dark:text-green-200">✅ अंतिम परिणाम:</p>
                  <p className="text-sm text-green-800 dark:text-green-200 font-semibold">L-4 में ₹59,500 पर वेतन निर्धारित</p>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">स्रोत: <a href="/files/rules/macp-rules/20231006_12930.pdf" className="underline text-blue-600 dark:text-blue-400">Fifth Amendment - Rule 44(2)(iii) Illustration</a></p>
                </div>
              </div>
            </div>

            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 text-sm">Pay Level परिवर्तन के बाद वेतन समायोजन (Post Pay Level Changes):</h4>
            <p className="text-sm mb-2 text-slate-700 dark:text-slate-300">
              यदि MACP देने के <strong>बाद</strong> किसी पद का Pay Level बदल दिया जाए, तो:
            </p>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 mb-3 border border-green-200 dark:border-green-800">
              <ul className="space-y-2 ml-4 text-xs sm:text-sm">
                <li>
                  <strong>एकाकी पद (Isolated Posts):</strong> MACP Pay Level को <strong>नए पद के Pay Level</strong> के अनुसार समायोजित किया जाएगा, किंतु <strong>पिछला वेतन बनाए रखा जाएगा</strong> (Rule 24 के अनुसार)
                </li>
                <li className="ml-2 italic">उदाहरण: अगर L-4 में MACP मिला और बाद में पद L-5 हो गया, तो L-5 में जाएंगे पर वेतन समायोजन होगा</li>
                <li>
                  <strong>सेवा के शुरुआती पद का Pay Level बदलना:</strong> नए निर्दिष्ट Pay Level के अनुसार MACP समायोजित होगा <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">10.03.2025 Amendment</a>)</span>
                </li>
                <li>
                  <strong>पदोन्नति पद का Pay Level बदलना:</strong> MACP Pay Level को Rule 44(5) तालिका के अनुसार पुनः निर्धारित किया जाएगा
                </li>
              </ul>
            </div>

            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 mt-3 text-sm">जटिल परिस्थितियां (Pay Fixation Edge Cases):</h4>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-red-200 dark:border-red-800 mb-3">
              <ul className="space-y-2 ml-4 text-sm">
                <li>
                  <strong>❓ यदि MACP Level के maximum से अधिक वर्तमान salary है?</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">MACP बेकार हो जाता है। मौजूदा salary बनी रहती है। <strong>Rule 24 के अंतर्गत कभी वेतन में कमी नहीं होगी।</strong> ऐसे में MACP का कोई लाभ नहीं मिलता। <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 4</a>)</span></p>
                </li>
                <li>
                  <strong>❓ यदि MACP के बाद पदोन्नति मिल जाए?</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">पदोन्नति के Pay Level में वेतन <strong>फिर से तय करना होता है।</strong> MACP से प्राप्त salary, पदोन्नति के लिए निर्धारण का आधार बन जाती है। <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 7</a>)</span></p>
                </li>
                <li>
                  <strong>❓ अगर बहुत सारी बिना-पदोन्नति (प्रोरेशन) salary का long gap हो?</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">यदि कर्मचारी की salary बहुत पीछे है (पदोन्नति न मिलने के कारण), तो MACP में जाने पर एक ऊंचा Cell मिल सकता है, जो gap को कम करता है। <strong>यह MACP का प्रमुख लाभ है।</strong></p>
                </li>
                <li>
                  <strong>❓ क्या Mid-year (साल के बीच) में MACP मिल सकता है?</strong>
                  <p className="ml-2 mt-1 text-slate-700 dark:text-slate-300">हाँ, MACP किसी भी समय दिया जा सकता है, but 9/18/27 वर्ष की शर्त पूरी होनी चाहिए। <strong>Arrears पूर्वव्यापी (retrospectively) गणित होंगे।</strong> <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">26.03.2025 Clarification Q.3</a>)</span></p>
                </li>
              </ul>
            </div>

            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2 mt-3 text-sm">विशेष स्थितियां और परिदृश्य (Special Cases):</h4>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-cyan-200 dark:border-cyan-800">
              <ul className="space-y-3 ml-4 text-sm">
                <li>
                  <strong>1️⃣ समान समय पर पदोन्नति और MACP दोनों:</strong> 
                  <p className="ml-2 mt-1">पहले <strong>पदोन्नति Pay Level</strong> में वेतन निर्धारित होगा, फिर <strong>MACP Pay Level</strong> में। <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20231205_12985.pdf" className="underline text-blue-600 dark:text-blue-400">FAQ Q. 6</a>)</span></p>
                  <p className="ml-2 mt-1 italic text-slate-600 dark:text-slate-400">उदाहरण: 04.04.2023 को पदोन्नति (L-4 में) और MACP (L-5 में) दोनों देय हों, तो पहले L-4 में, फिर L-5 में वेतन निर्धारित होगा</p>
                </li>
                <li>
                  <strong>2️⃣ ACP लेने वाले को MACP में स्थानांतरण:</strong>
                  <p className="ml-2 mt-1"><strong>ACP के Pay Level</strong> से <strong>MACP के Pay Level</strong> में वेतन संचलन नियम 44(2)(iii) के अनुसार किया जाएगा</p>
                  <p className="ml-2 mt-1 italic text-slate-600 dark:text-slate-400">उदाहरण: ACP-1 में L-12 पर ₹78,000 पर थे, MACP-1 L-13 में है, तो L-13 में समान या ऊंचा Cell खोजा जाएगा</p>
                </li>
                <li>
                  <strong>3️⃣ पहले ही 3 उन्नयन ले चुके कर्मचारी:</strong>
                  <p className="ml-2 mt-1">MACP का <strong>नया Pay Level नहीं</strong> देंगे, पर <strong>वेतन पुनर्निर्धारण</strong> हो सकता है यदि MACP का नया Pay Level अधिक हो</p>
                  <p className="ml-2 mt-1 italic text-slate-600 dark:text-slate-400">उदाहरण: ACP-3 में L-18 पर हैं, MACP-3 L-19 होता, तो L-19 में नहीं जाएंगे पर L-18 का वेतन बदल सकता है</p>
                </li>
                <li>
                  <strong>4️⃣ 04.04.2023 से पहले की सेवानिवृत्ति:</strong>
                  <p className="ml-2 mt-1">यदि कोई अधिकारी 04.04.2023 से <strong>पहले</strong> सेवानिवृत्त हो गया, तो <strong>MACP का कोई लाभ नहीं</strong> मिलेगा (न तो नई पेंशन, न ही कोई पिछली गणना)</p>
                </li>
                <li>
                  <strong>5️⃣ APAR उपलब्ध नहीं होने की स्थिति:</strong>
                  <p className="ml-2 mt-1">यदि वांछित 9 वर्ष का APAR नहीं है, तो <strong>आगामी वर्षों के APAR</strong> के आधार पर देयता तारीख आगे बढ़ाई जाएगी <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20260325_14885.pdf" className="underline text-blue-600 dark:text-blue-400">विस्तृत स्पष्टता</a>)</span></p>
                </li>
              </ul>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 mt-3 p-2 bg-slate-50 dark:bg-slate-900/50 rounded border border-slate-200 dark:border-slate-700">
              <strong>नोट:</strong> सभी वेतन निर्धारण <strong>Pay Matrix</strong> के अनुसार किया जाता है। Cell मान Pay Matrix में निर्दिष्ट होते हैं। वेतन निर्धारण के बाद <strong>भत्ते</strong> (DA, HRA, आदि) अलग से प्रभावी किए जाते हैं।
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
            <p className="mt-3 text-sm">
              <strong>एक सेवा से दूसरे में पदोन्नत होने पर (Inter-cadre Promotion):</strong> <span className="text-sm text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">10.03.2025 संशोधन</a>)</span>
            </p>
            <ul className="space-y-2 ml-4 text-xs sm:text-sm">
              <li>• <strong>सेवा गणना:</strong> पहली नियुक्ति (अधीनस्थ सेवा) से शुरू होगी, राज्य सेवा में आने के बाद से नहीं</li>
              <li>• <strong>कुल तीन उन्नयन:</strong> इसमें अधीनस्थ सेवा में मिली पदोन्नति + राज्य सेवा में मिली पदोन्नति दोनों शामिल होंगी</li>
              <li>• <strong>MACP की तारीख:</strong> पहली नियुक्ति से 9 वर्ष, 18 वर्ष, और 27 वर्ष पूरे होने पर, चाहे कर्मचारी किस भी सेवा में हों</li>
              <li>• <strong>MACP का Pay Level:</strong> प्रत्येक स्तर पर, उस समय कर्मचारी जिस सेवा में है उसी की पदोन्नति पद का Pay Level दिया जाएगा <span className="text-xs text-slate-600 dark:text-slate-400">(<a href="/files/rules/macp-rules/20250310_14342.pdf" className="underline text-blue-600 dark:text-blue-400">Rule 44(3)(iv)-(v)</a>)</span></li>
              <li>• <strong>Pay Level तीन स्तर का नियम:</strong> यदि पदोन्नति के Post का Pay Level वर्तमान से 3 से अधिक ऊंचा हो तो MACP अगले 3rd Pay Level पर दिया जाएगा</li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-bold text-cyan-800 dark:text-cyan-300 mb-3">महत्वपूर्ण तिथियां और कार्यप्रवाह</h3>
            <div className="bg-white/70 dark:bg-slate-800/50 rounded-lg p-3 border border-cyan-200 dark:border-cyan-800 mb-3">
              <ul className="space-y-2 text-xs sm:text-sm">
                <li><strong>लागू होने की तारीख:</strong> 01 अप्रैल 2023</li>
                <li><strong>सर्वप्रथम MACP की गणना:</strong> 01 अप्रैल 2023 को पहले वर्ष की सेवा गिनी जाएगी</li>
                <li><strong>विकल्प देने की अवधि:</strong> 06 अक्टूबर 2023 से 05 जनवरी 2024 (3 महीने)</li>
                <li><strong>नियुक्ति प्राधिकारी:</strong> विभागाध्यक्ष MACP स्वीकृति के लिए सक्षम होंगे</li>
                <li><strong>वेतन निर्धारण:</strong> नियुक्ति प्राधिकारी की स्वीकृति के बाद कार्यालयाध्यक्ष द्वारा किया जाएगा</li>
              </ul>
            </div>

            <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3 border border-purple-200 dark:border-purple-800">
              <p className="text-xs sm:text-sm text-purple-900 dark:text-purple-200"><strong>📌 APAR (Annual Performance Appraisal Rating) की आवश्यकता (25.03.2026 स्पष्टता):</strong></p>
              <ul className="text-xs text-purple-800 dark:text-purple-300 mt-2 space-y-1 ml-3">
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

          <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 border border-blue-200 dark:border-blue-800">
            <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-2 text-sm">⚠️ Re-fixation के समय महत्वपूर्ण नियम</h4>
            <ul className="space-y-2 text-sm text-blue-900 dark:text-blue-200">
              <li>
                <strong>1. वेतन में कमी PROHIBITED:</strong> MACP के कारण कर्मचारी का वेतन कभी कम नहीं हो सकता। यदि नया Pay Level का न्यूनतम वेतन वर्तमान से कम हो, तो <strong>पिछला वेतन ही बनाए रखा जाएगा</strong> <span className="text-sm text-blue-800 dark:text-blue-300">(Rule 24)</span>
              </li>
              <li>
                <strong>2. सेवा गणना की तारीख:</strong> MACP के लिए सेवा की गणना <strong>नियमित नियुक्ति की तारीख से</strong> शुरू होती है, संभाव्य अवधि (probation) के बाद से नहीं <span className="text-xs text-blue-800 dark:text-blue-300">(Rule 44(4))</span>
              </li>
              <li>
                <strong>3. समय समय की जांच:</strong> छुट्टियों की अवधि (Extraordinary Leave) सहित सभी अवधियां गिनी जाती हैं, <strong>केवल विस्तारित Probation को छोड़कर</strong> <span className="text-xs text-blue-800 dark:text-blue-300">(Rule 44(4))</span>
              </li>
              <li>
                <strong>4. Pay Level 3-स्तर का नियम:</strong> यदि पदोन्नति पद का Pay Level वर्तमान से 3 से अधिक ऊंचा हो, तो MACP <strong>अगले 3rd Pay Level पर दिया जाएगा</strong>, न कि पदोन्नति के Pay Level पर <span className="text-xs text-blue-800 dark:text-blue-300">(Rule 44(3)(iii)-(iv))</span>
              </li>
              <li>
                <strong>5. Simultaneous Promotion + MACP:</strong> यदि एक ही तारीख को पदोन्नति और MACP दोनों मिलें, तो पहले <strong>पदोन्नति का Pay Level</strong> स्वीकार करें, फिर उस पर MACP के लिए 3-step decision लागू करें <span className="text-xs text-blue-800 dark:text-blue-300">(FAQ Q.6-7)</span>
              </li>
              <li>
                <strong>6. पूर्व लाभ धारकों के लिए Re-fixation:</strong> यदि कर्मचारी पहले ही 04.04.2023 से पहले ACP/Selection लाभ प्राप्त कर चुका है, तो <strong>केवल Pay Level पुनः निर्धारित होगा</strong>, नया MACP अतिरिक्त लाभ नहीं दिया जाएगा - यह केवल Pay re-fixation है <span className="text-xs text-blue-800 dark:text-blue-300">(Amendment 14479)</span>
              </li>
              <li>
                <strong>7. Service Counting में Deputation को छोड़ें:</strong> Deputation की अवधि सेवा में <strong>गिनी नहीं जाती</strong>, भले ही वेतन खर्च मूल विभाग से आता हो <span className="text-xs text-blue-800 dark:text-blue-300">(Rule 44(4))</span>
              </li>
            </ul>
          </div>

          <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 border border-blue-200 dark:border-blue-800 mt-4">
            <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-2 text-sm">महत्वपूर्ण सूचनाएं</h4>
            <ul className="space-y-1 text-sm text-blue-900 dark:text-blue-200">
              <li>• सभी निर्णय और वेतन संशोधन <strong>संबंधित विभाग के मास्टर रोल</strong> में दर्ज किए जाएंगे</li>
              <li>• MACP का लाभ <strong>निरंतर होगा</strong> - कर्मचारी को सेवानिवृत्ति तक मिलता रहेगा</li>
              <li>• यदि किसी की <strong>एक ही तारीख को पदोन्नति और MACP दोनों</strong> देय हों, तो पहले पदोन्नति फिर MACP का Pay Level निर्धारित होगा</li>
              <li>• सभी संदेह के लिए <strong>मूल PDF आदेश</strong> देखें और अपने विभाग के HR से परामर्श लें</li>
            </ul>
          </div>

        </div>
      </section>

      
      <section className="mb-6 rounded-xl border border-violet-200 dark:border-violet-900 bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-950/40 dark:to-slate-900 p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-violet-900 dark:text-violet-200">
            All MACP Orders by Year
          </h3>
          <span className="text-xs sm:text-sm max-[1024px]:landscape:text-xs font-medium px-2 py-1 rounded-md border border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-300 w-fit">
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
                      <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {item.title}
                      </p>
                      <div className={`rounded-md border px-2.5 py-1.5 text-xs sm:text-sm max-[1024px]:landscape:text-xs ${theme.info}`}>
                        <strong>मुख्य बिंदु:</strong> {item.summary}
                      </div>
                      <div className="text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-600 dark:text-slate-300 space-y-1 mt-1">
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