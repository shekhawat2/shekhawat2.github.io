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
    title: "Rule 8A में जन्मतिथि निर्धारण प्रावधान का संशोधन",
    detail:
      "Finance Department आदेश दिनांक 28-09-2017 से Rule 8A(2)(b)(iii) प्रतिस्थापित हुआ और कम शैक्षणिक योग्यता वाले पदों में जन्मतिथि निर्धारण के प्रमाणों (school certificate / competent authority certificate) को स्पष्ट किया गया।",
    source: "/files/rules/rajasthan-service-rules/20170928_F-RULES-6988-28092017.pdf",
    href: "/files/rules/rajasthan-service-rules/20170928_F-RULES-6988-28092017.pdf",
    year: 2017,
  },
  {
    title: "Medical service cadre हेतु Rule 8 proviso का प्रतिस्थापन",
    detail:
      "आदेश दिनांक 03-07-2014 से Rule 8 के नीचे जोड़ा गया proviso प्रतिस्थापित कर Medical Officer, Senior Demonstrator और Assistant Professor (Medical Service Collegiate Branch) के लिए probation training अवधि एक वर्ष की गई।",
    source: "/files/rules/rajasthan-service-rules/20140703_F1(2)2006-03-07-2014.pdf",
    href: "/files/rules/rajasthan-service-rules/20140703_F1(2)2006-03-07-2014.pdf",
    year: 2014,
  },
  {
    title: "Rule 7(10-A) के तहत ministerial posts को gazetted घोषित करना",
    detail:
      "आदेश दिनांक 13-09-2013 में Rule 7(10-A) के अंतर्गत कुछ ministerial cadre पदों को gazetted post घोषित किया गया, जिसका प्रभाव Chapter II की परिभाषा/वर्गीकरण से जुड़ता है।",
    source: "/files/rules/rajasthan-service-rules/20130913_F1(26)93-13.09.2013.pdf",
    href: "/files/rules/rajasthan-service-rules/20130913_F1(26)93-13.09.2013.pdf",
    year: 2013,
  },
  {
    title: "Medical Officers की probation training अवधि में संशोधन",
    detail:
      "आदेश दिनांक 26-12-2011 से Rule 8 के नीचे proviso जोड़कर Medical Officers के लिए probation training अवधि दो वर्ष से घटाकर एक वर्ष की गई।",
    source: "/files/rules/rajasthan-service-rules/20111226_F1(2)2006-26.12.2011.pdf",
    href: "/files/rules/rajasthan-service-rules/20111226_F1(2)2006-26.12.2011.pdf",
    year: 2011,
  },
  {
    title: "Rule 74 में authorised medical attendant की परिभाषा संशोधित",
    detail:
      "आदेश दिनांक 07-09-2010 से Rule 74 के Note 1 में authorised medical attendant की परिभाषा स्पष्ट की गई और संबंधित medical attendance framework का संदर्भ जोड़ा गया।",
    source: "/files/rules/rajasthan-service-rules/20100907_F1(5)2008-07.09.2010.pdf",
    href: "/files/rules/rajasthan-service-rules/20100907_F1(5)2008-07.09.2010.pdf",
    year: 2010,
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

export default function RajasthanServiceRulesChapter2Page() {
  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl sm:text-4xl max-[1024px]:landscape:text-3xl font-extrabold mb-2 text-blue-800 dark:text-blue-300">
        राजस्थान सेवा नियम - अध्याय 2
      </h1>
      <h2 className="text-xl sm:text-2xl max-[1024px]:landscape:text-xl font-bold mb-3 text-slate-700 dark:text-slate-200">
        Chapter II - Definitions
      </h2>
      <p className="mb-8 text-base sm:text-lg max-[1024px]:landscape:text-base leading-7">
        यह पेज RSR के अध्याय-II (Definitions) का नियम-आधारित सार प्रस्तुत करता है।
        Chapter II पूरे RSR की भाषा और व्याख्या का आधार बनता है, इसलिए यहां दिए गए
        शब्दार्थ अन्य अध्यायों पर भी सीधा प्रभाव डालते हैं।
      </p>

      <section className="mb-8 rounded-xl border border-cyan-200 dark:border-cyan-900 bg-gradient-to-br from-cyan-50 to-blue-50 dark:from-cyan-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-cyan-900 dark:text-cyan-200 mb-3">
          अध्याय 2 का मूल दायरा
        </h3>
        <ul className="space-y-2 text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7">
          <li>
            Chapter II की शुरुआत Rule 7 से होती है, जिसमें कहा गया है कि इस अध्याय में दी गई परिभाषाएं संदर्भानुसार पूरे नियमों में लागू होंगी।
          </li>
          <li>
            Rule 7 के अंतर्गत अनेक defined terms हैं, जैसे Age, Apprentice, Cadre, Competent Authority, Duty इत्यादि।
          </li>
          <li>
            यही definitions retirement age, leave status, duty treatment, authority competence और classification से जुड़े प्रशासनिक निर्णयों की नींव बनती हैं।
          </li>
          <li>
            Chapter II में दिए गए notes, instructions और Government decisions व्यावहारिक application (जैसे date of birth, duty treatment, optional/obligatory examination) को स्पष्ट करते हैं।
          </li>
        </ul>
      </section>

      <section className="mb-8 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50 to-lime-50 dark:from-emerald-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-emerald-900 dark:text-emerald-200 mb-3">
          Rule-wise व्याख्या (Chapter II)
        </h3>

        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
            <h4 className="text-base sm:text-lg max-[1024px]:landscape:text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Rule 7 - Definitions का आधार नियम
            </h4>
            <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7 text-slate-700 dark:text-slate-300">
              Rule 7 यह स्थापित करता है कि Chapter II की terms, जब तक संदर्भ विपरीत न हो,
              पूरे RSR में उसी अर्थ में पढ़ी जाएंगी। इसलिए service administration में किसी भी
              term का interpretation पहले Chapter II की definition से जांचा जाना चाहिए।
            </p>
          </div>

          <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4">
            <h4 className="text-base sm:text-lg max-[1024px]:landscape:text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
              प्रमुख परिभाषाएं: Age, Cadre, Competent Authority, Duty
            </h4>
            <ul className="space-y-2 text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7 text-slate-700 dark:text-slate-300">
              <li>
                <strong>Age:</strong> retirement/reversion/leave cessation की cutoff समझने के लिए मूल परिभाषा।
              </li>
              <li>
                <strong>Cadre:</strong> sanctioned strength को service unit के रूप में पढ़ने का आधार।
              </li>
              <li>
                <strong>Competent Authority:</strong> किस शक्ति का प्रयोग कौन करेगा, यह तय करने वाली केंद्रीय परिभाषा।
              </li>
              <li>
                <strong>Duty:</strong> probation, joining time, examination attendance, waiting period जैसे मामलों में pay/leave impact तय करती है।
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="mb-8 rounded-xl border border-violet-200 dark:border-violet-900 bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-950/40 dark:to-slate-900 p-4 sm:p-6">
        <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-violet-900 dark:text-violet-200 mb-3">
          अध्याय 2 से संबंधित संशोधन (वर्षवार)
        </h3>
        <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7 text-slate-700 dark:text-slate-300 mb-4">
          नीचे दी गई प्रविष्टियां उन आदेशों का year-wise चयन हैं जो Chapter II की definitions,
          Rule 7/8/8A family, classification या definition-driven interpretation पर प्रत्यक्ष प्रभाव डालते हैं।
        </p>

        <div className="space-y-5">
          {amendmentYears.map((year) => (
            <div key={year}>
              <h4 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-bold text-violet-900 dark:text-violet-200 mb-2">
                वर्ष {year}
              </h4>
              <ul className="space-y-3">
                {amendmentsByYear[year].map((item) => (
                  <li
                    key={`${year}-${item.title}`}
                    className="rounded-lg border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-slate-900/60 p-3 sm:p-4"
                  >
                    <h5 className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      {item.title}
                    </h5>
                    <p className="text-sm sm:text-base max-[1024px]:landscape:text-sm leading-7 text-slate-700 dark:text-slate-300 mb-2">
                      {item.detail}
                    </p>
                    <p className="text-xs sm:text-sm max-[1024px]:landscape:text-xs text-slate-600 dark:text-slate-400">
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
        <h3 className="text-lg sm:text-xl max-[1024px]:landscape:text-lg font-bold text-amber-900 dark:text-amber-200 mb-3">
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
          className="text-sm sm:text-base max-[1024px]:landscape:text-sm font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2"
        >
          Back to Rajasthan Service Rules
        </Link>
      </div>
    </article>
  );
}
