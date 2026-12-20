import Link from "next/link";
import Image from "next/image";
import { getArticleSections } from "@/lib/mdx";

export default function Home() {
  const { rules, tools, payFixation, rates, sas } = getArticleSections();
  const sections = [
    { title: "Rules", hindi: "नियम", items: rules, tone: "indigo" },
    { title: "Guidelines", hindi: "दिशानिर्देश", items: [{ slug: "guidelines", title: "Samagra Shiksha Guidelines (समग्र शिक्षा दिशानिर्देश)" }], tone: "jade" },
    { title: "Tools", hindi: "उपकरण", items: [...tools, { slug: "qr-code", title: "QR Code Generator" }], tone: "copper" },
    { title: "Rates", hindi: "दरें", items: rates, tone: "blue" },
    { title: "Pay fixation", hindi: "वेतन निर्धारण", items: payFixation.filter((article) => article.slug !== "pay-fixation-increment-calculator"), tone: "plum" },
    { title: "RSACS cadre list", hindi: "आरएसएसीएस कैडर सूची", items: sas, tone: "gold" },
  ];

  return (
    <main className="home-page">
      <section className="home-hero" aria-label="RajNiyam Rajasthan accounts reference">
        <div className="hero-copy">
          <span className="eyebrow"><span className="status-dot" /> A considered reference for Rajasthan accounts</span>
          <h1>Rajasthan accounts,<br /><em>made clearer.</em></h1>
          <p>Trusted rules, current references and practical tools for the work behind the numbers.</p>
          <div className="hero-links"><Link href="/articles" className="primary-link">Explore the library <span aria-hidden="true">↗</span></Link><Link href="/about" className="quiet-link">About this project <span aria-hidden="true">→</span></Link></div>
        </div>
        <div className="hero-mark"><Image src="/anand.svg" alt="Anand Singh Shekhawat" width={2400} height={700} priority unoptimized /></div>
        <div className="hero-index" aria-hidden="true"><span>REFERENCE / TOOLS</span><span>RAJASTHAN · EST. 2024</span></div>
      </section>

      <section className="library-section" aria-labelledby="library-title">
        <div className="section-heading"><div><span className="eyebrow">THE WORKING LIBRARY</span><h2 id="library-title">Find what you need.</h2></div><p>Browse trusted references and practical tools, organized around the work you do.</p></div>
        <div className="library-grid">
          {sections.map((section, index) => (
            <section className={`library-group tone-${section.tone}`} key={section.title}>
              <div className="group-heading"><span className="group-number">0{index + 1}</span><h3>{section.title}<small>{section.hindi}</small></h3><span className="group-count">{String(section.items.length).padStart(2, "0")}</span></div>
              <ul>{section.items.map((item, itemIndex) => (
                <li key={item.slug}><Link href={section.title === "Guidelines" ? "/guidelines" : `/articles/${item.slug}`}><span className="item-index">{String(itemIndex + 1).padStart(2, "0")}</span><span>{item.title}{"titleHindi" in item && item.titleHindi ? ` (${item.titleHindi})` : ""}</span><span className="item-arrow" aria-hidden="true">↗</span></Link></li>
              ))}</ul>
            </section>
          ))}
        </div>
      </section>
    </main>
  );
}
