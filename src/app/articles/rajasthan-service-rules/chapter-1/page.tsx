import Link from "next/link";

type ChapterAmendment = {
  title: string;
  detail: string;
  source: string;
  href?: string;
  year: number;
};

const chapterRelatedAmendments = [
  {
    title: "नियम 2(iii) का प्रतिस्थापन",
    detail:
      "नियम 2 के संविदा-नियुक्ति संबंधी भाग को Finance Department Notification No. F.1(42)FD(Gr.-2)/89 दिनांक 15-02-1990 से प्रतिस्थापित किया गया, जिससे संविदा सेवा और नियमित नियुक्ति की स्थिति अधिक स्पष्ट हुई।",
    source: "RSR अध्याय-I के फुटनोट (मुख्य नियम-पुस्तक में उपलब्ध)",
    year: 1990,
  },
  {
    title: "वर्कमेन/औद्योगिक कार्मिक संबंधी अपवाद",
    detail:
      "नियम 2 के दूसरे प्रावधान में औद्योगिक कर्मचारियों और Factories Act, 1948 के तहत leave-with-wages व्यवस्था से संबंधित अपवाद Finance Department Circular/Notification No. F.1(84)FD(Rules)/71 दिनांक 17-01-1972 से जोड़े/स्पष्ट किए गए।",
    source: "RSR अध्याय-I के नोट/इंस्ट्रक्शन (मुख्य नियम-पुस्तक में उपलब्ध)",
    year: 1972,
  },
  {
    title: "2007 का वेब-अपलोड परिपत्र (सूचनात्मक)",
    detail:
      "Circular No. F.4(1)FD(Rules)/2001 दिनांक 14-09-2007 में 31-05-2007 तक संशोधित RSR पुस्तिका के FD वेबसाइट पर अपलोड की सूचना दी गई। यह अध्याय-I का substantive rule amendment नहीं है, बल्कि प्रकाशन/प्रसारण सूचना है।",
    source: "/files/rules/rajasthan-service-rules/20070914_F4(1)2001-19-14.09.07.pdf",
    href: "/files/rules/rajasthan-service-rules/20070914_F4(1)2001-19-14.09.07.pdf",
    year: 2007,
  },
] as const satisfies ReadonlyArray<ChapterAmendment>;

const amendmentsByYear = chapterRelatedAmendments.reduce<Record<string, ChapterAmendment[]>>(
  (acc, item) => {
    const key = String(item.year);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  },
  {}
);

const amendmentYears = Object.keys(amendmentsByYear).sort((a, b) => Number(b) - Number(a));

