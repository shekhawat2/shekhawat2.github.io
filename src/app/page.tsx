// Use plain <img> for the large SVG to avoid Next/Image layout swapping
// which can cause a size flicker on load for large SVGs.
import Link from "next/link";
import Image from "next/image";
import { getArticleSections } from "@/lib/mdx";

export default function Home() {
  const { rules, tools, payFixation, rates, sas } = getArticleSections();
  const hiddenPayFixationSlug = "pay-fixation-increment-calculator";
  const visiblePayFixation = payFixation.filter((article) => article.slug !== hiddenPayFixationSlug);

  return (
    <div className="flex flex-col items-center px-2 pt-2">
      <main className="flex w-full max-w-7xl flex-col items-center">
        {/* Birthday banner removed from homepage */}
        <Image
          src="/anand.svg"
          alt="Anand logo"
          width={2400}
          height={700}
          priority
          unoptimized
          className="dark:invert w-full max-w-[900px] h-auto"
          style={{ width: "100%", height: "auto" }}
        />
        
        <div className="w-full">
          {/* Featured Box containing all sections */}
          <div className="bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 rounded-lg shadow-lg border border-slate-300 dark:border-slate-600 overflow-hidden">
            <h1 className="px-4 py-4 text-center text-2xl font-bold text-slate-800 dark:text-slate-100 sm:px-6 sm:py-6 sm:text-3xl max-[1024px]:landscape:text-2xl">Featured</h1>
            
            <div className="space-y-4 px-4 pb-4 sm:space-y-6 sm:px-6 sm:pb-6">
              {/* Rules Section */}
              <section className="bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-900 dark:to-blue-800 rounded-lg shadow-lg border border-blue-200 dark:border-blue-700 overflow-hidden">
                <h2 className="mb-0 bg-blue-200 px-4 py-3 text-xl font-bold text-blue-900 dark:bg-blue-950 dark:text-blue-100 sm:px-6 sm:py-4 sm:text-2xl max-[1024px]:landscape:text-xl">Rules (नियम)</h2>
                <ul className="grid max-w-none grid-cols-1 gap-x-8 gap-y-0 px-4 py-3 text-left sm:grid-cols-2 sm:px-6 sm:py-4">
                  {rules.map((article, index) => (
                    <li key={article.slug} className="text-lg mb-2 flex gap-2 items-start">
                      <span className="text-blue-400 dark:text-blue-300 w-6 text-right flex-shrink-0">{index + 1}.</span>
                      <Link
                        href={`/articles/${article.slug}`}
                        className="inline-block rounded-sm px-0.5 font-semibold text-blue-700 dark:text-blue-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60"
                      >
                        {article.title}{'titleHindi' in article && article.titleHindi ? ` (${article.titleHindi})` : ''}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Guidelines Section */}
              <section className="bg-gradient-to-br from-teal-50 to-teal-100 dark:from-teal-900 dark:to-teal-800 rounded-lg shadow-lg border border-teal-200 dark:border-teal-700 overflow-hidden">
                <h2 className="mb-0 bg-teal-200 px-4 py-3 text-xl font-bold text-teal-900 dark:bg-teal-950 dark:text-teal-100 sm:px-6 sm:py-4 sm:text-2xl max-[1024px]:landscape:text-xl">Guidelines (दिशानिर्देश)</h2>
                <ul className="grid max-w-none grid-cols-1 gap-x-8 gap-y-0 px-4 py-3 text-left sm:grid-cols-2 sm:px-6 sm:py-4">
                  <li className="text-lg mb-2 flex gap-2 items-start">
                    <span className="text-teal-500 dark:text-teal-300 w-6 text-right flex-shrink-0">1.</span>
                    <Link
                      href="/guidelines"
                      className="inline-block rounded-sm px-0.5 font-semibold text-teal-700 dark:text-teal-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/60"
                    >
                      Samagra Shiksha Guidelines (समग्र शिक्षा दिशानिर्देश)
                    </Link>
                  </li>
                </ul>
              </section>

              {/* Tools Section */}
              <section className="bg-gradient-to-br from-emerald-50 to-emerald-100 dark:from-emerald-900 dark:to-emerald-800 rounded-lg shadow-lg border border-emerald-200 dark:border-emerald-700 overflow-hidden">
                <h2 className="mb-0 bg-emerald-200 px-4 py-3 text-xl font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100 sm:px-6 sm:py-4 sm:text-2xl max-[1024px]:landscape:text-xl">Tools (उपकरण)</h2>
                <ul className="grid max-w-none grid-cols-1 gap-x-8 gap-y-0 px-4 py-3 text-left sm:grid-cols-2 sm:px-6 sm:py-4">
                  {tools.map((article, index) => (
                    <li key={article.slug} className="text-lg mb-2 flex gap-2 items-start">
                      <span className="text-emerald-400 dark:text-emerald-300 w-6 text-right flex-shrink-0">{index + 1}.</span>
                      <Link
                        href={`/articles/${article.slug}`}
                        className="inline-block rounded-sm px-0.5 font-semibold text-emerald-700 dark:text-emerald-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                      >
                        {article.title}{'titleHindi' in article && article.titleHindi ? ` (${article.titleHindi})` : ''}
                      </Link>
                    </li>
                  ))}
                  <li className="text-lg mb-2 flex gap-2 items-start">
                    <span className="text-emerald-400 dark:text-emerald-300 w-6 text-right flex-shrink-0">{tools.length + 1}.</span>
                    <Link
                      href="/qr-code"
                      className="inline-block rounded-sm px-0.5 font-semibold text-emerald-700 dark:text-emerald-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                    >
                      QR Code Generator
                    </Link>
                  </li>
                </ul>
              </section>

              {/* Rates Section */}
              <section className="bg-gradient-to-br from-sky-50 to-cyan-100 dark:from-sky-900 dark:to-cyan-900 rounded-lg shadow-lg border border-sky-200 dark:border-sky-700 overflow-hidden">
                <h2 className="mb-0 bg-sky-200 px-4 py-3 text-xl font-bold text-sky-900 dark:bg-sky-950 dark:text-sky-100 sm:px-6 sm:py-4 sm:text-2xl max-[1024px]:landscape:text-xl">Rates (दरें)</h2>
                <ul className="grid max-w-none grid-cols-1 gap-x-8 gap-y-0 px-4 py-3 text-left sm:grid-cols-2 sm:px-6 sm:py-4">
                  {rates.map((article, index) => (
                    <li key={article.slug} className="text-lg mb-2 flex gap-2 items-start">
                      <span className="text-sky-400 dark:text-sky-300 w-6 text-right flex-shrink-0">{index + 1}.</span>
                      <Link
                        href={`/articles/${article.slug}`}
                        className="inline-block rounded-sm px-0.5 font-semibold text-sky-700 dark:text-sky-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
                      >
                        {article.title}{'titleHindi' in article && article.titleHindi ? ` (${article.titleHindi})` : ''}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Pay Fixation Calculators Section */}
              <section className="bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-900 dark:to-purple-800 rounded-lg shadow-lg border border-purple-200 dark:border-purple-700 overflow-hidden">
                <h2 className="mb-0 bg-purple-200 px-4 py-3 text-xl font-bold text-purple-900 dark:bg-purple-950 dark:text-purple-100 sm:px-6 sm:py-4 sm:text-2xl max-[1024px]:landscape:text-xl">Pay Fixation Calculators (वेतन निर्धारण कैलकुलेटर)</h2>
                <ul className="grid max-w-none grid-cols-1 gap-x-8 gap-y-0 px-4 py-3 text-left sm:grid-cols-2 sm:px-6 sm:py-4">
                  {visiblePayFixation.map((article, index) => (
                    <li key={article.slug} className="text-lg mb-2 flex gap-2 items-start">
                      <span className="text-purple-400 dark:text-purple-300 w-6 text-right flex-shrink-0">{index + 1}.</span>
                      <Link
                        href={`/articles/${article.slug}`}
                        className="inline-block rounded-sm px-0.5 font-semibold text-purple-700 dark:text-purple-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/60"
                      >
                        {article.title}{'titleHindi' in article && article.titleHindi ? ` (${article.titleHindi})` : ''}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              {/* SAS Section */}
              <section className="bg-gradient-to-br from-amber-50 to-amber-100 dark:from-amber-900 dark:to-amber-800 rounded-lg shadow-lg border border-amber-200 dark:border-amber-700 overflow-hidden">
                <h2 className="mb-0 bg-amber-200 px-4 py-3 text-xl font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-100 sm:px-6 sm:py-4 sm:text-2xl max-[1024px]:landscape:text-xl">RSACS Cadre List (आरएसएसीएस कैडर सूची)</h2>
                <ul className="grid max-w-none grid-cols-1 gap-x-8 gap-y-0 px-4 py-3 text-left sm:grid-cols-2 sm:px-6 sm:py-4">
                  {sas.map((article, index) => (
                    <li key={article.slug} className="text-lg mb-2 flex gap-2 items-start">
                      <span className="text-amber-500 dark:text-amber-300 w-6 text-right flex-shrink-0">{index + 1}.</span>
                      <Link
                        href={`/articles/${article.slug}`}
                        className="inline-block rounded-sm px-0.5 font-semibold text-amber-700 dark:text-amber-200 underline-offset-4 transition hover:underline hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
                      >
                        {article.title}{'titleHindi' in article && article.titleHindi ? ` (${article.titleHindi})` : ''}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
