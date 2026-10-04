import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { cache } from 'react';

type ArticleItem = ReturnType<typeof getAllArticles>[number];

export type ArticleSections = {
  rules: ArticleItem[];
  tools: ArticleItem[];
  payFixation: ArticleItem[];
  rates: ArticleItem[];
  sas: ArticleItem[];
};

const MDX_DIR = path.join(process.cwd(), 'src/app/articles');

// Articles manifest with metadata for ordering and visibility
const ARTICLES_MANIFEST = [
  {
    slug: 'rajasthan-travel-allowance-rules',
    title: 'Rajasthan Travel Allowance Rules, 1971',
    titleHindi: 'राजस्थान यात्रा भत्ता नियम, 1971',
    order: 1,
    hidden: false,
    showOnHomepage: true,
    type: 'mdx',
  },
  {
    slug: 'rajasthan-joining-time-rules',
    title: 'Rajasthan Civil Services (Joining Time) Rules, 1981',
    titleHindi: 'राजस्थान सिविल सेवा (कार्यग्रहण काल) नियम, 1981',
    order: 2,
    hidden: false,
    showOnHomepage: true,
    type: 'mdx',
  },
  {
    slug: 'pension-rules',
    title: 'Rajasthan Civil Services (Pension) Rules, 1996',
    titleHindi: 'राजस्थान सिविल सेवा (पेंशन) नियम, 1996',
    order: 3,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'rajasthan-service-rules',
    title: 'Rajasthan Service Rules',
    titleHindi: 'राजस्थान सेवा नियम',
    order: 4,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'macp-rules',
    title: 'MACP Rules',
    titleHindi: 'एमएसीपी नियम',
    order: 4.5,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'service-length-calculator',
    title: 'Service Length Calculator',
    titleHindi: 'सेवा अवधि कैलकुलेटर',
    order: 5,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'gratuity-and-pension-calculator',
    title: 'Gratuity and Pension Calculator',
    titleHindi: 'उपदान एवं पेंशन कैलकुलेटर',
    order: 6,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'sas-list',
    title: 'RSACS Cadre List (AAO-I, AAO-II, JRA)',
    titleHindi: 'आरएसएसीएस कैडर सूची (एएओ-1, एएओ-2, जेआरए)',
    order: 7,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'post-sanctioned',
    title: 'Post Sanctioned Cadre List (Sanctioned vs Posted)',
    titleHindi: 'पोस्ट स्वीकृत कैडर सूची (स्वीकृत बनाम पदस्थ)',
    order: 7.1,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'pay-commission-1989-calculator',
    title: '1989 Pay Commission Calculator',
    titleHindi: '1989 वेतन आयोग कैलकुलेटर',
    order: 8,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'fifth-pay-commission-calculator',
    title: 'Fifth Pay Commission Calculator',
    titleHindi: 'पाँचवाँ वेतन आयोग कैलकुलेटर',
    order: 9,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'sixth-pay-commission-calculator',
    title: 'Sixth Pay Commission Calculator',
    titleHindi: 'छठा वेतन आयोग कैलकुलेटर',
    order: 10,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'probation-fixed-pay-calculator',
    title: 'Probation Fixed Pay Calculator',
    titleHindi: 'परिवीक्षा नियत वेतन कैलकुलेटर',
    order: 7.5,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'sixth-pay-increment-projector',
    title: 'Sixth Pay Commission 3% Increment Calculator',
    titleHindi: 'छठा वेतन आयोग 3% वेतनवृद्धि कैलकुलेटर',
    order: 10.6,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'seventh-pay-commission-calculator',
    title: 'Seventh Pay Commission Calculator',
    titleHindi: 'सातवाँ वेतन आयोग कैलकुलेटर',
    order: 11,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'da-rates',
    title: 'DA Rates',
    titleHindi: 'डीए दरें',
    order: 11.5,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'da-arrear-sheet',
    title: 'DA Arrear Difference Sheet',
    titleHindi: 'डीए एरियर अंतर विवरण',
    order: 11.6,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'salary-arrear-sheet',
    title: 'Salary Arrear Sheet',
    titleHindi: 'वेतन एरियर विवरण',
    order: 11.7,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'pay-fixation-increment-calculator',
    title: 'Automatic Pay Fixation and Increment Calculator',
    titleHindi: 'स्वचालित वेतन निर्धारण एवं वेतनवृद्धि कैलकुलेटर',
    order: 12,
    hidden: false,
    showOnHomepage: true,
    type: 'page',
  },
  {
    slug: 'rajasthan-finance-rules',
    title: 'Finance Rules',
    order: 100,
    hidden: true,
    showOnHomepage: false,
    type: 'mdx',
  },
  {
    slug: 'rsas-rajasthan-accounts-service',
    title: 'RSAS',
    order: 101,
    hidden: true,
    showOnHomepage: false,
    type: 'mdx',
  },
  {
    slug: 'treasury-admin-report-2025-26',
    title: 'Treasury Admin Report',
    order: 102,
    hidden: true,
    showOnHomepage: false,
    type: 'mdx',
  },
];

const readMdxTitle = cache((slug: string, fallbackTitle: string) => {
  const filePath = path.join(MDX_DIR, `${slug}.mdx`);

  if (!fs.existsSync(filePath)) {
    return fallbackTitle;
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const { data } = matter(fileContent);
  return (data.title as string | undefined) || fallbackTitle;
});

export const getAllArticles = cache(() => {
  return ARTICLES_MANIFEST.map((item) => {
    if (item.type !== 'mdx') {
      return item;
    }

    return {
      ...item,
      title: readMdxTitle(item.slug, item.title),
    };
  }).sort((a, b) => a.order - b.order);
});

export const getHomepageArticles = cache(() => {
  return getAllArticles().filter((article) => article.showOnHomepage);
});

const RULES_SLUGS = new Set([
  'rajasthan-travel-allowance-rules',
  'rajasthan-joining-time-rules',
  'pension-rules',
  'rajasthan-service-rules',
  'macp-rules',
]);
const TOOLS_SLUGS = new Set(['gratuity-and-pension-calculator', 'service-length-calculator', 'sixth-pay-increment-projector']);
const PAY_FIXATION_SLUGS = new Set([
  'probation-fixed-pay-calculator',
  'fifth-pay-commission-calculator',
  'pay-commission-1989-calculator',
  'sixth-pay-commission-calculator',
  'seventh-pay-commission-calculator',
  'pay-fixation-increment-calculator',
]);
const RATES_SLUGS = new Set(['da-rates', 'da-arrear-sheet', 'salary-arrear-sheet']);
const SAS_SLUGS = new Set(['sas-list', 'post-sanctioned']);

export const getArticleSections = cache((): ArticleSections => {
  const sections: ArticleSections = {
    rules: [],
    tools: [],
    payFixation: [],
    rates: [],
    sas: [],
  };

  for (const article of getAllArticles()) {
    if (article.hidden) continue;

    if (RULES_SLUGS.has(article.slug)) sections.rules.push(article);
    if (TOOLS_SLUGS.has(article.slug)) sections.tools.push(article);
    if (PAY_FIXATION_SLUGS.has(article.slug)) sections.payFixation.push(article);
    if (RATES_SLUGS.has(article.slug)) sections.rates.push(article);
    if (SAS_SLUGS.has(article.slug)) sections.sas.push(article);
  }

  return sections;
});