export default function RajasthanServiceRulesChapter1Page() {
  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl sm:text-4xl font-extrabold mb-2 text-blue-800 dark:text-blue-300">
        राजस्थान सेवा नियम - अध्याय 1
      </h1>
      <h2 className="text-xl sm:text-2xl font-bold mb-3 text-slate-700 dark:text-slate-200">
        Chapter I - Extent of Application
      </h2>
      <p className="mb-8 text-base sm:text-lg leading-7">
        यह पेज RSR के अध्याय-I (Extent of Application) का सरल, नियम-आधारित सार देता है।
        यहां मुख्य नियम, लागूता की सीमाएं, और अध्याय-I से संबंधित संशोधन/स्पष्टीकरण एक
        जगह दिए गए हैं।
      </p>

      <section className="mb-8 rounded-xl border border-sky-200 dark:border-sky-900 bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl font-bold text-sky-900 dark:text-sky-200 mb-3">
          अध्याय 1 - त्वरित सारांश
        </h3>
        <ul className="space-y-2 text-sm sm:text-base leading-7">
          <li>
            Chapter I पूरे RSR की लागूता का प्रवेश-द्वार है, क्योंकि Rule 1 और Rule 2 से ही यह तय होता है कि नियम किस पर लागू होंगे।
          </li>
          <li>
            Rule 1 नियमों की पहचान और प्रभावी तिथि (01-04-1951) तय करता है।
          </li>
          <li>
            Rule 2 में सामान्य लागूता के साथ-साथ deputation, High Court, RPSC, All India Services, work-charged और special-rule categories के अपवाद निर्धारित हैं।
          </li>
          <li>
            Chapter I में बाद के वर्षों में बड़े पैमाने पर नई policy-type amendments कम हैं; उपलब्ध परिवर्तन प्रायः rule-text footnotes, clarifications और applicability notes के रूप में हैं।
          </li>
        </ul>
      </section>

      <section className="mb-8 rounded-xl border border-cyan-200 dark:border-cyan-900 bg-gradient-to-br from-cyan-50 to-blue-50 dark:from-cyan-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl font-bold text-cyan-900 dark:text-cyan-200 mb-3">
          अध्याय 1 का मूल दायरा
        </h3>
        <ul className="space-y-2 text-sm sm:text-base leading-7">
          <li>
            अध्याय-I मुख्यतः दो आधारभूत नियमों पर केंद्रित है: Rule 1 (Short title and commencement) और Rule 2 (Extent of application)।
          </li>
          <li>
            Rule 1 बताता है कि इन नियमों का नाम Rajasthan Service Rules है और यह 01-04-1951 से प्रभावी माने गए हैं।
          </li>
          <li>
            Rule 2 यह निर्धारित करता है कि नियम किन कर्मचारियों/सेवाओं पर लागू होंगे और किन पर नहीं होंगे।
          </li>
          <li>
            Rule 2 के प्रावधानों में संविदा सेवा, एकीकृत सेवाएं, प्रतिनियुक्त अधिकारी, उच्च न्यायालय/आयोग, और विशेष श्रेणी के कर्मचारियों के लिए अलग-अलग अपवाद दिए गए हैं।
          </li>
        </ul>
      </section>

      <section className="mb-8 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50 to-lime-50 dark:from-emerald-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl font-bold text-emerald-900 dark:text-emerald-200 mb-3">
          Rule-wise व्याख्या (Chapter I)
        </h3>

        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
            <h4 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Rule 1 - Short title and commencement
            </h4>
            <p className="text-sm sm:text-base leading-7 text-slate-700 dark:text-slate-300">
              यह नियम स्पष्ट करता है कि नियमों का नाम Rajasthan Service Rules है और ये
              01-04-1951 से प्रभावी हैं। नोट में यह भी स्पष्ट है कि यदि कोई कर्मचारी उस
              तारीख को leave पर था, तो उस पर नियम उसकी वापसी की तारीख से लागू होंगे।
            </p>
          </div>

          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
            <h4 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Rule 2 - Extent of application
            </h4>
            <p className="text-sm sm:text-base leading-7 text-slate-700 dark:text-slate-300 mb-3">
              यह अध्याय का सबसे महत्वपूर्ण नियम है। इसमें बताया गया है कि किन नियुक्तियों पर
              RSR लागू होगा और किन श्रेणियों पर अपवाद लागू होंगे।
            </p>
            <ul className="space-y-2 text-sm sm:text-base leading-7 text-slate-700 dark:text-slate-300">
              <li>
                राज्य प्रशासनिक नियंत्रण के अंतर्गत नियुक्त अधिकांश पदों/सेवाओं पर RSR लागू है।
              </li>
              <li>
                Integrated services से जुड़े कुछ कर्मचारियों को, निर्धारित अवधि में, पूर्व नियमों के
                अनुसार retirement option का अधिकार दिया गया था।
              </li>
              <li>
                Deputation officers, High Court judges/staff, RPSC members, All India Services
                (जहां Union rules लागू हों), contingencies-paid और work-charged categories जैसे
                मामलों में स्पष्ट अपवाद दिए गए हैं।
              </li>
              <li>
                कुछ categories के लिए specific service rules होने पर RSR केवल सीमित extent तक लागू होता है।
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="mb-8 rounded-xl border border-violet-200 dark:border-violet-900 bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl font-bold text-violet-900 dark:text-violet-200 mb-3">
          अध्याय 1 से संबंधित संशोधन/स्पष्टीकरण
        </h3>
        <p className="text-sm sm:text-base leading-7 text-slate-700 dark:text-slate-300 mb-4">
          उपलब्ध संशोधन फाइलों की समीक्षा के आधार पर Chapter I में सीधे Rule 1-2 को बदलने वाले
          बहुत सीमित और पुराने (in-rule footnote) संशोधन मिलते हैं। बाद के अधिकांश आदेश Chapter II+
          और अन्य अध्यायों (leave, deputation, HoD powers, pay, आदि) से संबंधित हैं।
        </p>

        <div className="space-y-5">
          {amendmentYears.map((year) => (
            <div key={year}>
              <h4 className="text-sm sm:text-base font-bold text-violet-900 dark:text-violet-200 mb-2">
                वर्ष {year}
              </h4>
              <ul className="space-y-3">
                {amendmentsByYear[year].map((item) => (
                  <li
                    key={`${year}-${item.title}`}
                    className="rounded-lg border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4"
                  >
                    <h5 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      {item.title}
                    </h5>
                    <p className="text-sm sm:text-base leading-7 text-slate-700 dark:text-slate-300 mb-2">
                      {item.detail}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      <strong>स्रोत:</strong>{" "}
                      {item.href ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-violet-300 underline-offset-2 hover:text-violet-700 dark:hover:text-violet-300"
                        >
                          {item.source}
                        </a>
                      ) : (
                        item.source
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-8 rounded-xl border border-amber-200 dark:border-amber-900 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl font-bold text-amber-900 dark:text-amber-200 mb-3">
          मूल PDF संदर्भ
        </h3>
        <div className="flex flex-wrap gap-3">
          <a
            href="/files/rules/rajasthan-service-rules/20070531_rsrrules.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 text-white bg-amber-600 hover:bg-amber-700 rounded-md text-sm whitespace-nowrap"
          >
            View Main RSR PDF
          </a>
          <a
            href="/files/rules/rajasthan-service-rules/20070531_rsrrules.pdf"
            download
            className="px-3 py-1.5 border border-amber-600 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/40 rounded-md text-sm whitespace-nowrap"
          >
            Download Main RSR PDF
          </a>
        </div>
      </section>

      <div className="mt-2">
        <Link
          href="/articles/rajasthan-service-rules"
          className="text-sm sm:text-base font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2"
        >
          Back to Rajasthan Service Rules
        </Link>
      </div>
    </article>
  );
}
