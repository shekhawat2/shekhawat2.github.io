import Link from "next/link";
import { getArticleSections } from "@/lib/mdx";

type LibraryItem = { slug: string; title: string; titleHindi?: string; href?: string };
type LibrarySectionProps = {
  number: string;
  title: string;
  hindi: string;
  note: string;
  tone: string;
  items: LibraryItem[];
};

function LibrarySection({ number, title, hindi, note, tone, items }: LibrarySectionProps) {
  return (
    <section className={`library-category ${tone}`} aria-labelledby={`library-${number}`}>
      <header className="library-category-heading">
        <span className="library-category-index" aria-hidden="true">{number}</span>
        <div className="min-w-0">
          <span className="library-category-kicker">{note}</span>
          <h2 id={`library-${number}`}>{title}</h2>
        </div>
        <span className="library-category-hindi">{hindi}</span>
        <span className="library-category-count">{String(items.length).padStart(2, "0")}</span>
      </header>
      <ul className="library-link-grid">
        {items.map((item, index) => (
          <li key={item.slug}>
            <Link className="library-link-card" href={item.href ?? `/articles/${item.slug}`}>
              <span className="library-link-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="library-link-title">
                <span>{item.title}</span>
                {item.titleHindi ? <small>{item.titleHindi}</small> : null}
              </span>
              <span className="library-link-arrow" aria-hidden="true">↗</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function MdxIndexPage() {
  const { rules, tools, payFixation, rates, sas } = getArticleSections();
  const visiblePayFixation = payFixation.filter((article) => article.slug !== "pay-fixation-increment-calculator");
  const sections: LibrarySectionProps[] = [
    { number: "01", title: "Rules & regulations", hindi: "नियम", note: "REFERENCE", tone: "library-rules", items: rules },
    { number: "02", title: "Practical tools", hindi: "उपकरण", note: "CALCULATORS & FORMS", tone: "library-tools", items: [...tools, { slug: "junior-accountant-confirmation", title: "Junior Accountant Confirmation Form", titleHindi: "कनिष्ठ लेखाकार स्थायीकरण प्रपत्र" }] },
    { number: "03", title: "Rates & orders", hindi: "दरें", note: "CURRENT REFERENCE", tone: "library-rates", items: rates },
    { number: "04", title: "Pay fixation", hindi: "वेतन निर्धारण", note: "CALCULATORS", tone: "library-fixation", items: visiblePayFixation },
    { number: "05", title: "Service records", hindi: "सेवा अभिलेख", note: "RSACS DIRECTORY", tone: "library-records", items: sas },
    { number: "06", title: "Guidelines", hindi: "दिशानिर्देश", note: "SCHOOL EDUCATION", tone: "library-guidelines", items: [{ slug: "guidelines", href: "/guidelines", title: "Samagra Shiksha Guidelines 2025–26", titleHindi: "समग्र शिक्षा दिशानिर्देश" }] },
  ];

  return (
    <main className="article-index-page">
      <header className="resource-page-heading article-index-heading">
        <span className="eyebrow">RAJNIYAM · REFERENCE · TOOLS</span>
        <h1>The working <em>library.</em></h1>
        <p>Clear paths to Rajasthan service rules, working calculators, rates and records.</p>
      </header>
      <div className="article-library-grid">
        {sections.map((section) => <LibrarySection key={section.number} {...section} />)}
      </div>
    </main>
  );
}
